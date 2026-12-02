// game/districts/F/props.js — District F "The Spire / Heartlamp" prop generators (owner: district-F).
// Guide: references/locked/district-F-spire.png — bridge above a sea of teal cloud, rusted needle spires,
// the Heartlamp (huge dark iron sphere-cage on a buttressed hourglass tower, one glowing slit), sunset sky.
import {
  PixelCanvas, RNG, makeRamp, hex, mixc, mulc, rampAt, clamp, fbm, valueNoise, hash2, lambert, normalize3,
  pipe, cached,
} from '../../../engine/pixel.js';
import { registerProp } from '../../../engine/scene.js';
import { slab, box, rivets, cyl, crack, cloudBank } from '../B/util.js';

export const FPAL = {
  iron: makeRamp(['#05060a', '#0c0e16', '#151924', '#1f2431', '#2b3140', '#3c4354', '#535a6c', '#717688', '#9a9ca8'], 14),       // Heartlamp cold iron
  tower: makeRamp(['#06090a', '#0e1516', '#172224', '#213032', '#2c3e3e', '#3a4e4c', '#4c625c', '#62786e', '#7e9284'], 14), // weathered teal stone/iron
  spire: makeRamp(['#0a0b0e', '#141820', '#1e252c', '#2a3338', '#384444', '#4a5650', '#606a60'], 10),
  rust: [hex('#3a1a10'), hex('#6a2e18'), hex('#9a4a24'), hex('#c06a34')],
  verd: [hex('#2f6a5a'), hex('#4f9a80'), hex('#8fd6b8'), hex('#bfeed8')],
  brick: makeRamp(['#0e0907', '#1e1410', '#2e2018', '#3e2c20', '#523a2a', '#684a34', '#7e5c40'], 10),
  cloud: [hex('#8fd6b8'), hex('#6ab8a0'), hex('#4f9a80'), hex('#3f8270'), hex('#2f6a5a'), hex('#24544a')],
  cloudLow: [hex('#7ab2a4'), hex('#5e968e'), hex('#4a7e7a'), hex('#3a6666'), hex('#2c5052'), hex('#203c3e')],
  sky: [hex('#ffb07c'), hex('#ff8a5e'), hex('#f06a56'), hex('#d4544e'), hex('#b0444c'), hex('#8a3a4a')],
};
const GOLD = { core: hex('#fff4c0'), mid: hex('#ffd070'), edge: hex('#ff9a3a'), deep: hex('#a04a18') };
const L_SUN = normalize3([-0.55, -0.5, 0.65]);
const rustify = (pc, rng, n, W, H) => { for (let k = 0; k < n; k++) { const x = rng.int(0, W - 1), y = rng.int(0, H - 1); if (!pc.alpha(x, y)) continue; const c = pc.get(x, y); const r = FPAL.rust[rng.int(0, 2)]; pc.set(x, y, mixc(c, r, 0.55)); if (rng.chance(0.5)) { const c2 = pc.alpha(x, y + 1) ? pc.get(x, y + 1) : null; if (c2) pc.set(x, y + 1, mixc(c2, r, 0.35)); } } };

