import { describe, expect, it } from 'vitest';
import { countryAt } from './world';

describe('countryAt', () => {
  it('finds the country offline', () => {
    expect(countryAt(40.42, -3.7)).toBe('Spain');
    expect(countryAt(48.86, 2.35)).toBe('France');
    expect(countryAt(35.68, 139.69)).toBe('Japan');
  });

  it('returns null in the middle of the ocean', () => {
    expect(countryAt(30, -40)).toBeNull();
  });
});
