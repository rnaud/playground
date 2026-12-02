// District D room-dressing props (owner: district-C/D builder): lamp posts, caged red wall lamps, bollards,
// hanging chains + hooks, ladles/crucibles, slag glow surfaces, crane rails, sluice wheels, slag buckets,
// sunset grate light shafts, furnace interior wall (D6), catwalk/pipe racks, steam vents.
import { PixelCanvas, RNG, makeRamp, hex, mixc, mulc, rampAt, clamp, hash2, valueNoise, cached } from '../../../engine/pixel.js';
import { DP, rimify, denseGreeble, greeble } from './props.js';
import { reg } from '../C/dress.js';
import { cyl, put, glowPx } from '../C/util.js';

const K = (d, ...ks) => ks.map((k) => JSON.stringify(d[k] ?? null)).join(':');
const backlit = (u, side, amb = 0.36) => { const r = side ? clamp(u * side) : 0; return amb + Math.max(0, 1 - Math.abs(u + 0.25 * side)) * 0.12 + Math.pow(Math.max(0, (r - 0.55) / 0.45), 2) * 0.75; };

// Iron lamp post with a caged amber lantern. o: {h, color}
function genLampPost(o) {
  const h = o.h || 34, pc = new PixelCanvas(11, h + 10), cx = 5, I = DP.iron;
  for (let y = 10; y < h + 10; y++) { put(pc, I, cx, y, 0.5 + (y % 7 === 0 ? 0.25 : 0), { h: 0.85 }); put(pc, I, cx + 1, y, 0.25, { h: 0.8 }); }
  for (let i = -2; i <= 3; i++) { put(pc, I, cx + i, h + 9, 0.45); put(pc, I, cx + i, h + 8, 0.6); }
  for (let j = 0; j < 9; j++) for (let i = -3; i <= 3; i++) {
    const frame = Math.abs(i) === 3 || j === 0 || j === 8 || (i === 0 && j > 1 && j < 7);
    if (frame) put(pc, I, cx + i, 1 + j, i < 0 ? 0.7 : 0.4, { h: 0.9 });
    else glowPx(pc, cx + i, 1 + j, j < 4 ? hex('#fff0c8') : hex(o.color || '#ffb060'), 1.7);
  }
  put(pc, I, cx, 0, 0.7);
  rimify(pc, 1, { depth: 1, top: 0.6, strength: 0.6 });
  pc.computeNormals(1);
  return pc;
}
reg('D_lamppost', (d) => ({ sprite: cached(`D_lamppost:${d.h || 34}:${d.color || ''}`, () => genLampPost(d)), z: d.z ?? -6,
  lights: d.light === false ? [] : [{ x: d.x, y: d.y - (d.h || 34) - 5, color: d.lightColor || '#ffb070', radius: d.radius || 72, intensity: d.intensity ?? 1.0, z: 18, halo: 0.55, flicker: 0.06, flickerHz: 4, shadow: true, k: 10 }] }));

// Caged red status wall lamp. side 'L' = wall on the left.
function genWallLampD(o) {
  const pc = new PixelCanvas(11, 13), L = o.side !== 'R', f = (x) => (L ? x : 10 - x), I = DP.iron;
  for (let j = 1; j < 12; j++) put(pc, I, f(0), j, 0.55, { h: 0.9 });
  for (let i = 1; i < 4; i++) put(pc, I, f(i), 6, 0.6, { h: 0.9 });
  for (let j = 2; j < 11; j++) for (let i = 4; i <= 9; i++) {
    const d = Math.hypot(i - 6.5, j - 6.5); if (d > 4.3) continue;
    const cage = d > 3.2 || i === 6 || j === 6;
    if (cage) put(pc, I, f(i), j, 0.65, { h: 0.95 });
    else glowPx(pc, f(i), j, d < 1.6 ? hex('#ffb0a0') : hex(o.color || '#ff4030'), d < 1.6 ? 2.2 : 1.7);
  }
  pc.computeNormals(1);
  return pc;
}
reg('D_walllamp', (d) => ({ sprite: cached(`D_walllamp:${d.side}:${d.color || ''}`, () => genWallLampD(d)), z: d.z ?? -3, anchor: 'tl',
  x: d.side === 'R' ? d.x - 3 : d.x - 8, y: d.y - 7,
  lights: d.light === false ? [] : [{ x: d.side === 'R' ? d.x + 1 : d.x - 1, y: d.y, color: d.lightColor || '#ff5a40', radius: d.radius || 60, intensity: d.intensity ?? 0.9, z: 14, halo: 0.6, flicker: 0.05, flickerHz: 2, shadow: true, k: 10 }] }));

