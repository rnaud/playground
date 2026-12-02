// game/districts/A/props.js — The Causeway prop library (all procedural pixel generators, cached in the atlas).
// Props: A_column A_facade A_tower A_spire A_midstack A_boulders A_rubble A_chain A_lamp A_arch A_bridge_rail
//        A_statue A_wayflame A_ability_shrine A_door_gate A_foliage A_pipe
import {
  PixelCanvas, RNG, makeRamp, hex, mixc, mulc, rampAt, clamp, lerp, fbm, valueNoise, hash2, normalize3, lambert,
  rock, foliage, cached, pipe, archWindow,
} from '../../../engine/pixel.js';
import { registerProp } from '../../../engine/scene.js';
import { VerletChain } from '../../../engine/anim.js';
import { APAL, L_KEY, L_FOG, cylShade, arcOff } from './palette.js';
import { drum, moldings, fillArcGaps, weather, rim, boulderPile, linkFrames } from './gen.js';

const R = Math.round;

// ------------------------------------------------------------------ giant fluted column (playfield)
// Tall reeded shaft in stacked drums, heavy layered cornices, panelled band drums, stepped plinth.
// o: {w, h, seed, ramp, light, rimSide, rimColor, capital, base, segs, eye, flutes, dark}
export function genColumn(o = {}) {
  const w = o.w || 52, H = o.h || 280, seed = o.seed || 5, rng = new RNG(seed);
  const over = o.over ?? R(w * 0.2) + 3, W = w + over * 2, cx = W / 2;
  const pc = new PixelCanvas(W, H), ramp = o.ramp || APAL.stone, L = o.light || L_KEY;
  const F = o.flutes ?? Math.max(7, R(w / 3.3));
  const arcK = (yy, bw) => (o.arc ?? 0.075) * bw * clamp(((o.eye ?? H + 30) - yy) / H, 0.15, 1.3);
  const capH = o.capital === false ? 0 : (o.capH ?? R(w * 0.75));
  const baseH = o.base === false ? 0 : (o.baseH ?? R(w * 0.5));
  const capY = o.capY || 0;
  // segment plan for the shaft region
  const segs = o.segs || (() => {
    // ref1: long reeded shafts, a few heavy tiers (cornice + panelled drum + torus), thin fillet rings rarely
    const out = []; let left = H - capH - baseH - capY;
    const pat = ['shaft', 'tier', 'shaft', 'ring', 'shaft', 'tier', 'shaft', 'ring2'];
    let i = 0;
    while (left > 0) {
      const k = pat[i % pat.length];
      const hh = k === 'shaft' ? (i === 0 ? rng.int(R(w * 0.7), R(w * 1.3)) : rng.int(R(w * 1.6), R(w * 2.6))) : k === 'ring' ? rng.int(5, 7) : k === 'ring2' ? 3 : rng.int(22, 30);
      if (k === 'tier' && left < 34) { out.push(['shaft', left]); break; }
      out.push([k, Math.min(hh, left)]); left -= hh; i++;
    }
    return out;
  })();
  let y = 0;
  const amb = o.amb ?? 0.06;
  if (o.pier !== false) { // flat fluted pier behind the round shaft: breaks the tube silhouette (ref1 left)
    const pw = R(w / 2 + over - 2);
    for (let yy = 0; yy < H; yy++) for (let x = R(cx - pw); x < R(cx + pw); x++) {
      const i = x - R(cx - pw), u = (x + 0.5 - cx) / pw;
      let t = 0.22 + (u < -0.9 ? 0.2 : u > 0.9 ? -0.12 : 0) + (fbm(x * 0.1, yy * 0.04, 2, seed + 9) - 0.5) * 0.2;
      if (i % 4 === 0) t -= 0.14; else if (i % 4 === 1 && u < 0) t += 0.1;
      if (yy % 23 === 0) t -= 0.12;
      pc.set(x, yy, rampAt(ramp, t, x, yy), { h: 0.35, n: [u < -0.9 ? -0.6 : u > 0.9 ? 0.6 : 0, 0] });
    }
  }
  // capital: layered cornice (ref1: deep overhanging rings with dentils and a ribbed frieze)
  if (capH) {
    const prof = [[2, w / 2 + over - 1, 'fillet'], [5, w / 2 + over, 'plain'], [4, w / 2 + over - 1, 'dentil'],
      [R(capH * 0.3), w / 2 + over - 3, 'frieze'], [5, w / 2 + over - 2, 'torus'], [R(capH * 0.14), w / 2 + 3, 'plain'], [3, w / 2 + 2, 'scotia']];
    let used = prof.reduce((a, p) => a + p[0], 0);
    if (used < capH) prof.splice(4, 0, [capH - used, w / 2 + over - 3, 'plain']);
    if (capY) shaft(0, capY);
    y = moldings(pc, cx, capY, prof, { L, ramp, amb, arc: arcK(0, W), arcRef: W, seed, dentils: R(w * 0.9), ribs: R(w * 0.6) });
  }
  function shaft(y0, hh) {
    const dh = rng.int(9, 13), off = rng.int(0, dh);
    drum(pc, { cx, y: y0, h: hh, w0: w, L, ramp, amb, gain: 0.95, arc: arcK(y0, w), seed: seed + y0, noise: 0.2,
      mod(c) {
        const ph = c.ang * F, fr = ph - Math.floor(ph);
        const ppf = Math.max(1, (w / F) * 1.57 * Math.sqrt(Math.max(0.03, 1 - c.u * c.u)));
        const px = Math.floor(fr * ppf), last = Math.floor(ppf) - 1;
        const s0 = cylShade(c.u, L);
        c.t = amb + Math.pow(s0.b, o.pow ?? 1.3) * 1.0 + (fbm(c.x * 0.12, c.y * 0.035, 2, seed) - 0.5) * 0.2;
        if (o.blocks) { // ashlar drums instead of reeding (E columns)
          const ly0 = c.j - arcOff(c.u, arcK(y0, w)) + off, course = Math.floor(ly0 / o.blocks), lyc = ly0 - course * o.blocks;
          const bph = c.ang * R(F * 0.5) + (course & 1) * 0.5, bfr = bph - Math.floor(bph), bpp = Math.max(1, ppf * 2);
          if (lyc === 0) c.t -= 0.28; else if (lyc === 1) c.t += 0.1;
          if (bfr < 1 / bpp) c.t -= 0.25; else if (bfr < 2 / bpp && c.u < 0.3) c.t += 0.06;
          c.t += (hash2(Math.floor(bph), course, seed) - 0.5) * 0.18;
          if (hash2(c.x, c.y, seed) < 0.05) c.t -= 0.15;
          return;
        }
        // bundled reeds (ref1): each reed is its own little cylinder with staggered masonry joints
        const reed = Math.floor(ph), ur = (fr - 0.5) * 2;
        const nx = clamp(c.u * 0.5 + ur * 0.62, -0.99, 0.99), rs = cylShade(nx, L);
        c.nx = nx;
        c.t = amb * 2 + 0.04 + Math.pow(rs.b, 1.1) * 0.95 + (fbm(c.x * 0.12, c.y * 0.035, 2, seed) - 0.5) * 0.18;
        if (Math.abs(c.u) > 0.35) c.t -= (Math.abs(c.u) - 0.35) * (c.u > 0 ? 0.55 : 0.2);
        if (px === 0 && ppf > 1.6) { c.t = c.t * 0.35; }
        const ly = c.j - arcOff(c.u, arcK(y0, w)) + off + R(hash2(reed, 1, seed) * dh);
        const lj = ((ly % dh) + dh) % dh;
        if (lj === 0) c.t -= 0.16; else if (lj === 1) c.t += 0.05;
        if (hash2(c.x, c.y, seed) < 0.04) c.t -= 0.12;
        if (Math.abs(c.u) > 0.88) c.t -= (Math.abs(c.u) - 0.88) * 1.5;
      } });
  }
  const band = (y0, hh) => { // panelled drum: recessed rectangular panels between flat pilaster strips
    drum(pc, { cx, y: y0, h: hh, w0: w + 4, L, ramp, amb, gain: 0.9, arc: arcK(y0, w + 4), seed: seed + 7 + y0,
      ny: (j, h) => j === 0 ? -0.6 : j === h - 1 ? 0.5 : 0,
      mod(c) {
        const ph = c.ang * R(F * 0.45), fr = ph - Math.floor(ph);
        const inPanel = fr > 0.18 && fr < 0.86 && c.j > 2 && c.j < c.h - 3;
        if (c.j === 0) c.t += 0.3; else if (c.j === c.h - 1) c.t -= 0.3;
        if (inPanel) { c.t -= 0.22; if (c.j === 3) c.t -= 0.15; if (fr < 0.24) c.t -= 0.2; if (fr > 0.8) c.t += 0.1; }
      } });
  };
  for (const [k, hh] of segs) {
    if (o.balconyY && y <= o.balconyY && y + hh > o.balconyY && k === 'shaft') {
      const a = o.balconyY - y; if (a > 0) shaft(y, a);
      const bw = w / 2 + over;
      const yb = moldings(pc, cx, o.balconyY, [[2, bw - 1, 'fillet'], [4, bw, 'plain'], [4, bw - 1, 'dentil'], [2, bw - 2, 'fillet'], [8, bw - 3, 'frieze'], [3, bw - 4, 'torus'], [6, w / 2 + 4, 'frieze'], [2, w / 2 + 2, 'scotia']], { L, ramp, amb, arc: arcK(o.balconyY, W), arcRef: W, seed, dentils: R(w), ribs: R(w * 0.5) });
      const rest = y + hh - yb; if (rest > 0) shaft(yb, rest);
      y += hh; continue;
    }
    if (k === 'shaft') shaft(y, hh);
    else if (k === 'band') band(y, hh);
    else if (k === 'ring2') moldings(pc, cx, y, [[1, w / 2 + 1, 'fillet'], [2, w / 2 + 2, 'plain'], [1, w / 2 + 1, 'fillet']], { L, ramp, amb, arc: arcK(y, w + 4), arcRef: w + 4, seed });
    else if (k === 'cornice') moldings(pc, cx, y, [[2, w / 2 + 3, 'fillet'], [3, w / 2 + 5, 'plain'], [Math.max(2, hh - 9), w / 2 + 4, 'dentil'], [2, w / 2 + 3, 'torus'], [2, w / 2 + 1, 'scotia']], { L, ramp, amb, arc: arcK(y, w + 10), arcRef: w + 10, seed, dentils: R(w * 0.8) });
    else if (k === 'tier') { // heavy tier: projecting cornice w/ dentils, ribbed frieze, panelled drum, torus
      const yb = moldings(pc, cx, y, [[2, w / 2 + over - 1, 'fillet'], [3, w / 2 + over, 'plain'], [3, w / 2 + over - 1, 'dentil'], [2, w / 2 + over - 3, 'fillet'], [5, w / 2 + over - 4, 'frieze']], { L, ramp, amb, arc: arcK(y, W), arcRef: W, seed: seed + y, dentils: R(w * 0.9), ribs: R(w * 0.7) });
      const bh = Math.max(4, hh - (yb - y) - 4); band(yb, bh);
      moldings(pc, cx, yb + bh, [[3, w / 2 + 3, 'torus'], [1, w / 2 + 1, 'fillet']], { L, ramp, amb, arc: arcK(yb + bh, w + 6), arcRef: w + 6, seed });
    }
    else if (k === 'ring') moldings(pc, cx, y, [[1, w / 2 + 2, 'fillet'], [Math.max(2, hh - 3), w / 2 + 3, 'torus'], [2, w / 2 + 1, 'fillet']], { L, ramp, amb, arc: arcK(y, w + 6), arcRef: w + 6, seed });
    y += hh;
  }
  // stepped square plinth
  if (baseH) {
    const steps = [[0.18, 3, 'torus'], [0.14, 5, 'fillet'], [0.68, over, 'block']];
    let yy = H - baseH;
    for (const [fh, gx, kind] of steps) {
      const hh = Math.max(2, R(baseH * fh)), x0 = R(cx - w / 2 - gx), x1 = R(cx + w / 2 + gx);
      for (let j = 0; j < hh; j++) for (let x = x0; x < x1; x++) {
        const u = (x + 0.5 - cx) / ((x1 - x0) / 2);
        let t = kind === 'block' ? 0.38 + (u < -0.85 ? 0.25 : u > 0.85 ? -0.2 : 0) : 0.15 + cylShade(u, L).b * 0.8;
        if (j === 0) t += 0.3; if (j === hh - 1) t -= 0.25;
        if (kind === 'block') {
          const row = Math.floor(j / 7), bx = Math.floor((x - x0 + row * 9) / 17);
          if (j % 7 === 6 || (x - x0 + row * 9) % 17 === 0) t -= 0.28; else t += (hash2(bx, row, seed) - 0.5) * 0.18;
        }
        t += (fbm(x * 0.15, (yy + j) * 0.15, 2, seed) - 0.5) * 0.2;
        pc.set(x, yy + j, rampAt(ramp, t, x, yy + j), { h: 0.85, n: [kind === 'block' ? (u < -0.85 ? -0.7 : u > 0.85 ? 0.7 : 0) : u * 0.9, j === 0 ? -0.8 : 0] });
      }
      yy += hh;
    }
  }
  fillArcGaps(pc, 7, 0.75);
  weather(pc, { seed, drip: o.drip || APAL.verdigris, moss: o.moss || APAL.moss, mossRate: o.mossRate ?? 0.22, dripRate: o.dripRate ?? 0.14, dripLen: o.dripLen ?? 30, dripK: o.dripK ?? 0.45, cracks: R(H / 50) });
  if (o.post) o.post(pc);
  // top darkening (the arch above shades the capitals) and bottom AO
  for (let yy = 0; yy < H; yy++) {
    const f = yy < H * 0.18 ? 0.62 + 0.38 * (yy / (H * 0.18)) : 1;
    const g = yy > H - 18 ? 1 - (yy - (H - 18)) / 18 * 0.25 : 1;
    if (f * g < 1) for (let x = 0; x < W; x++) pc.tint(x, yy, f * g);
  }
  if (o.dark) for (let yy = 0; yy < H; yy++) for (let x = 0; x < W; x++) pc.tint(x, yy, o.dark);
  if (o.rimSide) rim(pc, o.rimColor || '#4f8a80', o.rimSide, o.rimK ?? 0.55, 2);
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ dark ornate façade block (near-left mass)
// Flat masonry wall with pilasters, a deep corbelled cornice balcony, carved roundel, arched niches.
export function genFacade(o = {}) {
  const W = o.w || 110, H = o.h || 300, seed = o.seed || 41, rng = new RNG(seed);
  const pc = new PixelCanvas(W, H), ramp = o.ramp || APAL.stoneDark, L = L_KEY;
  const corn = o.cornice ?? R(H * 0.2);
  // wall: coursed ashlar
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const row = Math.floor(y / 8), bx = Math.floor((x + (row & 1) * 11) / 22);
    let t = 0.36 + (hash2(bx, row, seed) - 0.5) * 0.2 + (fbm(x * 0.06, y * 0.05, 3, seed) - 0.5) * 0.34;
    if (y % 8 === 0) t += 0.12; if (y % 8 === 7 || (x + (row & 1) * 11) % 22 === 0) t -= 0.25;
    if (hash2(x, y, seed + 2) < 0.05) t -= 0.12;
    pc.set(x, y, rampAt(ramp, t, x, y), { h: 0.5, n: [0, 0] });
  }
  // pilasters (flat, bevelled, fluted)
  const pil = o.pilasters || [[4, 18], [W - 24, 18]];
  for (const [px0, pw] of pil) for (let y = 0; y < H; y++) for (let i = 0; i < pw; i++) {
    const x = px0 + i, u = (i + 0.5) / pw * 2 - 1;
    let t = 0.5 + (u < -0.8 ? 0.38 : u > 0.8 ? -0.3 : 0);
    if (i > 2 && i < pw - 3 && (i % 3 === 0)) t -= 0.22; else if (i > 2 && i < pw - 3 && (i % 3 === 1)) t += 0.08;
    if ((y + 3) % 12 === 0) t -= 0.18;
    t += (fbm(x * 0.1, y * 0.04, 2, seed + 3) - 0.5) * 0.25;
    pc.set(x, y, rampAt(ramp, t, x, y), { h: 0.75, n: [u < -0.8 ? -0.7 : u > 0.8 ? 0.7 : 0, 0] });
  }
  // cornice balcony: stacked projecting bands + corbels underneath
  const band = (y0, hh, gx, t0) => {
    for (let j = 0; j < hh; j++) for (let x = -gx; x < W + gx; x++) {
      let t = t0 + 0.1 + (j === 0 ? 0.5 : j === 1 ? 0.22 : j === hh - 1 ? -0.35 : 0) + (fbm(x * 0.2, (y0 + j) * 0.2, 2, seed) - 0.5) * 0.2;
      if (j > 1 && j < hh - 1 && (x % 4 === 0) && hh > 4) t -= 0.25;
      pc.set(x, y0 + j, rampAt(ramp, t, x, y0 + j), { h: 0.95, n: [0, j === 0 ? -0.85 : j === hh - 1 ? 0.6 : 0] });
    }
    for (let x = 0; x < W; x++) { pc.tint(x, y0 + hh, 0.4); pc.tint(x, y0 + hh + 1, 0.6); pc.tint(x, y0 + hh + 2, 0.8); }
  };
  band(corn, 3, 0, 0.45); band(corn + 3, 6, 0, 0.32); band(corn + 9, 3, 0, 0.4);
  // corbels
  for (let x = 6; x < W - 6; x += 14) for (let j = 0; j < 10; j++) {
    const ww = Math.max(1, 6 - Math.floor(j / 2));
    for (let i = -ww; i <= ww; i++) pc.set(x + i, corn + 12 + j, rampAt(ramp, 0.35 + (i < 0 ? 0.15 : -0.1) + (j === 0 ? 0.2 : 0), x + i, corn + 12 + j), { h: 0.9, n: [i < 0 ? -0.5 : 0.5, 0.4] });
  }
  band(corn + 28, 4, 0, 0.36);
  // lower string courses
  for (const yy of [R(H * 0.55), R(H * 0.78)]) band(yy, 4, 0, 0.36);
  // roundel medallion
  const mx = R(W * 0.5), my = corn + 50;
  for (let y = -9; y <= 9; y++) for (let x = -9; x <= 9; x++) {
    const d = Math.hypot(x, y); if (d > 9) continue;
    let t = d > 7.5 ? 0.5 - (x + y) * 0.03 : d > 6 ? 0.14 : 0.32 + (Math.abs(Math.atan2(y, x) * 4 % 1) < 0.3 ? 0.12 : 0) - d * 0.02;
    pc.set(mx + x, my + y, rampAt(ramp, t, mx + x, my + y), { h: 0.8, n: [x / 10, y / 10] });
  }
  // arched niches
  for (const nx of o.niches || [R(W * 0.3), R(W * 0.7)]) {
    const ny = R(H * 0.6), nw = 12, nh = 26;
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      const dx = x + 0.5 - nw / 2, top = y < nw / 2 ? Math.hypot(dx, y - nw / 2) <= nw / 2 : true;
      if (!top) continue;
      const edge = Math.abs(dx) > nw / 2 - 1.5 || (y < nw / 2 && Math.hypot(dx, y - nw / 2) > nw / 2 - 1.5);
      pc.set(nx - nw / 2 + x, ny + y, rampAt(ramp, edge ? (dx < 0 ? 0.55 : 0.2) : 0.04 + y / nh * 0.06, nx + x, ny + y), { h: edge ? 0.8 : 0.1 });
    }
  }
  weather(pc, { seed, drip: APAL.verdigris, moss: APAL.moss, mossRate: 0.3, dripRate: 0.2, dripLen: 22, dripK: 0.35, cracks: 6 });
  for (let y = 0; y < H; y++) { const f = y < 30 ? 0.6 + y / 75 : 1; if (f < 1) for (let x = 0; x < W; x++) pc.tint(x, y, f); }
  if (o.rimSide) rim(pc, o.rimColor || '#3c6a64', o.rimSide, 0.5, 1);
  pc.computeNormals(1.2);
  return pc;
}

