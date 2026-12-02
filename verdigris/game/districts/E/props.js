// game/districts/E/props.js — The Drowned Works prop library (submerged works under the Causeway).
// Props: E_column E_gear E_kelp E_pipe E_bubbles E_bio_lamp E_chain E_lamp E_ruin E_rubble E_caustics E_shaft
//        E_surface   (+ animLayer() helper for animated parallax layers).
import { PixelCanvas, RNG, makeRamp, hex, mixc, mulc, rampAt, clamp, lerp, fbm, valueNoise, hash2, normalize3, cellular, cached, pipe, rock } from '../../../engine/pixel.js';
import { registerProp } from '../../../engine/scene.js';
import { genColumn, genLamp, chainProp, genTower } from '../A/props.js';
import { drum, moldings, fillArcGaps, weather, rim, boulderPile } from '../A/gen.js';
import { cylShade, arcOff } from '../A/palette.js';

const R = Math.round;
export const EPAL = {
  // sunken stone: teal-black shadows -> olive-grey -> warm-olive lit (lantern/caustic catches)
  stone: makeRamp(['#020707', '#071010', '#0d1614', '#141c18', '#1c211b', '#26281e', '#322e22', '#403626', '#4f3f2a', '#61492f', '#765535', '#8e643d'], 15),
  stoneTeal: makeRamp(['#01070a', '#031015', '#06181d', '#0a2025', '#0e282c', '#133134', '#1a3a3a', '#244644', '#30524e'], 12),
  far: makeRamp(['#07181c', '#0b2226', '#102a2e', '#163236', '#1e3c3e', '#284646'], 8),   // R2-style #16: red channel back
  iron: makeRamp(['#030809', '#0a1214', '#121c1c', '#1c2622', '#2a3028', '#3c3a2c', '#5a3a2a', '#7a5236', '#8e6a44'], 10),
  algae: ['#081a14', '#0e281a', '#153720', '#1f4826', '#2e5e2e'].map(hex),
  silt: makeRamp(['#050d0d', '#0c1a18', '#162420', '#20302a', '#2a3a30', '#3a4a3a'], 8),
  caustic: hex('#7fe8d0'), causticDim: hex('#3fa89a'), bio: hex('#9ffff0'),
  shell: ['#4a6460', '#8aa8a0', '#122224'].map(hex),
};
export const L_DOWN = normalize3([-0.25, -0.85, 0.48]);   // light from the surface above

// ------------------------------------------------------------------ algae-covered column
export function genEColumn(o = {}) {
  return genColumn({ ramp: EPAL.stone, light: normalize3([-0.55, -0.5, 0.67]), drip: EPAL.algae, moss: EPAL.algae, mossRate: 0.3, dripRate: 0.22, dripLen: 36, dripK: 0.5, pier: false,
    rimColor: '#2a7a72', rimK: 0.4, blocks: 7, ...o,
    post(pc) { // trailing weed strands from ledges + barnacle specks
      const rng = new RNG((o.seed || 1) + 300);
      for (let x = 0; x < pc.w; x++) for (let y = 1; y < pc.h - 2; y++) {
        const i = y * pc.w + x; if (!pc.albedo[i * 4 + 3]) continue;
        if (pc.normal[i * 2 + 1] > 0.45 && rng.chance(0.1)) {
          const len = rng.chance(0.25) ? rng.int(24, 48) : rng.int(4, 20); let xx = x;
          for (let k = 1; k < len; k++) { if (rng.chance(0.25)) xx += rng.chance(0.5) ? 1 : -1; pc.set(xx, y + k, EPAL.algae[k < 4 ? 3 : k < 10 ? 2 : 1], { h: 0.8 }); }
        }
        if (rng.chance(0.006)) { pc.set(x, y, EPAL.shell[1]); pc.set(x + 1, y, EPAL.shell[0]); pc.set(x, y + 1, EPAL.shell[2]); }
      }
    } });
}

