import { randomBytes, timingSafeEqual } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  API_ROUTES,
  PROTOCOL_VERSION,
  parseHelloRequest,
  type ErrorResponse,
  type HelloRequest,
  type HelloResponse,
  type PingResponse,
} from '@photodock/shared';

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

export interface ServerOptions {
  token: string;
  serverName: string;
  onHello?: (hello: HelloRequest, address: string) => void;
  logger?: boolean;
}

/**
 * Builds the local HTTP server the phone talks to.
 * It does not start listening, so tests can use `server.inject()` without opening ports.
 */
export function buildServer(options: ServerOptions): FastifyInstance {
  const server = Fastify({ logger: options.logger ?? false, bodyLimit: 64 * 1024 });

  server.get(API_ROUTES.ping, async (): Promise<PingResponse> => ({
    app: 'photodock',
    protocol: PROTOCOL_VERSION,
    serverName: options.serverName,
  }));

  server.post(API_ROUTES.hello, async (request, reply): Promise<HelloResponse | ErrorResponse> => {
    const auth = request.headers.authorization;
    const token = auth?.startsWith('Bearer ') ? auth.slice('Bearer '.length) : undefined;
    if (!sameToken(options.token, token)) {
      reply.code(401);
      return { ok: false, error: 'unauthorized', message: 'Wrong pairing code. Scan the QR code again.' };
    }

    const parsed = parseHelloRequest(request.body);
    if (!parsed.ok) {
      reply.code(400);
      return { ok: false, error: 'bad_request', message: parsed.message };
    }
    if (parsed.value.protocol !== PROTOCOL_VERSION) {
      reply.code(409);
      return {
        ok: false,
        error: 'protocol_mismatch',
        message: `The computer uses protocol version ${PROTOCOL_VERSION} and the phone uses ${parsed.value.protocol}.`,
      };
    }

    options.onHello?.(parsed.value, request.ip);
    return { ok: true, serverName: options.serverName, protocol: PROTOCOL_VERSION };
  });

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
