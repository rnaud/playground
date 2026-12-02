// game/player/rig.js — Wren's procedural pixel rig.
//   solvePose(pose)          -> joints + outline polygons in LOCAL space (facing right, y down,
//                               origin = feet centre on the ground). Poses are small param objects
//                               (see DEFAULT_POSE) encoded from references/anim/wren-*/ frames.
//   new WrenSecondary()      -> scarf (verlet), 5 cloak-hem strands (verlet + shape springs),
//                               lantern pendulum, hanging chain-blade pendulum. World space.
//   paintWren(pc, J, sec, o) -> rasterises everything 1:1 into a PixelCanvas (albedo, emissive,
//                               height/normals), then rim highlight + selective dark outline.
// Nothing here touches WebGL, so the pose sheet renders it with a plain 2D canvas.

import { hex } from '../../engine/pixel.js';

export const PAL = {
  cloak: ['#0f0f13', '#141418', '#1e1f24', '#2c2d34'], rim: '#6a6e7c', rimHi: '#848898',   // STYLE R2 #14: lit rim lifted so she reads on dark/teal
  scarf: ['#1c5a50', '#2f8a78', '#4fb8a0'], scarfRim: '#4fb8a0',
  leg: '#1a1c22', legLit: '#2a2c34', boot: ['#3a2a20', '#5a4030'],
  brass: ['#6a4a20', '#b8803a', '#e0b060'], glow: ['#ff9030', '#ffb050', '#fff0c0'],
  blade: ['#6a7070', '#a8b0b0', '#e8f0f0'], face: '#040406', eye: '#fff0c8', outline: '#060609',
  smear: ['#a8e8f0', '#f4fdff'], glove: '#3a2a20',
};
const C = {}; for (const k in PAL) C[k] = Array.isArray(PAL[k]) ? PAL[k].map(hex) : hex(PAL[k]);
export const COL = C;

// material ids (kept in a side buffer for the post passes)
export const M = { NONE: 0, CLOAK: 1, HOOD: 2, SCARF: 3, LEG: 4, BOOT: 5, BRASS: 6, GLOW: 7, BLADE: 8, CHAIN: 9, EYE: 10, FACE: 11, SMEAR: 12, GLOVE: 13, OUT: 14 };
const H_OF = { 1: 0.55, 2: 0.75, 3: 0.8, 4: 0.5, 5: 0.6, 6: 0.9, 7: 0.9, 8: 0.95, 9: 0.9, 10: 0.7, 11: 0.4, 12: 0.9, 13: 0.7 };

export const DEFAULT_POSE = {
  x: 0, y: 0,          // root offset (px), y down
  hip: 8,              // hip height above root
  lean: 3,             // torso lean, degrees, + = forward
  head: 0,             // extra hood rotation, + = nod forward, - = tip tilts back
  lt: 6, ls: 0, bt: -6, bs: 0,   // FK legs: thigh angle from straight down (+ fwd), knee bend (+ foot goes back)
  // fF / fB: [x, y] foot targets -> 2-bone IK (knee bends forward); overrides lt/ls/bt/bs
  fa: 15, ff: 25,      // front (blade) arm: upper angle from down (+ fwd/up), forearm bend
  // ba / bf: back arm (only drawn when given)
  lan: 0,              // lantern pendulum rest offset (deg, + = swings forward)
  flare: 0.4,         // cloak hem spread 0..1
  hemBack: 0,          // extra backward rest angle of hem strands (deg)
  scarfUp: 0,          // scarf rest angle bias (deg, + = lifts backward/up)
  // blade: [angleDeg, dist] polar from the front shoulder (0 fwd, -90 up); null = hangs from hand
  // smear: [a0, a1, r, width, flat] arc around the shoulder
  sx: 1, sy: 1,        // squash/stretch about the feet
  eyes: 1,             // 0 = closed / dark
  plant: false,        // FK legs: shift so the lowest foot touches y=0 (then + y)
};

const RAD = Math.PI / 180;
const dirDown = (deg) => [Math.sin(deg * RAD), Math.cos(deg * RAD)];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];

const THIGH = 4, SHIN = 4, UPPER = 3.6, FORE = 3.4;
export const HEM = [ // torso-frame anchors (a fwd, b up from hip), strand length, segments
  { a: 4.4, b: 2.4, len: 5.0 }, { a: 2.2, b: 2.0, len: 6.0 }, { a: 0, b: 1.8, len: 5.4 },
  { a: -2.4, b: 2.0, len: 6.4 }, { a: -4.6, b: 2.4, len: 7.0 },
];
export const HEM_SEGS = 3;

function ik(hip, foot) {
  const dx = foot[0] - hip[0], dy = foot[1] - hip[1];
  let d = Math.hypot(dx, dy); const maxd = THIGH + SHIN - 0.05;
  const ux = dx / (d || 1), uy = dy / (d || 1);
  if (d > maxd) d = maxd;
  const a = Math.acos(Math.max(-1, Math.min(1, (THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d || 1))));
  const c = Math.cos(a), s = Math.sin(a);
  const k1 = [hip[0] + (ux * c - uy * s) * THIGH, hip[1] + (ux * s + uy * c) * THIGH];
  const k2 = [hip[0] + (ux * c + uy * s) * THIGH, hip[1] + (-ux * s + uy * c) * THIGH];
  const knee = k1[0] > k2[0] ? k1 : k2;
  return { knee, foot: [hip[0] + ux * d, hip[1] + uy * d] };
}

