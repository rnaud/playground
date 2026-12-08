// Firebreak: the three units the player commands, and the lines they are given.
//   crew    - five people with hand tools and a drip torch. Go anywhere, cut a narrow line slowly, or light
//             a back-burn. A narrow line holds a grass fire but a crown fire with the wind behind it jumps it.
//   dozer   - scrapes a strip 18 m wide, fast, but cannot climb or cross slopes steeper than about 19 degrees.
//   bomber  - a limited number of loads; flies out from the strip, drops along a line, flies home to refill.
// The simulation is told what they do through capsule operations; it never knows they exist.
import * as THREE from 'three/webgpu';
import { WORLD, CELL, heightAt, slopeAtWorld, typeAtWorld, F } from './world.js?v=6';
import { BN, BLK } from './sim.js?v=6';

export const MAX_SLOPE = 0.45;
const SPEC = {
  crew: { name: 'Crew', key: 1, travel: 24, cut: 8, burn: 15, cutR: 4.2, burnR: 3, color: '#ff7a1a' },
  dozer: { name: 'Dozer', key: 2, travel: 34, cut: 15, cutR: 9, color: '#ffd21a' },
  bomber: { name: 'Bomber', key: 3, speed: 220, run: 240, dropR: 17, refill: 22, color: '#46a6ff' },
};
export { SPEC };

const v2len = (x, z) => Math.hypot(x, z);
function pathLength(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += v2len(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; }
// a point a distance s along a polyline
function along(pts, s) {
  for (let i = 1; i < pts.length; i++) {
    const L = v2len(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (s <= L || i === pts.length - 1) { const t = L > 0 ? Math.min(1, s / L) : 1; return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t, Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0])]; }
    s -= L;
  }
  const p = pts[pts.length - 1]; return [p[0], p[1], 0];
}
const clampW = (x) => Math.min(WORLD - 6, Math.max(6, x));

// ---- meshes
const mat = (hex, rough = 0.8) => new THREE.MeshStandardNodeMaterial({ color: hex, roughness: rough, metalness: 0.05 });
function crewMesh() {
  const g = new THREE.Group();
  const body = new THREE.CylinderGeometry(0.32, 0.36, 1.2, 6), head = new THREE.SphereGeometry(0.24, 8, 6), hat = new THREE.CylinderGeometry(0.3, 0.32, 0.12, 8);
  const shirt = mat('#ff8a1e'), pants = mat('#3c3f2e'), skin = mat('#d8a27c'), helm = mat('#f4d020', 0.4);
  const legs = new THREE.CylinderGeometry(0.3, 0.28, 0.75, 6);
  const people = [];
  for (let k = 0; k < 5; k++) {
    const p = new THREE.Group();
    const l = new THREE.Mesh(legs, pants); l.position.y = 0.38;
    const b = new THREE.Mesh(body, shirt); b.position.y = 1.3;
    const h = new THREE.Mesh(head, skin); h.position.y = 2.08;
    const ht = new THREE.Mesh(hat, helm); ht.position.y = 2.28;
    const tool = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.3), mat('#5a4030')); tool.position.set(0.4, 1.2, 0.3); tool.rotation.x = 0.7;
    p.add(l, b, h, ht, tool);
    g.add(p); people.push(p);
  }
  g.userData.people = people;
  return g;
}
function dozerMesh() {
  const g = new THREE.Group();
  const yellow = mat('#f2b21a', 0.6), dark = mat('#2a2622'), steel = mat('#8a8a86', 0.4);
  const body = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.7, 3.0), yellow); body.position.set(-0.2, 1.9, 0);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.6, 2.4), yellow); cab.position.set(-1.0, 3.5, 0);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.0, 2.5), mat('#26333a', 0.2)); glass.position.set(-0.95, 3.6, 0);
  const tl = new THREE.Mesh(new THREE.BoxGeometry(5.0, 1.2, 0.8), dark); tl.position.set(-0.2, 0.6, 1.25);
  const tr = tl.clone(); tr.position.z = -1.25;
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.4, 4.4), steel); blade.position.set(2.9, 0.8, 0);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.3, 0.3), dark); arm.position.set(2.2, 1.4, 1.4);
  const arm2 = arm.clone(); arm2.position.z = -1.4;
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.2, 6), dark); pipe.position.set(0.9, 3.2, 0.8);
  g.add(body, cab, glass, tl, tr, blade, arm, arm2, pipe);
  return g;
}
function planeMesh() {
  const g = new THREE.Group();
  const red = mat('#d8402a', 0.5), white = mat('#ece6da', 0.5), dark = mat('#2a2a2e');
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 0.8, 22, 10), white); fus.rotation.z = Math.PI / 2;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.3, 3, 10), red); nose.rotation.z = -Math.PI / 2; nose.position.x = 12.4;
  const belly = new THREE.Mesh(new THREE.BoxGeometry(9, 1.2, 1.8), red); belly.position.set(0.5, -1.1, 0);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.35, 30), white); wing.position.set(1.5, 0.9, 0);
  const tipL = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.4, 2), red); tipL.position.set(1.5, 0.92, 14.5);
  const tipR = tipL.clone(); tipR.position.z = -14.5;
  const tail = new THREE.Mesh(new THREE.BoxGeometry(2.6, 4.4, 0.3), red); tail.position.set(-9.6, 2.4, 0);
  const stab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.3, 9), white); stab.position.set(-9.8, 0.8, 0);
  const engs = [];
  for (const z of [-5.5, 5.5]) {
    const e = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 3.4, 8), dark); e.rotation.z = Math.PI / 2; e.position.set(3.2, 0.6, z);
    const prop = new THREE.Mesh(new THREE.BoxGeometry(0.15, 4.4, 0.3), dark); prop.position.set(5.0, 0.6, z);
    g.add(e, prop); engs.push(prop);
  }
  g.add(fus, nose, belly, wing, tipL, tipR, tail, stab);
  g.userData.props = engs;
  return g;
}

