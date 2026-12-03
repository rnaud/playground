// Tandem Rally kart physics.
//
// The rigid-body core follows the structure of the kart body solver in the
// Double Dash decompilation (doldecomp/mkdd, src/Yamamoto/kartBody.cpp):
//   - MakeMassBody:      a box body, mass = 8 * density * w * h * l, box inertia
//   - DoForce / DoTq:    forces accumulate, torque = (point - centre) x force
//   - DoGForce:          gravity that depends on kart state, plus a pull along
//                        the kart's own down axis on steep ground
//   - CalcMovement:      Euler's rigid-body equations, integrated with a midpoint
//                        step in DoCalcWgVel
//   - DoWgCrl:           a cap on angular velocity
//   - GroundReflection:  a penetration impulse at a body corner, then Coulomb
//                        friction solved through the 3x3 contact mass matrix
//                        (DoCalcMassMatrix + Gauss) and clamped to the cone
//   - WallReflection:    a spring-and-damper push out of walls
//   - RigidReflection*:  kart-to-kart bumps scaled by weight ratio, with the
//                        heavier kart's side hits shoving harder
// It is a fresh JavaScript implementation in metres and seconds, not a copy of
// the original code. The decomp's driving logic (drift, mini-turbo, cornering)
// was still unmatched stubs when this was written, so that layer is our own.
import * as THREE from 'three';

const V = THREE.Vector3;
export const DT = 1 / 60;

// ---------- small helpers ----------
const _a = new V(), _b = new V(), _c = new V(), _d = new V(), _e = new V(), _n = new V(), _pv = new V();
const WORLD_UP = new V(0, 1, 0);
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;

// KartBody::MakeMassBody. Half extents hx, hy, hz.
export function makeMassBody(density, hx, hy, hz) {
  const mass = 8 * density * hx * hy * hz;
  const k = (mass / 12) * 4;
  return { mass, inertia: new V(k * (hy * hy + hz * hz), k * (hz * hz + hx * hx), k * (hx * hx + hy * hy)) };
}

// KartBody::CalcMovement: Euler's equations in the body frame.
function eulerRate(out, w, tq, I) {
  out.x = (w.y * (I.y - I.z) * w.z + tq.x) / I.x;
  out.y = (w.z * (I.z - I.x) * w.x + tq.y) / I.y;
  out.z = (w.x * (I.x - I.y) * w.y + tq.z) / I.z;
  return out;
}

// Gaussian elimination with partial pivoting on a 3x3 system (KartCtrl::Gauss).
// Returns false when the matrix is singular.
function gauss3(M, b, out) {
  const a = [[M[0], M[1], M[2], b[0]], [M[3], M[4], M[5], b[1]], [M[6], M[7], M[8], b[2]]];
  for (let c = 0; c < 3; c++) {
    let p = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-9) return false;
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = 0; r < 3; r++) {
      if (r === c) continue;
      const f = a[r][c] / a[c][c];
      for (let k = c; k < 4; k++) a[r][k] -= f * a[c][k];
    }
  }
  out[0] = a[0][3] / a[0][0]; out[1] = a[1][3] / a[1][1]; out[2] = a[2][3] / a[2][2];
  return true;
}

// KartBody::DoCalcMassMatrix: the contact mass matrix K for a point at body
// offset r on a body with diagonal inertia I. K * impulse = velocity change.
function massMatrix(mass, I, r) {
  const ix = 1 / I.x, iy = 1 / I.y, iz = 1 / I.z, im = 1 / mass;
  const m00 = iy * r.z * r.z + iz * r.y * r.y + im;
  const m10 = -iz * r.x * r.y;
  const m20 = -iy * r.x * r.z;
  const m11 = iz * r.x * r.x + ix * r.z * r.z + im;
  const m21 = -ix * r.y * r.z;
  const m22 = ix * r.y * r.y + iy * r.x * r.x + im;
  return [m00, m10, m20, m10, m11, m21, m20, m21, m22];
}

