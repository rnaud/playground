// game/districts/B.js — District B "Reliquary Gate / Undervault" kit (owner: district-B).
// Look: references/user/ref2-vault-gate.png — dim green-teal gothic-mechanical hall, huge banded columns,
// cyan rectangular wall lamps as the only strong lights, darkness between them, black under-floor void.
import { registerTileStyle } from '../../engine/scene.js';
import { T } from '../../engine/physics.js';
import { rampAt, hash2, fbm, valueNoise, clamp, hex } from '../../engine/pixel.js';
import { BPAL } from './B/props.js';
import './B/machines.js';

// ------------------------------------------------------------------ environment presets
const BASE_ENV = {
  ambient: { sky: '#e0f4ec', ground: '#7aa49a', strength: 0.95 },
  sky: { stops: ['#010604', '#05160d', '#020805'], glow: null, steps: 32 },
  fogColor: { top: '#0d301e', bottom: '#113120' },
  water: null, godrays: null,
  bloom: { threshold: 0.62, strength: 0.75 },
  grade: { lift: [0.0, 0.008, 0.006], gamma: [1.02, 0.98, 1.0], gain: [0.88, 1.0, 1.04], saturation: 1.0, contrast: 1.1, exposure: 1.0 },
  post: { levels: 40, dither: 0.5, vignette: 0.55 },
  halo: 0.75, lightBands: 6, wallPenetration: 6,
};
export const ENVS = {
  gate: BASE_ENV,                                                           // Reliquary Gate halls
  deep: { ...BASE_ENV, ambient: { sky: '#d0ece2', ground: '#6a948a', strength: 0.82 }, post: { levels: 36, dither: 0.5, vignette: 0.65 } },  // Undervault
  choir: { ...BASE_ENV, ambient: { sky: '#d8f4ec', ground: '#709e94', strength: 0.9 }, bloom: { threshold: 0.55, strength: 0.9 }, halo: 0.9 }, // Choir Engine arena
};