// ------------------------------------------------------------------ F_heartlamp: giant furnace sphere-cage
// o: {r, state:'dark'|'lit', seed}. Sphere centre at (W/2, r + 18); struts reach down to the canvas bottom.
export function genHeartlamp(o = {}) {
  const r = o.r || 48, lit = o.state === 'lit', seed = o.seed || 3, rng = new RNG(seed), iron = FPAL.iron;
  const W = 2 * r + 30, H = 2 * r + 44, cx = W / 2, cy = r + 18, pc = new PixelCanvas(W, H);
  const nMer = 7;
  // struts (behind the sphere) down to the platform
  for (let k = 0; k < 7; k++) {
    const fx = (k / 6) * 2 - 1, x0 = cx + fx * r * 0.75, x1 = cx + fx * r * 0.95;
    slab(pc, [[x0 - 3, cy + r * 0.4], [x0 + 3, cy + r * 0.4], [x1 + 3, H], [x1 - 3, H]], iron, 0.3 + (fx < 0 ? 0.08 : 0), { seed: seed + k });
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (x + 0.5 - cx) / r, dy = (y + 0.5 - cy) / r, d2 = dx * dx + dy * dy;
    if (d2 > 1) continue;
    const nz = Math.sqrt(1 - d2), lon = Math.atan2(dx, nz), lat = Math.asin(clamp(dy, -1, 1));
    const shade = lambert(dx, dy, nz, L_SUN);
    let t = 0.06 + shade * 0.42 + (fbm(x * 0.12, y * 0.12, 2, seed) - 0.5) * 0.1;
    const rim = Math.max(0, dx) * Math.pow(1 - nz, 2); t += rim * 0.35;              // warm rim from the sunset side
    const mph = (lon / Math.PI + 0.5) * nMer, mfr = mph - Math.floor(mph), mi = Math.floor(mph);
    const pxPer = Math.max(1, (2 * r / nMer) * nz * 1.4);
    const onRib = mfr < 2.8 / pxPer || mfr > 1 - 1.4 / pxPer;
    const bands = [-0.7, -0.27, 0.13, 0.55];
    let onBand = false, bandEdge = 0; for (const b of bands) { const q = lat - b; if (Math.abs(q) < 0.08) { onBand = true; bandEdge = q < -0.05 ? 1 : q > 0.05 ? -1 : 0; } }
    const inWinBand = lat > -0.2 && lat < 0.08;
    let e = null, c = null;
    if (onRib || onBand) {
      t += 0.2 + bandEdge * 0.15; if (onRib && mfr > 1 - 1.4 / pxPer) t -= 0.3; if (onRib && mfr < 0.9 / pxPer) t += 0.15;
      if (onBand && ((Math.round(lon * 30)) % 3 === 0)) t += 0.18;                   // rivets
    } else if (inWinBand && (lit || Math.abs(lon) < Math.PI / nMer * 1.1)) {
      // cage window between ribs: interior visible
      const centre = Math.abs(lon) < Math.PI / nMer * 0.9;
      const fy = (lat + 0.2) / 0.28, fx = (mfr - 0.5);
      if (lit) {
        const v = 1 - Math.abs(fx) * 1.2 - Math.abs(fy - 0.5) * 0.6;
        c = v > 0.55 ? GOLD.core : v > 0.3 ? GOLD.mid : GOLD.edge; e = mulc(c, 0.85);
      } else if (centre && fy > 0.25 && fy < 0.75) {
        const v = 1 - Math.abs(fy - 0.5) * 3.5;
        c = v > 0.6 ? GOLD.mid : v > 0.25 ? GOLD.edge : GOLD.deep; e = mulc(c, 1.2);
        if (Math.round((fy) * 12) % 3 === 0) { c = mulc(GOLD.deep, 0.6); e = mulc(c, 0.4); }   // grille bars over the slit
      } else { t = 0.04 + (Math.round(fy * 8) % 2) * 0.05; }
    } else {
      // riveted plates
      const pr = Math.abs(((lat + 1.6) * 2.5) % 1 - 0.5) > 0.47 && hash2(mi, 9, seed) < 0.5;
      if (pr) t -= 0.1;
      if (hash2(mi, Math.floor(lat * 6), seed) < 0.25) t -= 0.06;
      if (lit) { const seam = mfr < 3.8 / pxPer && mfr >= 2.8 / pxPer; if (seam) { c = GOLD.edge; e = mulc(GOLD.edge, 0.8); } }
    }
    if (!c) c = rampAt(iron, t, x, y);
    pc.set(x, y, c, e ? { e, h: 0.3 } : { h: 0.9, n: [dx * 0.85, dy * 0.85] });
  }
  rustify(pc, rng, r * r * 0.25, W, H);
  // crown hardware: little domes, valves, pipes, antenna
  const top = cy - r;
  slab(pc, [[cx - 12, top + 4], [cx - 8, top - 4], [cx + 8, top - 4], [cx + 12, top + 4]], iron, 0.4, { seed });
  for (const [ox, h, w] of [[-20, 10, 4], [-6, 14, 3], [10, 9, 5], [22, 7, 3]]) pipe(pc, Math.round(cx + ox), Math.round(top + Math.abs(ox) * 0.25 - h + 4), h, w, { ramp: iron.slice(1), flange: 4, light: L_SUN });
  for (let y = 0; y < top - 2; y++) pc.set(Math.round(cx + 1), y, iron[y % 4 === 0 ? 7 : 4]);
  for (let k = 0; k < 2; k++) { const vx = Math.round(cx - 26 + k * 50), vy = Math.round(top + 10 + k * 4); for (let a = 0; a < 6.3; a += 0.4) pc.set(Math.round(vx + Math.cos(a) * 3), Math.round(vy + Math.sin(a) * 3), iron[6]); }
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ F_tower: buttressed hourglass tower
// o: {w, h, seed, platform (px), waist (0..1)} — platform top at y = 0, railing drawn above (negative y not allowed,
// so the canvas includes a 10px railing band at the top).
export function genHeartTower(o = {}) {
  const W = o.w || 180, H = o.h || 240, seed = o.seed || 7, rng = new RNG(seed), ramp = FPAL.tower;
  const pc = new PixelCanvas(W, H), cx = W / 2, rail = 10, plat = rail + 10, waistY = plat + (H - plat) * (o.waist ?? 0.42);
  const hw = (y) => {
    const P = W * 0.4;   // platform half-width; the base flares wider than the platform
    if (y < plat) return P;
    if (y < plat + 14) return lerp2(P - 4, W * 0.3, (y - plat) / 14);
    if (y < waistY) return lerp2(W * 0.3, W * 0.22, Math.pow((y - plat - 14) / (waistY - plat - 14), 0.8));
    return lerp2(W * 0.22, W * 0.44, Math.pow((y - waistY) / (H - waistY), 1.3));
  };
  const nRib = 7;
  for (let y = rail; y < H; y++) {
    const h = hw(y);
    for (let x = Math.floor(cx - h); x < Math.ceil(cx + h); x++) {
      const u = (x + 0.5 - cx) / h, c = cyl(u, L_SUN);
      let t = 0.14 + Math.pow(c.b, 1.2) * 0.6, n = [c.nx, 0];
      if (y < plat) {   // platform slab
        const j = y - rail; t = 0.42 + (j === 0 ? 0.3 : j === 1 ? 0.12 : j >= 8 ? -0.3 : 0) + (fbm(x * 0.2, y, 2, seed) - 0.5) * 0.15;
        if (j > 2 && j < 8 && x % 9 === 0) t -= 0.25; n = [0, j === 0 ? -0.9 : 0];
      } else {
        const ang = Math.asin(clamp(u, -0.999, 0.999)) / Math.PI + 0.5, ph = ang * nRib, fr = ph - Math.floor(ph);
        const ribW = 0.3;
        if (fr < ribW) {   // buttress rib: raised, lit left edge with verdigris
          const rf = fr / ribW; t += 0.12 + (rf < 0.25 ? 0.18 : rf > 0.8 ? -0.2 : 0);
          if ((y + Math.floor(ph) * 5) % 16 === 0) t -= 0.2;
          n = [c.nx + (rf < 0.25 ? -0.4 : rf > 0.8 ? 0.4 : 0), 0];
        } else {           // masonry between ribs: small blocks
          const row = Math.floor(y / 5), bx = Math.floor((x + (row & 1) * 4) / 8);
          t += (hash2(bx, row, seed) - 0.5) * 0.12 + (y % 5 === 0 ? -0.14 : 0) + ((x + (row & 1) * 4) % 8 === 0 ? -0.1 : 0);
          if (fr > 0.9) t -= 0.18;
        }
        t += (fbm(x * 0.08, y * 0.03, 3, seed) - 0.5) * 0.18;
        t -= Math.max(0, valueNoise(x * 0.5, y * 0.02, seed) - 0.7) * 0.5;
      }
      let col = rampAt(ramp, t, x, y);
      if (t > 0.62 && hash2(x, y, seed + 4) < 0.35) col = mixc(col, FPAL.verd[1], 0.45);
      pc.set(x, y, col, { h: 0.7, n });
    }
    // shadow under the platform
    if (y >= plat && y < plat + 3) for (let x = Math.floor(cx - h); x < cx + h; x++) pc.tint(x, y, 0.5 + (y - plat) * 0.15);
  }
  // outer buttress fins flaring toward the base
  for (const sgn of [-1, 1]) for (const k of [0, 1]) {
    const pts = [];
    for (let y = plat + 6; y <= H; y += 4) { const h = hw(y), out = (k ? 4 : 10) * Math.pow((y - plat) / (H - plat), 1.6) + 2; pts.push([cx + sgn * (h - (k ? 14 : 2) + out), y]); }
    for (let y = H; y >= plat + 6; y -= 4) { const h = hw(y), out = (k ? 4 : 10) * Math.pow((y - plat) / (H - plat), 1.6); pts.push([cx + sgn * (h - (k ? 22 : 9) + out * 0.5), y]); }
    slab(pc, pts, ramp, sgn < 0 ? 0.55 : 0.3, { seed: seed + k * 3 + sgn, hi: 0.25, lo: 0.3, tex: (x, y) => ((y % 18) === 0 ? -0.2 : 0) + (fbm(x * 0.1, y * 0.05, 2, seed) - 0.5) * 0.2 });
  }
  // railing
  for (let x = Math.round(W * 0.1) + 2; x < W * 0.9 - 2; x++) {
    pc.set(x, 0, rampAt(ramp, 0.5, x, 0), { h: 1, n: [0, -0.8] }); pc.set(x, 1, rampAt(ramp, 0.25, x, 1));
    if (x % 7 === 2) for (let y = 2; y < rail; y++) pc.set(x, y, rampAt(ramp, 0.35, x, y));
    if (x % 7 === 2 || x % 14 === 9) pc.set(x, 5, rampAt(ramp, 0.3, x, 5));
  }
  for (let x = Math.round(W * 0.1) + 4; x < W * 0.9 - 4; x++) pc.set(x, 5, rampAt(ramp, 0.3, x, 5));
  // hanging chains from the platform underside
  for (const fx of o.chains || [0.12, 0.22, 0.74, 0.86]) {
    const x = Math.round(W * (0.1 + fx * 0.8)), len = rng.int(40, 110);
    for (let j = 0; j < len; j++) { const y = plat + 2 + j; if (y >= H) break; const k = (j >> 2) & 1; const c = rampAt(FPAL.iron, (j % 4 === 1) ? 0.6 : 0.3, x, y); pc.set(x, y, c); if (!k) { pc.set(x - 1, y, rampAt(FPAL.iron, 0.4, 0, 0)); pc.set(x + 1, y, rampAt(FPAL.iron, 0.15, 0, 0)); } }
  }
  // service pipes up the waist
  for (const fx of [-0.18, 0.16]) pipe(pc, Math.round(cx + fx * W), plat + 14, Math.round(H - plat - 30), 3, { ramp: FPAL.iron.slice(1), flange: 14, light: L_SUN });
  rustify(pc, rng, W * H * 0.07, W, H);
  for (let k = 0; k < W / 3; k++) { const x = rng.int(0, W - 1), y0 = rng.int(plat, H - 20); for (let y = y0; y < y0 + rng.int(4, 18); y++) if (pc.alpha(x, y)) { const c = pc.get(x, y); pc.set(x, y, mixc(c, FPAL.rust[2], 0.35)); } }
  for (let k = 0; k < W * H / 1200; k++) crack(pc, rng.int(0, W - 1), rng.int(plat, H - 1), rng.int(4, 12), rng, 0.6);
  pc.computeNormals(1);
  return pc;
}
const lerp2 = (a, b, t) => a + (b - a) * clamp(t, 0, 1);

// ------------------------------------------------------------------ F_farspire: tiered gothic needle spire
// Stack of setback tiers (ribbed bodies with lit slit windows and a flared skirt), balcony rails, pinnacle
// needles crowning every tier corner, flying buttresses from the pinnacles down to the tier below,
// scaffold poles + ties, and a crocketed central needle with an antenna. o: {w, h, seed, tiers, ramp}.
export function genFarSpire(o = {}) {
  const W = o.w || 80, H = o.h || 200, seed = o.seed || 11, rng = new RNG(seed), ramp = o.ramp || FPAL.spire;
  const pc = new PixelCanvas(W, H), cx = W / 2;
  const L = normalize3([-0.6, -0.4, 0.7]);
  const tone = (x, y, u, extra = 0) => { const c = cyl(clamp(u, -0.99, 0.99), L); let t = 0.14 + c.b * 0.5 + extra + (fbm(x * 0.2, y * 0.08, 2, seed) - 0.5) * 0.14; if (u > 0.78) t += 0.16; return rampAt(ramp, t, x, y); };
  const put = (x, y, c) => pc.set(x, y, c);
  const nT = o.tiers || (H > 150 ? 4 : 3);
  const needleH = Math.round(H * 0.2), bodyTop = needleH;
  // tier geometry bottom -> top
  const tiers = [];
  let yb = H;
  for (let i = 0; i < nT; i++) {
    const f = i / nT, w = W * (0.66 - f * 0.48) , h = Math.round((H - bodyTop) * (i === 0 ? 0.36 : (0.64 / (nT - 1))));
    tiers.push({ w: Math.max(4, w), y0: Math.max(bodyTop, yb - h), y1: yb, flare: i === 0 ? W * 0.32 : W * 0.06 });
    yb -= h;
  }
  // scaffold poles + ties behind everything (thin dark lines)
  for (let k = 0; k < 4 + Math.round(W / 20); k++) {
    const x = Math.round(cx + rng.range(-0.48, 0.48) * W), y0 = rng.int(bodyTop + 10, H * 0.7);
    for (let y = y0; y < H; y++) put(x, y, ramp[2]);
    for (let y = y0; y < H; y += rng.int(8, 14)) for (let dx = -rng.int(2, 6); dx <= rng.int(2, 6); dx++) put(x + dx, y, ramp[2]);
  }
  for (const [ti, T] of tiers.entries()) {
    for (let y = T.y0; y < T.y1; y++) {
      const f = (y - T.y0) / Math.max(1, T.y1 - T.y0), ww = T.w + T.flare * Math.pow(f, 2.2);
      for (let x = Math.floor(cx - ww / 2); x < cx + ww / 2; x++) {
        const u = (x + 0.5 - cx) / (ww / 2); let extra = 0;
        const rib = Math.floor((x - cx + ww) / 3) % 2 === 0; if (rib) extra -= 0.07;
        if ((y - T.y0) % 8 === 0) extra -= 0.1;
        if (Math.abs(u) > 0.92) extra -= 0.12;
        // lit slit windows (rows near each tier top)
        if (!rib && (y - T.y0) % 16 > 3 && (y - T.y0) % 16 < 8 && hash2(x >> 1, (y - T.y0) >> 4, seed + ti) < 0.06) { put(x, y, FPAL.rust[3]); pc.setEmissive(x, y, mulc(FPAL.rust[3], 0.7)); continue; }
        put(x, y, tone(x, y, u, extra));
      }
    }
    // balcony slab + rail at the tier top
    const by = T.y0, bw = T.w / 2 + 3;
    for (let x = Math.round(cx - bw); x < cx + bw; x++) { put(x, by, tone(x, by, (x - cx) / bw, 0.32)); put(x, by + 1, tone(x, by, (x - cx) / bw, -0.12)); if ((x & 3) === 0) for (let j = 1; j < 4; j++) put(x, by - j, ramp[3]); }
    for (let x = Math.round(cx - bw); x < cx + bw; x++) put(x, by - 4, ramp[3]);
    // corner pinnacles + flying buttresses down to the tier below
    const ph = Math.round(Math.min(H * 0.14, 10 + T.w * 0.35));
    for (const s of [-1, 1]) {
      const px = cx + s * (T.w / 2 + 1);
      needle(px, by, Math.max(2, T.w * 0.08), ph);
      if (T.w > 14) needle(cx + s * T.w * 0.22, by, Math.max(2, T.w * 0.06), Math.round(ph * 0.7));
      const lower = tiers[ti - 1];
      if (lower) {
        const x0 = px, y0 = by + 3, x1 = cx + s * (lower.w / 2 + 2), y1 = lower.y0 - 2, n = Math.max(2, Math.abs(y1 - y0));
        for (let i = 0; i <= n; i++) { const t = i / n, x = Math.round(x0 + (x1 - x0) * t + s * Math.sin(t * Math.PI) * 3), y = Math.round(y0 + (y1 - y0) * t); put(x, y, tone(x, y, s * 0.9, 0.18)); put(x, y + 1, tone(x, y, s * 0.5, -0.1)); }
        needle(x1, lower.y0, 2, Math.round(ph * 0.6));
      }
    }
  }
  // crowning needle with crockets + antenna
  const top = tiers[tiers.length - 1];
  needle(cx, top.y0, Math.max(3, top.w * 0.6), top.y0 - 2);
  for (let y = 0; y < Math.round(needleH * 0.35); y++) put(Math.round(cx), y, ramp[4]);
  function needle(x0, yb2, w, h) {
    for (let y = yb2 - h; y < yb2; y++) {
      const f = (y - (yb2 - h)) / h, ww = Math.max(1, w * f);
      for (let x = Math.floor(x0 - ww / 2); x < x0 + ww / 2; x++) put(x, y, tone(x, y, (x + 0.5 - x0) / (ww / 2 + 0.01)));
      if ((y - yb2) % 5 === 0 && ww > 2) { put(Math.floor(x0 - ww / 2) - 1, y, tone(0, y, -0.9)); put(Math.ceil(x0 + ww / 2), y, tone(0, y, 0.9)); }
    }
  }
  // exterior pipes / frame members hugging the lower body
  for (let k = 0; k < Math.round(W / 6); k++) {
    const x = Math.round(cx + rng.range(-0.4, 0.4) * W), y0 = rng.int(H * 0.45, H * 0.85), len = rng.int(H * 0.08, H * 0.25);
    for (let y = y0; y < Math.min(H, y0 + len); y++) if (pc.alpha(x, y)) { put(x, y, tone(x, y, (x - cx) / (W * 0.5), 0.14)); if ((y - y0) % 7 === 0) put(x + 1, y, tone(x, y, 0.5, -0.1)); }
  }
  rustify(pc, rng, W * H * 0.05, W, H);
  return pc;
}

// ------------------------------------------------------------------ skyline / clouds
export function genSkyline(o = {}) {
  // R3: gothic far city — pitched gables, conical towers with needles, belfries with open arches, crenellated
  // keeps, chimney stacks; sparse 1 px warm windows and red beacons on the tallest spires. No flat boxes.
  const W = o.w || 300, H = o.h || 60, seed = o.seed || 21, rng = new RNG(seed), pc = new PixelCanvas(W, H);
  const c0 = hex(o.color || '#b35a64'), c1 = mixc(c0, hex('#ffd0b0'), 0.18), c2 = mulc(c0, 0.86), win = hex('#e8c070'), red = hex('#e05040');
  const col = (x, y, x0, w) => (x === x0 ? c1 : x === x0 + w - 1 ? c2 : c0);
  const fill = (x0, w, yTop) => { for (let y = Math.max(0, Math.round(yTop)); y < H; y++) for (let i = 0; i < w; i++) pc.set(x0 + i, y, col(x0 + i, y, x0, w)); };
  const roof = (x0, w, yb, rh) => { for (let j = 0; j < rh; j++) { const hw = (w / 2) * (1 - j / rh); for (let x = Math.round(x0 + w / 2 - hw); x < x0 + w / 2 + hw; x++) pc.set(x, Math.round(yb - j), x < x0 + w / 2 ? c1 : c0); } };
  const needle = (cx, yb, h) => { for (let j = 0; j < h; j++) pc.set(Math.round(cx), Math.round(yb - j), j < h * 0.4 ? c0 : c2); };
  let x = rng.int(-4, 2);
  while (x < W) {
    const kind = rng.pick(['gable', 'gable', 'cone', 'belfry', 'keep', 'chimney', 'gable', 'cone']);
    const w = kind === 'chimney' ? rng.int(2, 3) : kind === 'cone' ? rng.int(5, 9) : rng.int(7, 14);
    const h = kind === 'chimney' ? rng.int(H * 0.35, H * 0.6) : rng.int(H * 0.2, H * (kind === 'belfry' || kind === 'cone' ? 0.65 : 0.45));
    const top = H - h;
    fill(x, w, top);
    if (kind === 'gable') roof(x - 1, w + 2, top, Math.round(w * 0.6));
    else if (kind === 'cone') { roof(x - 1, w + 2, top, Math.round(w * 1.4)); needle(x + w / 2, top - w * 1.4, rng.int(3, 8)); if (h > H * 0.45 && rng.chance(0.6)) { const by = Math.round(top - w * 1.4 - 6); pc.set(Math.round(x + w / 2), by, red); pc.setEmissive(Math.round(x + w / 2), by, mulc(red, 1.4)); } }
    else if (kind === 'belfry') { const ay = top + 2; for (let j = 0; j < 5; j++) for (let i = 2; i < w - 2; i++) if (j > 1 || Math.abs(i - (w - 1) / 2) < (w - 4) / 2 - (1 - j)) pc.erase(x + i, ay + j); roof(x - 1, w + 2, top, Math.round(w * 0.9)); needle(x + w / 2, top - w * 0.9, 4); }
    else if (kind === 'keep') { for (let i = 0; i < w; i += 2) { pc.set(x + i, top - 1, c0); pc.set(x + i, top - 2, i === 0 ? c1 : c0); } }
    else if (kind === 'chimney') { for (let j = 1; j < 6; j++) pc.set(x + (j >> 1), top - j - 2, mixc(c0, hex('#e8a0a0'), 0.3 + j * 0.06)); }
    // windows: sparse warm dots
    for (let y = top + 3; y < H - 2; y += 4) for (let i = 1; i < w - 1; i += 3) if (hash2(x + i, y, seed) < 0.12) { pc.set(x + i, y, win); pc.setEmissive(x + i, y, mulc(win, 0.6)); }
    x += w + rng.int(-2, 2);
  }
  return pc;
}
export function genCloudSea(o = {}) {
  const W = o.w || 320, H = o.h || 90, pc = new PixelCanvas(W, H);
  cloudBank(pc, 0, 0, W, H, o.tones || FPAL.cloud, { seed: o.seed || 5, rmin: (o.rmin || 7) * 1.4, rmax: (o.rmax || 20) * 1.3, depth: o.depth || 12, spread: o.spread ?? 0.45, dither: 0.12 });
  // 1 px warm rim on puff tops facing the sun (upper-left), plus a mint step under it
  if (o.rim !== false) {
    const rim = hex(o.rimColor || '#ffb08a');
    for (let x = 0; x < W; x++) for (let y = 1; y < H; y++) if (pc.alpha(x, y) && !pc.alpha(x, y - 1)) {
      if (hash2(x, y, 3) < 0.85) pc.set(x, y, mixc(pc.get(x, y), rim, 0.75));
      if (pc.alpha(x, y + 1)) pc.set(x, y + 1, mixc(pc.get(x, y + 1), FPAL.cloud[0], 0.5));
    }
  }
  return pc;
}
// Sunset cloud deck: mottled flattened puffs in warm tones, denser and darker toward the top.
export function genSkyClouds(o = {}) {
  // R3: banded lens strips with 3 flat steps (dark top, body, sunlit underside) and 2x2 Bayer only on the step
  // boundaries; strips wrap around x so adjacent tiles join seamlessly (no hard vertical cuts).
  const W = o.w || 320, H = o.h || 120, seed = o.seed || 9, rng = new RNG(seed), pc = new PixelCanvas(W, H);
  const rows = o.count || 14;
  const B4b = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], bay = (x, y) => (B4b[((y & 3) << 2) | (x & 3)] + 0.5) / 16;
  const sets = o.tones || [
    [hex('#693b49'), hex('#8a4a54'), hex('#b35a64')],     // high: dark plum, lit underside rose
    [hex('#8a4a54'), hex('#c8636c'), hex('#e8826a')],
    [hex('#b35a64'), hex('#d96160'), hex('#ffb08a')],     // low near the horizon: rose with sunlit underside
  ];
  for (let k = 0; k < rows; k++) {
    const y0 = Math.round(rng.range(-4, H - 18)), x0 = rng.int(0, W - 1), w = rng.int(70, 200), h = rng.int(10, 22), f = clamp(y0 / H, 0, 0.999);
    const tt = sets[Math.floor(f * sets.length)];
    for (let i = 0; i < w; i++) {
      const p = Math.pow(Math.sin(Math.PI * (i + 0.5) / w), 0.7);
      const bump = Math.abs(Math.sin(i * 0.19 + k)) * 2.5 + Math.abs(Math.sin(i * 0.07 + k * 3)) * 3;
      const top = h * (0.62 - 0.55 * p) - bump * p, bot = h * (0.62 + 0.22 * p);
      const x = (x0 + i) % W;
      for (let j = Math.floor(top); j <= Math.ceil(bot); j++) {
        if (j < top || j > bot) continue;
        const rel = (j - top) / Math.max(1, bot - top) + (bay(x, y0 + j) - 0.5) * 0.18;
        const c = rel < 0.38 ? tt[0] : rel < 0.78 ? tt[1] : tt[2];
        pc.set(x, y0 + j, c, { h: 0.3 });
      }
    }
  }
  return pc;
}

