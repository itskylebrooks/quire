// Sample photos for the seed, drawn as small scenes (SVG, rendered to JPEG). Nothing is
// downloaded. To use real photos instead, put them in scripts/seed-photos/ named after the
// photo (for example `harbour-boats.jpg`); that folder is ignored by git.

type Rand = () => number;

/** The same "random" scene every time, per photo. */
function rand(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (r: Rand, min: number, max: number) => min + r() * (max - min);
const pick = <T>(r: Rand, list: T[]) => list[Math.floor(r() * list.length)]!;

/** Grain and a soft vignette, so a drawing reads a little more like a photo. */
function frame(w: number, h: number, body: string, defs = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs>
  <filter id="grain" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch"/>
    <feColorMatrix type="saturate" values="0"/>
  </filter>
  <filter id="blur"><feGaussianBlur stdDeviation="18"/></filter>
  <filter id="soft"><feGaussianBlur stdDeviation="4"/></filter>
  <radialGradient id="vignette" cx="50%" cy="50%" r="72%">
    <stop offset="55%" stop-color="#000" stop-opacity="0"/>
    <stop offset="100%" stop-color="#000" stop-opacity="0.38"/>
  </radialGradient>
  ${defs}
</defs>
${body}
<rect width="${w}" height="${h}" filter="url(#grain)" opacity="0.07"/>
<rect width="${w}" height="${h}" fill="url(#vignette)"/>
</svg>`;
}

const sky = (id: string, top: string, bottom: string) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>`;

/** A wavy ridge from left to right, filled down to the bottom. */
function ridge(r: Rand, w: number, h: number, base: number, amplitude: number, fill: string) {
  const steps = 8;
  let d = `M0 ${h} L0 ${base}`;
  for (let i = 1; i <= steps; i++) {
    const x = (w * i) / steps;
    const y = base + between(r, -amplitude, amplitude);
    d += ` Q${x - w / steps / 2} ${base + between(r, -amplitude, amplitude)} ${x} ${y}`;
  }
  return `<path d="${d} L${w} ${h} Z" fill="${fill}"/>`;
}

type Scene = (r: Rand, w: number, h: number) => string;

const landscape =
  (top: string, bottom: string, sun: string, hills: string[]): Scene =>
  (r, w, h) => {
    const sx = between(r, w * 0.25, w * 0.75);
    const sy = between(r, h * 0.3, h * 0.48);
    return frame(
      w,
      h,
      `<rect width="${w}" height="${h}" fill="url(#sky)"/>
<circle cx="${sx}" cy="${sy}" r="${h * 0.16}" fill="${sun}" opacity="0.35" filter="url(#blur)"/>
<circle cx="${sx}" cy="${sy}" r="${h * 0.055}" fill="${sun}"/>
${hills.map((fill, i) => ridge(r, w, h, h * (0.55 + i * 0.11), h * 0.05, fill)).join('\n')}`,
      sky('sky', top, bottom),
    );
  };

const harbour: Scene = (r, w, h) => {
  const horizon = h * 0.56;
  const boats = Array.from({ length: 4 }, () => {
    const x = between(r, w * 0.08, w * 0.88);
    const y = horizon + between(r, 10, h * 0.2);
    const s = between(r, 0.6, 1.3);
    return `<g transform="translate(${x} ${y}) scale(${s})">
  <path d="M-70 0 L70 0 L50 26 L-50 26 Z" fill="#2b2a33"/>
  <rect x="-3" y="-120" width="5" height="120" fill="#2b2a33"/>
  <path d="M2 -112 L2 -10 L58 -10 Z" fill="#efe6d8" opacity="0.9"/>
</g>`;
  });
  return frame(
    w,
    h,
    `<rect width="${w}" height="${horizon}" fill="url(#sky)"/>
<rect y="${horizon}" width="${w}" height="${h - horizon}" fill="url(#sea)"/>
<ellipse cx="${w * 0.62}" cy="${horizon + h * 0.2}" rx="${w * 0.05}" ry="${h * 0.2}" fill="#f6c27a" opacity="0.35" filter="url(#blur)"/>
<circle cx="${w * 0.62}" cy="${horizon - h * 0.08}" r="${h * 0.05}" fill="#f7cf8e"/>
${ridge(r, w, horizon + 4, horizon - h * 0.04, h * 0.02, '#6b6f86')}
${boats.join('\n')}`,
    sky('sky', '#f3b886', '#f6dcc0') + sky('sea', '#7d8fae', '#2f3d5c'),
  );
};

const city: Scene = (r, w, h) => {
  const buildings: string[] = [];
  let x = -20;
  while (x < w) {
    const bw = between(r, 80, 190);
    const bh = between(r, h * 0.25, h * 0.7);
    const shade = pick(r, ['#2a2d3e', '#323549', '#25273a', '#3a3b52']);
    buildings.push(`<rect x="${x}" y="${h - bh}" width="${bw}" height="${bh}" fill="${shade}"/>`);
    for (let wy = h - bh + 24; wy < h - 30; wy += 36) {
      for (let wx = x + 14; wx < x + bw - 20; wx += 30) {
        if (r() < 0.32) {
          buildings.push(
            `<rect x="${wx}" y="${wy}" width="14" height="18" fill="${pick(r, ['#ffd27a', '#ffe3a8', '#f7b267'])}" opacity="${between(r, 0.6, 1)}"/>`,
          );
        }
      }
    }
    x += bw + between(r, 0, 14);
  }
  return frame(
    w,
    h,
    `<rect width="${w}" height="${h}" fill="url(#sky)"/>
<circle cx="${w * 0.78}" cy="${h * 0.2}" r="${h * 0.04}" fill="#f4efe1" opacity="0.9"/>
${buildings.join('\n')}`,
    sky('sky', '#1f2a4d', '#c9739a'),
  );
};

const rainyNight: Scene = (r, w, h) => {
  const lights = Array.from(
    { length: 70 },
    () =>
      `<circle cx="${between(r, 0, w)}" cy="${between(r, h * 0.2, h)}" r="${between(r, 12, 60)}" fill="${pick(r, ['#ffb347', '#ff6b5a', '#ffd97a', '#7fd6c8', '#ffffff'])}" opacity="${between(r, 0.25, 0.7)}"/>`,
  );
  const drops = Array.from(
    { length: 90 },
    () =>
      `<ellipse cx="${between(r, 0, w)}" cy="${between(r, 0, h)}" rx="${between(r, 3, 7)}" ry="${between(r, 6, 14)}" fill="#dfe8f5" opacity="${between(r, 0.25, 0.6)}"/>`,
  );
  return frame(
    w,
    h,
    `<rect width="${w}" height="${h}" fill="#151a2b"/>
<g filter="url(#blur)">${lights.join('')}</g>
<g filter="url(#soft)">${drops.join('')}</g>`,
  );
};

const wood = (base: string, line: string) => (r: Rand, w: number, h: number) =>
  `<rect width="${w}" height="${h}" fill="${base}"/>` +
  Array.from({ length: 40 }, () => {
    const y = between(r, 0, h);
    return `<path d="M0 ${y} Q${w / 2} ${y + between(r, -30, 30)} ${w} ${y + between(r, -20, 20)}" stroke="${line}" stroke-width="${between(r, 1, 4)}" fill="none" opacity="0.35"/>`;
  }).join('');

const coffee: Scene = (r, w, h) => {
  const cx = w * between(r, 0.4, 0.6);
  const cy = h * 0.5;
  const s = h * 0.24;
  return frame(
    w,
    h,
    `${wood('#9a6b45', '#6e4a2e')(r, w, h)}
<circle cx="${cx + 18}" cy="${cy + 24}" r="${s * 1.25}" fill="#000" opacity="0.28" filter="url(#blur)"/>
<circle cx="${cx}" cy="${cy}" r="${s * 1.25}" fill="#f4f1ea"/>
<circle cx="${cx}" cy="${cy}" r="${s * 0.82}" fill="#fbfaf6"/>
<rect x="${cx + s * 0.72}" y="${cy - s * 0.14}" width="${s * 0.45}" height="${s * 0.28}" rx="${s * 0.14}" fill="#fbfaf6"/>
<circle cx="${cx}" cy="${cy}" r="${s * 0.68}" fill="#5a3420"/>
<circle cx="${cx - s * 0.1}" cy="${cy - s * 0.08}" r="${s * 0.32}" fill="#c99b6d" opacity="0.8" filter="url(#soft)"/>
<ellipse cx="${w * 0.2}" cy="${h * 0.3}" rx="${h * 0.16}" ry="${h * 0.09}" fill="#d9a35b" transform="rotate(-24 ${w * 0.2} ${h * 0.3})"/>`,
  );
};

const soup: Scene = (r, w, h) => {
  const cx = w / 2;
  const cy = h / 2;
  const s = h * 0.34;
  const herbs = Array.from(
    { length: 26 },
    () =>
      `<ellipse cx="${cx + between(r, -s * 0.5, s * 0.5)}" cy="${cy + between(r, -s * 0.5, s * 0.5)}" rx="9" ry="4" fill="#4f8a3c" transform="rotate(${between(r, 0, 180)} ${cx} ${cy})"/>`,
  );
  return frame(
    w,
    h,
    `${wood('#c8b59a', '#a8957a')(r, w, h)}
<circle cx="${cx + 20}" cy="${cy + 26}" r="${s}" fill="#000" opacity="0.25" filter="url(#blur)"/>
<circle cx="${cx}" cy="${cy}" r="${s}" fill="#2f5d73"/>
<circle cx="${cx}" cy="${cy}" r="${s * 0.8}" fill="#d9692f"/>
<circle cx="${cx - s * 0.2}" cy="${cy - s * 0.2}" r="${s * 0.35}" fill="#f0a35e" opacity="0.6" filter="url(#soft)"/>
${herbs.join('')}
<rect x="${cx + s * 0.9}" y="${cy - 14}" width="${s * 1.1}" height="28" rx="14" fill="#c7c9cc"/>`,
  );
};

const books: Scene = (r, w, h) => {
  const spines: string[] = [];
  for (const shelf of [0.42, 0.88]) {
    let x = w * 0.05;
    while (x < w * 0.95) {
      const bw = between(r, 34, 78);
      const bh = between(r, h * 0.22, h * 0.34);
      const top = h * shelf - bh;
      spines.push(
        `<rect x="${x}" y="${top}" width="${bw}" height="${bh}" fill="${pick(r, ['#8c3b3b', '#2f4f6f', '#d6b45c', '#3d6b4f', '#e6dccb', '#6a4c7a', '#b45f3c', '#1f2933'])}"/>`,
        `<rect x="${x + bw * 0.2}" y="${top + bh * 0.15}" width="${bw * 0.6}" height="${bh * 0.08}" fill="#f5efe2" opacity="0.6"/>`,
      );
      x += bw + 3;
    }
    spines.push(`<rect y="${h * shelf}" width="${w}" height="24" fill="#6b4a2f"/>`);
  }
  return frame(w, h, `<rect width="${w}" height="${h}" fill="#e9e2d4"/>${spines.join('')}`);
};

/** A park path into trees; the body only, so the dog can walk on it too. */
function parkBody(r: Rand, w: number, h: number) {
  const horizon = h * 0.42;
  const trees = Array.from({ length: 22 }, () => {
    const x = between(r, -40, w + 40);
    const s = between(r, 60, 140);
    const fill = pick(r, ['#2f5e3a', '#3d7146', '#264d31', '#4f8550']);
    return `<circle cx="${x}" cy="${horizon - s * 0.4}" r="${s}" fill="${fill}"/>`;
  });
  return `<rect width="${w}" height="${horizon}" fill="url(#sky)"/>
${trees.join('')}
<rect y="${horizon}" width="${w}" height="${h - horizon}" fill="url(#grass)"/>
<path d="M${w * 0.47} ${horizon} L${w * 0.53} ${horizon} L${w * 0.82} ${h} L${w * 0.18} ${h} Z" fill="#cdb98f"/>
<circle cx="${w * 0.5}" cy="${h * 0.12}" r="${h * 0.2}" fill="#fff4cf" opacity="0.4" filter="url(#blur)"/>`;
}

const parkSky = sky('sky', '#a9cbe8', '#e9f1f4') + sky('grass', '#7fae5d', '#4d7f3a');

const park: Scene = (r, w, h) => frame(w, h, parkBody(r, w, h), parkSky);

const market: Scene = (r, w, h) => {
  const stripes = Array.from(
    { length: 14 },
    (_, i) =>
      `<rect x="${(w / 14) * i}" y="0" width="${w / 14}" height="${h * 0.2}" fill="${i % 2 ? '#f4efe6' : '#c8423b'}"/>`,
  );
  const fruit: string[] = [];
  for (let row = 0; row < 2; row++) {
    for (let crate = 0; crate < 4; crate++) {
      const x0 = w * 0.06 + crate * w * 0.23;
      const y0 = h * (0.38 + row * 0.3);
      const color = pick(r, ['#f28c28', '#d93a2b', '#7cb342', '#f4c430', '#8e3b7a']);
      fruit.push(
        `<rect x="${x0}" y="${y0}" width="${w * 0.2}" height="${h * 0.24}" fill="#8b6239"/>`,
      );
      for (let i = 0; i < 18; i++) {
        fruit.push(
          `<circle cx="${x0 + between(r, 24, w * 0.2 - 24)}" cy="${y0 + between(r, 20, h * 0.14)}" r="${between(r, 18, 26)}" fill="${color}"/>`,
        );
      }
    }
  }
  return frame(
    w,
    h,
    `<rect width="${w}" height="${h}" fill="#3b3430"/>${stripes.join('')}${fruit.join('')}`,
  );
};

const oldMap: Scene = (r, w, h) => {
  const streets = Array.from({ length: 26 }, () => {
    const x1 = between(r, 0, w);
    const y1 = between(r, 0, h);
    return `<path d="M${x1} ${y1} L${x1 + between(r, -400, 400)} ${y1 + between(r, -300, 300)}" stroke="#7a6a52" stroke-width="${between(r, 2, 6)}" opacity="0.6"/>`;
  });
  return frame(
    w,
    h,
    `<rect width="${w}" height="${h}" fill="#e8d9b5"/>
<path d="M0 ${h * 0.7} C${w * 0.3} ${h * 0.5} ${w * 0.6} ${h * 0.95} ${w} ${h * 0.6}" stroke="#7fa3b8" stroke-width="44" fill="none"/>
${streets.join('')}
<line x1="${w / 2}" y1="0" x2="${w / 2}" y2="${h}" stroke="#bfae86" stroke-width="3"/>
<line x1="0" y1="${h / 2}" x2="${w}" y2="${h / 2}" stroke="#bfae86" stroke-width="3"/>`,
  );
};

const desk: Scene = (r, w, h) =>
  frame(
    w,
    h,
    `${wood('#b88b5e', '#8f6a45')(r, w, h)}
<rect x="${w * 0.2 + 16}" y="${h * 0.25 + 20}" width="${w * 0.5}" height="${h * 0.48}" rx="18" fill="#000" opacity="0.25" filter="url(#blur)"/>
<rect x="${w * 0.2}" y="${h * 0.25}" width="${w * 0.5}" height="${h * 0.48}" rx="18" fill="#3a3d44"/>
<rect x="${w * 0.23}" y="${h * 0.29}" width="${w * 0.44}" height="${h * 0.32}" rx="6" fill="#dfe7f1"/>
${Array.from({ length: 7 }, (_, i) => `<rect x="${w * 0.26}" y="${h * 0.33 + i * 26}" width="${between(r, w * 0.12, w * 0.34)}" height="10" rx="5" fill="#93a4bd"/>`).join('')}
<circle cx="${w * 0.82}" cy="${h * 0.3}" r="${h * 0.09}" fill="#e9e4da"/>
<circle cx="${w * 0.82}" cy="${h * 0.3}" r="${h * 0.065}" fill="#4e2f1e"/>
${Array.from({ length: 9 }, (_, i) => `<ellipse cx="${w * 0.84}" cy="${h * 0.72}" rx="${h * 0.12}" ry="${h * 0.035}" fill="#4f8a4a" transform="rotate(${i * 40} ${w * 0.84} ${h * 0.72})"/>`).join('')}`,
  );

const dogWalk: Scene = (r, w, h) =>
  frame(
    w,
    h,
    `${parkBody(r, w, h)}
<g transform="translate(${w * 0.55} ${h * 0.78})">
  <ellipse cx="0" cy="40" rx="120" ry="18" fill="#000" opacity="0.2" filter="url(#soft)"/>
  <ellipse cx="0" cy="0" rx="110" ry="52" fill="#c98a4b"/>
  <circle cx="-110" cy="-40" r="44" fill="#c98a4b"/>
  <ellipse cx="-128" cy="-74" rx="16" ry="30" fill="#8a5a2b" transform="rotate(-20 -128 -74)"/>
  <circle cx="-130" cy="-46" r="6" fill="#1d1d1d"/>
  <ellipse cx="-152" cy="-30" rx="12" ry="9" fill="#1d1d1d"/>
  ${[-70, -30, 40, 80].map((x) => `<rect x="${x}" y="30" width="18" height="60" rx="8" fill="#b57a3f"/>`).join('')}
  <path d="M105 -10 Q150 -60 170 -40" stroke="#c98a4b" stroke-width="16" fill="none" stroke-linecap="round"/>
</g>`,
    parkSky,
  );

/** Every sample photo by name: its scene and whether it's taken upright. */
export const SEED_PHOTOS: Record<string, { scene: Scene; portrait?: boolean }> = {
  'sunrise-hills': {
    scene: landscape('#f7a96b', '#fde3c3', '#fff1c9', ['#8a7fa8', '#5f5a85', '#3c3a5e']),
  },
  'evening-hills': {
    scene: landscape('#5b6fa8', '#f2b27c', '#ffe0a3', ['#4a5a7d', '#33405e', '#1f2940']),
  },
  'misty-morning': {
    scene: landscape('#cfd8dc', '#eef2f3', '#ffffff', ['#9aa8a8', '#7d8c8a', '#5d6b69']),
  },
  'harbour-boats': { scene: harbour },
  'harbour-evening': { scene: harbour },
  'rooftops-dusk': { scene: city },
  'night-street': { scene: city, portrait: true },
  'rain-window': { scene: rainyNight, portrait: true },
  'rain-lights': { scene: rainyNight },
  'flat-white': { scene: coffee },
  'second-coffee': { scene: coffee, portrait: true },
  'lentil-soup': { scene: soup },
  'tomato-soup': { scene: soup, portrait: true },
  'book-stack': { scene: books },
  'library-shelf': { scene: books, portrait: true },
  'park-path': { scene: park },
  'park-bench': { scene: park, portrait: true },
  'biscuit-park': { scene: dogWalk },
  'biscuit-grass': { scene: dogWalk, portrait: true },
  'fruit-stall': { scene: market },
  'flea-market': { scene: market, portrait: true },
  'old-map': { scene: oldMap },
  'map-detail': { scene: oldMap, portrait: true },
  'my-desk': { scene: desk },
  // The friends' posts (scripts/seed-friends.ts).
  'sunday-kitchen': { scene: soup },
  'kitchen-table': { scene: coffee, portrait: true },
  'night-walk': { scene: rainyNight, portrait: true },
  'biscuit-sofa': { scene: dogWalk },
  'late-desk': { scene: desk, portrait: true },
  'dinner-for-four': { scene: soup, portrait: true },
  'birthday-books': { scene: books },
};

/** A photo's SVG, sized like a camera's (3:2, or 4:5 when upright). */
export function seedPhotoSvg(name: string): { svg: string; width: number; height: number } {
  const photo = SEED_PHOTOS[name];
  if (!photo) throw new Error(`No seed photo called ${name}`);
  const [width, height] = photo.portrait ? [1200, 1500] : [1800, 1200];
  let seed = 0;
  for (const char of name) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
  return { svg: photo.scene(rand(seed), width, height), width, height };
}
