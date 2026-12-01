// A hanging wind chime as a small position-based-dynamics system, in metres,
// kilograms and seconds, under real gravity:
//
//   hook ──cord── cap ──thread── clapper ──thread── sail
//                  └─ 8 rods, each a rigid pendulum hanging from the cap rim
//
// Strings are max-distance constraints (they can go slack), rods are fixed-
// length pendulums, and every body feels quadratic air drag from the wind
// field. The clapper only rings a rod when it actually collides with it, and
// the impact speed sets how hard the note is struck. Nothing here touches the
// DOM, so it can be run and tuned headless.

const G = 9.81;
const RHO = 1.2;
const TAU = Math.PI * 2;

export const DIM = {
  Lh: 0.15,     // hanging cord, hook to cap
  capR: 0.05,   // cap radius
  capT: 0.014,  // cap thickness
  R: 0.04,      // radius of the ring the rods hang on
  rr: 0.006,    // rod radius
  rc: 0.026,    // clapper disc radius (leaves ~8 mm of travel before a hit)
  clapT: 0.008, // clapper thickness
  Lc: 0.075,    // thread from cap to clapper
  Ls: 0.13,     // thread from clapper to sail
  sailW: 0.06,
  sailH: 0.075,
};

function hash(i) { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
export function noise(x) {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return hash(i) + (hash(i + 1) - hash(i)) * u;
}

// Wind velocity in m/s: a slowly wandering mean direction, gusts that come and
// go over tens of seconds, and turbulence from ~0.3 to ~7 Hz on top.
export function windAt(t, breeze, out = { x: 0, y: 0, z: 0 }) {
  const M = breeze * 5.5;
  const lull = noise(t * 0.06 + 2);
  const env = 0.12 + 0.88 * Math.max(0, Math.min(1, lull * 1.6 - 0.25));
  const gust = 1 + 0.5 * (noise(t * 0.45 + 7) - 0.5) * 2;
  const dir = (noise(t * 0.025 + 9) - 0.5) * 3.2;
  const tu = (o) => (noise(t * 1.3 + o) - 0.5) * 1.4 + (noise(t * 3.1 + o + 50) - 0.5) * 0.8 + (noise(t * 6.7 + o + 90) - 0.5) * 0.4;
  const speed = M * env * gust;
  const turb = M * env * 0.5;
  out.x = Math.cos(dir) * speed + tu(3) * turb;
  out.z = Math.sin(dir) * speed + tu(31) * turb;
  out.y = tu(61) * turb * 0.25;
  return out;
}

class Body {
  constructor(x, y, z, mass, cdA, damp) {
    this.x = { x, y, z };
    this.p = { x, y, z };
    this.v = { x: 0, y: 0, z: 0 };
    this.vb = { x: 0, y: 0, z: 0 }; // velocity before the constraint solve
    this.m = mass;
    this.w = 1 / mass;
    this.cdA = cdA;
    this.damp = damp; // pivot / internal friction, 1/s
  }
}

export class ChimePhysics {
  constructor(lengths) {
    const D = DIM;
    this.t = 0;
    this.yaw = 0;
    this.yawV = 0;
    this.sailYaw = 0;
    this.sailYawV = 0;
    this.cap = new Body(0, -D.Lh, 0, 0.16, 0.0045, 0.3);
    const cy = -D.Lh - D.capT / 2;
    this.clapper = new Body(0, cy - D.Lc, 0, 0.03, 0.0012, 0.15);
    this.sail = new Body(0, cy - D.Lc - D.Ls, 0, 0.007, 0.0105, 0.1);
    this.touch = new Array(8).fill(false);
    this.onStrike = null;
    this._a = { x: 0, y: 0, z: 0 };
    this.setLengths(lengths);
  }

  // Where rod i hangs from the underside of the cap.
  attach(i, out = { x: 0, y: 0, z: 0 }) {
    const a = (i / 8) * TAU + this.yaw;
    out.x = this.cap.x.x + Math.cos(a) * DIM.R;
    out.y = this.cap.x.y - DIM.capT / 2;
    out.z = this.cap.x.z + Math.sin(a) * DIM.R;
    return out;
  }

  // Rods are uniform bars: the swinging mass sits at 2/3 of their length,
  // which gives a bar's true pendulum period.
  setLengths(lengths) {
    this.lengths = lengths.slice();
    this.rods = lengths.map((len, i) => {
      const a = this.attach(i);
      const rp = (len * 2) / 3;
      const b = new Body(a.x, a.y - rp, a.z, 0.035, len * 0.012, 0.35);
      b.len = len;
      b.rp = rp;
      return b;
    });
  }

  // Contact point on rod i at height y, and its fraction t along rp.
  rodAt(i, y, out = { x: 0, y: 0, z: 0, t: 0 }) {
    const a = this.attach(i, this._a);
    const r = this.rods[i].x;
    const t = (a.y - y) / Math.max(1e-6, a.y - r.y);
    out.x = a.x + (r.x - a.x) * t;
    out.y = y;
    out.z = a.z + (r.z - a.z) * t;
    out.t = t;
    return out;
  }

  impulseRod(i, vx, vz) {
    const v = this.rods[i].v;
    v.x += vx;
    v.z += vz;
    this.rods[i].x.x += vx * 0.002;
    this.rods[i].x.z += vz * 0.002;
  }

  step(h, W) {
    const D = DIM;
    this.t += h;
    const bodies = [this.cap, this.clapper, this.sail, ...this.rods];

    // Forces: gravity, quadratic drag, and vortex flutter on the sail.
    for (const b of bodies) {
      const ux = W.x - b.v.x, uy = W.y - b.v.y, uz = W.z - b.v.z;
      const um = Math.hypot(ux, uy, uz);
      const k = 0.5 * RHO * b.cdA * um;
      let fx = k * ux, fy = k * uy - b.m * G, fz = k * uz;
      if (b === this.sail && um > 0.05) {
        // A flat plate sheds vortices: a sideways force at roughly St·U/size.
        const uh = Math.hypot(ux, uz) || 1;
        const phase = this.t * TAU * (0.2 * um / D.sailW) + noise(this.t * 2.3) * 6;
        const facing = 0.55 + 0.45 * Math.abs(Math.cos(this.sailYaw));
        const lat = k * um * 0.35 * Math.sin(phase);
        fx = fx * facing + (-uz / uh) * lat;
        fz = fz * facing + (ux / uh) * lat;
        this.sailYawV += ((noise(this.t * 1.9 + 5) - 0.5) * um * 30 - this.sailYawV * 2.5 - Math.sin(2 * this.sailYaw) * 3) * h;
      }
      const d = Math.exp(-b.damp * h);
      b.v.x = (b.v.x + fx * b.w * h) * d;
      b.v.y = (b.v.y + fy * b.w * h) * d;
      b.v.z = (b.v.z + fz * b.w * h) * d;
      b.vb.x = b.v.x; b.vb.y = b.v.y; b.vb.z = b.v.z;
      b.p.x = b.x.x; b.p.y = b.x.y; b.p.z = b.x.z;
      b.x.x += b.v.x * h;
      b.x.y += b.v.y * h;
      b.x.z += b.v.z * h;
    }
    this.sailYaw += this.sailYawV * h;

    // The cord twists a little in the wind.
    const wm = Math.hypot(W.x, W.z);
    this.yawV += (-this.yaw * 1.2 - this.yawV * 0.4 + (noise(this.t * 0.6 + 21) - 0.5) * wm * 0.5) * h;
    this.yaw += this.yawV * h;

    // Constraints.
    const cap = this.cap;
    const moveCap = (dx, dy, dz) => { cap.x.x += dx; cap.x.y += dy; cap.x.z += dz; };
    const moveClap = (dx, dy, dz) => { this.clapper.x.x += dx; this.clapper.x.y += dy; this.clapper.x.z += dz; };
    distance(cap, { x: 0, y: 0, z: 0 }, 0, D.Lh, true, null);
    for (let i = 0; i < 8; i++) {
      distance(this.rods[i], this.attach(i, this._a), cap.w * 0.5, this.rods[i].rp, false, moveCap);
    }
    const hang = { x: cap.x.x, y: cap.x.y - D.capT / 2, z: cap.x.z };
    distance(this.clapper, hang, cap.w, D.Lc, true, moveCap);
    distance(this.sail, this.clapper.x, this.clapper.w, D.Ls, true, moveClap);

    // Clapper against rods: the disc's rim against each rod at the disc's height.
    const c = this.clapper.x;
    const minD = D.rc + D.rr;
    const contacts = [];
    const q = { x: 0, y: 0, z: 0, t: 0 };
    for (let i = 0; i < 8; i++) {
      const rod = this.rods[i];
      this.rodAt(i, c.y, q);
      if (q.t <= 0 || q.t * rod.rp > rod.len) continue;
      let nx = c.x - q.x, nz = c.z - q.z;
      const d = Math.hypot(nx, nz);
      if (d >= minD || d < 1e-9) continue;
      nx /= d; nz /= d;
      const wc = this.clapper.w, wq = rod.w * q.t * q.t;
      const lam = (minD - d) / (wc + wq);
      c.x += nx * lam * wc;
      c.z += nz * lam * wc;
      rod.x.x -= nx * lam * rod.w * q.t;
      rod.x.z -= nz * lam * rod.w * q.t;
      contacts.push({ i, nx, nz, t: q.t, x: q.x, y: q.y, z: q.z });
    }

    for (const b of bodies) {
      b.v.x = (b.x.x - b.p.x) / h;
      b.v.y = (b.x.y - b.p.y) / h;
      b.v.z = (b.x.z - b.p.z) / h;
    }

    // Restitution, and a strike for each fresh impact.
    const touching = new Array(8).fill(false);
    const cl = this.clapper;
    for (const ct of contacts) {
      const rod = this.rods[ct.i];
      const t = ct.t;
      const vqx = rod.v.x * t + cap.v.x * (1 - t), vqz = rod.v.z * t + cap.v.z * (1 - t);
      const bqx = rod.vb.x * t + cap.vb.x * (1 - t), bqz = rod.vb.z * t + cap.vb.z * (1 - t);
      const vn = (cl.v.x - vqx) * ct.nx + (cl.v.z - vqz) * ct.nz;
      const vnb = (cl.vb.x - bqx) * ct.nx + (cl.vb.z - bqz) * ct.nz;
      const e = vnb > -0.01 ? 0 : 0.6;
      const dv = -vn + Math.max(-e * vnb, 0);
      const wc = cl.w, wq = rod.w * t * t;
      cl.v.x += ct.nx * dv * wc / (wc + wq);
      cl.v.z += ct.nz * dv * wc / (wc + wq);
      rod.v.x -= ct.nx * dv * (wq / (wc + wq)) / t;
      rod.v.z -= ct.nz * dv * (wq / (wc + wq)) / t;
      touching[ct.i] = true;
      if (!this.touch[ct.i] && -vnb > 0.004 && this.onStrike) this.onStrike(ct.i, -vnb, ct);
    }
    this.touch = touching;
  }
}

function distance(a, b, wb, L, maxOnly, moveB) {
  const dx = a.x.x - b.x, dy = a.x.y - b.y, dz = a.x.z - b.z;
  const d = Math.hypot(dx, dy, dz);
  if (d < 1e-9) return;
  const C = d - L;
  if (maxOnly && C <= 0) return;
  const s = C / (d * (a.w + wb));
  a.x.x -= dx * s * a.w;
  a.x.y -= dy * s * a.w;
  a.x.z -= dz * s * a.w;
  if (wb > 0 && moveB) moveB(dx * s * wb, dy * s * wb, dz * s * wb);
}
