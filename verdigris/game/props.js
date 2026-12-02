// game/props.js — procedural prop generators (Causeway set) registered with the scene.
// Every prop is painted by code with the engine/pixel.js toolkit; nothing is a sprite file.

import {
  PixelCanvas, RNG, makeRamp, hex, mixc, mulc, rampAt, bayer, clamp, lerp, fbm, valueNoise, hash2,
  normalize3, lambert, column, pipe, archWindow, rock, foliage, cached, LIGHT_TL,
} from '../engine/pixel.js';
import { registerProp } from '../engine/scene.js';
import { VerletChain } from '../engine/anim.js';

// ------------------------------------------------------------------ palettes
export const PAL = {
  stone: makeRamp(['#080707', '#151210', '#241f19', '#362e24', '#4b3f31', '#645441', '#806b52', '#a08866', '#c2a87e'], 12),
  stoneDark: makeRamp(['#07080a', '#121214', '#1e1c1a', '#2e2a24', '#423a30', '#5a4c3a'], 8),
  teal: makeRamp(['#071012', '#0d1b1e', '#132629', '#1a3236', '#234044', '#2f5052', '#406462', '#587e78'], 10),
  tealFar: makeRamp(['#1a3134', '#24403f', '#2f504e', '#3d625e', '#4e7570'], 6),
  iron: makeRamp(['#0b0c0d', '#1c1e1f', '#33363a', '#575b5c', '#8a8a82'], 6),
  rock: makeRamp(['#0c0706', '#1e120d', '#372016', '#52301f', '#6e4329', '#8c5a38', '#a87450', '#c49270', '#ddb08c'], 12),
};
const L_BG = normalize3([0.65, -0.45, 0.6]);  // bg lit from the bright fog on the right
const CYAN = hex('#8ff4ff'), WARM = hex('#ffc070');

