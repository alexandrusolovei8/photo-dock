import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { Album, LibraryItem, LibrarySummary, ReviewPatch } from '../../shared-types';
import { errorText } from './format';
import {
  EMPTY_SESSION,
  lastUndoable,
  planAction,
  reduceSession,
  withOverrides,
  type HistoryEntry,
  type ReviewAction,
} from './review';

/** Many photos can arrive per second: refresh at most twice a second. */
const REFRESH_MS = 500;

/**
 * The library as every view sees it. It lives above the views, so switching tabs loses neither
 * decisions that are being saved nor the undo history.
 */
export interface Library {
  status: 'loading' | 'ready' | 'failed';
  /** Why the library could not be read (when `status` is `failed`). */
  loadError: string | null;
  reload: () => void;
  /** Newest first, with the user's latest decisions already applied. */
  items: LibraryItem[];
  bySha: ReadonlyMap<string, LibraryItem>;
  albums: Album[];
  /** Photos that are in at least one album. */
  inAlbums: ReadonlySet<string>;
  summary: LibrarySummary | null;
  /** Bumps whenever the library changes. */
  version: number;
  /** Changes a photo's review at once, and puts it back if it cannot be saved. */
  setReview: (item: LibraryItem, patch: ReviewPatch) => void;
  /** Favorite or not. Like in Review, a favorite is also kept. */
  toggleFavorite: (item: LibraryItem) => void;
  /** Like `setReview`, for Review mode: it can be undone. */
  act: (item: LibraryItem, action: ReviewAction) => void;
  undo: () => void;
  lastAction: HistoryEntry | undefined;
  saveError: string | null;
  dismissSaveError: () => void;
}

const LibraryContext = createContext<Library | null>(null);
export const LibraryProvider = LibraryContext.Provider;

export function useLibrary(): Library {
  const library = useContext(LibraryContext);
  if (!library) throw new Error('useLibrary must be used inside LibraryProvider.');
  return library;
}

export function useLibraryState(): Library {
  const [listed, setListed] = useState<LibraryItem[] | null>(null);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [summary, setSummary] = useState<LibrarySummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [session, dispatch] = useReducer(reduceSession, EMPTY_SESSION);
  const lastOp = useRef(0);
  /** Photos whose latest change the main process has answered, waiting for a refresh to show it. */
  const settled = useRef(new Map<string, number>());

  const reload = useCallback(() => {
    const included = settled.current;
    settled.current = new Map();
    Promise.all([window.photodock.listLibrary(), window.photodock.listAlbums(), window.photodock.getLibrarySummary()])
      .then(([nextItems, nextAlbums, nextSummary]) => {
        setListed(nextItems);
        setAlbums(nextAlbums);
        setSummary(nextSummary);
        setLoadError(null);
        setVersion((v) => v + 1);
        dispatch({ type: 'refreshed', settled: included });
      })
      .catch((error: unknown) => {
        settled.current = new Map([...included, ...settled.current]);
        setLoadError(errorText(error));
      });
  }, []);

  useEffect(() => {
    reload();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = window.photodock.onLibraryChanged((next) => {
      setSummary(next);
      timer ??= setTimeout(() => {
        timer = undefined;
        reload();
      }, REFRESH_MS);
    });
    return () => {
      clearTimeout(timer);
      off();
    };
  }, [reload]);

  const save = useCallback(
    (item: LibraryItem, patch: ReviewPatch, history: { records?: Omit<HistoryEntry, 'op'>; undoes?: HistoryEntry } = {}) => {
      const op = ++lastOp.current;
      const { sha256 } = item;
      const before = { decision: item.decision, favorite: item.favorite };
      const { undoes } = history;
      const records = history.records && { ...history.records, op };
      dispatch({ type: 'changed', op, sha256, before, patch, records, undoes });
      setSaveError(null);
      window.photodock
        .setReview([sha256], patch)
        .catch((error: unknown) => {
          dispatch({ type: 'failed', op, sha256, before, undoes });
          setSaveError(`Could not save the change to ${item.fileName}, so it was put back. ${errorText(error)}`);
          // Ask what is really stored: an earlier change to the same photo may have been saved.
          setTimeout(reload);
        })
        .finally(() => settled.current.set(sha256, op));
    },
    [reload],
  );

  const items = useMemo(() => withOverrides(listed ?? [], session.overrides), [listed, session.overrides]);
  const bySha = useMemo(() => new Map(items.map((item) => [item.sha256, item])), [items]);
  const inAlbums = useMemo(() => new Set(albums.flatMap((album) => album.members)), [albums]);
  const lastAction = useMemo(() => lastUndoable(session, (sha256) => bySha.has(sha256)), [session, bySha]);

  return useMemo<Library>(
    () => ({
      status: listed ? 'ready' : loadError ? 'failed' : 'loading',
      loadError,
      reload,
      items,
      bySha,
      albums,
      inAlbums,
      summary,
      version,
      setReview: (item, patch) => save(item, patch),
      toggleFavorite: (item) => save(item, planAction(item, 'favorite').patch),
      act: (item, action) => {
        const { patch, undo } = planAction(item, action);
        save(item, patch, { records: { sha256: item.sha256, fileName: item.fileName, action, undo } });
      },
      undo: () => {
        const item = lastAction && bySha.get(lastAction.sha256);
        if (item) save(item, lastAction.undo, { undoes: lastAction });
      },
      lastAction,
      saveError,
      dismissSaveError: () => setSaveError(null),
    }),
    [listed, loadError, reload, items, bySha, albums, inAlbums, summary, version, save, lastAction, saveError],
  );
}