// ------------------------------------------------------------------ colossal tiered tower (background)
// Ornate round tower: ribbed upper drums, bell skirt, colonnade balcony, railings, panel drums, tapering
// keel into the fog, side turrets, service pipes. Lit by the cold fog from the right.
export function genTower(o = {}) {
  const W = o.w || 210, H = o.h || 360, seed = o.seed || 4, rng = new RNG(seed);
  const pc = new PixelCanvas(W, H), ramp = o.ramp || APAL.tealTower, L = o.light || normalize3([0.5, -0.7, 0.5]), cx = W / 2;
  const k = W / (o.slim || o.plan ? 210 : 150);
  const arcK = (bw) => (o.arc ?? 0.07) * bw;
  // sections: [height, w0, w1, kind] (scaled to W); fills H top->bottom (last section stretches)
  const plan = o.plan || (o.slim ? [
    [40, 50, 54, 'ribs'], [5, 64, 64, 'cornice'], [40, 60, 60, 'windows'], [6, 76, 76, 'railing'], [50, 70, 70, 'louvers'], [6, 84, 84, 'cornice'],
    [40, 80, 80, 'colonnade'], [6, 88, 88, 'cornice'], [60, 78, 60, 'taper'], [40, 60, 52, 'ribs'],
  ] : [ // ref1 centre tower, widths for W=150: needle, windowed upper drum, bell shoulder, wide colonnade balcony, stepped keel
    [20, 30, 34, 'ribs'], [3, 40, 40, 'cornice'], [10, 38, 38, 'windows'], [3, 44, 44, 'railing'], [6, 42, 50, 'skirt'], [3, 54, 54, 'cornice'],
    [22, 54, 54, 'windows'], [4, 60, 60, 'cornice'], [3, 58, 58, 'railing'], [10, 58, 84, 'skirt'], [5, 92, 92, 'cornice'], [4, 96, 96, 'railing'],
    [16, 90, 90, 'colonnade'], [5, 98, 98, 'cornice'], [3, 94, 94, 'railing'], [14, 88, 86, 'panels'], [5, 92, 92, 'cornice'], [10, 84, 82, 'ribs'],
    [4, 86, 86, 'cornice'], [14, 80, 68, 'taper'], [4, 72, 72, 'cornice'], [12, 66, 54, 'taper'], [3, 56, 56, 'cornice'], [12, 52, 40, 'taper'],
    [3, 42, 42, 'cornice'], [14, 38, 22, 'taper'],
  ]);
  const tot = plan.reduce((a, p) => a + p[0], 0), sy = H / tot;
  let y = 0;
  const amb = 0.08;
  for (const [hh0, w0s, w1s, kind] of plan) {
    const hh = Math.max(2, R(hh0 * sy)), w0 = w0s * k, w1 = w1s * k;
    if (kind === 'railing') { // dark recess drum behind posts
      drum(pc, { cx, y, h: hh, w0: w0 - 6 * k, L, ramp, amb: 0.02, gain: 0.25, arc: arcK(w0), seed });
    }
    drum(pc, { cx, y, h: hh, w0, w1, L, ramp, amb: 0.03, gain: 1.0, arc: arcK(Math.max(w0, w1)), seed: seed + y, noise: 0.16,
      ease: kind === 'skirt' ? (f) => Math.pow(f, 0.8) : null,
      ny: (j, h) => kind === 'cornice' ? (j === 0 ? -0.7 : j === h - 1 ? 0.6 : 0) : kind === 'skirt' ? -0.5 : 0,
      mod(c) {
        const j = c.j, h = c.h;
        if (kind === 'ribs') {
          const ph = c.ang * R(c.w / 4.2), fr = ph - Math.floor(ph);
          if (fr < 0.22) c.t -= 0.2; else if (fr < 0.42) c.t += 0.1;
          if (j % 9 === 0) c.t += 0.12; if (j % 9 === 1) c.t -= 0.14;
        } else if (kind === 'windows') {
          const ph = c.ang * 14, fr = ph - Math.floor(ph), kk = Math.floor(ph);
          if (fr > 0.3 && fr < 0.7 && j > 2 && j < h - 2 && (j % 8) < 5) {
            c.t = 0.03;
            if (hash2(kk, y, seed) < (o.lit ?? 0.06) && (j % 8) > 2) { const col = hash2(kk, 3, seed) < 0.55 ? APAL.cyan : APAL.warm; c.col = mulc(col, 0.55); c.e = mulc(col, 0.5); }
          }
          if (j === 0) c.t += 0.2;
        } else if (kind === 'louvers') {
          const m = j % 4; c.t += m === 0 ? 0.2 : m === 3 ? -0.24 : -0.04;
          const ph = c.ang * 8, fr = ph - Math.floor(ph); if (fr < 0.08) c.t -= 0.3; else if (fr < 0.14) c.t += 0.1;
        } else if (kind === 'cornice') {
          if (j === 0) c.t += 0.5; else if (j === 1) c.t += 0.18; else if (j === h - 1) c.t -= 0.45;
          else if (h > 4 && j === h - 3) { const kk = Math.floor(c.ang * c.w * 0.45); if (kk & 1) c.t -= 0.28; }
        } else if (kind === 'skirt') {
          const ph = c.ang * 28, fr = ph - Math.floor(ph); if (fr < 0.16) c.t -= 0.16; else if (fr < 0.3) c.t += 0.05;
          const m = j % 5; if (m === 0) c.t += 0.3; else if (m === 1) c.t += 0.08; else if (m === 4) c.t -= 0.24;
          c.t += 0.04;
        } else if (kind === 'colonnade') {
          const ph = c.ang * 18, fr = ph - Math.floor(ph), kk = Math.floor(ph);
          if (j < 4) c.t += j === 0 ? 0.3 : j === 3 ? -0.3 : 0.06;
          else if (j > h - 4) c.t += j === h - 3 ? 0.24 : -0.16;
          else if (fr > 0.2 && fr < 0.58) { const cu = (fr - 0.39) / 0.19; const s = cylShade(clamp(c.u * 0.4 + cu * 0.6, -1, 1), L); c.t = 0.1 + s.b * 0.75; if (j === 4 || j === 5) c.t += 0.18; if (j === h - 5) c.t += 0.1; }
          else {
            c.t = 0.03 + (fr < 0.2 ? 0.03 : 0);
            if (hash2(kk, 7, seed) < (o.lit ?? 0.06) && j > h * 0.55 && j < h - 6 && (c.x & 1)) { const col = hash2(kk, 2, seed) < 0.6 ? APAL.cyan : APAL.warm; c.col = mulc(col, 0.35); c.e = mulc(col, 0.3); }
          }
        } else if (kind === 'railing') {
          const post = Math.floor(c.ang * c.w * 0.4) % 2 === 0;
          if (j === 0) c.t += 0.32; else if (j === h - 1) c.t += 0.15; else if (j === h - 2) c.t -= 0.2; else if (!post) c.skip = true; else c.t += 0.04;
        } else if (kind === 'panels') {
          const ph = c.ang * 12, fr = ph - Math.floor(ph);
          if (fr > 0.12 && fr < 0.88 && j > 2 && j < h - 3) { c.t -= 0.2; if (fr < 0.2 || j === 3) c.t -= 0.12; if (fr > 0.8) c.t += 0.08; if ((j - 3) % 9 === 8) c.t += 0.2; }
          if (j === 0) c.t += 0.2;
        } else if (kind === 'taper') {
          const ph = c.ang * 16, fr = ph - Math.floor(ph); if (fr < 0.12) c.t -= 0.16; else if (fr < 0.25) c.t += 0.06;
          if (j % 10 === 0) c.t += 0.14; if (j % 10 === 1) c.t -= 0.14;
          c.t -= c.f * 0.12;
        }
      } });
    if (kind === 'cornice' && hh > 3 && w0 > 120 * k) { // brackets under big cornices
      const yb = y + hh;
      for (let a = 0.08; a < 0.95; a += 0.07) {
        const u = Math.cos(Math.PI * (1 - a)), x = R(cx + u * (w0 / 2 - 3));
        const ao = arcOff(u, arcK(w0));
        for (let j = 0; j < 5; j++) for (let i = 0; i < Math.max(1, 3 - (j >> 1)); i++) pc.set(x + i, yb + ao + j, rampAt(ramp, 0.3 + u * 0.15 - j * 0.04, x, yb + j), { h: 0.7 });
      }
    }
    y += hh;
  }
  fillArcGaps(pc, 6, 0.85);
  // side turrets with domes
  const turret = (tx, ty, tw, th) => {
    drum(pc, { cx: tx, y: ty, h: th, w0: tw, L, ramp, amb, gain: 0.8, arc: tw * 0.1, seed: seed + tx,
      mod(c) { if (c.j % 8 === 0) c.t += 0.16; if (c.j % 8 === 1) c.t -= 0.14; const ph = c.ang * 5, fr = ph - Math.floor(ph); if (fr < 0.15) c.t -= 0.12; } });
    for (let j = 0; j < tw * 0.6; j++) { const ww = tw * Math.sqrt(Math.max(0, 1 - (j / (tw * 0.6)) ** 2)); drum(pc, { cx: tx, y: ty - j - 1, h: 1, w0: ww, L, ramp, amb, gain: 0.85, seed }); }
    for (let j = 0; j < 7; j++) pc.set(R(tx), R(ty - tw * 0.6 - j), rampAt(ramp, 0.35, 0, 0));
  };
  if (o.turrets !== false) {
    turret(cx - 40 * k, R(H * 0.1), 10 * k, R(H * 0.2)); turret(cx + 38 * k, R(H * 0.14), 9 * k, R(H * 0.16));
    turret(cx - 62 * k, R(H * 0.4), 8 * k, R(H * 0.16)); turret(cx + 62 * k, R(H * 0.38), 8 * k, R(H * 0.13));
  }
  // service pipes
  for (let i = 0; i < (o.pipes ?? 2); i++) {
    const px = R(cx + rng.range(-0.9, 0.9) * 32 * k), py = rng.int(0, R(H * 0.5)), len = rng.int(R(H * 0.15), R(H * 0.45));
    pipe(pc, px, py, len, Math.max(2, R(2 * k)), { ramp: APAL.teal.slice(1, 10), flange: 16, light: L });
  }
  // antenna
  for (let j = 0; j < 10; j++) { pc.set(R(cx), j, rampAt(ramp, 0.45, 0, 0)); if (j % 4 === 0) pc.set(R(cx) - 1, j, rampAt(ramp, 0.3, 0, 0)); }
  rim(pc, o.rimColor || '#5a8a84', 'right', 0.45, 2);
  pc.computeNormals(1);
  return pc;
}

