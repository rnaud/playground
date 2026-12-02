// District C room-dressing props (owner: district-C/D builder). Small hand-scale pieces for world rooms:
// wall sconces, laundry lines, fire escapes, crates, market stalls, hanging lanterns/signs, the great bell,
// belfry timbers + louvres, broken rope-bridge remnants, attic beams, lamplighter kit, rain gutters.
// All visual (no bodies) unless noted. Painted procedurally and atlas-cached.
import { PixelCanvas, RNG, makeRamp, hex, mixc, mulc, rampAt, clamp, hash2, valueNoise, cached } from '../../../engine/pixel.js';
import { CP, lancet } from './props.js';
import { wire, cyl, put, glowPx, reg } from './util.js';
export { reg };

const K = (d, ...ks) => ks.map((k) => JSON.stringify(d[k] ?? null)).join(':');
const TIMBER = makeRamp(['#050403', '#120d08', '#22180e', '#352517', '#4a3420', '#5e4630'], 8);
const CLOTH = [hex('#5a2a24'), hex('#2a4a40'), hex('#6a5a3a'), hex('#3a3050'), hex('#7a6a58')];

// Wall sconce: iron bracket + caged sodium lantern. side 'L' = wall on the left (lamp hangs to the right).
function genWallLamp(o) {
  const pc = new PixelCanvas(12, 16), L = o.side !== 'R', f = (x) => (L ? x : 11 - x);
  for (let i = 0; i < 7; i++) put(pc, CP.iron, f(i), 3, 0.7, { h: 0.9 });
  for (let i = 0; i < 4; i++) put(pc, CP.iron, f(i), 4 + i, 0.45, { h: 0.9 });       // diagonal strut
  put(pc, CP.iron, f(0), 2, 0.6); put(pc, CP.iron, f(0), 8, 0.6);
  for (let j = 4; j < 14; j++) for (let i = 5; i <= 9; i++) {
    const frame = i === 5 || i === 9 || j === 4 || j === 13 || j === 8;
    if (frame) put(pc, CP.iron, f(i), j, i === 5 ? 0.75 : 0.4, { h: 0.9 });
    else glowPx(pc, f(i), j, j < 8 ? CP.warmCore : CP.warm, 1.7);
  }
  for (let i = 6; i <= 8; i++) put(pc, CP.iron, f(i), 14, 0.5);
  put(pc, CP.iron, f(7), 15, 0.5);
  pc.computeNormals(1);
  return pc;
}
reg('C_walllamp', (d) => ({ sprite: cached(`C_walllamp:${d.side}`, () => genWallLamp(d)), z: d.z ?? -3, anchor: 'tl',
  x: d.side === 'R' ? d.x - 4 : d.x - 8, y: d.y - 10,
  lights: d.light === false ? [] : [{ x: d.side === 'R' ? d.x : d.x, y: d.y, color: d.color || '#ffbe70', radius: d.radius || 70, intensity: d.intensity ?? 1.0, z: 16, halo: 0.6, flicker: 0.07, flickerHz: 4, shadow: true, k: 10 }] }));

// Laundry line between two points with hanging cloths. o: {w, dy, sag, seed}
function genLaundry(o) {
  const W = o.w || 80, dy = o.dy || 0, sag = o.sag ?? 6, rng = new RNG(o.seed || 1), H = Math.abs(dy) + sag + 16;
  const pc = new PixelCanvas(W + 1, H), y0 = dy < 0 ? -dy : 0;
  wire(pc, 0, y0, W, y0 + dy, sag, { color: '#020a07' });
  for (let x = rng.int(3, 8); x < W - 6; x += rng.int(7, 14)) {
    const t = x / W, yy = Math.round(y0 + dy * t + sag * 4 * t * (1 - t)) + 1, cw = rng.int(4, 8), ch = rng.int(5, 11), c = rng.pick(CLOTH);
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      if (j === ch - 1 && (i + x) % 3 === 0) continue;
      const v = 0.75 + (i === 0 ? 0.25 : i === cw - 1 ? -0.3 : 0) + ((i + j) % 4 === 0 ? -0.1 : 0) - j * 0.02;
      pc.set(x + i, yy + j, mulc(c, v), { h: 0.4 });
    }
    pc.set(x, yy - 1, hex('#2a2a20')); pc.set(x + cw - 1, yy - 1, hex('#2a2a20'));
  }
  pc.computeNormals(0.6);
  return pc;
}
reg('C_laundry', (d) => ({ sprite: cached(`C_laundry:${K(d, 'w', 'dy', 'sag', 'seed')}`, () => genLaundry(d)), z: d.z ?? -8, anchor: 'tl' }));

