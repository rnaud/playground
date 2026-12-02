// game/enemies/brute.js — Bellows Brute: squat blocky furnace golem (~54 px incl. chimney, ~2.5x Wren's mass). Chest grille and
// head grille glow furnace orange (real lights), folded bellows on its back, chimney smoking, ham fists.
// Super-armour (barely flinches). Slam: fists raised 0.6 s (grille flares, hiss) -> slam -> steam-vent
// shockwaves run along the floor both ways (jump them) -> 1.2 s slumped recovery (punish window).
// Vent: bellows inflate 0.55 s -> scalding steam burst around it. Ref: references/locked/enemy-bellowsbrute.png.

import { Enemy, PAL, EMI, ik2, PI, sstep, lerp, clamp, safeLight, ramp, hex, drawCrescent } from './base.js';
const BAND_HI = hex('#3a4450'), BAND_SEAM = hex('#141a20'), RIVET = hex('#5a6470');
import { T } from '../../engine/physics.js';

export class BellowsBrute extends Enemy {
  constructor(gl, x, y, game, opts = {}) {
    super(gl, x, y, game, opts, { w: 28, h: 44, cw: 80, ch: 76, coy: 72, hp: 6, embers: 5, kb: 0.12 });
    this.ph = 0; this.cool = 1; this.grill = 1; this.waves = []; this.state = 'walk'; this.smokeT = 0;
  }
  think(dt, scene) {
    const b = this.body, P = this.playerInfo();
    const sees = P && P.adx < 150 && P.ady < 60 && this.los(this.cx, b.y + 8, P.x, P.y);
    this.cool -= dt; let vx = 0;
    switch (this.state) {
      case 'walk': case 'idle':
        if (sees) this.facing = P.side;
        vx = this.facing * (sees ? 20 : 12);
        if (this.wallAhead(this.facing, 3) || this.ledgeAhead(this.facing, 3)) { if (sees) vx = 0; else { this.facing *= -1; vx = 0; } }
        if (sees && this.cool <= 0) {
          if (P.adx < 52) { this.setState('raise'); this.sfx('brute_raise', 'door'); }
          else if (P.adx < 96 && Math.random() < 0.5) { this.setState('inhale'); this.sfx('brute_inhale', 'dash'); }
          else this.cool = 0.4;
        }
        break;
      case 'raise': if (this.st > 0.62) { this.setState('slam'); } break;
      case 'slam':
        if (this.st > 0.1 && !this.slammed) {
          this.slammed = true; this.impact(scene);
        }
        if (this.st > 0.16) { this.slammed = false; this.setState('recover'); }
        break;
      case 'recover': if (this.st > 1.2) { this.cool = 0.9; this.setState('walk'); } break;
      case 'inhale': if (this.st > 0.55) { this.setState('vent'); this.sfx('brute_vent', 'door'); } break;
      case 'vent':
        if (this.particles && this.st < 0.4) for (let i = 0; i < 3; i++) { const a = Math.random() * PI - PI; this.particles.emit('steam', this.cx + Math.cos(a) * 18, this.cy + Math.sin(a) * 12, 1, { vx: [Math.cos(a) * 60, Math.cos(a) * 90], vy: [Math.sin(a) * 50, Math.sin(a) * 30], life: [0.5, 0.9], pass: 'front' }); }
        if (this.st > 0.6) this.setState('recover2');
        break;
      case 'recover2': if (this.st > 0.7) { this.cool = 1; this.setState('walk'); } break;
    }
    this.walkPhysics(dt, scene, vx, 300);
    if (Math.abs(b.vx) > 2 && b.onGround) { const p0 = this.ph; this.ph += dt * Math.abs(b.vx) * 0.12; if (Math.floor(p0 / PI) !== Math.floor(this.ph / PI)) { this.sfx('brute_step', 'land'); this.game.shake && this.game.shake(0.05); } }
    // shockwaves
    for (const w of this.waves) {
      w.life -= dt; w.x += w.vx * dt; w.t = (w.t || 0) + dt;
      const fx = w.x + (w.vx > 0 ? 6 : -6);
      if (this.solidAt(fx, w.y + 4) || !this.groundAt(fx, w.y + 12)) w.life = 0;
      if (this.particles && Math.random() < 0.25) this.particles.emit('steam', w.x, w.y + 8, 1, { vx: [-8, 8], vy: [-30, -15], size: [1, 2], life: [0.3, 0.5], pass: 'front' });
    }
    this.waves = this.waves.filter((w) => w.life > 0);
    const gt = this.state === 'raise' ? 2.4 : this.state === 'inhale' ? 1.9 : this.state === 'recover' ? 0.45 : 1;
    this.grill += (gt - this.grill) * Math.min(1, dt * 8);
    this.smokeT -= dt;
    if (this.smokeT <= 0 && this.particles) { this.smokeT = 0.18; const [x, y] = this.w(4, -55); this.particles.emit('steam', x, y, 1, { color: ['#2a2a2e', '#3a3a40'], vy: [-24, -14], life: [1, 1.8], size: [2, 3], pass: 'world', dither: true }); }
  }
  impact(scene) {
    const fx = this.cx + this.facing * 24, fy = this.feetY;
    this.waves.push({ x: fx, y: fy - 12, vx: 140, life: 0.75 }, { x: fx, y: fy - 12, vx: -140, life: 0.75 });
    this.game.shake && this.game.shake(0.45);
    this.sfx('brute_slam', 'land');
    const P = this.particles; if (P) { P.emit('dust', fx, fy - 2, 14, { spread: 10, vx: [-60, 60], vy: [-50, -10] }); P.emit('spark', fx, fy - 2, 8, { color: ['#ffb060', '#ff7030'] }); P.emit('steam', fx, fy - 4, 10, { spread: 10, pass: 'front', vy: [-50, -20] }); }
  }
  displayUpdate(dt) { this.ph += dt * 2.2; }
  extraAttackBoxes() {
    const b = this.body, f = this.facing, out = [];
    if (this.state === 'slam' || (this.state === 'recover' && this.st < 0.08)) out.push({ x: f > 0 ? b.x + b.w - 4 : b.x - 30, y: b.y + b.h - 22, w: 34, h: 22, damage: 1, kind: 'slam' });
    if (this.state === 'vent' && this.st < 0.45) out.push({ x: b.x - 18, y: b.y - 6, w: b.w + 36, h: b.h + 4, damage: 1, kind: 'steam' });
    for (const w of this.waves) out.push({ x: w.x - 6, y: w.y, w: 12, h: 12, damage: 1, kind: 'shockwave' });
    return out;
  }
  pose() {
    const s = this.state, st = this.q(this.st);
    let fist = [19, -8], fist2 = [-12, -10], lean = 0, crouch = 0, bell = 0;
    const walking = s === 'walk' || s === 'idle' || this.display;
    const ph = Math.floor(this.ph / (PI / 3)) * (PI / 3);
    if (walking) { fist = [19 + Math.sin(ph + PI) * 2, -8]; fist2 = [-12 + Math.sin(ph) * 2, -10]; }
    // raise: fists above the head (6 frames @ 12 fps), slight tremble near the end
    if (s === 'raise') { const f = sstep(0, 0.2, st), tr = st > 0.35 ? Math.round(Math.sin(this.t * 40)) : 0; fist = [lerp(19, 8, f), lerp(-8, -56, f) + tr]; fist2 = [lerp(-11, -6, f), lerp(-10, -57, f)]; lean = -2 * f; }
    if (s === 'slam' || (s === 'recover' && st < 0.9)) { fist = [22, -5]; fist2 = [16, -4]; lean = 4; crouch = 5; }
    if (s === 'recover' && st >= 0.9) { const f = sstep(0.9, 1.2, st); fist = [lerp(22, 19, f), lerp(-5, -8, f)]; fist2 = [lerp(16, -11, f), lerp(-4, -10, f)]; lean = 4 * (1 - f); crouch = 5 * (1 - f); }
    if (s === 'inhale') { bell = sstep(0, 0.4, st); lean = -1; }
    if (s === 'vent') { bell = 1 - sstep(0, 0.2, st); crouch = 2; }
    return { ph, walking, fist, fist2, lean, crouch, bell };
  }
  paint(P) {
    const { ph, walking, fist, fist2, lean, crouch, bell } = this.pose();
    const bob = walking ? (Math.abs(Math.sin(ph)) > 0.5 ? 0 : 1) : 0;
    const oy = crouch + bob, ox = lean, I = IRON, D = IROND, sep = { sep: true };
    const rustEdge = (x0, y0, x1, y1) => P.line(x0, y0, x1, y1, RUST); // rust only on plate edges / rivet rows
    // bellows on the back: 4 accordion pleats (2 px light row over 1 px dark crease), zig-zag outer edge;
    // each pleat opens 1 px with the vent cycle (bell 0..1)
    const gap = Math.round(bell), pw = 5 + Math.round(bell * 2);
    let py = -40 + oy;
    for (let k = 0; k < 4; k++) {
      const w = pw - (k % 2), x1 = -12 + ox;
      P.rect(x1 - w, py, w, 2, I.slice(1, 4), { n: [-0.4, -0.5] });
      P.line(x1 - w, py, x1 - 1, py, RIVET);                     // lit fold edge
      P.rect(x1 - w + 1, py + 2, w - 1, 1 + gap, null, { flat: [16, 14, 14], n: [0, 0] }); // dark crease
      P.px(x1 - w - 1, py + 1, SEP2); if (k === 1 || k === 3) P.px(x1 - w, py + 1, RUST);
      py += 3 + gap;
    }
    P.rect(-13 + ox, -41 + oy, 2, py - (-41 + oy) + 1, D, { n: [-0.3, 0] });      // bellows frame against the torso
    // legs: thick blocks, knee joint, flat boots
    const step = walking ? 3 : 0;
    const feet = [[6 + Math.sin(ph) * step, Math.max(0, Math.cos(ph)) * 2 * (walking ? 1 : 0)], [-6 - Math.sin(ph) * step, Math.max(0, -Math.cos(ph)) * 2 * (walking ? 1 : 0)]];
    const leg = (k, back) => {
      const hx = (back ? -6 : 6) + ox * 0.3, hy = -16 + oy, [fx, lift] = feet[k], rp = back ? D : I;
      const [kx, ky, ex, ey] = ik2(hx, hy, fx, -4 - lift, 7, 7, -1);
      P.capsule(hx, hy, kx, ky, 4, 3.6, rp, back ? {} : sep);
      P.capsule(kx, ky, ex, ey, 3.6, 4, rp, back ? {} : sep);
      P.disc(kx + 1, ky, 2.6, 2.6, rp, { bias: 0.2 });
      P.rect(ex - 5, ey - 1.5, 11, 5.5, rp, { n: [0, -0.4], ...(back ? {} : sep) });
      rustEdge(ex - 5, ey + 3.5, ex + 5, ey + 3.5);
    };
    // arms: short upper arm, cylinder gauntlet, block fist ~9x8
    const arm = (h, back) => {
      const sx = (back ? -9 : 10) + ox, sy = -34 + oy, rp = back ? D : I, lit = back ? {} : { bias: 0.22 };
      const [ex, ey, wx, wy] = ik2(sx, sy, h[0], h[1], 10, 12, h[1] < sy - 4 ? -1 : 1);
      P.capsule(sx, sy, ex, ey, 3.2, 3, rp, back ? {} : sep);
      P.capsule(ex, ey, lerp(ex, wx, 0.85), lerp(ey, wy, 0.85), 4.6, 4.8, rp, back ? {} : { ...sep, ...lit });   // gauntlet
      rustEdge(ex - 3, ey + 1, ex + 3, ey + 1);
      P.rect(wx - 4.5, wy - 3.5, 9, 8, rp, { pillow: 0.8, ...(back ? {} : { ...sep, ...lit }) });             // fist
      for (let k = 0; k < 3; k++) P.line(wx - 3 + k * 3, wy - 3, wx - 3 + k * 3, wy - 1, rp[0]); // knuckles
      P.line(wx - 4, wy + 4, wx + 4, wy + 4, RUST);
    };
    leg(1, true); arm(fist2, true);
    // hips + belt
    P.rect(-11 + ox, -19 + oy, 22, 5, D, { n: [0, -0.2], bands: 3 });
    P.line(-11 + ox, -19 + oy, 11 + ox, -19 + oy, SEP2); P.px(-6 + ox, -17 + oy, RUST); P.px(0 + ox, -17 + oy, RUST); P.px(6 + ox, -17 + oy, RUST);
    leg(0, false);
    // torso: riveted furnace barrel with a mouth grille
    P.poly([[-11 + ox, -38 + oy], [9 + ox, -39 + oy], [13 + ox, -33 + oy], [14 + ox, -24 + oy], [11 + ox, -19 + oy], [-10 + ox, -19 + oy], [-13 + ox, -25 + oy], [-13 + ox, -33 + oy]], I, { pillow: 0.8, sep: true });
    // 2 riveted horizontal bands (highlight row over a seam row), rust only along band edges
    for (const by of [-35, -26]) {
      P.line(-12 + ox, by + oy, 13 + ox, by + oy, BAND_HI); P.line(-12 + ox, by + 1 + oy, 13 + ox, by + 1 + oy, BAND_SEAM);
      for (let k = -10; k <= 12; k += 4) P.px(k + ox, by + oy, RIVET);
      P.px(-11 + ox, by + 2 + oy, RUST); P.px(12 + ox, by + 2 + oy, RUST);
    }
    rustEdge(-10 + ox, -20 + oy, 10 + ox, -20 + oy);
    const g = this.grill, pulse = this.state === 'raise' ? (Math.floor(this.st * 12) % 2 ? 1.25 : 0.7) : 1;
    P.rect(1 + ox, -30 + oy, 11, 8, null, { flat: [14, 8, 6], n: [0, 0] });
    for (let i = 0; i < 5; i++) {
      const e = EMI.orange.map((v) => Math.min(255, v * 0.8 * g * pulse));
      P.line(2 + i * 2 + ox, -29 + oy, 2 + i * 2 + ox, -24 + oy, EMI.orange, { e });
      P.px(2 + i * 2 + ox, -23 + oy, EMI.orangeCore, { e: e.map((v) => v * 0.8) });
    }
    // head block with eye grille + chimney
    P.rect(0 + ox, -47 + oy, 11, 9, I, { pillow: 0.7, sep: true });
    P.rect(4 + ox, -45 + oy, 6, 4, null, { flat: [14, 8, 6], n: [0, 0] });
    for (let i = 0; i < 3; i++) P.line(5 + i * 2 + ox, -45 + oy, 5 + i * 2 + ox, -42 + oy, EMI.orange, { e: EMI.orange.map((v) => Math.min(255, v * 0.7 * g * pulse)) });
    P.rect(2 + ox, -53 + oy, 4, 6, D, { n: [-0.3, 0] }); P.rect(1 + ox, -54 + oy, 6, 2, I, { n: [0, -0.5] });
    // pauldron + front arm
    P.disc(9 + ox, -34 + oy, 6, 5, I, { bias: 0.15, sep: true });
    rustEdge(4 + ox, -30 + oy, 13 + ox, -30 + oy);
    arm(fist, false);
  }
  drawLights(r) {
    // grille light pushed in front of the body and capped so the form survives (telegraph = grille pulse)
    const { lean, crouch } = this.pose(), g = Math.min(1.4, this.grill);
    this.light(r, 18 + lean, -24 + crouch, [1, 0.5, 0.22], 30 + (g - 1) * 12, Math.min(0.4, 0.3 * g), { halo: 0.25, z: 14, shadow: true });
  }
  drawExtra(r) {
    for (const w of this.waves) drawCrescent(r, w.x + Math.sign(w.vx) * 6, w.y + 12, Math.sign(w.vx), 12, w.t || 0, clamp(w.life / 0.3));
  }
}
const IRON = ramp('#1c1512', '#33271f', '#4e3c2e', '#6e5644');
const IROND = ramp('#120d0b', '#231a15', '#36291f', '#4a382b');
const RUST = hex('#8a4a2a'), SEP2 = hex('#0e1216');
