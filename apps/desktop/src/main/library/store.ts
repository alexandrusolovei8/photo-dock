import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { access, mkdir, rename, rm, stat } from 'node:fs/promises';
import { join, parse, posix } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { sanitizeFileName } from '@photodock/shared';
import type { Album, LibraryItem, LibrarySummary, RescanResult } from '../../shared-types';
import type { LibraryDatabase, ReviewPatch } from './database';
import { folderFor, readExifDate, resolveTakenAt } from './dates';
import { hashFile, HashingStream } from './hash';
import { findSimilarGroups } from './similar';

export class HashMismatchError extends Error {
  constructor(
    readonly expected: string,
    readonly actual: string,
  ) {
    super(`The file arrived damaged: expected hash ${expected}, got ${actual}.`);
    this.name = 'HashMismatchError';
  }
}

export interface IngestMeta {
  /** Hash the phone computed before sending. */
  sha256: string;
  fileName: string;
  /** Capture time reported by the phone gallery (ms since epoch). */
  createdAt?: number;
  assetId?: string;
  device?: string;
}

export interface IngestResult {
  sha256: string;
  status: 'stored' | 'duplicate';
  relativePath: string;
}

export interface VerifyResult {
  verified: string[];
  missing: string[];
}

export interface CheckResult {
  /** Indexed, and the file is still on disk. */
  stored: string[];
  /** Sent to the trash by the user: the phone should not send them again. */
  trashed: string[];
}

export interface TrashOutcome {
  removed: string[];
  /** Files the system could not move to the trash. They stay in the library. */
  failed: string[];
}

const VIDEO_EXTENSIONS = /\.(mp4|mov|m4v|3gp|avi|mkv|webm)$/i;

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

/**
 * Stores incoming files in `<root>/YYYY/MM/` and keeps the index in sync.
 *
 * Safety rules:
 * - A file is written to `<root>/.incoming/` first and only moved into the library
 *   once its hash matches the one the phone sent.
 * - After the move, the stored copy is read back and hashed again.
 * - Originals are never modified.
 */
export class LibraryStore {
  private readonly incoming: string;

  constructor(
    readonly root: string,
    private readonly db: LibraryDatabase,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.incoming = join(root, '.incoming');
  }

  /**
   * What the phone should do with each photo. A file that was deleted outside the app counts as not
   * stored, so the phone sends it again.
   */
  async check(sha256s: string[]): Promise<CheckResult> {
    const present = await Promise.all(
      sha256s.map(async (sha256) => {
        const row = this.db.get(sha256);
        return row !== undefined && (await exists(this.absolute(row.relativePath)));
      }),
    );
    return { stored: sha256s.filter((_, i) => present[i]), trashed: this.db.trashed(sha256s) };
  }

  async ingest(source: Readable, meta: IngestMeta): Promise<IngestResult> {
    const known = this.db.get(meta.sha256);
    if (known && (await exists(this.absolute(known.relativePath)))) {
      source.resume(); // Drain the request: we already have this file.
      return { sha256: meta.sha256, status: 'duplicate', relativePath: known.relativePath };
    }

    await mkdir(this.incoming, { recursive: true });
    const tempPath = join(this.incoming, `${randomUUID()}.part`);
    try {
      const hashing = new HashingStream();
      await pipeline(source, hashing, createWriteStream(tempPath, { flags: 'wx' }));
      const actual = hashing.digest();
      if (actual !== meta.sha256) throw new HashMismatchError(meta.sha256, actual);

      const takenAt = resolveTakenAt(await readExifDate(tempPath), meta.createdAt, this.now());
      const folder = folderFor(takenAt.date);
      await mkdir(join(this.root, ...folder.split('/')), { recursive: true });
      // Picking a free name and moving the file must not interleave with another upload,
      // or two files called IMG_0001.jpg could both pick the same name.
      const relativePath = await this.exclusive(async () => {
        const name = await this.freeName(folder, sanitizeFileName(meta.fileName), meta.sha256);
        await rename(tempPath, this.absolute(name));
        return name;
      });
      const finalPath = this.absolute(relativePath);

      // Read the stored copy back: this is the check that allows deleting from the phone.
      const stored = await hashFile(finalPath);
      if (stored !== meta.sha256) {
        await rm(finalPath, { force: true });
        throw new HashMismatchError(meta.sha256, stored);
      }

      const now = this.now().getTime();
      const inserted = this.db.insert({
        sha256: meta.sha256,
        relativePath,
        size: hashing.bytes,
        originalName: meta.fileName,
        takenAt: takenAt.date.getTime(),
        takenAtSource: takenAt.source,
        sourceDevice: meta.device ?? null,
        sourceAssetId: meta.assetId ?? null,
        importedAt: now,
        verifiedAt: now,
      });
      if (!inserted) {
        const indexed = this.db.get(meta.sha256);
        if (indexed && indexed.relativePath !== relativePath && (await exists(this.absolute(indexed.relativePath)))) {
          // The same file arrived twice at the same time: keep the first copy.
          await rm(finalPath, { force: true });
          return { sha256: meta.sha256, status: 'duplicate', relativePath: indexed.relativePath };
        }
        // The indexed file was deleted outside the app: this copy replaces it.
        this.db.relocate(meta.sha256, relativePath, now);
      }
      return { sha256: meta.sha256, status: 'stored', relativePath };
    } finally {
      await rm(tempPath, { force: true });
    }
  }

