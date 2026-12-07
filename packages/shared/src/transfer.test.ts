import { describe, expect, it } from 'vitest';
import { isSha256, MAX_BATCH, parseHashList, sanitizeFileName } from './transfer';

const hash = 'a'.repeat(64);

describe('isSha256', () => {
  it('accepts 64 lowercase hex characters', () => expect(isSha256(hash)).toBe(true));
  it.each(['A'.repeat(64), 'a'.repeat(63), 'g'.repeat(64), 42, null])('rejects %s', (v) => {
    expect(isSha256(v)).toBe(false);
  });
});

describe('parseHashList', () => {
  it('accepts a list and removes duplicates', () => {
    expect(parseHashList({ sha256s: [hash, hash] })).toEqual({ ok: true, value: [hash] });
  });
  it.each([
    ['no body', null],
    ['not an array', { sha256s: hash }],
    ['a bad hash', { sha256s: ['nope'] }],
    ['too many hashes', { sha256s: Array(MAX_BATCH + 1).fill(hash) }],
  ])('rejects %s', (_label, body) => {
    expect(parseHashList(body).ok).toBe(false);
  });
});

describe('sanitizeFileName', () => {
  it.each([
    ['IMG_0001.HEIC', 'IMG_0001.HEIC'],
    ['../../etc/passwd', 'passwd'],
    ['C:\\Users\\x\\photo.jpg', 'photo.jpg'],
    ['a:b*c?.jpg', 'a_b_c_.jpg'],
    ['.hidden', 'hidden'],
    ['CON.jpg', '_CON.jpg'],
    ['', 'photo'],
    ['...', 'photo'],
  ])('%s → %s', (input, expected) => {
    expect(sanitizeFileName(input)).toBe(expected);
  });
});
