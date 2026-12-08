// Undermine: everything that is not ground. The street (shops, the bank, lamps), the cellar you rent, the vault
// and what is in it, the water mains, the watchmen, the props and pumps you set, the cart, the tools in your hands.
// All primitives, all lit by materials.js.
import * as THREE from 'three/webgpu';
import { Fn, vec3, vec4, float, positionWorld, normalWorld, abs, fract, floor, step, smoothstep, mix, min, max, select, uniform, sin, texture, uv } from 'three/tsl';
import { U, STREET, KERB } from './env.js';
import { litMat, glowMat, facadeMat, hash2 } from './materials.js';

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0, r1, h, s = 12) => new THREE.CylinderGeometry(r0, r1, h, s);
const sph = (r, a = 14, b = 10) => new THREE.SphereGeometry(r, a, b);
function mesh(geo, mat, x = 0, y = 0, z = 0, parent = null, shadow = true) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
  if (shadow) m.layers.enable(1);
  if (parent) parent.add(m);
  return m;
}

// shared materials
const M = {};
function mats() {
  if (M.wood) return M;
  M.wood = litMat(0x5c4026, { albedo: (P, N, c) => c.mul(abs(fract(P.x.add(P.z).mul(9).add(sin(P.y.mul(2.1).add(P.x)).mul(0.7)))).mul(0.22).add(0.82)) });   // grain runs up the legs
  M.darkWood = litMat(0x3a2716);
  M.iron = litMat(0x2b2d31, { spec: 0.6, gloss: 50 });
  M.rust = litMat(0x5a3220, { spec: 0.2 });
  M.steel = litMat(0x5d6268, { spec: 0.9, gloss: 70 });
  M.brass = litMat(0xa8822e, { spec: 1.2, gloss: 60 });
  M.gold = litMat(0xd9a63a, { spec: 2.2, gloss: 90, emissive: vec3(0.015, 0.009, 0.0) });
  M.burlap = litMat(0x8a7350, { albedo: (P, N, c) => c.mul(step(0.5, fract(P.x.mul(40).add(P.y.mul(40)))).mul(0.12).add(0.88)) });
  M.paper = litMat(0x9fae8a);
  M.coat = litMat(0x1d2433);
  M.coatDog = litMat(0x4a3a2a);
  M.skin = litMat(0xc29276);
  M.cap = litMat(0x10131b, { spec: 0.4 });
  M.boot = litMat(0x0c0c0c, { spec: 0.5 });
  M.miner = litMat(0x5a4a33);
  M.helmet = litMat(0x8a6b2a, { spec: 0.8 });
  M.lens = glowMat(0xfff0c8, 6);
  M.bulb = glowMat(0xffd59a, 9);
  M.redBulb = glowMat(0xff3020, 6);
  M.lampHead = glowMat(0xffb04a, 7);
  M.stone = litMat(0x6f6a60);
  M.concrete = litMat(0x6a6863);
  M.green = glowMat(0x40ff70, 4);
  M.grey = glowMat(0x444444, 1);
  M.boxes = litMat(0x5e5a4e, {
    spec: 0.8, gloss: 50,
    albedo: (P, N, c) => {
      const gx = fract(P.x.div(0.34)), gy = fract(P.y.div(0.22));
      const frame = max(smoothstep(0.06, 0.0, min(gx, gy)), smoothstep(0.94, 1.0, max(gx, gy)));
      const knob = smoothstep(0.05, 0.03, vec3(gx.sub(0.5), gy.sub(0.5), 0).length());
      return mix(mix(c, c.mul(0.45), frame), vec3(0.65, 0.5, 0.2), knob);
    },
  });
  return M;
}