// Solve a pose into local-space joints and polygons.
export function solvePose(pose) {
  const p = { ...DEFAULT_POSE, ...pose };
  const hip0 = [p.x, -p.hip];
  const fk = (t, s, hip) => { const knee = add(hip, dirDown(t), THIGH); return { knee, foot: add(knee, dirDown(t - s), SHIN) }; };
  let legF = p.fF ? ik(hip0, [p.fF[0] + p.x, p.fF[1]]) : fk(p.lt, p.ls, hip0);
  let legB = p.fB ? ik(hip0, [p.fB[0] + p.x, p.fB[1]]) : fk(p.bt, p.bs, hip0);
  let dy = p.y;
  if (p.plant && !p.fF) dy += -Math.max(legF.foot[1], legB.foot[1]);
  const sh = (q) => [q[0], q[1] + dy];
  const hip = sh(hip0);
  legF = { knee: sh(legF.knee), foot: sh(legF.foot) }; legB = { knee: sh(legB.knee), foot: sh(legB.foot) };
  const l = p.lean * RAD, u = [Math.sin(l), -Math.cos(l)], f = [Math.cos(l), Math.sin(l)];
  const T = (a, b) => [hip[0] + f[0] * a + u[0] * b, hip[1] + f[1] * a + u[1] * b];
  const neck = T(0, 7.4);
  const m = (p.lean + p.head) * RAD, hu = [Math.sin(m), -Math.cos(m)], hf = [Math.cos(m), Math.sin(m)];
  const Hd = (a, b) => [neck[0] + hf[0] * a + hu[0] * b, neck[1] + hf[1] * a + hu[1] * b];
  // hood: tall point tilted back, 8.6 px above the neck
  const hood = [[2.0, -0.4], [3.6, 0.6], [4.4, 2.6], [4.3, 4.6], [3.4, 6.0], [1.4, 7.4], [-0.9, 8.9], [-2.6, 9.9], [-3.0, 8.0], [-3.6, 5.8], [-3.9, 3.4], [-3.7, 1.0], [-2.8, -0.5]].map(([a, b]) => Hd(a, b));
  const face = [[-0.4, 1.0], [2.9, 1.0], [3.0, 4.0], [2.3, 5.0], [0.6, 4.8], [-0.5, 3.6]].map(([a, b]) => Hd(a, b));
  const eyeA = Hd(2.0, 2.9), eyeB = Hd(0.0, 2.9);
  const hoodFold = [Hd(-0.6, 7.2), Hd(-1.6, 2.4)];
  const scarfBand = [[-3.4, 1.0], [0.6, 1.2], [3.9, 0.9], [3.7, -1.0], [0.4, -1.1], [-3.2, -0.9]].map(([a, b]) => Hd(a, b));
  const scarfKnot = [Hd(3.0, -0.6), Hd(3.3, -2.6)];
  const scarfAnchor = Hd(-2.4, 0.4);
  const cloakFront = [T(2.4, 7.6), T(3.7, 6.4), T(4.3, 4.0)];
  const cloakBack = [T(-4.6, 4.0), T(-4.2, 6.4), T(-2.8, 7.6)];
  const hem = HEM.map((h, i) => ({ anchor: T(h.a, h.b), len: h.len, s: h.a / 4.5, i }));
  const belt = [T(-3.2, 0.6), T(3.6, 0.9)];
  // arms
  const S = T(1.1, 6.1), S2 = T(-0.6, 6.3);
  let elbow, hand, bladeAt = null;
  if (p.blade) {
    const a = p.blade[0] * RAD; bladeAt = [S[0] + Math.cos(a) * p.blade[1], S[1] + Math.sin(a) * p.blade[1]];
    if (p.aim !== false) {
      const dx = bladeAt[0] - S[0], dy2 = bladeAt[1] - S[1], d = Math.hypot(dx, dy2) || 1;
      elbow = add(S, [dx / d, dy2 / d], UPPER); hand = add(S, [dx / d, dy2 / d], Math.min(d, UPPER + FORE - 0.5));
    }
  }
  if (!hand && p.handAt) { // 2-bone IK to a local target (e.g. the wall), elbow bends down/back
    const tx = p.x + p.handAt[0], ty = p.handAt[1] + dy, dx = tx - S[0], dy2 = ty - S[1];
    let d = Math.hypot(dx, dy2); const ux = dx / (d || 1), uy = dy2 / (d || 1); d = Math.min(d, UPPER + FORE - 0.05);
    const a = Math.acos(Math.max(-1, Math.min(1, (UPPER * UPPER + d * d - FORE * FORE) / (2 * UPPER * d || 1))));
    const c = Math.cos(a), sn = Math.sin(a);
    const e1 = [S[0] + (ux * c - uy * sn) * UPPER, S[1] + (ux * sn + uy * c) * UPPER], e2 = [S[0] + (ux * c + uy * sn) * UPPER, S[1] + (-ux * sn + uy * c) * UPPER];
    elbow = e1[1] > e2[1] ? e1 : e2; hand = [S[0] + ux * d, S[1] + uy * d];
  }
  const UP = p.reach ? UPPER + 0.8 : UPPER, FO = p.reach ? FORE + 0.8 : FORE;   // reaching arms extend past the cloak
  if (!hand) { elbow = add(S, dirDown(p.fa), UP); hand = add(elbow, dirDown(p.fa + p.ff), FO); }
  let arm2 = null;
  if (p.ba !== undefined) { const e = add(S2, dirDown(p.ba), UP); arm2 = { s: S2, e, h: add(e, dirDown(p.ba + (p.bf || 0)), FO) }; }
  const lanPivot = p.lanGround !== undefined ? [p.x + p.lanGround, -3.4 + dy * 0] : p.lanHand ? add(hand, [0, 0.5]) : T(2.2, 2.2 + (p.lanY || 0));
  const J = { p, hip, neck, legF, legB, hood, face, eyeA, eyeB, hoodFold, scarfBand, scarfKnot, scarfAnchor, cloakFront, cloakBack, hem,
    belt, S, elbow, hand, arm2, bladeAt, lanPivot, T, Hd };
  // squash & stretch about the feet (applied to every point)
  if (p.sx !== 1 || p.sy !== 1) {
    const sc = (q) => { q[0] *= p.sx; q[1] *= p.sy; };
    const walk = (v) => { if (Array.isArray(v) && typeof v[0] === 'number') sc(v); else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') for (const k in v) if (k !== 'p') walk(v[k]); };
    for (const k of ['hip', 'neck', 'legF', 'legB', 'hood', 'face', 'eyeA', 'eyeB', 'hoodFold', 'scarfBand', 'scarfKnot', 'scarfAnchor', 'cloakFront', 'cloakBack', 'belt', 'S', 'elbow', 'hand', 'arm2', 'bladeAt', 'lanPivot']) walk(J[k]);
    for (const h of J.hem) sc(h.anchor);
  }
  return J;
}

// ------------------------------------------------------------------ secondary motion (world space)
class Strand {
  constructor(n, seg, x, y) { this.seg = seg; this.p = []; for (let i = 0; i < n; i++) this.p.push({ x, y: y + i * seg, px: x, py: y + i * seg }); }
  reset(x, y, dir) { this.p.forEach((q, i) => { q.x = q.px = x + dir[0] * i * this.seg; q.y = q.py = y + dir[1] * i * this.seg; }); }
  // anchor (world), rest direction (unit, world), spring k (1/s^2), gravity, damping, wind accel
  // Damping is applied RELATIVE to the anchor's motion (points follow the body); kd adds a
  // stylised air drag proportional to the body velocity (trailing flags when running/falling).
  step(dt, ax, ay, rest, k, g, damp, wind, t, seed, kd = 0.06, kdy = kd) {
    const P = this.p, n = P.length;
    const cl = (v) => Math.max(-6, Math.min(6, v));
    const avx = cl(ax - P[0].x), avy = cl(ay - P[0].y);
    P[0].px = P[0].x; P[0].py = P[0].y; P[0].x = ax; P[0].y = ay;
    for (let i = 1; i < n; i++) {
      const q = P[i];
      const gust = 0.7 + 0.3 * Math.sin(t * 3.1 + i * 0.9 + seed) + 0.2 * Math.sin(t * 7.3 + i * 1.7 + seed * 2);
      const tx = ax + rest[0] * this.seg * i, ty = ay + rest[1] * this.seg * i;
      const fx = (tx - q.x) * k + wind[0] * gust * (i / (n - 1)), fy = (ty - q.y) * k + g + wind[1] * gust * (i / (n - 1));
      const vx = avx + (q.x - q.px - avx) * damp - avx * kd, vy = avy + (q.y - q.py - avy) * damp - avy * kdy;
      q.px = q.x; q.py = q.y; q.x += vx + fx * dt * dt; q.y += vy + fy * dt * dt;
    }
    for (let it = 0; it < 3; it++) for (let i = 0; i < n - 1; i++) {
      const a = P[i], b = P[i + 1], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-6, df = (d - this.seg) / d;
      if (i === 0) { b.x -= dx * df; b.y -= dy * df; } else { a.x += dx * df * 0.5; a.y += dy * df * 0.5; b.x -= dx * df * 0.5; b.y -= dy * df * 0.5; }
    }
    this.inext();
  }
  inext() { // inextensible pass from the anchor out (no stretching under strong airflow / after bend)
    const P = this.p;
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-6;
      if (d > this.seg) { b.x = a.x + dx / d * this.seg; b.y = a.y + dy / d * this.seg; }
    }
  }
  // Bend limit: consecutive segments differ by <= maxDeg (rotates the outer point about its parent).
  bend(maxDeg) {
    const P = this.p, lim = maxDeg * RAD;
    for (let i = 2; i < P.length; i++) {
      const a = P[i - 2], b = P[i - 1], c = P[i];
      const a1 = Math.atan2(b.y - a.y, b.x - a.x), a2 = Math.atan2(c.y - b.y, c.x - b.x);
      let d = a2 - a1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      if (Math.abs(d) <= lim) continue;
      const na = a1 + Math.sign(d) * lim, l = Math.hypot(c.x - b.x, c.y - b.y);
      const nx = b.x + Math.cos(na) * l, ny = b.y + Math.sin(na) * l, ddx = nx - c.x, ddy = ny - c.y;
      for (let j = i; j < P.length; j++) { P[j].x += ddx; P[j].y += ddy; }   // carry the rest of the tail along
    }
  }
  // Rotate the whole strand about its anchor by ang (rad).
  rotate(ang) {
    const P = this.p, o = P[0], cs = Math.cos(ang), sn = Math.sin(ang);
    for (let i = 1; i < P.length; i++) {
      const q = P[i], dx = q.x - o.x, dy = q.y - o.y; q.x = o.x + dx * cs - dy * sn; q.y = o.y + dx * sn + dy * cs;
    }
  }
  shift(dx, dy) { for (const q of this.p) { q.x += dx; q.y += dy; q.px += dx; q.py += dy; } }
}

