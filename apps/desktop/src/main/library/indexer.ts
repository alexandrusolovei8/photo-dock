import type { AssetMetadata, LibraryDatabase } from './database';
import { readMetadata } from './metadata';

/** What decoding the picture tells us: its visual fingerprint and, when known, its real size. */
export interface VisualInfo {
  dhash: string;
  width: number | null;
  height: number | null;
}

export type Fingerprinter = (path: string) => Promise<VisualInfo | null>;

const NOTHING: AssetMetadata = {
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

  private async describe(path: string): Promise<AssetMetadata> {
    const exif = await readMetadata(path);
    const visual = await this.fingerprint(path).catch(() => null);
    // Photos sent through chat apps have no EXIF: use the size of the decoded picture.
    const size = exif.width === null ? { width: visual?.width ?? null, height: visual?.height ?? null } : {};
    return { ...exif, ...size, dhash: visual?.dhash ?? null };
  }

  private async loop(): Promise<void> {
    do {
      this.again = false;
      for (;;) {
        const batch = this.db.needingMetadata(this.batchSize);
        if (batch.length === 0) break;
        for (const { sha256 } of batch) {
          const path = this.pathOf(sha256);
          this.db.saveMetadata(sha256, path ? await this.describe(path) : NOTHING);
        }
        this.onBatch();
        await new Promise((resolve) => setImmediate(resolve));
      }
    } while (this.again);
  }
}
