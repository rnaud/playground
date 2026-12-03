// Pixel bitmaps: the one place art is made. Pure data (works in Node for the sprite-sheet tool), plus a
// toCanvas() for the browser. No anti-aliasing anywhere: every write is one whole pixel of a palette colour.
import { rgb, P } from './palette.js?v=10';

export class Bmp {
  constructor(w, h) { this.w = w; this.h = h; this.d = new Uint8ClampedArray(w * h * 4); }
  set(x, y, hex) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || !hex) return;
    const [r, g, b] = rgb(hex), i = (y * this.w + x) * 4;
    this.d[i] = r; this.d[i + 1] = g; this.d[i + 2] = b; this.d[i + 3] = 255;
  }
  clear(x, y) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[(y * this.w + x) * 4 + 3] = 0; }
  on(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h && this.d[(y * this.w + x) * 4 + 3] > 0; }
  hex(x, y) {
    if (!this.on(x, y)) return null;
    const i = (y * this.w + x) * 4;
    return '#' + ((1 << 24) | (this.d[i] << 16) | (this.d[i + 1] << 8) | this.d[i + 2]).toString(16).slice(1);
  }
  rect(x, y, w, h, hex) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, hex); }
  // stamp another bitmap (opaque pixels only)
  blit(b, ox, oy, flip = false) {
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
      const sx = flip ? b.w - 1 - x : x, i = (y * b.w + sx) * 4;
      if (b.d[i + 3]) {
        const tx = ox + x, ty = oy + y;
        if (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) continue;
        const o = (ty * this.w + tx) * 4;
        this.d[o] = b.d[i]; this.d[o + 1] = b.d[i + 1]; this.d[o + 2] = b.d[i + 2]; this.d[o + 3] = 255;
      }
    }
    return this;
  }
  clone() { const b = new Bmp(this.w, this.h); b.d.set(this.d); return b; }
  flipX() { return new Bmp(this.w, this.h).blit(this, 0, 0, true); }
  // replace colours, e.g. for a hurt flash: map = { '#hex': '#hex' } or a function
  recolor(map) {
    const b = this.clone();
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
      const h = b.hex(x, y); if (!h) continue;
      const n = typeof map === 'function' ? map(h, x, y) : map[h];
      if (n) b.set(x, y, n);
    }
    return b;
  }
  // 1 px outer outline around the silhouette (4-connected), on transparent pixels only
  outline(hex = P.ink) {
    const b = this.clone();
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (this.on(x, y)) continue;
      if (this.on(x - 1, y) || this.on(x + 1, y) || this.on(x, y - 1) || this.on(x, y + 1)) b.set(x, y, hex);
    }
    return b;
  }
  toCanvas() {
    const c = document.createElement('canvas'); c.width = this.w; c.height = this.h;
    c.getContext('2d').putImageData(new ImageData(this.d, this.w, this.h), 0, 0);
    return c;
  }
}

// A sprite from rows of characters. key maps a character to a colour; '.' and ' ' are transparent.
export function grid(rows, key) {
  const h = rows.length, w = Math.max(...rows.map(r => r.length)), b = new Bmp(w, h);
  rows.forEach((r, y) => {
    for (let x = 0; x < r.length; x++) {
      const ch = r[x];
      if (ch === '.' || ch === ' ') continue;
      if (!(ch in key)) throw new Error(`grid: no colour for '${ch}' in row ${y}: ${r}`);
      b.set(x, y, key[ch]);
    }
  });
  return b;
}

// Bresenham line, whole pixels only
export function line(b, x0, y0, x1, y1, hex) {
  x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let e = dx + dy;
  for (;;) {
    b.set(x0, y0, hex);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * e;
    if (e2 >= dy) { e += dy; x0 += sx; }
    if (e2 <= dx) { e += dx; y0 += sy; }
  }
}

// Filled ellipse tested at pixel centres: a clean pixel shape with regular jaggies.
export function ellipse(b, cx, cy, rx, ry, fn) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry, d = nx * nx + ny * ny;
      if (d <= 1) { const c = typeof fn === 'function' ? fn(x, y, nx, ny, d) : fn; if (c) b.set(x, y, c); }
    }
}