// Far spire / tower silhouette (heavy fog).
export function genSpire(o = {}) {
  const W = o.w || 40, H = o.h || 240, seed = o.seed || 9, rng = new RNG(seed);
  const pc = new PixelCanvas(W, H), ramp = o.ramp || APAL.tealFar, cx = W / 2;
  let y = 0, w = rng.int(4, 9);
  for (let j = 0; j < 14; j++) pc.set(R(cx), j, ramp[2]);
  y = 12;
  while (y < H) {
    const sh = rng.int(8, 34), nw = Math.min(W - 2, w + rng.int(-3, 12));
    drum(pc, { cx, y, h: sh, w0: nw, L: L_FOG, ramp, amb: 0.2, gain: 0.6, seed, noise: 0.1, arc: nw * 0.06,
      mod(c) { if (c.j === 0) c.t += 0.25; if (c.j === 1) c.t -= 0.2; if (c.j % 7 === 4) { const ph = c.ang * 6, fr = ph - Math.floor(ph); if (fr < 0.3) c.t -= 0.2; } } });
    // tiny balcony ledge
    if (rng.chance(0.5)) for (let x = R(cx - nw / 2 - 2); x < cx + nw / 2 + 2; x++) pc.set(x, y, rampAt(ramp, 0.55, x, y));
    y += sh; w = nw;
  }
  fillArcGaps(pc, 4, 0.9);
  return pc;
}

