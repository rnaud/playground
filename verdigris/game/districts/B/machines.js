// game/districts/B/machines.js — District B dressing props, round 2 (owner: district-B).
// Mechanical lamp engines (replacing the creature-like gargoyle machine), censers, relic shelves, ossuary
// skull walls, hymn boards, bellows, plinths, chains, candle clusters, and the lattice / arch gate binding.
import { PixelCanvas, RNG, makeRamp, hex, mixc, mulc, rampAt, clamp, fbm, hash2, lambert, normalize3, pipe, rock, chain, cached } from '../../../engine/pixel.js';
import { registerProp } from '../../../engine/scene.js';
import { slab, box, rivets, cyl, crack, L_KEY } from './util.js';
import { BPAL, CYAN, genGate, genCandle } from './props.js';

const WARM = { core: hex('#fff2c8'), mid: hex('#ffb070'), edge: hex('#ba6955'), deep: hex('#5a2a1a') };
const key = (n, d, ks) => `${n}:` + ks.map((k) => d[k] ?? '').join(':');
const BRASS = makeRamp(['#0a0806', '#1e160c', '#3a2a16', '#5a4222', '#7c5e30', '#a07c42', '#c8a460'], 10);

// ------------------------------------------------------------------ lamp engine (ref2 top corners)
// Wall-hung machine: riveted wall plate, truss bracket, horizontal boiler tank with gauge, spoked flywheel,
// angled piston + connecting rod, valve pipes, and a caged cyan lamp housing hanging off the bracket end.
// Faces right (mounted on a left wall); flipX for right walls. Returns pc with meta.lamp = [x, y] (lamp centre).
export function genLampEngine(o = {}) {
  const W = o.w || 110, k = W / 110, H = Math.round(104 * k), seed = o.seed || 31, iron = o.ramp || BPAL.dark, rng = new RNG(seed);
  const pc = new PixelCanvas(W, H);
  const S = (v) => Math.round(v * k);
  const P = (pts) => pts.map(([x, y]) => [x * k, y * k]);
  const tex = (x, y) => (hash2(x >> 1, y >> 1, seed) < 0.06 ? -0.08 : 0) + (fbm(x * 0.15, y * 0.15, 2, seed) - 0.5) * 0.1;
  const metal = iron;
  // wall plate (stacked riveted plates)
  slab(pc, P([[0, 0], [16, 0], [16, 104], [0, 104]]), metal, 0.24, { seed, tex });
  for (let y = 4; y < 104; y += 14) { rivets(pc, 1, S(y), S(15), 4, metal); for (let x = 0; x < S(16); x++) pc.tint(x, S(y + 9), 0.6); }
  // top I-beam bracket + truss diagonals
  slab(pc, P([[12, 6], [96, 6], [96, 14], [12, 14]]), metal, 0.44, { seed: seed + 1, tex, hi: 0.3 });
  for (let x = S(14); x < S(95); x++) { pc.tint(x, S(9), 0.62); pc.tint(x, S(10), 0.75); }
  rivets(pc, S(14), S(7), S(80), 6, metal, { off: 3 });
  for (const [x0, x1] of [[16, 40], [40, 64], [64, 88]]) {
    const n = S(x1 - x0);
    for (let i = 0; i <= n; i++) { const x = S(x0) + i, y = S(14) + Math.round(i * S(16) / n); pc.set(x, y, rampAt(metal, 0.5, x, y), { h: 0.8 }); pc.set(x, y + 1, rampAt(metal, 0.22, x, y), { h: 0.7 }); }
  }
  // vertical hanger strut from the beam to the tank
  box(pc, S(54), S(14), S(4), S(10), metal, 0.38, { seed });
  // horizontal boiler tank (cylinder along x, shaded in y) with end caps and bands
  const tx0 = S(18), tx1 = S(62), ty0 = S(24), ty1 = S(44), tcy = (ty0 + ty1) / 2, tr = (ty1 - ty0) / 2;
  for (let y = ty0; y < ty1; y++) for (let x = tx0; x < tx1; x++) {
    const v = (y + 0.5 - tcy) / tr, c = cyl(v, normalize3([-0.3, -0.8, 0.6]));
    let t = 0.14 + Math.pow(c.b, 1.3) * 0.62 + (fbm(x * 0.2, y * 0.2, 2, seed) - 0.5) * 0.08;
    const lx = x - tx0;
    if (lx < 3 || tx1 - x <= 3) t += lx < 1 || tx1 - x <= 1 ? -0.2 : 0.14;          // flanged end caps
    if ((lx - 10) % 12 === 0) t += 0.2; else if ((lx - 10) % 12 === 1) t -= 0.18;   // bands
    if ((lx - 10) % 12 === 0 && Math.abs(y - tcy) < tr - 2 && (y & 1)) t += 0.18;   // band rivets
    pc.set(x, y, rampAt(metal, t, x, y), { h: 0.85, n: [0, c.nx * 0.9] });
  }
  // dome caps
  for (const [cx0, dir] of [[tx0, -1], [tx1 - 1, 1]]) for (let j = -tr + 2; j < tr - 2; j++) for (let i = 1; i <= 3; i++) {
    if (i * i * 4 + j * j > tr * tr) continue; const x = cx0 + dir * i, y = Math.round(tcy + j);
    pc.set(x, y, rampAt(metal, 0.3 + (dir < 0 ? 0.15 : -0.05) - Math.abs(j) / tr * 0.15, x, y), { h: 0.8 });
  }
  // pressure gauge on the tank (brass ring, pale face, needle)
  const gx = S(30), gy = Math.round(tcy) - 1, gr = Math.max(3, S(5));
  for (let j = -gr - 1; j <= gr + 1; j++) for (let i = -gr - 1; i <= gr + 1; i++) {
    const d = Math.hypot(i, j); if (d > gr + 0.6) continue;
    const c = d > gr - 1 ? rampAt(BRASS, 0.55 - j / gr * 0.3, gx + i, gy + j) : mixc(hex('#7ea898'), hex('#2a4a40'), clamp((j + gr) / (2 * gr), 0, 1) * 0.6);
    pc.set(gx + i, gy + j, c, { h: 0.95 });
  }
  for (let s = 0; s < gr - 1; s++) pc.set(gx + Math.round(s * 0.7), gy - Math.round(s * 0.7), hex('#1a0806'));
  // pipes: two down from the top beam into the tank, one from the tank to the piston, a valve wheel
  pipe(pc, S(24), S(14), S(10), Math.max(3, S(4)), { ramp: metal.slice(2, 11), flange: 6, light: L_KEY, rivets: false });
  pipe(pc, S(40), 0, S(24), Math.max(3, S(4)), { ramp: metal.slice(2, 11), flange: 8, light: L_KEY, rivets: false });
  pipe(pc, S(20), S(44), S(46), Math.max(3, S(4)), { ramp: metal.slice(2, 11), flange: 12, light: L_KEY, rivets: false });
  const vx = S(48), vy = S(18), vr = Math.max(3, S(5));
  for (let a = 0; a < Math.PI * 2; a += 0.04) pc.set(Math.round(vx + Math.cos(a) * vr), Math.round(vy + Math.sin(a) * vr), rampAt(BRASS, a > Math.PI ? 0.75 : 0.4, 0, 0), { h: 1 });
  for (let s = -vr; s <= vr; s++) { pc.set(vx + s, vy, rampAt(BRASS, 0.5, 0, 0), { h: 1 }); pc.set(vx, vy + s, rampAt(BRASS, 0.45, 0, 0), { h: 1 }); }
  // spoked flywheel
  const fx = S(36), fy = S(72), fr = S(17);
  for (let y = Math.floor(fy - fr - 3); y <= fy + fr + 3; y++) for (let x = Math.floor(fx - fr - 3); x <= fx + fr + 3; x++) {
    const dx = x + 0.5 - fx, dy = y + 0.5 - fy, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    const tooth = Math.cos(a * 16) > 0.35 && d > fr && d <= fr + 2.2;
    const rim = d > fr - 3.2 && d <= fr, hub = d < Math.max(3, S(4.5));
    const spoke = d < fr - 3 && Math.abs(Math.sin((a + 0.2) * 3)) * d < 1.6;
    if (!(tooth || rim || hub || spoke)) continue;
    let t = 0.32 + lambert(dx / fr, dy / fr, 0.6, L_KEY) * 0.3;
    if (rim) t += d > fr - 1 ? -0.12 : d < fr - 2.2 ? -0.08 : 0.16;
    if (hub) t = d < 1.5 ? 0.06 : 0.55;
    if (tooth) t -= 0.05;
    pc.set(x, y, rampAt(metal, t, x, y), { h: 0.85 });
  }
  // crank pin + connecting rod to the crosshead, angled piston cylinder from the tank
  const cpx = fx + Math.round(fr * 0.55), cpy = fy - Math.round(fr * 0.35);
  const chx = S(84), chy = S(74);
  const rod = (x0, y0, x1, y1, w, tone) => {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
    slab(pc, [[x0 + nx * w, y0 + ny * w], [x1 + nx * w, y1 + ny * w], [x1 - nx * w, y1 - ny * w], [x0 - nx * w, y0 - ny * w]], metal, tone, { seed, noise: 0.05, hi: 0.25, lo: 0.3 });
  };
  rod(cpx, cpy, chx, chy, Math.max(1.2, 1.6 * k), 0.5);
  rod(S(58), S(44), S(82), S(66), Math.max(3, 4.5 * k), 0.36);                 // piston cylinder
  rod(S(76), S(60), chx, chy, Math.max(1, 1.2 * k), 0.75);                     // polished piston rod
  for (let s = 0; s < 3; s++) { const t = 0.2 + s * 0.3, x = Math.round(S(58) + (S(82) - S(58)) * t), y = Math.round(S(44) + (S(66) - S(44)) * t); pc.tint(x, y, 1.5); pc.tint(x + 1, y - 1, 1.3); }
  box(pc, chx - S(4), chy - S(3), S(8), S(6), metal, 0.48, { seed });           // crosshead block
  for (const [x, y] of [[cpx, cpy], [chx, chy]]) { pc.set(x, y, rampAt(BRASS, 0.85, 0, 0), { h: 1 }); pc.tint(x + 1, y + 1, 0.5); }
  // crosshead slide rail down to a floor bracket
  box(pc, S(80), S(78), S(9), S(4), metal, 0.4, { seed });
  for (let y = S(82); y < S(96); y++) { pc.set(S(83), y, rampAt(metal, 0.45, 0, y), { h: 0.8 }); pc.set(S(86), y, rampAt(metal, 0.25, 0, y), { h: 0.8 }); }
  // lamp: chain from the beam end, caged housing with cyan glass and a finial
  const lx = S(96), lt = S(16);
  chain(pc, lx, lt, S(14), { dark: '#020604', mid: '#10221d', hi: '#30564c' });
  const hx0 = lx - S(8), hy0 = lt + S(14), hw = S(16), hh = S(22);
  slab(pc, [[hx0 - 1, hy0 + 3], [hx0 + 3, hy0], [hx0 + hw - 3, hy0], [hx0 + hw + 1, hy0 + 3]], metal, 0.5, { seed, hi: 0.3 });   // hood
  box(pc, hx0, hy0 + 3, hw, hh - 6, metal, 0.32, { seed, bevel: 1 });
  for (let y = hy0 + 5; y < hy0 + hh - 5; y++) for (let x = hx0 + 2; x < hx0 + hw - 2; x++) {
    const lxp = x - hx0 - 2, gw = hw - 4, bar = lxp === Math.floor(gw / 2) || (y - hy0) % 6 === 2;
    const v = 1 - Math.abs(lxp + 0.5 - gw / 2) / (gw / 2);
    const c = bar ? metal[3] : v > 0.6 ? CYAN.core : v > 0.25 ? CYAN.mid : CYAN.edge;
    pc.set(x, y, c, bar ? { h: 0.9 } : { e: mulc(c, 1.0), h: 0.5 });
  }
  box(pc, hx0 + 1, hy0 + hh - 3, hw - 2, 3, metal, 0.42, { seed });
  for (let j = 0; j < S(5); j++) { const w = Math.max(0, S(3) - Math.floor(j / 2)); for (let i = -w; i <= w; i++) pc.set(lx + i, hy0 + hh + j, rampAt(metal, i < 0 ? 0.5 : 0.25, 0, 0), { h: 0.8 }); }
  // grime specks
  for (let n = 0; n < 90 * k * k; n++) { const x = rng.int(0, W - 1), y = rng.int(0, H - 1); pc.tint(x, y, 0.75); }
  pc.computeNormals(1);
  pc.meta = { lamp: [lx, hy0 + hh / 2] };
  return pc;
}

