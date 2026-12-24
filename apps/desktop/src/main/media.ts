import { createReadStream } from 'node:fs';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { nativeImage, net, protocol } from 'electron';
import { isSha256 } from '@photodock/shared';

/**
 * `photodock://thumb/<sha256>` and `photodock://original/<sha256>` serve library files to the UI.
 * The URL only carries a hash: the path always comes from the index, so the UI cannot ask for
 * arbitrary files on disk.
 */
export const MEDIA_SCHEME = 'photodock';

/** Must run before the app is ready. */
export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: MEDIA_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
  ]);
}

/** Formats Chromium can show directly; used when the OS cannot make a thumbnail. */
const BROWSER_IMAGE = /\.(jpe?g|png|gif|webp|avif|bmp)$/i;
const THUMB_WIDTH = 480;

const VIDEO_TYPES: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  // Phones store H.264/HEVC in a QuickTime container, which Chromium plays when told it is MP4.
  mov: 'video/mp4',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  '3gp': 'video/3gpp',
  avi: 'video/x-msvideo',
};

export function parseMediaUrl(url: string): { kind: 'thumb' | 'original'; sha256: string } | undefined {
  const match = /^photodock:\/\/(thumb|original)\/([a-f0-9]{64})\/?$/.exec(url);
  if (!match || !isSha256(match[2])) return undefined;
  return { kind: match[1] as 'thumb' | 'original', sha256: match[2] };
}

/**
 * Reads a `Range` header for a file of `size` bytes. `null` means "send the whole file": there is
 * no range, or it is one this server does not support (several ranges), which HTTP allows ignoring.
 */
export function parseRange(header: string | null, size: number): { start: number; end: number } | 'unsatisfiable' | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? '');
  if (!match || (!match[1] && !match[2])) return null;
  if (!match[1]) {
    // `bytes=-500`: the last 500 bytes.
    const length = Math.min(Number(match[2]), size);
    return length === 0 ? 'unsatisfiable' : { start: size - length, end: size - 1 };
  }
  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start >= size) return 'unsatisfiable';
  return end < start ? null : { start, end };
}

/**
 * Streams a file and honours `Range`, which the video player needs to seek. `net.fetch` on a
 * `file:` URL answers 200 even to a range request, so the player would not know it can jump.
 */
export async function streamFile(path: string, rangeHeader: string | null): Promise<Response> {
  const { size } = await stat(path);
  const range = parseRange(rangeHeader, size);
  if (range === 'unsatisfiable') {
    return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
  }
  const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  const headers = new Headers({
    'accept-ranges': 'bytes',
    'content-type': VIDEO_TYPES[extension] ?? 'application/octet-stream',
    'content-length': String(range ? range.end - range.start + 1 : size),
  });
  if (range) headers.set('content-range', `bytes ${range.start}-${range.end}/${size}`);
  const body = Readable.toWeb(createReadStream(path, range ?? {})) as ReadableStream<Uint8Array>;
  return new Response(body, { status: range ? 206 : 200, headers });
}

const isVideo = (path: string) => path.slice(path.lastIndexOf('.') + 1).toLowerCase() in VIDEO_TYPES;

export function handleMediaRequests(pathOf: (sha256: string) => string | undefined, thumbsDir: string): void {
  protocol.handle(MEDIA_SCHEME, async (request) => {
    const parsed = parseMediaUrl(request.url);
    const path = parsed && pathOf(parsed.sha256);
    if (!parsed || !path) return new Response('Not found', { status: 404 });

    if (parsed.kind === 'original') {
      if (isVideo(path)) {
        return streamFile(path, request.headers.get('range')).catch(() => new Response('Not found', { status: 404 }));
      }
      return net.fetch(pathToFileURL(path).toString());
    }

    const cached = join(thumbsDir, `${parsed.sha256}.jpg`);
    const fromCache = await net.fetch(pathToFileURL(cached).toString()).catch(() => undefined);
    if (fromCache?.ok) return fromCache;

    if (process.platform === 'win32' || process.platform === 'darwin') {
      try {
        // The operating system's own thumbnailer: handles HEIC and videos where codecs exist.
        const image = await nativeImage.createThumbnailFromPath(path, { width: THUMB_WIDTH, height: THUMB_WIDTH });
        if (!image.isEmpty()) {
          const jpeg = image.toJPEG(80);
          await mkdir(thumbsDir, { recursive: true });
          await writeFile(cached, jpeg);
          return new Response(new Uint8Array(jpeg), { headers: { 'content-type': 'image/jpeg' } });
        }
      } catch {
        // Fall through to the original file.
      }
    }
    if (BROWSER_IMAGE.test(path)) return net.fetch(pathToFileURL(path).toString());
    return new Response('No preview', { status: 404 });
  });
}
