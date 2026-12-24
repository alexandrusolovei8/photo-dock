import QRCode from 'qrcode';
import { setMediaResolver } from '../media';
import { createDemoApi } from './adapter';
import { demoPhotos } from './photos';

/** A data URL for an SVG, escaping only what a URL cannot carry. */
export const svgUrl = (svg: string) =>
  `data:image/svg+xml,${svg.replace(/[%#<>]/g, (char) => encodeURIComponent(char))}`;

/** Puts the demo where the desktop app would put its own API. */
export function installDemo(): void {
  const photos = new Map(demoPhotos().map((photo) => [photo.item.sha256, photo]));
  // Drawing takes a moment: each picture is drawn once.
  const drawn = new Map<string, string>();
  setMediaResolver((kind, sha256) => {
    const key = `${kind}/${sha256}`;
    let url = drawn.get(key);
    if (url === undefined) {
      const photo = photos.get(sha256);
      url = photo ? svgUrl(photo.svg(kind)) : 'data:,';
      drawn.set(key, url);
    }
    return url;
  });
  window.photodock = createDemoApi({
    qrCode: async (text) => svgUrl((await QRCode.toString(text, { type: 'svg', margin: 1 })).replace(/"/g, "'")),
    openUrl: (url) => void window.open(url, '_blank', 'noopener'),
  });
}
