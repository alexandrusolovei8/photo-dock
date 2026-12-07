import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { exportAlbum } from './exporter';

let root: string;
const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'photodock-export-'));
  mkdirSync(join(root, 'library', '2024', '07'), { recursive: true });
  mkdirSync(join(root, 'library', '2024', '08'), { recursive: true });
  mkdirSync(join(root, 'out'));
});
afterEach(async () => rm(root, { recursive: true, force: true }));

function photo(relative: string, content: string) {
  const path = join(root, 'library', relative);
  writeFileSync(path, content);
  return { sha256: sha(Buffer.from(content)), path };
}

describe('exportAlbum', () => {
  it('copies the photos into a new folder named after the album', async () => {
    const a = photo('2024/07/IMG_1.jpg', 'one');
    const b = photo('2024/08/IMG_1.jpg', 'two'); // same name, different month
    const result = await exportAlbum('Summer: Valencia', [a, b], join(root, 'out'));
    expect(result).toEqual({ folder: join(root, 'out', 'Summer_ Valencia'), copied: 2, failed: 0 });
    expect(readdirSync(result.folder).sort()).toEqual(['IMG_1 (1).jpg', 'IMG_1.jpg']);
    expect(readFileSync(join(result.folder, 'IMG_1 (1).jpg'), 'utf8')).toBe('two');
    // The library is untouched.
    expect(readdirSync(join(root, 'library', '2024', '07'))).toEqual(['IMG_1.jpg']);
  });

  it('never writes into an existing folder', async () => {
    mkdirSync(join(root, 'out', 'Trip'));
    writeFileSync(join(root, 'out', 'Trip', 'keep.txt'), 'mine');
    const result = await exportAlbum('Trip', [photo('2024/07/a.jpg', 'a')], join(root, 'out'));
    expect(result.folder).toBe(join(root, 'out', 'Trip (2)'));
    expect(readdirSync(join(root, 'out', 'Trip'))).toEqual(['keep.txt']);
  });

  it('reports photos that are missing or do not match, without leaving bad copies', async () => {
    const good = photo('2024/07/good.jpg', 'good');
    const changed = { ...photo('2024/07/changed.jpg', 'changed'), sha256: 'f'.repeat(64) };
    const missing = { sha256: 'e'.repeat(64), path: join(root, 'library', 'nope.jpg') };
    const result = await exportAlbum('Mixed', [good, changed, missing], join(root, 'out'));
    expect(result).toMatchObject({ copied: 1, failed: 2 });
    expect(readdirSync(result.folder)).toEqual(['good.jpg']);
  });
});