// ---------- weight classes ----------
// weight plays the role of the per-kart "_420" value used for bump ratios.
export const CLASSES = {
  light:  { density: 520, weight: 1.0, vmax: 27.0, accel: 30, turn: 2.35, drift: 1.0,  mtBoost: 1.25, grip: 15 },
  medium: { density: 640, weight: 1.5, vmax: 28.2, accel: 26, turn: 2.15, drift: 0.94, mtBoost: 1.05, grip: 14 },
  heavy:  { density: 800, weight: 2.2, vmax: 29.2, accel: 21, turn: 1.95, drift: 0.88, mtBoost: 0.9,  grip: 13 },
};

const HX = 0.62, HY = 0.3, HZ = 0.85;        // body half extents
const REST = 0.42, STATIC_COMP = 0.12;       // suspension rest length / sag
const HARDPOINTS = [                          // body-frame wheel mounts (left = +x, forward = +z)
  new V(HX - 0.06, -0.1, 0.6), new V(-HX + 0.06, -0.1, 0.6),
  new V(HX - 0.06, -0.1, -0.6), new V(-HX + 0.06, -0.1, -0.6),
];
const CORNERS = [];
for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) CORNERS.push(new V(sx * HX, sy * HY, sz * HZ));

const G_BASE = 24, G_HOP = 30, G_JUMP = 16; // DoGForce: different gravity per state
const W_MAX = 14;                             // DoWgCrl cap (rad/s)
const V_MAX = 60;                             // DoVelCrl cap (m/s)

export class Kart {
  constructor(cls, world) {
    this.cls = CLASSES[cls];
    this.className = cls;
    this.world = world;
    const body = makeMassBody(this.cls.density, HX, HY, HZ);
    this.mass = body.mass;
    this.I = body.inertia;
    this.weight = this.cls.weight;

    this.pos = new V();
    this.vel = new V();
    this.w = new V();               // angular velocity, body frame (mWg)
    this.q = new THREE.Quaternion();
    this.qInv = new THREE.Quaternion();
    this.force = new V();           // accumulated world force (_2cc)
    this.torque = new V();          // accumulated world torque (_2d8)

    this.right = new V(); this.up = new V(); this.fwd = new V(); // world axes (+x is the kart's left)
    this.groundN = new V(0, 1, 0);
    this.comp = [0, 0, 0, 0];       // suspension compression per wheel
    this.touch = 0;                 // wheels on the ground (mTouchNum)
    this.airTime = 0;
    this.surface = 'road';
    this.landImpact = 0;            // for squash animation

    this.input = { steer: 0, throttle: 0, brake: 0, drift: false };
    this.steerSmooth = 0;
    this.speed = 0;                 // signed forward speed

    // driving state
    this.hop = false; this.hopT = 0;
    this.driftDir = 0;              // -1 right, +1 left, 0 none
    this.driftHeld = false;
    this.mtCharge = 0; this.mtLast = 0;
    this.flickSide = 0;
    this.boost = 0; this.boostPower = 1.35;
    this.jumpBoost = 0;             // floaty gravity after a ramp pad
    this.crash = 0;                 // spin-out timer
    this.wheelSpin = 0;             // bad start penalty
    this.star = 0;                  // invulnerable flash after a hit
    this.flipT = 0;
    this.events = [];               // 'land', 'bump', 'wall', 'mt', 'hop'
  }

  place(p, heading) {
    this.pos.copy(p);
    this.vel.set(0, 0, 0); this.w.set(0, 0, 0);
    this.q.setFromAxisAngle(WORLD_UP, heading);
    this.driftDir = 0; this.hop = false; this.mtCharge = 0; this.boost = 0; this.crash = 0;
    this._axes();
  }

  _axes() {
    this.qInv.copy(this.q).invert();
    this.right.set(1, 0, 0).applyQuaternion(this.q);
    this.up.set(0, 1, 0).applyQuaternion(this.q);
    this.fwd.set(0, 0, 1).applyQuaternion(this.q);
  }
  toWorld(v, out = new V()) { return out.copy(v).applyQuaternion(this.q); }
  toBody(v, out = new V()) { return out.copy(v).applyQuaternion(this.qInv); }

