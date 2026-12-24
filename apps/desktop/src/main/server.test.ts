import { createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { API_ROUTES, PROTOCOL_VERSION, UPLOAD_HEADERS, type HelloRequest } from '@photodock/shared';
import type { IngestResult } from './library/store';
import { LibraryDatabase } from './library/database';
import { LibraryStore } from './library/store';
import { buildServer, createToken } from './server';

const token = createToken();
const auth = { authorization: `Bearer ${token}` };
const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const hello = { protocol: PROTOCOL_VERSION, deviceName: 'Pixel 8', platform: 'android' };

let root: string;
let db: LibraryDatabase;
let store: LibraryStore;
let server: ReturnType<typeof buildServer>;
let onHello: ReturnType<typeof vi.fn<(hello: HelloRequest, address: string) => void>>;
let onAssetStored: ReturnType<typeof vi.fn<(result: IngestResult) => void>>;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'photodock-server-'));
  db = new LibraryDatabase(join(root, 'test.db'));
  store = new LibraryStore(join(root, 'library'), db);
  onHello = vi.fn<(hello: HelloRequest, address: string) => void>();
  onAssetStored = vi.fn<(result: IngestResult) => void>();
  server = buildServer({
    token,
    serverName: 'Test PC',
    library: store,
    onHello,
    onAssetStored,
  });
});

afterEach(async () => {
  await server.close();
  db.close();
  await rm(root, { recursive: true, force: true });
});

function uploadRequest(data: Buffer, hash = sha(data), fileName = 'IMG_0001.jpg') {
  return server.inject({
    method: 'PUT',
    url: `${API_ROUTES.upload}/${hash}`,
    headers: {
      ...auth,
      'content-type': 'application/octet-stream',
      [UPLOAD_HEADERS.fileName]: encodeURIComponent(fileName),
      [UPLOAD_HEADERS.createdAt]: String(new Date(2024, 6, 14).getTime()),
    },
    payload: data,
  });
}

