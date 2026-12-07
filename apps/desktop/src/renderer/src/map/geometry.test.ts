import { describe, expect, it } from 'vitest';
import { clampView, clusterPoints, fitView, zoomAt } from './geometry';

describe('clusterPoints', () => {
  it('merges points in the same cell and averages their position', () => {
    const clusters = clusterPoints(
      [
        { x: 1, y: 1, id: 'a' },
        { x: 3, y: 3, id: 'b' },
        { x: 50, y: 50, id: 'c' },
      ],
      10,
    );
    expect(clusters).toEqual([
      { x: 50, y: 50, items: [{ x: 50, y: 50, id: 'c' }] },
      { x: 2, y: 2, items: [{ x: 1, y: 1, id: 'a' }, { x: 3, y: 3, id: 'b' }] },
    ]);
  });

  it('splits clusters when zooming in (smaller cells)', () => {
    const points = [{ x: 1, y: 1 }, { x: 3, y: 3 }];
    expect(clusterPoints(points, 10)).toHaveLength(1);
    expect(clusterPoints(points, 1)).toHaveLength(2);
  });
});

describe('fitView', () => {
  it('shows the whole world when there are no points', () => {
    expect(fitView([], 1000, 600)).toEqual({ k: 1, tx: 0, ty: 0 });
  });

  it('centres and zooms on the points', () => {
    const view = fitView([{ x: 400, y: 200 }, { x: 420, y: 220 }], 1000, 600);
    expect(view.k).toBe(21); // Limited by the height: 70% of 600 over a span of 20.
    expect(410 * view.k + view.tx).toBeCloseTo(500);
    expect(210 * view.k + view.ty).toBeCloseTo(300);
  });

  it('never zooms out beyond the whole world', () => {
    expect(fitView([{ x: 0, y: 0 }, { x: 1000, y: 600 }], 1000, 600).k).toBe(1);
  });
});

describe('zoomAt', () => {
  it('keeps the point under the cursor in place', () => {
    const view = zoomAt({ k: 2, tx: -100, ty: -50 }, 2, 300, 200, 1000, 600);
    const mapX = (300 - -100) / 2;
    expect(mapX * view.k + view.tx).toBeCloseTo(300);
    expect(view.k).toBe(4);
  });

  it('does not zoom out below the whole world', () => {
    expect(zoomAt({ k: 1, tx: 0, ty: 0 }, 0.5, 500, 300, 1000, 600)).toEqual({ k: 1, tx: 0, ty: 0 });
  });
});

describe('clampView', () => {
  it('stops the map leaving the screen', () => {
    expect(clampView({ k: 2, tx: 500, ty: -5000 }, 1000, 600)).toEqual({ k: 2, tx: 0, ty: -600 });
  });
});