// ------------------------------------------------------------------ colossal tower (bg)
export function genTower(o = {}) {
  const W = o.w || 190, H = o.h || 300, seed = o.seed || 4, rng = new RNG(seed);
  const pc = new PixelCanvas(W, H), ramp = o.ramp || PAL.teal, cx = Math.floor(W / 2);
  const kx = W / 190, ky = H / 300;
  const secs = (o.sections || [
    [0, 22, 40, 44, 'ribs'], [22, 27, 70, 70, 'balcony'], [27, 48, 60, 60, 'windows'], [48, 54, 88, 88, 'cornice'],
    [54, 96, 96, 96, 'colonnade'], [96, 106, 124, 124, 'cornice'], [106, 124, 110, 110, 'windows'], [124, 130, 134, 134, 'balcony'],
    [130, 162, 120, 120, 'louvers'], [162, 170, 150, 150, 'cornice'], [170, 200, 128, 104, 'ribs'], [200, 207, 116, 116, 'balcony'],
    [207, 236, 104, 76, 'louvers'], [236, 300, 76, 8, 'cone'],
  ]).map(([a, b, c, d, k]) => o.sections ? [a, b, c, d, k] : [Math.round(a * ky), Math.round(b * ky), Math.round(c * kx), Math.round(d * kx), k]);
  const shade = (u, extra, px, py) => {
    const nx = clamp(u, -0.98, 0.98), nz = Math.sqrt(1 - nx * nx);
    return 0.12 + lambert(nx, 0, nz, L_BG) * 0.7 + extra + (fbm(px * 0.1, py * 0.06, 2, seed) - 0.5) * 0.12;
  };
  // seen from below: horizontal features on round drums curve down towards the silhouette
  const arcK = o.arc ?? 0.09, arcY = (u, hw) => Math.round(arcK * hw * (1 - Math.sqrt(Math.max(0, 1 - u * u))));
  const put = (px, py, t, e) => pc.set(px, py, rampAt(ramp, t, px, py), e ? { e } : { h: 0.5 });
  for (const [y0, y1, w0, w1, kind] of secs) {
    for (let y = y0; y < Math.min(y1, H); y++) {
      const f = (y - y0) / Math.max(1, y1 - y0 - 1), w = Math.round(lerp(w0, w1, f)), hw = w / 2;
      const ly = y - y0, hh = y1 - y0;
      for (let x = Math.floor(cx - hw); x < Math.ceil(cx + hw); x++) {
        const u = (x + 0.5 - cx) / hw;
        let t = shade(u, 0, x, y), e = null;
        const ang = Math.asin(clamp(u, -0.999, 0.999)) / Math.PI + 0.5;
        if (kind === 'ribs') {
          const ph = ang * Math.round(w / 5), fr = ph - Math.floor(ph);
          t += Math.sin(fr * Math.PI * 2) * 0.12 * Math.sign(u + 0.3); if (fr < 0.12) t -= 0.18;
          if (ly % 13 === 0) t += 0.12; if (ly % 13 === 1) t -= 0.12;
        } else if (kind === 'windows') {
          const ph = ang * 16, fr = ph - Math.floor(ph), k = Math.floor(ph);
          if (fr > 0.35 && fr < 0.65 && ly > 3 && ly < hh - 3 && (ly % 9) < 6) {
            t = 0.05; const lit = hash2(k, y0, seed) < 0.35;
            if (lit && ly > 5) { const c = hash2(k, 1, seed) < 0.6 ? CYAN : WARM; pc.set(x, y + arcY(u, hw), mulc(c, 0.75), { e: mulc(c, 0.6) }); continue; }
          }
        } else if (kind === 'colonnade') {
          const ph = ang * 16, fr = ph - Math.floor(ph), k = Math.floor(ph);
          const inCol = fr > 0.18 && fr < 0.62;
          if (ly < 4) { t += ly === 0 ? 0.3 : ly === 3 ? -0.3 : 0.05; }
          else if (ly > hh - 4) { t += ly === hh - 3 ? 0.25 : -0.15; }
          else if (inCol) { const cu = (fr - 0.4) / 0.22; t = shade(u * 0.4 + cu * 0.6, 0.08, x, y); if (ly === 4 || ly === 5) t += 0.2; }
          else { // recess
            t = 0.04 + (fr < 0.18 ? 0.02 : 0);
            const lit = hash2(k, 7, seed) < 0.22 && ly > hh * 0.35 && ly < hh - 6;
            if (lit) { const c = hash2(k, 2, seed) < 0.7 ? CYAN : WARM; const v = 0.5 + 0.3 * (ly / hh); pc.set(x, y + arcY(u, hw), mulc(c, v), { e: mulc(c, v * 0.8) }); continue; }
          }
        } else if (kind === 'cornice') {
          if (ly === 0) t += 0.35; else if (ly === 1) t += 0.15; else if (ly === hh - 1) t -= 0.4;
          else if (ly === 3 && (x & 1)) t -= 0.25; // dentils
          else t -= 0.05 * ly;
        } else if (kind === 'louvers') {
          const m = ly % 4; t += m === 0 ? 0.22 : m === 3 ? -0.25 : -0.05;
          const ph = ang * 6, fr = ph - Math.floor(ph); if (fr < 0.06) t -= 0.3;
        } else if (kind === 'balcony') {
          if (ly < hh - 2) { // railing posts
            const post = ((x - Math.floor(cx - hw)) % 4) === 0 || ly === 0;
            if (!post) continue; t += 0.05;
          } else t += ly === hh - 2 ? 0.35 : -0.3;
        } else if (kind === 'cone') {
          t = shade(u, -0.12 - f * 0.12, x, y);
          const ph = ang * 10, fr = ph - Math.floor(ph); if (fr < 0.1) t -= 0.12;
          if (ly % 9 === 0) t += 0.08;
        }
        put(x, y + arcY(u, hw), t, e);
      }
    }
    // shadow line under protruding sections
    if (kind === 'cornice' || kind === 'balcony') for (let x = 0; x < W; x++) { const hw = w1 / 2, u = (x + 0.5 - cx) / hw; if (Math.abs(u) > 1) continue; const a = arcY(u, hw); pc.tint(x, y1 + a, 0.55); pc.tint(x, y1 + 1 + a, 0.75); pc.tint(x, y1 + 2 + a, 0.9); }
  }
  // fill 1-6px gaps opened by the arc offsets (copy from above)
  for (let x = 0; x < W; x++) for (let y = 1; y < H - 1; y++) {
    if (pc.alpha(x, y) || !pc.alpha(x, y - 1)) continue;
    let k = 1; while (k < 7 && y + k < H && !pc.alpha(x, y + k)) k++;
    if (k < 7 && y + k < H) { const c = pc.get(x, y - 1); for (let j = 0; j < k; j++) pc.set(x, y + j, [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8]); }
  }
  // side turrets + pipes
  const turret = (tx, ty, tw, th) => {
    for (let y = ty; y < ty + th; y++) for (let x = tx; x < tx + tw; x++) {
      const u = (x + 0.5 - tx - tw / 2) / (tw / 2); let t = shade(u, 0.02, x, y);
      if ((y - ty) % 7 === 0) t += 0.15; if ((y - ty) % 7 === 1) t -= 0.12;
      if ((y - ty) % 7 === 4 && Math.abs(u) < 0.4 && hash2(tx, y, seed) < 0.4) { pc.set(x, y, mulc(CYAN, 0.7), { e: mulc(CYAN, 0.6) }); continue; }
      put(x, y, t);
    }
    // cap: little dome / cone
    for (let j = 0; j < tw / 2 + 2; j++) { const ww = Math.max(1, tw - j * 2 + 2); for (let i = 0; i < ww; i++) { const x = tx + tw / 2 - ww / 2 + i; put(Math.floor(x), ty - j, shade((i - ww / 2) / (ww / 2), 0.1 - j * 0.02, x, ty - j)); } }
    pc.set(tx + tw / 2, ty - tw / 2 - 4, rampAt(ramp, 0.5, 0, 0)); pc.set(tx + tw / 2, ty - tw / 2 - 3, rampAt(ramp, 0.4, 0, 0));
  };
  const R = Math.round;
  turret(R(cx - 70 * kx), R(70 * ky), R(12 * kx), R(70 * ky)); turret(R(cx + 58 * kx), R(84 * ky), R(12 * kx), R(64 * ky));
  turret(R(cx - 50 * kx), R(160 * ky), R(10 * kx), R(46 * ky)); turret(R(cx + 40 * kx), R(166 * ky), R(10 * kx), R(36 * ky));
  for (const px of [cx - 60 * kx, cx + 54 * kx, cx - 30 * kx, cx + 26 * kx]) pipe(pc, R(px), R(116 * ky), rng.int(80, 130), 3, { ramp: PAL.teal.slice(1, 8), flange: 18, light: L_BG });
  // front service pipes and vents (greebles) breaking up the drums
  for (let k = 0; k < 7; k++) {
    const u = rng.range(-0.75, 0.75), y0 = Math.round(rng.range(20, 150) * ky), len = Math.round(rng.range(30, 90) * ky);
    const px = Math.round(cx + u * 46 * kx);
    for (let y = y0; y < Math.min(H - 70, y0 + len); y++) {
      if (!pc.alpha(px, y)) continue;
      pc.set(px, y, rampAt(ramp, 0.55 + u * 0.2, px, y)); pc.set(px + 1, y, rampAt(ramp, 0.15, px, y));
      if ((y - y0) % 11 === 0) { pc.set(px - 1, y, rampAt(ramp, 0.6, 0, 0)); pc.set(px + 2, y, rampAt(ramp, 0.1, 0, 0)); }
    }
  }
  for (let k = 0; k < 26; k++) {
    const x = Math.round(cx + rng.range(-0.8, 0.8) * 50 * kx), y = Math.round(rng.range(10, 230) * ky);
    if (!pc.alpha(x, y) || !pc.alpha(x + 3, y + 2)) continue;
    const lit = rng.chance(0.25), c = rng.chance(0.6) ? CYAN : WARM;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) lit ? pc.set(x + i, y + j, mulc(c, 0.7), { e: mulc(c, 0.55) }) : pc.tint(x + i, y + j, 0.45);
  }
  // antenna / spire on top
  for (let y = 0; y < 6; y++) put(cx - 1, y, 0.3), put(cx, y, 0.5);
  return pc;
}

