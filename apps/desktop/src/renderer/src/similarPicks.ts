import type { LibraryItem } from '../../shared-types';

/** What the user decided about each photo in a similar group: `true` keep, `false` remove. Keyed by hash. */
export type KeepChoices = ReadonlyMap<string, boolean>;

/** Why a photo must not be removed without the user asking for that very photo. */
export type Protection = 'favorite' | 'kept' | 'album';

export function protectionOf(item: LibraryItem, inAlbums: ReadonlySet<string>): Protection | null {
  if (item.favorite) return 'favorite';
  if (item.decision === 'keep') return 'kept';
  if (inAlbums.has(item.sha256)) return 'album';
  return null;
}

/**
 * The copy to keep by default: one the user already cares about, then the biggest file (usually the
 * original), then the oldest. A photo the user discarded is only chosen when there is nothing else.
 */
export function bestOf(items: LibraryItem[], inAlbums: ReadonlySet<string> = new Set()): LibraryItem | undefined {
  const rank = (item: LibraryItem) => (protectionOf(item, inAlbums) ? 0 : item.decision === 'discard' ? 2 : 1);
  return [...items].sort((a, b) => rank(a) - rank(b) || b.size - a.size || a.takenAt - b.takenAt)[0];
}

/**
 * Which photos of a group stay. Until the user touches the group: the best one and every protected
 * one. Afterwards: exactly what they chose, and any photo that joined the group later (they have not
 * seen it yet, so it is never removed by surprise).
 */
export function keptIn(items: LibraryItem[], choices: KeepChoices, inAlbums: ReadonlySet<string>): Set<string> {
  if (items.some((item) => choices.has(item.sha256))) {
    return new Set(items.filter((item) => choices.get(item.sha256) ?? true).map((item) => item.sha256));
  }
  const best = bestOf(items, inAlbums);
  return new Set(
    items.filter((item) => item === best || protectionOf(item, inAlbums) !== null).map((item) => item.sha256),
  );
}

/** Records changes to a group, writing down the rest of it as the user saw it. */
export function choose(
  items: LibraryItem[],
  choices: KeepChoices,
  inAlbums: ReadonlySet<string>,
  changes: Record<string, boolean>,
): Map<string, boolean> {
  const kept = keptIn(items, choices, inAlbums);
  const next = new Map(choices);
  for (const { sha256 } of items) next.set(sha256, changes[sha256] ?? kept.has(sha256));
  return next;
}

/** Everything in the group except what the user chose to keep. */
export function toRemove(items: LibraryItem[], keep: ReadonlySet<string>): LibraryItem[] {
  return items.filter((item) => !keep.has(item.sha256));
}

/**
 * What "Clean up all" removes. Stricter than cleaning one group, because nobody checks every group
 * before pressing it: it never touches a protected photo and never removes a whole group.
 */
export function cleanUpAll(
  groups: LibraryItem[][],
  choices: KeepChoices,
  inAlbums: ReadonlySet<string>,
): LibraryItem[] {
  return groups.flatMap((group) => {
    const kept = keptIn(group, choices, inAlbums);
    if (kept.size === 0) return [];
    return toRemove(group, kept).filter((item) => protectionOf(item, inAlbums) === null);
  });
}

/** Identifies a set of photos, so a confirmation only applies to exactly what was on screen. */
export function selectionKey(items: LibraryItem[]): string {
  return items
    .map((item) => item.sha256)
    .sort()
    .join();
}
