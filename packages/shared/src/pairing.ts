/**
 * QR code pairing.
 *
 * The desktop app shows a QR code containing a URL such as:
 *   photodock://pair?v=1&host=192.168.1.20&port=47800&token=abc...&name=Anna%27s%20PC
 * The phone scans it, validates it with `parsePairingUrl`, and then knows
 * where to connect and which token to send.
 */
import { PROTOCOL_VERSION } from './protocol';

export const PAIRING_SCHEME = 'photodock:';

export interface PairingPayload {
  /** Protocol version spoken by the desktop app. */
  protocol: number;
  /** IP address of the computer on the local network. */
  host: string;
  port: number;
  /** Secret the phone sends with every request. */
  token: string;
  /** Friendly name of the computer. */
  name: string;
}

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const TOKEN = /^[A-Za-z0-9_-]{16,128}$/;

// URLSearchParams is avoided on purpose: React Native's support for it has been incomplete.
function toQuery(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
}

function fromQuery(query: string): Map<string, string> {
  const result = new Map<string, string>();
  for (const pair of query.split('&')) {
    const index = pair.indexOf('=');
    if (index <= 0) continue;
    try {
      const key = decodeURIComponent(pair.slice(0, index));
      const value = decodeURIComponent(pair.slice(index + 1).replace(/\+/g, ' '));
      if (!result.has(key)) result.set(key, value);
    } catch {
      // Malformed % sequence: skip that parameter.
    }
  }
  return result;
}

export function encodePairingUrl(payload: PairingPayload): string {
  const query = toQuery({
    v: String(payload.protocol),
    host: payload.host,
    port: String(payload.port),
    token: payload.token,
    name: payload.name,
  });
  return `${PAIRING_SCHEME}//pair?${query}`;
}

export type PairingParseResult =
  | { ok: true; value: PairingPayload }
  | { ok: false; reason: 'not_ours' | 'invalid' | 'protocol_mismatch'; message: string };

/** Reads and validates the text of a QR code. Never throws. */
export function parsePairingUrl(text: string): PairingParseResult {
  const prefix = `${PAIRING_SCHEME}//pair?`;
  if (!text.startsWith(prefix)) {
    return { ok: false, reason: 'not_ours', message: 'This QR code does not belong to this app.' };
  }
  const params = fromQuery(text.slice(prefix.length));
  const protocol = Number(params.get('v'));
  const host = params.get('host') ?? '';
  const port = Number(params.get('port'));
  const token = params.get('token') ?? '';
  const name = (params.get('name') ?? '').trim() || 'Computer';

  if (!Number.isInteger(protocol) || protocol < 1) {
    return { ok: false, reason: 'invalid', message: 'The protocol version is missing.' };
  }
  if (protocol !== PROTOCOL_VERSION) {
    return {
      ok: false,
      reason: 'protocol_mismatch',
      message: `The computer uses protocol version ${protocol} and this phone uses ${PROTOCOL_VERSION}. Update both apps.`,
    };
  }
  if (!IPV4.test(host)) {
    return { ok: false, reason: 'invalid', message: 'The computer address is not valid.' };
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return { ok: false, reason: 'invalid', message: 'The port is not valid.' };
  }
  if (!TOKEN.test(token)) {
    return { ok: false, reason: 'invalid', message: 'The pairing code is not valid.' };
  }
  return { ok: true, value: { protocol, host, port, token, name: name.slice(0, 100) } };
}

/** Base HTTP URL of the desktop server. */
export function serverBaseUrl(payload: Pick<PairingPayload, 'host' | 'port'>): string {
  return `http://${payload.host}:${payload.port}`;
}