// Far city spires (heavily fogged silhouettes)
export function genSpire(o = {}) {
  const W = o.w || 40, H = o.h || 240, seed = o.seed || 9, rng = new RNG(seed);
  const pc = new PixelCanvas(W, H), ramp = o.ramp || PAL.tealFar, cx = W / 2;
  let y = 0, w = rng.int(6, 12);
  while (y < H) {
    const sh = rng.int(10, 40), nw = Math.min(W, w + rng.int(-2, 10));
    for (let j = 0; j < sh && y + j < H; j++) {
      const ww = j === 0 ? nw + 2 : nw;
      for (let x = Math.floor(cx - ww / 2); x < cx + ww / 2; x++) {
        const u = (x + 0.5 - cx) / (ww / 2);
        let t = 0.35 + u * 0.25 + (j === 0 ? 0.25 : 0) + (j === 1 ? -0.2 : 0);
        if ((x + j) % 7 === 0 && j % 9 === 4 && hash2(x, y + j, seed) < 0.25) { pc.set(x, y + j, mulc(CYAN, 0.6), { e: mulc(CYAN, 0.5) }); continue; }
        pc.set(x, y + j, rampAt(ramp, t, x, y + j));
      }
    }
    y += sh; w = nw;
  }
  // needle on top
  for (let j = 0; j < 10; j++) pc.set(Math.floor(cx), j, ramp[2]);
  return pc;
}

