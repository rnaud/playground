// game/enemies/drowned.js — Drowned: slumped figure in a brass diving helmet (teal porthole glow = real
// light), weed-draped coat, air tank + hose, trailing weed strands (verlet). Slow, turns slowly, grabs:
// arms rise + porthole flare + gurgle (0.5 s) -> lurching grab -> 1.0 s recovery. Ref: enemy-drowned.png.

import { Enemy, PAL, EMI, ik2, PI, sstep, lerp, ramp, hex } from './base.js';

const COAT = ramp('#142019', '#22342a', '#344a34', '#4c6040'), COATD = ramp('#0e1712', '#18261e', '#24362a', '#344a34');
const WEED = ramp('#1a2a14', '#2e4a1e', '#4a6a2a', '#6a8a34');
const TRO = ramp('#121416', '#1e2226', '#2c3236', '#3c4448'), TROD = ramp('#0c0e10', '#16191c', '#20252a', '#2c3236');
const BOOT = ramp('#1c120c', '#34241a', '#4e3826', '#6a4e36'), BOOTD = ramp('#140d09', '#241811', '#36261a', '#4a3424');
const BRASS = ramp('#2a2010', '#4a3a1c', '#6e5a2c', '#9a8442'), VERD = ramp('#1c3a30', '#2a5a48', '#3e7a62', '#5a9c7e');
const PORTRING = ramp('#3a2c14', '#5e4a24', '#8a6a3a', '#b08e52'), HOSE = ramp('#14161a', '#22262c', '#30353c', '#3e444c');
const SKIN = ramp('#3a3428', '#5a5040', '#7a6e58', '#9a8e74');
import { VerletChain } from '../../engine/anim.js';