// ------------------------------------------------------------------ censer on a chain
export function genCenser(o = {}) {
  const len = o.len || 60, W = 13, H = len + 16, pc = new PixelCanvas(W, H), cx = 6;
  chain(pc, cx, 0, len, { dark: '#020604', mid: '#183029', hi: '#467468' });
  for (let j = 0; j < 4; j++) for (let i = -2 - j; i <= 2 + j; i++) pc.set(cx + i, len + j, rampAt(BRASS, i < 0 ? 0.6 : 0.3, 0, 0), { h: 0.9 });
  for (let j = 4; j < 13; j++) {
    const hw = Math.round(5.5 - Math.abs(j - 7) * 0.5);
    for (let i = -hw; i <= hw; i++) {
      const u = i / (hw + 0.5), c = cyl(u);
      const slit = (j === 6 || j === 7) && Math.abs(i) < hw && (i & 1) === 0;
      if (slit) { const e = j === 7 ? WARM.mid : WARM.edge; pc.set(cx + i, len + j, e, { e: mulc(e, 1.3) }); continue; }
      pc.set(cx + i, len + j, rampAt(BRASS, 0.15 + c.b * 0.65, cx + i, len + j), { h: 0.8, n: [c.nx, 0] });
    }
  }
  for (let j = 13; j < 16; j++) pc.set(cx, len + j, rampAt(BRASS, 0.4, 0, 0));
  pc.computeNormals(0.8);
  return pc;
}

