// game/districts/E.js — District kit E "The Drowned Works" (owner: district-E).
// Look: references/locked/district-E-drowned.png — the flooded works under the Causeway: light only from the
// rippling surface above (animated caustic net + slanted dithered shafts + god rays), bioluminescent teal
// specks, algae-furred columns, sunken gears and ruins in teal murk, strong vertical gradient to black.
// Rooms: `district:'E'`; recommended lights `...E_LIGHTS`; animated surface / caustics are props
// (E_surface, E_caustics) or come from the layers below automatically.
import { hashStr, RNG, cached } from '../../engine/pixel.js';
import { registerTileStyle } from '../../engine/scene.js';
import { paintMasonry } from './A/tiles.js';
import { EPAL, animLayer, genSurface, genShaft } from './E/props.js';
import './A/props.js';

export const E_LIGHTS = [
  { type: 'dir', dir: [-0.2, -1], color: '#8fe6ee', intensity: 0.5, z: 0.5, shadow: true, range: 48, k: 6 },
  { type: 'dir', dir: [0.6, -0.4], color: '#3a8a84', intensity: 0.2, z: 0.2, shadow: false },
];

registerTileStyle('E_masonry', (pc, m, ox, oy, st) => paintMasonry(pc, m, ox, oy, st, {
  ramp: EPAL.stoneTeal, cap: ['#0a1414', '#16241f', '#2a3a2c', '#46503a', '#6c6a46', '#968654', '#b8a066'].map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]),
  mortar: [2, 8, 10], iron: EPAL.iron, stain: EPAL.algae, streakRate: 0.3,
  tuft: [EPAL.algae[2], EPAL.algae[3], EPAL.algae[4]], tuftRate: 0.05, tuftH: 3,
  fringe: [EPAL.algae[2], EPAL.algae[1], EPAL.algae[0]], fringeRate: 0.22, fringeLen: 7,
  barnacles: 0.035, shell: [[42, 66, 62], [74, 102, 96], [10, 24, 26]], cobble: true,
  fill: [0.55, 0.72, 0.7], fillDeep: 0.4, lip: [127, 232, 208], lipE: 0.18,
}));

const env = {
  ambient: { sky: '#5a8a8c', ground: '#10161a', strength: 0.66 },
  sky: { stops: ['#184448', '#0a2e36', '#020c10'], glow: { x: 0.45, y: 0.0, r: 0.42, color: '#4aa8a0', strength: 0.6 }, steps: 40 },
  fogColor: { top: '#10363a', bottom: '#06161a' },
  godrays: { x: 225, y: -30, parallax: 0, strength: 0.42, threshold: 0.62, decay: 0.965, density: 0.9, color: '#9ffff0' },
  bloom: { threshold: 0.8, strength: 0.5 },
  grade: { lift: [0.0, 0.012, 0.018], gamma: [1.02, 1, 0.98], gain: [0.95, 1.02, 1.04], saturation: 0.74, contrast: 1.08, exposure: 1.02 },
  post: { levels: 48, dither: 0.5, vignette: 0.55 },
  halo: 0.7, lightBands: 7, wallPenetration: 6,
};

const dims = (room) => ({ W: (room.tiles?.[0]?.length || 30) * 16, H: room.height ?? (room.tiles?.length || 17) * 16 });

