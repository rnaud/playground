// Procedural motion for the Lantern Keeper. There are no keyframe clips: every pose is computed
// each frame from a handful of signals (velocity, gait phase, jump state, look target) and each of
// Disney's twelve principles is a switch in `P` that turns one layer of that computation on or off.
import * as THREE from 'three';
import { DIM } from './rig.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const frac = (x) => x - Math.floor(x);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Damped spring: the workhorse of follow-through, overlap and settle.
class Spring {
  constructor(x = 0) { this.x = x; this.v = 0; }
  step(target, hz, zeta, dt) {
    const w = TAU * hz;
    let n = Math.max(1, Math.ceil(dt / 0.008)); const h = dt / n;
    while (n--) { this.v += (-2 * zeta * w * this.v - w * w * (this.x - target)) * h; this.x += this.v * h; }
    return this.x;
  }
  snap(target) { this.x = target; this.v = 0; return target; }
}

// Spring-bone chain: each bone chases a world-space tail point that has inertia, gravity and
// a pull back to its rest direction. This is the "straight ahead" half of the animation.
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _a = new THREE.Vector3(),
  _n = new THREE.Vector3(), _c = new THREE.Vector3(), _q2 = new THREE.Quaternion(), _axis = new THREE.Vector3();
class SpringChain {
  constructor(ch, { stiff, drag, gravity, hit = [] }) {
    this.ch = ch; this.stiff = stiff; this.drag = drag; this.gravity = gravity;
    this.hit = hit;                                  // sphere colliders: [object, local y, radius]
    this.joints = ch.bones.map((bone) => ({ bone, rest: bone.quaternion.clone(), tail: new THREE.Vector3(), prev: new THREE.Vector3(), init: false }));
    this.prevDt = 1 / 60;
  }
  kick(v) { for (const j of this.joints) j.prev.sub(v); }
  update(dt, on) {
    const { seg, dir } = this.ch;
    _axis.set(0, dir, 0);
    for (const j of this.joints) {
      const b = j.bone, parent = b.parent;
      parent.matrixWorld.decompose(_p, _q, _s);
      _p.copy(b.position).applyMatrix4(parent.matrixWorld);          // bone origin, world
      _q.multiply(j.rest);                                           // rest orientation, world
      _a.copy(_axis).applyQuaternion(_q);                            // rest direction, world
      if (!on || !j.init) {
        j.tail.copy(_a).multiplyScalar(seg).add(_p); j.prev.copy(j.tail); j.init = true;
        b.quaternion.copy(j.rest);
      } else {
        _n.copy(j.tail).sub(j.prev).multiplyScalar((dt / this.prevDt) * Math.exp(-this.drag * dt));
        _n.add(j.tail).addScaledVector(_a, this.stiff * dt);
        _n.y -= this.gravity * dt;
        for (const [obj, y, r] of this.hit) {            // keep ears off the head and the scarf off the belly
          _c.set(0, y, 0).applyMatrix4(obj.matrixWorld);
          const d = _n.distanceTo(_c);
          if (d < r) _n.sub(_c).multiplyScalar(r / Math.max(d, 1e-5)).add(_c);
        }
        _n.sub(_p).normalize();
        j.prev.copy(j.tail);
        j.tail.copy(_n).multiplyScalar(seg).add(_p);
        _n.applyQuaternion(_q2.copy(_q).invert()).normalize();
        b.quaternion.copy(j.rest).multiply(_q2.setFromUnitVectors(_axis, _n));
      }
      b.updateMatrix();
      b.matrixWorld.multiplyMatrices(parent.matrixWorld, b.matrix);
    }
    this.ch.tip.updateMatrix();
    this.ch.tip.matrixWorld.multiplyMatrices(this.ch.tip.parent.matrixWorld, this.ch.tip.matrix);
    this.prevDt = dt;
  }
}

