// game/districts/F/extra.js — District F dressing props, round 2 (owner: district-F).
// Verdigris lamp posts, hanging chains + lanterns, sunset slit windows, copper inner walls, crown gallery
// arcade, lectern, broken lift cage, railings, deck buttresses, and the flag-aware Heartlamp.
import { PixelCanvas, RNG, makeRamp, hex, mixc, mulc, rampAt, clamp, fbm, hash2, lambert, normalize3, pipe, chain, cached, valueNoise } from '../../../engine/pixel.js';
import { registerProp } from '../../../engine/scene.js';
import { slab, box, rivets, cyl, crack } from '../B/util.js';
import { FPAL, genHeartlamp } from './props.js';

const key = (n, d, ks) => `${n}:` + ks.map((k) => d[k] ?? '').join(':');
const L_SUN = normalize3([-0.55, -0.5, 0.65]);
const GOLD = { core: hex('#fff4c0'), mid: hex('#ffd070'), edge: hex('#ff9a3a'), deep: hex('#a04a18') };
const VERD = makeRamp(['#06120e', '#0e241c', '#17382c', '#22503e', '#2f6a5a', '#4f9a80', '#8fd6b8', '#bfeed8'], 14);
const SUNSET = [hex('#fff0c8'), hex('#ffc890'), hex('#ff9a6a'), hex('#e86a56'), hex('#a8404a')];
const rustify = (pc, rng, n) => { for (let k = 0; k < n; k++) { const x = rng.int(0, pc.w - 1), y = rng.int(0, pc.h - 1); if (!pc.alpha(x, y)) continue; pc.set(x, y, mixc(pc.get(x, y), FPAL.rust[rng.int(0, 2)], 0.5)); } };

// ------------------------------------------------------------------ verdigris lamp post
export function genLampPost(o = {}) {
  const H = o.h || 46, W = 15, pc = new PixelCanvas(W, H), cx = 7;
  for (let y = 14; y < H - 4; y++) for (let i = -1; i <= 1; i++) { const c = cyl(i / 1.6, L_SUN); pc.set(cx + i, y, rampAt(VERD, 0.2 + c.b * 0.6, cx + i, y), { h: 0.8, n: [c.nx, 0] }); }
  for (let y = 20; y < H - 4; y += 9) for (let i = -2; i <= 2; i++) pc.set(cx + i, y, rampAt(VERD, i < 0 ? 0.75 : 0.35, 0, 0), { h: 0.9 });
  slab(pc, [[cx - 4, H - 4], [cx + 5, H - 4], [cx + 6, H], [cx - 5, H]], VERD, 0.4, { hi: 0.3 });
  // lantern: hood, glass, base, finial
  slab(pc, [[cx - 5, 4], [cx, 0], [cx + 6, 4]], VERD, 0.6, { hi: 0.3 });
  for (let y = 4; y < 13; y++) for (let x = cx - 4; x <= cx + 4; x++) {
    const edge = x === cx - 4 || x === cx + 4 || x === cx;
    if (edge) { pc.set(x, y, rampAt(VERD, x < cx ? 0.55 : 0.3, x, y), { h: 0.9 }); continue; }
    const v = 1 - Math.abs(y - 8.5) / 5; const c = v > 0.6 ? GOLD.core : v > 0.3 ? GOLD.mid : GOLD.edge;
    pc.set(x, y, c, { e: mulc(c, 1.2), h: 0.5 });
  }
  for (let x = cx - 5; x <= cx + 5; x++) pc.set(x, 13, rampAt(VERD, 0.45, x, 13), { h: 0.9 });
  pc.computeNormals(0.8);
  return pc;
}

