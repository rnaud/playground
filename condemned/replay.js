// Condemned: remembering a demolition (adapted from Topple). Every step the physics reports the pieces that moved; each report is
// appended to a ring of records (body, link to that body's previous record, position as three floats,
// rotation as four 16-bit integers). Walking the links backwards undoes a step, so the tape can be
// scrubbed, played in reverse, or played forwards at a twentieth of the speed with every pose blended
// between the two steps around it.

const CAP = 3 << 20;                       // records kept (22 bytes each); the oldest steps fall off the front
const Q = 400, YOFF = 20;                  // positions are kept to 2 mm; out of range clamps (pulverised pieces sit far below and stay hidden)
const enc = (v) => (v > 81.5 ? 32767 : v < -81.5 ? -32767 : Math.round(v * Q));

export class Replay {
  constructor(maxBodies) {
    this.idx = new Uint32Array(CAP); this.prev = new Int32Array(CAP);
    this.pos = new Int16Array(CAP * 3); this.rot = new Int16Array(CAP * 4);
    this.last = new Int32Array(maxBodies);                   // newest record of each body
    this.base = null;                                        // poses before the first kept step
    this.clear();
  }
  clear() { this.frames = []; this.head = 0; this.count = 0; this.start = 0; this.last.fill(-1); this.cursor = 0; }
  get length() { return this.frames.length; }

  // base: Float32Array of 7 floats per body, the poses the tape starts from
  begin(base) { this.clear(); this.base = base; }

  record(n, idx, xf) {
    while (this.count + n > CAP && this.frames.length) this.dropOldest();
    if (n > CAP) return;
    const f = { at: this.head, n };
    for (let k = 0; k < n; k++) {
      const r = this.head, i = idx[k], o = k * 7;
      this.idx[r] = i; this.prev[r] = this.last[i]; this.last[i] = r;
      this.pos[r * 3] = enc(xf[o]); this.pos[r * 3 + 1] = enc(xf[o + 1] + YOFF); this.pos[r * 3 + 2] = enc(xf[o + 2]);
      this.rot[r * 4] = xf[o + 3] * 32767; this.rot[r * 4 + 1] = xf[o + 4] * 32767; this.rot[r * 4 + 2] = xf[o + 5] * 32767; this.rot[r * 4 + 3] = xf[o + 6] * 32767;
      this.head = (this.head + 1) % CAP;
    }
    this.count += n;
    this.frames.push(f);
    return f;
  }

  dropOldest() {                                            // fold the oldest step into the base poses
    const f = this.frames.shift(), b = this.base;
    for (let k = 0; k < f.n; k++) {
      const r = (f.at + k) % CAP, i = this.idx[r];
      b[i * 7] = this.pos[r * 3] / Q; b[i * 7 + 1] = this.pos[r * 3 + 1] / Q - YOFF; b[i * 7 + 2] = this.pos[r * 3 + 2] / Q;
      for (let j = 0; j < 4; j++) b[i * 7 + 3 + j] = this.rot[r * 4 + j] / 32767;
      if (this.last[i] === r) this.last[i] = -1;
    }
    this.count -= f.n; this.start = (f.at + f.n) % CAP; this.dropped = (this.dropped | 0) + 1;
    if (this.cursor > 0) this.cursor--;
  }
  alive(r) { return r >= 0 && ((r - this.start + CAP) % CAP) < this.count; }

  // Move `cur` (7 floats per body) from step `this.cursor` to step f (0 = before the first step). `touch(i)` is called per changed body.
  seek(f, cur, touch) {
    f = Math.max(0, Math.min(this.frames.length, f));
    while (this.cursor < f) {
      const fr = this.frames[this.cursor++];
      for (let k = 0; k < fr.n; k++) { const r = (fr.at + k) % CAP; this.read(r, cur, this.idx[r]); touch(this.idx[r]); }
    }
    while (this.cursor > f) {
      const fr = this.frames[--this.cursor];
      for (let k = 0; k < fr.n; k++) {
        const r = (fr.at + k) % CAP, i = this.idx[r], p = this.prev[r];
        if (this.alive(p) && this.idx[p] === i) this.read(p, cur, i); else for (let j = 0; j < 7; j++) cur[i * 7 + j] = this.base[i * 7 + j];
        touch(i);
      }
    }
  }
  read(r, cur, i) {
    cur[i * 7] = this.pos[r * 3] / Q; cur[i * 7 + 1] = this.pos[r * 3 + 1] / Q - YOFF; cur[i * 7 + 2] = this.pos[r * 3 + 2] / Q;
    const x = this.rot[r * 4], y = this.rot[r * 4 + 1], z = this.rot[r * 4 + 2], w = this.rot[r * 4 + 3], l = 1 / (Math.hypot(x, y, z, w) || 1);
    cur[i * 7 + 3] = x * l; cur[i * 7 + 4] = y * l; cur[i * 7 + 5] = z * l; cur[i * 7 + 6] = w * l;
  }

  // the bodies that move during step f (the step after pose f): calls each(i, x, y, z, qx, qy, qz, qw) with their pose at f + 1
  next(f, each) {
    const fr = this.frames[f]; if (!fr) return 0;
    for (let k = 0; k < fr.n; k++) {
      const r = (fr.at + k) % CAP, x = this.rot[r * 4], y = this.rot[r * 4 + 1], z = this.rot[r * 4 + 2], w = this.rot[r * 4 + 3], l = 1 / (Math.hypot(x, y, z, w) || 1);
      each(this.idx[r], this.pos[r * 3] / Q, this.pos[r * 3 + 1] / Q - YOFF, this.pos[r * 3 + 2] / Q, x * l, y * l, z * l, w * l);
    }
    return fr.n;
  }
}
