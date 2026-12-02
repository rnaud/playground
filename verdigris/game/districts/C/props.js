// District C — Lantern District prop generators (owner: district-C builder).
// Night gothic-industrial city (ref3): dense facades with warm sodium windows and tall green-lit
// lancet windows, bridges on columns with lamps + string lights, chimneys, far towers with red beacons.
// Everything is painted procedurally into PixelCanvas buffers and cached in the atlas.

import { PixelCanvas, RNG, makeRamp, hex, mixc, mulc, rampAt, bayer, clamp, lerp, hash2, valueNoise, fbm, cached } from '../../../engine/pixel.js';
import { registerProp } from '../../../engine/scene.js';
import { wire, cyl, put, glowPx, reg } from './util.js';

// ------------------------------------------------------------------ palette (ART.md §2C)
export const CP = {
  wall: makeRamp(['#04191a', '#062218', '#0a2e22', '#0e3b2d', '#134838', '#1a5746', '#246a56'], 9), // lifted toward ref3 #0e4e3e (R2-style #3)
  far: makeRamp(['#021a14', '#05261d', '#0a3429', '#11463a', '#1c5e4e', '#2e7a66'], 8),
  iron: makeRamp(['#000604', '#02100b', '#061c15', '#0c2b21', '#153d31', '#235646', '#37735f'], 9),
  roof: makeRamp(['#010806', '#03120d', '#061d16', '#0b2a20', '#123a2d', '#1b4c3c'], 7),
  warm: hex('#e09a48'), warmCore: hex('#ffdc98'), warmDim: hex('#8a6a30'), warmDeep: hex('#5a4020'),
  green: hex('#9fd08a'), greenCore: hex('#d8f4b0'), greenDim: hex('#4f8c5c'),
  teal: hex('#62d5c0'), red: hex('#ff5a44'), silhouette: hex('#010805'), sil2: hex('#03130d'),
};

// ------------------------------------------------------------------ windows
// Gothic lancet (pointed) window with a mullion grid. lit: glow colour or null.
export function lancet(pc, x, y, w, h, o = {}) {
  const R = w, ah = Math.round(w * 0.87), frame = o.frame || CP.wall;
  const glow = o.glow ? hex(o.glow) : null, core = glow ? mixc(glow, [255, 255, 230], 0.45) : null;
  const inside = (px, py, s) => {
    const xx = px + 0.5, yy = py + 0.5;
    if (xx < x + s || xx > x + w - s || yy > y + h - s) return false;
    if (yy < y + ah) {
      const d1 = Math.hypot(xx - x, yy - (y + ah)), d2 = Math.hypot(xx - (x + w), yy - (y + ah));
      return d1 <= R - s && d2 <= R - s;
    }
    return true;
  };
  const gx = o.grid || 2;
  for (let py = y - 1; py < y + h; py++) for (let px = x; px < x + w; px++) {
    if (!inside(px, py, 0)) continue;
    if (!inside(px, py, 1)) { put(pc, frame, px, py, px < x + w / 2 ? 0.55 : 0.3, { h: 0.7 }); continue; }
    const lx = px - x, ly = py - y;
    const mull = (lx % gx === 0) || (ly % 3 === 0 && ly > ah - 2) || ly === Math.round(h * 0.55);
    if (glow) {
      if (mull) { pc.set(px, py, mulc(glow, 0.32), { h: 0.3, e: mulc(glow, 0.12) }); continue; }
      const v = clamp(0.35 + (ly / h) * 0.75 + (bayer(px, py) - 0.5) * 0.25);
      const c = mixc(mulc(glow, 0.7), core, v * 0.8);
      pc.set(px, py, c, { h: 0.2, e: mulc(c, o.emissive ?? 1.1) });
    } else pc.set(px, py, mull ? frame[2] : frame[0], { h: 0.2 });
  }
}
// Small rectangular window. lit: 'warm' | 'green' | null.
function smallWindow(pc, x, y, w, h, lit, k = 1) {
  if (!lit) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) pc.set(x + i, y + j, CP.wall[0], { h: 0.2 });
    for (let i = 0; i < w; i++) pc.set(x + i, y + h, CP.wall[5], { h: 0.6 });
    return;
  }
  const g = lit === 'green' ? CP.green : CP.warm, core = lit === 'green' ? CP.greenCore : CP.warmCore;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let c = j === 0 && h > 2 ? mulc(g, 0.75) : (j === h - 1 && h > 2 ? core : g);
    if (w >= 3 && h >= 4 && i === Math.floor(w / 2)) c = mulc(g, 0.45); // mullion
    glowPx(pc, x + i, y + j, c, 0.95 * k);
  }
  for (let i = 0; i < w; i++) pc.set(x + i, y + h, mulc(g, 0.4), { h: 0.6, e: mulc(g, 0.15 * k) }); // lit sill
}