export class Drowned extends Enemy {
  constructor(gl, x, y, game, opts = {}) {
    super(gl, x, y, game, opts, { w: 12, h: 28, cw: 52, ch: 46, coy: 42, hp: 5, embers: 3, kb: 0.5 });
    this.ph = Math.random() * 6; this.cool = 0.5; this.port = 1; this.state = 'walk';
    this.weeds = [[-5, -20, 6], [-3, -14, 5], [4, -20, 4]].map(([lx, ly, n], i) => ({ lx, ly, c: new VerletChain(n, 2, x + lx, y + ly, { damping: 0.9, iterations: 2, gravity: 160, seed: i * 3 }) }));
    this.alwaysRaster = true; // weeds sway (capped at 24 fps by the base gate)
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
    const s = this.state, st = this.q(this.st), walking = s === 'walk' || this.display;
    const ph = Math.floor(this.ph / (PI / 3)) * (PI / 3);
    const raise = s === 'reach' ? sstep(0, 0.3, st) : 0, grab = s === 'grab' ? 1 : s === 'recover' ? 1 - sstep(0.6, 1, st) : 0;
    const bob = walking && Math.abs(Math.sin(ph)) < 0.5 ? 1 : 0, lean = 1 + grab * 2 + raise, hip = -10 + bob;
    // weed strands (verlet, behind)
    const ox = wx + this.cox, oy = wy + this.coy, fl = this.facing < 0 ? -1 : 1;
    for (const w of this.weeds) w.c.pts.forEach((p, i) => { if (i) P.line((w.c.pts[i - 1].x - ox) * fl, w.c.pts[i - 1].y - oy, (p.x - ox) * fl, p.y - oy, WEED[1 + (i & 1)]); });
    // legs (dark trousers) + weighted boots
    const st2 = walking ? 2.5 : 0;
    for (const [k, back] of [[1, true], [0, false]]) {
      const fx = (k ? -1 : 1) * Math.sin(ph) * st2 + (k ? -2 : 2), lift = walking ? Math.max(0, (k ? -1 : 1) * Math.cos(ph)) * 1.5 : 0;
      const [kx, ky, ex, ey] = ik2(k ? -1.5 : 1.5, hip, fx, -3 - lift, 4.4, 4.4, -1);
      const rp = back ? TROD : TRO, bt = back ? BOOTD : BOOT;
      P.capsule(k ? -1.5 : 1.5, hip, kx, ky, 2, 1.9, rp, back ? {} : { sep: true }); P.capsule(kx, ky, ex, ey, 1.9, 2, rp, {});
      P.rect(ex - 2.5, ey - 1, 7, 4, bt, { pillow: 0.7, ...(back ? {} : { sep: true }) });   // heavy boot
      P.line(ex - 2.5, ey - 1, ex + 2, ey - 1, bt[0]);                                   // boot cuff
    }
    // arms: hanging, or reaching forward (telegraph raises them, grab lunges)
    const sh = [1 + lean, -20 + bob];
    const hand = (back) => raise || grab ? [sh[0] + 10 + grab * 3 - (back ? 2 : 0), sh[1] + 1 - raise * 2 + (back ? 3 : 0)] : [sh[0] + 3 - (back ? 3 : 0) + (walking ? Math.sin(ph + (back ? 0 : PI)) : 0), sh[1] + 11];
    const arm = (h, back) => {
      const sx = sh[0] - (back ? 2 : 0), [ex, ey, hx, hy] = ik2(sx, sh[1], h[0], h[1], 5.5, 5.5, raise || grab ? -1 : 1);
      const rp = back ? COATD : COAT;
      P.capsule(sx, sh[1], ex, ey, 2, 1.9, rp, back ? {} : { sep: true }); P.capsule(ex, ey, hx, hy, 1.9, 1.7, rp, back ? {} : { sep: true });
      const ang = Math.atan2(hy - ey, hx - ex);
      P.disc(hx + Math.cos(ang), hy + Math.sin(ang), 1.4, 1.3, SKIN, {});
      for (let k = -1; k <= 1; k++) { const a = ang + k * 0.4; P.line(hx + Math.cos(a) * 1.5, hy + Math.sin(a) * 1.5, hx + Math.cos(a) * 3.2, hy + Math.sin(a) * 3.2, SKIN[k ? 1 : 2]); }
    };
    arm(hand(true), true);
    // long ragged coat with weed clusters, belt and a draped chain
    const coat = [[-5 + lean * 0.5, -21 + bob], [4 + lean, -21 + bob], [6 + lean * 0.6, -14 + bob], [7, -6]];
    for (let i = 0; i <= 6; i++) coat.push([7 - i * 2.3, -5 - (i % 2 ? 2.5 : 0) + (i === 3 ? 1 : 0)]);
    coat.push([-7, -9], [-6.5, -15 + bob]);
    P.poly(coat, COAT, { tex: [WEED, 0.3, 0.45, 9], pillow: 0.55 });
    P.line(-5, -12 + bob, 6, -12 + bob, BOOT[0]); P.px(2, -12 + bob, BRASS[3]);
    for (let i = 0; i < 6; i++) P.px(-4 + i * 1.6 + lean * 0.5, -19 + i * 1.3 + bob, i & 1 ? BRASS[1] : BRASS[2]);
    for (let i = 0; i < 4; i++) { const x = -5 + i * 3.4, sw = Math.round(Math.sin(this.t * 2 + i) * 0.6); P.line(x, -11 + bob, x + sw, -4 + (i & 1), WEED[2 + (i & 1)]); } // dangling 1 px weed
    // helmet: 11 px brass dome, collar, top valve, front porthole (5x5 ring, teal core, cross bars), side porthole
    const H = [2 + lean, -27 + bob - raise * 0.5];
    P.capsule(H[0] - 4, H[1] + 6, H[0] + 4, H[1] + 6, 1.4, 1.4, BRASS, {});                   // collar
    P.disc(H[0], H[1], 6.6, 6.3, BRASS, { tex: [VERD, 0.16, 0.6, 2], bias: 0.1, sep: true });
    P.rect(H[0] - 2, H[1] - 7, 3, 1, BRASS, { n: [0, -0.5] });                                 // valve
    P.capsule(H[0] - 5, H[1] + 1, -6, -19 + bob, 0.9, 0.9, HOSE, {});                         // hose to the back
    P.disc(H[0] - 3, H[1] - 0.5, 1.8, 1.8, PORTRING.slice(0, 2), { bias: 0.1 });            // side port: dull brass ring, no glow
    P.px(H[0] - 3, H[1] - 0.5, BRASS[1]);
    const k = this.port, ek = 0.75 + (k - 1) * 0.4, px = H[0] + 4.5, py = H[1] + 0.5;
    P.disc(px, py, 3.4, 3.4, PORTRING, { bias: 0.2, sep: true });                            // single front porthole: 4x4 glass + cross bar
    const qx = Math.round(px) - 2, qy = Math.round(py) - 2;
    P.rect(qx, qy, 4, 4, null, { flat: EMI.teal, e: EMI.teal.map((v) => Math.min(255, v * ek)) });
    P.line(qx + 2, qy, qx + 2, qy + 3, PORTRING[1], { e: [0, 0, 0] }); P.line(qx, qy + 2, qx + 3, qy + 2, PORTRING[1], { e: [0, 0, 0] });
    arm(hand(false), false);
    this._H = H;
  }
  drawLights(r) {
    const H = this._H || [3, -26], k = this.port;
    this.light(r, H[0] + 8, H[1] + 1, [0.6, 1, 0.94], 18 + (k - 1) * 14, 0.35 + (k - 1) * 0.3, { halo: 0.2, z: 12 });
  }

}
