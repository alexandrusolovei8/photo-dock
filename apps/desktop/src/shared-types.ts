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
  /** Size in pixels as displayed, or `null` when the file does not say. */
  width: number | null;
  height: number | null;
  lens: string | null;
  /** The f-number: 1.8 for f/1.8. */
  aperture: number | null;
  exposureSeconds: number | null;
  iso: number | null;
  /** In millimetres. */
  focalLength: number | null;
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
  /** Trashed photos the phone is told not to send again. */
  trashedCount: number;
}

export interface TrashResult {
  trashed: number;
  /** Files that could not be moved. They stay in the library. */
  failed: number;
}

export interface RescanResult {
  checked: number;
  /** Photos in the index whose file is gone from disk. */
  missing: string[];
}

/** A hand-made collection of photos. Photos are not copied: albums only point at them. */
export interface Album {
  id: number;
  name: string;
  createdAt: number;
  /** Hashes of the photos, oldest capture first. */
  members: string[];
}

export interface PhotoDockApi {
  /** Set by the web demo, which has no phone server and no files. */
  demo?: true;
  getPairing(): Promise<PairingInfo>;
  onDeviceHello(listener: (device: ConnectedDevice) => void): () => void;
  getLibrarySummary(): Promise<LibrarySummary>;
  listLibrary(): Promise<LibraryItem[]>;
  /** Groups of photos that look alike (hashes), newest group first. */
  findSimilar(): Promise<string[][]>;
  /** Moves files to the system trash and removes them from the library. */
  moveToTrash(sha256s: string[]): Promise<TrashResult>;
  /** Looks for photos whose file was deleted outside the app. Changes nothing. */
  rescanLibrary(): Promise<RescanResult>;
  /** Drops from the library the photos that are really gone from disk. */
  forgetMissing(sha256s: string[]): Promise<{ forgotten: number }>;
  /** Lets the phone send trashed photos again. */
  allowTrashedAgain(): Promise<{ allowed: number }>;
  /** Records review decisions; only the fields given change. */
  setReview(sha256s: string[], patch: ReviewPatch): Promise<void>;
  listAlbums(): Promise<Album[]>;
  createAlbum(name: string, sha256s: string[]): Promise<number>;
  addToAlbum(albumId: number, sha256s: string[]): Promise<void>;
  removeFromAlbum(albumId: number, sha256s: string[]): Promise<void>;
  renameAlbum(albumId: number, name: string): Promise<void>;
  /** Deletes the album, not its photos. */
  deleteAlbum(albumId: number): Promise<void>;
  /** Copies the album into a folder the user picks. `null` if they cancel. */
  exportAlbum(albumId: number): Promise<{ folder: string; copied: number; failed: number } | null>;
  openInMap(latitude: number, longitude: number): Promise<void>;
  onLibraryChanged(listener: (summary: LibrarySummary) => void): () => void;
  openLibraryFolder(): Promise<void>;
}
