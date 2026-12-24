import { describe, expect, it } from 'vitest';
import { NO_FILTER, filterItems, type KindFilter } from './filters';
import { makeItem } from './testing';

const items = [
  makeItem('a', { fileName: 'Córdoba_01.jpg', camera: 'Fujifilm X-T5', favorite: true }),
  makeItem('b', { fileName: 'IMG_2001.jpg', camera: 'Google Pixel 8', lens: 'Ultra wide' }),
  makeItem('c', { fileName: 'VID_2001.mp4', camera: 'Google Pixel 8', kind: 'video' }),
];
const names = (kind: KindFilter, query = '') => filterItems(items, { kind, query }).map((item) => item.fileName);

describe('filterItems', () => {
  it('returns the very same list when there is no filter', () => {
    expect(filterItems(items, NO_FILTER)).toBe(items);
    expect(filterItems(items, { kind: 'all', query: '   ' })).toBe(items);
  });

  it('filters by kind', () => {
    expect(names('favorites')).toEqual(['Córdoba_01.jpg']);
    expect(names('photos')).toEqual(['Córdoba_01.jpg', 'IMG_2001.jpg']);
    expect(names('videos')).toEqual(['VID_2001.mp4']);
  });

  it('searches file name, camera and lens, ignoring case and accents', () => {
    expect(names('all', 'cordoba')).toEqual(['Córdoba_01.jpg']);
    expect(names('all', 'PIXEL')).toEqual(['IMG_2001.jpg', 'VID_2001.mp4']);
    expect(names('all', 'ultra')).toEqual(['IMG_2001.jpg']);
  });

  it('needs every word, and combines with the kind', () => {
    expect(names('all', 'pixel 2001')).toHaveLength(2);
    expect(names('photos', 'pixel 2001')).toEqual(['IMG_2001.jpg']);
    expect(names('all', 'pixel fujifilm')).toEqual([]);
  });
});
