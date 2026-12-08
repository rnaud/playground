// Burrow: what stands on the hill and what was left under it. Grass that knows where the ground has been dug,
// trees whose roots go on down into the earth, the land beyond the hill, the cellar's contents and the crystals.
import * as THREE from 'three/webgpu';
import {
  Fn, float, vec2, vec3, vec4, uniform, instanceIndex, positionGeometry, positionLocal, positionWorld, normalWorld, cameraPosition, attribute, varying, texture3D,
  normalize, dot, max, min, mix, pow, sin, cos, floor, fract, smoothstep, length, hash, abs, select, int, uint,
} from 'three/tsl';
import { U, FEAT, GEODE_COLORS, OX, OZ } from './env.js';
import { heightAt, landAt, sampleHeight, sampleVol, noiseTex } from './world.js';
import { shade } from './materials.js';

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const casts = (m) => { m.layers.enable(1); return m; };

// ------------------------------------------------------------------ grass
export function makeGrass(GN = 288, spacing = 0.29) {
  // a tuft: three blades, each a tapering strip of three quads' worth of triangles
  const pos = [], idx = [];
  for (let b = 0; b < 3; b++) {
    const base = pos.length / 3;
    for (let s = 0; s <= 3; s++) { const y = s / 3, w = 1 - y * 0.85; pos.push(-w, y, b, w, y, b); }
    for (let s = 0; s < 3; s++) { const a = base + s * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); geo.setIndex(idx);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
  const vY = varying(float(0), 'vGrassY'), vTint = varying(float(0), 'vGrassTint'), vN = varying(vec3(0, 1, 0), 'vGrassN');
  const half = GN * spacing / 2;
  m.positionNode = Fn(() => {
    const g = positionGeometry;
    const gi = int(instanceIndex), gx = float(gi.mod(int(GN))), gz = float(gi.div(int(GN)));
    const cc = floor(cameraPosition.xz.div(spacing));
    const cell = cc.add(vec2(gx, gz)).sub(GN / 2).toVar();
    const hid = uint(cell.x.add(4096)).mul(uint(8191)).add(uint(cell.y.add(4096)));
    const r1 = hash(hid), r2 = hash(hid.add(uint(77))), r3 = hash(hid.add(uint(191))), r4 = hash(hid.add(uint(733).mul(uint(g.z.add(1)))));
    const root = vec3(cell.x.add(r1).mul(spacing), 0, cell.y.add(r2).mul(spacing)).toVar();
    const hh = sampleHeight(root);
    root.y.assign(hh.r);
    const below = sampleVol(root.add(vec3(0, -0.5, 0))), at = sampleVol(root.add(vec3(0, 0.25, 0)));
    const alive = smoothstep(0.45, 0.6, below.r).mul(smoothstep(0.3, 0.1, at.a)).mul(smoothstep(0.62, 0.45, at.r)).mul(smoothstep(0.7, 0.25, hh.g.sub(hh.r)));
    const patch = texture3D(noiseTex, vec3(root.xz.mul(0.045), 0.3)).level(0);
    const d = length(root.xz.sub(cameraPosition.xz));
    const far = smoothstep(half, half * 0.72, d);
    const hgt = float(0.16).add(r3.mul(0.3)).add(patch.r.mul(0.42)).mul(alive).mul(far).mul(smoothstep(0.7, 2.2, length(root.sub(U.camPos)))).mul(smoothstep(0.22, 0.4, patch.g.add(r4.mul(0.2))));
    const ang = r4.mul(6.283).add(g.z.mul(2.1));
    const side = vec3(cos(ang), 0, sin(ang)), fwd = vec3(sin(ang).negate(), 0, cos(ang));
    const gust = texture3D(noiseTex, vec3(root.xz.mul(0.013).add(U.wind.mul(U.time.mul(0.06))), 0.7)).level(0).r;
    const sway = sin(U.time.mul(2.3).add(root.x.mul(0.6)).add(root.z.mul(0.4)).add(r1.mul(6))).mul(0.1).add(gust.sub(0.35).mul(0.75));
    const lean = fwd.mul(r3.sub(0.5).mul(0.5)).add(vec3(U.wind.x, 0, U.wind.y).mul(sway));
    // the creature presses the grass down around it
    const away = root.sub(U.playerPos); const pd = length(away);
    const press = smoothstep(1.1, 0.3, pd);
    const y = g.y;
    const p = root.add(side.mul(g.x.mul(0.026).mul(hgt.mul(1.6).add(0.4)))).add(vec3(0, y.mul(hgt).mul(press.mul(-0.7).add(1)), 0))
      .add(lean.mul(y.mul(y).mul(hgt))).add(normalize(away.add(vec3(1e-3, 0, 0))).mul(vec3(1, 0, 1)).mul(press.mul(y).mul(0.35)));
    vY.assign(y); vTint.assign(patch.b.add(r2.mul(0.3)));
    vN.assign(normalize(vec3(0, 1, 0).add(lean.mul(y)).add(side.mul(g.x.mul(0.3)))));
    return p;
  })();
  m.colorNode = Fn(() => {
    const base = mix(vec3(0.028, 0.07, 0.012), vec3(0.085, 0.16, 0.025), vTint);
    const tip = mix(vec3(0.2, 0.3, 0.05), vec3(0.36, 0.34, 0.1), smoothstep(0.75, 1.1, vTint));
    const alb = mix(base, tip, pow(vY, 1.5));
    const col = shade(positionWorld, normalize(vN), alb, { wrap: 0.45, soft: false, back: 0.25, ao: vY.mul(0.6).add(0.4) });
    return vec4(col, 1);
  })();
  const mesh = new THREE.Mesh(geo, m);
  mesh.count = GN * GN; mesh.frustumCulled = false;
  return mesh;
}

// ------------------------------------------------------------------ trees
function tube(out, pts, rad, sides = 7, v = 0) {
  const base = out.pos.length / 3; let n = new THREE.Vector3(1, 0, 0);
  const t = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < pts.length; i++) {
    t.copy(pts[Math.min(i + 1, pts.length - 1)]).sub(pts[Math.max(i - 1, 0)]).normalize();
    n.addScaledVector(t, -n.dot(t)); if (n.lengthSq() < 1e-6) n.set(0, 0, 1).addScaledVector(t, -t.z); n.normalize(); b.crossVectors(t, n);
    for (let s = 0; s < sides; s++) {
      const a = s / sides * Math.PI * 2, cx = Math.cos(a), sx = Math.sin(a);
      const dx = n.x * cx + b.x * sx, dy = n.y * cx + b.y * sx, dz = n.z * cx + b.z * sx;
      out.pos.push(pts[i].x + dx * rad[i], pts[i].y + dy * rad[i], pts[i].z + dz * rad[i]); out.nor.push(dx, dy, dz); out.col.push(v, i / (pts.length - 1), 0);
    }
  }
  for (let i = 0; i < pts.length - 1; i++) for (let s = 0; s < sides; s++) {
    const a = base + i * sides + s, c = base + i * sides + (s + 1) % sides;
    out.idx.push(a, c, a + sides, c, c + sides, a + sides);
  }
}
function limb(out, r, start, dir, len, r0, r1, wobble, segs, sides, v, gravity = 0) {
  const pts = [start.clone()], rad = [r0], d = dir.clone().normalize(), p = start.clone();
  for (let i = 1; i <= segs; i++) {
    d.x += (r() - 0.5) * wobble; d.y += (r() - 0.5) * wobble + gravity; d.z += (r() - 0.5) * wobble; d.normalize();
    p.addScaledVector(d, len / segs); pts.push(p.clone()); rad.push(r0 + (r1 - r0) * (i / segs));
  }
  tube(out, pts, rad, sides, v);
  return { end: p.clone(), dir: d.clone(), pts };
}
function buildTree(seed, big = 1) {
  const r = rng(seed), wood = { pos: [], nor: [], col: [], idx: [] }, leaf = { pos: [], nor: [], col: [], idx: [] };
  const H = (4.2 + r() * 2.6) * big, R0 = (0.26 + r() * 0.1) * big;
  const trunk = limb(wood, r, new THREE.Vector3(0, -0.4, 0), new THREE.Vector3((r() - 0.5) * 0.2, 1, (r() - 0.5) * 0.2), H + 0.4, R0 * 1.25, R0 * 0.45, 0.13, 7, 9, 0);
  const ico = new THREE.IcosahedronGeometry(1, 2), ip = ico.getAttribute('position');
  const blob = (c, s) => {
    const base = leaf.pos.length / 3, sq = new THREE.Vector3(s * (0.85 + r() * 0.4), s * (0.6 + r() * 0.3), s * (0.85 + r() * 0.4)), tint = r();
    const pa = r() * 9, pb = r() * 9;
    for (let i = 0; i < ip.count; i++) {
      const x = ip.getX(i), y = ip.getY(i), z = ip.getZ(i), k = 1 + 0.2 * Math.sin(x * 4.1 + pa) * Math.sin(y * 3.7 + pb) + 0.14 * Math.sin(z * 6.3 + pa * 2 + x * 2.2);
      leaf.pos.push(c.x + x * sq.x * k, c.y + y * sq.y * k, c.z + z * sq.z * k); leaf.nor.push(x, y * 0.8 + 0.25, z); leaf.col.push(tint, y * 0.5 + 0.5, s);
    }
    for (let i = 0; i < ip.count; i += 3) leaf.idx.push(base + i, base + i + 1, base + i + 2);
  };
  const nb = 4 + Math.floor(r() * 3);
  for (let i = 0; i < nb; i++) {
    const k = 0.45 + 0.5 * (i / (nb - 1)), at = trunk.pts[Math.min(trunk.pts.length - 1, Math.round(k * 7))], a = i * 2.4 + r();
    const br = limb(wood, r, at, new THREE.Vector3(Math.cos(a), 0.55 + r() * 0.5, Math.sin(a)), (1.6 + r() * 1.5) * big, R0 * 0.42 * (1.2 - k * 0.5), R0 * 0.1, 0.25, 4, 6, 0);
    blob(br.end, (1.15 + r() * 0.7) * big); blob(br.pts[2].clone().add(new THREE.Vector3((r() - 0.5), 0.5 + r() * 0.4, (r() - 0.5)).multiplyScalar(big)), (0.8 + r() * 0.6) * big);
  }
  blob(trunk.end.clone().add(new THREE.Vector3(0, 0.5 * big, 0)), (1.5 + r() * 0.6) * big);
  // roots: out a little, then down and away, forking once
  const nr = 5 + Math.floor(r() * 3);
  for (let i = 0; i < nr; i++) {
    const a = i / nr * 6.283 + r() * 0.7, depth = (3 + r() * 3.6) * big;
    const rt = limb(wood, r, new THREE.Vector3(Math.cos(a) * R0 * 0.6, 0.15, Math.sin(a) * R0 * 0.6), new THREE.Vector3(Math.cos(a), -0.35, Math.sin(a)), depth, R0 * 0.55, R0 * 0.07, 0.3, 7, 6, 1, -0.11);
    const mid = rt.pts[3];
    limb(wood, r, mid, new THREE.Vector3(Math.cos(a + 1.2), -0.8, Math.sin(a + 1.2)), depth * 0.55, R0 * 0.2, R0 * 0.04, 0.4, 5, 5, 1, -0.05);
    if (r() > 0.4) limb(wood, r, rt.pts[5], new THREE.Vector3(Math.cos(a - 1), -0.6, Math.sin(a - 1)), depth * 0.4, R0 * 0.12, R0 * 0.03, 0.4, 4, 5, 1, -0.05);
  }
  const toGeo = (o) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3)); g.setIndex(o.idx); return g; };
  return { wood: toGeo(wood), leaf: toGeo(leaf) };
}

