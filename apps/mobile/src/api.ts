import {
  API_ROUTES,
  PROTOCOL_VERSION,
  UPLOAD_HEADERS,
  serverBaseUrl,
  type CheckResponse,
  type ErrorResponse,
  type HelloResponse,
  type MobilePlatform,
  type PairingPayload,
  type UploadResponse,
  type VerifyResponse,
} from '@photodock/shared';
import type { File } from 'expo-file-system';
import type { GalleryItem, HashedItem } from './core/importer';

export type HelloResult = { ok: true; serverName: string } | { ok: false; message: string };

const TIMEOUT_MS = 15_000;
const UNREACHABLE =
  'Could not reach the computer. Make sure both are on the same Wi‑Fi and that the firewall allows the desktop app.';

/** Introduces the phone to the computer. Never throws: returns a readable message on failure. */
export async function sayHello(
  pairing: PairingPayload,
  device: { deviceName: string; platform: MobilePlatform },
): Promise<HelloResult> {
  try {
    const body = await postJson<HelloResponse>(pairing, API_ROUTES.hello, { protocol: PROTOCOL_VERSION, ...device });
    return { ok: true, serverName: body.serverName };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : UNREACHABLE };
  }
}

async function postJson<T extends { ok: true }>(
  pairing: PairingPayload,
  route: string,
  payload: unknown,
  timeoutMs = TIMEOUT_MS,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(`${serverBaseUrl(pairing)}${route}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${pairing.token}` },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch {
    throw new Error(UNREACHABLE);
  } finally {
    clearTimeout(timer);
  }
  const body = (await response.json()) as T | ErrorResponse;
  if (!body.ok) throw new Error(body.message);
  return body;
}

export async function checkStored(
  pairing: PairingPayload,
  sha256s: string[],
): Promise<{ stored: string[]; trashed: string[] }> {
  const { stored, trashed = [] } = await postJson<CheckResponse>(pairing, API_ROUTES.check, { sha256s });
  return { stored, trashed };
}

export async function verifyOnComputer(pairing: PairingPayload, sha256s: string[]): Promise<string[]> {
  // Verifying re-reads every file on the computer: allow it more time.
  return (await postJson<VerifyResponse>(pairing, API_ROUTES.verify, { sha256s }, 10 * 60 * 1000)).verified;
}

/** Streams one file to the computer. The computer rejects it if the bytes do not match the hash. */
export async function uploadFile(
  pairing: PairingPayload,
  file: File,
  item: GalleryItem,
  hashed: HashedItem,
  signal?: AbortSignal,
): Promise<UploadResponse['status']> {
  const headers: Record<string, string> = {
    authorization: `Bearer ${pairing.token}`,
    'content-type': 'application/octet-stream',
    [UPLOAD_HEADERS.fileName]: encodeURIComponent(item.fileName),
  };
  if (item.createdAt !== undefined) headers[UPLOAD_HEADERS.createdAt] = String(item.createdAt);
  headers[UPLOAD_HEADERS.assetId] = encodeURIComponent(item.id);

  let result: { status: number; body: string };
  try {
    result = await file.upload(`${serverBaseUrl(pairing)}${API_ROUTES.upload}/${hashed.sha256}`, {
      httpMethod: 'PUT',
      headers,
      mimeType: 'application/octet-stream',
      sessionType: 'foreground',
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error(UNREACHABLE);
  }
  let body: UploadResponse | ErrorResponse;
  try {
    body = JSON.parse(result.body) as UploadResponse | ErrorResponse;
  } catch {
    throw new Error(`The computer answered with status ${result.status}.`);
  }
  if (!body.ok) throw new Error(body.message);
  return body.status;
}
