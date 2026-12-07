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
];

const COLUMNS = `sha256, relative_path AS relativePath, size, original_name AS originalName,
  taken_at AS takenAt, taken_at_source AS takenAtSource, source_device AS sourceDevice,
  source_asset_id AS sourceAssetId, imported_at AS importedAt, verified_at AS verifiedAt`;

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

  /** Inserts a new asset. Returns false if an asset with the same hash already exists. */
  insert(row: AssetRow): boolean {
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

  /** Every asset, newest capture first. */
  list(): AssetRow[] {
    return this.db.prepare(`SELECT ${COLUMNS} FROM assets ORDER BY taken_at DESC, imported_at DESC`).all() as unknown as AssetRow[];
  }

  markVerified(sha256: string, at: number): void {
    this.db.prepare('UPDATE assets SET verified_at = ? WHERE sha256 = ?').run(at, sha256);
  }

  summary(): { count: number; totalBytes: number } {
    const row = this.db.prepare('SELECT COUNT(*) AS count, COALESCE(SUM(size), 0) AS totalBytes FROM assets').get() as {
      count: number;
      totalBytes: number;
    };
    return { count: Number(row.count), totalBytes: Number(row.totalBytes) };
  }

  close(): void {
    this.db.close();
  }
}
