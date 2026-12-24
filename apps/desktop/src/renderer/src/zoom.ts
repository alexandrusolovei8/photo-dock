/** Geometry of the zoomable photo. Pure, so it can be tested and shared by the two panes of Compare. */

export interface Size {
  width: number;
  height: number;
}

/**
 * What part of a photo is on screen. Everything is relative to the photo, not to pixels, so the same
 * view shows the same spot in two photos of different sizes.
 */
export interface ZoomView {
  /** 1 shows the whole photo. */
  zoom: number;
  /** The point of the photo at the centre of the screen, from 0 to 1. */
  cx: number;
  cy: number;
}

export const FIT: ZoomView = { zoom: 1, cx: 0.5, cy: 0.5 };

export interface Frame {
  left: number;
  top: number;
  width: number;
  height: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** CSS pixels per photo pixel that show the whole photo. Small photos are not enlarged. */
export function fitScale(photo: Size, screen: Size): number {
  return Math.min(1, screen.width / photo.width, screen.height / photo.height);
}

/** The zoom at which one photo pixel covers exactly one physical screen pixel. */
export function actualSizeZoom(photo: Size, screen: Size, pixelRatio: number): number {
  return Math.max(1, 1 / pixelRatio / fitScale(photo, screen));
}

/** The zoom shown to the user: 100 means one photo pixel per screen pixel. */
export function zoomPercent(view: ZoomView, photo: Size, screen: Size, pixelRatio: number): number {
  return Math.round(view.zoom * fitScale(photo, screen) * pixelRatio * 100);
}

/** Keeps the photo's edges against the screen's edges: no dragging it out of sight. */
export function clampView(view: ZoomView, photo: Size, screen: Size): ZoomView {
  const scale = fitScale(photo, screen) * view.zoom;
  const axis = (center: number, length: number, room: number) => {
    if (length <= room) return 0.5;
    const half = room / 2 / length;
    return clamp(center, half, 1 - half);
  };
  return {
    zoom: view.zoom,
    cx: axis(view.cx, photo.width * scale, screen.width),
    cy: axis(view.cy, photo.height * scale, screen.height),
  };
}

/** Where to draw the photo, in CSS pixels from the corner of its pane. */
export function frameOf(view: ZoomView, photo: Size, screen: Size): Frame {
  const { cx, cy } = clampView(view, photo, screen);
  const scale = fitScale(photo, screen) * view.zoom;
  const width = photo.width * scale;
  const height = photo.height * scale;
  return { width, height, left: screen.width / 2 - cx * width, top: screen.height / 2 - cy * height };
}

/** Changes the zoom keeping the spot under the pointer in place (`x`, `y` from the pane's corner). */
export function zoomTo(view: ZoomView, zoom: number, x: number, y: number, photo: Size, screen: Size): ZoomView {
  const from = clampView(view, photo, screen);
  const fit = fitScale(photo, screen);
  const next = clamp(zoom, 1, Math.max(8, 4 / fit));
  const shift = (offset: number, length: number) => offset / (length * fit * from.zoom) - offset / (length * fit * next);
  return clampView(
    {
      zoom: next,
      cx: from.cx + shift(x - screen.width / 2, photo.width),
      cy: from.cy + shift(y - screen.height / 2, photo.height),
    },
    photo,
    screen,
  );
}

/** Moves the photo by a distance in CSS pixels, as a drag does. */
export function panBy(view: ZoomView, dx: number, dy: number, photo: Size, screen: Size): ZoomView {
  const from = clampView(view, photo, screen);
  const scale = fitScale(photo, screen) * view.zoom;
  return clampView(
    { zoom: view.zoom, cx: from.cx - dx / (photo.width * scale), cy: from.cy - dy / (photo.height * scale) },
    photo,
    screen,
  );
}

/** Whole photo ↔ 100% at a point. A photo that already fits at 100% is doubled instead. */
export function toggleZoom(view: ZoomView, x: number, y: number, photo: Size, screen: Size, pixelRatio: number): ZoomView {
  if (view.zoom > 1.01) return FIT;
  const actual = actualSizeZoom(photo, screen, pixelRatio);
  return zoomTo(view, actual > 1.05 ? actual : 2, x, y, photo, screen);
}
