/**
 * Protocol between the mobile app and the desktop app.
 *
 * Both apps talk over HTTP on the local network. Everything that crosses
 * the network is defined here so both sides share the same types.
 */

/** Protocol version. Bumped on breaking changes. */
export const PROTOCOL_VERSION = 1;

/** Preferred port for the desktop server (another one is used if it is busy). */
export const DEFAULT_PORT = 47800;

/** HTTP routes served by the desktop app. */
export const API_ROUTES = {
  /** No auth: lets the phone check that the server is alive. */
  ping: '/api/v1/ping',
  /** Requires the token: the phone introduces itself to the computer. */
  hello: '/api/v1/hello',
  /** Requires the token: which of these files does the computer already have? */
  check: '/api/v1/assets/check',
  /** Requires the token: `PUT /api/v1/assets/:sha256` streams one file. */
  upload: '/api/v1/assets',
  /** Requires the token: re-hash stored files right before the phone deletes them. */
  verify: '/api/v1/assets/verify',
} as const;

export type MobilePlatform = 'android' | 'ios' | 'web' | 'other';

/** Response of `GET /api/v1/ping`. */
export interface PingResponse {
  app: 'photodock';
  protocol: number;
  serverName: string;
}

/** Body of `POST /api/v1/hello`. */
export interface HelloRequest {
  protocol: number;
  deviceName: string;
  platform: MobilePlatform;
}

/** Response of `POST /api/v1/hello`. */
export interface HelloResponse {
  ok: true;
  serverName: string;
  protocol: number;
}

/** Error response shared by every route. */
export interface ErrorResponse {
  ok: false;
  error: 'unauthorized' | 'bad_request' | 'protocol_mismatch' | 'hash_mismatch' | 'server_error';
  message: string;
}

const PLATFORMS: readonly MobilePlatform[] = ['android', 'ios', 'web', 'other'];

/**
 * Validates a `hello` body received over the network.
 * Returns the typed value or a human-readable error message.
 */
export function parseHelloRequest(
  body: unknown,
): { ok: true; value: HelloRequest } | { ok: false; message: string } {
  if (typeof body !== 'object' || body === null) {
    return { ok: false, message: 'The body must be a JSON object.' };
  }
  const { protocol, deviceName, platform } = body as Record<string, unknown>;
  if (typeof protocol !== 'number' || !Number.isInteger(protocol)) {
    return { ok: false, message: '"protocol" is missing or not an integer.' };
  }
  if (typeof deviceName !== 'string' || deviceName.trim().length === 0 || deviceName.length > 100) {
    return { ok: false, message: '"deviceName" must be 1 to 100 characters long.' };
  }
  if (typeof platform !== 'string' || !PLATFORMS.includes(platform as MobilePlatform)) {
    return { ok: false, message: `"platform" must be one of: ${PLATFORMS.join(', ')}.` };
  }
  return {
    ok: true,
    value: { protocol, deviceName: deviceName.trim(), platform: platform as MobilePlatform },
  };
}
