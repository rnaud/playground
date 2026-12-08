// Festival: the town of Vellamere on the night of Lanternwake. This file is the plan of the place and
// nothing GPU: where the river runs, where the bridges, stalls, stages, houses and reed towers stand,
// which square metres can be walked on, how far every walkable cell is from each of the nine places
// people want to go, and where every lamp hangs. It also builds the static geometry as a few merged
// meshes' worth of raw arrays; world.js gives them materials.

export const HALF = 256;                 // the simulated town is 512 m square, centred on the origin
export const H = 512;                    // fine grid, 1 m: who is standing where, and walls
export const G = 256, CELL = 2;          // coarse grid, 2 m: density, flow fields, light
export const NF = 9;                     // destinations
export const F = { stage: 0, drums: 1, fire: 2, marketA: 3, marketB: 4, bank: 5, far: 6, wander: 7, exit: 8 };
export const WATER_Y = -1.5, RIVER_HALF = 22;
export const riverZ = (x) => 98 + 8 * Math.sin(x * 0.012 + 0.5);
export const BRIDGES = [{ x: 0, w: 16, h: 2.6 }, { x: -150, w: 7, h: 2.0 }, { x: 160, w: 9, h: 2.2 }];
for (const b of BRIDGES) { b.zc = riverZ(b.x); b.half = RIVER_HALF + 6; }
export const STAGE = { x: 0, z: -178, w: 36, d: 14, h: 1.4 };
export const DRUMS = { x: -125, z: -55, r: 7 };
export const FIRE = { x: 120, z: -70, r: 9 };
export const MONUMENT = { x: 0, z: -45, r: 4.2 };
export const BELL = { x: 34, z: 152, y: 38 };
export const EXITS = [[-96, -249], [96, -249], [-249, -70], [-249, 25], [249, -50], [249, 30], [-70, 249], [110, 249]];

export function bridgeY(x, z) {
  let y = 0;
  for (const b of BRIDGES) if (Math.abs(x - b.x) < b.w / 2 + 0.6) { const u = (z - b.zc) / b.half; if (Math.abs(u) < 1) y = Math.max(y, b.h * 0.5 * (1 + Math.cos(Math.PI * u))); }
  return y;
}
export function groundY(x, z) {
  const d = Math.abs(z - riverZ(x)) - RIVER_HALF;          // > 0 on land
  const t = Math.min(1, Math.max(0, -d / 3));
  return -3.4 * t * t * (3 - 2 * t);
}

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ------------------------------------------------------------------------------------------ raw mesh
class Geo {
  constructor() { this.p = []; this.n = []; this.c = []; this.d = []; this.i = []; }
  v(p, n, c, d) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.c.push(c[0], c[1], c[2]); this.d.push(d[0], d[1], d[2], d[3]); return this.p.length / 3 - 1; }
  // data: u, v (metres along a wall, height), kind (0 plain, 1 windowed wall, 2 striped cloth, 3 glowing), seed
  quad(a, b, c, d, col, kind = 0, seed = 0, uv = null) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const w = Math.hypot(ux, uy, uz), h = Math.hypot(vx, vy, vz);
    const q = uv || [[0, a[1]], [w, b[1]], [w, c[1]], [0, d[1]]];
    const k = [a, b, c, d].map((p, j) => this.v(p, [nx, ny, nz], col, [q[j][0], q[j][1], kind, seed]));
    this.i.push(k[0], k[1], k[2], k[0], k[2], k[3]); void h;
  }
  box(x0, y0, z0, x1, y1, z1, col, { kind = 0, seed = 0, top = null, bottom = false } = {}) {
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col, kind, seed);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col, kind, seed + 0.13);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col, kind, seed + 0.29);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col, kind, seed + 0.41);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top || col, kind === 1 ? 0 : kind, seed);
    if (bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col, 0, seed);
  }
  // a box between two points with a square section, for beams, posts and arch segments
  beam(a, b, t, col, kind = 0, seed = 0) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d) || 1; d[0] /= L; d[1] /= L; d[2] /= L;
    let u = Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    let s = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]]; const sl = Math.hypot(...s); s = s.map((x) => x / sl * t);
    u = [s[1] * d[2] - s[2] * d[1], s[2] * d[0] - s[0] * d[2], s[0] * d[1] - s[1] * d[0]];
    const P = (o, i, j) => [o[0] + s[0] * i + u[0] * j, o[1] + s[1] * i + u[1] * j, o[2] + s[2] * i + u[2] * j];
    for (const [i0, j0, i1, j1] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) this.quad(P(a, i0, j0), P(a, i1, j1), P(b, i1, j1), P(b, i0, j0), col, kind, seed);
    this.quad(P(b, -1, -1), P(b, 1, -1), P(b, 1, 1), P(b, -1, 1), col, kind, seed);
  }
  // rings: [y, r] pairs; smooth around, faceted along
  lathe(cx, cz, rings, seg, col, { kind = 0, seed = 0, cols = null, sx = 1, sz = 1, cap = true } = {}) {
    const base = [];
    rings.forEach(([y, r], k) => {
      const pr = rings[Math.max(0, k - 1)], nx = rings[Math.min(rings.length - 1, k + 1)];
      const sl = Math.atan2(-(nx[1] - pr[1]), Math.abs(nx[0] - pr[0]) + 1e-5);
      base.push(this.p.length / 3);
      for (let s = 0; s <= seg; s++) {
        const a = s / seg * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        this.v([cx + ca * r * sx, y, cz + sa * r * sz], [ca * Math.cos(sl), Math.sin(sl), sa * Math.cos(sl)], cols ? cols[k] : col, [a * Math.max(r, 0.5), y, kind, seed]);
      }
    });
    for (let k = 0; k < rings.length - 1; k++) for (let s = 0; s < seg; s++) { const a = base[k] + s, b = a + 1, c = base[k + 1] + s, d = c + 1; this.i.push(a, c, b, b, c, d); }
    if (cap) { const [y, r] = rings[rings.length - 1]; if (r > 0.01) { const c = this.v([cx, y, cz], [0, 1, 0], cols ? cols[rings.length - 1] : col, [0, y, kind === 1 ? 0 : kind, seed]); const b0 = base[rings.length - 1]; for (let s = 0; s < seg; s++) this.i.push(c, b0 + s + 1, b0 + s); } }
  }
  // a blob: a subdivided octahedron, squashed and nudged
  blob(cx, cy, cz, rx, ry, rz, col, R, kind = 0) {
    const dirs = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0, -1, 0], [0.7, 0.6, 0.7], [-0.7, 0.6, 0.7], [-0.7, 0.6, -0.7], [0.7, 0.6, -0.7], [0.7, -0.5, 0.7], [-0.7, -0.5, 0.7], [-0.7, -0.5, -0.7], [0.7, -0.5, -0.7]];
    const f = [[0, 6, 1], [0, 2, 6], [1, 6, 2], [0, 7, 2], [0, 3, 7], [2, 7, 3], [0, 8, 3], [0, 4, 8], [3, 8, 4], [0, 9, 4], [0, 1, 9], [4, 9, 1], [5, 1, 10], [5, 10, 2], [1, 2, 10], [5, 2, 11], [5, 11, 3], [2, 3, 11], [5, 3, 12], [5, 12, 4], [3, 4, 12], [5, 4, 13], [5, 13, 1], [4, 1, 13]];
    const b = this.p.length / 3;
    for (const d of dirs) { const l = Math.hypot(...d), j = 0.82 + 0.36 * (R ? R() : 0.5), n = [d[0] / l, d[1] / l, d[2] / l]; this.v([cx + n[0] * rx * j, cy + n[1] * ry * j, cz + n[2] * rz * j], n, col, [0, 0, kind, 0]); }
    for (const t of f) this.i.push(b + t[0], b + t[1], b + t[2]);
  }
  arrays() { return { position: new Float32Array(this.p), normal: new Float32Array(this.n), color: new Float32Array(this.c), data: new Float32Array(this.d), index: new Uint32Array(this.i) }; }
}