// ------------------------------------------------------------------ the street
export function buildStreet(L, world) {
  mats();
  const g = new THREE.Group(), lights = [];
  // buildings
  for (const b of world.buildings) {
    const w = b.x1 - b.x0, d = b.z1 - b.z0;
    const geo = box(w, b.h, d), nv = geo.getAttribute('position').count, bd = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) { bd[i * 3] = (b.seed % 997) * 0.731; bd[i * 3 + 1] = b.tone; bd[i * 3 + 2] = b.side; }
    geo.setAttribute('bdata', new THREE.BufferAttribute(bd, 3));
    const m = new THREE.Mesh(geo, facadeMat(b.kind === 'bank' ? 'bank' : 'house'));
    m.position.set((b.x0 + b.x1) / 2, b.h / 2, (b.z0 + b.z1) / 2); g.add(m);
    // cornice and a chimney or two
    const c = mesh(box(w + 0.3, 0.25, d + 0.3), M.stone, m.position.x, b.h, m.position.z, g, false); c.userData.cutB = b.side;
    if (b.kind !== 'bank') mesh(box(0.7, 1.4, 0.7), M.stone, b.x0 + 1 + (b.seed % 3), b.h + 0.8, (b.z0 + b.z1) / 2 + b.side * 1.5, g, false);
    if (b.kind === 'bank') {
      // columns and steps at the front
      const fz = b.side > 0 ? b.z0 : b.z1, s = b.side > 0 ? -1 : 1;
      for (let i = 0; i < 6; i++) mesh(cyl(0.32, 0.36, 6.2, 16), M.stone, b.x0 + 1.2 + i * (w - 2.4) / 5, 3.1 + 0.45, fz + s * 0.6, g, false);
      mesh(box(w, 0.45, 1.6), M.stone, (b.x0 + b.x1) / 2, 0.22, fz + s * 0.8, g, false);
      mesh(box(w + 0.4, 1.2, 1.6), M.stone, (b.x0 + b.x1) / 2, 6.8, fz + s * 0.8, g, false);
      const sign = makeSign(L.name.toUpperCase());
      const sm = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(w - 1, 9), 0.75), sign);
      sm.position.set((b.x0 + b.x1) / 2, 6.8, fz + s * 1.62); if (s > 0) sm.rotation.y = 0; else sm.rotation.y = Math.PI; g.add(sm);
      sm.rotation.y = b.side > 0 ? Math.PI : 0;
      // a lit lobby door
      mesh(box(2.2, 3.2, 0.1), glowMat(0x553c1c, 0.6), (b.x0 + b.x1) / 2, 2.05, fz + s * 0.03, g, false);
    }
    if (b.kind === 'shop') {
      const fz = b.z1, sign = makeSign('A. FENWICK · TAILOR', '#d8c79a', '#1d1a14');
      const sm = new THREE.Mesh(new THREE.PlaneGeometry(6, 0.6), sign); sm.position.set((b.x0 + b.x1) / 2, 3.2, fz + 0.05); g.add(sm);
    }
  }
  // street lamps, staggered both sides
  const lampXs = [-30, -10, 10, 30];
  for (let i = 0; i < lampXs.length; i++) for (const side of [-1, 1]) {
    const x = lampXs[i] + (side > 0 ? 10 : 0); if (x > 38) continue;
    const z = side * (STREET + 0.75);
    mesh(cyl(0.07, 0.1, 4.6, 8), M.iron, x, 2.3, z, g, false);
    mesh(box(0.08, 0.08, 0.9), M.iron, x, 4.55, z - side * 0.4, g, false);
    mesh(cyl(0.12, 0.28, 0.32, 8), M.iron, x, 4.45, z - side * 0.8, g, false);
    mesh(sph(0.15, 10, 8), M.lampHead, x, 4.3, z - side * 0.8, g, false);
    lights.push({ p: new THREE.Vector3(x, 4.15, z - side * 0.8), r: 15, c: new THREE.Color(1.0, 0.55, 0.2).multiplyScalar(2.6), kind: 'street' });
  }
  // a pillar box and a bench, for scale
  mesh(cyl(0.25, 0.25, 1.2, 14), litMat(0x8a1a12, { spec: 0.5 }), -4, 0.6, -STREET - 1.2, g, false);
  mesh(box(1.6, 0.08, 0.45), M.wood, 14, 0.45, -STREET - 1.4, g, false);

  // the water mains, the length of the street
  for (const p of L.mains) {
    const pm = mesh(cyl(p.r, p.r, 80, 18), M.rust, 0, p.y, p.z, g); pm.rotation.z = Math.PI / 2;
    for (let x = -38; x <= 38; x += 4) { const f = mesh(cyl(p.r + 0.06, p.r + 0.06, 0.12, 18), M.iron, x, p.y, p.z, g); f.rotation.z = Math.PI / 2; }
  }

  // the cellar
  const C = L.cellar, cy = C.floor;
  const cellar = new THREE.Group(); g.add(cellar);
  const stairs = { x: C.x - C.w / 2 + 0.7, z: C.z - C.d / 2 + 1.1 };
  for (let i = 0; i < 9; i++) mesh(box(1.0, 0.12, 0.32), M.darkWood, stairs.x, cy + 0.15 + i * 0.3, stairs.z + 1.8 - i * 0.22 - 0.1 * 0, cellar).rotation.x = 0;
  // stringers
  const st = mesh(box(0.08, 0.2, 3.3), M.darkWood, stairs.x - 0.52, cy + 1.3, stairs.z + 0.9, cellar); st.rotation.x = 0.92;
  const st2 = mesh(box(0.08, 0.2, 3.3), M.darkWood, stairs.x + 0.52, cy + 1.3, stairs.z + 0.9, cellar); st2.rotation.x = 0.92;
  mesh(box(1.1, 0.06, 1.0), glowMat(0x6a4a24, 0.5), stairs.x, C.floor + C.h - 0.02, stairs.z - 0.2, cellar, false);     // light round the hatch
  mesh(box(1.8, 0.08, 0.7), M.wood, C.x + 1.2, cy + 0.9, C.z - C.d / 2 + 0.5, cellar);
  for (const [dx, dz] of [[-0.8, -0.3], [0.8, -0.3], [-0.8, 0.3], [0.8, 0.3]]) mesh(box(0.07, 0.9, 0.07), M.darkWood, C.x + 1.2 + dx, cy + 0.45, C.z - C.d / 2 + 0.5 + dz, cellar);
  mesh(box(0.7, 0.6, 0.6), M.wood, C.x + 2.3, cy + 0.3, C.z + 1.6, cellar); mesh(box(0.6, 0.5, 0.6), M.wood, C.x + 2.2, cy + 0.85, C.z + 1.5, cellar).rotation.y = 0.4;
  mesh(box(0.9, 0.04, 0.6), M.paper, C.x + 1.2, cy + 0.95, C.z - C.d / 2 + 0.5, cellar);                                  // the plan, on the bench
  const bulbY = C.floor + C.h - 0.35;
  mesh(cyl(0.006, 0.006, 0.3, 4), M.iron, C.x, bulbY + 0.17, C.z, cellar, false);
  mesh(sph(0.06, 10, 8), M.bulb, C.x, bulbY, C.z, cellar, false);
  lights.push({ p: new THREE.Vector3(C.x, bulbY - 0.1, C.z), r: 9, c: new THREE.Color(1.0, 0.7, 0.4).multiplyScalar(0.7), kind: 'bulb' });

  // the vault
  const V = L.vault, vb = world.vaultBox;
  const vault = new THREE.Group(); g.add(vault);
  const vx0 = vb.c[0] - vb.h[0], vx1 = vb.c[0] + vb.h[0], vz0 = vb.c[2] - vb.h[2], vz1 = vb.c[2] + vb.h[2], vf = V.floor;
  // shelves along the back, safe-deposit boxes on one end, the great door on the other
  mesh(box(V.w - 0.6, V.h - 0.4, 0.06), M.boxes, vb.c[0], vf + V.h / 2, vz1 - 0.04, vault);
  for (let k = 0; k < 3; k++) {
    mesh(box(V.w - 1.2, 0.05, 0.6), M.steel, vb.c[0], vf + 0.45 + k * 0.7, vz1 - 0.45, vault);
  }
  const door = mesh(cyl(1.0, 1.0, 0.25, 28), M.steel, vx0 + 0.15, vf + 1.15, vb.c[2], vault); door.rotation.z = Math.PI / 2;
  const hub = mesh(cyl(0.18, 0.18, 0.35, 12), M.brass, vx0 + 0.2, vf + 1.15, vb.c[2], vault); hub.rotation.z = Math.PI / 2;
  for (let k = 0; k < 3; k++) { const s = mesh(box(0.04, 0.9, 0.06), M.brass, vx0 + 0.36, vf + 1.15, vb.c[2], vault); s.rotation.x = k * Math.PI / 3; }
  mesh(sph(0.07, 10, 8), M.redBulb, vb.c[0], vf + V.h - 0.12, vb.c[2], vault, false);
  lights.push({ p: new THREE.Vector3(vb.c[0], vf + V.h - 0.3, vb.c[2]), r: 6.5, c: new THREE.Color(1.0, 0.12, 0.06).multiplyScalar(1.6), kind: 'vault' });
  // the loot, on the shelves and on the floor
  const loot = [];
  const spots = [];
  for (let k = 0; k < 3; k++) for (let j = 0; j < 4; j++) spots.push([vx0 + 1.0 + j * (V.w - 2.0) / 3, vf + 0.5 + k * 0.7, vz1 - 0.45]);
  for (let j = 0; j < 6; j++) spots.push([vx0 + 1.2 + (j % 3) * 1.2, vf + 0.05, vz0 + 0.7 + Math.floor(j / 3) * 0.8]);
  const kinds = []; for (let i = 0; i < L.loot.gold; i++) kinds.push('gold'); for (let i = 0; i < L.loot.notes; i++) kinds.push('notes');
  kinds.forEach((kind, i) => {
    const s = spots[i % spots.length];
    const it = new THREE.Group(); it.position.set(s[0], s[1], s[2]); vault.add(it);
    if (kind === 'gold') { for (let a = 0; a < 3; a++) for (let b2 = 0; b2 < (a === 2 ? 1 : 2); b2++) mesh(box(0.26, 0.08, 0.12), M.gold, (b2 - 0.5) * 0.14 * (a === 2 ? 0 : 1), 0.045 + a * 0.085, 0, it).rotation.y = a * 0.12; }
    else { const s1 = mesh(sph(0.22, 12, 10), M.burlap, 0, 0.2, 0, it); s1.scale.set(1, 0.95, 0.85); mesh(cyl(0.05, 0.09, 0.14, 8), M.burlap, 0, 0.44, 0, it); mesh(box(0.1, 0.06, 0.01), M.paper, 0.12, 0.25, 0.19, it); }
    loot.push({ kind, group: it, pos: it.position.clone(), taken: false });
  });

  return { group: g, lights, loot, stairs: new THREE.Vector3(stairs.x, cy, stairs.z), cellar, vault };
}