// ---- ribbons draped over the land: orders and the line being drawn
class Ribbon {
  constructor(cap = 1400) {
    this.cap = cap;
    const g = this.geometry = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cap * 6), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(cap * 8), 4));
    const idx = new Uint32Array((cap - 1) * 6);
    for (let i = 0; i < cap - 1; i++) { const a = i * 2; idx.set([a, a + 1, a + 2, a + 2, a + 1, a + 3], i * 6); }
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setDrawRange(0, 0);
    const m = new THREE.MeshBasicNodeMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 30;
  }
  // pts: [x, z, r, g, b, a, widthScale]
  set(world, pts, width) {
    const n = Math.min(this.cap, pts.length);
    const P = this.geometry.attributes.position.array, C = this.geometry.attributes.color.array;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], p = pts[i];
      let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const w = width * (p[6] ?? 1) / 2, y = heightAt(world, p[0], p[1]) + 1.5;
      P.set([p[0] - dz * w, y, p[1] + dx * w, p[0] + dz * w, y, p[1] - dx * w], i * 6);
      C.set([p[2], p[3], p[4], p[5], p[2], p[3], p[4], p[5]], i * 8);
    }
    this.geometry.attributes.position.needsUpdate = true; this.geometry.attributes.color.needsUpdate = true;
    this.geometry.setDrawRange(0, n > 1 ? (n - 1) * 6 : 0);
  }
  clear() { this.geometry.setDrawRange(0, 0); }
}

// resample a polyline every `step` metres, so ribbons and work are smooth
export function resample(pts, step = 6) {
  if (pts.length < 2) return pts.slice();
  const L = pathLength(pts), n = Math.max(2, Math.ceil(L / step) + 1), out = [];
  for (let i = 0; i < n; i++) { const [x, z] = along(pts, L * i / (n - 1)); out.push([x, z]); }
  return out;
}

const hexRGB = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