// ------------------------------------------------------------------ hanging chain (static) + hanging lantern
export function genChainSprite(len) { const pc = new PixelCanvas(3, len); chain(pc, 1, 0, len, { dark: '#0a0b0e', mid: '#2b3140', hi: '#717688' }); return pc; }
export function genHangLantern(o = {}) {
  const len = o.len || 40, pc = new PixelCanvas(11, len + 16), cx = 5;
  chain(pc, cx, 0, len, { dark: '#0a0b0e', mid: '#2b3140', hi: '#717688' });
  slab(pc, [[cx - 4, len + 3], [cx, len], [cx + 4, len + 3]], FPAL.iron, 0.5, { hi: 0.3 });
  for (let y = len + 3; y < len + 12; y++) for (let x = cx - 3; x <= cx + 3; x++) {
    if (x === cx - 3 || x === cx + 3) { pc.set(x, y, rampAt(FPAL.iron, x < cx ? 0.55 : 0.3, x, y), { h: 0.9 }); continue; }
    const v = 1 - Math.abs(y - len - 7.5) / 5; const c = o.cold ? (v > 0.5 ? hex('#ffb070') : hex('#a04a18')) : (v > 0.6 ? GOLD.core : v > 0.3 ? GOLD.mid : GOLD.edge);
    pc.set(x, y, c, { e: mulc(c, o.cold ? 0.6 : 1.2), h: 0.5 });
  }
  for (let x = cx - 3; x <= cx + 3; x++) pc.set(x, len + 12, rampAt(FPAL.iron, 0.45, x, 0));
  pc.set(cx, len + 13, FPAL.iron[6]); pc.set(cx, len + 14, FPAL.iron[4]);
  pc.computeNormals(0.8);
  return pc;
}

// ------------------------------------------------------------------ sunset slit window (emissive)
// o: {w, h, warm (0..1: 0 = teal fog light, 1 = full sunset)}. Stone-framed lancet with emissive sky glass.
export function genSlit(o = {}) {
  const w = o.w || 8, h = o.h || 40, warm = o.warm ?? 1, W = w + 6, H = h + 6, pc = new PixelCanvas(W, H), r = w / 2;
  const teal = [hex('#d8fff0'), hex('#a8e8d4'), hex('#6ab8a8'), hex('#3a7a72'), hex('#1e4a48')];
  const cols = SUNSET.map((c, i) => mixc(teal[i], c, warm));
  const inside = (x, y) => { const dx = x + 0.5 - W / 2; if (Math.abs(dx) > r) return false; const yc = 3 + r; return y >= yc ? y < H - 3 : Math.hypot(dx, (y + 0.5 - yc) * 0.7) <= r; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (inside(x, y)) { const f = (y - 3) / h, c = cols[clamp(1 + Math.floor(f * 3 + (bayer(x, y) - 0.5) * 0.7), 1, 4)]; pc.set(x, y, c, { e: mulc(c, 0.6), h: 0.1 }); continue; }
    let near = false; for (let k = 1; k <= 3 && !near; k++) near = inside(x + k, y) || inside(x - k, y) || inside(x, y + k) || inside(x, y - k);
    if (near) pc.set(x, y, rampAt(FPAL.tower, inside(x + 1, y) || inside(x + 2, y) ? 0.35 : 0.6, x, y), { h: 0.9 });
  }
  // sill
  for (let x = 0; x < W; x++) pc.set(x, H - 2, rampAt(FPAL.tower, 0.7, x, 0), { h: 1, n: [0, -0.8] });
  pc.computeNormals(1);
  return pc;
}
const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bayer = (x, y) => (B4[((y & 3) << 2) | (x & 3)] + 0.5) / 16;

