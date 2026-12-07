import exifr from 'exifr';

export type TakenAtSource = 'exif' | 'phone' | 'import';

export interface TakenAt {
  date: Date;
  source: TakenAtSource;
}

/** Oldest and newest capture dates we trust (anything else is a broken clock). */
const MIN = Date.UTC(1990, 0, 1);
const MAX_AHEAD_MS = 2 * 24 * 60 * 60 * 1000;

function plausible(date: Date | undefined, now: Date): date is Date {
  if (!date || Number.isNaN(date.getTime())) return false;
  return date.getTime() >= MIN && date.getTime() <= now.getTime() + MAX_AHEAD_MS;
}

/**
 * Picks the capture date of a photo: the camera's EXIF date first, then the date the
 * phone gallery reported, and finally the import time.
 */
export function resolveTakenAt(exifDate: Date | undefined, phoneMs: number | undefined, now = new Date()): TakenAt {
  if (plausible(exifDate, now)) return { date: exifDate, source: 'exif' };
  const phoneDate = phoneMs === undefined ? undefined : new Date(phoneMs);
  if (plausible(phoneDate, now)) return { date: phoneDate, source: 'phone' };
  return { date: now, source: 'import' };
}

/** Folder for a date inside the library, such as `2024/07` (computer's local time). */
export function folderFor(date: Date): string {
  return `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/** Reads the EXIF capture date of an image or video, if it has one. Never throws. */
export async function readExifDate(path: string): Promise<Date | undefined> {
  try {
    const tags = (await exifr.parse(path, { pick: ['DateTimeOriginal', 'CreateDate'] })) as
      | { DateTimeOriginal?: unknown; CreateDate?: unknown }
      | undefined;
    const value = tags?.DateTimeOriginal ?? tags?.CreateDate;
    return value instanceof Date ? value : undefined;
  } catch {
    return undefined;
  }
}