export class Units {
  constructor(scene, sim, events) {
    this.scene = scene; this.sim = sim; this.events = events;
    this.group = new THREE.Group(); scene.add(this.group);
    this.list = [];
    for (const id of ['crew', 'dozer', 'bomber']) {
      const mesh = id === 'crew' ? crewMesh() : id === 'dozer' ? dozerMesh() : planeMesh();
      const ribbon = new Ribbon(), travelRibbon = new Ribbon(200);
      this.group.add(mesh, ribbon.mesh, travelRibbon.mesh);
      this.list.push({ id, spec: SPEC[id], mesh, ribbon, travelRibbon, x: 0, z: 0, y: 0, heading: 0, state: 'idle', status: '', order: null, t: 0 });
    }
    this.by = Object.fromEntries(this.list.map((u) => [u.id, u]));
    this.preview = new Ribbon(); this.group.add(this.preview.mesh);
    this.zone = new Ribbon(80); this.group.add(this.zone.mesh);
    // a shadow for the plane, so its height reads
    const sh = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicNodeMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.scale.set(14, 9, 1); sh.renderOrder = 3;
    this.planeShadow = sh; this.group.add(sh);
    this.light = new THREE.DirectionalLight(0xffffff, 2.2); this.hemi = new THREE.HemisphereLight(0xbcd0e8, 0x6a5a44, 1.1);
    scene.add(this.light, this.light.target, this.hemi);
    this.selected = null;
  }

  load(world, level) {
    this.world = world; this.level = level;
    // crew and dozer start at the end of town nearest the fire; the plane on its strip
    const H = world.houses;
    const cx = H.reduce((s, h) => s + h.x, 0) / Math.max(1, H.length), cz = H.reduce((s, h) => s + h.z, 0) / Math.max(1, H.length);
    const ig = level.ignitions[0], ix = ig.x * WORLD, iz = ig.y * WORLD;
    const dx = ix - cx, dz = iz - cz, l = Math.hypot(dx, dz);
    let sx = cx + dx / l * 110, sz = cz + dz / l * 110;
    // find a flat spot near there
    let best = [sx, sz], bs = 9;
    for (let k = 0; k < 40; k++) {
      const a = k * 2.4, r = 6 + k * 3, x = clampW(sx + Math.cos(a) * r), z = clampW(sz + Math.sin(a) * r);
      const s = slopeAtWorld(world, x, z) + (typeAtWorld(world, x, z) === F.WATER ? 9 : 0) + (typeAtWorld(world, x, z) === F.HOUSE ? 9 : 0);
      if (s < bs) { bs = s; best = [x, z]; }
    }
    const A = world.airbase;
    const set = (u, x, z, hd) => { u.x = x; u.z = z; u.heading = hd; u.order = null; u.state = 'idle'; u.t = 0; u.down = 0; u.ribbon.clear(); u.travelRibbon.clear(); };
    set(this.by.crew, best[0] + 10, best[1] + 6, Math.atan2(dz, dx));
    set(this.by.dozer, best[0] - 10, best[1] - 6, Math.atan2(dz, dx));
    const b = this.by.bomber;
    set(b, A[0] * WORLD, A[1] * WORLD, A[2]);
    b.base = [A[0] * WORLD, A[1] * WORLD, A[2]];
    b.drops = level.drops; b.state = 'base'; b.alt = 0; b.roll = 0;
    this.burnovers = 0;
    this.buildPassGrid();
    this.preview.clear(); this.zone.clear();
    this.selected = null;
    for (const u of this.list) u.status = this.statusOf(u);
  }

  // ---- orders
  // mode: 'cut' | 'burn' | 'move' | 'drop'; pts in world metres
  plan(kind, mode, pts) {
    const u = this.by[kind];
    if (kind === 'bomber') {
      let a, b;
      if (pts.length < 2 || pathLength(pts) < 25) {
        // a click: drop across the wind, centred where clicked
        const c = pts[0], w = this.wind || [1, 0];
        const px = -w[1], pz = w[0];
        a = [c[0] - px * SPEC.bomber.run / 2, c[1] - pz * SPEC.bomber.run / 2]; b = [c[0] + px * SPEC.bomber.run / 2, c[1] + pz * SPEC.bomber.run / 2];
      } else {
        const p0 = pts[0], p1 = pts[pts.length - 1], L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1, run = Math.min(SPEC.bomber.run, Math.max(120, L));
        a = p0; b = [p0[0] + (p1[0] - p0[0]) / L * run, p0[1] + (p1[1] - p0[1]) / L * run];
      }
      return { kind, mode: 'drop', pts: [a, b], ok: u.drops > 0, steep: [] };
    }
    const path = mode === 'move' ? [pts[pts.length - 1]] : resample(pts, 5);
    let route = [path[0]];
    const steep = [];
    let ok = true;
    if (kind === 'dozer') {
      // find a way there that it can drive, and check the line itself
      route = this.findPath([u.x, u.z], path[0]);
      if (!route) ok = false;
      for (let i = 0; i < path.length; i++) { const s = slopeAtWorld(this.world, path[i][0], path[i][1]) > MAX_SLOPE; steep.push(s); }
    }
    return { kind, mode, pts: path, ok, steep, route: route || [path[0]] };
  }

