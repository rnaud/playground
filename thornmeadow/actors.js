// Thornmeadow — characters and set pieces, built from boxes (rounded in hi-res).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { lambert, stoneMaterial, LOOK, haloTexture } from './world.js?v=20261206b';
import { SHAPES } from './pixel.js?v=20261206b';

const boxG = new THREE.BoxGeometry(1, 1, 1);
const cache = new Map();
function shared(hex) { if (!cache.has(hex)) cache.set(hex, lambert(hex)); return cache.get(hex); }

// box(parent, w,h,d, color, x,y,z, mats?) — mats: array to collect unique materials (for hit flashes)
// hi-res: every box is a rounded box of its own size (corners about a third of its thinnest side), so the dog,
// the enemies, the villagers and the props lose their hard edges without thin parts getting squashed
const roundCache = new Map();
function roundedBox(w, h, d) {
  const k = `${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)}`;
  if (!roundCache.has(k)) roundCache.set(k, new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.32));
  return roundCache.get(k);
}
// hi-res: swap every scaled unit box under root for a rounded box of that size (stones, runes, pickups)
function roundify(root) {
  if (SHAPES) root.traverse((m) => { if (m.isMesh && m.geometry === boxG) { m.geometry = roundedBox(m.scale.x, m.scale.y, m.scale.z); m.scale.set(1, 1, 1); } });
  return root;
}
export function box(parent, w, h, d, color, x = 0, y = 0, z = 0, mats) {
  const m = new THREE.Mesh(SHAPES ? roundedBox(w, h, d) : boxG, mats ? lambert(color) : shared(color));
  if (mats) mats.push(m.material);
  if (!SHAPES) m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}
function pivot(parent, x, y, z) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }

