import { mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LibraryDatabase } from './database';
import { MetadataIndexer } from './indexer';

let root: string;
let db: LibraryDatabase;

const insert = (sha: string, relativePath: string) =>
  db.insert({
    sha256: sha,
    relativePath,
    size: 1,
    originalName: relativePath,
    takenAt: 1,
    takenAtSource: 'import',
    sourceDevice: null,
    sourceAssetId: null,
    importedAt: 1,
    verifiedAt: 1,
  });

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'photodock-index-'));
  db = new LibraryDatabase(join(root, 'db.sqlite'));
});

afterEach(async () => {
  db.close();
  await rm(root, { recursive: true, force: true });
});

describe('MetadataIndexer', () => {
  it('fingerprints every photo once and reports progress', async () => {
    for (let i = 0; i < 5; i++) {
      writeFileSync(join(root, `${i}.jpg`), 'x');
      insert(String(i).repeat(64), `${i}.jpg`);
    }
    const fingerprint = vi.fn(async () => ({ dhash: '0f'.repeat(16), width: 640, height: 480 }));
    const onBatch = vi.fn();
    const indexer = new MetadataIndexer(db, (sha) => join(root, `${sha[0]}.jpg`), fingerprint, onBatch, 2);

    await indexer.run();
    expect(fingerprint).toHaveBeenCalledTimes(5);
    expect(onBatch).toHaveBeenCalledTimes(3);
    expect(db.list().every((row) => row.dhash === '0f'.repeat(16))).toBe(true);
    // These files have no EXIF, so the size comes from the decoded picture.
    expect(db.list()[0]).toMatchObject({ width: 640, height: 480 });

    await indexer.run();
    expect(fingerprint).toHaveBeenCalledTimes(5);
  });

  it('records a photo even when fingerprinting fails, so it is not retried forever', async () => {
    writeFileSync(join(root, 'a.jpg'), 'x');
    insert('a'.repeat(64), 'a.jpg');
    const indexer = new MetadataIndexer(db, () => join(root, 'a.jpg'), async () => Promise.reject(new Error('codec')));
    await indexer.run();
    expect(db.needingMetadata(10)).toEqual([]);
    expect(db.list()[0]?.dhash).toBeNull();
  });

  it('runs one pass at a time and picks up photos added meanwhile', async () => {
    writeFileSync(join(root, 'a.jpg'), 'x');
    insert('a'.repeat(64), 'a.jpg');
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const fingerprint = vi.fn(async () => {
      await gate;
      return { dhash: '0'.repeat(32), width: null, height: null };
    });
    const indexer = new MetadataIndexer(db, () => join(root, 'a.jpg'), fingerprint);
    const first = indexer.run();
    insert('b'.repeat(64), 'a.jpg-copy');
    const second = indexer.run();
    release();
    await Promise.all([first, second]);
    expect(fingerprint).toHaveBeenCalledTimes(2);
  });
});
