import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LibraryDatabase, type AssetMetadata } from './database';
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

const noMetadata: AssetMetadata = {
  latitude: null,
  longitude: null,
  camera: null,
  width: null,
  height: null,
  lens: null,
  aperture: null,
  exposureSeconds: null,
  iso: null,
  focalLength: null,
  dhash: null,
};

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
    expect(db.summary()).toEqual({ count: 1, totalBytes: data.length, trashedCount: 0 });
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
    expect(again.summary()).toEqual({ count: 0, totalBytes: 0, trashedCount: 0 });
    again.close();
  });
});

describe('LibraryStore.moveToTrash', () => {
  it('trashes the file and forgets it, so it can be imported again later', async () => {
    const data = Buffer.from('to trash');
    await upload(data, 'old.jpg');
    const trashed: string[] = [];
    const result = await store.moveToTrash([sha(data), 'f'.repeat(64)], async (path) => {
      trashed.push(path);
    });
    expect(result).toEqual({ removed: [sha(data)], failed: [] });
    expect(trashed).toEqual([join(root, 'library', '2024', '07', 'old.jpg')]);
    expect(db.get(sha(data))).toBeUndefined();
  });

  it('keeps going when one file cannot be moved, and leaves that one in the library', async () => {
    const locked = Buffer.from('locked');
    const free = Buffer.from('free');
    await upload(locked, 'locked.jpg');
    await upload(free, 'free.jpg');
    const result = await store.moveToTrash([sha(locked), sha(free)], async (path) => {
      if (path.endsWith('locked.jpg')) throw new Error('in use');
    });
    expect(result).toEqual({ removed: [sha(free)], failed: [sha(locked)] });
    expect(store.list().map((item) => item.fileName)).toEqual(['locked.jpg']);
    expect(await store.check([sha(locked)])).toEqual({ stored: [sha(locked)], trashed: [] });
  });
});

describe('trash tombstones', () => {
  const trash = async (path: string) => rmSync(path);

  it('tells the phone not to send a trashed photo again, without claiming it is stored', async () => {
    const data = Buffer.from('trashed on purpose');
    await upload(data);
    await store.moveToTrash([sha(data)], trash);
    expect(await store.check([sha(data), 'f'.repeat(64)])).toEqual({ stored: [], trashed: [sha(data)] });
    // The phone must never delete its copy of a photo the computer threw away.
    expect(await store.verify([sha(data)])).toEqual({ verified: [], missing: [sha(data)] });
    expect(store.summary().trashedCount).toBe(1);
  });

  it('survives restarting the app', async () => {
    const data = Buffer.from('trashed');
    await upload(data);
    await store.moveToTrash([sha(data)], trash);
    const reopened = new LibraryDatabase(join(root, 'test.db'));
    expect(reopened.trashed([sha(data)])).toEqual([sha(data)]);
    reopened.close();
  });

  it('forgets the tombstone when the user allows it, or when the photo is stored again', async () => {
    const a = Buffer.from('a');
    const b = Buffer.from('b');
    await upload(a, 'a.jpg');
    await upload(b, 'b.jpg');
    await store.moveToTrash([sha(a), sha(b)], trash);
    expect(await upload(a, 'a.jpg')).toMatchObject({ status: 'stored' });
    expect((await store.check([sha(a), sha(b)])).trashed).toEqual([sha(b)]);
    expect(store.allowTrashedAgain()).toBe(1);
    expect((await store.check([sha(b)])).trashed).toEqual([]);
  });
});

describe('files deleted outside the app', () => {
  const fileOf = (name: string) => join(root, 'library', '2024', '07', name);

  it('asks the phone for them again and keeps their albums and review', async () => {
    const data = Buffer.from('deleted in the file explorer');
    await upload(data, 'a.jpg');
    const album = store.createAlbum('Trip', [sha(data)]);
    store.setReview([sha(data)], { favorite: true });
    rmSync(fileOf('a.jpg'));

    expect(await store.check([sha(data)])).toEqual({ stored: [], trashed: [] });
    expect(await upload(data, 'a.jpg')).toEqual({ sha256: sha(data), status: 'stored', relativePath: '2024/07/a.jpg' });
    expect(readFileSync(fileOf('a.jpg'))).toEqual(data);
    expect((await store.verify([sha(data)])).verified).toEqual([sha(data)]);
    expect(store.list()[0]).toMatchObject({ favorite: true });
    expect(store.listAlbums()[0]).toMatchObject({ id: album, members: [sha(data)] });
  });

  it('does not give their path to a different photo', async () => {
    const gone = Buffer.from('gone');
    const other = Buffer.from('other');
    await upload(gone, 'IMG.jpg');
    rmSync(fileOf('IMG.jpg'));
    expect(await upload(other, 'IMG.jpg')).toMatchObject({ status: 'stored', relativePath: '2024/07/IMG (1).jpg' });
    expect(store.summary().count).toBe(2);
  });

  it('finds them with a rescan and forgets only the ones that are really gone', async () => {
    const gone = Buffer.from('gone');
    const here = Buffer.from('here');
    await upload(gone, 'gone.jpg');
    await upload(here, 'here.jpg');
    rmSync(fileOf('gone.jpg'));
    expect(await store.rescan()).toEqual({ checked: 2, missing: [sha(gone)] });
    expect(store.summary().count).toBe(2); // Looking changes nothing.
    expect(await store.forgetMissing([sha(gone), sha(here)])).toEqual([sha(gone)]);
    expect(existsSync(fileOf('here.jpg'))).toBe(true);
    // Not trashed from the app, so the phone may send it again.
    expect(await store.check([sha(gone)])).toEqual({ stored: [], trashed: [] });
  });

  it('refuses to clean up while the whole library folder is unavailable', async () => {
    const data = Buffer.from('on an external drive');
    await upload(data);
    renameSync(join(root, 'library'), join(root, 'unplugged'));
    await expect(store.rescan()).rejects.toThrow(/not available/);
    await expect(store.forgetMissing([sha(data)])).rejects.toThrow(/not available/);
    expect(store.summary().count).toBe(1);
  });

  it('has nothing to complain about in a brand-new library', async () => {
    expect(await store.rescan()).toEqual({ checked: 0, missing: [] });
  });
});

describe('photo metadata', () => {
  it('reaches the UI, and a later pass that finds nothing does not erase it', async () => {
    const data = Buffer.from('with exif');
    await upload(data);
    const known = { camera: 'Pixel 8', width: 3000, height: 4000, lens: '6.9mm', aperture: 1.7, exposureSeconds: 0.004, iso: 64, focalLength: 6.9 };
    db.saveMetadata(sha(data), { ...noMetadata, ...known });
    expect(store.list()[0]).toMatchObject(known);
    db.saveMetadata(sha(data), noMetadata);
    expect(store.list()[0]).toMatchObject(known);
  });
});

describe('LibraryStore.similarGroups', () => {
  it('groups photos whose fingerprints are close', async () => {
    const a = Buffer.from('a');
    const b = Buffer.from('b');
    const c = Buffer.from('c');
    for (const [data, name] of [[a, 'a.jpg'], [b, 'b.jpg'], [c, 'c.jpg']] as const) await upload(data, name);
    const meta = noMetadata;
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
