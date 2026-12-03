// Murmuration: the evening the flock flies in. A procedural dusk sky, a marsh in silhouette with a
// still channel that mirrors the sky, reeds, far treelines, a line of pylons and a small jetty for scale.

import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec2, vec3, float, sin, cos, max, min, mix, exp, pow, abs, floor, fract, dot, normalize, length, reflect, smoothstep, saturate,
  positionLocal, positionWorld, positionGeometry, cameraPosition, instancedArray, instanceIndex, Discard, mx_fractal_noise_float, mx_noise_float,
} from 'three/tsl';

// ---- the evening, as four moments to blend between ------------------------------------------------
const KEYS = [
  { t: 0.00, elev: 5.5, zenith: '#5d83ad', horizon: '#f3c68f', glow: '#ffd27e', anti: '#c8a7bb', sun: '#fff1c4', cloudLit: '#ffdcaa', cloudDark: '#8d8298', haze: '#e9c9a0', land: '#19150f', stars: 0, glowAmt: 0.85 },
  { t: 0.34, elev: 0.6, zenith: '#405f90', horizon: '#f2a474', glow: '#ff8c4c', anti: '#b88fb2', sun: '#ffb26e', cloudLit: '#ff9c78', cloudDark: '#6b5b7e', haze: '#e3a685', land: '#14100e', stars: 0, glowAmt: 0.95 },
  { t: 0.64, elev: -4.5, zenith: '#27406f', horizon: '#dc8d7c', glow: '#f2745c', anti: '#6f709e', sun: '#ff8a5a', cloudLit: '#e27c82', cloudDark: '#3d3b5e', haze: '#c08c8c', land: '#100d10', stars: 0.25, glowAmt: 0.9 },
  { t: 1.00, elev: -11, zenith: '#0c1731', horizon: '#3c537c', glow: '#7d6c8f', anti: '#1c2b4e', sun: '#7d6c8f', cloudLit: '#4b5782', cloudDark: '#141d36', haze: '#34486e', land: '#070910', stars: 1, glowAmt: 0.7 },
];
const COLS = ['zenith', 'horizon', 'glow', 'anti', 'sun', 'cloudLit', 'cloudDark', 'haze', 'land'];
for (const k of KEYS) for (const c of COLS) k[c] = new THREE.Color(k[c]);
const SUN_AZ = Math.atan2(-0.22, -1);                         // the sun sets a little left of -z

// ---- where the water is (same function on the CPU for placing things, and in the shaders) ---------
const POOLS = [[-190, 150, 125, 70], [235, -270, 150, 90], [-90, -760, 420, 170], [330, 420, 90, 55]];
export function waterSD(x, z) {
  let d = Math.abs(x - (60 * Math.sin(z * 0.0031 + 0.4) + 28 * Math.sin(z * 0.0083 + 1.7))) - (20 + 9 * Math.sin(z * 0.0057));
  for (const [cx, cz, rx, rz] of POOLS) d = Math.min(d, (Math.hypot((x - cx) / rx, (z - cz) / rz) - 1) * Math.min(rx, rz));
  return d;
}
const waterSDNode = (xz) => {
  const x = xz.x, z = xz.y;
  let d = abs(x.sub(sin(z.mul(0.0031).add(0.4)).mul(60).add(sin(z.mul(0.0083).add(1.7)).mul(28)))).sub(sin(z.mul(0.0057)).mul(9).add(20));
  for (const [cx, cz, rx, rz] of POOLS) d = min(d, length(vec2(x.sub(cx).div(rx), z.sub(cz).div(rz))).sub(1).mul(Math.min(rx, rz)));
  return d.add(mx_noise_float(vec3(x.mul(0.06), z.mul(0.06), 0.5)).mul(1.6)).add(mx_noise_float(vec3(x.mul(0.011), z.mul(0.011), 3.5)).mul(20));
};

