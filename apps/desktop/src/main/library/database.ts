import { DatabaseSync } from 'node:sqlite';
import type { TakenAtSource } from './dates';

export interface AssetRow {
  sha256: string;
  relativePath: string;
  size: number;
  originalName: string;
  takenAt: number;
  takenAtSource: TakenAtSource;
  sourceDevice: string | null;
  sourceAssetId: string | null;
  importedAt: number;
  verifiedAt: number | null;
}

/** Schema changes, in order. The database remembers how many it has applied. */
const MIGRATIONS = [
  `CREATE TABLE assets (
     sha256          TEXT PRIMARY KEY,
     relative_path   TEXT NOT NULL UNIQUE,
     size            INTEGER NOT NULL,
     original_name   TEXT NOT NULL,
     taken_at        INTEGER NOT NULL,
     taken_at_source TEXT NOT NULL CHECK (taken_at_source IN ('exif', 'phone', 'import')),
     source_device   TEXT,
     source_asset_id TEXT,
     imported_at     INTEGER NOT NULL,
     verified_at     INTEGER
   );
   CREATE INDEX assets_taken_at ON assets (taken_at);`,
  // Phase 2: place, camera and a visual fingerprint for finding similar photos.
  `CREATE TABLE asset_metadata (
     sha256    TEXT PRIMARY KEY REFERENCES assets (sha256) ON DELETE CASCADE,
     version   INTEGER NOT NULL,
     latitude  REAL,
     longitude REAL,
     camera    TEXT,
     width     INTEGER,
     height    INTEGER,
     dhash     TEXT
   );`,
  // Review: what the user decided about each photo. A discarded photo stays on disk
  // until the user empties the discard pile, so every decision can be undone.
  `CREATE TABLE asset_review (
     sha256      TEXT PRIMARY KEY REFERENCES assets (sha256) ON DELETE CASCADE,
     decision    TEXT CHECK (decision IN ('keep', 'discard')),
     favorite    INTEGER NOT NULL DEFAULT 0,
     reviewed_at INTEGER
   );`,
  // Albums only point at photos: a photo can be in many albums and is never copied.
  `CREATE TABLE albums (
     id         INTEGER PRIMARY KEY AUTOINCREMENT,
     name       TEXT NOT NULL,
     created_at INTEGER NOT NULL
   );
   CREATE TABLE album_assets (
     album_id INTEGER NOT NULL REFERENCES albums (id) ON DELETE CASCADE,
     sha256   TEXT NOT NULL REFERENCES assets (sha256) ON DELETE CASCADE,
     added_at INTEGER NOT NULL,
     PRIMARY KEY (album_id, sha256)
   );
   CREATE INDEX album_assets_sha256 ON album_assets (sha256);`,
  // Tombstones: photos the user sent to the trash on purpose. The phone may still have them, and
  // must not send them back on the next import.
  `CREATE TABLE trashed_hashes (
     sha256        TEXT PRIMARY KEY,
     original_name TEXT NOT NULL,
     trashed_at    INTEGER NOT NULL
   );`,
  // How the photo was taken, for the metadata panel.
  `ALTER TABLE asset_metadata ADD COLUMN lens TEXT;
   ALTER TABLE asset_metadata ADD COLUMN aperture REAL;
   ALTER TABLE asset_metadata ADD COLUMN exposure_seconds REAL;
   ALTER TABLE asset_metadata ADD COLUMN iso INTEGER;
   ALTER TABLE asset_metadata ADD COLUMN focal_length REAL;`,
];

export interface AlbumRow {
  id: number;
  name: string;
  createdAt: number;
  /** Photos in the album, oldest capture first. */
  members: string[];
}

export type ReviewDecision = 'keep' | 'discard';

export interface ReviewPatch {
  /** `null` puts the photo back in the "to review" queue. */
  decision?: ReviewDecision | null;
  favorite?: boolean;
}

export interface AssetReview {
  decision: ReviewDecision | null;
  favorite: boolean;
}

/** Bump when metadata extraction improves, so existing photos are processed again. */
export const METADATA_VERSION = 2;

