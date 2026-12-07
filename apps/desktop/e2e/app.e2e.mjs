// End-to-end test: starts the real built app (run `pnpm build` first), acts as a phone over HTTP
// and checks what the user would see. Uses a throwaway home folder, never the real library.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const home = mkdtempSync(join(tmpdir(), 'photodock-e2e-'));
let app;
let window;
let base;
let auth;

before(async () => {
  app = await electron.launch({
    args: [appDir, '--no-sandbox'],
    env: { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: join(home, '.config') },
  });
  window = await app.firstWindow();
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
  await window.getByText('E2E phone').waitFor();

  const photo = await makeJpeg(200);
  assert.deepEqual((await api('/api/v1/assets/check', { sha256s: [sha256(photo)] })).body.stored, []);

  const stored = await upload(photo, 'IMG_0001.jpg');
  assert.equal(stored.status, 200);
  assert.equal(stored.body.status, 'stored');
  assert.equal(stored.body.relativePath, '2024/07/IMG_0001.jpg');
  assert.deepEqual(readdirSync(join(home, 'Pictures', 'PhotoDock', '2024', '07')), ['IMG_0001.jpg']);

  // Sending it again is recognised as a duplicate.
  assert.equal((await upload(photo, 'copy.jpg')).body.status, 'duplicate');

  await window.getByRole('button', { name: /^All photos 1/ }).waitFor();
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
