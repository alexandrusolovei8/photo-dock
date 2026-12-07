import { describe, expect, it } from 'vitest';
import { isAlbumId, isHashList, parseReviewPatch } from './ipc';

describe('isHashList', () => {
  it('accepts lists of SHA-256 hashes only', () => {
    expect(isHashList(['a'.repeat(64)])).toBe(true);
    expect(isHashList([])).toBe(true);
    expect(isHashList(['../etc/passwd'])).toBe(false);
    expect(isHashList('a'.repeat(64))).toBe(false);
  });
});

describe('parseReviewPatch', () => {
  it.each([
    [{ decision: 'keep' }, { decision: 'keep' }],
    [{ decision: 'discard', favorite: false }, { decision: 'discard', favorite: false }],
    [{ decision: null }, { decision: null }],
    [{ favorite: true }, { favorite: true }],
  ] as const)('accepts %j', (input, expected) => {
    expect(parseReviewPatch(input)).toEqual(expected);
  });

  it.each([null, [], {}, { decision: 'delete' }, { favorite: 'yes' }, { decision: 'keep', path: '/x' }])(
    'rejects %j',
    (input) => {
      expect(parseReviewPatch(input)).toBeNull();
    },
  );
});

describe('isAlbumId', () => {
  it('accepts positive integers only', () => {
    expect(isAlbumId(3)).toBe(true);
    expect(isAlbumId(0)).toBe(false);
    expect(isAlbumId(1.5)).toBe(false);
    expect(isAlbumId('3')).toBe(false);
  });
});
