// game/enemies/wraith.js — Fog Wraith: tall tattered fog figure, hood + hollow face with two mint eyes,
// long clawed arms, a tail of strands that dissolves into dither. Visibility follows the light at its
// position (scene lights + Wren's lantern): almost invisible in the dark (eyes only), solid and hittable
// in lantern light (or always to kind 'flare', which also stuns it). Phases out and re-forms beside the
// player; claw swipe with a raised-arms + eye-flare telegraph (0.45 s). Ref: enemy-fogwraith.png.

import { Enemy, PAL, EMI, PI, lerp, clamp, lightLevelAt, ditherMask, sstep, ramp, hex } from './base.js';

const FOG = ramp('#1e423a', '#326a5c', '#4f9480', '#7cc0a8');
const FOGD = ramp('#142e28', '#22483e', '#326a5c', '#4f9480');
const SEPF = hex('#0e221e');
const FL = ramp('#326a5c', '#4f9480', '#7cc0a8', '#a8e4cc');

export class FogWraith extends Enemy {
  constructor(gl, x, y, game, opts = {}) {
    super(gl, x, y - 4, game, opts, { w: 12, h: 30, cw: 52, ch: 56, coy: 50, hp: 3, embers: 3, kb: 0.8, gravity: 0 });
    this.vis = this.display ? 1 : 0.2; this.fade = 1; this.phaseT = 4 + Math.random() * 3; this.bob = Math.random() * 6;
    this.state = 'drift'; this.stun = 0; this.eyeK = 1; this.alwaysRaster = true; this.outlineColor = [8, 26, 22];
  }
  get tangible() { return !this.dying && this.fade > 0.6 && (this.vis > 0.42 || this.state === 'telegraph' || this.state === 'claw'); }
  canHurt(kind) { return kind === 'flare' || this.tangible; }
  onHit(d, fx, kind) { if (kind === 'flare') { this.stun = 1.2; this.setState('stun'); } }
  think(dt, scene) {
    const b = this.body, P = this.playerInfo();
    this.bob += dt; this.phaseT -= dt;
    const L = lightLevelAt(scene, this.cx, this.cy, this.player);
    let tv = clamp((L - 0.12) * 1.6, 0.1, 1);
    if (this.state === 'telegraph' || this.state === 'claw') tv = Math.max(tv, 0.75);
    this.vis += (tv - this.vis) * Math.min(1, dt * 5);
    let tx = this.cx, ty = this.cy, sp = 26;
    switch (this.state) {
      case 'drift':
        if (P && P.dist < 170) {
          tx = P.x - P.side * 16; ty = P.y - 4 + Math.sin(this.bob * 1.6) * 4;
          this.facing = P.side;
          if (P.adx < 30 && P.ady < 22) { this.setState('telegraph'); this.sfx('wraith_telegraph', 'hurt'); }
          if (this.phaseT <= 0) { this.setState('fadeout'); this.sfx('wraith_phase', 'dash'); }
        } else { tx = this.home.x + Math.sin(this.bob * 0.4) * 30; ty = this.home.y - 16 + Math.sin(this.bob * 1.6) * 4; sp = 14; }
        break;
      case 'telegraph': sp = 0; if (P) this.facing = P.side; if (this.st > 0.45) { this.setState('claw'); this.sfx('wraith_claw', 'slash'); b.vx = this.facing * 70; } break;
      case 'claw': sp = -1; if (this.st > 0.22) this.setState('recover'); break;
      case 'recover': sp = 8; if (this.st > 0.6) this.setState('drift'); break;
      case 'fadeout': sp = 0; this.fade = 1 - this.st / 0.5; if (this.st > 0.5) { this.fade = 0; this.setState('hidden'); this.pickDest(P, scene); } break;
      case 'hidden':
        sp = 0; this.fade = 0;
        if (this.particles && this.st % 0.08 < dt) this.particles.emit('steam', this.dest[0], this.dest[1], 1, { color: ['#4f9480', '#7cc0a8'], life: [0.5, 0.9], size: [2, 3], vy: [-10, 4], pass: 'world' });
        if (this.st > 0.45) { b.x = Math.round(this.dest[0] - b.w / 2); b.y = Math.round(this.dest[1] - b.h / 2); this.prev.x = b.x; this.prev.y = b.y; this.setState('fadein'); }
        break;
      case 'fadein': sp = 0; this.fade = this.st / 0.6; if (this.st > 0.6) { this.fade = 1; this.phaseT = 4.5 + Math.random() * 2.5; this.setState('drift'); } break;
      case 'stun': sp = 0; this.stun -= dt; if (this.stun <= 0) this.setState('drift'); break;
    }
    if (this.kbT <= 0 && sp >= 0) {
      const dx = tx - this.cx, dy = ty - this.cy, d = Math.hypot(dx, dy);
      const vx = d > 1 ? dx / d * Math.min(sp, d * 2) : 0, vy = d > 1 ? dy / d * Math.min(sp, d * 2) : 0;
      b.vx += (vx - b.vx) * Math.min(1, dt * 3); b.vy += (vy - b.vy) * Math.min(1, dt * 3);
    } else if (sp < 0) { b.vx *= 0.9; b.vy *= 0.9; }
    this.flyPhysics(dt, scene, false); // passes through walls (it is fog)
    const ek = this.state === 'telegraph' ? 2.6 : this.state === 'claw' ? 2 : 1;
    this.eyeK += (ek - this.eyeK) * Math.min(1, dt * 12);
    if (this.particles && Math.random() < dt * 3 * this.vis) this.particles.emit('mote', this.cx + (Math.random() - 0.5) * 10, this.feetY - 4, 1, { color: ['#7cc0a8', '#c3fddc'], life: [0.6, 1.2] });
  }
  pickDest(P, scene) {
    if (!P) { this.dest = [this.cx, this.cy]; return; }
    const side = Math.random() < 0.6 ? -P.p.facing : P.p.facing;
    let x = P.x + side * 44;
    if (scene && scene.map) x = clamp(x, 24, scene.map.pw - 24);
    this.dest = [x, P.y - 6];
  }
  displayUpdate(dt) { this.bob += dt; }
  get attackBoxes() {
    if (!this.tangible || this.display) return [];
    const b = this.body, out = [{ x: b.x + 3, y: b.y + 3, w: b.w - 6, h: b.h - 8, damage: 1, kind: 'contact' }];
    if (this.state === 'claw') out.push({ x: this.facing > 0 ? b.x + b.w - 2 : b.x - 18, y: b.y + 2, w: 20, h: 18, damage: 1, kind: 'claw' });
    return out;
  }
  get hurtBoxes() { return this.tangible && !this.display ? super.hurtBoxes : []; }
  paint(P) {
    const t = this.q(this.t, 10), s = this.state;
    const raise = s === 'telegraph' ? sstep(0, 0.25, this.st) : 0, swipe = s === 'claw' ? 1 : s === 'recover' ? 1 - sstep(0.2, 0.6, this.st) : 0;
    const bob = Math.round(Math.sin(this.bob * 1.6) * 1.2), Y = (y) => y + bob;
    const F = FOG, FD = FOGD, sw = (i, k = 1) => Math.round(Math.sin(t * 3 + i * 1.7) * k);
    // tail: 3 tapering tongues trailing back/down (drawn first, behind the robe)
    for (let i = 0; i < 3; i++) {
      const x0 = -3 + i * 3, len = 12 - i * 2, tipx = x0 - 6 - i * 2 + sw(i, 1.5);
      P.poly([[x0 - 2.5, Y(-13)], [x0 + 2.5, Y(-13)], [lerp(x0, tipx, 0.6) + 1, Y(-13 + len * 0.6)], [tipx, Y(-13 + len)], [lerp(x0, tipx, 0.6) - 1.5, Y(-13 + len * 0.55)]], i === 1 ? F : FD, { n: [0, 0.2], bands: 3 });
    }
    // back arm (long, 2 px tapering to 1 px, 3 claws)
    const sh = [2, Y(-24)];
    const arm = (hand, back) => {
      const rp = back ? FD : FL;
      const el = [lerp(sh[0] - (back ? 2 : 0), hand[0], 0.5) - 2 + raise * 3, lerp(sh[1], hand[1], 0.5) + (raise ? 0 : 1)];
      P.capsule(sh[0] - (back ? 2 : 0), sh[1], el[0], el[1], 1.1, 0.9, rp, back ? {} : { sep: SEPF });
      P.capsule(el[0], el[1], hand[0], hand[1], 0.9, 0.55, rp, back ? {} : { sep: SEPF });
      const ang = Math.atan2(hand[1] - el[1], hand[0] - el[0]);
      for (let k = -1; k <= 1; k++) { const a = ang + k * 0.45, a2 = a + 0.5 * Math.sign(k || 1); const mx = hand[0] + Math.cos(a) * 2, my = hand[1] + Math.sin(a) * 2; P.line(hand[0], hand[1], mx, my, rp[3]); P.px(mx + Math.cos(a2), my + Math.sin(a2), rp[2]); }
    };
    const handB = swipe > 0 ? [12 + swipe * 2, Y(-12)] : [-2 + raise * 2 + sw(5), Y(-3 - raise * 26)];
    const handF = swipe > 0 ? [18 + swipe * 3, Y(-15)] : [12 - raise * 3 + sw(6), Y(-3 - raise * 26)];
    arm(handB, true);
    // robe: tall, tapering, vertical strands, ragged hem
    const robe = [[-5, Y(-26)], [5, Y(-25)], [7, Y(-17)], [7, Y(-10)]];
    for (let i = 0; i <= 6; i++) robe.push([7 - i * 2.2 + sw(i, 0.8), Y(-6 - (i % 2 ? 3 : 0))]);
    robe.push([-7, Y(-14)], [-6, Y(-21)]);
    P.poly(robe, F, { pillow: 0.5, bands: 3 });
    for (let x = -4; x <= 5; x += 2) P.line(x, Y(-22 + (x & 2)), x + sw(x, 0.6), Y(-9 + (x & 2)), x % 4 ? FD[1] : F[1]);
    // head: rounded fog skull-blob crowned by 3 upward flame-wisps (not a pointed hood), hollow face, slanted slit eyes
    for (let k = 0; k < 3; k++) {
      const bx = -3 + k * 3, top = -40 - (k === 1 ? 3 : 0) + sw(k + 9, 1.2), lean = sw(k + 4, 1) - 1;
      P.poly([[bx - 1.8, Y(-32)], [bx + 1.8, Y(-32)], [bx + 0.6 + lean, Y(top + 4)], [bx + lean, Y(top)], [bx - 0.8 + lean, Y(top + 4)]], k === 1 ? FL : F, { bands: 3, n: [0, -0.3] });
    }
    P.disc(1, Y(-29), 5.5, 5, F, { pillow: 0.6, bands: 3, sep: SEPF });
    P.poly([[-1, Y(-31)], [4, Y(-31)], [5.5, Y(-27)], [4, Y(-24)], [0, Y(-24)], [-1.5, Y(-27)]], null, { flat: [4, 12, 10], n: [0, 0] });
    const ek = this.eyeK, eye = EMI.mint.map((v) => Math.min(255, v * 0.8 * ek));
    P.px(0, Y(-29), EMI.mint, { e: eye }); P.px(1, Y(-28), EMI.mint, { e: eye });      // slanted 2x1 slits
    P.px(4, Y(-29), EMI.mint, { e: eye }); P.px(3, Y(-28), EMI.mint, { e: eye });
    arm(handF, false);
    this._bob = bob;
  }
  post(pc) {
    // light-driven translucency: solid in lantern light, 50 % checker dither outside it, eyes only in the dark;
    // the tail tongues fade out over their last 10 px
    const v = this.display ? 1 : this.vis * this.fade, coy = this.coy;
    ditherMask(pc, (x, y) => {
      const i = y * pc.w + x;
      if (pc.emissive[i * 3 + 1] > 120) return this.fade > 0.05 ? 1 : 0; // eyes stay
      const tail = clamp((y - (coy - 10)) / 10);
      const base = v > 0.75 ? 1 : v > 0.35 ? ((x + y) & 1 ? 1 : 0) : v > 0.15 ? ((x & 1) && (y & 1) ? 1 : 0) : 0;
      return base * (1 - tail * 0.85);
    });
  }
  drawLights(r) {
    if (this.fade < 0.1) return;
    this.light(r, 6, -27 + (this._bob || 0), [0.6, 1, 0.85], 14 + (this.eyeK - 1) * 10, (0.2 + (this.eyeK - 1) * 0.3) * this.fade, { halo: 0.3, z: 10 });
  }
}
