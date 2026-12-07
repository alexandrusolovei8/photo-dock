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
  onLibraryChanged(listener: (summary: LibrarySummary) => void): () => void;
  openLibraryFolder(): Promise<void>;
}
