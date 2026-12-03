// Toon models: karts, chibi animal riders, and the Meadowloop scenery.
import * as THREE from 'three';
import { HALF, CURB, WALL, hills } from './track.js';

const ramp3 = (() => {
  const d = new Uint8Array([90, 170, 255]);
  const t = new THREE.DataTexture(d, 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
})();
const matCache = new Map();
export function toon(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshToonMaterial({ color, gradientMap: ramp3, ...opts }));
  return matCache.get(key);
}
const INK = new THREE.MeshBasicMaterial({ color: 0x2a1b30, side: THREE.BackSide });
function outlined(geo, mat, thick = 0.045) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  const o = new THREE.Mesh(geo, INK);
  geo.computeBoundingSphere();
  const r = geo.boundingSphere.radius || 1;
  o.scale.setScalar(1 + thick / r);
  m.add(o);
  return m;
}
const sphere = (r, ws = 18, hs = 14) => new THREE.SphereGeometry(r, ws, hs);
function roundedBox(w, h, d, r = 0.12) {
  const g = new THREE.BoxGeometry(w, h, d, 6, 4, 6);
  const p = g.attributes.position, v = new THREE.Vector3();
  const hw = w / 2 - r, hh = h / 2 - r, hd = d / 2 - r;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const c = new THREE.Vector3(Math.max(-hw, Math.min(hw, v.x)), Math.max(-hh, Math.min(hh, v.y)), Math.max(-hd, Math.min(hd, v.z)));
    const n = v.clone().sub(c);
    if (n.lengthSq() > 0) n.setLength(r);
    p.setXYZ(i, c.x + n.x, c.y + n.y, c.z + n.z);
  }
  g.computeVertexNormals();
  return g;
}

// ---------- riders ----------
export const SPECIES = {
  bunny:    { fur: 0xfff2f4, belly: 0xffd3dc, ears: 'long', inner: 0xff9fb8 },
  mouse:    { fur: 0xb8b2c8, belly: 0xf3e6ef, ears: 'big', inner: 0xffb0c8 },
  fox:      { fur: 0xff7a2e, belly: 0xfff0dc, ears: 'pointy', inner: 0x3a2030, tip: 0x3a2030 },
  cat:      { fur: 0x4a4458, belly: 0xffffff, ears: 'pointy', inner: 0xff9fb8 },
  bear:     { fur: 0x9a5a34, belly: 0xe6b88a, ears: 'round', inner: 0x6a3a20 },
  pig:      { fur: 0xffa8bc, belly: 0xffc8d4, ears: 'flop', inner: 0xff8aa4, snout: 0xff8aa4 },
  frog:     { fur: 0x6fd84a, belly: 0xf4ffb8, ears: 'frog' },
  duck:     { fur: 0xffe25a, belly: 0xfff6c0, ears: 'none', beak: 0xff8a1c },
  panda:    { fur: 0xffffff, belly: 0xffffff, ears: 'round', inner: 0x2a2430, patches: 0x2a2430 },
  penguin:  { fur: 0x2e3a5a, belly: 0xffffff, ears: 'none', beak: 0xffb21c },
  raccoon:  { fur: 0x8a8a9a, belly: 0xe8e4ea, ears: 'pointy', inner: 0x3a3440, mask: 0x3a3440 },
  hedgehog: { fur: 0xa8784a, belly: 0xffe2c0, ears: 'round', inner: 0x6a4a2a, spikes: 0x6a4428 },
};

