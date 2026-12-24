import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { Readable } from 'node:stream';
import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';
import {
  API_ROUTES,
  PROTOCOL_VERSION,
  UPLOAD_HEADERS,
  isSha256,
  parseHashList,
  parseHelloRequest,
  type CheckResponse,
  type ErrorResponse,
  type HelloRequest,
  type HelloResponse,
  type PingResponse,
  type UploadResponse,
  type VerifyResponse,
} from '@photodock/shared';
import { isLocalAddress } from './network';
import { HashMismatchError, type CheckResult, type IngestMeta, type IngestResult, type VerifyResult } from './library/store';

/** Random URL-safe token (base64url, 32 bytes). */
export function createToken(): string {
  return randomBytes(32).toString('base64url');
}

function sameToken(expected: string, received: string | undefined): boolean {
  if (!received) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** What the server needs from the library. `LibraryStore` implements it. */
export interface Library {
  check(sha256s: string[]): Promise<CheckResult>;
  ingest(source: Readable, meta: IngestMeta): Promise<IngestResult>;
  verify(sha256s: string[]): Promise<VerifyResult>;
}

export interface ServerOptions {
  token: string;
  serverName: string;
  library: Library;
  onHello?: (hello: HelloRequest, address: string) => void;
  onAssetStored?: (result: IngestResult) => void;
  logger?: boolean;
}

function fail(reply: FastifyReply, code: number, error: ErrorResponse['error'], message: string): ErrorResponse {
  reply.code(code);
  return { ok: false, error, message };
}

function header(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function decodeHeader(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Builds the local HTTP server the phone talks to.
 * It does not start listening, so tests can use `server.inject()` without opening ports.
 */
export function buildServer(options: ServerOptions): FastifyInstance {
  const server = Fastify({ logger: options.logger ?? false, bodyLimit: 1024 * 1024 });
  const devices = new Map<string, string>();

  // Uploads arrive as a raw byte stream: hand it to the route untouched.
  server.addContentTypeParser('application/octet-stream', (_request, payload, done) => done(null, payload));

  // Only devices on the local network may talk to the app, even if the computer also has a
  // public address. Then every route except ping requires the pairing token.
  server.addHook('onRequest', async (request, reply) => {
    if (!isLocalAddress(request.ip)) {
      return reply.code(403).send({
        ok: false,
        error: 'unauthorized',
        message: 'PhotoDock only accepts connections from the local network.',
      } satisfies ErrorResponse);
    }
    if (request.url === API_ROUTES.ping) return;
    const auth = request.headers.authorization;
    const token = auth?.startsWith('Bearer ') ? auth.slice('Bearer '.length) : undefined;
    if (!sameToken(options.token, token)) {
      return reply.code(401).send({
        ok: false,
        error: 'unauthorized',
        message: 'Wrong pairing code. Scan the QR code again.',
      } satisfies ErrorResponse);
    }
  });

  server.get(API_ROUTES.ping, async (): Promise<PingResponse> => ({
    app: 'photodock',
    protocol: PROTOCOL_VERSION,
    serverName: options.serverName,
  }));

  server.post(API_ROUTES.hello, async (request, reply): Promise<HelloResponse | ErrorResponse> => {
    const parsed = parseHelloRequest(request.body);
    if (!parsed.ok) return fail(reply, 400, 'bad_request', parsed.message);
    if (parsed.value.protocol !== PROTOCOL_VERSION) {
      return fail(
        reply,
        409,
        'protocol_mismatch',
        `The computer uses protocol version ${PROTOCOL_VERSION} and the phone uses ${parsed.value.protocol}.`,
      );
    }
    devices.set(request.ip, parsed.value.deviceName);
    options.onHello?.(parsed.value, request.ip);
    return { ok: true, serverName: options.serverName, protocol: PROTOCOL_VERSION };
  });

  server.post(API_ROUTES.check, async (request, reply): Promise<CheckResponse | ErrorResponse> => {
    const parsed = parseHashList(request.body);
    if (!parsed.ok) return fail(reply, 400, 'bad_request', parsed.message);
    return { ok: true, ...(await options.library.check(parsed.value)) };
  });

  server.post(API_ROUTES.verify, async (request, reply): Promise<VerifyResponse | ErrorResponse> => {
    const parsed = parseHashList(request.body);
    if (!parsed.ok) return fail(reply, 400, 'bad_request', parsed.message);
    const result = await options.library.verify(parsed.value);
    return { ok: true, ...result };
  });

  server.put<{ Params: { sha256: string } }>(
    `${API_ROUTES.upload}/:sha256`,
    async (request, reply): Promise<UploadResponse | ErrorResponse> => {
      const { sha256 } = request.params;
      if (!isSha256(sha256)) return fail(reply, 400, 'bad_request', 'The URL must end with the file SHA-256.');
      if (request.headers['content-type'] !== 'application/octet-stream') {
        return fail(reply, 400, 'bad_request', 'Uploads must use Content-Type: application/octet-stream.');
      }
      let fileName: string;
      try {
        fileName = decodeURIComponent(header(request.headers[UPLOAD_HEADERS.fileName]) ?? '');
      } catch {
        return fail(reply, 400, 'bad_request', 'The file name header is not valid.');
      }
      if (!fileName) return fail(reply, 400, 'bad_request', `Missing ${UPLOAD_HEADERS.fileName} header.`);
      const createdAtRaw = header(request.headers[UPLOAD_HEADERS.createdAt]);
      const createdAt = createdAtRaw === undefined ? undefined : Number(createdAtRaw);

      try {
        const result = await options.library.ingest(request.body as Readable, {
          sha256,
          fileName,
          createdAt: Number.isFinite(createdAt) ? createdAt : undefined,
          assetId: decodeHeader(header(request.headers[UPLOAD_HEADERS.assetId])),
          device: devices.get(request.ip),
        });
        options.onAssetStored?.(result);
        return { ok: true, ...result };
      } catch (error) {
        if (error instanceof HashMismatchError) {
          return fail(reply, 422, 'hash_mismatch', 'The file arrived damaged. Send it again.');
        }
        request.log.error(error);
        return fail(reply, 500, 'server_error', 'The computer could not save the file.');
      }
    },
  );

  return server;
}

/** Listens on the preferred port, or on any free port if it is busy. */
export async function listenOnLan(server: FastifyInstance, preferredPort: number): Promise<number> {
  try {
    await server.listen({ host: '0.0.0.0', port: preferredPort });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
    await server.listen({ host: '0.0.0.0', port: 0 });
  }
  const address = server.server.address();
  if (address === null || typeof address === 'string') throw new Error('Could not read the server port.');
  return address.port;
}