export const PRINCIPLES = [
  ['squash', 'Squash & stretch', 'Body and head compress on landings and crouches, stretch on take-off and in the air.'],
  ['antic', 'Anticipation', 'A crouch before the jump, a lean back before the first step, the head turning before the body.'],
  ['staging', 'Staging', 'The camera follows with lead room, and a key light and vignette keep the eye on the character.'],
  ['pose', 'Straight ahead & pose to pose', 'Gait poses are blended and layered with simulation. Off: only the eight key poses, held.'],
  ['follow', 'Follow through & overlap', 'Ears, tail, antenna and scarf are spring chains; arms and head lag and settle with overshoot.'],
  ['ease', 'Slow in & slow out', 'Speed, turns, foot swings and head turns ease in and out. Off: everything is linear.'],
  ['arcs', 'Arcs', 'Feet, hands and hips travel on curves and the body banks into turns. Off: straight lines.'],
  ['secondary', 'Secondary action', 'Blinks, breathing, tail wags, ear twitches, the lantern pulse and dust puffs.'],
  ['timing', 'Timing', 'Cadence changes with speed and landings are held for a beat. Off: one tempo for everything.'],
  ['exaggerate', 'Exaggeration', 'Amplitudes are pushed by the slider below. Off: about a third of normal.'],
  ['solid', 'Solid drawing', 'Squash keeps volume, and the idle pose is asymmetric. Off: volume changes and mirrored "twins".'],
  ['appeal', 'Appeal', 'Curious head tilts, eyes that find the cursor, glints, toes turned out, a personal tempo.'],
];

export class Character {
  constructor(rig) {
    this.rig = rig;
    this.P = Object.fromEntries(PRINCIPLES.map(([k]) => [k, true]));
    this.params = { ex: 1, weight: 0.4 };
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.prevVel = new THREE.Vector3();
    this.yaw = 0; this.yawRate = 0; this.y = 0; this.vy = 0;
    this.phase = 0; this.t = 0; this.state = 'ground'; this.timer = 0; this.startHold = 0; this.started = false;
    this.landHold = 0; this.hitStop = 0;
    this.emote = null; this.emoteT = 0;
    this.sq = new Spring(1); this.headSq = new Spring(1);
    this.lean = new Spring(0); this.bank = new Spring(0);
    this.headYaw = new Spring(0); this.headPitch = new Spring(0); this.chestYaw = new Spring(0);
    this.arm = [0, 1].map(() => ({ sx: new Spring(0), sz: new Spring(0), ex: new Spring(-0.3), ez: new Spring(0) }));
    this.mv = 0; this.blink = 0; this.nextBlink = 2; this.nextTwitch = 3; this.eyeOpen = 1; this.eyeBig = new Spring(1);
    this.chains = {
      earL: new SpringChain(rig.ears[0], { stiff: 1.5, drag: 5, gravity: 1.1, hit: [[rig.head, 0.17, 0.255]] }),
      earR: new SpringChain(rig.ears[1], { stiff: 1.5, drag: 5, gravity: 1.1, hit: [[rig.head, 0.17, 0.255]] }),
      antenna: new SpringChain(rig.antenna, { stiff: 5, drag: 2.2, gravity: 0.1 }),
      tail: new SpringChain(rig.tail, { stiff: 3, drag: 5, gravity: 0.4, hit: [[rig.hips, 0.12, 0.21]] }),
      scarf: new SpringChain(rig.scarfEnd, { stiff: 0.5, drag: 4, gravity: 2.2, hit: [[rig.hips, 0.12, 0.205], [rig.hips, 0.26, 0.16]] }),
    };
    this.onDust = () => {};
    this.footDown = [true, true];
    this.debug = {};
  }

  jump() {
    if (this.state !== 'ground' || this.emote) return;
    if (this.P.antic) { this.state = 'antic'; this.timer = 0; } else this.launch(3.2);
  }
  launch(v) { this.state = 'air'; this.vy = v; this.y = 0.001; if (this.P.squash) this.sq.v += 5 * this.E; }
  play(name) { if (this.state === 'ground' && !this.emote) { this.emote = name; this.emoteT = 0; } }

  get E() { return this.P.exaggerate ? this.params.ex : 0.3; }