export function makeRider(kind, shirt) {
  const s = SPECIES[kind];
  const root = new THREE.Group();
  const body = outlined(sphere(0.2), toon(shirt));
  body.scale.set(1, 1.1, 0.9);
  body.position.y = 0.2;
  root.add(body);
  const belly = new THREE.Mesh(sphere(0.12), toon(s.belly));
  belly.position.set(0, 0.17, 0.12); belly.scale.set(1, 1, 0.5);
  root.add(belly);
  // arms
  const arms = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(0.19 * sx, 0.3, 0.02);
    const arm = outlined(new THREE.CapsuleGeometry(0.055, 0.16, 4, 8), toon(s.fur));
    arm.position.y = -0.1; pivot.add(arm);
    pivot.rotation.x = -0.9; pivot.rotation.z = 0.35 * sx;
    root.add(pivot); arms.push(pivot);
  }
  // head: big, the chibi way
  const head = new THREE.Group();
  head.position.y = 0.6;
  root.add(head);
  const skull = outlined(sphere(0.3, 24, 18), toon(s.fur), 0.05);
  skull.scale.set(1.08, 0.98, 1);
  head.add(skull);
  const face = new THREE.Mesh(sphere(0.2), toon(s.belly));
  face.position.set(0, -0.08, 0.17); face.scale.set(1.1, 0.75, 0.6);
  head.add(face);
  if (s.patches) for (const sx of [-1, 1]) {
    const p = new THREE.Mesh(sphere(0.085), toon(s.patches));
    p.position.set(0.11 * sx, 0.01, 0.25); p.scale.set(1, 1.25, 0.5); p.rotation.z = 0.5 * sx; head.add(p);
  }
  if (s.mask) {
    const m = new THREE.Mesh(sphere(0.2), toon(s.mask));
    m.position.set(0, 0.02, 0.18); m.scale.set(1.35, 0.42, 0.55); head.add(m);
  }
  // eyes
  const eyes = [];
  for (const sx of [-1, 1]) {
    const e = new THREE.Group();
    e.position.set(0.11 * sx, s.ears === 'frog' ? 0.2 : 0.02, s.ears === 'frog' ? 0.16 : 0.27);
    const ball = new THREE.Mesh(sphere(0.062, 14, 10), toon(0x1a1020));
    ball.scale.set(0.85, 1.15, 0.6); e.add(ball);
    const hi = new THREE.Mesh(sphere(0.022, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    hi.position.set(0.018 * sx, 0.028, 0.035); e.add(hi);
    if (s.ears === 'frog') {
      const lid = outlined(sphere(0.1), toon(s.fur)); lid.position.z = -0.04; e.add(lid);
    }
    head.add(e); eyes.push(e);
  }
  for (const sx of [-1, 1]) {
    const blush = new THREE.Mesh(sphere(0.045, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff7c9a, transparent: true, opacity: 0.7 }));
    blush.position.set(0.19 * sx, -0.08, 0.22); blush.scale.set(1, 0.6, 0.4); head.add(blush);
  }
  // nose / beak / snout
  if (s.beak) {
    const b = outlined(sphere(0.09), toon(s.beak)); b.position.set(0, -0.08, 0.3); b.scale.set(1.3, 0.55, 1); head.add(b);
  } else if (s.snout) {
    const b = outlined(new THREE.CylinderGeometry(0.07, 0.08, 0.08, 16), toon(s.snout));
    b.rotation.x = Math.PI / 2; b.position.set(0, -0.07, 0.3); head.add(b);
    for (const sx of [-1, 1]) { const n = new THREE.Mesh(sphere(0.015), toon(0x8a3048)); n.position.set(0.025 * sx, -0.07, 0.345); head.add(n); }
  } else if (s.ears !== 'frog') {
    const n = new THREE.Mesh(sphere(0.035, 10, 8), toon(0x2a1b30)); n.position.set(0, -0.05, 0.3); n.scale.set(1.3, 0.9, 1); head.add(n);
  } else {
    const m = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.012, 6, 16, Math.PI), toon(0x2a1b30));
    m.position.set(0, -0.06, 0.27); m.rotation.z = Math.PI; head.add(m);
  }
  // ears
  const ears = [];
  const earMat = toon(s.fur), innerMat = toon(s.inner || s.belly);
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group();
    let ear;
    if (s.ears === 'long') {
      pivot.position.set(0.1 * sx, 0.24, -0.02);
      ear = outlined(new THREE.CapsuleGeometry(0.06, 0.3, 4, 10), earMat); ear.position.y = 0.2;
      const inn = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.24, 4, 8), innerMat); inn.position.z = 0.035; ear.add(inn);
      pivot.rotation.z = -0.15 * sx;
    } else if (s.ears === 'pointy') {
      pivot.position.set(0.17 * sx, 0.2, 0);
      ear = outlined(new THREE.ConeGeometry(0.1, 0.22, 4), earMat); ear.position.y = 0.09; ear.rotation.y = Math.PI / 4;
      const inn = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.13, 4), s.tip ? toon(s.tip) : innerMat); inn.position.set(0, 0.02, 0.04); inn.rotation.y = Math.PI / 4; ear.add(inn);
      pivot.rotation.z = -0.32 * sx;
    } else if (s.ears === 'round' || s.ears === 'big') {
      const r = s.ears === 'big' ? 0.14 : 0.09;
      pivot.position.set(0.2 * sx, 0.2, 0);
      ear = outlined(sphere(r), s.patches ? toon(s.patches) : earMat); ear.scale.z = 0.5;
      const inn = new THREE.Mesh(sphere(r * 0.6), innerMat); inn.position.z = 0.03; inn.scale.z = 0.4; ear.add(inn);
    } else if (s.ears === 'flop') {
      pivot.position.set(0.18 * sx, 0.18, 0.05);
      ear = outlined(new THREE.ConeGeometry(0.09, 0.16, 3), earMat); ear.rotation.x = 1.9; ear.position.z = 0.04;
      pivot.rotation.z = -0.5 * sx;
    }
    if (ear) { pivot.add(ear); head.add(pivot); ears.push(pivot); }
  }
  if (s.spikes) {
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const c = outlined(new THREE.ConeGeometry(0.06, 0.18, 5), toon(s.spikes), 0.02);
      const dir = new THREE.Vector3(Math.cos(a) * 0.6, 0.35 + 0.5 * Math.sin(a * 2.3) * 0.3, -0.75 + Math.sin(a) * 0.2).normalize();
      c.position.copy(dir).multiplyScalar(0.27);
      c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      head.add(c);
    }
  }
  // tiny goggles strap color band = shirt color, for team readability
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.028, 6, 24), toon(shirt));
  band.rotation.x = Math.PI / 2 - 0.25; band.position.y = 0.1; head.add(band);

  return { root, head, arms, ears, eyes, kind, bob: 0, bobV: 0, lean: 0, leanV: 0, blink: Math.random() * 3 };
}