// ------------------------------------------------------------------ tile style: B_vaultstone
// Large carved green stone blocks with engraved linework, riveted iron bands, lit top edge,
// and a fade to the black under-floor void with distance from open space.
registerTileStyle('B_vaultstone', (pc, m, ox, oy, st) => {
  const S = m.size, ramp = st.ramp || BPAL.stone, iron = BPAL.iron, seed = st.seed || 5;
  const bh = st.bh || 8, bandEvery = st.bandEvery ?? 6, fade0 = st.fade0 ?? 14, fadeLen = st.fadeLen ?? 16;
  const solidAt = (tx, ty) => { if (ty >= m.h || ty < 0) return true; const t = m.get(tx, ty); return t === T.SOLID; };
  const tx0 = Math.floor(ox / S), ty0 = Math.floor(oy / S), tx1 = Math.ceil((ox + pc.w) / S), ty1 = Math.ceil((oy + pc.h) / S);
  for (let ty = ty0; ty < ty1; ty++) for (let tx = tx0; tx < tx1; tx++) {
    const t = m.get(tx, ty), px = tx * S - ox, py = ty * S - oy;
    if (t === T.SOLID) {
      // open tiles nearby (for depth fade)
      const open = [];
      for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (!solidAt(tx + i, ty + j)) open.push([(tx + i) * S, (ty + j) * S]);
      const up = solidAt(tx, ty - 1), dn = solidAt(tx, ty + 1), lf = solidAt(tx - 1, ty), rt = solidAt(tx + 1, ty);
      let underFloor = false; for (let k = ty - 1; k >= 0 && !underFloor; k--) if (!solidAt(tx, k)) underFloor = true;
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const wx = tx * S + i, wy = ty * S + j;
        let d = 99;
        for (const [ax, ay] of open) { const dx = Math.max(ax - wx, 0, wx - (ax + S - 1)), dy = Math.max(ay - wy, 0, wy - (ay + S - 1)); d = Math.min(d, Math.max(dx, dy)); }
        let f = d <= fade0 ? 1 : Math.max(0, 1 - (d - fade0) / fadeLen);
        if (!underFloor) f = Math.max(f, 0.62);                              // ceilings / wall cores stay dressed masonry
        if (f <= 0) { pc.set(px + i, py + j, hex('#000201'), { h: 0.3 }); continue; }
        const row = Math.floor(wy / bh), ry = wy - row * bh;
        let v, n = [0, 0], col;
        if (bandEvery && (row % bandEvery) === bandEvery - 1 && d > 14) {          // riveted iron band
          v = 0.38 + (fbm(wx * 0.2, wy * 0.3, 2, seed) - 0.5) * 0.12;
          if (ry === 0) v += 0.28; else if (ry === bh - 1) v -= 0.3; else if (ry === (bh >> 1) && wx % 8 === 3) v += 0.35; else if (ry === (bh >> 1) + 1 && wx % 8 === 4) v -= 0.2;
          col = rampAt(iron, v * f, px + i, py + j);
        } else {
          const bw = 20 + Math.floor(hash2(row, 1, seed) * 12), off = Math.floor(hash2(row, 2, seed) * bw);
          const bi = Math.floor((wx + off) / bw), bx = wx + off - bi * bw;
          v = 0.42 + hash2(bi, row, seed) * 0.12 + (fbm(wx * 0.11, wy * 0.11, 3, seed) - 0.5) * 0.2;
          if (ry === 0 || bx === 0) v -= 0.32; else if (ry === 1 || bx === 1) v += 0.12; else if (ry === bh - 1) v -= 0.07;
          // engraved linework: inset frame + occasional vertical double line
          const hk = hash2(bi, row, seed + 7);
          if (hk < 0.28 && bh >= 8) { if ((ry === 2 && bx >= 2 && bx <= bw - 3) || (bx === 2 && ry >= 2 && ry <= bh - 3)) v -= 0.14; if ((ry === bh - 3 && bx >= 2 && bx <= bw - 3) || (bx === bw - 3 && ry >= 2 && ry <= bh - 3)) v += 0.07; }
          else if (hk < 0.4 && (bx === (bw >> 1) || bx === (bw >> 1) + 2) && ry > 1 && ry < bh - 1) v -= 0.12;
          if (hash2(wx, wy, seed) < 0.03) v -= 0.1;
          v -= Math.max(0, valueNoise(wx * 0.4, wy * 0.03, seed + 3) - 0.74) * 0.6;
          v += d < 22 ? 0.12 * (1 - d / 22) : 0;                          // faces near open space catch light
          col = rampAt(ramp, v * (0.35 + 0.65 * f), px + i, py + j);
        }
        if (ry === 0) n = [0, 0.4]; else if (ry === 1) n = [0, -0.4];
        // exposed faces
        if (!up && j < 4) {
          const seam = wx % 23 === 0;
          col = j === 0 ? hex(seam ? '#27705a' : '#3b8972') : j === 1 ? hex('#1c5842') : j === 2 ? hex(seam ? '#0a2a18' : '#10412b') : hex('#0a2a18');
          n = [0, j === 0 ? -0.9 : j === 3 ? 0.5 : -0.3];
        } else if (!up && j < 6) col = col.map((c) => c * (j === 4 ? 0.55 : 0.78));
        if (!dn && j >= S - 3) col = col.map((c) => c * (0.6 - (j - S + 3) * 0.12));
        if (!lf && i === 0) { col = col.map((c) => c * 1.35); n = [-0.7, n[1]]; }
        if (!rt && i === S - 1) { col = col.map((c) => c * 0.5); n = [0.7, n[1]]; }
        pc.set(px + i, py + j, col, { h: !up && j < 4 ? 1 : 0.7, n });
      }
    } else if (t === T.ONEWAY) {                                          // plank walkway on an iron grating, lit lip
      const lEnd = m.get(tx - 1, ty) !== T.ONEWAY, rEnd = m.get(tx + 1, ty) !== T.ONEWAY;
      const wood = [hex('#0c0805'), hex('#2a1c10'), hex('#4a3420'), hex('#6e5030'), hex('#9a7a50')];
      for (let i = 0; i < S; i++) {
        const wx = tx * S + i, seam = wx % 19 === 0;
        pc.set(px + i, py, rampAt(ramp, 0.86, px + i, py), { h: 1, n: [0, -0.9] });                 // cold lit lip
        pc.set(px + i, py + 1, seam ? wood[1] : wood[3], { h: 1, n: [0, -0.5] });
        pc.set(px + i, py + 2, seam ? wood[1] : wood[2], { h: 0.9 });
        pc.set(px + i, py + 3, wood[1], { h: 0.9 });
        pc.set(px + i, py + 4, rampAt(iron, 0.3, px + i, py + 4), { h: 0.8 });
        for (let j = 5; j < 8; j++) if ((wx + j) % 4 === 0 || (wx - j) % 4 === 0) pc.set(px + i, py + j, rampAt(iron, 0.32, px + i, py + j), { h: 0.6 });
        if (wx % 8 === 3) pc.set(px + i, py + 4, rampAt(iron, 0.85, 0, 0), { h: 1 });
      }
      // iron brackets under the plank ends
      for (const [end, x0, dir] of [[lEnd, 1, 1], [rEnd, S - 2, -1]]) if (end) for (let j = 4; j < 13; j++) {
        const w = Math.max(1, 9 - j); for (let k = 0; k < w; k++) pc.set(px + x0 + dir * k, py + j, rampAt(iron, k === 0 ? 0.55 : 0.3, 0, 0), { h: 0.8 });
      }
    } else if (t === T.SPIKE) {
      for (let k = 0; k < S; k += 4) for (let j = 0; j < 8; j++) {
        const w = Math.floor((8 - j) / 3);
        for (let i = -w; i <= w; i++) pc.set(px + k + 2 + i, py + S - 1 - j, rampAt(iron, i < 0 ? 0.7 : 0.3, 0, 0), { h: 0.8 });
      }
    } else if (t === T.LADDER) {
      for (let j = 0; j < S; j++) {
        pc.set(px + 2, py + j, rampAt(iron, 0.5, 0, 0)); pc.set(px + 3, py + j, rampAt(iron, 0.28, 0, 0));
        pc.set(px + 12, py + j, rampAt(iron, 0.45, 0, 0)); pc.set(px + 13, py + j, rampAt(iron, 0.25, 0, 0));
        if ((ty * S + j) % 6 === 3) for (let i = 4; i < 12; i++) { pc.set(px + i, py + j, rampAt(iron, 0.55, 0, 0), { h: 0.8, n: [0, -0.6] }); pc.set(px + i, py + j + 1, rampAt(iron, 0.2, 0, 0)); }
      }
    }
  }
});