// Fire escape: iron zigzag stairs with landings + railings bolted to a wall. o: {w, h, flights, seed}
function genFireEscape(o) {
  const W = o.w || 40, H = o.h || 96, n = o.flights || Math.max(2, Math.round(H / 32)), fh = H / n, pc = new PixelCanvas(W, H);
  const P = (x, y, t) => put(pc, CP.iron, x, y, t, { h: 0.9 });
  for (let k = 0; k < n; k++) {
    const y = Math.round(k * fh) + 6, l2r = k % 2 === 0;
    for (let x = 0; x < W; x++) { P(x, y, 0.75); P(x, y + 1, (x & 1) ? 0.2 : 0.5); if (x % 4 === 0) for (let j = 1; j < 6; j++) P(x, y - j, 0.4); P(x, y - 6, 0.6); }
    // stair flight to the next landing
    const y1 = Math.round((k + 1) * fh) + 6; if (k === n - 1) continue;
    const xa = l2r ? 4 : W - 5, xb = l2r ? W - 5 : 4;
    for (let s = 0; s <= 20; s++) { const t = s / 20, x = Math.round(xa + (xb - xa) * t * 0.55 + (l2r ? 0 : 0)), yy = Math.round(y + 2 + (y1 - y - 2) * t); P(x, yy, 0.6); P(x + (l2r ? 1 : -1), yy, 0.35); if (s % 3 === 0) P(x, yy - 1, 0.7); }
    for (let s = 0; s <= 20; s++) { const t = s / 20, x = Math.round(xa + (xb - xa) * t * 0.55), yy = Math.round(y - 5 + (y1 - y - 2) * t); P(x, yy, 0.45); }
  }
  for (let y = 0; y < H; y++) { P(0, y, 0.55); P(W - 1, y, 0.35); }
  pc.computeNormals(1);
  return pc;
}
reg('C_fire_escape', (d) => ({ sprite: cached(`C_fire:${K(d, 'w', 'h', 'flights')}`, () => genFireEscape(d)), z: d.z ?? -12 }));

// Crate stack (wood + iron straps). o: {w, h, seed, n}
function genCrates(o) {
  const rng = new RNG(o.seed || 1), W = o.w || 26, H = o.h || 18, pc = new PixelCanvas(W, H);
  const boxes = []; let x = 0;
  while (x < W - 6) { const bw = Math.min(W - x, rng.int(8, 13)), bh = rng.int(7, 10); boxes.push([x, H - bh, bw, bh]); if (rng.chance(0.5) && bw > 8) { const tw = rng.int(6, bw - 1); boxes.push([x + rng.int(0, bw - tw), H - bh - rng.int(5, 8), tw, rng.int(5, 8)]); } x += bw + rng.int(0, 2); }
  for (const [bx, by, bw, bh] of boxes) for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) {
    if (by + j < 0) continue;
    const edge = i === 0 || j === 0 || i === bw - 1 || j === bh - 1, diag = Math.abs(i - j * bw / bh) < 0.8;
    const t = edge ? (j === 0 ? 0.85 : i === 0 ? 0.7 : 0.25) : diag ? 0.6 : 0.42 + ((j % 3) === 0 ? -0.1 : 0);
    put(pc, TIMBER, bx + i, by + j, t, { h: 0.8 });
  }
  pc.computeNormals(1);
  return pc;
}
reg('C_crates', (d) => ({ sprite: cached(`C_crates:${K(d, 'w', 'h', 'seed')}`, () => genCrates(d)), z: d.z ?? -2 }));

