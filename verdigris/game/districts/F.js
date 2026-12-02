// game/districts/F.js — District F "The Spire / Heartlamp" kit (owner: district-F).
// Vertical journey: lower rooms in Causeway-teal fog with the city far below, upper rooms above a sea of
// teal cloud under a sunset sky (references/locked/district-F-spire.png), and the Heartlamp chamber which is
// dark/cold until it ignites full warm gold. Rooms pick a zone with `zone: 'lower'|'upper'|'heart'` and the
// matching env with `env: ENVS.<name>` (import { ENVS } from '../../districts/F.js').
import { registerTileStyle } from '../../engine/scene.js';
import { T } from '../../engine/physics.js';
import { bricks, rampAt, hash2, fbm, mixc, mulc, hex } from '../../engine/pixel.js';
import { FPAL } from './F/props.js';
import './F/extra.js';

// ------------------------------------------------------------------ environment presets
const common = { water: null, wallPenetration: 6, lightBands: 7 };
export const ENVS = {
  lower: { ...common,
    ambient: { sky: '#7a9a94', ground: '#2a2420', strength: 0.62 },
    sky: { stops: ['#06100f', '#12302f', '#3a6e66'], glow: { x: 0.5, y: 0.85, r: 0.6, color: '#5aa494', strength: 0.45 }, steps: 40 },
    fogColor: { top: '#1d3a3b', bottom: '#5c9a90' },
    godrays: null, bloom: { threshold: 0.75, strength: 0.55 },
    grade: { lift: [0.012, 0.026, 0.03], gamma: [1, 1, 1], gain: [1.02, 1.0, 0.97], saturation: 0.95, contrast: 1.06, exposure: 1 },
    post: { levels: 48, dither: 0.5, vignette: 0.42 }, halo: 0.55 },
  upper: { ...common,
    ambient: { sky: '#ffc8ac', ground: '#4a9088', strength: 0.78 },
    sky: { stops: ['#a2404e', '#ec6a56', '#ff8e64'], glow: { x: 0.32, y: 0.5, r: 0.55, color: '#ffa070', strength: 0.25 }, steps: 40 },
    fogColor: { top: '#c86a6c', bottom: '#5eaa9e' },
    godrays: null, bloom: { threshold: 0.72, strength: 0.5 },
    grade: { lift: [0.02, 0.01, 0.02], gamma: [1, 1, 1], gain: [1.03, 0.99, 0.97], saturation: 1.05, contrast: 1.05, exposure: 1 },
    post: { levels: 48, dither: 0.5, vignette: 0.32 }, halo: 0.6 },
  // tower interior (F1): verdigris copper hollow, cool teal below, sunset slits warming toward the top
  interior: { ...common,
    ambient: { sky: '#ffb08a', ground: '#2f6a5a', strength: 0.5 },
    sky: { stops: ['#3a1a20', '#1a2a2a', '#0a1414'], glow: null, steps: 32 },
    fogColor: { top: '#3a2a2c', bottom: '#1a3a36' },
    godrays: null, bloom: { threshold: 0.66, strength: 0.65 },
    grade: { lift: [0.012, 0.016, 0.018], gamma: [1, 1, 1], gain: [1.03, 1.0, 0.97], saturation: 1.0, contrast: 1.08, exposure: 1 },
    post: { levels: 44, dither: 0.5, vignette: 0.5 }, halo: 0.7 },
  heartDark: { ...common,
    ambient: { sky: '#8a6a78', ground: '#1e2426', strength: 0.4 },
    sky: { stops: ['#0c070a', '#241216', '#4a2420'], glow: { x: 0.5, y: 0.3, r: 0.5, color: '#6a2a20', strength: 0.3 }, steps: 32 },
    fogColor: { top: '#1a0e12', bottom: '#2a1a1a' },
    godrays: null, bloom: { threshold: 0.6, strength: 0.7 },
    grade: { lift: [0.01, 0.005, 0.01], gamma: [1, 1, 1], gain: [1.0, 0.97, 0.98], saturation: 0.9, contrast: 1.1, exposure: 1 },
    post: { levels: 40, dither: 0.5, vignette: 0.6 }, halo: 0.7 },
  heartLit: { ...common,
    ambient: { sky: '#ffc890', ground: '#6a3a24', strength: 0.55 },
    sky: { stops: ['#2a0e0a', '#7a3418', '#c8702a'], glow: { x: 0.5, y: 0.4, r: 0.5, color: '#ffb050', strength: 0.4 }, steps: 40 },
    fogColor: { top: '#a0501c', bottom: '#ffb050' },
    godrays: { x: 240, y: 120, parallax: 1, strength: 0.22, threshold: 0.92, decay: 0.93, density: 0.7, color: '#ffe0a0' },
    bloom: { threshold: 0.8, strength: 0.6 },
    grade: { lift: [0.02, 0.01, 0.0], gamma: [1, 1, 1], gain: [1.05, 0.98, 0.88], saturation: 1.05, contrast: 1.08, exposure: 0.95 },
    post: { levels: 48, dither: 0.5, vignette: 0.35 }, halo: 0.9 },
};

