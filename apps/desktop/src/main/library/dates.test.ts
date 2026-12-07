import { describe, expect, it } from 'vitest';
import { folderFor, resolveTakenAt } from './dates';

const now = new Date(2026, 11, 7, 12, 0, 0);

describe('resolveTakenAt', () => {
  it('prefers the EXIF date', () => {
    const exif = new Date(2024, 6, 14);
    expect(resolveTakenAt(exif, Date.UTC(2020, 0, 1), now)).toEqual({ date: exif, source: 'exif' });
  });

  it('falls back to the phone date', () => {
    const phone = new Date(2023, 1, 2).getTime();
    expect(resolveTakenAt(undefined, phone, now)).toEqual({ date: new Date(phone), source: 'phone' });
  });

  it('ignores impossible dates (1970 clocks, far future)', () => {
    expect(resolveTakenAt(new Date(0), new Date(2099, 0, 1).getTime(), now)).toEqual({ date: now, source: 'import' });
  });

  it('ignores invalid dates', () => {
    expect(resolveTakenAt(new Date('nope'), Number.NaN, now).source).toBe('import');
  });
});

describe('folderFor', () => {
  it('uses year and zero-padded month', () => {
    expect(folderFor(new Date(2024, 0, 31))).toBe('2024/01');
    expect(folderFor(new Date(2024, 11, 1))).toBe('2024/12');
  });
});