// ------------------------------------------------------------------ relic shelves (B6)
export function genShelf(o = {}) {
  const W = o.w || 96, H = o.h || 110, seed = o.seed || 61, rng = new RNG(seed), ramp = BPAL.stone, wood = makeRamp(['#050302', '#120c08', '#24180e', '#3a2816', '#543c22', '#6e5030'], 10);
  const pc = new PixelCanvas(W, H), rows = o.rows || 3;
  // carved stone frame + dark recess
  box(pc, 0, 0, W, H, ramp, 0.3, { seed, hi: 0.25, lo: 0.3 });
  box(pc, 4, 6, W - 8, H - 10, BPAL.dark, 0.14, { seed: seed + 1, hi: -0.1, lo: -0.15, noise: 0.06 });
  for (let x = 0; x < W; x++) for (let j = 0; j < 5; j++) pc.set(x, j, rampAt(ramp, [0.6, 0.45, 0.3, 0.38, 0.2][j], x, j), { h: 0.9, n: [0, j === 0 ? -0.8 : 0] });
  const rh = Math.floor((H - 12) / rows);
  for (let r = 0; r < rows; r++) {
    const sy = 6 + (r + 1) * rh - 3;
    for (let x = 4; x < W - 4; x++) { pc.set(x, sy, rampAt(wood, 0.7, x, sy), { h: 0.9, n: [0, -0.8] }); pc.set(x, sy + 1, rampAt(wood, 0.42, x, sy), { h: 0.8 }); pc.set(x, sy + 2, rampAt(wood, 0.2, x, sy), { h: 0.7 }); }
    // boxes, urns, scroll bundles, skull, books
    let x = 6;
    while (x < W - 10) {
      const kind = rng.pick(['box', 'box', 'urn', 'scroll', 'book', 'skull', 'gap']);
      if (kind === 'gap') { x += rng.int(3, 8); continue; }
      if (kind === 'box') { const w = rng.int(9, 16), h = rng.int(6, Math.min(14, rh - 6)); box(pc, x, sy - h, w, h, rng.chance(0.5) ? BRASS : wood, rng.range(0.35, 0.5), { seed: seed + x, hi: 0.25 }); for (let i = 1; i < w - 1; i++) pc.tint(x + i, sy - h + 2, 0.6); if (rng.chance(0.5)) pc.set(x + (w >> 1), sy - (h >> 1), rampAt(BRASS, 0.9, 0, 0), { h: 1 }); x += w + rng.int(1, 3); }
      else if (kind === 'urn') { const h = rng.int(8, Math.min(14, rh - 5)); for (let j = 0; j < h; j++) { const f = j / h, hw = Math.round(1.5 + 3 * Math.sin(Math.PI * Math.min(1, f * 1.15))); for (let i = -hw; i <= hw; i++) { const c = cyl(i / (hw + 0.5)); pc.set(x + 4 + i, sy - h + j, rampAt(ramp, 0.15 + c.b * 0.6, 0, 0), { h: 0.8, n: [c.nx, 0] }); } } x += 10; }
      else if (kind === 'scroll') { for (let s = 0; s < 3; s++) for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) pc.set(x + i, sy - 3 - s * 3 + j, mixc(hex('#a89a78'), hex('#3a3224'), j / 2 + (i === 0 ? 0.3 : 0)), { h: 0.7 }); x += 11; }
      else if (kind === 'book') { const n = rng.int(2, 5); for (let b = 0; b < n; b++) { const h = rng.int(8, Math.min(13, rh - 5)), c0 = rng.pick([hex('#3a1a14'), hex('#14302a'), hex('#2a2a14')]); for (let j = 0; j < h; j++) for (let i = 0; i < 3; i++) pc.set(x + b * 3 + i, sy - h + j, mulc(c0, i === 0 ? 1.4 : i === 2 ? 0.6 : 1), { h: 0.7 }); } x += n * 3 + 2; }
      else { for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) { const d = Math.hypot(i - 3, (j - 3) * 1.1); if (d > 3.6) continue; let c = mixc(hex('#a8a088'), hex('#3a382c'), clamp((i + j) / 12, 0, 1)); if ((j === 3 && (i === 2 || i === 4)) || (j === 5 && i === 3)) c = hex('#0a0806'); pc.set(x + i, sy - 7 + j, c, { h: 0.8 }); } x += 9; }
    }
  }
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ ossuary skull wall (B3 niches)
export function genSkullWall(o = {}) {
  const W = o.w || 80, H = o.h || 60, seed = o.seed || 71, rng = new RNG(seed), pc = new PixelCanvas(W, H);
  const bone = makeRamp(['#06100c', '#14241c', '#2a3a30', '#46564a', '#6a7868', '#98a28c', '#c4c8b0'], 10);
  // packed long bones as horizontal courses with skull rows between
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) pc.set(x, y, rampAt(bone, 0.08, x, y), { h: 0.2 });
  let y = 0, row = 0;
  while (y < H) {
    if (row % 2 === 0) {           // bone ends (round knobs)
      for (let x = (row & 2) ? 2 : 0; x < W; x += 4) for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        const d = Math.hypot(i - 1.5, j - 1.5); if (d > 1.9) continue;
        pc.set(x + i, y + j, rampAt(bone, 0.45 + (1.5 - i) * 0.08 + (1.5 - j) * 0.08 + rng.range(-0.06, 0.06), x + i, y + j), { h: 0.6 });
      }
      y += 4;
    } else {                       // skulls
      for (let x = rng.int(0, 3); x < W - 6; x += rng.int(8, 10)) {
        for (let j = 0; j < 9; j++) for (let i = 0; i < 8; i++) {
          const d = Math.hypot((i - 3.5) / 3.8, (j - (j < 6 ? 4 : 5)) / (j < 6 ? 4.2 : 3)); if (d > 1) continue;
          let t = 0.35 + (3.5 - i) * 0.05 + (4 - j) * 0.04 + rng.range(-0.04, 0.04);
          if (j === 4 && (i === 2 || i === 5)) t = 0.02; if (j === 5 && (i === 2 || i === 5 || i === 1 || i === 6)) t = 0.08;
          if (j === 6 && i === 3) t = 0.04; if (j === 8 && (i & 1)) t = 0.1;
          pc.set(x + i, y + j, rampAt(bone, t, x + i, y + j), { h: 0.8 });
        }
      }
      y += 9;
    }
    row++;
  }
  pc.computeNormals(0.8);
  return pc;
}

