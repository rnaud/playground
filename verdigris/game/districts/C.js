// District C — Lantern District kit (owner: district-C builder). Source of truth: references/user/ref3-lantern-city.png.
// Night gothic-industrial city: dense facades with warm windows, green lancets, bridges on columns with
// string lights, smoking chimneys, far towers with red beacons, glowing teal smog rising from below.
import { registerTileStyle } from '../../engine/scene.js';
import { T } from '../../engine/physics.js';
import { bricks, hex, mulc, rampAt, hash2, valueNoise, hashStr, RNG } from '../../engine/pixel.js';
import { CP } from './C/props.js';
import { smogBank, plume } from './C/smog.js';
import './C/dress.js';

// ------------------------------------------------------------------ helpers for room/layer authors
export const VIEW_W = 480, VIEW_H = 270;
export function roomSize(room) {
  const W = (room.tiles?.[0]?.length || 30) * 16, H = room.height ?? (room.tiles?.length || 17) * 16;
  return { W, H, maxCx: Math.max(0, W - VIEW_W), maxCy: Math.max(0, H - VIEW_H) };
}
// Animated soft smoke plume rising from (x, y) in a layer of parallax f (alpha-blended custom layer, see C/smog.js).
// o: {w (top width), h, parallax, drift:[dx], seed, ramp (5 colours dark->light, uses [1] and [4]), density, alpha}
export function smokeLayer(x, y, o = {}) {
  const ramp = ['#123f36', '#1f6f61', '#256f60', '#2e7a68', '#449d88']; // R2-style #8: fixed 3-step C smoke (#1f6f61/#2e7a68/#449d88); o.ramp ignored
  return plume({ x, y, h: o.h || 110, w1: (o.w || 46) * 0.75, w0: o.w0, parallax: o.parallax ?? 0.5, drift: [Math.abs(o.drift ? o.drift[0] * 0.9 : 0.3), 0],
    seed: o.seed || 1, scale: o.scale || 13, speed: o.speed ?? 0.3, density: (o.density ?? 1.0) * (o.alpha ?? 1), dark: ramp[1], light: ramp[3], hi: o.hi || ramp[4],
    ldir: o.ldir || [0.2, 1], levels: 8, maxA: o.maxA ?? 0.85, fade: o.fade ?? 0.4 });
}
export { smogBank, plume };

