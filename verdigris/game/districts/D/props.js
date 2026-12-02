// District D — Rustfall Refinery prop generators (owner: district-D builder).
// Sunset-backlit heavy industry (ref4): near-silhouette dark iron with violet-grey mids, hot orange-pink rim
// light on edges facing the sun, rust bands, red status lamps, stone fortress wall, refinery haze.
// rim: +1 = sun to the right of the prop, -1 = to the left, 0 = above only.

import { PixelCanvas, RNG, makeRamp, hex, mixc, mulc, rampAt, bayer, clamp, lerp, hash2, valueNoise, fbm, cached } from '../../../engine/pixel.js';
import { registerProp } from '../../../engine/scene.js';
import { cyl, put, glowPx, reg } from '../C/util.js';

// ------------------------------------------------------------------ palette (ART.md §2D)
export const DP = {
  iron: makeRamp(['#090c12', '#131a24', '#1d2633', '#293342', '#364254', '#445066', '#54607a', '#6a7590', '#8a90a8'], 11),
  rust: makeRamp(['#1e1016', '#3a1c24', '#542a34', '#6e3a40', '#8a4a3a', '#a85840', '#c87050'], 9),
  stone: makeRamp(['#0e1312', '#161d1b', '#1f2724', '#28312e', '#323c38', '#3e4844', '#545c58', '#6c7270'], 10), // quay body #28312e (R2-style #9)
  rim: hex('#ff8a62'), rimHot: hex('#ffc49a'), rimDim: hex('#b8505a'),
  red: hex('#ff4030'), orange: hex('#ff9a40'), ember: hex('#ffb060'),
  far: makeRamp(['#7a3e52', '#8e4858', '#a25260', '#b35a64', '#c2646a'], 6),
  smoke: ['#221c26', '#2e2632', '#3c3240', '#4e3e4c', '#6a505e'],
};

// Rim-light the silhouette: pixels whose neighbour toward the sun (or above) is empty get the rim colour.
// Written into albedo AND emissive so the sunset edge glows regardless of scene lights.
export function rimify(pc, side = 1, o = {}) {
  const k = o.strength ?? 1, depth = o.depth ?? 2, top = o.top ?? 0.6, col = o.color ? hex(o.color) : DP.rim, hot = DP.rimHot;
  const A = pc.albedo, W = pc.w, H = pc.h, mark = [];
  const empty = (x, y) => x < 0 || y < 0 || x >= W || y >= H || !A[(y * W + x) * 4 + 3];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (empty(x, y)) continue;
    let s = 0;
    if (side) for (let d = 1; d <= depth; d++) if (empty(x + side * d, y)) { s = Math.max(s, (depth - d + 1) / depth); break; }
    if (empty(x, y - 1)) s = Math.max(s, top * (side ? (0.5 + 0.5 * clamp(((side > 0 ? x : W - x) / W) * 1.6 - 0.3)) : 1));
    if (s > 0) mark.push(x, y, s);
  }
  for (let i = 0; i < mark.length; i += 3) {
    const x = mark[i], y = mark[i + 1], s = mark[i + 2], j = (y * W + x) * 4;
    if (s * k < bayer(x, y) * 0.6) continue;
    const base = [A[j], A[j + 1], A[j + 2]], c = mixc(base, s > 0.9 ? hot : col, Math.min(1, 0.55 * s * k + 0.2));
    pc.set(x, y, c, { h: pc.height[y * W + x], e: mulc(c, 0.35 * s * k) });
  }
}

