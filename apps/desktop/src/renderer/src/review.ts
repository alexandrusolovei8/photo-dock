import type { LibraryItem, ReviewPatch } from '../../shared-types';

export type ReviewState = Pick<LibraryItem, 'decision' | 'favorite'>;

/** Applies local changes that the main process may not have reported back yet. */
export function withOverrides(items: LibraryItem[], overrides: ReadonlyMap<string, ReviewState>): LibraryItem[] {
  if (overrides.size === 0) return items;
  return items.map((item) => {
    const override = overrides.get(item.sha256);
    return override ? { ...item, ...override } : item;
  });
}

/** Photos still to review, oldest first, so the library is reviewed like a story. */
export function reviewQueue(items: LibraryItem[]): LibraryItem[] {
  return items.filter((item) => item.decision === null).sort((a, b) => a.takenAt - b.takenAt);
}

export interface ReviewStats {
  total: number;
  reviewed: number;
  kept: number;
  discarded: number;
  favorites: number;
  discardedBytes: number;
}

export function reviewStats(items: LibraryItem[]): ReviewStats {
  const stats: ReviewStats = { total: items.length, reviewed: 0, kept: 0, discarded: 0, favorites: 0, discardedBytes: 0 };
  for (const item of items) {
    if (item.decision !== null) stats.reviewed++;
    if (item.decision === 'keep') stats.kept++;
    if (item.decision === 'discard') {
      stats.discarded++;
      stats.discardedBytes += item.size;
    }
    if (item.favorite) stats.favorites++;
  }
  return stats;
}

export type ReviewAction = 'keep' | 'discard' | 'favorite';

/** The change an action makes, and the change that undoes it. */
export function planAction(item: ReviewState, action: ReviewAction): { patch: ReviewPatch; undo: ReviewPatch } {
  if (action === 'favorite') {
    // A favorite is obviously a keeper; un-favoriting leaves the decision alone.
    const favorite = !item.favorite;
    const decision = favorite ? 'keep' : item.decision;
    return {
      patch: { favorite, decision },
      undo: { favorite: item.favorite, decision: item.decision },
    };
  }
  return { patch: { decision: action }, undo: { decision: item.decision } };
}

/** Which action a key press means in Review, if any. */
export function actionForKey(key: string): ReviewAction | 'undo' | null {
  switch (key.toLowerCase()) {
    case 'k':
    case 'arrowright':
    case ' ':
    case 'enter':
      return 'keep';
    case 'd':
    case 'delete':
    case 'backspace':
      return 'discard';
    case 'f':
      return 'favorite';
    case 'z':
    case 'arrowleft':
      return 'undo';
    default:
      return null;
  }
}
