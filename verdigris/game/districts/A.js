// game/districts/A.js — District kit A "The Causeway" (owner: district-A).
// Look: references/user/ref1-causeway.png. Warm top-lit stone in the playfield, a cold teal fog hole behind,
// colossal tiered towers in fog, bright mint steam billowing from below, black foliage in front.
// Rooms: set `district:'A'`; the kit supplies env/tileStyle/layers/fg. Rooms should set env.water.y (world y of
// the water line, if any) and may pass `backdrop: { towers:[screenX...], steam:[screenX...], view cam }` hints.
// Suggested room lights: `...A_LIGHTS` (warm key + cold fog fill).
import { hashStr, RNG } from '../../engine/pixel.js';
import './A/tiles.js';
import './A/props.js';

export const A_LIGHTS = [
  { type: 'dir', dir: [1, -0.2], color: '#8fe6d6', intensity: 0.42, z: 0.1, range: 56, shadow: true, k: 8 },
  { type: 'dir', dir: [-0.7, -1], color: '#ffd09a', intensity: 0.95, z: 0.3, shadow: false },
];

const env = {
  ambient: { sky: '#5f7a76', ground: '#241c16', strength: 0.62 },
  sky: { stops: ['#081517', '#1a3a3c', '#3a706c'], glow: { x: 0.62, y: 0.7, r: 0.5, color: '#6cbcac', strength: 0.8 }, steps: 40 },
  fogColor: { top: '#1e3e40', bottom: '#5a988e' },
  godrays: { x: 330, y: 190, parallax: 0, strength: 0.22, threshold: 0.78, decay: 0.95, density: 0.75, color: '#c3fddc' },
  bloom: { threshold: 0.86, strength: 0.4 },
  grade: { lift: [0.008, 0.022, 0.026], gamma: [1, 1, 1], gain: [1.04, 1.0, 0.95], saturation: 0.95, contrast: 1.1, exposure: 1 },
  post: { levels: 48, dither: 0.5, vignette: 0.45 },
  halo: 0.55, lightBands: 7, wallPenetration: 6,
};

// Room size helpers (px). Camera covers [0, W-480] x [0, H-270].
const dims = (room) => ({ W: (room.tiles?.[0]?.length || 30) * 16, H: room.height ?? (room.tiles?.length || 17) * 16 });