// ------------------------------------------------------------------ hymn board (B4/B5)
export function genHymnBoard(o = {}) {
  const W = o.w || 30, H = o.h || 40, seed = o.seed || 81, rng = new RNG(seed), wood = makeRamp(['#040302', '#100a06', '#20160c', '#342414', '#4c361e', '#66492a'], 10);
  const pc = new PixelCanvas(W, H);
  slab(pc, [[0, 6], [W / 2, 0], [W, 6], [W, H], [0, H]], wood, 0.42, { seed, hi: 0.3 });
  box(pc, 3, 9, W - 6, H - 13, wood, 0.18, { seed: seed + 1, hi: -0.1, lo: -0.1, noise: 0.05 });
  for (let r = 0; r < 4; r++) { const yy = 12 + r * Math.floor((H - 17) / 4); let x = 5; while (x < W - 6) { const w = rng.int(2, 4); for (let i = 0; i < w; i++) pc.set(x + i, yy, hex('#b8a882'), { h: 0.6 }); for (let i = 0; i < w; i++) pc.set(x + i, yy + 1, hex('#6a5e48'), { h: 0.6 }); x += w + 2; } }
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ bellows column (B5)
export function genBellows(o = {}) {
  const W = o.w || 36, H = o.h || 140, seed = o.seed || 91, pc = new PixelCanvas(W, H), cx = W / 2;
  const leather = makeRamp(['#040806', '#0a1610', '#12241a', '#1c3426', '#284836', '#386050'], 10), metal = BPAL.iron;
  for (let y = 0; y < H; y++) {
    const ph = (y % 10) / 10, isRing = y % 10 < 2;
    const hw = isRing ? W / 2 : W / 2 - 3 - Math.sin(ph * Math.PI) * 4;
    for (let x = Math.floor(cx - hw); x < cx + hw; x++) {
      const u = (x + 0.5 - cx) / hw, c = cyl(u);
      let t = 0.12 + Math.pow(c.b, 1.3) * 0.65;
      if (isRing) { t += y % 10 === 0 ? 0.25 : -0.05; if ((x % 6) === 2 && y % 10 === 1) t += 0.3; }
      else t += (ph < 0.5 ? 0.1 : -0.12);
      pc.set(x, y, rampAt(isRing ? metal : leather, t, x, y), { h: 0.8, n: [c.nx, isRing ? 0 : (ph < 0.5 ? -0.4 : 0.4)] });
    }
  }
  pc.computeNormals(0.6);
  return pc;
}

// ------------------------------------------------------------------ reliquary plinth
export function genPlinth(o = {}) {
  const W = o.w || 40, H = o.h || 34, seed = o.seed || 101, ramp = BPAL.stone, pc = new PixelCanvas(W, H);
  const tex = (x, y) => (fbm(x * 0.15, y * 0.15, 2, seed) - 0.5) * 0.16;
  box(pc, 0, 0, W, 5, ramp, 0.5, { seed, tex, hi: 0.3 });
  box(pc, 4, 5, W - 8, H - 11, ramp, 0.34, { seed: seed + 1, tex });
  box(pc, 1, H - 6, W - 2, 6, ramp, 0.42, { seed: seed + 2, tex, hi: 0.25 });
  for (let y = 9; y < H - 9; y++) { pc.tint(8, y, 0.55); pc.tint(W - 9, y, 1.3); }
  for (let x = 8; x < W - 8; x++) { pc.tint(x, 9, 0.55); pc.tint(x, H - 9, 1.3); }
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ copper seal medallion (B6 lore wall)
export function genSeal(o = {}) {
  const R = o.r || 12, W = R * 2 + 3, pc = new PixelCanvas(W, W), c = W / 2;
  const cu = makeRamp(['#0a1410', '#1a3a30', '#2f6a5a', '#4f9a80', '#8fd6b8', '#c8a460'], 10);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const dx = x + 0.5 - c, dy = y + 0.5 - c, d = Math.hypot(dx, dy); if (d > R) continue;
    let t = 0.35 + lambert(dx / R, dy / R, 0.6, L_KEY) * 0.4;
    if (d > R - 2) t += d > R - 1 ? -0.1 : 0.2;
    // lantern in a closed hand: lantern box + arc of fingers
    if (Math.abs(dx) < 3 && dy > -5 && dy < 3) t = Math.abs(dx) < 2 && dy > -3 && dy < 2 ? 0.95 : 0.2;
    if (d > 5 && d < 7 && dy > -2) t = 0.6 + (Math.round(Math.atan2(dy, dx) * 4) & 1) * 0.15;
    pc.set(x, y, rampAt(cu, t, x, y), { h: 0.9, n: [dx / R * 0.6, dy / R * 0.6] });
  }
  pc.computeNormals(0.6);
  return pc;
}

// ------------------------------------------------------------------ lattice gate (B1): rectangular iron grid, cog lock
export function genLatticeGate(o = {}) {
  const W = o.w || 16, H = o.h || 144, iron = BPAL.stone.slice(3), pc = new PixelCanvas(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let t = -1, n = [0, 0];
    if (x < 2 || x >= W - 2) { t = x === 0 || x === W - 2 ? 0.55 : 0.3; n = [x < 2 ? -0.5 : 0.5, 0]; }
    else if ((x - 2) % 4 === 0) { t = 0.45; n = [-0.4, 0]; }
    else if (y % 12 === 0) { t = 0.6; n = [0, -0.7]; } else if (y % 12 === 1) t = 0.25;
    else { const m = y % 12, xl = (x - 2) % 4; if (xl === Math.floor(m / 3) % 4 || xl === 3 - Math.floor(m / 3) % 4) t = 0.36; }
    if (t >= 0) pc.set(x, y, rampAt(iron, t, x, y), { h: 0.8, n });
  }
  for (let y = 6; y < H; y += 24) { pc.set(W >> 1, y, CYAN.mid, { e: mulc(CYAN.mid, 0.5), h: 1 }); }
  // spear points at the bottom
  for (let x = 2; x < W - 1; x += 4) for (let j = 0; j < 3; j++) pc.set(x, H - 1 - j, rampAt(iron, 0.7 - j * 0.1, 0, 0), { h: 0.9 });
  pc.computeNormals(1);
  return pc;
}
export function genCogLock(o = {}) {
  const R = o.r || 9, W = R * 2 + 6, pc = new PixelCanvas(W, W), c = W / 2;
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const dx = x + 0.5 - c, dy = y + 0.5 - c, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    const tooth = Math.cos(a * 10) > 0.3 && d <= R + 2.4 && d > R;
    if (!(d <= R || tooth)) continue;
    let t = 0.35 + lambert(dx / R, dy / R, 0.6, L_KEY) * 0.35;
    if (d < 2.5) t = 0.08; else if (d < 4) t = 0.6; else if (Math.abs(d - R * 0.7) < 0.7) t -= 0.2;
    if (Math.abs(Math.sin(a * 3)) * d < 1.2 && d > 4 && d < R - 2) t += 0.15;
    pc.set(x, y, rampAt(BRASS, t, x, y), { h: 0.95 });
  }
  pc.computeNormals(0.8);
  return pc;
}