// Mid-distance stack: columns + pipes + beams (parallax ~0.45)
export function genMidStack(o = {}) {
  const W = o.w || 120, H = o.h || 270, seed = o.seed || 21, rng = new RNG(seed);
  const pc = new PixelCanvas(W, H), ramp = o.ramp || PAL.teal.slice(0, 7);
  const L = L_BG;
  const cols = o.cols || [[10, 26], [44, 40], [92, 18]];
  for (const [x, w] of cols) column(pc, x, 0, w, H, { ramp, light: L, flutes: Math.round(w / 5), rings: [40, 110, 180, 240].map((v) => v + rng.int(-10, 10)), capital: 0, base: 0, ambient: 0.0, seed: seed + x, drum: 11, sheen: 0.12 });
  for (let i = 0; i < 3; i++) pipe(pc, rng.int(0, W - 4), rng.int(0, 60), rng.int(120, 240), rng.int(3, 5), { ramp: PAL.teal.slice(1, 8), light: L });
  for (let i = 0; i < 2; i++) { const by = rng.int(30, 200); pipe(pc, 0, by, W, 4, { vertical: false, ramp: PAL.teal.slice(1, 8), light: L, flange: 30 }); }
  return pc;
}

// ------------------------------------------------------------------ playfield architecture
// Giant column mass: central fluted shaft flanked by pilasters, entablature on top, plinth below.
export function genColossus(o = {}) {
  const W = o.w || 110, H = o.h || 200, seed = o.seed || 31;
  const pc = new PixelCanvas(W, H), ramp = o.ramp || PAL.stone;
  const L = o.light || LIGHT_TL;
  const pw = o.pilaster ?? 14, shaftW = W - pw * 2 - 6;
  const rings = o.rings || [36, 92, 150];
  // recess behind
  pc.rect(0, 0, W, H, (x, y) => rampAt(ramp, 0.08 + (fbm(x * 0.1, y * 0.1, 2, seed) - 0.5) * 0.1, x, y), { h: 0.1, n: [0, 0] });
  column(pc, 0, 0, pw, H, { ramp, light: L, flutes: 3, rings, capital: 10, base: 12, seed: seed + 1, patina: 0.12, ambient: 0.02, drum: 9 });
  column(pc, W - pw, 0, pw, H, { ramp, light: L, flutes: 3, rings, capital: 10, base: 12, seed: seed + 2, patina: 0.12, ambient: 0.0, drum: 9 });
  // shaft built from stacked segments: fluted drums, carved bands, plain masonry drums
  const segs = o.segments || [[20, 'band'], [26, 'flute'], [5, 'band'], [8, 'plain'], [4, 'band'], [30, 'flute'], [6, 'band'], [12, 'plain'], [4, 'band'], [26, 'flute'], [5, 'band'], [10, 'plain'], [5, 'band'], [20, 'flute'], [16, 'base']];
  const total = segs.reduce((a, s2) => a + s2[0], 0), hyAbs = H * 0.6;
  let sy = 0;
  for (const [sh0, kind] of segs) {
    const sh = Math.round(sh0 * H / total), hz = (hyAbs - sy) / Math.max(1, sh);
    const common = { ramp, light: L, capital: 0, base: 0, seed: seed + sy, ambient: 0.1, horizon: hz, arc: 0.05 };
    if (kind === 'flute') column(pc, pw + 3, sy, shaftW, sh, { ...common, flutes: Math.round(shaftW / 7), patina: 0.18, cracks: 2, sheen: 0.38 });
    else if (kind === 'plain') column(pc, pw + 3, sy, shaftW, sh, { ...common, flutes: 0, drum: 7, patina: 0.1, cracks: 2, sheen: 0.22 });
    else if (kind === 'band') column(pc, pw + 1, sy, shaftW + 4, sh, { ...common, flutes: 0, rings: sh > 8 ? [0, Math.floor(sh / 2), sh - 4] : [0], ringH: Math.min(4, sh), sheen: 0.35 });
    else column(pc, pw + 1, sy, shaftW + 4, sh, { ...common, flutes: 0, drum: 5, rings: [0, sh - 5], sheen: 0.25 });
    sy += sh;
  }
  // entablature block at top
  if (o.entablature !== false) {
    const eh = 22;
    for (let y = 0; y < eh; y++) for (let x = -2; x < W + 2; x++) {
      let t = 0.32 + (fbm(x * 0.15, y * 0.2, 2, seed) - 0.5) * 0.2;
      const m = y % 7; if (m === 0) t += 0.32; if (m === 6) t -= 0.3; if (m === 3 && (x % 4 === 0)) t -= 0.25;
      if (y > eh - 8 && (x % 6) < 3) t -= 0.12;
      pc.set(x + 0, y, rampAt(ramp, t, x, y), { h: 0.9, n: [0, m === 0 ? -0.7 : m === 6 ? 0.6 : 0] });
    }
    for (let x = 0; x < W; x++) { pc.tint(x, eh, 0.45); pc.tint(x, eh + 1, 0.65); pc.tint(x, eh + 2, 0.85); }
  }
  // dark vertical shadow strips beside the shaft
  for (let y = 22; y < H; y++) { pc.tint(pw, y, 0.4); pc.tint(pw + 1, y, 0.55); pc.tint(pw + 2, y, 0.7); }
  return pc;
}

