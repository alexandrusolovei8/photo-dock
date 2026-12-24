import { memo, type CSSProperties, type ReactNode } from 'react';
import type { LibraryItem } from '../../shared-types';
import { CheckIcon, StarIcon, ZoomInIcon } from './icons';
import { aspectOf } from './layout';
import { Thumb } from './Photo';

export interface GridActions {
  onOpen: (item: LibraryItem) => void;
  onFavorite?: (item: LibraryItem) => void;
  /** Ticks or unticks a photo. The first tick starts a selection. */
  onSelect?: (item: LibraryItem) => void;
}

/** Photos in rows of equal height that fill the width, each one with its own shape. */
export function PhotoGrid({
  photos,
  selected = null,
  ...actions
}: { photos: LibraryItem[]; selected?: ReadonlySet<string> | null } & GridActions) {
  return (
    <ul className="grid">
      {photos.map((item) => (
        <GridTile
          key={item.sha256}
          item={item}
          selecting={selected !== null}
          selected={selected?.has(item.sha256) ?? false}
          {...actions}
        />
      ))}
    </ul>
  );
}

type GridTileProps = { item: LibraryItem; selecting: boolean; selected: boolean } & GridActions;

/** Lists come fresh from the main process every time: compare what a tile shows, not object identity. */
const sameTile = (a: GridTileProps, b: GridTileProps) =>
  a.selecting === b.selecting &&
  a.selected === b.selected &&
  a.onOpen === b.onOpen &&
  a.onFavorite === b.onFavorite &&
  a.onSelect === b.onSelect &&
  a.item.sha256 === b.item.sha256 &&
  a.item.favorite === b.item.favorite &&
  a.item.decision === b.item.decision &&
  a.item.width === b.item.width &&
  a.item.height === b.item.height;

const GridTile = memo(function GridTile({ item, selecting, selected, onOpen, onFavorite, onSelect }: GridTileProps) {
  const ticking = selecting && onSelect;
  return (
    <Tile
      item={item}
      className={`${selected ? 'selected' : ''} ${item.decision === 'discard' ? 'discarded' : ''}`}
      pressed={ticking ? selected : undefined}
      onClick={() => (ticking ? onSelect(item) : onOpen(item))}
    >
      {/* Mouse shortcuts: the keyboard has F in the viewer and the Select button. */}
      {onSelect && (
        <button
          type="button"
          tabIndex={-1}
          className="tile-check"
          aria-label={`Select ${item.fileName}`}
          aria-pressed={selected}
          onClick={() => onSelect(item)}
        >
          <CheckIcon />
        </button>
      )}
      {onFavorite ? (
        <button
          type="button"
          tabIndex={-1}
          className={`tile-star${item.favorite ? ' on' : ''}`}
          aria-label={`Favorite ${item.fileName}`}
          aria-pressed={item.favorite}
          onClick={() => onFavorite(item)}
        >
          <StarIcon filled={item.favorite} />
        </button>
      ) : (
        item.favorite && (
          <span className="tile-star on" role="img" aria-label="Favorite">
            <StarIcon filled />
          </span>
        )
      )}
      {!selecting && (
        <span className="tile-cue" aria-hidden="true">
          <ZoomInIcon />
        </span>
      )}
    </Tile>
  );
}, sameTile);

/** One photo in a grid. `children` are drawn on top of it. */
export function Tile({
  item,
  className = '',
  pressed,
  title,
  onClick,
  children,
}: {
  item: LibraryItem;
  className?: string;
  pressed?: boolean;
  title?: string;
  onClick: () => void;
  children?: ReactNode;
}) {
  return (
    <li className={`tile ${className}`} style={{ '--ratio': aspectOf(item) } as CSSProperties}>
      <button type="button" className="tile-photo" aria-pressed={pressed} title={title ?? item.fileName} onClick={onClick}>
        <Thumb sha256={item.sha256} alt={item.fileName} />
      </button>
      {children}
      {item.kind === 'video' && <span className="badge video">Video</span>}
    </li>
  );
}
