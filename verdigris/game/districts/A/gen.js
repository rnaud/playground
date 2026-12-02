// game/districts/A/gen.js — generic procedural painters shared by the Causeway (A) and Drowned Works (E)
// prop generators: round bodies seen from below (drums, moldings, fluted shafts), faceted rock piles,
// oriented chain links, weathering passes.
import { PixelCanvas, RNG, rampAt, clamp, lerp, fbm, hash2, valueNoise, mixc, mulc, hex, rock, normalize3 } from '../../../engine/pixel.js';
import { cylShade, arcOff } from './palette.js';

// Paint one round "drum" (a horizontal slice of a body of revolution).
// o: {cx, y, h, w0, w1, L, ramp, amb, gain, arc (px of edge drop at full width), mod(c), ny(j,h), ease}
// mod(c) may change c.t (shade), c.nx/c.ny, c.e (emissive colour), c.col (override colour) or set c.skip.
export function drum(pc, o) {
  const { cx, y, h, L, ramp } = o;
  const amb = o.amb ?? 0.1, gain = o.gain ?? 0.85, seed = o.seed || 1;
  for (let j = 0; j < h; j++) {
    const f = h > 1 ? j / (h - 1) : 0, ef = o.ease ? o.ease(f) : f;
    const w = lerp(o.w0, o.w1 ?? o.w0, ef), hw = w / 2;
    if (hw < 0.5) continue;
    for (let x = Math.floor(cx - hw); x < Math.ceil(cx + hw); x++) {
      const u = (x + 0.5 - cx) / hw;
      if (u < -1 || u > 1) continue;
      const s = cylShade(u, L, 0);
      const ang = Math.asin(clamp(u, -0.999, 0.999)) / Math.PI + 0.5;
      const c = { u, ang, j, h, f, x, y: y + j, w, hw, nx: s.nx, ny: o.ny ? o.ny(j, h) : 0, e: null, col: null, skip: false,
        t: amb + Math.pow(s.b, o.pow ?? 1.25) * gain + (fbm(x * 0.09, (y + j) * 0.05, 2, seed) - 0.5) * (o.noise ?? 0.16) };
      if (o.mod) o.mod(c);
      if (c.skip) continue;
      const py = y + j + arcOff(u, (o.arc ?? 0) * (w / (o.arcRef || w)));
      const col = c.col || rampAt(ramp, c.t, x, py);
      const s2 = s; // nz unused: renderer derives z from xy
      pc.set(x, py, col, { n: [c.nx * 0.9, c.ny], h: o.hgt ?? 0.6, e: c.e || undefined });
    }
  }
}

// Fill 1..maxGap px vertical holes opened by arc offsets (copies the pixel above, darkened).
export function fillArcGaps(pc, maxGap = 6, dark = 0.8) {
  for (let x = 0; x < pc.w; x++) for (let y = 1; y < pc.h - 1; y++) {
    if (pc.alpha(x, y) || !pc.alpha(x, y - 1)) continue;
    let k = 1; while (k <= maxGap && y + k < pc.h && !pc.alpha(x, y + k)) k++;
    if (k <= maxGap && y + k < pc.h) { const c = pc.get(x, y - 1); for (let j = 0; j < k; j++) pc.set(x, y + j, mulc(c, dark)); }
  }
}

