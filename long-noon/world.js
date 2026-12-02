// world.js — the desert island of the Long Noon, sculpted from gaussian splats.
import { MODE, FLAG, beamBits, covStroke, covDisc } from './splat.js?v=1';
import { Forge, PAL, tf, fbm, vnoise, smooth, mix, mixc, mulc, clamp, hex } from './shapes.js?v=1';

export const VILLAGE = [0, 4], TOWER = [0, 0];
export const OASIS = [25, 21], GLASS = [24, -21];
export const SPINE = [[-23.5, -19.5], [-11.5, -7.5]], SKULL = [-27.2, -23.2];
export const WATER = -0.35;

export function edgeR(th) { return 45 + 2.6 * Math.sin(3 * th + 1.3) + 1.6 * Math.sin(7 * th + 0.4) + 1.0 * Math.sin(13 * th + 2.1); }

export function ground(x, z) {
  let h = 1.15 * Math.sin(x * 0.15 + 1.6 * Math.sin(z * 0.08)) + 0.6 * Math.sin((x * 0.5 + z) * 0.12 + 2) + 1.6 * fbm(x * 0.04 + 10, z * 0.04 - 3) - 0.75;
  const dv = Math.hypot(x - VILLAGE[0], z - VILLAGE[1]);
  h *= 0.12 + 0.88 * smooth(10, 21, dv);
  const dO = Math.hypot((x - OASIS[0]) / 1.25, z - OASIS[1]);
  if (dO < 13) h = mix(-1.25, h, smooth(4.2, 11.5, dO));
  const dg = Math.hypot(x - GLASS[0], z - GLASS[1]);
  h *= 0.4 + 0.6 * smooth(4, 10, dg);
  return h;
}
export function isWater(x, z) { return Math.hypot((x - OASIS[0]) / 1.25, z - OASIS[1]) < 12 && ground(x, z) < WATER; }
function grad(x, z) { const e = 0.15; return [(ground(x + e, z) - ground(x - e, z)) / (2 * e), (ground(x, z + e) - ground(x, z - e)) / (2 * e)]; }
function distSeg(px, pz, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = clamp(((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t);
}

export function buildWorld(builder) {
  const F = new Forge(builder, 11);
  const R = () => F.r();
  const cols = [];      // { x, z, r } or { x, z, rx, rz, yaw }
  const stones = [];    // walkable stepping stones / islet { x, z, r, y }
  const reserved = [];  // keep scatter away from landmarks
  const sites = {};
  const reserve = (x, z, r) => reserved.push([x, z, r]);
  const isFree = (x, z, r) => {
    if (Math.hypot(x, z) > edgeR(Math.atan2(z, x)) - r - 2) return false;
    for (const [a, b, rr] of reserved) if (Math.hypot(x - a, z - b) < r + rr) return false;
    return true;
  };
  reserve(VILLAGE[0], VILLAGE[1] + 2, 15);
  const trails = [[VILLAGE, [-12, -6]], [[-12, -6], [-17, -13.5]], [VILLAGE, [14, -10]], [[14, -10], [21, -16]], [VILLAGE, [14, 14]], [[14, 14], [18.5, 18]]];

  // ------------------------------------------------------------ ground
  const sp = 0.33;
  const SAND_LO = PAL.salmon, SAND_MID = PAL.apricot, SAND_HI = hex(0xfde3b4);
  for (let gz = -50; gz <= 50; gz += sp) for (let gx = -50; gx <= 50; gx += sp) {
    const x = gx + (R() - 0.5) * sp * 0.9, z = gz + (R() - 0.5) * sp * 0.9;
    const rr = Math.hypot(x, z), th = Math.atan2(z, x);
    if (rr > edgeR(th) - 0.05) continue;
    const h = ground(x, z);
    if (h < WATER - 0.02 && isWater(x, z)) {
      // under the oasis surface: deep blue floor, seen faintly through the water
      builder.push(x, h, z, covDisc(0, 1, 0, sp * 0.8, 0.03), 0.16, 0.45, 0.62, 1, 0, 1, 0, 0, 0);
      continue;
    }
    const [gx_, gz_] = grad(x, z);
    let nx = -gx_, ny = 1, nz = -gz_; const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
    let c = mixc(SAND_LO, SAND_MID, smooth(-1.4, 0.4, h));
    c = mixc(c, SAND_HI, smooth(0.7, 2.2, h));
    const rip = Math.sin(x * 1.7 + Math.sin(z * 0.55) * 1.6 + z * 0.3);
    c = mulc(c, 1 + 0.03 * rip);
    let tr = 99; for (const [a, b] of trails) tr = Math.min(tr, distSeg(x, z, a, b));
    const dv = Math.hypot(x - VILLAGE[0], z - VILLAGE[1]);
    if (dv < 13) c = mixc(c, PAL.peach, 0.45 * smooth(13, 6, dv));
    if (tr < 1.3) c = mixc(c, PAL.paper, 0.55 * smooth(1.3, 0.5, tr + vnoise(x * 2, z * 2) * 0.4));
    const dO = Math.hypot((x - OASIS[0]) / 1.25, z - OASIS[1]);
    if (dO < 10.5) c = mixc(c, mixc(PAL.sage, PAL.mint, vnoise(x * 0.9, z * 0.9)), smooth(10.5, 6.5, dO) * 0.85);
    // wind-combed strokes along the ripple direction
    let tx = 0.25, tz = 1; const tdot = tx * nx + tz * nz; tx -= tdot * nx; let ty = -tdot * ny; tz -= tdot * nz;
    const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
    builder.push(x, h, z, covStroke(nx, ny, nz, tx, ty, tz, sp * 0.95, sp * 0.62, 0.035), c[0], c[1], c[2], 1, nx, ny, nz, 0, MODE.SHADE | MODE.RECV);
  }

  // dune contour hatching: thin dark dashes along level lines, the way an inked desert reads
  for (let i = 0; i < 90000; i++) {
    const x = (R() * 2 - 1) * 46, z = (R() * 2 - 1) * 46;
    if (Math.hypot(x, z) > edgeR(Math.atan2(z, x)) - 1) continue;
    const h = ground(x, z);
    if (h < WATER + 0.1) continue;
    const [gx_, gz_] = grad(x, z), gm = Math.hypot(gx_, gz_);
    if (gm < 0.12) continue;
    const lv = h / 0.55 + vnoise(x * 0.3, z * 0.3) * 0.15;
    if (Math.abs(lv - Math.round(lv)) > 0.045) continue;
    if (Math.hypot(x - VILLAGE[0], z - VILLAGE[1]) < 12) continue;
    let tx = -gz_ / gm, tz = gx_ / gm;
    const ny = 1 / Math.hypot(gx_, 1, gz_), nx = -gx_ * ny, nz = -gz_ * ny;
    const ty = -(tx * nx + tz * nz) / ny; const tl = Math.hypot(tx, ty, tz);
    const c = mulc(PAL.rust, 0.95);
    builder.push(x, h + 0.04, z, covStroke(nx, ny, nz, tx / tl, ty / tl, tz / tl, 0.42, 0.028, 0.02), c[0], c[1], c[2], 0.5, nx, ny, nz, FLAG.NOID, 0);
  }

  // ------------------------------------------------------------ the floating island's underside
  {
    const D = 15;
    for (let y = 0.2; y > -D; y -= 0.2) {
      const q0 = clamp(-y / D, 0, 1);
      const rAvg = 45 * (1 - 0.93 * Math.pow(q0, 1.7));
      const n = Math.floor((2 * Math.PI * rAvg) / 0.3);
      for (let k = 0; k < n; k++) {
        const th = ((k + R()) / n) * Math.PI * 2;
        const R0 = edgeR(th), top = ground(R0 * Math.cos(th), R0 * Math.sin(th));
        const yy = Math.min(y, top - 0.05) + (R() - 0.5) * 0.15;
        const q = clamp((top - yy) / (D + top), 0, 1);
        const wob = 1 + 0.03 * Math.sin(yy * 2.1 + th * 9) + 0.04 * (vnoise(th * 8, yy * 0.8) - 0.5);
        const rr = R0 * (1 - 0.93 * Math.pow(q, 1.7)) * wob;
        const drdy = R0 * 0.93 * 1.7 * Math.pow(Math.max(q, 1e-3), 0.7) / (D + top);
        let nx = Math.cos(th), nz = Math.sin(th), ny = -drdy; const nl = Math.hypot(1, ny);
        nx /= nl; nz /= nl; ny /= nl;
        const band = Math.floor((yy + 0.35 * Math.sin(th * 5) + 40) * 1.15) % 6;
        let c = [PAL.terracotta, PAL.apricot, PAL.coral, PAL.peach, PAL.salmon, PAL.rust][band];
        c = mixc(c, PAL.violet, smooth(0.35, 0.95, q) * 0.85);
        if (Math.abs(((yy + 0.35 * Math.sin(th * 5) + 40) * 1.15) % 1) < 0.07) c = mulc(c, 0.7);
        const x = rr * Math.cos(th), z = rr * Math.sin(th);
        const tx = -Math.sin(th), tz = Math.cos(th);
        builder.push(x, yy, z, covStroke(nx, ny, nz, tx, 0, tz, 0.4, 0.13, 0.03), c[0], c[1], c[2], 1, nx, ny, nz, (1 << 8), MODE.SHADE);
      }
    }
  }

  // ------------------------------------------------------------ water
  for (let gz = OASIS[1] - 12; gz < OASIS[1] + 12; gz += 0.3) for (let gx = OASIS[0] - 15; gx < OASIS[0] + 15; gx += 0.3) {
    const x = gx + (R() - 0.5) * 0.25, z = gz + (R() - 0.5) * 0.25, h = ground(x, z);
    if (!isWater(x, z)) continue;
    const depth = WATER - h;
    let c = mixc(PAL.aqua, PAL.turq, smooth(0.0, 0.25, depth));
    c = mixc(c, PAL.teal, smooth(0.35, 0.9, depth));
    if (depth < 0.05) c = mixc(c, PAL.paper, 0.6);
    const ripple = Math.sin(x * 1.2 + Math.sin(z * 0.8) * 2) > 0.93;
    if (ripple) c = mixc(c, PAL.paper, 0.5);
    builder.push(x, WATER, z, covStroke(0, 1, 0, 1, 0, 0, 0.32, 0.17, 0.02), c[0], c[1], c[2], 0.88, 0, 1, 0, FLAG.WATER | (2 << 8), MODE.SHADE | MODE.RECV);
  }

  // ------------------------------------------------------------ helpers for landmarks
  const at = (x, z, dy = 0, o = {}) => tf({ x, y: ground(x, z) + dy, z, ...o });
  const strata = (pal, k = 1.2, wob = 0.3) => (w) => {
    const v = (w[1] + wob * Math.sin(w[0] * 0.7 + w[2] * 0.5)) * k + 50;
    const c = pal[Math.floor(v) % pal.length];
    return (v % 1) < 0.08 ? mulc(c, 0.72) : c;
  };

  // ------------------------------------------------------------ the Lantern
  {
    const [x, z] = TOWER; const y0 = ground(x, z);
    reserve(x, z, 5); cols.push({ x, z, r: 3.7 });
    F.style({ sp: 0.16, cfn: (w, n, l, u) => (Math.floor(l[1] * 2.86) % 2 ? PAL.cream : PAL.terracotta) });
    F.lathe(tf({ x, y: y0 - 0.3, z }), [[0, 3.7], [0.65, 3.7], [0.65, 3.0], [1.0, 3.0], [1.0, 2.3], [1.35, 2.3], [1.35, 0]]);
    F.style({ sp: 0.12, cfn: (w, n, l) => { const y = l[1]; return (y > 4.2 && y < 4.6) || (y > 8.1 && y < 8.5) ? PAL.lemon : y < 2.2 ? PAL.cream : PAL.coral; } });
    F.lathe(tf({ x, y: y0 + 1.0, z }), [[0, 1.05], [1.5, 0.8], [3.4, 0.55], [4.2, 0.5], [4.4, 0.72], [4.6, 0.5], [8.1, 0.42], [8.3, 0.62], [8.5, 0.42], [11.8, 0.36], [12.3, 0.9], [12.6, 1.3], [12.75, 1.25], [12.8, 0]]);
    const cy = y0 + 1 + 15;
    F.style({ sp: 0.1, color: PAL.plum });
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2, pts = [];
      for (let i = 0; i <= 14; i++) { const t = i / 14, ang = -Math.PI * 0.42 + t * Math.PI * 0.84; const r = 2.55 * Math.cos(ang); pts.push([Math.cos(a) * r, Math.sin(ang) * 2.55, Math.sin(a) * r]); }
      F.tube(tf({ x, y: cy, z }), pts, pts.map(() => 0.09));
    }
    F.style({ sp: 0.1, color: PAL.plum }); F.ellipsoid(tf({ x, y: cy + 2.6, z }), 0.25, 0.25, 0.25);
    F.tube(tf({ x, y: cy + 2.6, z }), [[0, 0, 0], [0, 1.2, 0]], [0.06, 0.02]);
    // glass globe: faint, ink-free, it fills with gold at the end
    F.style({ sp: 0.2, a: 0.22, color: hex(0xd7f4f4), flags: FLAG.LANTERN | FLAG.NOID, mode: MODE.SHADE });
    F.ellipsoid(tf({ x, y: cy, z }), 2.3, 2.3, 2.3);
    F.style({ sp: 0.1, color: hex(0x9a8fb0), flags: FLAG.LANTERN, mode: MODE.SHADE });
    F.ellipsoid(tf({ x, y: cy, z }), 0.7, 0.7, 0.7);
    F.style({ flags: FLAG.HALO | FLAG.EMIS | FLAG.NOID, mode: 0, a: 0.16 });
    for (let i = 0; i < 70; i++) {
      const r = 0.5 + R() * 3.2, a = R() * Math.PI * 2, e = (R() - 0.5) * Math.PI;
      F.dot(x + r * Math.cos(a) * Math.cos(e), cy + r * Math.sin(e), z + r * Math.sin(a) * Math.cos(e), 0.6 + R() * 1.1, mixc(PAL.lemon, hex(0xffb070), R()), 0.12);
    }
    sites.lantern = { x, z, y: cy };
  }

  // ------------------------------------------------------------ dome houses
  const domes = [
    { x: -8.5, z: 6.5, r: 2.5, wall: PAL.cream, band: PAL.coral, roof: PAL.bone, name: 'ilo' },
    { x: 7.5, z: 8.5, r: 2.1, wall: PAL.mint, band: PAL.teal, roof: PAL.cream },
    { x: -4.5, z: 13.5, r: 1.8, wall: PAL.peach, band: PAL.violet, roof: PAL.cream },
    { x: 9.8, z: -1.5, r: 2.3, wall: PAL.lavender, band: PAL.coral, roof: PAL.cream },
    { x: -9.6, z: -3.4, r: 1.9, wall: PAL.cream, band: PAL.turq, roof: PAL.lemon },
    { x: 3.6, z: 15.5, r: 1.6, wall: PAL.pink, band: PAL.plum, roof: PAL.cream },
  ];
  for (const d of domes) {
    const y0 = ground(d.x, d.z) - 0.35;
    const door = Math.atan2(VILLAGE[1] + 2 - d.z, VILLAGE[0] - d.x);
    reserve(d.x, d.z, d.r + 1.5); cols.push({ x: d.x, z: d.z, r: d.r + 0.25 });
    const prof = [[0, d.r * 1.04], [1.5, d.r]];
    for (let k = 1; k <= 10; k++) { const p = (k / 10) * Math.PI / 2; prof.push([1.5 + Math.sin(p) * d.r * 0.92, Math.cos(p) * d.r]); }
    F.style({
      sp: 0.15, cfn: (w, n, l) => {
        const y = l[1], a = Math.atan2(l[2], l[0]);
        let da = Math.abs(((a - door + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        if (y < 1.45 && y > 0.25 && da < 0.3 && (y < 1.15 || da < 0.3 * Math.sqrt(Math.max(0, 1 - ((y - 1.15) / 0.3) ** 2)))) return PAL.plum;
        for (const wa of [door + 1.6, door - 1.7, door + 3.1]) {
          const db = Math.abs(((a - wa + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * d.r;
          if (Math.hypot(db, y - 1.0) < 0.26) return Math.hypot(db, y - 1.0) < 0.19 ? PAL.turq : PAL.plum;
        }
        if (y > 1.38 && y < 1.62) return d.band;
        return y > 1.5 ? d.roof : d.wall;
      },
    });
    F.lathe(tf({ x: d.x, y: y0, z: d.z }), prof);
    // antenna
    const top = y0 + 1.5 + d.r * 0.92;
    F.style({ sp: 0.07, color: PAL.plum });
    F.tube(tf({ x: d.x, y: top - 0.1, z: d.z }), [[0, 0, 0], [0.05, 1.2, 0], [0.1, 1.8, 0]], [0.05, 0.04, 0.025]);
    F.style({ sp: 0.07, color: d.band }); F.ellipsoid(tf({ x: d.x + 0.1, y: top + 1.75, z: d.z }), 0.16, 0.16, 0.16);
    // a pot by the door
    const px = d.x + Math.cos(door + 0.45) * (d.r + 0.5), pz = d.z + Math.sin(door + 0.45) * (d.r + 0.5);
    F.style({ sp: 0.07, cfn: (w, n, l) => (l[1] > 0.45 ? PAL.cream : PAL.terracotta) });
    F.lathe(at(px, pz, -0.05), [[0, 0.18], [0.25, 0.34], [0.5, 0.26], [0.58, 0.18], [0.6, 0]]);
    if (d.name) sites[d.name] = { x: d.x + Math.cos(door) * (d.r + 1.6), z: d.z + Math.sin(door) * (d.r + 1.6) };
  }
  // banner poles in the square
  for (const [x, z, c] of [[-4, 1.5, PAL.coral], [4.5, 2.5, PAL.turq], [-1.5, 8.5, PAL.lemon], [5.5, 11.5, PAL.violet]]) {
    F.style({ sp: 0.07, color: PAL.plum }); F.tube(at(x, z, -0.1), [[0, 0, 0], [0, 4.2, 0]], [0.07, 0.05]);
    cols.push({ x, z, r: 0.25 });
    F.style({ sp: 0.08, color: c, sway: (w) => 4 + (w[1] - ground(x, z) - 3) * 4 });
    F.box(at(x + 0.55, z, 3.6, { yaw: 0.3 }), 0.55, 0.45, 0.03);
  }

  // ------------------------------------------------------------ the Old Sleeper (colossus bones)
  {
    const [a, b] = SPINE, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, ux = -dz, uz = dx;
    reserve(-18, -14, 10); reserve(SKULL[0], SKULL[1], 6);
    // skull
    const yaw = Math.atan2(dx, dz);
    F.style({
      sp: 0.2, cfn: (w, n, l) => {
        const fx = l[0], fy = l[1], fz = l[2];
        for (const s of [-1, 1]) if (Math.hypot(fx - s * 1.5, fy - 1.0) < 0.95 && fz < -1.5) return Math.hypot(fx - s * 1.5, fy - 1.0) < 0.75 ? PAL.plum : PAL.ink;
        return (Math.floor(fy * 2.2 + 20) % 4 === 0) ? PAL.cream : PAL.bone;
      },
    });
    F.ellipsoid(tf({ x: SKULL[0], y: ground(...SKULL) - 0.8, z: SKULL[1], yaw, tx: 0.15 }), 4.0, 3.3, 3.7, { cut: -0.6 });
    cols.push({ x: SKULL[0], z: SKULL[1], r: 3.9 });
    // tusks
    F.style({ sp: 0.12, color: PAL.cream });
    for (const s of [-1, 1]) {
      const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push([s * (2.0 + t * 1.2), 0.3 + Math.sin(t * 2.6) * 2.4, -3.2 - t * 3.2]); }
      F.tube(tf({ x: SKULL[0], y: ground(...SKULL) - 0.8, z: SKULL[1], yaw }), pts, pts.map((_, i) => 0.45 * (1 - i / 11) + 0.05));
    }
    // vertebrae
    F.style({ sp: 0.12, color: PAL.bone });
    for (let s = 0.5; s < L + 3; s += 1.05) {
      const x = a[0] + dx * s, z = a[1] + dz * s;
      F.ellipsoid(at(x, z, -0.1, { yaw }), 0.42, 0.42 - s * 0.006, 0.38, { cut: -0.15 });
    }
    // ribs: arches spanning the spine, two broken
    for (let k = 0; k < 7; k++) {
      const s = 1.8 + k * 1.85, cx = a[0] + dx * s, cz = a[1] + dz * s;
      const half = 4.3 - Math.abs(k - 2.5) * 0.3, hgt = 5.2 - Math.abs(k - 2) * 0.35;
      const broken = k === 5 ? 0.58 : k === 2 ? 0.8 : 1;
      const pts = [], rad = [];
      for (let i = 0; i <= 22; i++) {
        const t = (i / 22) * broken, ang = Math.PI * t;
        const lx = Math.cos(ang) * half * (1 + 0.12 * Math.sin(ang)), ly = Math.sin(ang) * hgt;
        pts.push([lx * ux + (Math.sin(ang) * 0.6) * dx, ly - 0.6, lx * uz + (Math.sin(ang) * 0.6) * dz]);
        rad.push(0.42 - 0.17 * Math.sin(ang));
      }
      F.style({ sp: 0.13, cfn: (w, n, l, u) => (Math.abs(u.t * 12 % 1) < 0.07 ? PAL.cream : PAL.bone) });
      F.tube(tf({ x: cx, y: ground(cx, cz), z: cz }), pts, rad);
      for (const e of [0, broken === 1 ? 22 : -1]) if (e >= 0) cols.push({ x: cx + pts[e][0], z: cz + pts[e][2], r: 0.6 });
    }
    // fallen rib
    F.style({ sp: 0.13, color: PAL.bone });
    { const fx = a[0] + dx * 7 + ux * 6.5, fz = a[1] + dz * 7 + uz * 6.5, pts = [];
      for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push([t * 4.5 * dx + Math.sin(t * 3) * 0.8 * ux, 0.15 + Math.sin(t * 3) * 0.6, t * 4.5 * dz + Math.sin(t * 3) * 0.8 * uz]); }
      F.tube(at(fx, fz), pts, pts.map(() => 0.33)); cols.push({ x: fx + 2.2 * dx, z: fz + 2.2 * dz, r: 1.0 }); }
    const s = 1.8 + 3 * 1.85;
    const shx = a[0] + dx * s + ux * 1.4, shz = a[1] + dz * s + uz * 1.4;
    sites.shardRibs = { x: shx, z: shz, y: ground(shx, shz) + 1.1 };
    // Sarrow's camp: a striped tent and a small fire
    const tx = -10.5, tz = -18.5; reserve(tx, tz, 3.5);
    F.style({ sp: 0.12, cfn: (w, n, l, u) => (Math.floor(u.th / (Math.PI / 5)) % 2 ? PAL.ochre : PAL.cream) });
    F.lathe(at(tx, tz, -0.1), [[0, 1.9], [1.6, 0.9], [2.6, 0.12], [2.7, 0]], { sides: 10 });
    cols.push({ x: tx, z: tz, r: 1.9 });
    F.style({ sp: 0.07, color: PAL.plum }); F.tube(at(tx, tz), [[0, 2.5, 0], [0, 3.3, 0]], [0.05, 0.03]);
    F.style({ sp: 0.08, color: PAL.coral, sway: () => 6 }); F.box(at(tx + 0.4, tz, 3.1), 0.38, 0.18, 0.02);
    const fx = tx + 2.6, fz = tz + 1.8;
    F.style({ sp: 0.08, color: PAL.plum }); for (let i = 0; i < 6; i++) { const a2 = i / 6 * Math.PI * 2; F.ellipsoid(at(fx + Math.cos(a2) * 0.55, fz + Math.sin(a2) * 0.55, 0), 0.18, 0.13, 0.18); }
    F.style({ flags: FLAG.EMIS | FLAG.NOID, mode: 0, sway: () => 9 });
    for (let i = 0; i < 26; i++) { const t = R(); F.dot(fx + (R() - 0.5) * 0.4 * (1 - t), ground(fx, fz) + 0.1 + t * 0.9, fz + (R() - 0.5) * 0.4 * (1 - t), 0.09 + (1 - t) * 0.12, mixc(PAL.lemon, PAL.coral, t), 0.85); }
    cols.push({ x: fx, z: fz, r: 0.7 });
    sites.sarrow = { x: tx + 1.2, z: tz + 2.9 };
  }

  // ------------------------------------------------------------ the Singing Glass
  {
    const [cx, cz] = GLASS; reserve(cx, cz, 11);
    const crystalPal = [PAL.lilac, PAL.aqua, PAL.pink, PAL.lavender, PAL.turq, PAL.violet];
    let placed = 0;
    for (let tries = 0; placed < 26 && tries < 400; tries++) {
      const r = 3.6 + R() * 7.5, a = R() * Math.PI * 2, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (cols.some((c) => c.r && Math.hypot(c.x - x, c.z - z) < c.r + 1.1)) continue;
      if (Math.hypot(x, z) > edgeR(Math.atan2(z, x)) - 3) continue;
      const h = 2.2 + R() * 5.2 * (1 - r / 14), rad = 0.45 + R() * 0.75;
      const base = crystalPal[Math.floor(R() * crystalPal.length)];
      // lean toward the heart of the garden
      const lean = 0.12 + R() * 0.25, ang = Math.atan2(cz - z, cx - x);
      F.style({ sp: 0.13, cfn: (w, n, l) => mixc(base, PAL.paper, smooth(0, h, l[1]) * 0.45) });
      const T = tf({ x, y: ground(x, z) - 0.4, z, yaw: R() * 6, tx: Math.sin(ang) * lean, tz: -Math.cos(ang) * lean });
      F.lathe(T, [[0, rad * 0.85], [h * 0.72, rad], [h, 0]], { sides: 6 });
      cols.push({ x, z, r: rad + 0.25 });
      placed++;
      if (R() < 0.6) { // a small sibling
        const x2 = x + (R() - 0.5) * 1.6, z2 = z + (R() - 0.5) * 1.6;
        F.style({ sp: 0.1, cfn: (w, n, l) => mixc(base, PAL.paper, smooth(0, 1.6, l[1]) * 0.4) });
        F.lathe(tf({ x: x2, y: ground(x2, z2) - 0.2, z: z2, yaw: R() * 6, tx: (R() - 0.5) * 0.8, tz: (R() - 0.5) * 0.8 }), [[0, 0.25], [0.9, 0.3], [1.4 + R(), 0]], { sides: 6 });
      }
    }
    F.style({ sp: 0.12, cfn: (w, n, l) => (Math.abs(l[1] - 0.5) < 0.05 || Math.abs(l[1] - 1.0) < 0.05 ? PAL.violet : PAL.cream) });
    F.lathe(at(cx, cz, -0.05), [[0, 2.3], [0.5, 2.3], [0.5, 1.7], [1.0, 1.7], [1.0, 1.1], [1.55, 1.1], [1.55, 0]]);
    cols.push({ x: cx, z: cz, r: 2.25 });
    sites.shardGlass = { x: cx, z: cz, y: ground(cx, cz) + 2.3 };
    sites.vael = { x: cx - 5.5, z: cz + 4.5 };
  }

  // ------------------------------------------------------------ the Blue Oasis
  {
    const [ox, oz] = OASIS; reserve(ox, oz, 12.5);
    // islet
    const iy = WATER + 0.38;
    F.style({ sp: 0.13, cfn: (w) => (w[1] > iy - 0.08 ? mixc(PAL.mint, PAL.sage, vnoise(w[0] * 2, w[2] * 2)) : PAL.peach) });
    F.lathe(tf({ x: ox, y: WATER - 0.7, z: oz }), [[0, 2.7], [0.6, 2.5], [0.95, 2.0], [1.08, 1.0], [1.1, 0]]);
    stones.push({ x: ox, z: oz, r: 2.05, y: iy + 0.02 });
    // stepping stones toward the village
    const dirx = -0.62, dirz = -0.78; let sx = ox + dirx * 2.6, sz = oz + dirz * 2.6;
    let shoreD = 3; while (ground(ox + dirx * shoreD, oz + dirz * shoreD) < WATER + 0.05 && shoreD < 14) shoreD += 0.2;
    const nStones = Math.ceil((shoreD - 3.0) / 1.15);
    for (let k = 0; k < nStones; k++) {
      const d = 3.3 + (k + 0.5) * ((shoreD - 3.3) / nStones), wob = Math.sin(k * 2.1) * 0.6;
      const x = ox + dirx * d - dirz * wob, z = oz + dirz * d + dirx * wob;
      F.style({ sp: 0.1, cfn: (w, n) => (n[1] > 0.6 ? PAL.cream : PAL.salmon) });
      F.ellipsoid(tf({ x, y: WATER - 0.05, z, yaw: R() * 3 }), 0.62, 0.32, 0.55);
      stones.push({ x, z, r: 0.72, y: WATER + 0.27 });
    }
    sites.pim = { x: ox + dirx * (shoreD + 1.8) + 1.2, z: oz + dirz * (shoreD + 1.8) - 0.5 };
    sites.shardOasis = { x: ox + 0.3, z: oz - 0.2, y: iy + 1.0 };
    // bulb palms around the shore
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 + 0.3 + R() * 0.3, d = 8.6 + R() * 2.2;
      const x = ox + Math.cos(a) * d * 1.25, z = oz + Math.sin(a) * d;
      if (Math.abs(a - Math.atan2(dirz, dirx) - Math.PI * 2) < 0.4 || Math.abs(a - Math.atan2(dirz, dirx)) < 0.4) continue;
      if (Math.hypot(x, z) > edgeR(Math.atan2(z, x)) - 2) continue;
      const hgt = 4.5 + R() * 3, bend = (R() - 0.5) * 2, y0 = ground(x, z) - 0.1;
      const pts = []; for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([Math.sin(t * 1.4) * bend, t * hgt, Math.sin(t * 1.2) * bend * 0.4]); }
      F.style({ sp: 0.09, cfn: (w, n, l, u) => ((u.t * 14) % 1 < 0.25 ? PAL.terracotta : PAL.ochre), sway: (w) => (w[1] - y0) * 1.1 });
      F.tube(tf({ x, y: y0, z }), pts, pts.map((_, i) => 0.2 - i * 0.012));
      cols.push({ x, z, r: 0.35 });
      const top = pts[8], crown = [PAL.teal, PAL.mint, PAL.sage, PAL.turq][k % 4];
      F.style({ sp: 0.15, cfn: (w, n) => (n[1] > 0.3 ? mixc(crown, PAL.paper, 0.18) : crown), sway: () => hgt * 1.1 });
      for (let j = 0; j < 6; j++) {
        const ja = (j / 6) * Math.PI * 2, r = j ? 0.75 : 0;
        F.ellipsoid(tf({ x: x + top[0] + Math.cos(ja) * r, y: y0 + top[1] + (j ? -0.25 : 0.25), z: z + top[2] + Math.sin(ja) * r }), 0.75, 0.55, 0.75);
      }
    }
    // reeds
    for (let k = 0; k < 40; k++) {
      const a = R() * Math.PI * 2; let d = 4;
      while (ground(ox + Math.cos(a) * d * 1.25, oz + Math.sin(a) * d) < WATER + 0.02 && d < 14) d += 0.2;
      const x = ox + Math.cos(a) * (d + 0.3) * 1.25, z = oz + Math.sin(a) * (d + 0.3);
      if (Math.hypot(x - sites.pim.x, z - sites.pim.z) < 3) continue;
      const y0 = ground(x, z);
      F.style({ sp: 0.06, color: R() < 0.5 ? PAL.teal : PAL.sage, stroke: 'v', sway: (w) => (w[1] - y0) * 6, mode: MODE.SHADE | MODE.RECV });
      for (let j = 0; j < 4; j++) F.tube(tf({ x: x + (R() - 0.5) * 0.5, y: y0, z: z + (R() - 0.5) * 0.5, tz: (R() - 0.5) * 0.4 }), [[0, 0, 0], [0, 0.9 + R() * 0.9, 0]], [0.035, 0.015]);
    }
    // disc tree on the islet
    {
      const x = ox - 0.9, z = oz + 0.9, y0 = iy - 0.1;
      F.style({ sp: 0.08, color: PAL.plum });
      F.tube(tf({ x, y: y0, z }), [[0, 0, 0], [0.1, 2, 0], [0, 3.8, 0.1]], [0.16, 0.12, 0.08]);
      cols.push({ x, z, r: 0.3 });
      for (let j = 0; j < 4; j++) {
        F.style({ sp: 0.12, color: [PAL.coral, PAL.rose, PAL.pink, PAL.coral][j], sway: () => 3 + j });
        F.ellipsoid(tf({ x, y: y0 + 1.6 + j * 0.75, z, yaw: j }), 1.6 - j * 0.32, 0.18, 1.5 - j * 0.3);
      }
    }
  }

  // ------------------------------------------------------------ mesas and buttes
  const mesaPal = [PAL.terracotta, PAL.apricot, PAL.cream, PAL.coral, PAL.peach, PAL.salmon];
  for (const [x, z, r, h, sq, yaw] of [[-33, 7, 6, 9, 0.75, 0.4], [3, -36, 6.5, 7.5, 0.6, 1.2], [36, 1.5, 5, 10, 0.8, 2.0], [-13, 35, 5.2, 6.5, 0.7, 0.2], [-27, 25, 2.6, 11.5, 1, 0], [39, -17, 2.4, 8, 1, 0], [-37, -11, 2.2, 7, 1, 0]]) {
    reserve(x, z, r + 2);
    if (sq === 1) cols.push({ x, z, r: r * 1.02 }); else cols.push({ x, z, rx: r * 1.05, rz: r * sq * 1.05, yaw });
    const seed = x * 1.3 + z;
    const rmod = (th) => 1 + 0.07 * Math.sin(3 * th + seed) + 0.05 * Math.sin(7 * th + seed * 2);
    const side = strata(mesaPal, 1.1, 0.25);
    F.style({ sp: 0.2, stroke: 'h', cfn: (w, n, l, u) => (n[1] > 0.75 ? mixc(PAL.peach, PAL.lemon, vnoise(w[0], w[2]) * 0.5) : side(w)) });
    F.lathe(tf({ x, y: ground(x, z) - 1, z, yaw, sz: sq }), [[0, r * 1.12], [1 + h * 0.15, r * 1.0], [1 + h * 0.78, r * 0.92], [1 + h * 0.84, r * 0.8], [1 + h, r * 0.74], [1 + h, 0]], { rmod });
    // scree boulders at the foot
    for (let k = 0; k < 6; k++) {
      const a = R() * Math.PI * 2, bx = x + Math.cos(a) * r * 1.25, bz = z + Math.sin(a) * r * sq * 1.25;
      F.style({ sp: 0.13, color: mesaPal[k % 6] });
      F.ellipsoid(at(bx, bz, -0.1), 0.5 + R() * 0.5, 0.4 + R() * 0.3, 0.5 + R() * 0.4);
    }
  }

  // ------------------------------------------------------------ mushroom rocks (hoodoos)
  for (let k = 0, tries = 0; k < 13 && tries < 500; tries++) {
    const x = (R() * 2 - 1) * 40, z = (R() * 2 - 1) * 40;
    if (!isFree(x, z, 3)) continue;
    k++; reserve(x, z, 3);
    const h = 3.5 + R() * 4, capR = 1.3 + R() * 1.0;
    F.style({ sp: 0.15, stroke: 'h', cfn: strata([PAL.coral, PAL.apricot, PAL.salmon, PAL.cream], 1.6, 0.15) });
    F.lathe(at(x, z, -0.4), [[0, 0.95], [0.4, 0.75], [h * 0.35, 0.5], [h * 0.75, 0.36], [h * 0.95, 0.55], [h, 0]], { rmod: (th) => 1 + 0.1 * Math.sin(3 * th + k) });
    F.style({ sp: 0.15, cfn: (w, n) => (n[1] > 0.2 ? PAL.cream : PAL.ochre) });
    F.ellipsoid(at(x, z, h - 0.1, { tx: (R() - 0.5) * 0.3, tz: (R() - 0.5) * 0.3 }), capR, 0.5, capR * 0.9);
    cols.push({ x, z, r: 0.95 });
  }

  // ------------------------------------------------------------ floating rocks
  for (const [x, z, hy, r] of [[-11, -29, 13, 2.2], [15, -7, 15, 1.6], [-29, -4, 11, 2.6], [31, 9, 13, 2.0], [7, 27, 14, 1.8], [-20, 22, 11, 1.5], [33, -30, 12, 1.4], [-4, 26, 18, 1.0]]) {
    const y = ground(x, z) + hy;
    F.style({ sp: 0.15, stroke: 'h', flags: FLAG.BOB, mode: MODE.SHADE | MODE.FLOAT | MODE.RECV, cfn: (w, n, l) => (n[1] > 0.6 ? mixc(PAL.mint, PAL.sage, vnoise(w[0] * 3, w[2] * 3)) : strata([PAL.terracotta, PAL.apricot, PAL.coral, PAL.violet], 1.8, 0.1)(w)) });
    F.lathe(tf({ x, y, z, yaw: x }), [[-r * 1.5, 0], [-r * 0.9, r * 0.5], [-r * 0.3, r * 0.9], [0, r], [0.08, 0.96 * r], [0.1, 0]], { rmod: (th) => 1 + 0.12 * Math.sin(3 * th + x) });
    if (r > 1.5) {
      F.style({ sp: 0.12, flags: FLAG.BOB, mode: MODE.SHADE | MODE.FLOAT, sway: () => 3, color: PAL.teal });
      F.ellipsoid(tf({ x: x + 0.3, y: y + 0.6, z: z - 0.2 }), 0.6, 0.5, 0.6);
      F.ellipsoid(tf({ x: x - 0.4, y: y + 0.45, z: z + 0.4 }), 0.4, 0.35, 0.4);
    }
  }

  // ------------------------------------------------------------ scatter: shrubs, bulb plants, boulders
  for (let k = 0, tries = 0; k < 230 && tries < 4000; tries++) {
    const x = (R() * 2 - 1) * 44, z = (R() * 2 - 1) * 44;
    if (Math.hypot(x, z) > edgeR(Math.atan2(z, x)) - 1.2) continue;
    if (ground(x, z) < WATER + 0.15) continue;
    if (cols.some((c) => Math.hypot(c.x - x, c.z - z) < (c.r || Math.max(c.rx, c.rz)) + 0.6)) continue;
    if (Math.hypot(x - TOWER[0], z - TOWER[1]) < 6.5) continue;
    if (Math.hypot(x - VILLAGE[0], z - VILLAGE[1] - 3) < 11 && R() < 0.75) continue;
    if (distSeg(x, z, SPINE[0], SPINE[1]) < 4.5) continue;
    k++;
    const kind = R();
    const y0 = ground(x, z);
    if (kind < 0.58) {
      const s = 0.3 + R() * 0.45, c = [PAL.teal, PAL.sage, PAL.mint, PAL.ochre][Math.floor(R() * 4)];
      F.style({ sp: 0.09, cfn: (w, n) => (n[1] > 0.45 ? mixc(c, PAL.paper, 0.2) : c), sway: () => 2 });
      F.ellipsoid(tf({ x, y: y0 + s * 0.55, z }), s, s * 0.8, s);
      if (R() < 0.5) F.ellipsoid(tf({ x: x + s, y: y0 + s * 0.4, z: z + 0.2 }), s * 0.65, s * 0.55, s * 0.65);
    } else if (kind < 0.84) {
      const hgt = 1.0 + R() * 1.5, c = [PAL.lemon, PAL.coral, PAL.rose, PAL.lilac][Math.floor(R() * 4)];
      F.style({ sp: 0.06, cfn: (w, n, l) => (l[1] > hgt * 0.8 ? c : PAL.sage), sway: (w) => (w[1] - y0) * 4 });
      F.lathe(tf({ x, y: y0 - 0.05, z, tz: (R() - 0.5) * 0.3 }), [[0, 0.07], [hgt * 0.8, 0.05], [hgt * 0.85, 0.2], [hgt, 0.26], [hgt * 1.15, 0.12], [hgt * 1.2, 0]]);
    } else {
      const s = 0.25 + R() * 0.5;
      F.style({ sp: 0.12, cfn: (w, n) => (n[1] > 0.55 ? PAL.cream : mixc(PAL.salmon, PAL.terracotta, 0.4)) });
      F.ellipsoid(tf({ x, y: y0 + s * 0.2, z, yaw: R() * 6 }), s * 1.2, s * 0.75, s);
      if (s > 0.7) cols.push({ x, z, r: s });
    }
  }

  // ------------------------------------------------------------ light threads above each shard
  let bk = 1;
  for (const key of ['shardRibs', 'shardGlass', 'shardOasis']) {
    const s = sites[key];
    F.style({ flags: FLAG.EMIS | FLAG.NOID | beamBits(bk++), mode: 0 });
    for (let y = s.y + 0.8; y < s.y + 46; y += 0.3) {
      const k = smooth(s.y + 46, s.y + 20, y);
      builder.push(s.x, y, s.z, covStroke(1, 0, 0, 0, 1, 0, 0.3, 0.07, 0.07), 1, 0.92, 0.6, 0.55 * k, 1, 0, 0, F.info(), 0);
    }
  }

  return { cols, stones, sites, ground, edgeR };
}
