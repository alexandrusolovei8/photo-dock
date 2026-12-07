import type { AssetMetadata, LibraryDatabase } from './database';
import { readMetadata } from './metadata';

export type Fingerprinter = (path: string) => Promise<string | null>;

/**
 * Reads place, camera and the visual fingerprint of each photo in the background, a few at a
 * time, so the app stays responsive. Safe to call `run()` often: only one pass runs at a time.
 */
export class MetadataIndexer {
  private running: Promise<void> | null = null;
  private again = false;

  constructor(
    private readonly db: LibraryDatabase,
    private readonly pathOf: (sha256: string) => string | undefined,
    private readonly fingerprint: Fingerprinter,
    private readonly onBatch: () => void = () => {},
    private readonly batchSize = 20,
  ) {}

  run(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.loop().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async loop(): Promise<void> {
    do {
      this.again = false;
      for (;;) {
        const batch = this.db.needingMetadata(this.batchSize);
        if (batch.length === 0) break;
        for (const { sha256 } of batch) {
          const path = this.pathOf(sha256);
          const meta: AssetMetadata = path
            ? { ...(await readMetadata(path)), dhash: await this.fingerprint(path).catch(() => null) }
            : { latitude: null, longitude: null, camera: null, width: null, height: null, dhash: null };
          this.db.saveMetadata(sha256, meta);
        }
        this.onBatch();
        await new Promise((resolve) => setImmediate(resolve));
      }
    } while (this.again);
  }
}