function layers(room) {
  const { W, H } = dims(room), rng = new RNG(hashStr(room.id || 'E') + 3);
  const bd = room.backdrop || {}, vcx = room.view?.cx ?? 0;
  const span = (f) => (W - 480) * f + 480, hz = (f, sy) => (H - 270) * f + sy, sx = (X, f) => X + vcx * f;
  const wl = (wx, f) => { const c = Math.max(0, Math.min(W - 480, wx - 240)); return wx - c + c * f; };
  const spread = (f, step, jit, fn) => { const it = []; for (let x = -rng.int(0, step); x < span(f) + step; x += step + rng.int(-jit, jit)) it.push(fn(x)); return it; };
  const out = [];
  // 1. far ruins in murk
  out.push({ kind: 'sprites', parallax: 0.04, fog: 0.62, items: spread(0.04, 90, 30, (x) => ({ type: 'E_ruin', x, y: hz(0.04, 250), w: rng.int(60, 120), h: rng.int(170, 240), seed: rng.int(1, 9) })) });
  // 2. the surface far above: rippling bright band (animated), parallax-scrolled
  const sw = 240, surfItems = []; for (let x = -sw; x < span(0.12) + sw; x += sw) surfItems.push({ x, y: (H - 270) * 0.12 - 6 });
  out.push(animLayer({ parallax: 0.12, fps: 6, items: surfItems, emissive: 0.7, frames: () => [0, 1, 2, 3, 4, 5, 6, 7].map((f) => cached(`E_surfL:${f}`, () => genSurface(f, { w: sw, h: 34 }))) }));
  out.push({ kind: 'fog', parallax: 0.08, parallaxY: 0.08, y: hz(0.08, 120), h: 140, mode: 'ground', density: 0.55, color: '#123a3e', scale: 0.016, speed: 0.03, steps: 48, seed: 3 });
  // 3. mid ruins
  out.push({ kind: 'sprites', parallax: 0.18, fog: 0.4, tint: [0.75, 0.9, 0.9, 1], items: spread(0.18, 120, 40, (x) => rng.chance(0.5) ? ({ type: 'E_tower', x, y: hz(0.18, 268), w: rng.int(80, 120), h: rng.int(220, 280), seed: rng.int(1, 6) }) : ({ type: 'E_ruin', x, y: hz(0.18, 262), w: rng.int(80, 150), h: rng.int(140, 210), seed: rng.int(10, 20) })) });
  // 4. slanted light shafts from the surface (alpha-dithered, emissive)
  const shafts = bd.shaftsW ? bd.shaftsW.map((x) => wl(x, 0.25)) : bd.shafts ? bd.shafts.map((X) => sx(X, 0.25)) : spread(0.25, 70, 30, (x) => x);
  out.push({ kind: 'sprites', parallax: 0.25, fog: 0, items: shafts.map((x, i) => ({ type: 'E_shaft', x, y: (H - 270) * 0.25 - 4, w: rng.int(18, 40), h: rng.int(170, 230), slant: 0.2 + rng.range(0, 0.25), alpha: rng.range(0.16, 0.28), seed: i, anchor: 'tc' })) });
  out.push({ kind: 'fog', parallax: 0.3, parallaxY: 0.3, y: hz(0.3, 150), h: 120, mode: 'ground', density: 0.55, color: '#0e3236', scale: 0.022, speed: 0.04, steps: 48, seed: 9,
    glow: { x: bd.glowW !== undefined ? wl(bd.glowW, 0.3) : sx(bd.glowX ?? 240, 0.3), y: hz(0.3, 60), r: 220, strength: 0.4, color: '#3a8a80' } });
  // 5. sunken machinery: big gears and broken arches, dark teal
  const gears = bd.gearsW ? bd.gearsW.map(([x, Y, r]) => ({ x: wl(x, 0.45), y: hz(0.45, Y), r })) : bd.gears ? bd.gears.map(([X, Y, r]) => ({ x: sx(X, 0.45), y: hz(0.45, Y), r })) : spread(0.45, 420, 80, (x) => ({ x, y: hz(0.45, rng.int(170, 200)), r: [24, 40, 64][rng.int(0, 2)] }));
  out.push({ kind: 'sprites', parallax: 0.45, fog: 0.28, tint: [0.6, 0.78, 0.78, 1], items: gears.map((g, i) => ({ type: 'E_gear', x: g.x, y: g.y, r: g.r, seed: 20 + i, broken: i % 2 ? 0.18 : 0 })) });
  out.push({ kind: 'fog', parallax: 0.6, parallaxY: 0.6, y: hz(0.6, 185), h: 40, mode: 'ground', density: 0.5, color: '#12383a', scale: 0.03, speed: 0.06, steps: 48, seed: 5 });
  return out;
}

function fg(room) {
  const { W, H } = dims(room), rng = new RNG(hashStr(room.id || 'E') + 77), f = 1.3;
  const items = [];
  for (let x = -rng.int(0, 100); x < (W - 480) * f + 560; x += rng.int(110, 190)) {
    items.push({ type: 'A_foliage', x, y: (H - 270) * f + 282 + rng.int(0, 8), w: rng.int(120, 200), h: rng.int(24, 40), seed: rng.int(100, 130), color: '#010809', rim: '#0c2a22' });
    // kept low (<= screen y ~236) so the fg never hides the play plane (floor at screen ~208)
    if (rng.chance(0.6)) items.push({ type: 'E_kelpfg', x: x + rng.int(20, 80), y: (H - 270) * f + 290, h: rng.int(36, 52), seed: rng.int(1, 40) });
  }
  return [{ kind: 'sprites', parallax: f, items }];
}

export const district = {
  id: 'E', name: 'The Drowned Works', env,
  tileStyle: { kind: 'E_masonry', seed: 7, bh: 7, bw: 18, capH: 11 },
  layers, fg, music: 'vault',
};
