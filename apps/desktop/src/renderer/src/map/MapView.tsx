import { geoMercator, geoPath } from 'd3-geo';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import type { LibraryItem } from '../../../shared-types';
import { count } from '../format';
import { useStable } from '../hooks';
import { useLibrary } from '../library';
import { Lightbox } from '../Lightbox';
import { thumbUrl } from '../media';
import { PhotoGrid } from '../PhotoGrid';
import { Empty, View as Page } from '../ui';
import { clampView, clusterPoints, fitView, zoomAt, type Cluster, type View } from './geometry';
import { countries } from './world';

// The map is drawn in a fixed 1000×640 space and scaled to the window by the SVG viewBox.
const W = 1000;
const H = 640;
/** Bubbles closer than this many screen pixels merge into one. */
const CELL_PX = 48;

// Mercator, framed from 58°S to 80°N: the inhabited world fills the box.
const projection = geoMercator().fitExtent(
  [
    [0, 0],
    [W, H],
  ],
  { type: 'MultiPoint', coordinates: [[-180, -58], [180, 80]] },
);
const countryPaths = countries.features.map((country, i) => ({
  key: String(country.id ?? i),
  d: geoPath(projection)(country) ?? '',
}));

interface Located {
  item: LibraryItem;
  x: number;
  y: number;
}

export function MapView() {
  const { items, bySha, toggleFavorite, status } = useLibrary();
  const located = useMemo<Located[]>(
    () =>
      items.flatMap((item) => {
        if (item.latitude === null || item.longitude === null) return [];
        const p = projection([item.longitude, item.latitude]);
        return p ? [{ item, x: p[0], y: p[1] }] : [];
      }),
    [items],
  );
  const [view, setView] = useState<View>(() => fitView(located, W, H));
  const [selected, setSelected] = useState<string[] | null>(null);
  // The library loads after the map: frame the photos once they arrive.
  const framed = useRef(located.length > 0);
  useEffect(() => {
    if (!framed.current && located.length > 0) {
      framed.current = true;
      setView(fitView(located, W, H));
    }
  }, [located]);
  const [open, setOpen] = useState<string | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  // Map units per screen pixel, so bubbles keep the same size however wide the window is.
  const [unit, setUnit] = useState(1);
  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setUnit(W / Math.max(1, element.clientWidth)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const drag = useRef<{ x: number; y: number; view: View; moved: boolean } | null>(null);
  // A drag that ends on a bubble must not count as a click on it.
  const justDragged = useRef(false);

  const clusters = useMemo(
    () =>
      clusterPoints(
        located.map((p) => ({ ...p, x: p.x * view.k + view.tx, y: p.y * view.k + view.ty })),
        CELL_PX * unit,
      ),
    [located, view, unit],
  );

  /** Converts a mouse position to map units. */
  const toMap = (clientX: number, clientY: number) => {
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return { x: W / 2, y: H / 2 };
    const p = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
    return { x: p.x, y: p.y };
  };

  const onWheel = useEffectEvent((event: WheelEvent) => {
    event.preventDefault();
    const { x, y } = toMap(event.clientX, event.clientY);
    setView((v) => zoomAt(v, Math.exp(-event.deltaY * 0.0015), x, y, W, H));
  });
  useEffect(() => {
    // React's own wheel listener is passive: the page would scroll while the map zooms.
    const element = svg.current;
    if (!element) return;
    const listener = (event: WheelEvent) => onWheel(event);
    element.addEventListener('wheel', listener, { passive: false });
    return () => element.removeEventListener('wheel', listener);
  }, []);
  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    drag.current = { ...toMap(event.clientX, event.clientY), view, moved: false };
    justDragged.current = false;
  };
  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const start = drag.current;
    if (!start) return;
    const { x, y } = toMap(event.clientX, event.clientY);
    if (!start.moved && Math.abs(x - start.x) + Math.abs(y - start.y) > 3) {
      start.moved = true;
      // Capture only once it is really a drag, so plain clicks still reach the bubbles.
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (!start.moved) return;
    setView(clampView({ k: start.view.k, tx: start.view.tx + x - start.x, ty: start.view.ty + y - start.y }, W, H));
  };
  const onPointerUp = () => {
    justDragged.current = drag.current?.moved ?? false;
    drag.current = null;
  };

  const withoutPlace = items.length - located.length;
  const here = (selected ?? [])
    .map((sha256) => bySha.get(sha256))
    .filter((item): item is LibraryItem => item !== undefined)
    .sort((a, b) => b.takenAt - a.takenAt);
  const show = useStable((item: LibraryItem) => setOpen(item.sha256));
  const favorite = useStable(toggleFavorite);

  return (
    <Page
      className="map-view"
      bar={
        <>
          <p className="bar-title">
            <strong>{count(located.length, 'photo')}</strong> with a place
            {withoutPlace > 0 && <span className="muted"> · {withoutPlace.toLocaleString()} without one</span>}
          </p>
          <div className="actions">
            <button type="button" onClick={() => setView((v) => zoomAt(v, 1.6, W / 2, H / 2, W, H))} aria-label="Zoom in">
              +
            </button>
            <button
              type="button"
              onClick={() => setView((v) => zoomAt(v, 1 / 1.6, W / 2, H / 2, W, H))}
              aria-label="Zoom out"
            >
              −
            </button>
            <button type="button" onClick={() => setView(fitView(located, W, H))} disabled={located.length === 0}>
              Fit photos
            </button>
          </div>
        </>
      }
    >
      <div className={`map-layout${here.length > 0 ? ' with-place' : ''}`}>
        <div className="map-frame">
          <svg
            ref={svg}
            className="map"
            viewBox={`0 0 ${W} ${H}`}
            role="group"
            aria-label="Map of where your photos were taken"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={onPointerUp}
          >
            <defs>
              <clipPath id="map-edge">
                <rect width={W} height={H} />
              </clipPath>
              <clipPath id="bubble" clipPathUnits="objectBoundingBox">
                <circle cx="0.5" cy="0.5" r="0.5" />
              </clipPath>
            </defs>
            <rect width={W} height={H} className="sea" />
            <g clipPath="url(#map-edge)">
              <g transform={`translate(${view.tx} ${view.ty}) scale(${view.k})`}>
                {countryPaths.map((c) => (
                  <path key={c.key} d={c.d} className="land" vectorEffect="non-scaling-stroke" />
                ))}
              </g>
              {clusters.map((cluster) => (
                <Bubble
                  key={newestOf(cluster.items).item.sha256}
                  cluster={cluster}
                  unit={unit}
                  dragged={justDragged}
                  onOpen={() => setSelected(cluster.items.map((p) => p.item.sha256))}
                />
              ))}
            </g>
          </svg>
          {status === 'ready' && located.length === 0 && (
            <div className="map-empty">
              <Empty title="No photos with a place">
                <p className="muted">Photos taken with location turned on in the camera app appear here.</p>
              </Empty>
            </div>
          )}
        </div>

        {here.length > 0 && (
          <section className="place" aria-label="Photos at this place">
            <h2>
              {count(here.length, 'photo')} here{' '}
              <button type="button" onClick={() => setSelected(null)}>
                Close
              </button>
            </h2>
            <PhotoGrid photos={here} onOpen={show} onFavorite={favorite} />
          </section>
        )}
      </div>
      <p className="muted small">
        Map data: Natural Earth. The map is drawn on your computer: your photo locations never leave it.
      </p>
      {open && <Lightbox photos={here} start={open} onClose={() => setOpen(null)} />}
    </Page>
  );
}

