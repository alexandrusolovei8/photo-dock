import type { Album, LibraryItem, LibrarySummary, PhotoDockApi } from '../../../shared-types';
import { DOWNLOAD_URL } from './links';
import { demoPhotos } from './photos';

export interface DemoOptions {
  /** The QR code shown under "Connect phone", as a data URL. */
  qrCode: (text: string) => Promise<string>;
  /** Opens a page in another tab. */
  openUrl: (url: string) => void;
  now?: () => number;
}

/**
 * The same API the desktop app offers to its UI, over a small made-up library kept in memory.
 * Every view works on it without knowing: only what needs real files or a phone says it cannot.
 */
export function createDemoApi({ qrCode, openUrl, now = Date.now }: DemoOptions): PhotoDockApi {
  const photos = demoPhotos();
  let items: LibraryItem[] = photos.map((photo) => photo.item).sort((a, b) => b.takenAt - a.takenAt);
  const groupOf = new Map(photos.map((photo) => [photo.item.sha256, photo.group]));
  const trashed = new Set<string>();
  const listeners = new Set<(summary: LibrarySummary) => void>();

  const named = (...names: string[]) =>
    photos
      .filter((photo) => names.some((name) => photo.item.fileName.startsWith(name)))
      .sort((a, b) => a.item.takenAt - b.item.takenAt)
      .map((photo) => photo.item.sha256);
  let nextAlbum = 3;
  let albums: Album[] = [
    { id: 2, name: 'Northern lights', createdAt: now() - 1000, members: named('PXL_20250208') },
    { id: 1, name: 'Wall prints', createdAt: now() - 2000, members: named('DSCF3390', 'DSC02211', 'DSCF2954', 'IMG_6120') },
  ];

  const summary = (): LibrarySummary => ({
    root: 'Pictures/PhotoDock',
    count: items.length,
    totalBytes: items.reduce((sum, item) => sum + item.size, 0),
    trashedCount: trashed.size,
  });
  const changed = () => {
    // Later, as a message from another process would arrive.
    setTimeout(() => {
      for (const listener of listeners) listener(summary());
    });
  };
  const inOrder = (members: Iterable<string>) => {
    const wanted = new Set(members);
    return items
      .filter((item) => wanted.has(item.sha256))
      .sort((a, b) => a.takenAt - b.takenAt)
      .map((item) => item.sha256);
  };
  const albumName = (name: string) => {
    const clean = name.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!clean) throw new Error('Album names cannot be empty.');
    return clean;
  };
  const editAlbum = (id: number, edit: (album: Album) => Album) => {
    if (!albums.some((album) => album.id === id)) throw new Error('That album no longer exists.');
    albums = albums.map((album) => (album.id === id ? edit(album) : album));
    changed();
  };

  return {
    demo: true,
    getPairing: async () => ({
      url: DOWNLOAD_URL,
      qrDataUrl: await qrCode(DOWNLOAD_URL),
      host: '',
      port: 0,
      serverName: 'Web demo',
      otherHosts: [],
    }),
    onDeviceHello: () => () => {},
    getLibrarySummary: async () => summary(),
    // Copies, as if they came from another process.
    listLibrary: async () => items.map((item) => ({ ...item })),
    findSimilar: async () => {
      const groups = new Map<string, string[]>();
      for (const { sha256 } of items) {
        const group = groupOf.get(sha256);
        if (group) groups.set(group, [...(groups.get(group) ?? []), sha256]);
      }
      return [...groups.values()].filter((group) => group.length > 1);
    },
    moveToTrash: async (sha256s) => {
      const gone = new Set(sha256s.filter((sha256) => items.some((item) => item.sha256 === sha256)));
      items = items.filter((item) => !gone.has(item.sha256));
      albums = albums.map((album) => ({ ...album, members: album.members.filter((sha256) => !gone.has(sha256)) }));
      for (const sha256 of gone) trashed.add(sha256);
      changed();
      return { trashed: gone.size, failed: 0 };
    },
    rescanLibrary: async () => ({ checked: items.length, missing: [] }),
    forgetMissing: async () => ({ forgotten: 0 }),
    allowTrashedAgain: async () => {
      const allowed = trashed.size;
      trashed.clear();
      changed();
      return { allowed };
    },
    setReview: async (sha256s, patch) => {
      const chosen = new Set(sha256s);
      items = items.map((item) => (chosen.has(item.sha256) ? { ...item, ...patch } : item));
      changed();
    },
    listAlbums: async () => albums.map((album) => ({ ...album, members: [...album.members] })),
    createAlbum: async (name, sha256s) => {
      const album = { id: nextAlbum++, name: albumName(name), createdAt: now(), members: inOrder(sha256s) };
      albums = [album, ...albums];
      changed();
      return album.id;
    },
    addToAlbum: async (id, sha256s) =>
      editAlbum(id, (album) => ({ ...album, members: inOrder([...album.members, ...sha256s]) })),
    removeFromAlbum: async (id, sha256s) =>
      editAlbum(id, (album) => ({ ...album, members: album.members.filter((sha256) => !sha256s.includes(sha256)) })),
    renameAlbum: async (id, name) => editAlbum(id, (album) => ({ ...album, name: albumName(name) })),
    deleteAlbum: async (id) => {
      albums = albums.filter((album) => album.id !== id);
      changed();
    },
    exportAlbum: async () => {
      throw new Error('The web demo has no files to export. The desktop app copies the album to a folder you choose.');
    },
    openInMap: async (latitude, longitude) => {
      const at = `${latitude.toFixed(6)}/${longitude.toFixed(6)}`;
      openUrl(`https://www.openstreetmap.org/?mlat=${latitude.toFixed(6)}&mlon=${longitude.toFixed(6)}#map=13/${at}`);
    },
    onLibraryChanged: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    openLibraryFolder: async () => {
      throw new Error('The web demo has no folder to open.');
    },
  };
}
