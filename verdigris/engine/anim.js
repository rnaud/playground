// engine/anim.js — procedural 2D skeletal rigs rasterised at 1:1 into a low-res
// PixelCanvas each animation frame (no smoothing, rotation done in pixel space),
// keyframed pose clips with easing + frame-step quantisation, blending, events,
// and Verlet chains for secondary motion (scarves, cloaks, chains, cables).

import { PixelCanvas, hex, mulc, clamp, LIGHT_TL, lambert } from './pixel.js';

export const EASE = {
  linear: (t) => t,
  in: (t) => t * t,
  out: (t) => 1 - (1 - t) * (1 - t),
  inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t)),
  step: (t) => (t < 1 ? 0 : 1),
  back: (t) => { const c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
};

// ------------------------------------------------------------------ Rig
// def: { bones: [{name, parent, len, angle, at (0..1 along parent, default 1), x, y}],
//        parts: [{bone, shape:'capsule'|'circle'|'poly'|'fn', r, r2, color, z, pts, draw, outline}] }
// Angles in radians, 0 = pointing right (+x), +PI/2 = pointing down (y-down).
export class Rig {
  constructor(def) {
    this.bones = def.bones.map((b) => ({ at: 1, x: 0, y: 0, angle: 0, len: 0, ...b }));
    this.byName = {}; for (const b of this.bones) this.byName[b.name] = b;
    this.parts = (def.parts || []).slice().sort((a, b) => (a.z || 0) - (b.z || 0));
    this.pose = {}; this.root = [0, 0]; this.scale = [1, 1];
    this.light = def.light || LIGHT_TL;
    this.outline = def.outline ?? '#0a0a0c';
  }
  // Compute world transforms (relative to rig origin).
  solve() {
    for (const b of this.bones) {
      const p = b.parent ? this.byName[b.parent] : null;
      const local = b.angle + (this.pose[b.name] || 0);
      if (p) { b.sx = p.sx + (p.ex - p.sx) * b.at + b.x; b.sy = p.sy + (p.ey - p.sy) * b.at + b.y; b.wa = p.wa + local; }
      else { b.sx = this.root[0] + b.x; b.sy = this.root[1] + b.y; b.wa = local; }
      b.ex = b.sx + Math.cos(b.wa) * b.len * this.scale[0]; b.ey = b.sy + Math.sin(b.wa) * b.len * this.scale[1];
    }
    return this;
  }
  // Rasterise all parts into pc with origin (ox, oy). flip mirrors horizontally around ox.
  rasterize(pc, ox, oy, flip = false) {
    this.solve();
    const X = (x) => Math.round(flip ? ox - x : ox + x), Y = (y) => Math.round(oy + y);
    const L = this.light;
    for (const part of this.parts) {
      const b = this.byName[part.bone];
      const col = (part.color && hex(part.color)) || [200, 200, 200];
      const ramp = part.ramp ? part.ramp.map(hex) : [mulc(col, 0.55), col, mixLight(col)];
      const shadeN = (nx, ny) => {
        const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        const v = lambert(flip ? -nx : nx, ny, nz, L);
        return ramp[v > 0.75 ? 2 : v > 0.35 ? 1 : 0];
      };
      const emit = part.emissive ? hex(part.emissive) : null;
      if (part.shape === 'capsule') {
        const r1 = part.r ?? 1.5, r2 = part.r2 ?? r1;
        const ax = b.sx, ay = b.sy, bx = b.ex, by = b.ey;
        const minx = Math.floor(Math.min(ax, bx) - Math.max(r1, r2) - 1), maxx = Math.ceil(Math.max(ax, bx) + Math.max(r1, r2) + 1);
        const miny = Math.floor(Math.min(ay, by) - Math.max(r1, r2) - 1), maxy = Math.ceil(Math.max(ay, by) + Math.max(r1, r2) + 1);
        const dx = bx - ax, dy = by - ay, ll = dx * dx + dy * dy || 1;
        for (let y = miny; y <= maxy; y++) for (let x = minx; x <= maxx; x++) {
          const px = x + 0.5, py = y + 0.5;
          const t = clamp(((px - ax) * dx + (py - ay) * dy) / ll);
          const qx = ax + dx * t, qy = ay + dy * t, r = r1 + (r2 - r1) * t;
          const ex = px - qx, ey = py - qy, d = Math.hypot(ex, ey);
          if (d > r) continue;
          const nx = ex / (r + 0.5), ny = ey / (r + 0.5);
          const c = shadeN(nx, ny);
          pc.set(X(x), Y(y), c, { n: [flip ? -nx : nx, ny], h: 0.8, e: emit || undefined });
        }
      } else if (part.shape === 'circle') {
        const r = part.r ?? 2, cx = part.atStart ? b.sx : b.ex, cy = part.atStart ? b.sy : b.ey;
        for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y++) for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) {
          const ex = x + 0.5 - cx, ey = y + 0.5 - cy, d = Math.hypot(ex, ey);
          if (d > r) continue;
          const nx = ex / (r + 0.5), ny = ey / (r + 0.5);
          pc.set(X(x), Y(y), emit ? col : shadeN(nx, ny), { n: [flip ? -nx : nx, ny], h: 0.8, e: emit || undefined });
        }
      } else if (part.shape === 'poly') {
        // pts in bone-local space (x along bone, y perpendicular), rotated in low-res space
        const ca = Math.cos(b.wa), sa = Math.sin(b.wa);
        const pts = part.pts.map(([u, v]) => [X(b.sx + u * ca - v * sa) + (flip ? 1 : 0), Y(b.sy + u * sa + v * ca)]);
        pc.polygon(pts, () => shadeN(0, -0.2), { h: 0.7, e: emit || undefined });
      } else if (part.shape === 'fn' && part.draw) {
        part.draw(pc, b, X, Y, flip);
      }
    }
    if (this.outline) pc.outline(hex(this.outline));
  }
}
function mixLight(c) { return [Math.min(255, c[0] * 1.35 + 20), Math.min(255, c[1] * 1.35 + 20), Math.min(255, c[2] * 1.35 + 20)]; }