// ------------------------------------------------------------------ gothic building facade
// o: {w, h, seed, roof:'gable'|'spire'|'mansard'|'flat', tiers, floorH, bay, lit (0..1), green (0..1),
//     arched (count of tall lancets), archGlow, turret, chimneys, ramp, tone, detail}
export function genBuilding(o = {}) {
  const W = o.w || 80, H = o.h || 140, seed = o.seed || 1, rng = new RNG(seed);
  const ramp = o.ramp || CP.wall, roofRamp = o.roofRamp || CP.roof;
  const pc = new PixelCanvas(W, H);
  const fh = o.floorH || rng.int(9, 12), bay = o.bay || rng.int(6, 8);
  const lit = o.lit ?? 0.42, green = o.green ?? 0.12, tone = o.tone || 0;
  const roof = o.roof || rng.pick(['gable', 'spire', 'mansard', 'flat', 'gable', 'mansard']);
  const turret = o.turret ?? rng.chance(0.4);
  // tiers (bottom -> top), x insets
  const nT = o.tiers || rng.int(1, 3), tiers = [];
  let x0 = turret ? 0 : 0, x1 = W;
  const tW0 = turret ? Math.max(8, Math.round(W * 0.16)) : 0, tSide = rng.chance(0.5) ? -1 : 1;
  if (turret) { if (tSide < 0) x0 = tW0 - 2; else x1 = W - tW0 + 2; }
  for (let i = 0; i < nT; i++) {
    if (i > 0) { const ins = rng.int(2, Math.max(3, Math.round((x1 - x0) * 0.14))); x0 += ins; x1 -= rng.int(2, Math.max(3, Math.round((x1 - x0) * 0.14))); }
    tiers.push({ x0, x1 });
  }
  const topW = tiers[nT - 1].x1 - tiers[nT - 1].x0;
  const roofH = Math.round(roof === 'spire' ? Math.min(H * 0.42, topW * 1.6) : roof === 'gable' ? Math.min(H * 0.3, topW * 0.5) : roof === 'mansard' ? Math.min(H * 0.12, 14) : 3);
  const bodyH = H - roofH - 6;
  let yb = H;
  for (let i = 0; i < nT; i++) {
    const share = nT === 1 ? 1 : i === 0 ? 0.5 : (0.5 / (nT - 1));
    const th = Math.max(fh + 2, Math.round(bodyH * share / fh) * fh);
    tiers[i].y1 = yb; tiers[i].y0 = i === nT - 1 ? H - bodyH : Math.max(H - bodyH + fh, yb - th); yb = tiers[i].y0;
  }
  const shadeWall = (x, y, t0, tr) => {
    const lx = x - tr.x0, ly = y - tr.y0, w = tr.x1 - tr.x0;
    let t = 0.34 + tone + t0;
    if (lx === 0) t += 0.26; else if (lx === 1) t += 0.08; if (lx === w - 1) t -= 0.25;
    const pb = lx % bay; if (pb === 0) t += 0.16; else if (pb === 1) t -= 0.12;
    const fl = ly % fh; if (fl === 0) t += 0.24; else if (fl === 1) t -= 0.14; else if (fl === 2) t -= 0.05;
    t += (hash2(x >> 1, y, seed) - 0.5) * 0.14;
    if (pb > 1 && (lx & 1) === 0) t -= 0.07;            // fine vertical ribbing (ref3 lattice look)
    if (fl === Math.floor(fh / 2) + 2) t += 0.08;        // half-floor string course
    return t;
  };
  // turret (behind main)
  if (turret) {
    const tx0 = tSide < 0 ? 0 : W - tW0, ty0 = Math.round(H - bodyH - roofH * 0.3 - fh), tw = tW0;
    const cap = Math.round(tw * 1.8);
    for (let y = ty0; y < H; y++) for (let x = tx0; x < tx0 + tw; x++) {
      const u = (x - tx0 + 0.5) / tw * 2 - 1;
      let t = cyl(u, -0.7, 0.1) * 0.45 + 0.12 + tone + ((y - ty0) % fh === 0 ? 0.16 : 0) + (hash2(x, y >> 1, seed + 3) - 0.5) * 0.1;
      put(pc, ramp, x, y, t, { h: 0.6, n: [u * 0.8, 0] });
    }
    for (let f = ty0 + 4; f < H - 6; f += fh) if (hash2(f, 3, seed) < lit + 0.1) smallWindow(pc, tx0 + Math.floor(tw / 2) - 1, f, 2, Math.min(4, fh - 5), hash2(f, 5, seed) < green ? 'green' : 'warm');
    for (let j = 0; j < cap; j++) { // conical cap
      const hw = (tw / 2 + 1) * (j / cap), cx = tx0 + tw / 2;
      for (let x = Math.floor(cx - hw); x < Math.ceil(cx + hw); x++) put(pc, roofRamp, x, ty0 - cap + j, (x < cx ? 0.55 : 0.25) + ((j % 3) === 0 ? -0.15 : 0), { h: 0.7 });
    }
    for (let j = 0; j < 5; j++) pc.set(tx0 + Math.floor(tw / 2), ty0 - cap - j, roofRamp[4], { h: 0.9 });
  }
  // tiers
  for (let i = 0; i < nT; i++) {
    const tr = tiers[i];
    for (let y = tr.y0; y < tr.y1; y++) for (let x = tr.x0; x < tr.x1; x++) {
      put(pc, ramp, x, y, shadeWall(x, y, 0, tr), { h: (x - tr.x0) % bay === 0 ? 0.65 : 0.5 });
    }
    // cornice at tier top + pinnacles
    for (let x = tr.x0 - 1; x <= tr.x1; x++) { put(pc, ramp, x, tr.y0, 0.75 + tone, { h: 0.9 }); put(pc, ramp, x, tr.y0 + 1, 0.15, { h: 0.7 }); }
    if (i < nT - 1 || roof === 'flat') {
      for (let x = tr.x0; x < tr.x1; x += 3) put(pc, ramp, x, tr.y0 - 1, 0.5 + tone, { h: 0.9 }); // crenel teeth
      for (const px of [tr.x0, tr.x1 - 1]) for (let j = 1; j < 7; j++) put(pc, ramp, px, tr.y0 - j, j > 5 ? 0.8 : 0.45 + tone, { h: 0.9 });
    }
    // windows per bay/floor (style varies per building: rect / arched / tall / paired, blank bays)
    const w = tr.x1 - tr.x0, nb = Math.floor((w - 2) / bay);
    const style = o.winStyle || ['rect', 'arch', 'tall', 'pair', 'arch'][Math.floor(hash2(i, 5, seed) * 5)];
    const blankEvery = hash2(i, 6, seed) < 0.4 ? rng.int(3, 5) : 0;
    const ww = style === 'pair' ? 3 : bay >= 8 ? 3 : 2, wh = Math.max(2, Math.min(style === 'tall' ? 8 : 6, fh - (style === 'tall' ? 3 : 5)));
    for (let fy = tr.y0 + 3; fy + wh + 1 < tr.y1 - 1; fy += fh) for (let b = 0; b < nb; b++) {
      if (blankEvery && b % blankEvery === blankEvery - 1) continue;
      const wx = tr.x0 + 1 + b * bay + Math.floor((bay - ww) / 2) + 1;
      const run = Math.floor((b + hash2(fy, 7, seed) * 3) / 3), r = valueNoise(b * 0.45 + seed % 7, fy * 0.09, seed) * 0.55 + hash2(run + tr.x0, fy, seed) * 0.25 + hash2(b, fy, seed + 2) * 0.2;
      const kind = r < lit ? (hash2(run, fy, seed + 9) < green ? 'green' : 'warm') : null;
      smallWindow(pc, wx, fy, ww, wh, kind, 0.85 + hash2(b, fy, 4) * 0.4);
      if (style === 'arch' && ww >= 2) { put(pc, ramp, wx, fy, 0.34 + tone); put(pc, ramp, wx + ww - 1, fy, 0.34 + tone); put(pc, ramp, wx - 1, fy - 1, 0.55 + tone); put(pc, ramp, wx + ww, fy - 1, 0.55 + tone); for (let q = 0; q < ww; q++) put(pc, ramp, wx + q, fy - 2, 0.6 + tone); }
      if (style === 'pair') for (let q = 0; q < wh; q++) put(pc, ramp, wx + 1, fy + q, 0.3 + tone);
    }
    // oriels: protruding bay boxes spanning 2-3 floors
    for (let k = 0, n = (o.oriels ?? rng.int(0, 2)); k < n && nb > 3; k++) {
      const ob = rng.int(0, nb - 2), ox0 = tr.x0 + ob * bay + 1, ox1 = Math.min(tr.x1 - 1, ox0 + bay * 2 + 1);
      const oy0 = tr.y0 + rng.int(1, Math.max(1, Math.floor((tr.y1 - tr.y0) / fh) - 3)) * fh, oy1 = Math.min(tr.y1 - 2, oy0 + fh * rng.int(2, 3));
      for (let y = oy0; y < oy1; y++) for (let x = ox0; x < ox1; x++) {
        const edge = x === ox0 ? 0.32 : x === ox1 - 1 ? -0.2 : 0, ly = (y - oy0) % fh;
        put(pc, ramp, x, y, 0.38 + tone + edge + (y === oy0 ? 0.35 : 0) + (ly === 0 ? 0.15 : 0), { h: 0.85 });
      }
      for (let fy = oy0 + 3; fy + 4 < oy1; fy += fh) for (let x = ox0 + 2; x < ox1 - 3; x += 4) smallWindow(pc, x, fy, 2, Math.min(4, fh - 5), hash2(x, fy, seed + 11) < lit * 1.6 ? 'warm' : null);
      for (let x = ox0; x < ox1; x++) { pc.tint(x, oy1, 0.5); pc.tint(x, oy1 + 1, 0.7); }
      for (let j = 1; j < 4; j++) put(pc, ramp, Math.round((ox0 + ox1) / 2), oy0 - j, 0.6 + tone);
    }
    // balconies
    for (let fy = tr.y0 + fh * 2; fy < tr.y1 - 4; fy += fh * rng.int(2, 4)) if (rng.chance(0.55)) {
      const bx0 = tr.x0 + rng.int(0, 4) * bay, bx1 = Math.min(tr.x1, bx0 + rng.int(2, 5) * bay);
      for (let x = bx0; x < bx1; x++) { put(pc, CP.iron, x, fy - 3, 0.75, { h: 0.95 }); if ((x - bx0) % 2 === 0) { put(pc, CP.iron, x, fy - 2, 0.5, { h: 0.95 }); put(pc, CP.iron, x, fy - 1, 0.45, { h: 0.95 }); } put(pc, CP.iron, x, fy, 0.25, { h: 0.95 }); }
    }
    // drain pipes
    for (let k = 0; k < (o.pipes ?? rng.int(0, 2)); k++) {
      const px = tr.x0 + rng.int(2, w - 3);
      for (let y = tr.y0 + 2; y < tr.y1; y++) { put(pc, CP.iron, px, y, (y % 9 === 0) ? 0.8 : 0.55, { h: 0.8 }); }
    }
  }
  // tall lancet windows (on the bottom tier)
  const nA = o.arched ?? 0;
  if (nA > 0) {
    const tr = tiers[0], aw = o.archW || Math.max(5, Math.min(9, Math.round((tr.x1 - tr.x0) / (nA * 2.6)))), ah = o.archH || Math.min(tr.y1 - tr.y0 - fh * 2, fh * 4 + 3);
    const total = nA * aw + (nA - 1) * 2, ax0 = o.archX ?? Math.round(tr.x0 + (tr.x1 - tr.x0 - total) / 2);
    const ay = o.archY ?? (tr.y0 + fh + 2);
    // surround (recessed frame)
    for (let y = ay - Math.round(aw * 0.6) - 3; y < ay + ah + 3; y++) for (let x = ax0 - 3; x < ax0 + total + 3; x++) put(pc, ramp, x, y, 0.14 + (x === ax0 - 3 ? 0.35 : 0) + (y === ay + ah + 2 ? 0.4 : 0), { h: 0.4 });
    for (let k = 0; k < nA; k++) lancet(pc, ax0 + k * (aw + 2), ay, aw, ah, { glow: o.archGlow === null ? null : (o.archGlow || '#b4e09a'), frame: ramp, emissive: o.archEmissive ?? 1.1 });
  }
  // roof
  const tr = tiers[nT - 1], cx = (tr.x0 + tr.x1) / 2, ry1 = tr.y0;
  const roofLine = new Array(W).fill(ry1);
  if (roof === 'gable' || roof === 'spire') {
    const hw0 = (tr.x1 - tr.x0) / 2 + 1;
    for (let j = 0; j < roofH; j++) {
      const hw = hw0 * ((j + 1) / roofH), y = ry1 - roofH + j;
      for (let x = Math.floor(cx - hw); x < Math.ceil(cx + hw); x++) {
        const left = x < cx, edge = x === Math.floor(cx - hw) || x === Math.ceil(cx + hw) - 1;
        let t = (left ? 0.52 : 0.26) + tone + (j % 3 === 0 ? -0.18 : 0) + (edge ? 0.3 : 0);
        if (roof === 'spire' && (Math.round(x - cx) % 4 === 0)) t += 0.12;
        put(pc, roofRamp, x, y, t, { h: 0.75, n: [left ? -0.5 : 0.5, -0.4] });
        roofLine[x] = Math.min(roofLine[x], y);
      }
    }
    const fin = roof === 'spire' ? 9 : 4;
    for (let j = 1; j <= fin; j++) pc.set(Math.floor(cx), ry1 - roofH - j, j === fin ? roofRamp[6] : roofRamp[4], { h: 0.9 });
    if (roof === 'spire') pc.set(Math.floor(cx) - 1, ry1 - roofH - fin + 3, roofRamp[4]), pc.set(Math.floor(cx) + 1, ry1 - roofH - fin + 3, roofRamp[4]);
    // lucarne / round window in the gable
    if (roofH > 12 && rng.chance(0.75)) { const wy = ry1 - Math.round(roofH * 0.45); smallWindow(pc, Math.floor(cx) - 1, wy, 2, 3, rng.chance(lit + 0.25) ? 'warm' : null); }
    if (roof === 'spire' && roofH > 30) for (let k = 0; k < 3; k++) { const wy = ry1 - Math.round(roofH * (0.2 + k * 0.18)); if (rng.chance(0.5)) glowPx(pc, Math.floor(cx), wy, CP.warm, 1.2); }
  } else if (roof === 'mansard') {
    for (let j = 0; j < roofH; j++) {
      const ins = Math.round((roofH - j) * 0.45), y = ry1 - roofH + j;
      for (let x = tr.x0 + ins - 1; x < tr.x1 - ins + 1; x++) {
        let t = 0.35 + tone + (j === 0 ? 0.3 : 0) + (j % 2 ? -0.12 : 0) + (x < cx ? 0.08 : -0.08);
        put(pc, roofRamp, x, y, t, { h: 0.75, n: [0, -0.5] }); roofLine[x] = Math.min(roofLine[x], y);
      }
    }
    for (let x = tr.x0 + 3; x < tr.x1 - 5; x += bay + 1) if (rng.chance(0.7)) { // dormers
      const dy = ry1 - roofH + 2;
      for (let j = -2; j < 5; j++) for (let i = -1; i < 4; i++) put(pc, roofRamp, x + i, dy + j, j === -2 ? 0.7 : 0.3, { h: 0.85 });
      smallWindow(pc, x, dy, 3, 3, rng.chance(lit + 0.1) ? (rng.chance(green) ? 'green' : 'warm') : null);
    }
  }
  // chimneys + antennas + pinnacles on the roof line
  const nC = o.chimneys ?? rng.int(0, 3);
  const chim = [];
  for (let k = 0; k < nC; k++) {
    const x = Math.round(lerp(tr.x0 + 2, tr.x1 - 6, rng.next())), cw = rng.int(3, 5), ch = rng.int(6, 14);
    const base = Math.max(roofLine[x] ?? ry1, roofLine[x + cw - 1] ?? ry1) + 2;
    for (let y = base - ch; y < base; y++) for (let i = 0; i < cw; i++) put(pc, ramp, x + i, y, (i === 0 ? 0.6 : 0.3) + ((y - base) % 4 === 0 ? 0.1 : 0) + tone, { h: 0.8 });
    for (let i = -1; i <= cw; i++) put(pc, ramp, x + i, base - ch, 0.7 + tone, { h: 0.9 });
    chim.push([x + cw / 2, base - ch]);
  }
  if (o.antenna ?? rng.chance(0.35)) {
    const x = Math.round(lerp(tr.x0 + 3, tr.x1 - 3, rng.next())), ah = rng.int(8, 18), base = roofLine[x] ?? ry1;
    for (let j = 0; j < ah; j++) pc.set(x, base - j, CP.iron[3], { h: 0.9 });
    for (let j = 4; j < ah; j += 5) { pc.set(x - 1, base - j, CP.iron[3]); pc.set(x + 1, base - j, CP.iron[3]); }
    if (rng.chance(0.5)) glowPx(pc, x, base - ah, CP.red, 1.6);
  }
  // gothic clutter: pinnacles along roof lines, rooftop sheds, scaffold frames on the facade
  const clutter = o.clutter ?? 1;
  for (let x = tr.x0 + 1; x < tr.x1 - 1; x++) {
    if (hash2(x, 11, seed) < 0.1 * clutter) { const base = roofLine[x], ph = 2 + Math.floor(hash2(x, 12, seed) * 7); for (let j = 1; j <= ph; j++) put(pc, ramp, x, base - j, j === ph ? 0.8 : 0.42 + tone, { h: 0.9 }); }
  }
  if (roof === 'flat' || roof === 'mansard') for (let k = 0, n = Math.round(rng.int(0, 3) * clutter); k < n; k++) {
    const sw = rng.int(4, 9), sh = rng.int(3, 7), sx = rng.int(tr.x0 + 1, Math.max(tr.x0 + 1, tr.x1 - sw - 1)), base = roofLine[sx];
    for (let j = 1; j <= sh; j++) for (let i = 0; i < sw; i++) put(pc, ramp, sx + i, base - j, (j === sh ? 0.6 : 0.22) + (i === 0 ? 0.15 : 0) + tone, { h: 0.85 });
    if (rng.chance(lit)) glowPx(pc, sx + 1 + rng.int(0, sw - 3), base - 2, CP.warm, 1.1);
  }
  if (rng.chance(0.35 * clutter)) { // scaffold
    const t0 = tiers[0], sx = rng.int(t0.x0 + 2, Math.max(t0.x0 + 2, t0.x1 - 12)), sw = rng.int(6, 12), sy0 = rng.int(t0.y0, t0.y0 + (t0.y1 - t0.y0) / 2), sy1 = Math.min(H - 1, sy0 + rng.int(14, 40));
    for (let y = sy0; y <= sy1; y++) { put(pc, CP.iron, sx, y, 0.6, { h: 0.95 }); put(pc, CP.iron, sx + sw, y, 0.5, { h: 0.95 }); }
    for (let y = sy0; y <= sy1; y += 6) { for (let i = 0; i <= sw; i++) put(pc, CP.iron, sx + i, y, 0.7, { h: 0.95 }); pc.line(sx, y, sx + sw, Math.min(sy1, y + 6), CP.iron[3], { h: 0.95 }); }
  }
  // ornate clutter (ref3): pinnacled tier corners, rose window, external pipe runs with elbows, neon signs,
  // lit doorways on balconies, sagging cables across the facade
  const orn = o.ornate ?? 1;
  if (orn > 0) {
    for (let i = 0; i < nT; i++) { // pinnacles with finials on every tier corner
      const t2 = tiers[i];
      for (const px of [t2.x0, t2.x1 - 1]) {
        const ph = 5 + Math.floor(hash2(px, i, seed) * 8);
        for (let j = 1; j <= ph; j++) { const wd = j < ph - 2 ? 1 : 0; for (let q = -wd; q <= wd; q++) put(pc, ramp, px + q, t2.y0 - j, (q < 0 ? 0.62 : q > 0 ? 0.2 : 0.42) + tone, { h: 0.95 }); }
        put(pc, ramp, px, t2.y0 - ph - 1, 0.85 + tone, { h: 1 });
        if (ph > 8) { put(pc, ramp, px - 2, t2.y0 - ph + 3, 0.5 + tone); put(pc, ramp, px + 2, t2.y0 - ph + 3, 0.35 + tone); }
      }
    }
    if ((tr.x1 - tr.x0) > 22 && rng.chance(0.45 * orn) && roof !== 'flat') { // rose window under the gable / on the top tier
      const rr = Math.min(6, Math.floor((tr.x1 - tr.x0) / 6)), rcx = Math.floor(cx), rcy = tr.y0 + rr + 3;
      const lit = rng.chance(0.6), g = rng.chance(0.5) ? CP.green : CP.warm;
      for (let y = -rr - 1; y <= rr + 1; y++) for (let x = -rr - 1; x <= rr + 1; x++) {
        const d = Math.hypot(x, y), a = Math.atan2(y, x);
        if (d > rr + 1.2) continue;
        if (d > rr - 0.3) put(pc, ramp, rcx + x, rcy + y, x + y < 0 ? 0.75 : 0.3, { h: 0.9 });
        else if (Math.abs(((a / (Math.PI / 4)) % 1 + 1) % 1 - 0.5) > 0.4 || d < 1.3 || Math.abs(d - rr * 0.55) < 0.5) put(pc, ramp, rcx + x, rcy + y, 0.25, { h: 0.8 });
        else if (lit) glowPx(pc, rcx + x, rcy + y, d < rr * 0.5 ? mixc(g, [255, 250, 220], 0.4) : g, 1.1);
        else pc.set(rcx + x, rcy + y, ramp[0], { h: 0.2 });
      }
    }
    const t0 = tiers[0], fw = t0.x1 - t0.x0;
    for (let k = 0, n = Math.round(rng.int(1, 3) * orn); k < n && fw > 10; k++) { // external pipe runs with elbows + brackets
      let px = rng.int(t0.x0 + 2, t0.x1 - 3), py = rng.int(t0.y0, Math.max(t0.y0 + 1, H - 30));
      const pw = rng.chance(0.4) ? 2 : 1;
      const seg2 = rng.int(2, 4);
      for (let sgi = 0; sgi < seg2; sgi++) {
        if (sgi % 2 === 0) { const ln = rng.int(8, 40); for (let y = py; y < Math.min(H, py + ln); y++) for (let q = 0; q < pw; q++) put(pc, CP.iron, px + q, y, (q === 0 ? 0.7 : 0.4) + ((y - py) % 9 === 0 ? 0.2 : 0), { h: 0.95 }); py = Math.min(H - 1, py + ln); }
        else { const ln = rng.int(-18, 18); const a = Math.min(px, px + ln), b = Math.max(px, px + ln); for (let x = a; x <= b; x++) for (let q = 0; q < pw; q++) put(pc, CP.iron, x, py + q, q === 0 ? 0.75 : 0.35, { h: 0.95 }); px = clamp(px + ln, 1, W - 3); }
      }
    }
    for (let k = 0, n = (o.signs ?? (rng.chance(0.4 * orn) ? 1 : 0)); k < n; k++) { // neon sign on a bracket
      const vert = rng.chance(0.6), sw = vert ? 4 : rng.int(8, 14), shh = vert ? rng.int(10, 18) : 5;
      const sx = rng.chance(0.5) ? t0.x0 - (vert ? 2 : 0) : t0.x1 - sw + (vert ? 2 : 0), sy = rng.int(t0.y0 + 4, Math.max(t0.y0 + 5, H - shh - 8));
      const col = [CP.red, CP.teal, CP.warm, CP.green][rng.int(0, 3)];
      for (let y = 0; y < shh; y++) for (let x = 0; x < sw; x++) {
        const edge = x === 0 || y === 0 || x === sw - 1 || y === shh - 1;
        if (edge) put(pc, CP.iron, sx + x, sy + y, 0.6, { h: 0.95 });
        else { const on = hash2(x >> (vert ? 0 : 1), y >> (vert ? 1 : 0), seed + k) < 0.6; pc.set(sx + x, sy + y, mulc(col, on ? 0.55 : 0.12), { h: 0.9, e: mulc(col, on ? 1.3 : 0.1) }); }
      }
    }
    for (let k = 0, n = Math.round(rng.int(0, 3) * orn); k < n; k++) { // sagging cables across the facade
      const y0c = rng.int(Math.round(H * 0.2), H - 6), y1c = clamp(y0c + rng.int(-10, 10), 2, H - 3);
      wire(pc, 0, y0c, W - 1, y1c, rng.int(2, 7), { color: '#010806', bulb: rng.chance(0.4) ? '#ffd890' : null, every: 5, glow: 1.3 });
    }
  }
  pc.meta = { chimneys: chim, roofTop: ry1 - roofH };
  pc.computeNormals(1);
  return pc;
}