// hi-res: the hero is rebuilt from rounded shapes on the same pivots, so every animation and hit flash still works
function part(parent, geo, color, x, y, z, mats, o = {}) {
  const m = new THREE.Mesh(geo, lambert(color, o.flat ? { flatShading: true } : {})); mats.push(m.material);
  m.position.set(x, y, z); if (o.rot) m.rotation.set(...o.rot); if (o.sc) m.scale.set(...o.sc);
  m.castShadow = m.receiveShadow = true; parent.add(m); return m;
}
const rbox = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
const capsule = (r, len) => new THREE.CapsuleGeometry(r, len, 4, 12);
function makeHeroHi() {
  const root = new THREE.Group(), body = pivot(root, 0, 0, 0), mats = [];
  const trousers = 0x4a6891, boot = 0x4a3c30, tunic = 0x6b5a46, collar = 0xe6d6b2, glove = 0x5a3c26, skin = 0xc89a74;
  const steel = 0x838991, shine = 0xd6dade, steelD = 0x50565e, cape = 0xc99a2e, capeD = 0xa77a22;
  const legL = pivot(body, 0.13, 0.58, 0), legR = pivot(body, -0.13, 0.58, 0);
  for (const l of [legL, legR]) {
    part(l, capsule(0.105, 0.16), trousers, 0, -0.17, 0, mats);
    part(l, rbox(0.23, 0.22, 0.3, 0.08), boot, 0, -0.47, 0.03, mats);
  }
  const torso = pivot(body, 0, 0.58, 0);
  part(torso, rbox(0.54, 0.58, 0.36, 0.14), tunic, 0, 0.28, 0, mats);
  part(torso, rbox(0.57, 0.08, 0.38, 0.035), 0x3a2a1c, 0, 0.04, 0, mats);
  part(torso, rbox(0.1, 0.08, 0.03, 0.015), 0xc8a040, 0, 0.04, 0.19, mats);   // buckle
  part(torso, new THREE.TorusGeometry(0.15, 0.055, 8, 20), collar, 0, 0.57, 0.01, mats, { rot: [Math.PI / 2, 0, 0], sc: [1.25, 1, 1] });
  // cape: a rounded mantle over the shoulders and a curved panel that flares down the back
  part(torso, rbox(0.64, 0.16, 0.42, 0.08), cape, 0, 0.5, -0.03, mats);
  const capeP = pivot(torso, 0, 0.56, -0.2);
  const panel = new THREE.CylinderGeometry(0.3, 0.37, 0.66, 18, 1, true, Math.PI - 1.0, 2.0); panel.translate(0, -0.33, 0.2);
  part(capeP, panel, cape, 0, 0, 0, mats).material.side = THREE.DoubleSide;
  const hem = new THREE.CylinderGeometry(0.37, 0.4, 0.22, 18, 1, true, Math.PI - 1.0, 2.0); hem.translate(0, -0.77, 0.2);
  part(capeP, hem, capeD, 0, 0, 0, mats).material.side = THREE.DoubleSide;
  // head: a rounded face under a domed steel helmet with a rim, a bright crown, nasal and cheek guards
  const head = pivot(torso, 0, 0.62, 0);
  part(head, new THREE.SphereGeometry(0.165, 20, 14), skin, 0, 0.15, 0.01, mats, { sc: [1, 0.95, 0.95] });
  for (const x of [0.06, -0.06]) part(head, new THREE.SphereGeometry(0.024, 8, 6), 0x241e1a, x, 0.17, 0.165, mats);
  part(head, new THREE.SphereGeometry(0.235, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), steel, 0, 0.24, 0, mats, { sc: [1, 1.1, 1] });
  part(head, new THREE.TorusGeometry(0.228, 0.032, 8, 28), steelD, 0, 0.245, 0, mats, { rot: [Math.PI / 2, 0, 0] });
  part(head, new THREE.SphereGeometry(0.09, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), shine, -0.03, 0.43, -0.02, mats, { sc: [1, 0.45, 1] });
  part(head, rbox(0.05, 0.17, 0.045, 0.02), steelD, 0, 0.17, 0.2, mats);
  for (const x of [0.2, -0.2]) part(head, rbox(0.05, 0.19, 0.26, 0.025), steelD, x, 0.14, 0.04, mats);
  const armL = pivot(torso, 0.36, 0.5, 0), armR = pivot(torso, -0.36, 0.5, 0);
  armL.rotation.order = armR.rotation.order = 'YXZ';
  for (const a of [armL, armR]) { part(a, capsule(0.085, 0.26), tunic, 0, -0.2, 0, mats); part(a, new THREE.SphereGeometry(0.095, 14, 10), glove, 0, -0.46, 0, mats); }
  // the shield: a smooth disc, a round rim, two iron bands and a domed boss
  const shieldG = pivot(torso, 0.1, 0.22, 0.3);
  part(shieldG, new THREE.CylinderGeometry(0.46, 0.46, 0.07, 40), 0x521d14, 0, 0, 0, mats, { rot: [Math.PI / 2, 0, 0] });
  part(shieldG, new THREE.TorusGeometry(0.46, 0.035, 8, 40), 0x2c1812, 0, 0, 0, mats);
  for (const y of [0.16, -0.16]) part(shieldG, rbox(Math.sqrt(0.46 * 0.46 - y * y) * 2 - 0.04, 0.05, 0.02, 0.01), 0x3e1610, 0, y, 0.04, mats);
  part(shieldG, new THREE.SphereGeometry(0.085, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0xd2d2d0, 0, 0, 0.035, mats, { rot: [Math.PI / 2, 0, 0] });
  // sword: wrapped grip, a rounded guard, a bevelled blade with a point
  const sword = pivot(armR, 0, -0.48, 0.02);
  part(sword, capsule(0.03, 0.1), 0x3a2618, 0, -0.02, 0, mats);
  part(sword, new THREE.SphereGeometry(0.04, 10, 8), 0x8a8e94, 0, 0.07, 0, mats);
  part(sword, rbox(0.28, 0.05, 0.07, 0.022), 0x8a8e94, 0, -0.11, 0, mats);
  const blade = new THREE.CylinderGeometry(0.05, 0.055, 0.78, 4, 1); blade.rotateY(Math.PI / 4);
  part(sword, blade, 0x8e949c, 0, -0.53, 0, mats, { flat: true, sc: [1, 1, 0.4] });
  const tip = new THREE.ConeGeometry(0.05, 0.16, 4); tip.rotateY(Math.PI / 4); tip.rotateX(Math.PI);
  part(sword, tip, 0x8e949c, 0, -1.0, 0, mats, { flat: true, sc: [1, 1, 0.4] });
  return { root, body, torso, head, legL, legR, armL, armR, shieldG, sword, cape: capeP, mats };
}

export function makeHero() {
  if (SHAPES) return makeHeroHi();
  // Matches the reference: steel helmet with a bright crown, big dark-red round shield carried in front,
  // mustard cape streaming behind, blue trousers, sword resting upright on the shoulder.
  const root = new THREE.Group(), body = pivot(root, 0, 0, 0), mats = [];
  const trousers = 0x4a6891, boot = 0x4a3c30, tunic = 0x6b5a46, collar = 0xe6d6b2, glove = 0x5a3c26;
  const steel = 0x838991, shine = 0xd6dade, steelD = 0x50565e, cape = 0xc99a2e, capeD = 0xa77a22;
  const legL = pivot(body, 0.13, 0.58, 0), legR = pivot(body, -0.13, 0.58, 0);
  for (const l of [legL, legR]) {
    box(l, 0.22, 0.32, 0.25, trousers, 0, -0.16, 0, mats);
    box(l, 0.24, 0.26, 0.28, boot, 0, -0.45, 0.02, mats);
  }
  const torso = pivot(body, 0, 0.58, 0);
  box(torso, 0.54, 0.56, 0.34, tunic, 0, 0.28, 0, mats);
  box(torso, 0.56, 0.08, 0.36, 0x3a2a1c, 0, 0.04, 0, mats);
  box(torso, 0.48, 0.1, 0.36, collar, 0, 0.58, 0.01, mats);
  // cape: a mantle over the shoulders and a long panel down the back
  box(torso, 0.62, 0.14, 0.4, cape, 0, 0.52, -0.03, mats);
  const capeP = pivot(torso, 0, 0.56, -0.2);
  box(capeP, 0.6, 0.62, 0.06, cape, 0, -0.31, 0, mats);
  box(capeP, 0.62, 0.24, 0.06, capeD, 0, -0.72, 0, mats);
  // head: face in the helmet's shadow, steel cap with a shiny crown, nasal and cheek guards
  const head = pivot(torso, 0, 0.62, 0);
  box(head, 0.32, 0.28, 0.3, 0xc89a74, 0, 0.14, 0, mats);
  box(head, 0.26, 0.12, 0.04, 0x3a342e, 0, 0.2, 0.15, mats);
  box(head, 0.42, 0.24, 0.42, steel, 0, 0.34, 0, mats);
  box(head, 0.34, 0.1, 0.34, steel, 0, 0.5, 0, mats);
  box(head, 0.2, 0.07, 0.2, shine, 0, 0.58, -0.02, mats);
  box(head, 0.06, 0.18, 0.05, steelD, 0, 0.18, 0.2, mats);
  box(head, 0.06, 0.2, 0.3, steelD, 0.2, 0.14, 0.04, mats);
  box(head, 0.06, 0.2, 0.3, steelD, -0.2, 0.14, 0.04, mats);
  const armL = pivot(torso, 0.36, 0.5, 0), armR = pivot(torso, -0.36, 0.5, 0);
  armL.rotation.order = armR.rotation.order = 'YXZ';
  for (const a of [armL, armR]) { box(a, 0.16, 0.42, 0.18, tunic, 0, -0.2, 0, mats); box(a, 0.16, 0.14, 0.18, glove, 0, -0.46, 0, mats); }
  // the shield rides in front of the torso
  const shieldG = pivot(torso, 0.1, 0.22, 0.3);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.08, 12), lambert(0x521d14)); disc.rotation.x = Math.PI / 2; disc.castShadow = true; shieldG.add(disc); mats.push(disc.material);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.49, 0.49, 0.05, 12), lambert(0x2c1812)); rim.rotation.x = Math.PI / 2; rim.position.z = -0.02; shieldG.add(rim); mats.push(rim.material);
  box(shieldG, 0.7, 0.05, 0.02, 0x3e1610, 0, 0.16, 0.045, mats);
  box(shieldG, 0.7, 0.05, 0.02, 0x3e1610, 0, -0.16, 0.045, mats);
  box(shieldG, 0.13, 0.13, 0.08, 0xd2d2d0, 0, 0, 0.06, mats);
  // sword: blade continues the arm when swinging; rotated to rest upright when idle
  const sword = pivot(armR, 0, -0.48, 0.02);
  box(sword, 0.06, 0.16, 0.06, 0x3a2618, 0, -0.02, 0, mats);
  box(sword, 0.28, 0.05, 0.07, 0x8a8e94, 0, -0.11, 0, mats);
  box(sword, 0.07, 0.9, 0.035, 0x5c6168, 0, -0.58, 0, mats);
  box(sword, 0.03, 0.88, 0.04, 0x8e949c, 0.02, -0.58, 0, mats);
  return { root, body, torso, head, legL, legR, armL, armR, shieldG, sword, cape: capeP, mats };
}

