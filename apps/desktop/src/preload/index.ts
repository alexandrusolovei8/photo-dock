import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { ConnectedDevice, PhotoDockApi } from '../shared-types';

/** The only bridge between the UI (no Node access) and the main process. */
const api: PhotoDockApi = {
  getPairing: () => ipcRenderer.invoke('pairing:get'),
  onDeviceHello: (listener) => {
    const handler = (_event: IpcRendererEvent, device: ConnectedDevice) => listener(device);
    ipcRenderer.on('device:hello', handler);
    return () => ipcRenderer.removeListener('device:hello', handler);
  },
};

contextBridge.exposeInMainWorld('photodock', api);
