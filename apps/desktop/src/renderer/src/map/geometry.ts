/** Pure helpers for the photo map: clustering, fitting and zooming. All in map units. */

export interface Point {
  x: number;
  y: number;
}

export interface View {
  /** Zoom factor (1 = whole world). */
  k: number;
  tx: number;
  ty: number;
}

export interface Cluster<T extends Point> extends Point {
  items: T[];
}

/**
 * Groups points that fall in the same square of `cell` map units and places each group at the
 * average position of its points. Deterministic and fast: one pass over the points.
 */
export function clusterPoints<T extends Point>(points: T[], cell: number): Cluster<T>[] {
  const cells = new Map<string, T[]>();
  for (const point of points) {
    const key = `${Math.floor(point.x / cell)}:${Math.floor(point.y / cell)}`;
    const bucket = cells.get(key);
    if (bucket) bucket.push(point);
    else cells.set(key, [point]);
  }
  return [...cells.values()]
    .map((items) => ({
      x: items.reduce((sum, p) => sum + p.x, 0) / items.length,
      y: items.reduce((sum, p) => sum + p.y, 0) / items.length,
      items,
    }))
    .sort((a, b) => a.items.length - b.items.length); // Big bubbles drawn last, on top.
}

/** The view that shows all points, with some margin, never zooming in further than `maxK`. */
export function fitView(points: Point[], width: number, height: number, maxK = 40, margin = 0.15): View {
  if (points.length === 0) return { k: 1, tx: 0, ty: 0 };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const spanX = Math.max(x1 - x0, 1e-6);
  const spanY = Math.max(y1 - y0, 1e-6);
  const k = Math.max(1, Math.min(maxK, ((1 - 2 * margin) * width) / spanX, ((1 - 2 * margin) * height) / spanY));
  return clampView({ k, tx: width / 2 - k * ((x0 + x1) / 2), ty: height / 2 - k * ((y0 + y1) / 2) }, width, height);
}

/** Zooms by `factor` keeping the map point under (cx, cy) in place. */
export function zoomAt(view: View, factor: number, cx: number, cy: number, width: number, height: number, maxK = 200): View {
  const k = Math.min(maxK, Math.max(1, view.k * factor));
  const ratio = k / view.k;
  return clampView({ k, tx: cx - (cx - view.tx) * ratio, ty: cy - (cy - view.ty) * ratio }, width, height);
}

/** Keeps the map from being dragged out of sight. */
export function clampView(view: View, width: number, height: number): View {
  const clamp = (value: number, size: number) => Math.min(0, Math.max(size - size * view.k, value));
  return { k: view.k, tx: clamp(view.tx, width), ty: clamp(view.ty, height) };
}
