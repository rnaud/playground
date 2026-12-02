// game/districts/B/props.js — District B "Reliquary Gate / Undervault" prop generators (owner: district-B).
// Everything is painted procedurally into PixelCanvas buffers (albedo + normals + emissive) and lit by
// the renderer. Source of truth: references/user/ref2-vault-gate.png (+ locked/district-B-reliquary.png).
import {
  PixelCanvas, RNG, makeRamp, hex, mixc, mulc, rampAt, clamp, fbm, valueNoise, hash2, lambert, normalize3,
  pipe, rock, cached,
} from '../../../engine/pixel.js';
import { registerProp } from '../../../engine/scene.js';
import { slab, box, rivets, cyl, crack, cable, inPoly, L_KEY } from './util.js';

// ------------------------------------------------------------------ palettes (albedo; lit by low ambient)
export const BPAL = {
  stone: makeRamp(['#010403', '#03120d', '#072219', '#0c3024', '#123f2f', '#18503c', '#1f624b', '#29765c', '#3a8f76', '#58ae96', '#88d2bc'], 16),
  wall: makeRamp(['#010302', '#030d09', '#061812', '#0a241b', '#0f3024', '#143c2e', '#1a4a39', '#24604b', '#347862'], 12),
  iron: makeRamp(['#010202', '#040b09', '#091613', '#10221d', '#183029', '#224038', '#30564c', '#467468', '#6c9a8e'], 12),
  dark: makeRamp(['#000101', '#020604', '#050e0a', '#09160f', '#0e2017', '#152c21', '#1f3c2f'], 9),
  far: makeRamp(['#020806', '#05130f', '#082016', '#0c2b1f', '#11382a', '#174635', '#225846', '#337262', '#4c9a88', '#70c4ae'], 12),
};
export const CYAN = { core: hex('#e2fffc'), mid: hex('#62fefa'), edge: hex('#27a9a1'), deep: hex('#0e5a56') };
const WARM = { core: hex('#fff2c8'), mid: hex('#ffb070'), edge: hex('#ba6955') };

// ------------------------------------------------------------------ B_column: huge banded cylinder
// o: {w, h, seed, bands:[y...] (ring centres), bandH, panels (vertical panel count), top:'cut'|'capital'}
export function genVaultColumn(o = {}) {
  const W = o.w || 64, H = o.h || 220, seed = o.seed || 7, rng = new RNG(seed), ramp = o.ramp || BPAL.stone;
  const pc = new PixelCanvas(W + 6, H), X = 3, cw = W;
  const bands = o.bands || [10, Math.round(H * 0.36), Math.round(H * 0.72)];
  const bh = o.bandH || 9;
  const panels = o.panels || 5;
  const L = normalize3([-0.62, -0.25, 0.75]);
  const drumEdges = [0, ...bands.map((b) => [b - (bh >> 1), b + (bh >> 1) + 1]).flat(), H];
  // shaft
  for (let y = 0; y < H; y++) for (let i = 0; i < cw; i++) {
    const x = X + i, u = (i + 0.5) / cw * 2 - 1, c = cyl(u, L);
    const ang = Math.asin(clamp(u, -0.999, 0.999)) / Math.PI + 0.5;
    let t = 0.12 + Math.pow(c.b, 1.6) * 0.78;
    t += Math.exp(-((u + 0.42) ** 2) / 0.012) * 0.14;                 // sheen strip
    const au = Math.abs(u); if (au > 0.82) t -= (au - 0.82) * 1.4;
    // which drum segment
    let d0 = 0, d1 = H; for (let k = 0; k < drumEdges.length - 1; k++) if (y >= drumEdges[k] && y < drumEdges[k + 1]) { d0 = drumEdges[k]; d1 = drumEdges[k + 1]; }
    const dy = y - d0, dh = d1 - d0;
    // vertical panel seams (engraved): dark groove + lit lip
    const ph = ang * panels + hash2(d0, 3, seed) * 0.5, fr = ph - Math.floor(ph);
    const pxw = Math.max(1, (cw / panels) * Math.sqrt(Math.max(0.05, 1 - u * u)));
    if (fr < 1 / pxw) t -= 0.3; else if (fr < 2 / pxw) t += 0.07;
    // recessed plate inside each panel (engraved rectangle linework)
    const inset = 0.16, pi = Math.floor(ph);
    if (dh > 24 && fr > inset && fr < 1 - inset && dy > 6 && dy < dh - 6 && hash2(pi, d0, seed) < 0.7) {
      t -= 0.06;
      const e0 = Math.abs(fr - inset) * pxw < 1, e1 = Math.abs(fr - (1 - inset)) * pxw < 1;
      if (dy === 7 || e0) t -= 0.12; if (dy === dh - 7 || e1) t += 0.06;
      // horizontal engraved line inside plate
      if (dy === Math.round(dh * 0.5)) t -= 0.1;
    }
    // weathering
    t += (fbm(x * 0.09, y * 0.035, 3, seed) - 0.5) * 0.22;
    t -= Math.max(0, valueNoise(x * 0.6, y * 0.015, seed + 2) - 0.72) * 0.6;   // water stains
    if (hash2(x, y, seed) < 0.04) t -= 0.08;
    let col = rampAt(ramp, t, x, y);
    if (fbm(x * 0.15, y * 0.05, 2, seed + 9) > 0.7) col = mixc(col, hex('#3f8f70'), 0.25);       // verdigris patina
    pc.set(x, y, col, { n: [c.nx * 0.9, 0], h: 0.6 });
  }
  for (let k = 0; k < (o.cracks ?? Math.round(H / 45)); k++) crack(pc, X + rng.int(4, cw - 5), rng.int(0, H - 20), rng.int(6, 22), rng, 0.5);
  // chips along panel edges
  for (let k = 0; k < H / 6; k++) { const x = X + rng.int(2, cw - 3), y = rng.int(0, H - 1); pc.tint(x, y, 0.6); pc.tint(x + 1, y, 0.75); pc.tint(x, y - 1, 1.25); }
  // rings
  for (const b of bands) {
    const y0 = b - (bh >> 1);
    for (let j = 0; j < bh; j++) for (let i = -3; i < cw + 3; i++) {
      const x = X + i, u = (i + 3.5) / (cw + 6) * 2 - 1, c = cyl(u, L);
      let t = 0.22 + Math.pow(c.b, 1.2) * 0.7 + (fbm(x * 0.2, j, 2, seed) - 0.5) * 0.14;
      if (j === 0) t += 0.32; else if (j === 1) t += 0.12; else if (j === bh - 1) t -= 0.38; else if (j === bh - 2) t -= 0.14;
      if (j === (bh >> 1) && ((i + 2) % 6 === 0)) t += 0.3;                              // rivet heads
      if (j === (bh >> 1) + 1 && ((i + 1) % 6 === 0)) t -= 0.2;
      if (j === 3 && bh > 7) t -= 0.06;
      if (Math.abs(u) > 0.9) t -= 0.25;
      pc.set(x, y0 + j, rampAt(ramp, t, x, y0 + j), { n: [c.nx, j < 2 ? -0.7 : j >= bh - 2 ? 0.6 : 0], h: 0.95 });
    }
    for (let i = 0; i < cw; i++) { pc.tint(X + i, y0 + bh, 0.45); pc.tint(X + i, y0 + bh + 1, 0.65); pc.tint(X + i, y0 + bh + 2, 0.85); }
  }
  return pc;
}