// A dense cluster of overlapping buildings blitted into one sprite (for parallax layers).
// o: {w, h, seed, count, minH, maxH, minW, maxW, lit, green, floorH, tone, spires, arched}
export function genCluster(o = {}) {
  const W = o.w || 200, H = o.h || 160, rng = new RNG(o.seed || 1);
  const pc = new PixelCanvas(W, H), n = o.count || Math.round(W / 22);
  const chim = [];
  const items = [];
  for (let i = 0; i < n; i++) {
    const bw = rng.int(o.minW || 18, o.maxW || 44), bh = Math.round(lerp(o.minH || H * 0.35, o.maxH || H, Math.pow(rng.next(), o.skew ?? 1)));
    items.push({ x: Math.round(rng.range(-bw * 0.3, W - bw * 0.7)), bw, bh, seed: (o.seed || 1) * 101 + i });
  }
  items.sort((a, b) => b.bh - a.bh); // tall first (behind)
  const nS = Math.round(n * (o.scaffold ?? 0.4));
  for (let i = 0; i < nS; i++) {
    const sw = rng.int(16, 40), sh = Math.round(lerp(H * 0.4, H, rng.next()));
    const sc = genScaffold({ w: sw, h: sh, seed: (o.seed || 1) * 31 + i, tone: (o.tone || 0) + 0.04, lit: o.lit });
    pc.blit(sc, Math.round(rng.range(-sw * 0.3, W - sw * 0.7)), H - sh);
  }
  for (const it of items) {
    const b = genBuilding({ w: it.bw, h: it.bh, seed: it.seed, lit: o.lit ?? 0.3, green: o.green ?? 0.1, floorH: o.floorH, bay: o.bay, tone: o.tone || 0, ramp: o.ramp, roofRamp: o.roofRamp,
      roof: rng.chance(o.spires ?? 0.25) ? 'spire' : undefined, arched: rng.chance(o.arched ?? 0) ? rng.int(1, 3) : 0, pipes: 0 });
    pc.blit(b, it.x, H - it.bh);
    for (const c of b.meta.chimneys) chim.push([it.x + c[0], H - it.bh + c[1]]);
  }
  pc.meta = { chimneys: chim };
  return pc;
}

