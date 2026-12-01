// Thornmeadow — blocky characters and set pieces, built from boxes.
import * as THREE from 'three';
import { lambert } from './world.js';

const boxG = new THREE.BoxGeometry(1, 1, 1);
const cache = new Map();
function shared(hex) { if (!cache.has(hex)) cache.set(hex, lambert(hex)); return cache.get(hex); }

// box(parent, w,h,d, color, x,y,z, mats?) — mats: array to collect unique materials (for hit flashes)
export function box(parent, w, h, d, color, x = 0, y = 0, z = 0, mats) {
  const m = new THREE.Mesh(boxG, mats ? lambert(color) : shared(color));
  if (mats) mats.push(m.material);
  m.scale.set(w, h, d); m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}
function pivot(parent, x, y, z) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }

export function makeHero() {
  const root = new THREE.Group(), body = pivot(root, 0, 0, 0), mats = [];
  const trousers = 0x3e5a88, boot = 0x3a2a1e, tunic = 0xb88a3c, leather = 0x5a3c22, skin = 0xe2b48c, steel = 0xc6cad0, steelD = 0x6d727a;
  const legL = pivot(body, 0.14, 0.6, 0), legR = pivot(body, -0.14, 0.6, 0);
  for (const l of [legL, legR]) { box(l, 0.22, 0.5, 0.26, trousers, 0, -0.25, 0, mats); box(l, 0.24, 0.16, 0.32, boot, 0, -0.52, 0.03, mats); }
  const torso = pivot(body, 0, 0.6, 0);
  box(torso, 0.56, 0.56, 0.36, tunic, 0, 0.3, 0, mats);
  box(torso, 0.58, 0.09, 0.38, leather, 0, 0.06, 0, mats);
  box(torso, 0.1, 0.1, 0.04, 0xd8b860, 0, 0.06, 0.2, mats);
  box(torso, 0.6, 0.12, 0.38, 0x8a2f22, 0, 0.56, -0.02, mats); // scarf
  const head = pivot(torso, 0, 0.62, 0);
  box(head, 0.36, 0.34, 0.34, skin, 0, 0.17, 0, mats);
  box(head, 0.42, 0.2, 0.42, steel, 0, 0.32, 0, mats);
  box(head, 0.46, 0.06, 0.46, steelD, 0, 0.23, 0, mats);
  box(head, 0.06, 0.18, 0.05, steelD, 0, 0.16, 0.2, mats);
  box(head, 0.08, 0.1, 0.08, 0xe8e2d0, 0, 0.47, -0.05, mats);
  const armL = pivot(torso, 0.37, 0.52, 0), armR = pivot(torso, -0.37, 0.52, 0);
  armL.rotation.order = armR.rotation.order = 'YXZ';
  for (const a of [armL, armR]) { box(a, 0.16, 0.42, 0.18, tunic, 0, -0.2, 0, mats); box(a, 0.15, 0.13, 0.16, skin, 0, -0.46, 0, mats); }
  // round shield on the left arm, face pointing out (+x)
  const shield = pivot(armL, 0.13, -0.3, 0.05);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 10), lambert(0x5a2219)); disc.rotation.z = Math.PI / 2; disc.castShadow = true; shield.add(disc); mats.push(disc.material);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.05, 10), lambert(0x3a2a20)); rim.rotation.z = Math.PI / 2; rim.position.x = -0.02; shield.add(rim); mats.push(rim.material);
  box(shield, 0.06, 0.14, 0.14, 0xcdb27a, 0.06, 0, 0, mats);
  box(shield, 0.03, 0.7, 0.05, 0x3a1812, 0.045, 0, 0, mats);
  // sword in the right hand, blade continuing the arm
  const sword = pivot(armR, 0, -0.5, 0.02);
  box(sword, 0.06, 0.18, 0.06, 0x4a3020, 0, -0.02, 0, mats);
  box(sword, 0.3, 0.06, 0.08, 0xd4b050, 0, -0.12, 0, mats);
  box(sword, 0.08, 0.92, 0.035, 0xe4e8ee, 0, -0.6, 0, mats);
  box(sword, 0.04, 0.9, 0.04, 0xa8b0bc, 0, -0.6, 0.0, mats).position.x = 0.02;
  return { root, body, torso, head, legL, legR, armL, armR, shield, sword, mats };
}

