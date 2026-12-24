import {
  between,
  circle,
  cloud,
  cloudStops,
  conifers,
  ellipse,
  glints,
  ground,
  linear,
  n,
  path,
  polygon,
  radial,
  rect,
  reflection,
  ridge,
  snow,
  stars,
  sunlit,
  times,
  type Point,
  type Rng,
  type Stop,
} from './draw';

/** Draws the inside of a `width` × `height` picture. */
export type Scene = (r: Rng, width: number, height: number) => string;

interface LakeLight {
  sky: Stop[];
  sun?: { x: number; y: number; colour: string; size: number };
  far: string;
  rock: [string, string];
  lit: string;
  snow: string;
  trees: string;
  water: [string, string];
  glint: string;
  stars?: boolean;
}

export const LAKE_DAWN: LakeLight = {
  sky: [
    [0, '#3d5a8c'],
    [0.4, '#c98fa0'],
    [0.68, '#f7b98a'],
    [1, '#ffe3b8'],
  ],
  sun: { x: 0.24, y: 0.42, colour: '#fff0cf', size: 0.42 },
  far: '#b98f9f',
  rock: ['#6a5a74', '#3d3b57'],
  lit: '#ffb27a',
  snow: '#ffe6d6',
  trees: '#1b2436',
  water: ['#c99a94', '#26324f'],
  glint: '#ffe2bd',
};
export const LAKE_DAY: LakeLight = {
  sky: [
    [0, '#2f74b8'],
    [0.6, '#8fc1e3'],
    [1, '#dfeef5'],
  ],
  far: '#9db9cf',
  rock: ['#8a93a0', '#59636f'],
  lit: '#d8d3c8',
  snow: '#ffffff',
  trees: '#173528',
  water: ['#5fb3b8', '#0f5a68'],
  glint: '#e9fbff',
};
export const LAKE_NIGHT: LakeLight = {
  sky: [
    [0, '#0a1230'],
    [0.6, '#233a6b'],
    [1, '#6d7fa6'],
  ],
  far: '#3c4f7a',
  rock: ['#2b385c', '#141d38'],
  lit: '#6f86b8',
  snow: '#b9c8e8',
  trees: '#070c1a',
  water: ['#3c5080', '#080f24'],
  glint: '#b9c9f0',
  stars: true,
};

/** With the same seed, the same mountains in any light: only the hour changes. */
export const lake =
  (light: LakeLight): Scene =>
  (r, w, h) => {
    const level = h * 0.63;
    const far = ridge(r, w, level - h * 0.05, h * 0.3);
    const main = ridge(r, w, level, h * 0.5, 0.6, 8);
    const near = ridge(r, w, level + h * 0.01, h * 0.12, 0.5, 6);
    const { sun } = light;
    const land =
      ground(far, level, 'url(#far)') +
      ground(main, level, 'url(#rock)') +
      sunlit(r, main, h * 0.24, light.lit, light.sun ? -1 : 1, 7) +
      snow(r, main, h * 0.055, light.snow, 7) +
      rect(0, level - h * 0.2, w, h * 0.2, 'url(#haze)') +
      ground(near, level, light.trees, `opacity='.85'`) +
      conifers(r, w, (x) => level - 6 - 12 * Math.sin(x / 160) - 8 * Math.sin(x / 47), h * 0.095, 9, light.trees);
    return (
      linear('sky', light.sky) +
      linear('far', [
        [0, light.far, 0.95],
        [1, light.far, 0.4],
      ]) +
      linear('rock', [
        [0, light.rock[0]],
        [1, light.rock[1]],
      ]) +
      linear('haze', [
        [0, light.far, 0],
        [1, light.far, 0.55],
      ]) +
      linear('water', [
        [0, light.water[0]],
        [1, light.water[1]],
      ]) +
      cloudStops('cloud', light.stars ? '#8fa3cf' : '#fff6ee', light.stars ? 0.16 : 0.5) +
      (sun
        ? radial('sun', [
            [0, sun.colour, 0.95],
            [0.12, sun.colour, 0.7],
            [1, sun.colour, 0],
          ])
        : '') +
      rect(0, 0, w, level + 2, 'url(#sky)') +
      (light.stars ? stars(r, w, level * 0.8, 190) : '') +
      cloud(r, 'cloud', w * 0.7, h * 0.15, w * 0.6, h * 0.11) +
      cloud(r, 'cloud', w * 0.22, h * 0.25, w * 0.4, h * 0.07) +
      (sun ? circle(w * sun.x, h * sun.y, w * sun.size, 'url(#sun)') : '') +
      land +
      rect(0, level, w, h - level, 'url(#water)') +
      reflection(land, level, 0.5, 0.75) +
      (sun ? glints(r, w * sun.x, level + 4, w * 0.5, h - level, 150, light.glint, 0.6) : '') +
      glints(r, w * 0.5, level + 6, w * 1.2, h - level, 130, light.glint, 0.28) +
      shore(r, w, h, light.trees)
    );
  };

function shore(r: Rng, w: number, h: number, colour: string): string {
  const stones = times(26, () => {
    const x = r() * w;
    const size = between(r, 10, 44);
    return ellipse(x, h - r() * 26 + 8, size, size * 0.42, colour, `opacity='${between(r, 0.75, 1).toFixed(2)}'`);
  });
  const grass = times(90, () => {
    const x = r() ** 2 * w * 0.45;
    const tall = between(r, 30, 110);
    return `M${n(x)} ${n(h + 4)}q${n(between(r, -8, 8))} ${n(-tall * 0.6)} ${n(between(r, -26, 30))} ${n(-tall)}`;
  });
  return stones.join('') + `<path d='${grass.join('')}' stroke='${colour}' stroke-width='2.2' fill='none'/>`;
}

export const forest: Scene = (r, w, h) => {
  const layers = times(6, (layer) => {
    const depth = layer / 5;
    const tone = ['#c3cfc6', '#9fb3a7', '#7a9486', '#547063', '#2f483e', '#14241f'][layer]!;
    const amount = 22 - layer * 3;
    const trunks = times(amount, (i) => {
      const x = ((i + r()) / amount) * w;
      const thick = 5 + depth * between(r, 18, 46);
      const lean = (r() - 0.5) * 24;
      const foot = h * (0.62 + depth * 0.34);
      const branches = times(5 + layer * 2, () => {
        const y = foot * between(r, 0.05, 0.75);
        const out = between(r, 24, 70 + depth * 90) * (r() < 0.5 ? -1 : 1);
        return `M${n(x + lean * (1 - y / foot))} ${n(y)}q${n(out * 0.5)} ${n(-6)} ${n(out)} ${n(between(r, 8, 34))}`;
      });
      return (
        polygon(
          [
            [x + lean - thick * 0.32, -10],
            [x + lean + thick * 0.32, -10],
            [x + thick * 0.55, foot],
            [x + thick, foot + 14],
            [x - thick * 0.9, foot + 14],
            [x - thick * 0.5, foot],
          ],
          `fill='${tone}'`,
        ) + `<path d='${branches.join('')}' stroke='${tone}' stroke-width='${n(1.4 + depth * 4)}' fill='none' stroke-linecap='round'/>`
      );
    }).join('');
    const floor = ridge(r, w, h * (0.68 + depth * 0.32), h * 0.05, 0.5, 6);
    return trunks + ground(floor, h + 10, tone) + rect(0, 0, w, h, 'url(#mist)', `opacity='${(0.42 - depth * 0.36).toFixed(2)}'`);
  }).join('');
  const rays = times(7, (i) => {
    const x = w * (0.35 + i * 0.09);
    const spread = between(r, 30, 80);
    return polygon(
      [
        [x, -20],
        [x + spread * 0.5, -20],
        [x - w * 0.34 + spread * 2, h],
        [x - w * 0.34 - spread, h],
      ],
      `fill='url(#ray)' opacity='${between(r, 0.25, 0.6).toFixed(2)}'`,
    );
  }).join('');
  const ferns = times(60, () => {
    const x = r() * w;
    const y = h - r() * h * 0.05;
    const tall = between(r, 26, 90);
    return times(5, (i) => `M${n(x)} ${n(y + 20)}q${n((i - 2) * 8)} ${n(-tall * 0.8)} ${n((i - 2) * tall * 0.4)} ${n(-tall * (1 - Math.abs(i - 2) * 0.22))}`).join('');
  });
  return (
    linear('sky', [
      [0, '#f4efd9'],
      [0.6, '#d3dcd0'],
      [1, '#93a99c'],
    ]) +
    linear('mist', [
      [0, '#f6f1dc', 0.6],
      [1, '#dfe8df', 1],
    ]) +
    linear('ray', [
      [0, '#fff8dc', 0.6],
      [1, '#fff8dc', 0],
    ]) +
    rect(0, 0, w, h, 'url(#sky)') +
    layers +
    rays +
    `<path d='${ferns.join('')}' stroke='#3f6a45' stroke-width='3' fill='none' stroke-linecap='round'/>`
  );
};

