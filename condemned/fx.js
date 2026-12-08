// Condemned: dust, chips, flashes and shock rings (the puff and chip simulation is adapted from Topple).
// Everything here lives on the page only: the physics reports blasts, breaks, crushed and pulverised pieces,
// and this turns them into a cloud that billows out low along the ground, rises, drifts on the wind and
// thins out over several seconds, plus fragments that skitter and a white-hot flash with a ring of shock.

const TINT = {
  0: [0.74, 0.72, 0.68],   // concrete
  1: [0.72, 0.5, 0.42],    // brick
  2: [0.5, 0.38, 0.3],     // steel
  3: [0.8, 0.79, 0.76],    // facade
  4: [0.7, 0.68, 0.64],    // tank
  5: [0.66, 0.64, 0.6],    // deck
  6: [0.62, 0.5, 0.38],    // timber
};
const CHIP = { 0: [0.6, 0.58, 0.55], 1: [0.55, 0.25, 0.17], 2: [0.3, 0.16, 0.1], 3: [0.75, 0.74, 0.7], 4: [0.75, 0.78, 0.8], 5: [0.45, 0.44, 0.42], 6: [0.5, 0.36, 0.22] };

export class Fx {
  constructor(view) {
    const f = view.fx; this.f = f; this.nd = f.MAX_DUST; this.nc = f.MAX_CHIP; this.nf = f.MAX_FLASH;
    this.d = new Float32Array(this.nd * 10);     // pos, vel, age, life, size, grow
    this.c = new Float32Array(this.nc * 12);     // pos, vel, age, life, size, spin axis
    this.fl = new Float32Array(this.nf * 6);     // pos, size, age, life
    this.dAt = 0; this.cAt = 0; this.fAt = 0; this.live = 1;
    this.wind = [0.9, 0, 0.35];
    this.ground = 0;                              // y of the ground (the river bed level is handled by clamping at the lowest)
    this.clear();
  }
  clear() {
    this.d.fill(0); this.c.fill(0); this.fl.fill(0);
    const P = this.f.dP.array, C = this.f.dC.array; P.fill(0); C.fill(0);
    this.f.kP.array.fill(0); this.f.fP.array.fill(0);
    const F = this.f.fC.array; for (let i = 0; i < this.nf; i++) F[i * 4] = 1;
    this.live = 1; this.update(0);
  }

  puff(x, y, z, n, size, tint, a, spread, rise = 1, life = 1) {
    const d = this.d, C = this.f.dC.array;
    for (let k = 0; k < n; k++) {
      const i = this.dAt = (this.dAt + 1) % this.nd, o = i * 10, an = Math.random() * 6.283, r = Math.random() * spread;
      d[o] = x + Math.cos(an) * r * 0.3; d[o + 1] = Math.max(this.floor(x, z) + 0.2, y + (Math.random() - 0.5) * spread * 0.4); d[o + 2] = z + Math.sin(an) * r * 0.3;
      d[o + 3] = Math.cos(an) * r * 1.8; d[o + 4] = (0.2 + Math.random() * 0.9) * rise; d[o + 5] = Math.sin(an) * r * 1.8;
      d[o + 6] = 0; d[o + 7] = (2.5 + Math.random() * 4) * life; d[o + 8] = size * (0.6 + Math.random() * 0.8); d[o + 9] = 1.2 + Math.random() * 1.6;
      const v = 0.9 + Math.random() * 0.18; C[i * 4] = tint[0] * v; C[i * 4 + 1] = tint[1] * v; C[i * 4 + 2] = tint[2] * v; C[i * 4 + 3] = a;
    }
    this.live = 1;
  }
  chips(x, y, z, n, size, tint, speed) {
    const c = this.c, C = this.f.kC.array, Q = this.f.kQ.array;
    for (let k = 0; k < n; k++) {
      const i = this.cAt = (this.cAt + 1) % this.nc, o = i * 12, an = Math.random() * 6.283, r = Math.random() * speed;
      c[o] = x; c[o + 1] = y; c[o + 2] = z; c[o + 3] = Math.cos(an) * r; c[o + 4] = Math.random() * speed * 0.9 + 1; c[o + 5] = Math.sin(an) * r;
      c[o + 6] = 0; c[o + 7] = 2.5 + Math.random() * 3; c[o + 8] = size * (0.5 + Math.random());
      c[o + 9] = Math.random() - 0.5; c[o + 10] = Math.random() - 0.5; c[o + 11] = Math.random() - 0.5;
      const v = 0.75 + Math.random() * 0.35; C[i * 4] = tint[0] * v; C[i * 4 + 1] = tint[1] * v; C[i * 4 + 2] = tint[2] * v; C[i * 4 + 3] = 1;
      Q[i * 4] = 0; Q[i * 4 + 1] = 0; Q[i * 4 + 2] = 0; Q[i * 4 + 3] = 1;
    }
    this.live = 1;
  }
  flash(x, y, z, size) {
    const i = this.fAt = (this.fAt + 1) % this.nf, o = i * 6, f = this.fl;
    f[o] = x; f[o + 1] = y; f[o + 2] = z; f[o + 3] = size; f[o + 4] = 0; f[o + 5] = 0.55;
    this.live = 1;
  }
  floor(x, z) { return this.floorAt ? this.floorAt(x, z) : 0; }

