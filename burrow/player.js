// Burrow: the digger. A stout velvet burrower with spade paws, a brass headlamp and a sack for the earth it
// carries. Built from primitives and animated by hand: a waddle, scooping paws, a body that leans into slopes.
// Collision is against the CPU's copy of the density: within a cell of the surface (0.5 - density) is a
// distance, which is all a 0.42 m ball needs.
import * as THREE from 'three/webgpu';
import { Fn, If, Discard, uniform, vec3, vec4, float, positionWorld, normalWorld, cameraPosition, normalize, dot, pow, max, screenCoordinate, interleavedGradientNoise } from 'three/tsl';
import { U, CELL, OX, OY, OZ } from './env.js';
import { shade } from './materials.js';
import { heightAt } from './world.js';

const R = 0.42;
const V = () => new THREE.Vector3();

function part(geo, color, { spec = 0, gloss = 30, emissive = null, rim = 0.5 } = {}) {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false });
  const c = uniform(new THREE.Color(color));
  m.colorNode = Fn(() => {
    If(interleavedGradientNoise(screenCoordinate).greaterThan(U.playerFade), () => { Discard(); });
    const N = normalize(normalWorld).toVar();
    const col = shade(positionWorld, N, c, { wrap: 0.28, spec: spec ? float(spec) : null, gloss: float(gloss), soft: true }).toVar();
    // velvet: the fur catches whatever light there is at grazing angles
    const Vv = normalize(cameraPosition.sub(positionWorld));
    const fres = pow(float(1).sub(dot(N, Vv).max(0)), 3);
    col.addAssign(shade(positionWorld, Vv, c.mul(1.6), { soft: false }).mul(fres.mul(rim)));
    if (emissive) col.addAssign(vec3(emissive[0], emissive[1], emissive[2]).mul(U.lampOn.mul(0.97).add(0.03)));
    return vec4(col, 1);
  })();
  const mesh = new THREE.Mesh(geo, m);
  mesh.layers.enable(2);
  return mesh;
}

export class Player {
  constructor(world) {
    this.world = world;
    this.pos = V(); this.vel = V(); this.up = new THREE.Vector3(0, 1, 0); this.fwd = new THREE.Vector3(0, 0, 1);
    this.normal = new THREE.Vector3(0, 1, 0); this.contact = false; this.grounded = false; this.climbing = false; this.inWater = 0;
    this.yaw = 0.6; this.pitch = 0.25; this.zoom = 5.4; this.camDist = 5.4;
    this.phase = 0; this.digAmt = 0; this.speedSm = 0; this.t = 0; this.carried = 0; this.sack = 0;
    this.aim = new THREE.Vector3(0, 0, 1); this.lampPos = V(); this.lampDir = new THREE.Vector3(0, 0, 1);
    this.shake = 0; this.xrayDist = 34;
    this._a = V(); this._b = V(); this._c = V(); this._g = V(); this._q = new THREE.Quaternion(); this._m = new THREE.Matrix4();
    this._build();
  }