/** Clusters of blossom: hundreds of small petals around a few centres. */
function blossom(r: Rng, x: number, y: number, radius: number, amount: number, colours: string[]): string {
  return times(amount, () => {
    const angle = r() * Math.PI * 2;
    const away = Math.sqrt(r()) * radius;
    return circle(
      x + Math.cos(angle) * away,
      y + Math.sin(angle) * away * 0.72,
      between(r, 2.4, 7.5),
      colours[Math.floor(r() * colours.length)]!,
      `opacity='${between(r, 0.65, 1).toFixed(2)}'`,
    );
  }).join('');
}

const SAKURA = ['#ffd9e4', '#ffc2d4', '#f7a8c0', '#ffeef3', '#ee8fae'];

export const pagoda: Scene = (r, w, h) => {
  const hills = [
    ground(ridge(r, w, h * 0.62, h * 0.2), h, '#a9b7cf'),
    ground(ridge(r, w, h * 0.7, h * 0.17), h, '#8195b3'),
    ground(ridge(r, w, h * 0.78, h * 0.13), h, '#58708f'),
  ].join('');
  const x = w * 0.57;
  const floor = h * 0.86;
  const tiers = times(5, (i) => {
    const y = floor - 34 - i * h * 0.112;
    const half = w * (0.115 - i * 0.012);
    const body = half * 0.62;
    const tall = h * 0.066;
    const eave = 15;
    const roof =
      `<path d='M${n(x - half)} ${n(y - tall + 6)}Q${n(x - half * 0.62)} ${n(y - tall - 6)} ${n(x - body * 0.72)} ${n(y - tall - h * 0.045)}` +
      `H${n(x + body * 0.72)}Q${n(x + half * 0.62)} ${n(y - tall - 6)} ${n(x + half)} ${n(y - tall + 6)}` +
      `Q${n(x)} ${n(y - tall + eave)} ${n(x - half)} ${n(y - tall + 6)}Z' fill='url(#roof)'/>`;
    const beams = times(9, (j) => rect(x - body + (j / 8) * (body * 2 - 5), y - tall, 5, tall, '#8f2f22'));
    const lit = times(4, (j) => rect(x - body + body * (0.16 + j * 0.46), y - tall * 0.72, body * 0.26, tall * 0.42, '#ffd58a', `opacity='.85'`));
    return (
      rect(x - body, y - tall, body * 2, tall, '#5a2019') +
      lit.join('') +
      beams.join('') +
      rect(x - body - 8, y - 7, body * 2 + 16, 7, '#b4452f') +
      rect(x - half * 0.9, y - tall + 3, half * 1.8, 5, '#c9573a') +
      roof
    );
  });
  const top = floor - 34 - 5 * h * 0.112 + h * 0.01;
  const spire =
    rect(x - 2.5, top - h * 0.12, 5, h * 0.13, '#caa15a') +
    times(7, (i) => ellipse(x, top - h * 0.02 - i * 10, 11 - i, 3, '#e0b96c')).join('');
  const petals = times(70, () =>
    ellipse(r() * w, r() * h, between(r, 2, 4.5), between(r, 1.2, 2.4), SAKURA[Math.floor(r() * 3)]!, `opacity='.85'`),
  ).join('');
  const branch = (from: Point, to: Point, thick: number) =>
    `<path d='M${n(from[0])} ${n(from[1])}Q${n((from[0] + to[0]) / 2 + 30)} ${n((from[1] + to[1]) / 2 - 46)} ${n(to[0])} ${n(to[1])}' stroke='#3a2430' stroke-width='${thick}' fill='none' stroke-linecap='round'/>`;
  const crowns = times(17, (i) =>
    blossom(r, (i / 16) * w + between(r, -20, 20), h * 0.9 + between(r, -26, 26), between(r, 56, 104), 95, SAKURA),
  ).join('');
  return (
    linear('sky', [
      [0, '#6f9fd8'],
      [0.55, '#c9d6ec'],
      [0.85, '#fbe3e0'],
    ]) +
    linear('roof', [
      [0, '#5f6b7a'],
      [1, '#2b323d'],
    ]) +
    cloudStops('cloud', '#ffffff', 0.6) +
    rect(0, 0, w, h, 'url(#sky)') +
    cloud(r, 'cloud', w * 0.25, h * 0.2, w * 0.5, h * 0.1) +
    cloud(r, 'cloud', w * 0.85, h * 0.36, w * 0.4, h * 0.07) +
    hills +
    rect(x - w * 0.1, floor - 34, w * 0.2, 60, '#8b8478') +
    tiers.join('') +
    spire +
    crowns +
    branch([-10, h * 0.1], [w * 0.4, h * 0.17], 11) +
    branch([w * 0.16, h * 0.08], [w * 0.3, h * 0.31], 6) +
    branch([-10, h * 0.24], [w * 0.2, h * 0.4], 7) +
    times(12, (i) => blossom(r, w * (0.02 + i * 0.034), h * (0.1 + (i % 4) * 0.075), between(r, 26, 52), 46, SAKURA)).join('') +
    petals
  );
};

export const torii: Scene = (r, w, h) => {
  const level = h * 0.6;
  const x = w * 0.5;
  const s = h / 800;
  const red = 'url(#red)';
  const gate =
    rect(x - 172 * s, level - 262 * s, 30 * s, 268 * s, red) +
    rect(x + 142 * s, level - 262 * s, 30 * s, 268 * s, red) +
    rect(x - 214 * s, level - 196 * s, 428 * s, 24 * s, red) +
    rect(x - 16 * s, level - 246 * s, 32 * s, 52 * s, '#7d1f14') +
    rect(x - 11 * s, level - 241 * s, 22 * s, 42 * s, '#d9b25c') +
    `<path d='M${n(x - 262 * s)} ${n(level - 306 * s)}Q${n(x)} ${n(level - 262 * s)} ${n(x + 262 * s)} ${n(level - 306 * s)}L${n(x + 246 * s)} ${n(level - 262 * s)}Q${n(x)} ${n(level - 232 * s)} ${n(x - 246 * s)} ${n(level - 262 * s)}Z' fill='${red}'/>` +
    `<path d='M${n(x - 270 * s)} ${n(level - 318 * s)}Q${n(x)} ${n(level - 274 * s)} ${n(x + 270 * s)} ${n(level - 318 * s)}L${n(x + 264 * s)} ${n(level - 300 * s)}Q${n(x)} ${n(level - 256 * s)} ${n(x - 264 * s)} ${n(level - 300 * s)}Z' fill='#2a2030'/>` +
    [-157, 157]
      .map(
        (dx) =>
          rect(x + (dx - 46) * s, level - 96 * s, 14 * s, 102 * s, '#a5301d') +
          rect(x + (dx + 32) * s, level - 96 * s, 14 * s, 102 * s, '#8c2616') +
          rect(x + (dx - 54) * s, level - 82 * s, 108 * s, 9 * s, '#8c2616'),
      )
      .join('');
  const hills =
    ground(ridge(r, w, level, h * 0.17), level, '#7a5f8c', `opacity='.7'`) +
    ground(ridge(r, w, level + 2, h * 0.09), level, '#4a3d68');
  return (
    linear('sky', [
      [0, '#2a3a78'],
      [0.35, '#8d5b95'],
      [0.58, '#ee8a6b'],
      [0.75, '#ffd08a'],
    ]) +
    linear('sea', [
      [0, '#f2a37a'],
      [0.35, '#8b5f93'],
      [1, '#1d2752'],
    ]) +
    linear('red', [
      [0, '#e8583a'],
      [1, '#a92c1a'],
    ]) +
    radial('sun', [
      [0, '#fff3c9'],
      [0.1, '#ffdf9a', 0.85],
      [1, '#ffb070', 0],
    ]) +
    cloudStops('cloud', '#ffc9a8', 0.42) +
    rect(0, 0, w, level + 2, 'url(#sky)') +
    cloud(r, 'cloud', w * 0.3, h * 0.2, w * 0.7, h * 0.08, 18) +
    cloud(r, 'cloud', w * 0.8, h * 0.32, w * 0.5, h * 0.06) +
    circle(w * 0.41, level - h * 0.06, h * 0.42, 'url(#sun)') +
    circle(w * 0.41, level - h * 0.06, h * 0.032, '#fffbe8') +
    hills +
    rect(0, level, w, h - level, 'url(#sea)') +
    reflection(hills, level, 0.45, 0.6) +
    glints(r, w * 0.41, level + 3, w * 0.34, h - level, 240, '#ffe9bf', 0.85) +
    reflection(gate, level, 0.6, 0.95) +
    glints(r, w * 0.5, level + 8, w * 1.3, h - level, 190, '#ffc7a0', 0.32) +
    glints(r, w * 0.5, level + 40, w * 1.2, h - level, 90, '#1a2350', 0.5) +
    gate
  );
};