  // ev: 8 floats per event: x y z a type b c e (see physics-core)
  events(ev, ne, scale = 1) {
    for (let k = 0; k < ne; k++) {
      const o = k * 8, x = ev[o], y = ev[o + 1], z = ev[o + 2], a = ev[o + 3], type = ev[o + 4] | 0, b = ev[o + 5], c = ev[o + 6], e = ev[o + 7];
      if (type === 2) {                                            // BLAST
        this.flash(x, y + 0.3, z, 9 * a);
        this.puff(x, y, z, 26, 1.6, [0.82, 0.8, 0.76], 0.55, 2.4, 1.6, 1.2);
        this.puff(x, this.floor(x, z) + 0.4, z, 14, 2.2, [0.7, 0.66, 0.6], 0.4, 4.0, 0.3, 1.6);
        this.chips(x, y, z, 46, 0.09, [0.55, 0.52, 0.48], 11);
      } else if (type === 6) {                                     // DUST: a piece ground to nothing
        const tint = TINT[b | 0] || TINT[0], s = Math.max(0.4, e);
        const n = Math.min(9, 3 + (a * 0.1) | 0);
        this.puff(x, y, z, n, 1.6 + s * 2.6, tint, 0.42, 1.4 + s, 0.8, 1.6);
        this.chips(x, y, z, 5, 0.07 + s * 0.06, CHIP[b | 0] || CHIP[0], 5);
      } else if (type === 1) {                                     // BREAK
        const tint = TINT[b | 0] || TINT[0];
        this.puff(x, y, z, 2, 0.8 + e * 1.4, tint, 0.26, 0.8, 0.6);
        this.chips(x, y, z, 4, 0.05 + e * 0.05, CHIP[b | 0] || CHIP[0], 3.5);
      } else if (type === 4) {                                     // CRUSH
        const tint = TINT[b | 0] || TINT[0];
        this.puff(x, y, z, 2, 1.0 + e * 1.8, tint, 0.3, 1.2, 0.4, 1.3);
      } else if (type === 0) {                                     // IMPACT: heavy landings raise a low billow
        if (e > 60 * scale && Math.random() < 0.35) {
          const tint = TINT[b | 0] || TINT[0];
          this.puff(x, Math.max(this.floor(x, z) + 0.3, y - c * 0.5), z, 1 + (e > 400 ? 2 : 0), 1.2 + c * 1.6, [tint[0] * 0.92, tint[1] * 0.9, tint[2] * 0.86], Math.min(0.32, 0.08 + e * 0.0004), 1.8, 0.25, 1.3);
        }
      }
    }
  }