export function makeDog() {
  const root = new THREE.Group(), body = pivot(root, 0, 0, 0);
  const tan = 0xb8976e, dark = 0x5c4632, light = 0xe0cdb0;
  const trunk = pivot(body, 0, 0.42, 0);
  box(trunk, 0.32, 0.28, 0.72, tan);
  box(trunk, 0.26, 0.1, 0.5, dark, 0, 0.15, -0.04);
  box(trunk, 0.24, 0.12, 0.3, light, 0, -0.12, 0.18);
  const head = pivot(trunk, 0, 0.16, 0.42);
  box(head, 0.28, 0.26, 0.28, tan, 0, 0.04, 0);
  box(head, 0.16, 0.13, 0.18, dark, 0, -0.02, 0.2);
  box(head, 0.06, 0.05, 0.05, 0x111111, 0, 0.03, 0.3);
  box(head, 0.08, 0.14, 0.06, dark, 0.1, 0.22, -0.04).rotation.z = -0.3;
  box(head, 0.08, 0.14, 0.06, dark, -0.1, 0.22, -0.04).rotation.z = 0.3;
  const tail = pivot(trunk, 0, 0.1, -0.36);
  box(tail, 0.07, 0.07, 0.32, tan, 0, 0.06, -0.14).rotation.x = -0.7;
  const legs = [];
  for (const [x, z] of [[0.11, 0.25], [-0.11, 0.25], [0.11, -0.25], [-0.11, -0.25]]) {
    const l = pivot(body, x, 0.32, z); box(l, 0.09, 0.32, 0.09, tan, 0, -0.16, 0); box(l, 0.1, 0.06, 0.12, light, 0, -0.3, 0.02); legs.push(l);
  }
  return { root, body, trunk, head, tail, legs };
}

export function makeSlime() {
  const root = new THREE.Group(), mats = [];
  const body = pivot(root, 0, 0, 0);
  const geo = new THREE.IcosahedronGeometry(0.5, 1);
  const m = new THREE.Mesh(geo, lambert(0x3f9fb2, { flatShading: true })); mats.push(m.material);
  m.scale.set(1, 0.78, 1); m.position.y = 0.38; m.castShadow = true; body.add(m);
  const top = new THREE.Mesh(geo, lambert(0x8fd8d8, { flatShading: true })); mats.push(top.material);
  top.scale.set(0.45, 0.25, 0.45); top.position.set(-0.12, 0.68, -0.05); body.add(top);
  box(body, 0.1, 0.14, 0.05, 0x101418, 0.14, 0.45, 0.42, mats);
  box(body, 0.1, 0.14, 0.05, 0x101418, -0.14, 0.45, 0.42, mats);
  return { root, body, mats };
}

export function makeBoar(boss = false) {
  const root = new THREE.Group(), body = pivot(root, 0, 0, 0), mats = [];
  const hide = boss ? 0x5a5249 : 0x4b3326, ridge = boss ? 0x3d6b34 : 0x6b4a33, snout = boss ? 0x8a7a70 : 0xa87a6a;
  const trunk = pivot(body, 0, 0.62, 0);
  box(trunk, 0.86, 0.68, 1.3, hide, 0, 0, 0, mats);
  box(trunk, 0.5, 0.2, 1.1, ridge, 0, 0.4, -0.05, mats);
  if (boss) {
    for (let k = 0; k < 5; k++) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.42, 4), lambert(0xc9c0a6)); mats.push(c.material);
      c.position.set((k % 2 ? 0.16 : -0.16), 0.66, 0.45 - k * 0.24); c.rotation.x = -0.4; c.castShadow = true; trunk.add(c);
    }
    box(trunk, 0.9, 0.12, 0.6, 0x4f8a3a, 0, 0.36, -0.35, mats);
  }
  const head = pivot(trunk, 0, 0.02, 0.72);
  box(head, 0.6, 0.54, 0.5, hide, 0, 0, 0, mats);
  box(head, 0.36, 0.28, 0.2, snout, 0, -0.08, 0.32, mats);
  box(head, 0.06, 0.2, 0.06, 0xf0ead8, 0.16, 0.0, 0.34, mats).rotation.z = 0.3;
  box(head, 0.06, 0.2, 0.06, 0xf0ead8, -0.16, 0.0, 0.34, mats).rotation.z = -0.3;
  const eyeC = boss ? 0xffb030 : 0x16100c;
  const eyes = [box(head, 0.09, 0.07, 0.04, eyeC, 0.18, 0.12, 0.25, mats), box(head, 0.09, 0.07, 0.04, eyeC, -0.18, 0.12, 0.25, mats)];
  box(head, 0.12, 0.16, 0.08, hide, 0.22, 0.3, -0.12, mats); box(head, 0.12, 0.16, 0.08, hide, -0.22, 0.3, -0.12, mats);
  const legs = [];
  for (const [x, z] of [[0.28, 0.42], [-0.28, 0.42], [0.28, -0.42], [-0.28, -0.42]]) {
    const l = pivot(body, x, 0.36, z); box(l, 0.18, 0.38, 0.2, hide, 0, -0.18, 0, mats); box(l, 0.19, 0.08, 0.21, 0x2a1d16, 0, -0.34, 0, mats); legs.push(l);
  }
  if (boss) root.scale.setScalar(2.3);
  return { root, body, trunk, head, legs, eyes, mats };
}