  _build() {
    const g = this.group = new THREE.Group();
    const fur = 0x54423a, belly = 0x9a7c62, pink = 0xd2857a, claw = 0xe6dcc2, brass = 0xb9902f;
    const sph = (r, w = 20, h = 14) => new THREE.SphereGeometry(r, w, h);
    const body = this.body = new THREE.Group(); g.add(body);
    const torso = part(sph(1, 28, 20), fur); torso.scale.set(0.37, 0.34, 0.52); body.add(torso);
    const bel = part(sph(1, 20, 14), belly); bel.scale.set(0.3, 0.25, 0.42); bel.position.set(0, -0.1, 0.04); body.add(bel);
    const head = this.head = new THREE.Group(); head.position.set(0, 0.04, 0.42); body.add(head);
    const skull = part(sph(0.25, 22, 16), fur); skull.scale.set(1, 0.93, 1.08); head.add(skull);
    const snout = part(new THREE.ConeGeometry(0.135, 0.34, 16), belly); snout.rotation.x = Math.PI / 2; snout.position.set(0, -0.045, 0.29); head.add(snout);
    const nose = this.nose = part(sph(0.052, 12, 10), pink, { spec: 0.5, gloss: 60 }); nose.position.set(0, -0.045, 0.46); head.add(nose);
    for (const s of [-1, 1]) {
      const ear = part(sph(0.07, 10, 8), fur); ear.scale.set(1, 1, 0.5); ear.position.set(0.17 * s, 0.19, -0.02); head.add(ear);
      const eye = part(sph(0.03, 8, 8), 0x050505, { spec: 1.2, gloss: 120, rim: 0 }); eye.position.set(0.115 * s, 0.075, 0.19); head.add(eye);
    }
    // the lamp: a strap round the head, a brass can, a lens that glows
    const strap = part(new THREE.TorusGeometry(0.245, 0.022, 8, 28), 0x3a2a1a); strap.rotation.x = Math.PI / 2 - 0.5; strap.position.set(0, 0.03, 0.02); head.add(strap);
    const can = part(new THREE.CylinderGeometry(0.075, 0.062, 0.1, 16), brass, { spec: 1.0, gloss: 50 }); can.rotation.x = Math.PI / 2 - 0.12; can.position.set(0, 0.2, 0.17); head.add(can);
    const lens = part(new THREE.CircleGeometry(0.062, 18), 0xfff1c8, { emissive: [9, 6.5, 3.2], rim: 0 }); lens.position.set(0, 0.207, 0.222); lens.rotation.x = -0.12; head.add(lens);
    // spade paws
    this.paws = [];
    for (const s of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(0.31 * s, -0.1, 0.27); body.add(sh);
      const palm = part(sph(1, 14, 10), pink); palm.scale.set(0.135, 0.045, 0.16); palm.position.set(0.05 * s, -0.04, 0.14); sh.add(palm);
      for (let k = 0; k < 4; k++) {
        const cl = part(new THREE.ConeGeometry(0.024, 0.17, 8), claw, { spec: 0.4, gloss: 40 });
        cl.rotation.x = Math.PI / 2 + 0.25; cl.rotation.z = -(k - 1.5) * 0.2 * 1; cl.position.set(0.05 * s + (k - 1.5) * 0.055, -0.06, 0.3); sh.add(cl);
      }
      this.paws.push(sh);
    }
    this.feet = [];
    for (const s of [-1, 1]) {
      const f = part(sph(1, 12, 8), pink); f.scale.set(0.08, 0.04, 0.13); f.position.set(0.2 * s, -0.31, -0.26); body.add(f); this.feet.push(f);
    }
    const tail = this.tail = part(new THREE.ConeGeometry(0.035, 0.3, 8), pink); tail.geometry.translate(0, 0.15, 0); tail.rotation.x = -Math.PI / 2 - 0.3; tail.position.set(0, -0.04, -0.47); body.add(tail);
    // the sack
    const sack = this.sackMesh = part(sph(1, 16, 12), 0x7a6a4a); sack.position.set(0, 0.3, -0.12); body.add(sack);
    const tie = part(new THREE.TorusGeometry(0.06, 0.016, 6, 14), 0x3a2a1a); tie.rotation.x = Math.PI / 2; tie.position.set(0, 0.36, -0.12); body.add(tie); this.tie = tie;
    g.traverse((o) => { o.frustumCulled = false; });
  }

  spawn(x, z, y = null) { this.pos.set(x, (y ?? heightAt(x, z)) + R + 0.1, z); this.vel.set(0, 0, 0); }

  _sd(p) { return (0.5 - this.world.density(p.x, p.y, p.z)) * 2 * CELL; }

  collide() {
    const w = this.world, p = this.pos, g = this._g;
    this.contact = false; let ny = -1;
    for (let it = 0; it < 4; it++) {
      const sd = this._sd(p);
      if (sd >= R + 0.06) break;
      w.gradient(p.x, p.y, p.z, g, 0.32);
      let l = g.length();
      if (l < 1e-4) { g.set(0, -1, 0); l = 1; }
      g.multiplyScalar(-1 / l);                               // out of the ground
      this.contact = true; this.normal.lerp(g, it === 0 ? 0.6 : 0.3).normalize(); ny = Math.max(ny, g.y);
      if (sd < R) {
        p.addScaledVector(g, (R - sd) * 0.9);
        const vn = this.vel.dot(g); if (vn < 0) this.vel.addScaledVector(g, -vn);
      }
    }
    this.grounded = this.contact && ny > 0.5;
  }

