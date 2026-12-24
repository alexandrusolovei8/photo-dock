import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cameraName, displaySize, position, readMetadata } from './metadata';

describe('cameraName', () => {
  it.each([
    ['Apple', 'iPhone 15 Pro', 'Apple iPhone 15 Pro'],
    ['Apple', 'Apple iPhone 15', 'Apple iPhone 15'],
    ['samsung', 'SM-S918B', 'samsung SM-S918B'],
    [undefined, 'Pixel 8', 'Pixel 8'],
    ['Google', undefined, 'Google'],
    [undefined, undefined, null],
    ['  ', 42, null],
  ])('%s + %s → %s', (make, model, expected) => {
    expect(cameraName(make, model)).toBe(expected);
  });
});

describe('position', () => {
  it('keeps real coordinates', () => {
    expect(position(43.46, -3.8)).toEqual({ latitude: 43.46, longitude: -3.8 });
  });
  it.each([
    [0, 0],
    [91, 10],
    [10, 181],
    ['43', '-3'],
    [undefined, 5],
  ])('drops %s, %s', (lat, lon) => {
    expect(position(lat, lon)).toEqual({ latitude: null, longitude: null });
  });
});

describe('displaySize', () => {
  it.each([
    ['Horizontal (normal)', 4000, 3000],
    ['Rotate 90 CW', 3000, 4000],
    ['Rotate 270 CW', 3000, 4000],
    ['Rotate 180', 4000, 3000],
    [6, 3000, 4000],
    [undefined, 4000, 3000],
  ])('%s', (orientation, width, height) => {
    expect(displaySize(4000, 3000, orientation)).toEqual({ width, height });
  });
  it('needs both sides', () => {
    expect(displaySize(4000, null, 1)).toEqual({ width: null, height: null });
  });
});

describe('readMetadata', () => {
  it('returns nulls for files without EXIF instead of failing', async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'photodock-meta-')), 'note.txt');
    writeFileSync(path, 'not an image');
    expect(await readMetadata(path)).toEqual({
      latitude: null,
      longitude: null,
      camera: null,
      width: null,
      height: null,
      lens: null,
      aperture: null,
      exposureSeconds: null,
      iso: null,
      focalLength: null,
    });
  });
});