export const fuji: Scene = (r, w, h) => {
  const level = h * 0.72;
  const peak: Point = [w * 0.54, h * 0.2];
  const slope = (side: 1 | -1): Point[] =>
    times(26, (i) => {
      const t = i / 25;
      return [
        peak[0] + side * (26 + t * w * 0.52 + (r() - 0.5) * 5),
        peak[1] + (level - peak[1]) * (1 - (1 - t) ** 1.75) + (r() - 0.5) * 4,
      ];
    });
  const left = slope(-1);
  const right = slope(1);
  const cone = [...[...left].reverse(), [peak[0], peak[1] + 5] as Point, ...right];
  const snowline = times(27, (i): Point => {
    const t = i / 26;
    const y = peak[1] + h * 0.17 + (i % 2 ? h * between(r, 0.03, 0.11) : -h * between(r, 0, 0.04));
    return [right[9]![0] + (left[9]![0] - right[9]![0]) * t, y];
  });
  const mountain =
    polygon(cone, `fill='url(#cone)'`) +
    polygon([...left.slice(0, 10).reverse(), [peak[0], peak[1] + 5], ...right.slice(0, 10), ...snowline], `fill='url(#snow)'`) +
    times(16, (i) => {
      const x = peak[0] + (i - 7.5) * 26;
      const y = peak[1] + 26 + Math.abs(i - 7.5) * 11;
      return `<path d='M${n(x)} ${n(y)}q${n((i - 7.5) * 4)} 46 ${n((i - 7.5) * 11)} ${n(between(r, 74, 128))}' stroke='#8fa6cc' stroke-width='${n(between(r, 1.5, 4))}' fill='none' opacity='.5'/>`;
    }).join('');
  const shoreline = ground(ridge(r, w, level + 3, h * 0.05, 0.5, 7), level + 2, '#40566e');
  const flower = (x: number, y: number, size: number) => {
    const turn = r() * 72;
    return (
      `<g transform='translate(${n(x)} ${n(y)}) rotate(${n(turn)}) scale(${size.toFixed(2)})'>` +
      times(5, (i) => `<path d='M0 0C-9 -8 -8 -20 -2 -21L0 -18L2 -21C8 -20 9 -8 0 0Z' transform='rotate(${i * 72})' fill='${SAKURA[i % 4]}'/>`).join('') +
      `<circle r='3.4' fill='#d9577f'/></g>`
    );
  };
  const twig = (x: number, y: number, length: number, angle: number, thick: number, depth: number): string => {
    const [ex, ey] = [x + Math.cos(angle) * length, y + Math.sin(angle) * length];
    const own = `<path d='M${n(x)} ${n(y)}Q${n((x + ex) / 2)} ${n((y + ey) / 2 - 12)} ${n(ex)} ${n(ey)}' stroke='#3b2833' stroke-width='${n(thick)}' fill='none' stroke-linecap='round'/>`;
    const blooms = times(depth === 0 ? 9 : 4, () => {
      const t = r();
      return flower(x + (ex - x) * t + (r() - 0.5) * 46, y + (ey - y) * t + (r() - 0.5) * 42, between(r, 0.75, 1.35));
    });
    if (depth === 0) return own + blooms.join('');
    return own + twig(ex, ey, length * 0.72, angle + 0.34, thick * 0.6, depth - 1) + twig(ex, ey, length * 0.66, angle - 0.36, thick * 0.6, depth - 1) + blooms.join('');
  };
  return (
    linear('sky', [
      [0, '#3c7fc4'],
      [0.6, '#a9d0ec'],
      [1, '#f6e4e6'],
    ]) +
    linear('cone', [
      [0, '#6f86b0'],
      [1, '#3f567d'],
    ]) +
    linear('snow', [
      [0, '#ffffff'],
      [1, '#d5e1f3'],
    ]) +
    linear('sea', [
      [0, '#a9c8e2'],
      [1, '#2f5f8f'],
    ]) +
    cloudStops('cloud', '#ffffff', 0.72) +
    rect(0, 0, w, level + 2, 'url(#sky)') +
    mountain +
    cloud(r, 'cloud', w * 0.5, h * 0.56, w * 1.1, h * 0.09, 30) +
    shoreline +
    rect(0, level, w, h - level, 'url(#sea)') +
    reflection(mountain + shoreline, level, 0.42, 0.55) +
    glints(r, w * 0.5, level + 4, w * 1.2, h - level, 160, '#ffffff', 0.35) +
    twig(-20, h * 0.06, w * 0.22, 0.22, 17, 2) +
    twig(-20, h * 0.34, w * 0.13, 0.05, 10, 1) +
    twig(w * 1.02, h * 0.03, w * 0.13, 2.7, 11, 1)
  );
};

export const santorini: Scene = (r, w, h) => {
  const sea = h * 0.4;
  const house = (x: number, y: number, bw: number, bh: number, dome: boolean) => {
    const side = bw * 0.26;
    const front = rect(x, y - bh, bw, bh, 'url(#wall)');
    const shade = polygon(
      [
        [x + bw, y - bh],
        [x + bw + side, y - bh + side * 0.38],
        [x + bw + side, y],
        [x + bw, y],
      ],
      `fill='#b4c3dc'`,
    );
    const windows = times(bw > 100 ? 2 : 1, (i) => {
      const wx = x + bw * (bw > 100 ? 0.2 + i * 0.42 : 0.34);
      return rect(wx, y - bh * 0.68, 19, 27, '#2c67a8', `rx='9'`) + rect(wx + 8.5, y - bh * 0.68, 2, 27, '#dfeaf7');
    }).join('');
    const door = `<path d='M${n(x + bw * 0.66)} ${n(y)}v-34a11 11 0 0 1 22 0v34Z' fill='#1f528f'/>`;
    const roof = dome
      ? `<path d='M${n(x + bw * 0.12)} ${n(y - bh)}a${n(bw * 0.38)} ${n(bw * 0.4)} 0 0 1 ${n(bw * 0.76)} 0Z' fill='url(#dome)'/>` +
        rect(x + bw * 0.08, y - bh - 6, bw * 0.84, 8, '#f7fbff') +
        rect(x + bw * 0.5 - 1.5, y - bh - bw * 0.4 - 24, 3, 25, '#f7fbff') +
        rect(x + bw * 0.5 - 8, y - bh - bw * 0.4 - 18, 16, 3, '#f7fbff')
      : rect(x - 3, y - bh - 7, bw + 6, 9, '#ffffff') + rect(x + bw, y - bh - 3, side, 6, '#c9d5e8');
    return shade + front + roof + windows + (bh > 70 ? door : '');
  };
  const rows = times(5, (row) => {
    const amount = 9 - row;
    const y = h * (0.56 + row * 0.115);
    const scale = 0.62 + row * 0.17;
    return times(amount, (i) => {
      const x = w * (0.36 - row * 0.1) + (i / amount) * w * (0.86 + row * 0.08) + between(r, -16, 16);
      return house(x, y + between(r, -14, 14), between(r, 84, 146) * scale, between(r, 62, 112) * scale, (i * 3 + row) % 5 === 1);
    }).join('');
  }).join('');
  const cliff: Point[] = [
    [w * 0.2, h],
    [w * 0.3, h * 0.72],
    [w * 0.36, h * 0.56],
    [w * 0.52, h * 0.47],
    [w * 0.7, h * 0.43],
    [w * 1.02, h * 0.38],
    [w * 1.02, h],
  ];
  const vines = times(5, (i) => blossom(r, w * (0.5 + i * 0.13), h * (0.98 - (i % 2) * 0.05), 64, 120, ['#d6277c', '#e8559b', '#b81767', '#f08cba', '#2f6b3a'])).join('');
  return (
    linear('sky', [
      [0, '#2467b4'],
      [1, '#a8d2ef'],
    ]) +
    linear('sea', [
      [0, '#3f8fcb'],
      [1, '#0d3f7e'],
    ]) +
    linear('wall', [
      [0, '#ffffff'],
      [1, '#e8eef8'],
    ]) +
    radial('dome', [
      [0, '#6fb0ee'],
      [0.6, '#2d73c4'],
      [1, '#174a92'],
    ], `cx='.34' cy='.3' r='.85'`) +
    cloudStops('cloud', '#ffffff', 0.5) +
    rect(0, 0, w, sea + 2, 'url(#sky)') +
    cloud(r, 'cloud', w * 0.3, h * 0.13, w * 0.6, h * 0.07) +
    ground(ridge(r, w * 0.62, sea + 1, h * 0.1, 0.5, 6), sea + 1, '#7f93b8') +
    rect(0, sea, w, h - sea, 'url(#sea)') +
    glints(r, w * 0.2, sea + 4, w * 0.8, h - sea, 230, '#e6f6ff', 0.5) +
    `<path d='M${n(w * 0.11)} ${n(h * 0.6)}h46l-9 13h-30Z' fill='#fff'/><path d='M${n(w * 0.11 + 22)} ${n(h * 0.6 - 4)}v-50l24 48Z' fill='#fff'/>` +
    polygon(cliff, `fill='#8a6a58'`) +
    polygon(cliff.map(([x, y]): Point => [x + 26, y + 20]), `fill='#b9a08c'`) +
    rows +
    vines
  );
};

