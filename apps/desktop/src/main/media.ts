import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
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
const THUMB_WIDTH = 360;

export function parseMediaUrl(url: string): { kind: 'thumb' | 'original'; sha256: string } | undefined {
  const match = /^photodock:\/\/(thumb|original)\/([a-f0-9]{64})\/?$/.exec(url);
  if (!match || !isSha256(match[2])) return undefined;
  return { kind: match[1] as 'thumb' | 'original', sha256: match[2] };
}

export function handleMediaRequests(pathOf: (sha256: string) => string | undefined, thumbsDir: string): void {
  protocol.handle(MEDIA_SCHEME, async (request) => {
    const parsed = parseMediaUrl(request.url);
    const path = parsed && pathOf(parsed.sha256);
    if (!parsed || !path) return new Response('Not found', { status: 404 });

    if (parsed.kind === 'original') return net.fetch(pathToFileURL(path).toString());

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