  update(dt, input, cam) {
    const w = this.world, p = this.pos, v = this.vel;
    this.t += dt;
    // --- where the player wants to go, in the camera's frame
    const fw = this._a.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), rt = this._b.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const mv = this._c.set(0, 0, 0).addScaledVector(fw, input.z).addScaledVector(rt, input.x);
    const mvl = mv.length(); if (mvl > 1) mv.multiplyScalar(1 / mvl);
    this.aim.set(-Math.sin(this.yaw) * Math.cos(this.pitch), -Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    this.inWater = w.water(p.x, p.y, p.z);
    const wet = this.inWater > 0.35;
    const speed = (input.dig ? 2.6 : 4.4) * (wet ? 0.55 : 1) * (input.run ? 1.35 : 1);
    // --- climbing: pushing into a steep face turns the push into going up it
    const n = this.normal;
    const into = this.contact && !this.grounded ? -(mv.x * n.x + mv.z * n.z) : 0;
    this.climbing = into > 0.25 && mvl > 0.1;
    if (this.climbing) {
      const k = Math.min(1, dt * 12);
      v.x += (mv.x * speed * 0.6 - n.x * 1.5 - v.x) * k; v.z += (mv.z * speed * 0.6 - n.z * 1.5 - v.z) * k;
      v.y += (into * 3.4 - v.y) * k;
    } else {
      const k = Math.min(1, dt * (this.grounded ? 14 : wet ? 4 : 2.5));
      v.x += (mv.x * speed - v.x) * k; v.z += (mv.z * speed - v.z) * k;
      if (wet) { v.y += ((input.jump ? 2.2 : 0.5 - (1 - this.inWater) * 3) - v.y) * Math.min(1, dt * 3); }
      else if (this.grounded && mvl < 0.05 && !input.jump) { v.x -= n.x * 6 * dt; v.y -= n.y * 6 * dt; v.z -= n.z * 6 * dt; }
      else v.y -= 22 * dt;
    }
    if (input.jump && (this.grounded || this.climbing) && !wet && this.t - (this._jumpT || 0) > 0.25) { v.y = 6.8; if (this.climbing) v.addScaledVector(n, 2.5); this._jumpT = this.t; this.grounded = false; }
    v.y = Math.max(v.y, -40);
    // --- move in steps no longer than a fifth of a metre
    const sp = v.length(), steps = Math.max(1, Math.ceil(sp * dt / 0.2));
    for (let i = 0; i < steps; i++) { p.addScaledVector(v, dt / steps); this.collide(); }
    if (this.grounded && mvl < 0.05) { v.x *= 0.6; v.z *= 0.6; }
    p.x = Math.min(-OX - 9, Math.max(OX + 9, p.x)); p.z = Math.min(-OZ - 9, Math.max(OZ + 9, p.z));
    if (p.y < OY + 3 || p.y > 90) this.spawn(p.x, p.z);

    // --- the body
    const hs = Math.hypot(v.x, v.z);
    this.speedSm += (hs - this.speedSm) * Math.min(1, dt * 8);
    this.digAmt += ((input.dig ? 1 : 0) - this.digAmt) * Math.min(1, dt * 10);
    this.phase += dt * (2.2 + this.speedSm * 3.1 + (this.climbing ? 6 : 0));
    // face: the way we move, or the way we dig
    const want = this._a;
    if (input.dig || input.fill) want.set(this.aim.x, 0, this.aim.z); else if (hs > 0.4) want.set(v.x, 0, v.z); else want.copy(this.fwd).setY(0);
    if (want.lengthSq() > 1e-4) { want.normalize(); this.fwd.lerp(want, Math.min(1, dt * 9)).normalize(); }
    const upT = this._b.copy(this.contact ? n : this.up.set(0, 1, 0)); if (!this.contact || this.inWater > 0.5) upT.set(0, 1, 0);
    upT.lerp(V().set(0, 1, 0), this.climbing ? 0.25 : 0.45).normalize();
    this.up.lerp(upT, Math.min(1, dt * 7)).normalize();
    const z = this._c.copy(this.fwd).addScaledVector(this.up, -this.fwd.dot(this.up));
    if (this.climbing) z.lerp(V().set(0, 1, 0).addScaledVector(n, -0.3), 0.7);
    if (input.dig) z.lerp(this.aim, 0.55);
    z.normalize();
    const x = V().crossVectors(this.up, z).normalize(), y = V().crossVectors(z, x);
    this._m.makeBasis(x, y, z); this._q.setFromRotationMatrix(this._m);
    const G = this.group;
    G.quaternion.slerp(this._q, Math.min(1, dt * 12));
    G.position.copy(p).addScaledVector(this.up, -0.03);
    const walk = Math.min(1, this.speedSm / 3), ph = this.phase, d = this.digAmt;
    const B = this.body;
    B.position.y = Math.abs(Math.sin(ph)) * 0.035 * walk + Math.sin(this.t * 1.7) * 0.006 + Math.sin(this.t * 31) * 0.012 * d;
    B.rotation.z = Math.sin(ph) * 0.09 * walk; B.rotation.y = Math.cos(ph) * 0.07 * walk; B.rotation.x = -0.1 * d;
    const br = 1 + Math.sin(this.t * 1.7) * 0.02; B.scale.set(br, 1 / br, 1);
    this.head.rotation.x = Math.sin(this.t * 0.9) * 0.05 + Math.sin(this.t * 24) * 0.07 * d - 0.12 * d;
    this.head.rotation.y = Math.sin(this.t * 0.53) * 0.12 * (1 - walk) * (1 - d);
    const tw = Math.sin(this.t * 9) * 0.5 + 0.5; this.nose.scale.setScalar(1 + 0.12 * tw * tw * tw);
    this.paws.forEach((pw, i) => {
      const s = i ? 1 : -1, a = ph + (i ? Math.PI : 0), da = this.t * 19 + (i ? Math.PI : 0);
      pw.rotation.x = Math.sin(a) * 0.75 * walk * (1 - d) + (Math.sin(da) * 0.95 - 0.55) * d + (this.grounded || this.climbing ? 0 : -0.8) * (1 - d);
      pw.rotation.z = s * (0.12 + 0.3 * d * (Math.cos(da) * 0.5 + 0.5)) + s * (this.grounded ? 0 : 0.3);
      pw.position.z = 0.27 + 0.1 * d * Math.sin(da);
    });
    this.feet.forEach((f, i) => { const a = ph + (i ? 0 : Math.PI); f.position.z = -0.26 + Math.sin(a) * 0.11 * walk; f.position.y = -0.31 + Math.max(0, Math.cos(a)) * 0.05 * walk; });
    this.tail.rotation.y = Math.sin(this.t * 3.1) * 0.35 + Math.sin(ph) * 0.3 * walk;
    this.sack += (Math.min(1, this.carried / 30) - this.sack) * Math.min(1, dt * 4);
    const sk = 0.06 + 0.2 * Math.pow(this.sack, 0.6); this.sackMesh.scale.set(sk * 1.15, sk, sk * 1.2); this.sackMesh.position.y = 0.27 + sk * 0.55; this.tie.position.y = 0.27 + sk * 1.45; this.tie.scale.setScalar(0.5 + this.sack * 0.7);
    this.sackMesh.visible = this.tie.visible = this.sack > 0.005;
    G.updateMatrixWorld(true);
    // --- lamp
    this.lampPos.set(0, 0.2, 0.3).applyMatrix4(this.head.matrixWorld);
    const hf = this._a.set(0, 0, 1).transformDirection(this.head.matrixWorld);
    this.lampDir.copy(hf).lerp(this.aim, 0.6).normalize();
  }

