import { useCallback, useRef, useState } from 'react';
import { Alert, Linking, Platform, StyleSheet, Text, View } from 'react-native';
import type { PairingPayload } from '@photodock/shared';
import { checkStored, uploadFile, verifyOnComputer } from './api';
import {
  freeUpSpace,
  runImport,
  type FreeUpReport,
  type ImportProgress,
  type ImportReport,
} from './core/importer';
import { formatBytes } from './format';
import {
  chooseVisiblePhotos,
  deleteFromGallery,
  listGallery,
  makeHasher,
  readableFile,
  requestGalleryAccess,
} from './gallery';
import { HashCache } from './hashCache';
import { Button, colors, text } from './ui';

type State =
  | { kind: 'idle' }
  | { kind: 'scanning-gallery' }
  | { kind: 'importing'; progress: ImportProgress }
  | { kind: 'imported'; report: ImportReport }
  | { kind: 'freeing' }
  | { kind: 'freed'; result: FreeUpReport }
  | { kind: 'error'; message: string };

const RECENTLY_DELETED =
  Platform.OS === 'ios'
    ? 'iPhone keeps deleted photos in “Recently Deleted” for 30 days. Empty it in the Photos app to get the space back now.'
    : 'Some Android phones keep deleted photos in a trash for 30 days. Empty it in your gallery app to get the space back now.';

export function ImportPanel({ pairing }: { pairing: PairingPayload }) {
  const [state, setState] = useState<State>({ kind: 'idle' });
  // The user allowed only some photos: say so, or "everything is safe" would be misleading.
  const [limited, setLimited] = useState(false);
  const abort = useRef<AbortController | null>(null);

  const startImport = useCallback(async () => {
    const access = await requestGalleryAccess();
    if (!access.granted) {
      setState({ kind: 'error', message: 'PhotoDock needs access to your photos to send them.' });
      return;
    }
    setLimited(access.limited);
    setState({ kind: 'scanning-gallery' });
    try {
      const [items, cache] = await Promise.all([listGallery(), HashCache.load()]);
      // With limited access the other photos are hidden, not gone: keep their hashes.
      if (!access.limited) cache.prune(new Set(items.map((i) => i.id)));
      const controller = new AbortController();
      abort.current = controller;
      const hash = makeHasher(cache);

      const report = await runImport(
        items,
        {
          hash,
          checkStored: async (shas) => {
            await cache.save(); // Persist hashes after every batch.
            return checkStored(pairing, shas);
          },
          upload: async (item, hashed) =>
            uploadFile(pairing, await readableFile(item), item, hashed, controller.signal),
        },
        {
          signal: controller.signal,
          onProgress: (progress) => setState({ kind: 'importing', progress }),
        },
      );
      await cache.save();
      setState({ kind: 'imported', report });
    } catch (error) {
      setState({ kind: 'error', message: error instanceof Error ? error.message : String(error) });
    } finally {
      abort.current = null;
    }
  }, [pairing]);

  const freeUp = useCallback(
    (report: ImportReport) => {
      Alert.alert(
        'Free up space?',
        `PhotoDock will ask the computer to re-check every copy, then delete from this phone only the ` +
          `${report.onComputer.size} items it confirms. Your phone will ask you to confirm once more.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Free up space',
            style: 'destructive',
            onPress: async () => {
              setState({ kind: 'freeing' });
              try {
                const result = await freeUpSpace(report.onComputer, {
                  verify: (shas) => verifyOnComputer(pairing, shas),
                  deleteFromPhone: deleteFromGallery,
                });
                setState({ kind: 'freed', result });
              } catch (error) {
                setState({
                  kind: 'error',
                  message: `Nothing was deleted. ${error instanceof Error ? error.message : String(error)}`,
                });
              }
            },
          },
        ],
      );
    },
    [pairing],
  );

  switch (state.kind) {
    case 'idle':
      return (
        <View style={styles.box}>
          <Text style={text.body}>Send every photo and video the computer does not have yet.</Text>
          <Button label="Send new photos" onPress={() => void startImport()} />
        </View>
      );
    case 'scanning-gallery':
      return <Text style={text.body}>Reading your gallery…</Text>;
    case 'importing': {
      const { total, done, uploadedBytes, current } = state.progress;
      const ratio = total === 0 ? 1 : done / total;
      return (
        <View style={styles.box}>
          <Text style={text.big}>
            {done.toLocaleString()} / {total.toLocaleString()}
          </Text>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${Math.round(ratio * 100)}%` }]} />
          </View>
          {limited && <Text style={text.warning}>Only the photos you allowed are being sent.</Text>}
          <Text style={text.muted}>
            {formatBytes(uploadedBytes)} sent{current ? ` · ${current}` : ''}
          </Text>
          <Button label="Stop" variant="secondary" onPress={() => abort.current?.abort()} />
        </View>
      );
    }
    case 'imported': {
      const { report } = state;
      return (
        <View style={styles.box}>
          <Text style={text.success}>
            {report.cancelled ? 'Stopped. ' : ''}
            {report.onComputer.size.toLocaleString()} items are safe on the computer
          </Text>
          <Text style={text.muted}>
            {report.sent.toLocaleString()} sent now · {formatBytes(report.bytesOnComputer)} you can free up
          </Text>
          {report.skippedTrashed > 0 && (
            <Text style={text.muted}>
              {report.skippedTrashed.toLocaleString()} skipped because you moved them to the trash on the computer. They
              stay on this phone.
            </Text>
          )}
          {limited && <LimitedAccess />}
          {report.failed.length > 0 && (
            <Text style={text.error}>
              {report.failed.length} could not be sent. First problem: {report.failed[0]?.message}
            </Text>
          )}
          {report.onComputer.size > 0 && (
            <Button
              label={`Free up ${formatBytes(report.bytesOnComputer)}`}
              variant="danger"
              onPress={() => freeUp(report)}
            />
          )}
          <Button label="Send again" variant="secondary" onPress={() => void startImport()} />
        </View>
      );
    }
    case 'freeing':
      return <Text style={text.body}>The computer is re-checking every copy…</Text>;
    case 'freed':
      return (
        <View style={styles.box}>
          <Text style={text.success}>Deleted {state.result.deleted.toLocaleString()} items from this phone</Text>
          {state.result.kept > 0 && (
            <Text style={text.error}>
              Kept {state.result.kept} items because the computer could not confirm their copy.
            </Text>
          )}
          <Text style={text.muted}>{RECENTLY_DELETED}</Text>
          <Button label="Done" variant="secondary" onPress={() => setState({ kind: 'idle' })} />
        </View>
      );
    case 'error':
      return (
        <View style={styles.box}>
          <Text style={text.error}>{state.message}</Text>
          <Button label="Try again" onPress={() => void startImport()} />
        </View>
      );
  }
}

/** Shown when the phone lets the app see only some photos. */
function LimitedAccess() {
  const [problem, setProblem] = useState(false);
  return (
    <View style={styles.warningBox} accessibilityRole="alert">
      <Text style={text.warning}>
        PhotoDock can only see the photos you selected, so the rest of your gallery was not sent. Choose more photos, or
        allow full access in Settings, and send again.
      </Text>
      <Button
        label="Choose more photos"
        variant="secondary"
        onPress={() => void chooseVisiblePhotos().catch(() => setProblem(true))}
      />
      <Button label="Open Settings" variant="secondary" onPress={() => void Linking.openSettings()} />
      {problem && <Text style={text.muted}>This phone cannot open the photo picker here. Use Settings instead.</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 12 },
  warningBox: { gap: 10, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.warning },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.border, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: colors.accent },
});
