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
  setReview: async (sha256s, patch) => {
    await ipcRenderer.invoke('library:review', sha256s, patch);
  },
  openInMap: async (latitude, longitude) => {
    await ipcRenderer.invoke('map:open', latitude, longitude);
  },
  onLibraryChanged: (listener) => subscribe<LibrarySummary>('library:changed', listener),
  openLibraryFolder: async () => {
    await ipcRenderer.invoke('library:open');
  },
};

contextBridge.exposeInMainWorld('photodock', api);