// Market stall: counter, posts, striped awning, hanging lanterns, wares. o: {w, h, seed, color}
function genStall(o) {
  const W = o.w || 56, H = o.h || 46, rng = new RNG(o.seed || 1), pc = new PixelCanvas(W, H);
  const a = hex(o.color || rng.pick(['#5a2a24', '#2a4a40', '#4a3a20'])), b = mixc(a, [200, 180, 140], 0.35);
  for (let y = 4; y < H; y++) { put(pc, TIMBER, 2, y, 0.65); put(pc, TIMBER, 3, y, 0.35); put(pc, TIMBER, W - 4, y, 0.5); put(pc, TIMBER, W - 3, y, 0.3); }
  for (let j = 0; j < 9; j++) for (let x = 0; x < W; x++) { // awning with scalloped hem
    const stripe = Math.floor((x + j * 0.4) / 5) % 2 === 0, hem = j === 8 && (x % 5 === 0 || x % 5 === 4);
    if (hem) continue;
    const c = stripe ? a : b; pc.set(x, j, mulc(c, 0.55 + j * 0.05 + (j === 0 ? 0.25 : 0)), { h: 0.7, n: [0, -0.6] });
  }
  const cy = H - 16; // counter
  for (let y = cy; y < H; y++) for (let x = 1; x < W - 1; x++) put(pc, TIMBER, x, y, y === cy ? 0.85 : y === cy + 1 ? 0.6 : 0.3 + ((x % 9) === 0 ? 0.15 : 0), { h: 0.8 });
  for (let k = 0; k < rng.int(4, 8); k++) { // wares: jars, bundles, lamps
    const wx = rng.int(4, W - 8), ww = rng.int(2, 5), wh = rng.int(2, 6), c = rng.pick([CP.warmDim, hex('#3a5a48'), hex('#5a4030'), hex('#6a6a58')]);
    for (let j = 0; j < wh; j++) for (let i = 0; i < ww; i++) pc.set(wx + i, cy - 1 - j, mulc(c, 0.7 + (i === 0 ? 0.3 : 0)), { h: 0.7 });
  }
  for (const lx of [8, W - 9]) { for (let j = 9; j < 13; j++) put(pc, CP.iron, lx, j, 0.4); for (let j = 13; j < 17; j++) for (let i = -1; i <= 1; i++) glowPx(pc, lx + i, j, j < 15 ? CP.warmCore : CP.warm, 1.5); }
  pc.computeNormals(1);
  return pc;
}
reg('C_stall', (d) => ({ sprite: cached(`C_stall:${K(d, 'w', 'h', 'seed', 'color')}`, () => genStall(d)), z: d.z ?? -6,
  lights: d.light === false ? [] : [{ x: d.x, y: d.y - (d.h || 46) + 14, color: '#ffbe70', radius: 58, intensity: 0.8, z: 14, halo: 0.45, flicker: 0.05, flickerHz: 3, shadow: false }] }));

// Hanging lantern on a chain from a ceiling/beam point. o: {len, color}
function genHangLantern(o) {
  const len = o.len || 16, pc = new PixelCanvas(7, len + 9);
  for (let j = 0; j < len; j++) put(pc, CP.iron, 3, j, (j % 3 === 0) ? 0.7 : 0.4);
  for (let j = 0; j < 8; j++) for (let i = 0; i < 7; i++) {
    const frame = i === 0 || i === 6 || j === 0 || j === 7, cap = j === 0 && (i === 0 || i === 6);
    if (cap) continue;
    if (frame) put(pc, CP.iron, i, len + j, i === 0 ? 0.7 : 0.4, { h: 0.9 });
    else glowPx(pc, i, len + j, j < 4 ? CP.warmCore : hex(o.color || '#e09a48'), 1.6);
  }
  put(pc, CP.iron, 3, len + 8, 0.5);
  pc.computeNormals(1);
  return pc;
}
reg('C_hang_lantern', (d) => ({ sprite: cached(`C_hang:${d.len || 16}:${d.color || ''}`, () => genHangLantern(d)), z: d.z ?? -4, anchor: 'tc',
  lights: d.light === false ? [] : [{ x: d.x, y: d.y + (d.len || 16) + 4, color: d.lightColor || '#ffbe70', radius: d.radius || 54, intensity: d.intensity ?? 0.85, z: 14, halo: 0.5, flicker: 0.06, flickerHz: 3, shadow: d.shadow ?? true, k: 10 }] }));