export function makeDog() {
  // A long, low, coyote-like dog: sandy back, brown flanks, dark legs, darker head, drooping tail.
  const root = new THREE.Group(), body = pivot(root, 0, 0, 0);
  const flank = 0x84674a, back = 0xc2a882, dark = 0x54402e, headC = 0x7a5c40, muzzle = 0xc8b08e;
  const trunk = pivot(body, 0, 0.46, 0);
  box(trunk, 0.28, 0.3, 0.84, flank);
  box(trunk, 0.24, 0.08, 0.76, back, 0, 0.17, -0.02);
  box(trunk, 0.24, 0.08, 0.6, dark, 0, -0.15, -0.04);
  box(trunk, 0.24, 0.2, 0.16, 0xb39a78, 0, 0.0, 0.38);
  const head = pivot(trunk, 0, 0.12, 0.44);
  box(head, 0.17, 0.2, 0.16, flank, 0, 0.04, 0.02).rotation.x = -0.5;
  box(head, 0.23, 0.2, 0.24, headC, 0, 0.14, 0.12);
  box(head, 0.12, 0.1, 0.2, muzzle, 0, 0.09, 0.3);
  box(head, 0.05, 0.05, 0.04, 0x141010, 0, 0.12, 0.41);
  box(head, 0.07, 0.16, 0.05, dark, 0.08, 0.3, 0.06);
  box(head, 0.07, 0.16, 0.05, dark, -0.08, 0.3, 0.06);
  const tail = pivot(trunk, 0, 0.06, -0.42);
  const t1 = pivot(tail, 0, 0, 0); t1.rotation.x = -0.75;
  box(t1, 0.08, 0.08, 0.26, flank, 0, 0, -0.13);
  box(t1, 0.07, 0.07, 0.18, dark, 0, 0, -0.34);
  const legs = [];
  for (const [x, z] of [[0.09, 0.3], [-0.09, 0.3], [0.09, -0.3], [-0.09, -0.3]]) {
    const l = pivot(body, x, 0.4, z); box(l, 0.08, 0.26, 0.09, flank, 0, -0.13, 0); box(l, 0.07, 0.16, 0.08, dark, 0, -0.33, 0.01); legs.push(l);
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
  // firelight strong enough to paint the tent, grass and trunks around it, and a soft halo round the flames
  const light = new THREE.PointLight(0xff8a30, 16, 17, 1.25); light.position.y = 1.1; root.add(light);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture(), color: 0xff9a40, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  halo.scale.set(3.2, 3.2, 1); halo.position.y = 0.7; root.add(halo);
  return { root, flames, light, halo };
}

export function makeTent() {
  const root = new THREE.Group();
  const a = box(root, 2.0, 0.08, 1.6, LOOK.tent[0], 0, 0.62, 0.45); a.rotation.x = 0.85;
  const b = box(root, 2.0, 0.08, 1.6, LOOK.tent[1], 0, 0.62, -0.45); b.rotation.x = -0.85;
  box(root, 0.07, 1.3, 0.07, 0x5a3c22, 0.98, 0.65, 0); box(root, 0.07, 1.3, 0.07, 0x5a3c22, -0.98, 0.65, 0);
  // gable ends, so it reads as a tent from the side: canvas triangles, the front one with a dark open door
  const tri = (w, h) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -w, 0, 0, w, 0, h, 0], 3)); g.computeVertexNormals(); return g; };
  for (const sx of [1, -1]) {
    const g = new THREE.Mesh(tri(1.02, 1.24), new THREE.MeshLambertMaterial({ color: LOOK.tent[1], side: THREE.DoubleSide })); g.position.set(sx * 0.99, 0, 0); g.castShadow = true; root.add(g);
  }
  const door = new THREE.Mesh(tri(0.42, 0.86), new THREE.MeshBasicMaterial({ color: 0x120c0a, side: THREE.DoubleSide })); door.position.set(1.0, 0, 0); root.add(door);
  return { root };
}

