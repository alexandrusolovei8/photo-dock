import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LibraryDatabase } from './database';
import { HashMismatchError, LibraryStore } from './store';

const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const now = new Date(2026, 11, 7, 12, 0, 0);
const july2024 = new Date(2024, 6, 14, 10, 30).getTime();

let root: string;
let db: LibraryDatabase;
let store: LibraryStore;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'photodock-'));
  db = new LibraryDatabase(join(root, 'test.db'));
  store = new LibraryStore(join(root, 'library'), db, () => now);
});

afterEach(async () => {
  db.close();
  await rm(root, { recursive: true, force: true });
});

function upload(data: Buffer, fileName = 'IMG_0001.jpg', overrides: { sha256?: string } = {}) {
  return store.ingest(Readable.from([data]), {
    sha256: overrides.sha256 ?? sha(data),
    fileName,
    createdAt: july2024,
    device: 'Pixel 8',
  });
}

describe('LibraryStore.ingest', () => {
  it('stores the file under Year/Month and indexes it', async () => {
    const data = Buffer.from('fake photo bytes');
    const result = await upload(data);
    expect(result).toEqual({ sha256: sha(data), status: 'stored', relativePath: '2024/07/IMG_0001.jpg' });
    expect(readFileSync(join(root, 'library', '2024', '07', 'IMG_0001.jpg'))).toEqual(data);
    expect(db.get(sha(data))).toMatchObject({ size: data.length, takenAtSource: 'phone', verifiedAt: now.getTime() });
  });

  it('rejects a damaged file and leaves nothing behind', async () => {
    const data = Buffer.from('original');
    await expect(upload(data, 'a.jpg', { sha256: sha(Buffer.from('other')) })).rejects.toBeInstanceOf(
      HashMismatchError,
    );
    expect(db.summary().count).toBe(0);
    expect(readdirSync(join(root, 'library', '.incoming'))).toEqual([]);
  });

  it('does not store the same photo twice', async () => {
    const data = Buffer.from('same bytes');
    await upload(data, 'first.jpg');
    const second = await upload(data, 'renamed.jpg');
    expect(second).toMatchObject({ status: 'duplicate', relativePath: '2024/07/first.jpg' });
    expect(db.summary()).toEqual({ count: 1, totalBytes: data.length });
  });

  it('keeps different photos that share a file name', async () => {
    await upload(Buffer.from('one'), 'IMG.jpg');
    const second = await upload(Buffer.from('two'), 'IMG.jpg');
    expect(second.relativePath).toBe('2024/07/IMG (1).jpg');
  });

  it('cleans dangerous file names', async () => {
    const result = await upload(Buffer.from('x'), '../../evil.jpg');
    expect(result.relativePath).toBe('2024/07/evil.jpg');
  });

  it('handles two identical uploads at the same time', async () => {
    const data = Buffer.from('race');
    const results = await Promise.all([upload(data, 'a.jpg'), upload(data, 'b.jpg')]);
    expect(results.map((r) => r.status).sort()).toEqual(['duplicate', 'stored']);
    expect(db.summary().count).toBe(1);
    expect(readdirSync(join(root, 'library', '2024', '07'))).toHaveLength(1);
  });
});

describe('LibraryStore.verify', () => {
  it('confirms intact copies and refuses unknown or damaged ones', async () => {
    const good = Buffer.from('good');
    const bad = Buffer.from('bad');
    await upload(good, 'good.jpg');
    await upload(bad, 'bad.jpg');
    writeFileSync(join(root, 'library', '2024', '07', 'bad.jpg'), 'corrupted on disk');
    const unknown = 'f'.repeat(64);

    expect(await store.verify([sha(good), sha(bad), unknown])).toEqual({
      verified: [sha(good)],
      missing: [sha(bad), unknown],
    });
  });
});

describe('LibraryDatabase', () => {
  it('survives reopening (migrations run once)', () => {
    const path = join(root, 'reopen.db');
    new LibraryDatabase(path).close();
    const again = new LibraryDatabase(path);
    expect(again.summary()).toEqual({ count: 0, totalBytes: 0 });
    again.close();
  });
});