  // DoForce: accumulate force and the torque it makes about the centre.
  addForceAt(p, f) {
    this.force.add(f);
    _e.subVectors(p, this.pos).cross(f);
    this.torque.add(_e);
  }
  // Instant impulse at a world point (used by the reflection solvers).
  applyImpulse(p, j) {
    this.vel.addScaledVector(j, 1 / this.mass);
    _e.subVectors(p, this.pos).cross(j);
    this.toBody(_e, _e);
    this.w.x += _e.x / this.I.x; this.w.y += _e.y / this.I.y; this.w.z += _e.z / this.I.z;
  }
  pointVel(p, out) {
    const ww = this.toWorld(this.w, _d);
    _e.subVectors(p, this.pos);
    return out.crossVectors(ww, _e).add(this.vel);
  }

  hit(kind) {
    if (this.star > 0 || this.crash > 0) return false;
    this.crash = kind === 'big' ? 1.4 : 1.05;
    this.driftDir = 0; this.hop = false; this.mtCharge = 0; this.boost = 0;
    this.star = this.crash + 1.2;
    this.vel.y += kind === 'big' ? 6 : 2.5;
    this.events.push('hit');
    return true;
  }

  giveBoost(t, power = 1.35) {
    this.boostPower = this.boost > 0 ? Math.max(power, this.boostPower) : power;
    this.boost = Math.max(this.boost, t);
    this.events.push('boost');
  }