export function makeRunestone() {
  const root = new THREE.Group();
  const stone = stoneMaterial(0x958f84);
  const s = new THREE.Mesh(boxG, stone); s.scale.set(0.9, 2.2, 0.55); s.position.y = 1.1; s.castShadow = s.receiveShadow = true; root.add(s);
  const cap = new THREE.Mesh(boxG, stone); cap.scale.set(0.7, 0.3, 0.5); cap.position.y = 2.35; cap.rotation.z = 0.15; cap.castShadow = true; root.add(cap);
  const runeMat = new THREE.MeshBasicMaterial({ color: 0x2a3a40 });
  const rune = new THREE.Group(); rune.position.set(0, 1.25, 0.29); root.add(rune);
  for (const [w, h, x, y] of [[0.08, 0.8, 0, 0], [0.4, 0.08, 0, 0.2], [0.08, 0.3, -0.16, -0.12], [0.08, 0.3, 0.16, -0.25]]) {
    const r = new THREE.Mesh(boxG, runeMat); r.scale.set(w, h, 0.03); r.position.set(x, y, 0); rune.add(r);
  }
  roundify(root);
  return { root, runeMat };
}

export function makeStandingStone(h) {
  const root = new THREE.Group();
  const s = new THREE.Mesh(boxG, stoneMaterial(0x8a8579)); s.scale.set(0.7, h, 0.5); s.position.y = h / 2; s.rotation.z = (Math.random() - 0.5) * 0.15;
  s.castShadow = s.receiveShadow = true; root.add(s);
  roundify(root);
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

// hi-res: a bevelled heart and a proper key in place of the pixel sprites built from little cubes
let heartGeo = null;
function heartGeometry() {
  if (heartGeo) return heartGeo;
  const h = new THREE.Shape();   // drawn point-down, about 0.34 wide
  h.moveTo(0, -0.17); h.bezierCurveTo(-0.06, -0.1, -0.17, -0.03, -0.17, 0.06); h.bezierCurveTo(-0.17, 0.13, -0.12, 0.17, -0.08, 0.17);
  h.bezierCurveTo(-0.04, 0.17, -0.01, 0.15, 0, 0.11); h.bezierCurveTo(0.01, 0.15, 0.04, 0.17, 0.08, 0.17);
  h.bezierCurveTo(0.12, 0.17, 0.17, 0.13, 0.17, 0.06); h.bezierCurveTo(0.17, -0.03, 0.06, -0.1, 0, -0.17);
  heartGeo = new THREE.ExtrudeGeometry(h, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 4, curveSegments: 20 });
  heartGeo.translate(0, 0, -0.02);
  return heartGeo;
}
const glowLambert = (c, k = 0.55) => new THREE.MeshLambertMaterial({ color: c, emissive: new THREE.Color(c).multiplyScalar(k) });
function makePickupHi(kind, root) {
  if (kind === 'heart' || kind === 'container') {
    const c = kind === 'container' ? 0xff6080 : 0xe8443a, s = kind === 'container' ? 1.6 : 1;
    const m = new THREE.Mesh(heartGeometry(), glowLambert(c)); m.scale.setScalar(s); root.add(m);
    if (kind === 'container') { const g = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe08a })); g.position.set(-0.13, 0.16, 0.07); root.add(g); }
    return true;
  }
  if (kind === 'key') {
    const m = glowLambert(0xffd34a, 0.45);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.032, 10, 24), m); ring.position.y = 0.18; root.add(ring);
    const shaft = new THREE.Mesh(roundedBox(0.065, 0.36, 0.065), m); shaft.position.y = -0.06; root.add(shaft);
    for (const [y, w] of [[-0.18, 0.13], [-0.09, 0.1]]) { const t = new THREE.Mesh(roundedBox(w, 0.055, 0.06), m); t.position.set(w / 2, y, 0); root.add(t); }
    return true;
  }
  return false;
}
export function makePickup(kind) {
  const root = new THREE.Group();
  if (SHAPES && makePickupHi(kind, root)) {
    // (built above)
  } else if (kind === 'heart' || kind === 'container') {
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
  } else if (kind === 'bow') {
    const b = makeBow(); b.scale.setScalar(1.1); root.add(b);
  } else if (kind === 'arrows') {
    for (let k = -1; k <= 1; k++) { const a = makeArrow(); a.scale.setScalar(0.7); a.rotation.x = -Math.PI / 2 + 0.2; a.position.x = k * 0.07; root.add(a); }
  } else {
    // complementary to the meadow, lit from within, with a dark outline shell (see LOOK in world.js)
    const color = new THREE.Color(LOOK.gems[kind === 'gem5' ? 1 : kind === 'gem20' ? 2 : 0]).multiplyScalar(LOOK.gemOutline ? 1.5 : 1);
    const k = LOOK.gemOutline ? 1.25 : 1;
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), new THREE.MeshBasicMaterial({ color }));
    m.scale.set(0.75 * k, 1.3 * k, 0.75 * k); root.add(m);
    if (LOOK.gemOutline) { const o = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), new THREE.MeshBasicMaterial({ color: 0x140c24, side: THREE.BackSide })); m.add(o); }
    const hi = SHAPES ? new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })) : new THREE.Mesh(boxG, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    if (SHAPES) hi.scale.set(1, 1.4, 1); else hi.scale.set(0.05, 0.08, 0.05);
    hi.position.set(-0.05, 0.08, 0.1); root.add(hi);
  }
  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  roundify(root);
  return root;
}