// Parallax backdrop generator: 7 sprite/fog/steam layers sized to the room so every camera position
// shows the ref1 depth structure (far spires -> fog -> distant towers -> colossal tower -> fog with glow ->
// mid column stacks -> bright steam).
function layers(room) {
  const { W, H } = dims(room), rng = new RNG(hashStr(room.id || 'A') + 7);
  const bd = room.backdrop || {}, vcx = room.view?.cx ?? 0;
  const span = (f) => (W - 480) * f + 480;
  const hz = (f, sy) => (H - 270) * f + sy;           // layer-space y of a screen y at the bottom camera
  const sx = (X, f) => X + vcx * f;                     // layer-space x of a screen x seen from the view camera
  // layer-space x of something meant to sit behind WORLD x `wx` when the camera is centred on wx (clamped to the room)
  const wl = (wx, f) => { const c = Math.max(0, Math.min(W - 480, wx - 240)); return wx - c + c * f; };
  // hints: `<k>` = screen x at the view camera, `<k>W` = world x (layer piece sits behind that world x)
  const hint = (k, f) => [...(bd[k] || []).map((X) => sx(X, f)), ...(bd[k + 'W'] || []).map((x) => wl(x, f))];
  const glowAt = (f, def) => bd.glowW !== undefined ? wl(bd.glowW, f) : sx(bd.glowX ?? def, f);
  const out = [];
  const spread = (f, step, jit, fn) => { const items = []; for (let x = -rng.int(0, step); x < span(f) + step; x += step + rng.int(-jit, jit)) items.push(fn(x)); return items; };
  // 1. far spires
  out.push({ kind: 'sprites', parallax: 0.03, fog: 0.6, items: spread(0.03, 46, 18, (x) => ({ type: 'A_spire', x, y: hz(0.03, 230), w: rng.int(16, 34), h: rng.int(150, 250), seed: rng.int(1, 40) })) });
  out.push({ kind: 'fog', parallax: 0.05, parallaxY: 0.05, y: hz(0.05, 150), h: 80, density: 0.42, color: '#4e8a80', scale: 0.014, speed: 0.04, steps: 48, seed: 3 });
  // 2. distant towers
  out.push({ kind: 'sprites', parallax: 0.1, fog: 0.45, tint: [0.62, 0.74, 0.74, 1], items: [
    ...spread(0.1, 150, 40, (x) => ({ type: 'A_tower', x, y: hz(0.1, 250), w: rng.int(80, 110), h: rng.int(240, 300), seed: rng.int(50, 58), turrets: false, slim: 1 })),
    ...spread(0.1, 70, 20, (x) => ({ type: 'A_spire', x, y: hz(0.1, 240), w: rng.int(22, 40), h: rng.int(200, 280), seed: rng.int(41, 49) })),
  ] });
  out.push({ kind: 'fog', parallax: 0.14, parallaxY: 0.14, y: hz(0.14, 140), h: 100, mode: 'ground', density: 0.5, color: '#4a867c', scale: 0.02, speed: 0.05, steps: 48, seed: 7 });
  // 3. colossal tiered towers (one per screen; hero placement from hints)
  // fill a layer row: hero positions from hints, then repeat every ~step on both sides across the span
  const fill = (heroes, f, step, first) => {
    const out2 = heroes.length ? heroes.slice() : [first];
    const lo = Math.min(...out2), hi = Math.max(...out2);
    for (let x = lo - step - rng.int(-30, 30); x > -step; x -= step + rng.int(-30, 30)) out2.push(x);
    for (let x = hi + step + rng.int(-30, 30); x < span(f) + step; x += step + rng.int(-30, 30)) out2.push(x);
    return out2;
  };
  const towers = fill(hint('towers', 0.22), 0.22, 420, 230 + rng.int(-40, 40));
  out.push({ kind: 'sprites', parallax: 0.22, fog: 0.1, tint: [0.4, 0.52, 0.53, 1], rim: { color: '#6fc4b4', dir: [0.8, -0.6], k: 0.18 }, items: towers.map((x, i) => ({ type: 'A_tower', x, y: hz(0.22, bd.towerY ?? 205), w: bd.towerW || 300, h: bd.towerH || 236, seed: (bd.towerSeed || 4) + (i % 3) })) });
  out.push({ kind: 'fog', parallax: 0.26, parallaxY: 0.26, y: hz(0.26, 120), h: 110, mode: 'ground', density: 0.38, color: '#4f8d84', scale: 0.018, speed: 0.04, steps: 48, seed: 17 });
  out.push({ kind: 'fog', parallax: 0.3, parallaxY: 0.3, y: hz(0.3, 196), h: 50, density: 0.72, color: '#5a9a90', scale: 0.025, speed: 0.06, steps: 48, seed: 11,
    glow: { x: glowAt(0.3, 340), y: hz(0.3, 190), r: 210, strength: 0.6, color: '#7fd8c6' } });
  // 4. mid column stacks (keep the fog hole open between pairs)
  const mids = [];
  for (let x = rng.int(-30, 60); x < span(0.45) + 100; x += rng.int(170, 260)) {
    if (hint('holes', 0.45).some((h) => Math.abs(x + 45 - h) < 70)) continue;
    mids.push({ type: 'A_midstack', x, y: hz(0.45, 260), w: rng.int(70, 110), h: H * 0.45 + 300, seed: rng.int(20, 30) });
  }
  out.push({ kind: 'sprites', parallax: 0.45, fog: 0.32, tint: [0.62, 0.74, 0.74, 1], rim: { color: '#7cd0be', dir: [0.9, -0.4], k: 0.4 }, items: mids });
  out.push({ kind: 'fog', parallax: 0.55, parallaxY: 0.55, y: hz(0.55, 168), h: 62, mode: 'ground', density: 0.6, color: '#5d9c92', scale: 0.03, speed: 0.08, steps: 48, seed: 5,
    glow: { x: glowAt(0.55, 360), y: hz(0.55, 190), r: 180, strength: 0.7, color: '#8ae6d2' } });
  // 5. bright mint steam billowing up from below the causeway
  const steams = bd.noSteam ? [] : fill(hint('steam', 0.72), 0.72, 500, 200 + rng.int(0, 120));
  for (const [i, x] of steams.entries()) out.push({ kind: 'steam', parallax: 0.72, x: x - 120, y: hz(0.72, 92), w: 300, h: 126, src: [x + 150, hz(0.72, 214)], srcR: 210, scale: 50, density: 0.9, speed: 0.08, soft: 0.05,
    drift: [0.5, 0.2], light: [0.8, -0.6], seed: 2 + i, bright: 1.05, ramp: ['#1f4244', '#3a706c', '#6aaa9e', '#a6e0d0', '#dcfaee'] });
  return out;
}

// Front haze over the playfield base (rooms: `front: A_front(room)`): low teal fog over the deck line.
export function A_front(room) {
  const { H } = dims(room);
  return [{ kind: 'fog', parallax: 1, y: H - 96, h: 26, density: 0.22, color: '#3f7a72', scale: 0.03, speed: 0.1, steps: 4, seed: 13 }];
}

// Dark foreground foliage below the causeway (parallax 1.35).
function fg(room) {
  const { W, H } = dims(room), rng = new RNG(hashStr(room.id || 'A') + 99), f = 1.35;
  const items = [];
  for (let x = -rng.int(0, 120); x < (W - 480) * f + 600; x += rng.int(120, 200)) {
    const big = rng.chance(0.4);
    items.push({ type: 'A_foliage', x, y: (H - 270) * f + 286 + rng.int(0, 6), w: rng.int(150, 240), h: big ? rng.int(64, 84) : rng.int(44, 60), seed: rng.int(70, 90) });
  }
  return [{ kind: 'sprites', parallax: f, items }];
}

export const district = {
  id: 'A', name: 'The Causeway', env,
  tileStyle: { kind: 'A_masonry', seed: 3, bh: 6, bw: 24, capH: 5 },
  layers, fg, music: 'causeway',
};