// ------------------------------------------------------------------ B_pedestal: corbelled ledge + block base
// The ledge the columns stand on in ref2: wide slab, chamfered corbel, masonry body with carved panel.
export function genPedestal(o = {}) {
  const W = o.w || 96, H = o.h || 84, seed = o.seed || 11, rng = new RNG(seed), ramp = o.ramp || BPAL.stone;
  const pc = new PixelCanvas(W, H), cx = W / 2, cw = o.colW || 64;
  const tex = (x, y) => (fbm(x * 0.12, y * 0.12, 2, seed) - 0.5) * 0.18;
  // column foot rings (2 steps)
  box(pc, cx - cw / 2 - 2, 0, cw + 4, 5, ramp, 0.42, { seed, tex });
  box(pc, cx - cw / 2 - 5, 5, cw + 10, 5, ramp, 0.4, { seed: seed + 1, tex });
  // main slab
  box(pc, 0, 10, W, 8, ramp, 0.46, { seed: seed + 2, tex, hi: 0.3 });
  for (let x = 2; x < W - 2; x += 9) { pc.tint(x, 14, 0.6); pc.tint(x, 15, 0.6); }                    // slab joints
  // chamfered corbel
  for (let j = 0; j < 7; j++) { const g = j + 2; box(pc, g, 18 + j, W - 2 * g, 1, ramp, 0.3 - j * 0.025, { seed, bevel: 0 }); }
  for (let x = 4; x < W - 4; x++) { pc.tint(x, 18, 0.55); }
  // body: big blocks
  const bx0 = 9, bx1 = W - 9, by0 = 25;
  let row = 0;
  for (let y = by0; y < H; row++) {
    const rh = rng.int(9, 13), off = (row & 1) ? 11 : 0;
    for (let x = bx0 - off; x < bx1;) {
      const bw = rng.int(16, 26), xa = Math.max(bx0, x), xb = Math.min(bx1, x + bw);
      if (xb - xa > 2) box(pc, xa, y, xb - xa, Math.min(rh, H - y), ramp, 0.33 + rng.range(-0.05, 0.06), { seed: seed + x + y, tex, hi: 0.16, lo: 0.32, noise: 0.1 });
      x += bw;
    }
    y += rh;
  }
  // carved recessed panel with engraved linework
  if (o.panel !== false) {
    const px = cx - 18, py = by0 + 10, pw = 36, ph = Math.max(14, H - by0 - 22);
    for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) {
      const edge = i === 0 || j === 0 || i === pw - 1 || j === ph - 1;
      if (edge) pc.tint(px + i, py + j, i === pw - 1 || j === ph - 1 ? 1.35 : 0.45);
      else if (i === 3 || j === 3 || i === pw - 4 || j === ph - 4) pc.tint(px + i, py + j, 0.7);
      else pc.tint(px + i, py + j, 0.85);
    }
    // chevron engraving
    for (let i = 6; i < pw - 6; i++) { const yy = py + 6 + Math.abs(i - pw / 2) * 0.4; pc.tint(px + i, Math.round(yy), 0.55); pc.tint(px + i, Math.round(yy) + 1, 1.3); }
  }
  // grime at the bottom
  for (let y = H - 10; y < H; y++) for (let x = 0; x < W; x++) pc.tint(x, y, 1 - (y - H + 10) * 0.05);
  return pc;
}

// ------------------------------------------------------------------ B_gate: arched barred gate
// Returns {back, bars, ring} canvases sharing one origin. o: {w, h, seed}
export function genGate(o = {}) {
  const W = o.w || 104, H = o.h || 152, seed = o.seed || 21, ramp = o.ramp || BPAL.stone, iron = BPAL.iron;
  const ringT = o.ring || 11, inW = W - 2 * ringT - 6, r = inW / 2, cx = W / 2, top = ringT + 2;   // opening top
  const back = new PixelCanvas(W, H), bars = new PixelCanvas(W, H), ring = new PixelCanvas(W, H);
  const inOpen = (x, y) => { const dx = x + 0.5 - cx; if (Math.abs(dx) > r) return false; const yc = top + r; return y + 0.5 >= yc ? y < H : dx * dx + (y + 0.5 - yc) ** 2 <= r * r; };
  const R2 = r + ringT, R3 = R2 + 4;
  // back: dark recess with a faint inner lattice
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!inOpen(x, y)) continue;
    const v = (y - top) / (H - top);
    let t = 0.06 + v * 0.05 + (fbm(x * 0.1, y * 0.07, 2, seed) - 0.5) * 0.06;
    if ((x - Math.round(cx)) % 13 === 0 || (y % 17 === 0 && y > top + r)) t += 0.05;
    back.set(x, y, rampAt(ramp, t, x, y), { h: 0.05 });
  }
  // bars + art-deco linework (iron)
  const yA = top + r, yB = Math.round(yA + (H - yA) * 0.52);
  const put = (x, y, t, n) => { if (inOpen(x, y)) bars.set(x, y, rampAt(iron, t, x, y), { h: 0.8, n: n || [0, 0] }); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!inOpen(x, y)) continue;
    const lx = Math.round(x - cx + r);
    // vertical bars every 8px, 2px wide
    const bm = (lx + 2) % 8;
    if (bm === 0) put(x, y, 0.55, [-0.6, 0]); else if (bm === 1) put(x, y, 0.3, [0.5, 0]);
    // crossbars
    for (const cy of [yA, yB, H - 6]) { const d = y - cy; if (d === 0) put(x, y, 0.62, [0, -0.7]); else if (d === 1 || d === 2) put(x, y, 0.36 - d * 0.06); else if (d === 3) put(x, y, 0.18, [0, 0.7]); }
    // frame inside the arch
    const dx = x + 0.5 - cx, dr = Math.hypot(dx, Math.min(0, y + 0.5 - yA));
    if (dr > r - 3 && dr <= r - 1) put(x, y, dr > r - 2 ? 0.25 : 0.5);
  }
  // concentric arcs + radial spokes in the tympanum
  for (let a = 0; a <= 180; a += 0.5) {
    const ra = a * Math.PI / 180;
    for (const rr of [r * 0.42, r * 0.72]) { const x = Math.round(cx + Math.cos(ra) * rr), y = Math.round(yA - Math.sin(ra) * rr); put(x, y, 0.5); }
  }
  for (const a of [30, 60, 90, 120, 150]) { const ra = a * Math.PI / 180; for (let rr = r * 0.42; rr < r - 2; rr++) put(Math.round(cx + Math.cos(ra) * rr), Math.round(yA - Math.sin(ra) * rr), 0.42); }
  // diamond / chevron lattice in the middle panel, zigzag in the lower panel
  const diag = (x0, y0, x1, y1) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (let i = 0; i <= n; i++) put(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), 0.46); };
  const mh = yB - yA, cw = inW / 4;
  for (let k = 0; k < 4; k++) { const x0 = cx - r + k * cw; diag(x0, yA + mh / 2, x0 + cw / 2, yA + 4); diag(x0 + cw / 2, yA + 4, x0 + cw, yA + mh / 2); diag(x0, yA + mh / 2, x0 + cw / 2, yB - 4); diag(x0 + cw / 2, yB - 4, x0 + cw, yA + mh / 2); }
  diag(cx - r, yA + 3, cx, yB - 3); diag(cx + r, yA + 3, cx, yB - 3);
  const lh = H - 6 - yB;
  for (let k = 0; k < 6; k++) { const x0 = cx - r + k * inW / 6; diag(x0, yB + lh * 0.75, x0 + inW / 12, yB + lh * 0.25); diag(x0 + inW / 12, yB + lh * 0.25, x0 + inW / 6, yB + lh * 0.75); }
  bars.computeNormals(1);
  // ring: voussoirs + jambs + keystone + outer moulding
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - (top + r);
    const d = dy < 0 ? Math.hypot(dx, dy) : Math.abs(dx);
    if (d <= r || d > R3) continue;
    let t, n = [0, 0];
    if (d <= R2) {               // voussoir / jamb blocks
      const ring_d = d - r;
      let blk;
      if (dy < 0) blk = Math.floor((Math.atan2(-dy, dx) / Math.PI) * 13); else blk = 100 + Math.floor(y / 12);
      const edgeBlk = dy < 0 ? ((Math.atan2(-dy, dx) / Math.PI) * 13) % 1 < 0.06 : y % 12 === 0;
      t = 0.34 + hash2(blk, 1, seed) * 0.1 + (fbm(x * 0.15, y * 0.15, 2, seed) - 0.5) * 0.18;
      if (edgeBlk) t -= 0.25;
      if (ring_d < 1.5) t -= 0.3; else if (ring_d < 3) t -= 0.1;
      if (ring_d > ringT - 1.5) t += 0.18;
      if (Math.abs(ring_d - ringT * 0.5) < 0.6) t -= 0.12;              // engraved groove
      n = [dx / Math.max(1, d) * 0.4, dy < 0 ? dy / Math.max(1, d) * 0.4 : 0];
      // keystone
      if (dy < 0 && Math.abs(dx) < 6) { t = 0.45 + (fbm(x * 0.2, y * 0.2, 2, seed) - 0.5) * 0.15; if (Math.abs(dx) > 5) t -= 0.25; }
    } else {                     // outer moulding
      const q = d - R2; t = q < 1 ? 0.15 : q < 2.5 ? 0.42 : 0.24; n = [0, -0.3];
    }
    ring.set(x, y, rampAt(ramp, t, x, y), { h: 0.9, n });
  }
  // threshold step
  for (let j = 0; j < 4; j++) for (let x = 2; x < W - 2; x++) ring.set(x, H - 4 + j, rampAt(ramp, j === 0 ? 0.48 : 0.28 - j * 0.04, x, H - 4 + j), { h: 0.9, n: [0, j === 0 ? -0.8 : 0] });
  ring.computeNormals(1);
  ring.meta = { open: { x: Math.round(cx - r), y: top, w: Math.round(inW), h: H - top } };
  return { back, bars, ring, open: { x: Math.round(cx - r), y: top, w: Math.round(inW), h: H - top } };
}

