/** Small toolkit for drawing landscapes as SVG text. Everything is seeded: the same photo every time. */

export type Rng = () => number;
export type Point = [number, number];

export function rng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Coordinates with one decimal: enough detail, half the text. */
export const n = (value: number) => String(Math.round(value * 10) / 10);
export const between = (r: Rng, min: number, max: number) => min + r() * (max - min);
export const times = <T>(amount: number, make: (i: number) => T): T[] => Array.from({ length: amount }, (_, i) => make(i));

export const path = (points: Point[]) => `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}`;
export const polygon = (points: Point[], attributes: string) => `<path d='${path(points)}Z' ${attributes}/>`;
export const rect = (x: number, y: number, w: number, h: number, fill: string, more = '') =>
  `<rect x='${n(x)}' y='${n(y)}' width='${n(w)}' height='${n(h)}' fill='${fill}' ${more}/>`;
export const circle = (x: number, y: number, radius: number, fill: string, more = '') =>
  `<circle cx='${n(x)}' cy='${n(y)}' r='${n(radius)}' fill='${fill}' ${more}/>`;
export const ellipse = (x: number, y: number, rx: number, ry: number, fill: string, more = '') =>
  `<ellipse cx='${n(x)}' cy='${n(y)}' rx='${n(rx)}' ry='${n(ry)}' fill='${fill}' ${more}/>`;

/** `[offset, colour, opacity]` */
export type Stop = [number, string, number?];
const stops = (list: Stop[]) =>
  list.map(([at, colour, alpha = 1]) => `<stop offset='${at}' stop-color='${colour}' stop-opacity='${alpha}'/>`).join('');

/** Top to bottom unless told otherwise. */
export const linear = (id: string, list: Stop[], direction = `x1='0' y1='0' x2='0' y2='1'`) =>
  `<linearGradient id='${id}' ${direction}>${stops(list)}</linearGradient>`;
export const radial = (id: string, list: Stop[], more = '') => `<radialGradient id='${id}' ${more}>${stops(list)}</radialGradient>`;

/** A mountain skyline: repeatedly breaks lines in half and moves the middle, like real relief. */
export function ridge(r: Rng, width: number, base: number, height: number, roughness = 0.55, steps = 7): Point[] {
  let ys = [between(r, 0.1, 0.6), between(r, 0.5, 1), between(r, 0.1, 0.7), between(r, 0.4, 1), between(r, 0.1, 0.6)];
  let spread = 0.45;
  for (let i = 0; i < steps - 2; i++) {
    const next: number[] = [];
    for (let j = 0; j < ys.length - 1; j++) {
      const [a, b] = [ys[j]!, ys[j + 1]!];
      next.push(a, (a + b) / 2 + (r() - 0.5) * spread);
    }
    next.push(ys.at(-1)!);
    ys = next;
    spread *= roughness;
  }
  return ys.map((y, i) => [(i / (ys.length - 1)) * (width + 40) - 20, base - y * height]);
}

export const ground = (line: Point[], bottom: number, fill: string, more = '') =>
  polygon([...line, [line.at(-1)![0], bottom], [line[0]![0], bottom]], `fill='${fill}' ${more}`);

/** Peaks of a skyline: points clearly above their surroundings. */
export function peaks(line: Point[], reach: number): number[] {
  return line.flatMap(([, y], i) => {
    for (let j = Math.max(0, i - reach); j <= Math.min(line.length - 1, i + reach); j++) if (line[j]![1] < y) return [];
    return i > 0 && i < line.length - 1 ? [i] : [];
  });
}

/** The sunlit side of every peak, falling along a jagged spine. */
export function sunlit(r: Rng, line: Point[], depth: number, fill: string, side: 1 | -1, reach = 5): string {
  return peaks(line, 3)
    .map((top) => {
      const slope: Point[] = [];
      for (let i = top; i >= 0 && i < line.length && Math.abs(i - top) <= reach * 2; i += side) {
        slope.push(line[i]!);
      }
      const [x, y] = line[top]!;
      const fall = depth * between(r, 0.6, 1.1);
      const end = slope.at(-1)!;
      const spine: Point[] = times(9, (i) => {
        const t = 1 - i / 9;
        return [x - side * fall * 0.18 * t + (r() - 0.5) * 16 * t + (end[0] - x) * 0.32 * t, y + fall * t];
      });
      const foot: Point[] = times(4, (i) => {
        const t = (i + 1) / 5;
        return [end[0] + (spine[0]![0] - end[0]) * t, end[1] + (spine[0]![1] - end[1]) * t + (r() - 0.5) * 14];
      });
      return polygon([...slope, ...foot, ...spine], `fill='${fill}'`);
    })
    .join('');
}