  update(dt, inp) {
    const { P, rig } = this, E = this.E, W = this.params.weight;
    const tempo = P.timing ? lerp(1.3, 0.72, W) : 1;
    this.t += dt;
    const grounded = this.state === 'ground' || this.state === 'antic';

    // ------------------------------------------------------------------ locomotion
    const maxSp = (inp.run ? 1.3 : 0.58) * (P.timing ? lerp(1.12, 0.85, W) : 1);
    const want = _want.set(inp.move.x, 0, inp.move.y).multiplyScalar(maxSp);
    let wantLen = want.length();
    if (this.state === 'antic' || this.emote || this.landHold > 0) { want.set(0, 0, 0); wantLen = 0; }
    const speed0 = this.vel.length();
    if (wantLen > 0.1 && !this.started && speed0 < 0.08 && P.antic && grounded) {
      this.startHold = 0.13 / tempo; this.lean.v -= 3.2 * E; this.sq.v -= 1.6 * E;   // lean back, then go
    }
    this.started = wantLen > 0.1;
    if (this.startHold > 0) { this.startHold -= dt; want.set(0, 0, 0); }
    this.prevVel.copy(this.vel);
    if (grounded) {
      if (P.ease) this.vel.lerp(want, 1 - Math.exp(-(wantLen > speed0 ? 5.5 : 7.5) * tempo * dt));
      else this.vel.copy(want);
    }
    this.pos.addScaledVector(this.vel, dt);
    const r = Math.hypot(this.pos.x, this.pos.z);
    if (r > 3.3) { this.pos.x *= 3.3 / r; this.pos.z *= 3.3 / r; }
    const speed = this.vel.length();
    const prevYaw = this.yaw;
    const heading = wantLen > 0.1 ? Math.atan2(want.x, want.z) : (speed > 0.08 ? Math.atan2(this.vel.x, this.vel.z) : this.yaw);
    const dYaw = wrap(heading - this.yaw);
    if (grounded) this.yaw += P.ease ? dYaw * (1 - Math.exp(-9 * tempo * dt)) : Math.sign(dYaw) * Math.min(Math.abs(dYaw), 7 * dt);
    this.yawRate = lerp(this.yawRate, wrap(this.yaw - prevYaw) / dt, 0.3);
    const fwd = _fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const accF = (this.vel.dot(fwd) - this.prevVel.dot(fwd)) / dt;

    // ------------------------------------------------------------------ gait clock
    const sN = clamp(speed / 0.6, 0, 1), runAmt = sstep(0.7, 1.15, speed);
    const stride = P.timing ? lerp(0.2, 0.34, sN) + runAmt * 0.3 : 0.3;
    const duty = lerp(0.62, 0.4, runAmt);
    if (grounded) this.phase += (speed / stride) * dt;
    const ph = P.pose ? this.phase : Math.round(this.phase * 8) / 8;
    this.mv = clamp(speed / 0.15, 0, 1);
    const mv = this.mv;

    // ------------------------------------------------------------------ jump / land
    let sqTarget = 1, airT = 0;
    if (this.state === 'antic') {
      const T = (P.timing ? 0.2 : 0.14) / tempo;
      this.timer += dt;
      const c = clamp(this.timer / T, 0, 1);
      sqTarget = 1 - 0.34 * E * (P.ease ? c * (2 - c) : c);
      if (this.timer >= T) this.launch(3.2 * lerp(1.06, 0.94, W));
    } else if (this.state === 'air') {
      const g = 8.5 * lerp(0.9, 1.25, W);
      this.vy -= g * dt; this.y += this.vy * dt;
      airT = 1;
      sqTarget = 1 + clamp(Math.abs(this.vy) * 0.07, 0, 0.3) * E;
      if (this.y <= 0) {
        const impact = -this.vy;
        this.y = 0; this.vy = 0; this.state = 'ground';
        this.sq.v -= impact * 1.7 * E;
        if (P.timing) { this.landHold = 0.1 + 0.08 * W; this.hitStop = impact > 2 ? 0.05 : 0; }
        this.vel.multiplyScalar(0.45);
        if (P.secondary) this.onDust(this.pos, clamp(impact / 3, 0.3, 1.2));
      }
    }
    if (this.landHold > 0) this.landHold -= dt;

    // ------------------------------------------------------------------ emotes (pose to pose)
    let wave = 0, take = 0, takePop = 0, et = 0;
    if (this.emote) {
      this.emoteT += dt * tempo; et = this.emoteT;
      if (this.emote === 'wave') {
        wave = sstep(P.antic ? 0.12 : 0, 0.38, et) * (1 - sstep(1.75, 2.05, et));
        if (P.antic && et < 0.14) sqTarget = 1 - 0.1 * E;
        if (et > 2.1) this.emote = null;
      } else {
        take = et < 0.26 ? 1 : 0;
        takePop = sstep(0.26, 0.3, et) * (1 - sstep(1.0, 1.3, et));
        if (take) sqTarget = P.antic ? 1 - 0.3 * E : 1;
        else if (et < 0.95) sqTarget = 1 + 0.16 * E;
        if (et >= 0.26 && !this.popped) {
          this.popped = true; this.sq.v += 6 * E;
          if (this.state === 'ground') { this.state = 'air'; this.vy = 1.3; this.y = 0.001; }
          this.chains.earL.kick(_k.set(0, 0.03 * E, 0)); this.chains.earR.kick(_k);
        }
        if (et > 1.4) { this.emote = null; this.popped = false; }
      }
    }

    // ------------------------------------------------------------------ whole-body springs
    const zF = P.follow ? 0.36 : 1;
    const sq = this.sq.step(sqTarget, 3.3 * tempo, zF, dt);
    const hsq = P.follow ? this.headSq.step(sq, 2.6 * tempo, 0.4, dt) : this.headSq.snap(sq);
    const leanT = clamp(accF * 0.03, -0.3, 0.3) * E + speed * 0.24 * E + runAmt * 0.16 * E;
    const lean = P.follow ? this.lean.step(leanT, 2.4 * tempo, 0.42, dt) : this.lean.snap(leanT);
    const bankT = P.arcs ? clamp(-this.yawRate * speed * 0.12, -0.3, 0.3) * E : 0;
    const bank = P.follow ? this.bank.step(bankT, 2.2 * tempo, 0.5, dt) : this.bank.snap(bankT);

    // ------------------------------------------------------------------ hips
    const c1 = Math.cos(TAU * (ph - duty / 2)), c2 = Math.cos(2 * TAU * (ph - duty / 2));
    const idle = 1 - mv;
    const breathe = P.secondary ? Math.sin(this.t * 1.8) : 0;
    const shift = P.solid ? Math.tanh(Math.sin(this.t * 0.33) * 2.2) : 0;          // weight on one leg, then the other
    const bob = lerp(0.017, -0.034, runAmt) * (0.5 + 0.5 * E) * mv * c2;
    let hipsY = DIM.hipH - 0.014 * mv - 0.02 * runAmt + bob - (1 - sq) * 0.2 + breathe * 0.002 * idle - Math.abs(shift) * 0.006 * idle;
    if (!airT) hipsY = Math.min(hipsY, DIM.hipH + 0.01);
    const sway = (P.arcs ? 0.02 * E * mv * (1 - runAmt * 0.6) * c1 : 0) + shift * 0.022 * idle;
    const roll = 0.07 * E * mv * c1 + shift * 0.05 * idle;
    const twist = -0.17 * E * mv * Math.cos(TAU * ph);
    rig.root.position.set(this.pos.x, this.y, this.pos.z);
    rig.root.rotation.set(0, this.yaw, 0);
    rig.hips.position.set(sway, hipsY, 0);
    rig.hips.rotation.set(lean * 0.45 - take * 0.1, twist, roll + bank * 0.6 - wave * 0.05);

    // ------------------------------------------------------------------ spine: line of action + squash
    const [s0, s1, s2] = rig.spine;
    const sy = P.squash ? 1 + (sq - 1) * 0.75 : 1;
    const sw = P.squash && P.solid ? 1 / Math.sqrt(sy) : 1;
    s0.scale.set(sw, sy, sw);
    s0.rotation.set(0, 0, 0);
    s1.rotation.set(lean * 0.35 + take * 0.2 - takePop * 0.12, -twist * 0.9, -roll * 0.7 + bank * 0.3 + wave * 0.06);
    const chestS = 1 + breathe * 0.012 * (0.4 + idle * 0.6);
    s2.scale.setScalar(chestS);

    // ------------------------------------------------------------------ head: look, lead, stabilise
    let lookYaw = 0, lookPitch = 0;
    if (inp.look && P.appeal && !take) {
      const dx = inp.look.x - this.pos.x, dz = inp.look.z - this.pos.z, dy = inp.look.y - (this.y + 0.75);
      if (dx * dx + dz * dz > 0.09) {
        lookYaw = clamp(wrap(Math.atan2(dx, dz) - this.yaw), -1.25, 1.25);
        lookPitch = clamp(-Math.atan2(dy, Math.hypot(dx, dz)), -0.5, 0.45);
      }
    }
    if (mv > 0.2) { lookYaw *= 0.45; if (P.antic) lookYaw += clamp(dYaw * 0.7, -0.9, 0.9); }
    if (take) { lookPitch = 0.45; lookYaw = 0; }
    if (takePop) lookPitch = -0.18;
    const hz = (P.follow ? 2.6 : 3.4) * tempo, hzeta = P.follow ? 0.55 : 1;
    let hy, hp;
    if (P.ease) { hy = this.headYaw.step(lookYaw, hz, hzeta, dt); hp = this.headPitch.step(lookPitch, hz, hzeta, dt); }
    else {
      hy = this.headYaw.x += clamp(lookYaw - this.headYaw.x, -4 * dt, 4 * dt);
      hp = this.headPitch.x += clamp(lookPitch - this.headPitch.x, -4 * dt, 4 * dt);
    }
    const cy = this.chestYaw.step(hy * 0.28, 1.6 * tempo, 0.8, dt);
    s2.rotation.set(lean * 0.2, twist * -0.5 + cy, bank * 0.1);
    const nod = 0.055 * E * mv * Math.cos(2 * TAU * ph - 1.1);
    const tilt = P.appeal ? hy * 0.16 + Math.sin(this.t * 0.47) * 0.05 * idle + wave * 0.16 : 0;
    rig.neck.rotation.set(-lean * 0.75 + nod, 0, -(roll * 0.3 + bank * 0.6) * 0.8);
    rig.head.rotation.set(hp, hy - cy, tilt, 'YXZ');
    const hs = P.squash ? 1 + (hsq - sy) * 0.6 : 1, hw = P.squash && P.solid ? 1 / Math.sqrt(hs) : 1;
    rig.head.scale.set(hw, hs, hw);

    // eyes: lead the head, blink, widen
    if (P.secondary) {
      this.nextBlink -= dt;
      if (this.nextBlink < 0) { this.blink = 0.14; this.nextBlink = 1.6 + Math.random() * 3.4; }
      if (Math.abs(this.headYaw.v) > 2.4 && this.blink <= 0 && this.nextBlink > 0.5) { this.blink = 0.14; this.nextBlink = 2 + Math.random() * 3; }
    }
    this.blink -= dt;
    const open = take ? 0.08 : (this.blink > 0 ? 0.08 + 0.92 * Math.abs(1 - this.blink / 0.07) : 1);
    const big = this.eyeBig.step(1 + takePop * 0.4 * E + airT * 0.08, 5, 0.4, dt);
    const ex = P.appeal ? clamp(lookYaw - hy, -0.6, 0.6) * 0.03 : 0, ey = P.appeal ? clamp(lookPitch - hp, -0.5, 0.5) * -0.025 : 0;
    for (const e of rig.eyes) {
      e.joint.position.set(e.home.x + ex, e.home.y + ey, e.home.z);
      e.ball.scale.set(big, big * open, 1);
      e.glint.visible = P.appeal && open > 0.5;
      e.glint.position.set(0.012 - ex * 0.5, 0.02 * big, 0.023);
    }

    // ------------------------------------------------------------------ arms (targets, then springs for overlap)
    const lag = P.follow ? 0.5 : 0;
    const swing = (0.55 + 0.55 * runAmt) * (0.35 + 0.65 * E) * mv;
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1, a = this.arm[i], sgn = side;
      const c = Math.cos(TAU * ph - lag), ce = Math.cos(TAU * ph - lag * 2.4);
      const asym = P.solid && i ? 1 : 0;
      let tsx = sgn * swing * c + 0.06 + asym * 0.1 * idle;
      let tsz = 0.3 - asym * 0.1 * idle + runAmt * 0.12 + breathe * 0.015 * idle;
      let tex = -(0.3 + asym * 0.2 * idle + runAmt * 0.95 + (P.arcs ? 0.45 * swing * Math.max(0, -sgn * ce) : 0));
      let tez = 0;
      if (this.state === 'antic') { tsx = 0.95 * E + 0.2; tsz = 0.5; tex = -0.5; }
      if (airT) { const up = sstep(-1.5, 2.5, this.vy); tsx = lerp(-0.3, -1.3, up); tsz = lerp(1.5, 0.9, up); tex = -0.35; }
      if (take) { tsx = -0.5; tsz = 0.15; tex = -1.7; }
      if (takePop) { tsx = -0.2; tsz = 1.45 * (0.6 + 0.4 * E); tex = -0.15; }
      if (wave && i === 1) {
        tsx = lerp(tsx, -0.85, wave); tsz = lerp(tsz, 1.35, wave); tex = lerp(tex, -0.3, wave);
        tez = wave * (0.75 + Math.sin(et * 15) * 0.5 * (0.5 + 0.5 * E));
      }
      let x, z, e, ez;
      if (P.follow) {
        x = a.sx.step(tsx, 4.2 * tempo, 0.55, dt); z = a.sz.step(tsz, 4.2 * tempo, 0.55, dt);
        e = a.ex.step(tex, 3.2 * tempo, 0.45, dt); ez = a.ez.step(tez, 6, 0.6, dt);
      } else { x = a.sx.snap(tsx); z = a.sz.snap(tsz); e = a.ex.snap(tex); ez = a.ez.snap(tez); }
      const A = rig.arms[i];
      A.shoulder.rotation.set(x, 0, side * z, 'ZXY');
      A.elbow.rotation.set(e, 0, side * ez);
      A.wrist.rotation.set(P.follow ? clamp(-a.ex.v * 0.03, -0.5, 0.5) : 0, 0, 0);    // the mitten drags behind the forearm
    }