// ------------------------------------------------------------------ B_walllamp: cyan rectangular lamp
export function genWallLamp(o = {}) {
  const kind = o.kind || 'tube', iron = BPAL.iron;
  if (kind === 'sconce') {
    const pc = new PixelCanvas(14, 6);
    box(pc, 0, 0, 14, 6, iron, 0.35, { bevel: 1, noise: 0.05 });
    for (let x = 2; x < 12; x++) for (let y = 2; y < 4; y++) { const c = (x > 3 && x < 10) ? CYAN.core : CYAN.mid; pc.set(x, y, c, { e: mulc(c, 0.9) }); }
    return pc;
  }
  const W = 14, H = o.h || 30, pc = new PixelCanvas(W, H);
  box(pc, 1, 0, W - 2, 4, iron, 0.45, { noise: 0.05 });               // top cap
  box(pc, 1, H - 4, W - 2, 4, iron, 0.38, { noise: 0.05 });           // bottom cap
  box(pc, 0, 4, 3, H - 8, iron, 0.42, { noise: 0.05 }); box(pc, W - 3, 4, 3, H - 8, iron, 0.3, { noise: 0.05 });
  pc.set(W / 2, H - 1, iron[3]); pc.set(W / 2 - 1, H - 1, iron[4]); pc.set(W / 2, 0, iron[6]);
  for (let y = 4; y < H - 4; y++) for (let x = 3; x < W - 3; x++) {
    const lx = x - 3;   // 0..7: two glowing tubes separated by a dark mullion
    let c;
    if (lx === 0 || lx === 7) c = CYAN.edge; else if (lx === 3 || lx === 4) c = (lx === 3 ? CYAN.deep : mulc(CYAN.deep, 0.8)); else if (lx === 1 || lx === 6) c = CYAN.mid; else c = CYAN.core;
    if (y === 4 || y === H - 5) c = mixc(c, CYAN.edge, 0.6);
    pc.set(x, y, c, { e: mulc(c, lx === 3 || lx === 4 ? 0.35 : lx === 0 || lx === 7 ? 0.7 : 0.95), h: 0.6 });
  }
  return pc;
}

// ------------------------------------------------------------------ ladder / grille
export function genLadder(o = {}) {
  const W = o.w || 16, H = o.h || 96, iron = BPAL.iron, pc = new PixelCanvas(W, H);
  for (let y = 0; y < H; y++) { for (const [x, t] of [[1, 0.5], [2, 0.3], [W - 3, 0.42], [W - 2, 0.25]]) pc.set(x, y, rampAt(iron, t + (hash2(x, y, 3) - 0.5) * 0.1, x, y), { n: [x < W / 2 ? -0.4 : 0.4, 0], h: 0.8 }); }
  for (let y = 3; y < H; y += 6) for (let x = 3; x < W - 3; x++) { pc.set(x, y, rampAt(iron, 0.52, x, y), { n: [0, -0.6], h: 0.8 }); pc.set(x, y + 1, rampAt(iron, 0.22, x, y), { n: [0, 0.6], h: 0.7 }); }
  return pc;
}
export function genGrille(o = {}) {
  const W = o.w || 54, H = o.h || 100, iron = BPAL.iron, seed = o.seed || 5, pc = new PixelCanvas(W, H);
  box(pc, 0, 0, 4, H, iron, 0.42, { seed }); box(pc, W - 4, 0, 4, H, iron, 0.3, { seed });
  box(pc, 0, 0, W, 4, iron, 0.45, { seed });
  for (let y = 6; y < H - 2; y++) {
    const m = (y - 6) % 6;
    for (let x = 4; x < W - 4; x++) {
      let t, n = [0, 0];
      if (m === 0) { t = 0.6; n = [0, -0.8]; } else if (m === 1) { t = 0.4; n = [0, -0.4]; } else if (m === 2) { t = 0.18; n = [0, 0.5]; } else { t = 0.03; }
      t += (fbm(x * 0.2, y * 0.1, 2, seed) - 0.5) * 0.1;
      pc.set(x, y, rampAt(iron, t, x, y), { n, h: m < 3 ? 0.8 : 0.1 });
    }
  }
  rivets(pc, 0, 2, W, 6, iron);
  return pc;
}