// ------------------------------------------------------------------ tile styles
// Facade overlay for one deep-wall tile, in world space so features run across tiles.
// Segments 64 px wide (one "building" each) x floors 32 px tall; bays 16 px.
function facadeTile(pc, px, py, tx, ty, S, ramp, st) {
  const seed = st.seed || 3, iron = CP.iron, litK = st.windows ?? 0.24;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const wx = tx * S + i, wy = ty * S + j, seg = Math.floor(wx / 64), sx = wx - seg * 64;
    const fl = Math.floor(wy / 32), fy = wy - fl * 32, sh = hash2(seg * 7 + 1, 13, seed + 17), style = [0, 1, 2, 3, 0, 2, 1, 3, 4][Math.floor(sh * 9)];
    const bay = Math.floor(sx / 16), bx = sx - bay * 16, X = px + i, Y = py + j;
    const tone = (hash2(seg, 3, seed) - 0.5) * 0.12;
    // wall surface: smooth panelled masonry with fine ribbing (bricks only on blank party walls)
    if (style !== 4) {
      let v = 0.44 + tone + ((sx % 4) === 1 ? -0.08 : 0) + (bx === 15 ? 0.2 : bx === 0 ? -0.14 : 0) + (fy === 3 ? -0.12 : fy === 31 ? 0.08 : 0) + (valueNoise(wx * 0.15, wy * 0.08, seed) - 0.5) * 0.12;
      pc.set(X, Y, rampAt(ramp, v, X, Y), { h: 0.5 });
    } else if (tone < 0) pc.tint(X, Y, 1 + tone * 1.5);
    // string course + cornice ledge
    if (fy === 0) { pc.set(X, Y, rampAt(ramp, 0.7 + tone, X, Y), { h: 0.85 }); continue; }
    if (fy === 1) { pc.set(X, Y, ramp[1], { h: 0.5 }); continue; }
    if (fy === 2) pc.tint(X, Y, 0.7);
    // pilaster / drain pipe on the segment seam
    if (sx < 3) {
      if (hash2(seg, 1, seed) < 0.55) { const c = sx === 0 ? iron[5] : sx === 1 ? iron[3] : iron[1]; pc.set(X, Y, (fy % 16 === 8) ? iron[6] : c, { h: 0.95, n: [sx === 0 ? -0.7 : sx === 2 ? 0.7 : 0, 0] }); }
      else pc.set(X, Y, rampAt(ramp, sx === 0 ? 0.62 : sx === 1 ? 0.45 : 0.1, X, Y), { h: 0.8 });
      continue;
    }
    // neon sign (vertical box hanging on the seam)
    if (hash2(seg, fl, seed + 9) < 0.09 && sx >= 3 && sx <= 8 && fy >= 6 && fy <= 27) {
      const col = [CP.red, CP.teal, CP.warm][Math.floor(hash2(seg, fl, seed + 10) * 3)];
      if (sx === 3 || sx === 8 || fy === 6 || fy === 27) pc.set(X, Y, iron[4], { h: 0.95 });
      else { const on = hash2(sx, fy >> 1, seg + fl) < 0.55; pc.set(X, Y, mulc(col, on ? 0.5 : 0.15), { h: 0.9, e: on ? mulc(col, 1.1) : mulc(col, 0.15) }); }
      continue;
    }
    // iron balcony across the building
    if (hash2(seg, fl, seed + 7) < 0.2 && fy >= 23 && fy <= 28 && sx >= 4 && sx <= 61) {
      if (fy === 23) pc.set(X, Y, iron[6], { h: 1 });
      else if (fy === 28) pc.set(X, Y, iron[4], { h: 1 });
      else if ((sx & 1) === 0) pc.set(X, Y, iron[3], { h: 0.95 });
      else if (fy >= 25) pc.tint(X, Y, 0.6);
      continue;
    }
    if (fy === 29 || fy === 30) { if (hash2(seg, fl, seed + 7) < 0.2 && sx >= 4 && sx <= 61) { pc.tint(X, Y, 0.45); continue; } }
    if (style === 4) continue; // blank party wall
    // window in this bay
    // per-bay window type (R2-style #23: no two adjacent bays identical): small, dot pair, tall arched green, or style default
    const bt = hash2(seg * 4 + bay, fl * 3 + 1, seed + 21), small = bt < 0.22, dots = bt >= 0.22 && bt < 0.34, tall = bt > 0.88;
    if (dots) { const dx = bx - 6, dy = fy - 12; if ((dx === 0 || dx === 3) && dy === 0) { const on = hash2(wx, fl, seed + 23) < 0.6; pc.set(X, Y, on ? mulc(hex('#e8c070'), 0.5) : hex('#726f40'), { h: 0.3, e: on ? mulc(hex('#e8c070'), 0.7) : [0, 0, 0] }); } continue; }
    const ww = small ? 2 : tall ? 4 : style === 1 ? 4 : 6, wx0 = small ? 7 : 5 + (style === 1 || tall ? 1 : 0), wy0 = tall ? 4 : small ? 11 : style === 2 ? 6 : 9, wh = tall ? 20 : small ? 4 : style === 2 ? 17 : 12;
    const lx = bx - wx0, ly = fy - wy0;
    if (lx >= -1 && lx <= ww && ly >= -1 && ly <= wh) {
      const frame = lx === -1 || lx === ww || ly === -1 || ly === wh;
      const arch = (style === 2 || style === 3 || tall) && !small && ly < 3 && (lx < 2 - ly || lx > ww - 3 + ly);
      if (arch) continue;
      if (frame) { pc.set(X, Y, rampAt(ramp, ly === wh ? 1 : ly === -1 ? 0.85 : lx === -1 ? 0.75 : 0.2, X, Y), { h: 0.8 }); continue; }
      const cl = valueNoise(wx * 0.03, fl * 0.7, seed) * 0.55 + hash2(seg * 4 + bay, fl, seed + 2) * 0.45;
      const lit = cl < litK + 0.2 && hash2(seg * 4 + bay, fl, seed + 5) < 0.85;
      const mull = (ww >= 6 && (lx === 2 || lx === 3)) || ly === Math.floor(wh * 0.45);
      if (lit) {
        const green = tall || hash2(seg, fl, seed + 11) < 0.15, g = green ? hex('#78b277') : CP.warm, core = green ? hex('#9fd08a') : CP.warmCore;
        if (mull) { pc.set(X, Y, mulc(g, 0.25), { h: 0.3, e: mulc(g, 0.12) }); continue; }
        const shade = hash2(seg * 4 + bay, fl, seed + 13) < 0.3 && ly < wh * 0.4; // half-drawn blind
        const c = shade ? mulc(g, 0.55) : ly > wh * 0.6 ? core : g;
        pc.set(X, Y, mulc(c, 0.4), { h: 0.2, e: mulc(c, shade ? 0.4 : 0.75) });
      } else pc.set(X, Y, mull ? ramp[3] : hash2(seg * 4 + bay, fl, seed + 29) < 0.4 ? hex('#726f40') : (lx === 1 && ly <= 2 ? ramp[4] : ramp[1]), { h: 0.2 });
    }
  }
}

