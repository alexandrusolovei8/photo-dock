import type { LibraryItem, ReviewPatch } from '../../shared-types';

export type ReviewState = Pick<LibraryItem, 'decision' | 'favorite'>;

/** Applies local changes that the main process may not have reported back yet. */
export function withOverrides(items: LibraryItem[], overrides: ReviewSession['overrides']): LibraryItem[] {
  if (overrides.size === 0) return items;
  return items.map((item) => {
    const override = overrides.get(item.sha256);
    return override ? { ...item, ...override.state } : item;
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

/** Where the keyboard focus is, as far as shortcuts care. */
export type FocusKind = 'editable' | 'button' | 'dialog' | 'other';

export function focusKind(target: EventTarget | null): FocusKind {
  const element = target as { closest?: (selector: string) => unknown } | null;
  if (typeof element?.closest !== 'function') return 'other';
  if (element.closest('[role="dialog"]')) return 'dialog';
  if (element.closest('input, textarea, select, video')) return 'editable';
  if (element.closest('button, a[href], [role="button"]')) return 'button';
  return 'other';
}

export type KeyPress = Pick<KeyboardEvent, 'key' | 'repeat' | 'ctrlKey' | 'metaKey' | 'altKey'>;

/**
 * What a key press does in Review.
 *
 * - Enter and Space belong to the focused button: pressing Enter on "Discard" must discard, not keep.
 * - Holding a key down must not run through the library: a repeated shortcut does nothing, and
 *   `block` also stops the browser from pressing the focused button again and again.
 */
export function reviewKey(press: KeyPress, focus: FocusKind): { action: ReviewAction | 'undo' | null; block: boolean } {
  const nothing = { action: null, block: false };
  if (press.ctrlKey || press.metaKey || press.altKey || focus === 'editable' || focus === 'dialog') return nothing;
  const action = actionForKey(press.key);
  if (!action) return nothing;
  if (press.repeat) return { action: null, block: true };
  if (focus === 'button' && (press.key === 'Enter' || press.key === ' ')) return nothing;
  return { action, block: true };
}

export interface HistoryEntry {
  /** The operation that made the change. */
  op: number;
  sha256: string;
  fileName: string;
  action: ReviewAction;
  undo: ReviewPatch;
}

/** Decisions shown before the main process confirms them, and what can be undone. */
export interface ReviewSession {
  overrides: ReadonlyMap<string, { op: number; state: ReviewState }>;
  history: readonly HistoryEntry[];
}

export const EMPTY_SESSION: ReviewSession = { overrides: new Map(), history: [] };
const MAX_HISTORY = 200;

export type SessionEvent =
  /** A change is shown at once. `records` adds it to the undo history; `undoes` takes an entry out. */
  | {
      type: 'changed';
      op: number;
      sha256: string;
      before: ReviewState;
      patch: ReviewPatch;
      records?: HistoryEntry;
      undoes?: HistoryEntry;
    }
  /** The main process could not save it: put everything back. */
  | { type: 'failed'; op: number; sha256: string; before: ReviewState; undoes?: HistoryEntry }
  /** A fresh list from the main process already includes these operations (photo → its latest one). */
  | { type: 'refreshed'; settled: ReadonlyMap<string, number> };

export function reduceSession(session: ReviewSession, event: SessionEvent): ReviewSession {
  const overrides = new Map(session.overrides);
  switch (event.type) {
    case 'changed': {
      const { decision = event.before.decision, favorite = event.before.favorite } = event.patch;
      overrides.set(event.sha256, { op: event.op, state: { decision, favorite } });
      let history = session.history.filter((entry) => entry.op !== event.undoes?.op);
      if (event.records) history = [...history, event.records].slice(-MAX_HISTORY);
      return { overrides, history };
    }
    case 'failed': {
      // A newer change to the same photo wins; the next refresh settles the rest.
      if (overrides.get(event.sha256)?.op === event.op) {
        overrides.set(event.sha256, { op: event.op, state: event.before });
      }
      const history = session.history.filter((entry) => entry.op !== event.op);
      if (event.undoes) history.push(event.undoes);
      return { overrides, history: history.sort((a, b) => a.op - b.op) };
    }
    case 'refreshed': {
      // A photo changed again while the list was on its way keeps showing the newer change.
      for (const [sha256, op] of event.settled) if (overrides.get(sha256)?.op === op) overrides.delete(sha256);
      return overrides.size === session.overrides.size ? session : { ...session, overrides };
    }
  }
}

/** The most recent change that can still be undone (its photo may have gone to the trash since). */
export function lastUndoable(session: ReviewSession, exists: (sha256: string) => boolean): HistoryEntry | undefined {
  return [...session.history].reverse().find((entry) => exists(entry.sha256));
}
