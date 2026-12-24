import type { LibraryItem } from '../../shared-types';

/** A library item for unit tests. `id` may be short: it is repeated to look like a hash. */
export function makeItem(id: string, extra: Partial<LibraryItem> = {}): LibraryItem {
  return {
    sha256: id.repeat(64).slice(0, 64),
    relativePath: `2024/07/${id}.jpg`,
    fileName: `${id}.jpg`,
    takenAt: 0,
    size: 100,
    kind: 'photo',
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
    decision: null,
    favorite: false,
    ...extra,
  };
}
