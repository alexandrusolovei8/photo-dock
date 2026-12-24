import type { LibraryItem } from '../../../shared-types';
import { n, rng, vignette } from './draw';
import {
  LAKE_DAWN,
  LAKE_DAY,
  LAKE_NIGHT,
  TOKYO,
  arches,
  aurora,
  bosphorus,
  canal,
  cityNight,
  dunes,
  forest,
  fuji,
  lake,
  pagoda,
  ribs,
  santorini,
  staircase,
  terraces,
  torii,
  type Scene,
} from './scenes';

/** How one shot of a burst differs from the others. */
interface Shake {
  /** Movement in drawing units, and zoom. */
  dx?: number;
  dy?: number;
  zoom?: number;
  /** Blur: horizontal and vertical. A shaky hand blurs more in one direction. */
  blur?: [number, number];
  /** -1 darker, 1 lighter. */
  light?: number;
}

export interface DemoPhoto {
  item: LibraryItem;
  svg: (kind: 'thumb' | 'original') => string;
  /** Photos with the same group look alike. */
  group?: string;
}

interface Camera {
  camera: string | null;
  lens: string | null;
  /** The long side, and its proportion to the short one. */
  pixels: number;
  shape: number;
}
const PIXEL: Camera = { camera: 'Google Pixel 8 Pro', lens: 'Pixel 8 Pro back camera 6.9mm f/1.68', pixels: 4080, shape: 4 / 3 };
const IPHONE: Camera = { camera: 'Apple iPhone 15 Pro', lens: 'iPhone 15 Pro back triple camera 6.765mm f/1.78', pixels: 4032, shape: 4 / 3 };
const FUJI: Camera = { camera: 'FUJIFILM X-T5', lens: 'XF16-55mmF2.8 R LM WR', pixels: 6000, shape: 3 / 2 };
const SONY: Camera = { camera: 'SONY ILCE-7M4', lens: 'FE 24-70mm F2.8 GM II', pixels: 5472, shape: 3 / 2 };
/** Saved from a chat: small and without details. */
const CHAT: Camera = { camera: null, lens: null, pixels: 1600, shape: 3 / 2 };

interface Shot {
  name: string;
  /** Local time where the viewer is, as cameras store it. */
  at: string;
  scene: Scene;
  seed: number;
  by: Camera;
  portrait?: boolean;
  place?: [number, number];
  /** f-number, seconds, ISO, millimetres. */
  exposure?: [number, number, number, number];
  megabytes: number;
  group?: string;
  shake?: Shake;
  favorite?: boolean;
  keep?: boolean;
}

const BRAIES: [number, number] = [46.6943, 12.0853];
const YASAKA: [number, number] = [34.9986, 135.7793];
const TROMSO: [number, number] = [69.6841, 18.6512];

