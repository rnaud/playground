// District D — Rustfall Refinery kit (owner: district-D builder). Source of truth: references/user/ref4-rust-sunset.png.
// Red-orange sunset backlight, huge dark iron machinery rim-lit from the sky, boiler domes, stacks, giant pipes,
// gantries with hanging chains, black smoke columns, stone quay over reflective water, refinery haze.
import { registerTileStyle } from '../../engine/scene.js';
import { T } from '../../engine/physics.js';
import { hex, mixc, mulc, rampAt, hash2, valueNoise, hashStr, RNG } from '../../engine/pixel.js';
import { DP } from './D/props.js';
import { roomSize, VIEW_W } from './C.js';
import { smogBank, plume } from './C/smog.js';
import './D/dress.js';

// Black smoke column rising from (x, y), lit by the sunset behind (soft alpha plume with chunky puff edges, C/smog.js).
// o: {w, h, parallax, drift:[dx], seed, ramp (5 colours dark->light), density, alpha, hard}
export function blackSmoke(x, y, o = {}) {
  const ramp = o.ramp || ['#0d1314', '#161a1f', '#20232b', '#20232b', '#745364']; // R2-style #8: 3 flat steps, #745364 underside
  return plume({ x, y, h: o.h || 150, w1: (o.w || 60) * 0.7, w0: o.w0, parallax: o.parallax ?? 0.5, drift: [o.drift ? o.drift[0] : -0.45, 0],
    seed: o.seed || 1, scale: o.scale || 15, speed: o.speed ?? 0.22, density: (o.density ?? 1.05) * (o.alpha ?? 1), hard: o.hard ?? 0.55,
    dark: ramp[0], light: ramp[3], hi: ramp[4], ldir: o.ldir || [0.35, 1], levels: 8, maxA: o.maxA ?? 0.95, fade: o.fade ?? 0.5 });
}
// Sunset haze bank (pink-violet) for D rooms.
export function haze(o = {}) {
  return smogBank({ edge: 10, puff: 60, density: 0.55, maxA: 0.7, top: '#9a5a6c', bot: '#e08a8c', hi: '#ffb89a', scale: 0.02, speed: 0.03, floor: 0.25, ...o });
}
// Rim + lamp response for near parallax layers (engine lit-layer option): sunset from the upper right / behind.
export const D_RIM = { color: '#ffb08a', dir: [0.75, -0.65], k: 0.35 };