class Pendulum { // angle phi from straight down (world, + = towards +x)
  constructor(len) { this.len = len; this.a = 0; this.v = 0; this.lx = null; this.lvx = 0; }
  step(dt, px, py, rest, kRest = 30, damp = 3) {
    const vx = this.lx === null ? 0 : (px - this.lx) / dt, ax = (vx - this.lvx) / dt;
    this.lx = px; this.lvx = vx;
    const g = 420 / this.len;
    const acc = -g * Math.sin(this.a) - (Math.max(-3000, Math.min(3000, ax)) / this.len) * Math.cos(this.a) * 0.6 + kRest * (rest - this.a) - damp * this.v;
    this.v += acc * dt; this.a += this.v * dt;
    if (this.a > 1.5) { this.a = 1.5; this.v *= -0.3; } if (this.a < -1.5) { this.a = -1.5; this.v *= -0.3; }
  }
  end(px, py) { return [px + Math.sin(this.a) * this.len, py + Math.cos(this.a) * this.len]; }
}

export class WrenSecondary {
  constructor() {
    this.scarf = new Strand(9, 1.6, 0, 0);
    this.hem = HEM.map((h) => new Strand(HEM_SEGS + 1, h.len / HEM_SEGS, 0, 0));
    this.lantern = new Pendulum(2.6);
    this.hook = new Pendulum(3.2);
    this.t = Math.random() * 10; this.init = false;
  }
  // J: solved pose; W(q) local->world mapper; facing; wind world accel; vel = body velocity (for heuristics)
  update(dt, J, W, facing, wind, speed = 0, vel = null) {
    this.t += dt;
    const p = J.p, sa = W(J.scarfAnchor);
    const restDir = (deg) => { const d = dirDown(deg); return [d[0] * facing, d[1]]; };
    if (!this.init) {
      this.init = true;
      this.scarf.reset(sa[0], sa[1], restDir(-30 - p.scarfUp));
      J.hem.forEach((h, i) => { const a = W(h.anchor); this.hem[i].reset(a[0], a[1], restDir(h.s * p.flare * 100 - p.hemBack)); });
    }
    // rising: the airflow pushes the tail back and up instead of gravity dragging it under the feet
    const rise = vel && vel[1] < 0 ? -vel[1] : 0, fall = vel && vel[1] > 0 ? vel[1] : 0;
    this.scarf.step(dt, sa[0], sa[1], restDir(-14 - p.scarfUp), 16, 160 / (1 + speed / 50), 0.9,
      [wind[0] * 0.9 - facing * (rise * 0.6 + fall * 0.9), wind[1] * 0.9 - 30 - rise * 0.5], this.t, 1.3, 0.12);
    this.scarf.bend(25);
    { // endpoint limits: tip never below hip height - 2, never past straight up (rotate the curve, keep its shape)
      const P = this.scarf.p, hipY = W(J.hip)[1] + 2, o = P[0];
      let rot = 0;
      for (let k = 0; k < 24; k++) {
        const tp = P[P.length - 1];
        const low = tp.y > hipY, overUp = tp.y < o.y && (tp.x - o.x) * facing > -1.1 * (o.y - tp.y);   // within ~48 deg of straight up (antenna) or forward
        if (!low && !overUp) break;
        this.scarf.rotate((low ? 1 : -1) * facing * 6 * RAD); rot++;                  // low: swing back/up; over: swing back
      }
      if (rot) for (const q of P) { q.px = q.x - (q.x - q.px) * 0.7; q.py = q.y - (q.y - q.py) * 0.7; }
    }
    J.hem.forEach((h, i) => {
      const a = W(h.anchor);
      this.hem[i].seg = (h.len / HEM_SEGS) * (1 + p.flare * 0.5) * (p.hemLen || 1) * (h.a > 1 ? (p.hemFront || 1) : 1);
      this.hem[i].step(dt, a[0], a[1], restDir(h.s * p.flare * 100 - p.hemBack - p.lean * 0.4), 70 + p.flare * 90, 160, 0.84, [wind[0] * 0.7, wind[1] * 0.6], this.t, i * 2.1, 0.07, 0.022);
    });
    const lp = W(J.lanPivot);
    this.lantern.step(dt, lp[0], lp[1], (p.lan * RAD) * facing, p.lanHand || p.lanGround !== undefined ? 80 : 26, 4);
    const hp = W(J.hand);
    this.hook.step(dt, hp[0], hp[1], 0.25 * facing, 18, 3);
  }
  shift(dx, dy) { this.scarf.shift(dx, dy); this.hem.forEach((s) => s.shift(dx, dy)); this.lantern.lx = this.lantern.lx === null ? null : this.lantern.lx + dx; this.hook.lx = this.hook.lx === null ? null : this.hook.lx + dx; }
}

