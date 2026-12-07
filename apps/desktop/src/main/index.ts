import { hostname } from 'node:os';
import { join } from 'node:path';
import { app, BrowserWindow, ipcMain, shell } from 'electron';
import QRCode from 'qrcode';
import { DEFAULT_PORT, PROTOCOL_VERSION, encodePairingUrl } from '@photodock/shared';
import type { ConnectedDevice, PairingInfo } from '../shared-types';
import { listLanAddresses } from './network';
import { buildServer, createToken, listenOnLan } from './server';

const serverName = hostname();
const token = createToken();
let mainWindow: BrowserWindow | null = null;

const server = buildServer({
  token,
  serverName,
  logger: !app.isPackaged,
  onHello: (hello, address) => {
    const device: ConnectedDevice = {
      deviceName: hello.deviceName,
      platform: hello.platform,
      address: address.replace(/^::ffff:/, ''),
      lastSeen: new Date().toISOString(),
    };
    mainWindow?.webContents.send('device:hello', device);
  },
});

let pairingPromise: Promise<PairingInfo> | null = null;

function getPairing(): Promise<PairingInfo> {
  pairingPromise ??= (async () => {
    const port = await listenOnLan(server, DEFAULT_PORT);
    const [host = '127.0.0.1', ...otherHosts] = listLanAddresses();
    const url = encodePairingUrl({ protocol: PROTOCOL_VERSION, host, port, token, name: serverName });
    const qrDataUrl = await QRCode.toDataURL(url, { margin: 1, width: 320 });
    return { url, qrDataUrl, host, port, serverName, otherHosts };
  })();
  return pairingPromise;
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1000,
    height: 720,
    minWidth: 720,
    minHeight: 520,
    title: 'PhotoDock',
    backgroundColor: '#0f1115',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // External links open in the browser, never inside the app.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    void mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.handle('pairing:get', () => getPairing());

void app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  void server.close();
});