const SHOTS: Shot[] = [
  // A September weekend in the Dolomites. The first three are a burst: one sharp, two not quite.
  { name: 'DSCF4101.jpg', at: '2025-09-13T06:41:02', scene: lake(LAKE_DAWN), seed: 21, by: FUJI, place: BRAIES, exposure: [8, 1 / 60, 160, 16], megabytes: 18.4, group: 'dawn', favorite: true },
  { name: 'DSCF4102.jpg', at: '2025-09-13T06:41:05', scene: lake(LAKE_DAWN), seed: 21, by: FUJI, place: BRAIES, exposure: [8, 1 / 15, 160, 16], megabytes: 14.9, group: 'dawn', shake: { dx: 9, dy: -3, zoom: 1.02, blur: [3.4, 0.7] } },
  { name: 'DSCF4103.jpg', at: '2025-09-13T06:41:09', scene: lake(LAKE_DAWN), seed: 21, by: FUJI, place: BRAIES, exposure: [8, 1 / 125, 160, 16], megabytes: 16.2, group: 'dawn', shake: { dx: -12, dy: 4, zoom: 1.03, light: -0.5 } },
  { name: 'DSCF4118.jpg', at: '2025-09-13T09:12:44', scene: forest, seed: 5, by: FUJI, portrait: true, place: [46.6902, 12.0921], exposure: [2.8, 1 / 200, 800, 34], megabytes: 15.1 },
  { name: 'DSCF4163.jpg', at: '2025-09-13T13:27:31', scene: lake(LAKE_DAY), seed: 34, by: FUJI, place: [46.6187, 12.3024], exposure: [8, 1 / 400, 125, 23], megabytes: 19.7 },
  { name: 'DSCF4207.jpg', at: '2025-09-13T19:58:10', scene: lake(LAKE_NIGHT), seed: 52, by: FUJI, place: [46.5405, 12.1357], exposure: [2.8, 8, 800, 16], megabytes: 17.3 },

  // Spring in Japan.
  { name: 'DSC02211.jpg', at: '2025-04-03T18:21:40', scene: torii, seed: 8, by: SONY, place: [34.2959, 132.3198], exposure: [5.6, 1 / 250, 200, 35], megabytes: 21.8, favorite: true },
  { name: 'DSC02304.jpg', at: '2025-04-04T10:05:12', scene: pagoda, seed: 13, by: SONY, place: YASAKA, exposure: [4, 1 / 500, 100, 50], megabytes: 20.6, group: 'pagoda' },
  { name: 'DSC02305.jpg', at: '2025-04-04T10:05:14', scene: pagoda, seed: 13, by: SONY, place: YASAKA, exposure: [2.8, 1 / 1000, 100, 50], megabytes: 17.9, group: 'pagoda', shake: { dx: 14, dy: 5, zoom: 1.04, blur: [1.7, 1.7], light: 0.35 } },
  { name: 'DSC02377.jpg', at: '2025-04-05T08:48:03', scene: fuji, seed: 17, by: SONY, place: [35.5171, 138.7519], exposure: [8, 1 / 320, 100, 61], megabytes: 19.2 },
  { name: 'DSC02451.jpg', at: '2025-04-05T20:33:57', scene: cityNight(TOKYO), seed: 29, by: SONY, place: [35.6586, 139.7454], exposure: [4, 2.5, 100, 28], megabytes: 23.4 },

  // Santorini, and the same photo again as it came back through a chat.
  { name: 'IMG_7302.jpg', at: '2025-06-21T17:44:18', scene: santorini, seed: 3, by: IPHONE, place: [36.4618, 25.3753], exposure: [1.8, 1 / 3200, 50, 6.8], megabytes: 6.8, group: 'santorini' },
  { name: 'IMG-20250623-WA0004.jpg', at: '2025-06-23T21:10:00', scene: santorini, seed: 3, by: { ...CHAT, shape: 4 / 3 }, megabytes: 0.4, group: 'santorini', shake: { blur: [1.1, 1.1] } },

  { name: 'IMG_6120.jpg', at: '2025-05-17T11:20:36', scene: ribs, seed: 44, by: IPHONE, place: [39.4557, -0.3519], exposure: [1.8, 1 / 4000, 40, 6.8], megabytes: 5.2, keep: true },
  { name: 'IMG_6188.jpg', at: '2025-05-18T16:02:51', scene: arches, seed: 9, by: IPHONE, place: [37.8789, -4.7794], exposure: [1.8, 1 / 60, 640, 6.8], megabytes: 7.1 },

  // Under the northern lights, hand-held: the second one moved.
  { name: 'PXL_20250208_214512.jpg', at: '2025-02-08T21:45:12', scene: aurora, seed: 71, by: PIXEL, place: TROMSO, exposure: [1.7, 4, 1600, 6.9], megabytes: 9.6, group: 'aurora' },
  { name: 'PXL_20250208_214519.jpg', at: '2025-02-08T21:45:19', scene: aurora, seed: 71, by: PIXEL, place: TROMSO, exposure: [1.7, 2, 3200, 6.9], megabytes: 7.7, group: 'aurora', shake: { dx: -10, dy: 6, zoom: 1.03, blur: [0.8, 2.6], light: -0.35 } },

  { name: 'PXL_20241108_163355.jpg', at: '2024-11-08T16:33:55', scene: canal, seed: 15, by: PIXEL, place: [52.3747, 4.8836], exposure: [1.7, 1 / 125, 250, 6.9], megabytes: 8.3 },
  { name: 'PXL_20241205_120714.jpg', at: '2024-12-05T12:07:14', scene: staircase, seed: 2, by: PIXEL, portrait: true, place: [48.2166, 16.3541], exposure: [1.7, 1 / 90, 320, 6.9], megabytes: 6.1 },
  { name: 'DSCF3390.jpg', at: '2024-10-19T18:26:09', scene: bosphorus, seed: 26, by: FUJI, place: [41.0256, 28.9744], exposure: [5.6, 1 / 640, 160, 41], megabytes: 16.8, favorite: true },
  { name: 'DSCF2954.jpg', at: '2024-08-11T07:15:27', scene: terraces, seed: 38, by: FUJI, place: [-8.4333, 115.2793], exposure: [7.1, 1 / 250, 200, 25], megabytes: 20.3 },
  { name: 'DSCF3611.jpg', at: '2024-03-22T17:52:48', scene: dunes, seed: 19, by: FUJI, place: [29.5765, 35.4199], exposure: [9, 1 / 500, 160, 55], megabytes: 15.7 },
];