  /**
   * Re-reads each stored file from disk and checks its hash. Only hashes returned in
   * `verified` are safe to delete from the phone.
   */
  async verify(sha256s: string[]): Promise<VerifyResult> {
    const verified: string[] = [];
    const missing: string[] = [];
    for (const sha256 of sha256s) {
      const row = this.db.get(sha256);
      const path = row && this.absolute(row.relativePath);
      const ok = path !== undefined && (await exists(path)) && (await hashFile(path)) === sha256;
      if (ok) {
        this.db.markVerified(sha256, this.now().getTime());
        verified.push(sha256);
      } else {
        missing.push(sha256);
      }
    }
    return { verified, missing };
  }

  summary(): LibrarySummary {
    return { root: this.root, ...this.db.summary() };
  }

  /** Everything in the library, newest first, as the UI needs it. */
  list(): LibraryItem[] {
    return this.db.list().map((row) => ({
      sha256: row.sha256,
      relativePath: row.relativePath,
      fileName: row.relativePath.slice(row.relativePath.lastIndexOf('/') + 1),
      takenAt: row.takenAt,
      size: row.size,
      kind: VIDEO_EXTENSIONS.test(row.relativePath) ? 'video' : 'photo',
      latitude: row.latitude ?? null,
      longitude: row.longitude ?? null,
      camera: row.camera ?? null,
      width: row.width ?? null,
      height: row.height ?? null,
      lens: row.lens ?? null,
      aperture: row.aperture ?? null,
      exposureSeconds: row.exposureSeconds ?? null,
      iso: row.iso ?? null,
      focalLength: row.focalLength ?? null,
      decision: row.decision ?? null,
      favorite: row.favorite === 1,
    }));
  }

  /** Records review decisions (keep, discard, favorite). */
  setReview(sha256s: string[], patch: ReviewPatch): string[] {
    return this.db.setReview(sha256s, patch, this.now().getTime());
  }

  listAlbums(): Album[] {
    return this.db.listAlbums();
  }

  createAlbum(name: string, sha256s: string[]): number {
    return this.db.createAlbum(cleanAlbumName(name), sha256s, this.now().getTime());
  }

  addToAlbum(id: number, sha256s: string[]): void {
    this.requireAlbum(id);
    this.db.addToAlbum(id, sha256s, this.now().getTime());
  }

  removeFromAlbum(id: number, sha256s: string[]): void {
    this.requireAlbum(id);
    this.db.removeFromAlbum(id, sha256s);
  }

  renameAlbum(id: number, name: string): void {
    this.requireAlbum(id);
    this.db.renameAlbum(id, cleanAlbumName(name));
  }

  deleteAlbum(id: number): void {
    this.db.deleteAlbum(id);
  }

