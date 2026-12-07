import { describe, expect, it } from 'vitest';
import type { LibraryItem } from '../../shared-types';
import { bestOf, toRemove } from './similarPicks';

const item = (sha: string, size: number, takenAt = 0): LibraryItem => ({
  sha256: sha,
  relativePath: `${sha}.jpg`,
  fileName: `${sha}.jpg`,
  takenAt,
  size,
  kind: 'photo',
  latitude: null,
  longitude: null,
  camera: null,
  decision: null,
  favorite: false,
});

describe('bestOf', () => {
  it('keeps the biggest file', () => {
    expect(bestOf([item('small', 10), item('big', 30), item('mid', 20)])?.sha256).toBe('big');
  });
  it('breaks ties with the oldest photo', () => {
    expect(bestOf([item('new', 10, 2), item('old', 10, 1)])?.sha256).toBe('old');
  });
  it('returns nothing for an empty group', () => {
    expect(bestOf([])).toBeUndefined();
  });
});

describe('toRemove', () => {
  it('removes everything not kept', () => {
    const group = [item('a', 1), item('b', 1), item('c', 1)];
    expect(toRemove(group, new Set(['b'])).map((i) => i.sha256)).toEqual(['a', 'c']);
  });
});
