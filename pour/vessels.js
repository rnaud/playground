// Pour: the glassware. Every vessel is a profile revolved about its own axis. The same profile is used
// three ways: as the lathe mesh you see, as the signed distance field the fluid collides with on the GPU
// (a thick polyline in the (radius, height) plane), and on the CPU for picking, capacity and fill level.
//
// Units are simulation cells (one cell is drawn as about a centimetre). Local y = 0 is the table.

import * as THREE from 'three/webgpu';

export const WALL = 1.6;                 // glass thickness in cells: the fluid cannot cross anything thinner in one step
const H = WALL / 2;

// chain: the wall's centre line from the axis outwards and up. extra: more wall segments (r0,y0,r1,y1).
// solid: an outline of a solid part for the mesh only. line: the height of an etched fill line, if any.
const DEFS = [
  { id: 'tumbler', name: 'Tumbler', home: [-18, 16],
    chain: [[0, H], [9.6, H], [10.8, 1.6], [11.3, 6], [11.9, 22]] },
  { id: 'carafe', name: 'Carafe', home: [-52, -6],
    chain: [[0, H], [10.6, H], [12.4, 2.4], [13.2, 7], [12.9, 12], [11.2, 17], [8.2, 22], [6.4, 26.5], [6.1, 31], [6.9, 34], [8.6, 37]] },
  { id: 'wine', name: 'Wine glass', home: [14, 22], line: 27,
    chain: [[0, 13.6], [3.2, 14.1], [6.4, 15.8], [8.8, 18.8], [10.1, 22.5], [10.4, 26.5], [9.8, 30.5], [8.9, 34.5]],
    extra: [[0, H, 8.6, H], [0, 1, 0, 13.4]],
    solid: [[0, 0], [8.8, 0], [9.2, 0.45], [8.8, 0.95], [5, 1.5], [2, 2.4], [1.0, 4.2], [0.8, 8], [0.85, 11.5], [1.6, 13.2], [0, 13.6]], interior: [13.6, 34.5] },
  { id: 'beaker', name: 'Beaker', home: [22, -6],
    chain: [[0, H], [10.6, H], [11.8, 1.8], [12, 5], [12, 25], [12.5, 26.4], [13.6, 27.2]] },
  { id: 'bowl', name: 'Bowl', home: [-34, 30],
    chain: [[0, H], [7.5, H], [12.5, 2.2], [16.6, 5], [19, 8.6], [20, 12.5]] },
  { id: 'funnel', name: 'Funnel', home: [-10, -24], rest: 27,
    chain: [[3.3, 0], [3.3, 9.5], [4.6, 12], [9, 16.5], [13.6, 21], [14.6, 23]] },
];

function strokeOutline(chain, h) {
  // the outline of a thick polyline: outer side going up, a round rim, inner side coming back
  const n = chain.length, R = [], L = [];
  const dir = (i) => { const a = chain[Math.max(0, i - 1)], b = chain[Math.min(n - 1, i)]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  for (let i = 0; i < n; i++) {
    const d0 = dir(i), d1 = dir(i + 1);
    let nx = d0[1] + d1[1], ny = -(d0[0] + d1[0]);
    const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    const k = Math.min(1.6, 1 / Math.max(0.2, nx * d0[1] - ny * d0[0]));          // mitre
    R.push([chain[i][0] + nx * h * k, chain[i][1] + ny * h * k]);
    L.push([chain[i][0] - nx * h * k, chain[i][1] - ny * h * k]);
  }
  const cap = (c, d, sgn) => {                                                    // half circle around an end
    const out = [];
    for (let j = 1; j < 6; j++) { const a = j / 6 * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
      out.push([c[0] + (d[1] * ca + d[0] * sa * sgn) * h, c[1] + (-d[0] * ca + d[1] * sa * sgn) * h]); }
    return out;
  };
  const pts = [];
  const open = chain[0][0] > 0.01;
  if (open) { const d = dir(1); pts.push(...cap(chain[0], [-d[0], -d[1]], 1)); }
  pts.push(...R, ...cap(chain[n - 1], dir(n - 1), 1), ...L.reverse());
  if (open) pts.push(pts[0].slice());
  return pts.map(p => [Math.max(0, p[0]), p[1]]);
}

function smooth(chain, sub = 3) {
  // Catmull-Rom through the wall's key points, leaving the flat base and sharp turns alone
  const out = [], n = chain.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = chain[Math.max(0, i - 1)], p1 = chain[i], p2 = chain[i + 1], p3 = chain[Math.min(n - 1, i + 2)];
    const flat = Math.abs(p1[1] - p2[1]) < 1e-3 || Math.abs(p1[0] - p2[0]) < 1e-3;
    const m = flat ? 1 : sub;
    for (let j = 0; j < m; j++) {
      const t = j / m, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(k => flat ? p1[k] + (p2[k] - p1[k]) * t : 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3)));
    }
  }
  out.push(chain[n - 1]);
  return out;
}

