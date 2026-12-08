// Ember: the clearing. Ground, stones, the wood, the pot on its tripod, a lean-to, a tent, two people,
// the trees and the sky, and the lights the fire throws on them. The wood is also the fuel: each log keeps
// its own heat, moisture and what is left of it, and tells the fluid what its surface gives off.
import * as THREE from 'three/webgpu';
import {
  Fn, float, vec2, vec3, vec4, uniform, positionWorld, positionLocal, normalWorld, mix, smoothstep, sin, cos, pow, abs, max, min, dot, floor, fract, length, normalize, exp, step, atan,
  mx_noise_float, mx_fractal_noise_float, transformNormalToView, cameraPosition, time as timeNode, uv,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAX_LOGS, MAX_STONES, vnoise } from './fluid.js';
import { blackbodyChroma, blackbodyJS } from './volume.js';

function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rnd = mulberry(20261208);
const R = (a, b) => a + (b - a) * rnd();
const sat = (x) => Math.min(1, Math.max(0, x));
const sst = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export const MOON_DIR = new THREE.Vector3(-0.52, 0.56, -0.64).normalize();
const LOG_LIFE = 190;            // seconds for a log burning flat out

// where the logs lie: a criss-cross stack, then four leaning in over it
const SLOTS = [];
for (const [layer, n, off] of [[0, 3, 0.165], [1, 3, 0.16], [2, 2, 0.085], [3, 2, 0.08]]) {
  for (let i = 0; i < n; i++) {
    const o = (i - (n - 1) / 2) * off * (n === 2 ? 2 : 1);
    SLOTS.push(layer % 2 === 0 ? { layer, x: 0, z: o, yaw: 0 } : { layer, x: o, z: 0, yaw: Math.PI / 2 });
  }
}
for (let i = 0; i < 4; i++) SLOTS.push({ lean: true, a: 0.6 + i * Math.PI / 2 });
const FILL = [0, 2, 3, 5, 1, 4, 6, 7, 10, 12, 8, 9, 11, 13];

export class World {
  constructor(scene, fluid, sound) {
    this.scene = scene; this.fluid = fluid; this.sound = sound;
    this.logs = []; this.bedHeat = 0.7; this.flareT = 0; this.douseT = 0; this.throws = [];
    this.potOn = false; this.potY = 1.5; this.events = []; this.gasRate = 4;
    this.U = { bed: uniform(0.7), fireCol: uniform(new THREE.Color(1, 0.5, 0.15)), fireFog: uniform(0) };

    this._sky(); this._ground(); this._stones(); this._tripod(); this._camp(); this._figures(); this._trees(); this._lights(); this._throwables();
    for (let i = 0; i < 5; i++) { const l = this.addLog(true); l.heat = 1; l.fuel = R(0.62, 0.95); l.lit = true; }
  }