// C_brick: soot-dark green brick with riveted iron walkway caps; deep walls carry occasional lit windows.
function cBrick(pc, m, ox, oy, st, roofs) {
  const S = m.size;
  const ramp = (st.ramp || ['#0a2c20', '#0e3829', '#134434', '#19523f', '#21604b', '#2d725b']).map(hex); // lifted (R2-style #3: no near-black masses)
  const iron = CP.iron;
  const tx0 = Math.floor(ox / S), ty0 = Math.floor(oy / S), tx1 = Math.ceil((ox + pc.w) / S), ty1 = Math.ceil((oy + pc.h) / S);
  const solid = (x, y) => { const t = m.get(x, y); return t === T.SOLID; };
  for (let ty = ty0; ty < ty1; ty++) for (let tx = tx0; tx < tx1; tx++) {
    const t = m.get(tx, ty), px = tx * S - ox, py = ty * S - oy;
    if (t === T.SOLID) {
      const up = solid(tx, ty - 1), dn = ty + 1 >= m.h || solid(tx, ty + 1);
      if (roofs) { // slate shingles
        for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
          const wx = tx * S + i, wy = ty * S + j, row = wy >> 2, off = (row & 1) * 3, sx = (wx + off) % 6;
          let v = 0.42 + (hash2((wx + off) / 6 | 0, row, 5) - 0.5) * 0.3 + ((wy & 3) === 0 ? -0.3 : 0) + (sx === 0 ? -0.2 : 0);
          pc.set(px + i, py + j, rampAt(ramp, v, px + i, py + j), { h: (wy & 3) === 0 ? 0.4 : 0.6 });
        }
      } else bricks(pc, px, py, S, S, { ramp, mortar: '#000503', bh: st.bh || 4, bw: st.bw || 9, ox, oy, seed: st.seed || 3, topLight: 0.1, depthShade: 0 });
      // pilasters every 48px of world x for facade rhythm
      if (roofs || st.facade === false) for (let j = 0; j < S; j++) { const wx = tx * S; for (let i = 0; i < S; i++) if (((wx + i) % 48) === 0) { pc.set(px + i, py + j, ramp[4], { h: 0.8 }); pc.set(px + i + 1, py + j, ramp[0], { h: 0.4 }); } }
      // depth: tenement facade overlay in deep wall (string courses, window bays in irregular lit clusters,
      // drain pipes, iron balconies, neon signs) — ref3's ornate near blocks instead of a plain brick grid.
      let depth = 0; for (let k = 1; k < 5; k++) if (solid(tx, ty - k)) depth++; else break;
      if (!roofs && depth >= 1 && st.facade !== false && tx > 0 && tx < m.w - 1 && solid(tx - 1, ty) && solid(tx + 1, ty)) facadeTile(pc, px, py, tx, ty, S, ramp, st);
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const d = (depth * S + j) / (S * 3); if (d > 0.3) pc.tint(px + i, py + j, 1 - Math.min(0.22, (d - 0.3) * 0.3)); } // no black holes (R2-style #3)
      if (!up) { // riveted iron walkway cap
        for (let i = 0; i < S; i++) {
          const wx = tx * S + i;
          pc.set(px + i, py, rampAt(iron, 0.9, px + i, py), { h: 1, n: [0, -0.9] });
          pc.set(px + i, py + 1, rampAt(iron, 0.62, px + i, py + 1), { h: 0.95, n: [0, -0.3] });
          pc.set(px + i, py + 2, rampAt(iron, 0.5 + (wx % 8 === 3 ? 0.35 : 0), px + i, py + 2), { h: 0.9 });
          pc.set(px + i, py + 3, iron[1], { h: 0.6, n: [0, 0.6] });
          pc.tint(px + i, py + 4, 0.55);
          if (hash2(wx, ty, 41) < 0.05) pc.set(px + i, py - 1, iron[3], { h: 0.9 });
        }
      }
      if (!dn) for (let j = S - 3; j < S; j++) for (let i = 0; i < S; i++) pc.tint(px + i, py + j, 0.5);
      const lf = tx === 0 || solid(tx - 1, ty), rt = tx === m.w - 1 || solid(tx + 1, ty);
      if (!lf) for (let j = 0; j < S; j++) { pc.set(px, py + j, iron[4], { h: 1, n: [-0.8, 0] }); pc.tint(px + 1, py + j, 1.2); }
      if (!rt) for (let j = 0; j < S; j++) { pc.set(px + S - 1, py + j, iron[1], { h: 1, n: [0.8, 0] }); }
    } else if (t === T.ONEWAY) { // R2-style #13: 3 px deck, 1 px warm lit lip, dark underside, bracket every 32 px
      for (let i = 0; i < S; i++) {
        const wx = tx * S + i, m32 = wx % 32;
        pc.set(px + i, py, hex('#e8c070'), { h: 1, n: [0, -0.8], e: mulc(hex('#e8c070'), 0.15) });
        pc.set(px + i, py + 1, (wx % 4) ? iron[5] : iron[3], { h: 0.9 });
        pc.set(px + i, py + 2, iron[4], { h: 0.8 }); pc.set(px + i, py + 3, iron[3], { h: 0.8 });
        pc.set(px + i, py + 4, iron[0], { h: 0.6 });
        if (m32 < 7) pc.set(px + i, py + 5 + m32, iron[m32 === 0 ? 4 : 2], { h: 0.6 });
        if (m32 === 0) for (let j = 5; j < 12; j++) pc.set(px + i, py + j, iron[3], { h: 0.6 });
      }
    } else if (t === T.SPIKE) {
      for (let k = 0; k < S; k += 4) for (let j = 0; j < 8; j++) {
        const w = Math.floor((8 - j) / 3);
        for (let i = -w; i <= w; i++) pc.set(px + k + 2 + i, py + S - 1 - j, i < 0 ? iron[5] : iron[2], { h: 0.8 });
      }
    } else if (t === T.LADDER) {
      for (let j = 0; j < S; j++) { pc.set(px + 3, py + j, iron[3]); pc.set(px + 12, py + j, iron[3]); if (j % 4 === 1) for (let i = 4; i < 12; i++) pc.set(px + i, py + j, iron[4]); }
    }
  }
}
registerTileStyle('C_brick', (pc, m, ox, oy, st) => cBrick(pc, m, ox, oy, st, false));
registerTileStyle('C_rooftile', (pc, m, ox, oy, st) => cBrick(pc, m, ox, oy, st, true));