  step(dt) {
    const W = this.world, c = this.cls, inp = this.input;
    this._axes();
    this.events.length = 0;
    this.force.set(0, 0, 0); this.torque.set(0, 0, 0);
    if (this.crash > 0) this.crash -= dt;
    if (this.star > 0) this.star -= dt;
    if (this.wheelSpin > 0) this.wheelSpin -= dt;
    if (this.hop) {
      this.hopT += dt; if (this.hopT > 1) this.hop = false;
      if (Math.abs(inp.steer) > 0.3) this.hopDir = inp.steer > 0 ? -1 : 1; // the drift goes the way you steer during the hop
    }
    if (this.boost > 0) this.boost -= dt;
    if (this.jumpBoost > 0) this.jumpBoost -= dt;
    this.steerSmooth += (inp.steer - this.steerSmooth) * Math.min(1, dt * 12);

    // ---- DoGForce ----
    let g = G_BASE;
    if (this.hop) g = G_HOP;
    else if (this.jumpBoost > 0 && this.touch === 0) g = G_JUMP;
    else if (this.touch === 0 && this.vel.y < 0) g = G_BASE * 1.15;
    _a.set(0, -g * this.mass, 0);
    if (this.touch > 0 && this.groundN.y < 0.9 && Math.abs(this.speed) > 12) {
      _a.addScaledVector(this.up, -0.3 * g * this.mass); // stick to steep banks
    }
    this.force.add(_a);

    // ---- suspension (one ray per wheel) ----
    const ks = this.mass * G_BASE / (4 * STATIC_COMP);
    const kd = this.mass * 3.5;
    let touch = 0;
    const nSum = _b.set(0, 0, 0);
    for (let i = 0; i < 4; i++) {
      const hp = this.toWorld(HARDPOINTS[i], _c).add(this.pos);
      const gr = W.ground(hp.x, hp.z);
      const d = (hp.y - gr.h) * gr.ny;
      const cmp = REST - d;
      if (cmp > 0 && this.up.y > 0.2) {
        touch++;
        nSum.x += gr.nx; nSum.y += gr.ny; nSum.z += gr.nz;
        const n = _n.set(gr.nx, gr.ny, gr.nz);
        const pv = this.pointVel(hp, _pv);
        const vn = pv.dot(n);
        let fmag = ks * Math.min(cmp, 0.4) - kd * Math.max(-4, Math.min(4, vn));
        if (fmag < 0) fmag = 0;
        this.addForceAt(hp, _a.copy(n).multiplyScalar(fmag));
        this.comp[i] = Math.min(cmp, 0.4);
        if (i === 0) this.surface = gr.surface;
      } else this.comp[i] = 0;
    }
    const wasAir = this.touch === 0;
    this.touch = touch;
    if (touch > 0) this.groundN.copy(nSum.normalize());
    else this.groundN.lerp(WORLD_UP, 0.05).normalize();

    // ---- integrate linear and angular velocity (DoCalcWgVel) ----
    this.vel.addScaledVector(this.force, dt / this.mass);
    const tqb = this.toBody(this.torque, _a);
    const r1 = eulerRate(new V(), this.w, tqb, this.I);
    const wMid = _c.copy(this.w).addScaledVector(r1, dt / 2);
    const r2 = eulerRate(r1, wMid, tqb, this.I);
    this.w.addScaledVector(r2, dt);

    // ---- driving layer (strat controls) ----
    if (touch >= 2) this._drive(dt, wasAir);
    else this._air(dt);

    // DoWgCrl
    const wl = this.w.length();
    if (wl > W_MAX) this.w.multiplyScalar(W_MAX / wl);
    // DoVelCrl
    const vl = this.vel.length();
    if (vl > V_MAX) this.vel.multiplyScalar(V_MAX / vl);

    // ---- DoPose: move and rotate ----
    this.pos.addScaledVector(this.vel, dt);
    const ww = this.toWorld(this.w, _a);
    const dq = new THREE.Quaternion(ww.x * dt * 0.5, ww.y * dt * 0.5, ww.z * dt * 0.5, 0).multiply(this.q);
    this.q.x += dq.x; this.q.y += dq.y; this.q.z += dq.z; this.q.w += dq.w;
    this.q.normalize();
    this._axes();

    // ---- collisions ----
    this._groundReflection();
    W.walls(this);

    // flipped and stuck: put back on the road
    if (this.up.y < 0.25 && this.touch === 0 && this.vel.length() < 3) this.flipT += dt; else this.flipT = 0;
    if (this.flipT > 1.2 || this.pos.y < -40 || !Number.isFinite(this.pos.x + this.vel.x + this.w.x + this.q.w)) {
      this.events.push('rescue');
    }
  }