// ------------------------------------------------------------------ B_gargoyle_machine
// Mechanical gargoyle jutting from a wall (faces right; flipX for the other side).
export function genGargoyleMachine(o = {}) {
  // designed on a 110x100 grid, scaled to w
  const W = o.w || 110, k = W / 110, H = Math.round(100 * k), seed = o.seed || 31, iron = o.ramp || BPAL.dark, rng = new RNG(seed);
  const pc = new PixelCanvas(W, H);
  const P = (pts) => pts.map(([x, y]) => [x * k, y * k]);
  const tex = (x, y) => (hash2(x >> 1, y >> 1, seed) < 0.07 ? -0.1 : 0) + (fbm(x * 0.15, y * 0.15, 2, seed) - 0.5) * 0.1;
  // wall mount: tall riveted plate stack
  slab(pc, P([[0, 0], [22, 0], [22, 100], [0, 100]]), iron, 0.26, { seed, tex });
  for (let y = 6; y < 100; y += 12) rivets(pc, 1, Math.round(y * k), Math.round(21 * k), 4, iron);
  slab(pc, P([[18, 8], [52, 8], [56, 14], [56, 52], [18, 52]]), iron, 0.34, { seed: seed + 1, tex });      // housing
  slab(pc, P([[22, 14], [50, 14], [50, 26], [22, 26]]), iron, 0.2, { seed: seed + 2, hi: 0.05 });          // vent
  for (let y = Math.round(15 * k); y < 26 * k; y += 2) for (let x = Math.round(23 * k); x < 49 * k; x++) pc.tint(x, y, 0.45);
  slab(pc, P([[22, 30], [52, 30], [52, 48], [22, 48]]), iron, 0.3, { seed: seed + 3, hi: 0.12 });
  rivets(pc, Math.round(22 * k), Math.round(32 * k), Math.round(30 * k), 5, iron); rivets(pc, Math.round(22 * k), Math.round(46 * k), Math.round(30 * k), 5, iron);
  // gear
  const gx = 30 * k, gy = 66 * k, gr = 13 * k;
  for (let y = Math.floor(gy - gr - 3); y <= gy + gr + 3; y++) for (let x = Math.floor(gx - gr - 3); x <= gx + gr + 3; x++) {
    const d = Math.hypot(x + 0.5 - gx, y + 0.5 - gy), a = Math.atan2(y - gy, x - gx);
    const tooth = Math.cos(a * 11) > 0.3 ? 2.5 : 0;
    if (d > gr + tooth) continue;
    let t = 0.3 + lambert((x - gx) / gr, (y - gy) / gr, 0.6, L_KEY) * 0.3;
    if (d > gr - 1 && !tooth) t -= 0.15; if (d < 5) t = d < 2.5 ? 0.08 : 0.5; if (Math.abs(d - gr * 0.62) < 0.7) t -= 0.18;
    pc.set(x, y, rampAt(iron, t, x, y), { h: 0.8 });
  }
  // neck beam + piston
  slab(pc, P([[44, 36], [56, 30], [80, 50], [70, 58]]), iron, 0.38, { seed, tex });
  slab(pc, P([[20, 86], [24, 80], [66, 64], [64, 72]]), iron, 0.28, { seed: seed + 4, tex });
  slab(pc, P([[40, 76], [42, 72], [66, 64], [66, 68]]), iron, 0.55, { seed, bevel: 0 });
  // head: horned, plated skull with a jutting jaw
  const head = [[62, 38], [80, 32], [96, 38], [106, 50], [104, 56], [94, 55], [86, 60], [72, 60], [62, 52]];
  slab(pc, P(head), iron, 0.42, { seed: seed + 5, tex, hi: 0.3 });
  slab(pc, P([[66, 36], [84, 30], [92, 34], [76, 40]]), iron, 0.56, { seed });            // brow plate
  slab(pc, P([[70, 32], [70, 22], [90, 22], [92, 34]]), iron, 0.36, { seed });            // armoured cowl plate
  rivets(pc, Math.round(72 * k), Math.round(25 * k), Math.round(18 * k), 4, iron);
  slab(pc, P([[70, 60], [94, 56], [102, 62], [92, 70], [76, 68]]), iron, 0.3, { seed: seed + 6, tex });   // jaw
  for (let x = Math.round(74 * k); x < 98 * k; x += 3) { pc.set(x, Math.round(59 * k), iron[9]); pc.set(x, Math.round(60 * k), iron[7]); pc.set(x + 1, Math.round(63 * k), iron[8]); }
  const ex = Math.round(86 * k), ey = Math.round(44 * k);
  for (let x = ex - 3; x < ex + 4; x++) pc.tint(x, ey - 2, 0.4);
  pc.set(ex, ey, CYAN.mid, { e: mulc(CYAN.mid, 0.8) }); pc.set(ex + 1, ey, CYAN.core, { e: mulc(CYAN.core, 0.9) }); pc.set(ex, ey + 1, CYAN.edge, { e: mulc(CYAN.edge, 0.5) });
  // pipes out of the top, hanging hook cable
  pipe(pc, Math.round(26 * k), 0, Math.round(10 * k), 5, { ramp: iron.slice(2, 11), flange: 5, light: L_KEY });
  pipe(pc, Math.round(38 * k), 0, Math.round(10 * k), 4, { ramp: iron.slice(2, 11), flange: 4, light: L_KEY });
  const hx = Math.round(90 * k);
  for (let y = Math.round(68 * k); y < H - 4; y++) pc.set(hx, y, (y & 3) ? iron[4] : iron[7]);
  for (const [dx, dy] of [[-1, 0], [-2, 1], [-2, 2], [-1, 3], [0, 3], [1, 2]]) pc.set(hx + dx, H - 5 + dy, iron[6]);
  for (let n = 0; n < 120 * k * k; n++) { const x = rng.int(0, W - 1), y = rng.int(0, H - 1); pc.tint(x, y, 0.72); }
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ B_relic: carved stone relic / dormant golem
export function genRelic(o = {}) {
  const W = o.w || 92, H = o.h || 66, seed = o.seed || 41, rng = new RNG(seed), ramp = BPAL.stone;
  const pc = new PixelCanvas(W, H), L = normalize3([-0.6, -0.6, 0.55]);
  const rk = (x, y, rx, ry, s, slabK = 1.6) => rock(pc, x, y, rx, ry, { ramp: ramp.slice(2, 13), seed: seed + s, slab: slabK, light: L, flatBottom: false });
  if (o.golem) {
    rk(W * 0.2, H - 9, 11, 9, 1); rk(W * 0.8, H - 9, 11, 9, 2);       // fists
    rk(W * 0.5, H * 0.62, 26, 20, 3);                                  // torso
    rk(W * 0.24, H * 0.42, 14, 13, 4); rk(W * 0.76, H * 0.42, 14, 13, 5);   // shoulders
    rk(W * 0.2, H * 0.68, 9, 13, 6); rk(W * 0.8, H * 0.68, 9, 13, 7);  // arms
    rk(W * 0.5, H * 0.26, 11, 12, 8, 1.2);                              // head
    const ey = Math.round(H * 0.24);
    for (const ex of [Math.round(W * 0.5) - 4, Math.round(W * 0.5) + 3]) { pc.set(ex, ey, CYAN.core, { e: mulc(CYAN.core, 1.4) }); pc.set(ex + 1, ey, CYAN.mid, { e: mulc(CYAN.mid, 1.0) }); }
  } else {
    // stone machine relic: stepped plinth, upright carved wheel flanked by blocky housings, rubble
    const tex = (x, y) => (fbm(x * 0.14, y * 0.14, 2, seed) - 0.5) * 0.16 + (hash2(x, y, seed) < 0.05 ? -0.1 : 0);
    box(pc, 2, H - 10, W - 4, 10, ramp, 0.36, { seed, tex, hi: 0.3 });
    box(pc, 8, H - 16, W - 16, 6, ramp, 0.4, { seed: seed + 1, tex, hi: 0.3 });
    for (let x = 12; x < W - 10; x += 13) { pc.tint(x, H - 7, 0.5); pc.tint(x, H - 6, 0.5); pc.tint(x, H - 5, 0.5); }
    // housings
    slab(pc, [[10, H - 16], [10, H - 38], [16, H - 44], [30, H - 44], [30, H - 16]], ramp, 0.34, { seed: seed + 2, tex });
    slab(pc, [[W - 30, H - 16], [W - 30, H - 40], [W - 14, H - 40], [W - 8, H - 34], [W - 8, H - 16]], ramp, 0.3, { seed: seed + 3, tex });
    for (const [x0, x1, y0] of [[12, 28, H - 40], [W - 28, W - 10, H - 36]]) for (let y = y0 + 4; y < H - 18; y += 6) for (let x = x0 + 2; x < x1 - 1; x++) { pc.tint(x, y, 0.55); pc.tint(x, y + 1, 1.2); }
    // upright wheel
    const wx = W / 2, wy = H - 34, wr = 20;
    for (let y = Math.floor(wy - wr); y <= wy + wr; y++) for (let x = Math.floor(wx - wr); x <= wx + wr; x++) {
      const dd = Math.hypot(x + 0.5 - wx, y + 0.5 - wy); if (dd > wr || y > H - 15) continue;
      let t = 0.3 + lambert((x - wx) / wr, (y - wy) / wr, 0.55, normalize3([-0.6, -0.6, 0.55])) * 0.3 + tex(x, y);
      if (dd > wr - 1.5) t -= 0.2; else if (dd > wr - 3) t += 0.12;
      if (Math.abs(dd - 13) < 0.7) t -= 0.18; if (Math.abs(dd - 12) < 0.7) t += 0.1;
      const a = Math.atan2(y - wy, x - wx); if (dd > 13 && dd < wr - 3 && Math.abs(((a / (Math.PI / 6)) % 1 + 1) % 1 - 0.5) < 0.06) t -= 0.2;
      pc.set(x, y, rampAt(ramp, t, x, y), { h: 0.85, n: [(x - wx) / wr * 0.5, (y - wy) / wr * 0.5] });
    }
    // capstones / rubble
    rk(18, H - 46, 8, 5, 1); rk(W - 22, H - 42, 7, 5, 2); rk(W - 6, H - 12, 6, 5, 4); rk(6, H - 12, 5, 4, 5);
  }
  // carved rings around the core + engraved runes
  const cx = Math.round(W * 0.5), cy = Math.round(o.golem ? H * 0.6 : H - 34);
  for (let a = 0; a < Math.PI * 2; a += 0.02) for (const rr of [6]) { const x = Math.round(cx + Math.cos(a) * rr), y = Math.round(cy + Math.sin(a) * rr * 0.9); if (pc.alpha(x, y)) { pc.tint(x, y, 0.55); pc.tint(x + 1, y + 1, 1.15); } }
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; for (let rr = 10; rr < 15; rr++) { const x = Math.round(cx + Math.cos(a) * rr), y = Math.round(cy + Math.sin(a) * rr * 0.9); pc.tint(x, y, 0.5); } }
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    const d = Math.hypot(i, j); if (d > 1.5) continue;
    const c = d < 0.5 ? CYAN.core : d < 1.2 ? CYAN.mid : CYAN.edge;
    pc.set(cx + i, cy + j, c, { e: mulc(c, d < 1.2 ? 1.0 : 0.5), h: 0.9 });
  }
  // moss/verdigris highlights on top facets
  for (let k = 0; k < 140; k++) { const x = rng.int(0, W - 1), y = rng.int(0, H - 1); if (pc.alpha(x, y) && !pc.alpha(x, y - 2)) pc.set(x, y, hex('#4c9a7c'), { h: 0.9 }); }
  pc.outline(null, 0.35);
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ candle
export function genCandle() {
  const pc = new PixelCanvas(7, 11);
  const wax = [hex('#3a2a1e'), hex('#6a4a34'), hex('#8a6448')];
  for (let x = 0; x < 7; x++) pc.set(x, 10, wax[x === 0 || x === 6 ? 0 : 1], { h: 0.4 });
  for (let y = 6; y < 10; y++) { pc.set(2, y, wax[2]); pc.set(3, y, wax[1]); pc.set(4, y, wax[0]); }
  pc.set(3, 5, hex('#2a1a10'));
  pc.set(3, 4, WARM.core, { e: mulc(WARM.core, 1.6) }); pc.set(3, 3, WARM.mid, { e: mulc(WARM.mid, 1.6) });
  pc.set(3, 2, WARM.mid, { e: mulc(WARM.mid, 1.2) }); pc.set(2, 4, WARM.edge, { e: mulc(WARM.edge, 1.0) }); pc.set(4, 4, WARM.edge, { e: mulc(WARM.edge, 1.0) });
  pc.set(3, 1, WARM.edge, { e: mulc(WARM.edge, 0.8) });
  return pc;
}