  private requireAlbum(id: number): void {
    if (!this.db.albumExists(id)) throw new Error('That album no longer exists.');
  }

  /** Photos that look alike, as groups of hashes. */
  similarGroups(): string[][] {
    const fingerprinted = this.db
      .list()
      .filter((row): row is typeof row & { dhash: string } => typeof row.dhash === 'string')
      .map((row) => ({ sha256: row.sha256, dhash: row.dhash, takenAt: row.takenAt }));
    return findSimilarGroups(fingerprinted);
  }

  /**
   * Moves files to the system trash (recoverable) and removes them from the index, remembering
   * their hashes so the phone does not send them back. One file that cannot be moved (open in
   * another program, for example) does not stop the rest.
   * `trash` is injected so tests do not touch the real trash.
   */
  async moveToTrash(sha256s: string[], trash: (path: string) => Promise<void>): Promise<TrashOutcome> {
    const removed: string[] = [];
    const failed: string[] = [];
    for (const sha256 of sha256s) {
      const row = this.db.get(sha256);
      if (!row) continue;
      const path = this.absolute(row.relativePath);
      try {
        if (await exists(path)) await trash(path);
      } catch {
        failed.push(sha256);
        continue;
      }
      this.db.removeAsTrashed(sha256, this.now().getTime());
      removed.push(sha256);
    }
    return { removed, failed };
  }

  /** Lets the phone send trashed photos again. Returns how many were being skipped. */
  allowTrashedAgain(): number {
    return this.db.clearTrashed();
  }

  /** Looks for indexed photos whose file is gone from disk. Changes nothing. */
  async rescan(): Promise<RescanResult> {
    const rows = this.db.paths();
    if (rows.length > 0) await this.requireRoot();
    const missing: string[] = [];
    for (const { sha256, relativePath } of rows) {
      if (!(await exists(this.absolute(relativePath)))) missing.push(sha256);
    }
    return { checked: rows.length, missing };
  }

  /**
   * Drops photos from the index whose file is gone; any that turned up again are left alone.
   * No tombstone: the user did not trash them here, so the phone may send them again.
   */
  async forgetMissing(sha256s: string[]): Promise<string[]> {
    await this.requireRoot();
    const forgotten: string[] = [];
    for (const sha256 of sha256s) {
      const row = this.db.get(sha256);
      if (!row || (await exists(this.absolute(row.relativePath)))) continue;
      this.db.remove(sha256);
      forgotten.push(sha256);
    }
    return forgotten;
  }

  /** An unplugged drive makes every photo look deleted. Never clean up the index in that case. */
  private async requireRoot(): Promise<void> {
    if (!(await exists(this.root))) {
      throw new Error(`The library folder is not available: ${this.root}. Reconnect the drive and try again.`);
    }
  }

  /** Absolute path of a stored file, or undefined if it is not in the library. */
  pathOf(sha256: string): string | undefined {
    const row = this.db.get(sha256);
    return row && this.absolute(row.relativePath);
  }

  private absolute(relativePath: string): string {
    return join(this.root, ...relativePath.split('/'));
  }

  /** `IMG_1.jpg`, then `IMG_1 (1).jpg`, `IMG_1 (2).jpg`… inside the folder. */
  private naming: Promise<unknown> = Promise.resolve();

  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.naming.then(task, task);
    this.naming = run.catch(() => undefined);
    return run;
  }

  private async freeName(folder: string, fileName: string, sha256: string): Promise<string> {
    const { name, ext } = parse(fileName);
    for (let i = 0; ; i++) {
      const candidate = posix.join(folder, i === 0 ? fileName : `${name} (${i})${ext}`);
      const taken = await stat(this.absolute(candidate)).then(
        () => true,
        () => false,
      );
      // A path can also belong to another photo whose file is missing.
      if (!taken && (this.db.ownerOf(candidate) ?? sha256) === sha256) return candidate;
    }
  }
}

/** Album names are shown in the UI and used as folder names on export: keep them short and printable. */
export function cleanAlbumName(name: string): string {
  const clean = name.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!clean) throw new Error('Album names cannot be empty.');
  return clean;
}