// ---------- goblins, mole, wasps, the matriarch, the peddler, shrine pieces ----------
export function makeGoblin(kind = 'spear') {
  // small hunched goblins: grey-green skin, leather, a hood; spearmen carry a round wooden shield
  const root = new THREE.Group(), body = pivot(root, 0, 0, 0), mats = [];
  const skin = 0x7f9a5a, skinD = 0x5e7444, leather = kind === 'chief' ? 0x6a2a22 : 0x6b4a2e, cloth = kind === 'archer' ? 0x4a5a3a : 0x5a4636;
  const legL = pivot(body, 0.11, 0.42, 0), legR = pivot(body, -0.11, 0.42, 0);
  for (const l of [legL, legR]) { box(l, 0.16, 0.26, 0.18, cloth, 0, -0.13, 0, mats); box(l, 0.18, 0.14, 0.24, 0x3a2a1e, 0, -0.34, 0.03, mats); }
  const torso = pivot(body, 0, 0.42, 0);
  box(torso, 0.46, 0.44, 0.3, leather, 0, 0.22, 0, mats);
  box(torso, 0.48, 0.07, 0.32, 0x2e2018, 0, 0.04, 0, mats);
  const head = pivot(torso, 0, 0.44, 0.04);
  box(head, 0.36, 0.3, 0.32, skin, 0, 0.15, 0, mats);
  box(head, 0.1, 0.08, 0.1, skinD, 0, 0.1, 0.19, mats);                       // nose
  box(head, 0.06, 0.05, 0.03, 0xffd040, 0.09, 0.2, 0.165, mats); box(head, 0.06, 0.05, 0.03, 0xffd040, -0.09, 0.2, 0.165, mats);
  box(head, 0.16, 0.08, 0.06, skin, 0.24, 0.2, -0.02, mats).rotation.z = -0.4; // ears
  box(head, 0.16, 0.08, 0.06, skin, -0.24, 0.2, -0.02, mats).rotation.z = 0.4;
  if (kind === 'chief') { box(head, 0.4, 0.1, 0.36, 0xc9b27a, 0, 0.34, 0, mats); for (const x of [-0.14, 0, 0.14]) box(head, 0.06, 0.16, 0.06, 0xe8e0c8, x, 0.45, 0, mats); }
  else box(head, 0.4, 0.14, 0.38, cloth, 0, 0.33, -0.03, mats);                 // hood
  const armL = pivot(torso, 0.3, 0.38, 0), armR = pivot(torso, -0.3, 0.38, 0);
  armL.rotation.order = armR.rotation.order = 'YXZ';
  for (const a of [armL, armR]) { box(a, 0.12, 0.34, 0.14, skin, 0, -0.16, 0, mats); }
  let weapon, shield = null;
  if (kind === 'archer') {
    weapon = pivot(armL, 0, -0.32, 0.08);
    box(weapon, 0.05, 0.9, 0.05, 0x6b4a2c, 0, 0, 0, mats);
    box(weapon, 0.02, 0.86, 0.02, 0xe8e0c8, 0, 0, -0.1, mats);
  } else {
    weapon = pivot(armR, 0, -0.32, 0);
    box(weapon, 0.05, 0.05, 1.7, 0x7a5a36, 0, 0, 0.45, mats);
    box(weapon, 0.1, 0.06, 0.22, 0xb8bcc2, 0, 0, 1.38, mats);
    shield = pivot(torso, 0.14, 0.2, 0.26);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.07, 9), lambert(kind === 'chief' ? 0x8a3a22 : 0x7a5a32)); disc.rotation.x = Math.PI / 2; disc.castShadow = true; shield.add(disc); mats.push(disc.material);
    box(shield, 0.1, 0.1, 0.06, 0x9a9a9a, 0, 0, 0.05, mats);
    box(shield, 0.56, 0.05, 0.02, 0x4a3420, 0, 0.1, 0.04, mats);
  }
  if (kind === 'chief') root.scale.setScalar(1.35);
  return { root, body, torso, head, legL, legR, armL, armR, weapon, shield, mats };
}

