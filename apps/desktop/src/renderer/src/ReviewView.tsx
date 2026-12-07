import { useCallback, useEffect, useMemo, useState } from 'react';
import type { LibraryItem, ReviewPatch } from '../../shared-types';
import { formatBytes } from './format';
import { actionForKey, planAction, reviewQueue, reviewStats, withOverrides, type ReviewAction, type ReviewState } from './review';

const thumbUrl = (sha256: string) => `photodock://thumb/${sha256}`;
const originalUrl = (sha256: string) => `photodock://original/${sha256}`;

interface HistoryEntry {
  item: LibraryItem;
  action: ReviewAction;
  undo: ReviewPatch;
}

const ACTION_LABEL: Record<ReviewAction, string> = { keep: 'Kept', discard: 'Marked to discard', favorite: 'Favorite' };

/**
 * Go through the library one photo at a time and decide what to keep.
 * Nothing is deleted here: discarded photos wait in a pile until the user empties it,
 * so any decision can be undone.
 */
export function ReviewView({ items }: { items: LibraryItem[] }) {
  // Local decisions, shown at once while the main process saves them.
  const [overrides, setOverrides] = useState<Map<string, ReviewState>>(new Map());
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [mode, setMode] = useState<'review' | 'pile'>('review');
  const [error, setError] = useState<string | null>(null);

  const merged = useMemo(() => withOverrides(items, overrides), [items, overrides]);
  const queue = useMemo(() => reviewQueue(merged), [merged]);
  const stats = useMemo(() => reviewStats(merged), [merged]);
  const pile = useMemo(() => merged.filter((item) => item.decision === 'discard'), [merged]);
  const current = queue[0];

  const apply = useCallback((item: LibraryItem, patch: ReviewPatch) => {
    setOverrides((previous) => {
      const next = new Map(previous);
      const base = previous.get(item.sha256) ?? { decision: item.decision, favorite: item.favorite };
      next.set(item.sha256, { ...base, ...patch } as ReviewState);
      return next;
    });
    window.photodock.setReview([item.sha256], patch).catch((e: unknown) => {
      setError(e instanceof Error ? e.message : String(e));
    });
  }, []);

  const act = useCallback(
    (action: ReviewAction | 'undo') => {
      setError(null);
      if (action === 'undo') {
        const last = history.at(-1);
        if (!last) return;
        apply(last.item, last.undo);
        setHistory(history.slice(0, -1));
        return;
      }
      if (!current) return;
      const { patch, undo } = planAction(current, action);
      apply(current, patch);
      setHistory([...history.slice(-199), { item: current, action, undo }]);
    },
    [apply, current, history],
  );

  useEffect(() => {
    if (mode !== 'review') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, video')) return;
      const action = actionForKey(event.key);
      if (!action) return;
      event.preventDefault();
      act(action);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [act, mode]);

  // Load the next photos in the background so the next key press shows them at once.
  useEffect(() => {
    for (const next of queue.slice(1, 4)) {
      if (next.kind === 'photo') new Image().src = originalUrl(next.sha256);
    }
  }, [queue]);

  if (items.length === 0) {
    return (
      <div className="empty">
        <h2>Nothing to review yet</h2>
        <p className="muted">Send photos from your phone first.</p>
      </div>
    );
  }

  const last = history.at(-1);
  const percent = stats.total === 0 ? 0 : Math.round((stats.reviewed / stats.total) * 100);

  return (
    <div className="review">
      <div className="toolbar">
        <div className="review-progress" aria-label={`${stats.reviewed} of ${stats.total} reviewed`}>
          <p>
            <strong>{stats.reviewed.toLocaleString()}</strong> of {stats.total.toLocaleString()} reviewed ·{' '}
            {stats.kept.toLocaleString()} kept · {stats.favorites.toLocaleString()}{' '}
            {stats.favorites === 1 ? 'favorite' : 'favorites'}
          </p>
          <div className="bar">
            <span style={{ width: `${percent}%` }} />
          </div>
        </div>
        <div className="segmented" role="group" aria-label="Review mode">
          <button type="button" aria-pressed={mode === 'review'} onClick={() => setMode('review')}>
            To review <span className="muted">{queue.length.toLocaleString()}</span>
          </button>
          <button type="button" aria-pressed={mode === 'pile'} onClick={() => setMode('pile')}>
            To discard <span className="muted">{pile.length.toLocaleString()}</span>
          </button>
        </div>
      </div>
      {error && <p className="error">Could not save: {error}</p>}

      {mode === 'review' &&
        (current ? (
          <div className="review-stage">
            <figure className="review-photo">
              {current.kind === 'video' ? (
                <video key={current.sha256} src={originalUrl(current.sha256)} controls muted autoPlay />
              ) : (
                <img
                  key={current.sha256}
                  src={originalUrl(current.sha256)}
                  alt={current.fileName}
                  onError={(e) => (e.currentTarget.src = thumbUrl(current.sha256))}
                />
              )}
              <figcaption className="muted small">
                {new Date(current.takenAt).toLocaleString()} · {current.fileName} · {formatBytes(current.size)}
                {current.camera && <> · {current.camera}</>}
              </figcaption>
            </figure>
            <div className="review-actions">
              <button type="button" className="danger" onClick={() => act('discard')}>
                Discard <kbd>D</kbd>
              </button>
              <button type="button" onClick={() => act('favorite')}>
                ★ Favorite <kbd>F</kbd>
              </button>
              <button type="button" className="primary" onClick={() => act('keep')}>
                Keep <kbd>K</kbd>
              </button>
            </div>
            <p className="muted small review-hint">
              {last ? (
                <>
                  {ACTION_LABEL[last.action]}: {last.item.fileName} ·{' '}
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
          <div className="empty">
            <h2>All caught up</h2>
            <p className="muted">
              You have reviewed every photo.
              {pile.length > 0 && <> {pile.length.toLocaleString()} are waiting in “To discard”.</>}
            </p>
            {last && (
              <button type="button" onClick={() => act('undo')}>
                Undo last
              </button>
            )}
          </div>
        ))}

      {mode === 'pile' && (
        <DiscardPile
          pile={pile}
          onRestore={(item) => apply(item, { decision: null })}
          onTrashed={() => setHistory([])}
        />
      )}
    </div>
  );
}

function DiscardPile({
  pile,
  onRestore,
  onTrashed,
}: {
  pile: LibraryItem[];
  onRestore: (item: LibraryItem) => void;
  onTrashed: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const bytes = pile.reduce((sum, item) => sum + item.size, 0);

  const trash = async () => {
    setBusy(true);
    try {
      const { trashed } = await window.photodock.moveToTrash(pile.map((item) => item.sha256));
      setNotice(`${trashed.toLocaleString()} moved to the trash. You can still restore them from the system trash.`);
      onTrashed();
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  if (pile.length === 0) {
    return (
      <div className="empty">
        {notice && <p className="notice">{notice}</p>}
        <h2>Nothing to discard</h2>
        <p className="muted">Photos you discard while reviewing wait here until you move them to the trash.</p>
      </div>
    );
  }

  return (
    <>
      <div className="toolbar">
        <p className="muted">
          {pile.length.toLocaleString()} {pile.length === 1 ? 'photo' : 'photos'} · {formatBytes(bytes)}. Click a photo to keep it after all.
        </p>
        {confirming ? (
          <span className="confirm">
            <button type="button" onClick={() => setConfirming(false)} disabled={busy}>
              Cancel
            </button>
            <button type="button" className="danger" onClick={() => void trash()} disabled={busy}>
              Yes, move {pile.length.toLocaleString()} to trash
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
          <li key={item.sha256}>
            <button
              type="button"
              className="tile discarded"
              onClick={() => onRestore(item)}
              title={`${item.fileName} · click to restore`}
            >
              <img src={thumbUrl(item.sha256)} alt={item.fileName} loading="lazy" decoding="async" />
              {item.kind === 'video' && <span className="badge">Video</span>}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