// ---------- karts ----------
export function makeKart(team) {
  const g = new THREE.Group();
  const lean = new THREE.Group(); g.add(lean);        // visual-only squash and tilt
  const main = toon(team.color), dark = toon(team.dark), trim = toon(0xfff4e0), black = toon(0x302838);
  const tub = outlined(roundedBox(1.15, 0.36, 1.6, 0.14), main);
  tub.position.y = -0.06; lean.add(tub);
  const nose = outlined(roundedBox(0.9, 0.22, 0.5, 0.1), dark);
  nose.position.set(0, -0.02, 0.85); lean.add(nose);
  const bumper = outlined(new THREE.CapsuleGeometry(0.1, 0.9, 4, 10), trim);
  bumper.rotation.z = Math.PI / 2; bumper.position.set(0, -0.12, 1.1); lean.add(bumper);
  const plate = new THREE.Mesh(new THREE.CircleGeometry(0.15, 20), trim);
  plate.position.set(0, 0.06, 1.105); lean.add(plate);
  const num = new THREE.Mesh(new THREE.CircleGeometry(0.1, 20), dark);
  num.position.set(0, 0.06, 1.11); lean.add(num);
  const seat = outlined(roundedBox(0.55, 0.3, 0.3, 0.1), dark);
  seat.position.set(0, 0.16, -0.18); seat.rotation.x = -0.25; lean.add(seat);
  const wheelBar = outlined(new THREE.TorusGeometry(0.16, 0.035, 8, 20), black);
  wheelBar.position.set(0, 0.33, 0.42); wheelBar.rotation.x = -0.9; lean.add(wheelBar);
  // spoiler + rear grab bar for the passenger
  const spoiler = outlined(roundedBox(1.2, 0.06, 0.3, 0.03), dark);
  spoiler.position.set(0, 0.42, -0.86); spoiler.rotation.x = 0.15; lean.add(spoiler);
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.35), black);
    post.position.set(0.4 * sx, 0.25, -0.82); lean.add(post);
  }
  const pipes = [];
  for (const sx of [-1, 1]) {
    const p = outlined(new THREE.CylinderGeometry(0.06, 0.08, 0.28, 12), toon(0xc8c0d0));
    p.rotation.x = Math.PI / 2 - 0.3; p.position.set(0.25 * sx, 0.0, -0.88); lean.add(p); pipes.push(p);
  }
  // wheels
  const wheels = [];
  const tireG = new THREE.CylinderGeometry(0.27, 0.27, 0.26, 18);
  tireG.rotateZ(Math.PI / 2);
  const hubG = new THREE.CylinderGeometry(0.13, 0.13, 0.28, 10); hubG.rotateZ(Math.PI / 2);
  const POS = [[0.62, 0.6], [-0.62, 0.6], [0.62, -0.6], [-0.62, -0.6]];
  for (const [x, z] of POS) {
    const steer = new THREE.Group(); steer.position.set(x, -0.13, z);
    const spin = new THREE.Group(); steer.add(spin);
    const tire = outlined(tireG, black, 0.03); spin.add(tire);
    const hub = new THREE.Mesh(hubG, toon(team.color)); spin.add(hub);
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.05, 0.3), trim); spin.add(spoke);
    if (z < 0) steer.scale.setScalar(1.12);
    g.add(steer); wheels.push({ steer, spin, baseY: -0.13 });
  }
  // riders
  const driver = makeRider(team.riders[0], team.shirt[0]);
  const passenger = makeRider(team.riders[1], team.shirt[1]);
  driver.root.position.set(0, 0.02, -0.08);
  driver.root.scale.setScalar(0.92);
  passenger.root.position.set(0, 0.25, -0.62);
  passenger.root.scale.setScalar(0.86);
  lean.add(driver.root); lean.add(passenger.root);
  // the held item floats above the passenger's head
  const held = new THREE.Group(); held.position.set(0, 1.45, -0.62); lean.add(held);
  // drop shadow blob
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({ color: 0x1a1030, transparent: true, opacity: 0.28, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.scale.set(0.85, 1.2, 1);
  return { group: g, lean, wheels, riders: [driver, passenger], held, pipes, shadow, squash: 0, squashV: 0, spin: 0, heldKind: null, swapT: 0 };
}

// items held above the passenger, and as world objects
export function makeItemMesh(kind) {
  const g = new THREE.Group();
  if (kind === 'sprout') {
    const pot = outlined(new THREE.CylinderGeometry(0.16, 0.12, 0.18, 12), toon(0xd8743a)); g.add(pot);
    for (const sx of [-1, 1]) {
      const leaf = outlined(sphere(0.12), toon(0x5ee04a)); leaf.scale.set(1.3, 0.35, 0.7);
      leaf.position.set(0.12 * sx, 0.2, 0); leaf.rotation.z = 0.5 * sx; g.add(leaf);
    }
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.2), toon(0x3aa83a)); stem.position.y = 0.12; g.add(stem);
  } else if (kind === 'acorn') {
    const nut = outlined(sphere(0.22), toon(0xc8823a)); nut.scale.set(1, 1.15, 1); g.add(nut);
    const cap = outlined(sphere(0.24, 16, 8), toon(0x6a4428)); cap.scale.set(1.05, 0.55, 1.05); cap.position.y = 0.14; g.add(cap);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.1), toon(0x6a4428)); stem.position.y = 0.3; g.add(stem);
  } else if (kind === 'honey') {
    const pot = outlined(sphere(0.22), toon(0xffb21c)); pot.scale.set(1, 0.9, 1); g.add(pot);
    const lid = outlined(new THREE.CylinderGeometry(0.15, 0.17, 0.08, 14), toon(0xd8743a)); lid.position.y = 0.2; g.add(lid);
    const drip = new THREE.Mesh(sphere(0.07), toon(0xffd84a)); drip.position.set(0.12, 0.12, 0.15); g.add(drip);
  }
  return g;
}