// Quay bollard / mooring post.
reg('D_bollard', (d) => ({ sprite: cached('D_bollard', () => {
  const pc = new PixelCanvas(10, 12);
  for (let y = 0; y < 12; y++) { const hw = y < 3 ? 5 : y < 5 ? 3 : 4; for (let x = 5 - hw; x < 5 + hw; x++) put(pc, DP.iron, x, y, backlit((x + 0.5 - 5) / hw, 1) + (y === 0 ? 0.2 : 0), { h: 0.85 }); }
  rimify(pc, 1, { depth: 1 }); pc.computeNormals(1); return pc;
}), z: d.z ?? -2 }));

// Hanging chain (static) from a beam with an optional hook. o: {len, hook, seed}
function genChain(o) {
  const len = o.len || 60, pc = new PixelCanvas(9, len + 8), I = DP.iron, sw = o.sway ?? 1.5;
  for (let j = 0; j < len; j++) {
    const s = Math.round(4 + Math.sin(j * 0.04 + (o.seed || 0)) * (j / len) * sw), ph = j % 4;
    if (ph === 0 || ph === 3) put(pc, I, s, j, 0.6, { h: 0.9 }); else { put(pc, I, s - 1, j, 0.5, { h: 0.9 }); put(pc, I, s + 1, j, 0.3, { h: 0.9 }); }
  }
  if (o.hook !== false) { const s = Math.round(4 + Math.sin(len * 0.04 + (o.seed || 0)) * sw); const pts = [[0, 0], [0, 1], [1, 2], [1, 3], [1, 4], [0, 5], [-1, 5], [-2, 4], [-2, 3]]; for (const [a, b] of pts) put(pc, I, s + a, len + b, 0.7, { h: 1 }); }
  rimify(pc, 1, { depth: 1, top: 0.3, strength: 0.6 });
  pc.computeNormals(1);
  return pc;
}
reg('D_chain', (d) => ({ sprite: cached(`D_chain:${K(d, 'len', 'hook', 'seed', 'sway')}`, () => genChain(d)), z: d.z ?? -7, anchor: 'tc' }));

// Ladle / crucible hanging bucket (molten core optional). o: {w, h, molten}
function genLadle(o) {
  const W = o.w || 34, H = o.h || 30, pc = new PixelCanvas(W, H + 14), I = DP.iron, cx = W / 2;
  for (let j = 0; j < 14; j++) { const a = j / 14; put(pc, I, Math.round(2 + a * (cx - 3)), j, 0.55); put(pc, I, Math.round(W - 3 - a * (cx - 3)), j, 0.4); }
  for (let y = 0; y < H; y++) { const v = y / H, hw = (W / 2) * (1 - v * v * 0.35); for (let x = Math.floor(cx - hw); x < Math.ceil(cx + hw); x++) { const u = (x + 0.5 - cx) / hw; put(pc, DP.rust, x, y + 14, backlit(u, 1, 0.3) * 0.9 + (y < 3 ? 0.2 : 0) + (y % 8 === 0 ? 0.1 : 0), { h: 0.8, n: [u * 0.8, 0] }); } }
  if (o.molten) for (let x = 3; x < W - 3; x++) { glowPx(pc, x, 14, DP.ember, 2); glowPx(pc, x, 15, DP.orange, 1.6); }
  rimify(pc, 1, { depth: 2 });
  pc.computeNormals(1);
  return pc;
}
reg('D_ladle', (d) => ({ sprite: cached(`D_ladle:${K(d, 'w', 'h', 'molten')}`, () => genLadle(d)), z: d.z ?? -9, anchor: 'tc',
  lights: d.molten ? [{ x: d.x, y: d.y + 10, color: '#ff8a40', radius: 60, intensity: 0.8, z: 20, halo: 0.6, flicker: 0.12, flickerHz: 3, shadow: false }] : [] }));