describe('pairing', () => {
  it('creates valid tokens for the QR code', () => {
    expect(createToken()).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(createToken()).not.toBe(createToken());
  });

  it('answers ping without auth', async () => {
    const res = await server.inject({ method: 'GET', url: API_ROUTES.ping });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ app: 'photodock', protocol: PROTOCOL_VERSION, serverName: 'Test PC' });
  });

  it('accepts hello with the right token', async () => {
    const res = await server.inject({ method: 'POST', url: API_ROUTES.hello, headers: auth, payload: hello });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, serverName: 'Test PC' });
    expect(onHello).toHaveBeenCalledWith(hello, expect.any(String));
  });

  it.each([
    ['without a token', undefined],
    ['with a wrong token', `Bearer ${createToken()}`],
    ['with the wrong scheme', `Basic ${token}`],
  ])('rejects every protected route %s', async (_label, authorization) => {
    const headers = authorization ? { authorization } : {};
    for (const [method, url] of [
      ['POST', API_ROUTES.hello],
      ['POST', API_ROUTES.check],
      ['POST', API_ROUTES.verify],
      ['PUT', `${API_ROUTES.upload}/${'a'.repeat(64)}`],
    ] as const) {
      const res = await server.inject({ method, url, headers, payload: {} });
      expect(res.statusCode, `${method} ${url}`).toBe(401);
    }
    expect(onHello).not.toHaveBeenCalled();
  });

  it('rejects invalid hello bodies', async () => {
    const res = await server.inject({
      method: 'POST',
      url: API_ROUTES.hello,
      headers: auth,
      payload: { ...hello, deviceName: '' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('reports protocol mismatches', async () => {
    const res = await server.inject({
      method: 'POST',
      url: API_ROUTES.hello,
      headers: auth,
      payload: { ...hello, protocol: PROTOCOL_VERSION + 1 },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: 'protocol_mismatch' });
  });
});

describe('network boundary', () => {
  it.each(['8.8.8.8', '2001:4860:4860::8888'])('refuses requests from the internet (%s), even with the token', async (ip) => {
    for (const [method, url] of [
      ['GET', API_ROUTES.ping],
      ['POST', API_ROUTES.hello],
    ] as const) {
      const res = await server.inject({ method, url, headers: auth, payload: hello, remoteAddress: ip });
      expect(res.statusCode, `${method} ${url}`).toBe(403);
    }
    expect(onHello).not.toHaveBeenCalled();
  });

  it('accepts phones on the local network', async () => {
    const res = await server.inject({
      method: 'POST',
      url: API_ROUTES.hello,
      headers: auth,
      payload: hello,
      remoteAddress: '192.168.1.34',
    });
    expect(res.statusCode).toBe(200);
  });
});

describe('transfer', () => {
  it('uploads a photo, then reports it as stored and verified', async () => {
    const data = Buffer.from('photo bytes');
    const hash = sha(data);

    const upload = await uploadRequest(data);
    expect(upload.statusCode).toBe(200);
    expect(upload.json()).toEqual({ ok: true, sha256: hash, status: 'stored', relativePath: '2024/07/IMG_0001.jpg' });
    expect(onAssetStored).toHaveBeenCalledOnce();

    const other = 'b'.repeat(64);
    const check = await server.inject({
      method: 'POST',
      url: API_ROUTES.check,
      headers: auth,
      payload: { sha256s: [hash, other] },
    });
    expect(check.json()).toEqual({ ok: true, stored: [hash], trashed: [] });

    const verify = await server.inject({
      method: 'POST',
      url: API_ROUTES.verify,
      headers: auth,
      payload: { sha256s: [hash, other] },
    });
    expect(verify.json()).toEqual({ ok: true, verified: [hash], missing: [other] });
  });

  it('tells the phone which photos were trashed on the computer', async () => {
    const data = Buffer.from('unwanted');
    await uploadRequest(data);
    await store.moveToTrash([sha(data)], async () => {});
    const check = await server.inject({
      method: 'POST',
      url: API_ROUTES.check,
      headers: auth,
      payload: { sha256s: [sha(data)] },
    });
    expect(check.json()).toEqual({ ok: true, stored: [], trashed: [sha(data)] });
  });

  it('rejects a file whose bytes do not match its hash', async () => {
    const res = await uploadRequest(Buffer.from('real'), sha(Buffer.from('fake')));
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ error: 'hash_mismatch' });
    expect(db.summary().count).toBe(0);
  });

  it('answers duplicate for a photo it already has', async () => {
    const data = Buffer.from('again');
    await uploadRequest(data);
    const res = await uploadRequest(data, sha(data), 'copy.jpg');
    expect(res.json()).toMatchObject({ status: 'duplicate', relativePath: '2024/07/IMG_0001.jpg' });
  });

  interface BadUpload {
    url?: string;
    headers?: Record<string, string>;
    payload?: string;
  }

  it.each<[string, BadUpload]>([
    ['a malformed hash', { url: `${API_ROUTES.upload}/nothex` }],
    ['no file name', { headers: { [UPLOAD_HEADERS.fileName]: '' } }],
    ['a JSON body', { headers: { 'content-type': 'application/json' }, payload: '{}' }],
  ])('rejects uploads with %s', async (_label, patch) => {
    const data = Buffer.from('x');
    const res = await server.inject({
      method: 'PUT',
      url: patch.url ?? `${API_ROUTES.upload}/${sha(data)}`,
      headers: {
        ...auth,
        'content-type': 'application/octet-stream',
        [UPLOAD_HEADERS.fileName]: 'x.jpg',
        ...patch.headers,
      },
      payload: patch.payload ?? data,
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('over a real socket', () => {
  it('streams a large file without loading limits', async () => {
    const data = Buffer.alloc(8 * 1024 * 1024, 7); // 8 MB, far above the JSON body limit
    await server.listen({ host: '127.0.0.1', port: 0 });
    const address = server.server.address();
    if (!address || typeof address === 'string') throw new Error('no port');

    const res = await fetch(`http://127.0.0.1:${address.port}${API_ROUTES.upload}/${sha(data)}`, {
      method: 'PUT',
      headers: {
        ...auth,
        'content-type': 'application/octet-stream',
        [UPLOAD_HEADERS.fileName]: 'VID_0001.mp4',
      },
      body: data,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'stored' });
    expect(db.summary().totalBytes).toBe(data.length);
  });
});