interface CityLight {
  sky: Stop[];
  glow: string;
  tower: boolean;
  buildings: [string, string, string];
  windows: string[];
}
export const TOKYO: CityLight = {
  sky: [
    [0, '#0b1033'],
    [0.6, '#3a2a68'],
    [1, '#c0567a'],
  ],
  glow: '#ff8fa0',
  tower: true,
  buildings: ['#39305f', '#231f47', '#12122c'],
  windows: ['#ffd98a', '#ffe9b8', '#9fd4ff', '#ff9ab0', '#fff6dc'],
};

export const cityNight =
  (light: CityLight): Scene =>
  (r, w, h) => {
    const level = h * 0.74;
    const layer = (index: number) => {
      const colour = light.buildings[index]!;
      const shapes: string[] = [];
      for (let x = -20; x < w; ) {
        const bw = between(r, 44, 104) * (0.75 + index * 0.25);
        const bh = h * between(r, 0.14, 0.44) * (1.12 - index * 0.2);
        shapes.push(rect(x, level - bh, bw, bh, colour));
        if (r() < 0.35) shapes.push(rect(x + bw * 0.46, level - bh - 34, 3, 36, colour), circle(x + bw * 0.46 + 1.5, level - bh - 35, 2.6, '#ff5a5a'));
        const [cw, ch] = [7 + index * 2, 9 + index * 2.5];
        const share = between(r, 0.25, 0.7);
        const tint = light.windows[Math.floor(r() * light.windows.length)]!;
        const cells: Record<string, string> = {};
        for (let wy = level - bh + 9; wy < level - ch; wy += ch + 6) {
          for (let wx = x + 6; wx < x + bw - cw - 3; wx += cw + 5) {
            if (r() > share) continue;
            const colourOf = r() < 0.75 ? tint : light.windows[Math.floor(r() * light.windows.length)]!;
            cells[colourOf] = `${cells[colourOf] ?? ''}M${n(wx)} ${n(wy)}h${n(cw)}v${n(ch)}h${n(-cw)}Z`;
          }
        }
        for (const [fill, d] of Object.entries(cells)) shapes.push(`<path d='${d}' fill='${fill}' opacity='${(0.45 + index * 0.22).toFixed(2)}'/>`);
        x += bw + between(r, -6, 10);
      }
      return shapes.join('');
    };
    const tx = w * 0.64;
    const top = h * 0.12;
    const curve = (y: number) => 5 + ((y - top) / (level - top)) ** 2.4 * w * 0.085;
    const lattice = times(24, (i) => {
      const [y0, y1] = [top + 40 + (i / 24) * (level - top - 40), top + 40 + ((i + 1) / 24) * (level - top - 40)];
      const [a, b] = [curve(y0), curve(y1)];
      return `M${n(tx - a)} ${n(y0)}L${n(tx + b)} ${n(y1)}M${n(tx + a)} ${n(y0)}L${n(tx - b)} ${n(y1)}M${n(tx - b)} ${n(y1)}H${n(tx + b)}`;
    });
    const legs = [-1, 1].map((side) => path(times(30, (i): Point => {
      const y = top + 40 + (i / 29) * (level - top - 40);
      return [tx + side * curve(y), y];
    })));
    const tower = light.tower
      ? circle(tx, h * 0.45, h * 0.36, 'url(#warm)') +
        `<path d='${lattice.join('')}' stroke='#ff8a3c' stroke-width='2.4' fill='none'/><path d='${legs.join('')}' stroke='#ffb066' stroke-width='6' fill='none'/>` +
        rect(tx - 2, top - 40, 4, 84, '#fff1dc') +
        rect(tx - curve(h * 0.36) - 9, h * 0.36, curve(h * 0.36) * 2 + 18, 15, '#fff4e0') +
        rect(tx - curve(h * 0.56) - 11, h * 0.56, curve(h * 0.56) * 2 + 22, 20, '#fff4e0')
      : '';
    const city = layer(0) + tower + layer(1) + layer(2);
    const streaks = times(170, () => {
      const x = r() * w;
      return rect(x, level + r() ** 2 * (h - level) * 0.5, between(r, 2, 7), between(r, 26, 130), light.windows[Math.floor(r() * light.windows.length)]!, `opacity='${between(r, 0.08, 0.34).toFixed(2)}' rx='3'`);
    }).join('');
    return (
      linear('sky', light.sky) +
      linear('sea', [
        [0, '#2a2350'],
        [1, '#080a1e'],
      ]) +
      radial('warm', [
        [0, '#ffb070', 0.5],
        [1, '#ffb070', 0],
      ]) +
      radial('glow', [
        [0, light.glow, 0.55],
        [1, light.glow, 0],
      ]) +
      cloudStops('cloud', '#d78bb0', 0.25) +
      rect(0, 0, w, h, 'url(#sky)') +
      stars(r, w, h * 0.34, 70) +
      cloud(r, 'cloud', w * 0.3, h * 0.26, w * 0.8, h * 0.1, 18) +
      ellipse(w * 0.5, level, w * 0.7, h * 0.34, 'url(#glow)') +
      city +
      rect(0, level, w, h - level, 'url(#sea)') +
      reflection(city, level, 0.4, 0.62) +
      streaks +
      glints(r, w * 0.5, level + 4, w * 1.2, h - level, 210, '#0a0c22', 0.75) +
      rect(0, level - 3, w, 7, '#0a0b1c')
    );
  };