// ------------------------------------------------------------------ tile style
// D_iron: riveted dark iron plates with rust streaks and a sunset-lit grating lip. Rows >= st.stoneRow (or
// all rows when st.stone === true) use the stone quay look instead.
registerTileStyle('D_iron', (pc, m, ox, oy, st) => {
  const S = m.size, iron = DP.iron, rust = DP.rust, stone = DP.stone, rim = DP.rim;
  const tx0 = Math.floor(ox / S), ty0 = Math.floor(oy / S), tx1 = Math.ceil((ox + pc.w) / S), ty1 = Math.ceil((oy + pc.h) / S);
  const solid = (x, y) => m.get(x, y) === T.SOLID, seed = st.seed || 4;
  for (let ty = ty0; ty < ty1; ty++) for (let tx = tx0; tx < tx1; tx++) {
    const t = m.get(tx, ty), px = tx * S - ox, py = ty * S - oy;
    if (t === T.SOLID) {
      const up = solid(tx, ty - 1), dn = ty + 1 >= m.h || solid(tx, ty + 1);
      const isStone = st.stone === true || (st.stoneRow !== undefined && ty >= st.stoneRow);
      let depth = 0; for (let k = 1; k < 5; k++) if (solid(tx, ty - k)) depth++; else break;
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const wx = tx * S + i, wy = ty * S + j;
        let v, ramp = iron;
        if (isStone) {
          ramp = stone;
          // ashlar courses of varied height, blocks of varied width, chipped arrises, rust-stained blocks,
          // a projecting cornice course every 64 px (dentils + under-shadow)
          const band = Math.floor(wy / 64), by = wy - band * 64;
          if (by < 6 && depth >= 1) { // cornice
            v = by === 0 ? 0.78 : by === 1 ? 0.6 : by === 4 ? 0.12 : by === 5 ? 0.05 : 0.42 + ((wx % 6) < 3 && by >= 2 && by <= 3 ? -0.18 : 0);
          } else {
            const rowH = [7, 9, 7, 6, 8][((band * 5 + Math.floor((by) / 8)) % 5 + 5) % 5];
            const row = Math.floor(wy / 8), ry = wy - row * 8, off = Math.floor(hash2(row, 1, seed) * 20);
            const bwid = 10 + Math.floor(hash2(Math.floor((wx + off) / 16), row, seed + 1) * 3) * 4, bx = Math.floor((wx + off) / bwid), rx = (wx + off) - bx * bwid;
            const r = hash2(bx, row, seed);
            v = 0.42 + (r - 0.5) * 0.3 + (valueNoise(wx * 0.4, wy * 0.4, seed) - 0.5) * 0.12;
            if (ry === 0 || rx === 0) v = 0.08; else if (ry === 1) v += 0.16; else if (rx === 1) v += 0.07; else if (ry === 7) v -= 0.14; else if (rx === bwid - 1) v -= 0.08;
            if (r > 0.86 && ry > 1) v -= 0.14;                                     // dark weathered block
            if ((ry === 1 && rx === 1 || ry === 6 && rx === bwid - 2) && hash2(bx, row, seed + 4) < 0.4) v = 0.08; // chipped corner
            if (r < 0.035 && ry > 1 && rx > 1) { ramp = rust; v = 0.26 + (ry / 8) * 0.08; }   // rust-stained block
            if (rowH === 6 && hash2(wx >> 2, row, seed + 9) < 0.04) v -= 0.25;          // crack
          }
          // iron pipes bolted onto deep stone walls
          const pcol = Math.floor(wx / 96), pxl = wx - pcol * 96 - Math.floor(hash2(pcol, 2, seed) * 70) - 10;
          if (depth >= 2 && hash2(pcol, 3, seed) < 0.45 && pxl >= 0 && pxl < 4) {
            ramp = iron; v = [0.55, 0.42, 0.3, 0.12][pxl] + ((wy % 24) < 2 ? 0.25 : 0);
          }
        } else {
          const ph = 8, pw = 16, row = Math.floor(wy / ph), ry = wy - row * ph, off = (row & 1) * 8, bx = Math.floor((wx + off) / pw), rx = (wx + off) - bx * pw;
          v = 0.3 + (hash2(bx, row, seed) - 0.5) * 0.12 + (valueNoise(wx * 0.15, wy * 0.3, seed) - 0.5) * 0.1;
          if (ry === 0) v = 0.08; else if (ry === 1) v += 0.14; else if (rx === 0) v = 0.1; else if (rx === 1) v += 0.06;
          if ((rx === 3 || rx === pw - 3) && (ry === 3)) v = 0.75;               // rivets
          if ((rx === 3 || rx === pw - 3) && ry === 4) v = 0.12;
          // irregular rust: long drips that start under a random rivet row and fade downward (no regular dash motif)
          const sc = Math.floor(wx / 5), sh = hash2(sc, 7, seed + 3), y0 = Math.floor(hash2(sc, 8, seed + 3) * 160), ln = 12 + Math.floor(hash2(sc, 9, seed) * 40);
          const dy = ((wy - y0) % 200 + 200) % 200;
          if (sh < 0.05 && (wx % 5) === 2 && dy < ln) { ramp = rust; v = 0.42 - (dy / ln) * 0.22; }
          else if (sh < 0.05 && (wx % 5) === 3 && dy < ln * 0.6) { ramp = rust; v = 0.3 - (dy / ln) * 0.15; }
        }
        v = Math.max(isStone ? 0.2 : 0.16, v - Math.max(0, (depth * S + j) / (S * 3) - 0.35) * 0.25); // never a black hole
        pc.set(px + i, py + j, rampAt(ramp, v, px + i, py + j), { h: 0.6 });
      }
      if (!up) for (let i = 0; i < S; i++) { // sunset-lit lip
        const wx = tx * S + i;
        if (isStone) {
          const c0 = mixc(hex('#3d3f54'), rim, 0.3 + (hash2(wx >> 2, ty, 5) < 0.3 ? 0.2 : 0));
          pc.set(px + i, py, c0, { h: 1, n: [0, -0.9], e: mulc(rim, 0.12) });
          pc.set(px + i, py + 1, mixc(hex('#3d3f54'), hex('#28312e'), 0.5), { h: 0.95 });
        } else {
          pc.set(px + i, py, mixc(iron[7], rim, 0.5), { h: 1, n: [0, -0.9], e: mulc(rim, 0.12) });
          pc.set(px + i, py + 1, iron[5], { h: 0.95 });
          pc.set(px + i, py + 2, (wx & 1) ? iron[1] : iron[4], { h: 0.8 });
          pc.set(px + i, py + 3, (wx & 1) ? iron[1] : iron[3], { h: 0.8 });
          pc.set(px + i, py + 4, iron[0], { h: 0.6 });
        }
      }
      if (!dn) for (let j = S - 3; j < S; j++) for (let i = 0; i < S; i++) pc.tint(px + i, py + j, 0.55);
      if (!(tx === 0 || solid(tx - 1, ty))) for (let j = 0; j < S; j++) pc.set(px, py + j, mixc(iron[5], rim, 0.25), { h: 1, n: [-0.8, 0] });
      if (!(tx === m.w - 1 || solid(tx + 1, ty))) for (let j = 0; j < S; j++) pc.set(px + S - 1, py + j, mixc(iron[5], rim, 0.25), { h: 1, n: [0.8, 0] });
    } else if (t === T.ONEWAY) { // 3 px deck + 1 px sunset lip + dark underside, strut bracket every 32 px
      for (let i = 0; i < S; i++) {
        const wx = tx * S + i;
        pc.set(px + i, py, hex('#ffb08a'), { h: 1, n: [0, -0.9], e: mulc(rim, 0.18) });
        pc.set(px + i, py + 1, (wx % 4) ? iron[5] : iron[3], { h: 0.9 });
        pc.set(px + i, py + 2, iron[4], { h: 0.8 }); pc.set(px + i, py + 3, iron[3], { h: 0.8 });
        pc.set(px + i, py + 4, iron[0], { h: 0.6 });
        const m32 = wx % 32;
        if (m32 < 7) pc.set(px + i, py + 5 + m32, iron[m32 === 0 ? 4 : 2], { h: 0.6 });
        if (m32 === 0) for (let j = 5; j < 12; j++) pc.set(px + i, py + j, iron[3], { h: 0.6 });
      }
    } else if (t === T.SPIKE) {
      for (let k = 0; k < S; k += 4) for (let j = 0; j < 8; j++) { const w = Math.floor((8 - j) / 3); for (let i = -w; i <= w; i++) pc.set(px + k + 2 + i, py + S - 1 - j, i > 0 ? mixc(iron[6], rim, 0.4) : iron[2], { h: 0.8 }); }
    } else if (t === T.LADDER) {
      for (let j = 0; j < S; j++) { pc.set(px + 3, py + j, iron[4]); pc.set(px + 12, py + j, iron[3]); if (j % 4 === 1) for (let i = 4; i < 12; i++) pc.set(px + i, py + j, mixc(iron[5], rim, 0.2)); }
    }
  }
});