  // ------------------------------------------------------------ sky
  _sky() {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false });
    const h3 = (c) => fract(sin(dot(c, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
    m.colorNode = Fn(() => {
      const d = normalize(positionWorld.sub(cameraPosition)).toVar();
      const col = vec3(0).toVar();
      for (const [n, k] of [[90, 1.0], [190, 0.45]]) {
        const p = d.mul(n), c = floor(p);
        const o = vec3(h3(c), h3(c.add(17.3)), h3(c.add(41.9)));
        const r = length(p.sub(c).sub(o.mul(0.6).add(0.2)));
        const b = pow(h3(c.add(7.7)), 11).mul(k);
        const tw = sin(timeNode.mul(h3(c.add(1.3)).mul(5).add(2)).add(h3(c).mul(40))).mul(0.25).add(0.85);
        const tint = mix(vec3(1.0, 0.8, 0.6), vec3(0.65, 0.8, 1.0), h3(c.add(3.1)));
        col.addAssign(tint.mul(b).mul(smoothstep(0.1, 0.0, r)).mul(tw).mul(9));
      }
      const band = exp(pow(dot(d, normalize(vec3(0.5, 0.45, 0.74))), 2).mul(-9));
      const neb = mx_fractal_noise_float(d.mul(3.2), 4).mul(0.5).add(0.5);
      col.addAssign(vec3(0.42, 0.5, 0.72).mul(band.mul(neb).mul(neb).mul(0.05)));
      const md = vec3(MOON_DIR.x, MOON_DIR.y, MOON_DIR.z);
      const cm = dot(d, md);
      // the moon: a lit disc with a little mottling, and the haze around it
      const disc = smoothstep(0.99965, 0.99975, cm);
      const mott = mx_noise_float(d.mul(160)).mul(0.14).add(mx_noise_float(d.mul(60)).mul(0.2)).add(0.8);
      col.assign(mix(col, vec3(1.0, 0.96, 0.86).mul(mott).mul(3.2), disc));
      col.addAssign(vec3(0.3, 0.4, 0.6).mul(pow(max(cm, 0), 220).mul(0.35).add(pow(max(cm, 0), 16).mul(0.05))));
      const horizon = smoothstep(0.35, -0.02, d.y);
      const base = mix(vec3(0.004, 0.007, 0.016), vec3(0.016, 0.024, 0.04), horizon);
      return base.add(col.mul(smoothstep(-0.02, 0.12, d.y)));
    })();
    const sky = new THREE.Mesh(new THREE.SphereGeometry(240, 48, 24), m);
    sky.frustumCulled = false; sky.renderOrder = -10;
    this.scene.add(sky);
    this.scene.fog = new THREE.FogExp2(0x070b12, 0.034);
  }

  // ------------------------------------------------------------ ground
  _ground() {
    const g = new THREE.PlaneGeometry(140, 140, 180, 180).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z);
      const k = sst(3, 14, r);
      p.setY(i, k * (Math.sin(x * 0.13 + 1) * Math.cos(z * 0.11) * 0.9 + Math.sin(x * 0.37 + z * 0.29) * 0.25) - 0.002);
    }
    g.computeVertexNormals();
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
    const hgt = (q) => mx_noise_float(q.mul(2.6)).mul(0.7).add(mx_noise_float(q.mul(17)).mul(0.1)).add(mx_noise_float(q.mul(57)).mul(0.022));
    const q = positionWorld.xz;
    const r = length(q);
    m.colorNode = Fn(() => {
      const n = mx_noise_float(q.mul(0.9)).mul(0.6).add(mx_noise_float(q.mul(2.7)).mul(0.3)).mul(0.5).add(0.5);
      const fine = mx_noise_float(q.mul(31)).mul(0.5).add(0.5);
      const dirt = mix(vec3(0.085, 0.062, 0.044), vec3(0.15, 0.115, 0.08), fine);
      const litter = mix(vec3(0.05, 0.06, 0.028), vec3(0.11, 0.085, 0.045), fine);
      const c = mix(dirt, litter, smoothstep(0.35, 0.7, n.add(smoothstep(2.5, 7, r).mul(0.35)))).toVar();
      c.assign(mix(c, vec3(0.03, 0.028, 0.027), smoothstep(0.66, 0.38, r)));     // the fire pit: ash and char
      c.assign(mix(c, vec3(0.19, 0.185, 0.18), smoothstep(0.6, 0.9, mx_noise_float(q.mul(27))).mul(smoothstep(0.6, 0.25, r)).mul(0.7)));
      return c;
    })();
    m.normalNode = Fn(() => {
      const e = 0.012;
      const h0 = hgt(q), hx = hgt(q.add(vec2(e, 0))), hz = hgt(q.add(vec2(0, e)));
      const k = float(0.03);
      return transformNormalToView(normalize(normalWorld.add(vec3(h0.sub(hx).div(e).mul(k), 0, h0.sub(hz).div(e).mul(k)))));
    })();
    // the bed of coals under the wood
    m.emissiveNode = Fn(() => {
      const cell = mx_noise_float(q.mul(46)).mul(0.5).add(mx_noise_float(q.mul(17).add(4.2)).mul(0.5)).mul(0.5).add(0.5);
      const pulse = mx_noise_float(vec3(q.mul(9), timeNode.mul(0.6))).mul(0.3).add(0.75);
      const spot = smoothstep(0.52, 0.8, cell).mul(smoothstep(0.42, 0.1, r)).mul(pulse);
      return blackbodyChroma(this.U.bed.mul(0.45).add(0.05)).mul(spot).mul(this.U.bed).mul(this.U.bed).mul(5);
    })();
    const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  // ------------------------------------------------------------ the ring of stones
  _stones() {
    const geos = [];
    const stoneMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
    stoneMat.colorNode = Fn(() => {
      const n = mx_fractal_noise_float(positionWorld.mul(9), 3).mul(0.5).add(0.5);
      const soot = smoothstep(0.75, 0.45, length(positionWorld.xz)).mul(0.75);
      return mix(vec3(0.09, 0.088, 0.085), vec3(0.2, 0.19, 0.18), n).mul(float(1).sub(soot));
    })();
    for (let i = 0; i < MAX_STONES; i++) {
      const a = i / MAX_STONES * Math.PI * 2 + R(-0.06, 0.06), rr = 0.66 + R(-0.03, 0.03), s = R(0.105, 0.15);
      const g = new THREE.IcosahedronGeometry(1, 3);
      const p = g.attributes.position, seed = R(0, 50);
      for (let j = 0; j < p.count; j++) {
        const x = p.getX(j), y = p.getY(j), z = p.getZ(j);
        const d = 1 + 0.16 * Math.sin(x * 3.1 + seed) * Math.cos(y * 2.7 + seed * 1.3) + 0.1 * Math.sin(z * 4.3 + seed * 0.7) + 0.05 * Math.sin(x * 9 + y * 7 + seed);
        p.setXYZ(j, x * d, y * d, z * d);
      }
      g.scale(s * R(0.95, 1.25), s * 0.78, s * R(0.9, 1.1)).rotateY(R(0, 6.28)).translate(Math.cos(a) * rr, s * 0.45, Math.sin(a) * rr);
      g.computeVertexNormals();
      geos.push(g);
      this.fluid.stones[i].set(Math.cos(a) * rr, s * 0.45, Math.sin(a) * rr, s * 1.02);
    }
    const mesh = new THREE.Mesh(mergeGeometries(geos), stoneMat);
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  // ------------------------------------------------------------ wood
  _logMaterial(log) {
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
    const U = log.U = { heat: uniform(0), char: uniform(0), wet: uniform(0), seed: uniform(R(0, 100)) };
    const pl = positionLocal;
    const rad = length(pl.xz).div(log.r0);
    const end = smoothstep(log.len * 0.5 - 0.004, log.len * 0.5 - 0.001, abs(pl.y));
    const cracks = Fn(() => {
      const q = vec3(pl.x.mul(46), pl.y.mul(15), pl.z.mul(46)).add(U.seed);
      const n = vnoise(q).sub(0.5).mul(2);
      const n2 = vnoise(q.mul(2.3).add(9.1)).sub(0.5).mul(2);
      return pow(float(1).sub(abs(n)), 5).add(pow(float(1).sub(abs(n2)), 7).mul(0.5));
    })();
    m.colorNode = Fn(() => {
      const g = vnoise(vec3(pl.x.mul(60), pl.y.mul(9), pl.z.mul(60)).add(U.seed));
      const bark = mix(vec3(0.075, 0.05, 0.035), vec3(0.2, 0.14, 0.09), g);
      const rings = sin(rad.mul(26).add(vnoise(pl.mul(30)).mul(3))).mul(0.5).add(0.5);
      const wood = mix(vec3(0.42, 0.29, 0.16), vec3(0.6, 0.45, 0.27), rings);
      const fresh = mix(bark, wood, end);
      const charred = mix(vec3(0.012, 0.011, 0.01), vec3(0.2, 0.19, 0.185), smoothstep(0.75, 1.0, U.char).mul(g.mul(0.8).add(0.2)));
      const c = mix(fresh, charred, smoothstep(0.03, 0.4, U.char));
      return c.mul(float(1).sub(U.wet.mul(0.45)));
    })();
    m.roughnessNode = float(0.95).sub(U.wet.mul(0.5));
    m.emissiveNode = Fn(() => {
      const pulse = vnoise(vec3(pl.mul(14)).add(vec3(0, timeNode.mul(0.8), U.seed))).mul(0.6).add(0.55);
      const h = U.heat;
      const amt = h.mul(h).mul(cracks.mul(1.5).add(smoothstep(0.35, 1.0, h).mul(0.35))).mul(pulse);
      return blackbodyChroma(h.mul(0.45).add(0.1)).mul(amt).mul(1.8);
    })();
    return m;
  }

  addLog(instant = false) {
    let slot = FILL.find((s) => !this.logs.some((l) => l.slot === s));
    if (slot === undefined) {
      // the stack is full: the most burnt log makes way
      const old = this.logs.reduce((a, b) => (a.fuel < b.fuel ? a : b));
      if (old.fuel > 0.5) return null;
      slot = old.slot; this._removeLog(old);
    }
    const idx = [...Array(MAX_LOGS).keys()].find((i) => !this.logs.some((l) => l.idx === i));
    const log = { slot, idx, r0: R(0.043, 0.058), len: R(0.5, 0.6), fuel: 1, heat: 0, wet: 0, lit: false, drop: instant ? 1 : 0, jitter: new THREE.Vector3(R(-0.012, 0.012), 0, R(-0.012, 0.012)), yawJ: R(-0.14, 0.14), spin: R(-3, 3), pos: new THREE.Vector3(0, -9, 0), dir: new THREE.Vector3(1, 0, 0), vox: new THREE.Vector3(99, 99, 99), voxD: new THREE.Vector3(), voxR: 0, landed: instant };
    const g = new THREE.CylinderGeometry(log.r0, log.r0 * R(0.86, 1), log.len, 14, 8);
    const p = g.attributes.position, sd = R(0, 30);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
      const d = 1 + 0.07 * Math.sin(a * 3 + y * 9 + sd) + 0.04 * Math.sin(a * 7 + y * 23 + sd * 2);
      p.setXYZ(i, x * d, y, z * d);
    }
    g.computeVertexNormals();
    log.mesh = new THREE.Mesh(g, this._logMaterial(log));
    log.mesh.castShadow = log.mesh.receiveShadow = true;
    this.scene.add(log.mesh);
    this.logs.push(log);
    return log;
  }
  _removeLog(l) {
    this.scene.remove(l.mesh); l.mesh.geometry.dispose(); l.mesh.material.dispose();
    this.logs.splice(this.logs.indexOf(l), 1);
    this.fluid.logA[l.idx].set(0, -9, 0, 0); this.fluid.logB[l.idx].set(0, -9, 0, 0); this.fluid.logS[l.idx].set(0, 0, 0, 0);
    this.fluid.solidsDirty = true;
  }
  radiusOf(l) { return l.r0 * (0.45 + 0.55 * Math.sqrt(sat(l.fuel))); }

  // ------------------------------------------------------------ tripod and pot
  _tripod() {
    const iron = new THREE.MeshStandardNodeMaterial({ color: 0x1a1816, roughness: 0.55, metalness: 0.7 });
    const wood = new THREE.MeshStandardNodeMaterial({ color: 0x3a2a1c, roughness: 0.9 });
    const top = new THREE.Vector3(0, 1.82, 0), geos = [];
    for (let i = 0; i < 3; i++) {
      const a = 0.35 + i * Math.PI * 2 / 3, foot = new THREE.Vector3(Math.cos(a) * 1.02, 0, Math.sin(a) * 1.02);
      const tip = top.clone().add(foot.clone().sub(top).multiplyScalar(-0.09));
      geos.push(this._stick(foot, tip, 0.022, 0.016));
    }
    const tri = new THREE.Mesh(mergeGeometries(geos), wood); tri.castShadow = true; this.scene.add(tri);
    const lash = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.07, 10).translate(0, 1.8, 0), new THREE.MeshStandardNodeMaterial({ color: 0x5a4a35, roughness: 1 }));
    this.scene.add(lash);
    // pot: a lathe-turned cauldron with a bail handle, hung on a chain
    const pts = [];
    for (let i = 0; i <= 14; i++) { const t = i / 14, a = -Math.PI / 2 + t * Math.PI * 0.86; pts.push(new THREE.Vector2(Math.cos(a) * 0.155 + 0.002, Math.sin(a) * 0.135)); }
    pts.push(new THREE.Vector2(0.135, 0.105), new THREE.Vector2(0.142, 0.118), new THREE.Vector2(0.128, 0.118), new THREE.Vector2(0.12, 0.1), new THREE.Vector2(0.0, 0.092));
    const potG = [new THREE.LatheGeometry(pts, 28), new THREE.TorusGeometry(0.135, 0.006, 6, 24, Math.PI).translate(0, 0.1, 0)];
    const chainG = new THREE.CylinderGeometry(0.004, 0.004, 1, 5).translate(0, 0.5, 0);
    this.pot = new THREE.Group();
    const potMesh = new THREE.Mesh(mergeGeometries(potG.map((g) => g.toNonIndexed())), iron); potMesh.castShadow = true;
    this.chain = new THREE.Mesh(chainG, iron);
    this.chain.position.y = 0.235;
    this.pot.add(potMesh, this.chain);
    this.pot.visible = false;
    this.scene.add(this.pot);
  }
  _stick(a, b, ra, rb) {
    const d = b.clone().sub(a), len = d.length();
    const g = new THREE.CylinderGeometry(rb, ra, len, 8, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    return g;
  }

  // ------------------------------------------------------------ the camp: lean-to, tent, woodpile, seats, bucket
  _camp() {
    const wood = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 });
    wood.colorNode = mix(vec3(0.1, 0.07, 0.045), vec3(0.22, 0.16, 0.1), mx_noise_float(positionWorld.mul(vec3(40, 6, 40))).mul(0.5).add(0.5));
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const sticks = [];
    // lean-to, open towards the fire
    const L = new THREE.Group();
    sticks.push(this._stick(V(-1.3, 0, 0), V(-1.3, 1.55, 0), 0.04, 0.03), this._stick(V(1.3, 0, 0), V(1.3, 1.55, 0), 0.04, 0.03), this._stick(V(-1.5, 1.5, 0), V(1.5, 1.52, 0), 0.035, 0.03));
    for (let i = 0; i < 9; i++) { const x = -1.35 + i * 0.3375 + R(-0.03, 0.03); sticks.push(this._stick(V(x, 1.54, -0.02), V(x + R(-0.05, 0.05), 0.0, 1.75), 0.022, 0.018)); }
    const frame = new THREE.Mesh(mergeGeometries(sticks), wood); frame.castShadow = frame.receiveShadow = true;
    const roofG = new THREE.PlaneGeometry(2.9, 2.33, 12, 8);
    const rp = roofG.attributes.position;
    for (let i = 0; i < rp.count; i++) rp.setZ(i, Math.sin(rp.getX(i) * 9.3) * 0.018 + Math.sin(rp.getY(i) * 5 + rp.getX(i) * 2) * 0.02);
    roofG.computeVertexNormals();
    const cloth = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, side: THREE.DoubleSide });
    cloth.colorNode = mix(vec3(0.19, 0.17, 0.12), vec3(0.3, 0.27, 0.19), mx_fractal_noise_float(positionWorld.mul(3.5), 3).mul(0.5).add(0.5));
    const roof = new THREE.Mesh(roofG, cloth);
    roof.rotation.x = -Math.atan2(1.75, 1.54) - Math.PI / 2 + Math.PI; roof.position.set(0, 0.79, 0.88);
    roof.castShadow = roof.receiveShadow = true;
    const bed = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 1.5, 6, 12).rotateZ(Math.PI / 2).scale(1, 0.55, 1.6), new THREE.MeshStandardNodeMaterial({ color: 0x3a1f17, roughness: 1 }));
    bed.position.set(0, 0.09, 0.95); bed.receiveShadow = true;
    L.add(frame, roof, bed);
    L.position.set(-1.6, 0, -3.5); L.rotation.y = Math.PI + 0.42;
    this.scene.add(L);

    // a small ridge tent further back
    const T = new THREE.Group();
    const tg = new THREE.BufferGeometry();
    const hw = 0.95, hh = 1.25, hl = 1.2;
    const v = [-hw, 0, -hl, 0, hh, -hl, 0, hh, hl, -hw, 0, -hl, 0, hh, hl, -hw, 0, hl, hw, 0, -hl, 0, hh, hl, 0, hh, -hl, hw, 0, -hl, hw, 0, hl, 0, hh, hl, -hw, 0, -hl, hw, 0, -hl, 0, hh, -hl];
    tg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); tg.computeVertexNormals();
    const tent = new THREE.Mesh(tg, cloth); tent.castShadow = tent.receiveShadow = true;
    const poles = new THREE.Mesh(mergeGeometries([this._stick(V(0, 0, hl), V(0, hh + 0.12, hl), 0.02, 0.016), this._stick(V(0, 0, -hl), V(0, hh + 0.12, -hl), 0.02, 0.016)]), wood);
    T.add(tent, poles); T.position.set(3.9, 0, -2.3); T.rotation.y = -1.05;
    this.scene.add(T);

    // woodpile
    const pile = [];
    for (let row = 0; row < 3; row++) for (let i = 0; i < 5 - row; i++) {
      const g = new THREE.CylinderGeometry(R(0.045, 0.06), R(0.045, 0.06), R(0.5, 0.58), 9).rotateX(Math.PI / 2);
      g.translate((i - (4 - row) / 2) * 0.115 + R(-0.008, 0.008), 0.055 + row * 0.098, R(-0.03, 0.03));
      pile.push(g);
    }
    const pm = new THREE.Mesh(mergeGeometries(pile), wood); pm.castShadow = pm.receiveShadow = true;
    pm.position.set(1.75, 0, 1.55); pm.rotation.y = 0.7;
    this.scene.add(pm);
    this.pilePos = new THREE.Vector3(1.75, 0.3, 1.55);

    // seats: a long log and a stump
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 1.9, 14).rotateZ(Math.PI / 2), wood); seat.castShadow = seat.receiveShadow = true;
    seat.position.set(-1.25, 0.16, 1.5); seat.rotation.y = -0.69;
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.36, 14), wood); stump.castShadow = stump.receiveShadow = true;
    stump.position.set(1.72, 0.18, -0.62);
    this.scene.add(seat, stump);

    // bucket
    const bpts = [new THREE.Vector2(0.001, 0), new THREE.Vector2(0.1, 0), new THREE.Vector2(0.13, 0.24), new THREE.Vector2(0.122, 0.24), new THREE.Vector2(0.095, 0.02), new THREE.Vector2(0.001, 0.02)];
    const bucket = new THREE.Mesh(new THREE.LatheGeometry(bpts, 18), new THREE.MeshStandardNodeMaterial({ color: 0x555a5e, roughness: 0.45, metalness: 0.8, side: THREE.DoubleSide }));
    bucket.position.set(0.55, 0, 1.75); bucket.castShadow = true;
    this.scene.add(bucket);
    this.bucketPos = new THREE.Vector3(0.55, 0.3, 1.75);
  }

  // ------------------------------------------------------------ two people by the fire
  _figure(opts) {
    const parts = [];
    const cap = (a, b, r) => {
      const d = b.clone().sub(a), len = d.length();
      const g = new THREE.CapsuleGeometry(r, len, 5, 10);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
      g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      parts.push(g);
    };
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const sh = opts.seat, lean = opts.lean;        // +z faces the fire
    const hip = V(0, sh, 0), chest = V(0, sh + 0.42, lean * 0.42), neck = V(0, sh + 0.55, lean * 0.56), head = V(0, sh + 0.7, lean * 0.66 + 0.02);
    cap(hip, chest, 0.15); cap(chest, neck, 0.13);
    parts.push(new THREE.SphereGeometry(0.105, 14, 10).translate(head.x, head.y, head.z));
    if (opts.hat) { parts.push(new THREE.CylinderGeometry(0.2, 0.2, 0.012, 16).translate(head.x, head.y + 0.055, head.z), new THREE.CylinderGeometry(0.095, 0.11, 0.1, 14).translate(head.x, head.y + 0.1, head.z)); }
    else parts.push(new THREE.SphereGeometry(0.125, 12, 8).scale(1, 1.05, 1.1).translate(head.x, head.y + 0.015, head.z - 0.03));   // hood
    for (const s of [-1, 1]) {
      const knee = V(s * 0.14, sh + 0.03, 0.42), foot = V(s * 0.16, 0.05, 0.5 + opts.reach * 0.25);
      cap(V(s * 0.1, sh, 0.02), knee, 0.075); cap(knee, foot, 0.06);
      parts.push(new THREE.BoxGeometry(0.09, 0.07, 0.22).translate(foot.x, 0.035, foot.z + 0.06));
      const shoulder = V(s * 0.19, sh + 0.47, lean * 0.47), elbow = V(s * 0.24, sh + 0.2, lean * 0.4 + 0.2);
      const hand = opts.reach > 0.5 ? V(s * 0.13, sh + 0.3, lean * 0.4 + 0.55) : V(s * 0.1, sh + 0.08, 0.36);
      cap(shoulder, elbow, 0.052); cap(elbow, hand, 0.044);
      parts.push(new THREE.SphereGeometry(0.048, 8, 6).translate(hand.x, hand.y, hand.z));
    }
    // a blanket over the shoulders
    parts.push(new THREE.SphereGeometry(0.24, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(1, 1.25, 0.9).translate(0, sh + 0.3, lean * 0.36 - 0.03));
    const m = new THREE.MeshStandardNodeMaterial({ color: opts.color, roughness: 1 });
    const mesh = new THREE.Mesh(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g))), m);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
  _figures() {
    const a = this._figure({ seat: 0.37, lean: 0.3, reach: 1, hat: true, color: 0x2b2118 });
    a.position.set(-1.13, 0, 1.64); a.rotation.y = Math.atan2(1.13, -1.64);
    const b = this._figure({ seat: 0.4, lean: 0.55, reach: 0, hat: false, color: 0x1e2226 });
    b.position.set(1.72, 0, -0.62); b.rotation.y = Math.atan2(-1.72, 0.62);
    this.scene.add(a, b);
  }

  // ------------------------------------------------------------ trees
  _trees() {
    const trees = [];
    const blocked = (x, z) => Math.hypot(x, z) < 5.6 || Math.hypot(x + 1.6, z + 3.5) < 2.6 || Math.hypot(x - 3.9, z + 2.3) < 2.4;
    let guard = 0;
    while (trees.length < 150 && guard++ < 4000) {
      const a = R(0, Math.PI * 2), r = 5.6 + Math.pow(rnd(), 0.75) * 50, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (blocked(x, z) || trees.some((t) => Math.hypot(t.x - x, t.z - z) < 1.9)) continue;
      trees.push({ x, z, h: R(13, 23), r: R(0.17, 0.4), lean: R(-0.03, 0.03), yaw: R(0, 6.28) });
    }
    const bark = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
    bark.colorNode = Fn(() => {
      const a = atan(positionLocal.x, positionLocal.z);
      const f = vnoise(vec3(a.mul(7), positionWorld.y.mul(1.4), positionWorld.x.add(positionWorld.z))).mul(0.6).add(vnoise(vec3(a.mul(19), positionWorld.y.mul(6), 3)).mul(0.4));
      return mix(vec3(0.045, 0.034, 0.026), vec3(0.2, 0.15, 0.105), f);
    })();
    const tg = new THREE.CylinderGeometry(0.55, 1, 1, 9, 1, true).translate(0, 0.5, 0);
    const trunks = new THREE.InstancedMesh(tg, bark, trees.length);
    const leafMat = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
    leafMat.colorNode = mix(vec3(0.012, 0.028, 0.016), vec3(0.03, 0.06, 0.03), vnoise(positionWorld.mul(2.1)));
    const cg = new THREE.ConeGeometry(1, 1, 8, 1, true).translate(0, 0.5, 0);
    const TIERS = 6;
    const cones = new THREE.InstancedMesh(cg, leafMat, trees.length * TIERS);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), E = new THREE.Euler();
    trees.forEach((t, i) => {
      E.set(t.lean, t.yaw, t.lean * 0.7); Q.setFromEuler(E);
      M.compose(P.set(t.x, -0.3, t.z), Q, S.set(t.r, t.h, t.r)); trunks.setMatrixAt(i, M);
      const base = t.h * R(0.3, 0.42);
      for (let k = 0; k < TIERS; k++) {
        const f = k / (TIERS - 1), y = base + (t.h - base) * f * 0.92, rad = (1 - f * 0.82) * R(1.9, 2.7), hh = (t.h - base) / TIERS * 2.3;
        E.set(R(-0.05, 0.05), R(0, 6), R(-0.05, 0.05)); Q.setFromEuler(E);
        M.compose(P.set(t.x + R(-0.1, 0.1), y, t.z + R(-0.1, 0.1)), Q, S.set(rad, hh, rad)); cones.setMatrixAt(i * TIERS + k, M);
      }
    });
    trunks.castShadow = trunks.receiveShadow = true; cones.castShadow = true;
    trunks.frustumCulled = cones.frustumCulled = false;
    this.scene.add(trunks, cones);
    // low brush at the edge of the light
    const bushG = new THREE.IcosahedronGeometry(1, 1);
    const bushes = new THREE.InstancedMesh(bushG, leafMat, 70);
    for (let i = 0; i < 70; i++) {
      const a = R(0, 6.28), r = R(6.5, 26), s = R(0.35, 0.9);
      E.set(R(0, 3), R(0, 3), 0); Q.setFromEuler(E);
      M.compose(P.set(Math.cos(a) * r, s * 0.3, Math.sin(a) * r), Q, S.set(s * R(1, 1.6), s * 0.7, s * R(1, 1.6))); bushes.setMatrixAt(i, M);
    }
    bushes.receiveShadow = true; bushes.frustumCulled = false;
    this.scene.add(bushes);
  }

  // ------------------------------------------------------------ lights
  _lights() {
    const fire = this.fireLight = new THREE.PointLight(0xff8030, 0, 40, 1.5);
    fire.castShadow = true; fire.shadow.mapSize.set(1024, 1024);
    fire.shadow.camera.near = 0.06; fire.shadow.camera.far = 30; fire.shadow.bias = -0.0015; fire.shadow.normalBias = 0.07; fire.shadow.radius = 3;
    fire.position.set(0, 0.45, 0);
    const fill = this.fillLight = new THREE.PointLight(0xff6020, 0, 30, 1.5);     // the part of the flame the shadow light is not at
    fill.position.set(0, 0.9, 0);
    const coal = this.coalLight = new THREE.PointLight(0xff3a10, 0, 7, 2);
    coal.position.set(0, 0.16, 0);
    const moon = this.moon = new THREE.DirectionalLight(0x8fa9d8, 1.7);
    moon.position.copy(MOON_DIR).multiplyScalar(60);
    moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048);
    Object.assign(moon.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 5, far: 130 });
    moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.06; moon.shadow.radius = 2.5;
    moon.shadow.autoUpdate = false; moon.shadow.needsUpdate = true;       // the moon does not move: redraw its shadows now and then
    const hemi = new THREE.HemisphereLight(0x22355a, 0x07080c, 1.3);
    this.scene.add(fire, fill, coal, moon, moon.target, hemi);
  }

  // ------------------------------------------------------------ things in the air: water, a pine cone
  _throwables() {
    const wm = new THREE.MeshStandardNodeMaterial({ color: 0x9fb8cc, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.7 });
    wm.emissiveNode = vec3(0.02, 0.03, 0.045);
    this.water = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), wm, 90);
    this.water.frustumCulled = false; this.water.visible = false;
    this.drops = [];
    for (let i = 0; i < 90; i++) this.drops.push({ o: new THREE.Vector3(R(-1, 1), R(-1, 1), R(-1, 1)).multiplyScalar(0.11), e: new THREE.Vector3(R(-0.3, 0.3), R(0, 0.25), R(-0.3, 0.3)), d: R(0, 0.16), s: R(0.012, 0.034) });
    const cone = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6).scale(0.8, 1.25, 0.8), new THREE.MeshStandardNodeMaterial({ color: 0x4a3524, roughness: 1 }));
    cone.visible = false; cone.castShadow = true;
    this.cone = cone;
    this.scene.add(this.water, cone);
  }

  // kindling: a pine cone arcs in from beside the camera, and catches
  throwKindling(from) { this.throws.push({ kind: 'cone', t: 0, dur: 0.55, from: from.clone(), to: new THREE.Vector3(R(-0.1, 0.1), 0.22, R(-0.1, 0.1)) }); }
  throwWater(from) { if (!this.throws.some((t) => t.kind === 'water')) this.throws.push({ kind: 'water', t: 0, dur: 0.6, from: from.clone(), to: new THREE.Vector3(0, 0.2, 0) }); }
  togglePot(on = !this.potOn) { this.potOn = on; return on; }

  flare(strength = 1, pos) {
    this.flareT = Math.max(this.flareT, 2.6 * strength);
    this.fluid.u.flare.value.set(pos ? pos.x : 0, pos ? pos.y : 0.22, pos ? pos.z : 0, 0);
    this.events.push({ type: 'flare', pos: new THREE.Vector3(pos ? pos.x : 0, pos ? pos.y : 0.25, pos ? pos.z : 0), n: 1 });
  }
  douse() {
    this.douseT = 1.1;
    for (const l of this.logs) { l.wet = 1; l.heat = Math.min(l.heat, 0.2); }
    this.bedHeat *= 0.45;
    this.events.push({ type: 'douse' });
  }

  // ------------------------------------------------------------ every frame
  update(dt, time, input) {
    const fl = this.fluid, u = fl.u;
    // thrown things
    const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3();
    this.water.visible = false; this.cone.visible = false;
    for (const th of [...this.throws]) {
      th.t += dt;
      const arc = (f, o) => { const k = sat(f); return P.lerpVectors(th.from, th.to, k).add(o || P0).setY(P.y + Math.sin(k * Math.PI) * 0.55); };
      if (th.kind === 'cone') {
        this.cone.visible = true; this.cone.position.copy(arc(th.t / th.dur)); this.cone.rotation.set(th.t * 9, th.t * 5, 0);
        if (th.t >= th.dur) { this.flare(1, th.to); this.throws.splice(this.throws.indexOf(th), 1); }
      } else {
        this.water.visible = true;
        this.drops.forEach((d, i) => {
          const f = (th.t - d.d) / th.dur;
          arc(f, d.o); if (f > 1) P.add(d.e.clone().multiplyScalar((f - 1) * 2.2)).setY(Math.max(0.02, P.y - (f - 1) * 0.6));
          S.setScalar(f < 0 ? 0 : d.s * (f > 1 ? Math.max(0, 1 - (f - 1) * 3) : 1));
          M.compose(P, Q, S); this.water.setMatrixAt(i, M);
        });
        this.water.instanceMatrix.needsUpdate = true;
        if (!th.hit && th.t >= th.dur) { th.hit = true; this.douse(); }
        if (th.t >= th.dur * 1.6) this.throws.splice(this.throws.indexOf(th), 1);
      }
    }
    this.flareT = Math.max(0, this.flareT - dt);
    u.flare.value.w = this.flareT > 0 ? 5.5 * Math.min(1, this.flareT / 0.8) : 0;
    this.douseT = Math.max(0, this.douseT - dt);
    u.douse.value = sat(this.douseT / 0.4);

    // pot
    const potTarget = this.potOn ? 0.86 : 1.62;
    this.potY += (potTarget - this.potY) * (1 - Math.exp(-dt * 3.5));
    const potShown = this.potOn || this.potY < 1.58;
    this.pot.visible = potShown;
    this.pot.position.set(0, this.potY, 0);
    this.chain.scale.y = Math.max(0.01, 1.78 - this.potY - 0.235);
    const py = potShown ? this.potY : -9;
    if (Math.abs(py - u.pot.value.y) > fl.h * 0.4 || (potShown && u.pot.value.w === 0)) { u.pot.value.set(0, py, 0, potShown ? 0.16 : 0); fl.solidsDirty = true; }

    // the stack settles as the lower logs burn thin
    const layerR = [0, 0, 0, 0];
    for (const l of this.logs) { const s = SLOTS[l.slot]; if (!s.lean && l.landed) layerR[s.layer] = Math.max(layerR[s.layer], this.radiusOf(l)); }
    const layerY = []; let y = 0;
    for (let n = 0; n < 4; n++) { layerY[n] = y; y += layerR[n] * 1.86; }
    const topY = Math.max(0.2, y + 0.1);

    let gas = 0, wood = 0, glow = 0, hotN = 0;
    for (const l of this.logs) {
      const s = SLOTS[l.slot], r = this.radiusOf(l);
      const tp = P.set(0, 0, 0), td = Q0.set(1, 0, 0);
      if (s.lean) {
        const foot = V1.set(Math.cos(s.a) * 0.36, r, Math.sin(s.a) * 0.36), tip = V2.set(-Math.cos(s.a) * 0.03, topY + 0.12, -Math.sin(s.a) * 0.03);
        td.copy(tip).sub(foot).normalize(); tp.copy(foot).addScaledVector(td, l.len * 0.5 - 0.02);
      } else {
        const yaw = s.yaw + l.yawJ;
        td.set(Math.cos(yaw), 0, Math.sin(yaw));
        tp.set(s.x + l.jitter.x, layerY[s.layer] + r, s.z + l.jitter.z);
      }
      if (l.drop < 1) {
        const was = l.drop; l.drop = Math.min(1, l.drop + dt / 0.5);
        const e = 1 - l.drop;
        l.pos.copy(tp).setY(tp.y + e * e * 1.5 + e * 0.1); l.pos.x += e * 0.5 * (this.dropFrom ? this.dropFrom.x : 0.6); l.pos.z += e * 0.5 * (this.dropFrom ? this.dropFrom.z : 0.6);
        l.dir.copy(td).applyAxisAngle(UP, e * l.spin).normalize();
        if (l.drop >= 1 && was < 1) { l.landed = true; this.events.push({ type: 'land', pos: tp.clone(), n: 0.4 + 0.6 * sat(this.heat || 0) }); }
      } else { l.pos.lerp(tp, 1 - Math.exp(-dt * 6)); l.dir.lerp(td, 1 - Math.exp(-dt * 6)).normalize(); }

      // heat, moisture, fuel
      const air = fl.heatAt(l.pos.x, l.pos.y + 0.06, l.pos.z);
      const I = sat((air - 0.06) * 5 + (this.flareT > 0 ? 0.4 : 0));
      const blown = input.blow * sst(1.6, 0.3, l.pos.distanceTo(input.blowAt || P0));
      if (l.wet > 0) l.wet = Math.max(0, l.wet - dt * (0.04 + l.heat * 0.12 + I * 0.2 + blown * 0.12));
      const dry = 1 - l.wet;
      let dh = 0.2 * I * dry + (l.heat > 0.32 ? 0.1 * dry : -0.012) - 0.3 * l.wet * l.heat + blown * 0.22 * (l.heat > 0.03 || this.bedHeat > 0.12 ? 1 : 0) * (0.35 + 0.65 * dry);
      if (!l.landed) dh = 0;
      l.heat = sat(l.heat + dh * dt);
      if (l.heat > 0.32) l.lit = true;
      const floor = l.lit ? 0.05 + 0.1 * sat(l.fuel * 3) * dry : 0;       // coals keep their glow a long time
      l.heat = Math.max(l.heat, Math.min(floor, l.heat + 1));
      l.fuel = Math.max(0, l.fuel - dt * l.heat * l.heat / LOG_LIFE * (1 + blown * 0.8));
      const left = sat(l.fuel / 0.14);
      if (l.fuel < 0.14) l.heat = Math.min(l.heat, 0.12 + 0.6 * left);
      if (l.fuel <= 0) l.heat = Math.max(0, l.heat - dt * 0.01);
      const g = sst(0.3, 0.75, l.heat) * left * dry * (1 + blown * 0.9);
      const ls = fl.logS[l.idx];
      ls.set(g * this.gasRate, l.heat * (0.62 + 0.25 * blown), (l.heat > 0.03 && l.heat < 0.4 ? 0.9 : 0.1 * l.heat) + l.wet * l.heat * 3, l.wet * (l.heat * 9 + I * 5) + this.douseT * 26 * (l.lit ? 1 : 0));
      gas += g; wood += l.fuel; glow += l.heat; if (l.heat > 0.32) hotN++;

      // mesh and solid
      const k = r / l.r0;
      l.mesh.position.copy(l.pos); l.mesh.scale.set(k, 1, k);
      l.mesh.quaternion.setFromUnitVectors(UP, l.dir);
      l.U.heat.value = l.heat * (1 + 0.5 * blown); l.charred = Math.max(l.charred || 0, sat(l.heat * 1.4) * 0.7, 1 - l.fuel); l.U.char.value = l.charred; l.U.wet.value = l.wet;
      if (l.vox.distanceTo(l.pos) > fl.h * 0.45 || l.voxD.distanceTo(l.dir) > 0.04 || Math.abs(l.voxR - r) > fl.h * 0.2) {
        l.vox.copy(l.pos); l.voxD.copy(l.dir); l.voxR = r;
        const hl = l.len * 0.5 - r;
        fl.logA[l.idx].set(l.pos.x - l.dir.x * hl, l.pos.y - l.dir.y * hl, l.pos.z - l.dir.z * hl, r);
        fl.logB[l.idx].set(l.pos.x + l.dir.x * hl, l.pos.y + l.dir.y * hl, l.pos.z + l.dir.z * hl, r);
        fl.solidsDirty = true;
      }
    }
    // the bed of coals remembers the fire
    const n = Math.max(1, this.logs.length);
    this.bedHeat += ((glow / n > 0.3 ? Math.min(1, 0.35 + gas / 3) : glow / n) - this.bedHeat) * (1 - Math.exp(-dt * (gas > 0.2 ? 0.12 : 0.012)));
    this.U.bed.value = this.bedHeat * (1 + 0.6 * input.blow);
    this.wood = wood; this.gas = gas; this.heat = glow / n; this.burning = hotN;
    this.frame = (this.frame || 0) + 1;
    if (this.frame % 30 === 0 || this.frame < 4) this.moon.shadow.needsUpdate = true;
  }

  // lights from what the simulation says is burning
  light(fire, dt) {
    const p = sat(fire.power / 9), big = Math.sqrt(fire.power);
    blackbodyJS(0.55 + 0.25 * sat(fire.hot), C0);
    this.fireLight.color.copy(C0); this.fillLight.color.copy(C0);
    this.fireLight.intensity = 2.3 * big; this.fillLight.intensity = 0.7 * big;
    this.fireLight.position.set(fire.cx * 0.8, Math.max(0.3, fire.cy * 0.8), fire.cz * 0.8);
    this.fillLight.position.set(fire.cx, Math.max(0.5, fire.cy * 1.5 + 0.15), fire.cz);
    const coals = this.bedHeat * 0.6 + (this.heat || 0) * 0.8;
    this.coalLight.intensity = coals * coals * 1.6;
    this.U.fireCol.value.copy(C0);
    return p;
  }
}
const P0 = new THREE.Vector3(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), Q0 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), C0 = new THREE.Color();
