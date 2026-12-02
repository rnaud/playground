// game/enemies/lampmoth.js — Lampmoth: dusty grey-teal moth with ragged wings and a fat glowing amber
// abdomen (a real warm point light). 3-frame flap @ 12 fps, sine-bob flight, drawn to Wren's lantern;
// dart attack: nose-down tilt + abdomen flare telegraph (0.35 s) -> dart -> return tail-first.
// Ref: references/locked/lampmoth-side-base.png, references/anim/lampmoth-flutter/NOTES.md.

import { Enemy, PAL, EMI, PI, clamp, lerp, ramp, hex } from './base.js';
import { hash2 } from '../../engine/pixel.js';

// Broad ragged moth wings, 3 flap frames (local, root at 0,0, +x = head side). Never edge-on/empty:
// the mid frame is a 2 px band swept back.
const WING_FRAMES = [
  [[0, 0], [1, -5], [-1, -10], [-5, -13], [-9, -13], [-12, -10], [-11, -7], [-7, -3], [-3, -1]],   // up
  [[0, 0], [-4, -2], [-9, -3], [-13, -2], [-12, 0], [-7, 1], [-3, 1]],                            // mid (swept)
  [[0, 0], [-2, 1], [-4, 5], [-6, 9], [-4, 11], [-1, 10], [0, 6], [1, 2]],                         // down
];
const HIND_FRAMES = [
  [[-1, 0], [-3, -5], [-7, -8], [-10, -6], [-8, -2], [-4, 0]],
  [[-1, 0], [-5, -1], [-10, -1], [-10, 1], [-5, 2]],
  [[-1, 0], [-4, 2], [-6, 6], [-4, 8], [-2, 4]],
];
const WING = ramp('#26342f', '#3c504a', '#557068', '#6e8c82');
const WINGB = ramp('#18221f', '#2a3a36', '#3c504a', '#4c6259');
const FUR = ramp('#2a3532', '#45554f', '#62766c', '#80968a');
const LEAD = hex('#8aa69a'), SPOT = hex('#141c1a');
const ABD = hex('#ffd070'), ABDS = hex('#b07a30');