// back-lit cylinder shade: dark body, bright band near the rim edge. u in [-1,1].
function backlit(u, side, amb = 0.36) {
  const r = side ? clamp(u * side) : 0;
  return amb + Math.max(0, 1 - Math.abs(u + 0.25 * side)) * 0.12 + Math.pow(Math.max(0, (r - 0.55) / 0.45), 2) * 0.75;
}
// Industrial greebles inside opaque pixels of a region: panel seams, small pipes, bolts, boxes, railings.
export function greeble(pc, x0, y0, x1, y1, seed, o = {}) {
  const rng = new RNG(seed), ramp = o.ramp || DP.iron, side = o.rim ?? 1, dens = o.density ?? 1;
  const ok = (x, y) => pc.alpha(x, y) > 0;
  const P = (x, y, t) => { if (ok(x, y)) put(pc, ramp, x, y, t, { h: 0.9 }); };
  for (let k = 0; k < Math.round((x1 - x0) / 10 * dens); k++) { // vertical small pipes with flanges
    const px = rng.int(x0, x1 - 3), pw = rng.int(1, 3), py0 = rng.int(y0, y1 - 8), py1 = Math.min(y1, py0 + rng.int(10, 60));
    for (let y = py0; y < py1; y++) for (let i = 0; i < pw; i++) P(px + i, y, backlit((i + 0.5) / pw * 2 - 1, side) + 0.08 + ((y - py0) % 14 === 0 ? 0.25 : 0));
    if (rng.chance(0.4)) for (let i = 0; i < rng.int(4, 14); i++) for (let j = 0; j < pw; j++) P(px + i, py0 + j, 0.5 + (j === 0 ? 0.2 : 0)); // elbow off
  }
  for (let k = 0; k < Math.round((x1 - x0) * (y1 - y0) / 500 * dens); k++) { // boxes / panels
    const bw = rng.int(4, 12), bh = rng.int(3, 9), bx = rng.int(x0, x1 - bw), by = rng.int(y0, y1 - bh);
    for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) P(x, y, 0.38 + (y === by ? 0.28 : 0) + (x === bx + bw - 1 ? -0.12 : 0) + (x === bx ? 0.1 : 0));
    if (rng.chance(0.25)) { const lx = bx + rng.int(1, bw - 2), ly = by + rng.int(1, bh - 2); if (ok(lx, ly)) glowPx(pc, lx, ly, DP.red, 1.6); }
  }
  for (let k = 0; k < Math.round((y1 - y0) / 30 * dens); k++) { // railings / ledges
    const ry = rng.int(y0 + 4, y1 - 2), rx0 = rng.int(x0, x1 - 10), rx1 = Math.min(x1, rx0 + rng.int(10, 40));
    for (let x = rx0; x < rx1; x++) { P(x, ry, 0.6); P(x, ry + 1, 0.2); if ((x - rx0) % 3 === 0) { P(x, ry - 1, 0.45); P(x, ry - 2, 0.45); } P(x, ry - 3, 0.55); }
  }
}
// Dense ref4 machinery detail on top of greeble(): stacked horizontal pipe bundles with flange bands and valve
// wheels, catwalk ledges with railings + ladders, hanging cable loops, rivet rows and small red status lamps.
export function denseGreeble(pc, x0, y0, x1, y1, seed, o = {}) {
  const rng = new RNG(seed * 7 + 3), ramp = o.ramp || DP.iron, side = o.rim ?? 1, dens = o.density ?? 1;
  const ok = (x, y) => pc.alpha(x, y) > 0;
  const P = (x, y, t, n) => { if (ok(x, y)) put(pc, ramp, x, y, t, { h: 0.95, n }); };
  const W = x1 - x0, Hh = y1 - y0;
  for (let k = 0; k < Math.max(1, Math.round(Hh / 40 * dens)); k++) { // pipe bundles
    const by = rng.int(y0 + 2, Math.max(y0 + 3, y1 - 14)), n = rng.int(2, 4), bx0 = rng.int(x0, x0 + W * 0.4), bx1 = Math.min(x1, bx0 + rng.int(Math.round(W * 0.3), W));
    let yy = by;
    for (let q = 0; q < n; q++) {
      const th = rng.int(2, 4);
      for (let x = bx0; x < bx1; x++) for (let j = 0; j < th; j++) {
        const u = (j + 0.5) / th * 2 - 1, fl = (x - bx0) % 18 < 2;
        P(x, yy + j, 0.3 + (u < 0 ? 0.25 * -u : 0) - (u > 0.5 ? 0.12 : 0) + (fl ? 0.2 : 0) + (j === 0 ? 0.12 : 0), [0, u * 0.8]);
      }
      if (rng.chance(0.5)) { // valve wheel on top
        const vx = rng.int(bx0 + 3, Math.max(bx0 + 4, bx1 - 4)), vy = yy - 3;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const d = Math.hypot(dx, dy); if ((d > 1.4 && d < 2.6) || (d < 0.8) || (dx === 0 || dy === 0) && d < 2) put(pc, DP.rust, vx + dx, vy + dy, 0.5 + (dx + dy < 0 ? 0.25 : 0), { h: 1 }); }
        put(pc, ramp, vx, vy + 3, 0.4, { h: 1 });
      }
      yy += th + rng.int(0, 2);
    }
  }
  for (let k = 0; k < Math.round(Hh / 55 * dens); k++) { // catwalk with railing, ladder and hanging cables
    const cy = rng.int(y0 + 8, Math.max(y0 + 9, y1 - 6)), cx0 = rng.int(x0, Math.max(x0 + 1, x1 - 20)), cx1 = Math.min(x1, cx0 + rng.int(16, 60));
    for (let x = cx0; x < cx1; x++) {
      P(x, cy, 0.75); P(x, cy + 1, (x & 1) ? 0.15 : 0.45); P(x, cy + 2, 0.2);
      P(x, cy - 5, 0.6); if ((x - cx0) % 4 === 0) for (let j = 1; j < 5; j++) P(x, cy - j, 0.42); else if ((x - cx0) % 4 === 2) P(x, cy - 2, 0.3);
    }
    if (rng.chance(0.7)) { const lx = rng.int(cx0, Math.max(cx0 + 1, cx1 - 5)), ln = rng.int(10, 34); for (let y = cy + 3; y < Math.min(y1, cy + ln); y++) { P(lx, y, 0.5); P(lx + 3, y, 0.35); if (y % 3 === 0) { P(lx + 1, y, 0.55); P(lx + 2, y, 0.5); } } }
    for (let c = 0, nc = rng.int(0, 3); c < nc; c++) { // cable loops drooping under the catwalk
      const ax = rng.int(cx0, cx1 - 1), bx = Math.min(cx1 - 1, ax + rng.int(6, 20)), sag = rng.int(3, 10);
      for (let x = ax; x <= bx; x++) { const tt = (x - ax) / Math.max(1, bx - ax); P(x, cy + 3 + Math.round(sag * 4 * tt * (1 - tt)), 0.12); }
    }
    if (rng.chance(0.6)) { const lx = rng.int(cx0 + 1, cx1 - 2); if (ok(lx, cy - 7)) glowPx(pc, lx, cy - 7, DP.red, 1.9); }
  }
  for (let k = 0; k < Math.round(W * Hh / 900 * dens); k++) { // rivet rows
    const ry = rng.int(y0, y1 - 1), rx = rng.int(x0, x1 - 12);
    for (let x = rx; x < rx + rng.int(8, 30) && x < x1; x += 3) if (ok(x, ry)) { put(pc, ramp, x, ry, 0.72, { h: 1 }); if (ok(x, ry + 1)) put(pc, ramp, x, ry + 1, 0.12, { h: 0.8 }); }
  }
  for (let k = 0; k < Math.round(W * Hh / 2200 * dens) + 1; k++) { const lx = rng.int(x0 + 1, x1 - 2), ly = rng.int(y0 + 1, y1 - 2); if (ok(lx, ly) && ok(lx + 1, ly)) { glowPx(pc, lx, ly, DP.red, 1.8); put(pc, ramp, lx + 1, ly, 0.6, { h: 1 }); } }
}
const rivetRow = (pc, x0, x1, y, ramp, t, step = 4) => { for (let x = x0 + 2; x < x1 - 1; x += step) put(pc, ramp, x, y, t, { h: 1 }); };