export function makeTrees(spawn) {
  const group = new THREE.Group(), r = rng(4242), list = [];
  const woodM = new THREE.MeshBasicNodeMaterial({ fog: false });
  woodM.colorNode = Fn(() => {
    const c = attribute('color', 'vec3');
    const n = texture3D(noiseTex, positionWorld.mul(vec3(1.9, 0.35, 1.9))).level(0);
    const bark = mix(vec3(0.085, 0.058, 0.04), vec3(0.16, 0.12, 0.085), n.r).mul(n.g.mul(0.6).add(0.7));
    const root = mix(vec3(0.2, 0.14, 0.085), vec3(0.3, 0.23, 0.15), n.b);
    return vec4(shade(positionWorld, normalize(normalWorld), mix(bark, root, c.x), { wrap: 0.15 }), 1);
  })();
  const leafM = new THREE.MeshBasicNodeMaterial({ fog: false });
  const sway = (p) => { const c = attribute('color', 'vec3'); const ph = U.time.mul(1.6).add(p.x.mul(0.35)).add(p.z.mul(0.27)); return vec3(sin(ph).mul(U.wind.x), sin(ph.mul(1.7)).mul(0.25), sin(ph.mul(1.13)).mul(U.wind.y)).mul(0.09).mul(c.z.min(1.5)); };
  leafM.positionNode = Fn(() => positionLocal.add(sway(positionLocal)))();
  leafM.colorNode = Fn(() => {
    const c = attribute('color', 'vec3');
    const n = texture3D(noiseTex, positionWorld.mul(0.9)).level(0);
    const alb = mix(vec3(0.035, 0.085, 0.018), vec3(0.11, 0.17, 0.03), c.x.mul(0.6).add(n.r.mul(0.5))).mul(c.y.mul(0.75).add(0.4)).mul(n.g.mul(0.6).add(0.7));
    const N = normalize(normalWorld.add(n.rgb.sub(0.5).mul(0.9)));
    return vec4(shade(positionWorld, N, alb, { wrap: 0.4, back: 0.3, ao: c.y.mul(0.6).add(0.4) }), 1);
  })();
  const variants = [buildTree(11), buildTree(23), buildTree(37), buildTree(51), buildTree(77, 1.75)];
  const place = variants.map(() => []);
  const ok = (x, z) => {
    const h = heightAt(x, z);
    if (landAt(x, z) - h > 0.4) return false;
    if (Math.hypot(heightAt(x + 1.5, z) - heightAt(x - 1.5, z), heightAt(x, z + 1.5) - heightAt(x, z - 1.5)) / 3 > 0.33) return false;
    if (Math.hypot(x - spawn.x, z - spawn.z) < 9) return false;
    if (Math.hypot(x - FEAT.hollow.x, z - FEAT.hollow.z) < 9) return false;
    if (Math.hypot(x - FEAT.cellar.x, z - FEAT.cellar.z) < 12) return false;
    for (const t of list) if (Math.hypot(x - t.x, z - t.z) < 6.5) return false;
    return true;
  };
  // the old one stands over the cellar; its roots come through the roof
  const big = { x: FEAT.cellar.x + 1.2, z: FEAT.cellar.z - 0.6, v: 4, s: 1, a: 0.7 }; list.push(big); place[4].push(big);
  for (let tries = 0; tries < 2600 && list.length < 118; tries++) {
    // copses rather than an even scatter
    const x = r() * 368 - 184, z = r() * 368 - 184;
    if (Math.sin(x * 0.031 + 1.3) * Math.cos(z * 0.027 - 0.4) + Math.sin((x + z) * 0.017) < -0.15 && r() < 0.85) continue;
    if (!ok(x, z)) continue;
    const t = { x, z, v: Math.floor(r() * 4), s: 0.8 + r() * 0.55, a: r() * 6.283 }; list.push(t); place[t.v].push(t);
  }
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  variants.forEach((v, i) => {
    const n = place[i].length; if (!n) return;
    const w = casts(new THREE.InstancedMesh(v.wood, woodM, n)), l = casts(new THREE.InstancedMesh(v.leaf, leafM, n));
    place[i].forEach((t, k) => { e.set((Math.sin(t.a * 7) * 0.05), t.a, Math.cos(t.a * 5) * 0.05); q.setFromEuler(e); M.compose(new THREE.Vector3(t.x, heightAt(t.x, t.z) - 0.1, t.z), q, new THREE.Vector3(t.s, t.s, t.s)); w.setMatrixAt(k, M); l.setMatrixAt(k, M); });
    w.frustumCulled = l.frustumCulled = false;
    group.add(w, l);
  });
  group.userData.list = list;
  return group;
}