export class Lampmoth extends Enemy {
  constructor(gl, x, y, game, opts = {}) {
    super(gl, x, y, game, opts, { w: 11, h: 10, cw: 50, ch: 50, coy: 30, hp: 2, embers: 1, kb: 1.3, gravity: 0 });
    this.home = { x, y: y - 4 }; this.phase = Math.random() * 6; this.cool = 0.5 + Math.random();
    this.dart = { x: 0, y: 0 }; this.glow = 1; this.state = 'hover'; this.tilt = 0;
  }
  think(dt, scene) {
    const b = this.body, P = this.playerInfo();
    this.phase += dt; this.cool -= dt;
    const bob = Math.sin(this.phase * TAU1) * 7;
    let tx = this.home.x, ty = this.home.y + bob, speed = 30;
    const near = P && P.dist < 150 && this.los(this.cx, this.cy, P.x, P.y);
    switch (this.state) {
      case 'hover':
        tx = this.home.x + Math.sin(this.phase * 0.7) * 16;
        if (near) this.setState('seek');
        break;
      case 'seek': { // circle the lantern (player's hip) loosely
        if (!P || P.dist > 220) { this.setState('hover'); break; }
        const lx = P.x - P.p.facing * 3, ly = P.y + 2;
        const orbit = this.phase * 1.3;
        tx = lx + Math.cos(orbit) * 30; ty = ly - 18 + Math.sin(orbit * 2) * 8 + bob * 0.5; speed = 50;
        this.facing = Math.sign(lx - this.cx) || this.facing;
        if (P.dist < 64 && this.cool <= 0) { this.setState('aim'); this.sfx('moth_telegraph', 'step'); }
        break;
      }
      case 'aim': // telegraph: hang back, tilt nose-down, abdomen flare
        if (P) { this.dart.x = P.x; this.dart.y = P.y; this.facing = Math.sign(P.dx) || this.facing; }
        tx = this.cx - this.facing * 10; ty = this.cy - 2; speed = 25;
        if (this.st > 0.38) { this.setState('dart'); this.sfx('moth_dart', 'dash'); const dx = this.dart.x - this.cx, dy = this.dart.y - this.cy, d = Math.hypot(dx, dy) || 1; b.vx = dx / d * 190; b.vy = dy / d * 190; }
        break;
      case 'dart':
        if (this.st > 0.32 || b.onWall || b.onGround || b.hitCeiling) { this.setState('return'); }
        this.flyPhysics(dt, scene); this.anim(dt); return;
      case 'return': // backs off tail-first, wings flared
        if (P) { tx = P.x - P.side * 40; ty = P.y - 34; } speed = 60;
        if (this.st > 0.6) { this.cool = 1.4 + Math.random() * 0.6; this.setState(P ? 'seek' : 'hover'); }
        break;
    }
    if (this.kbT <= 0) {
      const dx = tx - this.cx, dy = ty - this.cy, d = Math.hypot(dx, dy);
      const vx = d > 1 ? dx / d * Math.min(speed, d * 3) : 0, vy = d > 1 ? dy / d * Math.min(speed, d * 3) : 0;
      b.vx += (vx - b.vx) * Math.min(1, dt * 4); b.vy += (vy - b.vy) * Math.min(1, dt * 4);
    }
    this.flyPhysics(dt, scene);
    this.anim(dt);
  }
  anim(dt) {
    const target = this.state === 'aim' ? 2.4 : this.state === 'dart' ? 2 : 1;
    this.glow += (target - this.glow) * Math.min(1, dt * 10);
    const tt = this.state === 'aim' || this.state === 'dart' ? 0.45 : this.state === 'return' ? -0.3 : 0;
    this.tilt += (tt - this.tilt) * Math.min(1, dt * 12);
  }
  displayUpdate(dt) { this.phase += dt; this.anim(dt); }
  get flapFrame() {
    if (this.opts.frame != null) return +this.opts.frame;
    if (this.state === 'return') return 0;
    const rate = this.state === 'dart' ? 0 : this.state === 'aim' ? 16 : 12;
    if (!rate) return 2;
    return Math.floor(this.t * rate) % 3;
  }
  get bodyPose() { // no rotation: tilt = nose-down/up by whole pixels only (0/45 deg grid)
    const bob = this.display ? Math.round(Math.sin(this.phase * TAU1) * 1.5) : 0;
    return { bx: 0, by: -5 + bob, dip: this.tilt > 0.2 ? 1 : this.tilt < -0.15 ? -1 : 0 };
  }
  paint(P) {
    const { bx, by, dip } = this.bodyPose, fr = this.flapFrame;
    const X = (x) => bx + x, Y = (y, x = 0) => by + y + (x > 0 ? dip : x < -3 ? -dip : 0);
    const wing = (pts, root, rmp, lead) => {
      const out = pts.map(([x, y]) => [X(root[0] + x * 1.3), Y(root[1] + y * 1.3)]);
      P.poly(out, rmp, { n: [0, -0.3], pillow: 0.25, bands: 3 });
      // venation (2 darker veins) + 1 px leading edge from the root to the far tip
      const r0 = out[0], tip = out[Math.floor(out.length / 2)];
      P.line(r0[0], r0[1], lerp(r0[0], out[2][0], 0.8), lerp(r0[1], out[2][1], 0.8), rmp[0]);
      P.line(r0[0], r0[1], lerp(r0[0], tip[0], 0.75), lerp(r0[1], tip[1], 0.75), rmp[0]);
      if (lead) for (let i = 1; i <= 3; i++) P.line(out[i - 1][0], out[i - 1][1], out[i][0], out[i][1], LEAD);
      return out;
    };
    const root = [-1, -3];
    wing(HIND_FRAMES[fr], [root[0] - 1, root[1] + 1], WINGB, false);
    // furry thorax + round head, dark eye with a 1 px catch-light
    P.disc(X(-0.5), Y(-1), 3.2, 3, FUR, { bands: 3, bias: 0.25, k: 1.1 });
    P.disc(X(3.6), Y(-1.5, 1), 2.4, 2.3, FUR, { bands: 3, bias: 0.3, k: 1.15 });
    P.px(X(4.6), Y(-2, 1), [6, 6, 8]); P.px(X(4.6), Y(-1, 1), [6, 6, 8]); P.px(X(4.2), Y(-2, 1), [200, 214, 204]);
    // legs
    P.line(X(0.5), Y(1.5), X(1.5), Y(3.5), FUR[0]); P.line(X(2), Y(1), X(3.5), Y(3), FUR[0]);
    // antennae: 2 px forked feathers
    const tw = Math.floor(this.t * 3) % 4 === 0 ? 1 : 0, tan = hex('#a88458'), tanD = hex('#6e5434');
    P.line(X(3), Y(-4, 1), X(3.5), Y(-8 - tw, 1), tan); P.px(X(2.5), Y(-6, 1), tanD); P.px(X(2.5), Y(-7, 1), tanD);
    P.line(X(4.5), Y(-4, 1), X(6), Y(-7, 1), tan); P.px(X(6.5), Y(-6, 1), tanD); P.px(X(5.5), Y(-5, 1), tanD);
    // fore wing on top, 2 dark spots
    const w = wing(WING_FRAMES[fr], root, WING, true);
    if (fr !== 1) { const m = w[Math.floor(w.length / 2)], c = w[0]; const sx = lerp(c[0], m[0], 0.55), sy = lerp(c[1], m[1], 0.55); P.px(sx, sy, SPOT); P.px(sx + 2, sy + (fr === 0 ? 1 : -1), SPOT); }
    // abdomen: fat 6x3 horizontal glow protruding past the wings with 2 segment stripes, rounded tail
    const g = this.glow * (0.92 + 0.08 * Math.sin(this.t * 9)), e = EMI.amber.map((v) => Math.min(255, v * 0.55 * g));
    for (let yy = 0; yy < 3; yy++) for (let xx = 0; xx < 6; xx++) {
      if (xx === 0 && yy !== 1) continue; // tapered tail
      const x = X(-9 + xx), y = Y(yy, -5), stripe = xx === 2 || xx === 4;
      P.px(x, y, stripe ? ABDS : ABD, { e: stripe ? e.map((v) => v * 0.45) : e, h: 0.9 });
    }
  }
  post(pc) { // ragged wing trailing edges + fur fuzz: knock out a few edge pixels deterministically
    for (let y = 0; y < pc.h; y++) for (let x = 0; x < pc.w; x++) {
      const i = y * pc.w + x; if (!pc.albedo[i * 4 + 3] || pc.emissive[i * 3]) continue;
      const edge = !pc.alpha(x - 1, y) || !pc.alpha(x + 1, y) || !pc.alpha(x, y - 1) || !pc.alpha(x, y + 1);
      if (edge && hash2(x, y, 41) < 0.1) pc.erase(x, y);
    }
  }
  drawLights(r) { // under the abdomen so it lights the floor/Wren, not its own wings
    const { bx, by } = this.bodyPose;
    this.light(r, bx - 5, by + 6, [1, 0.8, 0.44], 18 + (this.glow - 1) * 10, 0.45 * this.glow, { halo: 0.3, z: 6 });
  }

}
const TAU1 = PI * 2 * 0.9;
