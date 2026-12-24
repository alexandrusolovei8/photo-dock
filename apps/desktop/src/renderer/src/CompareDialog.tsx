import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { LibraryItem } from '../../shared-types';
import { formatBytes, formatShutter } from './format';
import { useDialog } from './hooks';
import { CheckIcon, CloseIcon } from './icons';
import { Thumb } from './Photo';
import { FIT, type ZoomView } from './zoom';
import { ZoomControls } from './ZoomControls';
import { ZoomPane, type PaneInfo } from './ZoomPane';

type Side = 0 | 1;

/**
 * Two photos of a group side by side. Zooming or dragging one moves the other to the same spot, so
 * the sharper one is easy to see. Picking a winner brings the next photo of the group to challenge it.
 */
export function CompareDialog({
  group,
  kept,
  onChoose,
  onClose,
}: {
  group: LibraryItem[];
  kept: ReadonlySet<string>;
  /** `true` keeps a photo and `false` marks it for the trash. Nothing is moved yet. */
  onChoose: (changes: Record<string, boolean>) => void;
  onClose: () => void;
}) {
  const [pair, setPair] = useState<[string, string]>(() => {
    // Start with the one that stays, against the first of the others.
    const champion = group.find((item) => kept.has(item.sha256)) ?? group[0]!;
    return [champion.sha256, group.find((item) => item !== champion)!.sha256];
  });
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set(pair));
  const [done, setDone] = useState(false);
  const [view, setView] = useState<ZoomView>(FIT);
  const [info, setInfo] = useState<PaneInfo | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  useDialog(dialog, onClose);

  const items = pair.map((sha256) => group.find((item) => item.sha256 === sha256)) as [
    LibraryItem | undefined,
    LibraryItem | undefined,
  ];
  const [left, right] = items;
  const gone = !left || !right;
  useEffect(() => {
    if (gone) onClose();
  }, [gone, onClose]);

  const put = (side: Side, sha256: string) => {
    if (pair.includes(sha256)) return;
    setPair(side === 0 ? [sha256, pair[1]] : [pair[0], sha256]);
    setSeen(new Set([...seen, sha256]));
    setDone(false);
  };

  const pick = (winner: Side) => {
    const loser: Side = winner === 0 ? 1 : 0;
    onChoose({ [pair[winner]]: true, [pair[loser]]: false });
    const challenger = group.find((item) => !seen.has(item.sha256));
    if (challenger) put(loser, challenger.sha256);
    else setDone(true);
  };

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'ArrowLeft') pick(0);
    else if (event.key === 'ArrowRight') pick(1);
    else return;
    event.preventDefault();
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  if (gone) return null;

  return createPortal(
    <div ref={dialog} className="compare" role="dialog" aria-modal="true" aria-labelledby="compare-title" tabIndex={-1}>
      <header className="lightbox-bar">
        <p className="lightbox-title">
          <strong id="compare-title">Compare</strong>
          <span className="muted small" aria-live="polite">
            {done
              ? 'You have compared every photo of this group.'
              : 'Zoom or drag either photo and both move together. Pick the better one with ← or →.'}
          </span>
        </p>
        <div className="lightbox-tools">
          <ZoomControls view={view} onView={setView} info={info} />
          <button type="button" className={done ? 'primary' : ''} onClick={onClose}>
            Done
          </button>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close" title="Close (Esc)">
            <CloseIcon />
          </button>
        </div>
      </header>

      <div className="compare-panes">
        {([left, right] as const).map((item, i) => {
          const side = i as Side;
          const keeping = kept.has(item.sha256);
          return (
            <section key={side} className={keeping ? 'kept' : ''} aria-label={`${side === 0 ? 'Left' : 'Right'}: ${item.fileName}`}>
              <ZoomPane
                key={item.sha256}
                item={item}
                view={view}
                onView={setView}
                onInfo={side === 0 ? setInfo : ignore}
              />
              <footer>
                <p>
                  <strong>{item.fileName}</strong>
                  <span className="muted small">{describe(item)}</span>
                </p>
                <span className={`state ${keeping ? 'keep' : 'remove'}`}>{keeping ? 'Keep' : 'To the trash'}</span>
                <button type="button" className="primary" onClick={() => pick(side)}>
                  <CheckIcon /> Pick this one
                </button>
              </footer>
            </section>
          );
        })}
      </div>

      {group.length > 2 && (
        <ul className="filmstrip" aria-label="Photos in this group">
          {group.map((item) => {
            const side = pair.indexOf(item.sha256);
            return (
              <li key={item.sha256}>
                <button
                  type="button"
                  aria-current={side >= 0 || undefined}
                  className={kept.has(item.sha256) ? '' : 'discarded'}
                  title={side >= 0 ? item.fileName : `Compare ${item.fileName}`}
                  onClick={() => put(1, item.sha256)}
                >
                  <Thumb sha256={item.sha256} alt={item.fileName} />
                  {side >= 0 && <span className="badge">{side === 0 ? 'Left' : 'Right'}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>,
    document.body,
  );
}

const ignore = () => {};

function describe(item: LibraryItem): string {
  return [
    item.width && item.height ? `${item.width} × ${item.height}` : null,
    formatBytes(item.size),
    item.aperture === null ? null : `f/${Number(item.aperture.toFixed(1))}`,
    item.exposureSeconds === null ? null : formatShutter(item.exposureSeconds),
    item.iso === null ? null : `ISO ${item.iso}`,
  ]
    .filter(Boolean)
    .join(' · ');
}