// ------------------------------------------------------------------ registrations
registerProp('B_lamp_engine', (d) => {
  const sprite = cached(key('B_lampeng', d, ['w', 'seed']), () => genLampEngine(d));
  const anchor = d.anchor || 'tc';
  const x0 = anchor === 'tl' ? d.x : d.x - Math.floor(sprite.w / 2), y0 = anchor === 'tl' || anchor === 'tc' ? d.y : d.y - sprite.h;
  const [lx, ly] = sprite.lamp || [sprite.w * 0.87, sprite.h * 0.4];
  const wx = x0 + (d.flipX ? sprite.w - 1 - lx : lx), wy = y0 + ly;
  return { sprite, z: d.z ?? -10, anchor,
    lights: d.light === false ? [] : [
      { x: wx, y: wy, color: '#5ef0e8', radius: d.radius || 90, intensity: d.intensity ?? 1.1, z: 12, halo: 0, k: 8, flicker: 0.05, flickerHz: 2.5 },
      { x: wx, y: wy, color: '#5ef0e8', radius: 26, intensity: 1, z: 30, halo: 0.9, shadow: false },
    ] };
});
// Keep the old name pointing at the new mechanical design (rooms + showcase used B_gargoyle_machine).
registerProp('B_gargoyle_machine', (d) => ({ sprite: cached(key('B_lampeng', d, ['w', 'seed']), () => genLampEngine(d)), z: d.z ?? -10, anchor: d.anchor || 'tc' }));