// Mid-distance stack (parallax ~0.45): slender ringed columns, pipes, girders, cables, a hanging chain.
export function genMidStack(o = {}) {
  const W = o.w || 120, H = o.h || 300, seed = o.seed || 21, rng = new RNG(seed);
  const pc = new PixelCanvas(W, H), ramp = o.ramp || APAL.tealMid, L = L_FOG;
  const cols = o.cols || [[14, 22], [52, 34], [96, 14]];
  for (const [x, w] of cols) {
    const F = Math.max(4, R(w / 3.5));
    drum(pc, { cx: x + w / 2, y: 0, h: H, w0: w, L, ramp, amb: 0.06, gain: 0.85, seed: seed + x, noise: 0.18,
      mod(c) { const ph = c.ang * F, fr = ph - Math.floor(ph); if (fr < 0.2) c.t -= 0.16; else if (fr < 0.4) c.t += 0.06; if (c.j % 13 === 0) c.t -= 0.15; } });
    for (let yy = rng.int(10, 40); yy < H - 10; yy += rng.int(36, 70)) moldings(pc, x + w / 2, yy, [[1, w / 2 + 1, 'fillet'], [3, w / 2 + 2, 'torus'], [1, w / 2 + 1, 'fillet']], { L, ramp, amb: 0.06, arc: w * 0.08 });
  }
  for (let i = 0; i < (o.pipes ?? 3); i++) pipe(pc, rng.int(0, W - 5), rng.int(0, 80), rng.int(H * 0.4, H), rng.int(3, 5), { ramp: ramp.slice(0, 9), light: L, flange: rng.int(18, 30) });
  for (let i = 0; i < (o.girders ?? 2); i++) {
    const gy = rng.int(30, H - 80);
    for (let x = 0; x < W; x++) for (let j = 0; j < 6; j++) {
      const lattice = j > 0 && j < 5 && ((x + j) % 6 === 0 || (x - j + 60) % 6 === 0);
      if (j === 0 || j === 5 || lattice) pc.set(x, gy + j, rampAt(ramp, j === 0 ? 0.6 : 0.25, x, gy + j), { h: 0.7 });
    }
  }
  // cables / chains
  for (let i = 0; i < (o.cables ?? 2); i++) {
    const x0 = rng.int(0, W), len = rng.int(60, H - 30);
    for (let j = 0; j < len; j++) pc.set(x0, j, rampAt(ramp, (j % 4) < 2 ? 0.4 : 0.15, x0, j));
  }
  return pc;
}

// ------------------------------------------------------------------ warm faceted boulders
const SPANS = {
  mound: (v) => [v * 0.38, 1 - v * 0.38],
  left: (v) => [0, 1 - v * 0.6],
  right: (v) => [v * 0.6, 1],
  // tall outcrop: narrow waist, big overhanging head (ref1 right side)
  outcrop: (v) => v < 0.55 ? [0.25 + v * 0.25, 1 - v * 0.1] : v < 0.8 ? [0.38, 0.95] : [0.12, 1],
  cliffL: (v) => v < 0.5 ? [0.0, 0.9 - v * 0.3] : [0.05, 0.75 - (v - 0.5) * 0.6],
};
export function genBoulders(o = {}) {
  return boulderPile({ ramp: APAL.rock, light: normalize3([-0.55, -0.7, 0.5]), ...o, span: SPANS[o.shape || 'mound'] || SPANS.mound });
}

