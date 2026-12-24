import type { Dispatch, SetStateAction } from 'react';
import type { PaneInfo } from './ZoomPane';
import { FIT, actualSizeZoom, zoomPercent, zoomTo, type ZoomView } from './zoom';

const STEP = 1.5;

export function zoomByStep(view: ZoomView, direction: 1 | -1, { photo, screen }: PaneInfo): ZoomView {
  const factor = direction === 1 ? STEP : 1 / STEP;
  return zoomTo(view, view.zoom * factor, screen.width / 2, screen.height / 2, photo, screen);
}

export function ZoomControls({
  view,
  onView,
  info,
}: {
  view: ZoomView;
  onView: Dispatch<SetStateAction<ZoomView>>;
  info: PaneInfo | null;
}) {
  const { photo, screen } = info ?? {};
  const ratio = window.devicePixelRatio;
  const percent = photo && screen ? zoomPercent(view, photo, screen, ratio) : null;
  return (
    <div className="zoom-controls" role="group" aria-label="Zoom">
      <button
        type="button"
        className="icon-button"
        disabled={!info || view.zoom <= 1}
        onClick={() => info && onView((v) => zoomByStep(v, -1, info))}
        aria-label="Zoom out"
        title="Zoom out (−)"
      >
        −
      </button>
      <output className="zoom-percent" aria-label="Zoom level">
        {percent === null ? '…' : `${percent}%`}
      </output>
      <button
        type="button"
        className="icon-button"
        disabled={!info}
        onClick={() => info && onView((v) => zoomByStep(v, 1, info))}
        aria-label="Zoom in"
        title="Zoom in (+)"
      >
        +
      </button>
      <button type="button" aria-pressed={view.zoom <= 1} onClick={() => onView(FIT)} title="Show the whole photo (0)">
        Fit
      </button>
      <button
        type="button"
        aria-pressed={percent === 100}
        disabled={!info}
        onClick={() => {
          if (!photo || !screen) return;
          onView((v) => zoomTo(v, actualSizeZoom(photo, screen, ratio), screen.width / 2, screen.height / 2, photo, screen));
        }}
        title="One photo pixel per screen pixel, to check sharpness (1)"
      >
        100%
      </button>
    </div>
  );
}
