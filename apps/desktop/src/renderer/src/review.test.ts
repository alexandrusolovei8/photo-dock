import { describe, expect, it } from 'vitest';
import type { LibraryItem } from '../../shared-types';
import {
  EMPTY_SESSION,
  actionForKey,
  focusKind,
  lastUndoable,
  planAction,
  reduceSession,
  reviewKey,
  reviewQueue,
  reviewStats,
  withOverrides,
  type FocusKind,
  type HistoryEntry,
  type KeyPress,
  type ReviewState,
} from './review';
import { makeItem } from './testing';

const item = (id: string, takenAt: number, extra: Partial<LibraryItem> = {}) => makeItem(id, { takenAt, ...extra });

describe('reviewQueue', () => {
  it('lists unreviewed photos, oldest first', () => {
    const items = [item('c', 3), item('a', 1, { decision: 'keep' }), item('b', 2), item('d', 0, { decision: 'discard' })];
    expect(reviewQueue(items).map((i) => i.fileName)).toEqual(['b.jpg', 'c.jpg']);
  });

  it('takes local decisions into account before the main process confirms them', () => {
    const items = [item('a', 1), item('b', 2)];
    const overrides = new Map([[items[0]!.sha256, { op: 1, state: { decision: 'keep' as const, favorite: false } }]]);
    expect(reviewQueue(withOverrides(items, overrides)).map((i) => i.fileName)).toEqual(['b.jpg']);
  });
});

describe('reviewStats', () => {
  it('counts decisions, favorites and the space discarding would free', () => {
    const stats = reviewStats([
      item('a', 1, { decision: 'keep', favorite: true }),
      item('b', 2, { decision: 'discard', size: 300 }),
      item('c', 3),
    ]);
    expect(stats).toEqual({ total: 3, reviewed: 2, kept: 1, discarded: 1, favorites: 1, discardedBytes: 300 });
  });
});

describe('planAction', () => {
  it('keeps and discards, and knows how to undo', () => {
    expect(planAction({ decision: null, favorite: false }, 'discard')).toEqual({
      patch: { decision: 'discard' },
      undo: { decision: null },
    });
  });

  it('marking a favorite also keeps the photo', () => {
    expect(planAction({ decision: 'discard', favorite: false }, 'favorite')).toEqual({
      patch: { favorite: true, decision: 'keep' },
      undo: { favorite: false, decision: 'discard' },
    });
  });

  it('removing a favorite leaves the decision alone', () => {
    expect(planAction({ decision: 'keep', favorite: true }, 'favorite').patch).toEqual({ favorite: false, decision: 'keep' });
  });
});

describe('actionForKey', () => {
  it.each([
    ['k', 'keep'],
    ['ArrowRight', 'keep'],
    ['D', 'discard'],
    ['Delete', 'discard'],
    ['f', 'favorite'],
    ['z', 'undo'],
    ['ArrowLeft', 'undo'],
    ['x', null],
  ] as const)('%s → %s', (key, expected) => {
    expect(actionForKey(key)).toBe(expected);
  });
});

describe('reviewKey', () => {
  const press = (key: string, extra: Partial<KeyPress> = {}): KeyPress => ({
    key,
    repeat: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    ...extra,
  });

  it('runs shortcuts when nothing special has the focus', () => {
    expect(reviewKey(press('k'), 'other')).toEqual({ action: 'keep', block: true });
    expect(reviewKey(press('Enter'), 'other')).toEqual({ action: 'keep', block: true });
  });

  it('leaves Enter and Space to the focused button', () => {
    expect(reviewKey(press('Enter'), 'button')).toEqual({ action: null, block: false });
    expect(reviewKey(press(' '), 'button')).toEqual({ action: null, block: false });
    expect(reviewKey(press('d'), 'button').action).toBe('discard');
  });

  it('does nothing while a key is held down, not even press the focused button again', () => {
    expect(reviewKey(press('k', { repeat: true }), 'other')).toEqual({ action: null, block: true });
    expect(reviewKey(press('Enter', { repeat: true }), 'button')).toEqual({ action: null, block: true });
  });

  it.each<[FocusKind, Partial<KeyPress>]>([
    ['editable', {}],
    ['dialog', {}],
    ['other', { ctrlKey: true }],
    ['other', { metaKey: true }],
  ])('stays out of the way (%s, %j)', (focus, extra) => {
    expect(reviewKey(press('d', extra), focus)).toEqual({ action: null, block: false });
  });

  it('recognises where the focus is', () => {
    const inside = (...matches: string[]) =>
      ({
        closest: (selector: string) => matches.some((m) => selector.split(', ').includes(m)) || null,
      }) as unknown as EventTarget;
    expect(focusKind(inside('button'))).toBe('button');
    expect(focusKind(inside('input'))).toBe('editable');
    expect(focusKind(inside('button', '[role="dialog"]'))).toBe('dialog');
    expect(focusKind(inside())).toBe('other');
    expect(focusKind(null)).toBe('other');
  });
});

