import { nativeImage } from 'electron';
import type { VisualInfo } from './library/indexer';
import { dHash, DHASH_SIZE, grayFromBitmap } from './library/similar';

/**
 * Visual fingerprint of a photo using Electron's own image decoder (JPEG, PNG…) and, on
 * Windows and macOS, the system thumbnailer for formats such as HEIC and videos.
 */
export async function fingerprintFile(path: string): Promise<VisualInfo | null> {
  let image = nativeImage.createFromPath(path);
  // Only the decoded original has the real size; the system thumbnail is smaller.
  const original = image.isEmpty() ? null : image.getSize();
  if (image.isEmpty() && (process.platform === 'win32' || process.platform === 'darwin')) {
    image = await nativeImage.createThumbnailFromPath(path, { width: 256, height: 256 }).catch(() => image);
  }
  if (image.isEmpty()) return null;
  const small = image.resize({ width: DHASH_SIZE, height: DHASH_SIZE, quality: 'good' });
  const size = small.getSize();
  if (size.width !== DHASH_SIZE || size.height !== DHASH_SIZE) return null;
  return {
    dhash: dHash(grayFromBitmap(small.toBitmap(), DHASH_SIZE, DHASH_SIZE)),
    width: original?.width ?? null,
    height: original?.height ?? null,
  };
}
