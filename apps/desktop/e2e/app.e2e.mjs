// End-to-end test: starts the real built app (run `pnpm build` first), acts as a phone over HTTP
// and checks what the user would see. Everything is stored in a throwaway folder, never the real
// library: `PHOTODOCK_SANDBOX` moves both the photos and the app data there. Changing HOME would not
// be enough on Windows, which looks up those folders in the user's profile.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, realpathSync, rmSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const home = realpathSync(mkdtempSync(join(tmpdir(), 'photodock-e2e-')));
const library = join(home, 'Pictures', 'PhotoDock');
let app;
let window;
let base;
let auth;

const launch = () =>
  electron.launch({
    args: [appDir, '--no-sandbox'],
    env: { ...process.env, PHOTODOCK_SANDBOX: home, HOME: home, XDG_CONFIG_HOME: join(home, '.config') },
  });

before(async () => {
  app = await launch();
  window = await app.firstWindow();
  // Before touching anything: this must not be the real library.
  const userData = await app.evaluate(({ app }) => app.getPath('userData'));
  assert.equal(relative(home, userData), join('AppData', 'PhotoDock'));
  const summary = await window.evaluate(() => window.photodock.getLibrarySummary());
  assert.equal(relative(home, summary.root), join('Pictures', 'PhotoDock'));
  assert.equal(summary.count, 0);
  await window.locator('img.qr').waitFor();
  const pairing = await window.evaluate(() => window.photodock.getPairing());
  const url = new URL(pairing.url.replace('photodock://', 'http://'));
  base = `http://127.0.0.1:${pairing.port}`;
  auth = { authorization: `Bearer ${url.searchParams.get('token')}` };
});

after(async () => {
  await app?.close();
  rmSync(home, { recursive: true, force: true });
});

/** A real JPEG, drawn by the app's own Chromium, so no photo is stored in the repository. */
async function makeJpeg(hue) {
  const dataUrl = await window.evaluate((h) => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 320, 240);
    gradient.addColorStop(0, `hsl(${h}, 80%, 60%)`);
    gradient.addColorStop(1, `hsl(${(h + 120) % 360}, 80%, 30%)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 320, 240);
    return canvas.toDataURL('image/jpeg', 0.9);
  }, hue);
  return Buffer.from(dataUrl.split(',')[1], 'base64');
}

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

async function api(path, body) {
  const response = await fetch(base + path, {
    method: 'POST',
    headers: { ...auth, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

async function upload(data, fileName) {
  const response = await fetch(`${base}/api/v1/assets/${sha256(data)}`, {
    method: 'PUT',
    headers: {
      ...auth,
      'content-type': 'application/octet-stream',
      'x-photodock-file-name': encodeURIComponent(fileName),
      'x-photodock-created-at': String(Date.UTC(2024, 6, 12, 10)),
    },
    body: data,
  });
  return { status: response.status, body: await response.json() };
}

test('refuses a phone without the pairing token', async () => {
  const response = await fetch(`${base}/api/v1/hello`, { method: 'POST' });
  assert.equal(response.status, 401);
});

test('a phone pairs, sends a photo, and the photo shows up in the library', async () => {
  const hello = await api('/api/v1/hello', { protocol: 1, deviceName: 'E2E phone', platform: 'android' });
  assert.equal(hello.status, 200);
  await window.getByText('E2E phone is connected').waitFor();

  const photo = await makeJpeg(200);
  assert.deepEqual((await api('/api/v1/assets/check', { sha256s: [sha256(photo)] })).body.stored, []);

  const stored = await upload(photo, 'IMG_0001.jpg');
  assert.equal(stored.status, 200);
  assert.equal(stored.body.status, 'stored');
  assert.equal(stored.body.relativePath, '2024/07/IMG_0001.jpg');
  assert.deepEqual(readdirSync(join(library, '2024', '07')), ['IMG_0001.jpg']);

  // Sending it again is recognised as a duplicate.
  assert.equal((await upload(photo, 'copy.jpg')).body.status, 'duplicate');

  const thumb = window.locator('.grid img').first();
  await thumb.waitFor();
  await window.waitForFunction(() => document.querySelector('.grid img')?.naturalWidth > 0);
});

test('rejects a file whose content does not match its hash', async () => {
  const photo = await makeJpeg(40);
  const response = await fetch(`${base}/api/v1/assets/${'a'.repeat(64)}`, {
    method: 'PUT',
    headers: { ...auth, 'content-type': 'application/octet-stream', 'x-photodock-file-name': 'bad.jpg' },
    body: photo,
  });
  assert.equal(response.status, 422);
});

test('only confirms for deletion what is really on disk', async () => {
  const kept = await makeJpeg(300);
  await upload(kept, 'IMG_0002.jpg');
  const { body } = await api('/api/v1/assets/verify', { sha256s: [sha256(kept), 'b'.repeat(64)] });
  assert.deepEqual(body.verified, [sha256(kept)]);
  assert.deepEqual(body.missing, ['b'.repeat(64)]);
});

test('review mode keeps a photo with the K key', async () => {
  await window.getByRole('button', { name: /^Review/ }).click();
  await window.locator('.review-photo img').waitFor();
  await window.keyboard.press('k');
  await window.getByText(/^Kept:/).waitFor();
  await window.keyboard.press('k');
  await window.getByText('All caught up').waitFor();
});

test('a suggested event can be saved as an album', async () => {
  for (let i = 0; i < 5; i++) await upload(await makeJpeg(i * 50 + 7), `trip-${i}.jpg`);
  await window.getByRole('button', { name: /^Albums/ }).click();
  await window.getByRole('button', { name: 'Save as album' }).first().click();
  await window.getByRole('button', { name: 'Export to folder' }).waitFor();
  const albums = await window.evaluate(() => window.photodock.listAlbums());
  assert.equal(albums.length, 1);
  assert.equal(albums[0].members.length, 7);
});

test('the lightbox opens, moves, zooms, saves decisions and gives the focus back', async () => {
  await window.locator('.rail').getByText('Photos').click();
  const first = window.locator('.tile-photo').first();
  await first.click();
  const lightbox = window.locator('.lightbox');
  await lightbox.waitFor();
  await window.waitForFunction(() => document.querySelector('.zoom-photo')?.naturalWidth === 320);
  await window.getByText('320 × 240').waitFor();
  // Compared with the start, because the percentage depends on the scaling of the screen.
  const width = () => window.locator('.zoom-photo').evaluate((photo) => photo.getBoundingClientRect().width);
  const whole = await width();
  await window.keyboard.press('+');
  assert.ok(Math.abs((await width()) - whole * 1.5) < 1);
  await window.keyboard.press('0');
  assert.equal(await width(), whole);
  const name = await lightbox.getAttribute('aria-label');
  await window.keyboard.press('ArrowRight');
  await window.waitForFunction((old) => document.querySelector('.lightbox').getAttribute('aria-label') !== old, name);
  const fileName = await lightbox.getAttribute('aria-label');
  await window.keyboard.press('f');
  await window.keyboard.press('d');
  await window.locator('.toggle.discard[aria-pressed=true]').waitFor();
  await window.waitForFunction(
    async (n) => (await window.photodock.listLibrary()).find((item) => item.fileName === n).decision === 'discard',
    fileName,
  );
  await window.keyboard.press('Escape');
  await lightbox.waitFor({ state: 'detached' });
  assert.equal(await first.evaluate((element) => element === document.activeElement), true);
});

test('videos can be played from the middle', async () => {
  const video = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 251));
  assert.equal((await upload(video, 'clip.mp4')).body.status, 'stored');
  // What the player sends when the user jumps forward.
  const part = await app.evaluate(async ({ net }, url) => {
    const response = await net.fetch(url, { headers: { range: 'bytes=500-509' } });
    return {
      status: response.status,
      range: response.headers.get('content-range'),
      bytes: [...new Uint8Array(await response.arrayBuffer())],
    };
  }, `photodock://original/${sha256(video)}`);
  assert.equal(part.status, 206);
  assert.equal(part.range, 'bytes 500-509/1000');
  assert.deepEqual(part.bytes, [...video.subarray(500, 510)]);
});