describe('review session', () => {
  const before: ReviewState = { decision: null, favorite: false };
  const entry = (op: number, sha256 = 'a'): HistoryEntry => ({
    op,
    sha256,
    fileName: `${sha256}.jpg`,
    action: 'keep',
    undo: { decision: null },
  });
  const keep = (op: number, sha256 = 'a') =>
    ({ type: 'changed', op, sha256, before, patch: { decision: 'keep' }, records: entry(op, sha256) }) as const;

  it('shows a decision at once and lets a refresh take over', () => {
    const session = reduceSession(EMPTY_SESSION, keep(1));
    expect(session.overrides.get('a')?.state).toEqual({ decision: 'keep', favorite: false });
    const settled = reduceSession(session, { type: 'refreshed', settled: new Map([['a', 1]]) });
    expect(settled.overrides.size).toBe(0);
    expect(settled.history).toHaveLength(1);
  });

  it('ignores a refresh that is older than the last decision', () => {
    const session = reduceSession(reduceSession(EMPTY_SESSION, keep(1)), keep(2));
    expect(reduceSession(session, { type: 'refreshed', settled: new Map([['a', 1]]) })).toBe(session);
  });

  it('puts the photo back and drops the undo step when saving fails', () => {
    const session = reduceSession(reduceSession(EMPTY_SESSION, keep(1)), { type: 'failed', op: 1, sha256: 'a', before });
    expect(session.overrides.get('a')?.state).toEqual(before);
    expect(session.history).toEqual([]);
  });

  it('gives the undo step back, in its place, when undoing fails', () => {
    let session = reduceSession(EMPTY_SESSION, keep(1, 'a'));
    const kept: ReviewState = { decision: 'keep', favorite: false };
    const undoes = entry(1, 'a');
    session = reduceSession(session, { type: 'changed', op: 2, sha256: 'a', before: kept, patch: undoes.undo, undoes });
    expect(session.history).toEqual([]);
    expect(session.overrides.get('a')?.state.decision).toBeNull();
    session = reduceSession(session, keep(3, 'b'));
    session = reduceSession(session, { type: 'failed', op: 2, sha256: 'a', before: kept, undoes });
    expect(session.overrides.get('a')?.state).toEqual(kept);
    expect(session.history.map((e) => e.sha256)).toEqual(['a', 'b']);
  });

  it('does not roll back a newer decision about the same photo', () => {
    let session = reduceSession(EMPTY_SESSION, keep(1));
    session = reduceSession(session, {
      type: 'changed',
      op: 2,
      sha256: 'a',
      before: { decision: 'keep', favorite: false },
      patch: { decision: 'discard' },
    });
    session = reduceSession(session, { type: 'failed', op: 1, sha256: 'a', before });
    expect(session.overrides.get('a')?.state.decision).toBe('discard');
  });

  it('skips photos that are gone when undoing', () => {
    let session = reduceSession(EMPTY_SESSION, keep(1, 'a'));
    session = reduceSession(session, keep(2, 'b'));
    expect(lastUndoable(session, (sha) => sha !== 'b')?.sha256).toBe('a');
    expect(lastUndoable(session, () => false)).toBeUndefined();
  });
});