// Dark ornamental foreground pillar (left edge in ref1).
export function genDarkPillar(o = {}) {
  const W = o.w || 46, H = o.h || 200, seed = o.seed || 41, rng = new RNG(seed);
  const pc = new PixelCanvas(W, H), ramp = PAL.stoneDark;
  column(pc, 4, 0, W - 8, H, { ramp, flutes: 4, rings: [30, 60, 64, 120, 124, 170], ringH: 3, capital: 0, base: 16, seed, ambient: 0.1 });
  // corbelled balcony
  for (let k = 0; k < 3; k++) {
    const y = 60 + k * 4, g = 2 + k * 2;
    for (let x = 4 - g; x < W - 4 + g; x++) for (let j = 0; j < 3; j++) pc.set(x, y + j, rampAt(ramp, j === 0 ? 0.7 : 0.2, x, y + j), { h: 0.9 });
  }
  // carved niche with dim cyan glint
  for (let j = 0; j < 14; j++) for (let i = 0; i < 8; i++) { const x = W / 2 - 4 + i, y = 90 + j; if (j < 4 && Math.hypot(i - 3.5, j - 4) > 4) continue; pc.set(x, y, ramp[0]); }
  pc.set(W / 2, 98, mulc(CYAN, 0.6), { e: mulc(CYAN, 0.8) });
  return pc;
}

