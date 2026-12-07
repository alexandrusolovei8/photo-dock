import { afterEach, describe, expect, it, vi } from 'vitest';
import { API_ROUTES, PROTOCOL_VERSION } from '@photodock/shared';
import { buildServer, createToken } from './server';

const token = createToken();
const servers: ReturnType<typeof buildServer>[] = [];

function makeServer(onHello = vi.fn()) {
  const server = buildServer({ token, serverName: 'Test PC', onHello });
  servers.push(server);
  return { server, onHello };
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.close()));
});

const hello = { protocol: PROTOCOL_VERSION, deviceName: 'Pixel 8', platform: 'android' };

describe('local server', () => {
  it('creates valid tokens for the QR code', () => {
    expect(createToken()).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(createToken()).not.toBe(createToken());
  });

  it('answers ping without auth', async () => {
    const { server } = makeServer();
    const res = await server.inject({ method: 'GET', url: API_ROUTES.ping });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ app: 'photodock', protocol: PROTOCOL_VERSION, serverName: 'Test PC' });
  });

  it('accepts hello with the right token', async () => {
    const { server, onHello } = makeServer();
    const res = await server.inject({
      method: 'POST',
      url: API_ROUTES.hello,
      headers: { authorization: `Bearer ${token}` },
      payload: hello,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, serverName: 'Test PC' });
    expect(onHello).toHaveBeenCalledWith(hello, expect.any(String));
  });

  it.each([
    ['without a token', undefined],
    ['with a wrong token', `Bearer ${createToken()}`],
    ['with the wrong scheme', `Basic ${token}`],
  ])('rejects hello %s', async (_label, authorization) => {
    const { server, onHello } = makeServer();
    const res = await server.inject({
      method: 'POST',
      url: API_ROUTES.hello,
      headers: authorization ? { authorization } : {},
      payload: hello,
    });
    expect(res.statusCode).toBe(401);
    expect(onHello).not.toHaveBeenCalled();
  });

  it('rejects invalid bodies', async () => {
    const { server } = makeServer();
    const res = await server.inject({
      method: 'POST',
      url: API_ROUTES.hello,
      headers: { authorization: `Bearer ${token}` },
      payload: { protocol: PROTOCOL_VERSION, deviceName: '', platform: 'android' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('reports protocol mismatches', async () => {
    const { server } = makeServer();
    const res = await server.inject({
      method: 'POST',
      url: API_ROUTES.hello,
      headers: { authorization: `Bearer ${token}` },
      payload: { ...hello, protocol: PROTOCOL_VERSION + 1 },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: 'protocol_mismatch' });
  });
});
