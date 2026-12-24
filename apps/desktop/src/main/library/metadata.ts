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
  Orientation?: unknown;
  LensModel?: unknown;
  FNumber?: unknown;
  ExposureTime?: unknown;
  ISO?: unknown;
  FocalLength?: unknown;
};

const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const positive = (value: unknown) => {
  const n = num(value);
  return n !== null && n > 0 ? n : null;
};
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

/** Phones store portrait photos sideways plus a rotation: swap the sides to get the displayed size. */
export function displaySize(
  width: number | null,
  height: number | null,
  orientation: unknown,
): { width: number | null; height: number | null } {
  if (width === null || height === null) return { width: null, height: null };
  // exifr gives the orientation as text ("Rotate 90 CW"); the raw values 5 to 8 mean the same.
  const sideways = typeof orientation === 'string' ? /90|270/.test(orientation) : (num(orientation) ?? 1) >= 5;
  return sideways ? { width: height, height: width } : { width, height };
}

/** Place, camera, exposure and size from EXIF. Never throws: files without EXIF give nulls. */
export async function readMetadata(path: string): Promise<Omit<AssetMetadata, 'dhash'>> {
  let exif: Exif | undefined;
  try {
    exif = (await exifr.parse(path, { tiff: true, exif: true, gps: true, ihdr: true })) as Exif | undefined;
  } catch {
    exif = undefined;
  }
  return {
    ...position(exif?.latitude, exif?.longitude),
    camera: cameraName(exif?.Make, exif?.Model),
    ...displaySize(
      positive(exif?.ExifImageWidth) ?? positive(exif?.ImageWidth),
      positive(exif?.ExifImageHeight) ?? positive(exif?.ImageHeight),
      exif?.Orientation,
    ),
    lens: str(exif?.LensModel),
    aperture: positive(exif?.FNumber),
    exposureSeconds: positive(exif?.ExposureTime),
    iso: positive(exif?.ISO),
    focalLength: positive(exif?.FocalLength),
  };
}
