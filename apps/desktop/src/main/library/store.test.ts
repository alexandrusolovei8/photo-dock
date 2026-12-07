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

  it('gives different photos with the same name different files when they arrive at once', async () => {
    const photos = Array.from({ length: 6 }, (_, i) => Buffer.from(`photo number ${i}`));
    const results = await Promise.all(photos.map((p) => upload(p, 'IMG_0001.jpg')));
    expect(results.every((r) => r.status === 'stored')).toBe(true);
    expect(new Set(results.map((r) => r.relativePath)).size).toBe(6);
    for (const [i, r] of results.entries()) {
      expect(readFileSync(join(root, 'library', r.relativePath))).toEqual(photos[i]);
    }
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

describe('LibraryStore.moveToTrash', () => {
  it('trashes the file and forgets it, so it can be imported again later', async () => {
    const data = Buffer.from('to trash');
    await upload(data, 'old.jpg');
    const trashed: string[] = [];
    const removed = await store.moveToTrash([sha(data), 'f'.repeat(64)], async (path) => {
      trashed.push(path);
    });
    expect(removed).toEqual([sha(data)]);
    expect(trashed).toEqual([join(root, 'library', '2024', '07', 'old.jpg')]);
    expect(db.get(sha(data))).toBeUndefined();
  });
});

describe('LibraryStore.similarGroups', () => {
  it('groups photos whose fingerprints are close', async () => {
    const a = Buffer.from('a');
    const b = Buffer.from('b');
    const c = Buffer.from('c');
    for (const [data, name] of [[a, 'a.jpg'], [b, 'b.jpg'], [c, 'c.jpg']] as const) await upload(data, name);
    const meta = { latitude: null, longitude: null, camera: null, width: null, height: null };
    db.saveMetadata(sha(a), { ...meta, dhash: '0'.repeat(32) });
    db.saveMetadata(sha(b), { ...meta, dhash: '0'.repeat(31) + '1' });
    db.saveMetadata(sha(c), { ...meta, dhash: 'f'.repeat(32) });
    expect(store.similarGroups()).toHaveLength(1);
    expect(new Set(store.similarGroups()[0])).toEqual(new Set([sha(a), sha(b)]));
  });
});

describe('LibraryStore review', () => {
  it('starts unreviewed and records keep, discard and favorite independently', async () => {
    const data = Buffer.from('to review');
    await upload(data);
    const item = () => store.list()[0]!;
    expect(item()).toMatchObject({ decision: null, favorite: false });

    store.setReview([sha(data)], { favorite: true });
    expect(item()).toMatchObject({ decision: null, favorite: true });

    store.setReview([sha(data)], { decision: 'discard' });
    expect(item()).toMatchObject({ decision: 'discard', favorite: true });

    store.setReview([sha(data)], { decision: null, favorite: false });
    expect(item()).toMatchObject({ decision: null, favorite: false });
  });

  it('ignores photos that are not in the library', () => {
    expect(store.setReview(['f'.repeat(64)], { decision: 'keep' })).toEqual([]);
  });

  it('forgets the review when the photo is trashed', async () => {
    const data = Buffer.from('discarded');
    await upload(data);
    store.setReview([sha(data)], { decision: 'discard' });
    await store.moveToTrash([sha(data)], async () => {});
    expect(db.review(sha(data))).toEqual({ decision: null, favorite: false });
  });
});

describe('LibraryStore albums', () => {
  it('creates albums that point at photos without copying them', async () => {
    const older = Buffer.from('older');
    const newer = Buffer.from('newer');
    await store.ingest(Readable.from([newer]), { sha256: sha(newer), fileName: 'b.jpg', createdAt: july2024 + 1000 });
    await upload(older, 'a.jpg');
    const id = store.createAlbum('  Summer\n in   Valencia ', [sha(newer), sha(older), 'f'.repeat(64)]);
    expect(store.listAlbums()).toEqual([
      { id, name: 'Summer in Valencia', createdAt: now.getTime(), members: [sha(older), sha(newer)] },
    ]);
    expect(readdirSync(join(root, 'library', '2024', '07'))).toHaveLength(2);
  });

  it('adds, removes, renames and deletes, leaving the photos alone', async () => {
    const a = Buffer.from('a');
    const b = Buffer.from('b');
    await upload(a, 'a.jpg');
    await upload(b, 'b.jpg');
    const id = store.createAlbum('Trip', [sha(a)]);
    store.addToAlbum(id, [sha(a), sha(b)]);
    expect(store.listAlbums()[0]!.members).toHaveLength(2);
    store.removeFromAlbum(id, [sha(a)]);
    store.renameAlbum(id, 'Best of the trip');
    expect(store.listAlbums()[0]).toMatchObject({ name: 'Best of the trip', members: [sha(b)] });
    store.deleteAlbum(id);
    expect(store.listAlbums()).toEqual([]);
    expect(store.list()).toHaveLength(2);
  });

  it('drops a photo from its albums when it is trashed', async () => {
    const a = Buffer.from('a');
    await upload(a, 'a.jpg');
    const id = store.createAlbum('Trip', [sha(a)]);
    await store.moveToTrash([sha(a)], async () => {});
    expect(store.listAlbums()).toEqual([{ id, name: 'Trip', createdAt: now.getTime(), members: [] }]);
  });

  it('refuses empty names and unknown albums', () => {
    expect(() => store.createAlbum('   ', [])).toThrow(/empty/);
    expect(() => store.addToAlbum(999, [])).toThrow(/no longer exists/);
  });
});
