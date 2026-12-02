// District C — Lantern District kit (owner: district-C builder). Source of truth: references/user/ref3-lantern-city.png.
// Night gothic-industrial city: dense facades with warm windows, green lancets, bridges on columns with
// string lights, smoking chimneys, far towers with red beacons, glowing teal smog rising from below.
import { registerTileStyle } from '../../engine/scene.js';
import { T } from '../../engine/physics.js';
import { bricks, hex, mulc, rampAt, hash2, valueNoise, hashStr, RNG } from '../../engine/pixel.js';
import { CP } from './C/props.js';

// ------------------------------------------------------------------ helpers for room/layer authors
export const VIEW_W = 480, VIEW_H = 270;
export function roomSize(room) {
  const W = (room.tiles?.[0]?.length || 30) * 16, H = room.height ?? (room.tiles?.length || 17) * 16;
  return { W, H, maxCx: Math.max(0, W - VIEW_W), maxCy: Math.max(0, H - VIEW_H) };
}
// Animated smoke plume (steam volume) rising from (x, y) in a layer of parallax f.
export function smokeLayer(x, y, o = {}) {
  const w = o.w || 46, h = o.h || 110, f = o.parallax ?? 0.5;
  return { kind: 'steam', parallax: f, x: x - w * 0.35, y: y - h, w, h, src: [x, y], srcR: o.srcR || h * 0.9, scale: o.scale || 14,
    density: o.density ?? 1.05, speed: o.speed ?? 0.25, drift: o.drift || [-0.35, 0.9], light: o.light || [-0.4, 0.9], seed: o.seed || 1,
    bright: o.bright ?? 1, soft: 0.15, alpha: o.alpha ?? 1,
    ramp: o.ramp || ['#0d3f35', '#14503f', '#1d6252', '#2a7563', '#3c8c78'] };
}