export function createWorld(scene) {
  const u = { time: uniform(0), sunDir: uniform(new THREE.Vector3(0, 0.1, -1)), stars: uniform(0), glowAmt: uniform(0.9), cloudAmt: uniform(0.8) };
  for (const c of COLS) u[c] = uniform(new THREE.Color());

  // ---- sky colour along a direction; shared by the dome and the water's reflection -----------------
  const skyColor = (dir, full) => {
    const h = dir.y, hh = max(h, 0);
    const flat = normalize(vec2(dir.x, dir.z).add(vec2(1e-5, 0))), sunFlat = normalize(vec2(u.sunDir.x, u.sunDir.z));
    const facing = saturate(dot(flat, sunFlat).mul(0.5).add(0.5));
    let col = mix(u.horizon, u.zenith, pow(hh, 0.46));
    col = mix(col, u.anti, exp(hh.mul(-7)).mul(pow(facing.oneMinus(), 2.5)).mul(0.55));          // the cool band opposite the sun
    col = mix(col, u.glow, exp(hh.mul(-5.5)).mul(pow(facing, 2.2)).mul(u.glowAmt));               // the warm one under it
    const cs = dot(dir, u.sunDir);
    const halo = pow(saturate(cs), 700).mul(0.75).add(pow(saturate(cs), 40).mul(0.22));
    col = col.add(u.sun.mul(halo.add(smoothstep(0.99990, 0.99996, cs).mul(1.6))));

    // thin streaks of high cloud, lit from below on the sun's side
    const cp = vec2(dir.x, dir.z).div(hh.add(0.11));
    const n = mx_fractal_noise_float(vec3(cp.x.mul(0.3).add(u.time.mul(0.004)), cp.y.mul(1.25), u.time.mul(0.003)), 4, 2.1, 0.52);
    const n2 = mx_fractal_noise_float(vec3(cp.x.mul(0.9), cp.y.mul(3.4).add(7), 3.3), 3, 2.0, 0.5);
    const cloud = smoothstep(0.02, 0.6, n.add(n2.mul(0.35))).mul(smoothstep(0.0, 0.07, h)).mul(smoothstep(0.85, 0.2, h)).mul(u.cloudAmt);
    const cloudCol = mix(u.cloudDark, u.cloudLit, saturate(pow(facing, 1.6).mul(exp(hh.mul(-2.2))).mul(1.25)));
    col = mix(col, cloudCol, cloud.mul(0.78));

    if (full) {   // first stars
      const q = dir.mul(170), cell = floor(q);
      const rnd = fract(sin(dot(cell, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
      const dot_ = smoothstep(0.32, 0.04, length(fract(q).sub(0.5)));
      const tw = sin(u.time.mul(2.2).add(rnd.mul(90))).mul(0.3).add(0.7);
      col = col.add(vec3(0.85, 0.9, 1).mul(smoothstep(0.972, 1, rnd).mul(dot_).mul(tw).mul(u.stars).mul(smoothstep(0.06, 0.45, h)).mul(cloud.oneMinus())));
    }
    return mix(col, u.horizon.mul(0.86), smoothstep(0, -0.06, h));
  };

  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false }));
  sky.material.colorNode = Fn(() => skyColor(normalize(positionLocal), true))();
  sky.scale.setScalar(6000); sky.frustumCulled = false; sky.renderOrder = -100;
  scene.add(sky);

  const hazeBy = (col, k = 1, d = 2400) => mix(col, u.haze, exp(length(positionWorld.sub(cameraPosition)).div(d).negate()).oneMinus().mul(k));

  // ---- water: nothing but the sky, upside down, with a breath of ripple -----------------------------
  const flatGeo = new THREE.CircleGeometry(7000, 64).rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(flatGeo, new THREE.MeshBasicNodeMaterial({ depthWrite: false, fog: false }));
  water.material.colorNode = Fn(() => {
    const view = normalize(positionWorld.sub(cameraPosition));
    const xz = vec2(positionWorld.x, positionWorld.z), t = u.time;
    const rip = vec2(mx_noise_float(vec3(xz.x.mul(0.5), xz.y.mul(0.16), t.mul(0.5))), mx_noise_float(vec3(xz.x.mul(0.21).add(9), xz.y.mul(0.07), t.mul(0.4).add(4))));
    const nrm = normalize(vec3(rip.x.mul(0.035), 1, rip.y.mul(0.05)));
    const r = reflect(view, nrm).toVar();
    r.y.assign(abs(r.y));
    const fres = pow(saturate(view.y.negate()).oneMinus(), 4).mul(0.55).add(0.45);
    return mix(u.land.mul(1.6), skyColor(r, false), fres).mul(0.97);
  })();
  water.position.y = -0.06; water.renderOrder = -90; water.frustumCulled = false;
  scene.add(water);

  // ---- land: one dark plane with the water cut out of it ---------------------------------------------
  const land = new THREE.Mesh(flatGeo, new THREE.MeshBasicNodeMaterial({ fog: false }));
  land.material.colorNode = Fn(() => {
    const xz = vec2(positionWorld.x, positionWorld.z);
    const sd = waterSDNode(xz);
    Discard(sd.lessThan(0));
    const tone = mx_noise_float(vec3(xz.mul(0.012), 2)).mul(0.25).add(1).add(smoothstep(6, 0, sd).mul(-0.35));
    return hazeBy(mix(u.land, u.haze, 0.035).mul(tone), 0.7, 4800);
  })();
  land.renderOrder = -60; land.frustumCulled = false;
  scene.add(land);

  // things that stand on the marsh, and their mirror images under the water plane
  const sil = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
  sil.colorNode = Fn(() => hazeBy(u.land.mul(0.85)))();
  const standing = new THREE.Group(), mirrored = new THREE.Group();
  mirrored.scale.y = -1;
  scene.add(standing, mirrored);
  const stand = (obj, reflectIt = true) => {
    standing.add(obj);
    if (reflectIt) { const m = obj.clone(); if (obj.count !== undefined) m.count = obj.count; m.renderOrder = -80; mirrored.add(m); }
  };

  // ---- reeds: one tile of clumps that wraps around the camera, so there are always reeds underfoot -----
  {
    const R = 90000, L = 380, data = new Float32Array(R * 4);
    let rs = 12345; const rnd = () => ((rs = (rs * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < R; i++) data.set([rnd() * L, rnd() * L, 1.5 + rnd() * 1.7, rnd()], i * 4);
    const reedData = instancedArray(data, 'vec4');
    const blades = [];
    for (let b = 0; b < 4; b++) {
      const a = b * 1.9 + 0.4, r = 0.1 + 0.05 * b, x = Math.cos(a) * r, z = Math.sin(a) * r, w = 0.045, lean = 0.1 + 0.07 * b, h = 1.08 - b * 0.12;
      blades.push(x - w, 0, z, x + w, 0, z, x + Math.cos(a) * lean, h, z + Math.sin(a) * lean);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(blades), 3));
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
    mat.positionNode = Fn(() => {
      const d = reedData.element(instanceIndex), l = positionGeometry, a = d.w.mul(6.283), c = cos(a), s = sin(a);
      const cam = vec2(cameraPosition.x, cameraPosition.z);
      const q = vec2(d.x, d.y).sub(cam).add(L / 2).toVar();
      const rel = q.sub(floor(q.div(L)).mul(L)).sub(L / 2).toVar();
      const at = cam.add(rel).toVar();
      const sd = waterSDNode(at);
      const patch = mx_noise_float(vec3(at.mul(0.02), 7)).mul(0.5).add(0.75);
      const h = d.z.mul(smoothstep(L / 2, L * 0.3, length(rel))).mul(smoothstep(0.8, 4, sd)).mul(patch).mul(smoothstep(60, 8, sd).mul(0.45).add(1));
      const sway = sin(u.time.mul(1.1).add(at.x.mul(0.045)).add(at.y.mul(0.03)).add(d.w.mul(3))).mul(0.14).add(sin(u.time.mul(2.7).add(d.w.mul(40))).mul(0.035)).mul(l.y.mul(l.y)).mul(h);
      return vec3(at.x.add(l.x.mul(c).sub(l.z.mul(s)).mul(h)).add(sway), l.y.mul(h), at.y.add(l.x.mul(s).add(l.z.mul(c)).mul(h)).add(sway.mul(0.4)));
    })();
    mat.colorNode = Fn(() => hazeBy(mix(u.land, u.haze, 0.012), 0.8, 4000))();
    const reeds = new THREE.Mesh(g, mat);
    reeds.count = R; reeds.frustumCulled = false;
    stand(reeds);
  }

  // ---- far treelines and hills: ragged strips around the horizon ------------------------------------
  const noise1 = (seed) => { const v = Array.from({ length: 512 }, (_, i) => { const s = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return s - Math.floor(s); }); return (x) => { const i = Math.floor(x), f = x - i, w = f * f * (3 - 2 * f); return v[i & 511] * (1 - w) + v[(i + 1) & 511] * w; }; };
  const ridge = (radius, base, amp, freq, hazeK, seed, trees) => {
    const n = 1400, pts = new Float32Array((n + 1) * 6), idx = [], nz = noise1(seed), nz2 = noise1(seed + 9);
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, x = Math.cos(a) * radius, z = Math.sin(a) * radius, k = (i % n) / n * 512;
      let h = base + amp * (nz(k * freq / 8) * 0.65 + nz2(k * freq / 2.3) * 0.35);
      if (trees) h += amp * 0.5 * Math.pow(nz(k * freq * 1.7), 2) + amp * 0.18 * nz2(k * freq * 6);
      pts.set([x, -6, z, x, h, z], i * 6);
      if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pts, 3)); g.setIndex(idx);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
    m.colorNode = mix(u.land.mul(0.9), u.haze, hazeK);
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false;
    stand(mesh);
  };
  ridge(4600, 70, 190, 0.1, 0.78, 3, false);
  ridge(2900, 26, 60, 0.35, 0.56, 5, true);
  ridge(1750, 12, 30, 1.1, 0.3, 8, true);

  // ---- a line of pylons, for scale --------------------------------------------------------------------
  {
    const seg = [], A = new THREE.Vector3(-2900, 0, -1950), B = new THREE.Vector3(2900, 0, -2350), count = 12, H = 64;
    const along = B.clone().sub(A).normalize(), across = new THREE.Vector3(-along.z, 0, along.x);
    const arms = [[40, 13], [50, 10.5], [59, 7]], tops = [];
    for (let i = 0; i < count; i++) {
      const o = A.clone().lerp(B, i / (count - 1));
      const P = (s, y) => o.clone().addScaledVector(across, s).setY(y);
      const L = (a, b) => seg.push(a.x, a.y, a.z, b.x, b.y, b.z);
      const half = (y) => 7 * (1 - y / H) ** 1.6 + 1.1;
      for (const s of [-1, 1]) L(P(s * half(0), 0), P(s * half(H * 0.6), H * 0.6)), L(P(s * half(H * 0.6), H * 0.6), P(0, H));
      for (let k = 0; k < 5; k++) { const y0 = k * H * 0.12, y1 = (k + 1) * H * 0.12; L(P(-half(y0), y0), P(half(y1), y1)); L(P(half(y0), y0), P(-half(y1), y1)); L(P(-half(y1), y1), P(half(y1), y1)); }
      const t = [];
      for (const [y, w] of arms) { L(P(-w, y), P(w, y)); L(P(-w, y), P(0, y + 3)); L(P(w, y), P(0, y + 3)); t.push(P(-w, y - 1.2), P(w, y - 1.2)); }
      tops.push(t);
    }
    for (let i = 0; i < count - 1; i++) for (let k = 0; k < 6; k++) {
      const a = tops[i][k], b = tops[i + 1][k];
      let prev = a;
      for (let s = 1; s <= 14; s++) { const f = s / 14, q = a.clone().lerp(b, f); q.y -= 13 * 4 * f * (1 - f); seg.push(prev.x, prev.y, prev.z, q.x, q.y, q.z); prev = q; }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(seg), 3));
    const m = new THREE.LineBasicNodeMaterial({ fog: false }); m.colorNode = mix(u.land, u.haze, 0.34);
    const lines = new THREE.LineSegments(g, m); lines.frustumCulled = false;
    stand(lines);
  }

  // ---- the jetty and a few posts in the channel -----------------------------------------------------
  {
    const boxes = [], add = (x, y, z, sx, sy, sz, ry = 0) => { const b = new THREE.BoxGeometry(sx, sy, sz); b.rotateY(ry); b.translate(x, y, z); boxes.push(b); };
    const z0 = 560, x0 = 98, x1 = 48;
    for (let x = x0; x >= x1; x -= 0.5) add(x, 1.15, z0 + Math.sin(x) * 0.03, 0.44, 0.09, 2.3 + Math.sin(x * 3.1) * 0.08);
    for (let x = x0; x >= x1; x -= 4.2) for (const s of [-1, 1]) add(x, 0.2, z0 + s * 1.05, 0.2, 2.6 + (s > 0 && Math.round(x) % 3 === 0 ? 0.9 : 0), 0.2);
    for (const s of [-1, 1]) add((x0 + x1) / 2, 0.95, z0 + s * 1.05, x0 - x1, 0.16, 0.1);
    for (const [x, z, h] of [[44, 548, 2.6], [41, 571, 1.9], [47, 590, 2.2], [66, 498, 1.6], [58, 466, 2.4]]) add(x, h / 2 - 0.4, z, 0.24, h, 0.24, 0.3);
    add(52.5, 0.5, 564.4, 3.6, 0.5, 1.3, 0.25);                                                     // a moored punt
    const pos = [], idx = []; let base = 0;
    for (const b of boxes) { const p = b.getAttribute('position'); for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getY(i), p.getZ(i)); for (const i of b.index.array) idx.push(i + base); base += p.count; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx);
    const jetty = new THREE.Mesh(g, sil); jetty.frustumCulled = false;
    stand(jetty);
  }

  const sunDir = new THREE.Vector3(), tmp = new THREE.Color();
  function setEvening(t) {
    t = Math.min(1, Math.max(0, t));
    let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1].t) i++;
    const a = KEYS[i], b = KEYS[i + 1], f = Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
    for (const c of COLS) u[c].value.copy(tmp.copy(a[c]).lerp(b[c], f));
    u.stars.value = a.stars + (b.stars - a.stars) * f; u.glowAmt.value = a.glowAmt + (b.glowAmt - a.glowAmt) * f;
    const el = THREE.MathUtils.degToRad(a.elev + (b.elev - a.elev) * f);
    sunDir.set(Math.sin(SUN_AZ) * Math.cos(el), Math.sin(el), Math.cos(SUN_AZ) * Math.cos(el));
    u.sunDir.value.copy(sunDir);
  }
  setEvening(0);

  return { u, sky, setEvening, update(camera, time) { u.time.value = time; sky.position.copy(camera.position); } };
}