// Molding stack on a round body. profile: [[height, halfWidth, kind], ...] top->bottom.
// kinds: 'plain' | 'torus' | 'dentil' | 'frieze' | 'fillet' | 'scotia'. Returns the y after the stack.
export function moldings(pc, cx, y, profile, o) {
  for (const [hh, hw, kind] of profile) {
    const w = hw * 2;
    drum(pc, { cx, y, h: hh, w0: w, L: o.L, ramp: o.ramp, amb: o.amb ?? 0.1, gain: o.gain ?? 0.9, arc: o.arc, arcRef: o.arcRef, seed: o.seed, hgt: 0.9,
      ny: (j, h) => j === 0 ? -0.75 : j === h - 1 ? 0.6 : 0,
      mod(c) {
        const j = c.j, h = c.h;
        if (kind === 'torus') { const v = (j + 0.5) / h; c.t += (0.5 - v) * 0.7; c.ny = (v - 0.5) * 1.4; }
        else if (kind === 'scotia') { const v = (j + 0.5) / h; c.t += (v - 0.5) * 0.4 - 0.15; }
        else {
          if (j === 0) c.t += 0.32; else if (j === h - 1) c.t -= 0.38;
          if (kind === 'dentil' && j > 0 && j < h - 1) { const k = Math.floor(c.ang * (o.dentils || 40)); if (k & 1) c.t -= 0.35; else c.t += 0.05; }
          if (kind === 'frieze' && j > 0 && j < h - 1) { const ph = c.ang * (o.ribs || 30), fr = ph - Math.floor(ph); if (fr < 0.25) c.t -= 0.3; else if (fr < 0.45) c.t += 0.12; }
        }
      } });
    // cast shadow under the molding onto what lies below
    const k = (o.arc ?? 0) * (w / (o.arcRef || w));
    for (let x = Math.floor(cx - hw); x < Math.ceil(cx + hw); x++) {
      const u = (x + 0.5 - cx) / hw; if (Math.abs(u) > 1) continue;
      const a = arcOff(u, k);
      pc.tint(x, y + hh + a, 0.5); pc.tint(x, y + hh + 1 + a, 0.72); pc.tint(x, y + hh + 2 + a, 0.88);
    }
    y += hh;
  }
  return y;
}

// Verdigris drips below bright ledges + moss on ledge tops + dark grime noise.
export function weather(pc, o = {}) {
  const rng = new RNG(o.seed || 9), drip = o.drip || [], moss = o.moss || [];
  const W = pc.w, H = pc.h;
  // find ledge tops: opaque pixel with transparent or much darker? use normals: ny < -0.5 -> top surface
  for (let x = 0; x < W; x++) for (let y = 1; y < H - 1; y++) {
    const i = y * W + x; if (!pc.albedo[i * 4 + 3]) continue;
    const ny = pc.normal[i * 2 + 1];
    if (ny < -0.6 && moss.length && hash2(x, y, o.seed || 1) < (o.mossRate ?? 0.18)) {
      pc.set(x, y, moss[rng.int(1, moss.length - 1)], { h: 0.95, n: [0, -0.8] });
      if (rng.chance(0.5) && !pc.alpha(x, y - 1) === false) pc.set(x, y - 1, moss[rng.int(0, moss.length - 2)], { h: 0.95 });
    }
    if (ny > 0.5 && drip.length && hash2(x, y, (o.seed || 1) + 5) < (o.dripRate ?? 0.12)) {
      const len = rng.int(4, o.dripLen || 26);
      for (let k = 1; k < len; k++) {
        if (!pc.alpha(x, y + k)) break;
        const a = (1 - k / len) * (o.dripK ?? 0.5);
        if (hash2(x, y + k, 3) > 0.85) continue;
        const c = pc.get(x, y + k); pc.set(x, y + k, mixc(c, drip[k < len * 0.3 ? 2 : 1], a).map(Math.round), { h: 0.6, n: [pc.normal[(y + k) * W * 2 + x * 2], 0] });
      }
    }
  }
  // cracks
  for (let k = 0; k < (o.cracks || 0); k++) {
    let cx = rng.int(2, W - 3), cy = rng.int(0, H - 1);
    for (let s = 0; s < rng.int(5, 18); s++) { pc.tint(cx, cy, 0.45); cy++; if (rng.chance(0.35)) cx += rng.chance(0.5) ? 1 : -1; }
  }
}

// 1px rim of a colour on the silhouette edge facing `side` ('left'|'right'|'top').
export function rim(pc, color, side = 'right', k = 0.5, depth = 1) {
  const W = pc.w, H = pc.h, out = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!pc.alpha(x, y)) continue;
    for (let d = 1; d <= depth; d++) {
      const nx = side === 'right' ? x + d : side === 'left' ? x - d : x, ny = side === 'top' ? y - d : y;
      if (!pc.alpha(nx, ny)) { out.push(x, y, d); break; }
    }
  }
  const c = hex(color);
  for (let i = 0; i < out.length; i += 3) { const p = pc.get(out[i], out[i + 1]); pc.set(out[i], out[i + 1], mixc(p, c, k / out[i + 2]).map(Math.round), { h: 0.7 }); }
}

