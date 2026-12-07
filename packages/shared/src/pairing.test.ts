import { describe, expect, it } from 'vitest';
import { encodePairingUrl, parsePairingUrl, serverBaseUrl, type PairingPayload } from './pairing';
import { PROTOCOL_VERSION } from './protocol';

const payload: PairingPayload = {
  protocol: PROTOCOL_VERSION,
  host: '192.168.1.20',
  port: 47800,
  token: 'abcDEF123_-abcDEF123',
  name: "Anna's PC",
};

describe('QR pairing', () => {
  it('round-trips without losing data', () => {
    const url = encodePairingUrl(payload);
    expect(url.startsWith('photodock://pair?')).toBe(true);
    expect(parsePairingUrl(url)).toEqual({ ok: true, value: payload });
  });

  it('rejects QR codes from other apps', () => {
    const r = parsePairingUrl('https://example.com');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('not_ours');
  });

  it('detects protocol version mismatches', () => {
    const url = encodePairingUrl({ ...payload, protocol: PROTOCOL_VERSION + 1 });
    const r = parsePairingUrl(url);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('protocol_mismatch');
  });

  it.each([
    ['invalid IP', { host: '999.1.1.1' }],
    ['hostname instead of IP', { host: 'evil.example.com' }],
    ['port out of range', { port: 70000 }],
    ['short token', { token: 'abc' }],
    ['token with odd characters', { token: 'abc/def?ghi&jkl=mnop' }],
  ])('rejects invalid data: %s', (_label, patch) => {
    const r = parsePairingUrl(encodePairingUrl({ ...payload, ...patch }));
    expect(r.ok).toBe(false);
  });

  it('falls back to "Computer" when there is no name', () => {
    const r = parsePairingUrl(encodePairingUrl({ ...payload, name: '  ' }));
    expect(r.ok && r.value.name).toBe('Computer');
  });

  it('builds the server base URL', () => {
    expect(serverBaseUrl(payload)).toBe('http://192.168.1.20:47800');
  });
});

describe('robust QR parsing', () => {
  it('keeps names with spaces, accents and symbols', () => {
    const name = 'José & Anna = 100% laptop';
    const r = parsePairingUrl(encodePairingUrl({ ...payload, name }));
    expect(r.ok && r.value.name).toBe(name);
  });

  it('does not throw on malformed % sequences', () => {
    const url = encodePairingUrl(payload) + '&name=%E0%A4%A';
    expect(() => parsePairingUrl(url)).not.toThrow();
  });
});