// ------------------------------------------------------------------ Clips
// clip: { fps: 12, loop: true, duration, keys: [{t, pose:{bone: angle}, root:[x,y], scale:[sx,sy], ease, event}] }
export function samplePose(clip, time) {
  const fps = clip.fps || 12, dur = clip.duration || clip.keys[clip.keys.length - 1].t || 1;
  let t = clip.loop === false ? Math.min(time, dur) : ((time % dur) + dur) % dur;
  t = Math.floor(t * fps + 1e-6) / fps; // frame-step quantisation
  const keys = clip.keys;
  let k1 = -1;
  for (let i = 0; i < keys.length; i++) if (keys[i].t > t) { k1 = i; break; }
  let a, b, f = 0;
  if (k1 === 0) { a = b = keys[0]; }
  else if (k1 > 0) { a = keys[k1 - 1]; b = keys[k1]; f = (EASE[b.ease || 'inOut'] || EASE.inOut)((t - a.t) / (b.t - a.t)); }
  else {
    a = keys[keys.length - 1];
    if (clip.loop !== false && keys.length > 1 && dur > a.t) { b = keys[0]; f = (EASE[b.ease || 'inOut'] || EASE.inOut)((t - a.t) / (dur - a.t)); }
    else b = a;
  }
  const pose = {};
  const names = new Set([...Object.keys(a.pose || {}), ...Object.keys(b.pose || {})]);
  for (const n of names) pose[n] = lerpAngle((a.pose || {})[n] || 0, (b.pose || {})[n] || 0, f);
  const ra = a.root || [0, 0], rb = b.root || [0, 0], sa = a.scale || [1, 1], sb = b.scale || [1, 1];
  return { pose, root: [ra[0] + (rb[0] - ra[0]) * f, ra[1] + (rb[1] - ra[1]) * f], scale: [sa[0] + (sb[0] - sa[0]) * f, sa[1] + (sb[1] - sa[1]) * f], qt: t };
}
function lerpAngle(a, b, t) { return a + (b - a) * t; }

// Animator: plays clips with crossfade blending and fires key events.
export class Animator {
  constructor(rig, clips) { this.rig = rig; this.clips = clips; this.cur = null; this.prev = null; this.t = 0; this.pt = 0; this.blend = 1; this.blendDur = 0; this.onEvent = null; this.lastQ = -1; this.frame = 0; }
  play(name, { blend = 0.08, restart = false } = {}) {
    if (this.cur === name && !restart) return;
    this.prev = this.cur; this.pt = this.t; this.cur = name; this.t = 0; this.blend = 0; this.blendDur = blend; this.lastQ = -1;
  }
  get done() { const c = this.clips[this.cur]; return c && c.loop === false && this.t >= (c.duration || c.keys[c.keys.length - 1].t); }
  update(dt) {
    const c = this.clips[this.cur]; if (!c) return false;
    this.t += dt; this.pt += dt;
    if (this.blend < 1) this.blend = this.blendDur ? Math.min(1, this.blend + dt / this.blendDur) : 1;
    const s = samplePose(c, this.t);
    // events: keys whose t was crossed by the quantised time
    if (this.onEvent && s.qt !== this.lastQ) {
      for (const k of c.keys) if (k.event && k.t <= s.qt && k.t > this.lastQ) this.onEvent(k.event, this.cur);
    }
    const changed = s.qt !== this.lastQ;
    this.lastQ = s.qt;
    let pose = s.pose, root = s.root, scale = s.scale;
    if (this.blend < 1 && this.prev && this.clips[this.prev]) {
      const p = samplePose(this.clips[this.prev], this.pt), f = Math.round(this.blend * 4) / 4; // blend also stepped
      const out = {};
      for (const n of new Set([...Object.keys(pose), ...Object.keys(p.pose)])) out[n] = (p.pose[n] || 0) * (1 - f) + (pose[n] || 0) * f;
      pose = out; root = [p.root[0] * (1 - f) + root[0] * f, p.root[1] * (1 - f) + root[1] * f];
    }
    this.rig.pose = pose; this.rig.root = root; this.rig.scale = scale;
    if (changed) this.frame++;
    return changed; // true when a new pose frame should be rasterised
  }
}