// ------------------------------------------------------------------ tile styles
// C_brick: soot-dark green brick with riveted iron walkway caps; deep walls carry occasional lit windows.
function cBrick(pc, m, ox, oy, st, roofs) {
  const S = m.size;
  const ramp = (st.ramp || ['#010a06', '#03140d', '#062017', '#0a2d21', '#103c2d', '#184c3a']).map(hex);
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
      for (let j = 0; j < S; j++) { const wx = tx * S; for (let i = 0; i < S; i++) if (((wx + i) % 48) === 0) { pc.set(px + i, py + j, ramp[4], { h: 0.8 }); pc.set(px + i + 1, py + j, ramp[0], { h: 0.4 }); } }
      // depth: lit windows in deep wall (like tenement facades in ref3)
      let depth = 0; for (let k = 1; k < 5; k++) if (solid(tx, ty - k)) depth++; else break;
      if (!roofs && depth >= 1 && (st.windows ?? 0.18) > 0 && tx > 0 && solid(tx - 1, ty) && solid(tx + 1, ty)) {
        const r = hash2(tx, ty, st.seed || 3);
        if (r < (st.windows ?? 0.18)) {
          const warm = hash2(tx, ty, 8) < 0.85, c = warm ? CP.warm : CP.green, core = warm ? CP.warmCore : CP.greenCore;
          for (let j = 0; j < 7; j++) for (let i = 0; i < 6; i++) {
            const fr = i === 0 || i === 5 || j === 0 || j === 6;
            if (fr) pc.set(px + 5 + i, py + 4 + j, ramp[4], { h: 0.7 });
            else { const cc = j >= 4 ? core : (i === 2 || i === 3) && j === 3 ? mulc(c, 0.5) : c; pc.set(px + 5 + i, py + 4 + j, cc, { h: 0.2, e: mulc(cc, 1.1) }); }
          }
        } else if (r < (st.windows ?? 0.18) * 2.2) {
          for (let j = 1; j < 6; j++) for (let i = 1; i < 5; i++) pc.set(px + 5 + i, py + 4 + j, ramp[0], { h: 0.2 });
        }
      }
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const d = (depth * S + j) / (S * 3); if (d > 0.3) pc.tint(px + i, py + j, 1 - Math.min(0.45, (d - 0.3) * 0.4)); }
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
    } else if (t === T.ONEWAY) { // iron grating walkway
      for (let i = 0; i < S; i++) {
        pc.set(px + i, py, rampAt(iron, 0.85, px + i, py), { h: 1, n: [0, -0.8] });
        pc.set(px + i, py + 1, iron[(i & 1) ? 2 : 4], { h: 0.8 });
        pc.set(px + i, py + 2, iron[1], { h: 0.6 });
        if (i % 8 === 1) for (let j = 3; j < 7; j++) pc.set(px + i, py + j, iron[2 + (j === 3)], { h: 0.6 });
        if ((i + 4) % 8 < 2 && i % 8 !== 1) pc.set(px + i, py + 3 + ((i + 4) % 8), iron[2], { h: 0.6 });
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
function layersC(room) {
  const { W, maxCx, maxCy } = roomSize(room), seed = hashStr(room.id || 'C') % 9973, rng = new RNG(seed);
  const span = (f) => VIEW_W + maxCx * f, Y = (sy, f) => sy + maxCy * f;
  const L = [];
  // far skyscrapers with red beacons
  { const f = 0.03, items = []; for (let x = rng.int(0, 40); x < span(f) + 40; x += rng.int(55, 120)) items.push({ type: 'C_tower', x, y: Y(232, f), w: rng.int(26, 56), h: rng.int(150, 250), seed: seed + x, lit: 0.06 });
    L.push({ kind: 'sprites', parallax: f, fog: 0.5, items }); }
  L.push({ kind: 'fog', parallax: 0.05, y: Y(180, 0.05), h: 70, density: 0.45, color: '#1d6b5a', scale: 0.012, speed: 0.02, steps: 6, seed: 3 });
  // distant city mass
  { const f = 0.1, items = []; for (let x = -20; x < span(f) + 20; x += 220) items.push({ type: 'C_cluster', x: x + 120, y: Y(212, f), w: 240, h: 150, seed: seed * 3 + x, floorH: 6, bay: 4, lit: 0.14, count: 13, minW: 14, maxW: 30, tone: 0.06, spires: 0.35 });
    L.push({ kind: 'sprites', parallax: f, fog: 0.42, items }); }
  for (let x = rng.int(40, 160); x < span(0.12); x += rng.int(160, 300)) L.push(smokeLayer(x, Y(rng.int(90, 120), 0.12), { parallax: 0.12, h: 100, w: 44, seed: x, alpha: 0.85, ramp: ['#0f463b', '#165244', '#1d5f4f', '#25695a', '#2e7563'] }));
  L.push({ kind: 'fog', parallax: 0.16, y: Y(150, 0.16), h: 90, mode: 'ground', density: 0.42, color: '#226e5d', scale: 0.016, speed: 0.03, steps: 6, seed: 5 });
  // bridge on columns
  { const f = 0.25, items = []; for (let x = 0; x < span(f); x += 480) items.push({ type: 'C_bridge', x: x + 240, y: Y(270, f), w: 480, h: 175, deck: 22, span: 64, colW: 7, seed: seed + x, lampEvery: 32 });
    L.push({ kind: 'sprites', parallax: f, fog: 0.3, items }); }
  { const f = 0.3, items = []; for (let x = 60; x < span(f); x += rng.int(200, 320)) items.push({ type: 'C_cluster', x, y: Y(236, f), w: 150, h: 130, seed: seed * 5 + x, floorH: 7, bay: 5, lit: 0.22, count: 7, tone: 0.03 });
    L.push({ kind: 'sprites', parallax: f, fog: 0.24, items }); }
  L.push({ kind: 'fog', parallax: 0.35, y: Y(175, 0.35), h: 80, mode: 'ground', density: 0.5, color: '#2e7a68', scale: 0.02, speed: 0.04, steps: 6, seed: 7 });
  // mid district
  { const f = 0.5, items = []; for (let x = 0; x < span(f); x += 180) items.push({ type: 'C_cluster', x: x + rng.int(60, 120), y: Y(262, f), w: 200, h: 200, seed: seed * 7 + x, floorH: 9, bay: 6, lit: 0.32, count: 6, minW: 26, maxW: 52, minH: 90, spires: 0.3, arched: 0.25 });
    L.push({ kind: 'sprites', parallax: f, fog: 0.12, items }); }
  for (let x = rng.int(30, 120); x < span(0.5); x += rng.int(150, 260)) L.push(smokeLayer(x, Y(rng.int(80, 110), 0.5), { parallax: 0.5, h: 110, w: 50, seed: x * 3, ramp: ['#0c3c33', '#145046', '#1e6555', '#2c7a66', '#3f927d'] }));
  L.push({ kind: 'fog', parallax: 0.62, y: Y(196, 0.62), h: 70, mode: 'ground', density: 0.75, color: '#449d88', scale: 0.024, speed: 0.05, steps: 6, seed: 9 });
  L.push({ kind: 'fog', parallax: 0.85, y: Y(222, 0.85), h: 46, mode: 'ground', density: 0.85, color: '#62d5c0', scale: 0.03, speed: 0.07, steps: 5, seed: 11 });
  return L;
}
function fgC(room) {
  const { maxCx, maxCy } = roomSize(room), f = 1.25, items = [];
  for (let x = 0; x < VIEW_W + maxCx * f; x += 480) items.push({ type: 'C_pier', x: x + 240, y: 272 + maxCy * f + 4, w: 480, h: 40, seed: 31 + x, base: 12 });
  return [{ kind: 'sprites', parallax: f, items }];
}

export const district = {
  id: 'C',
  name: 'Lantern District',
  env: ENV_C,
  tileStyle: { kind: 'C_brick', seed: 3, windows: 0.16 },
  layers: layersC,
  fg: fgC,
  music: 'lantern',
};