// ------------------------------------------------------------------ boiler
// Domed boiler tank: banded riveted body, dome with hatch, red status porthole(s), side pipes.
export function genBoiler(o = {}) {
  const W = o.w || 80, H = o.h || 110, seed = o.seed || 1, rng = new RNG(seed), side = o.rim ?? 1, ramp = o.ramp || DP.iron;
  const pc = new PixelCanvas(W, H), domeH = Math.round(o.domeH ?? W * 0.36), cx = W / 2, hw = W / 2 - 1;
  const bands = []; for (let y = domeH + rng.int(6, 12); y < H - 4; y += rng.int(12, 18)) bands.push(y);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5 - cx) / hw;
    if (Math.abs(u) > 1) continue;
    let t, n = [u * 0.8, 0];
    if (y < domeH) { // dome (ellipse)
      const v = (domeH - y) / domeH; if (u * u + v * v > 1) continue;
      const nz = Math.sqrt(Math.max(0, 1 - u * u - v * v));
      t = 0.34 + Math.max(0, u * side * 0.7 + v * 0.5 + nz * 0.1) * 0.35 + (v > 0.92 ? 0.1 : 0);
      t += ((Math.round(Math.atan2(u, v) * 9)) % 2 === 0 ? 0.03 : -0.03); // panel gores
      if (Math.abs(Math.atan2(u, v * 1.0) * 9 % 1) < 0.08) t -= 0.08;
      n = [u * 0.8, -v * 0.8];
    } else {
      t = backlit(u, side);
      const by = bands.find((b) => y >= b && y < b + 3);
      if (by !== undefined) t += y === by ? 0.22 : y === by + 2 ? -0.08 : 0.08;
      if ((y - domeH) % 6 === 0 && Math.abs(u) < 0.9) t += 0.03;
      t += (valueNoise(x * 0.2, y * 0.08, seed) - 0.5) * 0.1;
    }
    put(pc, ramp, x, y, t, { h: 0.7, n });
  }
  // dome rim ledge with railing
  for (let x = 0; x < W; x++) { put(pc, ramp, x, domeH, 0.7); put(pc, ramp, x, domeH + 1, 0.45); put(pc, ramp, x, domeH + 2, 0.2); }
  if (o.rail !== false) for (let x = 1; x < W - 1; x++) { if (pc.alpha(x, domeH - 5)) continue; put(pc, ramp, x, domeH - 4, 0.6, { h: 0.95 }); if (x % 3 === 0) for (let j = 1; j < 4; j++) put(pc, ramp, x, domeH - j, 0.45, { h: 0.95 }); }
  if (o.greeble !== false) { greeble(pc, 2, domeH + 4, W - 2, H, seed + 5, { rim: side, density: o.detail ?? 1 }); denseGreeble(pc, 2, domeH + 6, W - 2, H - 2, seed + 6, { rim: side, density: o.detail ?? 1 }); }
  for (const b of bands) for (let x = 3; x < W - 3; x += 4) put(pc, ramp, x, b + 1, 0.6, { h: 1 });
  // hatch on top
  const hx = Math.round(cx) - 4; for (let j = 0; j < 4; j++) for (let i = 0; i < 9; i++) put(pc, ramp, hx + i, j - 1 + 1, j === 0 ? 0.6 : 0.3, { h: 0.9 });
  // red status portholes
  const np = o.lamps ?? rng.int(1, 2);
  for (let k = 0; k < np; k++) {
    const px = Math.round(cx + (k === 0 ? -1 : 1) * rng.range(0.1, 0.5) * hw), py = Math.round(domeH + rng.range(0.15, 0.5) * (H - domeH));
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
      const d = Math.hypot(x, y); if (d > 4.3) continue;
      if (d > 2.6) put(pc, ramp, px + x, py + y, x + y < 0 ? 0.6 : 0.25, { h: 0.9 });
      else glowPx(pc, px + x, py + y, d < 1.2 ? DP.ember : DP.red, d < 1.2 ? 2.2 : 1.6);
    }
  }
  // side pipes
  for (let k = 0; k < rng.int(1, 3); k++) {
    const px = rng.int(2, W - 6), pw = rng.int(2, 4), py = rng.int(domeH + 4, H - 20);
    for (let y = py; y < H; y++) for (let i = 0; i < pw; i++) put(pc, ramp, px + i, y, backlit((i + 0.5) / pw * 2 - 1, side) + 0.1 + ((y - py) % 16 < 2 ? 0.15 : 0), { h: 0.9 });
  }
  // ladder
  if (rng.chance(0.6)) { const lx = rng.int(4, W - 8); for (let y = domeH + 2; y < H; y++) { put(pc, ramp, lx, y, 0.4); put(pc, ramp, lx + 4, y, 0.4); if (y % 3 === 0) for (let i = 1; i < 4; i++) put(pc, ramp, lx + i, y, 0.5); } }
  rimify(pc, side, { strength: o.rimK ?? 1 });
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ stack
export function genStack(o = {}) {
  const W = o.w || 22, H = o.h || 200, seed = o.seed || 1, rng = new RNG(seed), side = o.rim ?? 1, ramp = o.ramp || DP.iron;
  const pc = new PixelCanvas(W + 4, H), cx = (W + 4) / 2, ribbed = o.ribbed ?? false, rust = o.rust ?? 0.3;
  const bandStep = o.bandStep || rng.int(14, 22);
  for (let y = 0; y < H; y++) {
    const crown = y < 8, band = !crown && ((y - 8) % bandStep) < 3, hw = (crown ? W / 2 + 2 : band ? W / 2 + 1 : W / 2) - (o.taper ? (y / H) * -o.taper : 0);
    for (let x = Math.floor(cx - hw); x < Math.ceil(cx + hw); x++) {
      const u = (x + 0.5 - cx) / hw;
      let t = backlit(u, side);
      if (crown) t += y < 2 ? 0.25 : y > 5 ? -0.1 : 0.05;
      const by = (y - 8) % bandStep;
      if (!crown && by < 3) t += by === 0 ? 0.32 : by === 2 ? -0.12 : 0.14;
      if (ribbed && !crown) { const ph = Math.asin(clamp(u, -0.999, 0.999)) * 5; if (Math.abs(ph - Math.round(ph)) < 0.15) t -= 0.1; else if (Math.abs(ph - Math.round(ph) - 0.3) < 0.12) t += 0.08; }
      t += (valueNoise(x * 0.3, y * 0.05, seed) - 0.5) * 0.12;
      let c = rampAt(ramp, t, x, y);
      if (rust > 0 && valueNoise(x * 0.5, y * 0.02, seed + 5) < rust * 0.5 && !crown) c = mixc(c, rampAt(DP.rust, t + 0.15, x, y), 0.6);
      pc.set(x, y, c, { h: 0.7, n: [u * 0.8, 0] });
    }
  }
  for (let x = Math.floor(cx - W / 2); x < cx + W / 2; x++) if (Math.abs(x + 0.5 - cx) < W / 2 - 2) pc.set(x, 0, ramp[0]);
  if (o.greeble) { greeble(pc, 2, Math.round(H * 0.5), W + 2, H, seed + 5, { rim: side, density: 0.7 }); denseGreeble(pc, 2, Math.round(H * 0.45), W + 2, H, seed + 6, { rim: side, density: 0.6 }); }
  if (o.ladder ?? true) { const lx = Math.round(cx + (side >= 0 ? -1 : 1) * W * 0.3); for (let y = 10; y < H; y++) { put(pc, ramp, lx, y, 0.45); if (y % 3 === 0) put(pc, ramp, lx + 1, y, 0.5); put(pc, ramp, lx + 2, y, 0.35); } }
  if (o.lamp) glowPx(pc, Math.round(cx), 4, DP.red, 2);
  rimify(pc, side, { strength: o.rimK ?? 1 });
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ pipes (distance-field tube along a rounded polyline)
// o: {w, h, path:[[x,y],...] (local px), thick, radius (corner), flange, rim, ramp, rust}
export function genPipe(o = {}) {
  const W = o.w || 100, H = o.h || 100, side = o.rim ?? 1, ramp = o.ramp || DP.iron, th = o.thick || 16, R0 = th / 2;
  const pc = new PixelCanvas(W, H), cr = o.radius ?? th * 1.2;
  let path = o.path || [[0, R0 + 1], [W - R0 - 1, R0 + 1], [W - R0 - 1, H]];
  // round corners
  const pts = [path[0]];
  for (let i = 1; i < path.length - 1; i++) {
    const a = path[i - 1], b = path[i], c = path[i + 1];
    const d1 = [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])], d2 = [Math.sign(c[0] - b[0]), Math.sign(c[1] - b[1])];
    const p0 = [b[0] - d1[0] * cr, b[1] - d1[1] * cr], p1 = [b[0] + d2[0] * cr, b[1] + d2[1] * cr];
    for (let k = 0; k <= 10; k++) { const t = k / 10, q = [lerp(lerp(p0[0], b[0], t), lerp(b[0], p1[0], t), t), lerp(lerp(p0[1], b[1], t), lerp(b[1], p1[1], t), t)]; pts.push(q); }
  }
  pts.push(path[path.length - 1]);
  const segs = []; let acc = 0;
  for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > 0) { segs.push({ a, b, L, s: acc }); acc += L; } }
  const fl = o.flange ?? 30;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = x + 0.5, py = y + 0.5;
    let best = 1e9, bs = 0, bn = [0, 0];
    for (const g of segs) {
      const dx = g.b[0] - g.a[0], dy = g.b[1] - g.a[1];
      const t = clamp(((px - g.a[0]) * dx + (py - g.a[1]) * dy) / (g.L * g.L));
      const qx = g.a[0] + dx * t, qy = g.a[1] + dy * t, d = Math.hypot(px - qx, py - qy);
      if (d < best) { best = d; bs = g.s + t * g.L; bn = [(px - qx), (py - qy)]; }
    }
    const isFl = fl > 0 && ((bs + 4) % fl) < 3 && bs > 4 && bs < acc - 4;
    const R = R0 + (isFl ? 1.2 : 0);
    if (best > R) continue;
    const nx = bn[0] / R, ny = bn[1] / R, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    const rimS = Math.max(0, nx * side * 0.9 + -ny * 0.6);          // sun behind/above toward side
    let t = 0.32 + nz * 0.12 + Math.pow(Math.max(0, rimS - 0.45) / 0.55, 2) * 0.6 + (-ny > 0.3 ? 0.06 : 0) - Math.max(0, ny) * 0.12;
    if (isFl) t += ((bs + 4) % fl) < 1 ? 0.25 : 0.08;
    if (isFl && ((bs + 4) % fl) >= 1 && ((bs + 4) % fl) < 2 && Math.abs(Math.atan2(ny, nx) * 4 % 1) < 0.2) t += 0.3; // bolts
    t += (valueNoise(x * 0.25, y * 0.25, 9) - 0.5) * 0.08;
    let c = rampAt(ramp, t, x, y);
    if (o.rust && valueNoise(bs * 0.08, Math.atan2(ny, nx), 3) < o.rust * 0.5) c = mixc(c, rampAt(DP.rust, t + 0.1, x, y), 0.55);
    const e = rimS > 0.8 && t > 0.6 ? mulc(DP.rim, 0.3) : null;
    pc.set(x, y, e ? mixc(c, DP.rim, 0.35) : c, { h: 0.6 + nz * 0.4, n: [nx * 0.9, ny * 0.9], e });
  }
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ gantry
// Overhead truss (optionally sloped) with hanging chains/cables. o: {w, h, depth, slope, seed, chains, legs, rim}
export function genGantry(o = {}) {
  const W = o.w || 200, H = o.h || 120, seed = o.seed || 1, rng = new RNG(seed), ramp = o.ramp || DP.iron;
  const pc = new PixelCanvas(W, H), dep = o.depth || 14, slope = o.slope || 0, y0 = o.y0 ?? 2, cell = o.cell || 12;
  const yAt = (x) => y0 + x * slope;
  const P = (x, y, t) => put(pc, ramp, x, y, t, { h: 0.9 });
  for (let x = 0; x < W; x++) {
    const yt = Math.round(yAt(x));
    for (let j = 0; j < 3; j++) { P(x, yt + j, j === 0 ? 0.7 : 0.35); P(x, yt + dep - 3 + j, j === 0 ? 0.6 : 0.3); }
    // walkway grating on top
    if (x % 2 === 0) P(x, yt - 1, 0.5);
    if (x % 4 === 0) for (let j = 1; j < 5; j++) P(x, yt - 1 - j, 0.4);
    P(x, yt - 5, 0.55);
  }
  for (let x = 0; x < W; x += cell) {
    const yt = Math.round(yAt(x));
    for (let j = 0; j < dep; j++) P(x, yt + j, 0.5);
    pc.line(x, yt + 2, x + cell, Math.round(yAt(x + cell)) + dep - 3, ramp[4], { h: 0.9 });
    pc.line(x, yt + dep - 3, x + cell, Math.round(yAt(x + cell)) + 2, ramp[3], { h: 0.9 });
  }
  // legs
  for (const lx of o.legs || []) for (let y = Math.round(yAt(lx)) + dep; y < H; y++) for (let i = 0; i < 6; i++) {
    const dx = (y % 10 < 1) ? 0.6 : 0; P(lx + i, y, (i === 0 || i === 5 ? 0.45 : (y + i) % 10 === 0 ? 0.5 : -1) + dx);
  }
  for (const lx of o.legs || []) for (let y = Math.round(yAt(lx)) + dep; y < H; y += 10) pc.line(lx, y, lx + 5, y + 10, ramp[3]);
  // hanging chains / cables
  const nch = o.chains ?? Math.round(W / 22);
  for (let k = 0; k < nch; k++) {
    const cx = rng.int(4, W - 4), yt = Math.round(yAt(cx)) + dep, len = rng.int(10, Math.max(12, H - yt - 4));
    const isChain = rng.chance(0.6);
    for (let j = 0; j < len; j++) {
      const sway = Math.round(Math.sin(j * 0.05 + k) * (j / len) * 1.5);
      if (isChain) { const ph = j % 4; if (ph === 0 || ph === 3) P(cx + sway, yt + j, 0.55); else { P(cx + sway - 1, yt + j, 0.4); P(cx + sway + 1, yt + j, 0.3); } }
      else P(cx + sway, yt + j, 0.35);
    }
    if (rng.chance(0.4)) { const hy = yt + len; P(cx, hy, 0.6); P(cx + 1, hy + 1, 0.6); P(cx + 1, hy + 2, 0.5); P(cx, hy + 3, 0.5); P(cx - 1, hy + 2, 0.5); }
  }
  // small machinery boxes on the walkway with red lamps
  for (let k = 0; k < (o.boxes ?? rng.int(0, 3)); k++) {
    const bx = rng.int(4, W - 16), bw = rng.int(6, 12), bh = rng.int(5, 10), yt = Math.round(yAt(bx)) - 5;
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) P(bx + i, yt - j, (j === bh - 1 ? 0.6 : 0.25) + (i === bw - 1 ? 0.2 : 0));
    if (rng.chance(0.7)) glowPx(pc, bx + 2, yt - bh + 3, DP.red, 1.8);
  }
  rimify(pc, o.rim ?? 1, { depth: 1, top: 0.9, strength: 0.8 });
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ small props
export function genValveWheel(o = {}) {
  const r = o.r || 6, S = r * 2 + 3, pc = new PixelCanvas(S, S + 4), c = r + 1;
  for (let j = 0; j < 4; j++) for (let i = -1; i <= 1; i++) put(pc, DP.iron, c + i, S + j, 0.3 + (i < 0 ? 0.2 : 0));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const d = Math.hypot(x - c, y - c), a = Math.atan2(y - c, x - c);
    const spoke = d < r - 1 && Math.abs(((a / (Math.PI / 3)) % 1 + 1) % 1 - 0.5) > 0.44;
    if ((d <= r + 0.4 && d >= r - 1.1) || spoke || d < 1.6) put(pc, DP.rust, x, y, 0.5 + Math.cos(a + 2.3) * 0.3, { h: 0.9, n: [(x - c) / (r + 1), (y - c) / (r + 1)] });
  }
  return pc;
}
export function genLampBox(o = {}) {
  const W = 14, H = 12, pc = new PixelCanvas(W, H + 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(pc, DP.iron, x, y, (y === 0 ? 0.65 : 0.3) + (x === 0 ? 0.15 : x === W - 1 ? -0.1 : 0), { h: 0.8 });
  for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) { const d = Math.hypot(x, y); if (d > 3.4) continue; if (d > 2.2) put(pc, DP.iron, 7 + x, 6 + y, 0.7, { h: 0.9 }); else glowPx(pc, 7 + x, 6 + y, d < 1 ? hex('#fff0d0') : hex(o.color || '#ffb070'), d < 1 ? 2.4 : 1.6); }
  for (let j = 0; j < 4; j++) { put(pc, DP.iron, 3, H + j, 0.4); put(pc, DP.iron, 10, H + j, 0.3); }
  return pc;
}
// Furnace door: iron arch with a heavy riveted door and a glowing firebox grate.
export function genFurnaceDoor(o = {}) {
  const W = o.w || 40, H = o.h || 56, pc = new PixelCanvas(W, H), r = W / 2, cx = W / 2, ramp = DP.iron;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - r, inArch = y >= r || dx * dx + dy * dy <= r * r;
    if (!inArch) continue;
    const d = y >= r ? Math.min(x, W - 1 - x) : r - Math.hypot(dx, dy);
    if (d < 4) { put(pc, ramp, x, y, 0.3 + (d < 1 ? 0.3 : 0) + ((Math.round(Math.atan2(dy, dx) * 6) & 1) && y < r ? 0.1 : 0) + (y >= r && y % 6 === 0 ? 0.12 : 0), { h: 0.9 }); continue; }
    const lx = x - 4, ly = y - 4;
    if (y > H - 14 && y < H - 4 && x > 7 && x < W - 7) { const bar = (x % 3) === 0; if (bar) put(pc, ramp, x, y, 0.4, { h: 0.8 }); else glowPx(pc, x, y, hex(y > H - 7 ? '#fff0c0' : y > H - 10 ? '#ffb050' : '#ff7030'), y > H - 7 ? 1.5 : y > H - 10 ? 1.3 : 1.1); continue; } // 3 flat bands (R2-style #19)
    let t = 0.2 + ((lx % 8) === 0 ? 0.12 : 0) + (ly % 10 === 0 ? 0.15 : 0) + ((lx % 8 === 4 && ly % 10 === 5) ? 0.4 : 0);
    put(pc, ramp, x, y, t, { h: 0.6 });
  }
  pc.computeNormals(1);
  return pc;
}
// Banded rust tank (cylinder) with rings and top cap.
export function genTank(o = {}) {
  const W = o.w || 40, H = o.h || 70, side = o.rim ?? 1, seed = o.seed || 1, pc = new PixelCanvas(W, H), cx = W / 2;
  const ramp = o.ramp || (o.iron ? DP.iron : DP.rust);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5 - cx) / (W / 2);
    let t = (backlit(u, side, 0.3) * 0.85 + 0.05) * (o.dark ?? 1);
    const m = y % 12; if (m === 0) t += 0.3; else if (m === 1) t += 0.1; else if (m === 11) t -= 0.12;
    if (y < 4) t += 0.12;
    t += (valueNoise(x * 0.3, y * 0.15, seed) - 0.5) * 0.15;
    put(pc, ramp, x, y, t, { h: 0.7, n: [u * 0.8, 0] });
  }
  for (let y = 0; y < H; y += 12) for (let x = 2; x < W - 2; x += 3) put(pc, ramp, x, y + 1, 0.75, { h: 1 });
  rimify(pc, side, { strength: 0.8 });
  pc.computeNormals(1);
  return pc;
}
// Machinery block: panel box with pipes, gauges, grilles and status lamps (filler for dense machine walls).
export function genMachine(o = {}) {
  const W = o.w || 60, H = o.h || 50, seed = o.seed || 1, rng = new RNG(seed), side = o.rim ?? 1, ramp = DP.iron;
  const pc = new PixelCanvas(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let t = 0.4 + (y === 0 ? 0.3 : 0) + (y === 1 ? 0.1 : 0) + ((x % 16) === 0 ? 0.12 : (x % 16) === 1 ? -0.12 : 0) + ((y % 12) === 0 ? 0.1 : (y % 12) === 1 ? -0.08 : 0);
    if ((x % 16 === 3 || x % 16 === 13) && (y % 12 === 3 || y % 12 === 9)) t += 0.35; // bolts
    put(pc, ramp, x, y, t + (valueNoise(x * 0.2, y * 0.2, seed) - 0.5) * 0.08, { h: 0.6 });
  }
  for (let k = 0; k < rng.int(1, 3); k++) { // grilles
    const gx = rng.int(2, W - 14), gy = rng.int(4, H - 10), gw = rng.int(8, 14), gh = rng.int(5, 9);
    for (let y = gy; y < gy + gh; y++) for (let x = gx; x < gx + gw; x++) put(pc, ramp, x, y, (y - gy) % 2 ? 0.08 : 0.32, { h: 0.4 });
  }
  for (let k = 0; k < rng.int(1, 4); k++) { // horizontal pipe runs across the face
    const py = rng.int(3, H - 6), pw = rng.int(2, 4);
    for (let x = 0; x < W; x++) for (let j = 0; j < pw; j++) put(pc, ramp, x, py + j, backlit(0, 0) + (j === 0 ? 0.35 : 0.05) + (x % 20 < 2 ? 0.15 : 0), { h: 0.9 });
  }
  greeble(pc, 0, 2, W, H, seed + 9, { rim: side, density: o.detail ?? 1.2 });
  denseGreeble(pc, 0, 3, W, H - 1, seed + 10, { rim: side, density: o.detail ?? 1.2 });
  for (let k = 0; k < (o.lamps ?? rng.int(0, 3)); k++) { const lx = rng.int(2, W - 3), ly = rng.int(2, H - 3); glowPx(pc, lx, ly, DP.red, 1.8); }
  if (rng.chance(0.6)) { const gx = rng.int(4, W - 8), gy = rng.int(4, H - 8); for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) { const d = Math.hypot(x, y); if (d <= 3.3) put(pc, ramp, gx + x, gy + y, d > 2.3 ? 0.6 : d < 0.8 ? 0.1 : 0.45, { h: 0.9 }); } pc.line(gx, gy, gx + 2, gy - 1, ramp[0]); }
  rimify(pc, side, { depth: 1, strength: 0.7 });
  pc.computeNormals(1);
  return pc;
}
// Stone fortress wall with cornice and an arched doorway (ref4 right).
// o: {w, h, seed, doorX, doorW, doorH, rim}
export function genFortressWall(o = {}) {
  const W = o.w || 130, H = o.h || 180, seed = o.seed || 1, rng = new RNG(seed), side = o.rim ?? -1, ramp = o.ramp || DP.stone;
  const pc = new PixelCanvas(W, H);
  const dW = o.doorW || Math.round(W * 0.55), dX = o.doorX ?? Math.round(W - dW - W * 0.08), dH = o.doorH || Math.round(H * 0.55), dY = H - dH;
  const r = dW / 2, dcx = dX + r, corn = o.cornice ?? 14;
  const inDoor = (x, y, s) => { const xx = x + 0.5, yy = y + 0.5; if (xx < dX + s || xx > dX + dW - s || yy < dY + s - 0) return false; if (yy < dY + r) return Math.hypot(xx - dcx, yy - (dY + r)) <= r - s; return true; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let t;
    if (y < corn) { // cornice: big overhanging blocks
      const ly = y; t = 0.45 + (ly === 0 ? 0.3 : 0) + (ly === 1 ? 0.12 : 0) + (ly === corn - 3 ? 0.2 : 0) + (ly >= corn - 2 ? -0.25 : 0) + ((x % 10 === 0 && ly > 3 && ly < corn - 3) ? -0.25 : 0);
      t += (hash2(x >> 3, ly >> 2, seed) - 0.5) * 0.1;
    } else {
      const yy = y - corn, mid = o.midCornice ?? Math.round((H - corn) * 0.42);
      if (yy >= mid && yy < mid + 6) { // secondary string-course cornice with dentils
        const ly = yy - mid; t = ly === 0 ? 0.78 : ly === 1 ? 0.55 : ly === 4 ? 0.14 : ly === 5 ? 0.06 : 0.42 + ((x % 5) < 2 ? -0.2 : 0);
      } else {
        const rows = [9, 7, 10, 8, 9, 7], acc = (r) => { let a = 0; for (let i = 0; i < r; i++) a += rows[i % rows.length]; return a; };
        let row = Math.floor(yy / 8.33), ry = yy - acc(row); while (ry < 0) { row--; ry = yy - acc(row); } while (ry >= rows[row % rows.length]) { ry -= rows[row % rows.length]; row++; }
        const bh = rows[row % rows.length], off = Math.floor(hash2(row, 2, seed) * 17);
        const bw = 11 + Math.floor(hash2(Math.floor((x + off) / 18), row, seed + 1) * 3) * 4, bx = Math.floor((x + off) / bw), rx = (x + off) - bx * bw;
        const r = hash2(bx, row, seed);
        t = 0.5 + (r - 0.5) * 0.28 + (valueNoise(x * 0.3, y * 0.3, seed) - 0.5) * 0.1;
        if (ry === 0 || rx === 0) t = 0.08; else if (ry === 1) t += 0.15; else if (rx === 1) t += 0.08; else if (ry === bh - 1) t -= 0.12; else if (rx === bw - 1) t -= 0.07;
        if (r > 0.88 && ry > 2 && rx > 3) t -= 0.14;                     // stained block
        if ((ry === 1 && rx === 1) && hash2(bx, row, seed + 5) < 0.35) t = 0.1; // chipped arris
        if (r < 0.07 && ry > 1) t += 0.12;                                 // newer replacement block
      }
      t -= (y / H) * 0.08;
    }
    put(pc, ramp, x, y, t, { h: 0.6 });
  }
  // under-cornice shadow
  for (let x = 0; x < W; x++) for (let j = 0; j < 3; j++) pc.tint(x, corn + j, 0.5 + j * 0.15);
  // door surround (voussoirs + jambs)
  for (let y = dY - 8; y < H; y++) for (let x = dX - 7; x < dX + dW + 7; x++) {
    if (inDoor(x, y, 0)) continue;
    const xx = x + 0.5, yy = y + 0.5;
    let inSur = false, t = 0;
    if (yy < dY + r) { const d = Math.hypot(xx - dcx, yy - (dY + r)); if (d <= r + 7 && yy <= dY + r) { inSur = true; const a = Math.atan2(yy - (dY + r), xx - dcx); const seg = Math.abs(((a / (Math.PI / 9)) % 1 + 1) % 1); t = 0.62 + (seg < 0.1 ? -0.4 : 0) + (d > r + 6 ? -0.25 : d < r + 1 ? 0.18 : 0); } }
    else if ((xx < dX && xx >= dX - 7) || (xx > dX + dW && xx <= dX + dW + 7)) { inSur = true; const ly = (y - (dY + r)) % 11; t = 0.62 + (ly === 0 ? -0.4 : ly === 1 ? 0.15 : 0) + ((xx < dX ? xx - (dX - 7) : dX + dW + 7 - xx) < 1 ? -0.2 : 0); }
    if (inSur) put(pc, ramp, x, y, t, { h: 0.85 });
  }
  // door: dark recess + iron plank door
  for (let y = dY; y < H; y++) for (let x = dX; x < dX + dW; x++) {
    if (!inDoor(x, y, 0)) continue;
    const recess = !inDoor(x, y, 3);
    let t;
    if (recess) t = 0.05 + (x < dcx ? 0.04 : 0);
    else { const lx = x - dX - 3; t = 0.14 + (lx % 6 === 0 ? -0.08 : lx % 6 === 1 ? 0.06 : 0) + ((y - dY) % 18 === 9 ? 0.12 : 0) + ((y - dY) % 18 === 10 ? -0.05 : 0); }
    put(pc, DP.iron, x, y, t, { h: 0.3 });
  }
  // pipes and ladder down the sun-facing (left) edge
  const pipeX = side < 0 ? 2 : W - 8;
  for (let y = corn; y < H; y++) { for (let i = 0; i < 3; i++) put(pc, DP.iron, pipeX + i, y, backlit((i + 0.5) / 3 * 2 - 1, side) + (y % 24 < 2 ? 0.2 : 0), { h: 0.9 }); }
  for (let y = corn + 10; y < H - 20; y++) { put(pc, DP.iron, pipeX + 5, y, 0.4); put(pc, DP.iron, pipeX + 9, y, 0.35); if (y % 3 === 0) for (let i = 6; i < 9; i++) put(pc, DP.iron, pipeX + i, y, 0.5); }
  // corbels under the main cornice
  for (let x = 4; x < W - 4; x += 12) for (let j = 0; j < 5; j++) for (let i = 0; i < 4 - (j >> 1); i++) put(pc, ramp, x + i, corn + j, (i === 0 ? 0.65 : 0.38) - j * 0.05, { h: 0.9 });
  // horizontal pipe along the string course with a valve wheel + rust streaks below its flanges
  const mid = corn + (o.midCornice ?? Math.round((H - corn) * 0.42)), hpY = mid + 8;
  for (let x = 0; x < W; x++) { if (dX - 8 < x && x < dX + dW + 8) continue; for (let j = 0; j < 3; j++) put(pc, DP.iron, x, hpY + j, (j === 0 ? 0.62 : j === 1 ? 0.4 : 0.18) + (x % 20 < 2 ? 0.2 : 0), { h: 0.95 }); if (x % 20 === 0) for (let j = 3; j < 3 + rng.int(4, 14); j++) pc.tint(x, hpY + j, 0.8); }
  { const vx = Math.min(dX - 14, Math.round(W * 0.25)), vy = hpY - 3; if (vx > 6) for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const d = Math.hypot(dx, dy); if ((d > 2 && d < 3.4) || d < 1 || ((dx === 0 || dy === 0) && d < 3)) put(pc, DP.rust, vx + dx, vy + dy, 0.55 + (dx + dy < 0 ? 0.25 : 0), { h: 1 }); } }
  // second, thinner downpipe + small red lamp beside the door
  const p2 = side < 0 ? W - 6 : 4;
  for (let y = corn + 2; y < H; y++) for (let i = 0; i < 2; i++) put(pc, DP.iron, p2 + i, y, (i === 0 ? 0.5 : 0.25) + (y % 30 < 2 ? 0.2 : 0), { h: 0.95 });
  { const lx = dX - 5, ly = dY + 6; if (lx > 2) { for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) put(pc, DP.iron, lx + i, ly + j, 0.5, { h: 0.95 }); glowPx(pc, lx, ly, DP.red, 2); } }
  rimify(pc, side, { depth: 2, top: 0.8 });
  pc.computeNormals(1);
  return pc;
}
// Far refinery silhouette strip (hazy pink): stacks, cracking towers, tanks, pipe racks, flare stacks.
export function genRefinery(o = {}) {
  const W = o.w || 300, H = o.h || 120, rng = new RNG(o.seed || 1), ramp = o.ramp || DP.far, base = o.base ?? 0.4;
  const pc = new PixelCanvas(W, H);
  const fill = (x0, y0, w, h, t) => { for (let y = Math.max(0, y0); y < Math.min(H, y0 + h); y++) for (let x = Math.max(0, x0); x < Math.min(W, x0 + w); x++) put(pc, ramp, x, y, t + (x === x0 ? 0.12 : 0) + (y === y0 ? 0.1 : 0), { h: 0.4 }); };
  fill(0, H - 10, W, 10, base - 0.05);
  let x = rng.int(-10, 10);
  while (x < W) {
    const k = rng.pick(['stack', 'stack', 'tower', 'tank', 'rack', 'block', 'block', 'thin']);
    const t = base + rng.range(-0.08, 0.08);
    if (k === 'stack') { const w = rng.int(4, 8), h = rng.int(H * 0.5, H - 4); fill(x, H - h, w, h, t); fill(x - 1, H - h, w + 2, 2, t + 0.05); for (let y = H - h + 8; y < H; y += rng.int(10, 16)) fill(x - 1, y, w + 2, 1, t + 0.06); x += w + rng.int(4, 20); }
    else if (k === 'thin') { const h = rng.int(H * 0.4, H - 2); fill(x, H - h, 2, h, t); for (let y = H - h; y < H; y += 6) fill(x - 2, y, 6, 1, t); x += rng.int(6, 16); }
    else if (k === 'tower') { const w = rng.int(10, 18), h = rng.int(H * 0.35, H * 0.75); for (let j = 0; j < h; j++) { const hw = w / 2 * (1 - 0.3 * Math.sin(j / h * Math.PI)); fill(Math.round(x + w / 2 - hw), H - h + j, Math.round(hw * 2), 1, t); } for (let j = 4; j < h; j += 7) fill(x, H - h + j, w, 1, t + 0.06); x += w + rng.int(4, 18); }
    else if (k === 'tank') { const w = rng.int(14, 26), h = rng.int(10, 22); for (let j = 0; j < h; j++) { const dome = j < 4 ? Math.round((4 - j) * 1.2) : 0; fill(x + dome, H - h + j, w - dome * 2, 1, t + (j % 5 === 0 ? 0.04 : 0)); } x += w + rng.int(2, 10); }
    else if (k === 'rack') { const w = rng.int(20, 40), h = rng.int(12, 26); for (let y = H - h; y < H; y += 5) fill(x, y, w, 1, t); for (let xx = x; xx < x + w; xx += 6) fill(xx, H - h, 1, h, t); x += w + rng.int(2, 8); }
    else { const w = rng.int(12, 30), h = rng.int(14, H * 0.45); fill(x, H - h, w, h, t - 0.03); for (let j = 3; j < h; j += 4) for (let xx = x + 2; xx < x + w - 1; xx += 3) if (rng.chance(0.15)) put(pc, ramp, xx, H - h + j, t + 0.15); x += w + rng.int(0, 10); }
  }
  return pc;
}
// Sunset cloud bank: banded puffs lit from below by the sun (violet top -> orange underside).
export function genCloud(o = {}) {
  const W = o.w || 160, H = o.h || 50, rng = new RNG(o.seed || 1), seed = o.seed || 1;
  const ramp = (o.ramp || ['#7a3e52', '#9a4e5c', '#c26468', '#e07c6c', '#f8a07a']).map(hex);
  const pc = new PixelCanvas(W, H), blobs = [];
  for (let i = 0; i < (o.puffs || Math.round(W / 12)); i++) { const r = rng.range(H * 0.18, H * 0.45); blobs.push([rng.range(r, W - r), rng.range(r, H - r * 0.6), r]); }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let inside = false, lightV = -1;
    for (const [bx, by, r] of blobs) { const d = Math.hypot(x - bx, (y - by) * 1.3) / r; const n = fbm(x * 0.08, y * 0.12, 3, seed) * 0.5; if (d < 0.75 + n) { inside = true; lightV = Math.max(lightV, (y - by) / r); } }
    if (!inside) continue;
    const t = 0.25 + lightV * 0.45 + (y / H) * 0.35 + (o.bright || 0);
    pc.set(x, y, rampAt(ramp, t, x, y, 0.3), { h: 0.3 });
  }
  return pc;
}

