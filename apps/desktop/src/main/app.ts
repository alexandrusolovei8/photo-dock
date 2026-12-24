import { hostname } from 'node:os';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import QRCode from 'qrcode';
import { DEFAULT_PORT, PROTOCOL_VERSION, encodePairingUrl } from '@photodock/shared';
import type { ConnectedDevice, LibrarySummary, PairingInfo } from '../shared-types';
import { LibraryDatabase } from './library/database';
import { exportAlbum } from './library/exporter';
import { LibraryStore } from './library/store';
import { MetadataIndexer } from './library/indexer';
import { fingerprintFile } from './fingerprint';
import { handleMediaRequests, registerMediaScheme } from './media';
import { isAlbumId, isHashList, parseReviewPatch } from './ipc';
import { listLanAddresses } from './network';
import type { DataPaths } from './paths';
import { buildServer, createToken, listenOnLan } from './server';

/** Opens the library, starts the local server and creates the window. Runs only in the first instance. */
export function startApp({ libraryRoot, userData }: Pick<DataPaths, 'libraryRoot' | 'userData'>): void {
  registerMediaScheme();

  const serverName = hostname();
  const token = createToken();
  let mainWindow: BrowserWindow | null = null;

  const database = new LibraryDatabase(join(userData, 'library.db'));
  const library = new LibraryStore(libraryRoot, database);

  const librarySummary = (): LibrarySummary => library.summary();
  const thumbsDir = join(userData, 'thumbnails');
  const removeThumbs = (sha256s: string[]) =>
    Promise.all(sha256s.map((sha) => rm(join(thumbsDir, `${sha}.jpg`), { force: true })));
  const notifyLibraryChanged = () => mainWindow?.webContents.send('library:changed', librarySummary());

  // Reads place, camera and visual fingerprints in the background.
  const indexer = new MetadataIndexer(database, (sha256) => library.pathOf(sha256), fingerprintFile, notifyLibraryChanged);

  const server = buildServer({
    token,
    serverName,
    library,
    onAssetStored: () => {
      notifyLibraryChanged();
      void indexer.run();
    },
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
      width: 1280,
      height: 820,
      minWidth: 720,
      minHeight: 520,
      title: 'PhotoDock',
      backgroundColor: '#121212',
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
  ipcMain.handle('library:summary', () => librarySummary());
  ipcMain.handle('library:list', () => library.list());
  ipcMain.handle('library:similar', () => library.similarGroups());
  ipcMain.handle('library:trash', async (_event, sha256s: unknown) => {
    if (!isHashList(sha256s)) {
      throw new Error('Invalid list of photos.');
    }
    const { removed, failed } = await library.moveToTrash(sha256s, (path) => shell.trashItem(path));
    await removeThumbs(removed);
    notifyLibraryChanged();
    return { trashed: removed.length, failed: failed.length };
  });
  ipcMain.handle('library:rescan', () => library.rescan());
  ipcMain.handle('library:forget-missing', async (_event, sha256s: unknown) => {
    if (!isHashList(sha256s)) throw new Error('Invalid list of photos.');
    const forgotten = await library.forgetMissing(sha256s);
    await removeThumbs(forgotten);
    notifyLibraryChanged();
    return { forgotten: forgotten.length };
  });
  ipcMain.handle('library:allow-trashed', () => {
    const allowed = library.allowTrashedAgain();
    notifyLibraryChanged();
    return { allowed };
  });
  ipcMain.handle('library:review', (_event, sha256s: unknown, patch: unknown) => {
    if (!isHashList(sha256s)) throw new Error('Invalid list of photos.');
    const review = parseReviewPatch(patch);
    if (!review) throw new Error('Invalid review.');
    library.setReview(sha256s, review);
    notifyLibraryChanged();
  });
  ipcMain.handle('albums:list', () => library.listAlbums());
  ipcMain.handle('albums:create', (_event, name: unknown, sha256s: unknown) => {
    if (typeof name !== 'string' || !isHashList(sha256s)) throw new Error('Invalid album.');
    const id = library.createAlbum(name, sha256s);
    notifyLibraryChanged();
    return id;
  });
  ipcMain.handle('albums:add', (_event, id: unknown, sha256s: unknown) => {
    if (!isAlbumId(id) || !isHashList(sha256s)) throw new Error('Invalid album.');
    library.addToAlbum(id, sha256s);
    notifyLibraryChanged();
  });
  ipcMain.handle('albums:remove', (_event, id: unknown, sha256s: unknown) => {
    if (!isAlbumId(id) || !isHashList(sha256s)) throw new Error('Invalid album.');
    library.removeFromAlbum(id, sha256s);
    notifyLibraryChanged();
  });
  ipcMain.handle('albums:rename', (_event, id: unknown, name: unknown) => {
    if (!isAlbumId(id) || typeof name !== 'string') throw new Error('Invalid album.');
    library.renameAlbum(id, name);
    notifyLibraryChanged();
  });
  ipcMain.handle('albums:delete', (_event, id: unknown) => {
    if (!isAlbumId(id)) throw new Error('Invalid album.');
    library.deleteAlbum(id);
    notifyLibraryChanged();
  });
  ipcMain.handle('albums:export', async (_event, id: unknown) => {
    if (!isAlbumId(id)) throw new Error('Invalid album.');
    const album = library.listAlbums().find((a) => a.id === id);
    if (!album) throw new Error('That album no longer exists.');
    const options = {
      title: `Export “${album.name}”`,
      buttonLabel: 'Export here',
      defaultPath: app.getPath('pictures'),
      properties: ['openDirectory', 'createDirectory'] as ('openDirectory' | 'createDirectory')[],
    };
    const choice = mainWindow ? await dialog.showOpenDialog(mainWindow, options) : await dialog.showOpenDialog(options);
    const parent = choice.filePaths[0];
    if (choice.canceled || !parent) return null;
    const sources = album.members.flatMap((sha256) => {
      const path = library.pathOf(sha256);
      return path ? [{ sha256, path }] : [];
    });
    const result = await exportAlbum(album.name, sources, parent);
    void shell.openPath(result.folder);
    return result;
  });
  ipcMain.handle('map:open', (_event, latitude: unknown, longitude: unknown) => {
    if (typeof latitude !== 'number' || typeof longitude !== 'number') return;
    const url = `https://www.openstreetmap.org/?mlat=${latitude.toFixed(6)}&mlon=${longitude.toFixed(6)}#map=16/${latitude.toFixed(6)}/${longitude.toFixed(6)}`;
    return shell.openExternal(url);
  });
  ipcMain.handle('library:open', () => shell.openPath(libraryRoot));

  void app.whenReady().then(() => {
    handleMediaRequests((sha256) => library.pathOf(sha256), thumbsDir);
    void indexer.run();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  // Opening the app again brings the window that is already open to the front.
  app.on('second-instance', () => {
    if (!mainWindow) return createWindow();
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    void server.close().finally(() => database.close());
  });
}