// ------------------------------------------------------------------ env
export const ENV_D = {
  ambient: { sky: '#8c92b8', ground: '#4a3a4c', strength: 1.0 },
  sky: { stops: ['#c8636c', '#e06a66', '#ff785b'], glow: { x: 0.58, y: 0.62, r: 0.22, color: '#ffb08a', strength: 0.3 }, steps: 18 }, // banded #c8636c -> #ff785b (R2-style #9; renderer takes 3 stops)
  fogColor: { top: '#b85a62', bottom: '#d87088' },
  bloom: { threshold: 0.85, strength: 0.45 },
  grade: { lift: [0.02, 0.0, 0.02], gamma: [1, 1, 1], gain: [1.02, 0.98, 1.0], saturation: 1.02, contrast: 1.06, exposure: 1.0 },
  post: { levels: 48, dither: 0.5, vignette: 0.38 },
  halo: 0.5, lightBands: 7, wallPenetration: 5,
};

// ------------------------------------------------------------------ parallax generators
// opts: {stacks (true), machines (true), sy (shift screen y), seed}
export function layersD(room, opts = {}) {
  const { maxCx, maxCy } = roomSize(room), seed = (opts.seed ?? hashStr(room.id || 'D')) % 9973, rng = new RNG(seed);
  const span = (f) => VIEW_W + maxCx * f, Y = (sy, f) => sy + (opts.sy || 0) + maxCy * f;
  const L = [];
  { const f = 0.02, items = []; for (let x = rng.int(0, 60); x < span(f); x += rng.int(110, 200)) items.push({ type: 'D_cloud', x, y: Y(rng.int(50, 140), f), w: rng.int(90, 180), h: rng.int(26, 44), seed: seed + x });
    L.push({ kind: 'sprites', parallax: f, fog: 0.1, items }); }
  { const f = 0.04, items = []; for (let x = 0; x < span(f) + 300; x += 300) items.push({ type: 'D_refinery', x: x + 150, y: Y(228, f), w: 300, h: 110, seed: seed + x, base: 0.55 });
    L.push({ kind: 'sprites', parallax: f, fog: 0.35, items }); }
  L.push(haze({ parallax: 0.06, y: Y(200, 0.06), h: 60, density: 0.45, maxA: 0.55, top: '#c86a78', bot: '#f29a98', hi: '#ffc0a0', seed: 3 }));
  { const f = 0.1, items = []; for (let x = 0; x < span(f) + 300; x += 260) items.push({ type: 'D_refinery', x: x + 130, y: Y(236, f), w: 280, h: 140, seed: seed * 3 + x, base: 0.3 });
    L.push({ kind: 'sprites', parallax: f, fog: 0.28, items }); }
  for (let x = rng.int(40, 140); x < span(0.12); x += rng.int(140, 260)) L.push(blackSmoke(x, Y(rng.int(120, 160), 0.12), { parallax: 0.12, w: 54, h: 130, seed: x, alpha: 0.8, hard: 0.35, ramp: ['#5a3a4a', '#6c4656', '#7e5262', '#985e6c', '#b87478'] }));
  L.push(haze({ parallax: 0.16, y: Y(196, 0.16), h: 70, density: 0.5, maxA: 0.6, top: '#a8606e', bot: '#d87c88', seed: 5 }));
  if (opts.stacks !== false) { const f = 0.3, items = []; for (let x = 20; x < span(f); x += rng.int(90, 160)) {
      items.push({ type: 'D_stack', x, y: Y(250, f), w: rng.int(10, 18), h: rng.int(140, 230), seed: seed + x, rim: 0, ribbed: rng.chance(0.4) });
      items.push({ type: 'D_boiler', x: x + rng.int(30, 60), y: Y(250, f), w: rng.int(50, 80), h: rng.int(70, 110), seed: seed + x * 3, rim: 0 });
    }
    L.push({ kind: 'sprites', parallax: f, fog: 0.3, tint: [0.85, 0.8, 0.9, 1], rim: { ...D_RIM, k: 0.3 }, items }); }
  for (let x = rng.int(20, 90); x < span(0.32); x += rng.int(160, 280)) L.push(blackSmoke(x, Y(rng.int(40, 90), 0.32), { parallax: 0.32, w: 74, h: 130, seed: x * 7 }));
  L.push(haze({ parallax: 0.4, y: Y(212, 0.4), h: 56, density: 0.5, maxA: 0.6, top: '#8a5a72', bot: '#b87486', seed: 7 }));
  if (opts.machines !== false) { const f = 0.55, items = []; for (let x = 0; x < span(f); x += rng.int(150, 230)) {
      items.push({ type: 'D_machine', x: x + 40, y: Y(262, f), w: rng.int(60, 100), h: rng.int(40, 80), seed: seed + x * 5, rim: 1 });
      items.push({ type: 'D_boiler', x: x + 70, y: Y(262, f), w: rng.int(60, 90), h: rng.int(80, 120), seed: seed + x * 11, rim: 1 });
    }
    L.push({ kind: 'sprites', parallax: f, fog: 0.1, lit: 0.4, rim: D_RIM, items }); }
  L.push(haze({ parallax: 0.7, y: Y(226, 0.7), h: 44, density: 0.5, maxA: 0.6, top: '#7a5470', bot: '#a86a80', hi: '#e89a90', seed: 9 }));
  return L;
}
export function fgD(room) {
  // Near silhouettes, varied (R2-style #10: no repeated stamp): low pipe runs of different shapes and sizes along the
  // bottom edge and chains hanging into the top edge, irregularly spaced, dark #0d1314 with a sunset rim.
  const { maxCx, maxCy } = roomSize(room), f = 1.3, items = [], rng = new RNG(hashStr(room.id || 'D') % 997 + 7), T = [0.09, 0.08, 0.1, 1];
  const bot = 272 + maxCy * f + 6, top = maxCy * f;
  for (let x = rng.int(60, 260), k = 0; x < VIEW_W + maxCx * f; x += rng.int(300, 560), k++) {
    const kind = 2, th = rng.int(9, 15); // chains only: low pipe silhouettes read as black floor holes (R2-style #10)
    if (kind === 0) { const w = rng.int(50, 110), h = rng.int(26, 50); items.push({ type: 'D_pipe', x, y: bot, w, h, thick: th, path: [[0, h - 6], [w * 0.4, h - 6], [w * 0.4, 6], [w, 6]], rim: 1, tint: T }); }
    else if (kind === 1) { const h = rng.int(30, 60); items.push({ type: 'D_pipe', x, y: bot, w: th + 4, h, thick: th, path: [[th / 2 + 2, 0], [th / 2 + 2, h]], rim: 1, flange: 12, tint: T }); }
    else items.push({ type: 'D_chain', x, y: top - 4, len: rng.int(30, 70), seed: k, hook: rng.chance(0.5), tint: T });
  }
  return [{ kind: 'sprites', parallax: f, items }];
}
export function dMarkers(base, o = {}) {
  const props = [];
  for (const m of base.markers || []) {
    if (m.kind === 'walllamp') props.push({ type: 'D_walllamp', x: m.x, y: m.y, side: m.wall, ...(o.walllamp || {}) });
    else if (m.kind === 'lamp') props.push({ type: 'D_lamppost', x: m.x, y: m.y, ...(o.lamp || {}) });
  }
  for (const h of base.hooks || []) props.push({ type: 'C_hook_ring', x: h.x, y: h.y - 10 });
  return props;
}

