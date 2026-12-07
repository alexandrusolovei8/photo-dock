import { useEffect, useMemo, useState } from 'react';
import type { LibraryItem } from '../../shared-types';
import { formatBytes } from './format';
import { bestOf, toRemove } from './similarPicks';

const thumbUrl = (sha256: string) => `photodock://thumb/${sha256}`;

export function SimilarView({ items, version }: { items: LibraryItem[]; version: number }) {
  const [groups, setGroups] = useState<string[][] | null>(null);
  const [keep, setKeep] = useState<Map<number, Set<string>>>(new Map());
  const [confirming, setConfirming] = useState<number | 'all' | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void window.photodock.findSimilar().then((next) => {
      setGroups(next);
      setKeep(new Map());
      setConfirming(null);
    });
  }, [version]);

  const bySha = useMemo(() => new Map(items.map((item) => [item.sha256, item])), [items]);
  const resolved = useMemo(
    () =>
      (groups ?? [])
        .map((group) => group.map((sha) => bySha.get(sha)).filter((item): item is LibraryItem => !!item))
        .filter((group) => group.length > 1),
    [groups, bySha],
  );

  const keptIn = (index: number, group: LibraryItem[]) =>
    keep.get(index) ?? new Set(bestOf(group) ? [bestOf(group)!.sha256] : []);

  const toggle = (index: number, group: LibraryItem[], sha: string) => {
    const next = new Set(keptIn(index, group));
    if (next.has(sha)) next.delete(sha);
    else next.add(sha);
    setKeep(new Map(keep).set(index, next));
    setConfirming(null);
  };

  const trash = async (victims: LibraryItem[]) => {
    const { trashed } = await window.photodock.moveToTrash(victims.map((v) => v.sha256));
    setMessage(`Moved ${trashed} ${trashed === 1 ? 'item' : 'items'} to the trash. You can restore them from there.`);
  };

  if (groups === null) return <p className="muted">Looking for similar photos…</p>;
  if (resolved.length === 0) {
    return (
      <div className="empty">
        <h2>No similar photos found</h2>
        <p className="muted">New photos are checked in the background after they arrive.</p>
      </div>
    );
  }

  const allVictims = resolved.flatMap((group, index) => toRemove(group, keptIn(index, group)));
  const allBytes = allVictims.reduce((sum, item) => sum + item.size, 0);

  return (
    <>
      <div className="toolbar">
        <p>
          <strong>{resolved.length}</strong> {resolved.length === 1 ? 'group' : 'groups'} of similar photos. The highlighted photo in each group is kept;
          click a photo to keep or discard it.
        </p>
        {allVictims.length > 0 &&
          (confirming === 'all' ? (
            <button type="button" className="danger" onClick={() => void trash(allVictims)}>
              Confirm: move {allVictims.length} to the trash
            </button>
          ) : (
            <button type="button" onClick={() => setConfirming('all')}>
              Clean up all ({formatBytes(allBytes)})
            </button>
          ))}
      </div>
      {message && <p className="notice">{message}</p>}
      {resolved.map((group, index) => {
        const kept = keptIn(index, group);
        const victims = toRemove(group, kept);
        return (
          <section key={group[0]!.sha256} className="similar-group">
            <ul className="grid">
              {group.map((item) => (
                <li key={item.sha256}>
                  <button
                    type="button"
                    className={`tile ${kept.has(item.sha256) ? 'kept' : 'discarded'}`}
                    aria-pressed={kept.has(item.sha256)}
                    onClick={() => toggle(index, group, item.sha256)}
                    title={`${item.fileName} · ${formatBytes(item.size)}`}
                  >
                    <img src={thumbUrl(item.sha256)} alt={item.fileName} loading="lazy" />
                    <span className="badge">{kept.has(item.sha256) ? 'Keep' : formatBytes(item.size)}</span>
                  </button>
                </li>
              ))}
            </ul>
            {victims.length > 0 &&
              (confirming === index ? (
                <button type="button" className="danger" onClick={() => void trash(victims)}>
                  Confirm: move {victims.length} to the trash
                </button>
              ) : (
                <button type="button" onClick={() => setConfirming(index)}>
                  Move {victims.length} to the trash
                </button>
              ))}
          </section>
        );
      })}
    </>
  );
}
