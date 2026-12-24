import type { ReactNode } from 'react';
import { CloseIcon } from './icons';

/** A view: a bar that stays put and a body that scrolls. */
export function View({ bar, children, className = '' }: { bar?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`view ${className}`}>
      {bar && <header className="view-bar">{bar}</header>}
      <div className="view-body">{children}</div>
    </div>
  );
}

export interface Message {
  tone: 'success' | 'danger';
  text: string;
}

/** Tells the user how something went. Problems are announced at once by screen readers. */
export function Banner({ tone, text, onDismiss, action }: Message & { onDismiss?: () => void; action?: ReactNode }) {
  return (
    <div className={`banner ${tone}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <p>{text}</p>
      {action}
      {onDismiss && (
        <button type="button" className="icon-button" onClick={onDismiss} aria-label="Dismiss">
          <CloseIcon />
        </button>
      )}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {children}
    </div>
  );
}

const SKELETON_ROWS = [1.5, 0.75, 1.33, 1.5, 0.67, 1.78, 1.33, 1.5, 1.33, 0.75, 1.5, 1.78, 1.33, 1.5, 0.75, 1.33];

/** Shown while photos load, so the library never looks empty when it is not. */
export function GridSkeleton() {
  return (
    <div className="month" role="status" aria-label="Loading photos">
      <div className="skeleton skeleton-title" />
      <ul className="grid" aria-hidden="true">
        {SKELETON_ROWS.map((ratio, i) => (
          <li key={i} className="tile skeleton" style={{ '--ratio': ratio } as React.CSSProperties} />
        ))}
      </ul>
    </div>
  );
}