// ------------------------------------------------------------------ pipes / organ pipes
export function genPipes(o = {}) {
  const W = o.w || 30, H = o.h || 120, seed = o.seed || 51, rng = new RNG(seed), pc = new PixelCanvas(W, H);
  const n = o.count || 3; let x = 1;
  for (let i = 0; i < n && x < W - 3; i++) { const t = rng.int(4, 7); pipe(pc, x, 0, H, t, { ramp: (o.dark ? BPAL.dark : BPAL.iron).slice(1, 10), flange: rng.int(18, 32), light: L_KEY }); x += t + rng.int(2, 4); }
  if (o.valve !== false && W > 14) {          // valve wheel
    const vx = Math.round(W / 2), vy = Math.round(H * 0.4);
    for (let a = 0; a < Math.PI * 2; a += 0.05) { pc.set(Math.round(vx + Math.cos(a) * 5), Math.round(vy + Math.sin(a) * 5), BPAL.iron[a < 3 ? 7 : 4], { h: 1 }); }
    for (let k = -5; k <= 5; k++) { pc.set(vx + k, vy, BPAL.iron[5], { h: 1 }); pc.set(vx, vy + k, BPAL.iron[5], { h: 1 }); }
  }
  return pc;
}
export function genOrganPipes(o = {}) {
  const n = o.n || 9, pw = o.pw || 10, gap = 2, W = n * (pw + gap) + 4, H = o.h || 150, seed = o.seed || 61;
  const pc = new PixelCanvas(W, H), metal = makeRamp(['#030806', '#0a1a14', '#163024', '#244a3a', '#36685a', '#4e8a78', '#76b4a0', '#a8dcc8'], 12);
  for (let k = 0; k < n; k++) {
    const mid = (n - 1) / 2, f = 1 - Math.abs(k - mid) / (mid + 1);
    const ph = Math.round(H * (0.45 + 0.55 * f * f) * (0.92 + hash2(k, 1, seed) * 0.08)), x0 = 2 + k * (pw + gap), y0 = H - ph;
    const mouthY = H - Math.round(ph * 0.22);
    for (let y = y0; y < H; y++) for (let i = 0; i < pw; i++) {
      const u = (i + 0.5) / pw * 2 - 1, c = cyl(u);
      let t = 0.18 + Math.pow(c.b, 1.4) * 0.7 + (fbm((x0 + i) * 0.2, y * 0.05, 2, seed) - 0.5) * 0.12;
      if ((y - y0) % 24 === 0) t += 0.25; if ((y - y0) % 24 === 1) t -= 0.25;   // bands
      if (y - y0 < 3) t += y === y0 ? 0.3 : 0.1;                               // lip
      // conical foot
      const footY = H - 14; if (y > footY) { const s = (y - footY) / 14 * (pw * 0.3); if (Math.abs(i + 0.5 - pw / 2) > pw / 2 - s) continue; }
      // mouth (dark slit with an emissive throat)
      const my = y - mouthY, mw = pw * 0.6;
      if (my >= 0 && my < 7 && Math.abs(i + 0.5 - pw / 2) < mw / 2) {
        if (my === 0) t += 0.35; else {
          const c2 = o.lit ? mixc(CYAN.edge, CYAN.mid, (7 - my) / 7) : hex('#020604');
          pc.set(x0 + i, y, c2, o.lit ? { e: mulc(c2, 1.1), h: 0.2 } : { h: 0.1 }); continue;
        }
      }
      if (my === 7 && Math.abs(i + 0.5 - pw / 2) < mw / 2 + 1) t -= 0.3;
      pc.set(x0 + i, y, rampAt(metal, t, x0 + i, y), { n: [c.nx, 0], h: 0.8 });
    }
  }
  return pc;
}

