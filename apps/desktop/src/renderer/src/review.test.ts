import { describe, expect, it } from 'vitest';
import type { LibraryItem } from '../../shared-types';
import { actionForKey, planAction, reviewQueue, reviewStats, withOverrides } from './review';

const item = (id: string, takenAt: number, extra: Partial<LibraryItem> = {}): LibraryItem => ({
  sha256: id.repeat(64).slice(0, 64),
  relativePath: `2024/07/${id}.jpg`,
  fileName: `${id}.jpg`,
  takenAt,
  size: 100,
  kind: 'photo',
  latitude: null,
  longitude: null,
  camera: null,
  decision: null,
  favorite: false,
  ...extra,
});

describe('reviewQueue', () => {
  it('lists unreviewed photos, oldest first', () => {
    const items = [item('c', 3), item('a', 1, { decision: 'keep' }), item('b', 2), item('d', 0, { decision: 'discard' })];
    expect(reviewQueue(items).map((i) => i.fileName)).toEqual(['b.jpg', 'c.jpg']);
  });

  it('takes local decisions into account before the main process confirms them', () => {
    const items = [item('a', 1), item('b', 2)];
    const overrides = new Map([[items[0]!.sha256, { decision: 'keep' as const, favorite: false }]]);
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