// Molten slag surface: emissive animated-looking band laid over spike tiles + lights along it. o: {w, h}
function genSlag(o) {
  const W = o.w || 160, H = o.h || 10, pc = new PixelCanvas(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const n = valueNoise(x * 0.12, y * 0.4, 7) * 0.6 + valueNoise(x * 0.4, y * 0.9, 9) * 0.4;
    const crust = n < 0.4 && y > 1, hot = clamp((n - 0.4) * 2.2 - y * 0.04);
    const c = crust ? mixc(hex('#2a100c'), hex('#5a2012'), n * 2) : y === 0 ? hex('#ffd890') : mixc(hex('#c8361a'), hex('#ff9a3a'), hot);
    pc.set(x, y, mulc(c, crust ? 1 : 0.6), { h: 0.3, e: crust ? mulc(c, 0.3) : mulc(c, y === 0 ? 1.6 : 0.8 + hot * 0.6) });
  }
  return pc;
}
reg('D_slag', (d) => {
  const W = d.w || 160, ls = [];
  for (let x = 40; x < W; x += 90) ls.push({ x: d.x + x, y: d.y - 6, color: '#ff7a30', radius: 110, intensity: 0.9, z: 26, halo: 0.7, flicker: 0.1, flickerHz: 1.5, shadow: false });
  return { sprite: cached(`D_slag:${W}:${d.h || 10}`, () => genSlag(d)), z: d.z ?? 1, anchor: 'tl', lights: d.light === false ? [] : ls };
});

// Crane rail beam with a trolley + hook block. o: {w, trolleyX, len}
function genCrane(o) {
  const W = o.w || 300, pc = new PixelCanvas(W, (o.len || 50) + 30), I = DP.iron;
  for (let x = 0; x < W; x++) { for (let j = 0; j < 10; j++) put(pc, I, x, j, j === 0 ? 0.75 : j === 9 ? 0.6 : j === 1 || j === 8 ? 0.35 : ((x % 12) < 2 ? 0.45 : 0.18), { h: 0.9 }); if (x % 12 === 6) for (let j = 2; j < 8; j++) put(pc, I, x + (j >> 1) - 2, j, 0.5); }
  const tx = o.trolleyX ?? Math.round(W * 0.6);
  for (let j = 10; j < 18; j++) for (let i = -8; i < 8; i++) put(pc, I, tx + i, j, (j === 10 ? 0.7 : 0.35) + (i === -8 ? 0.2 : 0), { h: 0.9 });
  glowPx(pc, tx + 4, 13, DP.red, 2);
  const len = o.len || 50;
  for (let j = 18; j < 18 + len; j++) { put(pc, I, tx - 2, j, 0.45); put(pc, I, tx + 2, j, 0.35); }
  for (let j = 0; j < 8; j++) for (let i = -4; i <= 4; i++) put(pc, I, tx + i, 18 + len + j, (i < 0 ? 0.6 : 0.35) + (j === 0 ? 0.2 : 0), { h: 0.9 });
  const hy = 26 + len, hk = [[0, 0], [0, 1], [1, 2], [1, 3], [0, 4], [-1, 4], [-2, 3]]; for (const [a, b] of hk) put(pc, I, tx + a, hy + b, 0.7);
  rimify(pc, 1, { depth: 1, top: 0.9, strength: 0.8 });
  pc.computeNormals(1);
  return pc;
}
reg('D_crane', (d) => ({ sprite: cached(`D_crane:${K(d, 'w', 'trolleyX', 'len')}`, () => genCrane(d)), z: d.z ?? -26, anchor: 'tl' }));