// Hanging shop/inn sign on a bracket. o: {side, w, h, glow}
function genSign(o) {
  const W = o.w || 14, H = o.h || 10, pc = new PixelCanvas(W + 4, H + 6), L = o.side !== 'R';
  for (let i = 0; i < W + 4; i++) put(pc, CP.iron, i, 1, 0.7, { h: 0.9 });
  put(pc, CP.iron, L ? 0 : W + 3, 0, 0.6); put(pc, CP.iron, L ? 0 : W + 3, 2, 0.6);
  const gx = 2, gy = 5; put(pc, CP.iron, gx + 1, 2, 0.5); put(pc, CP.iron, gx + 1, 3, 0.5); put(pc, CP.iron, gx + W - 2, 2, 0.5); put(pc, CP.iron, gx + W - 2, 3, 0.5);
  const g = o.glow ? hex(o.glow) : null;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const edge = i === 0 || j === 0 || i === W - 1 || j === H - 1;
    if (edge) put(pc, TIMBER, gx + i, gy + j, j === 0 ? 0.85 : 0.55, { h: 0.9 });
    else if (g && hash2(i >> 1, j, W * 7 + H) < 0.45 && j > 1 && j < H - 2 && i > 1 && i < W - 2) pc.set(gx + i, gy + j, mulc(g, 0.5), { h: 0.7, e: mulc(g, 1.2) });
    else put(pc, TIMBER, gx + i, gy + j, 0.3 + ((i + j) % 5 === 0 ? 0.08 : 0), { h: 0.7 });
  }
  pc.computeNormals(1);
  return pc;
}
reg('C_sign', (d) => ({ sprite: cached(`C_sign:${K(d, 'side', 'w', 'h', 'glow')}`, () => genSign(d)), z: d.z ?? -5, anchor: 'tl' }));

// The great bell (belfry). o: {w, h}
function genBell(o) {
  const W = o.w || 64, H = o.h || 66, pc = new PixelCanvas(W, H + 10), cx = W / 2;
  const brass = makeRamp(['#120a04', '#2e1c0a', '#54381a', '#80582a', '#a8783c', '#d0a060', '#f0d090'], 10);
  for (let y = 0; y < H; y++) {
    const v = y / H, hw = (v < 0.12 ? 0.32 + v * 1.2 : v < 0.8 ? 0.46 + (v - 0.12) * 0.12 : 0.54 + Math.pow((v - 0.8) / 0.2, 1.5) * 0.46) * W / 2;
    for (let x = Math.floor(cx - hw); x < Math.ceil(cx + hw); x++) {
      const u = (x + 0.5 - cx) / hw, lip = y > H - 5;
      let t = cyl(u, -0.55, 0.08) * 0.75 + 0.05 + (lip ? 0.15 : 0) + ([Math.round(H * 0.3), Math.round(H * 0.32), Math.round(H * 0.7)].includes(y) ? 0.2 : 0);
      if (valueNoise(x * 0.3, y * 0.2, 4) < 0.3) t -= 0.08; // verdigris-dark patches
      const c = rampAt(brass, t, x, y);
      pc.set(x, y + 10, valueNoise(x * 0.2, y * 0.15, 8) < 0.22 ? mixc(c, hex('#3a8a70'), 0.45) : c, { h: 0.85, n: [u * 0.8, 0] });
    }
  }
  for (let y = 0; y < 10; y++) for (let x = Math.round(cx) - 5; x < Math.round(cx) + 5; x++) put(pc, CP.iron, x, y, (y < 2 ? 0.75 : 0.4) + (x === Math.round(cx) - 5 ? 0.2 : 0), { h: 0.9 }); // crown / yoke
  pc.computeNormals(1);
  return pc;
}
reg('C_bell', (d) => ({ sprite: cached(`C_bell:${d.w || 64}:${d.h || 66}`, () => genBell(d)), z: d.z ?? -14, anchor: 'tc' }));