// Great arch spanning between column masses (voussoir blocks, dark underside).
export function genArch(o = {}) {
  const W = o.w || 340, H = o.h || 70, pc = new PixelCanvas(W, H), ramp = o.ramp || PAL.stone, seed = o.seed || 81;
  const apex = o.apex ?? 26, thick = o.thick || 14, d = H - apex, hw = W / 2;
  const R = (hw * hw + d * d) / (2 * d), cx = W / 2, cy = apex + R;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, dist = Math.hypot(dx, dy);
    if (dist < R) continue;
    const ra = dist - R, a = Math.atan2(dy, dx) * 60 / Math.PI, blk = Math.floor(a);
    let t;
    if (ra < thick) { // voussoirs
      t = 0.26 + hash2(blk, 0, seed) * 0.14 + (fbm(x * 0.15, y * 0.15, 2, seed) - 0.5) * 0.2;
      if (a - blk < 0.12) t -= 0.2;
      if (ra < 2) t -= 0.18; if (ra > thick - 2) t += 0.2;
    } else { // spandrel wall, coursed blocks
      const row = Math.floor(y / 6), bx = Math.floor((x + row * 7) / 16);
      t = 0.12 + hash2(bx, row, seed) * 0.08 + (fbm(x * 0.1, y * 0.1, 2, seed) - 0.5) * 0.12;
      if (y % 6 === 0 || (x + row * 7) % 16 === 0) t -= 0.08;
    }
    pc.set(x, y, rampAt(ramp, t, x, y), { h: ra < thick ? 0.8 : 0.5 });
  }
  pc.computeNormals(1);
  return pc;
}

// Rock pile: faceted boulders stacked into an envelope. shape: 'mound'|'left'|'right'|'tall'
export function genRockPile(o = {}) {
  const W = o.w || 120, H = o.h || 100, seed = o.seed || 51, rng = new RNG(seed);
  const pc = new PixelCanvas(W, H), n = o.count || Math.round(W * H / 500);
  const rocks = [];
  for (let i = 0; i < n; i++) {
    const v = Math.pow(rng.next(), o.bias ?? 0.8);         // 0 bottom .. 1 top
    const y = H - v * H * 0.9;
    let span;
    if (o.shape === 'right') span = [W * (0.1 + v * 0.55), W];
    else if (o.shape === 'left') span = [0, W * (0.9 - v * 0.55)];
    else if (o.shape === 'tall') span = [W * 0.15, W * 0.85];
    else span = [W * v * 0.35, W * (1 - v * 0.35)];
    const r = rng.range(o.rmin || 7, o.rmax || 18) * (1 - v * 0.35);
    rocks.push({ x: rng.range(span[0] + r * 0.5, Math.max(span[0] + r * 0.5 + 1, span[1] - r * 0.5)), y: Math.min(H - r * 0.55, y), r, s: rng.int(1, 9999) });
  }
  rocks.sort((a, b) => a.y - b.y);
  for (const k of rocks) rock(pc, k.x, k.y, k.r * rng.range(1.0, 1.5), k.r * rng.range(0.6, 0.85), { ramp: o.ramp || PAL.rock, seed: k.s, slab: o.slab ?? 2.2, light: o.light || LIGHT_TL, flatBottom: true });
  pc.outline(null, 0.35);
  return pc;
}