// Big sluice gate wheel on a stone/iron mount. o: {r}
function genSluiceWheel(o) {
  const r = o.r || 14, S = r * 2 + 3, pc = new PixelCanvas(S, S + 8), c = r + 1;
  for (let j = 0; j < 8; j++) for (let i = -3; i <= 3; i++) put(pc, DP.stone, c + i, S + j, 0.45 + (i < 0 ? 0.15 : 0) + (j === 0 ? 0.2 : 0), { h: 0.8 });
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const d = Math.hypot(x - c, y - c), a = Math.atan2(y - c, x - c);
    const spoke = d < r - 1 && Math.abs(((a / (Math.PI / 4)) % 1 + 1) % 1 - 0.5) > 0.42;
    const handle = d > r - 0.5 && d < r + 1.5 && Math.abs(((a / (Math.PI / 4)) % 1 + 1) % 1 - 0.5) > 0.46;
    if ((d <= r + 0.4 && d >= r - 1.6) || spoke || d < 2.6 || handle) put(pc, DP.rust, x, y, 0.45 + Math.cos(a + 2.3) * 0.32, { h: 0.95, n: [(x - c) / (r + 1), (y - c) / (r + 1)] });
  }
  rimify(pc, 1, { depth: 1, strength: 0.7 });
  return pc;
}
reg('D_sluice_wheel', (d) => ({ sprite: cached(`D_sluicewheel:${d.r || 14}`, () => genSluiceWheel(d)), z: d.z ?? -8 }));

// Slag bucket (on the floor).
reg('D_bucket', (d) => ({ sprite: cached(`D_bucket:${d.molten ? 1 : 0}`, () => {
  const pc = new PixelCanvas(14, 14);
  for (let y = 2; y < 14; y++) { const hw = 6 - (y - 2) * 0.12; for (let x = Math.floor(7 - hw); x < Math.ceil(7 + hw); x++) put(pc, DP.rust, x, y, backlit((x + 0.5 - 7) / hw, 1, 0.3) + (y === 2 ? 0.25 : 0) + (y % 5 === 0 ? 0.1 : 0), { h: 0.8 }); }
  for (let x = 2; x < 12; x++) put(pc, DP.iron, x, 0 + Math.round(Math.abs(x - 7) * 0.3), 0.55);
  if (d.molten) for (let x = 2; x < 12; x++) glowPx(pc, x, 2, DP.orange, 1.6);
  rimify(pc, 1, { depth: 1 }); pc.computeNormals(1); return pc;
}), z: d.z ?? -2 }));

// Sunset light through a grate: slanted bars of warm light (front pass, alpha-dithered). o: {w, h, bars, slope}
// slope < 0 slants the bars to the left going down (light from an east grate); x is then the sprite's left edge.
function genShaft(o) {
  // Solid banded light bars (R2-style #20): per bar a bright #ffb08a core band and a dimmer #7c586c fringe; along
  // the length 3 flat brightness steps; 50% checker only on the band boundaries.
  const W = o.w || 60, H = o.h || 120, slope = o.slope ?? 0.5, bars = o.bars || 4, xo = slope < 0 ? Math.ceil(-H * slope) : 0, pc = new PixelCanvas(W + Math.ceil(H * Math.abs(slope)), H);
  const core = hex(o.color || '#ffb08a'), fringe = hex(o.fringe || '#7c586c'), bw = W / bars, fill = o.fill ?? 0.45;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const lx = x % bw, bwid = bw * fill; if (lx >= bwid) continue;
    const u = lx / bwid, ac = Math.abs(u - 0.5) * 2;                        // 0 centre .. 1 edge
    let across = ac < 0.45 ? 2 : 1; const ea = Math.abs(ac - 0.45) < 0.08;
    let along = y < H * 0.4 ? 3 : y < H * 0.7 ? 2 : 1; const el = Math.abs(y - H * 0.4) < 2 || Math.abs(y - H * 0.7) < 2;
    const chk = ((x + y) & 1) === 0;
    if (ea && chk) across = across === 2 ? 1 : 2;
    if (el && chk) along = Math.max(1, along - 1);
    if (y > H - 3 && chk) continue;
    const k = along / 3, c = across === 2 ? mixc(fringe, core, 0.35 + 0.65 * k) : mixc(fringe, core, 0.15 * k);
    const X = xo + Math.round(x + y * slope);
    pc.set(X, y, mulc(c, 0.75), { h: 0, e: mulc(c, (across === 2 ? 0.55 : 0.3) * (0.5 + 0.5 * k)) });
    const i = (X + y * pc.w) * 4 + 3; pc.albedo[i] = Math.round(255 * (across === 2 ? 1 : 0.5)); // front pass dithers alpha: keep cores solid
  }
  return pc;
}
reg('D_shaft', (d) => ({ sprite: cached(`D_shaft:${K(d, 'w', 'h', 'bars', 'slope', 'color', 'fringe', 'fill')}`, () => genShaft(d)), z: d.z ?? 5, anchor: 'tl', pass: 'front', emissive: d.emissive ?? 1 }));