  _drive(dt, wasAir) {
    const c = this.cls, inp = this.input;
    const n = this.groundN;
    const fwdG = _a.copy(this.fwd).addScaledVector(n, -this.fwd.dot(n)).normalize();
    const leftG = _b.crossVectors(n, fwdG).normalize();
    const vN = this.vel.dot(n);
    let vLong = this.vel.dot(fwdG);
    let vLat = this.vel.dot(leftG);
    const vLong0 = vLong, vLat0 = vLat;

    if (wasAir) {
      this.landImpact = Math.min(1, Math.max(this.landImpact, -vN / 9 + this.airTime * 0.6));
      if (this.airTime > 0.12) this.events.push('land');
      this.airTime = 0;
    }
    // a hop ends on landing, or once it has had time to (small hops may never lift the wheels)
    if (this.hop && (wasAir || this.hopT > 0.16)) {
      {
        this.hop = false;
        this.landImpact = Math.max(this.landImpact, 0.35);
        // landing from a hop: start drifting if steering while the button is held
        if (inp.drift && this.hopDir !== 0 && vLong > 8 && this.crash <= 0) {
          this.driftDir = this.hopDir;
          this.mtCharge = 0; this.flickSide = 0;
        }
      }
    }

    const offroad = this.surface === 'grass';
    let vmax = c.vmax * (this.vmaxScale || 1);
    if (offroad && this.boost <= 0) vmax *= 0.55;
    if (this.boost > 0) vmax = c.vmax * this.boostPower;

    // ---- DoSpeedCrl ----
    const crashed = this.crash > 0;
    if (crashed) {
      vLong *= Math.exp(-2.4 * dt);
    } else if (this.boost > 0) {
      vLong += (vmax - vLong) * Math.min(1, 4 * dt) + 4 * dt;
    } else if (this.wheelSpin > 0) {
      vLong *= Math.exp(-3 * dt);
    } else if (inp.throttle > 0 && !inp.brake) {
      if (vLong < vmax) {
        const t = Math.max(0, vLong) / vmax;
        vLong += c.accel * inp.throttle * (1 - t * t * 0.85) * dt;
        if (vLong > vmax) vLong = vmax;
      } else vLong += (vmax - vLong) * Math.min(1, 1.6 * dt);
    } else if (inp.brake) {
      if (vLong > 0.5) vLong -= 34 * dt;
      else vLong = Math.max(-9, vLong - 14 * dt);
    } else {
      vLong *= Math.exp(-0.7 * dt);
      if (Math.abs(vLong) < 0.3) vLong = 0;
    }
    if (offroad && this.boost <= 0) vLong *= Math.exp(-0.9 * dt);

    // ---- drift input (hop to start, MKDD-style stick wiggle to charge) ----
    if (inp.drift && !this.driftHeld && !this.hop && this.driftDir === 0 && !crashed && vLong > 6) {
      this.hop = true; this.hopT = 0; this.hopDir = 0;
      this.vel.addScaledVector(n, 4.8);
      this.events.push('hop');
    }
    this.driftHeld = inp.drift;
    if (this.driftDir !== 0) {
      if (!inp.drift || vLong < 5 || crashed || offroad && this.boost <= 0 && vLong < 10) {
        // release: fire the mini-turbo if it was fully charged
        if (this.mtCharge >= 1 && !crashed) {
          this.giveBoost(0.95 * c.mtBoost, 1.3);
          this.events.push('mt');
        }
        this.driftDir = 0; this.mtCharge = 0;
      } else {
        const rel = -this.steerSmooth * this.driftDir; // +1 = steering into the drift
        this.mtCharge += dt * (0.28 + Math.max(0, rel) * 0.12);
        // a flick: hard into the turn, then out
        if (rel > 0.55 && this.flickSide <= 0) { this.flickSide = 1; this.mtCharge += 0.2; }
        else if (rel < -0.2 && this.flickSide >= 0) { this.flickSide = -1; this.mtCharge += 0.12; }
      }
    }

    // ---- DoCutSlide: lateral grip ----
    const drifting = this.driftDir !== 0;
    let grip = c.grip;
    if (drifting) grip = 2.4;
    if (crashed) grip = 1.5;
    if (offroad) grip *= 0.8;
    const latLoss = vLat * (1 - Math.exp(-grip * dt));
    vLat -= latLoss;
    // while drifting most of the scrubbed slide is turned back into forward speed
    if (drifting && vLong > 0) vLong = Math.min(Math.max(vLong, vmax * 1.02), vLong + Math.abs(latLoss) * 0.9);
    if (drifting) vLat += -this.driftDir * 2.6 * dt * Math.min(1, vLong / 15); // swing out wide

    this.vel.copy(n).multiplyScalar(vN).addScaledVector(fwdG, vLong).addScaledVector(leftG, vLat);
    this.speed = vLong;

    // body roll and pitch: the velocity change acts at ground level under the centre
    const dvLat = vLat - vLat0, dvLong = vLong - vLong0;
    const f = _c.copy(leftG).multiplyScalar(dvLat * this.mass / dt * 0.45).addScaledVector(fwdG, dvLong * this.mass / dt * 0.3);
    const lever = _d.copy(this.up).multiplyScalar(-0.35);
    const tq = lever.cross(f);
    this.toBody(tq, tq);
    this.w.x += tq.x / this.I.x * dt; this.w.z += tq.z / this.I.z * dt;

    // ---- DoYawCrl ----
    const s = this.steerSmooth;
    const dirSign = vLong >= -0.5 ? 1 : -1;
    const sp = Math.abs(vLong);
    let target;
    if (crashed) {
      target = 9.5;
    } else if (drifting) {
      const rel = -s * this.driftDir;
      target = this.driftDir * c.turn * c.drift * (0.78 + 0.42 * rel) * Math.min(1, sp / 10);
    } else {
      const lowSpeed = Math.min(1, sp / 5);
      const hiSpeed = 1 - 0.28 * Math.min(1, sp / c.vmax);
      target = -s * c.turn * lowSpeed * hiSpeed * dirSign * (offroad ? 0.85 : 1);
    }
    const ww = this.toWorld(this.w, _d);
    const yawNow = ww.dot(n);
    ww.addScaledVector(n, (target - yawNow) * Math.min(1, (crashed ? 6 : 11) * dt));
    this.toBody(ww, this.w);
    // light angular damping on the ground (DoPoseCrl)
    this.w.x *= Math.exp(-2.5 * dt); this.w.z *= Math.exp(-2.5 * dt);
    this._rollLimit(n, dt);
  }

