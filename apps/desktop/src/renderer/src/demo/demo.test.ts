import { describe, expect, it, vi } from 'vitest';
import { bestOf } from '../similarPicks';
import { createDemoApi } from './adapter';
import { demoRequested } from './mode';
import { demoPhotos } from './photos';

const start = (openUrl = vi.fn()) => createDemoApi({ qrCode: async (text) => `qr:${text}`, openUrl, now: () => 1_000_000 });

describe('demo photos', () => {
  const photos = demoPhotos();
  const items = photos.map((photo) => photo.item);

  it('has about twenty photos with unique, well-formed hashes', () => {
    expect(items.length).toBeGreaterThanOrEqual(18);
    expect(new Set(items.map((item) => item.sha256)).size).toBe(items.length);
    for (const item of items) expect(item.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('has places in Europe and in Asia, and complete camera details for camera photos', () => {
    const located = items.filter((item) => item.longitude !== null);
    expect(located.some((item) => item.latitude! > 36 && item.longitude! < 25)).toBe(true);
    expect(located.some((item) => item.longitude! > 100)).toBe(true);
    for (const item of items.filter((i) => i.camera !== null)) {
      expect(item.lens, item.fileName).toBeTruthy();
      for (const value of [item.aperture, item.exposureSeconds, item.iso, item.focalLength]) {
        expect(value, item.fileName).toBeGreaterThan(0);
      }
    }
  });

  it('draws valid pictures in the shape its details say', () => {
    for (const { item, svg } of photos) {
      const picture = svg('original');
      expect(picture, item.fileName).toMatch(/^<svg [^>]*>[\s\S]*<\/svg>$/);
      expect(picture, item.fileName).not.toMatch(/NaN|undefined|Infinity|null/);
      expect(picture, item.fileName).toContain(`width='${item.width}' height='${item.height}'`);
      const [, width, height] = /width='(\d+)' height='(\d+)'/.exec(svg('thumb'))!;
      expect(Number(width) / Number(height)).toBeCloseTo(item.width! / item.height!, 1);
    }
  });

  it('draws the same photo every time, and the photos of a burst differently', () => {
    const again = demoPhotos();
    const dawn = photos.filter((photo) => photo.group === 'dawn');
    expect(photos[0]!.svg('thumb')).toBe(again[0]!.svg('thumb'));
    expect(new Set(dawn.map((photo) => photo.svg('thumb'))).size).toBe(3);
  });
});

describe('demo library', () => {
  it('lists newest first and gives out copies', async () => {
    const api = start();
    const items = await api.listLibrary();
    expect(items.map((item) => item.takenAt)).toEqual(items.map((item) => item.takenAt).sort((a, b) => b - a));
    items[0]!.favorite = !items[0]!.favorite;
    expect((await api.listLibrary())[0]!.favorite).toBe(!items[0]!.favorite);
    expect((await api.getLibrarySummary()).count).toBe(items.length);
  });

  it('has similar groups whose best photo is the protected one', async () => {
    const api = start();
    const items = new Map((await api.listLibrary()).map((item) => [item.sha256, item]));
    const groups = (await api.findSimilar()).map((group) => group.map((sha256) => items.get(sha256)!));
    expect(groups.length).toBeGreaterThanOrEqual(3);
    const burst = groups.find((group) => group.length === 3)!;
    expect(bestOf(burst, new Set())?.favorite).toBe(true);
  });

  it('trashes photos everywhere, remembers them, and allows them again', async () => {
    const api = start();
    const album = (await api.listAlbums()).find((a) => a.members.length > 1)!;
    const gone = album.members[0]!;
    expect(await api.moveToTrash([gone, gone, 'f'.repeat(64)])).toEqual({ trashed: 1, failed: 0 });
    expect((await api.listLibrary()).some((item) => item.sha256 === gone)).toBe(false);
    expect((await api.listAlbums()).find((a) => a.id === album.id)!.members).not.toContain(gone);
    expect((await api.getLibrarySummary()).trashedCount).toBe(1);
    expect(await api.allowTrashedAgain()).toEqual({ allowed: 1 });
    expect((await api.getLibrarySummary()).trashedCount).toBe(0);
  });

  it('saves reviews and tells the views later, like the desktop app', async () => {
    vi.useFakeTimers();
    try {
      const api = start();
      const listener = vi.fn();
      const stop = api.onLibraryChanged(listener);
      const { sha256 } = (await api.listLibrary()).find((item) => item.decision === null)!;
      await api.setReview([sha256], { decision: 'discard' });
      expect(listener).not.toHaveBeenCalled();
      vi.runAllTimers();
      expect(listener).toHaveBeenCalledTimes(1);
      expect((await api.listLibrary()).find((item) => item.sha256 === sha256)!.decision).toBe('discard');
      stop();
      await api.setReview([sha256], { decision: null });
      vi.runAllTimers();
      expect(listener).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('creates, edits and deletes albums, with the same rules for names', async () => {
    const api = start();
    const [newest, second] = await api.listLibrary();
    const id = await api.createAlbum('  My   trip ', [newest!.sha256]);
    await api.addToAlbum(id, [second!.sha256, newest!.sha256]);
    const album = async () => (await api.listAlbums()).find((a) => a.id === id);
    expect(await album()).toMatchObject({ name: 'My trip', members: [second!.sha256, newest!.sha256] });
    await api.renameAlbum(id, 'Trip');
    await api.removeFromAlbum(id, [second!.sha256]);
    expect(await album()).toMatchObject({ name: 'Trip', members: [newest!.sha256] });
    await expect(api.createAlbum('   ', [])).rejects.toThrow();
    await api.deleteAlbum(id);
    expect(await album()).toBeUndefined();
    await expect(api.renameAlbum(id, 'Gone')).rejects.toThrow('no longer exists');
  });

  it('says what it cannot do instead of pretending', async () => {
    const openUrl = vi.fn();
    const api = start(openUrl);
    await expect(api.exportAlbum(1)).rejects.toThrow('web demo');
    await expect(api.openLibraryFolder()).rejects.toThrow('web demo');
    await api.openInMap(48.5, 2.25);
    expect(openUrl).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/www\.openstreetmap\.org\/\?mlat=48\.5/));
  });
});

describe('demoRequested', () => {
  const page = { hasDesktop: false, search: '', builtAsDemo: false };

  it('is off by default and on in the demo build', () => {
    expect(demoRequested(page)).toBe(false);
    expect(demoRequested({ ...page, builtAsDemo: true })).toBe(true);
  });
  it('can be turned on and off from the address', () => {
    expect(demoRequested({ ...page, search: '?demo=1' })).toBe(true);
    expect(demoRequested({ ...page, search: '?demo=0', builtAsDemo: true })).toBe(false);
  });
  it('never replaces the real library in the desktop app', () => {
    expect(demoRequested({ hasDesktop: true, search: '?demo=1', builtAsDemo: true })).toBe(false);
  });
});