// ------------------------------------------------------------------ registration
const K = (d, ...ks) => ks.map((k) => JSON.stringify(d[k] ?? null)).join(':');
reg('D_boiler', (d) => ({ sprite: cached(`D_boiler:${K(d, 'w', 'h', 'seed', 'rim', 'domeH', 'lamps', 'rimK', 'greeble', 'detail', 'rail')}`, () => genBoiler(d)), z: d.z ?? -20 }));
reg('D_stack', (d) => ({ sprite: cached(`D_stack:${K(d, 'w', 'h', 'seed', 'rim', 'ribbed', 'rust', 'bandStep', 'ladder', 'lamp', 'rimK', 'taper', 'greeble')}`, () => genStack(d)), z: d.z ?? -24 }));
reg('D_pipe', (d) => ({ sprite: cached(`D_pipe:${K(d, 'w', 'h', 'path', 'thick', 'radius', 'flange', 'rim', 'rust')}`, () => genPipe(d)), z: d.z ?? -12 }));
reg('D_gantry', (d) => ({ sprite: cached(`D_gantry:${K(d, 'w', 'h', 'depth', 'slope', 'seed', 'chains', 'legs', 'rim', 'y0', 'cell', 'boxes')}`, () => genGantry(d)), z: d.z ?? -8, anchor: d.anchor || 'tl' }));
reg('D_valve_wheel', (d) => ({ sprite: cached(`D_valve:${d.r || 6}`, () => genValveWheel(d)), z: d.z ?? -4 }));
reg('D_lamp_box', (d) => ({ sprite: cached(`D_lampbox:${d.color || ''}`, () => genLampBox(d)), z: d.z ?? -4,
  lights: d.light === false ? [] : [{ x: d.x, y: d.y - 10, color: d.color || '#ffb070', radius: d.radius || 56, intensity: d.intensity ?? 1.0, z: 14, halo: 0.5, flicker: 0.08, flickerHz: 3, k: 10 }] }));