// ------------------------------------------------------------------ the land beyond the hill
export function makeSurround() {
  const group = new THREE.Group();
  const plain = new THREE.Mesh(new THREE.RingGeometry(150, 2600, 96, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicNodeMaterial({ fog: false }));
  plain.material.colorNode = Fn(() => {
    const n = texture3D(noiseTex, vec3(positionWorld.xz.mul(0.011), 0.2)).level(0), n2 = texture3D(noiseTex, vec3(positionWorld.xz.mul(0.19), 0.6)).level(0);
    const alb = mix(vec3(0.05, 0.11, 0.022), vec3(0.11, 0.17, 0.03), n2.b).mul(n.r.mul(0.5).add(0.75));
    return vec4(shade(positionWorld, vec3(0, 1, 0), alb, { soft: true }), 1);
  })();
  plain.position.y = -0.14; plain.frustumCulled = false; group.add(plain);
  // two rows of far hills
  const r = rng(77);
  for (const [rad, hgt, tone] of [[700, 95, 0.75], [1150, 190, 1.0], [1700, 300, 1.3]]) {
    const seg = 160, pos = [], nor = [], idx = [], ph = [r() * 9, r() * 9, r() * 9];
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * Math.PI * 2, h = hgt * (0.45 + 0.3 * Math.sin(a * 3 + ph[0]) + 0.2 * Math.sin(a * 7 + ph[1]) + 0.09 * Math.sin(a * 17 + ph[2]) + 0.05 * Math.sin(a * 41));
      const c = Math.cos(a), s = Math.sin(a);
      pos.push(c * rad * 0.82, -2, s * rad * 0.82, c * rad, Math.max(6, h), s * rad, c * rad * 1.2, -2, s * rad * 1.2);
      nor.push(-c * 0.6, 0.8, -s * 0.6, 0, 1, 0, c * 0.6, 0.8, s * 0.6);
      if (i < seg) { const b = i * 3; idx.push(b, b + 1, b + 3, b + 1, b + 4, b + 3, b + 1, b + 2, b + 4, b + 2, b + 5, b + 4); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
    const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    m.colorNode = Fn(() => {
      const n = texture3D(noiseTex, positionWorld.mul(0.004)).level(0);
      const alb = mix(vec3(0.03, 0.07, 0.025), vec3(0.08, 0.12, 0.035), n.r).mul(tone);
      const N = normalize(normalWorld.add(n.rgb.sub(0.5)));
      return vec4(alb.mul(U.sunColor.mul(dot(N, U.sunDir).max(0)).add(U.ambient)), 1);
    })();
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; group.add(mesh);
  }
  return group;
}

// ------------------------------------------------------------------ props
function prop(geo, color, o = {}) {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false });
  const c = new THREE.Color(color);
  m.colorNode = Fn(() => {
    const n = texture3D(noiseTex, positionWorld.mul(vec3(2.2, 0.5, 2.2))).level(0);
    const alb = vec3(c.r, c.g, c.b).mul(o.plain ? float(1) : n.r.mul(0.7).add(0.65));
    const col = shade(positionWorld, normalize(normalWorld), alb, { spec: o.spec ? float(o.spec) : null, gloss: float(o.gloss || 40) }).toVar();
    if (o.emissive) col.addAssign(vec3(o.emissive[0], o.emissive[1], o.emissive[2]).mul(sin(U.time.mul(o.flicker || 0).add(o.phase || 0)).mul(o.flicker ? 0.18 : 0).add(1)));
    return vec4(col, 1);
  })();
  return casts(new THREE.Mesh(geo, m));
}