// ------------------------------------------------------------------ bridge supports
export function genBridgeArches(o = {}) {
  const W = o.w || 320, H = o.h || 50, span = o.span || 48, seed = o.seed || 31, ramp = FPAL.brick, pc = new PixelCanvas(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const lx = (x % span) - span / 2, r = span / 2 - 6;
    if (y > 6 && Math.hypot(lx, Math.max(0, H - y - (H - 6 - r)) * 1.0) < r && y > H - r * 2 + 0) {}
    const archTop = 8 + r - Math.sqrt(Math.max(0, r * r - lx * lx));
    if (Math.abs(lx) < r && y > archTop) continue;
    const row = Math.floor(y / 4), bx = Math.floor((x + (row & 1) * 4) / 8);
    let t = 0.3 + (hash2(bx, row, seed) - 0.5) * 0.15 + (y % 4 === 0 ? -0.15 : 0);
    if (Math.abs(lx) < r + 2 && Math.abs(y - archTop) < 2) t += 0.15;
    t -= y / H * 0.2;
    pc.set(x, y, rampAt(ramp, t, x, y), { h: 0.6 });
  }
  return pc;
}

// ------------------------------------------------------------------ smaller props
export function genSpireRib(o = {}) {
  const W = o.w || 26, H = o.h || 200, seed = o.seed || 41, rng = new RNG(seed), ramp = FPAL.tower, pc = new PixelCanvas(W, H);
  const bend = o.bend ?? 10;
  for (let y = 0; y < H; y++) {
    const off = Math.round(bend * Math.sin((y / H) * Math.PI)), w = W - bend;
    for (let i = 0; i < w; i++) {
      const x = off + i, u = (i + 0.5) / w * 2 - 1, c = cyl(u, L_SUN);
      let t = 0.15 + c.b * 0.6 + (fbm(x * 0.2, y * 0.05, 2, seed) - 0.5) * 0.15;
      if (i === 2 || i === w - 3) t -= 0.18;
      if (y % 22 < 3) t += y % 22 === 0 ? 0.25 : y % 22 === 2 ? -0.25 : 0.05;
      if (y % 22 === 1 && i % 4 === 1) t += 0.35;
      let col = rampAt(ramp, t, x, y); if (t > 0.6 && hash2(x, y, seed) < 0.3) col = mixc(col, FPAL.verd[1], 0.5);
      pc.set(x, y, col, { n: [c.nx, 0], h: 0.8 });
    }
  }
  rustify(pc, rng, W * H * 0.05, W, H);
  return pc;
}
export function genBrazier(o = {}) {
  const lit = o.lit !== false, pc = new PixelCanvas(17, 26), iron = FPAL.iron;
  for (const [x0, x1] of [[3, 6], [13, 10], [8, 8]]) for (let y = 12; y < 26; y++) { const x = Math.round(x0 + (x1 - x0) * (y - 12) / 14); pc.set(x, y, iron[(x0 < 8) ? 6 : 3]); }
  for (let y = 8; y < 13; y++) { const w = 8 - (y - 8); for (let x = 8 - w; x <= 8 + w; x++) pc.set(x, y, rampAt(iron, y === 8 ? 0.7 : x < 8 ? 0.45 : 0.25, x, y), { h: 0.9 }); }
  rivets(pc, 2, 9, 14, 3, iron);
  if (lit) for (let y = 0; y < 8; y++) for (let x = 4; x < 13; x++) {
    const v = 1 - Math.abs(x - 8) / (4.5 - y * 0.45) - (8 - y) * 0.02; if (v < 0) continue;
    const c = v > 0.6 && y > 3 ? GOLD.core : v > 0.3 ? GOLD.mid : GOLD.edge; pc.set(x, y, c, { e: mulc(c, 1.5) });
  }
  return pc;
}
export function genBell(o = {}) {
  const W = o.w || 34, H = o.h || 40, pc = new PixelCanvas(W, H), cx = W / 2;
  const bronze = makeRamp(['#1a1008', '#3a2414', '#6a4422', '#9a6a34', '#c89a54', '#ecc880'], 10);
  box(pc, 0, 0, W, 4, FPAL.tower, 0.45, {});       // yoke
  for (let y = 4; y < H; y++) {
    const f = (y - 4) / (H - 4), hw = (W * 0.18) + (W * 0.3) * Math.pow(f, 1.8) + (f > 0.9 ? 2 : 0);
    for (let x = Math.floor(cx - hw); x < cx + hw; x++) {
      const u = (x + 0.5 - cx) / hw, c = cyl(u, L_SUN);
      let t = 0.15 + c.b * 0.75; if (f > 0.9) t += y === H - 3 ? 0.25 : -0.1; if (Math.abs(f - 0.35) < 0.03 || Math.abs(f - 0.8) < 0.03) t -= 0.2;
      let col = rampAt(bronze, t, x, y); if (fbm(x * 0.3, y * 0.2, 2, 7) > 0.62) col = mixc(col, FPAL.verd[1], 0.6);
      pc.set(x, y, col, { n: [c.nx, 0], h: 0.8 });
    }
  }
  return pc;
}
export function genLiftCage(o = {}) {
  const W = o.w || 40, H = o.h || 30, iron = FPAL.iron, pc = new PixelCanvas(W, H);
  box(pc, 0, H - 5, W, 5, iron, 0.45, { hi: 0.3 }); rivets(pc, 0, H - 3, W, 5, iron);
  box(pc, 2, 0, W - 4, 3, iron, 0.4, {});
  for (let x = 2; x < W - 2; x += 5) for (let y = 3; y < H - 5; y++) pc.set(x, y, rampAt(iron, x < W / 2 ? 0.5 : 0.3, x, y));
  for (let x = 2; x < W - 2; x++) pc.set(x, Math.round(H * 0.45), rampAt(iron, 0.4, x, 0));
  return pc;
}