/** Snow on the peaks, with a ragged lower edge. */
export function snow(r: Rng, line: Point[], depth: number, fill: string, reach = 4): string {
  return peaks(line, 4)
    .map((top) => {
      const from = Math.max(0, top - reach);
      const cap = line.slice(from, Math.min(line.length, top + reach + 1));
      const [first, last] = [cap[0]!, cap.at(-1)!];
      const edge: Point[] = times(9, (i) => {
        const t = 1 - (i + 1) / 10;
        const middle = 1 - Math.abs(t - 0.5) * 2;
        return [
          first[0] + (last[0] - first[0]) * t,
          first[1] + (last[1] - first[1]) * t + depth * middle * (i % 2 ? 1 : 0.35) + r() * 6,
        ];
      });
      return polygon([...cap, ...edge], `fill='${fill}'`);
    })
    .join('');
}

/** A row of conifers as one shape. */
export function conifers(r: Rng, width: number, baseline: (x: number) => number, size: number, gap: number, fill: string): string {
  let d = '';
  for (let x = -size; x < width + size; x += gap * between(r, 0.5, 1.5)) {
    const h = size * between(r, 0.55, 1.15);
    const w = h * 0.2;
    const y = baseline(x) + size * 0.12;
    const tiers = 6;
    const right: Point[] = [];
    const left: Point[] = [];
    for (let i = 0; i < tiers; i++) {
      const at = y - h + (h * (i + 1)) / tiers;
      const out = (w * (i + 1)) / tiers;
      right.push([x + out, at + r() * 2], [x + out * 0.55, at - h * 0.02]);
      left.unshift([x - out * 0.55, at - h * 0.02], [x - out, at + r() * 2]);
    }
    d += `${path([[x, y - h], ...right, [x, y], ...left])}Z`;
  }
  return `<path d='${d}' fill='${fill}'/>`;
}

/** Soft clouds made of overlapping fading ellipses. Needs `cloudStops` in the definitions. */
export const cloudStops = (id: string, colour: string, alpha = 0.55) =>
  radial(id, [
    [0, colour, alpha],
    [0.45, colour, alpha * 0.55],
    [1, colour, 0],
  ]);
export function cloud(r: Rng, id: string, x: number, y: number, width: number, height: number, puffs = 14): string {
  return times(puffs, () => {
    const t = r() - 0.5;
    const w = width * between(r, 0.16, 0.34) * (1.2 - Math.abs(t));
    return ellipse(x + t * width, y + (r() - 0.6) * height * 0.5, w, height * between(r, 0.25, 0.55), `url(#${id})`);
  }).join('');
}

/** Light on moving water: short bright dashes, denser and longer towards the viewer. */
export function glints(r: Rng, x: number, top: number, width: number, height: number, amount: number, colour: string, alpha = 0.5): string {
  return times(amount, () => {
    const t = r() ** 1.3;
    const w = between(r, 6, 34) * (0.4 + t * 1.8);
    const px = x + (r() - 0.5) * width * (0.35 + t * 0.65);
    return rect(px - w / 2, top + t * height, w, 0.8 + t * 2.2, colour, `rx='1' opacity='${(alpha * between(r, 0.3, 1)).toFixed(2)}'`);
  }).join('');
}

export const stars = (r: Rng, width: number, height: number, amount: number) =>
  times(amount, () =>
    circle(r() * width, r() ** 1.4 * height, between(r, 0.4, 1.7), '#fff', `opacity='${between(r, 0.25, 0.95).toFixed(2)}'`),
  ).join('');

/** Mirrors a drawing in water whose surface is at `level`. */
export const reflection = (content: string, level: number, alpha: number, squash = 1) =>
  `<g transform='translate(0 ${n(level * (1 + squash))}) scale(1 ${-squash})' opacity='${alpha}'>${content}</g>`;

/** Darker corners, as a real lens gives. */
export const vignette = (width: number, height: number, strength = 0.38) =>
  `<radialGradient id='vignette' cx='.5' cy='.48' r='.75'><stop offset='.55' stop-opacity='0'/><stop offset='1' stop-opacity='${strength}'/></radialGradient>` +
  rect(0, 0, width, height, 'url(#vignette)');