// ------------------------------------------------------------------ B_machinetower: edge machinery stacks
export function genMachineTower(o = {}) {
  const W = o.w || 56, H = o.h || 260, seed = o.seed || 71, rng = new RNG(seed), iron = o.ramp || BPAL.dark, pc = new PixelCanvas(W, H);
  const side = o.side === 'R' ? -1 : 1;     // lit edge faces the room centre
  const tex = (x, y) => (fbm(x * 0.2, y * 0.2, 2, seed) - 0.5) * 0.1;
  let y = 0;
  while (y < H) {
    const kind = rng.pick(['panel', 'panel', 'grille', 'ledge', 'pipes', 'gauge']), sh = kind === 'ledge' ? rng.int(6, 9) : rng.int(18, 42);
    const inset = kind === 'ledge' ? 0 : rng.int(3, 8), x0 = inset, w = W - inset * 2;
    if (kind === 'ledge') { box(pc, 0, y, W, sh, iron, 0.55, { seed: seed + y, tex, hi: 0.3 }); rivets(pc, 0, y + 3, W, 5, iron); }
    else {
      box(pc, x0, y, w, sh, iron, 0.36, { seed: seed + y, tex });
      if (kind === 'panel') { box(pc, x0 + 3, y + 3, w - 6, sh - 6, iron, 0.28, { seed: seed + y + 1, hi: 0.1, lo: -0.1 }); rivets(pc, x0 + 1, y + 1, w - 2, 5, iron); rivets(pc, x0 + 1, y + sh - 2, w - 2, 5, iron); }
      if (kind === 'grille') for (let j = 3; j < sh - 2; j += 3) for (let i = 3; i < w - 3; i++) { pc.tint(x0 + i, y + j, 0.35); pc.tint(x0 + i, y + j + 1, 1.3); }
      if (kind === 'pipes') { pipe(pc, x0 + 4, y, sh, 4, { ramp: iron.slice(1), flange: 10 }); pipe(pc, x0 + 11, y, sh, 3, { ramp: iron.slice(1), flange: 8 }); }
      if (kind === 'gauge') { const gx = x0 + w / 2, gy = y + sh / 2; for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) { const d = Math.hypot(i, j); if (d > 6) continue; pc.set(gx + i, gy + j, rampAt(iron, d > 5 ? 0.7 : d < 1 ? 0.8 : 0.15, gx + i, gy + j), { h: 0.9 }); } pc.set(gx + 2, gy - 3, CYAN.mid, { e: mulc(CYAN.mid, 0.7) }); }
      if (rng.chance(0.4)) { const lx = side > 0 ? x0 + w - 4 : x0 + 2; pc.set(lx, y + 4, CYAN.mid, { e: mulc(CYAN.mid, 1.1) }); }
    }
    y += sh;
  }
  // inner rim light edge
  for (let yy = 0; yy < H; yy++) { const x = side > 0 ? W - 1 : 0; for (let k = 0; k < W; k++) { const xx = side > 0 ? x - k : x + k; if (pc.alpha(xx, yy)) { pc.tint(xx, yy, 1.6); break; } } }
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ B_backwall: vault wall behind the columns
// o: {w, h, seed, windows:[[x, w, top, bottom]], pilasters:[[x, w]], cables:[[x0,y0,x1,y1,sag]], friezes:[y]}
export function genBackwall(o = {}) {
  const W = o.w || 480, H = o.h || 240, seed = o.seed || 81, rng = new RNG(seed), ramp = o.ramp || BPAL.wall;
  const pc = new PixelCanvas(W, H);
  const wins = o.windows || [];
  const inWin = (x, y) => wins.some(([wx, ww, t, b]) => { const r = ww / 2, cx = wx + r; if (x < wx || x >= wx + ww || y >= b) return false; return y >= t + r || Math.hypot(x + 0.5 - cx, y + 0.5 - (t + r)) <= r; });
  // coursed big blocks
  const courseH = 12;
  for (let y = 0; y < H; y++) {
    const row = Math.floor(y / courseH), ry = y % courseH;
    for (let x = 0; x < W; x++) {
      if (inWin(x, y)) continue;
      const off = hash2(row, 0, seed) * 40, bw = 22 + Math.floor(hash2(row, 1, seed) * 14);
      const bi = Math.floor((x + off) / bw), bx = (x + off) - bi * bw;
      let t = 0.27 + hash2(bi, row, seed) * 0.1 + (fbm(x * 0.07, y * 0.07, 3, seed) - 0.5) * 0.2;
      if (ry === 0 || bx === 0) t -= 0.22; else if (ry === 1 || bx === 1) t += 0.08; else if (ry === courseH - 1) t -= 0.08;
      if (hash2(bi, row, seed + 3) < 0.18 && ry > 2 && ry < courseH - 2 && bx > 3 && bx < bw - 3) { if (ry === 3 || bx === 4) t -= 0.12; if (ry === courseH - 3 || bx === bw - 4) t += 0.08; }  // carved inset
      t -= Math.max(0, valueNoise(x * 0.5, y * 0.012, seed + 2) - 0.7) * 0.5;
      pc.set(x, y, rampAt(ramp, t, x, y), { h: 0.4, n: [0, ry === 1 ? -0.4 : 0] });
    }
  }
  // frieze bands (engraved dentils + art-deco chevrons)
  for (const fy of o.friezes || []) for (let x = 0; x < W; x++) for (let j = 0; j < 9; j++) {
    const y = fy + j; if (inWin(x, y)) continue;
    let t = 0.4 + (fbm(x * 0.1, y, 2, seed) - 0.5) * 0.15;
    if (j === 0) t += 0.25; if (j === 8) t -= 0.35; if (j === 1) t += 0.05;
    if (j >= 3 && j <= 6) { const m = x % 8; if (Math.abs(m - 4) === j - 3) t -= 0.2; if (Math.abs(m - 4) === j - 2) t += 0.08; }
    pc.set(x, y, rampAt(ramp, t, x, y), { h: 0.8, n: [0, j === 0 ? -0.8 : j === 8 ? 0.7 : 0] });
  }
  // engaged pilasters (fluted)
  for (const [px, pw] of o.pilasters || []) for (let y = 0; y < H; y++) for (let i = 0; i < pw; i++) {
    const x = px + i; if (inWin(x, y)) continue;
    const u = (i + 0.5) / pw * 2 - 1, c = cyl(u);
    let t = 0.3 + c.b * 0.35 + (fbm(x * 0.1, y * 0.05, 2, seed) - 0.5) * 0.15;
    if (i % 4 === 0) t -= 0.18; if (i % 4 === 1) t += 0.06;
    if (y % 48 < 4) t += y % 48 === 0 ? 0.25 : y % 48 === 3 ? -0.3 : 0.05;
    pc.set(x, y, rampAt(ramp, t, x, y), { h: 0.7, n: [c.nx * 0.7, 0] });
  }
  // window frames (lit jamb edges, sill)
  for (const [wx, ww, t0, b] of wins) {
    for (let y = t0 - 3; y < b + 4; y++) for (let x = wx - 3; x < wx + ww + 3; x++) {
      if (inWin(x, y) || !pc.alpha(x, y)) continue;
      let near = false; for (let k = 1; k <= 3 && !near; k++) near = inWin(x + k, y) || inWin(x - k, y) || inWin(x, y + k) || inWin(x, y - k);
      if (near) { const left = inWin(x + 1, y) || inWin(x + 2, y); pc.set(x, y, rampAt(ramp, left ? 0.6 : 0.22, x, y), { h: 0.9, n: [left ? 0.6 : -0.3, 0] }); }
    }
    for (let x = wx - 4; x < wx + ww + 4; x++) for (let j = 0; j < 4; j++) pc.set(x, b + j, rampAt(ramp, j === 0 ? 0.65 : 0.3 - j * 0.05, x, b + j), { h: 0.9, n: [0, j === 0 ? -0.8 : 0.3] });
  }
  for (const [x0, y0, x1, y1, sag] of o.cables || []) { cable(pc, x0, y0, x1, y1, sag, ramp[1], ramp[6], 2); }
  for (let k = 0; k < W * H / 900; k++) crack(pc, rng.int(0, W - 1), rng.int(0, H - 1), rng.int(4, 12), rng, 0.6);
  return pc;
}

