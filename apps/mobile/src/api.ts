import {
  API_ROUTES,
  PROTOCOL_VERSION,
  serverBaseUrl,
  type ErrorResponse,
  type HelloResponse,
  type MobilePlatform,
  type PairingPayload,
} from '@photodock/shared';

export type HelloResult = { ok: true; serverName: string } | { ok: false; message: string };

const TIMEOUT_MS = 5000;

/** Introduces the phone to the computer. Never throws: returns a readable message on failure. */
export async function sayHello(
  pairing: PairingPayload,
  device: { deviceName: string; platform: MobilePlatform },
): Promise<HelloResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${serverBaseUrl(pairing)}${API_ROUTES.hello}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${pairing.token}` },
      body: JSON.stringify({ protocol: PROTOCOL_VERSION, ...device }),
      signal: controller.signal,
    });
    const body = (await response.json()) as HelloResponse | ErrorResponse;
    return body.ok ? { ok: true, serverName: body.serverName } : { ok: false, message: body.message };
  } catch {
    return {
      ok: false,
      message:
        'Could not reach the computer. Make sure both are on the same Wi‑Fi and that the firewall allows the desktop app.',
    };
  } finally {
    clearTimeout(timer);
  }
}