// ------------------------------------------------------------------ registrations
const key = (n, d, ks) => `${n}:` + ks.map((k) => d[k] ?? '').join(':');
registerProp('F_heartlamp', (d) => {
  const lit = d.state === 'lit';
  const sprite = cached(key('F_heart', d, ['r', 'state', 'seed']), () => genHeartlamp(d));
  const r = d.r || 48, cy = d.y - sprite.h + r + 18;
  return { sprite, z: d.z ?? -18,
    lights: lit
      ? [{ x: d.x, y: cy, color: '#ffc070', radius: d.radius || 280, intensity: d.intensity ?? 1.3, z: 60, halo: 0.35, k: 12, flicker: 0.06, flickerHz: 2 }]
      : [{ x: d.x, y: cy, color: '#ff8a3a', radius: d.radius || 70, intensity: d.intensity ?? 0.8, z: 20, halo: 0.6, shadow: false, flicker: 0.2, flickerHz: 1.5 }] };
});
registerProp('F_tower', (d) => ({ sprite: cached(key('F_tower', d, ['w', 'h', 'seed', 'waist']), () => genHeartTower(d)), z: d.z ?? -20, fog: d.fog || 0 }));
registerProp('F_farspire', (d) => ({ sprite: cached(key('F_farspire2', d, ['w', 'h', 'seed', 'tiers']), () => genFarSpire(d)) }));
registerProp('F_skyline', (d) => ({ sprite: cached(key('F_skyline', d, ['w', 'h', 'seed', 'color']), () => genSkyline(d)) }));
registerProp('F_cloudsea', (d) => ({ sprite: cached(key('F_cloudsea', d, ['w', 'h', 'seed', 'low', 'rmin', 'rmax', 'depth', 'spread']), () => genCloudSea({ ...d, tones: d.low ? FPAL.cloudLow : FPAL.cloud })) }));
registerProp('F_skyclouds', (d) => ({ sprite: cached(key('F_skyclouds', d, ['w', 'h', 'seed', 'count']), () => genSkyClouds(d)) }));
registerProp('F_bridgearches', (d) => ({ sprite: cached(key('F_arches', d, ['w', 'h', 'span', 'seed']), () => { const pc = genBridgeArches(d); pc.computeNormals(1); return pc; }), z: d.z ?? -2, anchor: d.anchor || 'tl' }));
registerProp('F_spire_rib', (d) => ({ sprite: cached(key('F_rib', d, ['w', 'h', 'seed', 'bend']), () => { const pc = genSpireRib(d); pc.computeNormals(1); return pc; }), z: d.z ?? -14 }));
registerProp('F_brazier', (d) => ({ sprite: cached(key('F_brazier', d, ['lit']), () => { const pc = genBrazier(d); pc.computeNormals(1); return pc; }), z: d.z ?? 2,
  lights: d.lit === false ? [] : [{ x: d.x, y: d.y - 22, color: '#ffb060', radius: d.radius || 90, intensity: 1.4, z: 16, halo: 0.8, flicker: 0.25, flickerHz: 8 }] }));