test('a trashed photo is not asked for again until the user allows it', async () => {
  // Deletes instead: a test must not leave files in the real trash of this computer.
  await app.evaluate(({ shell }) => {
    shell.trashItem = (path) => process.getBuiltinModule('node:fs/promises').unlink(path);
  });
  const photo = await makeJpeg(80);
  const hash = sha256(photo);
  assert.equal((await upload(photo, 'unwanted.jpg')).body.status, 'stored');
  const result = await window.evaluate((h) => window.photodock.moveToTrash([h]), hash);
  assert.deepEqual(result, { trashed: 1, failed: 0 });
  const check = async () => {
    const { stored, trashed } = (await api('/api/v1/assets/check', { sha256s: [hash] })).body;
    return { stored, trashed };
  };
  assert.deepEqual(await check(), { stored: [], trashed: [hash] });
  await window.evaluate(() => window.photodock.allowTrashedAgain());
  assert.deepEqual(await check(), { stored: [], trashed: [] });
});

test('a photo that disappears from the disk is asked for again, and a rescan forgets it', async () => {
  const photo = await makeJpeg(120);
  const { relativePath } = (await upload(photo, 'lost.jpg')).body;
  const check = async () => (await api('/api/v1/assets/check', { sha256s: [sha256(photo)] })).body.stored;
  assert.deepEqual(await check(), [sha256(photo)]);
  unlinkSync(join(library, relativePath));
  assert.deepEqual(await check(), []);
  const { missing } = await window.evaluate(() => window.photodock.rescanLibrary());
  assert.deepEqual(missing, [sha256(photo)]);
  await window.evaluate((hashes) => window.photodock.forgetMissing(hashes), missing);
  const items = await window.evaluate(() => window.photodock.listLibrary());
  assert.equal(items.some((item) => item.sha256 === sha256(photo)), false);
});

test('opening the app twice does not start a second one on the same library', async () => {
  // It quits at once, so there is no window to control: starting it is expected to fail.
  const second = await launch().catch(() => null);
  if (second) {
    const closed = second.waitForEvent('close', { timeout: 10_000 });
    await closed;
  }
  assert.equal(app.windows().length, 1);
});