  // third person, pulled in when the tunnel is tight; in the cross-section it stands well back
  camera(cam, dt, xray) {
    const w = this.world, p = this.pos;
    const dir = this._a.copy(this.aim);                                   // camera looks along aim
    const tgt = this._b.copy(p); tgt.y += 0.38;
    if (xray) {
      cam.position.copy(tgt).addScaledVector(dir, -this.xrayDist);
      cam.lookAt(tgt); this.camDist = this.xrayDist; U.playerFade.value = 1;
      return;
    }
    const back = this._c.copy(dir).negate();
    const free = w.ray(tgt, back, this.zoom + 0.5, 0.12, 0.38) - 0.45;
    const want = Math.max(0.3, Math.min(this.zoom, free));
    this.camDist += (want - this.camDist) * Math.min(1, dt * (want < this.camDist ? 30 : 3.5));
    this.camDist = Math.min(this.camDist, Math.max(0.3, free));
    const d = this.camDist;
    // close in: slide to look over the shoulder, and let the body dissolve
    const side = Math.max(0, Math.min(1, (2.4 - d) / 1.5));
    const rt = V().set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    cam.position.copy(tgt).addScaledVector(back, d).addScaledVector(rt, side * 0.34).addScaledVector(V().set(0, 1, 0), side * 0.16);
    // never leave the lens inside the wall
    for (let i = 0; i < 5 && w.density(cam.position.x, cam.position.y, cam.position.z) > 0.36; i++) cam.position.lerp(tgt, 0.3);
    if (this.shake > 0) { cam.position.x += (Math.random() - 0.5) * this.shake; cam.position.y += (Math.random() - 0.5) * this.shake; this.shake = Math.max(0, this.shake - dt * 1.2); }
    cam.lookAt(this._g.copy(tgt).addScaledVector(dir, 6));
    U.playerFade.value = Math.max(0, Math.min(1, (d - 0.5) / 0.8));
  }
}
export { R as PLAYER_R };