// Industrial iron clutter: lattice tower with platforms, railings, pipes, tanks, masts and lamps (ref3 mid-ground).
export function genScaffold(o = {}) {
  const W = o.w || 40, H = o.h || 120, seed = o.seed || 1, rng = new RNG(seed), ramp = o.ramp || CP.iron;
  const pc = new PixelCanvas(W, H), tone = o.tone || 0;
  const P = (x, y, t) => put(pc, ramp, x, y, t + tone, { h: 0.9 });
  // main lattice body
  const bx0 = rng.int(2, Math.round(W * 0.25)), bx1 = W - rng.int(2, Math.round(W * 0.25)), top = rng.int(Math.round(H * 0.15), Math.round(H * 0.35));
  for (let y = top; y < H; y++) { P(bx0, y, 0.6); P(bx1, y, 0.4); if ((bx1 - bx0) > 12) P(Math.round((bx0 + bx1) / 2), y, 0.45); }
  const cell = rng.int(6, 10);
  for (let y = top; y < H; y += cell) {
    for (let x = bx0; x <= bx1; x++) P(x, y, 0.65);
    pc.line(bx0, y, bx1, Math.min(H - 1, y + cell), ramp[3], { h: 0.9 }); pc.line(bx1, y, bx0, Math.min(H - 1, y + cell), ramp[2], { h: 0.9 });
  }
  // enclosed machine rooms on the lattice
  for (let k = 0; k < rng.int(1, 3); k++) {
    const rw = rng.int(8, Math.max(9, bx1 - bx0 + 6)), rh = rng.int(6, 14), rx = rng.int(Math.max(0, bx0 - 3), Math.max(0, bx1 - rw + 3)), ry = rng.int(top, H - rh - 4);
    for (let y = ry; y < ry + rh; y++) for (let x = rx; x < rx + rw; x++) put(pc, CP.wall, x, y, 0.3 + tone + (x === rx ? 0.25 : 0) + (y === ry ? 0.35 : 0) + ((x - rx) % 2 ? -0.05 : 0), { h: 0.7 });
    for (let x = rx + 2; x < rx + rw - 2; x += 3) if (hash2(x, ry, seed) < (o.lit ?? 0.35)) { const c = hash2(x, 2, seed) < 0.3 ? CP.green : CP.warm; glowPx(pc, x, ry + 3, c, 1); glowPx(pc, x, ry + 4, c, 1); }
    for (let x = rx - 1; x <= rx + rw; x++) { P(x, ry - 3, 0.7); if ((x - rx) % 2 === 0) { P(x, ry - 2, 0.4); P(x, ry - 1, 0.4); } }
  }
  // vertical pipes
  for (let k = 0; k < rng.int(1, 3); k++) {
    const px = rng.int(0, W - 3), py = rng.int(top - 10, H - 30), pw = rng.int(1, 3);
    for (let y = Math.max(0, py); y < H; y++) for (let i = 0; i < pw; i++) P(px + i, y, (i === 0 ? 0.65 : 0.35) + (y % 11 === 0 ? 0.2 : 0));
  }
  // tanks
  if (rng.chance(0.5)) {
    const tw = rng.int(8, 14), th = rng.int(8, 16), tx = rng.int(0, W - tw), ty = rng.int(top - th, H - th - 10);
    for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) { const u = (x + 0.5) / tw * 2 - 1, cap = y < 2 || y > th - 3; put(pc, CP.wall, tx + x, ty + y, cyl(u, -0.6, 0.1) * 0.55 + 0.12 + tone + (cap ? 0.12 : 0) + (y % 4 === 0 ? 0.08 : 0), { h: 0.7 }); }
  }
  // masts with beacons / lamps on top
  for (let k = 0; k < rng.int(1, 3); k++) {
    const mx = rng.int(bx0, bx1), mh = rng.int(8, Math.max(9, top - 2));
    for (let j = 0; j < mh; j++) P(mx, top - j, 0.5);
    for (let j = 3; j < mh; j += 4) { P(mx - 1, top - j, 0.45); P(mx + 1, top - j, 0.45); }
    if (rng.chance(0.6)) glowPx(pc, mx, top - mh, rng.chance(0.5) ? CP.red : CP.warm, 1.5);
  }
  // little hanging lamps
  for (let k = 0; k < rng.int(0, 3); k++) { const lx = rng.int(1, W - 2), ly = rng.int(top, H - 6); glowPx(pc, lx, ly, CP.warm, 1.3); }
  pc.computeNormals(1);
  return pc;
}