export function makeHermit() {
  const root = new THREE.Group();
  const robe = 0x5c6a3c, robeD = 0x45512c, skin = 0xd9a882, beard = 0xe8e4da;
  box(root, 0.7, 0.3, 0.8, robeD, 0, 0.15, 0.15);           // folded legs
  box(root, 0.62, 0.7, 0.44, robe, 0, 0.6, -0.05);
  box(root, 0.34, 0.32, 0.32, skin, 0, 1.1, 0);
  box(root, 0.3, 0.26, 0.1, beard, 0, 0.98, 0.17);
  const hood = box(root, 0.46, 0.38, 0.44, robeD, 0, 1.18, -0.05);
  box(root, 0.06, 0.06, 0.04, 0x1a1410, 0.08, 1.14, 0.17); box(root, 0.06, 0.06, 0.04, 0x1a1410, -0.08, 1.14, 0.17);
  box(root, 0.07, 1.9, 0.07, 0x6b4a2c, 0.42, 0.9, 0.25).rotation.z = 0.12;
  box(root, 0.16, 0.16, 0.16, 0x7fd0d8, 0.53, 1.86, 0.25);
  return { root, hood };
}

export function makeCampfire() {
  const root = new THREE.Group();
  const logM = 0x5a3a24;
  box(root, 1.0, 0.16, 0.18, logM, 0, 0.1, 0).rotation.y = 0.5;
  box(root, 1.0, 0.16, 0.18, logM, 0, 0.12, 0).rotation.y = -0.6;
  for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; box(root, 0.22, 0.16, 0.22, 0x77736a, Math.cos(a) * 0.62, 0.08, Math.sin(a) * 0.62).rotation.y = a; }
  const flames = [];
  const fm = [new THREE.MeshBasicMaterial({ color: 0xff7a1a }), new THREE.MeshBasicMaterial({ color: 0xffc23a }), new THREE.MeshBasicMaterial({ color: 0xfff0a0 })];
  for (let k = 0; k < 3; k++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.28 - k * 0.08, 0.7 - k * 0.15, 5), fm[k]);
    f.position.y = 0.4 - k * 0.04; root.add(f); flames.push(f);
  }
  const light = new THREE.PointLight(0xff9a40, 6, 9, 1.6); light.position.y = 0.9; root.add(light);
  return { root, flames, light };
}

export function makeTent() {
  const root = new THREE.Group();
  const a = box(root, 2.0, 0.08, 1.6, 0x9a8a66, 0, 0.62, 0.45); a.rotation.x = 0.85;
  const b = box(root, 2.0, 0.08, 1.6, 0x8a7a58, 0, 0.62, -0.45); b.rotation.x = -0.85;
  box(root, 0.07, 1.3, 0.07, 0x5a3c22, 0.98, 0.65, 0); box(root, 0.07, 1.3, 0.07, 0x5a3c22, -0.98, 0.65, 0);
  return { root };
}

export function makeRunestone() {
  const root = new THREE.Group();
  const stone = lambert(0x8a857a, { flatShading: true });
  const s = new THREE.Mesh(boxG, stone); s.scale.set(0.9, 2.2, 0.55); s.position.y = 1.1; s.castShadow = s.receiveShadow = true; root.add(s);
  const cap = new THREE.Mesh(boxG, stone); cap.scale.set(0.7, 0.3, 0.5); cap.position.y = 2.35; cap.rotation.z = 0.15; cap.castShadow = true; root.add(cap);
  const runeMat = new THREE.MeshBasicMaterial({ color: 0x2a3a40 });
  const rune = new THREE.Group(); rune.position.set(0, 1.25, 0.29); root.add(rune);
  for (const [w, h, x, y] of [[0.08, 0.8, 0, 0], [0.4, 0.08, 0, 0.2], [0.08, 0.3, -0.16, -0.12], [0.08, 0.3, 0.16, -0.25]]) {
    const r = new THREE.Mesh(boxG, runeMat); r.scale.set(w, h, 0.03); r.position.set(x, y, 0); rune.add(r);
  }
  return { root, runeMat };
}

