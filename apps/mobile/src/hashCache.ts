import { File, Paths } from 'expo-file-system';
import type { HashedItem } from './core/importer';

type Entries = Record<string, HashedItem>;

/**
 * Remembers each photo's hash so the next import does not re-read the whole gallery.
 * Keyed by gallery id + modification time, so an edited photo is hashed again.
 */
export class HashCache {
  private constructor(
    private readonly file: File,
    private entries: Entries,
  ) {}

  static async load(): Promise<HashCache> {
    const file = new File(Paths.document, 'hash-cache.json');
    let entries: Entries = {};
    if (file.exists) {
      try {
        entries = JSON.parse(await file.text()) as Entries;
      } catch {
        entries = {}; // A broken cache is only a slower next run.
      }
    }
    return new HashCache(file, entries);
  }

  private key(id: string, modifiedAt: number | undefined) {
    return `${id}|${modifiedAt ?? 0}`;
  }

  get(id: string, modifiedAt: number | undefined): HashedItem | undefined {
    return this.entries[this.key(id, modifiedAt)];
  }

  set(id: string, modifiedAt: number | undefined, value: HashedItem): void {
    this.entries[this.key(id, modifiedAt)] = value;
  }

  /** Drops entries for photos that are no longer in the gallery. */
  prune(keepIds: Set<string>): void {
    for (const key of Object.keys(this.entries)) {
      if (!keepIds.has(key.slice(0, key.lastIndexOf('|')))) delete this.entries[key];
    }
  }

  async save(): Promise<void> {
    if (!this.file.exists) this.file.create();
    await this.file.write(JSON.stringify(this.entries));
  }
}