// Furnace interior back wall (D6 arena): firebrick wall with glowing furnace mouths, pour spouts, slag runnels,
// iron ribs. Large; use as a back-wall piece at parallax ~0.9. o: {w, h, mouths, seed, spouts, ribEvery,
// heat (mouth glow scale, 1), runnels (false hides the glowing base runnels)}
function genFurnaceWall(o) {
  const W = o.w || 900, H = o.h || 420, rng = new RNG(o.seed || 3), pc = new PixelCanvas(W, H);
  const brick = makeRamp(['#2a1414', '#3a1c1a', '#4a2420', '#5c2e28', '#703a30', '#86503c'], 9); // lifted firebrick (R2-style #1)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const row = y >> 3, off = (row & 1) * 8, bx = (x + off) % 16, by = y & 7;
    let t = 0.36 + (bx === 0 || by === 7 ? -0.25 : 0) + (by === 0 ? 0.1 : 0) + (hash2((x + off) >> 4, row, 3) - 0.5) * 0.2 - (y / H) * 0.05;
    t += Math.max(0, 1 - Math.abs(y - H * 0.75) / (H * 0.35)) * 0.12; // heat glow band low
    put(pc, brick, x, y, t, { h: 0.55 });
  }
  // iron ribs + arches
  const ribs = []; for (let x = 0; x < W; x += o.ribEvery || 150) ribs.push(x);
  for (const rx of ribs) for (let y = 0; y < H; y++) for (let i = 0; i < 12; i++) put(pc, DP.iron, rx + i, y, backlit((i + 0.5) / 12 * 2 - 1, 1) * 0.9 + (y % 30 < 2 ? 0.2 : 0), { h: 0.9 });
  for (let k = 0; k + 1 < ribs.length; k++) { const a = ribs[k] + 12, b = ribs[k + 1], cx = (a + b) / 2, r = (b - a) / 2; for (let x = a; x < b; x++) { const u = (x - cx) / r, yy = Math.round(40 - Math.sqrt(Math.max(0, 1 - u * u)) * 30); for (let j = 0; j < 6; j++) put(pc, DP.iron, x, yy + j, j === 5 ? 0.65 : 0.3, { h: 0.9 }); } }
  // furnace mouths (glowing arches) with grates
  const n = o.mouths || 3, heat = o.heat ?? 1;
  for (let k = 0; k < n; k++) {
    const mw = o.mouthW || 70, mh = o.mouthH || 64, mx = Math.round((k + 0.5) * W / n - mw / 2), my = H - mh - 30, r = mw / 2;
    for (let y = my - 10; y < my + mh + 8; y++) for (let x = mx - 10; x < mx + mw + 10; x++) {
      const dx = x + 0.5 - (mx + r), dy = y + 0.5 - (my + r), inA = y >= my + r ? (x >= mx && x < mx + mw && y < my + mh) : Math.hypot(dx, dy) < r;
      const inF = y >= my + r ? (x >= mx - 8 && x < mx + mw + 8 && y < my + mh + 8) : Math.hypot(dx, dy) < r + 8;
      if (inA) { const g = clamp(1 - Math.hypot(dx / r, (y - (my + mh)) / mh) * 0.7); const bar = (x - mx) % 9 < 2 && y > my + r; if (bar) pc.set(x, y, hex('#3a2a20'), { h: 0.7 }); else { const b = g < 0.4 ? 0 : g < 0.72 ? 1 : 2; glowPx(pc, x, y, hex(['#ff7030', '#ffb050', '#fff0c0'][b]), [1.0, 1.25, 1.5][b] * heat); } } // 3 flat bands (R2-style #19)
      else if (inF) put(pc, DP.iron, x, y, 0.35 + (Math.hypot(dx, dy) > r + 6 ? 0.25 : 0) + ((Math.round(Math.atan2(dy, dx) * 5) & 1) ? 0.08 : 0), { h: 0.9 });
    }
  }
  // pour spouts with molten streams
  for (let k = 0; k < (o.spouts ?? 2); k++) {
    const sx = Math.round(W * (0.3 + 0.4 * k)) + rng.int(-30, 30), sy = rng.int(60, 120);
    for (let j = 0; j < 10; j++) for (let i = 0; i < 18 - j; i++) put(pc, DP.rust, sx + i, sy + j, 0.45 + (j === 0 ? 0.25 : 0), { h: 0.9 });
    for (let y = sy + 10; y < H - 30; y++) for (let i = 0; i < 3; i++) glowPx(pc, sx + 14 + i + Math.round(Math.sin(y * 0.2) * 0.6), y, i === 1 ? hex('#ffe0a0') : hex('#ff8a30'), 1.8);
  }
  // runnels near the base
  if (o.runnels !== false) for (let x = 0; x < W; x++) if (valueNoise(x * 0.05, 1, 5) > 0.55) { const y = H - 26 + Math.round(valueNoise(x * 0.1, 2, 6) * 4); glowPx(pc, x, y, hex('#ff7a30'), 1.3); }
  greeble(pc, 0, 0, W, Math.round(H * 0.4), (o.seed || 3) + 11, { rim: 1, density: 0.6 });
  pc.computeNormals(1);
  return pc;
}
reg('D_furnace_wall', (d) => ({ sprite: cached(`D_fwall:${K(d, 'w', 'h', 'mouths', 'seed', 'spouts', 'ribEvery', 'heat', 'runnels', 'mouthW', 'mouthH')}`, () => genFurnaceWall(d)), z: d.z ?? -40, anchor: 'tl' }));