function makeSign(text, fg = '#e8d9a8', bg = '#14110c') {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 96;
  const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, 1024, 96);
  x.strokeStyle = fg; x.lineWidth = 3; x.strokeRect(8, 8, 1008, 80);
  x.fillStyle = fg; x.font = '700 54px Georgia, "Times New Roman", serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text.split('').join(' '), 512, 52);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  // a painted board, lit like everything else on the street
  return litMat(0xffffff, { albedo: (P, N, col) => texture(t, uv()).rgb.mul(col).mul(1.4), cutSouth: true });
}

// ------------------------------------------------------------------ watchmen
export function makeGuard(dog = false) {
  mats();
  const g = new THREE.Group(), parts = {};
  if (dog) {
    const body = mesh(box(0.28, 0.3, 0.8), M.coatDog, 0, 0.55, 0, g, false);
    mesh(box(0.22, 0.24, 0.3), M.coatDog, 0, 0.75, 0.5, g, false);
    mesh(box(0.12, 0.12, 0.18), M.coatDog, 0, 0.7, 0.7, g, false);
    for (const s of [-1, 1]) mesh(box(0.06, 0.14, 0.08), M.coatDog, s * 0.08, 0.92, 0.45, g, false);
    parts.legs = [];
    for (const [x, z] of [[-0.1, 0.3], [0.1, 0.3], [-0.1, -0.3], [0.1, -0.3]]) { const l = new THREE.Group(); l.position.set(x, 0.42, z); mesh(box(0.07, 0.42, 0.07), M.coatDog, 0, -0.21, 0, l, false); g.add(l); parts.legs.push(l); }
    const tail = mesh(box(0.05, 0.05, 0.35), M.coatDog, 0, 0.75, -0.5, g, false); tail.rotation.x = -0.6; parts.tail = tail;
    void body;
  } else {
    parts.legs = [];
    for (const s of [-1, 1]) { const l = new THREE.Group(); l.position.set(s * 0.11, 0.9, 0); mesh(cyl(0.07, 0.06, 0.85, 8), M.coat, 0, -0.43, 0, l, false); mesh(box(0.12, 0.08, 0.26), M.boot, 0, -0.86, 0.05, l, false); g.add(l); parts.legs.push(l); }
    mesh(cyl(0.2, 0.25, 0.85, 12), M.coat, 0, 1.3, 0, g, false);
    mesh(sph(0.11, 12, 10), M.skin, 0, 1.86, 0, g, false);
    mesh(cyl(0.12, 0.12, 0.08, 12), M.cap, 0, 1.97, 0, g, false);
    mesh(cyl(0.15, 0.15, 0.015, 14), M.cap, 0, 1.93, 0.05, g, false);
    parts.arms = [];
    for (const s of [-1, 1]) { const a = new THREE.Group(); a.position.set(s * 0.27, 1.65, 0); mesh(cyl(0.055, 0.05, 0.62, 8), M.coat, 0, -0.31, 0, a, false); g.add(a); parts.arms.push(a); }
    // a torch in the right hand and its beam
    const torch = mesh(cyl(0.03, 0.035, 0.2, 8), M.iron, 0, -0.62, 0.08, parts.arms[1], false); torch.rotation.x = Math.PI / 2;
    const beam = new THREE.Mesh(new THREE.ConeGeometry(0.9, 4.0, 18, 1, true), glowMat(0xffe6b0, 0.08, { transparent: true, additive: true, side: THREE.DoubleSide, opacity: 0.6 }));
    beam.position.set(0, -0.62, 2.1); beam.rotation.x = -Math.PI / 2; parts.arms[1].add(beam); parts.beam = beam;
  }
  // the speech mark over their head: ? listening, ! heard
  const mark = makeMark(); mark.position.y = dog ? 1.4 : 2.45; mark.visible = false; g.add(mark); parts.mark = mark;
  g.userData.parts = parts;
  return g;
}
function makeMark() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.SpriteNodeMaterial({ map: t, transparent: true, depthTest: false, fog: false });
  const s = new THREE.Sprite(m); s.scale.set(0.9, 0.9, 1); s.renderOrder = 20;
  s.userData.draw = (ch, col) => {
    if (s.userData.ch === ch + col) return; s.userData.ch = ch + col;
    const x = c.getContext('2d'); x.clearRect(0, 0, 128, 128);
    x.fillStyle = col; x.beginPath(); x.arc(64, 58, 46, 0, Math.PI * 2); x.fill(); x.beginPath(); x.moveTo(50, 98); x.lineTo(64, 124); x.lineTo(78, 98); x.fill();
    x.fillStyle = '#120d08'; x.font = '900 70px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ch, 64, 62);
    t.needsUpdate = true;
  };
  return s;
}