export function makeMole() {
  const root = new THREE.Group(), mats = [];
  const body = pivot(root, 0, 0, 0);
  const fur = 0x5a4434, furD = 0x3e2e24;
  box(body, 0.62, 0.5, 0.66, fur, 0, 0.3, 0, mats);
  box(body, 0.5, 0.12, 0.5, furD, 0, 0.58, -0.04, mats);
  box(body, 0.3, 0.24, 0.2, fur, 0, 0.36, 0.38, mats);
  box(body, 0.13, 0.1, 0.08, 0xe89aa8, 0, 0.36, 0.5, mats);
  box(body, 0.05, 0.04, 0.03, 0x101010, 0.09, 0.46, 0.47, mats); box(body, 0.05, 0.04, 0.03, 0x101010, -0.09, 0.46, 0.47, mats);
  for (const s of [1, -1]) { box(body, 0.2, 0.08, 0.22, 0xd8c8b0, s * 0.36, 0.2, 0.24, mats); }
  const mound = new THREE.Group(); root.add(mound);
  const mm = lambert(0x6e5a3e, { flatShading: true });
  for (let k = 0; k < 5; k++) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3 + (k === 0 ? 0.15 : 0), 0), mm);
    const a = k / 5 * Math.PI * 2; m.position.set(k ? Math.cos(a) * 0.32 : 0, 0.05, k ? Math.sin(a) * 0.32 : 0); m.scale.y = 0.55; m.castShadow = true; mound.add(m);
  }
  return { root, body, mound, mats };
}

export function makeWasp(big = false) {
  const root = new THREE.Group(), body = pivot(root, 0, 0, 0), mats = [];
  const y = 0xe8b830, k = 0x2a2218;
  box(body, 0.24, 0.22, 0.24, y, 0, 0, 0.16, mats);             // thorax
  box(body, 0.2, 0.2, 0.2, k, 0, 0.02, 0.36, mats);             // head
  box(body, 0.06, 0.06, 0.04, 0xff5030, 0.06, 0.06, 0.46, mats); box(body, 0.06, 0.06, 0.04, 0xff5030, -0.06, 0.06, 0.46, mats);
  const abd = pivot(body, 0, 0, 0.02);
  box(abd, 0.28, 0.26, 0.16, y, 0, -0.02, -0.1, mats);
  box(abd, 0.29, 0.27, 0.07, k, 0, -0.02, -0.2, mats);
  box(abd, 0.24, 0.22, 0.14, y, 0, -0.04, -0.3, mats);
  box(abd, 0.06, 0.06, 0.16, k, 0, -0.08, -0.44, mats);         // stinger
  const wm = new THREE.MeshBasicMaterial({ color: 0xe8f0f0, transparent: true, opacity: 0.75, side: THREE.DoubleSide });
  const wings = [];
  for (const s of [1, -1]) {
    const w = pivot(body, s * 0.1, 0.12, 0.18);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.2), wm); m.rotation.x = -Math.PI / 2; m.position.x = s * 0.22; w.add(m); wings.push(w);
  }
  if (big) {
    box(body, 0.3, 0.08, 0.06, 0xd04030, 0, 0.16, 0.36, mats);
    for (const x of [-0.1, 0, 0.1]) box(body, 0.05, 0.1, 0.05, 0xffd34a, x, 0.2, 0.34, mats);
    root.scale.setScalar(3);
  }
  return { root, body, abd, wings, mats };
}

export function makeHive() {
  const root = new THREE.Group(), mats = [];
  box(root, 0.8, 0.6, 0.8, 0x5b4130, 0, 0.3, 0, mats);           // stump
  box(root, 0.9, 0.08, 0.9, 0x7a5e44, 0, 0.62, 0, mats);
  const paper = [0xb8a888, 0x9c8e72, 0xc8b898];
  for (let k = 0; k < 4; k++) {
    const r = [0.42, 0.52, 0.48, 0.32][k];
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r, 0.26, 8), lambert(paper[k % 3], { flatShading: true }));
    c.position.y = 0.8 + k * 0.24; c.castShadow = true; root.add(c); mats.push(c.material);
  }
  box(root, 0.16, 0.12, 0.05, 0x1a1410, 0, 1.05, 0.48, mats);
  return { root, mats };
}