registerProp('B_censer', (d) => {
  const sprite = cached(key('B_censer', d, ['len']), () => genCenser(d));
  const len = d.len || 60;
  let sw = 0;
  return { sprite, z: d.z ?? -4, anchor: 'tc',
    lights: [{ x: d.x, y: d.y + len + 8, color: '#ff9c56', radius: d.radius || 44, intensity: d.intensity ?? 0.9, z: 8, halo: 0.6, flicker: 0.3, flickerHz: 6, shadow: false }],
    update(dt, t) { sw = Math.round(Math.sin(t * 0.9 + d.x * 0.01) * 1.2); },
    draw(r) { r.sprite(sprite, d.x - 6 + sw, d.y, { z: d.z ?? -4, occluder: false }); },
  };
});
registerProp('B_shelf', (d) => ({ sprite: cached(key('B_shelf', d, ['w', 'h', 'seed', 'rows']), () => genShelf(d)), z: d.z ?? -14 }));
registerProp('B_skulls', (d) => ({ sprite: cached(key('B_skulls', d, ['w', 'h', 'seed']), () => genSkullWall(d)), z: d.z ?? -15, anchor: d.anchor || 'bc' }));
registerProp('B_hymnboard', (d) => ({ sprite: cached(key('B_hymn', d, ['w', 'h', 'seed']), () => genHymnBoard(d)), z: d.z ?? -9 }));
registerProp('B_bellows', (d) => ({ sprite: cached(key('B_bellows', d, ['w', 'h', 'seed']), () => genBellows(d)), z: d.z ?? -17 }));
registerProp('B_plinth', (d) => ({ sprite: cached(key('B_plinth', d, ['w', 'h', 'seed']), () => genPlinth(d)), z: d.z ?? -7 }));
registerProp('B_seal', (d) => ({ sprite: cached(key('B_seal', d, ['r']), () => genSeal(d)), z: d.z ?? -12 }));
registerProp('B_chain', (d) => ({ sprite: cached(key('B_chain', d, ['len']), () => { const pc = new PixelCanvas(3, d.len || 60); chain(pc, 1, 0, d.len || 60, { dark: '#010302', mid: '#10221d', hi: '#30564c' }); return pc; }), z: d.z ?? -8, anchor: 'tc' }));
// Candle cluster: n candles spread over w px sharing one warm light.
registerProp('B_candles', (d) => {
  const n = d.n || 3, w = d.w || 16, spr = cached('B_candle', genCandle);
  const rng = new RNG(d.seed || 7), xs = Array.from({ length: n }, (_, i) => Math.round(d.x - w / 2 + (n === 1 ? w / 2 : i * w / (n - 1)) + rng.range(-1, 1)));
  const ys = xs.map(() => rng.int(0, 3));
  return { z: d.z ?? 4,
    lights: [{ x: d.x, y: d.y - 8, color: '#ff9c56', radius: d.radius || 64, intensity: d.intensity ?? 1.3, z: 6, halo: 0.8, flicker: 0.3, flickerHz: 9, k: 10 }],
    draw(r) { for (let i = 0; i < n; i++) r.sprite(spr, xs[i] - 3, d.y - 11 - ys[i], { z: d.z ?? 4, occluder: false }); },
  };
});

// ------------------------------------------------------------------ gates bound to room gates
// Systems spawns one Gate entity per room.gates[i] with key `${roomId}:${i}` and its own grate art.
// Our props bind to it by index (`gate: i`), mirror its open animation, and (replaceArt, default true) take
// over drawing so the district art shows instead of the generic grate. setOpen(v) also works standalone.
function bindGate(d, scene, st) {
  if (st.ent || d.gate === undefined || !scene) return st.ent;
  const id = scene.def && scene.def.id;
  const ent = (scene.entities || []).find((e) => e && e.key === `${id}:${d.gate}`);
  if (ent) { st.ent = ent; if (d.replaceArt !== false && ent.kind !== 'vent' && ent.kind !== 'veil') ent.draw = () => {}; }
  return ent;
}
registerProp('B_lattice_gate', (d) => {
  const w = d.w || 16, h = d.h || 144;
  const grid = cached(key('B_lattice', d, ['w', 'h']), () => genLatticeGate({ w, h }));
  const cog = cached('B_coglock', () => genCogLock({ r: 9 }));
  const st = { open: d.open || 0, target: d.open || 0, ent: null, spin: 0 };
  return {
    gate: st, x: d.x, y: d.y,
    setOpen(v) { st.target = v; },
    update(dt, t, scene) {
      const ent = bindGate(d, scene, st);
      if (ent) st.target = ent.open ? 1 : 0;
      const prev = st.open; st.open += clamp(st.target - st.open, -dt * 0.7, dt * 0.7); st.spin += (st.open - prev) * 40;
    },
    draw(r) {
      const lift = Math.round(st.open * (h - 6));
      if (lift < h) r.sprite(grid, d.x, d.y, { z: d.z ?? 1, sy: lift, sh: h - lift, h: h - lift, occluder: true });
      // cog lock on the jamb (turns while the gate moves)
      const cx = d.x + (d.cogSide === 'L' ? -cog.w + 2 : w - 2), cy = d.y + Math.round(h * 0.45);
      r.sprite(cog, cx, cy, { z: (d.z ?? 1) + 0.1, flipX: (Math.floor(st.spin) & 1) === 1, occluder: false });
    },
  };
});
// Arched B gate bound to a room gate (same art as B_gate in props.js; adds binding + replaceArt).
registerProp('B_archgate', (d, scene) => {
  const k = key('B_gate', d, ['w', 'h', 'seed']);
  let g = null; const get = () => g || (g = genGate(d));
  const back = cached(k + ':back', () => get().back), bars = cached(k + ':bars', () => get().bars), ring = cached(k + ':ring', () => get().ring);
  const op = ring.open, x = d.x - Math.floor(ring.w / 2), y = d.y - ring.h, z = d.z ?? -16;
  const st = { open: d.open || 0, target: d.open || 0, ent: null };
  return {
    gate: st, x, y,
    setOpen(v) { st.target = v; },
    update(dt, t, sc) { const ent = bindGate(d, sc, st); if (ent) st.target = ent.open ? 1 : 0; st.open += clamp(st.target - st.open, -dt * 0.6, dt * 0.6); },
    draw(r) {
      r.sprite(back, x, y, { z, occluder: false });
      const lift = Math.round(st.open * (op.h - 6));
      if (lift < op.h) r.sprite(bars, x, y + op.y, { z: z + 0.1, sy: op.y + lift, sh: ring.h - op.y - lift, h: ring.h - op.y - lift, occluder: false });
      r.sprite(ring, x, y, { z: z + 0.2, occluder: false });
    },
  };
});