  order(plan) {
    const u = this.by[plan.kind];
    if (u.down > 0) { this.events('refused', { u, why: 'out of action' }); return false; }
    if (plan.kind === 'bomber') {
      if (u.drops <= 0) { this.events('refused', { u, why: 'no loads left' }); return false; }
      if (u.state !== 'base' && u.state !== 'home') { this.events('refused', { u, why: 'already flying a drop' }); return false; }
      if (u.state === 'home' && !u.loaded) { this.events('refused', { u, why: 'empty, returning to reload' }); return false; }
      u.order = plan; u.loaded = true;
      this._flightTo(u, plan.pts[0], Math.atan2(plan.pts[1][1] - plan.pts[0][1], plan.pts[1][0] - plan.pts[0][0]), 'out');
      this.events('order', { u, plan });
      return true;
    }
    u.order = plan; u.state = 'travel'; u.s = 0; u.workLen = plan.mode === 'move' ? 0 : pathLength(plan.pts);
    u.route = (plan.route || [plan.pts[0]]).slice(); u.ri = 0;
    u.blocked = false;
    this.events('order', { u, plan });
    return true;
  }
  cancel(kind) {
    const u = this.by[kind];
    if (kind === 'bomber') return;
    u.order = null; if (u.state !== 'down') u.state = 'idle'; u.ribbon.clear(); u.travelRibbon.clear();
  }

  // a smooth flight path (cubic Bezier) from where the plane is, arriving at p with heading hd
  _flightTo(u, p, hd, state) {
    const d = Math.hypot(p[0] - u.x, p[1] - u.z), k = Math.max(260, d * 0.45);
    const h0 = u.state === 'base' ? u.base[2] : u.heading;
    const P0 = [u.x, u.z], P1 = [u.x + Math.cos(h0) * k, u.z + Math.sin(h0) * k], P2 = [p[0] - Math.cos(hd) * k, p[1] - Math.sin(hd) * k], P3 = p;
    const pts = [];
    for (let i = 0; i <= 80; i++) {
      const t = i / 80, a = (1 - t) ** 3, b = 3 * (1 - t) ** 2 * t, c = 3 * (1 - t) * t * t, e = t ** 3;
      pts.push([a * P0[0] + b * P1[0] + c * P2[0] + e * P3[0], a * P0[1] + b * P1[1] + c * P2[1] + e * P3[1]]);
    }
    u.flight = pts; u.fs = 0; u.fl = pathLength(pts); u.state = state;
  }