  // DoRollLimit / DoPitchLim: past ~30 degrees from the ground normal, push back hard
  _rollLimit(n, dt) {
    const ax = _a.crossVectors(this.up, n);
    const s = ax.length();
    if (s < 0.5) return;
    ax.multiplyScalar((s - 0.5) * 60 * dt);
    const ww = this.toWorld(this.w, _b).add(ax);
    this.toBody(ww, this.w);
  }

  _air(dt) {
    this.airTime += dt;
    // DoAirCrl / DoRollLimit / DoPitchLim: pull the kart back upright, gently
    const ax = _a.crossVectors(this.up, WORLD_UP);
    const tilt = Math.asin(clamp(ax.length(), 0, 1));
    const k = tilt > 0.6 ? 26 : 7;
    ax.multiplyScalar(k * dt);
    const ww = this.toWorld(this.w, _b).add(ax);
    // a little steering in the air
    if (this.crash <= 0) {
      const target = (this.driftDir !== 0 ? this.driftDir * 1.4 : -this.steerSmooth * this.cls.turn * 0.45);
      const yaw = ww.dot(WORLD_UP);
      ww.addScaledVector(WORLD_UP, (target - yaw) * Math.min(1, 3 * dt));
    }
    this.toBody(ww, this.w);
    this.w.x *= Math.exp(-1.6 * dt); this.w.z *= Math.exp(-1.6 * dt);
    if (this.driftDir !== 0 && !this.input.drift) this.driftDir = 0;
  }

  // KartBody::GroundReflection over the eight body corners (CheckVertexReflection).
  // Sequential impulses: each corner sees the velocity left by the previous one.
  _groundReflection() {
    const W = this.world;
    let frict = false, maxDepth = 0;
    const nMax = new V();
    for (const cb of CORNERS) {
      const p = this.toWorld(cb, new V()).add(this.pos);
      const gr = W.ground(p.x, p.z);
      const depth = (gr.h - p.y) * gr.ny;
      if (depth <= 0) continue;
      const n = new V(gr.nx, gr.ny, gr.nz);
      if (depth > maxDepth) { maxDepth = depth; nMax.copy(n); }
      const pv = this.pointVel(p, new V());
      const vn = pv.dot(n);
      // normal: restitution on the approach speed plus a soft push out
      let dvn = Math.max(0, -vn) * 1.15 + Math.min(depth, 0.3) * 4;
      if (dvn <= 0) continue;
      dvn = Math.min(dvn, 20);                        // the 65-unit cap in the original
      if (vn < -4) this.landImpact = Math.min(1, Math.max(this.landImpact, -vn / 12));
      const rb = this.toBody(_c.subVectors(p, this.pos), new V());
      const K = massMatrix(this.mass, this.I, rb);
      const nb = this.toBody(n, new V());
      // effective mass along the normal: 1 / (n . K n)
      const kn = nb.x * (K[0] * nb.x + K[1] * nb.y + K[2] * nb.z) + nb.y * (K[3] * nb.x + K[4] * nb.y + K[5] * nb.z) + nb.z * (K[6] * nb.x + K[7] * nb.y + K[8] * nb.z);
      const jn = dvn / kn;
      this.applyImpulse(p, n.clone().multiplyScalar(jn));
      // friction: solve K j = -vt in the body frame, clamp to the friction cone
      const pv2 = this.pointVel(p, new V());
      const vt = pv2.addScaledVector(n, -pv2.dot(n));
      const vtb = this.toBody(vt, new V());
      const out = [0, 0, 0];
      if (gauss3(K, [-vtb.x, -vtb.y, -vtb.z], out)) {
        const jt = new V(out[0], out[1], out[2]);
        const lim = 0.5 * jn;
        const l2 = jt.lengthSq();
        if (l2 > lim * lim) jt.multiplyScalar(Math.sqrt(lim * lim / l2));
        this.applyImpulse(p, this.toWorld(jt, new V()));
        frict = true;
      }
    }
    if (maxDepth > 0) this.pos.addScaledVector(nMax, Math.min(maxDepth, 0.3) * 0.6);
    if (frict) { this.vel.multiplyScalar(1.005); }
  }
}