export const aurora: Scene = (r, w, h) => {
  const curtain = (base: number, swing: number, phase: number, colour: string, tall: number, alpha: number) =>
    times(150, (i) => {
      const t = i / 149;
      const x = t * w * 1.1 - w * 0.05 + Math.sin(t * 9 + phase) * 30;
      const y = base + Math.sin(t * 5 + phase) * swing + Math.sin(t * 13 + phase * 2) * swing * 0.3;
      const reach = tall * (0.55 + 0.45 * Math.sin(t * 17 + phase) ** 2) * between(r, 0.8, 1.1);
      return rect(x, y - reach, w / 88, reach, `url(#${colour})`, `opacity='${(alpha * (0.45 + 0.55 * Math.sin(t * 7 + phase) ** 2)).toFixed(2)}'`);
    }).join('');
  const far = ridge(r, w, h * 0.79, h * 0.24, 0.58, 8);
  const near = ridge(r, w, h * 0.86, h * 0.1, 0.5, 6);
  const [cx, cy] = [w * 0.7, h * 0.86];
  const cabin =
    circle(cx + 40, cy - 20, 170, 'url(#lamp)') +
    rect(cx, cy - 46, 96, 52, '#5a1f1a') +
    times(6, (i) => rect(cx, cy - 40 + i * 8, 96, 1.5, '#3b1210')).join('') +
    rect(cx + 15, cy - 34, 22, 21, '#ffd787') +
    rect(cx + 25, cy - 34, 2, 21, '#5a1f1a') +
    rect(cx + 57, cy - 36, 21, 42, '#ffe3a6') +
    polygon(
      [
        [cx - 13, cy - 42],
        [cx + 48, cy - 88],
        [cx + 109, cy - 42],
        [cx + 97, cy - 40],
        [cx + 48, cy - 76],
        [cx - 1, cy - 40],
      ],
      `fill='#e9f2ff'`,
    ) +
    polygon(
      [
        [cx, cy - 44],
        [cx + 48, cy - 78],
        [cx + 96, cy - 44],
      ],
      `fill='#481814'`,
    ) +
    rect(cx + 70, cy - 90, 10, 26, '#2d1512');
  return (
    linear('sky', [
      [0, '#050a1f'],
      [0.6, '#0b2440'],
      [1, '#1d4a5c'],
    ]) +
    linear('green', [
      [0, '#7b4dff', 0],
      [0.35, '#4be0a0', 0.2],
      [0.85, '#5effa8', 0.9],
      [1, '#d8ffe6', 0.1],
    ]) +
    linear('violet', [
      [0, '#c05cff', 0],
      [0.6, '#8f6bff', 0.55],
      [1, '#4be0c0', 0.2],
    ]) +
    linear('slope', [
      [0, '#dbe9fa'],
      [0.4, '#7d9cc4'],
      [1, '#2b4668'],
    ]) +
    linear('field', [
      [0, '#a9c9dd'],
      [1, '#35557a'],
    ]) +
    radial('lamp', [
      [0, '#ffc46b', 0.6],
      [1, '#ffc46b', 0],
    ]) +
    rect(0, 0, w, h, 'url(#sky)') +
    stars(r, w, h * 0.75, 320) +
    curtain(h * 0.44, h * 0.09, 0.4, 'violet', h * 0.42, 0.55) +
    curtain(h * 0.5, h * 0.1, 1.5, 'green', h * 0.36, 0.75) +
    curtain(h * 0.62, h * 0.07, 3.1, 'green', h * 0.24, 0.5) +
    ground(far, h, 'url(#slope)') +
    sunlit(r, far, h * 0.14, '#9ff0cf', 1, 6) +
    ground(near, h, 'url(#field)') +
    conifers(r, w * 0.42, (x) => h * 0.88 - 9 * Math.sin(x / 90), h * 0.13, 24, '#0c1d2c') +
    cabin +
    conifers(r, w * 0.16, () => h * 0.97, h * 0.3, 46, '#071320') +
    times(40, () => ellipse(r() * w, h * between(r, 0.89, 1), between(r, 30, 130), between(r, 2, 6), '#dff4f5', `opacity='.16'`)).join('')
  );
};

export const canal: Scene = (r, w, h) => {
  const level = h * 0.7;
  const bricks = ['#7a3b2e', '#93513b', '#5b3a35', '#a8674a', '#3f3a40', '#8a6b52', '#6d2f2a'];
  const houses: string[] = [];
  let x = -14;
  for (let i = 0; x < w; i++) {
    const bw = between(r, 96, 132);
    const bh = h * between(r, 0.4, 0.5);
    const top = level - bh;
    const colour = bricks[i % bricks.length]!;
    const mid = x + bw / 2;
    const kind = i % 3;
    const gable: Point[] =
      kind === 0
        ? times(6, (s): Point[] => [
            [x + s * bw * 0.075, top - s * 13],
            [x + (s + 1) * bw * 0.075, top - s * 13],
          ]).flat()
        : [];
    const crown =
      kind === 0
        ? polygon([...gable, ...[...gable].reverse().map(([gx, gy]): Point => [2 * mid - gx, gy])], `fill='${colour}'`)
        : kind === 1
          ? `<path d='M${n(x)} ${n(top + 1)}q${n(bw * 0.2)} -6 ${n(bw * 0.22)} -46q${n(bw * 0.28)} -40 ${n(bw * 0.56)} 0q${n(bw * 0.02)} 40 ${n(bw * 0.22)} 46Z' fill='${colour}'/><path d='M${n(x + bw * 0.22)} ${n(top - 45)}q${n(bw * 0.28)} -40 ${n(bw * 0.56)} 0' stroke='#efe6d6' stroke-width='6' fill='none'/>`
          : rect(x - 2, top - 9, bw + 4, 12, '#efe6d6');
    const floors = 4;
    const windows = times(floors, (f) => {
      const wy = top + 16 + f * (bh / (floors + 0.25));
      const tall = (bh / floors) * (0.6 - f * 0.015);
      return times(3, (c) => {
        const ww = bw * 0.2;
        const wx = x + bw * (0.105 + c * 0.295);
        const lit = r() < 0.42;
        return (
          rect(wx - 3, wy - 3, ww + 6, tall + 6, '#efe6d6') +
          rect(wx, wy, ww, tall, lit ? '#ffd48a' : '#2b3a4a') +
          rect(wx + ww / 2 - 1, wy, 2, tall, '#efe6d6') +
          rect(wx, wy + tall * 0.42, ww, 2, '#efe6d6')
        );
      }).join('');
    }).join('');
    houses.push(rect(x, top, bw + 0.5, bh, colour) + rect(x + bw - 7, top, 7, bh, '#000', `opacity='.18'`) + crown + windows + rect(mid - 9, level - 38, 18, 38, '#1f3b33') + circle(mid, top - 20, 6, '#2a2020'));
    x += bw + 1;
  }
  const street = houses.join('') + rect(0, level - 8, w, 12, '#54504e');
  const twigs = (tx: number, ty: number, length: number, angle: number, depth: number): string => {
    const [ex, ey] = [tx + Math.cos(angle) * length, ty + Math.sin(angle) * length];
    const own = `<path d='M${n(tx)} ${n(ty)}L${n(ex)} ${n(ey)}' stroke='#1d1a1c' stroke-width='${n(0.8 + depth * 1.9)}' stroke-linecap='round'/>`;
    if (depth === 0) return own + (r() < 0.8 ? circle(ex, ey, between(r, 2, 5), r() < 0.5 ? '#e0902f' : '#c4602a', `opacity='.9'`) : '');
    return own + times(3, () => twigs(ex, ey, length * between(r, 0.62, 0.82), angle + between(r, -0.65, 0.65), depth - 1)).join('');
  };
  const boat = `<path d='M${n(w * 0.52)} ${n(level + 60)}h${n(w * 0.24)}q-8 40 -40 42h${n(-w * 0.17)}q-30 -4 -34 -42Z' fill='#16303f'/>` + rect(w * 0.56, level + 36, w * 0.13, 26, '#e9dfcb') + times(5, (i) => rect(w * 0.567 + i * w * 0.025, level + 41, w * 0.017, 14, '#ffd48a')).join('');
  return (
    linear('sky', [
      [0, '#46618c'],
      [0.6, '#b9a5b4'],
      [1, '#f3c9a0'],
    ]) +
    linear('sea', [
      [0, '#6d5f66'],
      [1, '#161d2b'],
    ]) +
    cloudStops('cloud', '#ffe3cf', 0.5) +
    rect(0, 0, w, h, 'url(#sky)') +
    cloud(r, 'cloud', w * 0.4, h * 0.1, w * 0.9, h * 0.12, 22) +
    street +
    rect(0, level, w, h - level, 'url(#sea)') +
    reflection(street, level, 0.5, 0.7) +
    glints(r, w * 0.5, level + 6, w * 1.2, h - level, 210, '#ffdcae', 0.3) +
    glints(r, w * 0.5, level + 6, w * 1.2, h - level, 170, '#10151f', 0.5) +
    boat +
    twigs(w * 0.1, h + 10, h * 0.27, -1.45, 5) +
    twigs(w * 0.97, h + 10, h * 0.24, -1.72, 5)
  );
};

