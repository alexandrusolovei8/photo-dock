import { describe, expect, it } from 'vitest';
import { dHash, DHASH_SIZE, findSimilarGroups, grayFromBitmap, hamming, isFlat } from './similar';

/** A 9×9 test image drawn by a function of (x, y). */
const image = (f: (x: number, y: number) => number) =>
  Array.from({ length: DHASH_SIZE * DHASH_SIZE }, (_, i) => f(i % DHASH_SIZE, Math.floor(i / DHASH_SIZE)));

/** A detailed, photo-like pattern. */
const textured = (seed: number) => {
  let state = seed * 2654435761;
  const next = () => ((state = (state * 1103515245 + 12345) % 2147483648) / 2147483648) * 255;
  return image(() => next());
};

/** Flips `count` bits of a hash, starting at `from`. */
const flip = (hash: string, count: number, from = 0) => {
  const bits = [...hash].flatMap((c) => parseInt(c, 16).toString(2).padStart(4, '0').split('').map(Number));
  for (let i = from; i < from + count; i++) bits[i] = 1 - bits[i]!;
  let out = '';
  for (let i = 0; i < bits.length; i += 4) out += parseInt(bits.slice(i, i + 4).join(''), 2).toString(16);
  return out;
};

describe('dHash', () => {
  it('has 128 bits: horizontal then vertical', () => {
    expect(dHash(image((x) => 255 - x * 20))).toBe('f'.repeat(16) + '0'.repeat(16));
    expect(dHash(image((_x, y) => 255 - y * 20))).toBe('0'.repeat(16) + 'f'.repeat(16));
  });

  it('ignores overall brightness changes', () => {
    const scene = textured(1);
    expect(dHash(scene.map((v) => v + 40))).toBe(dHash(scene));
  });

  it('rejects images of the wrong size', () => {
    expect(() => dHash([1, 2, 3])).toThrow();
  });
});

describe('grayFromBitmap', () => {
  it('averages the colour channels and ignores alpha', () => {
    expect([...grayFromBitmap(new Uint8Array([30, 60, 90, 255, 0, 0, 0, 0]), 2, 1)]).toEqual([60, 0]);
  });
});

describe('hamming', () => {
  it('counts different bits', () => {
    const zero = '0'.repeat(32);
    expect(hamming(zero, zero)).toBe(0);
    expect(hamming(zero, flip(zero, 4))).toBe(4);
    expect(hamming(zero, 'f'.repeat(32))).toBe(128);
  });
});

describe('isFlat', () => {
  it('marks pictures without edges as flat', () => {
    expect(isFlat(dHash(image(() => 128)))).toBe(true);
    expect(isFlat(dHash(image((_x, y) => y * 20)))).toBe(true);
    expect(isFlat(dHash(textured(3)))).toBe(false);
  });
});

const day = 24 * 60 * 60 * 1000;
const t0 = Date.UTC(2024, 6, 14, 12);
const base = dHash(textured(1));
const other = dHash(textured(2));

describe('findSimilarGroups', () => {
  it('finds near-identical copies anywhere in time', () => {
    const groups = findSimilarGroups([
      { sha256: 'original', dhash: base, takenAt: t0 },
      { sha256: 'whatsapp-copy', dhash: flip(base, 3), takenAt: t0 + 300 * day },
      { sha256: 'other', dhash: other, takenAt: t0 + day },
    ]);
    expect(hamming(base, other)).toBeGreaterThan(20);
    expect(groups).toEqual([['whatsapp-copy', 'original']]);
  });

  it('allows more difference for photos taken minutes apart (bursts)', () => {
    const items = [
      { sha256: 'shot-1', dhash: base, takenAt: t0 },
      { sha256: 'shot-2', dhash: flip(base, 15, 40), takenAt: t0 + 2000 },
    ];
    expect(findSimilarGroups(items)).toEqual([['shot-2', 'shot-1']]);
    expect(findSimilarGroups([items[0]!, { ...items[1]!, takenAt: t0 + 7 * day }])).toEqual([]);
  });

  it('does not match flat pictures taken on different days', () => {
    const sky = dHash(image((_x, y) => y * 20));
    const wall = dHash(image((_x, y) => 10 + y * 25));
    expect(hamming(sky, wall)).toBe(0);
    expect(findSimilarGroups([
      { sha256: 'sky', dhash: sky, takenAt: t0 },
      { sha256: 'wall', dhash: wall, takenAt: t0 + 30 * day },
    ])).toEqual([]);
  });

  it('chains similar photos into one group and orders groups newest first', () => {
    const groups = findSimilarGroups([
      { sha256: 'a1', dhash: base, takenAt: t0 },
      { sha256: 'a2', dhash: flip(base, 2), takenAt: t0 + 1000 },
      { sha256: 'a3', dhash: flip(base, 4), takenAt: t0 + 2000 },
      { sha256: 'b1', dhash: other, takenAt: t0 + 10 * day },
      { sha256: 'b2', dhash: flip(other, 1), takenAt: t0 + 10 * day + 1000 },
    ]);
    expect(groups).toEqual([
      ['b2', 'b1'],
      ['a3', 'a2', 'a1'],
    ]);
  });

  it('ignores fingerprints in an old format', () => {
    expect(findSimilarGroups([
      { sha256: 'x', dhash: '0000000000000000', takenAt: t0 },
      { sha256: 'y', dhash: '0000000000000000', takenAt: t0 },
    ])).toEqual([]);
  });
});