// ------------------------------------------------------------------ copper inner wall (tower interior)
// Big verdigris copper plates with rivet seams, vertical ribs, darker toward the bottom. o: {w, h, seed, dark}
export function genInnerWall(o = {}) {
  const W = o.w || 240, H = o.h || 300, seed = o.seed || 5, rng = new RNG(seed), pc = new PixelCanvas(W, H);
  const pw = o.plateW || 30, ph = o.plateH || 22;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const row = Math.floor(y / ph), off = (row & 1) * (pw >> 1), px = (x + off) % pw, py = y % ph, pi = Math.floor((x + off) / pw);
    let t = 0.3 + hash2(pi, row, seed) * 0.1 + (fbm(x * 0.05, y * 0.05, 3, seed) - 0.5) * 0.2;
    if (px === 0 || py === 0) t -= 0.11; else if (px === 1 || py === 1) t += 0.05;
    t += (y / H - 0.5) * -0.08;
    if ((py === 3 || py === ph - 3) && px % 5 === 2) t += 0.25;
    t -= Math.max(0, valueNoise(x * 0.4, y * 0.02, seed + 1) - 0.68) * 0.6;           // streaks
    t *= o.dark ?? 1;
    let c = rampAt(VERD, t, x, y);
    if (hash2(x, y, seed + 2) < 0.03) c = mixc(c, FPAL.rust[1], 0.5);
    pc.set(x, y, c, { h: 0.4, n: [0, py === 1 ? -0.4 : 0] });
  }
  for (const rx of o.ribs || []) for (let y = 0; y < H; y++) for (let i = 0; i < 10; i++) {
    const u = (i + 0.5) / 10 * 2 - 1, c = cyl(u, L_SUN); let t = 0.12 + c.b * 0.55; if (y % 26 < 2) t += 0.2;
    pc.set(rx + i, y, rampAt(FPAL.tower, t * (o.dark ?? 1), rx + i, y), { h: 0.8, n: [c.nx, 0] });
  }
  for (let k = 0; k < W * H / 1500; k++) crack(pc, rng.int(0, W - 1), rng.int(0, H - 1), rng.int(3, 10), rng, 0.65);
  return pc;
}