// ------------------------------------------------------------------ painter
const RIM = [], OUTL = [], BRIM = [], GE = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]]; let GEi = 0;
const E_SMW = [150, 180, 190], E_SMC = [60, 110, 120], E_RING = [255, 230, 170], E_EYE = [255, 236, 196], E_EYE2 = [200, 184, 150];
const E_RELIC = [200, 255, 240], E_RELIC2 = [90, 230, 200], E_RELIC3 = [255, 255, 255];
export function makeMatBuffer(pc) { return new Uint8Array(pc.w * pc.h); }

// pc: PixelCanvas (cleared), mat: Uint8Array, J: solved pose, sec: WrenSecondary,
// o: { ox, oy (canvas px of feet), wox, woy (world coord of canvas 0,0), facing, rimSide (-1 light from left),
//      t (time, flicker), lanternGlow (0..2), blink (bool) }
export function paintWren(pc, mat, J, sec, o) {
  const F = o.facing, p = J.p;
  const L = (q) => [o.ox + q[0] * F, o.oy + q[1] - 0.6];      // local -> canvas (y=0 is the ground line)
  const Wc = (q) => [q.x - o.wox, q.y - o.woy - 0.6];          // world strand point -> canvas
  const PA = pc.albedo, PE = pc.emissive, PH = pc.height, PW = pc.w, PHt = pc.h;
  const put = (x, y, c, m, e) => {   // direct channel writes: no per-pixel allocation
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= PW || y >= PHt) return;
    const i = y * PW + x, j = i * 4;
    PA[j] = c[0]; PA[j + 1] = c[1]; PA[j + 2] = c[2]; PA[j + 3] = 255; PH[i] = H_OF[m] ?? 0.5;
    if (e) { PE[i * 3] = e[0]; PE[i * 3 + 1] = e[1]; PE[i * 3 + 2] = e[2]; }
    mat[i] = m;
  };
  const poly = (pts, fn, m) => pc.polygon(pts, (x, y) => { const c = fn(x, y); if (c) mat[y * pc.w + x] = m; return c; }, { h: H_OF[m] });
  const disc = (x, y, r, c, m) => { for (let j = Math.floor(y - r); j <= Math.ceil(y + r); j++) for (let i = Math.floor(x - r); i <= Math.ceil(x + r); i++) if ((i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2 <= r * r) put(i, j, typeof c === 'function' ? c(i, j) : c, m); };
  const stroke = (a, b, r, c, m) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2)); for (let k = 0; k <= n; k++) { const t = k / n; disc(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, r, c, m); } };
  const line = (a, b, c, m, e) => { // Bresenham with paint fn (i, n)
    let x0 = Math.round(a[0]), y0 = Math.round(a[1]); const x1 = Math.round(b[0]), y1 = Math.round(b[1]);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let err = dx + dy, i = 0;
    for (;;) { put(x0, y0, typeof c === 'function' ? c(i) : c, m, e); i++; if (x0 === x1 && y0 === y1) break; const e2 = 2 * err; if (e2 >= dy) { err += dy; x0 += sx; } if (e2 <= dx) { err += dx; y0 += sy; } }
  };
  const hipC = L(J.hip);

  const groundY = o.oy - 1.6;                                  // canvas y of local y = -1 (nothing below the floor)
  // 2. back arm (optional)
  if (J.arm2) { const up2 = J.arm2.h[1] < J.S[1] - 1.5; stroke(L(J.arm2.s), L(J.arm2.e), 0.8, up2 ? C.cloak[3] : C.cloak[1], M.CLOAK); stroke(L(J.arm2.e), L(J.arm2.h), 0.7, up2 ? C.rim : C.cloak[2], M.CLOAK); const g2 = L(J.arm2.h); put(g2[0], g2[1], C.boot[1], M.GLOVE); put(g2[0] - F, g2[1], C.glove, M.GLOVE); }

  // 3. legs (back leg darker); boots = bottom ~2 px of the shin + a toe
  const leg = (lg, dark) => {
    const hp = L(J.hip), kn = L(lg.knee), ft = L(lg.foot);
    stroke(hp, kn, 0.85, dark ? C.cloak[0] : C.leg, M.LEG);
    const bootStart = [kn[0] + (ft[0] - kn[0]) * 0.5, kn[1] + (ft[1] - kn[1]) * 0.5];
    stroke(kn, bootStart, 0.8, dark ? C.cloak[0] : C.leg, M.LEG);
    stroke(bootStart, ft, dark ? 0.6 : 0.9, C.boot[0], M.BOOT);
    // toe: perpendicular to the shin, on the facing side
    const sdx = ft[0] - kn[0], sdy = ft[1] - kn[1], sl = Math.hypot(sdx, sdy) || 1;
    let tx = -sdy / sl, ty = sdx / sl; if (tx * F < 0) { tx = -tx; ty = -ty; }
    put(ft[0] + tx * 1.4, ft[1] + ty * 1.4 + 0.3, C.boot[0], M.BOOT);
    put(bootStart[0], bootStart[1], dark ? C.boot[0] : C.boot[1], M.BOOT);
  };
  leg(J.legB, true);
  leg(J.legF, false);

  // 4. cloak: shoulders -> strand-driven ragged hem (polygon), folds + shading
  const hs = sec.hem.map((s) => s.p.map(Wc));
  const n = hs.length;
  const neckC = L(J.neck);
  const lean = p.lean * RAD;
  const shade = (x, y) => {
    // torso-local coords for shading: a (fwd), b (up) from the hip
    const dx = (x + 0.5 - hipC[0]) * F, dy = y + 0.5 - hipC[1];
    const a = dx * Math.cos(lean) + dy * Math.sin(lean), b = dx * Math.sin(lean) - dy * Math.cos(lean);
    let v = 1;
    if (a > 1.2 && b > 1.5) v = 2;                                   // lit front/shoulder plane
    if (a < -2.2) v = 0.6;                                           // back half in shadow
    if (b < 0) v -= 0.4;                                             // hem region darker
    if (((Math.floor(a + 20) % 3) === 0) && b < 4.5) v -= 0.6;       // vertical fold lines
    return v >= 2 ? C.cloak[3] : v >= 1 ? C.cloak[2] : v >= 0.4 ? C.cloak[1] : C.cloak[0];
  };
  // hem strands as tapered ribbons (teeth); drawn first so the body covers their roots
  for (let i = n - 1; i >= 0; i--) {
    const q = hs[i], m = q.length, left = [], right = [];
    const w0 = 2.2, w1 = 0.5;
    for (let k = 0; k < m; k++) {
      const a = q[Math.max(0, k - 1)], b = q[Math.min(m - 1, k + 1)];
      const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      const w = w0 + (w1 - w0) * (k / (m - 1));
      left.push([q[k][0] - dy / l * w, q[k][1] + dx / l * w]); right.push([q[k][0] + dy / l * w, q[k][1] - dx / l * w]);
    }
    const tip = q[m - 1], last = q[m - 2];
    const tipX = [tip[0] + (tip[0] - last[0]) * 0.35, tip[1] + (tip[1] - last[1]) * 0.35];
    const ribbon = [...left, tipX, ...right.reverse()];
    const dark = i % 2 === 1;
    poly(ribbon, (x, y) => { const c = shade(x, y); return dark && c === C.cloak[2] ? C.cloak[1] : c; }, M.CLOAK);
  }
  const pts = [];
  J.cloakFront.forEach((q) => pts.push(L(q)));
  for (let i = 0; i < n; i++) pts.push(hs[i][Math.min(2, hs[i].length - 2)]);   // body reaches 2/3 down the strands; last segment = tooth
  J.cloakBack.forEach((q) => pts.push(L(q)));
  poly(pts, shade, M.CLOAK);
  // shoulder cape edge: 1px lighter line from neck to front shoulder
  line(L(J.cloakFront[0]), L(J.cloakFront[2]), C.cloak[3], M.CLOAK);
  // belt strap glimpsed in the cloak opening + buckle
  line(L(J.T(1.2, 3.0)), L(J.T(3.4, 3.4)), C.boot[0], M.BOOT);
  put(...L(J.T(2.4, 3.2)), C.brass[1], M.BRASS);

  // 4b. scarf tail, painted OVER the cloak so it always reads: ~13 px, 2 px wide for the first 5 points,
  // 1 px for the rest, frayed dark tip. Shape comes from the verlet sim (bend <= 25 deg, tip >= hip height).
  {
    const raw = sec.scarf.p.map(Wc), sp = [raw[0]], sn = raw.length;
    { // travelling ripple across the streamer (stronger when it streams sideways)
      const ex = raw[sn - 1][0] - raw[0][0], ey = raw[sn - 1][1] - raw[0][1], el = Math.hypot(ex, ey) || 1;
      const nx = -ey / el, ny = ex / el, amp = 0.3 + 0.8 * Math.abs(ex) / el, tt = o.t || 0;
      for (let i = 1; i < sn; i++) { const k = Math.sin(tt * 11 - i * 0.85) * amp * (i / (sn - 1)); raw[i] = [raw[i][0] + nx * k, raw[i][1] + ny * k]; }
    }
    const side = -F;
    for (let i = 1; i < sn; i++) sp.push(raw[i]);
    if (p.curl) for (let i = sn - 3; i < sn; i++) sp[i] = [sp[i][0] + F * (i - sn + 4) / 3, sp[i][1]];   // idle: tip curls forward
    for (let i = 0; i < sn - 1; i++) {
      const a = sp[i], b = sp[i + 1];
      if (i < 5) {
        const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
        let nx = -dy / l, ny = dx / l; if (ny < 0) { nx = -nx; ny = -ny; }   // second row below / under-side
        line([a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], C.scarf[0], M.SCARF);
      }
      line(a, b, i >= sn - 3 ? C.scarf[0] : C.scarf[1], M.SCARF);
    }
    const t1 = sp[sn - 1], t0 = sp[sn - 2];
    put(t1[0] + Math.sign(t1[0] - t0[0] || side), t1[1] + 1, C.scarf[0], M.SCARF);  // frayed 2-pixel tip
  }

  // 5. hood
  poly(J.hood.map(L), (x, y) => {
    const dx = (x + 0.5 - neckC[0]) * F, dy = neckC[1] - (y + 0.5);
    if (dy > 5.2 && dx > -0.5) return C.cloak[3];
    if (dx < -2.2 || dy < 1.0) return C.cloak[1];
    return C.cloak[2];
  }, M.HOOD);
  line(L(J.hoodFold[0]), L(J.hoodFold[1]), C.cloak[1], M.HOOD);
  poly(J.face.map(L), () => C.face, M.FACE);
  // eyes: two pale emissive pixels with a 1 px gap (snap B to A - 2*F so they never merge)
  if (p.eyes && !o.blink) {
    const ea = L(J.eyeA).map(Math.round);
    put(ea[0], ea[1], C.eye, M.EYE, E_EYE);
    put(ea[0] - 2 * F, ea[1], C.eye, M.EYE, E_EYE2);
  }

  // 6. scarf wrap at the neck + front knot tail
  poly(J.scarfBand.map(L), (x, y) => (y + 0.5 < L(J.neck)[1] - 0.4 ? C.scarf[1] : C.scarf[0]), M.SCARF);
  line(L(J.scarfKnot[0]), [L(J.scarfKnot[1])[0], L(J.scarfKnot[1])[1]], C.scarf[0], M.SCARF);

  // 7. lantern: 3x4 brass cage (cap row, dark side frame, lit 1x2 glass core) on a 1 px chain
  const lp = L(J.lanPivot);
  const lantP = sec.lantern.end(0, 0);
  const lc = p.lanUp ? [L(J.hand)[0], L(J.hand)[1] - 3.2] : [lp[0] + lantP[0], lp[1] + lantP[1]];
  const lx = Math.round(lc[0] - 1), ly = Math.round(Math.min(lc[1] - 1, groundY - 2.4));
  if (!p.lanUp) line(lp, [lx + 1, ly - 1], C.brass[0], M.BRASS);
  const g = o.lanternGlow ?? 1, fl = 0.85 + 0.15 * Math.sin((o.t || 0) * 23) * Math.sin((o.t || 0) * 13.7);
  const ge = (k) => { const v = GE[GEi = (GEi + 1) % GE.length]; v[0] = Math.min(255, 255 * g * fl * k); v[1] = Math.min(255, 190 * g * fl * k); v[2] = Math.min(255, 100 * g * fl * k); return v; };
  put(lx, ly, C.brass[1], M.BRASS); put(lx + 1, ly, C.brass[2], M.BRASS); put(lx + 2, ly, C.brass[1], M.BRASS);
  put(lx, ly + 1, C.brass[0], M.BRASS, ge(0.12)); put(lx + 1, ly + 1, C.glow[2], M.GLOW, ge(1)); put(lx + 2, ly + 1, C.brass[0], M.BRASS, ge(0.12));
  put(lx, ly + 2, C.brass[0], M.BRASS, ge(0.1)); put(lx + 1, ly + 2, C.glow[0], M.GLOW, ge(0.7)); put(lx + 2, ly + 2, C.brass[0], M.BRASS, ge(0.1));
  put(lx, ly + 3, C.brass[0], M.BRASS); put(lx + 1, ly + 3, C.brass[1], M.BRASS); put(lx + 2, ly + 3, C.brass[0], M.BRASS);

  // 8. front arm (sleeve + glove), chain + hooked blade
  const Sc = L(J.S), Ec = L(J.elbow), Hc = L(J.hand);
  const raised = J.hand[1] < J.S[1] - 1.5 || p.reach;
  if (raised) { stroke(Sc, Ec, 1.6, C.outline, M.OUT); stroke(Ec, Hc, 1.5, C.outline, M.OUT); }   // separate the arm from hood/cloak
  stroke(Sc, Ec, raised ? 1.0 : 0.85, raised ? C.rim : C.cloak[3], M.CLOAK);
  stroke(Ec, Hc, raised ? 0.9 : 0.7, raised ? C.rimHi : C.cloak[3], M.CLOAK);
  if (raised || p.glove2) { // 2x2 glove so the hand reads at the end of the reach
    const gx = Math.round(Hc[0] - (F > 0 ? 0 : 1)), gy = Math.round(Hc[1] - 0.5);
    put(gx, gy, C.boot[1], M.GLOVE); put(gx + 1, gy, C.boot[1], M.GLOVE); put(gx, gy + 1, C.glove, M.GLOVE); put(gx + 1, gy + 1, C.glove, M.GLOVE);
    if (p.glove3) { put(gx, gy + 2, C.glove, M.GLOVE); put(gx + 1, gy + 2, C.glove, M.GLOVE); }
  } else put(Hc[0], Hc[1], C.glove, M.GLOVE);
  let bladeC, chainFrom = p.bladeTuck ? L(J.T(2.8, 1.2)) : Hc;   // bladeTuck: hook hangs from the belt (hand busy)
  if (J.bladeAt) bladeC = L(J.bladeAt);
  else { const e = sec.hook.end(0, 0); bladeC = [chainFrom[0] + e[0], chainFrom[1] + e[1]]; }
  if (o.bladeOverride) bladeC = o.bladeOverride;           // hook throw: blade travels in world
  bladeC = [bladeC[0], Math.min(bladeC[1], groundY - 1.4)]; // never through the floor
  if (!o.noBlade) {
    chainLinks(put, chainFrom, bladeC);
    hookBlade(put, bladeC, chainFrom, F);
  }
  if (p.ring) { // flare flash ring around the lantern
    const n = Math.ceil(p.ring * 7);
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; put(lc[0] + Math.cos(a) * p.ring, lc[1] + Math.sin(a) * p.ring, C.glow[2], M.SMEAR, E_RING); }
  }
  if (p.relic) { // the ability relic floating above the raised hands
    const h1 = L(J.hand), h2 = J.arm2 ? L(J.arm2.h) : h1, rx = Math.round((h1[0] + h2[0]) / 2), ry = Math.round(Math.min(h1[1], h2[1]) - 3 - (p.relicY || 0));
    put(rx, ry - 1, C.smear[1], M.EYE, E_RELIC); put(rx - 1, ry, C.scarf[2], M.EYE, E_RELIC2); put(rx + 1, ry, C.scarf[2], M.EYE, E_RELIC2);
    put(rx, ry, C.smear[1], M.EYE, E_RELIC3); put(rx, ry + 1, C.scarf[2], M.EYE, E_RELIC2);
  }
  // 9. smear arc + ground smear
  if (p.smear) drawSmear(put, Sc, p.smear, F, groundY);
  if (p.gsmear) groundSmear(put, o.ox, groundY, p.gsmear, F);

  // ---- post 1: orphan cleanup (single pixels with no orthogonal neighbour)
  const w = pc.w, h = pc.h, A = pc.albedo, E = pc.emissive, rs = o.rimSide ?? -1;
  const op = (x, y) => x >= 0 && y >= 0 && x < w && y < h && A[(y * w + x) * 4 + 3] > 0;
  const clearPx = (x, y) => { const i = y * w + x; A[i * 4 + 3] = 0; E[i * 3] = E[i * 3 + 1] = E[i * 3 + 2] = 0; mat[i] = 0; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!op(x, y)) continue;
    const m = mat[y * w + x]; if (m === M.SMEAR || m === M.EYE || m === M.GLOW || m === M.CHAIN) continue;
    const nb = op(x - 1, y) + op(x + 1, y) + op(x, y - 1) + op(x, y + 1) + op(x - 1, y - 1) + op(x + 1, y - 1) + op(x - 1, y + 1) + op(x + 1, y + 1);
    if (nb === 0) clearPx(x, y);
  }
  // ---- post 2: rim highlight on the light side + top
  const rim = RIM; rim.length = 0; const brim = BRIM; brim.length = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const m = mat[y * w + x]; if (!m) continue;
    if (m !== M.CLOAK && m !== M.HOOD && m !== M.SCARF && m !== M.LEG && m !== M.BOOT) continue;
    const top = !op(x, y - 1), side = !op(x + rs, y);
    if (top || side) rim.push(x, y, m, top && side);
  }
  for (let i = 0; i < rim.length; i += 4) {
    const x = rim[i], y = rim[i + 1], m = rim[i + 2], both = rim[i + 3];
    const c = m === M.SCARF ? (both ? C.scarf[2] : C.scarf[1]) : m === M.BOOT ? C.boot[1] : m === M.LEG ? C.legLit : both ? C.rimHi : C.rim;
    put(x, y, c, m);
    if (m === M.CLOAK || m === M.HOOD) brim.push(y * w + x, both);
  }
  // ---- post 3: full 1 px dark outline (orthogonal) so she reads on bright fog; smears/glow stay unoutlined
  const out = OUTL; out.length = 0;
  const solidN = (xx, yy) => { if (!op(xx, yy)) return false; const m = mat[yy * w + xx]; return m !== M.SMEAR && m !== M.GLOW && m !== M.EYE && m !== M.CHAIN; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (op(x, y)) continue;
    // selective (ART): outline only edges facing away from the light (+ bottom); o.fullOutline = contextual
    // bright-backdrop case (scene reports a bright backdrop) -> all four sides
    if (solidN(x + rs, y) || solidN(x, y - 1) || (o.fullOutline && (solidN(x - rs, y) || solidN(x, y + 1)))) out.push(x, y);
  }
  for (let i = 0; i < out.length; i += 2) { put(out[i], out[i + 1], C.outline, M.OUT); PH[out[i + 1] * w + out[i]] = 0.1; }
  // ---- post 4: hurt flash = solid pale silhouette for one frame
  if (p.white) for (let i = 0; i < w * h; i++) { const m = mat[i]; if (!m || m === M.OUT || m === M.SMEAR) continue; A[i * 4] = 232; A[i * 4 + 1] = 240; A[i * 4 + 2] = 240; E[i * 3] = E[i * 3 + 1] = E[i * 3 + 2] = 40; }
  // ---- post 5 (game only): self-light bake. The deferred lighter multiplies albedo by (ambient + lights),
  // so Wren's own lantern turned the near-black cloak brown. Cap the diffuse response of cloth (~0.35 of the
  // palette value, cool-shifted) and carry the rest as a constant emissive floor -> stays #141418..#2c2d34.
  if (o.selfLit && !p.white) for (let i = 0; i < w * h; i++) {
    const m = mat[i]; if (!m) continue;
    let ka, ke;
    if (m === M.CLOAK || m === M.HOOD || m === M.LEG || m === M.FACE) { ka = 0.32; ke = 0.36; }
    else if (m === M.OUT) { ka = 0.3; ke = 0.2; }
    else if (m === M.SCARF) { ka = 0.55; ke = 0.13; }
    else if (m === M.BOOT || m === M.GLOVE) { ka = 0.5; ke = 0.22; }
    else continue;
    const r = A[i * 4], gg = A[i * 4 + 1], b = A[i * 4 + 2];
    if (!(E[i * 3] || E[i * 3 + 1] || E[i * 3 + 2]) || m === M.CLOAK || m === M.HOOD) { E[i * 3] = r * ke; E[i * 3 + 1] = gg * ke; E[i * 3 + 2] = b * ke; }
    A[i * 4] = r * ka * 0.8; A[i * 4 + 1] = gg * ka * 0.92; A[i * 4 + 2] = Math.min(255, b * ka * 1.12);
  }
  // lit rim keeps its palette value on screen regardless of scene light (the bake above would crush it to ~1/3):
  // small albedo + emissive that the x1.5 sprite emissive lifts to ~#6a6e7c / #848898 even in near-black rooms
  if (o.selfLit && !p.white) for (let k = 0; k < brim.length; k += 2) {
    const i = brim[k], e = brim[k + 1] ? BR_HI : BR_E;
    if (mat[i] !== M.CLOAK && mat[i] !== M.HOOD) continue;           // overpainted by the outline / FX
    A[i * 4] = 16; A[i * 4 + 1] = 17; A[i * 4 + 2] = 20; E[i * 3] = e[0]; E[i * 3 + 1] = e[1]; E[i * 3 + 2] = e[2];
  }
  return { lantern: lc, blade: bladeC, hand: Hc };
}
const BR_E = [0x6a * 0.55, 0x6e * 0.55, 0x7c * 0.55], BR_HI = [0x84 * 0.55, 0x88 * 0.55, 0x98 * 0.55];