// Timber frame: posts + cross braces (belfry interior, attic). o: {w, h, bays, seed}
function genTimber(o) {
  const W = o.w || 120, H = o.h || 120, n = o.bays || Math.max(1, Math.round(W / 60)), pc = new PixelCanvas(W, H), bw = W / n, T = 4;
  const beam = (x0, y0, x1, y1) => { const L = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (let s = 0; s <= L; s++) { const x = Math.round(x0 + (x1 - x0) * s / L), y = Math.round(y0 + (y1 - y0) * s / L); for (let k = 0; k < 3; k++) put(pc, TIMBER, x, y + k, k === 0 ? 0.75 : k === 1 ? 0.5 : 0.25, { h: 0.8 }); } };
  for (let k = 0; k <= n; k++) { const x = Math.min(W - T, Math.round(k * bw)); for (let y = 0; y < H; y++) for (let i = 0; i < T; i++) put(pc, TIMBER, x + i, y, i === 0 ? 0.7 : i === T - 1 ? 0.2 : 0.45 + ((y % 23) === 0 ? 0.15 : 0), { h: 0.85 }); }
  for (const y of [0, Math.round(H * 0.5), H - 4]) for (let x = 0; x < W; x++) for (let j = 0; j < 4; j++) put(pc, TIMBER, x, y + j, j === 0 ? 0.8 : j === 3 ? 0.2 : 0.5, { h: 0.85 });
  for (let k = 0; k < n; k++) { const x0 = Math.round(k * bw) + T, x1 = Math.round((k + 1) * bw) - 1; beam(x0, 4, x1, Math.round(H * 0.5) - 3); beam(x1, Math.round(H * 0.5) + 4, x0, H - 7); }
  for (let k = 0; k <= n; k++) { const x = Math.min(W - T, Math.round(k * bw)); for (const y of [2, Math.round(H * 0.5) + 2, H - 2]) put(pc, CP.iron, x + 1, y, 0.8, { h: 1 }); }
  pc.computeNormals(1);
  return pc;
}
reg('C_timber', (d) => ({ sprite: cached(`C_timber:${K(d, 'w', 'h', 'bays')}`, () => genTimber(d)), z: d.z ?? -30 }));

// Belfry louvred opening: pointed arch with slanted slats; glowing smog light through the gaps. o: {w, h}
function genLouvre(o) {
  const W = o.w || 30, H = o.h || 60, pc = new PixelCanvas(W + 6, H + 6);
  lancet(pc, 3, 3, W, H, { glow: '#5cc4ae', frame: CP.wall, grid: 99, emissive: 0.7 });
  for (let y = Math.round(W * 0.5) + 6; y < H + 2; y += 4) for (let x = 4; x < W + 2; x++) if (pc.alpha(x, y)) { put(pc, TIMBER, x, y, 0.55, { h: 0.8 }); put(pc, TIMBER, x, y + 1, 0.25, { h: 0.7 }); }
  const mark = [];
  for (let y = 0; y < H + 6; y++) for (let x = 0; x < W + 6; x++) if (!pc.alpha(x, y) && [[1, 0], [-1, 0], [0, 1], [2, 0], [-2, 0], [0, 2]].some(([a, b]) => pc.alpha(x + a, y + b) > 0)) mark.push(x, y);
  for (let i = 0; i < mark.length; i += 2) put(pc, CP.wall, mark[i], mark[i + 1], 0.55, { h: 0.9 });
  pc.computeNormals(1);
  return pc;
}
reg('C_louvre', (d) => ({ sprite: cached(`C_louvre:${d.w || 30}:${d.h || 60}`, () => genLouvre(d)), z: d.z ?? -20,
  lights: d.light === false ? [] : [{ x: d.x, y: d.y - (d.h || 60) * 0.5, color: '#5cc4ae', radius: d.radius || 80, intensity: d.intensity ?? 0.6, z: 30, halo: 0.35, shadow: false }] }));

// Broken rope-bridge remnant hanging from a point: two ropes with a few planks, swaying (verlet-free: baked).
function genRopeRemnant(o) {
  const len = o.len || 40, rng = new RNG(o.seed || 1), pc = new PixelCanvas(13, len + 4);
  for (let j = 0; j < len; j++) { const s = Math.round(Math.sin(j * 0.09 + (o.seed || 1)) * (j / len) * 2); pc.set(3 + s, j, hex('#3a2a18'), { h: 0.5 }); pc.set(9 + s, j, hex('#2a1e10'), { h: 0.5 }); }
  for (let j = 8; j < len; j += rng.int(9, 15)) { if (rng.chance(0.4)) continue; const s = Math.round(Math.sin(j * 0.09 + (o.seed || 1)) * (j / len) * 2), tilt = rng.pick([-3, -2, 2, 3]); for (let i = 1; i < 12; i++) { put(pc, TIMBER, i + s, j + Math.round(tilt * (i - 6) / 6), 0.7, { h: 0.8 }); put(pc, TIMBER, i + s, j + 1 + Math.round(tilt * (i - 6) / 6), 0.35, { h: 0.7 }); } }
  pc.computeNormals(0.8);
  return pc;
}
reg('C_rope_remnant', (d) => ({ sprite: cached(`C_rope:${d.len || 40}:${d.seed || 1}`, () => genRopeRemnant(d)), z: d.z ?? -6, anchor: 'tc' }));

