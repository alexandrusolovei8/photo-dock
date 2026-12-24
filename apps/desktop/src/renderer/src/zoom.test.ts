import { describe, expect, it } from 'vitest';
import { FIT, actualSizeZoom, fitScale, frameOf, panBy, toggleZoom, zoomPercent, zoomTo, type Frame } from './zoom';

const photo = { width: 4000, height: 3000 };
const screen = { width: 1000, height: 600 };

/** Which point of the photo (0 to 1) is drawn at a screen position. */
const pointAt = (frame: Frame, x: number, y: number) => ({
  x: (x - frame.left) / frame.width,
  y: (y - frame.top) / frame.height,
});

describe('fitting', () => {
  it('shows the whole photo, centred', () => {
    expect(fitScale(photo, screen)).toBeCloseTo(0.2);
    expect(frameOf(FIT, photo, screen)).toEqual({ width: 800, height: 600, left: 100, top: 0 });
  });
  it('does not enlarge small photos', () => {
    expect(frameOf(FIT, { width: 100, height: 100 }, screen)).toEqual({ width: 100, height: 100, left: 450, top: 250 });
  });
});

describe('100%', () => {
  it('is one photo pixel per physical pixel, also on high-density screens', () => {
    expect(frameOf({ ...FIT, zoom: actualSizeZoom(photo, screen, 1) }, photo, screen).width).toBeCloseTo(4000);
    expect(frameOf({ ...FIT, zoom: actualSizeZoom(photo, screen, 2) }, photo, screen).width).toBeCloseTo(2000);
    expect(zoomPercent({ ...FIT, zoom: actualSizeZoom(photo, screen, 2) }, photo, screen, 2)).toBe(100);
    expect(zoomPercent(FIT, photo, screen, 1)).toBe(20);
  });
  it('toggles between the whole photo and 100%', () => {
    const close = toggleZoom(FIT, 500, 300, photo, screen, 1);
    expect(zoomPercent(close, photo, screen, 1)).toBe(100);
    expect(toggleZoom(close, 500, 300, photo, screen, 1)).toEqual(FIT);
  });
  it('still zooms into a photo smaller than the screen', () => {
    expect(toggleZoom(FIT, 500, 300, { width: 400, height: 300 }, screen, 1).zoom).toBe(2);
  });
});

describe('zoomTo', () => {
  it('keeps the spot under the pointer in place', () => {
    const start = zoomTo(FIT, 4, 500, 300, photo, screen);
    const before = pointAt(frameOf(start, photo, screen), 620, 250);
    const after = pointAt(frameOf(zoomTo(start, 6, 620, 250, photo, screen), photo, screen), 620, 250);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });
  it('stays between the whole photo and its limit', () => {
    expect(zoomTo(FIT, 0.1, 0, 0, photo, screen).zoom).toBe(1);
    expect(zoomTo(FIT, 9999, 0, 0, photo, screen).zoom).toBeCloseTo(20);
  });
});

describe('panBy', () => {
  it('follows the pointer', () => {
    const start = { zoom: 5, cx: 0.5, cy: 0.5 };
    const moved = frameOf(panBy(start, 40, -30, photo, screen), photo, screen);
    const from = frameOf(start, photo, screen);
    expect(moved.left - from.left).toBeCloseTo(40);
    expect(moved.top - from.top).toBeCloseTo(-30);
  });
  it('stops at the edge of the photo', () => {
    const frame = frameOf(panBy({ zoom: 5, cx: 0.5, cy: 0.5 }, 1e6, 1e6, photo, screen), photo, screen);
    expect(frame.left).toBeCloseTo(0);
    expect(frame.top).toBeCloseTo(0);
  });
});

describe('a view shared by two photos', () => {
  it('shows the same spot in copies of different size', () => {
    const view = { zoom: 4, cx: 0.4, cy: 0.6 };
    const big = pointAt(frameOf(view, photo, screen), 500, 300);
    const small = pointAt(frameOf(view, { width: 1600, height: 1200 }, screen), 500, 300);
    expect(small.x).toBeCloseTo(big.x);
    expect(small.y).toBeCloseTo(big.y);
  });
});