// Pipe rack: stacked horizontal pipes on brackets with valves (wall dressing). o: {w, n, seed}
function genPipeRack(o) {
  const W = o.w || 120, n = o.n || 3, rng = new RNG(o.seed || 1), pc = new PixelCanvas(W, n * 7 + 10);
  let y = 2;
  for (let k = 0; k < n; k++) { const th = rng.int(3, 6); for (let x = 0; x < W; x++) for (let j = 0; j < th; j++) { const u = (j + 0.5) / th * 2 - 1; put(pc, DP.iron, x, y + j, backlit(-u, 1, 0.3) * 0.8 + (x % 24 < 2 ? 0.25 : 0) + (u < -0.5 ? 0.25 : 0), { h: 0.9, n: [0, u * 0.8] }); } y += th + 1; }
  for (let x = 6; x < W; x += 30) for (let j = 0; j < y + 4; j++) put(pc, DP.iron, x, j, 0.55, { h: 0.95 });
  denseGreeble(pc, 0, 0, W, y, (o.seed || 1) + 4, { density: 0.5 });
  rimify(pc, 1, { depth: 1, top: 0.8, strength: 0.7 });
  pc.computeNormals(1);
  return pc;
}
reg('D_pipe_rack', (d) => ({ sprite: cached(`D_rack:${K(d, 'w', 'n', 'seed')}`, () => genPipeRack(d)), z: d.z ?? -11, anchor: 'tl' }));