// ------------------------------------------------------------------ far hall layers (unlit, pre-shaded)
// B_hall: receding colonnade with tall lit window slats (ref2 top: pale green vertical slits).
export function genHall(o = {}) {
  const W = o.w || 240, H = o.h || 260, seed = o.seed || 91, ramp = o.ramp || BPAL.far, pc = new PixelCanvas(W, H);
  const bay = o.bay || 60, colW = o.colW || 22;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const bx = x % bay, bi = Math.floor(x / bay);
    let t;
    if (bx < colW) {                     // column
      const u = (bx + 0.5) / colW * 2 - 1, c = cyl(u);
      t = 0.22 + c.b * 0.38; if (bx % 5 === 0) t -= 0.08;
      if (y % 70 < 5) t += y % 70 === 0 ? 0.2 : y % 70 === 4 ? -0.2 : 0.05;
    } else {                             // bay: tall slit windows with bright slats
      const lx = bx - colW, bw = bay - colW, wy0 = 20 + (bi % 2) * 12;
      const inW = lx > 4 && lx < bw - 4 && y > wy0 && y < H * (o.winBottom ?? 0.62);
      if (inW) {
        const slat = (lx - 5) % 4;
        const v = 1 - (y - wy0) / (H * 0.62 - wy0);
        t = slat === 0 ? 0.25 : 0.55 + v * 0.38;
        if ((y - wy0) % 30 < 2) t = 0.2;
      } else t = 0.12 + (fbm(x * 0.05, y * 0.05, 2, seed) - 0.5) * 0.08 + ((y % 10) === 0 ? -0.04 : 0);
    }
    pc.set(x, y, rampAt(ramp, t, x, y));
  }
  return pc;
}
// B_vault: vaulted ribbed arches across the top of a layer.
export function genVault(o = {}) {
  const W = o.w || 240, H = o.h || 90, seed = o.seed || 95, ramp = o.ramp || BPAL.far, pc = new PixelCanvas(W, H), span = o.span || 120;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const lx = x % span - span / 2, r = span / 2, d = Math.hypot(lx, (y - H) * (span / 2) / (H - 8));
    if (d < r - 6) continue;
    let t = 0.16 + (fbm(x * 0.06, y * 0.06, 2, seed) - 0.5) * 0.1;
    if (d < r) t = 0.3 + (d < r - 4 ? 0.1 : -0.05);
    if (Math.abs(lx) > r - 5 && y > H - 30) t = 0.25;
    pc.set(x, y, rampAt(ramp, t, x, y));
  }
  return pc;
}
// B_machinesil: dark machinery silhouette band (gears, gantries, pipes) for mid layers.
export function genMachineSil(o = {}) {
  const W = o.w || 200, H = o.h || 160, seed = o.seed || 99, rng = new RNG(seed), ramp = o.ramp || BPAL.dark, pc = new PixelCanvas(W, H);
  for (let k = 0; k < 5; k++) { const x = rng.int(0, W - 20), w = rng.int(10, 26), h = rng.int(H * 0.4, H); box(pc, x, H - h, w, h, ramp, 0.35, { seed: seed + k, hi: 0.2 }); }
  for (let k = 0; k < 3; k++) { const gx = rng.int(20, W - 20), gy = rng.int(20, H - 40), gr = rng.int(8, 18); for (let y = -gr - 2; y <= gr + 2; y++) for (let x = -gr - 2; x <= gr + 2; x++) { const d = Math.hypot(x, y), a = Math.atan2(y, x); if (d > gr + (Math.cos(a * 12) > 0.2 ? 2 : 0) || (d < gr * 0.6 && d > 3)) continue; pc.set(gx + x, gy + y, rampAt(ramp, 0.3 + (y < 0 ? 0.1 : 0), gx + x, gy + y)); } }
  for (let k = 0; k < 4; k++) pipe(pc, rng.int(0, W - 4), 0, H, rng.int(3, 5), { ramp: ramp.slice(1), flange: 20 });
  const gy = rng.int(10, H / 2); for (let x = 0; x < W; x++) { pc.set(x, gy, ramp[4]); pc.set(x, gy + 1, ramp[2]); if (x % 8 < 2) for (let j = 2; j < 7; j++) pc.set(x + (j - 2), gy + j, ramp[2]); pc.set(x, gy + 7, ramp[3]); }
  return pc;
}

