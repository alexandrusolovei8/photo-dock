import type { LibraryItem } from '../../shared-types';

/** Very long panoramas and screenshots are cropped to these shapes, so rows stay even. */
const NARROWEST = 0.56;
const WIDEST = 2.4;

/** Width ÷ height of a tile. Falls back to the usual shape when the file does not say its size. */
export function aspectOf(item: Pick<LibraryItem, 'width' | 'height' | 'kind'>): number {
  const { width, height, kind } = item;
  if (!width || !height || width < 0 || height < 0) return kind === 'video' ? 16 / 9 : 4 / 3;
  return Math.min(WIDEST, Math.max(NARROWEST, width / height));
}

export type Density = 'compact' | 'medium' | 'large';
export const DENSITIES: readonly Density[] = ['compact', 'medium', 'large'];

/** The height rows aim for. Each row then grows a little until it fills the width. */
export const ROW_HEIGHT: Record<Density, number> = { compact: 110, medium: 180, large: 290 };

export function parseDensity(value: unknown): Density {
  return DENSITIES.find((density) => density === value) ?? 'medium';
}
