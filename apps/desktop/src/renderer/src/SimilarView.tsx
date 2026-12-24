import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import type { LibraryItem } from '../../shared-types';
import { CompareDialog } from './CompareDialog';
import { count, errorText, formatBytes } from './format';
import { CompareIcon, ZoomInIcon } from './icons';
import { useLibrary } from './library';
import { Lightbox } from './Lightbox';
import { Tile } from './PhotoGrid';
import {
  choose,
  cleanUpAll,
  keptIn,
  protectionOf,
  selectionKey,
  toRemove,
  type KeepChoices,
  type Protection,
} from './similarPicks';
import { Banner, Empty, GridSkeleton, View, type Message } from './ui';

const PROTECTION: Record<Protection, string> = { favorite: 'Favorite', kept: 'Kept in Review', album: 'In an album' };

/**
 * Groups of photos that look alike. `choices` belongs to the app and is keyed by photo, so what the
 * user picked survives new photos arriving, other groups being cleaned up and switching tabs.
 */
export function SimilarView({
  choices,
  onChoices,
}: {
  choices: KeepChoices;
  onChoices: Dispatch<SetStateAction<KeepChoices>>;
}) {
  const { bySha, inAlbums, version } = useLibrary();
  const [groups, setGroups] = useState<string[][] | null>(null);
  /** The exact photos waiting for confirmation; anything else on screen cancels it. */
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [comparing, setComparing] = useState<string | null>(null);
  const [open, setOpen] = useState<{ photos: LibraryItem[]; start: string } | null>(null);

  useEffect(() => {
    let current = true;
    window.photodock
      .findSimilar()
      .then((next) => current && setGroups(next))
      .catch((error: unknown) => {
        if (!current) return;
        setGroups((previous) => previous ?? []);
        setMessage({ tone: 'danger', text: `Could not look for similar photos. ${errorText(error)}` });
      });
    return () => {
      current = false;
    };
  }, [version]);

  const resolved = useMemo(
    () =>
      (groups ?? [])
        .map((group) => group.map((sha) => bySha.get(sha)).filter((item): item is LibraryItem => !!item))
        .filter((group) => group.length > 1),
    [groups, bySha],
  );
  const victims = useMemo(() => cleanUpAll(resolved, choices, inAlbums), [resolved, choices, inAlbums]);

  const change = (group: LibraryItem[], changes: Record<string, boolean>) =>
    onChoices((current) => choose(group, current, inAlbums, changes));

  const trash = async (photos: LibraryItem[]) => {
    setBusy(true);
    setMessage(null);
    try {
      const { trashed, failed } = await window.photodock.moveToTrash(photos.map((item) => item.sha256));
      setMessage(
        failed > 0
          ? {
              tone: 'danger',
              text: `${count(failed, 'photo')} could not be moved to the trash and ${failed === 1 ? 'stays' : 'stay'} in the library. ${count(trashed, 'photo')} moved.`,
            }
          : { tone: 'success', text: `Moved ${count(trashed, 'photo')} to the trash. You can restore them from there.` },
      );
    } catch (error) {
      setMessage({ tone: 'danger', text: `Could not move the photos to the trash. ${errorText(error)}` });
    } finally {
      setBusy(false);
      setConfirming(null);
    }
  };

  const banner = message && <Banner {...message} onDismiss={() => setMessage(null)} />;

  if (groups === null) {
    return (
      <View bar={<p className="bar-title">Looking for similar photos…</p>}>
        <GridSkeleton />
      </View>
    );
  }
  if (resolved.length === 0) {
    return (
      <View>
        {banner}
        <Empty title="No similar photos found">
          <p className="muted">New photos are checked in the background after they arrive.</p>
        </Empty>
      </View>
    );
  }

  const compared = comparing ? resolved.find((group) => group.some((item) => item.sha256 === comparing)) : undefined;
  const allBytes = victims.reduce((sum, item) => sum + item.size, 0);

  return (
    <View
      bar={
        <>
          <p className="bar-title">
            <strong>{count(resolved.length, 'group')}</strong>{' '}
            <span className="muted">Outlined photos stay. Click a photo to change that.</span>
          </p>
          {victims.length > 0 && (
            <TrashButton
              photos={victims}
              label={`Clean up all (${formatBytes(allBytes)})`}
              title="Favorites, photos you kept and photos in albums are never included"
              confirming={confirming}
              busy={busy}
              onConfirming={setConfirming}
              onTrash={trash}
            />
          )}
        </>
      }
    >
      {banner}
      {resolved.map((group) => {
        const kept = keptIn(group, choices, inAlbums);
        const removed = toRemove(group, kept);
        return (
          <section key={group[0]!.sha256} className="similar-group" aria-label={`${group.length} similar photos`}>
            <ul className="grid">
              {group.map((item) => {
                const keeping = kept.has(item.sha256);
                const protection = protectionOf(item, inAlbums);
                return (
                  <Tile
                    key={item.sha256}
                    item={item}
                    className={keeping ? 'kept' : 'discarded'}
                    pressed={keeping}
                    title={`${item.fileName} · ${formatBytes(item.size)}`}
                    onClick={() => {
                      change(group, { [item.sha256]: !keeping });
                      setConfirming(null);
                    }}
                  >
                    <button
                      type="button"
                      className="tile-cue"
                      aria-label={`View ${item.fileName}`}
                      onClick={() => setOpen({ photos: group, start: item.sha256 })}
                    >
                      <ZoomInIcon />
                    </button>
                    {protection && <span className="badge protection">{PROTECTION[protection]}</span>}
                    <span className="badge">{keeping ? 'Keep' : formatBytes(item.size)}</span>
                  </Tile>
                );
              })}
            </ul>
            <div className="actions">
              <button type="button" onClick={() => setComparing(group[0]!.sha256)}>
                <CompareIcon /> Compare
              </button>
              {removed.length > 0 && (
                <TrashButton
                  photos={removed}
                  label={`Move ${removed.length} to the trash`}
                  confirming={confirming}
                  busy={busy}
                  onConfirming={setConfirming}
                  onTrash={trash}
                />
              )}
              {kept.size === 0 && <span className="danger-text small">Nothing in this group is kept.</span>}
            </div>
          </section>
        );
      })}
      {compared && (
        <CompareDialog
          group={compared}
          kept={keptIn(compared, choices, inAlbums)}
          onChoose={(changes) => change(compared, changes)}
          onClose={() => setComparing(null)}
        />
      )}
      {open && <Lightbox {...open} onClose={() => setOpen(null)} />}
    </View>
  );
}

/** Asks once more before moving photos, and forgets the question if the photos change meanwhile. */
function TrashButton({
  photos,
  label,
  title,
  confirming,
  busy,
  onConfirming,
  onTrash,
}: {
  photos: LibraryItem[];
  label: string;
  title?: string;
  confirming: string | null;
  busy: boolean;
  onConfirming: (key: string | null) => void;
  onTrash: (photos: LibraryItem[]) => Promise<void>;
}) {
  const key = `${label}:${selectionKey(photos)}`;
  if (confirming !== key) {
    return (
      <button type="button" title={title} disabled={busy} onClick={() => onConfirming(key)}>
        {label}
      </button>
    );
  }
  return (
    <span className="actions">
      <button type="button" disabled={busy} onClick={() => onConfirming(null)}>
        Cancel
      </button>
      <button type="button" className="danger" disabled={busy} onClick={() => void onTrash(photos)}>
        {busy ? 'Moving…' : `Confirm: move ${photos.length} to the trash`}
      </button>
    </span>
  );
}
