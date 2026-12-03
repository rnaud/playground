// Colossus: procedural six-legged gait.
// Feet are pinned in world space while planted (so they cannot slide), lift on a distance-driven
// metachronal clock (hind -> mid -> front on one side, the other side half a cycle later), swing on
// an arc to a predicted target on the heightfield, and the three-bone leg is solved analytically:
// the cannon bone is posed from the foot, then hip->ankle is a closed-form two-bone solve.
import * as THREE from 'three';

export const LEG = { L1: 8.2, L2: 7.6, L3: 4.6, PAD: 1.6, HIP_X: 6.0, HIP_Y: -2.0, FOOT_X: 7.6 };
export const STAND = 20.6;       // spine axis height above the mean planted-foot height
export const STRIDE = 14;        // metres of travel per full gait cycle
const SWING = 1.3;               // seconds a foot spends in the air
const MAX_DRIFT = 8.5;           // a planted foot this far from home must step regardless of the clock
const OFFSETS = [0.0, 0.5, 0.3, 0.8, 0.6, 0.1]; // LH RH LM RM LF RF

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();

function setFrame(m, o, y, zHint) {
  Y.copy(y).normalize();
  Z.copy(zHint).addScaledVector(Y, -zHint.dot(Y));
  if (Z.lengthSq() < 1e-6) Z.set(0, 0, 1).addScaledVector(Y, -Y.z);
  Z.normalize();
  X.crossVectors(Y, Z);
  m.makeBasis(X, Y, Z);
  m.setPosition(o);
}

export class Gait {
  constructor(world) {
    this.world = world;
    this.phase = 0.05;
    this.idleT = 0;
    this.settleCd = 0;
    this.onFootfall = null;
    this.legs = [];
    for (let g = 0; g < 3; g++) for (const s of [1, -1]) {
      const i = this.legs.length;
      this.legs.push({
        i, g, s, opp: s > 0 ? i + 1 : i - 1, offset: OFFSETS[i], homeZ: (g - 1) * 0.6,
        pos: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(),
        up: new THREE.Vector3(0, 1, 0), upT: new THREE.Vector3(0, 1, 0),
        planted: true, want: false, lastK: 0, t: 0, dur: SWING, u: 0, lift: 3, yaw: 0, yawFrom: 0, tilt: 0, tuck: 0,
        plantAge: 9, groundY: 0, hx: 0, hz: 0, vx: 0, vz: 0,
        H: new THREE.Vector3(), K: new THREE.Vector3(), A: new THREE.Vector3(), T: new THREE.Vector3(),
        m: [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()],
      });
    }
  }

  home(L, g, out) {
    const fx = Math.sin(g.yaw), fz = Math.cos(g.yaw);
    out.x = g.x + fz * L.s * LEG.FOOT_X + fx * L.homeZ;
    out.z = g.z - fx * L.s * LEG.FOOT_X + fz * L.homeZ;
    return out;
  }

  reset(G) {
    for (const L of this.legs) {
      const g = G[L.g];
      this.home(L, g, v1);
      // stagger the starting stance so the first cycle does not begin with every foot under its hip
      const lp = ((this.phase - L.offset) % 1 + 1) % 1;
      const reach = (STRIDE - 4.3) / 2;
      const back = lp < 0.3 ? reach : reach - (lp - 0.3) / 0.7 * reach * 2;
      v1.x += Math.sin(g.yaw) * back; v1.z += Math.cos(g.yaw) * back;
      L.pos.set(v1.x, this.world.heightAt(v1.x, v1.z), v1.z);
      L.planted = true; L.want = false; L.plantAge = 9; L.yaw = g.yaw; L.groundY = L.pos.y;
      L.lastK = Math.floor(this.phase - L.offset);
      this.home(L, g, v1); L.hx = v1.x; L.hz = v1.z; L.vx = L.vz = 0;
      this.world.normalAt(L.pos.x, L.pos.z, L.up).lerp(v2.set(0, 1, 0), 0.5).normalize();
    }
  }

  target(L, hx, hz, remaining, out) {
    const sp = Math.hypot(L.vx, L.vz);
    const ahead = Math.max(0, (STRIDE - sp * L.dur) / 2) * Math.min(1, sp / 2.2);
    let tx = hx + L.vx * remaining, tz = hz + L.vz * remaining;
    if (sp > 0.05) { tx += L.vx / sp * ahead; tz += L.vz / sp * ahead; }
    for (const o of this.world.obstacles) {
      const dx = tx - o.x, dz = tz - o.z, min = o.r + 3.4;
      if (Math.abs(dx) > min || Math.abs(dz) > min) continue;
      const d = Math.hypot(dx, dz);
      if (d < min && d > 1e-3) { tx = o.x + dx / d * min; tz = o.z + dz / d * min; }
    }
    out.set(tx, this.world.heightAt(tx, tz), tz);
  }

