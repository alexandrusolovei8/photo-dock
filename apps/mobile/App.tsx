import { useCallback, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Device from 'expo-device';
import { parsePairingUrl, type PairingPayload } from '@photodock/shared';
import { sayHello } from './src/api';
import { ImportPanel } from './src/ImportPanel';
import { Button, colors, text } from './src/ui';

type Screen =
  | { kind: 'home' }
  | { kind: 'scanning' }
  | { kind: 'connecting'; pairing: PairingPayload }
  | { kind: 'connected'; pairing: PairingPayload; serverName: string }
  | { kind: 'error'; message: string };

export default function App() {
  const [screen, setScreen] = useState<Screen>({ kind: 'home' });
  const [permission, requestPermission] = useCameraPermissions();
  // Avoid handling the same QR code repeatedly while the camera still sees it.
  const handled = useRef(false);

  const startScan = useCallback(async () => {
    const result = permission?.granted ? permission : await requestPermission();
    if (!result.granted) {
      setScreen({ kind: 'error', message: 'Camera permission is needed to scan the QR code.' });
      return;
    }
    handled.current = false;
    setScreen({ kind: 'scanning' });
  }, [permission, requestPermission]);

  const onScanned = useCallback(async ({ data }: BarcodeScanningResult) => {
    if (handled.current) return;
    handled.current = true;

    const parsed = parsePairingUrl(data);
    if (!parsed.ok) {
      setScreen({ kind: 'error', message: parsed.message });
      return;
    }
    setScreen({ kind: 'connecting', pairing: parsed.value });

    const deviceName = Device.deviceName ?? Device.modelName ?? 'My phone';
    const platform = Platform.OS === 'android' || Platform.OS === 'ios' ? Platform.OS : 'other';
    const result = await sayHello(parsed.value, { deviceName, platform });
    setScreen(
      result.ok
        ? { kind: 'connected', pairing: parsed.value, serverName: result.serverName }
        : { kind: 'error', message: result.message },
    );
  }, []);

  if (screen.kind === 'scanning') {
    return (
      <View style={styles.fill}>
        <CameraView
          style={styles.fill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={onScanned}
        />
        <View style={styles.scanOverlay}>
          <Text style={styles.scanHint}>Point at the QR code shown on your computer</Text>
          <Button label="Cancel" onPress={() => setScreen({ kind: 'home' })} variant="secondary" />
        </View>
        <StatusBar style="light" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
      <StatusBar style="light" />
      <Text style={styles.title}>PhotoDock</Text>
      <Text style={styles.subtitle}>Move your photos to your computer and free up space.</Text>

      <View style={styles.card}>
        {screen.kind === 'home' && (
          <>
            <Text style={text.body}>
              Open the desktop app, connect this phone to the same Wi‑Fi and scan the QR code.
            </Text>
            <Button label="Scan QR code" onPress={startScan} />
          </>
        )}
        {screen.kind === 'connecting' && <Text style={text.body}>Connecting to {screen.pairing.name}…</Text>}
        {screen.kind === 'connected' && (
          <>
            <Text style={text.success}>Connected to {screen.serverName}</Text>
            <Text style={text.muted}>
              {screen.pairing.host}:{screen.pairing.port}
            </Text>
          </>
        )}
        {screen.kind === 'error' && (
          <>
            <Text style={text.error}>{screen.message}</Text>
            <Button label="Try again" onPress={startScan} />
          </>
        )}
      </View>

      {screen.kind === 'connected' && (
        <View style={styles.card}>
          <ImportPanel pairing={screen.pairing} />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.background },
  container: { padding: 24, paddingTop: 72, gap: 16 },
  title: { color: colors.text, fontSize: 32, fontWeight: '700' },
  subtitle: { color: colors.muted, fontSize: 16, marginBottom: 8 },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 20,
    gap: 16,
  },
  scanOverlay: { position: 'absolute', left: 24, right: 24, bottom: 48, gap: 16 },
  scanHint: {
    color: '#fff',
    fontSize: 16,
    textAlign: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    padding: 12,
    borderRadius: 10,
  },
});