// Iron lamp post with a warm glowing cage lantern.
export function genLamp(o = {}) {
  const W = 15, H = o.h || 46, pc = new PixelCanvas(W, H), cx = 7;
  const ir = PAL.iron, glow = hex(o.glow || '#ffc070');
  const L = LIGHT_TL;
  // base plinth
  for (let y = H - 6; y < H; y++) { const w = y > H - 3 ? 4 : 3; for (let x = cx - w; x <= cx + w; x++) pc.set(x, y, ir[x < cx ? 3 : 1 + (y === H - 6 ? 1 : 0)], { h: 0.8 }); }
  // post
  for (let y = 14; y < H - 6; y++) { pc.set(cx - 1, y, ir[3]); pc.set(cx, y, ir[2]); pc.set(cx + 1, y, ir[1]); if ((y - 14) % 9 === 0) { pc.set(cx - 2, y, ir[3]); pc.set(cx + 2, y, ir[1]); } }
  // curled arms
  for (const s of [-1, 1]) { for (let i = 1; i <= 4; i++) pc.set(cx + s * i, 15 - Math.floor(i * i / 5), ir[s < 0 ? 3 : 2]); pc.set(cx + s * 5, 10, ir[2]); pc.set(cx + s * 5, 9, ir[3]); pc.set(cx + s * 5, 8, ir[2]); }
  // cage lantern
  for (let y = 3; y < 11; y++) for (let x = cx - 2; x <= cx + 2; x++) {
    const edge = x === cx - 2 || x === cx + 2 || y === 3 || y === 10;
    if (edge) pc.set(x, y, ir[x === cx - 2 ? 3 : 1]);
    else { const v = 1 - Math.abs(y - 6.5) / 5; const c = mixc(glow, [255, 245, 210], v * 0.6); pc.set(x, y, c, { e: mulc(c, 1.6) }); }
  }
  // finial + spikes
  pc.set(cx, 2, ir[3]); pc.set(cx, 1, ir[2]); pc.set(cx, 0, ir[3]);
  pc.set(cx - 3, 3, ir[2]); pc.set(cx + 3, 3, ir[1]);
  pc.computeNormals(1);
  return pc;
}

// Rubble scatter strip for bridge tops.
export function genRubble(o = {}) {
  const W = o.w || 40, H = o.h || 10, rng = new RNG(o.seed || 61), pc = new PixelCanvas(W, H);
  for (let i = 0; i < (o.count || 5); i++) {
    const r = rng.range(2, 5); rock(pc, rng.range(r, W - r), H - r * 0.6, r * 1.3, r * 0.75, { ramp: PAL.rock, seed: rng.int(1, 999), facets: 3, flatBottom: true });
  }
  pc.outline(null, 0.35);
  return pc;
}

export function genFoliage(o = {}) {
  const W = o.w || 200, H = o.h || 60, pc = new PixelCanvas(W, H);
  foliage(pc, 0, 0, W, H, { color: o.color || '#050b0b', rim: o.rim || '#122422', seed: o.seed || 71, blobs: o.blobs, fronds: o.fronds, rimChance: 0.45 });
  return pc;
}

// Chain link sprites (face-on oval + side-on)
function linkSprites() {
  const d = hex('#0e0c0a'), m = hex('#4a3e32'), h = hex('#9a8264'), m2 = hex('#2e2620');
  const face = cached('chainlink:face', () => { const pc = new PixelCanvas(4, 6);
    pc.set(1, 0, h); pc.set(2, 0, m); pc.set(0, 1, h); pc.set(3, 1, m2); pc.set(0, 2, m); pc.set(3, 2, d); pc.set(0, 3, m); pc.set(3, 3, d); pc.set(0, 4, m2); pc.set(3, 4, d); pc.set(1, 5, m2); pc.set(2, 5, d);
    pc.computeNormals(); return pc; });
  const side = cached('chainlink:side', () => { const pc = new PixelCanvas(2, 6); pc.set(0, 0, m); pc.set(0, 1, h); pc.set(1, 1, m2); pc.set(0, 2, m); pc.set(1, 2, d); pc.set(0, 3, m); pc.set(1, 3, d); pc.set(0, 4, m2); pc.set(0, 5, d); pc.computeNormals(); return pc; });
  return { face, side };
}

