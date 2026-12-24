import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Size } from './zoom';

/** Open dialogs, the newest last: only that one listens to the keyboard. */
const openDialogs: symbol[] = [];

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), video[controls], [tabindex]:not([tabindex="-1"])';

const focusableIn = (element: HTMLElement) =>
  [...element.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((e) => e.tabIndex >= 0 && e.getClientRects().length > 0);

/**
 * Makes an element behave as a modal dialog: takes the focus and keeps it inside, closes with
 * Escape, and gives the focus back to whatever opened it. Render the dialog outside `#root`
 * (with a portal): the page behind it is made inert.
 */
export function useDialog(ref: RefObject<HTMLElement | null>, onClose: () => void): void {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const id = Symbol();
    const opener = document.activeElement;
    const page = document.getElementById('root');
    openDialogs.push(id);
    page?.setAttribute('inert', '');
    dialog.focus();

    const onKey = (event: KeyboardEvent) => {
      if (openDialogs.at(-1) !== id) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        close.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = focusableIn(dialog);
      const first = focusable[0];
      const last = focusable.at(-1);
      const active = document.activeElement;
      const outside = !dialog.contains(active) || active === dialog;
      if (event.shiftKey ? outside || active === first : outside || active === last) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      openDialogs.splice(openDialogs.indexOf(id), 1);
      if (openDialogs.length === 0) page?.removeAttribute('inert');
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [ref]);
}

/** The size of an element, kept up to date. `null` until it is measured. */
export function useElementSize(ref: RefObject<Element | null>): Size | null {
  const [size, setSize] = useState<Size | null>(null);
  // Measured before the first paint: the observer answers a frame later, and a click could come first.
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () =>
      setSize((old) =>
        old?.width === element.clientWidth && old.height === element.clientHeight
          ? old
          : { width: element.clientWidth, height: element.clientHeight },
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size && size.width > 0 && size.height > 0 ? size : null;
}

/** A small preference remembered on this computer. Works (without memory) if storage is blocked. */
export function usePreference<T extends string>(key: string, parse: (value: string | null) => T): [T, (value: T) => void] {
  const name = `photodock.${key}`;
  const [value, setValue] = useState<T>(() => {
    try {
      return parse(localStorage.getItem(name));
    } catch {
      return parse(null);
    }
  });
  return [
    value,
    (next) => {
      setValue(next);
      try {
        localStorage.setItem(name, next);
      } catch {
        // Only a convenience: the choice still applies until the window closes.
      }
    },
  ];
}

/** A function that never changes but always calls the latest version of `callback`. */
export function useStable<A extends unknown[]>(callback: (...args: A) => void): (...args: A) => void {
  const latest = useRef(callback);
  useEffect(() => {
    latest.current = callback;
  });
  return useCallback((...args: A) => latest.current(...args), []);
}
