// engine/camera.js — follow camera: horizontal deadzone, sustained-velocity lookahead (lag-compensated),
// vertical platform snap, long-fall landing framing, optional focus subject (boss), exponential smoothing, room clamp,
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
    // lookahead = clamp(vx*lookGain, ±lookMax) once |vx| > moveMin for lookDelay s (idle = 0); deadzone on raw x.
    // Long falls (vy > fallSpeed): player held at fallAnchor of the view height, + smoothing-lag compensation.
    // Focus (boss): target = lerp(player, focus, focusMix), both kept >= focusMargin inside the view.
    this.o = { deadzone: 8, lookGain: 0.4, lookMax: 56, lookDelay: 0.25, moveMin: 60, lookLambda: 3, lambdaX: 7, lambdaY: 5,
      lambdaFall: 10, snapUp: 48, snapDown: 32, fallSpeed: 200, fallAnchor: 0.36, focusMix: 0.35, focusMargin: 48,
      maxShake: 4, shakeDecay: 1.5, shakeHz: 25, ...o };
    this.groundY = null; this.dzX = null; this.moveDir = 0; this.moveT = 0; this.lookWant = 0; this.lagC = 0; this.fallT = 0;
  }
  setBounds(x, y, w, h) { this.bounds = { x, y, w, h }; }
  // Jump straight to a target (room entry).
  snap(target) { this.update(target, 0, true); }
  addTrauma(a) { this.trauma = Math.min(1, this.trauma + a); }
  // target: {x, y (centre of player), vx, vy, facing (+1/-1), onGround}
  // tg.focusX / tg.focusK (0..1): optional second subject (boss) to frame together with the player.
  update(tg, dt, instant = false) {
    const o = this.o; this.t += dt;
    const vx = tg.vx || 0, vy = tg.vy || 0;
    // --- lookahead: velocity-driven, only after sustained movement (no whip on taps / attack turnarounds)
    const dir = Math.abs(vx) > o.moveMin ? Math.sign(vx) : 0;
    if (dir && dir === this.moveDir) this.moveT += dt; else { this.moveDir = dir; this.moveT = 0; }
    const sustained = dir !== 0 && this.moveT >= o.lookDelay;
    const want = sustained ? Math.max(-o.lookMax, Math.min(o.lookMax, vx * o.lookGain)) : (dir === 0 ? 0 : this.lookWant);
    this.lookWant = want;
    this.look += (want - this.look) * (instant ? 1 : 1 - Math.exp(-o.lookLambda * dt));
    // --- horizontal deadzone on the raw player x, then lookahead + smoothing-lag compensation
    if (this.dzX === null || instant) this.dzX = tg.x;
    if (tg.x > this.dzX + o.deadzone) this.dzX = tg.x - o.deadzone;
    if (tg.x < this.dzX - o.deadzone) this.dzX = tg.x + o.deadzone;
    const lag = sustained ? vx / o.lambdaX : 0;
    this.lagC += (lag - this.lagC) * (instant ? 1 : 1 - Math.exp(-o.lookLambda * 2 * dt));
    let tx = this.dzX - this.w / 2 + this.look + this.lagC;
    // --- boss / focus framing: aim between the subjects, keep both >= focusMargin inside the view
    const fk = tg.focusK || 0;
    if (fk > 0 && tg.focusX !== undefined) {
      let bx = tg.x + (tg.focusX - tg.x) * o.focusMix - this.w / 2;
      const lo = Math.max(tg.x, tg.focusX) + o.focusMargin - this.w, hi = Math.min(tg.x, tg.focusX) - o.focusMargin;
      // the player always wins: if both can't fit, keep her >= focusMargin inside and lean toward the boss
      const plo = tg.x + o.focusMargin - this.w, phi = tg.x - o.focusMargin;
      bx = lo <= hi ? Math.max(lo, Math.min(hi, bx)) : Math.max(plo, Math.min(phi, bx));
      tx += (bx - tx) * fk;
      tx = Math.max(tg.x + o.focusMargin - this.w, Math.min(tg.x - o.focusMargin, tx));
    }
    this.tx = tx;
    // --- vertical: platform snap when grounded; long falls frame the landing below
    const anchor = this.h * 0.62;
    if (tg.onGround || this.groundY === null || instant) this.groundY = tg.y;
    if (tg.y < this.groundY - o.snapUp) this.groundY = tg.y + o.snapUp;
    if (tg.y > this.groundY + o.snapDown) this.groundY = tg.y - o.snapDown;
    const falling = vy > o.fallSpeed;
    this.fallT = falling ? this.fallT + dt : 0;
    let ty = this.groundY - anchor;
    if (falling && this.fallT > 0.08) { ty = tg.y - this.h * o.fallAnchor + vy / o.lambdaFall; this.groundY = tg.y; }
    this.ty = ty;
    // --- smoothing
    const lx = 1 - Math.exp(-o.lambdaX * dt), ly = 1 - Math.exp(-(falling ? o.lambdaFall : o.lambdaY) * dt);
    if (instant) { this.x = this.tx; this.y = this.ty; } else { this.x += (this.tx - this.x) * lx; this.y += (this.ty - this.y) * ly; }
    // clamp
    if (this.bounds) {
      const b = this.bounds;
      this.x = b.w <= this.w ? b.x + (b.w - this.w) / 2 : Math.max(b.x, Math.min(b.x + b.w - this.w, this.x));
      this.y = b.h <= this.h ? b.y + (b.h - this.h) / 2 : Math.max(b.y, Math.min(b.y + b.h - this.h, this.y));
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
