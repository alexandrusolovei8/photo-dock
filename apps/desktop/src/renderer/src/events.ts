import type { LibraryItem } from '../../shared-types';

/**
 * Suggested events: photos taken close together in time (and, for trips, in space).
 * Pure logic so it can be tested; the place name lookup is passed in.
 */
export interface SuggestedEvent {
  /** Hash of the first photo: stable while the event does not change much. */
  key: string;
  items: LibraryItem[];
  start: number;
  end: number;
  /** Average position of the geotagged photos, if any. */
  center: { latitude: number; longitude: number } | null;
  place: string | null;
  /** "Spain, 12–14 Jul 2024" */
  title: string;
}

export interface EventOptions {
  /** Name of the place at a position (a country, for example), or null. */
  placeOf?: (latitude: number, longitude: number) => string | null;
  /** Smallest number of photos worth suggesting. */
  minPhotos?: number;
  /** A longer pause than this starts a new event. */
  gapHours?: number;
  locale?: string;
}

const HOUR = 3_600_000;

/** Great-circle distance in km. */
export function distanceKm(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLon = (b.longitude - a.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const located = (item: LibraryItem): item is LibraryItem & { latitude: number; longitude: number } =>
  item.latitude !== null && item.longitude !== null;

function centerOf(items: LibraryItem[]): SuggestedEvent['center'] {
  const points = items.filter(located);
  if (points.length === 0) return null;
  return {
    latitude: points.reduce((sum, p) => sum + p.latitude, 0) / points.length,
    longitude: points.reduce((sum, p) => sum + p.longitude, 0) / points.length,
  };
}

/** Where most geotagged photos were taken, on a ~25 km grid: probably home. */
export function homeOf(items: LibraryItem[]): { latitude: number; longitude: number } | null {
  const counts = new Map<string, { n: number; latitude: number; longitude: number }>();
  for (const item of items.filter(located)) {
    const key = `${Math.round(item.latitude * 4)},${Math.round(item.longitude * 4)}`;
    const cell = counts.get(key) ?? { n: 0, latitude: 0, longitude: 0 };
    cell.n++;
    cell.latitude += item.latitude;
    cell.longitude += item.longitude;
    counts.set(key, cell);
  }
  let best: { n: number; latitude: number; longitude: number } | null = null;
  for (const cell of counts.values()) if (!best || cell.n > best.n) best = cell;
  return best && { latitude: best.latitude / best.n, longitude: best.longitude / best.n };
}

/** Away from home, consecutive days of photos in the same region are one trip. */
const AWAY_KM = 50;
const TRIP_REGION_KM = 400;
const TRIP_PAUSE_HOURS = 36;

export function dateRangeLabel(start: number, end: number, locale?: string): string {
  const format = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' });
  return format.formatRange(new Date(start), new Date(end));
}

/**
 * The place where most of the photos were taken. Voting per photo (instead of naming the
 * average position) keeps a trip along a coast from landing in the sea.
 */
function mostCommonPlace(items: LibraryItem[], placeOf: (latitude: number, longitude: number) => string | null): string | null {
  const votes = new Map<string, number>();
  for (const item of items.filter(located)) {
    const place = placeOf(item.latitude, item.longitude);
    if (place) votes.set(place, (votes.get(place) ?? 0) + 1);
  }
  let best: string | null = null;
  for (const [place, count] of votes) if (best === null || count > votes.get(best)!) best = place;
  return best;
}

export function suggestEvents(items: LibraryItem[], options: EventOptions = {}): SuggestedEvent[] {
  const { placeOf, minPhotos = 5, gapHours = 6, locale } = options;
  const sorted = [...items].sort((a, b) => a.takenAt - b.takenAt);

  // 1. Split wherever there is a long pause.
  const segments: LibraryItem[][] = [];
  for (const item of sorted) {
    const current = segments.at(-1);
    if (current && item.takenAt - current.at(-1)!.takenAt <= gapHours * HOUR) current.push(item);
    else segments.push([item]);
  }

  // 2. Join days of the same trip: both away from home, close to each other, at most a day and a half apart.
  const home = homeOf(items);
  const merged: LibraryItem[][] = [];
  for (const segment of segments) {
    const previous = merged.at(-1);
    if (previous && home) {
      const a = centerOf(previous);
      const b = centerOf(segment);
      const pause = segment[0]!.takenAt - previous.at(-1)!.takenAt;
      if (
        a &&
        b &&
        pause <= TRIP_PAUSE_HOURS * HOUR &&
        distanceKm(a, home) > AWAY_KM &&
        distanceKm(b, home) > AWAY_KM &&
        distanceKm(a, b) < TRIP_REGION_KM
      ) {
        previous.push(...segment);
        continue;
      }
    }
    merged.push([...segment]);
  }

  return merged
    .filter((group) => group.length >= minPhotos)
    .map((group) => {
      const start = group[0]!.takenAt;
      const end = group.at(-1)!.takenAt;
      const center = centerOf(group);
      const place = placeOf ? mostCommonPlace(group, placeOf) : null;
      const range = dateRangeLabel(start, end, locale);
      return { key: group[0]!.sha256, items: group, start, end, center, place, title: place ? `${place}, ${range}` : range };
    })
    .sort((a, b) => b.start - a.start);
}

/**
 * True if an album was clearly made from this event (even after trimming some photos),
 * so suggesting it again would be noise.
 */
export function alreadySaved(event: SuggestedEvent, albums: { members: string[] }[]): boolean {
  const mine = new Set(event.items.map((item) => item.sha256));
  return albums.some((album) => {
    const shared = album.members.filter((sha) => mine.has(sha)).length;
    return album.members.length > 0 && shared / mine.size >= 0.5 && shared / album.members.length >= 0.8;
  });
}