export const arches: Scene = (r, w, h) => {
  const horizon = h * 0.56;
  const x = w * 0.5;
  const rows = times(9, (i) => {
    const scale = 0.12 * 1.36 ** i;
    const half = w * 0.3 * scale;
    const spring = horizon - h * 0.24 * scale;
    const floor = horizon + h * 0.5 * scale;
    const thick = half * 0.36;
    const dark = (8 - i) / 8;
    const tone = (a: string, b: string) => (dark > 0.5 ? a : b);
    const bay = (cx: number) => {
      const wedges = times(19, (j) => {
        const [a0, a1] = [Math.PI + (j / 19) * Math.PI, Math.PI + ((j + 1) / 19) * Math.PI];
        const at = (angle: number, radius: number): Point => [cx + Math.cos(angle) * radius, spring + Math.sin(angle) * radius];
        return polygon([at(a0, half), at(a1, half), at(a1, half + thick), at(a0, half + thick)], `fill='${j % 2 ? tone('#e2b98a', '#f0d3a8') : tone('#a8432c', '#bb4a2f')}'`);
      }).join('');
      const column = (px: number) =>
        rect(px - thick * 0.32, spring, thick * 0.64, floor - spring, 'url(#stone)') +
        rect(px - thick * 0.62, spring - thick * 0.1, thick * 1.24, thick * 0.42, '#d9c3a0') +
        rect(px - thick * 0.5, floor - thick * 0.3, thick, thick * 0.3, '#8c6f58');
      return wedges + column(cx - half - thick / 2) + column(cx + half + thick / 2);
    };
    const step = 2 * half + thick;
    const bays = times(5, (b) => bay(x + (b - 2) * step)).join('');
    return bays + rect(0, 0, w, h, '#1c0d08', `opacity='${(0.05 + dark * 0.05).toFixed(2)}'`);
  }).join('');
  const tiles = times(13, (i) => {
    const y = horizon + 10 + (i / 12) ** 2.2 * (h - horizon);
    return rect(0, y, w, 1 + i * 0.3, '#3a1f12', `opacity='.5'`);
  }).join('');
  const seams = times(25, (i) => `M${n(x + (i - 12) * 7)} ${n(horizon)}L${n(x + (i - 12) * 190)} ${n(h)}`).join('');
  return (
    linear('wall', [
      [0, '#2a130b'],
      [0.55, '#8a4a28'],
      [1, '#3d2114'],
    ]) +
    linear('floor', [
      [0, '#e9a860'],
      [0.35, '#96552f'],
      [1, '#3b1e12'],
    ]) +
    linear('stone', [
      [0, '#6f5a50'],
      [0.35, '#c9b39c'],
      [1, '#54413a'],
    ], `x1='0' y1='0' x2='1' y2='0'`) +
    radial('light', [
      [0, '#ffe7b0', 0.95],
      [0.3, '#ffbf6e', 0.5],
      [1, '#ffbf6e', 0],
    ]) +
    rect(0, 0, w, h, 'url(#wall)') +
    rect(0, horizon, w, h - horizon, 'url(#floor)') +
    `<path d='${seams}' stroke='#3a1f12' stroke-width='1.6' opacity='.4'/>` +
    tiles +
    ellipse(x, horizon, w * 0.28, h * 0.3, 'url(#light)') +
    rows +
    ellipse(x, h * 0.93, w * 0.3, h * 0.13, 'url(#light)', `opacity='.35'`) +
    ellipse(x, horizon, w * 0.12, h * 0.17, 'url(#light)') +
    times(5, (i) => circle(x + (r() - 0.5) * w * 0.5, h * between(r, 0.2, 0.4), 50 + i * 8, 'url(#light)', `opacity='.3'`)).join('')
  );
};

/** A white ribbed building by the water, shaped like an eye. */
export const ribs: Scene = (r, w, h) => {
  const level = h * 0.62;
  const [rx, ry] = [w * 0.43, h * 0.4];
  const x = w * 0.5;
  const outline = (t: number, k: number): Point => [x + Math.cos(Math.PI - t * Math.PI) * rx * k, level - Math.sin(t * Math.PI) * ry * k];
  const shell = polygon([...times(60, (i) => outline(i / 59, 1)), ...times(60, (i) => outline(1 - i / 59, 0.9))], `fill='url(#shell)'`);
  const ribbing = times(46, (i) => {
    const t = 0.03 + (i / 45) * 0.94;
    const [ox, oy] = outline(t, 0.98);
    const foot = x + (ox - x) * 0.9;
    const lit = 0.55 + 0.45 * Math.sin(t * Math.PI);
    return `<path d='M${n(ox)} ${n(oy)}Q${n(foot + (x - foot) * 0.1)} ${n((oy + level) / 2)} ${n(foot + (x - foot) * 0.2)} ${n(level)}' stroke='${i % 2 ? '#ffffff' : '#c3d3e6'}' stroke-width='${n(4 + lit * 4)}' fill='none'/>`;
  }).join('');
  const ball =
    circle(x, level, h * 0.21, 'url(#ball)') +
    times(9, (i) => `<ellipse cx='${n(x)}' cy='${n(level)}' rx='${n((h * 0.21 * (i + 0.5)) / 9)}' ry='${n(h * 0.21)}' stroke='#9fb4cd' stroke-width='1.2' fill='none' opacity='.6'/>`).join('');
  const building =
    `<clipPath id='above'>${rect(0, 0, w, level, '#fff')}</clipPath><g clip-path='url(#above)'>` +
    polygon(times(60, (i) => outline(i / 59, 0.94)), `fill='#1b3a5c' opacity='.55'`) +
    ball +
    ribbing +
    shell +
    '</g>' +
    rect(0, level - 7, w, 8, '#f3f7fb');
  return (
    linear('sky', [
      [0, '#0f4c97'],
      [0.8, '#6fb0de'],
      [1, '#c5e2f2'],
    ]) +
    linear('sea', [
      [0, '#8ccbe2'],
      [1, '#0d5a86'],
    ]) +
    linear('shell', [
      [0, '#ffffff'],
      [1, '#b9cbe0'],
    ]) +
    radial('ball', [
      [0, '#ffffff'],
      [0.6, '#cbd9e8'],
      [1, '#6f8bab'],
    ], `cx='.38' cy='.24' r='.8'`) +
    cloudStops('cloud', '#ffffff', 0.42) +
    rect(0, 0, w, level + 2, 'url(#sky)') +
    cloud(r, 'cloud', w * 0.82, h * 0.16, w * 0.5, h * 0.09) +
    building +
    rect(0, level, w, h - level, 'url(#sea)') +
    reflection(building.replace(/above/g, 'below'), level, 0.62, 0.85) +
    glints(r, w * 0.5, level + 4, w * 1.2, h - level, 230, '#ffffff', 0.4) +
    glints(r, w * 0.5, level + 10, w * 1.2, h - level, 90, '#0a4468', 0.35)
  );
};

/** Looking down a spiral staircase. */
export const staircase: Scene = (r, w, h) => {
  const [cx, cy] = [w * 0.52, h * 0.5];
  const reach = Math.hypot(w, h) * 0.62;
  const perTurn = 30;
  const turns = 4;
  const radius = (step: number) => reach * 0.74 ** (step / perTurn);
  const at = (step: number, k: number): Point => {
    const angle = (step / perTurn) * Math.PI * 2 - 0.9;
    return [cx + Math.cos(angle) * radius(step) * k, cy + Math.sin(angle) * radius(step) * k];
  };
  const inner = 0.79;
  const steps: string[] = [];
  for (let i = 0; i < perTurn * (turns + 3); i++) {
    const deep = i / (perTurn * (turns + 3));
    const angle = (i / perTurn) * Math.PI * 2 - 0.9;
    const light = 0.5 + 0.5 * Math.cos(angle + 0.8);
    const level = Math.round(92 - deep * 30 - light * 34);
    const warm = `hsl(${Math.round(32 - deep * 8)} ${Math.round(30 + light * 26)}% ${level}%)`;
    const riser = `hsl(28 34% ${Math.max(10, level - 32)}%)`;
    steps.push(
      polygon([at(i, 1.05), at(i + 1.08, 1.05), at(i + 1.08, inner), at(i, inner)], `fill='${warm}'`),
      polygon([at(i, 1.05), at(i + 0.17, 1.05), at(i + 0.17, inner), at(i, inner)], `fill='${riser}'`),
    );
  }
  const rail = (k: number) => path(times(perTurn * (turns + 3) * 2, (i) => at(i / 2, k)));
  const posts = times(perTurn * (turns + 1) * 2, (i) => {
    const [a, b] = [at(i / 2, inner), at(i / 2, inner - 0.075)];
    return `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`;
  }).join('');
  const well = radius(perTurn * (turns + 2)) * 1.2;
  return (
    radial('bg', [
      [0, '#fff3da'],
      [1, '#5b3d2b'],
    ]) +
    radial('light', [
      [0, '#fffaf0', 1],
      [0.35, '#ffe9bd', 0.8],
      [1, '#ffe9bd', 0],
    ]) +
    radial('shade', [
      [0, '#20110a', 0],
      [1, '#20110a', 0.5],
    ]) +
    rect(0, 0, w, h, 'url(#bg)') +
    steps.join('') +
    `<path d='${rail(inner)}' stroke='#3b2116' stroke-width='9' fill='none'/>` +
    `<path d='${posts}' stroke='#1f1410' stroke-width='2.4'/>` +
    `<path d='${rail(inner - 0.075)}' stroke='#8c4a25' stroke-width='11' fill='none' stroke-linecap='round'/>` +
    `<path d='${rail(inner - 0.068)}' stroke='#e9a56a' stroke-width='2.5' fill='none' opacity='.8'/>` +
    circle(cx, cy, well * (1.4 + r() * 0.1), 'url(#light)') +
    rect(0, 0, w, h, 'url(#shade)')
  );
};