export function genRubble(o = {}) {
  const W = o.w || 40, H = o.h || 10, rng = new RNG(o.seed || 61), pc = new PixelCanvas(W, H);
  for (let i = 0; i < (o.count || 5); i++) {
    const r = rng.range(2, o.rmax || 5);
    rock(pc, rng.range(r, W - r), H - r * 0.55, r * 1.4, r * 0.7, { ramp: APAL.rock, seed: rng.int(1, 999), facets: 3, flatBottom: true, light: normalize3([-0.55, -0.7, 0.5]) });
  }
  pc.outline(null, 0.3);
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ ornate iron lamp post
export function genLamp(o = {}) {
  const H = o.h || 46, W = 19, cx = 9, pc = new PixelCanvas(W, H), ir = APAL.iron;
  const lit = !!o.lit, glow = hex(o.glow || '#ffc070');
  const P = (x, y, i, n) => pc.set(x, y, ir[clamp(i, 0, ir.length - 1)], { h: 0.8, n });
  // flared pedestal
  const baseH = R(H * 0.2);
  for (let j = 0; j < baseH; j++) {
    const f = j / (baseH - 1), hw = R(1.5 + f * f * 4.2 + (j === baseH - 1 ? 1 : 0));
    for (let i = -hw; i <= hw; i++) P(cx + i, H - baseH + j, (i < -hw * 0.3 ? 6 : i < hw * 0.3 ? 4 : 2) - (j % 4 === 0 ? 0 : 1) + (j === 0 ? 1 : 0), [i / (hw + 1), 0]);
  }
  // post with collars
  const top = R(H * 0.34);
  for (let y = top; y < H - baseH; y++) {
    P(cx - 1, y, 6); P(cx, y, 4); P(cx + 1, y, 1);
    if ((y - top) % 7 === 3 || y === H - baseH - 2) { P(cx - 2, y, 6); P(cx + 2, y, 2); P(cx - 2, y + 1, 3); P(cx + 2, y + 1, 1); }
  }
  // crown: three-armed candelabra with curls and finials (ref A lamps)
  const ay = top + 1;
  for (const s of [-1, 1]) {
    for (let i = 1; i <= 6; i++) P(cx + s * i, ay - Math.floor(i * i / 9), s < 0 ? 6 : 3);
    P(cx + s * 7, ay - 4, 5); P(cx + s * 7, ay - 5, 6); P(cx + s * 7, ay - 6, 4); P(cx + s * 7, ay - 7, 6); P(cx + s * 7, ay - 9, 5);
    P(cx + s * 6, ay - 8, 4); P(cx + s * 8, ay - 8, 2);
    P(cx + s * 4, ay + 1, 3); P(cx + s * 3, ay + 2, 2); // under-curl
  }
  // cage lantern
  const ly0 = top - 11, ly1 = top - 2;
  for (let y = ly0; y <= ly1; y++) for (let x = cx - 3; x <= cx + 3; x++) {
    const edge = x === cx - 3 || x === cx + 3 || y === ly0 || y === ly1 || (x === cx && (y - ly0) % 3 !== 1 && !lit);
    if (edge) { P(x, y, x === cx - 3 ? 6 : x === cx + 3 ? 2 : 4); continue; }
    if (lit) { const v = 1 - Math.abs(y - (ly0 + ly1) / 2) / 6 - Math.abs(x - cx) * 0.08; const c = mixc(glow, APAL.warmCore, clamp(v, 0, 1) * 0.7).map(R); pc.set(x, y, c, { e: mulc(c, 1.8), h: 0.5 }); }
    else pc.set(x, y, mixc(hex('#0e1a1a'), hex('#2a4442'), (x - cx + 3) / 8 + (y === ly0 + 1 ? 0.3 : 0)).map(R), { h: 0.5 });
  }
  // roof + finial
  for (let j = 0; j < 4; j++) for (let i = -4 + j; i <= 4 - j; i++) P(cx + i, ly0 - 1 - j, i < 0 ? 6 : 3);
  P(cx, ly0 - 5, 6); P(cx, ly0 - 6, 4); P(cx, ly0 - 7, 7);
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ great arch overhead
export function genArch(o = {}) {
  const W = o.w || 360, H = o.h || 80, pc = new PixelCanvas(W, H), ramp = o.ramp || (o.lit ? APAL.stone : APAL.stoneDark), seed = o.seed || 81, lit = o.lit ? 0.14 : 0;
  const apex = o.apex ?? 30, thick = o.thick || 16, d = H - apex, hw = W / 2;
  const Rr = (hw * hw + d * d) / (2 * d), cx = W / 2, cy = apex + Rr;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, dist = Math.hypot(dx, dy);
    if (dist < Rr) continue;
    const ra = dist - Rr, a = Math.atan2(dy, dx) * 70 / Math.PI, blk = Math.floor(a);
    let t;
    if (ra < thick) {
      t = 0.34 + hash2(blk, 0, seed) * 0.16 + (fbm(x * 0.15, y * 0.15, 2, seed) - 0.5) * 0.22;
      if (a - blk < 0.1) t -= 0.25;
      if (ra < 2) t -= 0.25; else if (ra < 4) t += 0.12; // soffit lip catching light
      if (ra > thick - 2) t += 0.15;
    } else {
      const row = Math.floor(y / 7), bx = Math.floor((x + row * 9) / 18);
      t = 0.16 + lit + hash2(bx, row, seed) * 0.1 + (fbm(x * 0.08, y * 0.1, 3, seed) - 0.5) * 0.18;
      if (y % 7 === 0 || (x + row * 9) % 18 === 0) t -= 0.1;
    }
    pc.set(x, y, rampAt(ramp, t + (ra < thick ? lit : 0), x, y), { h: ra < thick ? 0.8 : 0.5 });
    if (lit && ra < 1) pc.set(x, y, hex('#5fb8a6'), { h: 0.9 });   // 1 px teal rim on the opening (fog backlight)
  }
  weather(pc, { seed, drip: APAL.verdigris, moss: APAL.moss, dripRate: 0.05, dripLen: 10, dripK: 0.3 });
  // hanging roots / moss fringe from the intrados
  const rng = new RNG(seed);
  for (let x = 0; x < W; x++) {
    if (!rng.chance(0.18)) continue;
    let y0 = H - 1; while (y0 > 0 && !pc.alpha(x, y0)) y0--;
    const len = rng.int(1, 7);
    for (let j = 1; j <= len; j++) pc.set(x, y0 + j, APAL.moss[j < 3 ? 1 : 0], { h: 0.4 });
  }
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ bridge balustrade
export function genRail(o = {}) {
  const W = o.w || 64, H = o.h || 16, pc = new PixelCanvas(W, H), ramp = APAL.stone, seed = o.seed || 3;
  for (let x = 0; x < W; x++) {
    for (let j = 0; j < 3; j++) pc.set(x, j, rampAt(ramp, (j === 0 ? 0.75 : j === 1 ? 0.5 : 0.22) + (fbm(x * 0.2, j, 2, seed) - 0.5) * 0.2, x, j), { h: 0.9, n: [0, j === 0 ? -0.8 : 0.3] });
    for (let j = H - 3; j < H; j++) pc.set(x, j, rampAt(ramp, (j === H - 3 ? 0.6 : 0.3), x, j), { h: 0.9 });
    const m = x % 16;
    if (m < 4) for (let j = 3; j < H - 3; j++) pc.set(x, j, rampAt(ramp, m === 0 ? 0.6 : m === 3 ? 0.15 : 0.38, x, j), { h: 0.85 });
    else if (m === 7 || m === 8 || m === 11 || m === 12) for (let j = 3; j < H - 3; j++) {
      const bulge = Math.abs(j - H / 2) < 3;
      pc.set(x, j, rampAt(ramp, (m === 7 || m === 11) ? 0.55 : 0.25, x, j), { h: 0.7 });
      if (bulge) pc.set(x + ((m === 7 || m === 11) ? -1 : 1), j, rampAt(ramp, 0.35, x, j), { h: 0.7 });
    }
  }
  weather(pc, { seed, moss: APAL.moss, mossRate: 0.25 });
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ hooded lamplighter statue
export function genStatue(o = {}) {
  const W = 34, H = o.h || 78, pc = new PixelCanvas(W, H), ramp = APAL.stone, cx = 17, seed = o.seed || 12;
  const L = L_KEY, plH = 14;
  // plinth
  for (let j = 0; j < plH; j++) for (let x = 2; x < W - 2; x++) {
    const u = (x - 2) / (W - 4) * 2 - 1;
    let t = 0.4 + (u < -0.85 ? 0.25 : u > 0.85 ? -0.2 : 0) + (j === 0 ? 0.35 : 0) + (j === 3 ? -0.3 : 0) + (j % 5 === 4 ? -0.15 : 0);
    if (j > 5 && j < plH - 2 && Math.abs(u) < 0.6) t -= 0.12;
    pc.set(x, H - plH + j, rampAt(ramp, t + (fbm(x * 0.3, j * 0.3, 2, seed) - 0.5) * 0.2, x, H - plH + j), { h: 0.8, n: [u < -0.85 ? -0.7 : u > 0.85 ? 0.7 : 0, j === 0 ? -0.8 : 0] });
  }
  // robed figure: cone body + hood point tilted back
  const top = 6, by = H - plH;
  for (let y = top; y < by; y++) {
    const f = (y - top) / (by - top);
    const hw = y < top + 16 ? 2 + (y - top) * 0.38 : 7 + f * 5;
    const lean = y < top + 10 ? (top + 10 - y) * 0.35 : 0;
    for (let x = Math.floor(cx - hw + lean); x <= Math.ceil(cx + hw + lean); x++) {
      const u = (x + 0.5 - cx - lean) / hw;
      if (Math.abs(u) > 1) continue;
      const s = cylShade(u, L);
      let t = 0.1 + s.b * 0.85;
      if (y > top + 18) { const fold = Math.sin(u * 7 + f * 2); t += fold * 0.08; }
      if (y > top + 7 && y < top + 13 && Math.abs(u) < 0.45) t = 0.03; // hood void
      pc.set(x, y, rampAt(ramp, t + (fbm(x * 0.3, y * 0.2, 2, seed) - 0.5) * 0.18, x, y), { h: 0.7, n: [s.nx, 0] });
    }
  }
  // arm holding a lantern forward
  for (let i = 0; i < 7; i++) pc.set(cx + 5 + i, top + 26 + (i >> 2), rampAt(ramp, 0.55, 0, 0), { h: 0.8 });
  const lx = cx + 12, ly = top + 28;
  for (let j = 0; j < 6; j++) for (let i = -2; i <= 2; i++) { const edge = Math.abs(i) === 2 || j === 0 || j === 5; pc.set(lx + i, ly + j, edge ? APAL.iron[i < 0 ? 6 : 3] : (o.lit ? APAL.warm : hex('#203432')), edge ? { h: 0.8 } : { h: 0.6, e: o.lit ? mulc(APAL.warm, 1.5) : undefined }); }
  weather(pc, { seed, drip: APAL.verdigris, moss: APAL.moss, dripRate: 0.4, dripLen: 16, dripK: 0.6, mossRate: 0.4 });
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ Wayflame save shrine (visual only)
// Gothic altar niche with pinnacles, carved quatrefoil base, brass bowl. lit -> warm interior + flame.
export function genWayflame(o = {}) {
  const W = 44, H = 52, pc = new PixelCanvas(W, H), ramp = APAL.stoneDark, cx = W / 2, seed = 77, lit = !!o.lit;
  const brass = makeRamp(['#2a1a08', '#5a3a14', '#9a6a2a', '#d8a050', '#ffe0a0'], 6);
  const S = (x, y, t, n, hgt = 0.8) => pc.set(x, y, rampAt(ramp, t + (fbm(x * 0.35, y * 0.35, 2, seed) - 0.5) * 0.18, x, y), { h: hgt, n });
  // base steps
  for (let j = 0; j < 14; j++) {
    const yy = H - 14 + j, g = j < 3 ? 0 : j < 11 ? 2 : 4;
    for (let x = 2 - g + 2; x < W - 2 + g - 2; x++) {
      const u = (x - 2) / (W - 4) * 2 - 1;
      let t = 0.38 + (u < -0.9 ? 0.25 : u > 0.9 ? -0.2 : 0) + (j === 0 || j === 3 || j === 11 ? 0.32 : 0) + (j === 2 || j === 10 ? -0.3 : 0);
      if (j > 3 && j < 10) { const px = (x - cx) % 10, d = Math.hypot(((px + 15) % 10) - 5, j - 6.5); if (d > 2 && d < 3.2) t -= 0.25; if (d < 1.2) t -= 0.1; }
      if (j >= 11 && (x + j * 3) % 9 === 0) t -= 0.25;
      S(x, yy, t, [0, j === 0 || j === 3 || j === 11 ? -0.8 : 0]);
    }
  }
  // altar slab
  for (let j = 0; j < 4; j++) for (let x = 3; x < W - 3; x++) S(x, H - 18 + j, 0.4 + (j === 0 ? 0.35 : j === 3 ? -0.3 : 0), [0, j === 0 ? -0.8 : 0.4]);
  // side pinnacle pilasters
  for (const px of [6, W - 11]) {
    for (let y = 10; y < H - 18; y++) for (let i = 0; i < 5; i++) { const t = 0.42 + (i === 0 ? 0.25 : i === 4 ? -0.25 : 0) + (y % 9 === 0 ? 0.2 : 0) + (i === 2 && y % 3 ? -0.15 : 0); S(px + i, y, t, [i === 0 ? -0.6 : i === 4 ? 0.6 : 0, 0]); }
    for (let j = 0; j < 9; j++) { const ww = Math.max(0, 2 - Math.floor(j / 3)); for (let i = -ww; i <= ww; i++) S(px + 2 + i, 10 - j, 0.45 + (i < 0 ? 0.2 : -0.1)); }
  }
  // central gothic niche (pointed arch)
  const nx0 = 12, nx1 = W - 12, ny0 = 6, ny1 = H - 18, nw = nx1 - nx0;
  const inArch = (x, y, s) => {
    const xx = x + 0.5, yy = y + 0.5, r = nw * 0.85 - s;
    if (xx < nx0 + s || xx > nx1 - s || yy > ny1) return false;
    const spring = ny0 + nw * 0.8;
    if (yy >= spring) return true;
    return Math.hypot(xx - (nx0 + r + s), yy - spring) <= r && Math.hypot(xx - (nx1 - r - s), yy - spring) <= r && yy >= ny0 + s;
  };
  for (let y = 0; y < ny1; y++) for (let x = nx0 - 3; x < nx1 + 3; x++) {
    if (inArch(x, y, -3) && !inArch(x, y, 0)) { S(x, y, 0.5 + (x < cx ? 0.12 : -0.18) + (inArch(x, y, -1.5) ? -0.1 : 0.1), [x < cx ? -0.5 : 0.5, -0.3], 0.9); continue; }
    if (!inArch(x, y, 0)) continue;
    const v = (y - ny0) / (ny1 - ny0);
    if (lit) {
      const d = Math.hypot((x - cx) / (nw * 0.6), (y - (ny1 - 6)) / 22);
      const k = clamp(1 - d, 0, 1);
      const c = mixc(hex('#2a140a'), hex('#d8783a'), k * k).map(R);
      pc.set(x, y, rampAt([c, mixc(c, hex('#ffb060'), 0.3).map(R)], k, x, y), { h: 0.15, e: mulc(c, 0.5 * k) });
    } else {
      const t = 0.08 + (hash2(Math.floor((x + y) / 3), Math.floor((x - y + 40) / 3), seed) < 0.3 ? 0.06 : 0) - v * 0.04;
      pc.set(x, y, mixc(rampAt(ramp, t, x, y), hex('#20403c'), 0.25).map(R), { h: 0.15 });
    }
  }
  // trefoil cusp tracery at the niche head
  for (let i = -3; i <= 3; i++) S(R(cx + i), ny0 + 9 + Math.abs(i) % 2, 0.45, [0, 0.4], 0.9);
  // brass bowl on stem
  const by = H - 19;
  for (let j = 0; j < 5; j++) { const ww = 6 - j; for (let i = -ww; i <= ww; i++) pc.set(R(cx + i), by - 4 + j, rampAt(brass, 0.35 + (i < 0 ? 0.25 : -0.1) + (j === 0 ? 0.35 : 0), cx + i, by + j), { h: 0.9 }); }
  for (let j = 0; j < 3; j++) for (let i = -1; i <= 1; i++) pc.set(R(cx + i), by + 1 + j, rampAt(brass, 0.3 + (i < 0 ? 0.3 : 0), 0, 0), { h: 0.8 });
  for (let i = -3; i <= 3; i++) pc.set(R(cx + i), by + 3, rampAt(brass, 0.4 + (i < 0 ? 0.2 : -0.1), 0, 0), { h: 0.8 });
  if (!lit) for (let i = -4; i <= 4; i++) pc.set(R(cx + i), by - 5, mixc(rampAt(brass, 0.2, 0, 0), hex('#3a4a48'), 0.5).map(R), { h: 0.9 });
  weather(pc, { seed, moss: APAL.moss, mossRate: 0.12 });
  pc.computeNormals(1);
  pc.meta = { bowl: [R(cx), by - 5] };
  return pc;
}
// Animated flame frames (emissive), bottom-centre anchored on the bowl.
export function genFlame(frame, o = {}) {
  const W = 13, H = 20, pc = new PixelCanvas(W, H), cx = 6;
  const core = hex(o.core || '#fff0c0'), mid = hex(o.mid || '#ffb040'), out = hex(o.outer || '#e05a18');
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = 1 - y / H; // 0 top .. 1 bottom
    const sway = Math.sin(frame * 1.6 + y * 0.45) * (1 - v) * 1.8;
    const hw = (Math.sin(v * Math.PI * 0.95) * 5) * (0.75 + 0.25 * valueNoise(frame * 3, y * 0.4, 5));
    const dx = Math.abs(x + 0.5 - cx - sway);
    if (dx > hw) continue;
    const k = 1 - dx / hw;
    const n = valueNoise(x * 0.6, y * 0.5 - frame * 2.2, 9);
    const heat = k * 0.7 + v * 0.5 + n * 0.25 - 0.25;
    if (heat < 0.12) continue;
    const c = heat > 0.85 ? core : heat > 0.55 ? mid : out;
    pc.set(x, y, c, { e: mulc(c, heat > 0.85 ? 2.4 : heat > 0.55 ? 1.8 : 1.3), h: 0.2 });
  }
  return pc;
}

// ------------------------------------------------------------------ ability shrine (niche + floating relic)
const RELIC = { dash: '#ff8a3a', hook: '#5fe8ff', cling: '#3fd0b0', flare: '#ffd88a', updraft: '#9ff8e0' };
export function genAbilityShrine(o = {}) {
  const W = 40, H = 48, pc = new PixelCanvas(W, H), ramp = APAL.stoneDark, seed = 91, glow = hex(RELIC[o.relic] || '#5fe8ff');
  const S = (x, y, t, n) => pc.set(x, y, rampAt(ramp, t + (fbm(x * 0.35, y * 0.35, 2, seed) - 0.5) * 0.18, x, y), { h: 0.8, n });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const pil = x < 7 || x >= W - 7, head = y < 10, base = y >= H - 8;
    const ix = x - 7, iw = W - 14, inner = !pil && !base && (y >= 10 || Math.hypot(ix + 0.5 - iw / 2, y - 12) < iw / 2);
    if (inner && !head) {
      const d = Math.hypot((x - W / 2) / 13, (y - 24) / 16), k = clamp(1 - d, 0, 1);
      const c = mixc(hex('#0a1012'), glow, k * 0.45).map(R);
      pc.set(x, y, c, { h: 0.1, e: mulc(glow, k * k * 0.35) });
    } else if (inner) {
      const d = Math.hypot((x - W / 2) / 13, (y - 24) / 16), k = clamp(1 - d, 0, 1);
      pc.set(x, y, mixc(hex('#0a1012'), glow, k * 0.45).map(R), { h: 0.1, e: mulc(glow, k * k * 0.35) });
    } else {
      let t = 0.38;
      if (pil) { const i = x < 7 ? x : W - 1 - x; t += i === 0 ? -0.2 : i === 1 ? 0.25 : i === 6 ? -0.25 : 0; if (y % 8 === 0) t += 0.2; if (y % 8 === 7) t -= 0.2; }
      if (base) { t += y === H - 8 ? 0.35 : y === H - 5 ? 0.25 : y === H - 6 ? -0.25 : 0; if ((x + (y > H - 5 ? 5 : 0)) % 11 === 0) t -= 0.25; }
      if (head && !pil) { t += y === 0 ? 0.3 : 0; if (y % 4 === 3) t -= 0.18; }
      S(x, y, t, [0, (base && y === H - 8) || y === 0 ? -0.8 : 0]);
    }
  }
  // glowing edge of the niche
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (pc.get(x, y)[3] && pc.height[pc.idx(x, y)] === 0.1) {
    const nb = [[1, 0], [-1, 0], [0, -1]].some(([dx, dy]) => pc.height[pc.idx(x + dx, y + dy)] > 0.5);
    if (nb) pc.set(x, y, mulc(glow, 0.6), { h: 0.1, e: mulc(glow, 0.5) });
  }
  weather(pc, { seed, moss: APAL.moss, mossRate: 0.15 });
  pc.computeNormals(1);
  return pc;
}
export function genRelic(kind) {
  const pc = new PixelCanvas(13, 15), g = hex(RELIC[kind] || '#5fe8ff'), dark = hex('#1a1c20'), mid = hex('#5a6060'), hi = hex('#c8d0d0');
  const E = (c, k = 1) => ({ e: mulc(c, k), h: 0.6 });
  if (kind === 'dash') { for (let i = 0; i < 12; i++) { const x = 2 + i * 0.75, y = 13 - i; pc.set(R(x), y, g, E(g, 1.6)); for (let k = 1; k <= Math.min(3, i >> 1); k++) { pc.set(R(x) - k, y - k + 1, mulc(g, 0.7), E(g, 0.8)); pc.set(R(x) + k, y + k - 1, mulc(g, 0.55), E(g, 0.6)); } } }
  else if (kind === 'hook') { for (let j = 0; j < 7; j++) pc.set(6, j, j % 2 ? mid : hi); for (let a = 0; a < Math.PI * 1.25; a += 0.12) pc.set(R(6 + Math.cos(a) * 4), R(10 + Math.sin(a) * 3.5), a < 1.5 ? hi : mid); pc.outline(mulc(g, 0.8)); for (let i = 0; i < pc.w * pc.h; i++) if (pc.albedo[i * 4 + 3] && pc.albedo[i * 4] === R(g[0] * 0.8)) { pc.emissive[i * 3] = g[0]; pc.emissive[i * 3 + 1] = g[1]; pc.emissive[i * 3 + 2] = g[2]; } }
  else if (kind === 'cling') { for (const ox of [2, 7]) for (let j = 2; j < 13; j++) for (let i = 0; i < 4; i++) pc.set(ox + i, j - (ox === 7 ? 1 : 0), j < 6 && i % 2 ? dark : i === 0 ? mid : dark, { h: 0.7 }); pc.outline(g); }
  else if (kind === 'flare') { for (let j = 3; j < 13; j++) for (let i = 3; i < 10; i++) { const edge = i === 3 || i === 9 || j === 3 || j === 12; pc.set(i, j, edge ? hex('#6a4a20') : APAL.warmCore, edge ? { h: 0.8 } : E(APAL.warm, 2)); } for (let i = 4; i < 9; i++) pc.set(i, 2, hex('#9a6a2a')); pc.set(6, 1, hex('#6a4a20')); pc.set(6, 0, hex('#9a6a2a')); }
  else { for (let a = 0; a < Math.PI * 3; a += 0.15) { const r = 1 + a * 0.7; pc.set(R(6 + Math.cos(a) * r), R(8 + Math.sin(a) * r * 0.8), g, E(g, 1.4)); } }
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ iron portcullis gate in a stone frame
export function genGateFrame(o = {}) {
  const w = o.w || 32, h = o.h || 64, W = w + 12, H = h + 10, pc = new PixelCanvas(W, H), ramp = APAL.stone, seed = 55;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const inOpen = x >= 6 && x < W - 6 && y >= 10;
    if (inOpen) continue;
    const top = y < 10, row = Math.floor(y / 6), bx = Math.floor((x + row * 5) / (top ? 9 : 6));
    let t = 0.36 + (hash2(bx, row, seed) - 0.5) * 0.2;
    if (y % 6 === 5 || (!top && x % 6 === 0) || (top && (x + row * 5) % 9 === 0)) t -= 0.28;
    if (y === 0) t += 0.35; if (x === 0) t += 0.25; if (x === W - 1) t -= 0.25;
    if (top && y === 9) t -= 0.3;
    pc.set(x, y, rampAt(ramp, t + (fbm(x * 0.3, y * 0.3, 2, seed) - 0.5) * 0.2, x, y), { h: 0.85 });
  }
  // keystone
  for (let y = 0; y < 10; y++) for (let x = R(W / 2) - 4 + (y >> 2); x < R(W / 2) + 4 - (y >> 2); x++) pc.set(x, y, rampAt(ramp, 0.55 - (x - W / 2) * 0.04, x, y), { h: 0.9 });
  weather(pc, { seed, moss: APAL.moss, drip: APAL.verdigris, dripRate: 0.3, mossRate: 0.3 });
  pc.computeNormals(1);
  return pc;
}
export function genGateBars(o = {}) {
  const w = o.w || 32, h = o.h || 64, pc = new PixelCanvas(w, h), ir = APAL.iron;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const bar = (x % 5) < 2, strap = (y % 14) < 2;
    if (!bar && !strap) continue;
    let i = bar ? ((x % 5) === 0 ? 6 : 3) : (y % 14 === 0 ? 7 : 2);
    if (bar && strap) i = (y % 14 === 0) ? 8 : 4; // rivet
    if (bar && y >= h - 4) i = y === h - 1 ? 1 : 5; // spikes
    if (bar && y >= h - 4 && (x % 5) === 1 && y > h - 3) continue;
    pc.set(x, y, ir[i], { h: 0.8, n: bar ? [(x % 5) === 0 ? -0.6 : 0.4, 0] : [0, y % 14 === 0 ? -0.7 : 0.5] });
  }
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ foreground foliage silhouettes
export function genFoliage(o = {}) {
  const W = o.w || 200, H = o.h || 60, pc = new PixelCanvas(W, H), rng = new RNG(o.seed || 71);
  // R2-style #11: blobs live in an inset box so they never clip against the canvas (no flat tops or vertical seams);
  // the clump tapers to the ends and fronds/curls break the top contour.
  const bh = Math.max(8, R(H * 0.55)), pad = Math.min(R(W * 0.3), R(Math.min(bh, W * 0.25) * 0.85));
  foliage(pc, pad, H - bh, W - pad * 2, bh, { color: o.color || '#030f0e', rim: o.rim || '#16302b', seed: o.seed || 71, blobs: o.blobs, fronds: o.fronds ?? R(W / 2.5), rimChance: 0.55 });
  for (let x = 0; x < W; x++) { const e = Math.min(x, W - 1 - x) / Math.max(1, pad); if (e < 1) for (let y = H - 4; y < H; y++) if (y < H - 4 * e) pc.erase(x, y); }
  // curled fern fronds (ref1 bottom)
  for (let k = 0; k < (o.curls ?? R(W / 60)); k++) {
    const x0 = rng.range(pad + 6, W - pad - 6), y0 = H - rng.range(4, bh * 0.5), r0 = rng.range(5, 11), dir = rng.chance(0.5) ? 1 : -1;
    for (let a = 0; a < Math.PI * 2.4; a += 0.05) {
      const r = r0 * (1 - a / (Math.PI * 3)), px = x0 + Math.cos(a) * r * dir, py = y0 - r0 - Math.sin(a) * r;
      pc.set(px, py, hex(o.color || '#020a0a')); pc.set(px + 1, py, hex(o.color || '#020a0a'));
      if (a < 1.2) pc.set(px, py - 1, hex(o.rim || '#0e2220'));
    }
    for (let j = 0; j < r0; j++) pc.set(x0 + dir * r0, y0 - j, hex(o.color || '#020a0a'));
  }
  return pc;
}

// ------------------------------------------------------------------ registrations
const key = (n, d, ks) => `${n}:` + ks.map((k) => d[k] ?? '').join(':');
const tintOf = (d) => d.tint;
registerProp('A_column', (d) => ({ sprite: cached(key('A_column', d, ['w', 'h', 'seed', 'rimSide', 'dark', 'capital', 'base', 'flutes', 'eye', 'balconyY', 'over', 'capY', 'blocks']), () => genColumn(d)), z: d.z ?? -20, tint: tintOf(d) }));
registerProp('A_facade', (d) => ({ sprite: cached(key('A_facade', d, ['w', 'h', 'seed', 'cornice', 'rimSide']), () => genFacade(d)), z: d.z ?? -16, tint: tintOf(d) }));
registerProp('A_tower', (d) => ({ sprite: cached(key('A_tower', d, ['w', 'h', 'seed', 'lit', 'turrets', 'slim']), () => genTower(d)), z: d.z ?? -40 }));
registerProp('A_spire', (d) => ({ sprite: cached(key('A_spire', d, ['w', 'h', 'seed']), () => genSpire(d)), z: d.z ?? -45 }));
registerProp('A_midstack', (d) => ({ sprite: cached(key('A_midstack', d, ['w', 'h', 'seed']) + JSON.stringify(d.cols || ''), () => genMidStack(d)), z: d.z ?? -35 }));
registerProp('A_boulders', (d) => ({ sprite: cached(key('A_boulders', d, ['w', 'h', 'seed', 'shape', 'count', 'rmin', 'rmax', 'wide']), () => { const pc = genBoulders(d); pc.computeNormals(1); return pc; }), z: d.z ?? -8, occluder: d.occluder }));
registerProp('A_rubble', (d) => ({ sprite: cached(key('A_rubble', d, ['w', 'h', 'seed', 'count', 'rmax']), () => genRubble(d)), z: d.z ?? 4 }));
registerProp('A_arch', (d) => ({ sprite: cached(key('A_arch', d, ['w', 'h', 'seed', 'apex', 'thick', 'lit']), () => genArch(d)), z: d.z ?? -24, anchor: 'tc' }));
registerProp('A_bridge_rail', (d) => ({ sprite: cached(key('A_rail', d, ['w', 'h', 'seed']), () => genRail(d)), z: d.z ?? 6 }));
registerProp('A_statue', (d) => ({ sprite: cached(key('A_statue', d, ['h', 'seed', 'lit']), () => genStatue(d)), z: d.z ?? -6 }));
registerProp('A_foliage', (d) => ({ sprite: cached(key('A_foliage', d, ['w', 'h', 'seed', 'color', 'rim']), () => genFoliage(d)), z: d.z ?? 20 }));
registerProp('A_pipe', (d) => ({ sprite: cached(key('A_pipe', d, ['len', 'thick', 'vertical']), () => { const v = d.vertical !== false, l = d.len || 80, t = d.thick || 5; const pc = new PixelCanvas(v ? t + 2 : l, v ? l : t + 2); pipe(pc, v ? 1 : 0, v ? 0 : 1, l, t, { vertical: v, ramp: APAL.iron.slice(1), light: L_KEY, flange: 20 }); pc.computeNormals(1); return pc; }), z: d.z ?? -12 }));

// Lamp: lit state can be toggled at runtime (systems relight lamps after the Wayflame).
registerProp('A_lamp', (d) => {
  const h = d.h || 46, sOff = cached(`A_lamp:${h}:0`, () => genLamp({ ...d, lit: false })), sOn = cached(`A_lamp:${h}:1:${d.glow || ''}`, () => genLamp({ ...d, lit: true }));
  const p = {
    sprite: d.lit ? sOn : sOff, z: d.z ?? 2, lit: !!d.lit,
    setLit(v) { this.lit = !!v; this.sprite = v ? sOn : sOff; },
    // def.litBy: room id whose Wayflame relights this lamp (WORLD: A lamps stay cold until A2 is lit).
    // Without a game state (district viewer) or with ?lamps=1 the lamp is lit.
    update(dt, t, scene) {
      if (!d.litBy) return;
      const st = scene && scene.player && scene.player.game && scene.player.game.state;
      const v = !st || !st.lit || st.lit.has(d.litBy) || /[?&]lamps=1/.test(globalThis.location?.search || '');
      if (v !== this.lit) this.setLit(v);
    },
    draw(r, t) {
      r.sprite(this.sprite, this.x, this.y, { z: this.z, parallax: this.parallax, flipX: d.flipX });
      if (this.lit) {
        const fl = 1 - 0.12 * (0.5 + 0.5 * Math.sin(t * 9 + d.x) * Math.sin(t * 5.3));
        r.light({ x: d.x, y: this.y + R(h * 0.34) - 6, color: [1, 0.74, 0.42], radius: d.radius || 92, intensity: (d.intensity ?? 0.85) * fl, z: 18, halo: d.halo ?? 0.6, k: 12, parallax: this.parallax });
      }
    },
  };
  return p;
});

// Hanging chain (verlet) with links that rotate with the local chain angle.
// def: {x, y, len, x2, y2 (second pin), sway, pal:[dark,mid,hi,mid2], parallax, z, slack}
let _links = new Map();
function links(pal) {
  const k = pal.join(',');
  if (!_links.has(k)) { const f = linkFrames(pal, 8, 1.25); _links.set(k, { face: f.face.map((pc, i) => cached(`A_link:${k}:f${i}`, () => pc)), side: f.side.map((pc, i) => cached(`A_link:${k}:s${i}`, () => pc)) }); }
  return _links.get(k);
}
export function chainProp(d, defPal) {
  const seg = 4, n = Math.max(2, R((d.len || 120) / seg));
  const ch = new VerletChain(n, seg, d.x, d.y, { damping: 0.97, iterations: 8, gravity: 520, wind: d.wind ?? 1, seed: d.x });
  if (d.x2 !== undefined) ch.pin(-1, d.x2, d.y2);
  for (let i = 0; i < 300; i++) ch.update(1 / 60, [0, 0], i / 60);
  const L = links(d.pal || defPal);
  return {
    chain: ch,
    update(dt, t) { ch.update(dt, [Math.sin(t * 0.55 + d.x * 0.1) * (d.sway ?? 22), 0], t); },
    draw(r) {
      const pts = ch.sample(d.spacing || 4.4);
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        let a = p.ang - Math.PI / 2; // 0 = hanging straight down
        a = ((a % Math.PI) + Math.PI * 1.5) % Math.PI; // -> [0, PI)
        const k = R(a / Math.PI * 8) % 8;
        const s = (i & 1) ? L.side[(k + 4) % 8] : L.face[(k + 4) % 8];
        r.sprite(s, R(p.x - s.w / 2), R(p.y - s.h / 2), { z: d.z ?? 3, parallax: d.parallax ?? 1, tint: d.tint });
      }
    },
  };
}
registerProp('A_chain', (d) => chainProp(d, ['#070605', '#3a2f24', '#8e7656', '#211a13']));

// Wayflame: visual prop with `lit` state (systems toggle via prop.setLit(true)); warm light when lit.
registerProp('A_wayflame', (d) => {
  const sOff = cached('A_wayflame:0', () => genWayflame({ lit: false })), sOn = cached('A_wayflame:1', () => genWayflame({ lit: true }));
  const flames = [0, 1, 2, 3, 4, 5].map((f) => cached(`A_flame:${f}`, () => genFlame(f)));
  return {
    sprite: d.lit ? sOn : sOff, z: d.z ?? -4, lit: !!d.lit,
    setLit(v) { this.lit = !!v; this.sprite = v ? sOn : sOff; },
    draw(r, t, scene) {
      r.sprite(this.sprite, this.x, this.y, { z: this.z });
      const bx = this.x + sOn.bowl[0], by = this.y + sOn.bowl[1];
      if (this.lit) {
        const f = flames[Math.floor(t * 10) % flames.length];
        r.sprite(f, bx - 6, by - f.h + 2, { z: this.z + 0.5, emissive: 1 });
        const fl = 1 - 0.15 * (0.5 + 0.5 * Math.sin(t * 11) * Math.sin(t * 4.1 + 1));
        r.light({ x: bx, y: by - 6, color: [1, 0.66, 0.34], radius: d.radius || 130, intensity: 1.6 * fl, z: 14, halo: 0.9, k: 10 });
        if (scene && Math.random() < 0.08) scene.particles.emit('ember', bx, by - 6, 1);
      } else {
        r.light({ x: bx, y: by - 8, color: [0.45, 0.75, 0.72], radius: 34, intensity: 0.25, z: 10, halo: 0.2, shadow: false });
      }
    },
  };
});

// Ability shrine: niche + bobbing relic with coloured glow. def.relic: dash|hook|cling|flare|updraft. prop.taken hides relic.
registerProp('A_ability_shrine', (d) => {
  const relic = d.relic || 'hook';
  const s = cached(`A_shrine:${relic}`, () => genAbilityShrine({ relic })), rs = cached(`A_relic:${relic}`, () => genRelic(relic));
  const col = hex(RELIC[relic] || '#5fe8ff').map((v) => v / 255);
  return {
    sprite: s, z: d.z ?? -4, taken: !!d.taken,
    draw(r, t) {
      r.sprite(s, this.x, this.y, { z: this.z });
      if (!this.taken) {
        const bob = R(Math.sin(t * 2.2) * 2);
        r.sprite(rs, this.x + R(s.w / 2) - 6, this.y + 16 + bob, { z: this.z + 1, emissive: 1.2 });
        r.light({ x: this.x + s.w / 2, y: this.y + 22, color: col, radius: d.radius || 70, intensity: 1.1 + 0.15 * Math.sin(t * 3), z: 14, halo: 0.7, k: 10 });
      }
    },
  };
});

// Door gate: stone frame + iron portcullis; prop.open (0..1) raises the bars (systems drive it).
registerProp('A_door_gate', (d) => {
  const w = d.w || 32, h = d.h || 64;
  const fr = cached(`A_gatefr:${w}:${h}`, () => genGateFrame({ w, h })), bars = cached(`A_gatebars:${w}:${h}`, () => genGateBars({ w, h }));
  return {
    sprite: fr, z: d.z ?? 1, open: d.open ?? 0,
    draw(r) {
      const lift = R(this.open * (h - 4));
      if (lift < h) r.sprite(bars, this.x + 6, this.y + 10, { z: this.z - 0.5, sy: lift, sh: h - lift, h: h - lift, occluder: true });
      r.sprite(fr, this.x, this.y, { z: this.z });
    },
  };
});

// ------------------------------------------------------------------ hanging banner (A5 vestibule, A6 nave)
// Tattered cloth on an iron rod: dark teal or oxblood field, faded flame emblem, frayed hem. Anchor top-centre.
export function genBanner(o = {}) {
  const w = o.w || 18, h = o.h || 56, W = w + 6, H = h + 4, seed = o.seed || 7, rng = new RNG(seed), pc = new PixelCanvas(W, H);
  const field = makeRamp(o.color === 'red' ? ['#0c0404', '#1e0a08', '#34120c', '#4e1c12', '#6a2a18'] : ['#030a0a', '#08171a', '#0f2628', '#183638', '#24484a'], 8);
  const trim = APAL.cap, emb = hex(o.emblem || '#b8924c');
  for (let x = 0; x < W; x++) { pc.set(x, 0, rampAt(APAL.iron, 0.6, x, 0), { h: 0.9, n: [0, -0.7] }); pc.set(x, 1, rampAt(APAL.iron, 0.3, x, 1), { h: 0.9 }); }
  const fray = []; for (let x = 0; x < w; x++) fray.push(R(hash2(x, 1, seed) * 7 + (x % 5 === 2 ? 3 : 0)));
  for (let x = 0; x < w; x++) {
    const hh = h - fray[x];
    for (let y = 2; y < hh; y++) {
      const fold = Math.sin((x + 0.5) / w * Math.PI * 2.5 + seed) * 0.5 + 0.5; // cloth folds
      let t = 0.25 + fold * 0.45 + (fbm(x * 0.3, y * 0.08, 2, seed) - 0.5) * 0.2 - (y / h) * 0.15;
      let col = rampAt(field, t, x, y);
      if (x === 1 || x === w - 2) col = rampAt(trim, 0.35 + fold * 0.3, x, y);
      if (y >= 4 && y < 6) col = rampAt(trim, 0.4 + fold * 0.25, x, y);
      // emblem: flame in a ring
      const ex = x - w / 2 + 0.5, ey = y - h * 0.38, d = Math.hypot(ex, ey * 0.9);
      if (Math.abs(d - w * 0.3) < 0.8 || (Math.abs(ex) < 2.2 - (ey + 3) * 0.35 && ey > -4 && ey < 3)) col = mixc(col, emb, 0.55 + fold * 0.2).map(R);
      if (hash2(x, y, seed + 3) < 0.03) continue; // moth holes
      pc.set(x + 3, y, col, { h: 0.5 + fold * 0.2, n: [Math.cos((x + 0.5) / w * Math.PI * 2.5 + seed) * 0.5, 0] });
    }
  }
  pc.outline(null, 0.3);
  return pc;
}
registerProp('A_banner', (d) => ({ sprite: cached(key('A_banner', d, ['w', 'h', 'seed', 'color', 'emblem']), () => genBanner(d)), z: d.z ?? -14, anchor: 'tc' }));

// ------------------------------------------------------------------ rose window (A6 nave): stone tracery over glowing fog glass
export function genRoseWindow(o = {}) {
  const r = o.r || 64, S = r * 2 + 8, c = S / 2, seed = o.seed || 3, pc = new PixelCanvas(S, S), ramp = APAL.stoneDark;
  // o.glass 'amber' (A6, R2-style: keeps the Warden's cyan weak-point lamp readable against the window)
  const glass = o.glass === 'amber' ? [hex('#3a2a16'), hex('#7a5228'), hex('#c08a4a'), hex('#e8c07c')] : [hex('#24584f'), hex('#3f8a7a'), hex('#7fd8c0'), hex('#c3fddc')];
  const petals = o.petals || 12;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = x + 0.5 - c, dy = y + 0.5 - c, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx); if (d > r + 3) continue;
    const u = d / r, pa = ((a / (Math.PI * 2)) * petals % 1 + 1) % 1;
    let stone = d > r - 3 || d < r * 0.16 || Math.abs(d - r * 0.42) < 1.3 || Math.abs(d - r * 0.72) < 1.1;
    if (u > 0.42 && u < 0.97 && (pa < 0.07 || pa > 0.93)) stone = true;                  // radial mullions
    if (u > 0.16 && u < 0.42 && ((pa * 2) % 1 < 0.12)) stone = true;                      // inner spokes
    const lobe = Math.hypot(u - 0.84, (pa - 0.5) * 0.9); if (u > 0.72 && lobe < 0.12 && lobe > 0.08) stone = true; // trefoil lobes
    if (stone) {
      const t = 0.45 + (-dx * 0.5 - dy * 0.7) / (d + 1) * 0.25 + (fbm(x * 0.2, y * 0.2, 2, seed) - 0.5) * 0.25 + (d > r - 3 ? (d > r - 1 ? -0.2 : 0.15) : 0);
      pc.set(x, y, rampAt(ramp, t, x, y), { h: 0.9, n: [dx / (d + 1) * 0.5, dy / (d + 1) * 0.5] });
    } else {
      const g = 1 - u * 0.8 + (fbm(x * 0.1, y * 0.1, 2, seed + 4) - 0.5) * 0.4, k = clamp(Math.floor(g * 3.2 + (bayerV(x, y) - 0.5) * 0.6), 0, 3);
      pc.set(x, y, mulc(glass[k], 0.55), { h: 0.1, n: [0, 0], e: mulc(glass[k], 0.55 + k * 0.12) });
    }
  }
  return pc;
}
const bayerV = (x, y) => [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5][(y & 3) * 4 + (x & 3)] / 16;
registerProp('A_rosewindow', (d) => ({ sprite: cached(key('A_rose', d, ['r', 'seed', 'petals', 'glass']), () => genRoseWindow(d)), z: d.z ?? -36, occluder: false }));
