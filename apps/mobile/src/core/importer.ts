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
  /** Which of these hashes the computer already has. */
  checkStored(sha256s: string[]): Promise<string[]>;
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
  failed: ImportFailure[];
  cancelled: boolean;
}

export interface ImportOptions {
  onProgress?: (progress: ImportProgress) => void;
  signal?: AbortSignal;
  batchSize?: number;
}

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Sends every item the computer does not have yet. Works in batches: hash a batch,
 * ask the computer which ones it already has, upload the rest. If a run is interrupted,
 * running it again skips what already arrived, so the import resumes where it stopped.
 */
export async function runImport(
  items: GalleryItem[],
  deps: ImportDeps,
  { onProgress, signal, batchSize = 25 }: ImportOptions = {},
): Promise<ImportReport> {
  const report: ImportReport = { onComputer: new Map(), sent: 0, bytesOnComputer: 0, failed: [], cancelled: false };
  const progress: ImportProgress = { total: items.length, done: 0, uploadedBytes: 0 };
  const emit = (current?: string) => onProgress?.({ ...progress, current });
  const size = Math.max(1, Math.min(batchSize, MAX_BATCH));
  emit();

  for (let start = 0; start < items.length; start += size) {
    if (signal?.aborted) {
      report.cancelled = true;
      break;
    }
    const batch = items.slice(start, start + size);

    const hashed: { item: GalleryItem; hashed: HashedItem }[] = [];
    for (const item of batch) {
      if (signal?.aborted) break;
      emit(item.fileName);
      try {
        hashed.push({ item, hashed: await deps.hash(item) });
      } catch (error) {
        report.failed.push({ id: item.id, fileName: item.fileName, message: errorMessage(error) });
        progress.done++;
      }
    }

    let stored: Set<string>;
    try {
      stored = new Set(await deps.checkStored([...new Set(hashed.map((h) => h.hashed.sha256))]));
    } catch (error) {
      // Without the computer there is nothing else to do in this run.
      for (const { item } of hashed) {
        report.failed.push({ id: item.id, fileName: item.fileName, message: errorMessage(error) });
      }
      progress.done += hashed.length;
      emit();
      break;
    }

    for (const { item, hashed: h } of hashed) {
      if (signal?.aborted) {
        report.cancelled = true;
        break;
      }
      if (!stored.has(h.sha256)) {
        emit(item.fileName);
        try {
          const status = await deps.upload(item, h);
          if (status === 'stored') report.sent++;
          progress.uploadedBytes += h.size;
          stored.add(h.sha256);
        } catch (error) {
          report.failed.push({ id: item.id, fileName: item.fileName, message: errorMessage(error) });
          progress.done++;
          continue;
        }
      }
      report.onComputer.set(item.id, h.sha256);
      report.bytesOnComputer += h.size;
      progress.done++;
    }
    emit();
    if (report.cancelled) break;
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
