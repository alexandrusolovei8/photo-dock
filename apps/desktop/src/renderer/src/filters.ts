import type { LibraryItem } from '../../shared-types';

export type KindFilter = 'all' | 'favorites' | 'photos' | 'videos';

export interface LibraryFilter {
  kind: KindFilter;
  query: string;
}

export const NO_FILTER: LibraryFilter = { kind: 'all', query: '' };

/** Lower case, without accents: "Córdoba" is found by typing "cordoba". */
const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

const matchesKind = (item: LibraryItem, kind: KindFilter) =>
  kind === 'all' ||
  (kind === 'favorites' && item.favorite) ||
  (kind === 'photos' && item.kind === 'photo') ||
  (kind === 'videos' && item.kind === 'video');

/** Items of the chosen kind whose file name, camera or lens contain every word typed. */
export function filterItems(items: LibraryItem[], { kind, query }: LibraryFilter): LibraryItem[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (kind === 'all' && words.length === 0) return items;
  return items.filter((item) => {
    if (!matchesKind(item, kind)) return false;
    if (words.length === 0) return true;
    const text = normalize([item.fileName, item.camera, item.lens].filter(Boolean).join(' '));
    return words.every((word) => text.includes(word));
  });
}
