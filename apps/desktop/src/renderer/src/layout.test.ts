import { describe, expect, it } from 'vitest';
import { aspectOf, parseDensity } from './layout';

describe('aspectOf', () => {
  it.each([
    [{ width: 4000, height: 3000, kind: 'photo' as const }, 4 / 3],
    [{ width: 3000, height: 4000, kind: 'photo' as const }, 3 / 4],
    [{ width: null, height: null, kind: 'photo' as const }, 4 / 3],
    [{ width: null, height: 100, kind: 'video' as const }, 16 / 9],
    [{ width: 0, height: 0, kind: 'photo' as const }, 4 / 3],
  ])('%j', (item, expected) => {
    expect(aspectOf(item)).toBeCloseTo(expected);
  });

  it('crops extreme shapes instead of breaking the row', () => {
    expect(aspectOf({ width: 12000, height: 1000, kind: 'photo' })).toBe(2.4);
    expect(aspectOf({ width: 1000, height: 9000, kind: 'photo' })).toBe(0.56);
  });
});

describe('parseDensity', () => {
  it('ignores values it does not know', () => {
    expect(parseDensity('large')).toBe('large');
    expect(parseDensity('huge')).toBe('medium');
    expect(parseDensity(null)).toBe('medium');
  });
});
