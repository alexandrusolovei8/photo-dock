import { geoMercator, geoPath } from 'd3-geo';
import { useEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from 'react';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import countriesTopology from 'world-atlas/countries-50m.json';
import type { LibraryItem } from '../../../shared-types';
import { Viewer } from '../LibraryGrid';
import { clampView, clusterPoints, fitView, zoomAt, type View } from './geometry';

// The map is drawn in a fixed 1000×640 space and scaled to the window by the SVG viewBox.
const W = 1000;
const H = 640;
/** Bubbles closer than this many screen pixels merge into one. */
const CELL_PX = 48;

const topology = countriesTopology as unknown as Topology<{ countries: GeometryCollection }>;
const countries = feature(topology, topology.objects.countries);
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

const thumbUrl = (sha256: string) => `photodock://thumb/${sha256}`;

export function MapView({ items }: { items: LibraryItem[] }) {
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
  const [selected, setSelected] = useState<LibraryItem[] | null>(null);
  // The library loads after the map: frame the photos once they arrive.
  const framed = useRef(located.length > 0);
  useEffect(() => {
    if (!framed.current && located.length > 0) {
      framed.current = true;
      setView(fitView(located, W, H));
    }
  }, [located]);
  const [open, setOpen] = useState<LibraryItem | null>(null);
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

  const onWheel = (event: WheelEvent<SVGSVGElement>) => {
    const { x, y } = toMap(event.clientX, event.clientY);
    setView((v) => zoomAt(v, Math.exp(-event.deltaY * 0.0015), x, y, W, H));
  };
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

  return (
    <>
      <div className="toolbar">
        <p>
          <strong>{located.length.toLocaleString()}</strong> photos with a place
          {withoutPlace > 0 && <span className="muted"> · {withoutPlace.toLocaleString()} without one</span>}
        </p>
        <div className="zoom">
          <button type="button" onClick={() => setView((v) => zoomAt(v, 1.6, W / 2, H / 2, W, H))} aria-label="Zoom in">
            +
          </button>
          <button type="button" onClick={() => setView((v) => zoomAt(v, 1 / 1.6, W / 2, H / 2, W, H))} aria-label="Zoom out">
            −
          </button>
          <button type="button" onClick={() => setView(fitView(located, W, H))}>
            Fit photos
          </button>
        </div>
      </div>

      <svg
        ref={svg}
        className="map"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Map of where your photos were taken"
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerUp}
      >
        <defs>
          <clipPath id="bubble" clipPathUnits="objectBoundingBox">
            <circle cx="0.5" cy="0.5" r="0.5" />
          </clipPath>
        </defs>
        <rect width={W} height={H} className="sea" />
        <g transform={`translate(${view.tx} ${view.ty}) scale(${view.k})`}>
          {countryPaths.map((c) => (
            <path key={c.key} d={c.d} className="land" vectorEffect="non-scaling-stroke" />
          ))}
        </g>
        {clusters.map((cluster) => {
          const newest = cluster.items.reduce((a, b) => (b.item.takenAt > a.item.takenAt ? b : a));
          const r = Math.min(34, 18 + 4 * Math.log2(cluster.items.length)) * unit;
          const badge = 10 * unit;
          return (
            <g
              key={newest.item.sha256}
              className="bubble"
              role="button"
              aria-label={`${cluster.items.length} ${cluster.items.length === 1 ? 'photo' : 'photos'}`}
              onClick={() => !justDragged.current && setSelected(cluster.items.map((p) => p.item))}
            >
              <circle cx={cluster.x} cy={cluster.y} r={r + 2 * unit} className="bubble-ring" />
              <image
                href={thumbUrl(newest.item.sha256)}
                x={cluster.x - r}
                y={cluster.y - r}
                width={r * 2}
                height={r * 2}
                preserveAspectRatio="xMidYMid slice"
                clipPath="url(#bubble)"
              />
              {cluster.items.length > 1 && (
                <>
                  <circle cx={cluster.x + r * 0.75} cy={cluster.y - r * 0.75} r={badge} className="bubble-count" />
                  <text
                    x={cluster.x + r * 0.75}
                    y={cluster.y - r * 0.75 + badge * 0.38}
                    textAnchor="middle"
                    className="bubble-text"
                    fontSize={badge * 1.05}
                  >
                    {cluster.items.length > 99 ? '99+' : cluster.items.length}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
      <p className="muted small">
        Map data: Natural Earth. The map is drawn on your computer: your photo locations never leave it.
      </p>

      {selected && (
        <section className="place" aria-label="Photos at this place">
          <h2>
            {selected.length} {selected.length === 1 ? 'photo' : 'photos'} here{' '}
            <button type="button" onClick={() => setSelected(null)}>
              Close
            </button>
          </h2>
          <ul className="grid">
            {[...selected]
              .sort((a, b) => b.takenAt - a.takenAt)
              .map((item) => (
                <li key={item.sha256}>
                  <button type="button" className="tile" onClick={() => setOpen(item)} title={item.fileName}>
                    <img src={thumbUrl(item.sha256)} alt={item.fileName} loading="lazy" />
                  </button>
                </li>
              ))}
          </ul>
        </section>
      )}
      {open && <Viewer item={open} onClose={() => setOpen(null)} />}
    </>
  );
}