// Deterministic randomness: a hash for tile variation and a seeded generator for world building.
export function hash(x, y, s = 0) {
  let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function rng(seed) {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.int = (lo, hi) => lo + Math.floor(f() * (hi - lo + 1));
  f.pick = a => a[Math.floor(f() * a.length)];
  f.chance = p => f() < p;
  return f;
}

// 4x4 Bayer matrix (0..15): ordered dither for darkness falloff and shadows
export const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const bayer = (x, y) => BAYER[(y & 3) * 4 + (x & 3)];

// 3x5 pixel font. Each glyph: 5 rows of 3 bits.
const G = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
  F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
  K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
  P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
  U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
  Z: '111001010100111', 0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
  4: '101101111001001', 5: '111100110001110', 6: '011100111101111', 7: '111001010010010', 8: '111101111101111',
  9: '111101111001110', '.': '000000000000010', ',': '000000000010100', '!': '010010010000010', '?': '110001010000010',
  "'": '010010000000000', '-': '000000111000000', ':': '000010000010000', '/': '001001010100100', '+': '000010111010000',
  '*': '000101010101000', '(': '010100100100010', ')': '010001001001010', '"': '101101000000000', ' ': '000000000000000',
};
const G7 = {
  A: '.###.#...##...#######...##...##...#',
  B: '####.#...##...#####.#...##...#####.',
  C: '.###.#...##....#....#....#...#.###.',
  D: '####.#...##...##...##...##...#####.',
  E: '######....#....####.#....#....#####',
  F: '######....#....####.#....#....#....',
  G: '.###.#...##....#.####...##...#.####',
  H: '#...##...##...#######...##...##...#',
  I: '.###...#....#....#....#....#...###.',
  J: '..###...#....#....#.#..#.#..#..##..',
  K: '#...##..#.#.#..##...#.#..#..#.#...#',
  L: '#....#....#....#....#....#....#####',
  M: '#...###.###.#.##.#.##...##...##...#',
  N: '#...###..##.#.##..###...##...##...#',
  O: '.###.#...##...##...##...##...#.###.',
  P: '####.#...##...#####.#....#....#....',
  Q: '.###.#...##...##...##.#.##..#..##.#',
  R: '####.#...##...#####.#.#..#..#.#...#',
  S: '.#####....#.....###.....#....#####.',
  T: '#####..#....#....#....#....#....#..',
  U: '#...##...##...##...##...##...#.###.',
  V: '#...##...##...##...##...#.#.#...#..',
  W: '#...##...##...##.#.##.#.##.#.#.#.#.',
  X: '#...##...#.#.#...#...#.#.#...##...#',
  Y: '#...##...#.#.#...#....#....#....#..',
  Z: '#####....#...#...#...#...#....#####',
  '0': '.###.#...##..###.#.###..##...#.###.',
  '1': '..#...##....#....#....#....#...###.',
  '2': '.###.#...#....#...#...#...#...#####',
  '3': '#####...#...#.....#.....##...#.###.',
  '4': '...#...##..#.#.#..#.#####...#....#.',
  '5': '######....####.....#....##...#.###.',
  '6': '..##..#...#....####.#...##...#.###.',
  '7': '#####....#...#...#...#....#....#...',
  '8': '.###.#...##...#.###.#...##...#.###.',
  '9': '.###.#...##...#.####....#...#..##..',
  '.': '..........................##...##..',
  ',': '.....................##....#...#...',
  '!': '..#....#....#....#....#.........#..',
  '?': '.###.#...#....#...#...#.........#..',
  "'": '..#....#...#.......................',
  '-': '................###................',
  ':': '......##...##........##...##.......',
  '/': '....#...#....#...#...#....#...#....',
  '+': '.......#....#..#####..#....#.......',
  '(': '...#...#...#....#....#.....#.....#.',
  ')': '.#.....#.....#....#....#...#...#...',
  '"': '.#.#..#.#..........................',
  '*': '..........#...#.#.#...#...#.#.#...#',
  ' ': '...................................',
};
// Text: the chunky 5x7 font (default) or the tiny 3x5 one. Advance 6 / 4 px.
export function textBmp(str, hex, scale = 1, tiny = false) {
  str = str.toUpperCase();
  const gw = tiny ? 3 : 5, gh = tiny ? 5 : 7, adv = gw + 1, b = new Bmp(Math.max(1, str.length * adv - 1) * scale, gh * scale);
  [...str].forEach((ch, i) => {
    const g = tiny ? (G[ch] || G['?']).replace(/1/g, '#') : (G7[ch] || G7['?']);
    for (let k = 0; k < gw * gh; k++) if (g[k] === '#')
      b.rect((i * adv + (k % gw)) * scale, Math.floor(k / gw) * scale, scale, scale, hex);
  });
  return b;
}
export const textWidth = (s, tiny = false) => Math.max(0, s.length * (tiny ? 4 : 6) - 1);