// ------------------------------------------------------------------ env
export const ENV_C = {
  ambient: { sky: '#2f7a66', ground: '#3a9a82', strength: 0.95 },
  sky: { stops: ['#072a22', '#0e4237', '#186050'], glow: { x: 0.55, y: 1.05, r: 0.75, color: '#2f8a74', strength: 0.55 }, steps: 40 },
  fogColor: { top: '#0e443a', bottom: '#3e9a84' },
  bloom: { threshold: 0.55, strength: 0.85 },
  grade: { lift: [0.0, 0.02, 0.016], gamma: [1.02, 0.98, 1.0], gain: [1.0, 1.02, 0.98], saturation: 1.0, contrast: 1.08, exposure: 1.0 },
  post: { levels: 48, dither: 0.5, vignette: 0.45 },
  halo: 0.6, lightBands: 7, wallPenetration: 5,
};

// ------------------------------------------------------------------ parallax generators
// Layer item y is given in layer space: screen Y seen with the camera at the bottom of the room.
// opts: {bridge (default true), mid (true), near (true: the two brightest smog banks; near2:false drops only the nearest), sy (shift all screen y), plumes (true)}
export function layersC(room, opts = {}) {
  const { W, maxCx, maxCy } = roomSize(room), seed = (opts.seed ?? hashStr(room.id || 'C')) % 9973, rng = new RNG(seed);
  const span = (f) => VIEW_W + maxCx * f, Y = (sy, f) => sy + (opts.sy || 0) + maxCy * f;
  const L = [];
  // far skyscrapers with red beacons
  { const f = 0.03, items = []; for (let x = rng.int(-60, -20); x < span(f) + 120; x += rng.int(45, 95)) items.push({ type: 'C_tower', x, y: Y(232, f), w: rng.int(26, 56), h: rng.int(150, 250), seed: seed + x, lit: 0.06 });
    L.push({ kind: 'sprites', parallax: f, fog: 0.5, items }); }
  L.push(smogBank({ parallax: 0.05, y: Y(170, 0.05), h: 90, edge: 14, density: 0.45, maxA: 0.55, top: '#0e4438', bot: '#1d6a59', hi: '#2a8070', scale: 0.02, speed: 0.02, seed: 3, floor: 0.1 }));
  // distant city mass
  { const f = 0.1, items = []; for (let x = -20; x < span(f) + 20; x += 220) items.push({ type: 'C_cluster', x: x + 120, y: Y(212, f), w: 240, h: 150, seed: seed * 3 + x, floorH: 6, bay: 4, lit: 0.14, count: 13, minW: 14, maxW: 30, tone: 0.06, spires: 0.35 });
    L.push({ kind: 'sprites', parallax: f, fog: 0.42, items }); }
  for (let x = rng.int(40, 160); x < span(0.12); x += rng.int(160, 300)) L.push(smokeLayer(x, Y(rng.int(90, 120), 0.12), { parallax: 0.12, h: 100, w: 44, seed: x, alpha: 0.8, ramp: ['#0f463b', '#165244', '#1d5f4f', '#25695a', '#2e7563'] }));
  L.push(smogBank({ parallax: 0.16, y: Y(165, 0.16), h: 80, edge: 12, density: 0.5, maxA: 0.6, top: '#155a4b', bot: '#287a67', hi: '#3a937d', scale: 0.022, speed: 0.03, seed: 5 }));
  // bridge on columns
  if (opts.bridge !== false) { const f = 0.25, items = []; for (let x = 0; x < span(f); x += 480) items.push({ type: 'C_bridge', x: x + 240, y: Y(270, f), w: 480, h: 175, deck: 22, span: 64, colW: 7, seed: seed + x, lampEvery: 32 });
    L.push({ kind: 'sprites', parallax: f, fog: 0.3, items }); }
  { const f = 0.3, items = []; for (let x = 60; x < span(f); x += rng.int(200, 320)) items.push({ type: 'C_cluster', x, y: Y(236, f), w: 150, h: 130, seed: seed * 5 + x, floorH: 7, bay: 5, lit: 0.22, count: 7, tone: 0.03 });
    L.push({ kind: 'sprites', parallax: f, fog: 0.24, items }); }
  L.push(smogBank({ parallax: 0.35, y: Y(180, 0.35), h: 70, edge: 12, density: 0.6, maxA: 0.7, top: '#1a6655', bot: '#348a75', hi: '#4fae95', scale: 0.026, speed: 0.04, seed: 7 }));
  // mid district (lit: the room's lamps tint it)
  if (opts.mid !== false) { const f = 0.5, items = []; for (let x = 0; x < span(f); x += 180) items.push({ type: 'C_cluster', x: x + rng.int(60, 120), y: Y(262, f), w: 200, h: 200, seed: seed * 7 + x, floorH: 9, bay: 6, lit: 0.32, count: 6, minW: 26, maxW: 52, minH: 90, spires: 0.3, arched: 0.25 });
    L.push({ kind: 'sprites', parallax: f, fog: 0.12, lit: 0.6, items }); }
  if (opts.plumes !== false) for (let x = rng.int(30, 120); x < span(0.5); x += rng.int(150, 260)) L.push(smokeLayer(x, Y(rng.int(80, 110), 0.5), { parallax: 0.5, h: 110, w: 54, seed: x * 3, ramp: ['#0c3c33', '#145046', '#1e6555', '#2c7a66', '#46a088'] }));
  if (opts.near !== false) L.push(smogBank({ parallax: 0.62, y: Y(200, 0.62), h: 60, edge: 10, density: 0.75, maxA: 0.82, top: '#1f705e', bot: '#4fb89f', hi: '#8fe6d0', scale: 0.03, speed: 0.05, seed: 9, floor: 0.3 }));
  if (opts.near !== false && opts.near2 !== false) L.push(smogBank({ parallax: 0.85, y: Y(228, 0.85), h: 40, edge: 8, density: 0.85, maxA: 0.9, top: '#2f8a75', bot: '#6ad8c2', hi: '#b4fbe8', scale: 0.034, speed: 0.07, seed: 11, floor: 0.4 }));
  return L;
}
export function fgC(room) {
  const { maxCx, maxCy } = roomSize(room), f = 1.25, items = [];
  for (let x = 0; x < VIEW_W + maxCx * f; x += 480) items.push({ type: 'C_pier', x: x + 240, y: 272 + maxCy * f + 4, w: 480, h: 40, seed: 31 + x, base: 12 });
  return [{ kind: 'sprites', parallax: f, items }];
}

// Room dressing basics: marker lamps (WORLD 'L' posts / 'l' wall sconces) + C_hook_ring visuals at hooks.
export function cMarkers(base, o = {}) {
  const props = [];
  for (const m of base.markers || []) {
    if (m.kind === 'walllamp') props.push({ type: 'C_walllamp', x: m.x, y: m.y, side: m.wall, ...(o.walllamp || {}) });
    else if (m.kind === 'lamp') props.push({ type: 'C_streetlamp', x: m.x, y: m.y, h: 28, radius: 72, ...(o.lamp || {}) });
  }
  for (const h of base.hooks || []) props.push({ type: 'C_hook_ring', x: h.x, y: h.y - 10 });
  return props;
}
// Layer-space x for a parallax-f layer so the item sits at screen x X when the camera is at cx.
export const atL = (X, f, cx = 0) => X + cx * f;

export const district = {
  id: 'C',
  name: 'Lantern District',
  env: ENV_C,
  tileStyle: { kind: 'C_brick', seed: 3, windows: 0.26 },
  layers: layersC,
  fg: fgC,
  music: 'lantern',
};
