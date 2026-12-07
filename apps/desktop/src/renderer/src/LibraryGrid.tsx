import { useEffect, useMemo, useState } from 'react';
import type { Album, LibraryItem } from '../../shared-types';
import { AlbumPicker } from './AlbumPicker';
import { toggled } from './selection';
import { formatBytes } from './format';
import { groupByMonth } from './grouping';

const thumbUrl = (sha256: string) => `photodock://thumb/${sha256}`;
const originalUrl = (sha256: string) => `photodock://original/${sha256}`;

export function LibraryGrid({ items, albums }: { items: LibraryItem[]; albums: Album[] }) {
  const groups = useMemo(() => groupByMonth(items), [items]);
  const [open, setOpen] = useState<LibraryItem | null>(null);
  // `null` when not selecting.
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const toggle = (sha256: string) => setSelected((current) => current && toggled(current, sha256));

  if (items.length === 0) {
    return (
      <div className="empty">
        <h2>Your library is empty</h2>
        <p className="muted">Scan the QR code with your phone and tap “Send new photos”.</p>
      </div>
    );
  }

  return (
    <>
      <div className="toolbar select-bar">
        {selected ? (
          <>
            <span className="muted">{selected.size === 0 ? 'Click photos to select them' : `${selected.size} selected`}</span>
            <span className="actions">
              <AlbumPicker
                sha256s={[...selected]}
                albums={albums}
                onDone={(message) => {
                  setNotice(message);
                  setSelected(null);
                }}
              />
              <button type="button" onClick={() => setSelected(null)}>
                Cancel
              </button>
            </span>
          </>
        ) : (
          <>
            <span />
            <button
              type="button"
              onClick={() => {
                setNotice(null);
                setSelected(new Set());
              }}
            >
              Select
            </button>
          </>
        )}
      </div>
      {notice && <p className="notice">{notice}</p>}
      {groups.map((group) => (
        <section key={group.key} className="month" aria-label={group.label}>
          <h2>
            {group.label} <span className="muted small">{group.items.length}</span>
          </h2>
          <ul className="grid">
            {group.items.map((item) => (
              <li key={item.sha256}>
                <button
                  type="button"
                  className={`tile${item.decision === 'discard' ? ' discarded' : ''}${selected?.has(item.sha256) ? ' selected' : ''}`}
                  aria-pressed={selected ? selected.has(item.sha256) : undefined}
                  onClick={() => (selected ? toggle(item.sha256) : setOpen(item))}
                  title={item.fileName}
                >
                  <img src={thumbUrl(item.sha256)} alt={item.fileName} loading="lazy" decoding="async" />
                  {item.kind === 'video' && <span className="badge">Video</span>}
                  {item.favorite && (
                    <span className="star" aria-label="Favorite">
                      ★
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {open && <Viewer item={open} onClose={() => setOpen(null)} />}
    </>
  );
}

export function Viewer({ item, onClose }: { item: LibraryItem; onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="viewer" role="dialog" aria-modal="true" aria-label={item.fileName} onClick={onClose}>
      <div className="viewer-body" onClick={(event) => event.stopPropagation()}>
        {item.kind === 'video' ? (
          <video src={originalUrl(item.sha256)} controls autoPlay />
        ) : (
          <img src={originalUrl(item.sha256)} alt={item.fileName} onError={(e) => (e.currentTarget.src = thumbUrl(item.sha256))} />
        )}
        <p className="muted small">
          {item.fileName} · {new Date(item.takenAt).toLocaleString()} · {formatBytes(item.size)}
          {item.camera && <> · {item.camera}</>}
        </p>
        {item.latitude !== null && item.longitude !== null && (
          <button type="button" onClick={() => void window.photodock.openInMap(item.latitude!, item.longitude!)}>
            Show on map
          </button>
        )}
      </div>
      <button type="button" className="viewer-close" onClick={onClose} aria-label="Close">
        ×
      </button>
    </div>
  );
}