// ------------------------------------------------------------------ far arcade (receding catacomb arches)
// Bays of nested arches stepping back into darkness. o: {w, h, bay, pier, archTop (px from top), nest, skulls,
// ladders, seed, ramp}. Pre-shaded for parallax layers (use with the renderer's `lit` layer option).
export function genArcade(o = {}) {
  const W = o.w || 240, H = o.h || 200, bay = o.bay || 80, pier = o.pier || 16, seed = o.seed || 7, rng = new RNG(seed);
  const ramp = o.ramp || BPAL.far, nest = o.nest || 3, top = o.archTop ?? 20, pc = new PixelCanvas(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const bx = ((x % bay) + bay) % bay, bi = Math.floor(x / bay);
    let t;
    if (bx < pier) {                                       // pier
      const u = (bx + 0.5) / pier * 2 - 1, c = cyl(u);
      t = 0.26 + c.b * 0.36 + (fbm(x * 0.1, y * 0.06, 2, seed) - 0.5) * 0.1;
      if (y % 12 === 0) t -= 0.08;
      if (o.skulls && y > top && (y % 9 < 6) && ((bx + (y % 18 < 9 ? 0 : 3)) % 6 < 4)) { const sx = (bx + (y % 18 < 9 ? 0 : 3)) % 6, sy = y % 9; t = 0.32 + (sx === 1 && sy === 2 ? -0.2 : 0) + (sy === 0 ? 0.1 : 0); }
    } else {
      const lx = bx - pier, bw = bay - pier, cx = bw / 2;
      // nested arches: level 0 = outermost; each level is narrower, lower, darker
      let lvl = nest;
      for (let k = 0; k < nest; k++) {
        const r = (bw / 2) * (1 - k * 0.22), yc = top + r * 0.9 + k * 10, dx = lx + 0.5 - cx;
        if (Math.abs(dx) < r && (y >= yc || Math.hypot(dx, (y - yc) * 1.1) < r)) { lvl = k; } else break;
      }
      if (lvl === 0 && false) t = 0;
      if (lvl === nest) { t = 0.2 + (fbm(x * 0.05, y * 0.05, 2, seed) - 0.5) * 0.08; if (y < top + 4 && y > top - 3) t += 0.1; }       // wall above the arch
      else if (lvl < nest - 1) { t = 0.36 - lvl * 0.08 + ((y + lvl * 3) % 10 === 0 ? -0.05 : 0); }                              // arch soffit rings
      else { t = 0.02 + Math.max(0, 1 - (y - top) / (H - top)) * 0.04; }                                                         // black depth
      // lit inner edge of every arch ring
      const r0 = (bw / 2) * (1 - Math.max(0, lvl - 1) * 0.22);
      if (lvl > 0 && lvl < nest && Math.abs(lx + 0.5 - cx) > r0 - 2.5 && Math.abs(lx + 0.5 - cx) < r0) t += 0.06;
      if (o.ladders && lvl === nest - 1 && hash2(bi, 3, seed) < 0.6) {
        const lxx = Math.round(cx + (hash2(bi, 4, seed) - 0.5) * bw * 0.4);
        if (lx === lxx || lx === lxx + 6) t = 0.2; else if (lx > lxx && lx < lxx + 6 && y % 5 === 0) t = 0.18;
      }
    }
    pc.set(x, y, rampAt(ramp, t, x, y), { n: [0, 0], h: 0.3 });
  }
  return pc;
}
registerProp('B_arcade', (d) => ({ sprite: cached(key('B_arcade', d, ['w', 'h', 'bay', 'pier', 'archTop', 'nest', 'skulls', 'ladders', 'seed']), () => genArcade(d)) }));

// ------------------------------------------------------------------ hanging cyan cage lamp (ceiling markers)
export function genHangLamp(o = {}) {
  const len = o.len || 30, W = 15, pc = new PixelCanvas(W, len + 26), cx = 7, iron = BPAL.iron;
  chain(pc, cx, 0, len, { dark: '#010302', mid: '#10221d', hi: '#30564c' });
  slab(pc, [[cx - 6, len + 4], [cx - 2, len], [cx + 2, len], [cx + 6, len + 4]], iron, 0.5, { hi: 0.3 });
  for (let y = len + 4; y < len + 20; y++) for (let x = cx - 5; x <= cx + 5; x++) {
    const bar = x === cx - 5 || x === cx + 5 || x === cx || (y - len) % 5 === 4;
    if (bar) { pc.set(x, y, rampAt(iron, x < cx ? 0.5 : 0.28, x, y), { h: 0.9 }); continue; }
    const v = 1 - Math.abs(x + 0.5 - cx - 0.5) / 5; const c = v > 0.6 ? CYAN.core : v > 0.3 ? CYAN.mid : CYAN.edge;
    pc.set(x, y, c, { e: mulc(c, 1.0), h: 0.5 });
  }
  box(pc, cx - 6, len + 20, 13, 3, iron, 0.42, {});
  for (let j = 0; j < 3; j++) pc.set(cx, len + 23 + j, iron[5 - j]);
  pc.computeNormals(0.8);
  return pc;
}
registerProp('B_hanglamp', (d) => {
  const sprite = cached(key('B_hanglamp', d, ['len']), () => genHangLamp(d)), len = d.len || 30, ly = d.y + len + 12;
  return { sprite, z: d.z ?? -5, anchor: 'tc',
    lights: d.light === false ? [] : [
      { x: d.x, y: ly, color: '#5ef0e8', radius: d.radius || 110, intensity: d.intensity ?? 1.3, z: 14, halo: 0, k: 8, flicker: 0.04, flickerHz: 3 },
      { x: d.x, y: ly, color: '#5ef0e8', radius: 30, intensity: 1, z: 30, halo: 1.0, shadow: false },
    ] };
});

