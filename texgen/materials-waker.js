// Original procedural textures for the Wind Waker study, not extracted game art.
import { MATERIALS, STYLES, hash, worley, fbm, util } from './core.js';
const { fract, sstep, cnt, mod } = util, TAU = Math.PI * 2;
STYLES.ww = { label: 'Wind Waker study (painted colour + toon light)', w: 64, h: 64, format: 'rgba32', lum: 0.62, contrast: 0.3, sat: 1.08, bevel: 0, grain: 0, speckle: 0, hueShift: 5, dither: 0, wrap: 'repeat', filter: 'linear', shade: 0.12 };

const grass = { A: [91, 0.67, 0.78], B: [104, 0.65, 0.54], make(c) {
  const nx = cnt(4, c.sx), ny = cnt(4, c.sy);
  return (u, v, o) => {
    const x = u * nx, y = v * ny, ix = Math.floor(x), iy = Math.floor(y), a = fract(x), b = fract(y), pick = hash(ix, iy, c.seed);
    const blade = pick > 0.6 && b > 0.35 && b < 0.7 && Math.abs(a - 0.5 - (b - 0.5) * 0.3) < (0.7 - b) * 0.21;
    o.h = 0.5; o.t = 0.58 + (fbm(u, v, 2, 2, 1, c.seed) - 0.5) * 0.12;
    o.m = blade ? 0.8 : sstep(0.58, 0.7, fbm(u, v, 2, 2, 1, c.seed + 7)) * 0.23;
  };
} };
const stone = { A: [42, 0.19, 0.77], B: [218, 0.24, 0.45], make(c) {
  const nx = cnt(2, c.sx), ny = cnt(3, c.sy);
  return (u, v, o) => {
    const y = v * ny, row = Math.floor(y), by = fract(y), x = u * nx + (row % 2) * 0.5, bx = fract(x);
    const d = Math.min(bx, 1 - bx, by, 1 - by), id = hash(mod(Math.floor(x), nx), row, c.seed);
    o.h = 0.5; o.t = 0.55 + (id - 0.5) * 0.25; o.m = (1 - sstep(0.025, 0.045, d)) * 0.7;
  };
} };
const wood = { A: [32, 0.57, 0.71], B: [25, 0.65, 0.39], make(c) {
  const nx = cnt(3, c.sx), ny = cnt(2, c.sy);
  return (u, v, o) => {
    const x = u * nx, edge = Math.min(fract(x), 1 - fract(x)), bend = 0.12 * Math.sin(v * ny * TAU + Math.floor(x));
    const line = Math.abs(Math.sin((x * 2 + bend) * TAU));
    o.h = 0.5; o.t = 0.6 + 0.04 * Math.sin(v * TAU); o.m = Math.max(1 - sstep(0.018, 0.035, edge), (1 - sstep(0.035, 0.09, line)) * 0.45);
  };
} };
const leaves = { A: [105, 0.66, 0.62], B: [147, 0.62, 0.38], make(c) {
  const W = {}, nx = cnt(3, c.sx), ny = cnt(3, c.sy);
  return (u, v, o) => { worley(u, v, nx, ny, c.seed, 0.8, W); o.h = 0.5; o.t = 0.55 + W.id * 0.17; o.m = (1 - sstep(0.025, 0.08, W.f2 - W.f1)) * 0.5; };
} };
const water = { A: [205, 0.88, 0.66], B: [176, 0.12, 0.98], contrast: 0.12, anim: { scroll: [0.018, 0.012], scroll2: [-0.012, 0.008] }, make(c) {
  const W = {}, nx = cnt(3, c.sx), ny = cnt(3, c.sy);
  return (u, v, o) => {
    const bend = Math.sin(v * TAU * 2) * 0.035;
    worley(u + bend, v + Math.sin(u * TAU * 2) * 0.035, nx, ny, c.seed, 0.8, W);
    o.h = 0.5; o.t = 0.62; o.m = 1 - sstep(0.025, 0.08, W.f2 - W.f1);
  };
} };
for (const [names, recipe] of [[['grass'], grass], [['blocks', 'brick', 'cobble', 'flagstone'], stone], [['planks', 'woodgrain', 'bark'], wood], [['leaves'], leaves], [['water'], water]]) {
  for (const name of names) MATERIALS[name].styles = { ...MATERIALS[name].styles, ww: { ...MATERIALS[name], ...recipe } };
}
