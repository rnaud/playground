// game/enemies/lampmoth.js — Lampmoth: dusty grey-teal moth with ragged wings and a fat glowing amber
// abdomen (a real warm point light). 3-frame flap @ 12 fps, sine-bob flight, drawn to Wren's lantern;
// dart attack: nose-down tilt + abdomen flare telegraph (0.35 s) -> dart -> return tail-first.
// Ref: references/locked/lampmoth-side-base.png, references/anim/lampmoth-flutter/NOTES.md.

import { Enemy, PAL, EMI, PI, clamp, lerp } from './base.js';
import { hash2 } from '../../engine/pixel.js';

const WING_FRAMES = [ // forewing outline per flap frame (local, root at 0,0, +x = head side)
  [[0, 0], [1, -4], [-1, -9], [-4, -12], [-8, -12], [-10, -9], [-9, -6], [-6, -3], [-3, -1]],    // up
  [[0, 0], [-3, -2], [-8, -3], [-12, -3], [-12, -1], [-8, 0], [-3, 1]],                           // mid (edge-on)
  [[0, 0], [-3, 1], [-7, 3], [-9, 6], [-8, 9], [-5, 8], [-3, 5], [-1, 2]],                        // down
];
const HIND_FRAMES = [
  [[-1, 0], [-3, -5], [-7, -7], [-9, -5], [-7, -2], [-4, 0]],
  [[-1, 0], [-5, -1], [-9, -1], [-9, 1], [-5, 1]],
  [[-1, 0], [-4, 2], [-6, 6], [-4, 7], [-2, 4]],
];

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
    if (this.state === 'return') return 0;
    const rate = this.state === 'dart' ? 0 : this.state === 'aim' ? 16 : 12;
    if (!rate) return 2;
    return Math.floor(this.t * rate) % 3;
  }
  get bodyPose() { const bob = this.display ? Math.round(Math.sin(this.phase * TAU1) * 1.5) : 0; return { bx: 0, by: -5 + bob, tilt: Math.round(this.tilt * 4) / 4 }; }
  paint(P) {
    const { bx, by, tilt } = this.bodyPose, fr = this.flapFrame;
    const ca = Math.cos(tilt), sa = Math.sin(tilt);
    const K = 1.45, R = (x, y) => [bx + (x * ca - y * sa) * K, by + (x * sa + y * ca) * K];
    const wingPoly = (pts, root, rmp, seed, scale = 1) => {
      const out = pts.map(([x, y]) => R(root[0] + x * scale, root[1] + y * scale));
      P.poly(out, rmp, { n: [0, -0.35], pillow: 0.2, tex: [PAL.mothFur, 0.25, 0.6, seed], k: 0.95 });
      // venation: lines from the root toward the outer vertices
      const r0 = out[0];
      for (let i = 2; i < out.length - 1; i += 2) P.line(r0[0], r0[1], lerp(r0[0], out[i][0], 0.85), lerp(r0[1], out[i][1], 0.85), rmp[1]);
    };
    // hind wing (back), forewing back layer
    wingPoly(HIND_FRAMES[fr], [-0.5, -1.5], PAL.moth.slice(0, 4), 3, 1);
    // abdomen (glowing), segmented
    const g = this.glow * (1 + 0.2 * (fr === 2 ? 1 : 0)) * (0.9 + 0.1 * Math.sin(this.t * 9));
    const [ax, ay] = R(-3, 1.5);
    for (let k = 0; k < 4; k++) {
      const [sx, sy] = R(-1 - k * 1.6, 1 + k * 0.5), r = 3.1 - k * 0.55;
      const t = 1 - k / 5, e = EMI.amber.map((v) => Math.min(255, v * g * 0.5 * (0.5 + 0.5 * t)));
      P.disc(sx, sy, r * K, r * 0.92 * K, null, { flat: k % 2 ? [200, 96, 30] : [240, 150, 60], e: e.map((v, c) => v * (c === 0 ? 1 : c === 1 ? 0.7 : 0.4)), h: 0.9 });
    }
    for (let k = 0; k < 3; k++) { const [x0, y0] = R(-1.8 - k * 1.6, -1 + k * 0.5), [x1, y1] = R(-1.8 - k * 1.6, 3.6 + k * 0.4); P.line(x0, y0, x1, y1, [150, 70, 24], { e: [110, 50, 10] }); }
    // thorax + head (fur)
    const [tx, ty] = R(1.2, -1.2), [hx, hy] = R(3.9, -2.6);
    P.disc(tx, ty, 2.8 * K, 2.6 * K, PAL.mothFur, { tex: [PAL.moth, 0.3, 0.8, 5] });
    P.disc(hx, hy, 2.2 * K, 2.1 * K, PAL.mothFur, {});
    P.px(hx + 1.2, hy - 0.4, [6, 6, 8]); P.px(hx + 1.2, hy + 0.6, [6, 6, 8]); P.px(hx + 2.2, hy - 0.4, [6, 6, 8]); P.px(hx + 1.6, hy - 1.2, [220, 230, 220]);
    // legs
    const [l0x, l0y] = R(1.5, 1.2), [l1x, l1y] = R(2.5, 1.0);
    P.line(l0x, l0y, l0x + 0.5, l0y + 2, PAL.mothFur[1]); P.line(l1x, l1y, l1x + 1.5, l1y + 1.6, PAL.mothFur[1]);
    // antennae (feathery, tan)
    const tw = Math.floor(this.t * 3) % 4 === 0 ? 1 : 0;
    const [a0x, a0y] = R(3.2, -4.4), [a1x, a1y] = R(4.6, -4.2);
    P.line(a0x, a0y, a0x + 0.5, a0y - 3.5 - tw, [150, 120, 84]); P.line(a1x, a1y, a1x + 2, a1y - 3, [170, 136, 96]);
    P.px(a0x - 0.5, a0y - 2.5, [110, 90, 64]); P.px(a1x + 2, a1y - 1.5, [110, 90, 64]);
    // forewing (front) with spots and ragged edge
    const root = [0.2, -2.5];
    wingPoly(WING_FRAMES[fr], root, PAL.moth, 7, 1);
    if (fr !== 1) { const s = fr === 0 ? [-5, -8] : [-5, 4]; const [sx, sy] = R(root[0] + s[0], root[1] + s[1]); P.px(sx, sy, PAL.moth[0]); P.px(sx - 2, sy + (fr === 0 ? 1 : -1), PAL.moth[0]); }
  }
  post(pc) { // ragged wing edges: knock out a few outline-adjacent pixels deterministically
    for (let y = 0; y < pc.h; y++) for (let x = 0; x < pc.w; x++) {
      const i = y * pc.w + x; if (!pc.albedo[i * 4 + 3] || pc.emissive[i * 3]) continue;
      if (y > this.coy - 9) continue;
      const edge = !pc.alpha(x - 1, y) || !pc.alpha(x + 1, y) || !pc.alpha(x, y - 1);
      if (edge && hash2(x, y, 41) < 0.12) pc.erase(x, y);
    }
  }
  drawLights(r) {
    const { bx, by, tilt } = this.bodyPose;
    const [x, y] = [bx - 4.5 * Math.cos(tilt), by + 2 + Math.sin(tilt) * -4];
    this.light(r, x, y, [1, 0.8, 0.44], 22 + (this.glow - 1) * 14, 0.75 * this.glow, { halo: 0.7, z: 10 });
  }
}
const TAU1 = PI * 2 * 0.9;