registerProp('F_bell', (d) => ({ sprite: cached(key('F_bell', d, ['w', 'h']), () => { const pc = genBell(d); pc.computeNormals(1); return pc; }), z: d.z ?? -6, anchor: d.anchor || 'tc' }));
// Chain lift: cage hung from chains; def {x, y (cage floor), w, top (chain anchor y), path:[[x,y]..], speed}.
let liftId = 0;
registerProp('F_chain_lift', (d) => {
  const cage = cached(key('F_cage', d, ['w']), () => { const pc = genLiftCage(d); pc.computeNormals(1); return pc; });
  const id = ++liftId, w = d.w || 40, top = d.top ?? d.y - 200;
  let px = d.x - w / 2, py = d.y - 5;
  return {
    body: { x: px, y: py, w, h: 6, oneway: true, path: d.path, speed: d.speed, liftId: id },
    update(dt, t, scene) { const p = scene.physics.platforms.find((q) => q.liftId === id); if (p) { px = p.x; py = p.y; } },
    draw(r) {
      r.sprite(cage, Math.round(px), Math.round(py + 5 - cage.h), { z: d.z ?? 3 });
      for (const cx of [px + 4, px + w - 5]) for (let y = top; y < py + 5 - cage.h; y += 4) r.rect(Math.round(cx), y, 1, 3, [0.25, 0.25, 0.28, 1], { z: (d.z ?? 3) - 0.1 });
    },
  };
});