export function makeArrow() {
  const root = new THREE.Group();
  box(root, 0.03, 0.03, 0.62, 0x8a6a40);
  box(root, 0.05, 0.05, 0.1, 0xb8bcc2, 0, 0, 0.33);
  box(root, 0.12, 0.01, 0.12, 0xe8e0d0, 0, 0, -0.27);
  box(root, 0.01, 0.12, 0.12, 0xe8e0d0, 0, 0, -0.27);
  root.traverse((o) => { o.castShadow = true; });
  return root;
}

export function makeBow() {
  const g = new THREE.Group();
  box(g, 0.05, 0.5, 0.05, 0x7a5430, 0, 0.32, -0.08).rotation.x = 0.35;
  box(g, 0.05, 0.5, 0.05, 0x7a5430, 0, -0.32, -0.08).rotation.x = -0.35;
  box(g, 0.06, 0.16, 0.06, 0x3a2618, 0, 0, 0);
  box(g, 0.012, 1.1, 0.012, 0xe8e0c8, 0, 0, -0.2);
  return g;
}

export function makeStake(h) {
  const g = new THREE.Group();
  box(g, 0.2, h, 0.2, 0x6b4e32, 0, h / 2, 0);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.32, 4), lambert(0x8a6a44)); tip.position.y = h + 0.15; tip.castShadow = true; g.add(tip);
  return g;
}

export function makePlatform() {
  // a small lookout platform of planks on four legs
  const g = new THREE.Group();
  for (const [x, z] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) box(g, 0.16, 1.2, 0.16, 0x5b4130, x, 0.6, z);
  box(g, 1.8, 0.12, 1.8, 0x8a6a44, 0, 1.24, 0);
  for (const z of [-0.5, 0, 0.5]) box(g, 1.82, 0.02, 0.06, 0x5b4130, 0, 1.31, z);
  return g;
}

export function makePeddler() {
  const root = new THREE.Group();
  // cart with a striped awning
  const cart = new THREE.Group(); cart.position.set(1.3, 0, -0.4); root.add(cart);
  box(cart, 1.6, 0.5, 0.9, 0x7a5430, 0, 0.6, 0);
  for (const s of [1, -1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.08, 8), lambert(0x4a3420)); w.rotation.x = Math.PI / 2; w.position.set(0.5 * s, 0.34, 0.5); w.castShadow = true; cart.add(w); }
  box(cart, 0.08, 1.1, 0.08, 0x5b4130, 0.75, 1.4, 0.4); box(cart, 0.08, 1.1, 0.08, 0x5b4130, -0.75, 1.4, 0.4);
  for (let k = 0; k < 5; k++) box(cart, 0.34, 0.06, 1.2, k % 2 ? 0xe8e0c8 : 0xc0503a, -0.68 + k * 0.34, 1.98, 0.2).rotation.x = 0.25;
  box(cart, 0.3, 0.24, 0.3, 0xb84a3a, -0.4, 0.97, 0); box(cart, 0.26, 0.3, 0.26, 0x4a8ad0, 0.1, 1.0, -0.1); box(cart, 0.4, 0.14, 0.2, 0x8a6a44, 0.5, 0.92, 0.1);
  // the peddler: round hat, scarf, big pack
  const p = new THREE.Group(); root.add(p);
  box(p, 0.2, 0.5, 0.24, 0x3e4a6a, 0.11, 0.25, 0); box(p, 0.2, 0.5, 0.24, 0x3e4a6a, -0.11, 0.25, 0);
  box(p, 0.52, 0.56, 0.34, 0x8a5a7a, 0, 0.78, 0);
  box(p, 0.54, 0.1, 0.36, 0xe8c050, 0, 1.0, 0.01);
  box(p, 0.34, 0.32, 0.32, 0xe0b090, 0, 1.24, 0);
  box(p, 0.56, 0.06, 0.56, 0x5a3e2a, 0, 1.42, 0); box(p, 0.32, 0.18, 0.32, 0x5a3e2a, 0, 1.52, 0);
  box(p, 0.5, 0.6, 0.3, 0x7a6a48, 0, 0.9, -0.32);
  return { root, person: p };
}

export function makeEyeStone() {
  const root = new THREE.Group();
  const st = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.6, 0.6), lambert(0x8a857a, { flatShading: true })); st.position.y = 0.8; st.castShadow = st.receiveShadow = true; root.add(st);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.36, 0.05), new THREE.MeshBasicMaterial({ color: 0xf0ece0 })); lid.position.set(0, 1.15, 0.31); root.add(lid);
  const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 0.03), new THREE.MeshBasicMaterial({ color: 0xc03a2a })); pupil.position.set(0, 1.15, 0.34); root.add(pupil);
  const shut = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.08, 0.06), new THREE.MeshBasicMaterial({ color: 0x3a3630 })); shut.position.set(0, 1.15, 0.33); shut.visible = false; root.add(shut);
  return { root, lid, pupil, shut };
}

