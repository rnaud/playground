// game/enemies/brute.js — Bellows Brute: squat riveted furnace golem (~56 px, 2.3x Wren). Chest grille and
// head grille glow furnace orange (real lights), folded bellows on its back, chimney smoking, ham fists.
// Super-armour (barely flinches). Slam: fists raised 0.6 s (grille flares, hiss) -> slam -> steam-vent
// shockwaves run along the floor both ways (jump them) -> 1.2 s slumped recovery (punish window).
// Vent: bellows inflate 0.55 s -> scalding steam burst around it. Ref: references/locked/enemy-bellowsbrute.png.

import { Enemy, PAL, EMI, ik2, PI, sstep, lerp, clamp, safeLight } from './base.js';
import { T } from '../../engine/physics.js';

export class BellowsBrute extends Enemy {
  constructor(gl, x, y, game, opts = {}) {
    super(gl, x, y, game, opts, { w: 28, h: 46, cw: 90, ch: 78, coy: 74, hp: 6, embers: 5, kb: 0.12 });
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
      w.life -= dt; w.x += w.vx * dt;
      const fx = w.x + (w.vx > 0 ? 6 : -6);
      if (this.solidAt(fx, w.y + 4) || !this.groundAt(fx, w.y + 12)) w.life = 0;
      if (this.particles && Math.random() < 0.7) this.particles.emit('steam', w.x, w.y + 8, 1, { vx: [-8, 8], vy: [-40, -20], size: [2, 4], life: [0.3, 0.6], pass: 'front' });
    }
    this.waves = this.waves.filter((w) => w.life > 0);
    const gt = this.state === 'raise' ? 2.4 : this.state === 'inhale' ? 1.9 : this.state === 'recover' ? 0.45 : 1;
    this.grill += (gt - this.grill) * Math.min(1, dt * 8);
    this.smokeT -= dt;
    if (this.smokeT <= 0 && this.particles) { this.smokeT = 0.18; const [x, y] = this.w(-5, -64); this.particles.emit('steam', x, y, 1, { color: ['#2a2a2e', '#3a3a40'], vy: [-24, -14], life: [1, 1.8], size: [2, 3], pass: 'world', dither: true }); }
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
    let fist = [17, -12], fist2 = [-15, -13], lean = 0, crouch = 0, bell = 0;
    const walking = s === 'walk' || s === 'idle' || this.display;
    const ph = Math.floor(this.ph / (PI / 3)) * (PI / 3);
    if (walking) { fist = [17 + Math.sin(ph + PI) * 2, -12]; fist2 = [-15 + Math.sin(ph) * 2, -13]; }
    if (s === 'raise') { const f = sstep(0, 0.25, st); fist = [lerp(17, 6, f), lerp(-12, -66, f) + Math.round(Math.sin(this.t * 40)) * (st > 0.3 ? 1 : 0)]; fist2 = [lerp(-15, -2, f), lerp(-13, -68, f)]; lean = -2 * f; }
    if (s === 'slam' || (s === 'recover' && st < 0.9)) { fist = [25, -5]; fist2 = [19, -4]; lean = 4; crouch = 4; }
    if (s === 'recover' && st >= 0.9) { const f = sstep(0.9, 1.2, st); fist = [lerp(25, 17, f), lerp(-5, -12, f)]; fist2 = [lerp(19, -15, f), lerp(-4, -13, f)]; lean = 4 * (1 - f); crouch = 4 * (1 - f); }
    if (s === 'inhale') { bell = sstep(0, 0.4, st); lean = -1; }
    if (s === 'vent') { bell = 1 - sstep(0, 0.2, st); crouch = 2; }
    return { ph, walking, fist, fist2, lean, crouch, bell };
  }
  paint(P) {
    const { ph, walking, fist, fist2, lean, crouch, bell } = this.pose();
    const iron = PAL.iron, tex = (s, a = 0.22) => ({ tex: [PAL.rustDark, a, 0.3, s], edge: true });
    const bob = walking ? (Math.abs(Math.sin(ph)) > 0.5 ? 0 : 1) : 0;
    const oy = crouch + bob, ox = lean;
    // legs
    const step = walking ? 3 : 0;
    const feet = [[7 + Math.sin(ph) * step, Math.max(0, Math.cos(ph)) * 2 * (walking ? 1 : 0)], [-7 - Math.sin(ph) * step, Math.max(0, -Math.cos(ph)) * 2 * (walking ? 1 : 0)]];
    const leg = (k, back) => {
      const hx = (back ? -7 : 7) + ox * 0.3, hy = -20 + oy, [fx, lift] = feet[k];
      const [kx, ky, ex, ey] = ik2(hx, hy, fx, -4 - lift, 9, 9, -1);
      const rp = back ? PAL.ironDark : iron;
      P.capsule(hx, hy, kx, ky, 5, 4.4, rp, tex(k + 1));
      P.disc(kx + 1, ky, 3.6, 3.6, rp, { bias: 0.1 });
      P.capsule(kx, ky, ex, ey, 4.4, 4.8, rp, tex(k + 3));
      P.poly([[ex - 6, ey - 2], [ex + 6, ey - 2], [ex + 8, ey + 2], [ex + 8, ey + 4], [ex - 6, ey + 4]], rp, { n: [0, -0.4], tex: [PAL.rustDark, 0.25, 0.3, k] });
    };
    const arm = (h, back) => {
      const sx = (back ? -12 : 11) + ox, sy = -42 + oy;
      const [ex, ey, wx, wy] = ik2(sx, sy, h[0], h[1] + (back ? 0 : 0), 13, 13, h[1] < sy - 4 ? -1 : 1);
      const rp = back ? PAL.ironDark : iron;
      P.capsule(sx, sy, ex, ey, 4.6, 4.2, rp, tex(back ? 11 : 12));
      P.disc(ex, ey, 3.6, 3.6, rp, { bias: 0.1 });
      P.capsule(ex, ey, wx, wy, 4.4, 5.4, rp, tex(back ? 13 : 14));
      // ham fist with knuckle plates
      P.disc(wx, wy, 6.2, 5.6, rp, { tex: [PAL.rustDark, 0.25, 0.3, back ? 5 : 6], bias: 0.05 });
      for (let k = -1; k <= 1; k++) P.px(wx + 3, wy + k * 2.2, rp[1]);
    };
    // bellows on the back (accordion) + pipes
    const bw = 8 + bell * 5;
    for (let k = 0; k < 5; k++) {
      const y0 = -48 + oy + k * 4.5, w = bw * (k % 2 ? 0.8 : 1);
      P.poly([[-13 + ox, y0], [-13 - w + ox, y0 + 1], [-13 - w + ox, y0 + 4], [-13 + ox, y0 + 5]], PAL.rustDark, { n: [-0.4, k % 2 ? 0.5 : -0.5] });
    }
    P.capsule(-10 + ox, -50 + oy, -12 + ox, -64 + oy, 2.2, 2, PAL.ironDark, { edge: true });
    P.capsule(-4 + ox, -54 + oy, -5 + ox, -66 + oy, 2.5, 2.3, iron, { edge: true });
    P.capsule(-5 + ox, -66 + oy, -5 + ox, -67 + oy, 3.2, 3.2, iron, {});
    leg(1, true); arm(fist2, true);
    // torso: big riveted furnace body
    P.poly([[-14 + ox, -50 + oy], [9 + ox, -52 + oy], [16 + ox, -44 + oy], [18 + ox, -30 + oy], [13 + ox, -19 + oy], [-12 + ox, -18 + oy], [-17 + ox, -28 + oy], [-17 + ox, -42 + oy]], iron, { tex: [PAL.rustDark, 0.3, 0.28, 21], pillow: 0.8 });
    P.line(-15 + ox, -22 + oy, 15 + ox, -22 + oy, PAL.ironDark[1]); P.line(-15 + ox, -21 + oy, 15 + ox, -21 + oy, iron[4]); // belt
    for (let k = -12; k <= 12; k += 6) P.px(k + ox, -47 + oy, iron[5]);
    // chest furnace grille
    const g = this.grill, gx = 3 + ox, gy = -36 + oy;
    P.disc(gx + 6, gy + 5, 8.5, 6.8, PAL.ironDark, { bias: -0.05 });
    for (let i = 0; i < 6; i++) for (let j = 0; j < 9; j++) {
      const hot = 0.6 + 0.4 * Math.sin(this.t * 7 + i * 1.3 + j);
      const e = EMI.orange.map((v, c) => Math.min(255, (c === 0 ? 255 : v) * g * (0.6 + 0.4 * hot)));
      P.px(gx + 1 + i * 2, gy + 1 + j, j > 6 ? EMI.orangeCore : EMI.orange, { e });
    }
    leg(0, false);
    // head block with grille eyes
    P.poly([[-6 + ox, -60 + oy], [7 + ox, -61 + oy], [10 + ox, -56 + oy], [10 + ox, -49 + oy], [-6 + ox, -49 + oy]], iron, { tex: [PAL.rustDark, 0.25, 0.3, 31] });
    for (let i = 0; i < 4; i++) P.line(2.5 + i * 2 + ox, -57 + oy, 2.5 + i * 2 + ox, -53 + oy, EMI.orange, { e: EMI.orange.map((v) => Math.min(255, v * g)) });
    // front pauldron + arm
    P.disc(11 + ox, -43 + oy, 7.5, 6.5, iron, { tex: [PAL.rustDark, 0.25, 0.3, 41], bias: 0.08 });
    P.px(9 + ox, -46 + oy, iron[5]); P.px(13 + ox, -45 + oy, iron[5]);
    arm(fist, false);
  }
  drawLights(r) {
    const { lean, crouch } = this.pose(), g = this.grill;
    this.light(r, 10 + lean, -32 + crouch, [1, 0.5, 0.22], 46 + (g - 1) * 24, 0.9 * g, { halo: 0.6, z: 18, shadow: true });
    this.light(r, 7 + lean, -55 + crouch, [1, 0.55, 0.25], 18, 0.5 * g, { halo: 0.5, z: 10 });
    for (const w of this.waves) safeLight(r, { x: w.x, y: w.y + 6, color: [0.8, 0.95, 0.9], radius: 20, intensity: 0.35, z: 8, halo: 0.4 });
  }
  drawExtra(r) {
    for (const w of this.waves) { // dithered steam crescent
      const a = clamp(w.life / 0.75);
      for (let i = 0; i < 4; i++) r.rect(Math.round(w.x - 5 + i * 3 * Math.sign(w.vx)), Math.round(w.y + 12 - (4 - i) * 3), 3, (4 - i) * 3, [0.85, 0.96, 0.92, 0.5 + 0.5 * a], { pass: 'front', z: 60, emissive: 0.3 });
    }
  }
}