  // ---- step the units by dt game-seconds; emits operations into the simulation
  update(dt, stats) {
    const sim = this.sim, w = this.world;
    for (const u of this.list) {
      const sp = u.spec;
      if (u.id === 'bomber') { this._updatePlane(u, dt); continue; }
      if (u.down > 0) { u.down -= dt; if (u.down <= 0) { u.state = 'idle'; this.events('back', { u }); } u.status = this.statusOf(u); continue; }
      // danger: fire in this block or next to it, from the last statistics
      if (stats && u.state !== 'down') {
        const bi = Math.floor(u.x / CELL / BLK), bj = Math.floor(u.z / CELL / BLK);
        let here = 0, near = 0, cx = 0, cz = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const i = bi + di, j = bj + dj; if (i < 0 || j < 0 || i >= BN || j >= BN) continue;
          const b = stats[(j * BN + i) * 4], heat = stats[(j * BN + i) * 4 + 1];
          if (!di && !dj) here = heat; else near = Math.max(near, heat);
          cx += di * b; cz += dj * b;
        }
        const lighting = u.order && u.order.mode === 'burn' && u.state === 'work';
        const tough = u.id === 'dozer' ? 1.6 : 1;
        if (!lighting && here > 14 * tough) {
          // caught by the fire
          u.state = 'down'; u.down = 40; u.order = null; u.ribbon.clear(); u.travelRibbon.clear();
          this.burnovers++;
          this.events('burnover', { u });
        } else if (!lighting && u.state !== 'retreat' && (here > 2.5 * tough || near > 9 * tough)) {
          const l = Math.hypot(cx, cz) || 1;
          u.retreatTo = [clampW(u.x - cx / l * 90), clampW(u.z - cz / l * 90)];
          if (!(Math.abs(cx) + Math.abs(cz))) u.retreatTo = [clampW(u.x - Math.cos(u.heading) * 90), clampW(u.z - Math.sin(u.heading) * 90)];
          u.state = 'retreat'; u.order = null; u.ribbon.clear(); u.travelRibbon.clear();
          this.events('retreat', { u });
        }
      }
      if (u.state === 'retreat') {
        if (this._moveTo(u, u.retreatTo, sp.travel * 1.2, dt, true)) { u.state = 'idle'; }
      } else if (u.state === 'travel' && u.order) {
        const target = u.route[u.ri] || u.order.pts[0];
        if (this._moveTo(u, target, sp.travel, dt, true) && ++u.ri >= u.route.length) {
          if (u.order.mode === 'move') { u.state = 'idle'; u.order = null; }
          else { u.state = 'work'; u.s = 0; this.events('start', { u }); }
        }
      } else if (u.state === 'work' && u.order) {
        const speed = u.order.mode === 'burn' ? sp.burn : sp.cut;
        const s0 = u.s, s1 = Math.min(u.workLen, u.s + speed * dt);
        const [x1, z1] = along(u.order.pts, s1);
        if (u.id === 'dozer' && slopeAtWorld(w, x1, z1) > MAX_SLOPE) {
          // it cannot go on: the line ends here
          u.state = 'idle'; u.order = null; u.ribbon.clear();
          this.events('steep', { u, short: true });
        } else {
          u.blocked = false;
          const [x0, z0] = [u.x, u.z];
          if (u.order.mode === 'burn') sim.op(2, x0, z0, x1, z1, sp.burnR);
          else sim.op(1, x0, z0, x1, z1, sp.cutR);
          u.heading = Math.atan2(z1 - z0, x1 - x0) || u.heading;
          u.x = x1; u.z = z1; u.s = s1;
          u.moving = true;
          if (s1 >= u.workLen - 0.01) { u.state = 'idle'; u.order = null; this.events('done', { u }); }
        }
      }
      u.status = this.statusOf(u);
    }
  }

  // A* over a 128 x 128 grid of 16 m squares the dozer can drive, then pulled straight where it can see
  buildPassGrid() {
    const PG = 128, PC = WORLD / PG, w = this.world, g = new Uint8Array(PG * PG);
    for (let j = 0; j < PG; j++) for (let i = 0; i < PG; i++) {
      let mx = 0;
      for (const [a, b] of [[0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]]) mx = Math.max(mx, slopeAtWorld(w, (i + a) * PC, (j + b) * PC));
      g[j * PG + i] = mx < MAX_SLOPE ? 1 : 0;
    }
    this.pass = g; this.PG = PG; this.PC = PC;
  }
  findPath(a, b) {
    const PG = this.PG, PC = this.PC, g = this.pass;
    const cell = (p) => [Math.min(PG - 1, Math.max(0, Math.floor(p[0] / PC))), Math.min(PG - 1, Math.max(0, Math.floor(p[1] / PC)))];
    const [si, sj] = cell(a), [gi, gj] = cell(b);
    if (!g[gj * PG + gi] && slopeAtWorld(this.world, b[0], b[1]) > MAX_SLOPE) return null;
    const S = sj * PG + si, Gk = gj * PG + gi;
    const cost = new Float32Array(PG * PG).fill(Infinity), from = new Int32Array(PG * PG).fill(-1), done = new Uint8Array(PG * PG);
    const open = [S]; cost[S] = 0;
    const hfn = (k) => Math.hypot(k % PG - gi, Math.floor(k / PG) - gj);
    let found = S === Gk;
    while (open.length && !found) {
      let bi = 0, bf = Infinity;
      for (let q = 0; q < open.length; q++) { const f = cost[open[q]] + hfn(open[q]); if (f < bf) { bf = f; bi = q; } }
      const k = open[bi]; open[bi] = open[open.length - 1]; open.pop();
      if (done[k]) continue; done[k] = 1;
      if (k === Gk) { found = true; break; }
      const ki = k % PG, kj = Math.floor(k / PG);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = ki + di, nj = kj + dj; if (ni < 0 || nj < 0 || ni >= PG || nj >= PG) continue;
        const n = nj * PG + ni; if (done[n] || (!g[n] && n !== Gk)) continue;
        if (di && dj && (!g[kj * PG + ni] || !g[nj * PG + ki])) continue;
        const c = cost[k] + (di && dj ? 1.414 : 1);
        if (c < cost[n]) { cost[n] = c; from[n] = k; open.push(n); }
      }
      if (open.length > 20000) break;
    }
    if (!found) return null;
    const cells = []; for (let k = Gk; k !== -1 && k !== S; k = from[k]) cells.push(k);
    cells.reverse();
    const pts = [a, ...cells.slice(0, -1).map((k) => [((k % PG) + 0.5) * PC, (Math.floor(k / PG) + 0.5) * PC]), b];
    // string pulling: skip points we can see past on drivable ground
    const clear = (p, q) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.ceil(L / 6); for (let k = 1; k < n; k++) { const x = p[0] + (q[0] - p[0]) * k / n, z = p[1] + (q[1] - p[1]) * k / n; if (!g[cell([x, z])[1] * PG + cell([x, z])[0]]) return false; } return true; };
    const out = [pts[0]]; let i = 0;
    while (i < pts.length - 1) { let j = pts.length - 1; while (j > i + 1 && !clear(pts[i], pts[j])) j--; out.push(pts[j]); i = j; }
    return out.slice(1);
  }

  _moveTo(u, p, speed, dt, free = false) {
    const dx = p[0] - u.x, dz = p[1] - u.z, d = Math.hypot(dx, dz);
    if (d < 0.5) { u.moving = false; return true; }
    let step = Math.min(d, speed * dt);
    const nx = u.x + dx / d * step, nz = u.z + dz / d * step;
    if (!free && u.id === 'dozer' && slopeAtWorld(this.world, nx, nz) > MAX_SLOPE && slopeAtWorld(this.world, nx, nz) > slopeAtWorld(this.world, u.x, u.z)) {
      if (!u.blocked) { u.blocked = true; this.events('steep', { u }); }
      u.moving = false;
      return false;
    }
    u.blocked = false;
    // crews slow on steep ground
    if (u.id === 'crew') step *= 1 / (1 + slopeAtWorld(this.world, nx, nz) * 0.8);
    u.x += dx / d * step; u.z += dz / d * step;
    u.heading = Math.atan2(dz, dx); u.moving = true;
    return d - step < 0.5;
  }

  _updatePlane(u, dt) {
    const sp = u.spec;
    u.dropping = false;
    if (u.state === 'refill') {
      u.t -= dt;
      if (u.t <= 0) { u.state = 'base'; u.loaded = u.drops > 0; this.events('loaded', { u }); }
    } else if (u.state === 'out' || u.state === 'home') {
      u.fs = Math.min(u.fl, u.fs + sp.speed * dt);
      const [x, z, hd] = along(u.flight, u.fs);
      const dh = Math.atan2(Math.sin(hd - u.heading), Math.cos(hd - u.heading));
      u.roll += (Math.max(-0.7, Math.min(0.7, dh / Math.max(dt, 1e-3) * 0.25)) - u.roll) * Math.min(1, dt * 3);
      u.x = x; u.z = z; u.heading = hd;
      if (u.fs >= u.fl - 0.01) {
        if (u.state === 'out') {
          u.state = 'run'; u.s = 0; u.runPts = u.order.pts; u.runLen = pathLength(u.runPts);
          u.drops--; this.events('drop', { u });
        } else { u.state = 'refill'; u.t = u.drops > 0 ? sp.refill : 0; u.x = u.base[0]; u.z = u.base[1]; u.heading = u.base[2]; u.alt = 0; }
      }
    } else if (u.state === 'run') {
      const s1 = Math.min(u.runLen, u.s + sp.speed * 0.8 * dt);
      const [x1, z1, hd] = along(u.runPts, s1);
      this.sim.op(3, u.x, u.z, x1, z1, sp.dropR, 1.7);
      u.x = x1; u.z = z1; u.heading = hd; u.s = s1; u.roll *= 0.9;
      u.dropping = true;
      if (s1 >= u.runLen - 0.01) {
        u.order = null; u.loaded = false;
        this._flightTo(u, [u.base[0], u.base[1]], u.base[2], 'home');
      }
    }
    // altitude: high on transit, low on the run, on the ground at the strip
    const g = heightAt(this.world, u.x, u.z);
    const ahead = heightAt(this.world, clampW(u.x + Math.cos(u.heading) * 200), clampW(u.z + Math.sin(u.heading) * 200));
    const want = u.state === 'base' || u.state === 'refill' ? 0 : u.state === 'run' ? 42 : (u.state === 'home' && u.fl - u.fs < 400 ? (u.fl - u.fs) / 400 * 120 : 120);
    const ground = Math.max(g, u.state === 'run' ? g : ahead);
    u.alt += (want - u.alt) * Math.min(1, dt * 1.2);
    u.y = Math.max(ground + u.alt, g + 1.6);
    u.status = this.statusOf(u);
  }

  statusOf(u) {
    if (u.id === 'bomber') {
      if (u.state === 'base') return this.busy || (u.drops > 0 ? 'On the strip, loaded' : 'No loads left');
      if (u.state === 'out') return 'Inbound to drop';
      if (u.state === 'run') return 'Dropping';
      if (u.state === 'home') return 'Returning to reload';
      if (u.state === 'refill') return u.drops > 0 ? `Reloading ${Math.ceil(u.t)}s` : 'Grounded, no loads';
      return '';
    }
    if (u.state === 'down') return `Burnover! Out ${Math.ceil(u.down)}s`;
    if (u.state === 'retreat') return 'Pulling back from fire';
    if (u.blocked) return 'Stopped: too steep';
    if (u.state === 'travel') return u.order && u.order.mode === 'move' ? 'Moving' : 'Heading to the line';
    if (u.state === 'work') return `${u.order.mode === 'burn' ? 'Lighting back-burn' : 'Cutting line'} ${Math.round(100 * u.s / u.workLen)}%`;
    return 'Standing by';
  }

  // ---- visuals, once per drawn frame
  draw(camera, camDist, time, previewPlan) {
    const w = this.world; if (!w) return;
    const vis = Math.min(4, Math.max(1, camDist / 450));
    for (const u of this.list) {
      const m = u.mesh;
      if (u.id === 'bomber') {
        m.position.set(u.x, u.y, u.z);
        m.rotation.set(0, 0, 0); m.rotateY(-u.heading); m.rotateX(u.roll || 0);
        const climb = u.state === 'run' ? 0 : 0.04;
        m.rotateZ(climb);
        m.scale.setScalar(Math.min(2.2, vis));
        for (const p of m.userData.props) p.rotation.x = time * 40;
        const g = heightAt(w, u.x, u.z);
        this.planeShadow.position.set(u.x - 0, g + 0.8, u.z);
        this.planeShadow.visible = u.alt > 2;
        this.planeShadow.rotation.z = -u.heading;
        this.planeShadow.scale.set(14 * Math.min(2.2, vis), 10 * Math.min(2.2, vis), 1);
        continue;
      }
      const y = heightAt(w, u.x, u.z);
      m.position.set(u.x, y, u.z);
      m.rotation.set(0, -u.heading, 0);
      m.scale.setScalar(vis);
      m.visible = u.state !== 'down' || Math.floor(time * 4) % 2 === 0;
      if (u.id === 'crew') {
        m.userData.people.forEach((p, k) => {
          const back = k * 2.2, side = (k % 2 ? 1 : -1) * 0.8;
          const px = -back, pz = side;
          const hy = heightAt(w, u.x + Math.cos(u.heading) * px * vis - Math.sin(u.heading) * pz * vis, u.z + Math.sin(u.heading) * px * vis + Math.cos(u.heading) * pz * vis) - y;
          p.position.set(px, hy / vis + (u.moving ? Math.abs(Math.sin(time * 9 + k)) * 0.12 : 0), pz);
          p.rotation.y = -Math.PI / 2;
          p.children[4].rotation.x = u.state === 'work' ? 0.7 + Math.sin(time * 7 + k * 1.3) * 0.6 : 0.4;
        });
      }
    }
    // ribbons: the work still to do
    const width = Math.max(4, camDist * 0.006);
    for (const u of this.list) {
      if (u.id === 'bomber') {
        const o = u.order || (u.state === 'run' ? { pts: u.runPts } : null);
        if (o && (u.state === 'out' || u.state === 'run')) {
          const [r, g, b] = hexRGB(u.spec.color);
          const pts = resample(o.pts, 8).map((p) => [p[0], p[1], r, g, b, 0.38, 1]);
          u.ribbon.set(w, pts, u.spec.dropR * 2);
        } else u.ribbon.clear();
        u.travelRibbon.clear();
        continue;
      }
      if (u.order && u.order.mode !== 'move' && (u.state === 'travel' || u.state === 'work')) {
        const [r, g, b] = hexRGB(u.order.mode === 'burn' ? '#ff3b1a' : u.spec.color);
        const pts = [];
        const startS = u.state === 'work' ? u.s : 0;
        const P = u.order.pts;
        let acc = 0;
        for (let i = 0; i < P.length; i++) {
          if (i) acc += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
          if (acc < startS) continue;
          const steep = u.order.steep && u.order.steep[i];
          const dash = Math.floor((acc - time * 6) / 10) % 2 === 0;
          pts.push([P[i][0], P[i][1], steep ? 1 : r, steep ? 0.15 : g, steep ? 0.1 : b, dash ? 0.95 : 0.55, 1]);
        }
        if (u.state === 'work') pts.unshift([u.x, u.z, r, g, b, 0.95, 1]);
        u.ribbon.set(w, pts, width);
      } else u.ribbon.clear();
      if ((u.state === 'travel' || u.state === 'retreat') && (u.order || u.retreatTo)) {
        const legs = u.state === 'retreat' ? [u.retreatTo] : u.route.slice(u.ri);
        const tr = resample([[u.x, u.z], ...legs], 10).map((p, i) => [p[0], p[1], 1, 1, 1, i % 2 ? 0.0 : 0.7, 0.45]);
        u.travelRibbon.set(w, tr, width);
      } else u.travelRibbon.clear();
    }
    // the line being drawn
    if (previewPlan && previewPlan.pts.length) {
      const pl = previewPlan, u = this.by[pl.kind];
      let [r, g, b] = hexRGB(pl.mode === 'burn' ? '#ff3b1a' : u.spec.color);
      if (!pl.ok) [r, g, b] = [1, 0.1, 0.1];
      if (pl.kind === 'bomber') {
        const pts = resample(pl.pts, 8).map((p) => [p[0], p[1], r, g, b, 0.5, 1]);
        this.preview.set(w, pts, u.spec.dropR * 2);
      } else {
        const pts = pl.pts.map((p, i) => [p[0], p[1], pl.steep[i] ? 1 : r, pl.steep[i] ? 0.12 : g, pl.steep[i] ? 0.08 : b, 0.95, 1.25]);
        this.preview.set(w, pts.length > 1 ? pts : [[pl.pts[0][0] - 3, pl.pts[0][1], r, g, b, 1, 1.25], [pl.pts[0][0] + 3, pl.pts[0][1], r, g, b, 1, 1.25]], width);
      }
    } else this.preview.clear();
  }
}