// ------------------------------------------------------------------ sunken gear wheel
// o: {r, teeth, spokes, seed, broken (fraction of rim missing), ramp, bg}
export function genGear(o = {}) {
  // R2-style #15: chunky 6-12 teeth, 4/5/6/8 spokes and a random tooth phase so no two gears read the same
  const r = o.r || 48, seed = o.seed || 3, rng = new RNG(seed), teeth = o.teeth || clamp(R(r / 5) + (seed % 3), 6, 12), spokes = o.spokes || [4, 5, 6, 8][seed % 4], rot = rng.range(0, 1);
  const S = r * 2 + 10, pc = new PixelCanvas(S, S), c = S / 2, ramp = o.ramp || EPAL.iron, L = o.light || L_DOWN;
  const rimIn = r * 0.78, hubR = r * 0.24, hubIn = r * 0.1, sw = Math.max(2, r * 0.09), tooth = Math.max(3, r * 0.1);
  const brokenA = o.broken ? rng.range(0, Math.PI * 2) : 99, brokenW = (o.broken || 0) * Math.PI * 2;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = x + 0.5 - c, dy = y + 0.5 - c, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    let da = Math.abs(((a - brokenA + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    if (da < brokenW / 2 && d > rimIn - 2) continue;
    const ta = (a / (Math.PI * 2)) * teeth + rot, tf = ta - Math.floor(ta);
    const toothOn = tf > 0.25 && tf < 0.65;
    let part = null, n = [0, 0], t = 0;
    if (d <= r + (toothOn ? tooth : 0) && d > rimIn) { part = 'rim'; const k = (d - rimIn) / (r - rimIn); n = [dx / d * (k > 0.7 ? 0.7 : -0.4), dy / d * (k > 0.7 ? 0.7 : -0.4)]; if (d > r) n = [dx / d * 0.8, dy / d * 0.8]; t = 0.4; if (Math.abs(d - rimIn - 2) < 1) t -= 0.18; if (Math.abs(d - r) < 0.8) t += 0.12; }
    else if (d <= hubR) { part = 'hub'; n = d < hubIn ? [-dx / (hubIn + 1) * 0.6, -dy / (hubIn + 1) * 0.6] : [dx / hubR * 0.7, dy / hubR * 0.7]; t = d < hubIn ? 0.12 : 0.5; if (Math.abs(d - hubR + 1.5) < 1) t -= 0.15; }
    else if (d < rimIn) {
      for (let k = 0; k < spokes; k++) {
        const sa = (k / spokes) * Math.PI * 2 + seed, px = Math.cos(sa), py = Math.sin(sa);
        const along = dx * px + dy * py, across = -dx * py + dy * px;
        const ww = sw * (1.4 - along / rimIn * 0.6);
        if (along > 0 && Math.abs(across) < ww) { part = 'spoke'; n = [-py * Math.sign(across) * 0.6, px * Math.sign(across) * 0.6]; t = 0.38 - Math.abs(across) / ww * 0.12; break; }
      }
    }
    if (!part) continue;
    // light from above: lambert of the bevel normal
    const nz = Math.sqrt(Math.max(0, 1 - n[0] * n[0] - n[1] * n[1]));
    t += (n[0] * L[0] + n[1] * L[1] + nz * L[2] - 0.5) * 0.55 + (fbm(x * 0.15, y * 0.15, 3, seed) - 0.5) * 0.3;
    if (hash2(x, y, seed) < 0.06) t -= 0.15;
    let col = rampAt(ramp, t, x, y);
    const rust = fbm(x * 0.09, y * 0.09, 3, seed + 4);
    if (rust > 0.58) col = mixc(col, hex('#5a3a2a'), (rust - 0.58) * 2).map(R);
    pc.set(x, y, col, { h: part === 'rim' ? 0.85 : 0.7, n });
  }
  // moss & weed on top surfaces, algae fur
  weather(pc, { seed, moss: EPAL.algae, mossRate: 0.5, drip: EPAL.algae, dripRate: 0.1, dripLen: 10, dripK: 0.5 });
  for (let x = 0; x < S; x++) for (let y = 1; y < S; y++) if (pc.alpha(x, y) && !pc.alpha(x, y - 1) && rng.chance(0.25)) {
    const len = rng.int(1, 5); for (let k = 1; k <= len; k++) pc.set(x, y - k, EPAL.algae[Math.min(4, k)], { h: 0.9 });
  }
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ kelp (animated sway frames)
export function genKelp(frame, o = {}) {
  const H = o.h || 60, W = o.w || 26, n = o.strands || 4, seed = o.seed || 5, rng = new RNG(seed), pc = new PixelCanvas(W, H);
  const col = o.colors || EPAL.algae;
  for (let s = 0; s < n; s++) {
    const x0 = rng.range(W * 0.25, W * 0.75), len = rng.range(H * 0.5, H - 2), ph = rng.range(0, 6), amp = rng.range(2, 5), thick = rng.chance(0.5) ? 2 : 1;
    let px = x0, py = H - 1;
    for (let k = 0; k < len; k++) {
      const v = k / len;
      const x = x0 + Math.sin(v * 3.2 + ph + frame * 0.785) * amp * v + Math.sin(v * 7 + ph * 2) * v;
      const y = H - 1 - k;
      const c = col[Math.min(col.length - 1, 1 + Math.floor((1 - v) * 1.2 + (s & 1)))];
      for (let t = 0; t < thick; t++) pc.set(R(x) + t, y, t ? mulc(c, 0.7) : c, { h: 0.6 });
      if (k % 5 === 2 && v > 0.15) { const side = (k / 5 & 1) ? 1 : -1; for (let l = 1; l <= 3; l++) pc.set(R(x) + side * l, y - (l >> 1), col[Math.min(col.length - 1, 2 + (l === 1 ? 1 : 0))], { h: 0.6 }); }
      px = x; py = y;
    }
  }
  pc.computeNormals(0.8);
  return pc;
}

// ------------------------------------------------------------------ hanging vine / weed curtain (from a ceiling or ledge)
// o: {len, strands, seed, leaf}; frame 0..3 = slow sway. Anchor top-centre.
export function genVine(frame, o = {}) {
  const H = o.len || 90, n = o.strands || 3, seed = o.seed || 3, rng = new RNG(seed), W = 28, pc = new PixelCanvas(W, H);
  const col = EPAL.algae, leafC = [hex('#1f4826'), hex('#2e5e2e'), hex('#3f7434')];
  for (let s = 0; s < n; s++) {
    const x0 = W / 2 + rng.range(-5, 5), len = s === 0 ? H - 1 : rng.range(H * 0.35, H * 0.9), ph = rng.range(0, 6), amp = rng.range(1.5, 4);
    for (let k = 0; k < len; k++) {
      const v = k / H, x = x0 + Math.sin(v * 4 + ph + frame * 1.57) * amp * v + Math.sin(v * 11 + ph) * 0.6;
      pc.set(R(x), k, col[k % 7 < 2 ? 2 : 1], { h: 0.6, n: [0, 0] });
      if (k % 4 === (s & 3) && rng.chance(o.leaf ?? 0.75)) {
        const side = rng.chance(0.5) ? 1 : -1, ll = rng.int(2, 4);
        for (let l = 1; l <= ll; l++) pc.set(R(x) + side * l, k + (l >> 1), leafC[l === 1 ? 2 : rng.int(0, 1)], { h: 0.7, n: [side * 0.5, -0.4] });
      }
    }
    if (rng.chance(0.4)) { const tx = R(x0), ty = R(len); pc.set(tx, ty, EPAL.bio, { e: mulc(EPAL.bio, 1.6), h: 0.7 }); }
  }
  pc.computeNormals(0.8);
  return pc;
}

// ------------------------------------------------------------------ bioluminescent lamp (anemone cluster)
export function genBioLamp(o = {}) {
  const W = 18, H = o.h || 20, pc = new PixelCanvas(W, H), rng = new RNG(o.seed || 8), g = EPAL.bio;
  for (let s = 0; s < 6; s++) {
    const x0 = rng.range(5, 13), len = rng.range(H * 0.4, H - 4), lean = rng.range(-0.35, 0.35);
    let x = x0;
    for (let k = 0; k < len; k++) { x = x0 + lean * k + Math.sin(k * 0.4 + s) * 0.6; pc.set(R(x), H - 1 - k, k < len - 2 ? EPAL.algae[1 + (k & 1)] : mulc(g, 0.8), k < len - 2 ? { h: 0.6 } : { h: 0.6, e: mulc(g, 1.2) }); }
    const tx = R(x), ty = R(H - 1 - len);
    pc.set(tx, ty, g, { e: mulc(g, 2.2), h: 0.7 }); pc.set(tx - 1, ty + 1, mulc(g, 0.7), { e: mulc(g, 1.2) }); pc.set(tx + 1, ty + 1, mulc(g, 0.7), { e: mulc(g, 1.2) });
  }
  // rock base
  rock(pc, W / 2, H - 2, 7, 3, { ramp: EPAL.stoneTeal, seed: 4, facets: 3, flatBottom: true, light: L_DOWN });
  pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ background ruin (sunken building silhouette)
export function genRuin(o = {}) {
  const W = o.w || 120, H = o.h || 220, seed = o.seed || 2, rng = new RNG(seed), pc = new PixelCanvas(W, H), ramp = o.ramp || EPAL.far;
  // broken top profile
  const tops = []; for (let x = 0; x < W; x++) tops.push(R(H * 0.08 + (fbm(x * 0.05, 0, 3, seed) - 0.3) * H * 0.25 + (hash2(x >> 3, 0, seed) < 0.2 ? 14 : 0)));
  for (let x = 0; x < W; x++) for (let y = Math.max(0, tops[x]); y < H; y++) {
    const row = Math.floor(y / 9), bx = Math.floor((x + (row & 1) * 6) / 12);
    let t = 0.35 + (hash2(bx, row, seed) - 0.5) * 0.15 + (fbm(x * 0.06, y * 0.04, 2, seed) - 0.5) * 0.3 - (1 - y / H) * 0.1;
    if (y % 9 === 0) t -= 0.12;
    // arched windows grid
    const wx = (x % 22) - 11, wy = (y % 40);
    if (Math.abs(wx) < 5 && wy > 8 && wy < 34 && (wy > 13 || Math.hypot(wx, wy - 13) < 5)) t = 0.04;
    // floor slabs
    if (y % 40 === 0 || y % 40 === 1) t += 0.2;
    if (y === tops[x]) t += 0.25;
    pc.set(x, y, rampAt(ramp, t, x, y), { h: 0.4 });
  }
  // hanging weed silhouettes
  for (let k = 0; k < W / 6; k++) { const x = rng.int(0, W - 1); let y = Math.max(0, tops[x]) + rng.int(0, H * 0.6); const len = rng.int(6, 30); for (let j = 0; j < len; j++) pc.set(x + R(Math.sin(j * 0.3) * 1.2), y + j, rampAt(ramp, 0.12, 0, 0)); }
  return pc;
}

// ------------------------------------------------------------------ light shaft (alpha-dithered emissive wedge)
export function genShaft(o = {}) {
  const W = o.w || 60, H = o.h || 220, slant = o.slant ?? 0.35, pc = new PixelCanvas(W + R(H * Math.abs(slant)), H), g = hex(o.color || '#2e8a82');
  const x0 = slant < 0 ? R(H * -slant) : 0;
  for (let y = 0; y < H; y++) {
    const v = y / H, cx = x0 + W / 2 + slant * y, hw = W / 2 * (0.55 + v * 0.6);
    for (let x = Math.floor(cx - hw); x < cx + hw; x++) {
      const u = Math.abs(x + 0.5 - cx) / hw;
      const streak = 0.65 + 0.35 * valueNoise(x * 0.25 - y * slant * 0.25, 0, o.seed || 3);
      const a = (1 - u * u) * (1 - v) * (1 - v * 0.4) * streak * (o.alpha ?? 0.55);
      if (a < 0.03) continue;
      const k = clamp(a * 1.8, 0, 1);
      const c = mixc(hex(o.base || '#0c3638'), mixc(g, hex('#7fe8d0'), (1 - v) * 0.6).map(R), k).map(R);
      pc.set(x, y, [c[0], c[1], c[2], R(clamp(a * 5, 0, 0.92) * 255)], { e: mulc(c, 0.3 * k), h: 0 });
    }
  }
  return pc;
}

// ------------------------------------------------------------------ rippling surface seen from below (frames)
export function genSurface(frame, o = {}) {
  const W = o.w || 240, H = o.h || 26, pc = new PixelCanvas(W, H), seed = o.seed || 4;
  const n = o.frames || 8, ph = (frame / n) * Math.PI * 2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = y / H;
    // animated cell pattern: jitter sample position along a loop so frames tile in time
    const sx = x * 0.09 + Math.cos(ph) * 0.6, sy = y * 0.22 + Math.sin(ph) * 0.6;
    const cn = cellular(sx, sy, seed), edge = cn.f2 - cn.f1;
    const glow = clamp(1 - edge * 3.2, 0, 1) * (1 - v) ** 1.5;
    const jn = clamp(1 - (cn.f1 > 0 ? edge / Math.max(0.05, cn.f1) : 1) * 1.6, 0, 1);   // ~junction: edge thin relative to cell size
    const base = (1 - v) * 0.5;
    const k = base * 0.5 + glow * 0.7;
    if (k < 0.14 + v * 0.3) continue;
    // R2-style #15: lines #3fa89a on deep #0a2e36, #7fe8d0 only near junctions, never white
    const c = glow > 0.75 && jn > 0.35 ? EPAL.caustic : k > 0.36 ? EPAL.causticDim : hex('#0f3a3e');
    const a = clamp(k * 1.25, 0, 0.85);
    pc.set(x, y, [c[0], c[1], c[2], R(a * 255)], { e: mulc(c, k * 0.3), h: 0 });
  }
  return pc;
}

// ------------------------------------------------------------------ caustic net overlay (frames)
export function genCaustics(frame, o = {}) {
  const W = o.w || 64, H = o.h || 32, pc = new PixelCanvas(W, H), seed = o.seed || 6, n = o.frames || 8, ph = (frame / n) * Math.PI * 2;
  const sc = o.scale || 0.11;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = x * sc + Math.cos(ph + y * 0.05) * 0.45, sy = y * sc * 1.6 + Math.sin(ph) * 0.45;
    const cn = cellular(sx, sy, seed), edge = cn.f2 - cn.f1;
    const k = clamp(1 - edge * 5, 0, 1);
    const fade = o.fade === 'down' ? 1 - y / H : 1;
    if (k * fade < 0.3) continue;
    const c = k > 0.85 ? EPAL.caustic : EPAL.causticDim;
    pc.set(x, y, [c[0], c[1], c[2], R(clamp(k * fade * (o.alpha ?? 0.8), 0, 1) * 255)], { e: mulc(c, 0.4 * k * fade), h: 0 });
  }
  return pc;
}

// Animated parallax layer: like a 'sprites' layer but swaps frames over time (renderer.time).
// items: [{x, y, frame0}] in layer space; frames: () => [sprite...] built lazily (atlas exists by then).
export function animLayer({ parallax = 0.1, parallaxY, fps = 8, fog = 0, tint = [1, 1, 1, 1], emissive = 1, items, frames }) {
  let F = null;
  return {
    kind: 'custom', parallax,
    draw(r) {
      if (!F) F = frames();
      const gl = r.gl; gl.disable(gl.BLEND);
      r.batch.begin(r.p.fwd, r.W, r.H, { ...r._fog, uBright: 1 });
      const fi = Math.floor(r.time * fps);
      for (const it of items) {
        const s = F[(fi + (it.frame0 || 0)) % F.length];
        const [bx, by] = r.toBuf(it.x, it.y, parallax, parallaxY ?? parallax);
        if (bx + s.w < 0 || bx > r.W || by + s.h < 0 || by > r.H) continue;
        r.batch.push(s.set, bx, by, s.w, s.h, s.x, s.y, s.x + s.w, s.y + s.h, tint[0], tint[1], tint[2], tint[3] ?? 1, emissive, fog, it.flipX ? 1 : 0, 0);
      }
      r.batch.end();
    },
  };
}

// ------------------------------------------------------------------ registrations
const key = (n, d, ks) => `${n}:` + ks.map((k) => d[k] ?? '').join(':');
registerProp('E_column', (d) => ({ sprite: cached(key('E_column', d, ['w', 'h', 'seed', 'rimSide', 'dark', 'capY', 'balconyY', 'blocks']), () => genEColumn(d)), z: d.z ?? -20, tint: d.tint }));
registerProp('E_gear', (d) => {
  const s = cached(key('E_gear', d, ['r', 'teeth', 'spokes', 'seed', 'broken']), () => genGear(d));
  // anchor at the hub centre
  return { sprite: s, x: d.x - R(s.w / 2), y: d.y - R(s.h / 2), z: d.z ?? -18, tint: d.tint };
});
registerProp('E_ruin', (d) => ({ sprite: cached(key('E_ruin', d, ['w', 'h', 'seed']), () => genRuin(d)), z: d.z ?? -40 }));
registerProp('E_shaft', (d) => ({ sprite: cached(key('E_shaft', d, ['w', 'h', 'slant', 'alpha', 'seed']), () => genShaft(d)), z: d.z ?? -30, pass: d.pass || 'front', anchor: 'tc' }));
registerProp('E_rubble', (d) => ({ sprite: cached(key('E_rubble', d, ['w', 'h', 'seed', 'count']), () => { const pc = boulderPile({ ramp: EPAL.stone, light: L_DOWN, wide: 1.6, ...d }); weather(pc, { seed: d.seed || 3, moss: EPAL.algae, mossRate: 0.55 }); pc.computeNormals(1); return pc; }), z: d.z ?? -6 }));
registerProp('E_pipe', (d) => ({ sprite: cached(key('E_pipe', d, ['len', 'thick', 'vertical', 'seed']), () => {
  const v = d.vertical !== false, l = d.len || 100, t = d.thick || 8, pc = new PixelCanvas(v ? t + 2 : l, v ? l : t + 2);
  pipe(pc, v ? 1 : 0, v ? 0 : 1, l, t, { vertical: v, ramp: EPAL.iron.slice(1), light: L_DOWN, flange: 22 });
  weather(pc, { seed: d.seed || 2, moss: EPAL.algae, mossRate: 0.5, drip: EPAL.algae, dripRate: 0.2, dripLen: 8 });
  for (let i = 0; i < l * 0.15; i++) { const a = R(hash2(i, 1, 9) * l), b = 1 + R(hash2(i, 2, 9) * (t - 1)); v ? pc.set(b, a, EPAL.shell[1]) : pc.set(a, b, EPAL.shell[1]); }
  pc.computeNormals(1); return pc; }), z: d.z ?? -12 }));
registerProp('E_lamp', (d) => ({ sprite: cached(`E_lamp:${d.h || 46}`, () => { const pc = genLamp({ h: d.h }); weather(pc, { seed: 4, moss: EPAL.algae, mossRate: 0.5 }); return pc; }), z: d.z ?? 2 }));
registerProp('E_chain', (d) => chainProp({ sway: 6, wind: 0.4, ...d }, ['#020606', '#1e2a26', '#4e5a48', '#121a18']));
registerProp('E_kelp', (d) => {
  const frames = [0, 1, 2, 3, 4, 5, 6, 7].map((f) => cached(key('E_kelp', d, ['w', 'h', 'seed', 'strands']) + ':' + f, () => genKelp(f, d)));
  const off = R(hash2(d.x | 0, 3, 1) * 8);
  return { sprite: frames[0], z: d.z ?? 4, draw(r, t) { r.sprite(frames[(Math.floor(t * 5) + off) % 8], this.x, this.y, { z: this.z, parallax: this.parallax, flipX: d.flipX, tint: d.tint }); } };
});
registerProp('E_bio_lamp', (d) => {
  const s = cached(`E_bio:${d.seed || 8}:${d.h || 20}`, () => genBioLamp(d));
  return { sprite: s, z: d.z ?? 3, draw(r, t) {
    r.sprite(s, this.x, this.y, { z: this.z, emissive: 1 + 0.25 * Math.sin(t * 1.7 + d.x) });
    r.light({ x: d.x, y: this.y + 4, color: [0.55, 1, 0.92], radius: d.radius || 70, intensity: (d.intensity ?? 0.6) * (0.85 + 0.15 * Math.sin(t * 1.7 + d.x)), z: 12, halo: 0.8, k: 10 });
  } };
});
// Bubble emitter: def {x, y, rate, spread}
registerProp('E_bubbles', (d) => {
  let acc = 0;
  const B = { life: [2.5, 5], size: [1, 1], vx: [-2, 2], vy: [-22, -12], gravity: -5, drag: 0.4, color: ['#c8fff8', '#7fe8d0', '#9ffff0'], emissive: 0.9, fade: true, flicker: 0.2, wind: 0.6, spread: d.spread ?? 3 };
  return { update(dt, t, scene) { acc += dt * (d.rate ?? 3) * (0.6 + 0.8 * Math.max(0, Math.sin(t * 0.9 + d.x))); while (acc >= 1) { acc -= 1; scene.particles.emit(B, d.x, d.y, 1); } } };
});
// Caustic net overlay over a surface: def {x, y (top-left), w, h, alpha, fade, scale}
registerProp('E_caustics', (d) => {
  const frames = [0, 1, 2, 3, 4, 5, 6, 7].map((f) => cached(key('E_caus', d, ['w', 'h', 'seed', 'alpha', 'fade', 'scale']) + ':' + f, () => genCaustics(f, d)));
  return { sprite: frames[0], x: d.x, y: d.y, z: d.z ?? 30, draw(r, t) { r.sprite(frames[Math.floor(t * 7) % 8], this.x, this.y, { z: this.z, pass: 'front', parallax: this.parallax, emissive: 1 }); } };
});
// Rippling surface strip seen from below (world prop with low parallax so it sits behind everything)
registerProp('E_surface', (d) => {
  const frames = [0, 1, 2, 3, 4, 5, 6, 7].map((f) => cached(key('E_surf', d, ['w', 'h', 'seed']) + ':' + f, () => genSurface(f, d)));
  return { sprite: frames[0], x: d.x, y: d.y, z: d.z ?? -100, draw(r, t) { r.sprite(frames[Math.floor(t * 6) % 8], this.x, this.y, { z: this.z, pass: 'front', parallax: this.parallax, emissive: 1 }); } };
});
registerProp('E_vine', (d) => {
  const frames = [0, 1, 2, 3].map((f) => cached(key('E_vine', d, ['len', 'strands', 'seed', 'leaf']) + ':' + f, () => genVine(f, d)));
  const off = R(hash2(d.x | 0, 5, 2) * 4);
  return { sprite: frames[0], z: d.z ?? -12, anchor: 'tc', draw(r, t) { r.sprite(frames[(Math.floor(t * 1.6) + off) % 4], this.x, this.y, { z: this.z, parallax: this.parallax, tint: d.tint }); } };
});
registerProp('E_kelpfg', (d) => ({ sprite: cached(key('E_kelpfg', d, ['h', 'seed']), () => genKelp(1, { h: d.h || 70, w: 30, strands: 5, seed: d.seed, colors: ['#010605', '#03100c', '#061a14', '#0a2a1e', '#12382a'].map(hex) })), z: 20 }));
// Sunken tower (bg): the Causeway tower generator in drowned blues, broken top, hanging weed strands.
registerProp('E_tower', (d) => ({ sprite: cached(key('E_tower', d, ['w', 'h', 'seed']), () => {
  const pc = genTower({ w: d.w || 110, h: d.h || 260, seed: d.seed || 3, slim: 1, ramp: EPAL.far, rimColor: '#2a6a70', lit: 0, turrets: false });
  const rng = new RNG((d.seed || 3) + 50);
  const cut = R(pc.h * rng.range(0.08, 0.2)); // broken crown
  for (let y = 0; y < cut + 6; y++) for (let x = 0; x < pc.w; x++) if (y < cut || hash2(x >> 1, y, 3) < (cut + 6 - y) / 8) pc.erase(x, y);
  for (let k = 0; k < pc.w / 3; k++) { const x = rng.int(0, pc.w - 1); let y = cut + rng.int(0, pc.h * 0.7); if (!pc.alpha(x, y)) continue; const len = rng.int(5, 26); for (let j = 0; j < len; j++) pc.set(x + R(Math.sin(j * 0.35 + k) * 1.2), y + j, j < 3 ? [24, 60, 50] : [12, 40, 36]); }
  return pc; }), z: d.z ?? -40 }));

// ------------------------------------------------------------------ pump gauge (E5): brass ring, glowing biolum face, needle
export function genGauge(o = {}) {
  const r = o.r || 6, S = r * 2 + 3, c = S / 2, pc = new PixelCanvas(S, S), brass = makeRamp(['#1a1408', '#3e3018', '#6e5428', '#a07c3c', '#d0a85a'], 8), face = EPAL.bio;
  const na = o.angle ?? -0.6;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = x + 0.5 - c, dy = y + 0.5 - c, d = Math.hypot(dx, dy); if (d > r + 1) continue;
    if (d > r - 1) pc.set(x, y, rampAt(brass, 0.5 + (-dx - dy) / (d + 1) * 0.4, x, y), { h: 0.9, n: [dx / (d + 1) * 0.7, dy / (d + 1) * 0.7] });
    else {
      const along = dx * Math.cos(na) + dy * Math.sin(na), across = -dx * Math.sin(na) + dy * Math.cos(na);
      const needle = along > -1 && along < r - 1.5 && Math.abs(across) < 0.6;
      const tick = d > r - 2.2 && (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 2 === 0);
      if (needle || tick) pc.set(x, y, hex('#1a2a26'), { h: 0.5 });
      else pc.set(x, y, mulc(face, 0.5), { h: 0.3, e: mulc(face, 0.9 - d / r * 0.4) });
    }
  }
  return pc;
}
registerProp('E_gauge', (d) => {
  const s = cached(`E_gauge:${d.r || 6}:${d.angle ?? ''}`, () => genGauge(d));
  return { sprite: s, z: d.z ?? -4, draw(r, t) {
    r.sprite(s, this.x, this.y, { z: this.z, emissive: 1 + 0.2 * Math.sin(t * 2.3 + d.x) });
    r.light({ x: d.x, y: this.y + s.h / 2, color: [0.55, 1, 0.92], radius: d.radius || 46, intensity: d.intensity ?? 0.5, z: 10, halo: 0.6, k: 10, shadow: false });
  } };
});