export interface AssetMetadata {
  latitude: number | null;
  longitude: number | null;
  camera: string | null;
  /** Size as displayed, after applying the EXIF orientation. */
  width: number | null;
  height: number | null;
  lens: string | null;
  /** The f-number: 1.8 for f/1.8. */
  aperture: number | null;
  exposureSeconds: number | null;
  iso: number | null;
  /** In millimetres. */
  focalLength: number | null;
  /** 16 hex characters; see `similar.ts`. */
  dhash: string | null;
}

export type AssetWithMetadata = AssetRow &
  Partial<AssetMetadata> & { decision: ReviewDecision | null; favorite: number | null };

const COLUMNS = `sha256, relative_path AS relativePath, size, original_name AS originalName,
  taken_at AS takenAt, taken_at_source AS takenAtSource, source_device AS sourceDevice,
  source_asset_id AS sourceAssetId, imported_at AS importedAt, verified_at AS verifiedAt`;

const PREFIXED_COLUMNS = `a.sha256, a.relative_path AS relativePath, a.size, a.original_name AS originalName,
  a.taken_at AS takenAt, a.taken_at_source AS takenAtSource, a.source_device AS sourceDevice,
  a.source_asset_id AS sourceAssetId, a.imported_at AS importedAt, a.verified_at AS verifiedAt`;

/**
 * The library index. Uses Node's built-in SQLite, so there is no native module
 * to rebuild for Electron.
 */
