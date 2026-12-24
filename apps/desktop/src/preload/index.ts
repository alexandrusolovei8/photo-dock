import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { ConnectedDevice, LibrarySummary, PhotoDockApi } from '../shared-types';

function subscribe<T>(channel: string, listener: (value: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, value: T) => listener(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

/** The only bridge between the UI (no Node access) and the main process. */
const api: PhotoDockApi = {
  getPairing: () => ipcRenderer.invoke('pairing:get'),
  onDeviceHello: (listener) => subscribe<ConnectedDevice>('device:hello', listener),
  getLibrarySummary: () => ipcRenderer.invoke('library:summary'),
  listLibrary: () => ipcRenderer.invoke('library:list'),
  findSimilar: () => ipcRenderer.invoke('library:similar'),
  moveToTrash: (sha256s) => ipcRenderer.invoke('library:trash', sha256s),
  rescanLibrary: () => ipcRenderer.invoke('library:rescan'),
  forgetMissing: (sha256s) => ipcRenderer.invoke('library:forget-missing', sha256s),
  allowTrashedAgain: () => ipcRenderer.invoke('library:allow-trashed'),
  setReview: async (sha256s, patch) => {
    await ipcRenderer.invoke('library:review', sha256s, patch);
  },
  listAlbums: () => ipcRenderer.invoke('albums:list'),
  createAlbum: (name, sha256s) => ipcRenderer.invoke('albums:create', name, sha256s),
  addToAlbum: async (albumId, sha256s) => {
    await ipcRenderer.invoke('albums:add', albumId, sha256s);
  },
  removeFromAlbum: async (albumId, sha256s) => {
    await ipcRenderer.invoke('albums:remove', albumId, sha256s);
  },
  renameAlbum: async (albumId, name) => {
    await ipcRenderer.invoke('albums:rename', albumId, name);
  },
  deleteAlbum: async (albumId) => {
    await ipcRenderer.invoke('albums:delete', albumId);
  },
  exportAlbum: (albumId) => ipcRenderer.invoke('albums:export', albumId),
  openInMap: async (latitude, longitude) => {
    await ipcRenderer.invoke('map:open', latitude, longitude);
  },
  onLibraryChanged: (listener) => subscribe<LibrarySummary>('library:changed', listener),
  openLibraryFolder: async () => {
    await ipcRenderer.invoke('library:open');
  },
};

contextBridge.exposeInMainWorld('photodock', api);