// ------------------------------------------------------------------ R3 full-height faceted pillar (ref2)
// Flat faceted faces (lit left #1c5842 with a #3b8972 edge, face #184631, shade #10412b), coursed blocks with a
// seam every 9 px and staggered joints, engraved recessed panels, riveted iron rings, banded capital at the top.
// o: {w, h, seed, rings:[y], cap (capital height), base (plinth height)}
export function genPillar(o = {}) {
  const W = o.w || 56, H = o.h || 200, seed = o.seed || 7, rng = new RNG(seed), capH = o.cap ?? 18, baseH = o.base ?? 8;
  const pc = new PixelCanvas(W + 12, H), X = 6;
  const C = { hi: hex('#3b8972'), lit: hex('#1c5842'), face: hex('#184631'), mid: hex('#14472f'), shade: hex('#10412b'), deep: hex('#0a2a18'), seam: hex('#06180f'), void: hex('#030c07') };
  const pick = (a, b, k, x, y) => (((x * 7 + y * 13) & 3) / 4 < k ? b : a);
  const rings = o.rings || [Math.round(H * 0.42), Math.round(H * 0.78)].filter((y) => y > capH + 12 && y < H - baseH - 10);
  const courseH = 9;
  for (let y = capH; y < H - baseH; y++) {
    const row = Math.floor((y - capH) / courseH), ry = (y - capH) % courseH, off = (row & 1) ? Math.round(W * 0.33) : Math.round(W * 0.66);
    for (let i = 0; i < W; i++) {
      const x = X + i, u = i / W;
      let c = u < 0.06 ? C.hi : u < 0.3 ? C.lit : u < 0.72 ? C.face : u < 0.9 ? C.shade : C.deep;
      if (u >= 0.3 && u < 0.33) c = C.mid;                                  // facet crease
      if (u >= 0.72 && u < 0.74) c = C.seam;
      const n = fbm(x * 0.12, y * 0.07, 2, seed);
      if (n > 0.66 && u > 0.06) c = pick(c, mixc(c, hex('#2f7862'), 0.5), 0.5, x, y);      // verdigris bloom
      if (n < 0.3 && u > 0.06) c = pick(c, mixc(c, C.deep, 0.5), 0.5, x, y);
      if (ry === 0) c = C.seam; else if (ry === 1 && u < 0.9) c = mixc(c, C.hi, 0.35);    // block seam + lit lip
      if (ry > 1 && Math.abs(i - (off % W)) < 1) c = C.seam;                           // staggered joint
      // engraved recessed panel on every third course pair
      if (row % 3 === 1 && u > 0.38 && u < 0.66) { if (ry === 2 || Math.abs(u - 0.38) < 1 / W) c = C.seam; else if (ry === courseH - 1 || Math.abs(u - 0.655) < 1 / W) c = mixc(c, C.hi, 0.4); else if (ry > 2) c = mixc(c, C.shade, 0.5); }
      pc.set(x, y, c, { h: 0.7, n: [u < 0.3 ? -0.6 : u > 0.72 ? 0.6 : 0, ry === 1 ? -0.4 : 0] });
    }
  }
  for (let k = 0; k < Math.round(H / 50); k++) crack(pc, X + rng.int(4, W - 5), rng.int(capH, H - 30), rng.int(5, 16), rng, 0.6);
  // iron rings
  for (const ry0 of rings) for (let j = 0; j < 7; j++) for (let i = -2; i < W + 2; i++) {
    const x = X + i, u = (i + 2) / (W + 4);
    let c = mixc(BPAL.iron[4], BPAL.iron[7], u < 0.3 ? 0.6 : u > 0.72 ? 0 : 0.3);
    if (j === 0) c = hex('#3b8972'); else if (j === 6) c = C.seam; else if (j === 3 && i % 6 === 2) c = BPAL.iron[10];
    pc.set(x, ry0 + j, c, { h: 0.95, n: [0, j === 0 ? -0.8 : j === 6 ? 0.7 : 0] });
  }
  // banded capital: three corbel steps widening upward + abacus
  for (let y = 0; y < capH; y++) {
    const step = y < 5 ? 6 : y < 10 ? 4 : y < 14 ? 2 : 0, x0 = X - step, x1 = X + W + step;
    for (let x = x0; x < x1; x++) {
      const u = (x - x0) / (x1 - x0), ly = y < 5 ? y : y < 10 ? y - 5 : y < 14 ? y - 10 : y - 14;
      let c = u < 0.08 ? C.hi : u < 0.3 ? C.lit : u < 0.75 ? C.face : C.shade;
      if (ly === 0) c = C.hi; else if (ly === (y < 5 ? 4 : y < 10 ? 4 : 3)) c = C.seam;
      if (y >= 5 && y < 10 && (x - x0) % 5 === 2 && ly > 0 && ly < 4) c = C.seam;          // dentils
      pc.set(x, y, c, { h: 0.95, n: [0, ly === 0 ? -0.8 : 0] });
    }
  }
  // plinth
  for (let y = H - baseH; y < H; y++) for (let x = X - 3; x < X + W + 3; x++) {
    const u = (x - X + 3) / (W + 6), ly = y - (H - baseH);
    let c = ly === 0 ? C.hi : u < 0.3 ? C.lit : u < 0.75 ? C.face : C.shade; if (ly === baseH - 1) c = C.deep;
    pc.set(x, y, c, { h: 0.9, n: [0, ly === 0 ? -0.8 : 0] });
  }
  pc.computeNormals(0.6);
  return pc;
}
registerProp('B_pillar', (d) => ({ sprite: cached(key('B_pillar', d, ['w', 'h', 'seed', 'cap', 'base']) + (d.rings || []).join(','), () => genPillar(d)), z: d.z ?? -20 }));