// ------------------------------------------------------------------ you, as the cutaway sees you
export function makeMiner() {
  mats();
  const g = new THREE.Group(), parts = {};
  parts.legs = [];
  for (const s of [-1, 1]) { const l = new THREE.Group(); l.position.set(s * 0.1, 0.72, 0); mesh(cyl(0.07, 0.06, 0.68, 8), M.miner, 0, -0.34, 0, l, false); g.add(l); parts.legs.push(l); }
  mesh(cyl(0.19, 0.22, 0.65, 12), M.miner, 0, 1.0, 0, g, false);
  mesh(sph(0.11, 12, 10), M.skin, 0, 1.45, 0, g, false);
  mesh(sph(0.135, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.helmet, 0, 1.5, 0, g, false);
  mesh(cyl(0.045, 0.045, 0.06, 10), M.lens, 0, 1.56, 0.12, g, false).rotation.x = Math.PI / 2;
  parts.sacks = [];
  for (let i = 0; i < 8; i++) { const s = mesh(sph(0.15, 10, 8), M.burlap, (i % 2 - 0.5) * 0.24, 0.95 + Math.floor(i / 2) * 0.14, -0.28 - Math.floor(i / 4) * 0.12, g, false); s.visible = false; parts.sacks.push(s); }
  g.userData.parts = parts;
  return g;
}

// ------------------------------------------------------------------ things you set down
// a timber set: two legs against the walls and a cap beam under the roof (legs: [{ off, y }] across the tunnel,
// y their feet relative to the middle of the floor), with a little lantern hung from the cap
export function makeProp(h, yaw, legs = [{ off: -0.6, y: 0 }, { off: 0.6, y: 0 }]) {
  mats();
  const g = new THREE.Group(); g.rotation.y = yaw;
  for (const l of legs) {
    const lh = h - 0.15 - l.y;
    const leg = mesh(box(0.16, lh, 0.16), M.wood, l.off, l.y + lh / 2, 0, g); leg.rotation.z = -Math.sign(l.off) * 0.06;
    mesh(box(0.26, 0.05, 0.26), M.darkWood, l.off, l.y + 0.025, 0, g);
  }
  const a = legs[0].off, b = legs[legs.length - 1].off;
  mesh(box(Math.abs(b - a) + 0.36, 0.16, 0.2), M.wood, (a + b) / 2, h - 0.08, 0, g);
  // wedges
  mesh(box(0.2, 0.05, 0.22), M.darkWood, a * 0.5, h + 0.01, 0, g); mesh(box(0.2, 0.05, 0.22), M.darkWood, b * 0.5, h + 0.01, 0, g);
  const lan = new THREE.Group(); lan.position.set((a + b) / 2 + 0.15, h - 0.32, 0.06); g.add(lan);
  mesh(box(0.1, 0.14, 0.1), M.iron, 0, 0, 0, lan, false);
  mesh(box(0.07, 0.09, 0.07), M.bulb, 0, 0, 0, lan, false);
  g.userData.lantern = lan;
  return g;
}
export function makePump() {
  mats();
  const g = new THREE.Group();
  mesh(box(0.55, 0.45, 0.4), litMat(0x2f4a3a, { spec: 0.6 }), 0, 0.23, 0, g);
  const wheel = mesh(cyl(0.22, 0.22, 0.05, 16), M.iron, 0.32, 0.35, 0, g); wheel.rotation.z = Math.PI / 2;
  mesh(cyl(0.05, 0.05, 0.5, 8), M.iron, -0.2, 0.55, 0, g);
  const hose = mesh(new THREE.TorusGeometry(0.3, 0.035, 6, 16, Math.PI), M.cap, -0.2, 0.75, 0.28, g); hose.rotation.y = Math.PI / 2;
  mesh(sph(0.035, 8, 6), M.grey, 0.1, 0.48, 0.2, g, false);
  const on = mesh(sph(0.04, 8, 6), M.green, 0.1, 0.48, 0.2, g, false); on.visible = false;
  g.userData.wheel = wheel; g.userData.lightOn = on;
  return g;
}
export function makeCart() {
  mats();
  const g = new THREE.Group();
  mesh(box(0.7, 0.4, 1.0), M.iron, 0, 0.45, 0, g);
  mesh(box(0.62, 0.05, 0.92), M.darkWood, 0, 0.28, 0, g);
  for (const [x, z] of [[-0.33, 0.33], [0.33, 0.33], [-0.33, -0.33], [0.33, -0.33]]) { const w = mesh(cyl(0.12, 0.12, 0.06, 12), M.steel, x, 0.13, z, g); w.rotation.z = Math.PI / 2; }
  const sacks = [];
  for (let i = 0; i < 8; i++) { const s = mesh(sph(0.15, 10, 8), M.burlap, (i % 2 - 0.5) * 0.28, 0.55 + Math.floor(i / 4) * 0.15, (Math.floor(i / 2) % 2 - 0.5) * 0.4, g); s.visible = false; sacks.push(s); }
  g.userData.sacks = sacks;
  return g;
}
export function makeRails(max = 500) {
  mats();
  const g = new THREE.Group();
  const sleepers = new THREE.InstancedMesh(box(0.9, 0.06, 0.14), M.darkWood, max);
  const rails = new THREE.InstancedMesh(box(0.05, 0.06, 1), M.steel, max * 2);
  sleepers.count = 0; rails.count = 0; sleepers.frustumCulled = rails.frustumCulled = false;
  g.add(sleepers, rails);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
  g.userData.add = (a, b) => {
    if (sleepers.count >= max) return;
    const dx = b.x - a.x, dz = b.z - a.z, dy = b.y - a.y, len = Math.hypot(dx, dy, dz), yaw = Math.atan2(dx, dz), pitch = -Math.atan2(dy, Math.hypot(dx, dz));
    _e.set(pitch, yaw, 0, 'YXZ'); _q.setFromEuler(_e);
    _m.compose(_p.set(b.x, b.y + 0.03, b.z), _q, _s.set(1, 1, 1)); sleepers.setMatrixAt(sleepers.count++, _m);
    for (const s of [-1, 1]) {
      const ox = Math.cos(yaw) * 0.32 * s, oz = -Math.sin(yaw) * 0.32 * s;
      _m.compose(_p.set((a.x + b.x) / 2 + ox, (a.y + b.y) / 2 + 0.09, (a.z + b.z) / 2 + oz), _q, _s.set(1, 1, len)); rails.setMatrixAt(rails.count++, _m);
    }
    sleepers.instanceMatrix.needsUpdate = true; rails.instanceMatrix.needsUpdate = true;
  };
  g.userData.clear = () => { sleepers.count = 0; rails.count = 0; };
  return g;
}

// ------------------------------------------------------------------ in your hands
export function makeTools() {
  mats();
  const g = new THREE.Group();
  const pick = new THREE.Group();
  mesh(cyl(0.018, 0.022, 0.62, 8), M.wood, 0, 0, 0, pick, false);
  mesh(box(0.06, 0.07, 0.06), M.iron, 0, 0.3, 0, pick, false);
  const c1 = mesh(new THREE.ConeGeometry(0.026, 0.26, 8), M.steel, -0.15, 0.28, 0, pick, false); c1.rotation.z = Math.PI / 2 + 0.25;
  const c2 = mesh(new THREE.ConeGeometry(0.026, 0.22, 8), M.steel, 0.13, 0.28, 0, pick, false); c2.rotation.z = -Math.PI / 2 - 0.25;
  const drill = new THREE.Group();
  mesh(cyl(0.07, 0.08, 0.38, 14), litMat(0x7a2a1a, { spec: 0.6 }), 0, 0, 0, drill, false).rotation.x = Math.PI / 2;
  mesh(box(0.05, 0.18, 0.08), M.iron, 0, -0.12, 0.05, drill, false);
  const bit = mesh(new THREE.ConeGeometry(0.03, 0.34, 8), M.steel, 0, 0, -0.36, drill, false); bit.rotation.x = -Math.PI / 2;
  mesh(cyl(0.05, 0.05, 0.06, 10), M.iron, 0, 0, -0.2, drill, false).rotation.x = Math.PI / 2;
  drill.userData.bit = bit;
  const prop = new THREE.Group(); mesh(box(0.1, 0.9, 0.1), M.wood, 0, 0, 0, prop, false); mesh(box(0.5, 0.08, 0.1), M.wood, 0, 0.42, 0, prop, false);
  const pump = new THREE.Group(); mesh(box(0.3, 0.24, 0.22), litMat(0x2f4a3a, { spec: 0.6 }), 0, 0, 0, pump, false);
  const tools = { pick, drill, prop, pump };
  for (const k in tools) { tools[k].visible = false; g.add(tools[k]); }
  g.userData.tools = tools;
  return g;
}
void uniform; void floor; void select; void positionWorld; void normalWorld; void float; void KERB; void hash2;