/** A made-up hash: right length and alphabet, always the same for the same name. */
export function demoHash(name: string): string {
  let text = '';
  for (let part = 0; part < 8; part++) {
    let hash = 0x811c9dc5 ^ (part * 0x9e3779b1);
    for (const char of name) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
    text += (hash >>> 0).toString(16).padStart(8, '0');
  }
  return text;
}

const THUMB = 640;

function draw(shot: Shot, width: number, height: number, kind: 'thumb' | 'original'): string {
  // Scenes are drawn at about 1200 units; the browser scales them to the photo's size.
  const w = shot.portrait ? 900 : 1200;
  const h = Math.round((w * height) / width);
  const { dx = 0, dy = 0, zoom = 1, blur, light = 0 } = shot.shake ?? {};
  const scale = kind === 'original' ? 1 : THUMB / Math.max(width, height);
  const picture = shot.scene(rng(shot.seed), w, h);
  const moved = `<g transform='translate(${n(w / 2 + dx)} ${n(h / 2 + dy)}) scale(${zoom}) translate(${-w / 2} ${n(-h / 2)})' ${blur ? "filter='url(#blur)'" : ''}>${picture}</g>`;
  return (
    `<svg xmlns='http://www.w3.org/2000/svg' width='${Math.round(width * scale)}' height='${Math.round(height * scale)}' viewBox='0 0 ${w} ${h}' preserveAspectRatio='xMidYMid slice'>` +
    (blur ? `<filter id='blur' x='0' y='0' width='1' height='1'><feGaussianBlur stdDeviation='${blur[0]} ${blur[1]}' edgeMode='duplicate'/></filter>` : '') +
    moved +
    (light === 0 ? '' : `<rect width='${w}' height='${h}' fill='${light > 0 ? '#fff' : '#000'}' opacity='${(Math.abs(light) * 0.45).toFixed(2)}'/>`) +
    vignette(w, h) +
    '</svg>'
  );
}

export function demoPhotos(): DemoPhoto[] {
  return SHOTS.map((shot): DemoPhoto => {
    const long = shot.by.pixels;
    const short = Math.round(long / shot.by.shape);
    const [width, height] = shot.portrait ? [short, long] : [long, short];
    const takenAt = new Date(shot.at);
    const [aperture, exposureSeconds, iso, focalLength] = shot.exposure ?? [null, null, null, null];
    const month = `${takenAt.getFullYear()}/${String(takenAt.getMonth() + 1).padStart(2, '0')}`;
    return {
      group: shot.group,
      svg: (kind) => draw(shot, width, height, kind),
      item: {
        sha256: demoHash(shot.name),
        relativePath: `${month}/${shot.name}`,
        fileName: shot.name,
        takenAt: takenAt.getTime(),
        size: Math.round(shot.megabytes * 1024 * 1024),
        kind: 'photo',
        latitude: shot.place?.[0] ?? null,
        longitude: shot.place?.[1] ?? null,
        camera: shot.by.camera,
        width,
        height,
        lens: shot.by.lens,
        aperture,
        exposureSeconds,
        iso,
        focalLength,
        decision: shot.keep || shot.favorite ? 'keep' : null,
        favorite: shot.favorite ?? false,
      },
    };
  });
}
