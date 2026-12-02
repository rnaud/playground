// game/enemies/drowned.js — Drowned: slumped figure in a brass diving helmet (teal porthole glow = real
// light), weed-draped coat, air tank + hose, trailing weed strands (verlet). Slow, turns slowly, grabs:
// arms rise + porthole flare + gurgle (0.5 s) -> lurching grab -> 1.0 s recovery. Ref: enemy-drowned.png.

import { Enemy, PAL, EMI, ik2, PI, sstep, lerp } from './base.js';
import { VerletChain } from '../../engine/anim.js';

export class Drowned extends Enemy {
  constructor(gl, x, y, game, opts = {}) {
    super(gl, x, y, game, opts, { w: 12, h: 24, cw: 48, ch: 42, coy: 38, hp: 5, embers: 3, kb: 0.5 });
    this.ph = Math.random() * 6; this.cool = 0.5; this.port = 1; this.state = 'walk';
    this.weeds = [[-4, -18, 5], [5, -14, 4], [-2, -8, 4]].map(([lx, ly, n], i) => ({ lx, ly, c: new VerletChain(n, 2, x + lx, y + ly, { damping: 0.9, iterations: 2, gravity: 160, seed: i * 3 }) }));
    this.alwaysRaster = true;
  }
  think(dt, scene) {
    const b = this.body, P = this.playerInfo();
    const sees = P && P.adx < 110 && P.ady < 40 && this.los(this.cx, b.y + 6, P.x, P.y);
    this.cool -= dt; let vx = 0;
    switch (this.state) {
      case 'walk': case 'idle':
        if (sees && P.side !== this.facing && P.adx > 8) { this.setState('turn'); break; }
        vx = this.facing * (sees ? 16 : 11);
        if (this.wallAhead(this.facing) || this.ledgeAhead(this.facing, 3)) { vx = 0; if (!sees) this.setState('turn'); }
        if (sees && P.adx < 26 && P.ady < 24 && this.cool <= 0) { this.setState('reach'); this.sfx('drowned_gurgle', 'door'); }
        break;
      case 'turn': if (this.st > 0.6) { this.facing *= -1; this.setState('walk'); } break;
      case 'reach': if (this.st > 0.5) { this.setState('grab'); this.sfx('drowned_grab', 'slash'); } break;
      case 'grab': vx = this.facing * 50; if (this.st > 0.3) this.setState('recover'); break;
      case 'recover': if (this.st > 1.0) { this.cool = 0.6; this.setState('walk'); } break;
    }
    this.walkPhysics(dt, scene, vx, 400);
    if (Math.abs(b.vx) > 2 && b.onGround) { const p0 = this.ph; this.ph += dt * Math.abs(b.vx) * 0.2; if (Math.floor(p0 / PI) !== Math.floor(this.ph / PI)) this.sfx('drowned_step', 'step'); }
    const pt = this.state === 'reach' ? 2.5 : this.state === 'grab' ? 2 : 1;
    this.port += (pt - this.port) * Math.min(1, dt * 10);
    this.updateWeeds(dt);
    if (this.particles && Math.random() < dt * 0.8) { const [x, y] = this.wb(5, -26); this.particles.emit('drip', x, y, 1); }
  }
  updateWeeds(dt) {
    for (const w of this.weeds) { const [x, y] = this.wb(w.lx, w.ly); w.c.pin(0, x, y); w.c.update(dt, [-this.body.vx * 30 - this.facing * 60, 0], this.t); }
  }
  displayUpdate(dt) { this.ph += dt * 2.5; this.updateWeeds(dt); }
  extraAttackBoxes() {
    if (this.state !== 'grab') return [];
    const b = this.body, f = this.facing;
    return [{ x: f > 0 ? b.x + b.w - 2 : b.x - 14, y: b.y + 4, w: 16, h: 14, damage: 1, kind: 'grab', grab: true }];
  }
  paint(P, pc, wx, wy) {
    if (new URLSearchParams(location.search).get('noweed')) this.weeds = [];
    const s = this.state, st = this.q(this.st), walking = s === 'walk' || this.display;
    const ph = Math.floor(this.ph / (PI / 3)) * (PI / 3);
    const raise = s === 'reach' ? sstep(0, 0.3, st) : 0, grab = s === 'grab' ? 1 : s === 'recover' ? 1 - sstep(0.6, 1, st) : 0;
    const bob = walking && Math.abs(Math.sin(ph)) < 0.5 ? 1 : 0;
    const lean = 1.5 + grab * 2, hy = -10 + bob;
    // weeds (behind)
    const ox = wx + this.cox, oy = wy + this.coy, fl = this.facing < 0 ? -1 : 1;
    for (const w of this.weeds) w.c.pts.forEach((p, i) => { if (i) P.line((w.c.pts[i - 1].x - ox) * fl, w.c.pts[i - 1].y - oy, (p.x - ox) * fl, p.y - oy, PAL.weed[1 + (i & 1)]); });
    // legs + boots
    const st2 = walking ? 2.5 : 0;
    for (const [k, back] of [[1, true], [0, false]]) {
      const fx = (k ? -1 : 1) * Math.sin(ph) * st2 + (k ? -1.5 : 1.5), lift = walking ? Math.max(0, (k ? -1 : 1) * Math.cos(ph)) * 1.5 : 0;
      const [kx, ky, ex, ey] = ik2(k ? -1.5 : 1.5, hy, fx, -2.5 - lift, 4.6, 4.6, -1);
      const rp = back ? PAL.coat.slice(0, 4) : PAL.coat;
      P.capsule(k ? -1.5 : 1.5, hy, kx, ky, 2.2, 2, rp, { edge: true }); P.capsule(kx, ky, ex, ey, 2, 2.1, rp, { edge: true });
      P.poly([[ex - 2.5, ey - 1], [ex + 3.5, ey - 1], [ex + 4, ey + 2], [ex - 2.5, ey + 2]], back ? PAL.brass.slice(0, 3) : PAL.brass.slice(0, 4), { n: [0, -0.4] });
    }
    // air tank + hose
    P.capsule(-6 + lean * 0.3, -21 + bob, -6.5, -12 + bob, 2.6, 2.6, PAL.brass.slice(0, 4), { edge: true });
    // back arm
    const sh = [2 + lean, -18 + bob];
    const hand2 = [lerp(8, 11, raise) + grab * 5, lerp(-10, -21, raise) + grab * 5 + bob];
    const arm = (h, back) => {
      const [ex, ey, hx2, hy2] = ik2(sh[0] - (back ? 2 : 0), sh[1], h[0], h[1], 6, 6, 1);
      const rp = back ? PAL.coat.slice(0, 4) : PAL.coat;
      P.capsule(sh[0] - (back ? 2 : 0), sh[1], ex, ey, 2.2, 2, rp, { edge: true, tex: [PAL.weed, 0.25, 0.5, back ? 3 : 4] });
      P.capsule(ex, ey, hx2, hy2, 2, 1.8, rp, { edge: true });
      P.disc(hx2 + 0.5, hy2, 1.8, 1.6, PAL.skin.slice(0, 4), {});
      P.px(hx2 + 2, hy2 + 1, PAL.skin[1]); P.px(hx2 + 2, hy2 - 0.5, PAL.skin[2]);
    };
    arm([hand2[0] - 1.5, hand2[1] + 0.5], true);
    // coat torso (weed draped, tattered hem)
    P.poly([[-6 + lean * 0.5, -21 + bob], [4 + lean, -21 + bob], [7 + lean * 0.6, -13 + bob], [6, -6 + bob], [4, -4 + bob], [3, -6 + bob], [1, -3.5 + bob], [-1, -6 + bob], [-3, -4 + bob], [-5, -6 + bob], [-7, -9 + bob], [-7, -15 + bob]], PAL.coat, { tex: [PAL.weed, 0.35, 0.45, 9], pillow: 0.6 });
    P.line(-6, -10 + bob, 6, -10 + bob, PAL.brass[1]); // belt
    P.px(2, -10 + bob, PAL.brass[3]);
    // collar + helmet
    const H = [3 + lean, -25 + bob - raise * 0.5];
    P.capsule(H[0] - 5, H[1] + 4.6, H[0] + 4, H[1] + 4.8, 1.6, 1.6, PAL.brass, {});
    P.disc(H[0], H[1], 5.8, 5.6, PAL.brass, { tex: [PAL.verd, 0.18, 0.5, 2], bias: -0.1, k: 0.55 });
    P.capsule(H[0] - 0.5, H[1] - 5.8, H[0] - 0.5, H[1] - 6.6, 1.0, 0.8, PAL.brass, { k: 0.55 }); // top valve
    P.capsule(H[0] - 5, H[1] - 1, -6.5, -21 + bob, 1, 1, PAL.ironDark, {});       // hose
    // portholes
    const k = this.port, ek = 0.9 + (k - 1) * 0.7;
    P.disc(H[0] - 2.2, H[1] - 0.5, 1.7, 1.7, PAL.brass, { bias: 0.2 });
    P.disc(H[0] - 2.2, H[1] - 0.5, 0.9, 0.9, null, { flat: [80, 200, 190], e: [40, 120, 110] });
    P.disc(H[0] + 3.6, H[1] + 0.2, 3.2, 3.4, PAL.brass, { bias: 0.2, k: 0.6 });
    P.disc(H[0] + 3.9, H[1] + 0.2, 2.2, 2.4, null, { flat: EMI.teal, e: EMI.teal.map((v) => Math.min(255, v * ek)) });
    P.line(H[0] + 3.9, H[1] - 1.8, H[0] + 3.9, H[1] + 2.2, PAL.brass[2], { e: [0, 0, 0] });
    P.line(H[0] + 2.2, H[1] + 0.2, H[0] + 5.8, H[1] + 0.2, PAL.brass[2], { e: [0, 0, 0] });
    // front arm (reaching)
    arm([hand2[0], hand2[1]], false);
    this._H = H;
  }
  drawLights(r) {
    if (new URLSearchParams(location.search).get('nolight')) return;
    const H = this._H || [4, -25], k = this.port;
    this.light(r, H[0] + 9 + +(new URLSearchParams(location.search).get('lx') || 0), H[1], [0.6, 1, 0.94], 30 + (k - 1) * 26, 0.7 + (k - 1) * 0.7, { halo: 0.6, z: 14 });
  }
}