export function makeCellar() {
  const g = new THREE.Group(), c = FEAT.cellar, h = FEAT.cellarH, wood = 0x4a3524, dark = 0x2e2118;
  const box = (w, hh, d, x, y, z, col = wood, o) => { const m = prop(new THREE.BoxGeometry(w, hh, d), col, o); m.position.set(c.x + x, c.y + y, c.z + z); g.add(m); return m; };
  const cyl = (r0, r1, hh, x, y, z, col, o) => { const m = prop(new THREE.CylinderGeometry(r0, r1, hh, 14), col, o); m.position.set(c.x + x, c.y + y, c.z + z); g.add(m); return m; };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.22, h.y * 2, 0.22, sx * (h.x - 0.25), 0, sz * (h.z - 0.25));
  for (const z of [-1.4, 0, 1.4]) box(h.x * 2, 0.2, 0.2, 0, h.y - 0.12, z, dark);
  for (const x of [-1.8, 0, 1.8]) box(0.16, 0.14, h.z * 2, x, h.y - 0.28, 0, dark);
  // floor boards, a shelf with jars, barrels, crates, a ladder to a hatch that is not there any more
  box(h.x * 2 - 0.3, 0.06, h.z * 2 - 0.3, 0, -h.y + 0.03, 0, 0x3a2a1c);
  for (const y of [-0.45, 0.2]) box(3.2, 0.06, 0.42, -0.6, y, -h.z + 0.32);
  for (const x of [-2.1, -0.6, 0.9]) box(0.08, 1.6, 0.4, x, -0.5, -h.z + 0.32, dark);
  const jarCols = [[1.0, 0.55, 0.15], [0.6, 1.0, 0.3], [1.0, 0.75, 0.25]];
  for (let i = 0; i < 9; i++) {
    const glow = i % 3 === 1, x = -2.0 + i * 0.36, y = i % 2 ? 0.37 : -0.28;
    cyl(0.085, 0.085, 0.24, x, y, -h.z + 0.32, glow ? 0x554422 : 0x6f7a6a, glow ? { emissive: jarCols[i % 3].map((v) => v * 2.6), flicker: 3 + i, phase: i, plain: true } : { spec: 0.8, gloss: 90, plain: true });
    cyl(0.07, 0.07, 0.03, x, y + 0.135, -h.z + 0.32, 0x5a4a30, { plain: true });
  }
  for (const [x, z, s] of [[1.9, 1.2, 1], [1.2, 1.55, 0.85], [2.2, 0.3, 0.9]]) {
    const b = cyl(0.3 * s, 0.3 * s, 0.85 * s, x, -h.y + 0.43 * s, z, 0x5a3d24); b.scale.set(1, 1, 1);
    for (const yy of [-0.25, 0.25]) { const hoop = prop(new THREE.TorusGeometry(0.31 * s, 0.018, 6, 18), 0x30302e, { spec: 0.6, plain: true }); hoop.rotation.x = Math.PI / 2; hoop.position.set(c.x + x, c.y - h.y + (0.43 + yy) * s, c.z + z); g.add(hoop); }
  }
  box(0.7, 0.55, 0.7, -2.1, -h.y + 0.28, 1.3, 0x54402a); box(0.55, 0.45, 0.55, -2.0, -h.y + 0.78, 1.25, 0x4a3826).rotation.y = 0.4; box(0.6, 0.5, 0.6, -1.25, -h.y + 0.25, 1.5, 0x5a452c).rotation.y = -0.2;
  const lad = new THREE.Group(); lad.position.set(c.x + 0.4, c.y - 0.1, c.z + h.z - 0.35); lad.rotation.x = 0.22; g.add(lad);
  for (const sx of [-0.25, 0.25]) { const rail = prop(new THREE.BoxGeometry(0.07, h.y * 2 + 0.2, 0.05), wood); rail.position.x = sx; lad.add(rail); }
  for (let i = 0; i < 6; i++) { const rung = prop(new THREE.BoxGeometry(0.5, 0.045, 0.045), wood); rung.position.y = -h.y + 0.3 + i * 0.42; lad.add(rung); }
  // a lantern left burning low
  const lan = cyl(0.09, 0.11, 0.26, -1.6, 0.4 - 0.0, 0.9, 0xffc070, { emissive: [5, 2.6, 0.9], flicker: 7, plain: true });
  cyl(0.12, 0.12, 0.03, -1.6, 0.55, 0.9, 0x2a2622, { plain: true }); cyl(0.012, 0.012, h.y - 0.6, -1.6, 0.55 + (h.y - 0.6) / 2, 0.9, 0x2a2622, { plain: true });
  lan.layers.disable(1);
  return g;
}