// Pile of faceted boulders. shape(v) -> [x0, x1] fraction span at height v (0 bottom .. 1 top).
export function boulderPile(o = {}) {
  const W = o.w || 120, H = o.h || 100, rng = new RNG(o.seed || 51), pc = new PixelCanvas(W, H);
  const n = o.count || Math.round(W * H / 300);
  const span = o.span || ((v) => [v * 0.35, 1 - v * 0.35]);
  const rocks = [];
  for (let i = 0; i < n; i++) {
    const v = Math.pow(rng.next(), o.bias ?? 0.85), [a, b] = span(v);
    const r = rng.range(o.rmin || 7, o.rmax || 18) * (1 - v * (o.taper ?? 0.3));
    const x0 = W * a + r * 0.6, x1 = Math.max(x0 + 1, W * b - r * 0.6);
    rocks.push({ x: rng.range(x0, x1), y: Math.min(H - r * 0.5, H - v * H * 0.92), r, s: rng.int(1, 9999) });
  }
  rocks.sort((p, q) => p.y - q.y);
  const L = o.light;
  if (o.backing !== false) { // dark rock mass under/between the boulders so stacked boulders never float
    for (let y = 0; y < H; y++) { const v = 1 - y / H, [a, b] = span(Math.min(1, v * 1.02)); const m = 0.06 * W;
      for (let x = Math.floor(W * a + m); x < Math.ceil(W * b - m); x++) {
        let near = false;
        for (const k of rocks) { const dx = (x - k.x) / (k.r * 1.5), dy = (y - k.y) / (k.r * 1.1); if (dx * dx + dy * dy < 1) { near = true; break; } }
        if (!near || y < H * 0.12) continue;
        const n = fbm(x * 0.12, y * 0.12, 3, 5);
        pc.set(x, y, rampAt(o.ramp, 0.06 + n * 0.12, x, y), { h: 0.4, n: [0, 0.3] }); } }
  }
  for (const k of rocks) rock(pc, k.x, k.y, k.r * rng.range(1.05, o.wide ?? 1.45), k.r * rng.range(0.62, 0.9), { ramp: o.ramp, seed: k.s, slab: o.slab ?? 2.4, light: L, flatBottom: true, ao: o.ao ?? 0.75, crack: 0.3, facets: o.facets });
  pc.outline(null, 0.3);
  return pc;
}

// Pre-rotated chain link sprites: 'face' (oval ring) and 'side' (bar) at `n` angles over [0, PI).
export function linkFrames(pal, n = 8, scale = 1) {
  const out = { face: [], side: [] };
  const [d, m, h, m2] = pal.map(hex);
  for (const kind of ['face', 'side']) for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI - Math.PI / 2; // link axis angle relative to vertical
    const S = Math.ceil(9 * scale), pc = new PixelCanvas(S, S), c = (S - 1) / 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x - c, dy = y - c;
      // rotate into link space (axis along ly)
      const lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca;
      let hit = false, shade = 0;
      if (kind === 'face') {
        const rx = 1.45 * scale, ry = 2.5 * scale;
        const e = (lx * lx) / (rx * rx) + (ly * ly) / (ry * ry);
        hit = e <= 1; shade = (Math.abs(lx) < 0.5 && Math.abs(ly) < 0.9) ? -9 : -lx * 0.5 - ly * 0.35;
      } else {
        hit = Math.abs(lx) <= 0.5 * scale && Math.abs(ly) <= 2.4 * scale; shade = -ly * 0.3;
      }
      if (hit) pc.set(x, y, shade > 0.6 ? h : shade > -0.2 ? m : shade > -0.9 ? m2 : d, { h: 0.8 });
    }
    pc.computeNormals(1);
    out[kind].push(pc);
  }
  return out;
}