    // ------------------------------------------------------------------ legs: plant feet, solve IK
    rig.hips.updateMatrix();
    _hq.copy(rig.hips.quaternion); _hqi.copy(_hq).invert();
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1, L = rig.legs[i];
      const phi = frac(ph + (i ? 0.5 : 0));
      const a = duty * stride / 2;
      let fx = side * (DIM.hipW + 0.005 - 0.022 * mv), fy = 0, fz = 0, pitch = 0;
      if (phi < duty) {
        const t = phi / duty;
        fz = lerp(a, -a, t);
        pitch = -(1 - sstep(0, 0.22, t)) * 0.4 + sstep(0.72, 1, t) * 0.55;
        fy = Math.max(0, Math.sin(pitch)) * 0.07;
        if (!this.footDown[i]) { this.footDown[i] = true; if (runAmt > 0.5 && P.secondary && grounded) this.onDust(_p.set(fx, 0, fz).applyAxisAngle(_up, this.yaw).add(this.pos), 0.25); }
      } else {
        const s = (phi - duty) / (1 - duty), e = P.ease ? s * s * (3 - 2 * s) : s;
        const lift = (0.055 + 0.05 * runAmt) * (0.5 + 0.5 * E);
        fz = lerp(-a, a, e);
        fy = P.arcs ? lift * Math.pow(Math.sin(Math.PI * s), 0.75) + 0.02 * (1 - s) : lift * 0.7;
        pitch = lerp(0.55, -0.4, P.arcs ? e : s);
        this.footDown[i] = false;
      }
      fz *= mv; fy *= mv; pitch *= mv;
      if (airT) {                                       // tuck in the air, reach for the ground on the way down
        const up = sstep(-2.5, 2.5, this.vy);
        const tuck = (1 - Math.abs(up * 2 - 1)) * 0.07;
        fy = Math.max(-this.y, lerp(-0.03, 0.0, up) + tuck); fz = lerp(0.05, -0.05, up) + side * 0.015; pitch = lerp(-0.2, 0.75, up);
      }
      if (takePop && !airT) { pitch = 0.5; fy = 0.03; }
      // ankle target in hips space
      _t.set(fx, fy + DIM.ankle, fz).sub(rig.hips.position).applyQuaternion(_hqi);
      _d.copy(_t).sub(L.hip.position);
      const l1 = DIM.thigh, l2 = DIM.shin;
      const len = clamp(_d.length(), 0.03, l1 + l2 - 0.0015);
      _d.normalize();
      const a1 = Math.acos(clamp((l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), -1, 1));
      const kb = Math.PI - Math.acos(clamp((l1 * l1 + l2 * l2 - len * len) / (2 * l1 * l2), -1, 1));
      _pole.set(side * 0.3, 0, 1).applyQuaternion(_hqi).normalize();
      _ax.crossVectors(_d, _pole).normalize();
      _qa.setFromUnitVectors(_down, _d);
      L.hip.quaternion.setFromAxisAngle(_ax, a1).multiply(_qa);
      _axl.copy(_ax).applyQuaternion(_q.copy(L.hip.quaternion).invert());
      L.knee.quaternion.setFromAxisAngle(_axl, -kb);
      _foot.setFromEuler(_e.set(pitch, side * (P.appeal ? 0.2 : 0), 0, 'YXZ'));
      L.ankle.quaternion.copy(_q.copy(_hq).multiply(L.hip.quaternion).multiply(L.knee.quaternion).invert()).multiply(_foot);
    }

    // ------------------------------------------------------------------ secondary action
    const wag = P.secondary ? Math.sin(this.t * 7) * 0.35 * idle * (0.4 + 0.6 * wave) + Math.sin(this.t * 2.1) * 0.12 * idle : 0;
    rig.tail.root.rotation.set(-1.15, wag + twist * 1.5, 0);
    if (P.secondary) {
      this.nextTwitch -= dt;
      if (this.nextTwitch < 0 && idle > 0.9) {
        this.nextTwitch = 2.5 + Math.random() * 4;
        (Math.random() < 0.5 ? this.chains.earL : this.chains.earR).kick(_k.set(0, 0.012, -0.006));
      }
    }
    const pulse = P.secondary ? 0.55 + Math.sin(this.t * 2.6) * 0.2 + airT * 0.5 + takePop * 0.9 + wave * 0.35 : 0.55;
    rig.antennaBall.material.emissiveIntensity = pulse;
    rig.glow.intensity = pulse * 0.6;

    // ------------------------------------------------------------------ straight-ahead layer
    rig.root.updateMatrixWorld(true);
    for (const k in this.chains) this.chains[k].update(dt, P.follow);

    this.debug = { speed, phase: frac(ph), sq, state: this.emote || this.state, runAmt };
  }
}

const _want = new THREE.Vector3(), _fwd = new THREE.Vector3(), _k = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0),
  _hq = new THREE.Quaternion(), _hqi = new THREE.Quaternion(), _t = new THREE.Vector3(), _d = new THREE.Vector3(),
  _pole = new THREE.Vector3(), _ax = new THREE.Vector3(), _axl = new THREE.Vector3(), _qa = new THREE.Quaternion(),
  _down = new THREE.Vector3(0, -1, 0), _foot = new THREE.Quaternion(), _e = new THREE.Euler();
