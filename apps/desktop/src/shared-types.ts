/** Types that cross the bridge between the main process and the UI. */
import type { MobilePlatform } from '@photodock/shared';

export interface PairingInfo {
  /** URL encoded in the QR code. */
  url: string;
  /** QR code image as a PNG data URL. */
  qrDataUrl: string;
  host: string;
  port: number;
  serverName: string;
  /** Other IPs of this computer, in case the chosen one is wrong. */
  otherHosts: string[];
}

export interface ConnectedDevice {
  deviceName: string;
  platform: MobilePlatform;
  address: string;
  /** ISO date of the last hello. */
  lastSeen: string;
}

/** One photo or video, as the library grid shows it. */
export interface LibraryItem {
  sha256: string;
  relativePath: string;
  fileName: string;
  /** Capture time, ms since epoch. */
  takenAt: number;
  size: number;
  kind: 'photo' | 'video';
  latitude: number | null;
  longitude: number | null;
  camera: string | null;
  /** What the user decided in Review; `null` means not reviewed yet. */
  decision: 'keep' | 'discard' | null;
  favorite: boolean;
}

export interface ReviewPatch {
  decision?: 'keep' | 'discard' | null;
  favorite?: boolean;
}

export interface LibrarySummary {
  /** Folder where photos are stored. */
  root: string;
  count: number;
  totalBytes: number;
}

export interface PhotoDockApi {
  getPairing(): Promise<PairingInfo>;
  onDeviceHello(listener: (device: ConnectedDevice) => void): () => void;
  getLibrarySummary(): Promise<LibrarySummary>;
  listLibrary(): Promise<LibraryItem[]>;
  /** Groups of photos that look alike (hashes), newest group first. */
  findSimilar(): Promise<string[][]>;
  /** Moves files to the system trash and removes them from the library. */
  moveToTrash(sha256s: string[]): Promise<{ trashed: number }>;
  /** Records review decisions; only the fields given change. */
  setReview(sha256s: string[], patch: ReviewPatch): Promise<void>;
  openInMap(latitude: number, longitude: number): Promise<void>;
  onLibraryChanged(listener: (summary: LibrarySummary) => void): () => void;
  openLibraryFolder(): Promise<void>;
}