export function makeGiftBox() {
  const g = new THREE.Group();
  const hue = Math.random();
  const c = new THREE.Color().setHSL(hue, 0.85, 0.62);
  const box = outlined(roundedBox(0.95, 0.95, 0.95, 0.12), new THREE.MeshToonMaterial({ color: c, gradientMap: ramp3, transparent: true, opacity: 0.92 }));
  g.add(box);
  const rib = toon(0xfff4e0);
  const r1 = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.98, 0.2), rib); g.add(r1);
  const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.98, 0.98), rib); g.add(r2);
  for (const sx of [-1, 1]) {
    const bow = outlined(new THREE.TorusGeometry(0.13, 0.05, 6, 12), rib); bow.position.set(0.12 * sx, 0.58, 0); bow.rotation.y = Math.PI / 2; bow.rotation.x = 0.4 * sx; g.add(bow);
  }
  return g;
}

// ---------- scenery ----------
export function buildWorld(scene, T) {
  // terrain mesh from the heightmap, two cells per vertex
  const step = 2, gx = Math.floor((T.GX - 1) / step) + 1, gz = Math.floor((T.GZ - 1) / step) + 1;
  const pos = new Float32Array(gx * gz * 3), col = new Float32Array(gx * gz * 3);
  const c1 = new THREE.Color(0x7ad64a), c2 = new THREE.Color(0x4fb848), c3 = new THREE.Color(0xb7e65a), dirt = new THREE.Color(0xd8b070), tmp = new THREE.Color();
  for (let j = 0; j < gz; j++) for (let i = 0; i < gx; i++) {
    const ci = Math.min(T.GX - 1, i * step), cj = Math.min(T.GZ - 1, j * step);
    const x = T.minX + ci * T.CELL, z = T.minZ + cj * T.CELL;
    const k = (j * gx + i) * 3;
    const h = T.H[cj * T.GX + ci];
    pos[k] = x; pos[k + 1] = h; pos[k + 2] = z;
    const n = Math.sin(x * 0.13) * Math.sin(z * 0.11) + Math.sin(x * 0.041 + z * 0.05);
    tmp.copy(c1).lerp(n > 0 ? c3 : c2, Math.min(1, Math.abs(n) * 0.6));
    const ni = T.near[cj * T.GX + ci];
    if (ni >= 0) {
      const lat = Math.abs(T.latOf(ni, x, z));
      if (lat < HALF + CURB + 3) tmp.lerp(dirt, 0.85);
      else if (lat < HALF + CURB + 6) tmp.lerp(dirt, 0.35);
    }
    col[k] = tmp.r; col[k + 1] = tmp.g; col[k + 2] = tmp.b;
  }
  const idx = [];
  for (let j = 0; j < gz - 1; j++) for (let i = 0; i < gx - 1; i++) {
    const a = j * gx + i, b = a + 1, c = a + gx, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  tg.setIndex(idx); tg.computeVertexNormals();
  const terrain = new THREE.Mesh(tg, new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp3 }));
  terrain.receiveShadow = true;
  scene.add(terrain);

  // road ribbon: non-indexed, so curbs can alternate colours per quad
  const rp = [], rc = [];
  const asphaltA = new THREE.Color(0x6a6a80), asphaltB = new THREE.Color(0x626278), red = new THREE.Color(0xff4a5a), white = new THREE.Color(0xfff6ea);
  const line = new THREE.Color(0xfff6ea), yellow = new THREE.Color(0xffd84a), blueStripe = new THREE.Color(0x4ac8ff);
  const lats = [-HALF - CURB, -HALF, -HALF + 0.5, -HALF + 0.8, -0.15, 0.15, HALF - 0.8, HALF - 0.5, HALF, HALF + CURB];
  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), p2 = new THREE.Vector3(), p3 = new THREE.Vector3();
  const quad = (a, b, c, d, color) => {
    for (const p of [a, c, b, b, c, d]) { rp.push(p.x, p.y + 0.05, p.z); rc.push(color.r, color.g, color.b); }
  };
  for (let i = 0; i < T.N; i++) {
    const j = (i + 1) % T.N;
    const isLip = T.ramp[i] > 0 && T.ramp[j] === 0;
    for (let l = 0; l < lats.length - 1; l++) {
      const la = lats[l], lb = lats[l + 1];
      T.point(i, la, p0); T.point(i, lb, p1);
      T.point(j, la, p2); T.point(j, lb, p3);
      if (isLip) { p2.y = p0.y; p3.y = p1.y; }
      let c;
      const stripe = Math.floor(i / 3) % 2 === 0;
      if (l === 0 || l === lats.length - 2) c = stripe ? red : white;
      else if (l === 2 || l === lats.length - 4) c = line;
      else if (l === 4) c = Math.floor(i / 4) % 2 ? yellow : asphaltA;
      else c = (Math.floor(i / 6) % 2) ? asphaltA : asphaltB;
      if (T.ramp[i] > 0 && l > 0 && l < lats.length - 2) c = (Math.floor(i / 2) % 2) ? blueStripe : white;
      if (i < 3 && l > 0 && l < lats.length - 2) c = ((i + l) % 2) ? white : new THREE.Color(0x302838);
      quad(p0, p1, p2, p3, c);
    }
    if (isLip) {
      // front face of the kicker
      for (let l = 0; l < lats.length - 1; l++) {
        T.point(j, lats[l], p0); T.point(j, lats[l + 1], p1);
        p2.copy(p0); p3.copy(p1); p0.y = T.point(i, lats[l]).y; p1.y = T.point(i, lats[l + 1]).y;
        p2.y -= 0.3; p3.y -= 0.3;
        quad(p0, p1, p2, p3, new THREE.Color(0x3a8ad8));
      }
    }
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
  rg.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3));
  rg.computeVertexNormals();
  const road = new THREE.Mesh(rg, new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp3, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
  road.receiveShadow = true;
  scene.add(road);

  // fences on the barrier line
  const postG = new THREE.CylinderGeometry(0.12, 0.14, 1.4, 6);
  const nPosts = Math.floor(T.N / 5) * 2;
  const posts = new THREE.InstancedMesh(postG, toon(0xfff4e0), nPosts);
  const railG = new THREE.BoxGeometry(0.12, 0.16, 5.2);
  const rails = new THREE.InstancedMesh(railG, toon(0xff6a8a), nPosts * 2);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  let pi = 0, ri = 0;
  for (let i = 0; i < T.N; i += 5) for (const sgn of [-1, 1]) {
    if (pi >= nPosts) break;
    const lat = sgn * (WALL + 0.8);
    const p = T.point(i, 0); p.x += T.tz[i] * lat; p.z -= T.tx[i] * lat;
    // skip posts that would stand on another stretch of road
    const s = T.surf(p.x, p.z);
    if (s.i >= 0 && Math.abs(s.lat) < HALF + CURB + 2) continue;
    p.y = T.heightAt(p.x, p.z);
    m4.compose(p.clone().add(new THREE.Vector3(0, 0.6, 0)), q.identity(), sc); posts.setMatrixAt(pi++, m4);
    q.setFromAxisAngle(up, T.heading[i]);
    for (const hy of [0.5, 1.05]) { m4.compose(p.clone().add(new THREE.Vector3(T.tx[i] * 2.5, hy, T.tz[i] * 2.5)), q, sc); if (ri < nPosts * 2) rails.setMatrixAt(ri++, m4); }
  }
  posts.count = pi; rails.count = ri;
  posts.castShadow = true;
  scene.add(posts, rails);

  // trees: puffy round crowns, scattered off the road
  const rng = mulberry(7);
  const trunkG = new THREE.CylinderGeometry(0.35, 0.5, 2.6, 7);
  const crownG = new THREE.IcosahedronGeometry(2.2, 1);
  const trees = [], crowns = new THREE.InstancedMesh(crownG, toon(0xffffff), 900), trunks = new THREE.InstancedMesh(trunkG, toon(0x8a5a3a), 900);
  const crownCols = [0x3fae4a, 0x5cc84a, 0x2f9a5a, 0xff9ec0, 0xffc64a, 0x7ad65a];
  let ti = 0;
  for (let n = 0; n < 4000 && ti < 300; n++) {
    const x = T.minX + rng() * (T.GX * T.CELL), z = T.minZ + rng() * (T.GZ * T.CELL);
    const s = T.surf(x, z);
    if (s.i >= 0 && Math.abs(s.lat) < WALL + 4) continue;
    const h = T.heightAt(x, z);
    const k = 0.7 + rng() * 0.9;
    const colr = new THREE.Color(crownCols[Math.floor(rng() * crownCols.length)]);
    for (let b = 0; b < 3 && ti < 900; b++) {
      const off = b === 0 ? [0, 0] : [(rng() - 0.5) * 2.2 * k, (rng() - 0.5) * 2.2 * k];
      m4.compose(new THREE.Vector3(x + off[0], h + 1.3 * k, z + off[1]), q.identity(), new THREE.Vector3(k, k, k)); trunks.setMatrixAt(ti, m4);
      m4.compose(new THREE.Vector3(x + off[0], h + (3.4 + b * 0.6) * k, z + off[1]), q.setFromEuler(new THREE.Euler(rng(), rng(), 0)), new THREE.Vector3(k * (1 - b * 0.15), k * 0.9, k)); crowns.setMatrixAt(ti, m4);
      crowns.setColorAt(ti, colr);
      ti++;
      trees.push({ x, z, r: 2 * k });
    }
  }
  crowns.count = trunks.count = ti; crowns.castShadow = trunks.castShadow = true;
  scene.add(crowns, trunks);

  // flowers dotting the grass
  const fl = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.28, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), 2500);
  const flc = [0xffffff, 0xffe25a, 0xff7aa8, 0xb48aff, 0xff9a4a];
  let fi = 0;
  for (let n = 0; n < 9000 && fi < 2500; n++) {
    const x = T.minX + rng() * (T.GX * T.CELL), z = T.minZ + rng() * (T.GZ * T.CELL);
    const s = T.surf(x, z);
    if (s.i >= 0 && Math.abs(s.lat) < HALF + CURB + 1.5) continue;
    m4.compose(new THREE.Vector3(x, T.heightAt(x, z) + 0.15, z), q.identity(), sc); fl.setMatrixAt(fi, m4);
    fl.setColorAt(fi, new THREE.Color(flc[Math.floor(rng() * flc.length)])); fi++;
  }
  fl.count = fi; scene.add(fl);

  // start arch with a checker banner
  const arch = new THREE.Group();
  const s0 = T.point(0, 0);
  arch.position.copy(s0); arch.rotation.y = T.heading[0];
  for (const sx of [-1, 1]) {
    const pillar = outlined(new THREE.CylinderGeometry(0.55, 0.65, 8, 10), toon(0xff5a7a)); pillar.position.set((HALF + 2.2) * sx, 4, 0); arch.add(pillar);
    const ball = outlined(sphere(0.9), toon(0xffd84a)); ball.position.set((HALF + 2.2) * sx, 8.4, 0); arch.add(ball);
  }
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 64;
  const cx = cv.getContext('2d');
  for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) { cx.fillStyle = (i + j) % 2 ? '#fff6ea' : '#302838'; cx.fillRect(i * 16, j * 16, 16, 16); }
  cx.fillStyle = '#ff5a7a'; cx.fillRect(150, 0, 212, 64); cx.fillStyle = '#fff6ea'; cx.font = 'bold 44px system-ui, sans-serif'; cx.textAlign = 'center'; cx.fillText('MEADOWLOOP', 256, 48);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const banner = new THREE.Mesh(new THREE.BoxGeometry(2 * HALF + 4.4, 1.6, 0.3), new THREE.MeshBasicMaterial({ map: tex }));
  banner.position.y = 7.2; arch.add(banner);
  scene.add(arch);

  // bunting along the main straight
  const flagG = new THREE.ConeGeometry(0.35, 0.7, 3); flagG.rotateX(Math.PI);
  const flags = new THREE.InstancedMesh(flagG, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), 600);
  const flagCols = [0xff5a7a, 0xffd84a, 0x4ac8ff, 0x7ad65a, 0xb48aff];
  let fgi = 0;
  for (const sgn of [-1, 1]) for (let i = T.N - 100; i < T.N + 90; i += 1) {
    const ii = i % T.N;
    const lat = sgn * (HALF + 3.2);
    const p = T.point(ii, lat);
    p.y += 3.4 + Math.sin((i % 10) / 10 * Math.PI) * -0.6;
    m4.compose(p, q.setFromAxisAngle(up, T.heading[ii]), sc); flags.setMatrixAt(fgi, m4);
    flags.setColorAt(fgi, new THREE.Color(flagCols[fgi % flagCols.length])); fgi++;
  }
  flags.count = fgi; scene.add(flags);
  for (const sgn of [-1, 1]) for (let i = T.N - 100; i < T.N + 100; i += 10) {
    const ii = i % T.N;
    const p = T.point(ii, sgn * (HALF + 3.2));
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.6), toon(0xfff4e0)); pole.position.copy(p).add(new THREE.Vector3(0, 1.8, 0)); scene.add(pole);
  }

  // balloons tethered by the jump
  const balloons = [];
  for (let n = 0; n < 9; n++) {
    const i = (T.rampAt + 6 + n * 4) % T.N;
    const sgn = n % 2 ? 1 : -1;
    const p = T.point(i, sgn * (HALF + 5 + rng() * 3));
    p.y = T.heightAt(p.x, p.z);
    const b = outlined(sphere(1.1), toon(flagCols[n % flagCols.length])); b.scale.y = 1.2;
    b.position.copy(p).add(new THREE.Vector3(0, 7 + rng() * 3, 0));
    scene.add(b); balloons.push({ m: b, y: b.position.y, ph: rng() * 6 });
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, b.position.y - p.y), toon(0xfff4e0));
    str.position.copy(p).add(new THREE.Vector3(0, (b.position.y - p.y) / 2, 0)); scene.add(str);
  }

  // windmill on the big hill
  const wm = new THREE.Group();
  const hillP = new THREE.Vector3(120, 0, 105); hillP.y = T.heightAt(hillP.x, hillP.z);
  wm.position.copy(hillP);
  const tower = outlined(new THREE.CylinderGeometry(1.6, 2.6, 10, 8), toon(0xfff0d8)); tower.position.y = 5; wm.add(tower);
  const roof = outlined(new THREE.ConeGeometry(2.4, 3, 8), toon(0xff5a7a)); roof.position.y = 11.5; wm.add(roof);
  const blades = new THREE.Group(); blades.position.set(0, 9.5, 2.4); wm.add(blades);
  for (let i = 0; i < 4; i++) {
    const b = outlined(new THREE.BoxGeometry(1.1, 6.5, 0.15), toon(0xffe9b0)); b.position.y = 3.4;
    const arm = new THREE.Group(); arm.rotation.z = i * Math.PI / 2; arm.add(b); blades.add(arm);
  }
  wm.lookAt(0, hillP.y, 0);
  scene.add(wm);

  // grandstand by the start
  const st = new THREE.Group();
  const sp = T.point(T.N - 25, -(HALF + 9)); st.position.copy(sp); st.position.y = T.heightAt(sp.x, sp.z); st.rotation.y = T.heading[T.N - 25] - Math.PI / 2;
  for (let r = 0; r < 4; r++) {
    const step = outlined(new THREE.BoxGeometry(3, 1, 22), toon(r % 2 ? 0x4ac8ff : 0xfff4e0)); step.position.set(-r * 1.6, 0.5 + r, 0); st.add(step);
  }
  const crowd = new THREE.InstancedMesh(sphere(0.35, 8, 6), new THREE.MeshToonMaterial({ gradientMap: ramp3 }), 80);
  for (let n = 0; n < 80; n++) {
    const r = n % 4;
    m4.compose(new THREE.Vector3(-r * 1.6, 1.4 + r, -10 + Math.floor(n / 4) * 1.05), q.identity(), sc);
    crowd.setMatrixAt(n, m4); crowd.setColorAt(n, new THREE.Color().setHSL(rng(), 0.7, 0.65));
  }
  st.add(crowd);
  scene.add(st);

  // distant mountains
  const mtn = new THREE.Group();
  const cxm = T.minX + T.GX * T.CELL / 2, czm = T.minZ + T.GZ * T.CELL / 2;
  for (let n = 0; n < 26; n++) {
    const a = n / 26 * Math.PI * 2 + rng() * 0.2;
    const R = 520 + rng() * 120, h = 70 + rng() * 90;
    const m = new THREE.Mesh(new THREE.ConeGeometry(h * 0.9, h, 6), toon(n % 3 ? 0x8a9ae8 : 0x9ab0f0));
    m.position.set(cxm + Math.cos(a) * R, h / 2 - 10, czm + Math.sin(a) * R); scene.add(m);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(h * 0.33, h * 0.37, 6), toon(0xffffff));
    cap.position.copy(m.position).add(new THREE.Vector3(0, h * 0.32, 0)); scene.add(cap);
  }
  // ground skirt so the world doesn't end in a hard edge
  const skirt = new THREE.Mesh(new THREE.CircleGeometry(900, 48), toon(0x5cc84a));
  skirt.rotation.x = -Math.PI / 2; skirt.position.set(cxm, -2, czm); scene.add(skirt);

  // clouds
  const clouds = [];
  for (let n = 0; n < 22; n++) {
    const c = new THREE.Group();
    for (let b = 0; b < 5; b++) {
      const s = new THREE.Mesh(sphere(6 + rng() * 5, 12, 10), toon(0xffffff));
      s.position.set((b - 2) * 7, rng() * 3, rng() * 5); s.scale.y = 0.7; c.add(s);
    }
    c.position.set(cxm + (rng() - 0.5) * 900, 90 + rng() * 50, czm + (rng() - 0.5) * 900);
    scene.add(c); clouds.push(c);
  }
  return { balloons, blades, clouds, trees };
}

function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
