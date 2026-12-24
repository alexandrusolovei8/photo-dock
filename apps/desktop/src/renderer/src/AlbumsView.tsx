import { useCallback, useMemo, useState } from 'react';
import type { Album, LibraryItem } from '../../shared-types';
import { alreadySaved, suggestEvents, type SuggestedEvent } from './events';
import { count, errorText } from './format';
import { useStable } from './hooks';
import { useLibrary } from './library';
import { Lightbox } from './Lightbox';
import { countryAt } from './map/world';
import { Thumb } from './Photo';
import { PhotoGrid } from './PhotoGrid';
import { toggled } from './selection';
import { Banner, GridSkeleton, View, type Message } from './ui';

type Open = { kind: 'album'; id: number } | { kind: 'event'; key: string } | null;

export function AlbumsView() {
  const { items, albums, bySha, status } = useLibrary();
  const [open, setOpen] = useState<Open>(null);
  const [notice, setNotice] = useState<Message | null>(null);
  const events = useMemo(() => suggestEvents(items, { placeOf: countryAt }), [items]);
  const suggestions = useMemo(() => events.filter((event) => !alreadySaved(event, albums)), [events, albums]);

  const membersOf = (album: Album) =>
    album.members.map((sha) => bySha.get(sha)).filter((item): item is LibraryItem => item !== undefined);

  const saveEvent = async (event: SuggestedEvent) => {
    try {
      const id = await window.photodock.createAlbum(
        event.title,
        event.items.map((item) => item.sha256),
      );
      setNotice({ tone: 'success', text: `Saved “${event.title}” as an album.` });
      setOpen({ kind: 'album', id });
    } catch (e) {
      setNotice({ tone: 'danger', text: `Could not save the album. ${errorText(e)}` });
    }
  };

  if (status === 'loading') {
    return (
      <View>
        <GridSkeleton />
      </View>
    );
  }
  if (open?.kind === 'album') {
    const album = albums.find((a) => a.id === open.id);
    if (album) {
      return (
        <AlbumDetail
          album={album}
          photos={membersOf(album)}
          notice={notice}
          onBack={() => {
            setOpen(null);
            setNotice(null);
          }}
        />
      );
    }
  }
  if (open?.kind === 'event') {
    const event = events.find((e) => e.key === open.key);
    if (event) {
      return (
        <View
          bar={
            <>
              <h2 className="bar-title">
                <button type="button" onClick={() => setOpen(null)} aria-label="Back to albums">
                  ←
                </button>{' '}
                {event.title} <span className="muted small">{count(event.items.length, 'photo')}</span>
              </h2>
              <button type="button" className="primary" onClick={() => void saveEvent(event)}>
                Save as album
              </button>
            </>
          }
        >
          {notice && <Banner {...notice} onDismiss={() => setNotice(null)} />}
          <Photos photos={event.items} />
        </View>
      );
    }
  }

  return (
    <View>
      {notice && <Banner {...notice} onDismiss={() => setNotice(null)} />}
      <section className="albums-section" aria-labelledby="albums-title">
        <h2 id="albums-title">Albums</h2>
        {albums.length === 0 ? (
          <p className="muted small">
            No albums yet. Save a suggested event below, or select photos in the library and add them to a new album.
            Albums never copy or move your files.
          </p>
        ) : (
          <ul className="cards">
            {albums.map((album) => (
              <li key={album.id}>
                <Card
                  cover={album.members[0]}
                  title={album.name}
                  subtitle={count(album.members.length, 'photo')}
                  onOpen={() => {
                    setNotice(null);
                    setOpen({ kind: 'album', id: album.id });
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="albums-section" aria-labelledby="events-title">
        <h2 id="events-title">Suggested events</h2>
        <p className="muted small">Photos taken close together in time and place. Save the ones you like as albums.</p>
        {suggestions.length === 0 ? (
          <p className="muted small">No new suggestions right now.</p>
        ) : (
          <ul className="cards">
            {suggestions.map((event) => (
              <li key={event.key}>
                <Card
                  cover={event.items[0]?.sha256}
                  title={event.title}
                  subtitle={count(event.items.length, 'photo')}
                  onOpen={() => setOpen({ kind: 'event', key: event.key })}
                  action={
                    <button type="button" onClick={() => void saveEvent(event)}>
                      Save as album
                    </button>
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </View>
  );
}

function Card({
  cover,
  title,
  subtitle,
  onOpen,
  action,
}: {
  cover: string | undefined;
  title: string;
  subtitle: string;
  onOpen: () => void;
  action?: React.ReactNode;
}) {
  return (
    <div className="album-card">
      <button type="button" className="album-cover" onClick={onOpen} title={title}>
        {cover ? <Thumb sha256={cover} alt="" /> : <span className="muted">Empty</span>}
      </button>
      <div className="album-meta">
        <strong>{title}</strong>
        <span className="muted small">{subtitle}</span>
      </div>
      {action}
    </div>
  );
}

function AlbumDetail({
  album,
  photos,
  notice,
  onBack,
}: {
  album: Album;
  photos: LibraryItem[];
  notice: Message | null;
  onBack: () => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(album.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null);
  const [message, setMessage] = useState<Message | null>(notice);

  /** Returns whether it worked, so a form can stay open when it did not. */
  const run = async (work: () => Promise<unknown>, done?: string): Promise<boolean> => {
    try {
      await work();
      setMessage(done ? { tone: 'success', text: done } : null);
      return true;
    } catch (e) {
      setMessage({ tone: 'danger', text: errorText(e) });
      return false;
    }
  };
  const rename = () =>
    void run(() => window.photodock.renameAlbum(album.id, name)).then((saved) => saved && setRenaming(false));

  return (
    <View
      bar={
        <>
          <h2 className="bar-title">
            <button type="button" onClick={onBack} aria-label="Back to albums">
              ←
            </button>{' '}
            {renaming ? (
              <input
                value={name}
                autoFocus
                maxLength={80}
                aria-label="Album name"
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') rename();
                  if (e.key === 'Escape') setRenaming(false);
                }}
              />
            ) : (
              album.name
            )}{' '}
            <span className="muted small">{count(photos.length, 'photo')}</span>
          </h2>
          <span className="actions">
            {selected ? (
              <>
                <span className="muted small">{selected.size} selected</span>
                <button
                  type="button"
                  disabled={selected.size === 0}
                  onClick={() =>
                    void run(
                      () => window.photodock.removeFromAlbum(album.id, [...selected]),
                      `Removed ${selected.size} from the album. The photos are still in your library.`,
                    ).then((removed) => removed && setSelected(null))
                  }
                >
                  Remove from album
                </button>
                <button type="button" onClick={() => setSelected(null)}>
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => setSelected(new Set())} disabled={photos.length === 0}>
                  Select
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={photos.length === 0 || exporting}
                  onClick={() => {
                    setExporting(true);
                    setMessage(null);
                    window.photodock
                      .exportAlbum(album.id)
                      .then((result) => {
                        if (!result) return;
                        setMessage(
                          result.failed > 0
                            ? {
                                tone: 'danger',
                                text: `${count(result.failed, 'photo')} could not be copied. ${result.copied} are in ${result.folder}.`,
                              }
                            : { tone: 'success', text: `Copied ${count(result.copied, 'photo')} to ${result.folder}.` },
                        );
                      })
                      .catch((e: unknown) => setMessage({ tone: 'danger', text: errorText(e) }))
                      .finally(() => setExporting(false));
                  }}
                >
                  {exporting ? 'Exporting…' : 'Export to folder'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setName(album.name);
                    setRenaming(!renaming);
                  }}
                >
                  Rename
                </button>
                {confirmDelete ? (
                  <button
                    type="button"
                    className="danger"
                    onClick={() => void run(() => window.photodock.deleteAlbum(album.id)).then((deleted) => deleted && onBack())}
                  >
                    Delete album (photos stay)
                  </button>
                ) : (
                  <button type="button" onClick={() => setConfirmDelete(true)}>
                    Delete album
                  </button>
                )}
              </>
            )}
          </span>
        </>
      }
    >
      {message && <Banner {...message} onDismiss={() => setMessage(null)} />}
      {photos.length === 0 ? (
        <p className="muted">This album is empty. Select photos in the library to add them.</p>
      ) : (
        <Photos
          photos={photos}
          selected={selected}
          onSelect={(item) => setSelected((current) => toggled(current ?? new Set(), item.sha256))}
        />
      )}
    </View>
  );
}

/** A grid of photos with its own viewer. */
function Photos({
  photos,
  selected = null,
  onSelect,
}: {
  photos: LibraryItem[];
  selected?: ReadonlySet<string> | null;
  onSelect?: (item: LibraryItem) => void;
}) {
  const { toggleFavorite } = useLibrary();
  const [open, setOpen] = useState<string | null>(null);
  const show = useCallback((item: LibraryItem) => setOpen(item.sha256), []);
  const favorite = useStable(toggleFavorite);
  const select = useStable((item: LibraryItem) => onSelect?.(item));
  return (
    <>
      <PhotoGrid
        photos={photos}
        selected={selected}
        onOpen={show}
        onFavorite={favorite}
        onSelect={onSelect ? select : undefined}
      />
      {open && <Lightbox photos={photos} start={open} onClose={() => setOpen(null)} />}
    </>
  );
}