export class Vessel {
  constructor(def, index) {
    Object.assign(this, { line: 0, rest: 0, extra: [], solid: null }, def);
    this.index = index;
    this.segs = [];
    for (let i = 0; i < this.chain.length - 1; i++) this.segs.push([...this.chain[i], ...this.chain[i + 1]]);
    this.segs.push(...this.extra);
    let top = 0, rad = 0;
    for (const s of this.segs) { top = Math.max(top, s[1], s[3]); rad = Math.max(rad, s[0], s[2]); }
    this.top = top + H; this.radius = rad + H;
    this.bound = Math.hypot(this.top / 2, this.radius) + 0.5;
    this.y0 = this.interior ? this.interior[0] : (this.chain[0][0] > 0.01 ? 0 : H);        // where liquid can sit
    this.mid = this.top / 2;                                                                // it tips about its middle
    // state: where it is, where it is going
    this.base = new THREE.Vector3(this.home[0], this.rest, this.home[1]);
    this.goal = this.base.clone();
    this.tilt = 0; this.tiltGoal = 0; this.axis = new THREE.Vector3(0, 0, 1);
    this.quat = new THREE.Quaternion(); this.origin = new THREE.Vector3();
    this.pQuat = new THREE.Quaternion(); this.pOrigin = new THREE.Vector3();
    this.held = false; this.landed = true; this.pinned = false; this.vel = new THREE.Vector3(); this.omega = 0; this.pTilt = 0;
    this.fill = 0; this.count = 0; this.stats = null;
    this.capacity = this.volume(this.top - H);
    this.pose(); this.pQuat.copy(this.quat); this.pOrigin.copy(this.origin);
  }
  // inner radius of the cavity at local height y (0 where there is none)
  inner(y) {
    let r = 0;
    for (let i = 0; i < this.chain.length - 1; i++) {
      const a = this.chain[i], b = this.chain[i + 1];
      if (Math.abs(b[1] - a[1]) < 1e-4) continue;
      const t = (y - a[1]) / (b[1] - a[1]);
      if (t >= 0 && t <= 1) r = Math.max(r, a[0] + (b[0] - a[0]) * t);
    }
    return Math.max(0, r - H - 0.25);
  }
  volume(level) { let v = 0; const dy = 0.25; for (let y = this.y0 + H; y < level; y += dy) { const r = this.inner(y); v += Math.PI * r * r * dy; } return v; }
  levelFor(vol) { let v = 0; const dy = 0.25; let y = this.y0 + H; for (; y < this.top && v < vol; y += dy) { const r = this.inner(y); v += Math.PI * r * r * dy; } return y; }
  // world placement from base point, tilt and tilt axis: it tips about its middle height
  pose() {
    this.quat.setFromAxisAngle(this.axis, this.tilt);
    const m = new THREE.Vector3(0, this.mid, 0);
    this.origin.copy(this.base).add(m).sub(m.clone().applyQuaternion(this.quat));
    return this;
  }
  lowest() { const c = Math.abs(Math.cos(this.tilt)), s = Math.abs(Math.sin(this.tilt)); return this.base.y + this.mid - (this.mid * c + this.radius * s); }
  buildMesh() {
    const parts = [];
    const lathe = (pts) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), 72);
    parts.push(lathe(strokeOutline(smooth(this.chain), H)));
    if (this.solid) parts.push(lathe(this.solid));
    return parts;
  }
}

export function createVessels() { return DEFS.map((d, i) => new Vessel(d, i)); }

// jittered points filling a vessel's cavity from its floor up to `level` (local height), in world space
export function fillPoints(v, level, perCell, from = null) {
  const s = Math.pow(perCell, -1 / 3), out = [];
  const y0 = from === null ? v.y0 + H + 0.35 : from;
  for (let y = y0; y < level; y += s) {
    const R = v.inner(y) - 0.25;
    if (R <= 0.2) continue;
    for (let x = -R; x <= R; x += s) for (let z = -R; z <= R; z += s) {
      const jx = x + (Math.random() - 0.5) * s * 0.6, jz = z + (Math.random() - 0.5) * s * 0.6;
      if (jx * jx + jz * jz < R * R) out.push(v.base.x + jx, v.base.y + y + (Math.random() - 0.5) * s * 0.6, v.base.z + jz);
    }
  }
  return out;
}
