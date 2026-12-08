// Topple: dust and chips. Collisions and breakages reported by the physics throw up soft puffs and small
// tumbling fragments; they live on the page's side only and are never part of the simulation.

const DUST_TINT = { 2: [0.62, 0.38, 0.3], 3: [0.85, 0.95, 0.95], 5: [0.9, 0.88, 0.84], 6: [0.8, 0.62, 0.5], 7: [0.78, 0.76, 0.7] };

export class Fx {
  constructor(view) {
    const f = view.fx; this.f = f; this.nd = f.MAX_DUST; this.nc = f.MAX_CHIP;
    this.d = new Float32Array(this.nd * 9);      // pos, vel, age, life, size
    this.c = new Float32Array(this.nc * 12);     // pos, vel, age, life, size, spin axis xyz
    this.dAt = 0; this.cAt = 0; this.live = 0;
  }
  clear() { this.d.fill(0); this.c.fill(0); this.live = 1; this.update(0); }

  puff(x, y, z, n, size, tint, a, spread) {
    for (let k = 0; k < n; k++) {
      const i = this.dAt = (this.dAt + 1) % this.nd, o = i * 9, d = this.d, an = Math.random() * 6.283, r = Math.random() * spread;
      d[o] = x + Math.cos(an) * r * 0.4; d[o + 1] = Math.max(0.05, y + (Math.random() - 0.5) * spread * 0.5); d[o + 2] = z + Math.sin(an) * r * 0.4;
      d[o + 3] = Math.cos(an) * r * 1.6; d[o + 4] = 0.3 + Math.random() * 1.2 * spread; d[o + 5] = Math.sin(an) * r * 1.6;
      d[o + 6] = 0; d[o + 7] = 0.7 + Math.random() * 1.3; d[o + 8] = size * (0.6 + Math.random() * 0.8);
      const C = this.f.dC.array; C[i * 4] = tint[0]; C[i * 4 + 1] = tint[1]; C[i * 4 + 2] = tint[2]; C[i * 4 + 3] = a;
    }
    this.live = 1;
  }
  chips(x, y, z, n, size, tint, speed) {
    for (let k = 0; k < n; k++) {
      const i = this.cAt = (this.cAt + 1) % this.nc, o = i * 12, c = this.c, an = Math.random() * 6.283, r = Math.random() * speed;
      c[o] = x; c[o + 1] = Math.max(0.03, y); c[o + 2] = z; c[o + 3] = Math.cos(an) * r; c[o + 4] = Math.random() * speed * 1.2 + 1; c[o + 5] = Math.sin(an) * r;
      c[o + 6] = 0; c[o + 7] = 1.6 + Math.random() * 2; c[o + 8] = size * (0.5 + Math.random());
      c[o + 9] = Math.random() - 0.5; c[o + 10] = Math.random() - 0.5; c[o + 11] = Math.random() - 0.5;
      const C = this.f.cC.array, v = 0.8 + Math.random() * 0.3; C[i * 4] = tint[0] * v; C[i * 4 + 1] = tint[1] * v; C[i * 4 + 2] = tint[2] * v; C[i * 4 + 3] = 1;
      const Q = this.f.cQ.array; Q[i * 4] = 0; Q[i * 4 + 1] = 0; Q[i * 4 + 2] = 0; Q[i * 4 + 3] = 1;
    }
    this.live = 1;
  }

  events(ev, ne) {
    for (let k = 0; k < ne; k++) {
      const o = k * 8, x = ev[o], y = ev[o + 1], z = ev[o + 2], st = ev[o + 3], mat = ev[o + 4] | 0, size = ev[o + 6];
      if (ev[o + 7] === 1) {
        const tint = DUST_TINT[mat] || DUST_TINT[5], n = Math.min(14, 3 + ev[o + 5] * 0.6) | 0;
        if (mat !== 3) this.puff(x, y, z, n, 0.9 + size * 1.6, tint, 0.34, 1.1);
        else this.puff(x, y, z, 3, 0.7, tint, 0.12, 0.8);
        this.chips(x, y, z, mat === 3 ? 22 : 12, mat === 3 ? 0.035 : 0.05, mat === 3 ? [0.75, 0.95, 0.92] : tint, 2.5 + Math.min(6, st * 0.4));
      } else if (st > 2.4 && size > 0.2 && (ev[o + 5] === -1 || mat === 2 || mat === 7) && Math.random() < 0.5) {
        this.puff(x, Math.max(0.05, y - size * 0.6), z, 1 + (st > 6 ? 2 : 0), 0.4 + size * 1.2, [0.62, 0.52, 0.42], Math.min(0.22, st * 0.02), 0.5);   // something heavy came down
      }
    }
  }

