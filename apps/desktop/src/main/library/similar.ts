/**
 * Finding similar photos with a "difference hash" (dHash).
 *
 * The image is shrunk to 9×9 grey pixels. 64 bits record whether each pixel is brighter than
 * its right-hand neighbour and 64 more whether it is brighter than the one below. Photos that
 * look alike get hashes that differ in only a few of their 128 bits, even after resizing or
 * re-compressing. The Hamming distance (the number of different bits) measures how alike two
 * photos are.
 */

export const DHASH_SIZE = 9;
const BITS = 128;
const HEX = BITS / 4;

/** Average of the colour channels for a BGRA or RGBA bitmap (channel order does not matter). */
export function grayFromBitmap(bitmap: Uint8Array, width: number, height: number): Float64Array {
  const gray = new Float64Array(width * height);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = (bitmap[i * 4]! + bitmap[i * 4 + 1]! + bitmap[i * 4 + 2]!) / 3;
  }
  return gray;
}

function bitsToHex(bits: number[]): string {
  let hex = '';
  for (let i = 0; i < bits.length; i += 4) {
    hex += ((bits[i]! << 3) | (bits[i + 1]! << 2) | (bits[i + 2]! << 1) | bits[i + 3]!).toString(16);
  }
  return hex;
}

/** 128-bit dHash (horizontal then vertical) of a 9×9 greyscale image, as 32 hex characters. */
export function dHash(gray: ArrayLike<number>): string {
  const n = DHASH_SIZE;
  if (gray.length !== n * n) throw new Error(`dHash needs ${n}×${n} pixels, got ${gray.length}.`);
  const at = (x: number, y: number) => gray[y * n + x]!;
  const bits: number[] = [];
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) bits.push(at(x, y) > at(x + 1, y) ? 1 : 0);
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) bits.push(at(x, y) > at(x, y + 1) ? 1 : 0);
  return bitsToHex(bits);
}

const POPCOUNT = Array.from({ length: 16 }, (_, n) => (n & 1) + ((n >> 1) & 1) + ((n >> 2) & 1) + ((n >> 3) & 1));

/** Number of different bits between two dHashes. */
export function hamming(a: string, b: string): number {
  let distance = 0;
  for (let i = 0; i < a.length; i++) distance += POPCOUNT[parseInt(a[i]!, 16) ^ parseInt(b[i]!, 16)]!;
  return distance;
}

const ones = (hex: string) => [...hex].reduce((sum, c) => sum + POPCOUNT[parseInt(c, 16)]!, 0);

/**
 * Flat pictures (sky, a dark pocket shot, a plain wall) have almost no edges, so their hashes
 * are nearly all zeros or all ones and would match each other. They are only compared with
 * photos taken around the same time.
 */
export function isFlat(hash: string): boolean {
  return [hash.slice(0, HEX / 2), hash.slice(HEX / 2)].some((half) => ones(half) <= 3 || ones(half) >= 61);
}

export interface Fingerprinted {
  sha256: string;
  dhash: string;
  takenAt: number;
}

export interface SimilarOptions {
  /** Photos this close are similar wherever they are in the library (re-saved copies). At most 7. */
  anywhereDistance?: number;
  /** Photos taken within `burstWindowMs` of each other may differ more (bursts, retakes). */
  burstDistance?: number;
  burstWindowMs?: number;
}

/**
 * Groups photos that look alike. Returns groups of two or more hashes, newest group first.
 *
 * Comparing every pair would be slow for big libraries, so it uses two cheap passes:
 * - Anywhere: the 128 bits are split into 8 blocks; two hashes within distance 7 must share at
 *   least one identical block, so only photos sharing a block are compared.
 * - Bursts: each photo is compared with the ones taken shortly before it.
 */
export function findSimilarGroups(items: Fingerprinted[], options: SimilarOptions = {}): string[][] {
  const anywhere = Math.min(options.anywhereDistance ?? 6, 7);
  const burst = options.burstDistance ?? 20;
  const windowMs = options.burstWindowMs ?? 30 * 60 * 1000;
  const valid = items.filter((item) => item.dhash.length === HEX);

  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let root = x;
    while (parent.get(root) !== root) root = parent.get(root)!;
    parent.set(x, root);
    return root;
  };
  const union = (a: string, b: string) => parent.set(find(a), find(b));
  for (const item of valid) parent.set(item.sha256, item.sha256);

  const blocks = new Map<string, Fingerprinted[]>();
  for (const item of valid) {
    if (isFlat(item.dhash)) continue;
    for (let block = 0; block < 8; block++) {
      const key = `${block}:${item.dhash.slice(block * 4, block * 4 + 4)}`;
      const bucket = blocks.get(key) ?? [];
      for (const other of bucket) {
        if (hamming(item.dhash, other.dhash) <= anywhere) union(item.sha256, other.sha256);
      }
      bucket.push(item);
      blocks.set(key, bucket);
    }
  }

  const byTime = [...valid].sort((a, b) => a.takenAt - b.takenAt);
  for (let i = 0; i < byTime.length; i++) {
    for (let j = i - 1; j >= 0 && byTime[i]!.takenAt - byTime[j]!.takenAt <= windowMs; j--) {
      if (hamming(byTime[i]!.dhash, byTime[j]!.dhash) <= burst) union(byTime[i]!.sha256, byTime[j]!.sha256);
    }
  }

  const groups = new Map<string, Fingerprinted[]>();
  for (const item of valid) {
    const root = find(item.sha256);
    groups.set(root, [...(groups.get(root) ?? []), item]);
  }
  return [...groups.values()]
    .filter((group) => group.length > 1)
    .map((group) => group.sort((a, b) => b.takenAt - a.takenAt))
    .sort((a, b) => b[0]!.takenAt - a[0]!.takenAt)
    .map((group) => group.map((item) => item.sha256));
}
