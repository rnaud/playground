// game/enemies/husk.js — Husk: hunched rusted lamp-automaton (bell head, caged porthole, one cyan eye,
// long claw arms). Patrol -> notice -> chase -> crouch + eye flare telegraph (0.4 s) -> lunge -> recover.
// ~31 px tall (1.3x Wren). Ref: references/locked/husk-side-base.png, references/anim/husk-walk/NOTES.md.

import { Enemy, PAL, EMI, ik2, PI, sstep, lerp } from './base.js';

const SPEED = 22, CHASE = 38, LUNGE = 210;
const TEX = (r, a = 0.42, s = 0.32, seed = 3, edge = true) => ({ tex: [r, a, s, seed], edge });

export class Husk extends Enemy {
  constructor(gl, x, y, game, opts = {}) {
    super(gl, x, y, game, opts, { w: 12, h: 26, cw: 48, ch: 44, coy: 41, hp: 3, embers: 2, kb: 1 });
    this.facing = opts.facing ?? (Math.random() < 0.5 ? -1 : 1);
    this.ph = Math.random() * 6; this.cool = 0; this.eye = 1; this.lost = 0;
    this.state = this.display ? 'idle' : 'patrol';
  }
  think(dt, scene) {
    const b = this.body, P = this.playerInfo();
    const sees = P && P.adx < 120 && P.ady < 44 && (Math.sign(P.dx) === this.facing || P.adx < 36) && this.los(this.cx, b.y + 6, P.x, P.y);
    this.cool -= dt;
    let vx = 0;
    switch (this.state) {
      case 'patrol': case 'idle':
        vx = this.facing * SPEED;
        if (this.wallAhead(this.facing) || this.ledgeAhead(this.facing, 3)) { this.setState('turn'); vx = 0; }
        if (sees) { this.facing = P.side; this.setState('notice'); this.sfx('husk_notice', 'step'); }
        break;
      case 'turn':
        if (this.st > 0.35) { this.facing *= -1; this.setState('patrol'); }
        break;
      case 'notice':
        if (this.st > 0.3) this.setState('chase');
        break;
      case 'chase': {
        if (!P) { this.setState('patrol'); break; }
        if (P.adx > 6) this.facing = P.side;
        const blocked = this.wallAhead(this.facing) || this.ledgeAhead(this.facing, 3);
        vx = blocked ? 0 : this.facing * CHASE;
        if (P.adx < 64 && P.ady < 30 && this.cool <= 0) { this.setState('crouch'); this.sfx('husk_telegraph', 'jump'); }
        this.lost = sees || P.adx < 140 ? 0 : this.lost + dt;
        if (this.lost > 1.2 || P.adx > 200) this.setState('patrol');
        break;
      }
      case 'crouch': // telegraph >= 0.4 s: deep crouch, arms pulled back, eye flares
        if (P && this.st < 0.15) this.facing = P.side;
        if (this.st > 0.42) { this.setState('lunge'); b.vx = this.facing * LUNGE; b.vy = -60; this.sfx('husk_lunge', 'dash'); }
        vx = 0;
        break;
      case 'lunge':
        vx = this.facing * LUNGE * (1 - sstep(0.18, 0.34, this.st));
        if (this.wallAhead(this.facing) || (b.onGround && this.ledgeAhead(this.facing, 1))) vx = 0;
        if (this.st > 0.36) { this.setState('recover'); }
        if (this.st % 0.06 < dt) this.particles && this.particles.emit('dust', this.cx - this.facing * 4, this.feetY - 1, 1);
        break;
      case 'recover': // long hold, punish window
        vx = 0;
        if (this.st > 0.8) { this.cool = 0.7; this.setState('chase'); }
        break;
    }
    if (this.state === 'lunge' && this.kbT <= 0) b.vx = vx;
    this.walkPhysics(dt, scene, this.state === 'lunge' ? null : vx, 500);
    if (Math.abs(b.vx) > 2 && b.onGround) {
      const before = this.ph; this.ph += dt * Math.abs(b.vx) * 0.17;
      if (Math.floor(before / PI) !== Math.floor(this.ph / PI)) this.sfx('husk_step', 'step');
    }
    const target = this.state === 'crouch' ? 2.6 : this.state === 'lunge' ? 2 : this.state === 'notice' ? 1.4 : 1;
    this.eye += (target - this.eye) * Math.min(1, dt * 14);
  }
  displayUpdate(dt) { this.ph += dt * 3.5; }
  onHit() { if (this.state === 'patrol' || this.state === 'turn') { this.setState('notice'); } }
  extraAttackBoxes() {
    if (this.state !== 'lunge' && !(this.state === 'recover' && this.st < 0.15)) return [];
    const b = this.body, f = this.facing;
    return [{ x: f > 0 ? b.x + b.w - 2 : b.x - 14, y: b.y + 8, w: 16, h: 12, damage: 1, kind: 'claw' }];
  }
  pose() {
    const s = this.state, st = this.q(this.st), moving = s === 'patrol' || s === 'chase' || this.display;
    const ph = Math.floor(this.ph / (PI / 3)) * (PI / 3); // 6-step walk cycle
    let crouch = 0, lunge = 0, arms = 0;
    if (s === 'crouch') crouch = sstep(0, 0.2, st);
    if (s === 'lunge') { lunge = 1; crouch = 0.5; }
    if (s === 'recover') { lunge = 1 - sstep(0.45, 0.8, st); crouch = 0.5 * (1 - sstep(0.4, 0.8, st)); }
    if (s === 'notice') arms = -0.5;
    return { ph, moving, crouch, lunge, arms, look: s === 'notice' ? -2 : 0 };
  }
  paint(P) {
    const { ph, moving, crouch, lunge, look } = this.pose();
    const bob = moving ? (Math.abs(Math.sin(ph)) > 0.6 ? 0 : 1) : 0;
    const hx = -1 - lunge * 1, hy = -10 + crouch * 4 + bob - lunge * 1;
    const lean = 1 + crouch * 2 + lunge * 4;
    // legs
    const step = moving ? 1 : 0;
    const legs = [[Math.sin(ph) * 3.5 * step, Math.max(0, Math.cos(ph)) * 2 * step], [-Math.sin(ph) * 3.5 * step, Math.max(0, -Math.cos(ph)) * 2 * step]];
    if (crouch > 0 || lunge > 0) { legs[0] = [4 + lunge * 2, 0]; legs[1] = [-4 - lunge * 3, lunge * 1]; }
    const legPart = (k, back) => {
      const [fx, lift] = legs[k];
      const [kx, ky, ex, ey] = ik2(hx + (back ? -1 : 1), hy, fx, -1.5 - lift, 5.8, 5.8, -1);
      const rp = back ? PAL.rustDark : PAL.rust;
      P.capsule(hx + (back ? -1 : 1), hy, kx, ky, 2.2, 1.9, rp, TEX(PAL.ironDark, 0.4, 0.4, k + 2));
      P.disc(kx, ky, 1.6, 1.6, rp, { bias: 0.08 });
      P.capsule(kx, ky, ex, ey, 1.6, 2.0, rp, TEX(PAL.ironDark, 0.4, 0.4, k + 5));
      P.poly([[ex - 2.5, ey - 0.5], [ex + 2.8, ey - 0.5], [ex + 3.6, ey + 1.5], [ex - 2.5, ey + 1.5]], rp, { n: [0, -0.3] }); // foot
    };
    const C = [hx + 2 + lean * 0.6, hy - 6 - crouch * 0.5];
    const S = [C[0] - 0.5, C[1] - 2.5];
    const H = [C[0] + 3.5 + lean * 0.7, C[1] - 6.5 + crouch * 2 + look * 0.3];
    // arm targets
    let hand;
    if (lunge > 0.5) hand = [S[0] + 13, S[1] + 2];
    else if (crouch > 0) hand = [S[0] - 5 * crouch, S[1] + 10];
    else hand = [S[0] + 2 + (moving ? Math.sin(ph + PI) * 3 : 0), S[1] + 12.5];
    let hand2 = lunge > 0.5 ? [hand[0] - 1, hand[1] + 1.5] : crouch > 0 ? [hand[0] - 2, hand[1]] : [S[0] + 1 + (moving ? Math.sin(ph) * 3 : 0), S[1] + 12];
    const arm = (h, back) => {
      const sx = S[0] + (back ? -1.5 : 0), sy = S[1] + (back ? -0.5 : 0);
      const [ex, ey, wx, wy] = ik2(sx, sy, h[0], h[1], 6.6, 6.8, lunge > 0.5 ? -1 : 1);
      const rp = back ? PAL.rustDark : PAL.rust;
      P.capsule(sx, sy, ex, ey, 1.9, 1.7, rp, TEX(PAL.ironDark, 0.45, 0.4, back ? 11 : 12));
      P.disc(ex, ey, 1.5, 1.5, rp, { bias: 0.1 });
      P.capsule(ex, ey, wx, wy, 1.9, 2.4, rp, TEX(PAL.ironDark, 0.4, 0.4, back ? 13 : 14));
      // claws: three talons
      const ang = Math.atan2(wy - ey, wx - ex), dark = back ? PAL.rustDark[3] : PAL.rust[4], tip = back ? PAL.rustDark[4] : PAL.rust[5];
      for (let k = -1; k <= 1; k++) {
        const a = ang + k * 0.5 + 0.25, l = 3.6;
        P.line(wx, wy, wx + Math.cos(a) * l, wy + Math.sin(a) * l, (t) => t > 0.6 ? tip : dark);
      }
    };
    // back limbs
    legPart(1, true); arm(hand2, true);
    // waist (ribbed accordion)
    P.capsule(hx, hy, C[0] - 0.5, C[1] + 2, 2.2, 2.4, PAL.ironDark);
    for (let k = 0; k < 3; k++) { const t = k / 3; P.line(lerp(hx, C[0], t) - 2, lerp(hy, C[1] + 2, t) - 0.5, lerp(hx, C[0], t) + 2, lerp(hy, C[1] + 2, t) - 0.5, PAL.iron[1]); }
    legPart(0, false);
    // tattered tabard / skirt
    P.poly([[C[0] - 4.5, C[1] + 2], [C[0] + 4, C[1] + 2], [C[0] + 3.5, hy + 3], [C[0] + 2, hy + 1.5], [C[0] + 1, hy + 4], [C[0] - 1, hy + 2], [C[0] - 2.5, hy + 4.5], [C[0] - 4, hy + 2]], PAL.rust, TEX(PAL.ironDark, 0.5, 0.45, 21));
    // chest plate
    P.poly([[C[0] - 4.5, C[1] - 3], [C[0] + 2, C[1] - 4.5], [C[0] + 4.5, C[1] - 2], [C[0] + 4.5, C[1] + 2], [C[0] + 2, C[1] + 3.5], [C[0] - 4, C[1] + 3], [C[0] - 5, C[1]]], PAL.rust, TEX(PAL.ironDark, 0.45, 0.3, 4));
    // shoulder pauldron + front arm
    P.disc(S[0] + 0.5, S[1] + 0.5, 3.2, 2.8, PAL.rust, { tex: [PAL.ironDark, 0.4, 0.4, 31], bias: 0.1 });
    arm(hand, false);
    // neck rings
    for (let k = 0; k < 3; k++) P.line(C[0] + 1 + k * 0.9, C[1] - 4 - k * 0.9, C[0] + 3 + k * 0.9, C[1] - 4.5 - k * 0.9, PAL.ironDark[1 + (k & 1)]);
    // head: bell helmet
    const [X, Y] = H;
    P.capsule(X - 0.3, Y - 7.5, X - 0.3, Y - 9.5, 1.1, 0.7, PAL.rust, {});
    P.poly([[X - 1.5, Y - 8], [X + 1.5, Y - 8], [X + 3.2, Y - 7], [X + 4.3, Y - 4.5], [X + 4.8, Y - 1], [X + 5.6, Y + 2.2], [X + 6.6, Y + 4.2], [X - 6.6, Y + 4.2], [X - 5.6, Y + 2.2], [X - 4.8, Y - 1], [X - 4.3, Y - 4.5], [X - 3.2, Y - 7]], PAL.rust, TEX(PAL.iron, 0.45, 0.34, 9, false));
    P.line(X - 5.5, Y + 3.6, X + 5.5, Y + 3.6, PAL.rust[1]); // rim shadow
    // porthole cage (protrudes at the front)
    P.disc(X + 4.6, Y + 0.6, 3.1, 4.0, PAL.brass, { bias: 0.05, k: 0.6 });
    P.disc(X + 4.9, Y + 0.6, 2.1, 3.0, null, { flat: [8, 20, 24], e: [4, 26, 30] });
    const k = this.eye, ek = Math.min(2.2, 0.9 + k * 0.5);
    P.glow(X + 5.0, Y + 1.0, k > 2 ? 1.3 : 0.7, EMI.cyan, EMI.cyanCore, { k: ek });
    P.line(X + 4.0, Y - 2.2, X + 4.0, Y + 3.2, [58, 40, 26]);
    P.line(X + 6.0, Y - 2.0, X + 6.0, Y + 3.0, [58, 40, 26]);
    P.line(X + 3.0, Y - 0.6, X + 6.8, Y - 0.6, [58, 40, 26]);
  }
  drawLights(r) {
    const { crouch, lunge, look } = this.pose();
    const hx = -1 - lunge, hy = -10 + crouch * 4 - lunge;
    const lean = 1 + crouch * 2 + lunge * 4;
    const C = [hx + 2 + lean * 0.6, hy - 6 - crouch * 0.5];
    const H = [C[0] + 3.5 + lean * 0.7, C[1] - 6.5 + crouch * 2 + look * 0.3];
    const k = this.eye;
    this.light(r, H[0] + 6, H[1] + 0.6, [0.5, 0.95, 1], 34 + (k - 1) * 30, 0.7 + (k - 1) * 0.9, { halo: 0.5 + (k - 1) * 0.4, z: 14 });
  }
}