// ------------------------------------------------------------------ tile style: F_spire
// Small dense rust-brown bricks (bridge decks, spire masonry), warm sunset-lit cap course, rust specks;
// `copper: true` swaps the cap for oxidised verdigris copper plate (upper spire).
registerTileStyle('F_spire', (pc, m, ox, oy, st) => {
  const S = m.size, ramp = st.ramp || FPAL.brick, seed = st.seed || 9;
  const cap = st.copper ? [FPAL.verd[0], FPAL.verd[1], FPAL.verd[2], FPAL.verd[3]] : [hex('#3a261a'), hex('#6e4a32'), hex('#a8744c'), hex('#d8a070')];
  const tx0 = Math.floor(ox / S), ty0 = Math.floor(oy / S), tx1 = Math.ceil((ox + pc.w) / S), ty1 = Math.ceil((oy + pc.h) / S);
  for (let ty = ty0; ty < ty1; ty++) for (let tx = tx0; tx < tx1; tx++) {
    const t = m.get(tx, ty), px = tx * S - ox, py = ty * S - oy;
    if (t === T.SOLID) {
      bricks(pc, px, py, S, S, { ramp, mortar: '#0a0605', bh: st.bh || 4, bw: st.bw || 9, ox, oy, seed, topLight: 0.1, depthShade: 0 });
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const wx = tx * S + i, wy = ty * S + j;
        // R3: no per-pixel speckle; rust runs as soft vertical streaks under some bricks
        if (fbm(wx * 0.5, wy * 0.04, 2, seed + 3) > 0.74) pc.tint(px + i, py + j, 0.9, [14, 5, 0]);
      }
      const up = m.get(tx, ty - 1) === T.SOLID, dn = ty + 1 >= m.h ? true : m.get(tx, ty + 1) === T.SOLID;
      let depth = 0; for (let k = 1; k < 4; k++) if (m.get(tx, ty - k) === T.SOLID) depth++; else break;
      if (depth > 0) for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) pc.tint(px + i, py + j, Math.max(0.5, 1 - (depth * S + j) / (S * 6)));
      if (!up) {
        for (let i = 0; i < S; i++) {
          const wx = tx * S + i, seg = wx % 11 === 0;
          for (let j = 0; j < 4; j++) {
            const c = seg ? cap[0] : cap[[3, 2, 1, 0][j]];
            pc.set(px + i, py + j, hash2(wx, j, seed) < 0.1 ? mixc(c, cap[0], 0.4) : c, { h: 1, n: [0, j === 0 ? -0.9 : j === 3 ? 0.5 : -0.3] });
          }
          pc.tint(px + i, py + 4, 0.5); pc.tint(px + i, py + 5, 0.75);
        }
      }
      if (!dn) for (let j = S - 3; j < S; j++) for (let i = 0; i < S; i++) pc.tint(px + i, py + j, 0.5);
      const lf = m.get(tx - 1, ty) === T.SOLID, rt = m.get(tx + 1, ty) === T.SOLID;
      if (!lf) for (let j = 0; j < S; j++) pc.tint(px, py + j, 1.3);
      if (!rt) for (let j = 0; j < S; j++) pc.tint(px + S - 1, py + j, 0.5);
    } else if (t === T.ONEWAY) {   // R3: 3 px iron deck with a 1 px verdigris lit lip, dark underside, bracket every 32 px
      const iron = FPAL.iron, lip = hex('#8fd6b8'), lip2 = hex('#4f9a80');
      const lEnd = m.get(tx - 1, ty) !== T.ONEWAY, rEnd = m.get(tx + 1, ty) !== T.ONEWAY;
      for (let i = 0; i < S; i++) {
        const wx = tx * S + i;
        pc.set(px + i, py, lip, { h: 1, n: [0, -0.9], e: mulc(lip, 0.18) });
        pc.set(px + i, py + 1, wx % 6 === 0 ? rampAt(iron, 0.5, px + i, py + 1) : lip2, { h: 1, n: [0, -0.4] });
        pc.set(px + i, py + 2, rampAt(iron, 0.36, px + i, py + 2), { h: 0.9 });
        pc.set(px + i, py + 3, rampAt(iron, 0.26, px + i, py + 3), { h: 0.9 });
        pc.set(px + i, py + 4, rampAt(iron, 0.18, px + i, py + 4), { h: 0.9 });
        pc.set(px + i, py + 5, rampAt(iron, 0.04, px + i, py + 5), { h: 0.8 });
        if (wx % 8 === 4) pc.set(px + i, py + 2, rampAt(iron, 0.85, 0, 0), { h: 1 });
        if (wx % 32 === 16 || (lEnd && i === 2) || (rEnd && i === S - 3)) for (let j = 6; j < 13; j++) { pc.set(px + i, py + j, rampAt(iron, 0.45, 0, 0), { h: 0.8 }); if (j - 5 < 5) { const dx = (lEnd && i === 2) ? 1 : -1; pc.set(px + i + dx * (j - 4), py + j, rampAt(iron, 0.3, 0, 0), { h: 0.8 }); } }
      }
    } else if (t === T.SPIKE) {
      for (let k = 0; k < S; k += 4) for (let j = 0; j < 7; j++) { const w = Math.floor((7 - j) / 3); for (let i = -w; i <= w; i++) pc.set(px + k + 2 + i, py + S - 1 - j, rampAt(FPAL.iron, i < 0 ? 0.75 : 0.3, 0, 0), { h: 0.8 }); }
    } else if (t === T.LADDER) {
      const iron = FPAL.iron;
      for (let j = 0; j < S; j++) { pc.set(px + 3, py + j, rampAt(iron, 0.55, 0, 0)); pc.set(px + 12, py + j, rampAt(iron, 0.35, 0, 0)); if ((ty * S + j) % 5 === 2) for (let i = 4; i < 12; i++) pc.set(px + i, py + j, rampAt(iron, 0.6, 0, 0)); }
    }
  }
});