// Interior back wall for D rooms: riveted iron plates (or ashlar stone with o.stone), vertical I-beam ribs,
// a girder band, sunset slits (emissive) and optional transparent arched windows (the sunset layers show
// through). o: {w, h, seed, stone, ribEvery, slits:[[x,y,w,h]], windows:[[x,y,w,h]], dark}
function genBackWallD(o) {
  const W = o.w || 480, H = o.h || 272, seed = o.seed || 1, pc = new PixelCanvas(W, H), ramp = o.stone ? DP.stone : DP.iron, dk = o.dark ?? 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let t;
    if (o.stone) {
      const row = Math.floor(y / 9), ry = y - row * 9, off = Math.floor(hash2(row, 1, seed) * 18), bw = 14 + Math.floor(hash2(Math.floor((x + off) / 18), row, seed) * 3) * 3, bx = Math.floor((x + off) / bw), rx = (x + off) - bx * bw;
      t = 0.48 + (hash2(bx, row, seed + 2) - 0.5) * 0.2; if (ry === 0 || rx === 0) t = 0.22; else if (ry === 1) t += 0.12; else if (ry === 8) t -= 0.1;
    } else {
      // iron plates #272f38/#2e3844/#3d3f54 (R2-style #1), seams, rivet rows, irregular long rust drips
      const ph = 20, pw = 32, row = Math.floor(y / ph), ry = y - row * ph, off = (row & 1) * 16, bx = Math.floor((x + off) / pw), rx = (x + off) - bx * pw;
      t = 0.4 + (hash2(bx, row, seed) - 0.5) * 0.12; if (ry === 0 || rx === 0) t = 0.2; else if (ry === 1) t += 0.08;
      if ((rx === 3 || rx === pw - 3) && (ry % 5 === 3)) t = 0.62;
      const sc = Math.floor(x / 4), sh = hash2(sc, 11, seed), y0 = Math.floor(hash2(sc, 12, seed) * H), ln = 16 + Math.floor(hash2(sc, 13, seed) * 70);
      if (sh < 0.035 && (x % 4) < 2 && y >= y0 && y < y0 + ln) t = -1 - (y - y0) / ln; // rust drip (fades down)
    }
    t += (valueNoise(x * 0.03, y * 0.03, seed) - 0.5) * 0.08 - dk - (y / H) * 0.06;
    if (t < -0.5 && !o.stone) put(pc, DP.rust, x, y, 0.5 + (t + 1) * 0.3 + 0.1, { h: 0.5 }); else put(pc, ramp, x, y, Math.max(0.18, t), { h: 0.5 });
  }
  const rib = o.ribEvery ?? 120;
  if (rib) for (let rx = Math.round(rib / 2); rx < W; rx += rib) for (let y = 0; y < H; y++) for (let i = 0; i < 10; i++) {
    const flange = i < 2 || i > 7; put(pc, DP.iron, rx + i, y, flange ? (i === 0 ? 0.6 : 0.35) : 0.22 + ((y % 16) === 0 && i === 4 ? 0.5 : 0), { h: 0.9 });
  }
  if (o.girder !== false) { const gy = o.girderY ?? 18; for (let x = 0; x < W; x++) for (let j = 0; j < 12; j++) { const m = (x + j) % 12, m2 = (x - j + 120) % 12; const tt = j === 0 ? 0.7 : j === 11 ? 0.5 : j === 1 || j === 10 ? 0.3 : (m === 0 || m2 === 0) ? 0.45 : -1; if (tt >= 0) put(pc, DP.iron, x, gy + j, tt, { h: 0.9 }); else put(pc, DP.iron, x, gy + j, 0.05, { h: 0.4 }); } }
  for (const [sx, sy, sw, sh] of o.slits || []) for (let y = sy; y < sy + sh; y++) for (let x = sx; x < sx + sw; x++) {
    const fr = x === sx || x === sx + sw - 1 || y === sy || y === sy + sh - 1; const c = mixc(hex('#ff9a7a'), hex('#ffd0a8'), (y - sy) / sh);
    if (fr) put(pc, DP.iron, x, y, 0.55, { h: 0.9 }); else if ((x - sx) % 4 === 0) put(pc, DP.iron, x, y, 0.3, { h: 0.8 }); else glowPx(pc, x, y, c, 1.1);
  }
  for (const [wx, wy, ww, wh] of o.windows || []) {
    const r = ww / 2, cx = wx + r;
    for (let y = wy - 5; y < wy + wh + 5; y++) for (let x = wx - 5; x < wx + ww + 5; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - (wy + r), inA = y >= wy + r ? (x >= wx && x < wx + ww && y < wy + wh) : Math.hypot(dx, dy) < r;
      const inF = y >= wy + r ? (x >= wx - 5 && x < wx + ww + 5 && y < wy + wh + 5) : Math.hypot(dx, dy) < r + 5;
      if (inA) { if ((x - wx) % 12 < 2 || (y - wy) % 16 < 2 && y > wy + r) put(pc, DP.iron, x, y, 0.25, { h: 0.8 }); else pc.erase(x, y); }
      else if (inF) put(pc, o.stone ? DP.stone : DP.iron, x, y, 0.5 + (dx < 0 ? 0.15 : -0.1), { h: 0.9 });
    }
  }
  if (o.greeble) denseGreeble(pc, 0, Math.round(H * 0.15), W, H, seed + 9, { density: o.greeble });
  rimify(pc, 1, { depth: 1, top: 0.5, strength: 0.5 });
  pc.computeNormals(1);
  return pc;
}
reg('D_backwall', (d) => ({ sprite: cached(`D_backwall:${K(d, 'w', 'h', 'seed', 'stone', 'ribEvery', 'slits', 'windows', 'dark', 'girder', 'girderY', 'greeble')}`, () => genBackWallD(d)), z: d.z ?? -45, anchor: 'tl' }));