// Attic roof: sloped rafters + purlins under a pitched roof, as a back-wall piece. o: {w, h}
function genAttic(o) {
  const W = o.w || 448, H = o.h || 64, pc = new PixelCanvas(W, H), cx = W / 2;
  for (let x = 0; x < W; x++) { const top = Math.round(Math.abs(x - cx) / cx * (H - 6)); for (let y = top; y < Math.min(H, top + 5); y++) put(pc, TIMBER, x, y, y === top ? 0.75 : 0.35, { h: 0.85 }); }
  for (let x = 8; x < W; x += 28) { const top = Math.round(Math.abs(x - cx) / cx * (H - 6)); for (let y = top; y < H; y++) for (let i = 0; i < 3; i++) put(pc, TIMBER, x + i, y, i === 0 ? 0.6 : 0.3, { h: 0.8 }); }
  for (let y = 10; y < H; y += 18) for (let x = 0; x < W; x++) { const top = Math.round(Math.abs(x - cx) / cx * (H - 6)); if (y > top + 4) { put(pc, TIMBER, x, y, 0.55, { h: 0.8 }); put(pc, TIMBER, x, y + 1, 0.2, { h: 0.7 }); } }
  pc.computeNormals(1);
  return pc;
}
reg('C_attic', (d) => ({ sprite: cached(`C_attic:${d.w || 448}:${d.h || 64}`, () => genAttic(d)), z: d.z ?? -30, anchor: 'tl' }));

// Lamplighter's kit: leaning ladder, long wick pole, oil can, coiled rope.
function genKit() {
  const pc = new PixelCanvas(30, 40);
  for (let j = 0; j < 38; j++) { const x = 4 + Math.round(j * 0.25); put(pc, TIMBER, x, 39 - j, 0.6); put(pc, TIMBER, x + 6, 39 - j, 0.4); if (j % 5 === 2) for (let i = 1; i < 6; i++) put(pc, TIMBER, x + i, 39 - j, 0.75); }
  for (let j = 0; j < 36; j++) put(pc, CP.iron, 20 - Math.round(j * 0.1), 39 - j, 0.6);
  glowPx(pc, 17, 3, CP.warm, 0.9);
  for (let y = 33; y < 40; y++) for (let x = 22; x < 28; x++) put(pc, CP.iron, x, y, (x === 22 ? 0.7 : 0.4) + (y === 33 ? 0.2 : 0), { h: 0.85 });
  for (let x = 23; x < 27; x++) put(pc, CP.iron, x, 32, 0.6);
  pc.computeNormals(1);
  return pc;
}
reg('C_lamplighter_kit', (d) => ({ sprite: cached('C_kit', genKit), z: d.z ?? -3 }));

// Notice board on posts with pinned papers (lore marker art).
function genNotice() {
  const pc = new PixelCanvas(26, 30);
  for (let y = 6; y < 30; y++) { put(pc, TIMBER, 2, y, 0.6); put(pc, TIMBER, 23, y, 0.35); }
  for (let y = 4; y < 20; y++) for (let x = 0; x < 26; x++) put(pc, TIMBER, x, y, y === 4 ? 0.9 : y === 19 ? 0.2 : 0.4 + ((x + y) % 7 === 0 ? 0.08 : 0), { h: 0.8 });
  for (let y = 0; y < 4; y++) for (let x = 1 + y; x < 25 - y; x++) put(pc, TIMBER, x, 3 - y, y === 3 ? 0.8 : 0.5, { h: 0.85 });
  const papers = [[3, 6, 6, 7], [10, 7, 7, 9], [18, 6, 5, 6], [4, 14, 5, 4], [16, 13, 7, 5]];
  for (const [x, y, w, h] of papers) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) pc.set(x + i, y + j, mulc(hex('#c8c0a0'), 0.55 + (j % 2 ? -0.08 : 0) + (i === 0 ? 0.1 : 0)), { h: 0.6 });
  pc.computeNormals(1);
  return pc;
}
reg('C_notice', (d) => ({ sprite: cached('C_notice', genNotice), z: d.z ?? -4 }));

