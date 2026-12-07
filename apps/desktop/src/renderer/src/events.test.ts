import { describe, expect, it } from 'vitest';
import type { LibraryItem } from '../../shared-types';
import { alreadySaved, distanceKm, homeOf, suggestEvents } from './events';

const H = 3_600_000;
const T0 = Date.UTC(2024, 6, 12, 9, 0);
const MADRID = { latitude: 40.42, longitude: -3.7 };
const VALENCIA = { latitude: 39.47, longitude: -0.38 };
const PARIS = { latitude: 48.86, longitude: 2.35 };

let counter = 0;
function photo(at: number, where?: { latitude: number; longitude: number }): LibraryItem {
  const id = (++counter).toString(16).padStart(64, '0');
  return {
    sha256: id,
    relativePath: `x/${id}.jpg`,
    fileName: `${counter}.jpg`,
    takenAt: at,
    size: 1,
    kind: 'photo',
    latitude: where?.latitude ?? null,
    longitude: where?.longitude ?? null,
    camera: null,
    decision: null,
    favorite: false,
  };
}
const burst = (n: number, start: number, where?: { latitude: number; longitude: number }) =>
  Array.from({ length: n }, (_, i) => photo(start + i * 10 * 60_000, where));

const placeOf = (lat: number) => (lat > 45 ? 'France' : 'Spain');

describe('distanceKm', () => {
  it('measures Madrid–Valencia at about 300 km', () => {
    expect(distanceKm(MADRID, VALENCIA)).toBeGreaterThan(290);
    expect(distanceKm(MADRID, VALENCIA)).toBeLessThan(310);
  });
});

describe('homeOf', () => {
  it('is where most photos were taken', () => {
    const home = homeOf([...burst(10, T0, MADRID), ...burst(3, T0, PARIS)]);
    expect(distanceKm(home!, MADRID)).toBeLessThan(1);
  });
});

describe('suggestEvents', () => {
  it('splits photos at long pauses and drops small groups', () => {
    const events = suggestEvents([...burst(6, T0), ...burst(2, T0 + 10 * H), ...burst(5, T0 + 30 * H)], {
      locale: 'en-GB',
    });
    expect(events.map((e) => e.items.length)).toEqual([5, 6]); // newest first
  });

  it('joins the days of a trip away from home and names the place', () => {
    const items = [
      ...burst(20, T0 - 30 * 24 * H, MADRID), // home
      ...burst(6, T0, VALENCIA),
      ...burst(6, T0 + 24 * H, VALENCIA),
      ...burst(6, T0 + 48 * H, VALENCIA),
    ];
    const [trip] = suggestEvents(items, { placeOf, locale: 'en-GB' });
    expect(trip!.items).toHaveLength(18);
    expect(trip!.place).toBe('Spain');
    expect(trip!.title).toMatch(/^Spain, 12\s*–\s*14 Jul 2024$/);
  });

  it('names an event after where most photos were taken, even if their average is at sea', () => {
    const coast = (lat: number) => (lat > 39 ? 'Spain' : null); // pretend the average lands in the sea
    const items = [...burst(4, T0, { latitude: 40, longitude: 0 }), ...burst(2, T0 + 2 * H, { latitude: 37, longitude: 0 })];
    expect(suggestEvents(items, { placeOf: coast })[0]!.place).toBe('Spain');
  });

  it('keeps days at home as separate events', () => {
    const items = [...burst(6, T0, MADRID), ...burst(6, T0 + 24 * H, MADRID)];
    expect(suggestEvents(items, { placeOf })).toHaveLength(2);
  });

  it('does not join two trips to different regions', () => {
    const items = [...burst(20, T0 - 30 * 24 * H, MADRID), ...burst(6, T0, VALENCIA), ...burst(6, T0 + 20 * H, PARIS)];
    const titles = suggestEvents(items, { placeOf, locale: 'en-GB' }).map((e) => e.place);
    expect(titles.slice(0, 2)).toEqual(['France', 'Spain']);
  });
});

describe('alreadySaved', () => {
  it('hides a suggestion once an album was made from it, even if trimmed', () => {
    const [event] = suggestEvents(burst(10, T0));
    const members = event!.items.map((i) => i.sha256);
    expect(alreadySaved(event!, [{ members }])).toBe(true);
    expect(alreadySaved(event!, [{ members: members.slice(0, 6) }])).toBe(true);
  });

  it('keeps suggesting it when an album only borrows a few of its photos', () => {
    const [event] = suggestEvents(burst(10, T0));
    const members = event!.items.map((i) => i.sha256);
    const other = burst(10, T0 + 100 * H).map((i) => i.sha256);
    expect(alreadySaved(event!, [{ members: members.slice(0, 3) }])).toBe(false);
    expect(alreadySaved(event!, [{ members: [...members.slice(0, 6), ...other] }])).toBe(false);
    expect(alreadySaved(event!, [{ members: [] }])).toBe(false);
  });
});