// ------------------------------------------------------------------ parallax layers sized to the room
const roomSize = (room) => ({ W: (room.tiles?.[0]?.length || 30) * 16, H: (room.height ?? (room.tiles?.length || 17) * 16) });
// x positions covering the whole room for parallax f (layer space), step s
function spread(W, f, s, pad = 60) { const out = []; for (let x = -pad; x < (W - 480) * f + 480 + pad; x += s) out.push(x); return out; }

// room.bg picks the backdrop: 'hall' (default colonnade + vaults), 'stair' (descending arches + ladders into
// black), 'ossuary' (skull-packed low arcades), 'choir' (organ pipe wall), 'cell' (one close dark arcade).
// Mid layers use the renderer's `lit` option so the cyan lamps light the far hall around them.
export function layers(room) {
  const { W, H } = roomSize(room), bg = room.bg || 'hall';
  const yb = (f, extra = 0) => Math.round((H - 270) * f + 270 + extra);     // layer-space y of the screen bottom at max camera
  const hh = (f) => Math.round(270 + (H - 270) * f + 40);
  const L = [];
  const fogFar = { kind: 'fog', parallax: 0.15, y: Math.round(H * 0.15 + 150), h: 70, density: 0.45, color: '#0e3a28', scale: 0.02, speed: 0.03, steps: 6, seed: 3 };
  const fogGround = { kind: 'fog', parallax: 0.6, y: Math.round((H - 270) * 0.6 + 190), h: 80, mode: 'ground', density: 0.4, color: '#0f3a2a', scale: 0.03, speed: 0.05, steps: 6, seed: 9 };
  if (bg === 'hall' || bg === 'choir') {
    L.push({ kind: 'sprites', parallax: 0.1, fog: 0.25, lit: 0.8, items: spread(W, 0.1, 240).map((x, i) => ({ type: 'B_hall', x: x + 120, y: yb(0.1, 10), w: 240, h: hh(0.1), seed: 91 + i, bay: 60, colW: 20 })) });
    L.push(fogFar);
    L.push({ kind: 'sprites', parallax: 0.25, fog: 0.1, lit: 1, items: spread(W, 0.25, 240).map((x, i) => ({ type: 'B_vault', x: x + 120, y: 90, w: 240, h: 90, seed: 95 + i, span: 120 })) });
    if (bg === 'choir') {
      L.push({ kind: 'sprites', parallax: 0.32, fog: 0.05, lit: 1.6, tint: [0.5, 0.62, 0.6, 1], items: spread(W, 0.32, 150).map((x, i) => ({ type: 'B_organ_pipes', x: x + 75, y: yb(0.32, 10), n: 11, pw: 10, h: 210 + (i % 3) * 40, seed: 161 + i })) });
    } else {
      L.push({ kind: 'sprites', parallax: 0.32, fog: 0.05, lit: 1.4, tint: [0.75, 0.82, 0.8, 1], items: spread(W, 0.32, 270).map((x, i) => ({ type: 'B_hall', x: x + 135, y: yb(0.32, 20), w: 270, h: hh(0.32), seed: 191 + i, bay: 90, colW: 34, winBottom: 0.5 })) });
    }
    L.push({ kind: 'sprites', parallax: 0.5, fog: 0.0, lit: 1.8, items: spread(W, 0.5, 330).map((x, i) => ({ type: 'B_machinesil', x: x + 100 + (i % 2) * 60, y: yb(0.5, 30), w: 160 + (i % 3) * 30, h: 150 + (i % 2) * 40, seed: 99 + i })) });
  } else if (bg === 'stair') {
    L.push({ kind: 'sprites', parallax: 0.12, fog: 0.2, lit: 0.9, items: spread(W, 0.12, 200).flatMap((x, i) => [0, 1, 2].map((r) => ({ type: 'B_arcade', x: x + 100, y: Math.round(170 + r * 150 + (H - 270) * 0.12), w: 200, h: 150, bay: 50, pier: 12, archTop: 14, nest: 4, ladders: true, seed: 300 + i * 3 + r }))) });
    L.push(fogFar);
    L.push({ kind: 'sprites', parallax: 0.3, fog: 0.05, lit: 1.5, tint: [0.8, 0.86, 0.84, 1], items: spread(W, 0.3, 240).flatMap((x, i) => [0, 1, 2, 3].map((r) => ({ type: 'B_arcade', x: x + 120, y: Math.round(200 + r * 170 + (H - 270) * 0.3 - 40), w: 240, h: 170, bay: 120, pier: 24, archTop: 18, nest: 3, ladders: r % 2 === 1, seed: 320 + i * 4 + r }))) });
    L.push({ kind: 'sprites', parallax: 0.5, fog: 0.0, lit: 1.8, items: spread(W, 0.5, 330).map((x, i) => ({ type: 'B_machinesil', x: x + 100 + (i % 2) * 90, y: yb(0.5, 30), w: 120, h: 260, seed: 140 + i })) });
  } else if (bg === 'ossuary') {
    L.push({ kind: 'sprites', parallax: 0.12, fog: 0.25, lit: 0.9, items: spread(W, 0.12, 180).map((x, i) => ({ type: 'B_arcade', x: x + 90, y: yb(0.12, 0), w: 180, h: 200, bay: 60, pier: 14, archTop: 70, nest: 5, skulls: true, seed: 400 + i })) });
    L.push(fogFar);
    L.push({ kind: 'sprites', parallax: 0.3, fog: 0.05, lit: 1.6, tint: [0.85, 0.9, 0.86, 1], items: spread(W, 0.3, 300).map((x, i) => ({ type: 'B_arcade', x: x + 150, y: yb(0.3, 10), w: 300, h: 210, bay: 100, pier: 26, archTop: 60, nest: 3, skulls: true, seed: 420 + i })) });
  } else {   // cell
    L.push({ kind: 'sprites', parallax: 0.25, fog: 0.2, lit: 1.4, items: spread(W, 0.25, 200).map((x, i) => ({ type: 'B_arcade', x: x + 100, y: yb(0.25, 0), w: 200, h: 220, bay: 66, pier: 18, archTop: 40, nest: 3, seed: 500 + i })) });
  }
  L.push(fogGround);
  return L;
}
export function fg(room) {
  const { W, H } = roomSize(room);
  const items = [];
  for (const [k, x] of spread(W, 1.3, 520, 0).entries()) items.push({ type: 'B_pipes', x: x + 40 + (k % 2) * 140, y: 90 + (k % 3) * 20 + (H - 270) * 1.3 * 0, w: 18, h: 120, count: 2, valve: false, seed: 300 + k, dark: true, anchor: 'bc' });
  return [{ kind: 'sprites', parallax: 1.3, tint: [0.25, 0.32, 0.3, 1], items }];
}

export const district = {
  id: 'B',
  name: 'Reliquary Gate',
  env: BASE_ENV,
  envs: ENVS,
  tileStyle: { kind: 'B_vaultstone', seed: 5, bh: 10, bandEvery: 6 },
  layers,
  fg,
  music: 'vault',
};