// Far skyscraper tower with dense 1px window grid and red beacon lights (ref3 background).
export function genTower(o = {}) {
  // Gothic far silhouette (R2-style #7): a stack of narrowing stone stages, each capped by a pitched gable, a
  // conical spire, a crenellated parapet or a belfry with openings; chimney stacks; 1 px window dots
  // (#726f40 unlit / #e8c070 lit); red beacon #e05040 on the tallest tip. Values #0e4e3e/#125545 (smog fades them).
  const W = o.w || 44, H = o.h || 240, seed = o.seed || 1, rng = new RNG(seed);
  const ramp = o.ramp || makeRamp(['#0a3a2e', '#0e4e3e', '#125545', '#1a6352'], 5);
  const pc = new PixelCanvas(W, H), cx = W / 2, unlit = hex('#726f40'), lit = hex('#e8c070');
  const body = (x0, x1, y0, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    let t = 0.4 + (x === x0 ? 0.2 : 0) + (x === x1 - 1 ? -0.2 : 0) + ((y - y0) % 16 === 0 ? 0.12 : 0);
    const win = (x - x0) % 4 === 2 && (y - y0) % 6 === 3 && x > x0 + 1 && x < x1 - 2;
    if (win) { const r = hash2(x, y, seed); if (r < (o.lit ?? 0.12) * 1.6) { glowPx(pc, x, y, lit, 0.9); continue; } if (r < 0.45) { pc.set(x, y, unlit, { h: 0.5 }); continue; } }
    put(pc, ramp, x, y, t, { h: 0.5 }); } };
  const roof = (x0, x1, y1, kind) => {
    const w = x1 - x0, c = (x0 + x1) / 2;
    if (kind === 0) { const rh = Math.round(w * 0.7); for (let y = 0; y < rh; y++) { const hw = (w / 2) * (y / rh); for (let x = Math.floor(c - hw); x < Math.ceil(c + hw); x++) put(pc, ramp, x, y1 - rh + y, x < c ? 0.55 : 0.3, { h: 0.6 }); } return y1 - rh; }
    if (kind === 1) { const rh = Math.round(w * 2.2); for (let y = 0; y < rh; y++) { const hw = Math.max(0.5, (w / 2) * Math.pow(y / rh, 1.2)); for (let x = Math.floor(c - hw); x < Math.ceil(c + hw); x++) put(pc, ramp, x, y1 - rh + y, x < c ? 0.5 : 0.28, { h: 0.6 }); } return y1 - rh; }
    if (kind === 2) { for (let x = x0; x < x1; x++) for (let y = 0; y < 4; y++) if (y >= 2 || (x - x0) % 4 < 2) put(pc, ramp, x, y1 - 4 + y, 0.5, { h: 0.6 }); return y1 - 4; }
    // belfry: open arches + small pyramid cap
    const bh = 12; for (let y = y1 - bh; y < y1; y++) for (let x = x0; x < x1; x++) { const lx = x - x0, open = lx % 5 > 1 && lx > 0 && lx < w - 1 && y > y1 - bh + 3 && y < y1 - 1; if (!open) put(pc, ramp, x, y, 0.42, { h: 0.6 }); }
    return roof(x0 - 1, x1 + 1, y1 - bh, 0);
  };
  let x0 = Math.round(W * 0.08), x1 = W - Math.round(W * 0.08), y = H, top = H, tipX = cx;
  const stages = o.steps || rng.int(2, 4);
  for (let s = 0; s < stages && x1 - x0 > 5; s++) {
    const sh = Math.round((H * 0.62) / stages * rng.range(0.7, 1.2));
    body(x0, x1, y - sh, y); y -= sh;
    if (s === 0) for (let k = 0; k < 2; k++) if (rng.chance(0.6)) { const ccx = rng.chance(0.5) ? x0 + 2 : x1 - 5, chh = rng.int(8, 16); for (let yy = y - chh; yy < y; yy++) for (let xx = ccx; xx < ccx + 3; xx++) put(pc, ramp, xx, yy, 0.35, { h: 0.6 }); }
    const last = s === stages - 1 || x1 - x0 < 10;
    const kind = last ? (rng.chance(0.6) ? 1 : 3) : rng.int(0, 3);
    if (!last && kind !== 2) { const t2 = roof(x0, x1, y, kind === 1 ? 0 : kind); top = Math.min(top, t2); }
    if (last) { top = roof(x0, x1, y, kind); tipX = (x0 + x1) / 2; break; }
    const ins = Math.max(2, Math.round((x1 - x0) * rng.range(0.15, 0.25))); x0 += ins; x1 -= ins;
  }
  glowPx(pc, Math.floor(tipX), Math.max(0, top - 1), hex('#e05040'), 1.8);
  return pc;
}
export function genBridge(o = {}) {
  const W = o.w || 240, H = o.h || 160, seed = o.seed || 1, ramp = o.ramp || CP.iron;
  const pc = new PixelCanvas(W, H), deck = o.deck ?? 18, span = o.span || 56, cw = o.colW || 7, gird = o.girder || 7;
  const rise = o.rise ?? Math.round(span * 0.32);
  const colX = []; for (let x = Math.round(span * 0.5 - cw / 2) + (o.offset || 0); x < W; x += span) colX.push(x);
  // railing
  for (let x = 0; x < W; x++) {
    put(pc, ramp, x, deck - 7, 0.7, { h: 0.9 }); put(pc, ramp, x, deck - 4, 0.45, { h: 0.9 });
    if (x % 3 === 0) for (let j = -6; j < 0; j++) put(pc, ramp, x, deck + j, 0.4, { h: 0.9 });
  }
  // deck girder with X lattice
  for (let x = 0; x < W; x++) for (let j = 0; j < gird; j++) {
    const y = deck + j; let t;
    if (j === 0) t = 0.85; else if (j === 1) t = 0.55; else if (j === gird - 1) t = 0.35;
    else { const m = (x + j * 1) % 8, m2 = (x - j + 64) % 8; t = (m === 0 || m2 === 0) ? 0.5 : -1; }
    if (t >= 0) put(pc, ramp, x, y, t, { h: 0.8 });
    else pc.set(x, y, ramp[0], { h: 0.3 });
  }
  // arches + spandrels between columns
  const yA = deck + gird;
  for (let k = -1; k < colX.length; k++) {
    const a = k < 0 ? colX[0] - span + cw : colX[k] + cw, b = k + 1 < colX.length ? colX[k + 1] : a + span - cw;
    for (let x = Math.max(0, a); x < Math.min(W, b); x++) {
      const u = ((x + 0.5) - a) / (b - a) * 2 - 1, depth = Math.round(rise * (1 - Math.sqrt(Math.max(0, 1 - u * u))) + 2);
      for (let j = 0; j < depth; j++) {
        const y = yA + j, edge = j >= depth - 2;
        put(pc, ramp, x, y, edge ? (j === depth - 1 ? 0.6 : 0.35) : 0.18 + ((x + j) % 6 === 0 ? 0.12 : 0), { h: 0.6 });
      }
    }
    if (o.hanging !== false && k >= 0 && k + 1 < colX.length && hash2(k, 1, seed) < 0.6) { // hanging lantern under arch
      const mx = Math.round((a + b) / 2), len = rng(seed, k) * 6 + 4;
      for (let j = 0; j < len; j++) pc.set(mx, yA + 2 + j, ramp[2]);
      glowPx(pc, mx, yA + 2 + len, CP.warm, 1.5); glowPx(pc, mx, yA + 3 + len, CP.warmCore, 1.6);
    }
  }
  // columns
  for (const cx0 of colX) for (let y = yA; y < H; y++) for (let i = -1; i <= cw; i++) {
    const cap = y < yA + 3, base = i < 0 || i === cw;
    if (base && !cap) continue;
    const u = (i + 0.5) / cw * 2 - 1;
    let t = cap ? (y === yA ? 0.8 : 0.45) : cyl(u, -0.5, 0.12) * 0.7 + 0.05 + ((y - yA) % 22 === 4 ? 0.3 : 0) + ((y - yA) % 22 === 5 ? -0.15 : 0);
    put(pc, ramp, cx0 + i, y, t, { h: 0.7, n: [u * 0.7, 0] });
  }
  // lamps on posts above the railing + string lights between them
  const lampX = [];
  if (o.lamps !== false) {
    const every = o.lampEvery || span / 2;
    for (let x = Math.round(every / 2); x < W - 2; x += every) lampX.push(Math.round(x));
    for (const lx of lampX) {
      for (let j = 7; j < 17; j++) put(pc, ramp, lx, deck - j, 0.5, { h: 0.9 });
      for (let i = -1; i <= 1; i++) put(pc, ramp, lx + i, deck - 17, 0.6, { h: 0.9 });
      glowPx(pc, lx, deck - 18, CP.warmCore, 2.0); glowPx(pc, lx - 1, deck - 18, CP.warm, 1.3); glowPx(pc, lx + 1, deck - 18, CP.warm, 1.3);
      glowPx(pc, lx, deck - 19, CP.warm, 1.2);
      for (let i = -1; i <= 1; i++) put(pc, ramp, lx + i, deck - 20, 0.4, { h: 0.9 });
    }
    if (o.strings !== false) for (let k = 0; k + 1 < lampX.length; k++)
      wire(pc, lampX[k], deck - 16, lampX[k + 1], deck - 16, o.sag ?? 5, { color: '#03120c', bulb: '#ffd890', every: 4, glow: 1.5 });
  }
  pc.meta = { lampX, deck };
  pc.computeNormals(1);
  return pc;
}
const rng = (s, k) => hash2(s, k, 77);