export const terraces: Scene = (r, w, h) => {
  const greens = ['#8fbf8a', '#7fb35f', '#67a23f', '#4f8f36', '#8cbc45', '#3f7c33', '#5f9c33', '#2f6a2c', '#4b8a2e', '#245a28'];
  const wave = (level: number, i: number, shift = 0): Point[] =>
    times(41, (j) => {
      const x = (j / 40) * w;
      return [x, level + shift + Math.sin(x / (120 + i * 26) + i * 1.7) * (9 + i * 4.5) + Math.sin(x / (61 + i * 9) + i) * (3 + i * 1.5) - (x / w - 0.5) * (i % 2 ? 26 : -34)];
    });
  const steps = times(10, (i) => {
    const level = h * (0.42 + 0.052 * i ** 1.12);
    const deep = 5 + i * 2.6;
    const blades = times(70 + i * 16, () => {
      const j = Math.floor(r() * 40);
      const [x, y] = wave(level, i)[j]!;
      const px = x + r() * (w / 40);
      return `M${n(px)} ${n(y + deep + 5)}l${n(between(r, -3, 3))} ${n(-(3 + i * 1.5) * between(r, 0.6, 1.5))}`;
    }).join('');
    return (
      ground(wave(level, i), h + 10, greens[i]!) +
      polygon([...wave(level, i, deep * 0.4), ...wave(level, i, deep * 1.7).reverse()], `fill='url(#pool)' opacity='${(0.85 - i * 0.035).toFixed(2)}'`) +
      polygon([...wave(level, i, deep * 1.7), ...wave(level, i, deep * 2.5).reverse()], `fill='#2b4a1f' opacity='.55'`) +
      `<path d='${blades}' stroke='#b9da6a' stroke-width='${n(0.8 + i * 0.15)}' fill='none' opacity='.8'/>`
    );
  });
  const palm = (x: number, y: number, tall: number) => {
    const [tx, ty] = [x + tall * 0.12, y - tall];
    const fronds = times(11, (i) => {
      const angle = -Math.PI * (0.02 + (i / 10) * 0.96);
      const out = tall * between(r, 0.34, 0.46);
      const [ex, ey] = [tx + Math.cos(angle) * out, ty + Math.sin(angle) * out * 0.5 + out * 0.34];
      const [mx, my] = [tx + Math.cos(angle) * out * 0.55, ty + Math.sin(angle) * out * 0.75];
      return `<path d='M${n(tx)} ${n(ty)}Q${n(mx)} ${n(my)} ${n(ex)} ${n(ey)}Q${n(mx)} ${n(my + out * 0.2)} ${n(tx)} ${n(ty)}Z' fill='${i % 2 ? '#1d4a26' : '#2c6330'}'/>`;
    });
    return `<path d='M${n(x)} ${n(y)}Q${n(x - tall * 0.05)} ${n(y - tall * 0.5)} ${n(tx)} ${n(ty)}' stroke='#4a3a26' stroke-width='${n(tall * 0.045)}' fill='none'/>${fronds.join('')}`;
  };
  const volcano = polygon(
    [
      [w * 0.12, h * 0.46],
      [w * 0.36, h * 0.25],
      [w * 0.43, h * 0.18],
      [w * 0.475, h * 0.19],
      [w * 0.52, h * 0.24],
      [w * 0.82, h * 0.46],
    ],
    `fill='url(#volcano)'`,
  );
  return (
    linear('sky', [
      [0, '#5c9fc9'],
      [0.35, '#ffe2b4'],
      [0.5, '#fff1d6'],
    ]) +
    linear('volcano', [
      [0, '#6d88a8'],
      [1, '#c4d0cd'],
    ]) +
    linear('pool', [
      [0, '#fdf0d0'],
      [1, '#9cc4c9'],
    ]) +
    cloudStops('cloud', '#fffaf0', 0.72) +
    rect(0, 0, w, h, 'url(#sky)') +
    cloud(r, 'cloud', w * 0.75, h * 0.12, w * 0.6, h * 0.1) +
    volcano +
    ground(ridge(r, w, h * 0.46, h * 0.1), h * 0.5, '#7ea392') +
    cloud(r, 'cloud', w * 0.45, h * 0.42, w * 1.1, h * 0.09, 26) +
    palm(w * 0.2, h * 0.5, h * 0.16) +
    palm(w * 0.26, h * 0.51, h * 0.12) +
    palm(w * 0.69, h * 0.48, h * 0.14) +
    steps.slice(0, 5).join('') +
    palm(w * 0.88, h * 0.68, h * 0.36) +
    palm(w * 0.95, h * 0.7, h * 0.28) +
    steps.slice(5).join('') +
    palm(w * 0.07, h * 0.9, h * 0.5)
  );
};