// Distant slag pour: a tilted crucible lip at the top and a thin molten stream (1-2 px, wavering) falling to a
// small splash glow. Background dressing (thin + dim + fogged) so it doesn't read as a hazard. Anchor 'tc'
// at the lip. o: {len, k (emissive scale, 0.7)}
function genPour(o) {
  const len = o.len || 260, k = o.k ?? 0.7, W = 22, pc = new PixelCanvas(W, len + 12), cx = 12;
  for (let j = 0; j < 7; j++) for (let i = 0; i < 16 - j; i++) put(pc, DP.rust, i + j, j, 0.35 + (j === 0 ? 0.25 : 0), { h: 0.9 });
  glowPx(pc, cx - 1, 6, DP.orange, 1.4 * k); glowPx(pc, cx, 6, DP.orange, 1.6 * k);
  for (let y = 7; y < len; y++) {
    const x = cx + Math.round(Math.sin(y * 0.09 + 1.3) * 0.7 + (y / len) * 1.5), thin = y > len * 0.35;
    glowPx(pc, x, y, hex('#ffd890'), 1.5 * k);
    if (!thin || (y & 3) !== 0) glowPx(pc, x + 1, y, hex('#ff8a30'), 1.1 * k);
  }
  for (let i = -6; i <= 6; i++) for (let j = 0; j < 3; j++) if (Math.abs(i) + j * 2 < 7) glowPx(pc, cx + 1 + i, len + 6 + j, j ? hex('#ff6a20') : hex('#ffb060'), (1.4 - Math.abs(i) * 0.15) * k);
  return pc;
}
reg('D_pour', (d) => ({ sprite: cached(`D_pour:${K(d, 'len', 'k')}`, () => genPour(d)), z: d.z ?? -44, anchor: 'tc',
  lights: d.light === false ? [] : [{ x: d.x, y: d.y + (d.len || 260) + 6, color: '#ff7a30', radius: 60, intensity: 0.5, z: 20, halo: 0.4, flicker: 0.1, flickerHz: 2, shadow: false }] }));

// Floor haze strip (R2-style #1): a low violet band #745364 -> #7c586c with a scalloped top, front pass. Translucency
// comes from the front pass's dithered alpha, so only the thin top band is dithered; the body stays a flat veil.
function genHazeStrip(o) {
  const W = o.w || 480, H = o.h || 14, pc = new PixelCanvas(W, H), seed = o.seed || 1, a = hex('#745364'), b = hex('#7c586c');
  for (let x = 0; x < W; x++) {
    const top = Math.round(1 + (Math.sin(x * 0.11 + seed) * 0.5 + 0.5) * 2 + (valueNoise(x * 0.05, 1, seed) - 0.5) * 2);
    for (let y = Math.max(0, top); y < H; y++) {
      const band = y < top + 1 ? 0 : y < H * 0.6 ? 1 : 2, c = band === 2 ? mixc(a, hex('#28312e'), 0.35) : band === 1 ? a : b;
      pc.set(x, y, c, { h: 0 }); pc.albedo[(x + y * W) * 4 + 3] = [128, 255, 255][band]; // only the crest is dithered
    }
  }
  return pc;
}
reg('D_haze', (d) => ({ sprite: cached(`D_haze:${K(d, 'w', 'h', 'seed')}`, () => genHazeStrip(d)), z: d.z ?? -2, anchor: 'tl' })); // behind actors, in front of the back walls