  // G: three girdles {x, z, yaw}
  step(dt, G, speed) {
    this.phase += speed * dt / STRIDE;
    this.idleT = speed < 0.25 ? this.idleT + dt : 0;
    this.settleCd -= dt;
    let swinging = 0;
    for (const L of this.legs) if (!L.planted) swinging++;
    for (const L of this.legs) {
      const g = G[L.g];
      this.home(L, g, v1);
      const hx = v1.x, hz = v1.z;
      const k = Math.min(1, dt * 5);
      L.vx += ((hx - L.hx) / dt - L.vx) * k; L.vz += ((hz - L.hz) / dt - L.vz) * k;
      L.hx = hx; L.hz = hz;
      L.plantAge += dt;
      if (L.planted) {
        const kk = Math.floor(this.phase - L.offset);
        if (kk > L.lastK) { L.lastK = kk; L.want = true; }
        const err = Math.hypot(hx - L.pos.x, hz - L.pos.z);
        if (err > MAX_DRIFT) L.want = true;
        if (this.idleT > 0.9 && err > 2.2 && swinging === 0 && this.settleCd <= 0) L.want = true;
        if (L.want) {
          const opp = this.legs[L.opp];
          if (err < 1.2 && Math.hypot(L.vx, L.vz) < 0.4) L.want = false;
          else if (opp.planted && opp.plantAge > 0.35) {
            L.want = false; L.planted = false; L.t = 0; L.u = 0;
            L.from.copy(L.pos); L.yawFrom = L.yaw;
            L.dur = SWING;
            this.target(L, hx, hz, L.dur, L.to);
            const dist = Math.hypot(L.to.x - L.from.x, L.to.z - L.from.z);
            L.dur = SWING * (0.8 + 0.2 * Math.min(1, dist / 10));
            L.lift = 2.3 + dist * 0.11 + 0.35 * Math.abs(L.to.y - L.from.y);
            swinging++; this.settleCd = 0.7;
          }
        }
        L.groundY = L.pos.y;
        L.tilt += (0 - L.tilt) * Math.min(1, dt * 14);
        L.tuck += (0 - L.tuck) * Math.min(1, dt * 8);
        L.up.lerp(L.upT, Math.min(1, dt * 10)).normalize();
      } else {
        L.t += dt;
        const u = Math.min(1, L.t / L.dur);
        L.u = u;
        if (u < 0.72) this.target(L, hx, hz, L.dur - L.t, L.to);
        const e = u * u * (3 - 2 * u);
        const arc = Math.sin(Math.PI * Math.pow(u, 0.8));
        L.pos.x = L.from.x + (L.to.x - L.from.x) * e;
        L.pos.z = L.from.z + (L.to.z - L.from.z) * e;
        L.groundY = L.from.y + (L.to.y - L.from.y) * e;
        L.pos.y = L.groundY + L.lift * arc;
        let dy = g.yaw - L.yawFrom; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        L.yaw = L.yawFrom + dy * e;
        L.tilt = 0.5 * Math.sin(Math.PI * Math.min(1, u * 1.45)) * (1 - u) - 0.12 * Math.sin(Math.PI * u) * u;
        L.tuck = 0.3 * Math.sin(Math.PI * u);
        L.up.lerp(v2.set(0, 1, 0), Math.min(1, dt * 6)).normalize();
        if (u >= 1) {
          L.planted = true; L.plantAge = 0; L.pos.copy(L.to); L.groundY = L.pos.y; L.yaw = L.yawFrom + dy;
          this.world.normalAt(L.pos.x, L.pos.z, L.upT).lerp(v2.set(0, 1, 0), 0.5).normalize();
          swinging--;
          if (this.onFootfall) this.onFootfall(L, Math.min(1.2, 0.55 + L.lift * 0.12));
        }
      }
    }
  }

  // F: girdle frames {pos, x, y, z}. Fills each leg's joint positions and four bone matrices.
  solve(F) {
    const { L1, L2, L3, PAD, HIP_X, HIP_Y } = LEG;
    for (const L of this.legs) {
      const f = F[L.g];
      const H = L.H.copy(f.pos).addScaledVector(f.x, L.s * HIP_X).addScaledVector(f.y, HIP_Y);
      // foot frame
      const fwd = v1.set(Math.sin(L.yaw), 0, Math.cos(L.yaw));
      Y.copy(L.up);
      Z.copy(fwd).addScaledVector(Y, -fwd.dot(Y)).normalize();
      X.crossVectors(Y, Z);
      const c = Math.cos(L.tilt), s = Math.sin(L.tilt);
      const fy = v2.copy(Y).multiplyScalar(c).addScaledVector(Z, s);
      const fz = v3.copy(Z).multiplyScalar(c).addScaledVector(Y, -s);
      L.m[3].makeBasis(X, fy, fz).setPosition(L.pos);
      const T = L.T.copy(L.pos).addScaledVector(fy, PAD);
      // cannon bone: leans back from the foot and a little towards the hip
      const cd = v4.copy(fy).addScaledVector(fz, -(0.36 + L.tuck));
      cd.x += (H.x - L.pos.x) * 0.034; cd.z += (H.z - L.pos.z) * 0.034;
      cd.normalize();
      const A = L.A.copy(T).addScaledVector(cd, L3);
      // two-bone solve hip -> ankle
      const dir = v1.copy(A).sub(H);
      let d = dir.length();
      const maxD = (L1 + L2) * 0.985;
      dir.multiplyScalar(1 / d);
      if (d > maxD) { d = maxD; A.copy(H).addScaledVector(dir, d); }
      const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
      const hh = Math.sqrt(Math.max(0, L1 * L1 - a * a));
      const pole = v2.copy(f.z).addScaledVector(f.x, L.s * 0.2);
      pole.addScaledVector(dir, -pole.dot(dir)).normalize();
      const K = L.K.copy(H).addScaledVector(dir, a).addScaledVector(pole, hh);
      const zh = v3.copy(f.z);
      setFrame(L.m[0], H, v4.copy(H).sub(K), zh);
      setFrame(L.m[1], K, v4.copy(K).sub(A), zh);
      setFrame(L.m[2], A, v4.copy(A).sub(T), zh);
    }
  }
}