reg('D_furnace_door', (d) => ({ sprite: cached(`D_furnace:${d.w || 40}:${d.h || 56}`, () => genFurnaceDoor(d)), z: d.z ?? -10,
  lights: d.light === false ? [] : [{ x: d.x, y: d.y - 8, color: '#ff8a40', radius: d.radius || 70, intensity: 1.1, z: 10, halo: 0.6, flicker: 0.15, flickerHz: 6, k: 8 }] }));
reg('D_tank', (d) => ({ sprite: cached(`D_tank:${K(d, 'w', 'h', 'seed', 'rim', 'dark', 'iron')}`, () => genTank(d)), z: d.z ?? -18 }));
reg('D_machine', (d) => ({ sprite: cached(`D_machine:${K(d, 'w', 'h', 'seed', 'rim', 'lamps', 'detail')}`, () => genMachine(d)), z: d.z ?? -14 }));
reg('D_fortress_wall', (d) => ({ sprite: cached(`D_wall:${K(d, 'w', 'h', 'seed', 'doorX', 'doorW', 'doorH', 'rim', 'cornice', 'midCornice')}`, () => genFortressWall(d)), z: d.z ?? -16 }));
reg('D_refinery', (d) => ({ sprite: cached(`D_refinery:${K(d, 'w', 'h', 'seed', 'base')}`, () => genRefinery(d)), z: d.z ?? -40 }));
reg('D_cloud', (d) => ({ sprite: cached(`D_cloud:${K(d, 'w', 'h', 'seed', 'puffs', 'bright', 'ramp')}`, () => genCloud(d)), z: d.z ?? -50 }));
// Small low sun disc (use in a far layer, parallax ~0.01).
reg('D_sun', (d) => ({ sprite: cached(`D_sun:${d.r || 4}`, () => {
  const r = d.r || 4, pc = new PixelCanvas(r * 2 + 1, r * 2 + 1);
  pc.circle(r + 0.5, r + 0.5, r + 0.4, (x, y, u, v) => { const k = 1 - Math.hypot(u, v); const c = mixc(hex('#ffb07a'), hex('#fff0d8'), Math.min(1, k * 1.6)); return c; }, (x, y, u, v) => ({ e: mulc(mixc(hex('#ffb07a'), hex('#fff0d8'), 0.5), 1.2) }));
  return pc;
}), z: -60 }));