// Rain gutter drip line along a roof edge (draws a gutter strip; pair with a 'drip' emitter). o: {w}
reg('C_gutter', (d) => ({ sprite: cached(`C_gutter:${d.w || 64}`, () => {
  const W = d.w || 64, pc = new PixelCanvas(W, 4);
  for (let x = 0; x < W; x++) { put(pc, CP.iron, x, 0, 0.75); put(pc, CP.iron, x, 1, 0.5); put(pc, CP.iron, x, 2, 0.25); if (x % 16 === 0) put(pc, CP.iron, x, 3, 0.6); }
  pc.computeNormals(1); return pc;
}), z: d.z ?? -2, anchor: 'tl' }));

// Chimney breast (attic): brick stack with a glowing grate. o: {w, h}
reg('C_chimney_breast', (d) => ({ sprite: cached(`C_breast:${d.w || 40}:${d.h || 120}`, () => {
  const W = d.w || 40, H = d.h || 120, pc = new PixelCanvas(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const row = y >> 2, off = (row & 1) * 4, bx = (x + off) % 8, by = y & 3;
    let t = 0.32 + (bx === 0 || by === 3 ? -0.2 : 0) + (by === 0 ? 0.08 : 0) + (hash2((x + off) >> 3, row, 5) - 0.5) * 0.14 + (x === 0 ? 0.2 : x === W - 1 ? -0.15 : 0);
    if (y > H - 26 && y < H - 4 && x > 8 && x < W - 8) { const g = y > H - 12; if (g && x % 3) { glowPx(pc, x, y, y > H - 8 ? CP.warmCore : CP.warm, 1.3); continue; } t = 0.05; }
    put(pc, CP.wall, x, y, t, { h: 0.6 });
  }
  pc.computeNormals(1); return pc;
}), z: d.z ?? -24, lights: d.light === false ? [] : [{ x: d.x, y: d.y - 12, color: '#ff9a50', radius: 60, intensity: 0.7, z: 10, halo: 0.4, flicker: 0.2, flickerHz: 5, shadow: false }] }));

// Interior back wall (stairwells, belfry, attic): soot-dark brick with pilasters, arched niches / windows,
// string courses, soot gradient from the top. Openings: o.windows = [[x, y, w, h, 'lit'|'dark'|'open'], ...]
// ('open' = transparent pointed arch, the parallax city shows through). o: {w, h, seed, pil (pilaster spacing)}
function genBackWall(o) {
  const W = o.w || 480, H = o.h || 272, seed = o.seed || 1, pc = new PixelCanvas(W, H), ramp = o.ramp || CP.wall, pil = o.pil ?? 96;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const row = y >> 2, off = (row & 1) * 5, bx = (x + off) % 10, by = y & 3;
    let t = 0.3 + (bx === 0 || by === 3 ? -0.16 : 0) + (by === 0 ? 0.05 : 0) + (hash2((x + off) / 10 | 0, row, seed) - 0.5) * 0.12;
    if (pil) { const px = x % pil; if (px < 10) t += px === 0 ? 0.25 : px === 9 ? -0.18 : 0.08 + ((y % 24) === 0 ? 0.12 : 0); }
    if ((y % (o.course || 64)) === 0) t += 0.22; else if ((y % (o.course || 64)) === 1) t -= 0.14;
    t -= Math.max(0, 1 - y / (H * 0.35)) * (o.soot ?? 0.12);
    t += (valueNoise(x * 0.02, y * 0.02, seed) - 0.5) * 0.1;
    put(pc, ramp, x, y, t, { h: 0.5 });
  }
  for (const [wx, wy, ww, wh, kind] of o.windows || []) {
    if (kind === 'open') {
      const r = ww / 2, cx = wx + r;
      for (let y = wy - 3; y < wy + wh + 3; y++) for (let x = wx - 3; x < wx + ww + 3; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - (wy + r), inA = y >= wy + r ? (x >= wx && x < wx + ww && y < wy + wh) : Math.hypot(dx * 0.8, dy) < r * 0.95;
        const inF = y >= wy + r ? (x >= wx - 3 && x < wx + ww + 3 && y < wy + wh + 3) : Math.hypot(dx * 0.8, dy) < r * 0.95 + 3;
        if (inA) pc.erase ? pc.erase(x, y) : null;
        else if (inF) put(pc, ramp, x, y, 0.62 + (dx < 0 ? 0.15 : -0.1), { h: 0.85 });
      }
    } else lancet(pc, wx, wy, ww, wh, { glow: kind === 'lit' ? (o.glow || '#e8c070') : kind === 'green' ? '#b4e09a' : null, frame: ramp });
  }
  pc.computeNormals(1);
  return pc;
}
reg('C_backwall', (d) => ({ sprite: cached(`C_backwall:${K(d, 'w', 'h', 'seed', 'pil', 'windows', 'course', 'soot', 'glow')}`, () => genBackWall(d)), z: d.z ?? -45, anchor: 'tl' }));