// Sagging string of warm bulbs. o: {w, dy, sag, every, color}
export function genStringLights(o = {}) {
  const W = o.w || 80, dy = o.dy || 0, sag = o.sag ?? 8;
  const pc = new PixelCanvas(W + 1, Math.abs(dy) + sag + 4);
  const y0 = dy < 0 ? -dy : 0;
  wire(pc, 0, y0, W, y0 + dy, sag, { color: o.wire || '#02100a', bulb: o.color || '#ffd890', every: o.every || 4, glow: o.glow ?? 1.6 });
  return pc;
}

// Street lamp: iron post, ornate arm, glass lantern (emissive).
export function genStreetLamp(o = {}) {
  const h = o.h || 30, W = 9, pc = new PixelCanvas(W, h + 8), cx = 4, ramp = CP.iron;
  for (let y = 8; y < h + 8; y++) { put(pc, ramp, cx, y, 0.55 + (y % 6 === 0 ? 0.25 : 0), { h: 0.8 }); if (y > h + 3) { put(pc, ramp, cx - 1, y, 0.4); put(pc, ramp, cx + 1, y, 0.3); } }
  for (let i = -2; i <= 2; i++) put(pc, ramp, cx + i, h + 7, 0.45);
  // lantern
  for (let j = 0; j < 7; j++) for (let i = -2; i <= 2; i++) {
    const frame = Math.abs(i) === 2 || j === 0 || j === 6;
    if (frame) put(pc, ramp, cx + i, 1 + j, i < 0 ? 0.7 : 0.4, { h: 0.9 });
    else glowPx(pc, cx + i, 1 + j, j < 3 ? CP.warmCore : CP.warm, 1.6);
  }
  put(pc, ramp, cx, 0, 0.6); put(pc, ramp, cx - 1, 1, 0.5); put(pc, ramp, cx + 1, 1, 0.5);
  pc.computeNormals(1);
  return pc;
}