export function makeVineDoor() {
  // a low bramble gate: two short stone posts and a wall of thorny vines (kept low so it never hides the fight)
  const root = new THREE.Group();
  box(root, 1.1, 2.3, 1.3, 0x6e6a60, -2.6, 1.15, 0); box(root, 1.1, 2.3, 1.3, 0x6e6a60, 2.6, 1.15, 0);
  box(root, 1.3, 0.3, 1.5, 0x5e5a52, -2.6, 2.4, 0); box(root, 1.3, 0.3, 1.5, 0x5e5a52, 2.6, 2.4, 0);
  const vines = pivot(root, 0, 0, 0);
  const vm = [lambert(0x2e4a26), lambert(0x3e5e2e), lambert(0x5a3a2a)];
  for (let i = 0; i < 9; i++) {
    const v = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.1, 0.22), vm[i % 2]); v.position.set(-2 + i * 0.5, 1.05, (i % 2) * 0.12); v.rotation.z = (i % 3 - 1) * 0.15; v.castShadow = true; vines.add(v);
  }
  for (let k = 0; k < 14; k++) {
    const t = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.24, 4), vm[2]); t.position.set(-2 + Math.random() * 4, 0.3 + Math.random() * 1.6, 0.18); t.rotation.x = Math.PI / 2; vines.add(t);
  }
  return { root, vines };
}

// ---------- creatures for Survivors ----------
export function makeMushroom() {
  // a waddling puffcap: pale stem, wide red cap with white spots
  const root = new THREE.Group();
  box(root, 0.36, 0.42, 0.34, 0xf0e4c8, 0, 0.21, 0);
  box(root, 0.07, 0.07, 0.03, 0x1a1410, 0.08, 0.3, 0.17); box(root, 0.07, 0.07, 0.03, 0x1a1410, -0.08, 0.3, 0.17);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.6, 0.34, 8), lambert(0xe03a2a, { flatShading: true }));
  cap.position.y = 0.58; cap.castShadow = true; root.add(cap);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.34, 0.16, 8), lambert(0xe03a2a, { flatShading: true }));
  top.position.y = 0.82; root.add(top);
  for (const [x, z] of [[0.3, 0.2], [-0.25, 0.28], [0.05, -0.36], [-0.32, -0.12], [0.18, -0.05]]) box(root, 0.12, 0.05, 0.12, 0xffffff, x, 0.76, z);
  return { root };
}
export function makeWisp() {
  // a floating light with a tapering tail
  const root = new THREE.Group();
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), lambert(0xc8f8ff, { flatShading: true })); core.position.y = 0.2; root.add(core);
  for (let k = 1; k <= 3; k++) { const t = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22 - k * 0.05, 0), lambert(0x80e0ff)); t.position.set(0, 0.2 - k * 0.04, -0.25 * k); root.add(t); }
  box(root, 0.07, 0.09, 0.03, 0x103040, 0.1, 0.26, 0.3); box(root, 0.07, 0.09, 0.03, 0x103040, -0.1, 0.26, 0.3);
  return { root };
}
export function makeEnt() {
  // a slow bramble giant: bark body, branch arms, a mossy crown and amber eyes
  const root = new THREE.Group();
  const bark = 0x5e4a38, barkD = 0x46362a;
  box(root, 0.3, 0.7, 0.34, barkD, 0.22, 0.35, 0); box(root, 0.3, 0.7, 0.34, barkD, -0.22, 0.35, 0);
  box(root, 0.9, 1.1, 0.7, bark, 0, 1.2, 0);
  box(root, 0.18, 0.1, 0.05, 0xffb030, 0.18, 1.45, 0.36); box(root, 0.18, 0.1, 0.05, 0xffb030, -0.18, 1.45, 0.36);
  box(root, 0.5, 0.08, 0.05, 0x2a1e16, 0, 1.15, 0.36);
  for (const s of [1, -1]) { const a = box(root, 0.22, 0.9, 0.22, bark, s * 0.62, 1.2, 0.1); a.rotation.z = s * 0.5; box(root, 0.14, 0.4, 0.14, barkD, s * 0.95, 1.7, 0.1).rotation.z = -s * 0.4; }
  for (const [x, y, z, r] of [[0, 2.05, 0, 0.65], [0.45, 1.9, 0.1, 0.42], [-0.45, 1.95, -0.1, 0.45], [0.1, 2.45, -0.1, 0.38]]) {
    const c = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), lambert(0x3a6a2a, { flatShading: true })); c.position.set(x, y, z); c.castShadow = true; root.add(c);
  }
  return { root };
}
export function makeShaman() {
  // a goblin in a tall hood with a staff topped by a glowing skull
  const g = makeGoblin('archer');
  g.weapon.visible = false;
  const staff = new THREE.Group(); staff.position.set(-0.36, 0.3, 0.12); g.root.add(staff);
  box(staff, 0.06, 1.5, 0.06, 0x5a3e24, 0, 0.5, 0);
  box(staff, 0.2, 0.2, 0.2, 0xe8e0c8, 0, 1.3, 0);
  box(staff, 0.05, 0.05, 0.02, 0x40ff80, 0.05, 1.32, 0.1); box(staff, 0.05, 0.05, 0.02, 0x40ff80, -0.05, 1.32, 0.1);
  box(g.head, 0.3, 0.3, 0.3, 0x3a2a4a, 0, 0.5, -0.04);
  return g;
}