export function makeCrystals() {
  const r = rng(909), per = 64, n = per * 5;
  const geo = new THREE.CylinderGeometry(0.22, 1, 1, 6, 1); geo.translate(0, 0.5, 0);
  const cols = new Float32Array(n * 3);
  const m = new THREE.MeshBasicNodeMaterial({ fog: false });
  m.colorNode = Fn(() => {
    const c = attribute('icol', 'vec3'), N = normalize(normalWorld), Vv = normalize(cameraPosition.sub(positionWorld));
    const fres = pow(float(1).sub(dot(N, Vv).abs()), 2.5);
    const facet = dot(N, normalize(vec3(0.3, 0.8, 0.5))).mul(0.5).add(0.5);
    const lit = shade(positionWorld, N, c.mul(0.25), { spec: float(1.4), gloss: float(120) });
    return vec4(lit.add(c.mul(facet.mul(0.5).add(0.12).add(fres.mul(0.9)))), 1);
  })();
  const mesh = casts(new THREE.InstancedMesh(geo, m, n));
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), p = new THREE.Vector3(), s = new THREE.Vector3();
  let k = 0;
  FEAT.geodes.forEach((g, gi) => {
    for (let i = 0; i < per; i++, k++) {
      d.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1); if (d.lengthSq() < 0.01) d.set(0, 1, 0); d.normalize();
      p.set(g.x, g.y, g.z).addScaledVector(d, g.w + 0.25);
      const len = 0.45 + r() * r() * 1.35, w = 0.09 + r() * 0.13;
      const tilt = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.7);
      q.setFromUnitVectors(up, d.clone().negate().add(tilt).normalize());
      M.compose(p, q, s.set(w, len, w)); mesh.setMatrixAt(k, M);
      const c = GEODE_COLORS[gi], v = 0.6 + r() * 0.8; cols[k * 3] = c.r * v; cols[k * 3 + 1] = c.g * v; cols[k * 3 + 2] = c.b * v;
    }
  });
  geo.setAttribute('icol', new THREE.InstancedBufferAttribute(cols, 3));
  mesh.frustumCulled = false;
  return mesh;
}