// KartBody::RigidReflectionPower: how hard each kart pushes the other.
function reflectionPower(a, b) {
  let pa = a.weight / b.weight; pa = pa <= 1 ? 1 : pa * 1.5;
  let pb = b.weight / a.weight; pb = pb <= 1 ? 1 : pb * 1.5;
  const aStar = a.boost > 0 && a.boostPower > 1.4, bStar = b.boost > 0 && b.boostPower > 1.4;
  if (aStar && !bStar) { pa = 3; pb = 1; }
  if (bStar && !aStar) { pb = 3; pa = 1; }
  return [pa, pb];
}

// KartBody::RigidReflection: kart A pushes kart B. n points from A to B.
function rigidReflection(a, b, n, depth, pa, pb) {
  b.pos.addScaledVector(n, depth / 2);
  const rel = _a.subVectors(b.vel, a.vel).dot(n);
  // angle between B's heading and the contact direction
  const ang = Math.acos(clamp(b.fwd.dot(n) * -1, -1, 1)) * 180 / Math.PI;
  let dv;
  if (pb < pa && ang > 45 && ang < 135) {
    dv = Math.min(130 * (pa / pb), 300) / 130 * 5.5;  // heavier kart side-swipes: big shove
  } else {
    dv = (pa * depth * 30 - 0.75 * pa * rel);
    if (dv < 0) return 0;
    dv = Math.max(dv, 2.2);
  }
  b.vel.x += n.x * dv; b.vel.z += n.z * dv; b.vel.y += n.y * dv * 0.1;
  b.w.y += (Math.random() - 0.5) * dv * 0.15;
  return dv;
}

export function kartBumps(karts) {
  const n = new V();
  for (let i = 0; i < karts.length; i++) for (let j = i + 1; j < karts.length; j++) {
    const a = karts[i], b = karts[j];
    n.subVectors(b.pos, a.pos);
    if (Math.abs(n.y) > 1.4) continue;
    n.y = 0;
    const d = n.length();
    const R = 1.55;
    if (d >= R || d < 1e-4) continue;
    n.multiplyScalar(1 / d);
    const depth = R - d;
    const [pa, pb] = reflectionPower(a, b);
    const s1 = rigidReflection(a, b, n, depth, pa, pb);
    n.negate();
    const s2 = rigidReflection(b, a, n, depth, pb, pa);
    const s = Math.max(s1, s2);
    a.events.push('bump'); b.events.push('bump');
    a.bumpPower = b.bumpPower = s;
    // a boosting heavy kart can knock a light one into a spin
    if (pa >= 3) b.hit('small'); else if (pb >= 3) a.hit('small');
  }
}