export const district = {
  id: 'D',
  name: 'Rustfall Refinery',
  env: ENV_D,
  tileStyle: { kind: 'D_iron', seed: 4 },
  layers: layersD,
  fg: fgD,
  music: 'rustfall',
};

// ------------------------------------------------------------------ interior helpers (R2-style #1)
// Iron plugs behind side doorways of enclosed rooms, so a door opening never shows a flat sky rectangle.
export function doorPlugs(base, o = {}) {
  const W = (base.size?.tw || 30) * 16, out = [];
  for (const d of base.doors || []) {
    if (d.side !== 'L' && d.side !== 'R') continue;
    if (o.skip && o.skip.includes(d.to)) continue;
    out.push({ type: 'D_backwall', x: d.side === 'L' ? 0 : W - 16, y: (d.at - 1) * 16, w: 16, h: 48, seed: d.at * 7 + 3, ribEvery: 0, girder: false, z: -46 });
  }
  return out;
}
// Low violet floor haze strip (#745364 -> #7c586c) standing on a floor line: a D_haze front prop.
export function floorHaze(y, x0, x1, o = {}) {
  return { type: 'D_haze', x: x0, y: y - (o.h || 8), w: x1 - x0, h: o.h || 8, seed: o.seed ?? 21 };
}
// Sunset interior ambient: violet sky fill, warm floor bounce. Keeps median luminance near ref4.
export const AMB_D_IN = { sky: '#9a8aa8', ground: '#8a5a5a', strength: 0.95 };