// Covered market arcade: stone columns + round arches carrying an upper wall with small windows; arch
// openings are transparent so the parallax city shows through. o: {w, h, span, archTop, seed}
function genArcade(o) {
  const W = o.w || 480, H = o.h || 200, span = o.span || 80, colW = 10, aTop = o.archTop ?? 60, pc = new PixelCanvas(W, H), ramp = CP.wall, seed = o.seed || 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = Math.floor((x + span / 2) / span), cx = k * span, dx = x - cx; // column centred at cx
    const inCol = Math.abs(dx) <= colW / 2;
    const a0 = cx + colW / 2, r = (span - colW) / 2, acx = a0 + r, ady = y - (aTop + r);
    const inArch = !inCol && y > aTop && (y >= aTop + r ? true : Math.hypot(x + 0.5 - acx, ady) < r) && (x > a0 || x < cx - colW / 2);
    // arches for both sides of the column: recompute with nearest arch centre
    const kk = Math.floor(x / span), acx2 = kk * span + span / 2, inA2 = !inCol && y > aTop && (y >= aTop + r ? Math.abs(x + 0.5 - acx2) < r : Math.hypot(x + 0.5 - acx2, y - (aTop + r)) < r);
    if (inA2) continue;
    let t;
    if (inCol) t = cyl(dx / (colW / 2 + 0.5), -0.5, 0.15) * 0.6 + 0.12 + ((y % 20) === 0 ? 0.15 : 0) + (y > H - 8 ? 0.15 : 0);
    else {
      const row = y >> 3, off = (row & 1) * 8, bx = (x + off) % 16, by = y & 7;
      t = 0.34 + (bx === 0 || by === 7 ? -0.18 : 0) + (by === 0 ? 0.06 : 0) + (hash2((x + off) >> 4, row, seed) - 0.5) * 0.12;
      const ar = Math.hypot(x + 0.5 - acx2, y - (aTop + r)); if (y < aTop + r && ar < r + 6) t += ar < r + 2 ? 0.3 : (Math.round(Math.atan2(y - (aTop + r), x - acx2) * 6) & 1) ? 0.12 : 0.02; // voussoirs
      if (y === aTop - 14 || y === aTop - 13) t += y === aTop - 14 ? 0.25 : -0.15;  // impost cornice
    }
    put(pc, ramp, x, y, t, { h: 0.6 });
  }
  for (let x = span / 2 - 6; x < W; x += span) for (const wy of [10, 30]) if (wy + 12 < aTop - 16) { // upper windows
    const lit = hash2(x, wy, seed) < 0.55;
    for (let j = 0; j < 10; j++) for (let i = 0; i < 6; i++) { const fr = i === 0 || i === 5 || j === 0 || j === 9; if (fr) put(pc, ramp, x + i + 3, wy + j, 0.65); else if (lit) glowPx(pc, x + i + 3, wy + j, j > 5 ? CP.warmCore : CP.warm, 1); else pc.set(x + i + 3, wy + j, ramp[0]); }
  }
  pc.computeNormals(1);
  return pc;
}
reg('C_arcade', (d) => ({ sprite: cached(`C_arcade:${K(d, 'w', 'h', 'span', 'archTop', 'seed')}`, () => genArcade(d)), z: d.z ?? -40, anchor: 'tl' }));
