import { describe, expect, it } from 'vitest';
import type { LibraryItem } from '../../shared-types';
import { bestOf, choose, cleanUpAll, keptIn, selectionKey, toRemove } from './similarPicks';
import { makeItem } from './testing';

const item = (sha256: string, size: number, extra: Partial<LibraryItem> = {}) =>
  makeItem(sha256, { sha256, size, ...extra });
const none: ReadonlySet<string> = new Set();
const shas = (items: LibraryItem[]) => items.map((i) => i.sha256);

describe('bestOf', () => {
  it('keeps the biggest file', () => {
    expect(bestOf([item('small', 10), item('big', 30), item('mid', 20)])?.sha256).toBe('big');
  });
  it('breaks ties with the oldest photo', () => {
    expect(bestOf([item('new', 10, { takenAt: 2 }), item('old', 10, { takenAt: 1 })])?.sha256).toBe('old');
  });
  it('returns nothing for an empty group', () => {
    expect(bestOf([])).toBeUndefined();
  });
  it('prefers a photo the user cares about over a bigger one', () => {
    expect(bestOf([item('big', 30), item('fav', 10, { favorite: true })])?.sha256).toBe('fav');
    expect(bestOf([item('big', 30), item('kept', 10, { decision: 'keep' })])?.sha256).toBe('kept');
    expect(bestOf([item('big', 30), item('album', 10)], new Set(['album']))?.sha256).toBe('album');
  });
  it('does not suggest a photo the user already discarded', () => {
    expect(bestOf([item('big', 30, { decision: 'discard' }), item('small', 10)])?.sha256).toBe('small');
  });
});

describe('keptIn', () => {
  it('keeps every protected photo by default, not just one', () => {
    const group = [item('big', 30), item('fav', 10, { favorite: true }), item('album', 5), item('extra', 1)];
    expect(keptIn(group, new Map(), new Set(['album']))).toEqual(new Set(['fav', 'album']));
  });

  it('remembers choices by photo when groups are recalculated in another order', () => {
    const [a, b, c] = [item('a', 30), item('b', 20), item('c', 10)];
    const choices = choose([a, b, c], new Map(), none, { a: false, c: true });
    expect(keptIn([c, a, b], choices, none)).toEqual(new Set(['c']));
    // `b` went to the trash meanwhile: the choice about the rest stands.
    expect(keptIn([a, c], choices, none)).toEqual(new Set(['c']));
  });

  it('never marks a photo that joined after the user chose', () => {
    const [a, b] = [item('a', 30), item('b', 20)];
    const choices = choose([a, b], new Map(), none, { b: true });
    expect(keptIn([a, b, item('late', 99)], choices, none)).toEqual(new Set(['a', 'b', 'late']));
  });

  it('lets the user drop a protected photo on purpose', () => {
    const group = [item('a', 30), item('fav', 20, { favorite: true })];
    const choices = choose(group, new Map(), none, { a: true, fav: false });
    expect(keptIn(group, choices, none)).toEqual(new Set(['a']));
  });
});

describe('toRemove', () => {
  it('removes everything not kept', () => {
    const group = [item('a', 1), item('b', 1), item('c', 1)];
    expect(shas(toRemove(group, new Set(['b'])))).toEqual(['a', 'c']);
  });
});

describe('cleanUpAll', () => {
  it('never removes favorites, kept photos or photos in albums', () => {
    const group = [
      item('best', 50, { decision: 'keep' }),
      item('fav', 10, { favorite: true }),
      item('album', 10),
      item('extra', 10),
    ];
    expect(shas(cleanUpAll([group], new Map(), new Set(['album'])))).toEqual(['extra']);
  });

  it('protects them even after they were deselected in their group', () => {
    const group = [item('a', 30), item('fav', 20, { favorite: true }), item('b', 10)];
    const choices = choose(group, new Map(), none, { a: true, fav: false });
    expect(shas(cleanUpAll([group], choices, none))).toEqual(['b']);
  });

  it('skips a group where the user kept nothing, instead of deleting all of it', () => {
    const group = [item('a', 30), item('b', 20)];
    const choices = choose(group, new Map(), none, { a: false, b: false });
    expect(shas(cleanUpAll([group, [item('c', 2), item('d', 1)]], choices, none))).toEqual(['d']);
  });
});

describe('selectionKey', () => {
  it('changes when a photo joins, not when the order does', () => {
    const [a, b, c] = [item('a', 1), item('b', 1), item('c', 1)];
    expect(selectionKey([a, b])).toBe(selectionKey([b, a]));
    expect(selectionKey([a, b])).not.toBe(selectionKey([a, b, c]));
  });
});
