import { describe, expect, it } from 'vitest';
import { count, errorText, formatBytes, formatDimensions, formatShutter } from './format';

describe('formatBytes', () => {
  it.each([
    [0, '0 B'],
    [-5, '0 B'],
    [512, '512 B'],
    [1536, '1.5 KB'],
    [5 * 1024 ** 2, '5.0 MB'],
    [250 * 1024 ** 3, '250 GB'],
    [3 * 1024 ** 5, '3072 TB'],
  ])('%d → %s', (bytes, expected) => {
    expect(formatBytes(bytes)).toBe(expected);
  });
});

describe('errorText', () => {
  it('removes what Electron adds around errors from the main process', () => {
    expect(errorText(new Error("Error invoking remote method 'albums:add': Error: That album no longer exists."))).toBe(
      'That album no longer exists.',
    );
    expect(errorText('plain')).toBe('plain');
  });
});

describe('photo details', () => {
  it('writes shutter speeds like a camera does', () => {
    expect(formatShutter(0.004)).toBe('1/250 s');
    expect(formatShutter(1 / 3)).toBe('0.3 s');
    expect(formatShutter(8)).toBe('8 s');
  });
  it('writes dimensions with megapixels', () => {
    expect(formatDimensions(4032, 3024)).toBe('4032 × 3024 · 12.2 MP');
  });
  it('counts in singular and plural', () => {
    expect(count(1, 'photo')).toBe('1 photo');
    expect(count(3, 'photo')).toBe('3 photos');
  });
});