  update(dt) {
    if (!this.live) return;
    const { d, c, f } = this, P = f.dP.array, C = f.dC.array; let any = 0;
    for (let i = 0; i < this.nd; i++) {
      const o = i * 9; if (d[o + 7] <= 0) { P[i * 4 + 3] = 0; continue; }
      d[o + 6] += dt; const t = d[o + 6] / d[o + 7];
      if (t >= 1) { d[o + 7] = 0; P[i * 4 + 3] = 0; continue; }
      any = 1;
      const drag = Math.exp(-dt * 2.2); d[o + 3] *= drag; d[o + 4] = d[o + 4] * drag + 0.12 * dt; d[o + 5] *= drag;
      d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt;
      P[i * 4] = d[o]; P[i * 4 + 1] = d[o + 1]; P[i * 4 + 2] = d[o + 2];
      P[i * 4 + 3] = d[o + 8] * (0.45 + 1.5 * Math.sqrt(t)) * Math.min(1, (1 - t) * 3);
      C[i * 4 + 3] *= Math.exp(-dt * 2.4 / d[o + 7]);
    }
    const CP = f.cP.array, CQ = f.cQ.array;
    for (let i = 0; i < this.nc; i++) {
      const o = i * 12; if (c[o + 7] <= 0) { CP[i * 4 + 3] = 0; continue; }
      c[o + 6] += dt; const t = c[o + 6] / c[o + 7];
      if (t >= 1) { c[o + 7] = 0; CP[i * 4 + 3] = 0; continue; }
      any = 1;
      c[o + 4] -= 98.1 * dt * 0.35;
      c[o] += c[o + 3] * dt; c[o + 1] += c[o + 4] * dt; c[o + 2] += c[o + 5] * dt;
      let spin = 9;
      if (c[o + 1] < c[o + 8] * 0.4) { c[o + 1] = c[o + 8] * 0.4; c[o + 4] *= -0.3; c[o + 3] *= 0.6; c[o + 5] *= 0.6; if (Math.abs(c[o + 4]) < 0.5) { c[o + 4] = 0; spin = 0; } }
      if (spin) {                                              // tumble about its own axis
        const ax = c[o + 9], ay = c[o + 10], az = c[o + 11], l = Math.hypot(ax, ay, az) || 1, h = spin * dt * 0.5, s = Math.sin(h) / l, w = Math.cos(h);
        const qx = CQ[i * 4], qy = CQ[i * 4 + 1], qz = CQ[i * 4 + 2], qw = CQ[i * 4 + 3], bx = ax * s, by = ay * s, bz = az * s;
        CQ[i * 4] = w * qx + bx * qw + by * qz - bz * qy; CQ[i * 4 + 1] = w * qy - bx * qz + by * qw + bz * qx; CQ[i * 4 + 2] = w * qz + bx * qy - by * qx + bz * qw; CQ[i * 4 + 3] = w * qw - bx * qx - by * qy - bz * qz;
      }
      CP[i * 4] = c[o]; CP[i * 4 + 1] = c[o + 1]; CP[i * 4 + 2] = c[o + 2]; CP[i * 4 + 3] = c[o + 8] * Math.min(1, (1 - t) * 4);
    }
    f.dP.needsUpdate = f.dC.needsUpdate = f.cP.needsUpdate = f.cQ.needsUpdate = f.cC.needsUpdate = true;
    this.live = any;
  }
}
