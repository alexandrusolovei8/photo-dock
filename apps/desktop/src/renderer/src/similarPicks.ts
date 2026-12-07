import type { LibraryItem } from '../../shared-types';

/** The copy to keep by default: the biggest file (usually the original), then the oldest. */
export function bestOf(items: LibraryItem[]): LibraryItem | undefined {
  return [...items].sort((a, b) => b.size - a.size || a.takenAt - b.takenAt)[0];
}

/** Everything in the group except what the user chose to keep. */
export function toRemove(items: LibraryItem[], keep: Set<string>): LibraryItem[] {
  return items.filter((item) => !keep.has(item.sha256));
}