export function makeStandingStone(h) {
  const root = new THREE.Group();
  const s = new THREE.Mesh(boxG, lambert(0x7d796f, { flatShading: true })); s.scale.set(0.7, h, 0.5); s.position.y = h / 2; s.rotation.z = (Math.random() - 0.5) * 0.15;
  s.castShadow = s.receiveShadow = true; root.add(s);
  return { root };
}

export function makeChest() {
  const root = new THREE.Group();
  const wood = 0x7a4a26, band = 0xd4b050;
  box(root, 1.0, 0.55, 0.7, wood, 0, 0.28, 0);
  box(root, 1.04, 0.08, 0.74, band, 0, 0.5, 0);
  const lid = pivot(root, 0, 0.55, -0.35);
  box(lid, 1.0, 0.25, 0.7, wood, 0, 0.12, 0.35);
  box(lid, 1.04, 0.06, 0.74, band, 0, 0.2, 0.35);
  box(lid, 0.14, 0.18, 0.06, band, 0, 0.02, 0.72);
  return { root, lid };
}

export function makeGate() {
  const root = new THREE.Group();
  const st = 0x948e82, stD = 0x777166;
  box(root, 1.3, 4.2, 1.6, st, -2.75, 2.1, 0); box(root, 1.3, 4.2, 1.6, st, 2.75, 2.1, 0);
  box(root, 6.9, 0.9, 1.7, stD, 0, 4.55, 0);
  box(root, 1.6, 0.5, 1.8, st, 0, 5.1, 0);
  const keyhole = box(root, 0.3, 0.3, 0.05, 0xd4b050, 1.9, 1.6, 0.83);
  const bars = pivot(root, 0, 0, 0);
  for (let k = -2; k <= 2; k++) box(bars, 0.14, 4.0, 0.14, 0x3a3a40, k * 0.85, 2.0, 0);
  box(bars, 4.3, 0.14, 0.16, 0x3a3a40, 0, 1.0, 0); box(bars, 4.3, 0.14, 0.16, 0x3a3a40, 0, 3.0, 0);
  return { root, bars, keyhole };
}

export function makePickup(kind) {
  const root = new THREE.Group();
  if (kind === 'heart' || kind === 'container') {
    const c = kind === 'container' ? 0xff6080 : 0xe8443a, s = kind === 'container' ? 1.6 : 1;
    const m = new THREE.MeshBasicMaterial({ color: c });
    for (const [x, y, w, h] of [[-0.09, 0.08, 0.16, 0.14], [0.09, 0.08, 0.16, 0.14], [0, -0.02, 0.3, 0.12], [0, -0.1, 0.18, 0.08], [0, -0.16, 0.08, 0.06]]) {
      const b = new THREE.Mesh(boxG, m); b.scale.set(w * s, h * s, 0.08 * s); b.position.set(x * s, y * s, 0); root.add(b);
    }
    if (kind === 'container') { const g = new THREE.Mesh(boxG, new THREE.MeshBasicMaterial({ color: 0xffe08a })); g.scale.set(0.06, 0.06, 0.1); g.position.set(-0.12, 0.16, 0.02); root.add(g); }
  } else if (kind === 'key') {
    const m = new THREE.MeshBasicMaterial({ color: 0xffd34a });
    for (const [x, y, w, h] of [[0, 0.18, 0.22, 0.22], [0, -0.06, 0.07, 0.36], [0.08, -0.18, 0.12, 0.06], [0.08, -0.08, 0.1, 0.05]]) {
      const b = new THREE.Mesh(boxG, m); b.scale.set(w, h, 0.07); b.position.set(x, y, 0); root.add(b);
    }
  } else {
    const color = kind === 'gem5' ? 0x4aa8ff : kind === 'gem20' ? 0xff4a6a : 0x5ae070;
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), new THREE.MeshBasicMaterial({ color }));
    m.scale.set(0.75, 1.3, 0.75); root.add(m);
    const hi = new THREE.Mesh(boxG, new THREE.MeshBasicMaterial({ color: 0xffffff })); hi.scale.set(0.05, 0.08, 0.05); hi.position.set(-0.05, 0.08, 0.1); root.add(hi);
  }
  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return root;
}
