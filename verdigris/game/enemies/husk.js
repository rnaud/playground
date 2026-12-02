// game/enemies/husk.js — Husk: hunched rusted lamp-automaton (bell head, caged porthole, one cyan eye,
// long claw arms). Patrol -> notice -> chase -> crouch + eye flare telegraph (0.4 s) -> lunge -> recover.
// ~31 px tall (1.3x Wren). Ref: references/locked/husk-side-base.png, references/anim/husk-walk/NOTES.md.

import { Enemy, PAL, EMI, ik2, PI, sstep, lerp, ramp, hex } from './base.js';

const SPEED = 22, CHASE = 38, LUNGE = 210;
const HUSK = ramp('#1c120c', '#3c281c', '#603f2a', '#8e5e3e');     // rusted iron, 4 shades
const HUSKD = ramp('#120c08', '#261a12', '#3e2a1c', '#5a3c28');    // far-side limbs
const PATINA = ramp('#1a2422', '#2c3c38', '#44584f', '#62786c');   // teal-grey patina clusters
const CLAW = ramp('#8a4a2a', '#c07a48'), CLAWD = ramp('#4a2814', '#6e3c20');
const ARMR = ramp('#3a1c10', '#5e301a', '#8a4a2a', '#a8643c', '#c07a48'), CLAWTIP = hex('#f0b080');
const BRASS4 = ramp('#2a1c10', '#4a3214', '#7a5424', '#a07034');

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
    if (s === 'crouch') crouch = sstep(0, 0.12, st);
    if (s === 'lunge') { lunge = 1; crouch = 0.5; }
    if (s === 'recover') { lunge = 1 - sstep(0.45, 0.8, st); crouch = 0.5 * (1 - sstep(0.4, 0.8, st)); }
    if (s === 'notice') arms = -0.5;
    return { ph, moving, crouch, lunge, arms, look: s === 'notice' ? -2 : 0 };
  }
  // key points of the rig (local, feet = 0, +x = facing). Shared by paint() and drawLights().
  rig() {
    const { ph, moving, crouch, lunge, look } = this.pose();
    const bob = moving ? (Math.abs(Math.sin(ph)) > 0.6 ? 0 : 1) : 0;
    const c = crouch, L = lunge;
    const hip = [-1 + L * 2, -9.5 + c * 3 + bob];
    const pitch = 2 + c * 3 + L * 4;                       // forward lean of the torso (px at shoulder height)
    const sh = [hip[0] + pitch, hip[1] - 7 + c * 2];        // shoulder
    const H = [sh[0] + 4 + L * 2, sh[1] - 7 + c * 3 + look * 0.3]; // helmet centre (rim at H[1]+5)
    return { ph, moving, c, L, bob, hip, sh, H };
  }
  paint(P) {
    const { ph, moving, c, L, hip, sh, H } = this.rig();
    const R = HUSK, D = HUSKD, pat = { tex: [PATINA, 0.34, 0.5, 5] };
    // legs (2-3 px, knee joint, flat clawed foot)
    const st = moving ? 1 : 0;
    let feet = [[Math.sin(ph) * 3.5 * st + 1, Math.max(0, Math.cos(ph)) * 2 * st], [-Math.sin(ph) * 3.5 * st - 1, Math.max(0, -Math.cos(ph)) * 2 * st]];
    if (c > 0 || L > 0) feet = [[4 + L * 3, 0], [-4 - L * 3, L]];
    const leg = (k, back) => {
      const rp = back ? D : R, [fx, lift] = feet[k];
      const [kx, ky, ax, ay] = ik2(hip[0] + (back ? -1 : 1), hip[1], fx, -2 - lift, 4.6, 4.6, -1);
      const sp = back ? {} : { sep: true };
      P.capsule(hip[0] + (back ? -1 : 1), hip[1], kx, ky, 1.6, 1.3, rp, { ...pat, ...sp });
      P.capsule(kx, ky, ax, ay, 1.3, 1.5, rp, sp);
      P.disc(kx + 0.4, ky, 1.4, 1.4, rp, { bias: 0.15 });
      P.poly([[ax - 2, ay - 1], [ax + 2.5, ay - 1], [ax + 4.5, ay + 2], [ax - 2.5, ay + 2]], rp, { n: [0, -0.5] });
      P.px(ax + 4, ay + 1.5, CLAW[1]);
    };
    // arms: upper 2 px, forearm 2-3 px down to knee height, 3 hooked claws in #8a4a2a
    const swing = moving ? Math.sin(ph) * 2.5 : 0;
    const handF = L > 0.5 ? [sh[0] + 11, sh[1] + 3] : c > 0 ? [sh[0] - 3, sh[1] + 9] : [sh[0] + 3 + swing, sh[1] + 11.5];
    const handB = L > 0.5 ? [sh[0] + 9, sh[1] + 5] : c > 0 ? [sh[0] - 5, sh[1] + 9] : [sh[0] + 1 - swing, sh[1] + 11.5];
    const arm = (h, back) => {
      const rp = back ? D : ARMR, sx = sh[0] - (back ? 2 : 0), sy = sh[1] + (back ? 0.5 : 0);   // front arm: lighter rust
      const [ex, ey, wx, wy] = ik2(sx, sy, h[0], h[1], 6, 6.5, L > 0.5 ? -1 : 1);
      const sp = back ? {} : { sep: true };
      P.capsule(sx, sy, ex, ey, 1.2, 1.1, rp, sp);
      P.capsule(ex, ey, wx, wy, 1.1, 1.2, rp, back ? { ...pat } : sp);   // 2 px forearm to knee height
      P.disc(ex, ey, 1.3, 1.3, rp, { bias: 0.15 });
      const ang = Math.atan2(wy - ey, wx - ex), cl = back ? CLAWD : CLAW;
      for (let k = -1; k <= 1; k++) {
        const a = ang + k * 0.42 + 0.15, a2 = a + 0.6;
        const mx = wx + Math.cos(a) * 2.6, my = wy + Math.sin(a) * 2.6;
        P.line(wx + Math.cos(a), wy + Math.sin(a), mx, my, cl[0]);
        P.line(mx, my, mx + Math.cos(a2) * 1.6, my + Math.sin(a2) * 1.6, cl[1]);
        if (!back) P.px(mx + Math.cos(a2) * 1.6, my + Math.sin(a2) * 1.6, CLAWTIP);
      }
    };
    leg(1, true); arm(handB, true);
    // pelvis + tattered skirt
    P.poly([[hip[0] - 4, hip[1] - 2], [hip[0] + 4, hip[1] - 2], [hip[0] + 4.5, hip[1] + 2], [hip[0] + 3, hip[1] + 1], [hip[0] + 2, hip[1] + 4], [hip[0] + 0.5, hip[1] + 1.5], [hip[0] - 1, hip[1] + 4.5], [hip[0] - 2.5, hip[1] + 1.5], [hip[0] - 4, hip[1] + 3.5]], D, { tex: [PATINA, 0.4, 0.6, 9], pillow: 0.5 });
    leg(0, false);
    // torso: chest plate pitched forward, belt
    const tl = [hip[0] - 4 + (sh[0] - hip[0]) * 0.9, sh[1] - 1], tr = [sh[0] + 4, sh[1] - 0.5];
    P.poly([tl, tr, [hip[0] + 5, hip[1] - 2.5], [hip[0] - 4, hip[1] - 2.5]], R, { ...pat, pillow: 0.7 });
    P.line(hip[0] - 4, hip[1] - 3, hip[0] + 4.5, hip[1] - 3, D[0]);
    P.line(hip[0] - 3.5, hip[1] - 2.2, hip[0] + 4, hip[1] - 2.2, R[2]);
    // ribbed neck (dark coils between torso and helmet)
    for (let k = 0; k < 3; k++) P.line(sh[0] + 0.5 + k * 1.1, sh[1] - 1.5 - k * 1.3, sh[0] + 3 + k * 1.1, sh[1] - 2 - k * 1.3, k & 1 ? D[1] : D[2]);
    // pauldron + front arm
    P.disc(sh[0] - 0.5, sh[1] + 0.5, 3.4, 2.8, R, { ...pat, bias: 0.1, sep: true });
    P.line(sh[0] - 3.5, sh[1] + 2.6, sh[0] + 2.5, sh[1] + 2.6, D[0]);
    arm(handF, false);
    // bell helmet: knob, dome flaring to a rim, big front porthole (ring + bars + 2x2 cyan core)
    const [X, Y] = H;
    P.rect(X - 1, Y - 11, 2, 2, R, { n: [0, -0.4] }); P.rect(X - 1.5, Y - 9, 3, 1, D, { n: [0, 0] });
    P.poly([[X - 2.5, Y - 8], [X + 2.5, Y - 8], [X + 4.5, Y - 5], [X + 5.5, Y - 1], [X + 7, Y + 4], [X + 7, Y + 5], [X - 6.5, Y + 5], [X - 6.5, Y + 4], [X - 5, Y - 1], [X - 4.2, Y - 5]], R, { ...pat, pillow: 0.8 });
    P.line(X - 6, Y + 5, X + 6.5, Y + 5, D[0]);
    const px = X + 4, py = Y + 0.5;
    P.disc(px, py, 3.2, 3.7, BRASS4, { bias: 0.1, sep: true });                 // porthole ring
    P.disc(px + 0.3, py, 2.2, 2.7, null, { flat: [10, 22, 24], e: [2, 10, 12] }); // dark glass
    const k = this.eye, ek = Math.min(1.6, 0.7 + k * 0.35);
    P.rect(px - 0.5, py - 1, 2, 2, null, { flat: EMI.cyan, e: EMI.cyan.map((v) => v * ek), h: 1 });
    if (k > 2) { P.px(px - 1.5, py - 0.5, EMI.cyan, { e: EMI.cyan.map((v) => v * 0.6) }); P.px(px + 1.5, py - 0.5, EMI.cyan, { e: EMI.cyan.map((v) => v * 0.6) }); }
    P.line(px + 0.5, py - 2.5, px + 0.5, py + 2.5, BRASS4[1], { e: [0, 0, 0] });
    P.line(px - 1.8, py - 1.6, px + 2.5, py - 1.6, BRASS4[1], { e: [0, 0, 0] });
  }
  drawLights(r) {
    const { H } = this.rig(), k = this.eye;
    // the eye lights the floor ahead, not the husk itself (small radius, low intensity, pushed forward)
    this.light(r, H[0] + 9, H[1] + 1, [0.5, 0.95, 1], 22 + (k - 1) * 14, 0.45 + (k - 1) * 0.3, { halo: 0.25 + (k - 1) * 0.15, z: 12 });
  }

}
