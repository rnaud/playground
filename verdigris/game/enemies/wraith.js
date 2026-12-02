// game/enemies/wraith.js — Fog Wraith: tall tattered fog figure, hood + hollow face with two mint eyes,
// long clawed arms, a tail of strands that dissolves into dither. Visibility follows the light at its
// position (scene lights + Wren's lantern): almost invisible in the dark (eyes only), solid and hittable
// in lantern light (or always to kind 'flare', which also stuns it). Phases out and re-forms beside the
// player; claw swipe with a raised-arms + eye-flare telegraph (0.45 s). Ref: enemy-fogwraith.png.

import { Enemy, PAL, EMI, PI, lerp, clamp, lightLevelAt, ditherMask, sstep } from './base.js';

export class FogWraith extends Enemy {
  constructor(gl, x, y, game, opts = {}) {
    super(gl, x, y - 4, game, opts, { w: 12, h: 24, cw: 44, ch: 46, coy: 42, hp: 3, embers: 3, kb: 0.8, gravity: 0 });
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
    const bob = Math.round(Math.sin(this.bob * 1.6) * 1.2);
    const Y = (y) => y + bob;
    const R = PAL.fog, e = (c, k = 0.18) => c.map((v) => v * k);
    const fogo = (k) => ({ tex: [PAL.fog.slice(1), 0.35, 0.5, k], pillow: 0.5 });
    // tattered tail (behind): a skirt whose teeth sway, trailing back
    const pts = [[-7, Y(-13)], [6, Y(-13)]];
    for (let i = 0; i <= 6; i++) {
      const x = 6 - i * 2.3 - i * 0.5, sway = Math.sin(t * 3.2 + i * 1.3) * 1.3;
      pts.push([x + sway - 1.2, Y(-1 - (i % 2 ? 4 : 0) - (i === 6 ? 2 : 0))]);
      if (i < 6) pts.push([x + sway - 2.4, Y(-5 - (i % 2 ? 0 : 2))]);
    }
    P.poly(pts, R.slice(0, 5), fogo(7));
    for (let i = 0; i < 3; i++) { const x = -6 - i * 2 + Math.sin(t * 2 + i) * 1.5; P.line(x, Y(-6 + i), x - 3, Y(-1 + i), R[2 + (i & 1)]); }
    // back arm
    const sh = [3, Y(-17)];
    const backHand = [sh[0] - 1 + swipe * 5, Y(-4 - raise * 14)];
    P.capsule(sh[0] - 3, sh[1], backHand[0], backHand[1], 1.2, 1.0, R.slice(0, 4), {});
    // robe body
    P.poly([[-4, Y(-19)], [4, Y(-19)], [6, Y(-13)], [6, Y(-8)], [4, Y(-5)], [1, Y(-7)], [-1, Y(-4)], [-3, Y(-6)], [-6, Y(-4)], [-7, Y(-9)], [-6, Y(-15)]], R, fogo(3));
    // hood (pointed, tilted back)
    P.poly([[-5, Y(-34)], [-2, Y(-31)], [3, Y(-28)], [5, Y(-24)], [6, Y(-18)], [-5, Y(-17)], [-6, Y(-23)], [-5.5, Y(-29)]], R, fogo(5));
    // hollow face + eyes
    P.disc(2.4, Y(-21.5), 2.4, 3, null, { flat: [4, 14, 12] });
    const ek = this.eyeK;
    P.px(1.5, Y(-22), EMI.mint, { e: EMI.mint.map((v) => Math.min(255, v * ek)) });
    P.px(3.6, Y(-22), EMI.mint, { e: EMI.mint.map((v) => Math.min(255, v * ek)) });
    // front arm + claws
    const hand = swipe > 0 ? [12 + swipe * 3, Y(-12)] : [8 - raise * 1, Y(-4 - raise * 17)];
    const el = [lerp(sh[0], hand[0], 0.5) - 1 + raise * 2, lerp(sh[1], hand[1], 0.5) + 1];
    P.capsule(sh[0], sh[1], el[0], el[1], 1.4, 1.2, R, {});
    P.capsule(el[0], el[1], hand[0], hand[1], 1.2, 1.0, R, {});
    const ang = Math.atan2(hand[1] - el[1], hand[0] - el[0]);
    for (let k = -1; k <= 1; k++) { const a = ang + k * 0.5; P.line(hand[0], hand[1], hand[0] + Math.cos(a) * 3.4, hand[1] + Math.sin(a) * 3.4, R[4]); }
    this._bob = bob;
  }
  post(pc) {
    // faint fog self-glow + vertical dissolve + light-driven visibility (ordered dither)
    const v = this.display ? 1 : this.vis * this.fade, coy = this.coy;
    for (let i = 0, n = pc.w * pc.h; i < n; i++) if (pc.albedo[i * 4 + 3] && !pc.emissive[i * 3 + 1]) {
      pc.emissive[i * 3] = pc.albedo[i * 4] * 0.1; pc.emissive[i * 3 + 1] = pc.albedo[i * 4 + 1] * 0.16; pc.emissive[i * 3 + 2] = pc.albedo[i * 4 + 2] * 0.14;
    }
    ditherMask(pc, (x, y) => {
      const i = y * pc.w + x;
      if (pc.emissive[i * 3 + 1] > 150) return this.fade > 0.05 ? 1 : 0; // eyes stay
      const tail = clamp((y - (coy - 14)) / 14);
      return clamp(v * (1 - tail * 0.9) + (v > 0.3 ? 0.08 : 0));
    });
  }
  drawLights(r) {
    if (this.fade < 0.1) return;
    this.light(r, 2.5, -22 + (this._bob || 0), [0.6, 1, 0.85], 16 + (this.eyeK - 1) * 14, (0.25 + (this.eyeK - 1) * 0.5) * this.fade, { halo: 0.8, z: 10 });
  }
}
