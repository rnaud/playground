// engine/camera.js — follow camera: horizontal deadzone, facing/velocity lookahead,
// vertical platform snap, fall look-down, exponential smoothing, room clamp,
// trauma-based shake. Position is the top-left of the view in world pixels (float);
// the renderer snaps to pixels and applies the fractional part in the upscale.

import { valueNoise } from './pixel.js';

export class Camera {
  constructor(viewW = 480, viewH = 270, o = {}) {
    this.w = viewW; this.h = viewH;
    this.x = 0; this.y = 0;           // smoothed (before shake)
    this.tx = 0; this.ty = 0;         // target
    this.look = 0;                    // current lookahead offset
    this.bounds = null;               // {x,y,w,h}
    this.trauma = 0; this.shakeX = 0; this.shakeY = 0; this.t = 0;
    this.o = { deadzone: 12, lookahead: 40, lookLambda: 3, lambdaX: 7, lambdaY: 5, lambdaFall: 10, snapUp: 48, snapDown: 32,
      fallLook: 40, fallSpeed: 250, maxShake: 4, shakeDecay: 1.5, shakeHz: 25, ...o };
    this.groundY = null;
  }
  setBounds(x, y, w, h) { this.bounds = { x, y, w, h }; }
  // Jump straight to a target (room entry).
  snap(target) { this.update(target, 0, true); }
  addTrauma(a) { this.trauma = Math.min(1, this.trauma + a); }
  // target: {x, y (centre of player), vx, vy, facing (+1/-1), onGround}
  update(tg, dt, instant = false) {
    const o = this.o; this.t += dt;
    // lookahead towards facing / velocity
    const want = (tg.facing || 1) * o.lookahead * (Math.abs(tg.vx || 0) > 10 ? 1 : 0.5);
    this.look += (want - this.look) * (instant ? 1 : 1 - Math.exp(-o.lookLambda * dt));
    // horizontal deadzone around the current target
    const cx = this.tx + this.w / 2 - this.look;
    if (tg.x > cx + o.deadzone) this.tx += tg.x - (cx + o.deadzone);
    if (tg.x < cx - o.deadzone) this.tx += tg.x - (cx - o.deadzone);
    if (instant) this.tx = tg.x - this.w / 2 + this.look;
    // vertical: platform snap (only re-target when grounded or outside window)
    const anchor = this.h * 0.62;
    if (tg.onGround || this.groundY === null || instant) this.groundY = tg.y;
    if (tg.y < this.groundY - o.snapUp) this.groundY = tg.y + o.snapUp;
    if (tg.y > this.groundY + o.snapDown) this.groundY = tg.y - o.snapDown;
    let ty = this.groundY - anchor;
    if ((tg.vy || 0) > o.fallSpeed) ty += o.fallLook;
    this.ty = ty;
    // smoothing
    const lx = 1 - Math.exp(-o.lambdaX * dt), ly = 1 - Math.exp(-((tg.vy || 0) > o.fallSpeed ? o.lambdaFall : o.lambdaY) * dt);
    if (instant) { this.x = this.tx; this.y = this.ty; } else { this.x += (this.tx - this.x) * lx; this.y += (this.ty - this.y) * ly; }
    // clamp
    if (this.bounds) {
      const b = this.bounds;
      this.x = b.w <= this.w ? b.x + (b.w - this.w) / 2 : Math.max(b.x, Math.min(b.x + b.w - this.w, this.x));
      this.y = b.h <= this.h ? b.y + (b.h - this.h) / 2 : Math.max(b.y, Math.min(b.y + b.h - this.h, this.y));
      this.tx = Math.max(b.x - this.w, Math.min(b.x + b.w, this.tx));
    }
    // shake
    this.trauma = Math.max(0, this.trauma - o.shakeDecay * dt);
    const s = this.trauma * this.trauma * o.maxShake;
    this.shakeX = s ? (valueNoise(this.t * o.shakeHz, 0.5, 11) * 2 - 1) * s : 0;
    this.shakeY = s ? (valueNoise(this.t * o.shakeHz, 7.5, 23) * 2 - 1) * s : 0;
  }
  // Final view position (shake applied; shake is pixel-snapped).
  get view() { return { x: this.x + Math.round(this.shakeX), y: this.y + Math.round(this.shakeY) }; }
}
