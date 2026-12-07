import { constants } from 'node:fs';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { basename, join, parse } from 'node:path';
import { sanitizeFileName } from '@photodock/shared';
import { hashFile } from './hash';

export interface ExportSource {
  sha256: string;
  /** Absolute path of the photo in the library. */
  path: string;
}

export interface ExportResult {
  folder: string;
  copied: number;
  /** Photos that could not be copied or whose copy did not match. */
  failed: number;
}

/** Creates `<parent>/<name>`, or `<name> (2)`, `<name> (3)`… if it exists. Never reuses a folder. */
async function freshFolder(parent: string, name: string): Promise<string> {
  for (let i = 1; ; i++) {
    const folder = join(parent, i === 1 ? name : `${name} (${i})`);
    try {
      await mkdir(folder);
      return folder;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
}

/**
 * Copies an album's photos into a new, ordinary folder, for sharing or keeping apart.
 * The library is never modified. Each copy is read back and compared by hash.
 */
export async function exportAlbum(albumName: string, sources: ExportSource[], parent: string): Promise<ExportResult> {
  const folder = await freshFolder(parent, sanitizeFileName(albumName));
  const used = new Set<string>();
  let copied = 0;
  let failed = 0;
  for (const source of sources) {
    const { name, ext } = parse(sanitizeFileName(basename(source.path)));
    let fileName = `${name}${ext}`;
    for (let i = 1; used.has(fileName.toLowerCase()); i++) fileName = `${name} (${i})${ext}`;
    used.add(fileName.toLowerCase());
    const target = join(folder, fileName);
    try {
      await copyFile(source.path, target, constants.COPYFILE_EXCL);
      if ((await hashFile(target)) !== source.sha256) throw new Error('Copy does not match the original.');
      copied++;
    } catch {
      await rm(target, { force: true });
      failed++;
    }
  }
  return { folder, copied, failed };
}