// Chain: two-tone 2 px links (#6a7070 / #a8b0b0) with a slight sag when it runs sideways.
function chainLinks(put, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy);
  const n = Math.max(1, Math.round(d * 1.2)), sag = Math.min(1.4, d * 0.09) * Math.abs(dx) / (d || 1);
  let lx = null, ly = null, k = 0;
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = Math.round(a[0] + dx * t), y = Math.round(a[1] + dy * t + Math.sin(t * Math.PI) * sag);
    if (x === lx && y === ly) continue; lx = x; ly = y;
    put(x, y, (k >> 1) & 1 ? C.blade[1] : C.blade[0], M.CHAIN); k++;
  }
}

// Open hook crescent (~3x4 "C"), gap toward the chain: shank along the chain, curl round in the facing
// direction and back. Template in (u = along chain, v = facing-side perpendicular) pixel offsets.
const HOOK_T = [[0, 0, 1], [1, 0, 1], [2, 1, 2], [2, 2, 2], [1, 3, 1], [0, 3, 2]];   // [u, v, shade 1=body 2=edge]
function hookBlade(put, B, from, F) {
  const dx = B[0] - from[0], dy = B[1] - from[1], d = Math.hypot(dx, dy) || 1;
  const ux = dx / d, uy = dy / d;
  let vx = -uy * F, vy = ux * F; if (vy < -0.2) { vx = -vx; vy = -vy; }        // curl downward/forward, never into the arm
  for (const [u, v, sh] of HOOK_T) put(B[0] + ux * u + vx * v, B[1] + uy * u + vy * v, sh === 2 ? C.blade[2] : C.blade[1], M.BLADE);
}

