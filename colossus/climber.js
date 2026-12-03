// Colossus: the climber. A small kinematic character with four ways of being in the world:
// on the ground, in the air, standing on the beast, or gripping its fur. While on the beast the
// position is stored in the local space of the bone under the feet, re-projected onto the analytic
// capsule proxy every frame, so the climber rides the animation exactly and can never tunnel.
import * as THREE from 'three';
import { furUniforms } from './fur.js';

const RUN = 7.6, WALK = 5.6, CLIMB = 3.5, JUMP = 9.2, GRAV = 25;
const UP = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
const m1 = new THREE.Matrix4(), q1 = new THREE.Quaternion();
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class Climber {
  constructor(scene, world, beast) {
    this.world = world; this.beast = beast;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.mode = 'ground';
    this.stamina = 1; this.exhausted = false;
    this.bone = 0; this.local = new THREE.Vector3(); this.n = new THREE.Vector3(0, 1, 0);
    this.surfVel = new THREE.Vector3(); this.prev = new THREE.Vector3();
    this.facing = new THREE.Vector3(0, 0, 1);
    this.hit = { d: 0, n: new THREE.Vector3(), bone: 0 };
    this.regrab = 0; this.throwT = 0; this.tumbleT = 0; this.airT = 0; this.animT = 0; this.moveAmt = 0;
    this.upMode = false; this.safe = false; this.onBeast = false; this.height = 0; this.gripping = false;
    this.onLand = null; this.onStep = null;
    this.buildFigure(scene);
  }

  buildFigure(scene) {
    const g = new THREE.Group(), pose = new THREE.Group();
    g.add(pose);
    const mat = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...o });
    const add = (geo, m, x, y, z, parent = pose) => { const s = new THREE.Mesh(geo, m); s.position.set(x, y, z); s.castShadow = true; parent.add(s); return s; };
    const cloak = mat(0xe04a2a), dark = mat(0x2c2733), skin = mat(0xedc7a0), straw = mat(0xf0d98a), pack = mat(0x7a5a3a);
    add(new THREE.ConeGeometry(0.44, 0.95, 9), cloak, 0, 0.98, 0);
    add(new THREE.SphereGeometry(0.2, 10, 8), skin, 0, 1.56, 0.02);
    add(new THREE.ConeGeometry(0.42, 0.24, 10), straw, 0, 1.76, 0);
    add(new THREE.BoxGeometry(0.34, 0.4, 0.2), pack, 0, 1.08, -0.3);
    const lamp = add(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.6, 0.7) }), 0.2, 0.92, -0.38);
    lamp.castShadow = false;
    const limb = (len, r, m, x, y) => {
      const p = new THREE.Group(); p.position.set(x, y, 0); pose.add(p);
      add(new THREE.CylinderGeometry(r, r * 0.8, len, 6), m, 0, -len / 2, 0, p);
      return p;
    };
    this.legL = limb(0.62, 0.085, dark, 0.13, 0.62); this.legR = limb(0.62, 0.085, dark, -0.13, 0.62);
    this.armL = limb(0.52, 0.06, cloak, 0.3, 1.3); this.armR = limb(0.52, 0.06, cloak, -0.3, 1.3);
    this.fig = g; this.pose = pose;
    scene.add(g);
  }

  attachAt(p, mode) {
    const h = this.hit;
    this.beast.sdf(p, h);
    this.pos.copy(p).addScaledVector(h.n, -h.d);
    this.n.copy(h.n); this.bone = h.bone;
    this.local.copy(this.pos).applyMatrix4(m1.copy(this.beast.bones[this.bone].matrixWorld).invert());
    this.prev.copy(this.pos); this.surfVel.set(0, 0, 0);
    this.mode = mode; this.throwT = 0; this.upMode = mode === 'climb' && h.n.y < 0.6;
  }

  detach(vx, vy, vz) {
    this.mode = 'air'; this.airT = 0;
    this.vel.copy(this.surfVel).add(v4.set(vx, vy, vz));
    this.pos.addScaledVector(this.n, 0.25);
    this.regrab = 0.3;
  }

  teleport(where) {
    const b = this.beast;
    this.vel.set(0, 0, 0); this.stamina = 1; this.exhausted = false;
    if (where === 'back' || where === 'head') {
      const i = where === 'head' ? 30 : 13;
      v1.copy(b.P[i]).addScaledVector(b.Y[i], b.spineR[i] + 0.5);
      if (where === 'head') v1.addScaledVector(b.Z[i], -1.8);
      this.attachAt(v1, 'stand');
    } else {
      const f = b.frames[2];
      this.pos.copy(f.pos).addScaledVector(f.x, 24).addScaledVector(f.z, 10);
      this.pos.y = this.world.heightAt(this.pos.x, this.pos.z);
      this.mode = 'ground';
    }
  }

  update(dt, inp, camYaw) {
    const b = this.beast, W = this.world, h = this.hit;
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    const mv = v1.set(fx * inp.y - fz * inp.x, 0, fz * inp.y + fx * inp.x);
    const mlen = mv.length(); if (mlen > 1) mv.multiplyScalar(1 / mlen);
    this.regrab -= dt;
    const canGrip = inp.grip && !this.exhausted && this.stamina > 0 && this.regrab <= 0;
    let drain = 0, refill = 0;
    this.gripping = false;

    if (this.mode === 'tumble') {
      this.tumbleT += dt;
      this.vel.multiplyScalar(Math.exp(-3 * dt));
      this.pos.addScaledVector(this.vel, dt);
      this.pos.y = W.heightAt(this.pos.x, this.pos.z);
      if (this.tumbleT > 1.9) this.mode = 'ground';
      refill = 0.3;
    } else if (this.mode === 'ground') {
      const k = 1 - Math.exp(-11 * dt);
      this.vel.x += (mv.x * RUN - this.vel.x) * k; this.vel.z += (mv.z * RUN - this.vel.z) * k; this.vel.y = 0;
      this.pos.addScaledVector(this.vel, dt);
      for (const o of W.obstacles) {
        const dx = this.pos.x - o.x, dz = this.pos.z - o.z, min = o.r + 0.3;
        if (Math.abs(dx) > min || Math.abs(dz) > min) continue;
        const d = Math.hypot(dx, dz);
        if (d < min && d > 1e-4) { this.pos.x = o.x + dx / d * min; this.pos.z = o.z + dz / d * min; }
      }
      this.pos.y = W.heightAt(this.pos.x, this.pos.z);
      // the beast: grab it, or be nudged aside by it
      v2.copy(this.pos); v2.y += 0.9;
      if (b.sdf(v2, h) < 0.6) {
        if (canGrip) this.attachAt(v2, 'climb');
        else {
          v3.copy(h.n); v3.y = 0;
          if (v3.lengthSq() < 0.01) v3.set(this.pos.x - b.center.x, 0, this.pos.z - b.center.z);
          v3.normalize();
          this.pos.addScaledVector(v3, 0.6 - h.d);
          this.pos.y = W.heightAt(this.pos.x, this.pos.z);
        }
      }
      if (this.mode === 'ground' && inp.jump) { this.vel.y = JUMP; this.mode = 'air'; this.airT = 0; }
      refill = 0.5;
    } else if (this.mode === 'air') {
      this.airT += dt;
      this.vel.y -= GRAV * dt;
      this.vel.x += mv.x * 14 * dt; this.vel.z += mv.z * 14 * dt;
      const hs = Math.hypot(this.vel.x, this.vel.z);
      if (hs > 14) { this.vel.x *= 14 / hs; this.vel.z *= 14 / hs; }
      this.pos.addScaledVector(this.vel, dt);
      const gy = W.heightAt(this.pos.x, this.pos.z);
      if (this.pos.y <= gy) {
        this.pos.y = gy;
        const hard = this.vel.y < -17;
        if (this.onLand) this.onLand(-this.vel.y);
        if (hard) { this.mode = 'tumble'; this.tumbleT = 0; this.vel.y = 0; this.vel.multiplyScalar(0.6); }
        else this.mode = 'ground';
      } else {
        // feet first: land on anything flat enough
        const df = b.sdf(this.pos, h);
        if (df < 0.15 && h.n.y > 0.6 && this.regrab <= 0.1 && this.vel.y < 3) this.attachAt(this.pos, canGrip ? 'climb' : 'stand');
        else {
          v2.copy(this.pos); v2.y += 0.9;
          const dc = b.sdf(v2, h);
          if (dc < 0.55) {
            if (canGrip) this.attachAt(v2, 'climb');
            else {
              this.pos.addScaledVector(h.n, 0.55 - dc);
              const vn = this.vel.dot(h.n);
              if (vn < 0) this.vel.addScaledVector(h.n, -vn);
              this.vel.multiplyScalar(Math.exp(-1.5 * dt));
            }
          }
        }
      }
    }

    if (this.mode === 'stand' || this.mode === 'climb') {
      // ride the bone
      this.pos.copy(this.local).applyMatrix4(b.bones[this.bone].matrixWorld);
      this.surfVel.copy(this.pos).sub(this.prev).multiplyScalar(1 / Math.max(dt, 1e-4));
      if (this.surfVel.lengthSq() > 900) this.surfVel.setLength(30);
      b.sdf(this.pos, h);
      this.n.copy(h.n);
      const n = this.n;
      const grip = canGrip || this.safe;
      if (grip) this.mode = 'climb';
      else if (this.mode === 'climb') this.mode = n.y >= 0.62 ? 'stand' : 'slip';
      else if (n.y < 0.5) this.mode = 'slip';
      if (this.mode === 'slip') this.detach(n.x * 2, 1, n.z * 2);
      else {
        const wall = 1 - sstep(0.35, 0.8, n.y);
        let speed;
        if (this.mode === 'stand') {
          mv.addScaledVector(n, -mv.dot(n));
          speed = WALK;
        } else {
          const upT = v2.copy(UP).addScaledVector(n, -n.y);
          if (upT.lengthSq() > 1e-4) upT.normalize();
          // Two readings of "forward". Once the climber has pushed into a wall (or grabbed one), W means
          // up the surface until they are back on something flat; otherwise it is camera-relative, and
          // carries on down over an edge. The latch stops the two readings fighting on rounded shapes.
          const into = Math.max(0, -(fx * n.x + fz * n.z));
          if (!this.upMode && wall > 0.5 && into > 0.45) this.upMode = true;
          this.flatT = wall < 0.12 ? (this.flatT || 0) + dt : 0;
          if (this.upMode && this.flatT > 0.45) this.upMode = false;
          const fw = v3, rt = v4;
          if (this.upMode) {
            fw.copy(upT);
            rt.crossVectors(upT, n);
            if (rt.x * -fz + rt.z * fx < 0) rt.negate();
          } else {
            fw.set(fx, 0, fz); fw.addScaledVector(n, -fw.dot(n));
            const fl = fw.length();
            if (fl < 0.6) fw.addScaledVector(upT, -(0.6 - fl) * wall);
            if (fw.lengthSq() > 1e-4) fw.normalize();
            rt.set(-fz, 0, fx); rt.addScaledVector(n, -rt.dot(n)); if (rt.lengthSq() > 1e-4) rt.normalize();
          }
          mv.copy(fw).multiplyScalar(inp.y).addScaledVector(rt, inp.x);
          if (mv.lengthSq() > 1) mv.normalize();
          speed = CLIMB + (WALK * 0.7 - CLIMB) * (1 - wall);
          this.gripping = true;
          drain = (0.03 + 0.016 * Math.min(1, mlen)) * (0.1 + 0.9 * wall) + 0.2 * b.shake;
        }
        this.pos.addScaledVector(mv, speed * dt);
        for (let it = 0; it < 2; it++) { b.sdf(this.pos, h); this.pos.addScaledVector(h.n, -h.d); }
        this.n.copy(h.n); this.bone = h.bone;
        this.local.copy(this.pos).applyMatrix4(m1.copy(b.bones[this.bone].matrixWorld).invert());
        this.prev.copy(this.pos);
        this.vel.copy(mv).multiplyScalar(speed);
        if (this.mode === 'stand') {
          refill = 0.34;
          // a shake throws anyone who is not holding on
          if (b.shake > 0.45 && !this.safe) {
            this.throwT += dt;
            if (this.throwT > 0.4) { const a = Math.random() * 6.283; this.detach(Math.cos(a) * 7 + n.x * 5, 7.5, Math.sin(a) * 7 + n.z * 5); }
          } else this.throwT = 0;
        }
        if (this.mode !== 'air') {
          const gy = W.heightAt(this.pos.x, this.pos.z);
          if (this.pos.y < gy + 0.2) { this.pos.y = gy; this.mode = 'ground'; this.vel.set(0, 0, 0); }
          else if (inp.jump && !this.safe) {
            if (this.mode === 'stand') this.detach(mv.x * 4, JUMP, mv.z * 4);
            else { this.detach(n.x * 4.5 + mv.x * 2, 7.5 + mv.y * 2, n.z * 4.5 + mv.z * 2); this.stamina -= 0.08; }
          }
        }
      }
    }

    // stamina
    if (!this.safe) this.stamina = clamp(this.stamina + (refill - drain) * dt, 0, 1);
    if (this.stamina <= 0) this.exhausted = true;
    if (this.exhausted && this.stamina > 0.3) this.exhausted = false;
    this.onBeast = this.mode === 'stand' || this.mode === 'climb';
    this.height = this.pos.y - W.heightAt(this.pos.x, this.pos.z);
    const u = furUniforms.uPlayer.value;
    u.set(this.pos.x, this.pos.y + 0.3, this.pos.z, this.onBeast ? 1 : 0);
    this.animate(dt, mv);
  }

  animate(dt, mv) {
    const n = this.n, mode = this.mode, fig = this.fig, pose = this.pose;
    const sp = Math.hypot(this.vel.x, this.vel.z) + (mode === 'climb' ? Math.abs(this.vel.y) : 0);
    const moving = mode === 'air' ? 0 : Math.min(1, sp / 5);
    this.moveAmt += (moving - this.moveAmt) * Math.min(1, dt * 10);
    this.animT += dt * (mode === 'climb' ? 6 + sp * 1.2 : 4 + sp * 1.6) * (this.moveAmt > 0.05 || mode === 'air' ? 1 : 0);
    if (mode !== 'climb' && mode !== 'tumble') {
      v2.set(this.vel.x, 0, this.vel.z);
      if (mode === 'stand') v2.copy(mv);
      v2.y = 0;
      if (v2.lengthSq() > 0.2) this.facing.lerp(v2.normalize(), Math.min(1, dt * 12)).normalize();
    }
    const wall = mode === 'climb' ? 1 - sstep(0.35, 0.8, n.y) : 0;
    const Uv = v2, Fv = v3;
    if (mode === 'climb') {
      const upT = v4.copy(UP).addScaledVector(n, -n.y);
      if (upT.lengthSq() < 1e-3) upT.copy(this.facing); upT.normalize();
      Uv.copy(n).lerp(upT, wall).normalize();
      Fv.copy(this.facing).lerp(v4.copy(n).negate(), wall);
    } else if (mode === 'stand') { Uv.copy(UP).lerp(n, 0.45).normalize(); Fv.copy(this.facing); }
    else { Uv.copy(UP); Fv.copy(this.facing); }
    Fv.addScaledVector(Uv, -Fv.dot(Uv));
    if (Fv.lengthSq() < 1e-4) Fv.set(1, 0, 0).addScaledVector(Uv, -Uv.x);
    Fv.normalize();
    const Xv = v4.crossVectors(Uv, Fv);
    q1.setFromRotationMatrix(m1.makeBasis(Xv, Uv, Fv));
    fig.quaternion.slerp(q1, Math.min(1, dt * 12));
    fig.position.copy(this.pos);
    if (this.onBeast) fig.position.addScaledVector(n, 0.22 + 0.3 * wall);

    const t = this.animT, s = Math.sin(t), m = this.moveAmt;
    const beat = Math.floor(t / Math.PI);
    if (beat !== this.beat) { this.beat = beat; if (this.onStep && m > 0.4 && (mode === 'ground' || mode === 'stand')) this.onStep(); }
    let lx = s * 0.95 * m, ax = -s * 0.75 * m, az = 0.12, px = 0.14 * m, py = Math.abs(Math.cos(t)) * 0.06 * m;
    let legBase = 0, armBase = 0;
    if (mode === 'air') { armBase = -2.7 + 0.4 * Math.sin(this.airT * 14); az = 0.6; lx = 0.5 * Math.sin(this.airT * 11); ax = 0; px = -0.15; }
    if (mode === 'climb') {
      armBase = -2.5 * wall - 0.6 * (1 - wall); ax = s * 0.55 * (0.3 + m); legBase = -0.7 * wall; lx = -s * 0.5 * (0.3 + m); az = 0.3; px = 0.35 * (1 - wall); py = -0.1 * (1 - wall);
    }
    if (mode === 'tumble') {
      const k = this.tumbleT;
      px = k < 1.2 ? Math.PI / 2 + Math.max(0, 0.6 - k) * 14 : (Math.PI / 2) * (1 - sstep(1.2, 1.9, k));
      py = 0.2 * Math.sin(Math.min(1, k / 1.2) * Math.PI) + (k < 1.4 ? 0.12 : 0); az = 1.3; armBase = -0.4;
    }
    const kk = Math.min(1, dt * 16);
    pose.rotation.x += (px - pose.rotation.x) * (mode === 'tumble' ? 1 : kk);
    pose.position.y += (py - pose.position.y) * kk;
    this.legL.rotation.x = legBase + lx; this.legR.rotation.x = legBase - lx;
    this.armL.rotation.x = armBase + ax; this.armR.rotation.x = armBase - ax;
    this.armL.rotation.z = az; this.armR.rotation.z = -az;
  }
}
