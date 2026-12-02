// District D — Rustfall Refinery kit (owner: district-D builder). Source of truth: references/user/ref4-rust-sunset.png.
// Red-orange sunset backlight, huge dark iron machinery rim-lit from the sky, boiler domes, stacks, giant pipes,
// gantries with hanging chains, black smoke columns, stone quay over reflective water, refinery haze.
import { registerTileStyle } from '../../engine/scene.js';
import { T } from '../../engine/physics.js';
import { hex, mixc, mulc, rampAt, hash2, valueNoise, hashStr, RNG } from '../../engine/pixel.js';
import { DP } from './D/props.js';
import { roomSize, VIEW_W } from './C.js';

// Black smoke column (animated steam volume) rising from (x, y), lit from the sunset behind.
export function blackSmoke(x, y, o = {}) {
  const w = o.w || 60, h = o.h || 150, f = o.parallax ?? 0.5;
  return { kind: 'steam', parallax: f, x: x - w * 0.4, y: y - h, w, h, src: [x, y], srcR: o.srcR || h * 0.85, scale: o.scale || 16,
    density: o.density ?? 1.05, speed: o.speed ?? 0.2, drift: o.drift || [-0.45, 0.9], light: o.light || [0.5, 0.6], seed: o.seed || 1,
    bright: o.bright ?? 1, soft: 0.12, alpha: o.alpha ?? 1, ramp: o.ramp || DP.smoke };
}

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
          const bh = 7, row = Math.floor(wy / bh), ry = wy - row * bh, bw = 13 + (row % 3 === 1 ? 4 : 0), off = (row & 1) * 6, bx = Math.floor((wx + off) / bw), rx = (wx + off) - bx * bw;
          v = 0.4 + (hash2(bx, row, seed) - 0.5) * 0.25 + (valueNoise(wx * 0.4, wy * 0.4, seed) - 0.5) * 0.14;
          if (ry === 0 || rx === 0) v = 0.08; else if (ry === 1) v += 0.16; else if (rx === 1) v += 0.06; else if (ry === bh - 1) v -= 0.12;
        } else {
          const ph = 8, pw = 16, row = Math.floor(wy / ph), ry = wy - row * ph, off = (row & 1) * 8, bx = Math.floor((wx + off) / pw), rx = (wx + off) - bx * pw;
          v = 0.3 + (hash2(bx, row, seed) - 0.5) * 0.12 + (valueNoise(wx * 0.15, wy * 0.3, seed) - 0.5) * 0.1;
          if (ry === 0) v = 0.08; else if (ry === 1) v += 0.14; else if (rx === 0) v = 0.1; else if (rx === 1) v += 0.06;
          if ((rx === 3 || rx === pw - 3) && (ry === 3)) v = 0.75;               // rivets
          if ((rx === 3 || rx === pw - 3) && ry === 4) v = 0.12;
          const streak = hash2(bx * 2 + (rx > 8 ? 1 : 0), row, seed + 3) < 0.35 && (rx === 3 || rx === pw - 3) && ry > 4;
          if (streak) ramp = rust, v = 0.45 - (ry - 4) * 0.04;
        }
        v -= Math.max(0, (depth * S + j) / (S * 3) - 0.35) * 0.4;
        pc.set(px + i, py + j, rampAt(ramp, v, px + i, py + j), { h: 0.6 });
      }
      if (!up) for (let i = 0; i < S; i++) { // sunset-lit lip
        const wx = tx * S + i;
        if (isStone) {
          const c0 = mixc(rampAt(stone, 0.75, px + i, py), rim, 0.45 + (hash2(wx >> 2, ty, 5) < 0.3 ? 0.2 : 0));
          pc.set(px + i, py, c0, { h: 1, n: [0, -0.9], e: mulc(rim, 0.12) });
          pc.set(px + i, py + 1, mixc(rampAt(stone, 0.6, px + i, py + 1), rim, 0.18), { h: 0.95 });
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
    } else if (t === T.ONEWAY) {
      for (let i = 0; i < S; i++) {
        pc.set(px + i, py, mixc(iron[6], rim, 0.4), { h: 1, n: [0, -0.8], e: mulc(rim, 0.08) });
        pc.set(px + i, py + 1, iron[(i & 1) ? 1 : 4], { h: 0.8 }); pc.set(px + i, py + 2, iron[(i & 1) ? 1 : 3], { h: 0.8 }); pc.set(px + i, py + 3, iron[2], { h: 0.6 });
        if (i % 8 === 2) for (let j = 4; j < 9; j++) pc.set(px + i, py + j, iron[2], { h: 0.6 });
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
  sky: { stops: ['#d4584c', '#ec7068', '#f27c90'], glow: { x: 0.58, y: 0.6, r: 0.4, color: '#ff9a7a', strength: 0.3 }, steps: 40 },
  fogColor: { top: '#b85a62', bottom: '#d87088' },
  bloom: { threshold: 0.85, strength: 0.45 },
  grade: { lift: [0.02, 0.0, 0.02], gamma: [1, 1, 1], gain: [1.02, 0.98, 1.0], saturation: 1.02, contrast: 1.06, exposure: 1.0 },
  post: { levels: 48, dither: 0.5, vignette: 0.38 },
  halo: 0.5, lightBands: 7, wallPenetration: 5,
};

// ------------------------------------------------------------------ parallax generators
function layersD(room) {
  const { maxCx, maxCy } = roomSize(room), seed = hashStr(room.id || 'D') % 9973, rng = new RNG(seed);
  const span = (f) => VIEW_W + maxCx * f, Y = (sy, f) => sy + maxCy * f;
  const L = [];
  { const f = 0.02, items = []; for (let x = rng.int(0, 60); x < span(f); x += rng.int(110, 200)) items.push({ type: 'D_cloud', x, y: Y(rng.int(50, 140), f), w: rng.int(90, 180), h: rng.int(26, 44), seed: seed + x });
    L.push({ kind: 'sprites', parallax: f, fog: 0.1, items }); }
  { const f = 0.04, items = []; for (let x = 0; x < span(f) + 300; x += 300) items.push({ type: 'D_refinery', x: x + 150, y: Y(228, f), w: 300, h: 110, seed: seed + x, base: 0.55 });
    L.push({ kind: 'sprites', parallax: f, fog: 0.35, items }); }
  L.push({ kind: 'fog', parallax: 0.06, y: Y(205, 0.06), h: 50, density: 0.5, color: '#f08a98', scale: 0.014, speed: 0.02, steps: 6, seed: 3 });
  { const f = 0.1, items = []; for (let x = 0; x < span(f) + 300; x += 260) items.push({ type: 'D_refinery', x: x + 130, y: Y(236, f), w: 280, h: 140, seed: seed * 3 + x, base: 0.3 });
    L.push({ kind: 'sprites', parallax: f, fog: 0.28, items }); }
  for (let x = rng.int(40, 140); x < span(0.12); x += rng.int(140, 260)) L.push(blackSmoke(x, Y(rng.int(120, 160), 0.12), { parallax: 0.12, w: 50, h: 120, seed: x, alpha: 1, ramp: ['#4a3040', '#5a3a4a', '#6c4656', '#7e5262', '#985e6c'] }));
  L.push({ kind: 'fog', parallax: 0.16, y: Y(200, 0.16), h: 70, mode: 'ground', density: 0.45, color: '#c86a7a', scale: 0.018, speed: 0.03, steps: 6, seed: 5 });
  { const f = 0.3, items = []; for (let x = 20; x < span(f); x += rng.int(90, 160)) {
      items.push({ type: 'D_stack', x, y: Y(250, f), w: rng.int(10, 18), h: rng.int(140, 230), seed: seed + x, rim: 0, ribbed: rng.chance(0.4) });
      items.push({ type: 'D_boiler', x: x + rng.int(30, 60), y: Y(250, f), w: rng.int(50, 80), h: rng.int(70, 110), seed: seed + x * 3, rim: 0 });
    }
    L.push({ kind: 'sprites', parallax: f, fog: 0.3, tint: [0.85, 0.8, 0.9, 1], items }); }
  for (let x = rng.int(20, 90); x < span(0.32); x += rng.int(160, 280)) L.push(blackSmoke(x, Y(rng.int(40, 90), 0.32), { parallax: 0.32, w: 70, h: 120, seed: x * 7 }));
  L.push({ kind: 'fog', parallax: 0.4, y: Y(210, 0.4), h: 60, mode: 'ground', density: 0.5, color: '#9a6a84', scale: 0.022, speed: 0.04, steps: 6, seed: 7 });
  { const f = 0.55, items = []; for (let x = 0; x < span(f); x += rng.int(150, 230)) {
      items.push({ type: 'D_machine', x: x + 40, y: Y(262, f), w: rng.int(60, 100), h: rng.int(40, 80), seed: seed + x * 5, rim: 1 });
      items.push({ type: 'D_boiler', x: x + 70, y: Y(262, f), w: rng.int(60, 90), h: rng.int(80, 120), seed: seed + x * 11, rim: 1 });
    }
    L.push({ kind: 'sprites', parallax: f, fog: 0.1, items }); }
  L.push({ kind: 'fog', parallax: 0.7, y: Y(222, 0.7), h: 50, mode: 'ground', density: 0.55, color: '#8a6680', scale: 0.025, speed: 0.05, steps: 6, seed: 9 });
  return L;
}
function fgD(room) {
  const { maxCx, maxCy } = roomSize(room), f = 1.3, items = [], rng = new RNG(7);
  for (let x = rng.int(40, 200); x < VIEW_W + maxCx * f; x += rng.int(260, 420))
    items.push({ type: 'D_pipe', x, y: 272 + maxCy * f + 6, w: 70, h: 40, thick: 12, path: [[0, 34], [24, 34], [24, 6], [70, 6]], rim: 1, tint: [0.18, 0.13, 0.17, 1] });
  return [{ kind: 'sprites', parallax: f, items }];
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