// ------------------------------------------------------------------ registrations
registerProp('tower', (d) => ({ sprite: cached(`tower:${d.seed || 4}:${d.w || 190}`, () => genTower(d)) }));
registerProp('spire', (d) => ({ sprite: cached(`spire:${d.seed}:${d.w}:${d.h}`, () => genSpire(d)) }));
registerProp('midstack', (d) => ({ sprite: cached(`midstack:${d.seed}:${d.w}:${d.h}`, () => genMidStack(d)) }));
registerProp('colossus', (d) => ({ sprite: cached(`colossus:${d.seed}:${d.w}:${d.h}`, () => { const pc = genColossus(d); pc.computeNormals(1); return pc; }), z: d.z ?? -20 }));
registerProp('darkpillar', (d) => ({ sprite: cached(`darkpillar:${d.seed}:${d.h}`, () => { const pc = genDarkPillar(d); pc.computeNormals(1); return pc; }), z: d.z ?? -15 }));
registerProp('rockpile', (d) => ({ sprite: cached(`rockpile:${d.seed}:${d.w}:${d.h}:${d.shape}`, () => genRockPile(d)), z: d.z ?? -5, occluder: d.occluder }));
registerProp('rubble', (d) => ({ sprite: cached(`rubble:${d.seed}:${d.w}`, () => genRubble(d)), z: d.z ?? 5 }));
registerProp('arch', (d) => ({ sprite: cached(`arch:${d.seed}:${d.w}:${d.h}`, () => genArch(d)), z: d.z ?? -24, anchor: 'tc' }));
registerProp('foliage', (d) => ({ sprite: cached(`foliage:${d.seed}:${d.w}:${d.h}`, () => genFoliage(d)) }));
registerProp('lamp', (d) => {
  const sprite = cached(`lamp:${d.h || 46}:${d.color || ''}`, () => genLamp({ ...d, glow: d.glow || d.color }));
  return { sprite, z: d.z ?? 2, lights: [{ x: d.x, y: d.y - sprite.h + 7, color: d.color || '#ffc27a', radius: d.radius || 120, intensity: d.intensity ?? 1.5, z: 20, halo: d.halo ?? 0.9, flicker: 0.12, flickerHz: 7, k: 12 }] };
});
// Hanging chain (verlet). def: {x, y, len, x2, y2 (optional second pin), sway}
registerProp('chain', (d) => {
  const seg = 4, n = Math.max(2, Math.round((d.len || 120) / seg));
  const ch = new VerletChain(n, seg, d.x, d.y, { damping: 0.96, iterations: 6, gravity: 500, wind: d.wind ?? 1, seed: d.x });
  if (d.x2 !== undefined) ch.pin(-1, d.x2, d.y2);
  for (let i = 0; i < 240; i++) ch.update(1 / 60, [0, 0], i / 60); // settle
  const links = linkSprites();
  return {
    chain: ch,
    update(dt, t, scene) { ch.update(dt, [Math.sin(t * 0.6 + d.x) * (d.sway ?? 30), 0], t); },
    draw(r) {
      const pts = ch.sample(5);
      pts.forEach((p, i) => {
        const s = (i & 1) ? links.side : links.face;
        r.sprite(s, Math.round(p.x - (s.w >> 1)), Math.round(p.y), { z: d.z ?? 3, parallax: d.parallax ?? 1 });
      });
    },
  };
});