const newestOf = (points: Located[]) => points.reduce((a, b) => (b.item.takenAt > a.item.takenAt ? b : a));

/** One or more photos at a place. Works with the mouse, and with Tab and Enter or Space. */
function Bubble({
  cluster,
  unit,
  dragged,
  onOpen,
}: {
  cluster: Cluster<Located>;
  unit: number;
  dragged: RefObject<boolean>;
  onOpen: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const newest = newestOf(cluster.items).item;
  const size = cluster.items.length;
  const r = Math.min(34, 18 + 4 * Math.log2(size)) * unit;
  const badge = 10 * unit;
  return (
    <g
      className="bubble"
      role="button"
      tabIndex={0}
      aria-label={size === 1 ? newest.fileName : `${count(size, 'photo')}, the newest is ${newest.fileName}`}
      onClick={() => !dragged.current && onOpen()}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        onOpen();
      }}
    >
      <circle cx={cluster.x} cy={cluster.y} r={r + 2 * unit} className="bubble-ring" />
      {failed ? (
        <circle cx={cluster.x} cy={cluster.y} r={r} className="bubble-missing" />
      ) : (
        <image
          href={thumbUrl(newest.sha256)}
          x={cluster.x - r}
          y={cluster.y - r}
          width={r * 2}
          height={r * 2}
          preserveAspectRatio="xMidYMid slice"
          clipPath="url(#bubble)"
          onError={() => setFailed(true)}
        />
      )}
      {size > 1 && (
        <>
          <circle cx={cluster.x + r * 0.75} cy={cluster.y - r * 0.75} r={badge} className="bubble-count" />
          <text
            x={cluster.x + r * 0.75}
            y={cluster.y - r * 0.75 + badge * 0.38}
            textAnchor="middle"
            className="bubble-text"
            fontSize={badge * 1.05}
          >
            {size > 99 ? '99+' : size}
          </text>
        </>
      )}
    </g>
  );
}