// Smear arc around shoulder S: [a0, a1, r, width, flat, tone]. Crescent 1 -> width -> 1 px;
// tone 0 = white body with a cyan inner row (first active frame), tone 1 = #a8e8f0 (second frame).
function drawSmear(put, S, sm, F, groundY = 1e9) {
  const [a0, a1, r, wdt = 3, flat = 1, tone = 0] = sm;
  const steps = Math.ceil(Math.abs(a1 - a0) / 1.2) + 2;
  for (let s = 0; s <= steps; s++) {
    const t = s / steps, a = (a0 + (a1 - a0) * t) * RAD;
    const prof = Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.04)), 0.75);
    const ww = Math.max(1, Math.round(wdt * prof));
    for (let k = 0; k < ww; k++) {
      // thickness along the ellipse normal, so flat smears get vertical thickness too
      const nx = Math.cos(a) * flat, ny = Math.sin(a), nl = Math.hypot(nx, ny) || 1;
      const x = S[0] + (Math.cos(a) * r - nx / nl * k) * F, y = S[1] + Math.sin(a) * r * flat - ny / nl * k;
      if (y > groundY + 0.4) continue;
      const inner = k === ww - 1 && ww > 1;
      const white = tone === 0 && !inner && t > 0.15;
      put(x, y, white ? C.smear[1] : C.smear[0], M.SMEAR, white ? E_SMW : E_SMC);
    }
  }
}

// Ground-level smear for the finisher: [x0, x1, stage] solid line hugging the floor in front, 2 px at the
// root tapering to 1 px at the tip. stage 0 = white, 1 = #a8e8f0, 2 = cleared (like the other smears).
function groundSmear(put, ox, gy, gs, F) {
  const [x0, x1, st = 0] = gs;
  if (st >= 2) return;
  const c = st === 0 ? C.smear[1] : C.smear[0], e = st === 0 ? E_SMW : E_SMC;
  for (let x = x0; x <= x1; x++) {
    const t = (x - x0) / Math.max(1, x1 - x0), hgt = t < 0.6 ? 2 : 1;
    for (let k = 0; k < hgt; k++) put(ox + x * F, gy - k + 0.6, c, M.SMEAR, e);
  }
}