// ------------------------------------------------------------------ Verlet chain
export class VerletChain {
  constructor(n, segLen, x, y, o = {}) {
    this.seg = segLen; this.damping = o.damping ?? 0.94; this.iter = o.iterations ?? 3; this.gravity = o.gravity ?? 300;
    this.windScale = o.wind ?? 1; this.seed = o.seed ?? Math.random() * 100;
    this.pts = [];
    const ang = o.angle ?? Math.PI / 2;
    for (let i = 0; i < n; i++) { const px = x + Math.cos(ang) * segLen * i, py = y + Math.sin(ang) * segLen * i; this.pts.push({ x: px, y: py, px, py, pinned: i === 0 }); }
    this.pins = new Map([[0, [x, y]]]);
    this.end = o.endPin || null;
  }
  pin(i, x, y) { this.pins.set(i < 0 ? this.pts.length + i : i, [x, y]); this.pts[i < 0 ? this.pts.length + i : i].pinned = true; }
  unpin(i) { this.pins.delete(i); this.pts[i].pinned = false; }
  update(dt, wind = [0, 0], time = 0) {
    const g = this.gravity * dt * dt;
    for (let i = 0; i < this.pts.length; i++) {
      const p = this.pts[i]; if (p.pinned) continue;
      const gust = (Math.sin(time * 2.1 + i * 0.7 + this.seed) * 0.5 + Math.sin(time * 5.3 + i * 1.3 + this.seed * 2) * 0.25 + 0.75);
      const vx = (p.x - p.px) * this.damping, vy = (p.y - p.py) * this.damping;
      p.px = p.x; p.py = p.y;
      p.x += vx + wind[0] * this.windScale * gust * dt * dt;
      p.y += vy + g + wind[1] * this.windScale * gust * dt * dt;
    }
    for (const [i, [x, y]] of this.pins) { this.pts[i].x = x; this.pts[i].y = y; }
    for (let k = 0; k < this.iter; k++) {
      for (let i = 0; i < this.pts.length - 1; i++) {
        const a = this.pts[i], b = this.pts[i + 1];
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-6, diff = (d - this.seg) / d;
        const wa = a.pinned ? 0 : b.pinned ? 1 : 0.5, wb = b.pinned ? 0 : a.pinned ? 1 : 0.5;
        a.x += dx * diff * wa; a.y += dy * diff * wa; b.x -= dx * diff * wb; b.y -= dy * diff * wb;
      }
    }
  }
  // Rasterise as Bresenham pixel lines. color: colour or fn(i, n) -> colour.
  rasterize(pc, color, ox = 0, oy = 0, o) {
    const n = this.pts.length;
    for (let i = 0; i < n - 1; i++) {
      const a = this.pts[i], b = this.pts[i + 1];
      const c = typeof color === 'function' ? color(i, n) : color;
      pc.line(a.x - ox, a.y - oy, b.x - ox, b.y - oy, c, o);
    }
  }
  // Points every `spacing` px along the chain (for placing link sprites).
  sample(spacing) {
    const out = []; let carry = 0;
    for (let i = 0; i < this.pts.length - 1; i++) {
      const a = this.pts[i], b = this.pts[i + 1], l = Math.hypot(b.x - a.x, b.y - a.y);
      let d = carry;
      while (d < l) { const f = d / l; out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, ang: Math.atan2(b.y - a.y, b.x - a.x) }); d += spacing; }
      carry = d - l;
    }
    return out;
  }
}

// Convenience: a small dynamic sprite canvas for a rig.
export function rigCanvas(w = 32, h = 32) { return new PixelCanvas(w, h); }