export class LibraryDatabase {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    this.migrate();
  }

  private migrate(): void {
    const { user_version: version } = this.db.prepare('PRAGMA user_version').get() as { user_version: number };
    for (let i = version; i < MIGRATIONS.length; i++) {
      this.db.exec('BEGIN');
      try {
        this.db.exec(MIGRATIONS[i]!);
        this.db.exec(`PRAGMA user_version = ${i + 1}`);
        this.db.exec('COMMIT');
      } catch (error) {
        this.db.exec('ROLLBACK');
        throw error;
      }
    }
  }

  get(sha256: string): AssetRow | undefined {
    return this.db.prepare(`SELECT ${COLUMNS} FROM assets WHERE sha256 = ?`).get(sha256) as AssetRow | undefined;
  }

  /** Which of these hashes are already in the library. */
  existing(sha256s: string[]): string[] {
    const statement = this.db.prepare('SELECT 1 FROM assets WHERE sha256 = ?');
    return sha256s.filter((sha) => statement.get(sha) !== undefined);
  }

  /**
   * Inserts a new asset. Returns false if an asset with the same hash already exists.
   * Storing a photo again also forgets that it was once trashed.
   */
  insert(row: AssetRow): boolean {
    return this.transaction(() => {
      this.db.prepare('DELETE FROM trashed_hashes WHERE sha256 = ?').run(row.sha256);
      return this.insertAsset(row);
    });
  }

  private insertAsset(row: AssetRow): boolean {
    const result = this.db
      .prepare(
        `INSERT OR IGNORE INTO assets (sha256, relative_path, size, original_name, taken_at, taken_at_source,
           source_device, source_asset_id, imported_at, verified_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        row.sha256,
        row.relativePath,
        row.size,
        row.originalName,
        row.takenAt,
        row.takenAtSource,
        row.sourceDevice,
        row.sourceAssetId,
        row.importedAt,
        row.verifiedAt,
      );
    return result.changes === 1;
  }

  /** Every asset with its metadata, newest capture first. */
  list(): AssetWithMetadata[] {
    return this.db
      .prepare(
        `SELECT ${PREFIXED_COLUMNS}, m.latitude, m.longitude, m.camera, m.width, m.height, m.dhash,
           m.lens, m.aperture, m.exposure_seconds AS exposureSeconds, m.iso, m.focal_length AS focalLength,
           r.decision, r.favorite
         FROM assets a
         LEFT JOIN asset_metadata m ON m.sha256 = a.sha256
         LEFT JOIN asset_review r ON r.sha256 = a.sha256
         ORDER BY a.taken_at DESC, a.imported_at DESC`,
      )
      .all() as unknown as AssetWithMetadata[];
  }

  /** Assets whose metadata is missing or was extracted by an older version. */
  needingMetadata(limit: number): Pick<AssetRow, 'sha256' | 'relativePath'>[] {
    return this.db
      .prepare(
        `SELECT a.sha256, a.relative_path AS relativePath FROM assets a
         LEFT JOIN asset_metadata m ON m.sha256 = a.sha256
         WHERE m.version IS NULL OR m.version < ?
         ORDER BY a.imported_at DESC LIMIT ?`,
      )
      .all(METADATA_VERSION, limit) as unknown as Pick<AssetRow, 'sha256' | 'relativePath'>[];
  }

  /**
   * Saves what was read from a photo. A file never changes (its hash is its identity), so a value
   * read before is kept when a later pass finds nothing, for example because the disk is unplugged.
   */
  saveMetadata(sha256: string, meta: AssetMetadata): void {
    const columns = ['latitude', 'longitude', 'camera', 'width', 'height', 'dhash'];
    columns.push('lens', 'aperture', 'exposure_seconds', 'iso', 'focal_length');
    this.db
      .prepare(
        `INSERT INTO asset_metadata (sha256, version, ${columns.join(', ')})
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (sha256) DO UPDATE SET version = excluded.version,
           ${columns.map((column) => `${column} = COALESCE(excluded.${column}, ${column})`).join(', ')}`,
      )
      .run(
        sha256,
        METADATA_VERSION,
        meta.latitude,
        meta.longitude,
        meta.camera,
        meta.width,
        meta.height,
        meta.dhash,
        meta.lens,
        meta.aperture,
        meta.exposureSeconds,
        meta.iso,
        meta.focalLength,
      );
  }

  /**
   * Records review decisions. Only the fields present in `patch` change.
   * Returns the hashes that exist in the library (unknown ones are ignored).
   */
  setReview(sha256s: string[], patch: ReviewPatch, at: number): string[] {
    const known = this.existing(sha256s);
    const upsert = this.db.prepare(
      `INSERT INTO asset_review (sha256, decision, favorite, reviewed_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (sha256) DO UPDATE SET
         decision = CASE WHEN ? THEN excluded.decision ELSE decision END,
         favorite = CASE WHEN ? THEN excluded.favorite ELSE favorite END,
         reviewed_at = excluded.reviewed_at`,
    );
    const hasDecision = patch.decision !== undefined ? 1 : 0;
    const hasFavorite = patch.favorite !== undefined ? 1 : 0;
    this.db.exec('BEGIN');
    try {
      for (const sha of known) {
        upsert.run(sha, patch.decision ?? null, patch.favorite ? 1 : 0, at, hasDecision, hasFavorite);
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return known;
  }

  review(sha256: string): AssetReview {
    const row = this.db.prepare('SELECT decision, favorite FROM asset_review WHERE sha256 = ?').get(sha256) as
      | { decision: ReviewDecision | null; favorite: number }
      | undefined;
    return { decision: row?.decision ?? null, favorite: row?.favorite === 1 };
  }

  listAlbums(): AlbumRow[] {
    const albums = this.db
      .prepare('SELECT id, name, created_at AS createdAt FROM albums ORDER BY created_at DESC, id DESC')
      .all() as unknown as Omit<AlbumRow, 'members'>[];
    const members = this.db.prepare(
      `SELECT aa.sha256 FROM album_assets aa JOIN assets a ON a.sha256 = aa.sha256
       WHERE aa.album_id = ? ORDER BY a.taken_at, aa.sha256`,
    );
    return albums.map((album) => ({
      id: Number(album.id),
      name: album.name,
      createdAt: Number(album.createdAt),
      members: (members.all(album.id) as { sha256: string }[]).map((row) => row.sha256),
    }));
  }

  albumExists(id: number): boolean {
    return this.db.prepare('SELECT 1 FROM albums WHERE id = ?').get(id) !== undefined;
  }

  createAlbum(name: string, sha256s: string[], at: number): number {
    return this.transaction(() => {
      const { lastInsertRowid } = this.db.prepare('INSERT INTO albums (name, created_at) VALUES (?, ?)').run(name, at);
      const id = Number(lastInsertRowid);
      this.insertMembers(id, sha256s, at);
      return id;
    });
  }

  addToAlbum(id: number, sha256s: string[], at: number): void {
    this.transaction(() => this.insertMembers(id, sha256s, at));
  }

  removeFromAlbum(id: number, sha256s: string[]): void {
    const statement = this.db.prepare('DELETE FROM album_assets WHERE album_id = ? AND sha256 = ?');
    this.transaction(() => {
      for (const sha of sha256s) statement.run(id, sha);
    });
  }

  renameAlbum(id: number, name: string): void {
    this.db.prepare('UPDATE albums SET name = ? WHERE id = ?').run(name, id);
  }

  /** Deletes the album only; its photos stay in the library. */
  deleteAlbum(id: number): void {
    this.db.prepare('DELETE FROM albums WHERE id = ?').run(id);
  }

  private insertMembers(id: number, sha256s: string[], at: number): void {
    const statement = this.db.prepare('INSERT OR IGNORE INTO album_assets (album_id, sha256, added_at) VALUES (?, ?, ?)');
    for (const sha of this.existing(sha256s)) statement.run(id, sha, at);
  }

  private transaction<T>(work: () => T): T {
    this.db.exec('BEGIN');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  /** Removes an asset from the index (its metadata goes with it). */
  remove(sha256: string): void {
    this.db.prepare('DELETE FROM assets WHERE sha256 = ?').run(sha256);
  }

  /** Removes an asset and leaves a tombstone, so the phone does not send it back. */
  removeAsTrashed(sha256: string, at: number): void {
    this.transaction(() => {
      this.db
        .prepare(
          `INSERT OR REPLACE INTO trashed_hashes (sha256, original_name, trashed_at)
           SELECT sha256, original_name, ? FROM assets WHERE sha256 = ?`,
        )
        .run(at, sha256);
      this.remove(sha256);
    });
  }

  /** Which of these hashes the user sent to the trash. */
  trashed(sha256s: string[]): string[] {
    const statement = this.db.prepare('SELECT 1 FROM trashed_hashes WHERE sha256 = ?');
    return sha256s.filter((sha) => statement.get(sha) !== undefined);
  }

  /** Forgets every tombstone: trashed photos may be imported again. Returns how many there were. */
  clearTrashed(): number {
    return Number(this.db.prepare('DELETE FROM trashed_hashes').run().changes);
  }

  /** The asset indexed at this path, if any. */
  ownerOf(relativePath: string): string | undefined {
    const row = this.db.prepare('SELECT sha256 FROM assets WHERE relative_path = ?').get(relativePath) as
      | { sha256: string }
      | undefined;
    return row?.sha256;
  }

  /** Points an asset whose file had disappeared at its new copy. Albums and review stay as they were. */
  relocate(sha256: string, relativePath: string, at: number): void {
    this.transaction(() => {
      this.db
        .prepare('UPDATE assets SET relative_path = ?, verified_at = ? WHERE sha256 = ?')
        .run(relativePath, at, sha256);
      // The file may have been missing when its metadata was read: read it again.
      this.db.prepare('UPDATE asset_metadata SET version = 0 WHERE sha256 = ?').run(sha256);
    });
  }

  /** Hash and path of every asset, for checking them against the disk. */
  paths(): Pick<AssetRow, 'sha256' | 'relativePath'>[] {
    return this.db.prepare('SELECT sha256, relative_path AS relativePath FROM assets').all() as unknown as Pick<
      AssetRow,
      'sha256' | 'relativePath'
    >[];
  }

  markVerified(sha256: string, at: number): void {
    this.db.prepare('UPDATE assets SET verified_at = ? WHERE sha256 = ?').run(at, sha256);
  }

  summary(): { count: number; totalBytes: number; trashedCount: number } {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS count, COALESCE(SUM(size), 0) AS totalBytes,
           (SELECT COUNT(*) FROM trashed_hashes) AS trashedCount FROM assets`,
      )
      .get() as { count: number; totalBytes: number; trashedCount: number };
    return { count: Number(row.count), totalBytes: Number(row.totalBytes), trashedCount: Number(row.trashedCount) };
  }

  close(): void {
    this.db.close();
  }
}