// ------------------------------------------------------------------ registrations
const key = (n, d, ks) => `${n}:` + ks.map((k) => d[k] ?? '').join(':');

registerProp('B_column', (d) => ({ sprite: cached(key('B_column', d, ['w', 'h', 'seed', 'bandH', 'panels']) + (d.bands || []).join(','), () => genVaultColumn(d)), z: d.z ?? -20 }));
registerProp('B_pedestal', (d) => ({ sprite: cached(key('B_pedestal', d, ['w', 'h', 'seed', 'colW', 'panel']), () => { const pc = genPedestal(d); pc.computeNormals(1); return pc; }), z: d.z ?? -19 }));
registerProp('B_backwall', (d) => ({ sprite: cached(key('B_backwall', d, ['w', 'h', 'seed']) + JSON.stringify([d.windows, d.pilasters, d.friezes]), () => { const pc = genBackwall(d); pc.computeNormals(0.8); return pc; }), z: d.z ?? -40, anchor: d.anchor || 'tl' }));
registerProp('B_hall', (d) => ({ sprite: cached(key('B_hall', d, ['w', 'h', 'seed', 'bay', 'colW']), () => genHall(d)) }));
registerProp('B_vault', (d) => ({ sprite: cached(key('B_vault', d, ['w', 'h', 'seed', 'span']), () => genVault(d)) }));
registerProp('B_machinesil', (d) => ({ sprite: cached(key('B_machinesil', d, ['w', 'h', 'seed']), () => genMachineSil(d)) }));
registerProp('B_machinetower', (d) => ({ sprite: cached(key('B_machinetower', d, ['w', 'h', 'seed', 'side']), () => genMachineTower(d)), z: d.z ?? -12 }));
registerProp('B_ladder', (d) => ({ sprite: cached(key('B_ladder', d, ['w', 'h']), () => { const pc = genLadder(d); return pc; }), z: d.z ?? -6 }));
registerProp('B_grille', (d) => ({ sprite: cached(key('B_grille', d, ['w', 'h', 'seed']), () => genGrille(d)), z: d.z ?? -15 }));
registerProp('B_pipes', (d) => ({ sprite: cached(key('B_pipes', d, ['w', 'h', 'seed', 'count', 'valve']), () => genPipes(d)), z: d.z ?? -11 }));
registerProp('B_organ_pipes', (d) => ({ sprite: cached(key('B_organ', d, ['n', 'pw', 'h', 'seed', 'lit']), () => genOrganPipes(d)), z: d.z ?? -18,
  lights: d.lit ? [{ x: d.x, y: d.y - (d.h || 150) * 0.2, color: '#62fefa', radius: 140, intensity: 0.9, z: 20, halo: 0.5, shadow: false }] : [] }));
registerProp('B_gargoyle_machine', (d) => ({ sprite: cached(key('B_garg', d, ['w', 'seed']), () => genGargoyleMachine(d)), z: d.z ?? -10, anchor: d.anchor || 'tc' }));
registerProp('B_relic', (d) => {
  const sprite = cached(key('B_relic', d, ['w', 'h', 'seed', 'golem']), () => genRelic(d));
  const cy = d.golem ? d.y - sprite.h * 0.4 : d.y - 34;
  return { sprite, z: d.z ?? -8, lights: [{ x: d.x, y: cy, color: '#62fefa', radius: d.radius || 40, intensity: d.intensity ?? 0.7, z: 10, halo: 0.25, shadow: false, flicker: 0.15, flickerHz: 1.3 }] };
});
registerProp('B_candle', (d) => ({ sprite: cached('B_candle', genCandle), z: d.z ?? 4,
  lights: [{ x: d.x, y: d.y - 7, color: '#ff9c56', radius: d.radius || 56, intensity: d.intensity ?? 1.4, z: 6, halo: 0.8, flicker: 0.35, flickerHz: 9, k: 10 }] }));
registerProp('B_walllamp', (d) => {
  const kind = d.kind || 'tube';
  const sprite = cached(key('B_lamp2', d, ['kind', 'h']), () => genWallLamp(d));
  const big = kind === 'tube';
  return { sprite, z: d.z ?? -5, emissive: d.emissive ?? 1,
    lights: d.light === false ? [] : [
      { x: d.x, y: d.y - sprite.h / 2, color: d.color || '#5ef0e8', radius: d.radius || (big ? 130 : 64), intensity: d.intensity ?? (big ? 1.5 : 0.9), z: big ? 14 : 8, halo: 0, k: 8, flicker: 0.04, flickerHz: 3 },
      // tight in-scatter glow around the fixture (ref2: soft elliptical halo hugging the lamp)
      { x: d.x, y: d.y - sprite.h / 2, color: d.color || '#5ef0e8', radius: big ? 46 : 22, intensity: 1, z: 30, halo: d.halo ?? (big ? 1.1 : 0.8), shadow: false, k: 8 },
    ] };
});
// Gate: def {x (centre), y (bottom), w, h, open:0..1, z}. Exposes setOpen(v) for game code; animates toward target.
registerProp('B_gate', (d) => {
  const k = key('B_gate', d, ['w', 'h', 'seed']);
  let g = null;
  const get = () => g || (g = genGate(d));
  const back = cached(k + ':back', () => get().back), bars = cached(k + ':bars', () => get().bars), ring = cached(k + ':ring', () => get().ring);
  const op = ring.open;
  const x = d.x - Math.floor(ring.w / 2), y = d.y - ring.h, z = d.z ?? -16;
  const st = { open: d.open || 0, target: d.open || 0 };
  return {
    gate: st, x, y,
    setOpen(v) { st.target = v; },
    update(dt) { st.open += clamp(st.target - st.open, -dt * 0.6, dt * 0.6); },
    draw(r) {
      r.sprite(back, x, y, { z, occluder: false });
      const lift = Math.round(st.open * (op.h - 6));
      if (lift < op.h) r.sprite(bars, x, y + op.y, { z: z + 0.1, sy: op.y + lift, sh: ring.h - op.y - lift, h: ring.h - op.y - lift, occluder: false });
      r.sprite(ring, x, y, { z: z + 0.2, occluder: false });
    },
  };
});
