import { useMemo, useState } from 'react';
import type { Album, LibraryItem } from '../../shared-types';
import { alreadySaved, suggestEvents, type SuggestedEvent } from './events';
import { Viewer } from './LibraryGrid';
import { countryAt } from './map/world';
import { toggled } from './selection';

const thumbUrl = (sha256: string) => `photodock://thumb/${sha256}`;

const errorText = (e: unknown) =>
  e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e);

type Open = { kind: 'album'; id: number } | { kind: 'event'; key: string } | null;

export function AlbumsView({ items, albums }: { items: LibraryItem[]; albums: Album[] }) {
  const [open, setOpen] = useState<Open>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const bySha = useMemo(() => new Map(items.map((item) => [item.sha256, item])), [items]);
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
      setNotice(`Saved “${event.title}” as an album.`);
      setOpen({ kind: 'album', id });
    } catch (e) {
      setNotice(errorText(e));
    }
  };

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
        <section>
          <div className="toolbar">
            <h2 className="detail-title">
              <button type="button" onClick={() => setOpen(null)} aria-label="Back to albums">
                ←
              </button>{' '}
              {event.title} <span className="muted small">{event.items.length} photos</span>
            </h2>
            <button type="button" className="primary" onClick={() => void saveEvent(event)}>
              Save as album
            </button>
          </div>
          <PhotoGrid photos={event.items} />
        </section>
      );
    }
  }

  return (
    <>
      {notice && <p className="notice">{notice}</p>}
      <section className="albums-section" aria-labelledby="albums-title">
        <h2 id="albums-title">Albums</h2>
        {albums.length === 0 ? (
          <p className="muted small">
            No albums yet. Save a suggested event below, or select photos in “All photos” and add them to a new album.
            Albums never copy or move your files.
          </p>
        ) : (
          <ul className="cards">
            {albums.map((album) => (
              <li key={album.id}>
                <Card
                  cover={album.members[0]}
                  title={album.name}
                  subtitle={`${album.members.length} ${album.members.length === 1 ? 'photo' : 'photos'}`}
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
                  subtitle={`${event.items.length} photos`}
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
    </>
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
        {cover ? <img src={thumbUrl(cover)} alt="" loading="lazy" /> : <span className="muted">Empty</span>}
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
  notice: string | null;
  onBack: () => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(album.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [message, setMessage] = useState<string | null>(notice);

  const run = async (work: () => Promise<unknown>, done?: string) => {
    try {
      await work();
      setMessage(done ?? null);
    } catch (e) {
      setMessage(errorText(e));
    }
  };

  return (
    <section>
      <div className="toolbar">
        <h2 className="detail-title">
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
                if (e.key === 'Enter') void run(() => window.photodock.renameAlbum(album.id, name)).then(() => setRenaming(false));
                if (e.key === 'Escape') setRenaming(false);
              }}
            />
          ) : (
            album.name
          )}{' '}
          <span className="muted small">
            {photos.length} {photos.length === 1 ? 'photo' : 'photos'}
          </span>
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
                  ).then(() => setSelected(null))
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
                        `Copied ${result.copied} ${result.copied === 1 ? 'photo' : 'photos'} to ${result.folder}` +
                          (result.failed > 0 ? `. ${result.failed} could not be copied.` : '.'),
                      );
                    })
                    .catch((e: unknown) => setMessage(errorText(e)))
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
                  onClick={() => void run(() => window.photodock.deleteAlbum(album.id)).then(onBack)}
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
      </div>
      {message && <p className="notice">{message}</p>}
      {photos.length === 0 ? (
        <p className="muted">This album is empty. Add photos from “All photos” with Select.</p>
      ) : (
        <PhotoGrid
          photos={photos}
          selected={selected ?? undefined}
          onToggle={(sha) => setSelected((current) => current && toggled(current, sha))}
        />
      )}
    </section>
  );
}

/** A plain grid: opens the viewer, or toggles selection when `selected` is given. */
export function PhotoGrid({
  photos,
  selected,
  onToggle,
}: {
  photos: LibraryItem[];
  selected?: Set<string>;
  onToggle?: (sha256: string) => void;
}) {
  const [viewing, setViewing] = useState<LibraryItem | null>(null);
  return (
    <>
      <ul className="grid">
        {photos.map((item) => (
          <li key={item.sha256}>
            <button
              type="button"
              className={`tile${selected?.has(item.sha256) ? ' selected' : ''}`}
              aria-pressed={selected ? selected.has(item.sha256) : undefined}
              onClick={() => (selected && onToggle ? onToggle(item.sha256) : setViewing(item))}
              title={item.fileName}
            >
              <img src={thumbUrl(item.sha256)} alt={item.fileName} loading="lazy" decoding="async" />
              {item.kind === 'video' && <span className="badge">Video</span>}
              {item.favorite && <span className="star">★</span>}
            </button>
          </li>
        ))}
      </ul>
      {viewing && <Viewer item={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}