// Chimney stack with banding and a sooty cap.
export function genChimney(o = {}) {
  const w = o.w || 8, h = o.h || 30, pc = new PixelCanvas(w + 2, h), ramp = o.ramp || CP.wall;
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) {
    const u = (i + 0.5) / w * 2 - 1;
    put(pc, ramp, i + 1, y, cyl(u, -0.6, 0.1) * 0.6 + 0.1 + ((y % 5) === 0 ? 0.12 : 0) + (hash2(i, y, 3) - 0.5) * 0.12, { h: 0.7 });
  }
  for (let y = 0; y < 3; y++) for (let i = 0; i < w + 2; i++) put(pc, ramp, i, y, y === 0 ? 0.75 : 0.4, { h: 0.9 });
  for (let i = 2; i < w; i++) pc.set(i, 0, ramp[0]);
  pc.computeNormals(1);
  return pc;
}

// Brass grapple ring on an iron mount plate.
export function genHookRing() {
  const pc = new PixelCanvas(13, 16), cx = 6, cy = 10;
  for (let j = 0; j < 4; j++) for (let i = 3; i < 10; i++) put(pc, CP.iron, i, j, j === 0 ? 0.8 : 0.45 + (i === 4 || i === 8 ? 0.3 : 0), { h: 0.9 });
  pc.set(cx, 4, hex('#4a3a20')); pc.set(cx, 5, hex('#6a5228'));
  const brass = makeRamp(['#2a1c0a', '#6a4a1c', '#b08840', '#e8c070', '#fff0b0'], 6);
  for (let y = cy - 5; y <= cy + 5; y++) for (let x = cx - 5; x <= cx + 5; x++) {
    const d = Math.hypot(x - cx, y - cy);
    if (d > 5.4 || d < 3.2) continue;
    const a = Math.atan2(y - cy, x - cx), t = 0.45 + Math.cos(a + 2.4) * 0.45;
    const c = rampAt(brass, t, x, y);
    pc.set(x, y, c, { h: 0.9, e: t > 0.8 ? mulc(c, 0.5) : null, n: [(x - cx) / 6, (y - cy) / 6] });
  }
  return pc;
}

