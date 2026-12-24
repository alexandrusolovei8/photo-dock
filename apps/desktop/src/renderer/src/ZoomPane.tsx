import { useEffect, useEffectEvent, useRef, useState, type Dispatch, type PointerEvent, type SetStateAction } from 'react';
import type { LibraryItem } from '../../shared-types';
import { useElementSize } from './hooks';
import { PhotosIcon } from './icons';
import { originalUrl, thumbUrl } from './media';
import { frameOf, panBy, toggleZoom, zoomTo, type Size, type ZoomView } from './zoom';

/** What a pane is showing, for the zoom controls outside it. */
export interface PaneInfo {
  photo: Size;
  screen: Size;
  /** The app cannot decode the original (HEIC, for example): this is its thumbnail. */
  previewOnly: boolean;
}

/**
 * A photo that can be zoomed and dragged. Click: 100% at that point, click again: whole photo.
 * The view belongs to the parent, so two panes can share it. Give it `key={item.sha256}`.
 *
 * It is drawn at its real size instead of with a CSS scale, so 100% shows the photo's own pixels.
 */
export function ZoomPane({
  item,
  view,
  onView,
  onInfo,
}: {
  item: LibraryItem;
  view: ZoomView;
  onView: Dispatch<SetStateAction<ZoomView>>;
  onInfo: (info: PaneInfo | null) => void;
}) {
  const pane = useRef<HTMLDivElement>(null);
  const screen = useElementSize(pane);
  // The original first; if it fails, the thumbnail; if that fails too, nothing. Never back.
  const [source, setSource] = useState<'original' | 'thumb' | 'none'>('original');
  const [loaded, setLoaded] = useState<Size | null>(null);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);

  const expected = item.width && item.height ? { width: item.width, height: item.height } : null;
  const photo = loaded ?? expected;

  const reportInfo = useEffectEvent(onInfo);
  const photoWidth = photo?.width;
  const photoHeight = photo?.height;
  useEffect(() => {
    reportInfo(
      screen && photoWidth && photoHeight
        ? { screen, photo: { width: photoWidth, height: photoHeight }, previewOnly: source === 'thumb' }
        : null,
    );
  }, [screen, photoWidth, photoHeight, source]);

  const onWheel = useEffectEvent((event: WheelEvent) => {
    event.preventDefault();
    if (!photo || !screen) return;
    const box = pane.current!.getBoundingClientRect();
    // Pinching on a trackpad arrives as small wheel steps with Ctrl.
    const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.002));
    onView((v) => zoomTo(v, v.zoom * factor, event.clientX - box.left, event.clientY - box.top, photo, screen));
  });
  useEffect(() => {
    // React's own wheel listener is passive and could not stop the page from scrolling.
    const element = pane.current!;
    const listener = (event: WheelEvent) => onWheel(event);
    element.addEventListener('wheel', listener, { passive: false });
    return () => element.removeEventListener('wheel', listener);
  }, []);

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    drag.current = { x: event.clientX, y: event.clientY, moved: false };
    justDragged.current = false;
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    // The button may have been released outside the pane.
    if (event.buttons === 0) drag.current = null;
    const start = drag.current;
    if (!start || !photo || !screen) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!start.moved) {
      if (view.zoom <= 1 || Math.abs(dx) + Math.abs(dy) < 4) return;
      start.moved = true;
      setDragging(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    start.x = event.clientX;
    start.y = event.clientY;
    onView((v) => panBy(v, dx, dy, photo, screen));
  };
  const onPointerEnd = () => {
    justDragged.current = drag.current?.moved ?? false;
    drag.current = null;
    setDragging(false);
  };

  const frame = photo && screen ? frameOf(view, photo, screen) : null;
  const style = frame
    ? { width: frame.width, height: frame.height, transform: `translate(${frame.left}px, ${frame.top}px)` }
    : { opacity: 0 };

  return (
    <div
      ref={pane}
      className={`zoom-pane${view.zoom > 1 ? ' zoomed' : ''}${dragging ? ' dragging' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onClick={(event) => {
        // A double click counts once, or it would zoom in and straight out again.
        if (justDragged.current || event.detail > 1 || !photo || !screen) return;
        const box = event.currentTarget.getBoundingClientRect();
        const [x, y] = [event.clientX - box.left, event.clientY - box.top];
        onView((v) => toggleZoom(v, x, y, photo, screen, window.devicePixelRatio));
      }}
    >
      {source === 'none' ? (
        <span className="photo-missing" role="img" aria-label={`${item.fileName} cannot be shown`}>
          <PhotosIcon />
        </span>
      ) : (
        <>
          {!loaded && frame && <img className="zoom-photo" src={thumbUrl(item.sha256)} alt="" style={style} draggable={false} />}
          <img
            className="zoom-photo"
            src={source === 'original' ? originalUrl(item.sha256) : thumbUrl(item.sha256)}
            alt={item.fileName}
            style={style}
            draggable={false}
            onLoad={(event) => {
              const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
              if (width > 0 && height > 0) setLoaded({ width, height });
            }}
            onError={() => setSource(source === 'original' ? 'thumb' : 'none')}
          />
        </>
      )}
    </div>
  );
}
