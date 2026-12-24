import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { LibraryItem } from '../../shared-types';
import { AlbumPicker } from './AlbumPicker';
import { NO_FILTER, filterItems, type KindFilter, type LibraryFilter } from './filters';
import { count } from './format';
import { groupByMonth } from './grouping';
import { usePreference, useStable } from './hooks';
import { CloseIcon, SearchIcon } from './icons';
import { DENSITIES, ROW_HEIGHT, parseDensity } from './layout';
import { useLibrary } from './library';
import { Lightbox } from './Lightbox';
import { PhotoGrid } from './PhotoGrid';
import { toggled } from './selection';
import { Banner, Empty, GridSkeleton, View } from './ui';

const KINDS: { kind: KindFilter; label: string }[] = [
  { kind: 'all', label: 'All' },
  { kind: 'favorites', label: 'Favorites' },
  { kind: 'photos', label: 'Photos' },
  { kind: 'videos', label: 'Videos' },
];

export function LibraryView({ empty }: { empty: React.ReactNode }) {
  const library = useLibrary();
  const { items, albums, toggleFavorite } = library;
  const [filter, setFilter] = useState<LibraryFilter>(NO_FILTER);
  // Typing stays quick in big libraries: the grid catches up when it can.
  const shownFilter = useDeferredValue(filter);
  const filtered = useMemo(() => filterItems(items, shownFilter), [items, shownFilter]);
  const groups = useMemo(() => groupByMonth(filtered), [filtered]);
  const [density, setDensity] = usePreference('density', parseDensity);
  const [open, setOpen] = useState<string | null>(null);
  // `null` when not selecting.
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const select = useCallback((item: LibraryItem) => {
    setNotice(null);
    setSelected((current) => toggled(current ?? new Set(), item.sha256));
  }, []);
  const show = useCallback((item: LibraryItem) => setOpen(item.sha256), []);
  // The tiles only re-render when their photo changes, so this must not change with every refresh.
  const favorite = useStable(toggleFavorite);

  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f' && search.current) {
        event.preventDefault();
        search.current.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (library.status === 'loading') {
    return (
      <View>
        <GridSkeleton />
      </View>
    );
  }
  if (items.length === 0) return <View>{empty}</View>;

  const chosen = selected ? [...selected].filter((sha256) => library.bySha.has(sha256)) : [];

  return (
    <View
      bar={
        selected ? (
          <>
            <p className="bar-title" aria-live="polite">
              {chosen.length === 0 ? 'Click photos to select them' : `${chosen.length.toLocaleString()} selected`}
            </p>
            <span className="actions">
              <AlbumPicker
                sha256s={chosen}
                albums={albums}
                onDone={(message) => {
                  setNotice(message);
                  setSelected(null);
                }}
              />
              <button type="button" onClick={() => setSelected(null)}>
                Cancel
              </button>
            </span>
          </>
        ) : (
          <>
            <div className="segmented" role="group" aria-label="Show">
              {KINDS.map(({ kind, label }) => (
                <button key={kind} type="button" aria-pressed={filter.kind === kind} onClick={() => setFilter({ ...filter, kind })}>
                  {label}
                </button>
              ))}
            </div>
            <label className="search">
              <SearchIcon />
              <input
                ref={search}
                type="text"
                value={filter.query}
                placeholder="File name or camera"
                aria-label="Search by file name or camera"
                spellCheck={false}
                onChange={(event) => setFilter({ ...filter, query: event.target.value })}
                onKeyDown={(event) => event.key === 'Escape' && setFilter({ ...filter, query: '' })}
              />
              {filter.query && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Clear search"
                  onClick={() => {
                    setFilter({ ...filter, query: '' });
                    search.current?.focus();
                  }}
                >
                  <CloseIcon />
                </button>
              )}
            </label>
            <span className="actions">
              <label className="density" title="Thumbnail size">
                <span aria-hidden="true" className="density-small" />
                <input
                  type="range"
                  min={0}
                  max={DENSITIES.length - 1}
                  step={1}
                  value={DENSITIES.indexOf(density)}
                  aria-label="Thumbnail size"
                  aria-valuetext={density}
                  onChange={(event) => setDensity(DENSITIES[Number(event.target.value)] ?? 'medium')}
                />
                <span aria-hidden="true" className="density-large" />
              </label>
              <button
                type="button"
                onClick={() => {
                  setNotice(null);
                  setSelected(new Set());
                }}
              >
                Select
              </button>
            </span>
          </>
        )
      }
    >
      {notice && <Banner tone="success" text={notice} onDismiss={() => setNotice(null)} />}
      {filtered.length === 0 ? (
        <Empty title={shownFilter.kind === 'favorites' && !shownFilter.query ? 'No favorites yet' : 'No photos match'}>
          <p className="muted">
            {shownFilter.kind === 'favorites' && !shownFilter.query
              ? 'Point at a photo and press the star, or press F while looking at it.'
              : 'Try another file name or camera, or show everything again.'}
          </p>
          <button type="button" onClick={() => setFilter(NO_FILTER)}>
            Show all {count(items.length, 'item')}
          </button>
        </Empty>
      ) : (
        <div style={{ '--row': `${ROW_HEIGHT[density]}px` } as CSSProperties}>
          {groups.map((group) => (
            <section key={group.key} className="month" aria-label={group.label}>
              <h2>
                {group.label} <span className="muted small">{group.items.length.toLocaleString()}</span>
              </h2>
              <PhotoGrid photos={group.items} selected={selected} onOpen={show} onFavorite={favorite} onSelect={select} />
            </section>
          ))}
        </div>
      )}
      {open && <Lightbox photos={filtered} start={open} onClose={() => setOpen(null)} />}
    </View>
  );
}
