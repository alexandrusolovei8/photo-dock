import exifr from 'exifr';
import type { AssetMetadata } from './database';

type Exif = {
  latitude?: unknown;
  longitude?: unknown;
  Make?: unknown;
  Model?: unknown;
  ExifImageWidth?: unknown;
  ExifImageHeight?: unknown;
  ImageWidth?: unknown;
  ImageHeight?: unknown;
};

const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const str = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);

/** "Apple" + "Apple iPhone 15" → "Apple iPhone 15"; "samsung" + "SM-S918B" → "samsung SM-S918B". */
export function cameraName(make: unknown, model: unknown): string | null {
  const m = str(make);
  const mo = str(model);
  if (!mo) return m;
  if (!m || mo.toLowerCase().startsWith(m.toLowerCase())) return mo;
  return `${m} ${mo}`;
}

/** Valid GPS position, or nulls. (0, 0) is treated as "no position": phones write it when GPS fails. */
export function position(latitude: unknown, longitude: unknown): { latitude: number | null; longitude: number | null } {
  const lat = num(latitude);
  const lon = num(longitude);
  if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) {
    return { latitude: null, longitude: null };
  }
  return { latitude: lat, longitude: lon };
}

/** Place, camera and size from EXIF. Never throws: files without EXIF give nulls. */
export async function readMetadata(path: string): Promise<Omit<AssetMetadata, 'dhash'>> {
  let exif: Exif | undefined;
  try {
    exif = (await exifr.parse(path, { tiff: true, exif: true, gps: true })) as Exif | undefined;
  } catch {
    exif = undefined;
  }
  return {
    ...position(exif?.latitude, exif?.longitude),
    camera: cameraName(exif?.Make, exif?.Model),
    width: num(exif?.ExifImageWidth) ?? num(exif?.ImageWidth),
    height: num(exif?.ExifImageHeight) ?? num(exif?.ImageHeight),
  };
}