export const bosphorus: Scene = (r, w, h) => {
  const level = h * 0.66;
  const dark = '#2a1838';
  const mosque = (x: number, s: number, tone: string) => {
    const minaret = (dx: number, tall: number) =>
      rect(x + dx * s - 5 * s, level - tall * s, 10 * s, tall * s, tone) +
      rect(x + dx * s - 9 * s, level - tall * 0.72 * s, 18 * s, 5 * s, tone) +
      polygon(
        [
          [x + dx * s - 6 * s, level - tall * s],
          [x + dx * s, level - (tall + 46) * s],
          [x + dx * s + 6 * s, level - tall * s],
        ],
        `fill='${tone}'`,
      );
    const dome = (dx: number, y: number, size: number) =>
      `<path d='M${n(x + (dx - size) * s)} ${n(level - y * s)}a${n(size * s)} ${n(size * 0.88 * s)} 0 0 1 ${n(size * 2 * s)} 0Z' fill='${tone}'/>` +
      rect(x + dx * s - 1.2, level - (y + size * 0.88 + 15) * s, 2.4, 16 * s, tone);
    return (
      rect(x - 118 * s, level - 74 * s, 236 * s, 76 * s, tone) +
      dome(0, 104, 66) +
      rect(x - 70 * s, level - 106 * s, 140 * s, 36 * s, tone) +
      dome(-74, 74, 36) +
      dome(74, 74, 36) +
      dome(-104, 60, 22) +
      dome(104, 60, 22) +
      minaret(-138, 212) +
      minaret(138, 212) +
      minaret(-92, 170) +
      minaret(92, 170) +
      times(9, (i) => rect(x + (-64 + i * 15) * s, level - 96 * s, 6 * s, 14 * s, '#ffcf8a', `rx='3' opacity='.8'`)).join('')
    );
  };
  const roofs: string[] = [];
  for (let x = -10; x < w; ) {
    const bw = between(r, 18, 44);
    const bh = between(r, 16, 58);
    roofs.push(rect(x, level - bh, bw, bh + 2, dark) + (r() < 0.6 ? rect(x + bw * 0.3, level - bh * 0.7, 4, 6, '#ffcf8a') : ''));
    x += bw;
  }
  const [t1, t2] = [w * 0.62, w * 0.96];
  const deck = level - h * 0.14;
  const topY = level - h * 0.4;
  const cable = (from: number, to: number, y0: number, y1: number, sag: number) => {
    const mid = (from + to) / 2;
    const hangers = times(26, (i) => {
      const t = (i + 0.5) / 26;
      const x = from + (to - from) * t;
      const y = (1 - t) ** 2 * y0 + 2 * t * (1 - t) * sag + t * t * y1;
      return `M${n(x)} ${n(y)}V${n(deck)}`;
    }).join('');
    return `<path d='M${n(from)} ${n(y0)}Q${n(mid)} ${n(sag)} ${n(to)} ${n(y1)}' stroke='#3a2548' stroke-width='4' fill='none'/><path d='${hangers}' stroke='#3a2548' stroke-width='1.2'/>`;
  };
  const bridge =
    cable(t1, t2, topY, topY, deck + h * 0.14) +
    cable(w * 0.44, t1, deck, topY, deck - 6) +
    [t1, t2].map((x) => rect(x - 9, topY - 6, 6, level - topY + 6, '#3a2548') + rect(x + 5, topY - 6, 6, level - topY + 6, '#3a2548') + rect(x - 9, topY + 24, 20, 6, '#3a2548')).join('') +
    rect(w * 0.42, deck, w * 0.6, 7, '#3a2548');
  const gulls = times(13, () => {
    const [x, y, s] = [between(r, 0.1, 0.9) * w, between(r, 0.12, 0.45) * h, between(r, 7, 20)];
    return `<path d='M${n(x - s)} ${n(y - s * 0.3)}Q${n(x - s * 0.4)} ${n(y - s * 0.7)} ${n(x)} ${n(y)}Q${n(x + s * 0.4)} ${n(y - s * 0.7)} ${n(x + s)} ${n(y - s * 0.4)}' stroke='#2a1838' stroke-width='${n(1.4 + s * 0.08)}' fill='none' stroke-linecap='round'/>`;
  }).join('');
  const ferry =
    `<path d='M${n(w * 0.4)} ${n(level + 48)}h190l-20 28h-148Z' fill='#1b1230'/>` +
    rect(w * 0.4 + 26, level + 28, 130, 20, '#efe0d2') +
    rect(w * 0.4 + 44, level + 13, 88, 16, '#efe0d2') +
    rect(w * 0.4 + 84, level - 10, 14, 24, '#d9502f') +
    times(8, (i) => rect(w * 0.4 + 33 + i * 15, level + 33, 8, 8, '#ffcf8a')).join('');
  const shoreline = ground(ridge(r, w, level, h * 0.11), level, '#7a4a72', `opacity='.8'`);
  const skyline = shoreline + bridge + roofs.join('') + mosque(w * 0.25, 1.15 * (h / 800), dark);
  return (
    linear('sky', [
      [0, '#3b2f6e'],
      [0.3, '#a94f7d'],
      [0.52, '#f58a5b'],
      [0.68, '#ffd17a'],
    ]) +
    linear('sea', [
      [0, '#f3a068'],
      [0.4, '#8a4a78'],
      [1, '#241a45'],
    ]) +
    radial('sun', [
      [0, '#fff5d0'],
      [0.13, '#ffe08f', 0.9],
      [1, '#ff9a5a', 0],
    ]) +
    cloudStops('cloud', '#ff9f86', 0.4) +
    rect(0, 0, w, level + 2, 'url(#sky)') +
    cloud(r, 'cloud', w * 0.6, h * 0.14, w * 0.9, h * 0.1, 22) +
    cloud(r, 'cloud', w * 0.25, h * 0.29, w * 0.6, h * 0.06) +
    circle(w * 0.47, level - h * 0.1, h * 0.44, 'url(#sun)') +
    circle(w * 0.47, level - h * 0.1, h * 0.045, '#fffbe6') +
    skyline +
    rect(0, level, w, h - level, 'url(#sea)') +
    reflection(skyline, level, 0.42, 0.55) +
    glints(r, w * 0.47, level + 3, w * 0.4, h - level, 270, '#ffefc0', 0.85) +
    glints(r, w * 0.5, level + 14, w * 1.3, h - level, 170, '#2b1c4c', 0.5) +
    ferry +
    gulls
  );
};

export const dunes: Scene = (r, w, h) => {
  const tower = (x: number, y: number, tw: number, tall: number) => {
    const line: Point[] = times(15, (i) => {
      const t = i / 14;
      const plateau = Math.min(1, Math.min(t, 1 - t) * 6);
      return [x + t * tw, y - tall * plateau * between(r, 0.88, 1)];
    });
    const strata = times(7, (i) => `M${n(x + tw * 0.08)} ${n(y - tall * (0.14 + i * 0.12))}h${n(tw * 0.84)}`).join('');
    const cracks = times(12, () => {
      const cx = x + tw * between(r, 0.14, 0.86);
      return `M${n(cx)} ${n(y - tall * between(r, 0.6, 0.86))}q${n(between(r, -8, 8))} ${n(tall * 0.3)} ${n(between(r, -10, 10))} ${n(tall * 0.55)}`;
    }).join('');
    return (
      ground(line, y + 4, 'url(#rock)') +
      `<path d='${strata}' stroke='#7c3220' stroke-width='3' opacity='.35'/><path d='${cracks}' stroke='#5b2218' stroke-width='3.5' fill='none' opacity='.55'/>`
    );
  };
  const dune = (level: number, tall: number, crest: number, light: string, shade: string, id: number) => {
    const left = (t: number): Point => [crest * w * t, level - tall * (0.5 - 0.5 * Math.cos(Math.PI * t))];
    const right = (t: number): Point => [crest * w + (w * 1.05 - crest * w) * t, level - tall * (0.5 + 0.5 * Math.cos(Math.PI * t))];
    const profile = [...times(24, (i) => left(i / 23)), ...times(24, (i) => right(i / 23))];
    const top = left(1);
    const spine = times(24, (i): Point => {
      const t = i / 23;
      return [top[0] + Math.sin(t * 3.4) * w * 0.09 - t * w * 0.05, top[1] + t * (h + 20 - top[1])];
    });
    const ripples = times(20, (i) => {
      const y = level - tall * 0.5 + i * (14 + id * 7);
      return `M${n(-10)} ${n(y)}q${n(w * 0.1)} ${n(-14 - r() * 10)} ${n(w * 0.2)} 0t${n(w * 0.2)} ${n(-r() * 10)}`;
    }).join('');
    return (
      `<clipPath id='dune${id}'>${polygon([...profile, [w * 1.05, h + 20], [0, h + 20]], '')}</clipPath>` +
      ground(profile, h + 20, light) +
      `<g clip-path='url(#dune${id})'><path d='${ripples}' stroke='${shade}' stroke-width='2' fill='none' opacity='.35'/>` +
      polygon([...spine, [w * 1.05, h + 20], ...times(24, (i) => right(1 - i / 23))], `fill='${shade}'`) +
      '</g>'
    );
  };
  const camel = (x: number, y: number, s: number) =>
    `<g transform='translate(${n(x)} ${n(y)}) scale(${s})' fill='#2c1420'><path d='M-20 -20q4 -12 12 -8q6 -16 15 -1q9 -1 11 9l8 -4l5 -15l10 -2l2 5l-9 3l-5 18l-9 6v3h-36Z'/><path d='M-18 -12l-3 26h3.5l4 -26ZM-8 -11v25h3.5l1 -25ZM8 -11l1 25h3.5l-1 -25ZM17 -12l4 26h3.5l-3 -27Z'/><path d='M-3 -30q0 -13 5 -13q6 0 5 13Z'/><circle cx='2' cy='-46' r='4'/></g>`;
  return (
    linear('sky', [
      [0, '#3f5f9c'],
      [0.35, '#d98f86'],
      [0.6, '#ffd6a0'],
    ]) +
    linear('rock', [
      [0, '#d9744a'],
      [1, '#8c3f2b'],
    ]) +
    linear('haze', [
      [0, '#ffcf9a', 0],
      [1, '#ffcf9a', 0.75],
    ]) +
    radial('sun', [
      [0, '#fff3cf'],
      [0.14, '#ffe0a0', 0.8],
      [1, '#ffb070', 0],
    ]) +
    rect(0, 0, w, h, 'url(#sky)') +
    circle(w * 0.2, h * 0.42, h * 0.5, 'url(#sun)') +
    ground(ridge(r, w, h * 0.55, h * 0.12, 0.6), h * 0.6, '#c58a86', `opacity='.8'`) +
    tower(w * 0.56, h * 0.58, w * 0.2, h * 0.32) +
    tower(w * 0.74, h * 0.58, w * 0.3, h * 0.42) +
    tower(w * -0.05, h * 0.58, w * 0.18, h * 0.2) +
    rect(0, h * 0.4, w, h * 0.2, 'url(#haze)') +
    dune(h * 0.66, h * 0.12, 0.62, '#f0b074', '#a9593f', 0) +
    times(5, (i) => camel(w * (0.2 + i * 0.062), h * (0.632 - i * 0.012), 0.8)).join('') +
    dune(h * 0.86, h * 0.22, 0.4, '#f5bd7c', '#8f4636', 1) +
    dune(h * 1.12, h * 0.26, 0.78, '#e59a5c', '#6d3230', 2)
  );
};