// Foreground pier silhouette strip: posts, bollards, crates, railings, signal frames.
export function genPier(o = {}) {
  const W = o.w || 480, H = o.h || 40, rng = new RNG(o.seed || 1), base = o.base ?? 10;
  const pc = new PixelCanvas(W, H), c = o.color ? hex(o.color) : CP.silhouette, rim = o.rim ? hex(o.rim) : CP.sil2;
  pc.rect(0, H - base, W, base, c);
  let x = rng.int(0, 20);
  while (x < W) {
    const kind = rng.pick(['post', 'post', 'bollard', 'crate', 'rail', 'frame', 'gap', 'gap']);
    if (kind === 'post') { const w = rng.int(3, 6), h = rng.int(10, H - 4); pc.rect(x, H - base - h, w, h, c); pc.rect(x - 1, H - base - h, w + 2, 2, c); x += w + rng.int(6, 30); }
    else if (kind === 'bollard') { pc.rect(x, H - base - 4, 5, 4, c); pc.rect(x + 1, H - base - 6, 3, 2, c); x += 10 + rng.int(0, 20); }
    else if (kind === 'crate') { const w = rng.int(8, 18), h = rng.int(5, 10); pc.rect(x, H - base - h, w, h, c); if (rng.chance(0.5)) pc.rect(x + 3, H - base - h - rng.int(3, 6), w - 6, 6, c); x += w + rng.int(4, 20); }
    else if (kind === 'rail') { const w = rng.int(20, 50); for (let i = 0; i < w; i++) { pc.set(x + i, H - base - 7, c); if (i % 5 === 0) for (let j = 1; j < 7; j++) pc.set(x + i, H - base - j, c); } x += w + 4; }
    else if (kind === 'frame') { const w = rng.int(10, 18), h = rng.int(16, H - 6); for (let j = 0; j < h; j++) { pc.set(x, H - base - j, c); pc.set(x + w, H - base - j, c); } for (let i = 0; i <= w; i++) { pc.set(x + i, H - base - h, c); pc.set(x + i, H - base - h + 1, c); } for (let j = 0; j < h - 2; j += 4) pc.line(x, H - base - j, x + w, H - base - j - 4, c); x += w + rng.int(10, 30); }
    else x += rng.int(10, 40);
  }
  for (let y = 1; y < H; y++) for (let xx = 0; xx < W; xx++) if (pc.alpha(xx, y) && !pc.alpha(xx, y - 1) && hash2(xx, y, 4) < 0.6) pc.set(xx, y, rim);
  return pc;
}

// Iron railing segment for walkways (world prop).
export function genRailing(o = {}) {
  const W = o.w || 48, h = o.h || 9, pc = new PixelCanvas(W, h);
  for (let x = 0; x < W; x++) {
    put(pc, CP.iron, x, 0, 0.8, { h: 0.9 }); put(pc, CP.iron, x, h - 3, 0.45, { h: 0.9 });
    if (x % 2 === 0) for (let j = 1; j < h; j++) put(pc, CP.iron, x, j, x % 8 === 0 ? 0.6 : 0.35, { h: 0.9 });
  }
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ registration
const K = (d, ...ks) => ks.map((k) => d[k]).join(':');
reg('C_building', (d) => ({ sprite: cached(`C_building:${K(d, 'w', 'h', 'seed', 'roof', 'tiers', 'floorH', 'bay', 'lit', 'green', 'arched', 'archW', 'archH', 'archY', 'turret', 'tone', 'chimneys', 'antenna', 'archGlow', 'ornate', 'signs', 'clutter', 'oriels', 'pipes', 'winStyle')}`, () => genBuilding(d)), z: d.z ?? -20 }));
reg('C_cluster', (d) => ({ sprite: cached(`C_cluster:${K(d, 'w', 'h', 'seed', 'count', 'minH', 'maxH', 'minW', 'maxW', 'lit', 'floorH', 'tone', 'spires', 'arched', 'bay', 'scaffold')}:${d.ramp ? 'r' : ''}`, () => genCluster(d)), z: d.z ?? -30 }));
reg('C_scaffold', (d) => ({ sprite: cached(`C_scaffold:${K(d, 'w', 'h', 'seed', 'tone', 'lit')}`, () => genScaffold(d)), z: d.z ?? -28 }));
reg('C_tower', (d) => ({ sprite: cached(`C_tower:${K(d, 'w', 'h', 'seed', 'steps', 'lit')}`, () => genTower(d)), z: d.z ?? -40 }));
reg('C_bridge', (d) => ({ sprite: cached(`C_bridge:${K(d, 'w', 'h', 'deck', 'span', 'colW', 'seed', 'lamps', 'strings', 'rise', 'lampEvery', 'offset', 'girder', 'sag')}`, () => genBridge(d)), z: d.z ?? -25 }));
reg('C_stringlights', (d) => ({ sprite: cached(`C_strings:${K(d, 'w', 'dy', 'sag', 'every', 'color')}`, () => genStringLights(d)), z: d.z ?? -5, anchor: d.anchor || 'tl' }));
reg('C_streetlamp', (d) => {
  const h = d.h || 30;
  return { sprite: cached(`C_lamp:${h}`, () => genStreetLamp(d)), z: d.z ?? -6,
    lights: d.light === false ? [] : [{ x: d.x, y: d.y - h - 3, color: d.color || '#ffc878', radius: d.radius || 64, intensity: d.intensity ?? 1.1, z: 18, halo: d.halo ?? 0.55, flicker: 0.06, flickerHz: 5, shadow: true, k: 10 }] };
});
reg('C_window_lit', (d) => ({ sprite: cached(`C_window:${K(d, 'w', 'h', 'glow', 'arched')}`, () => {
  const w = d.w || 7, h = d.h || 20, pc = new PixelCanvas(w + 2, h + Math.round(w * 0.6) + 2);
  if (d.arched !== false) lancet(pc, 1, Math.round(w * 0.6) + 1, w, h, { glow: d.glow || '#b4e09a' });
  else smallWindow(pc, 1, 1, w, h, d.glow === 'green' ? 'green' : 'warm');
  return pc;
}), z: d.z ?? -18, lights: d.light ? [{ x: d.x, y: d.y - (d.h || 20) / 2, color: d.lightColor || '#b4e09a', radius: d.radius || 48, intensity: 0.6, z: 20, halo: 0.3, shadow: false }] : [] }));
reg('C_hook_ring', (d) => ({ sprite: cached('C_hook_ring', genHookRing), z: d.z ?? 2, anchor: 'tc',
  lights: d.light === false ? [] : [{ x: d.x, y: d.y + 10, color: '#ffd890', radius: 22, intensity: 0.5, z: 12, halo: 0.25, shadow: false }] }));
reg('C_chimney', (d) => ({ sprite: cached(`C_chimney:${d.w || 8}:${d.h || 30}`, () => genChimney(d)), z: d.z ?? -22 }));
reg('C_chimney_smoke', (d) => ({ sprite: cached(`C_chimney:${d.w || 8}:${d.h || 30}`, () => genChimney(d)), z: d.z ?? -22 })); // smoke: use smokeLayer() from C.js
reg('C_pier', (d) => ({ sprite: cached(`C_pier:${K(d, 'w', 'h', 'seed', 'base', 'color')}`, () => genPier(d)), z: d.z ?? 20 }));
reg('C_railing', (d) => ({ sprite: cached(`C_rail:${d.w || 48}:${d.h || 9}`, () => genRailing(d)), z: d.z ?? 4 }));