const hex = (h, k = 1) => { const r = ((h >> 16) & 255) / 255, g = ((h >> 8) & 255) / 255, b = (h & 255) / 255; const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return [lin(r) * k, lin(g) * k, lin(b) * k]; };
const WARM = hex(0xffb45a), AMBER = hex(0xff9a3c), ROSE = hex(0xff7f6a), PALE = hex(0xffdf9e), TEAL = hex(0x58e0c8), JADE = hex(0x9be37a);
export const LANTERN_COLS = [WARM, AMBER, ROSE, PALE, AMBER, WARM, TEAL];

// ----------------------------------------------------------------------------------------- the plan
export function planTown() {
  const R = rng(20261208);
  const geo = new Geo(), glowGeo = new Geo();
  const lamps = [];              // x, y, z, r, g, b, sprite size, reach, layer (0 lamps, 1 stage), flicker
  const strings = [];            // line segments of the light strings
  const rects = [], discs = [];  // things you cannot walk through
  const lamp = (x, y, z, col, power, size, reach, layer = 0, flick = 0.15) => lamps.push([x, y, z, col[0] * power, col[1] * power, col[2] * power, size, reach, layer, flick]);

  // paper lamp: a little glowing body, a sprite and an entry in the light field
  const paperLamp = (x, y, z, col, s = 0.32, power = 1) => {
    glowGeo.lathe(x, z, [[y - s * 0.9, s * 0.35], [y - s * 0.6, s * 0.85], [y, s], [y + s * 0.6, s * 0.85], [y + s * 0.9, s * 0.35]], 6, [col[0] * 2.2, col[1] * 2.2, col[2] * 2.2], { kind: 3 });
    lamp(x, y, z, col, 6 * power, s * 5.5, 13);
  };

  // ---- houses: stepped walls, deep eaves, and a comb of little lights along every ridge
  const PLASTER = [0xb9a48a, 0x9c8f86, 0xa88b6f, 0x7f8d8c, 0xa3705a, 0x8a7f9a, 0xc0b49a, 0x6f8580].map((h) => hex(h, 0.55));
  const ROOFS = [0x27484f, 0x5a2a2a, 0x3a3f58, 0x2f4a3c, 0x4a3350].map((h) => hex(h, 0.6));
  const houses = [];
  function house(x0, z0, x1, z1, h, solid = true) {
    const seed = Math.floor(R() * 1000), wall = PLASTER[Math.floor(R() * PLASTER.length)], roof = ROOFS[Math.floor(R() * ROOFS.length)];
    if (solid) rects.push([x0 - 0.4, z0 - 0.4, x1 + 0.4, z1 + 0.4]);
    houses.push([x0, z0, x1, z1, h]);
    geo.box(x0, -0.5, z0, x1, h, z1, wall, { kind: 1, seed });
    const step = R() < 0.4 && Math.min(x1 - x0, z1 - z0) > 12;
    let bx0 = x0, bz0 = z0, bx1 = x1, bz1 = z1, bh = h;
    if (step) {                                                     // a second, narrower storey
      geo.box(x0 - 0.9, h, z0 - 0.9, x1 + 0.9, h + 0.35, z1 + 0.9, roof);
      bx0 += 2.2; bz0 += 2.2; bx1 -= 2.2; bz1 -= 2.2; bh = h + 3 + R() * 3.5;
      geo.box(bx0, h + 0.35, bz0, bx1, bh, bz1, wall, { kind: 1, seed: seed + 7 });
    }
    const alongX = bx1 - bx0 > bz1 - bz0, e = 1.3, rise = (alongX ? bz1 - bz0 : bx1 - bx0) * (0.26 + R() * 0.12) + 0.8;
    const a = [bx0 - e, bh - 0.15, bz0 - e], b = [bx1 + e, bh - 0.15, bz1 + e];
    if (alongX) {
      const zm = (bz0 + bz1) / 2, yr = bh + rise;
      geo.quad([a[0], a[1], b[2]], [b[0], a[1], b[2]], [b[0], yr, zm], [a[0], yr, zm], roof);
      geo.quad([b[0], a[1], a[2]], [a[0], a[1], a[2]], [a[0], yr, zm], [b[0], yr, zm], roof);
      for (const x of [bx0, bx1]) { const s = x === bx0 ? -1 : 1; const p = [[x, bh, bz0], [x, bh, bz1], [x, yr - 0.2, zm]]; const k = p.map((q) => geo.v(q, [s, 0, 0], wall, [0, 0, 0, 0])); if (s > 0) geo.i.push(k[0], k[2], k[1]); else geo.i.push(k[0], k[1], k[2]); }
      geo.box(a[0] + 0.5, yr - 0.1, zm - 0.18, b[0] - 0.5, yr + 0.45, zm + 0.18, roof);
      for (let x = a[0] + 1.6; x < b[0] - 1; x += 2.6) glowGeo.box(x - 0.16, yr + 0.45, zm - 0.16, x + 0.16, yr + 0.85, zm + 0.16, [WARM[0] * 1.6, WARM[1] * 1.6, WARM[2] * 1.6], { kind: 3 });
    } else {
      const xm = (bx0 + bx1) / 2, yr = bh + rise;
      geo.quad([b[0], a[1], b[2]], [b[0], a[1], a[2]], [xm, yr, a[2]], [xm, yr, b[2]], roof);
      geo.quad([a[0], a[1], a[2]], [a[0], a[1], b[2]], [xm, yr, b[2]], [xm, yr, a[2]], roof);
      for (const z of [bz0, bz1]) { const s = z === bz0 ? -1 : 1; const p = [[bx0, bh, z], [bx1, bh, z], [xm, yr - 0.2, z]]; const k = p.map((q) => geo.v(q, [0, 0, s], wall, [0, 0, 0, 0])); if (s > 0) geo.i.push(k[0], k[1], k[2]); else geo.i.push(k[0], k[2], k[1]); }
      geo.box(xm - 0.18, yr - 0.1, a[2] + 0.5, xm + 0.18, yr + 0.45, b[2] - 0.5, roof);
      for (let z = a[2] + 1.6; z < b[2] - 1; z += 2.6) glowGeo.box(xm - 0.16, yr + 0.45, z - 0.16, xm + 0.16, yr + 0.85, z + 0.16, [WARM[0] * 1.6, WARM[1] * 1.6, WARM[2] * 1.6], { kind: 3 });
    }
  }
  // a row of lots along one side, leaving the streets open
  function row(from, to, fixed, depth0, depth1, alongX, sign, gaps, hmin, hmax, solid = true) {
    let t = from;
    while (t < to - 8) {
      let w = 13 + R() * 11; if (t + w > to - 6) w = to - t;
      const gap = gaps.find((g) => t < g + 8 && t + w > g - 8);
      if (gap !== undefined) { if (gap - 8 - t > 9) w = gap - 8 - t; else { t = gap + 8; continue; } }
      const d = depth0 + R() * (depth1 - depth0), set = R() * 2.5, h = hmin + R() * (hmax - hmin) * (R() < 0.15 ? 1.6 : 1);
      const n0 = fixed + sign * set, n1 = fixed + sign * (set + d);
      if (alongX) house(t + 0.6, Math.min(n0, n1), t + w - 0.6, Math.max(n0, n1), h, solid); else house(Math.min(n0, n1), t + 0.6, Math.max(n0, n1), t + w - 0.6, h, solid);
      t += w;
    }
  }
  const NORTH_Z = -214, WEST_X = -222, EAST_X = 222, SOUTH_Z = 214;
  row(-256, 256, NORTH_Z, 16, 30, true, -1, [-96, 96], 9, 17);
  row(-214, 58, WEST_X, 16, 28, false, -1, [-70, 25], 8, 15);
  row(-214, 58, EAST_X, 16, 28, false, 1, [-50, 30], 8, 15);
  row(136, 214, WEST_X, 16, 28, false, -1, [], 8, 14);
  row(136, 214, EAST_X, 16, 28, false, 1, [], 8, 14);
  row(-256, 256, SOUTH_Z, 16, 30, true, 1, [-70, 110], 9, 16);
  // the town goes on beyond the part that is simulated
  row(-420, 420, -262, 20, 34, true, -1, [-96, 96], 12, 24, false); row(-420, 420, -306, 20, 34, true, -1, [], 14, 30, false);
  row(-262, 60, -262, 18, 30, false, -1, [-70, 25], 11, 20, false); row(-262, 60, 262, 18, 30, false, 1, [-50, 30], 11, 20, false);
  row(134, 262, -262, 18, 30, false, -1, [], 11, 20, false); row(134, 262, 262, 18, 30, false, 1, [], 11, 20, false);
  row(-420, 420, 262, 20, 34, true, 1, [-70, 110], 12, 22, false); row(-420, 420, 304, 20, 34, true, 1, [], 14, 28, false);
  row(-330, 330, -306, 20, 30, false, -1, [], 12, 24, false); row(-330, 330, 306, 20, 30, false, 1, [], 12, 24, false);
  // guild hall behind the main stage
  // (the stage's arches stand in front of the north row)

  // ---- reed towers: a slender shaft that flares into a lit gallery under a long spire
  const towers = [];
  function tower(x, z, h, r = 2.6, solid = true) {
    const wall = hex(0x8f8474, 0.5), dark = hex(0x2a3a44, 0.6), seed = Math.floor(R() * 1000);
    geo.lathe(x, z, [[-0.5, r * 1.25], [1.5, r * 1.08], [h * 0.72, r * 0.62], [h * 0.8, r * 0.7], [h * 0.84, r * 1.5], [h * 0.855, r * 1.5]], 10, wall, { kind: 1, seed });
    glowGeo.lathe(x, z, [[h * 0.855, r * 0.95], [h * 0.92, r * 0.95]], 10, [PALE[0] * 1.7, PALE[1] * 1.5, PALE[2] * 1.2], { kind: 3, cap: false });
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; geo.beam([x + Math.cos(a) * r * 0.98, h * 0.855, z + Math.sin(a) * r * 0.98], [x + Math.cos(a) * r * 0.98, h * 0.92, z + Math.sin(a) * r * 0.98], 0.14, dark); }
    geo.lathe(x, z, [[h * 0.92, r * 1.7], [h * 0.935, r * 1.25], [h * 0.97, r * 0.55], [h * 1.03, r * 0.2], [h * 1.16, 0.05]], 10, dark);
    lamp(x, h * 0.89, z, PALE, 30, 7, 0, 0, 0.05);
    lamp(x, h * 1.16, z, ROSE, 6, 1.6, 0, 0, 0.6);
    if (solid) discs.push([x, z, r * 1.25 + 0.6]);
    towers.push([x, z, h]);
  }
  tower(-206, -200, 46, 2.8); tower(206, -202, 54, 3); tower(-208, 44, 34, 2.4); tower(208, 46, 40, 2.6); tower(-120, 196, 44, 2.6); tower(190, 198, 36, 2.4);
  tower(-52, -212, 38, 2.4); tower(52, -212, 38, 2.4);
  for (const [x, z, h] of [[-300, -290, 70], [310, -280, 62], [-330, 120, 56], [320, 200, 66], [40, -330, 78], [-180, 320, 60], [150, 330, 52], [-340, -100, 48], [345, -60, 58]]) tower(x, z, h, 3.2, false);

  // ---- the Tide Bell: two leaning pylons that meet over the far bank, the bell hung between them
  {
    const { x, z, y } = BELL, stone = hex(0x94897a, 0.5), top = y + 9;
    for (const s of [-1, 1]) {
      let prev = null;
      for (let k = 0; k <= 12; k++) {
        const t = k / 12, px = x + s * (7.5 * (1 - t) ** 1.7 + 1.9), py = top * t - 0.5;
        if (prev) geo.beam(prev, [px, py, z], 1.25 - 0.55 * t, stone, 1, 3 + s);
        prev = [px, py, z];
      }
      discs.push([x + s * 9, z, 2.6]);
      lamp(x + s * 8, 3.4, z + 2, WARM, 7, 2.2, 16);
    }
    geo.beam([x - 3.2, top - 0.6, z], [x + 3.2, top - 0.6, z], 0.9, stone);
    geo.lathe(x, z, [[top, 2.4], [top + 0.8, 1.6], [top + 2.2, 0.7], [top + 7, 0.06]], 8, hex(0x2a3a44, 0.6));
    for (const s of [-1, 1]) glowGeo.box(x + s * 2.2 - 0.25, top - 2.2, z - 0.25, x + s * 2.2 + 0.25, top - 1.5, z + 0.25, [PALE[0] * 2, PALE[1] * 2, PALE[2] * 2], { kind: 3 });
    lamp(x, y + 2, z, PALE, 40, 9, 0, 0, 0.05);
  }

  // ---- main stage: a platform under three nested arches
  {
    const { x, z, w, d, h } = STAGE, wood = hex(0x6a4a34, 0.7), red = hex(0x8c2f2a, 0.7), gold = hex(0xc9963c, 0.7), teal = hex(0x1f6a66, 0.7);
    geo.box(x - w / 2, -0.2, z - d / 2, x + w / 2, h, z + d / 2, wood, { top: hex(0x8a6a4a, 0.7) });
    geo.box(x - w / 2 - 1, -0.2, z + d / 2, x + w / 2 + 1, h * 0.5, z + d / 2 + 1.2, wood);
    rects.push([x - w / 2 - 1, z - d / 2 - 1, x + w / 2 + 1, z + d / 2 + 1.6]);
    [[19, 0.8, red, 4], [15.5, -2.4, hex(0x7a2420, 0.7), 1.5], [12, -5, hex(0x5c1b1c, 0.7), -1]].forEach(([r, dz, col, glowOff], a) => {
      let prev = null; const zz = z + dz, n = 16;
      for (let k = 0; k <= n; k++) {
        const t = k / n * Math.PI, p = [x - Math.cos(t) * r, h + Math.sin(t) * r * (0.82 + a * 0.05), zz];
        if (prev) { geo.beam(prev, p, 0.75 - a * 0.12, col); glowGeo.beam([prev[0], prev[1], zz + 0.6], [p[0], p[1], zz + 0.6], 0.07, [WARM[0] * 2.4, WARM[1] * 2.4, WARM[2] * 2.4], 3); }
        prev = p; void glowOff;
      }
      for (const s of [-1, 1]) geo.box(x + s * r - 0.9, -0.2, zz - 0.9, x + s * r + 0.9, h + 0.3, zz + 0.9, wood);
    });
    geo.box(x - 12, h, z - 6.6, x + 12, h + 9, z - 6, hex(0x221a2e, 0.8));
    // stage lights: a bar of them above the front edge, and footlights
    const cols = [PALE, ROSE, PALE, TEAL, PALE, ROSE, PALE];
    cols.forEach((c, k) => { const px = x + (k - 3) * 5; lamp(px, 12.5, z + 2.5, c, 3.2, 3.4, 78, 1, 0.03); glowGeo.box(px - 0.35, 12.2, z + 2.2, px + 0.35, 12.8, z + 2.8, [c[0] * 3, c[1] * 3, c[2] * 3], { kind: 3 }); });
    for (let k = -4; k <= 4; k++) lamp(x + k * 4, h + 0.3, z + d / 2 - 0.4, WARM, 3, 0.9, 9, 1);
    for (const s of [-1, 1]) for (const zz of [z + 9, z + 22]) { geo.beam([x + s * 24, 0, zz], [x + s * 24, 9, zz], 0.16, wood); glowGeo.box(x + s * 24 - 0.5, 4.2, zz - 0.06, x + s * 24 + 0.5, 8.8, zz + 0.06, [ROSE[0] * 0.8, ROSE[1] * 0.5, ROSE[2] * 0.5], { kind: 3 }); lamp(x + s * 24, 9.3, zz, WARM, 7, 2.2, 16); discs.push([x + s * 24, zz, 0.6]); }
  }

  // ---- drum circle and fire ring
  {
    const { x, z, r } = DRUMS, stone = hex(0x8c8478, 0.6), skinC = hex(0xd9c9a4, 0.7), red = hex(0x8a2f2a, 0.7);
    geo.lathe(x, z, [[-0.2, r + 1], [0.22, r + 0.8], [0.25, r + 0.5]], 28, stone);
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; geo.lathe(x + Math.cos(a) * 4.3, z + Math.sin(a) * 4.3, [[0.25, 0.55], [0.75, 0.78], [1.2, 0.7]], 10, red, { cols: [red, red, skinC] }); }
    geo.lathe(x, z, [[0.25, 1.2], [1.1, 1.75], [1.9, 1.6]], 14, red, { cols: [red, red, skinC] });
    for (let k = 0; k < 4; k++) { const a = (k + 0.5) / 4 * Math.PI * 2, bx = x + Math.cos(a) * (r + 2.4), bz = z + Math.sin(a) * (r + 2.4); geo.lathe(bx, bz, [[0, 0.5], [1.5, 0.16], [1.7, 0.75], [1.95, 0.8]], 8, hex(0x30303a, 0.7)); lamp(bx, 2.5, bz, AMBER, 12, 3, 24, 0, 0.7); discs.push([bx, bz, 1]); }
    discs.push([x, z, r]);
  }
  {
    const { x, z, r } = FIRE, sand = hex(0xb7a482, 0.7);
    geo.lathe(x, z, [[-0.2, r + 0.6], [0.06, r + 0.5], [0.07, r - 0.4]], 32, hex(0x6b655c, 0.7), { cols: [hex(0x6b655c, 0.7), hex(0x6b655c, 0.7), sand] });
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2, bx = x + Math.cos(a) * (r + 0.2), bz = z + Math.sin(a) * (r + 0.2); geo.beam([bx, 0, bz], [bx, 1.9, bz], 0.07, hex(0x30303a, 0.7)); lamp(bx, 2.15, bz, AMBER, 6, 1.5, 13, 0, 0.8); }
    discs.push([x, z, r]);
  }

  // ---- the lamp tree in the middle of the square, and the strings of lights that fan out from it
  const poles = [];
  {
    const { x, z } = MONUMENT, stone = hex(0x8c8478, 0.6), wood = hex(0x4a3628, 0.7);
    geo.lathe(x, z, [[-0.2, 4.2], [0.45, 4.2], [0.45, 3.2], [0.9, 3.2], [0.9, 2.2], [1.35, 2.2], [1.35, 0.55], [14, 0.32], [18.5, 0.12]], 12, stone, { cols: [stone, stone, stone, stone, stone, stone, wood, wood, wood] });
    for (let tier = 0; tier < 4; tier++) { const y = 6 + tier * 2.8, n = 7 - tier, rr = 3.4 - tier * 0.7; for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2 + tier; geo.beam([x, y + 0.9, z], [x + Math.cos(a) * rr, y + 0.5, z + Math.sin(a) * rr], 0.05, wood); paperLamp(x + Math.cos(a) * rr, y, z + Math.sin(a) * rr, LANTERN_COLS[(k + tier) % 4], 0.5, 2.2); } }
    lamp(x, 12, z, WARM, 14, 6, 50, 0, 0.05);
    discs.push([x, z, 4.4]);
    for (let k = 0; k < 12; k++) { const a = (k + 0.5) / 12 * Math.PI * 2, px = x + Math.cos(a) * 56, pz = z + Math.sin(a) * 50; poles.push([px, pz, 7.5, x, z, 17.5]); }
  }
  // strings: from the lamp tree to a ring of poles, over the markets, along the quay and across the bridges
  const stringLine = (a, b, sag, step = 1.7, pal = [WARM, PALE, ROSE, WARM, TEAL]) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(2, Math.round(L / step));
    let prev = a;
    for (let k = 1; k <= n; k++) {
      const t = k / n, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
      strings.push(...prev, ...p); prev = p;
      if (k < n) lamp(p[0], p[1] - 0.12, p[2], pal[(k + strings.length) % pal.length], k % 4 === 0 ? 3 : 0, 0.62, k % 4 === 0 ? 10 : 0, 0, 0.25);
    }
  };
  const post = (x, z, h) => { geo.beam([x, -0.2, z], [x, h, z], 0.09, hex(0x3a2c22, 0.7)); discs.push([x, z, 0.45]); };
  for (const [px, pz, ph, cx, cz, ch] of poles) { post(px, pz, ph); stringLine([cx, ch, cz], [px, ph, pz], 3.2); lamp(px, ph + 0.3, pz, WARM, 7, 1.8, 15); }
  for (let k = 0; k < poles.length; k++) { const a = poles[k], b = poles[(k + 1) % poles.length]; stringLine([a[0], a[2], a[1]], [b[0], b[2], b[1]], 1.6, 1.9, [PALE, WARM]); }

  // ---- stalls: a counter, four posts, a striped awning and three paper lamps
  const stalls = [];
  const CLOTH = [0xb5352e, 0x1f7a78, 0xd08a2c, 0x3d4f9a, 0x7a2f6a, 0x2f7a46].map((h) => hex(h, 0.75));
  function stall(x, z, fx, fz, market) {
    const wood = hex(0x5a4030, 0.7), cloth = CLOTH[Math.floor(R() * CLOTH.length)], seed = Math.floor(R() * 100);
    const sx = -fz, sz = fx, hw = 2.4, dp = 1.5;                         // side vector, half width, half depth
    const Pp = (a, b, y) => [x + sx * a + fx * b, y, z + sz * a + fz * b];
    const bb = [Pp(-hw, -dp, 0), Pp(hw, -dp, 0), Pp(hw, dp, 0), Pp(-hw, dp, 0)];
    rects.push([Math.min(...bb.map((p) => p[0])) - 0.2, Math.min(...bb.map((p) => p[2])) - 0.2, Math.max(...bb.map((p) => p[0])) + 0.2, Math.max(...bb.map((p) => p[2])) + 0.2]);
    const obox = (a0, b0, a1, b1, y0, y1, col) => { const q = [Pp(a0, b0, 0), Pp(a1, b0, 0), Pp(a1, b1, 0), Pp(a0, b1, 0)]; geo.box(Math.min(...q.map((p) => p[0])), y0, Math.min(...q.map((p) => p[2])), Math.max(...q.map((p) => p[0])), y1, Math.max(...q.map((p) => p[2])), col); };
    obox(-hw, 0.7, hw, 1.4, 0, 1.0, wood); obox(-hw, -1.4, hw, -1.0, 0, 1.9, wood);
    for (const a of [-hw, hw]) for (const b of [-dp, dp]) geo.beam(Pp(a, b, 0), Pp(a, b, b > 0 ? 2.5 : 3.1), 0.06, wood);
    const e = 0.5, A = Pp(-hw - e, dp + 1.2, 2.35), Bq = Pp(hw + e, dp + 1.2, 2.35), C = Pp(hw + e, -dp - 0.3, 3.2), D = Pp(-hw - e, -dp - 0.3, 3.2);
    const W = 2 * (hw + e);
    geo.quad(A, Bq, C, D, cloth, 2, seed, [[0, 0], [W, 0], [W, 1], [0, 1]]); geo.quad(Bq, A, D, C, cloth, 2, seed, [[W, 0], [0, 0], [0, 1], [W, 1]]);
    // goods on the counter: little bright heaps
    for (let k = 0; k < 4; k++) { const q = Pp(-1.8 + k * 1.2, 1.05, 1.0); geo.blob(q[0], 1.16, q[2], 0.3, 0.2, 0.3, hex([0xd9a441, 0xc9503a, 0x8fbf5a, 0xe0d0a8][Math.floor(R() * 4)], 0.8), R); }
    const lc = LANTERN_COLS[Math.floor(R() * 4)];
    for (const a of [-1.7, 0, 1.7]) { const q = Pp(a, dp + 0.9, 2.0); paperLamp(q[0], q[1], q[2], lc, 0.26, 0.75); }
    const front = Pp(0, dp + 2.6, 0);
    stalls.push({ x, z, fx, fz, market, front: [front[0], front[2]] });
  }
  for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) stall(-204 + r * 17 + (r % 2 ? 2 : 0), -176 + k * 11.5, r % 2 ? -1 : 1, 0, F.marketA);
  for (let x = -206; x <= 206; x += 12.5) { if (BRIDGES.some((b) => Math.abs(x - b.x) < b.w / 2 + 9)) continue; stall(x, 47 + 3 * Math.sin(x * 0.05), 0, -1, F.marketB); }
  for (let x = -196; x <= 196; x += 14) { if (BRIDGES.some((b) => Math.abs(x - b.x) < b.w / 2 + 9) || Math.abs(x - BELL.x) < 16) continue; stall(x, 172 + 3 * Math.sin(x * 0.04), 0, -1, F.marketB); }
  for (let k = 0; k < 7; k++) stall(150 + (k % 2) * 20, -190 + k * 9, k % 2 ? -1 : 1, 0, F.marketB);
  // strings of lights over the west market
  for (let k = 0; k <= 6; k++) { const z = -182 + k * 11.5; post(-213, z, 6); post(-144, z, 6); stringLine([-213, 6, z], [-144, 6, z], 1.4); }

  // ---- bridges
  for (const b of BRIDGES) {
    const stone = hex(0x7f7a72, 0.6), n = 18, z0 = b.zc - b.half, z1 = b.zc + b.half, hw = b.w / 2;
    for (let k = 0; k < n; k++) {
      const za = z0 + (z1 - z0) * k / n, zb = z0 + (z1 - z0) * (k + 1) / n, ya = bridgeY(b.x, za), yb = bridgeY(b.x, zb);
      const deck = hex(0x8a8377, 0.62);
      geo.quad([b.x - hw, ya, zb < za ? za : za], [b.x - hw, yb, zb], [b.x + hw, yb, zb], [b.x + hw, ya, za], deck);
      for (const s of [-1, 1]) {
        const xo = b.x + s * hw, xi = b.x + s * (hw - 0.45);
        geo.quad([xo, ya - 1.1, za], [xo, yb - 1.1, zb], [xo, yb + 1.0, zb], [xo, ya + 1.0, za], stone); geo.quad([xo, ya - 1.1, zb], [xo, yb - 1.1, za], [xo, ya + 1.0, za], [xo, yb + 1.0, zb], stone);
        geo.quad([xi, ya + 1.0, za], [xi, yb + 1.0, zb], [xi, yb, zb], [xi, ya, za], stone); geo.quad([xi, yb + 1.0, zb], [xi, ya + 1.0, za], [xi, ya, za], [xi, yb, zb], stone);
        geo.quad([Math.min(xo, xi), ya + 1.0, za], [Math.min(xo, xi), yb + 1.0, zb], [Math.max(xo, xi), yb + 1.0, zb], [Math.max(xo, xi), ya + 1.0, za], stone);
        if (k % 3 === 1) { const zm = (za + zb) / 2, ym = bridgeY(b.x, zm); geo.beam([xo - s * 0.22, ym + 1, zm], [xo - s * 0.22, ym + 3.6, zm], 0.08, hex(0x30303a, 0.7)); paperLamp(xo - s * 0.22, ym + 3.9, zm, k % 2 ? WARM : PALE, 0.36, 1.3); }
      }
      geo.quad([b.x - hw, ya - 1.1, za], [b.x + hw, ya - 1.1, za], [b.x + hw, yb - 1.1, zb], [b.x - hw, yb - 1.1, zb], stone);
    }
    for (const dz of [-8, 8]) geo.box(b.x - hw + 0.6, -4, b.zc + dz - 1.2, b.x + hw - 0.6, bridgeY(b.x, b.zc + dz) - 1, b.zc + dz + 1.2, stone);
    stringLine([b.x - hw + 0.3, 4.4, z0 + 2], [b.x - hw + 0.3, bridgeY(b.x, b.zc) + 4.6, b.zc], 0.5, 1.5, [PALE, WARM]); stringLine([b.x - hw + 0.3, bridgeY(b.x, b.zc) + 4.6, b.zc], [b.x - hw + 0.3, 4.4, z1 - 2], 0.5, 1.5, [PALE, WARM]);
    stringLine([b.x + hw - 0.3, 4.4, z0 + 2], [b.x + hw - 0.3, bridgeY(b.x, b.zc) + 4.6, b.zc], 0.5, 1.5, [PALE, WARM]); stringLine([b.x + hw - 0.3, bridgeY(b.x, b.zc) + 4.6, b.zc], [b.x + hw - 0.3, 4.4, z1 - 2], 0.5, 1.5, [PALE, WARM]);
  }

  // ---- quay lamps, trees with lights in them, boats
  const iron = hex(0x30303a, 0.7);
  for (let x = -244; x <= 244; x += 15.5) for (const s of [-1, 1]) {
    if (BRIDGES.some((b) => Math.abs(x - b.x) < b.w / 2 + 3)) continue;
    const z = riverZ(x) + s * (RIVER_HALF + 1.4);
    geo.beam([x, 0, z], [x, 4.2, z], 0.08, iron); geo.beam([x, 4.2, z], [x, 4.3, z + s * -0.8], 0.05, iron);
    paperLamp(x, 3.85, z - s * 0.8, s > 0 ? WARM : PALE, 0.34, 1.5); discs.push([x, z, 0.4]);
  }
  const trees = [];
  function tree(x, z, s = 1) {
    const bark = hex(0x3c2e26, 0.7), leaf = [hex(0x1f4a3a, 0.6), hex(0x2a5a3c, 0.6), hex(0x1c4048, 0.6)][Math.floor(R() * 3)];
    const h = (4.2 + R() * 2.2) * s;
    geo.lathe(x, z, [[-0.2, 0.42 * s], [h * 0.5, 0.26 * s], [h, 0.14 * s]], 5, bark);
    geo.lathe(x, z, [[-0.1, 1.5], [0.32, 1.5], [0.32, 1.2]], 8, hex(0x6b655c, 0.6));
    const n = 3 + Math.floor(R() * 2);
    for (let k = 0; k < n; k++) { const a = R() * 6.28, d = R() * 1.5 * s; geo.blob(x + Math.cos(a) * d, h + 0.5 + R() * 1.8 * s, z + Math.sin(a) * d, (2 + R()) * s, (1.5 + R() * 0.8) * s, (2 + R()) * s, leaf, R); }
    for (let k = 0; k < 5; k++) { const a = R() * 6.28, d = (1.2 + R() * 1.3) * s; lamp(x + Math.cos(a) * d, h - 0.2 + R() * 1.6, z + Math.sin(a) * d, [PALE, WARM, JADE][k % 3], k === 0 ? 7 : 0, 0.55, k === 0 ? 10 : 0, 0, 0.4); }
    discs.push([x, z, 1.5]); trees.push([x, z]);
  }
  for (let x = -236; x <= 236; x += 21) { if (BRIDGES.some((b) => Math.abs(x - b.x) < b.w / 2 + 8)) continue; tree(x + 6, riverZ(x + 6) - RIVER_HALF - 9, 1); tree(x - 3, riverZ(x - 3) + RIVER_HALF + 8, 1.05); }
  for (let k = 0; k < 46; k++) { const x = -205 + R() * 410, z = 140 + R() * 62; if (Math.hypot(x - BELL.x, z - BELL.z) < 22 || Math.abs(z - 172) < 9 || BRIDGES.some((b) => Math.abs(x - b.x) < b.w)) continue; tree(x, z, 0.9 + R() * 0.5); }
  for (const [x, z] of [[-60, -120], [60, -120], [-70, 10], [70, 10], [-170, -10], [175, 0], [-25, -110], [25, -110], [-190, -95], [60, -200], [-60, -200], [200, -130], [-100, -135], [100, -150]]) tree(x, z, 1.25);
  for (let k = 0; k < 9; k++) {
    const x = -220 + k * 53 + R() * 14; if (BRIDGES.some((b) => Math.abs(x - b.x) < b.w / 2 + 6)) continue;
    const z = riverZ(x) + (k % 2 ? -1 : 1) * (RIVER_HALF - 4.5), hull = hex(0x4a3428, 0.7), y = WATER_Y;
    geo.lathe(x, z, [[y - 0.3, 0.6], [y + 0.5, 1.15], [y + 0.55, 1.0], [y + 0.2, 0.8]], 8, hull, { sx: 3.2, sz: 1 });
    geo.beam([x + 1.4, y + 0.3, z], [x + 1.4, y + 2.3, z], 0.05, hull); paperLamp(x + 1.4, y + 2.5, z, k % 3 ? WARM : TEAL, 0.3, 1.2);
  }

  // ---------------------------------------------------------------- what can be walked on (1 m cells)
  const walk = new Uint8Array(H * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < H; i++) {
    const x = i - HALF + 0.5, z = j - HALF + 0.5;
    let ok = Math.abs(z - riverZ(x)) - RIVER_HALF > 0.9;
    for (const b of BRIDGES) if (Math.abs(x - b.x) < b.w / 2 - 0.75 && Math.abs(z - b.zc) < b.half + 1) ok = true;
    if (Math.abs(x) > HALF - 2.5 || Math.abs(z) > HALF - 2.5) ok = false;
    walk[j * H + i] = ok ? 1 : 0;
  }
  for (const [x0, z0, x1, z1] of rects) for (let j = Math.max(0, Math.floor(z0 + HALF)); j <= Math.min(H - 1, Math.floor(z1 + HALF)); j++) for (let i = Math.max(0, Math.floor(x0 + HALF)); i <= Math.min(H - 1, Math.floor(x1 + HALF)); i++) walk[j * H + i] = 0;
  for (const [cx, cz, r] of discs) for (let j = Math.max(0, Math.floor(cz - r + HALF)); j <= Math.min(H - 1, Math.floor(cz + r + HALF)); j++) for (let i = Math.max(0, Math.floor(cx - r + HALF)); i <= Math.min(H - 1, Math.floor(cx + r + HALF)); i++) { if (Math.hypot(i - HALF + 0.5 - cx, j - HALF + 0.5 - cz) < r) walk[j * H + i] = 0; }
  // distance to the nearest wall, by two chamfer sweeps
  const sdf = new Float32Array(H * H);
  for (let k = 0; k < H * H; k++) sdf[k] = walk[k] ? 99 : 0;
  const relax = (k, o, w) => { const v = sdf[o] + w; if (v < sdf[k]) sdf[k] = v; };
  for (let j = 1; j < H - 1; j++) for (let i = 1; i < H - 1; i++) { const k = j * H + i; relax(k, k - 1, 1); relax(k, k - H, 1); relax(k, k - H - 1, 1.414); relax(k, k - H + 1, 1.414); }
  for (let j = H - 2; j > 0; j--) for (let i = H - 2; i > 0; i--) { const k = j * H + i; relax(k, k + 1, 1); relax(k, k + H, 1); relax(k, k + H + 1, 1.414); relax(k, k + H - 1, 1.414); }
  for (let k = 0; k < H * H; k++) sdf[k] = Math.min(8, sdf[k] - 0.5);

  // coarse cells: walkable if most of their four square metres are
  const cw = new Uint8Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const a = (j * 2) * H + i * 2; cw[j * G + i] = walk[a] + walk[a + 1] + walk[a + H] + walk[a + H + 1] >= 3 ? 1 : 0; }

  // ---------------------------------------------------------------- the nine destinations
  const src = new Uint8Array(NF * G * G);
  const cellOf = (x, z) => Math.min(G - 1, Math.max(0, Math.floor((z + HALF) / CELL))) * G + Math.min(G - 1, Math.max(0, Math.floor((x + HALF) / CELL)));
  const mark = (f, test) => { for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const k = j * G + i; if (cw[k] && test(i * CELL - HALF + 1, j * CELL - HALF + 1)) src[f * G * G + k] = 1; } };
  const disc = (f, cx, cz, r) => mark(f, (x, z) => Math.hypot(x - cx, z - cz) < r);
  mark(F.stage, (x, z) => Math.abs(x - STAGE.x) < 15 && z > STAGE.z + STAGE.d / 2 + 1.6 && z < STAGE.z + STAGE.d / 2 + 5);
  mark(F.drums, (x, z) => { const d = Math.hypot(x - DRUMS.x, z - DRUMS.z); return d > DRUMS.r + 1 && d < DRUMS.r + 3.2; });
  mark(F.fire, (x, z) => { const d = Math.hypot(x - FIRE.x, z - FIRE.z); return d > FIRE.r + 1 && d < FIRE.r + 3.2; });
  for (const s of stalls) src[s.market * G * G + cellOf(s.front[0], s.front[1])] = cw[cellOf(s.front[0], s.front[1])];
  mark(F.bank, (x, z) => { const d = Math.abs(z - riverZ(x)) - RIVER_HALF; return d > 0.5 && d < 3.6 && !BRIDGES.some((b) => Math.abs(x - b.x) < b.w / 2 + 7); });
  for (const [x, z] of [[-190, 190], [-95, 150], [-30, 190], [34, 172], [95, 195], [150, 150], [205, 190], [-150, 195]]) disc(F.far, x, z, 7);
  for (const [x, z] of [[-60, -80], [60, -100], [-150, 10], [150, -10], [0, 10], [-40, -150], [70, 30], [-90, 30], [190, -110], [-190, -60], [0, -100], [110, -140]]) disc(F.wander, x, z, 6);
  for (const [x, z] of EXITS) disc(F.exit, x, z, 5.5);

  // distances by fast sweeping (unit cost); the GPU keeps relaxing these with the crowd's density as cost
  const phi = new Float32Array(NF * G * G), BIG = 1e4;
  for (let f = 0; f < NF; f++) {
    const o = f * G * G, P = phi.subarray(o, o + G * G);
    for (let k = 0; k < G * G; k++) P[k] = src[o + k] ? 0 : BIG;
    for (let it = 0; it < 14; it++) {
      let change = 0;
      for (const [sj, si] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        for (let jj = 0; jj < G; jj++) { const j = sj > 0 ? jj : G - 1 - jj; for (let ii = 0; ii < G; ii++) {
          const i = si > 0 ? ii : G - 1 - ii, k = j * G + i;
          if (!cw[k] || src[o + k]) continue;
          const a = Math.min(i > 0 ? P[k - 1] : BIG, i < G - 1 ? P[k + 1] : BIG), b = Math.min(j > 0 ? P[k - G] : BIG, j < G - 1 ? P[k + G] : BIG);
          if (a >= BIG && b >= BIG) continue;
          const d = Math.abs(a - b) >= 1 ? Math.min(a, b) + 1 : (a + b + Math.sqrt(2 - (a - b) * (a - b))) / 2;
          if (d < P[k] - 1e-4) { change = Math.max(change, P[k] >= BIG ? 1 : P[k] - d); P[k] = d; }
        } }
      }
      if (change < 0.01) break;
    }
  }
  // per field and cell: 0 a destination, 1 ordinary ground, -1 wall
  const fstat = new Float32Array(NF * G * G);
  for (let f = 0; f < NF; f++) for (let k = 0; k < G * G; k++) fstat[f * G * G + k] = !cw[k] ? -1 : src[f * G * G + k] ? 0 : 1;

  // ---------------------------------------------------------------- the lamps' light on the ground
  const lightA = new Float32Array(G * G * 4), lightB = new Float32Array(G * G * 4);
  for (const [x, y, z, r, g, b, , reach, layer] of lamps) {
    if (!reach) continue;
    const L = layer ? lightB : lightA, s2 = (reach * 0.16) ** 2 + (y - 1.2) ** 2 * 0.45, rc = Math.ceil(reach / CELL);
    const ci = Math.floor((x + HALF) / CELL), cj = Math.floor((z + HALF) / CELL);
    for (let j = Math.max(0, cj - rc); j <= Math.min(G - 1, cj + rc); j++) for (let i = Math.max(0, ci - rc); i <= Math.min(G - 1, ci + rc); i++) {
      const dx = i * CELL - HALF + 1 - x, dz = j * CELL - HALF + 1 - z, d2 = dx * dx + dz * dz; if (d2 > reach * reach) continue;
      const w = 1 / (1 + d2 / s2) ** 1.4 * (1 - d2 / (reach * reach)) ** 2 * 0.2, k = (j * G + i) * 4;
      L[k] += r * w; L[k + 1] += g * w; L[k + 2] += b * w;
    }
  }

  return { geo: geo.arrays(), glow: glowGeo.arrays(), lamps, strings: new Float32Array(strings), walk, sdf, cw, src, phi, fstat, lightA, lightB, stalls, trees, houses, towers, rects, discs };
}
