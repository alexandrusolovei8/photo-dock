import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import type { LibraryItem } from '../../shared-types';
import { count, errorText, formatBytes } from './format';
import { CheckIcon, StarIcon, TrashIcon } from './icons';
import { useLibrary } from './library';
import { originalUrl } from './media';
import { Original } from './Photo';
import { Tile } from './PhotoGrid';
import { focusKind, reviewKey, reviewQueue, reviewStats, type ReviewAction } from './review';
import { Banner, Empty, View, type Message } from './ui';

const ACTION_LABEL: Record<ReviewAction, string> = { keep: 'Kept', discard: 'Marked to discard', favorite: 'Favorite' };

/**
 * Go through the library one photo at a time and decide what to keep.
 * Nothing is deleted here: discarded photos wait in a pile until the user empties it,
 * so any decision can be undone.
 */
export function ReviewView() {
  const { items, act: save, undo, lastAction, status } = useLibrary();
  const [mode, setMode] = useState<'review' | 'pile'>('review');

  const queue = useMemo(() => reviewQueue(items), [items]);
  const stats = useMemo(() => reviewStats(items), [items]);
  const pile = useMemo(() => items.filter((item) => item.decision === 'discard'), [items]);
  const current = queue[0];

  const act = (action: ReviewAction | 'undo') => {
    if (action === 'undo') undo();
    else if (current) save(current, action);
  };

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (mode !== 'review') return;
    const { action, block } = reviewKey(event, focusKind(event.target));
    if (block) event.preventDefault();
    if (action) act(action);
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  // Load the next photos in the background so the next key press shows them at once.
  useEffect(() => {
    for (const next of queue.slice(1, 4)) {
      if (next.kind === 'photo') new Image().src = originalUrl(next.sha256);
    }
  }, [queue]);

  if (status === 'loading') {
    return (
      <View>
        <div className="skeleton skeleton-stage" role="status" aria-label="Loading photos" />
      </View>
    );
  }
  if (items.length === 0) {
    return (
      <View>
        <Empty title="Nothing to review yet">
          <p className="muted">Send photos from your phone first.</p>
        </Empty>
      </View>
    );
  }

  const percent = Math.round((stats.reviewed / stats.total) * 100);

  return (
    <View
      className="review"
      bar={
        <>
          <div className="review-progress">
            <p>
              <strong>{stats.reviewed.toLocaleString()}</strong> of {stats.total.toLocaleString()} reviewed{' '}
              <span className="muted">
                · {stats.kept.toLocaleString()} kept · {count(stats.favorites, 'favorite')}
              </span>
            </p>
            <div className="progress" aria-hidden="true">
              <span style={{ width: `${percent}%` }} />
            </div>
          </div>
          <div className="segmented" role="group" aria-label="Review mode">
            <button type="button" aria-pressed={mode === 'review'} onClick={() => setMode('review')}>
              To review <span className="count">{queue.length.toLocaleString()}</span>
            </button>
            <button type="button" aria-pressed={mode === 'pile'} onClick={() => setMode('pile')}>
              To discard <span className="count">{pile.length.toLocaleString()}</span>
            </button>
          </div>
        </>
      }
    >
      {mode === 'review' &&
        (current ? (
          <div className="review-stage">
            <figure className="review-photo">
              {current.kind === 'video' ? (
                <video key={current.sha256} src={originalUrl(current.sha256)} controls muted autoPlay />
              ) : (
                <Original sha256={current.sha256} alt={current.fileName} />
              )}
              <figcaption className="muted small">
                {new Date(current.takenAt).toLocaleString()} · {current.fileName} · {formatBytes(current.size)}
                {current.camera && <> · {current.camera}</>}
              </figcaption>
            </figure>
            <div className="review-actions">
              <button type="button" className="danger" onClick={() => act('discard')}>
                <TrashIcon /> Discard <kbd>D</kbd>
              </button>
              <button type="button" onClick={() => act('favorite')}>
                <StarIcon /> Favorite <kbd>F</kbd>
              </button>
              <button type="button" className="primary" onClick={() => act('keep')}>
                <CheckIcon /> Keep <kbd>K</kbd>
              </button>
            </div>
            <p className="muted small review-hint">
              {lastAction ? (
                <>
                  {ACTION_LABEL[lastAction.action]}: {lastAction.fileName} ·{' '}
                  <button type="button" className="link" onClick={() => act('undo')}>
                    Undo <kbd>Z</kbd>
                  </button>
                </>
              ) : (
                <>Keys: K or → keep · D discard · F favorite · Z or ← undo</>
              )}
            </p>
          </div>
        ) : (
          <Empty title="All caught up">
            <p className="muted">
              You have reviewed every photo.
              {pile.length > 0 && <> {pile.length.toLocaleString()} are waiting in “To discard”.</>}
            </p>
            {lastAction && (
              <button type="button" onClick={() => act('undo')}>
                Undo last
              </button>
            )}
          </Empty>
        ))}

      {mode === 'pile' && <DiscardPile pile={pile} />}
    </View>
  );
}

function DiscardPile({ pile }: { pile: LibraryItem[] }) {
  const { setReview } = useLibrary();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const bytes = pile.reduce((sum, item) => sum + item.size, 0);

  const trash = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const { trashed, failed } = await window.photodock.moveToTrash(pile.map((item) => item.sha256));
      setMessage(
        failed > 0
          ? {
              tone: 'danger',
              text: `${count(failed, 'photo')} could not be moved and ${failed === 1 ? 'is' : 'are'} still here. Close any program using them and try again. ${count(trashed, 'photo')} moved.`,
            }
          : { tone: 'success', text: `Moved ${count(trashed, 'photo')} to the trash. You can restore them from there.` },
      );
    } catch (error) {
      setMessage({ tone: 'danger', text: `Nothing was changed: the photos could not be moved to the trash. ${errorText(error)}` });
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  const banner = message && <Banner {...message} onDismiss={() => setMessage(null)} />;

  if (pile.length === 0) {
    return (
      <>
        {banner}
        <Empty title="Nothing to discard">
          <p className="muted">Photos you discard while reviewing wait here until you move them to the trash.</p>
        </Empty>
      </>
    );
  }

  return (
    <>
      {banner}
      <div className="toolbar">
        <p className="muted">
          {count(pile.length, 'photo')} · {formatBytes(bytes)}. Click a photo to take it out of the pile.
        </p>
        {confirming ? (
          <span className="actions">
            <button type="button" onClick={() => setConfirming(false)} disabled={busy}>
              Cancel
            </button>
            <button type="button" className="danger" onClick={() => void trash()} disabled={busy}>
              {busy ? 'Moving…' : `Yes, move ${pile.length.toLocaleString()} to trash`}
            </button>
          </span>
        ) : (
          <button type="button" className="danger" onClick={() => setConfirming(true)}>
            Move all to trash
          </button>
        )}
      </div>
      <ul className="grid">
        {pile.map((item) => (
          <Tile
            key={item.sha256}
            item={item}
            className="discarded"
            title={`${item.fileName} · click to restore`}
            onClick={() => {
              setReview(item, { decision: null });
              setConfirming(false);
            }}
          />
        ))}
      </ul>
    </>
  );
}