  update(dt) {
    if (!this.live) return;
    const { d, c, f } = this, P = f.dP.array, C = f.dC.array, W = this.wind; let any = 0;
    for (let i = 0; i < this.nd; i++) {
      const o = i * 10; if (d[o + 7] <= 0) { P[i * 4 + 3] = 0; continue; }
      d[o + 6] += dt; const t = d[o + 6] / d[o + 7];
      if (t >= 1) { d[o + 7] = 0; P[i * 4 + 3] = 0; C[i * 4 + 3] = 0; continue; }
      any = 1;
      const drag = Math.exp(-dt * 1.6);
      d[o + 3] = (d[o + 3] - W[0]) * drag + W[0]; d[o + 4] = d[o + 4] * drag + 0.22 * dt; d[o + 5] = (d[o + 5] - W[2]) * drag + W[2];
      d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt;
      const fl = this.floor(d[o], d[o + 2]) + d[o + 8] * 0.3; if (d[o + 1] < fl) { d[o + 1] = fl; d[o + 4] = Math.abs(d[o + 4]) * 0.3; }
      P[i * 4] = d[o]; P[i * 4 + 1] = d[o + 1]; P[i * 4 + 2] = d[o + 2];
      P[i * 4 + 3] = d[o + 8] * (0.5 + d[o + 9] * Math.sqrt(t)) * Math.min(1, t * 12 + 0.3);
      C[i * 4 + 3] *= Math.exp(-dt * 1.4 / d[o + 7]);
      if (t > 0.6) C[i * 4 + 3] *= Math.exp(-dt * 2.0 / d[o + 7]);
    }
    const KP = f.kP.array, KQ = f.kQ.array;
    for (let i = 0; i < this.nc; i++) {
      const o = i * 12; if (c[o + 7] <= 0) { KP[i * 4 + 3] = 0; continue; }
      c[o + 6] += dt; const t = c[o + 6] / c[o + 7];
      if (t >= 1) { c[o + 7] = 0; KP[i * 4 + 3] = 0; continue; }
      any = 1;
      c[o + 4] -= 9.81 * dt;
      c[o] += c[o + 3] * dt; c[o + 1] += c[o + 4] * dt; c[o + 2] += c[o + 5] * dt;
      let spin = 11;
      const fl = this.floor(c[o], c[o + 2]) + c[o + 8] * 0.4;
      if (c[o + 1] < fl) { c[o + 1] = fl; c[o + 4] *= -0.3; c[o + 3] *= 0.55; c[o + 5] *= 0.55; if (Math.abs(c[o + 4]) < 0.6) { c[o + 4] = 0; spin = 0; } }
      if (spin) {
        const ax = c[o + 9], ay = c[o + 10], az = c[o + 11], l = Math.hypot(ax, ay, az) || 1, h = spin * dt * 0.5, s = Math.sin(h) / l, w = Math.cos(h);
        const qx = KQ[i * 4], qy = KQ[i * 4 + 1], qz = KQ[i * 4 + 2], qw = KQ[i * 4 + 3], bx = ax * s, by = ay * s, bz = az * s;
        KQ[i * 4] = w * qx + bx * qw + by * qz - bz * qy; KQ[i * 4 + 1] = w * qy - bx * qz + by * qw + bz * qx; KQ[i * 4 + 2] = w * qz + bx * qy - by * qx + bz * qw; KQ[i * 4 + 3] = w * qw - bx * qx - by * qy - bz * qz;
      }
      KP[i * 4] = c[o]; KP[i * 4 + 1] = c[o + 1]; KP[i * 4 + 2] = c[o + 2]; KP[i * 4 + 3] = c[o + 8] * Math.min(1, (1 - t) * 4);
    }
    const FP = f.fP.array, FC = f.fC.array, fl = this.fl;
    let glow = 0;
    for (let i = 0; i < this.nf; i++) {
      const o = i * 6; if (fl[o + 5] <= 0) { FP[i * 4 + 3] = 0; FC[i * 4] = 1; continue; }
      fl[o + 4] += dt; const t = fl[o + 4] / fl[o + 5];
      if (t >= 1) { fl[o + 5] = 0; FP[i * 4 + 3] = 0; FC[i * 4] = 1; continue; }
      any = 1;
      FP[i * 4] = fl[o]; FP[i * 4 + 1] = fl[o + 1]; FP[i * 4 + 2] = fl[o + 2]; FP[i * 4 + 3] = fl[o + 3] * (0.6 + t * 0.8);
      FC[i * 4] = t;
      glow = Math.max(glow, 1 - t);
    }
    this.glow = glow;
    f.dP.needsUpdate = f.dC.needsUpdate = f.kP.needsUpdate = f.kQ.needsUpdate = f.kC.needsUpdate = f.fP.needsUpdate = f.fC.needsUpdate = true;
    this.live = any;
  }
}