// ------------------------------------------------------------------ crown gallery arcade wall (F3)
// A wall of tall pointed arches open to the sky. o: {w, h, bay, seed}. Openings are transparent.
export function genArcadeWall(o = {}) {
  const W = o.w || 480, H = o.h || 176, bay = o.bay || 96, seed = o.seed || 9, pc = new PixelCanvas(W, H), ramp = FPAL.brick;
  const pier = o.pier || 26, top = o.top ?? 26;
  const open = (x, y) => {
    const bx = ((x - (o.off || 0)) % bay + bay) % bay; if (bx < pier) return false;
    const lx = bx - pier, bw = bay - pier, r = bw / 2, dx = lx + 0.5 - r, yc = top + r * 1.2;
    if (Math.abs(dx) > r - 0.5) return false;
    if (y >= yc) return y < H - (o.sill ?? 30);
    // pointed (two-centred) arch: each half is an arc centred on the opposite side
    const R = r * 1.5, off = R - r;
    return Math.hypot(dx < 0 ? dx - off : dx + off, y - yc) <= R;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (open(x, y)) continue;
    let near = 0; for (let k = 1; k <= 4 && !near; k++) if (open(x + k, y) || open(x - k, y) || open(x, y + k) || open(x, y - k)) near = k;
    const row = Math.floor(y / 4), bx = Math.floor((x + (row & 1) * 4) / 8);
    let t = 0.28 + (hash2(bx, row, seed) - 0.5) * 0.14 + (y % 4 === 0 ? -0.12 : 0) + (fbm(x * 0.08, y * 0.08, 2, seed) - 0.5) * 0.16;
    let n = [0, 0], col;
    if (near) { const lit = open(x + near, y) ; t = near <= 2 ? (lit ? 0.62 : 0.2) : 0.42; n = [lit ? -0.6 : 0.6, 0]; col = near <= 2 && lit ? mixc(rampAt(ramp, t, x, y), hex('#ffb08a'), 0.25) : rampAt(ramp, t, x, y); }
    else col = rampAt(ramp, t, x, y);
    pc.set(x, y, col, { h: near ? 0.9 : 0.6, n });
  }
  // sill + colonnettes
  for (let x = 0; x < W; x++) for (let j = 0; j < 4; j++) { const y = H - (o.sill ?? 30) + j; if (y < H) pc.set(x, y, rampAt(ramp, j === 0 ? 0.7 : 0.35 - j * 0.05, x, y), { h: 1, n: [0, j === 0 ? -0.8 : 0.3] }); }
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ lectern, broken cage, railing, buttress
export function genLectern() {
  const pc = new PixelCanvas(16, 26), wood = makeRamp(['#0a0604', '#1e140c', '#3a2616', '#5a3c22', '#7a5430'], 10);
  slab(pc, [[0, 4], [16, 0], [16, 4], [1, 8]], wood, 0.55, { hi: 0.3 });
  for (let x = 3; x < 13; x++) pc.set(x, 3 - Math.floor((x - 3) / 4), hex('#c8b890'), { h: 1 });
  box(pc, 6, 8, 4, 14, wood, 0.4, {});
  box(pc, 2, 22, 12, 4, wood, 0.45, { hi: 0.3 });
  pc.computeNormals(1);
  return pc;
}
export function genBrokenCage(o = {}) {
  const W = o.w || 44, H = o.h || 40, iron = FPAL.iron, pc = new PixelCanvas(W, H), rng = new RNG(o.seed || 3);
  // tilted floor
  for (let x = 0; x < W; x++) { const y = H - 5 + Math.round((x - W / 2) * 0.12); for (let j = 0; j < 4; j++) pc.set(x, y + j, rampAt(iron, j === 0 ? 0.65 : 0.35 - j * 0.05, x, y), { h: 0.9 }); }
  box(pc, 2, 0, W - 4, 3, iron, 0.4, {});
  for (let x = 2; x < W - 2; x += 5) { const bent = rng.chance(0.3); for (let y = 3; y < H - 6 + Math.round((x - W / 2) * 0.12); y++) { if (bent && y > H * 0.5 && rng.chance(0.4)) continue; pc.set(x + (bent && y > H * 0.4 ? Math.round((y - H * 0.4) * 0.3) : 0), y, rampAt(iron, x < W / 2 ? 0.5 : 0.3, x, y)); } }
  for (let x = 2; x < W - 2; x++) if (x < W * 0.6) pc.set(x, Math.round(H * 0.42), rampAt(iron, 0.4, x, 0));
  rustify(pc, rng, W * H * 0.08);
  pc.computeNormals(1);
  return pc;
}
export function genRailing(o = {}) {
  const W = o.w || 64, H = 12, pc = new PixelCanvas(W, H), iron = FPAL.iron;
  for (let x = 0; x < W; x++) { pc.set(x, 0, rampAt(iron, 0.6, x, 0), { h: 1, n: [0, -0.8] }); pc.set(x, 1, rampAt(iron, 0.28, x, 1)); pc.set(x, 6, rampAt(iron, 0.35, x, 6)); if (x % 8 === 0) for (let y = 2; y < H; y++) pc.set(x, y, rampAt(iron, 0.45, x, y)); }
  return pc;
}
// Deck buttress: diagonal brick strut under a bridge deck (anchor 'tl' at the deck underside).
export function genButtress(o = {}) {
  const W = o.w || 40, H = o.h || 40, ramp = FPAL.brick, pc = new PixelCanvas(W, H), seed = o.seed || 4;
  const pts = o.flip ? [[0, 0], [W, 0], [W, 8], [10, H], [0, H]] : [[0, 0], [W, 0], [W, H], [W - 10, H], [0, 8]];
  slab(pc, pts, ramp, 0.3, { seed, tex: (x, y) => (y % 4 === 0 ? -0.12 : 0) + (hash2((x + ((y >> 2) & 1) * 4) >> 3, y >> 2, seed) - 0.5) * 0.14 - y / H * 0.15 });
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ registrations
registerProp('F_lamppost', (d) => ({ sprite: cached(key('F_lamppost', d, ['h']), () => genLampPost(d)), z: d.z ?? -3,
  lights: d.light === false ? [] : [{ x: d.x, y: d.y - (d.h || 46) + 8, color: d.color || '#ffc080', radius: d.radius || 80, intensity: d.intensity ?? 1.1, z: 18, halo: 0.6, k: 10, flicker: 0.08, flickerHz: 4 }] }));
registerProp('F_chain', (d) => ({ sprite: cached(key('F_chain', d, ['len']), () => genChainSprite(d.len || 80)), z: d.z ?? -8, anchor: 'tc' }));
registerProp('F_lantern', (d) => {
  const sprite = cached(key('F_lantern', d, ['len', 'cold']), () => genHangLantern(d)), len = d.len || 40;
  let sw = 0;
  return { sprite, z: d.z ?? -4, anchor: 'tc',
    lights: d.light === false ? [] : [{ x: d.x, y: d.y + len + 8, color: d.cold ? '#ff7a3a' : '#ffc070', radius: d.radius || 60, intensity: d.intensity ?? (d.cold ? 0.6 : 1), z: 10, halo: 0.6, flicker: 0.15, flickerHz: 3, shadow: false }],
    update(dt, t) { sw = Math.round(Math.sin(t * 0.7 + d.x * 0.013) * 1.4); },
    draw(r) { r.sprite(sprite, d.x - 5 + sw, d.y, { z: d.z ?? -4, occluder: false, parallax: d.parallax }); },
  };
});
registerProp('F_slit', (d) => ({ sprite: cached(key('F_slit', d, ['w', 'h', 'warm']), () => genSlit(d)), z: d.z ?? -12,
  lights: d.light === false ? [] : [{ x: d.x, y: d.y - (d.h || 40) / 2, color: d.warm === 0 ? '#8fd6c8' : (d.warm ?? 1) < 0.6 ? '#e8a890' : '#ffb08a', radius: d.radius || 70, intensity: d.intensity ?? 0.7, z: 24, halo: 0.25, shadow: false }] }));
registerProp('F_innerwall', (d) => ({ sprite: cached(key('F_inner', d, ['w', 'h', 'seed', 'dark', 'plateW', 'plateH']) + (d.ribs || []).join(','), () => { const pc = genInnerWall(d); pc.computeNormals(0.6); return pc; }), z: d.z ?? -40, anchor: d.anchor || 'tl' }));
registerProp('F_arcadewall', (d) => ({ sprite: cached(key('F_arcwall', d, ['w', 'h', 'bay', 'pier', 'top', 'sill', 'off', 'seed']), () => genArcadeWall(d)), z: d.z ?? -30, anchor: d.anchor || 'tl' }));
registerProp('F_lectern', (d) => ({ sprite: cached('F_lectern', genLectern), z: d.z ?? -3 }));
registerProp('F_brokencage', (d) => ({ sprite: cached(key('F_bcage', d, ['w', 'h', 'seed']), () => genBrokenCage(d)), z: d.z ?? -6 }));
registerProp('F_railing', (d) => ({ sprite: cached(key('F_rail', d, ['w']), () => genRailing(d)), z: d.z ?? -1 }));
registerProp('F_buttress', (d) => ({ sprite: cached(key('F_butt', d, ['w', 'h', 'flip', 'seed']), () => genButtress(d)), z: d.z ?? -2, anchor: d.anchor || 'tl' }));
// Heartlamp that follows the Keeper: dark until game flag `flag` (default 'keeper') is set, then lit (warm light).
// ?lit=1 forces the lit state for screenshots.
registerProp('F_heartlamp_live', (d) => {
  const dark = cached(key('F_heart', { ...d, state: 'dark' }, ['r', 'state', 'seed']), () => genHeartlamp({ ...d, state: 'dark' }));
  const lit = cached(key('F_heart', { ...d, state: 'lit' }, ['r', 'state', 'seed']), () => genHeartlamp({ ...d, state: 'lit' }));
  const r = d.r || 48, x = d.x - Math.floor(dark.w / 2), y = d.y - dark.h, cy = y + r + 18;
  const forced = typeof location !== 'undefined' && new URLSearchParams(location.search).get('lit') === '1';
  const L = { x: d.x, y: cy, color: [1, 0.55, 0.22], radius: 70, intensity: 0.8, z: 20, halo: 0.6, shadow: false, parallax: d.parallax };
  let on = forced, glow = forced ? 1 : 0;
  return { sprite: dark, z: d.z ?? -30,
    update(dt, t, scene) {
      if (!on) { const g = (scene && scene.player && scene.player.game) || (typeof window !== 'undefined' && window.__verdigris && window.__verdigris.game); if (g && g.state && g.state.flags && g.state.flags[d.flag || 'keeper']) on = true; }
      glow = on ? Math.min(1, glow + dt * 0.5) : 0;
    },
    draw(rr, t) {
      const s = on && glow > 0.3 ? lit : dark;
      rr.sprite(s, x, y, { z: d.z ?? -30, parallax: d.parallax ?? 1, occluder: false, fog: on ? 0 : (d.fog || 0) });
      const fl = 1 - 0.15 * (0.5 + 0.5 * Math.sin(t * 9.4) * Math.sin(t * 3.1));
      if (on) rr.light({ ...L, color: [1, 0.78, 0.45], radius: 120 + 260 * glow, intensity: (0.6 + 0.8 * glow) * fl, z: 60, halo: 0.35 });
      else rr.light({ ...L, intensity: 0.8 * fl });
    },
  };
});

// ------------------------------------------------------------------ R3: sky panel (world-height colour journey)
// Vertical banded gradient (stops top -> bottom) with 2x2 Bayer only at band boundaries. o: {w, h, stops, seed}
export function genSkyPanel(o = {}) {
  const W = o.w || 120, H = o.h || 400, stops = (o.stops || ['#ff785b', '#ed7672', '#c8636c', '#4f9a80', '#2f6a5a', '#284b51']).map(hex), pc = new PixelCanvas(W, H);
  const n = stops.length;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const f = (y / H) * (n - 1), i = Math.floor(f), fr = f - i;
    const c = fr > 0.82 && bayer(x, y) < (fr - 0.82) / 0.18 ? stops[Math.min(n - 1, i + 1)] : stops[i];
    pc.set(x, y, c, { h: 0 });
  }
  return pc;
}
// Stair flight climbing left->right (flipX for the other way): treads + risers, stringer, rail, under-rib.
export function genStairFlight(o = {}) {
  const W = o.w || 120, H = o.h || 80, iron = FPAL.iron, pc = new PixelCanvas(W, H + 14), tread = o.tread || 8, rise = Math.max(2, Math.round(H * tread / W));
  const slope = H / W;
  for (let x = 0; x < W; x++) {
    const yStr = Math.round(H + 10 - x * slope);                        // stringer underside
    const step = Math.floor(x / tread), yt = H + 6 - (step + 1) * rise;     // tread top
    for (let y = yt; y < yStr; y++) {
      const top = y === yt, edge = x % tread === 0 && y < yt + rise;
      const c = top ? hex('#6a5a4a') : edge ? rampAt(iron, 0.55, x, y) : y > yStr - 3 ? rampAt(iron, 0.15, x, y) : rampAt(iron, 0.32 + (y - yt < 2 ? 0.1 : 0), x, y);
      pc.set(x, y + 0, c, { h: top ? 1 : 0.8, n: [0, top ? -0.8 : 0] });
    }
    const yr = yt - 10;                                                     // handrail
    if (yr >= 0) { pc.set(x, yr, rampAt(iron, 0.6, x, yr), { h: 1 }); if (x % 12 === 0) for (let y = yr; y < yt; y++) pc.set(x, y, rampAt(iron, 0.4, x, y)); }
  }
  pc.computeNormals(0.6);
  return pc;
}
// Lift winch: riveted A-frame, big cable drum with wraps, gear train, brake wheel. Cable drop point at meta.cable.
export function genWinch(o = {}) {
  const W = o.w || 120, H = o.h || 90, iron = FPAL.iron, pc = new PixelCanvas(W, H), rng = new RNG(o.seed || 5);
  const brass = makeRamp(['#1a1008', '#3a2414', '#6a4422', '#9a6a34', '#c89a54'], 10);
  // A-frame legs + top beam
  for (const [x0, x1] of [[6, 26], [W - 6, W - 26]]) { const n = H - 10; for (let j = 0; j < n; j++) { const x = Math.round(x0 + (x1 - x0) * j / n); for (let k = 0; k < 4; k++) pc.set(x + k - 2, H - 1 - j, rampAt(iron, k === 0 ? 0.6 : 0.3, 0, 0), { h: 0.9 }); } }
  box(pc, 14, 6, W - 28, 6, iron, 0.45, { hi: 0.3 }); rivets(pc, 14, 8, W - 28, 5, iron);
  // drum
  const dx = W / 2, dy = 34, dr = 18;
  for (let y = dy - dr; y <= dy + dr; y++) for (let x = Math.round(dx - 26); x < dx + 26; x++) {
    const v = (y - dy) / dr; if (Math.abs(v) > 1) continue; const c = cyl(v, L_SUN);
    const flange = Math.abs(x - dx) > 22; const wrap = !flange && (x & 1) === (y & 1 ? 1 : 0);
    let t = 0.15 + Math.pow(c.b, 1.2) * 0.6 + (flange ? 0.12 : wrap ? 0.08 : 0);
    pc.set(x, y, flange ? rampAt(iron, t, x, y) : rampAt(brass, t * 0.9, x, y), { h: 0.9, n: [0, c.nx] });
  }
  // gear train
  const gear = (gx, gy, r, teeth) => { for (let y = -r - 2; y <= r + 2; y++) for (let x = -r - 2; x <= r + 2; x++) { const d = Math.hypot(x, y), a = Math.atan2(y, x); const tooth = d > r && d <= r + 2 && Math.cos(a * teeth) > 0.3; const spoke = d < r - 2 && Math.abs(Math.sin(a * 2)) * d < 1.3; if (!(tooth || (d <= r && d > r - 2.2) || spoke || d < 2.5)) continue; pc.set(gx + x, gy + y, rampAt(iron, 0.35 + lambert(x / r, y / r, 0.6, L_SUN) * 0.35, 0, 0), { h: 0.9 }); } };
  gear(Math.round(dx - 34), 58, 11, 10); gear(Math.round(dx + 30), 62, 7, 8);
  // brake wheel + lever
  for (let a = 0; a < 6.3; a += 0.05) pc.set(Math.round(dx + 40 + Math.cos(a) * 5), Math.round(44 + Math.sin(a) * 5), brass[6], { h: 1 });
  for (let j = 0; j < 18; j++) pc.set(Math.round(dx + 40 + j * 0.4), 44 - j, rampAt(iron, 0.55, 0, 0));
  for (let k = 0; k < W * H * 0.04; k++) { const x = rng.int(0, W - 1), y = rng.int(0, H - 1); if (pc.alpha(x, y)) pc.set(x, y, mixc(pc.get(x, y), FPAL.rust[1], 0.4)); }
  pc.computeNormals(0.8);
  pc.meta = { cable: [Math.round(dx - 10), dy + dr], cable2: [Math.round(dx + 10), dy + dr] };
  return pc;
}
registerProp('F_skypanel', (d) => ({ sprite: cached(key('F_skypanel', d, ['w', 'h']) + (d.stops || []).join(','), () => genSkyPanel(d)) }));
registerProp('F_stair', (d) => ({ sprite: cached(key('F_stair', d, ['w', 'h', 'tread']), () => genStairFlight(d)), z: d.z ?? -18 }));
registerProp('F_winch', (d) => ({ sprite: cached(key('F_winch', d, ['w', 'h', 'seed']), () => genWinch(d)), z: d.z ?? -16, anchor: d.anchor || 'tc' }));
