/**
 * Import and free-up logic, independent of React Native so it can be unit-tested.
 *
 * The phone never decides on its own that a photo is safe to delete: it only deletes
 * what the computer has just re-read from disk and confirmed (see `freeUpSpace`).
 */
import { MAX_BATCH } from '@photodock/shared';

export interface GalleryItem {
  /** Gallery identifier (content:// on Android, ph:// on iOS). */
  id: string;
  fileName: string;
  /** Capture time in ms since epoch, if the gallery knows it. */
  createdAt?: number;
}

export interface HashedItem {
  sha256: string;
  size: number;
}

export interface ImportDeps {
  hash(item: GalleryItem): Promise<HashedItem>;
  /** Which of these hashes the computer already has, and which ones the user trashed there. */
  checkStored(sha256s: string[]): Promise<{ stored: string[]; trashed: string[] }>;
  upload(item: GalleryItem, hashed: HashedItem): Promise<'stored' | 'duplicate'>;
}

export interface ImportProgress {
  total: number;
  /** Items fully handled (on the computer or failed). */
  done: number;
  uploadedBytes: number;
  current?: string;
}

export interface ImportFailure {
  id: string;
  fileName: string;
  message: string;
}

export interface ImportReport {
  /** Gallery id → hash, for every item that is now on the computer. */
  onComputer: Map<string, string>;
  /** How many of those were newly sent in this run. */
  sent: number;
  /** Bytes the phone could free by deleting everything in `onComputer`. */
  bytesOnComputer: number;
  /** Items not sent because the user moved them to the trash on the computer. Never deletable. */
  skippedTrashed: number;
  failed: ImportFailure[];
  cancelled: boolean;
}

export interface ImportOptions {
  onProgress?: (progress: ImportProgress) => void;
  signal?: AbortSignal;
  batchSize?: number;
  /** How many files are hashed or uploaded at the same time. */
  concurrency?: number;
}

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Runs `task` over `items` with at most `limit` running at once. Stops starting new work when `stop()` is true. */
async function forEachLimited<T>(
  items: T[],
  limit: number,
  stop: () => boolean,
  task: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length && !stop()) await task(items[next++] as T);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

/**
 * Sends every item the computer does not have yet. Works in batches: hash a batch,
 * ask the computer which ones it already has, upload the rest. Within a batch several
 * files are hashed and uploaded in parallel, which keeps the Wi-Fi busy while the phone
 * reads the next file. If a run is interrupted, running it again skips what already
 * arrived, so the import resumes where it stopped.
 */
export async function runImport(
  items: GalleryItem[],
  deps: ImportDeps,
  { onProgress, signal, batchSize = 25, concurrency = 3 }: ImportOptions = {},
): Promise<ImportReport> {
  const report: ImportReport = { onComputer: new Map(), sent: 0, bytesOnComputer: 0, skippedTrashed: 0, failed: [], cancelled: false };
  const progress: ImportProgress = { total: items.length, done: 0, uploadedBytes: 0 };
  const emit = (current?: string) => onProgress?.({ ...progress, current });
  const size = Math.max(1, Math.min(batchSize, MAX_BATCH));
  const limit = Math.max(1, concurrency);
  const aborted = () => signal?.aborted === true;
  const fail = (item: GalleryItem, error: unknown) => {
    report.failed.push({ id: item.id, fileName: item.fileName, message: errorMessage(error) });
    progress.done++;
  };
  emit();

  for (let start = 0; start < items.length; start += size) {
    if (aborted()) {
      report.cancelled = true;
      break;
    }
    const batch = items.slice(start, start + size);

    const hashed: { item: GalleryItem; hashed: HashedItem }[] = [];
    await forEachLimited(batch, limit, aborted, async (item) => {
      emit(item.fileName);
      try {
        hashed.push({ item, hashed: await deps.hash(item) });
      } catch (error) {
        fail(item, error);
      }
    });

    let stored: Set<string>;
    let trashed: Set<string>;
    try {
      const answer = await deps.checkStored([...new Set(hashed.map((h) => h.hashed.sha256))]);
      stored = new Set(answer.stored);
      trashed = new Set(answer.trashed);
    } catch (error) {
      // Without the computer there is nothing else to do in this run.
      for (const { item } of hashed) fail(item, error);
      emit();
      break;
    }

    // The same photo can appear twice in the gallery: send it once, count every copy.
    const bySha = new Map<string, { item: GalleryItem; hashed: HashedItem }[]>();
    for (const entry of hashed) bySha.set(entry.hashed.sha256, [...(bySha.get(entry.hashed.sha256) ?? []), entry]);

    await forEachLimited([...bySha.values()], limit, aborted, async (copies) => {
      const first = copies[0]!;
      if (trashed.has(first.hashed.sha256)) {
        // Thrown away on purpose. It is not on the computer, so it must not reach `onComputer`.
        report.skippedTrashed += copies.length;
        progress.done += copies.length;
        emit();
        return;
      }
      if (!stored.has(first.hashed.sha256)) {
        emit(first.item.fileName);
        try {
          const status = await deps.upload(first.item, first.hashed);
          if (status === 'stored') report.sent++;
          progress.uploadedBytes += first.hashed.size;
        } catch (error) {
          for (const { item } of copies) fail(item, error);
          emit();
          return;
        }
      }
      for (const { item, hashed: h } of copies) {
        report.onComputer.set(item.id, h.sha256);
        report.bytesOnComputer += h.size;
        progress.done++;
      }
      emit();
    });
    if (aborted()) {
      report.cancelled = true;
      break;
    }
  }
  return report;
}

export interface FreeUpDeps {
  /** Asks the computer to re-read these files and returns the ones that are intact. */
  verify(sha256s: string[]): Promise<string[]>;
  /** Deletes from the phone gallery. Shows the system confirmation. */
  deleteFromPhone(ids: string[]): Promise<void>;
}

export interface FreeUpReport {
  deleted: number;
  /** Items kept because the computer could not confirm a good copy. */
  kept: number;
}

/** Deletes from the phone only what the computer confirms right now. */
export async function freeUpSpace(onComputer: Map<string, string>, deps: FreeUpDeps): Promise<FreeUpReport> {
  const hashes = [...new Set(onComputer.values())];
  const verified = new Set<string>();
  for (let start = 0; start < hashes.length; start += MAX_BATCH) {
    for (const sha of await deps.verify(hashes.slice(start, start + MAX_BATCH))) verified.add(sha);
  }
  const deletable = [...onComputer].filter(([, sha]) => verified.has(sha)).map(([id]) => id);
  if (deletable.length > 0) await deps.deleteFromPhone(deletable);
  return { deleted: deletable.length, kept: onComputer.size - deletable.length };
}