// ------------------------------------------------------------------ parallax layers sized to the room
const roomSize = (room) => ({ W: (room.tiles?.[0]?.length || 30) * 16, H: (room.height ?? (room.tiles?.length || 17) * 16) });
function spread(W, f, s, pad = 60) { const out = []; for (let x = -pad; x < (W - 480) * f + 480 + pad; x += s) out.push(x); return out; }

export function layers(room) {
  const { W, H } = roomSize(room), zone = room.zone || 'upper';
  const yb = (f, extra = 0) => Math.round((H - 270) * f + 270 + extra);      // layer-space y of the screen bottom at max camera
  const L = [];
  if (zone === 'upper') {
    L.push({ kind: 'sprites', parallax: 0.02, items: spread(W, 0.02, 320).map((x, i) => ({ type: 'F_skyclouds', x: x + 160, y: yb(0.02, -128), w: 320, h: 130, seed: 9, count: 18 })) });
    L.push({ kind: 'sprites', parallax: 0.04, fog: 0.35, fogColor: '#c8707a', items: spread(W, 0.04, 300).map((x, i) => ({ type: 'F_skyline', x: x + 150, y: yb(0.04, -112), w: 300, h: 44, seed: 21 + i, color: '#74405a' })) });
    L.push({ kind: 'sprites', parallax: 0.06, fog: 0.4, fogColor: '#b4606e', items: spread(W, 0.06, 110).map((x, i) => ({ type: 'F_farspire', x: x + 55 + (i % 3) * 13, y: yb(0.06, -96 + (i % 2) * 8), w: 26 + (i % 3) * 8, h: 70 + (i % 4) * 16, seed: 31 + i })) });
    L.push({ kind: 'fog', parallax: 0.07, y: yb(0.07, -110), h: 40, density: 0.55, color: '#d27a76', scale: 0.02, speed: 0.02, steps: 6, seed: 4 });
    L.push({ kind: 'sprites', parallax: 0.09, items: spread(W, 0.09, 300).map((x, i) => ({ type: 'F_cloudsea', x: x + 150, y: yb(0.09, -40), w: 300, h: 70, seed: 41 + i, rmin: 3, rmax: 7, depth: 8, low: 1 })) });
    L.push({ kind: 'sprites', parallax: 0.14, fog: 0.22, fogColor: '#5a9a92', items: spread(W, 0.14, 165).map((x, i) => ({ type: 'F_farspire', x: x + (i % 2 ? 75 : 150), y: yb(0.14, -30 + (i % 2) * 10), w: i % 2 ? 50 : 92, h: i % 2 ? 150 : 220, seed: 51 + i })) });
    L.push({ kind: 'sprites', parallax: 0.2, items: spread(W, 0.2, 320).map((x, i) => ({ type: 'F_cloudsea', x: x + 160, y: yb(0.2, 10), w: 320, h: 110, seed: 61 + i, rmin: 5, rmax: 12, depth: 12 })) });
    L.push({ kind: 'sprites', parallax: 0.4, items: spread(W, 0.4, 340).map((x, i) => ({ type: 'F_cloudsea', x: x + 170, y: yb(0.4, 40), w: 340, h: 90, seed: 71 + i, rmin: 6, rmax: 16, depth: 14, spread: 0.35 })) });
  } else if (zone === 'lower') {
    L.push({ kind: 'sprites', parallax: 0.04, fog: 0.5, items: spread(W, 0.04, 300).map((x, i) => ({ type: 'F_skyline', x: x + 150, y: yb(0.04, -40), w: 300, h: 70, seed: 121 + i, color: '#1c3a3a' })) });
    L.push({ kind: 'fog', parallax: 0.06, y: yb(0.06, -70), h: 70, density: 0.5, color: '#5a9a90', scale: 0.015, speed: 0.04, steps: 40, seed: 3 });
    L.push({ kind: 'sprites', parallax: 0.1, fog: 0.4, items: spread(W, 0.1, 140).map((x, i) => ({ type: 'F_farspire', x: x + 70, y: yb(0.1, 0), w: 30 + (i % 3) * 10, h: 140 + (i % 3) * 30, seed: 131 + i, ramp: undefined })) });
    L.push({ kind: 'fog', parallax: 0.2, y: yb(0.2, -100), h: 100, mode: 'ground', density: 0.55, color: '#4f8c84', scale: 0.02, speed: 0.05, steps: 40, seed: 7 });
    L.push({ kind: 'sprites', parallax: 0.4, fog: 0.15, tint: [0.6, 0.7, 0.7, 1], items: spread(W, 0.4, 200).map((x, i) => ({ type: 'F_spire_rib', x: x + 100, y: yb(0.4, 20), w: 30, h: Math.round(270 + (H - 270) * 0.4 + 30), seed: 141 + i, bend: 12 })) });
    L.push({ kind: 'fog', parallax: 0.55, y: yb(0.55, -80), h: 70, mode: 'ground', density: 0.6, color: '#5d9c92', scale: 0.03, speed: 0.08, steps: 40, seed: 5 });
  } else if (zone === 'interior') {   // hollow tower: copper inner wall far, spiral ribs, chains
    L.push({ kind: 'sprites', parallax: 0.2, fog: 0.15, lit: 1.2, items: spread(W, 0.2, 240).flatMap((x, i) => Array.from({ length: Math.ceil((270 + (H - 270) * 0.2 + 60) / 300) }, (_, r) => ({ type: 'F_innerwall', x: x + 120, y: 300 * (r + 1), w: 240, h: 300, seed: 301 + i * 7 + r, dark: 0.55, ribs: [30, 150], anchor: 'bc' }))) });
    L.push({ kind: 'sprites', parallax: 0.45, fog: 0.05, lit: 1.6, tint: [0.55, 0.6, 0.6, 1], items: spread(W, 0.45, 160).map((x, i) => ({ type: 'F_spire_rib', x: x + 80, y: yb(0.45, 30), w: 30, h: Math.round(270 + (H - 270) * 0.45 + 60), seed: 341 + i, bend: 22 })) });
    L.push({ kind: 'fog', parallax: 0.5, y: yb(0.5, -80), h: 80, mode: 'ground', density: 0.5, color: '#2a5a52', scale: 0.03, speed: 0.04, steps: 6, seed: 17 });
  } else { // heart chamber interior: huge iron ribs, glimpses of dusk
    L.push({ kind: 'sprites', parallax: 0.05, items: spread(W, 0.05, 320).map((x, i) => ({ type: 'F_skyclouds', x: x + 160, y: yb(0.05, -120), w: 320, h: 130, seed: 211, count: 10 })) });
    L.push({ kind: 'sprites', parallax: 0.3, tint: [0.35, 0.3, 0.32, 1], items: spread(W, 0.3, 90).map((x, i) => ({ type: 'F_spire_rib', x: x + 45, y: yb(0.3, 30), w: 34, h: Math.round(300 + (H - 270) * 0.3), seed: 221 + i, bend: 16 })) });
    L.push({ kind: 'fog', parallax: 0.4, y: yb(0.4, -90), h: 90, mode: 'ground', density: 0.5, color: '#2a1414', scale: 0.02, speed: 0.04, steps: 6, seed: 11 });
    L.push({ kind: 'sprites', parallax: 0.55, tint: [0.22, 0.2, 0.22, 1], items: spread(W, 0.55, 150).map((x, i) => ({ type: 'F_spire_rib', x: x + 75, y: yb(0.55, 30), w: 44, h: Math.round(320 + (H - 270) * 0.55), seed: 231 + i, bend: 20 })) });
  }
  return L;
}
export function fg(room) {
  const { W, H } = roomSize(room), zone = room.zone || 'upper';
  if (zone === 'upper') return [{ kind: 'sprites', parallax: 1.25, items: spread(W, 1.25, 300, 0).map((x, i) => ({ type: 'F_cloudsea', x: x + 150, y: Math.round((H - 270) * 1.25 + 300), w: 300, h: 50, seed: 81 + i, rmin: 8, rmax: 18, depth: 10, spread: 0.6 })) }];
  if (zone === 'lower') return [{ kind: 'sprites', parallax: 1.3, tint: [0.12, 0.16, 0.16, 1], items: spread(W, 1.3, 420, 0).map((x, i) => ({ type: 'F_spire_rib', x: x + 60, y: Math.round((H - 270) * 1.3 + 290), w: 22, h: Math.round(H * 1.3 + 40), seed: 91 + i, bend: 6 })) }];
  return [];
}

export const district = {
  id: 'F',
  name: 'The Spire',
  env: ENVS.upper,
  envs: ENVS,
  tileStyle: { kind: 'F_spire', seed: 9, bh: 4, bw: 9 },
  layers,
  fg,
  music: 'lantern',
};
