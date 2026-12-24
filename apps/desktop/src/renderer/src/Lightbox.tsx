import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { LibraryItem } from '../../shared-types';
import { formatBytes, formatDimensions, formatShutter } from './format';
import { useDialog, usePreference } from './hooks';
import { CheckIcon, CloseIcon, InfoIcon, NextIcon, PreviousIcon, StarIcon, TrashIcon } from './icons';
import { useLibrary } from './library';
import { countryAt } from './map/world';
import { originalUrl } from './media';
import { Thumb } from './Photo';
import { Banner } from './ui';
import { FIT, actualSizeZoom, panBy, zoomTo, type ZoomView } from './zoom';
import { ZoomControls, zoomByStep } from './ZoomControls';
import { ZoomPane, type PaneInfo } from './ZoomPane';

/** Photos drawn in the filmstrip on each side of the current one: a library can have thousands. */
const STRIP = 30;
const PAN_STEP = 80;

/**
 * Full-screen viewer with a filmstrip, zoom and the photo's details. It goes through `photos` in the
 * order they had when it opened, so removing a favorite while looking at favorites does not make
 * the photo jump away.
 */
export function Lightbox({ photos, start, onClose }: { photos: LibraryItem[]; start: string; onClose: () => void }) {
  const library = useLibrary();
  const { bySha } = library;
  const [order] = useState(() => photos.map((item) => item.sha256));
  const [current, setCurrent] = useState(start);
  const [view, setView] = useState<ZoomView>(FIT);
  const [info, setInfo] = useState<PaneInfo | null>(null);
  const [details, setDetails] = usePreference('details', (value) =>
    value === 'open' || (value === null && window.innerWidth > 720) ? 'open' : 'closed',
  );

  const available = useMemo(() => order.filter((sha256) => bySha.has(sha256)), [order, bySha]);
  // If the photo was trashed meanwhile, show the one that took its place.
  const index = available.includes(current)
    ? available.indexOf(current)
    : Math.min(available.length - 1, Math.max(0, order.slice(0, order.indexOf(current)).filter((s) => bySha.has(s)).length));
  const item = bySha.get(available[index] ?? '');

  const dialog = useRef<HTMLDivElement>(null);
  useDialog(dialog, onClose);

  const show = useCallback((sha256: string) => {
    setCurrent(sha256);
    setView(FIT);
  }, []);
  const go = (step: 1 | -1) => {
    const next = available[index + step];
    if (next) show(next);
  };
  /** Pressing the same decision again takes it back. */
  const decide = (decision: 'keep' | 'discard') =>
    item && library.setReview(item, { decision: item.decision === decision ? null : decision });

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey || !item) return;
    const inVideo = event.target instanceof Element && event.target.closest('video') !== null;
    const arrow = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key];
    if (arrow) {
      if (event.shiftKey && info) {
        setView((v) => panBy(v, arrow[0]! * PAN_STEP, arrow[1]! * PAN_STEP, info.photo, info.screen));
      } else if (arrow[0] && !inVideo) go(arrow[0] === 1 ? -1 : 1);
      else return;
      event.preventDefault();
      return;
    }
    // Holding a letter down must not flip a decision back and forth.
    if (event.repeat && !['+', '=', '-'].includes(event.key)) return;
    switch (event.key.toLowerCase()) {
      case 'f':
        return library.toggleFavorite(item);
      case 'k':
        return decide('keep');
      case 'd':
        return decide('discard');
      case 'i':
        return setDetails(details === 'open' ? 'closed' : 'open');
      case '+':
      case '=':
        return info && setView((v) => zoomByStep(v, 1, info));
      case '-':
        return info && setView((v) => zoomByStep(v, -1, info));
      case '0':
        return setView(FIT);
      case '1': {
        if (!info) return;
        const { photo, screen } = info;
        const zoom = actualSizeZoom(photo, screen, window.devicePixelRatio);
        return setView((v) => zoomTo(v, zoom, screen.width / 2, screen.height / 2, photo, screen));
      }
    }
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  // Load the neighbours, so moving to them is instant.
  const neighbours = [available[index + 1], available[index - 1]].join();
  useEffect(() => {
    for (const sha256 of neighbours.split(',')) {
      if (sha256 && bySha.get(sha256)?.kind === 'photo') new Image().src = originalUrl(sha256);
    }
    // Only when moving: `bySha` changes with every decision.
  }, [neighbours]);

  const nothingLeft = !item;
  useEffect(() => {
    if (nothingLeft) onClose();
  }, [nothingLeft, onClose]);
  if (!item) return null;

  return createPortal(
    <div
      ref={dialog}
      className={`lightbox${details === 'open' ? ' with-details' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={item.fileName}
      tabIndex={-1}
    >
      <header className="lightbox-bar">
        <p className="lightbox-title">
          <strong>{item.fileName}</strong>
          <span className="muted small" aria-live="polite">
            {(index + 1).toLocaleString()} of {available.length.toLocaleString()}
          </span>
        </p>
        <div className="lightbox-actions" role="group" aria-label="Review">
          <button
            type="button"
            className="toggle star"
            aria-pressed={item.favorite}
            onClick={() => library.toggleFavorite(item)}
            title="Favorite (F)"
          >
            <StarIcon filled={item.favorite} /> <span>Favorite</span>
          </button>
          <button
            type="button"
            className="toggle keep"
            aria-pressed={item.decision === 'keep'}
            onClick={() => decide('keep')}
            title="Keep (K)"
          >
            <CheckIcon /> <span>Keep</span>
          </button>
          <button
            type="button"
            className="toggle discard"
            aria-pressed={item.decision === 'discard'}
            onClick={() => decide('discard')}
            title="Discard: waits in Review until you empty the pile (D)"
          >
            <TrashIcon /> <span>Discard</span>
          </button>
        </div>
        <div className="lightbox-tools">
          {item.kind === 'photo' && <ZoomControls view={view} onView={setView} info={info} />}
          <button
            type="button"
            className="icon-button"
            aria-pressed={details === 'open'}
            onClick={() => setDetails(details === 'open' ? 'closed' : 'open')}
            aria-label="Photo details"
            title="Photo details (I)"
          >
            <InfoIcon />
          </button>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close" title="Close (Esc)">
            <CloseIcon />
          </button>
        </div>
      </header>

      <div className="lightbox-stage">
        {item.kind === 'video' ? (
          <video key={item.sha256} src={originalUrl(item.sha256)} controls autoPlay />
        ) : (
          <ZoomPane key={item.sha256} item={item} view={view} onView={setView} onInfo={setInfo} />
        )}
        <button type="button" className="step previous" disabled={index === 0} onClick={() => go(-1)} aria-label="Previous photo">
          <PreviousIcon />
        </button>
        <button
          type="button"
          className="step next"
          disabled={index === available.length - 1}
          onClick={() => go(1)}
          aria-label="Next photo"
        >
          <NextIcon />
        </button>
        {info?.previewOnly && item.kind === 'photo' && (
          <p className="stage-note">Preview only: this format cannot be shown at full size here.</p>
        )}
        {library.saveError && <Banner tone="danger" text={library.saveError} onDismiss={library.dismissSaveError} />}
      </div>

      {details === 'open' && <Details item={item} photo={info?.previewOnly ? null : (info?.photo ?? null)} />}
      <Filmstrip shas={available} index={index} onShow={show} />
    </div>,
    document.body,
  );
}

function Details({ item, photo }: { item: LibraryItem; photo: { width: number; height: number } | null }) {
  const { albums } = useLibrary();
  const width = item.width ?? photo?.width;
  const height = item.height ?? photo?.height;
  const names = albums.filter((album) => album.members.includes(item.sha256)).map((album) => album.name);
  const { latitude, longitude } = item;
  const country = useMemo(
    () => (latitude !== null && longitude !== null ? countryAt(latitude, longitude) : null),
    [latitude, longitude],
  );

  const rows: [string, string | null][] = [
    ['Taken', new Date(item.takenAt).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })],
    ['Dimensions', width && height ? formatDimensions(width, height) : null],
    ['Size', formatBytes(item.size)],
    ['Camera', item.camera],
    ['Lens', item.lens],
    ['Focal length', item.focalLength === null ? null : `${Number(item.focalLength.toFixed(1))} mm`],
    ['Aperture', item.aperture === null ? null : `f/${Number(item.aperture.toFixed(1))}`],
    ['Shutter', item.exposureSeconds === null ? null : formatShutter(item.exposureSeconds)],
    ['ISO', item.iso === null ? null : String(item.iso)],
    ['Albums', names.length > 0 ? names.join(', ') : null],
    [
      'Place',
      latitude === null || longitude === null
        ? null
        : [country, `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`].filter(Boolean).join(' · '),
    ],
  ];

  return (
    <aside className="details" aria-label="Photo details">
      <h2>{item.fileName}</h2>
      <dl>
        {rows.map(
          ([name, value]) =>
            value && (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ),
        )}
      </dl>
      {latitude !== null && longitude !== null && (
        <button
          type="button"
          onClick={() => void window.photodock.openInMap(latitude, longitude)}
          title="Opens your browser and sends it this position"
        >
          Open in OpenStreetMap ↗
        </button>
      )}
    </aside>
  );
}

function Filmstrip({ shas, index, onShow }: { shas: string[]; index: number; onShow: (sha256: string) => void }) {
  const { bySha } = useLibrary();
  const strip = useRef<HTMLUListElement>(null);
  const current = shas[index];
  useEffect(() => {
    strip.current?.querySelector('[aria-current]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [current]);
  return (
    <ul className="filmstrip" ref={strip} aria-label="Photos in this view">
      {shas.slice(Math.max(0, index - STRIP), index + STRIP + 1).map((sha256) => {
        const item = bySha.get(sha256)!;
        return (
          <li key={sha256}>
            <button
              type="button"
              tabIndex={sha256 === current ? 0 : -1}
              aria-current={sha256 === current || undefined}
              className={item.decision === 'discard' ? 'discarded' : undefined}
              aria-label={item.fileName}
              onClick={() => onShow(sha256)}
            >
              <Thumb sha256={sha256} alt="" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
