// game/enemies/sentry.js — Chain Sentry: iron cage turret on a stone corbel (ceiling) or wall bracket,
// a red eye inside, and a weighted spiked ball on a verlet chain. Telegraph: eye flashes white + cage
// shudder + sound (0.45 s), then the ball is driven through a 200 deg arc toward the player; it then
// swings free and settles. Ref: references/locked/enemy-chainsentry.png.
//   opts: { mount: 'ceiling'|'wall'|'auto' (default auto: raycast up 96 px, else sideways 48 px, else
//           hangs from an iron chain of opts.anchorLen px (default 120)), range }
// (x, y) = where you want the cage; it snaps to the nearest ceiling above / wall beside.

import { Enemy, PAL, EMI, PI, sstep, clamp } from './base.js';
import { VerletChain } from '../../engine/anim.js';

const SEG = 4.5, N = 7, R = SEG * (N - 1);

export class ChainSentry extends Enemy {
  constructor(gl, x, y, game, opts = {}) {
    super(gl, x, y, game, opts, { w: 14, h: 16, cw: 100, ch: 84, coy: 30, hp: 4, embers: 3, kb: 0, gravity: 0, contact: 0 });
    this.facing = 1; this.mountReq = opts.mount || 'auto'; this.mounted = false;
    this.eye = 1; this.cool = 0.6; this.swingDir = 1; this.range = opts.range ?? 72;
    this.anchorLen = opts.anchorLen ?? 120; this.shudder = 0;
    this.chain = new VerletChain(N, SEG, x, y, { damping: 0.985, iterations: 6, gravity: 420 });
    this.state = 'idle';
  }
  mount(scene) {
    this.mounted = true;
    const b = this.body, x = this.home.x, y = this.home.y;
    this.kind = 'hang'; let top = y - this.anchorLen;
    const ph = scene && scene.physics;
    if (ph && this.mountReq !== 'wall') {
      const h = ph.raycast(x, y, 0, -1, 96);
      if (h.hit) { this.kind = 'ceiling'; top = h.y; }
    }
    if (ph && this.kind === 'hang' && this.mountReq !== 'ceiling') {
      const l = ph.raycast(x, y - 22, -1, 0, 48), r = ph.raycast(x, y - 22, 1, 0, 48);
      const best = l.hit && (!r.hit || l.dist < r.dist) ? l : r.hit ? r : null;
      if (best) { this.kind = 'wall'; this.wallX = best.x; top = y - 22; }
    }
    if (this.kind === 'hang') { this.anchorTop = y - 22 - this.anchorLen; top = y - 22; if (this.anchorLen === 0) this.kind = 'free'; }
    this.top = Math.round(top);
    b.x = Math.round(x - b.w / 2); b.y = this.kind === 'ceiling' ? this.top + 6 : this.kind === 'wall' ? this.top + 6 : y - b.h;
    if (this.kind === 'hang') b.y = this.top + 6;
    if (this.kind === 'free') b.y = this.top + 6;
    this.prev.x = b.x; this.prev.y = b.y;
    const px = this.cx, py = b.y + b.h + 1;
    this.chain = new VerletChain(N, SEG, px, py, { damping: 0.985, iterations: 6, gravity: 420 });
  }
  get pivot() { return [this.cx, this.body.y + this.body.h + 1]; }
  get ball() { return this.chain.pts[N - 1]; }
  think(dt, scene) {
    if (!this.mounted) this.mount(scene);
    const P = this.playerInfo(), [px, py] = this.pivot;
    this.cool -= dt; this.shudder = 0;
    switch (this.state) {
      case 'idle': {
        const inRange = P && Math.abs(P.x - px) < this.range && P.y > py - 20 && P.y < py + R + 30 && this.los(px, py, P.x, P.y);
        if (inRange && this.cool <= 0) { this.swingDir = P.side; this.setState('flash'); this.sfx('sentry_telegraph', 'door'); }
        break;
      }
      case 'flash': // telegraph: eye blinks white, cage shudders
        this.shudder = Math.floor(this.st * 30) % 2 ? 1 : -1;
        if (this.st > 0.45) { this.setState('swing'); this.sfx('sentry_swing', 'slash'); }
        break;
      case 'swing': {
        const dur = 0.55, f = sstep(0, 1, Math.min(1, this.st / dur));
        const a0 = -this.swingDir * 1.75, a1 = this.swingDir * 1.75;
        const a = a0 + (a1 - a0) * f;
        this.chain.pin(N - 1, px + Math.sin(a) * R, py + Math.cos(a) * R);
        if (this.st >= dur) { this.chain.unpin(N - 1); this.setState('recover'); }
        break;
      }
      case 'recover':
        if (this.st > 1.1) { this.cool = 0.5; this.setState('idle'); }
        break;
    }
    this.chain.pin(0, px, py);
    const sub = 2; for (let i = 0; i < sub; i++) this.chain.update(dt / sub, [0, 0], this.t);
    const target = this.state === 'flash' ? (Math.floor(this.st * 14) % 2 ? 3 : 1.6) : this.state === 'swing' ? 2 : 1;
    this.eye += (target - this.eye) * Math.min(1, dt * 30);
    this.dirty = true;
  }
  displayUpdate(dt) { if (!this.mounted) this.mount(this.scene); const [px, py] = this.pivot; this.chain.pin(0, px, py); this.chain.update(dt, [0, 0], this.t); this.dirty = true; }
  get hurtBoxes() { if (this.dying || this.display) return []; const b = this.body; return [{ x: b.x - 1, y: b.y, w: b.w + 2, h: b.h }]; }
  extraAttackBoxes() { return []; }
  get attackBoxes() {
    if (this.dying || this.display || !this.mounted) return [];
    const p = this.ball; return [{ x: p.x - 4, y: p.y - 4, w: 8, h: 8, damage: 1, kind: 'ball' }];
  }
  onDeath() { // the ball drops
    const P = this.particles, p = this.ball;
    P && P.emit({ life: [1.2, 1.6], size: 3, vx: [-20, 20], vy: [-40, 0], gravity: 500, drag: 0.2, color: '#2c313b', fade: false }, p.x, p.y, 1);
  }
  paint(P, pc, wx, wy) {
    const s = this.shudder;
    // corbel / bracket
    if (this.kind === 'ceiling' || this.kind === 'free') {
      P.poly([[-9 + s, -23], [9 + s, -23], [7 + s, -18], [5 + s, -16], [-5 + s, -16], [-7 + s, -18]], PAL.stone, { n: [0, 0.3], tex: [PAL.stone.slice(1), 0.3, 0.5, 2] });
      P.line(-8 + s, -21, 8 + s, -21, PAL.stone[1]); P.line(s, -23, s, -21, PAL.stone[1]); P.line(-4 + s, -21, -4 + s, -18, PAL.stone[1]); P.line(4 + s, -21, 4 + s, -18, PAL.stone[1]);
    } else if (this.kind === 'wall') {
      const wl = this.wallX - (wx + this.cox), dir = Math.sign(wl);
      P.rect(Math.min(0, wl), -22, Math.abs(wl), 3, PAL.ironDark, { n: [0, -0.4] });
      P.line(wl, -16, 0, -22, PAL.ironDark[2]);
      P.rect(wl - (dir > 0 ? 0 : 4), -26, 4, 12, PAL.stone, {});
      P.capsule(0, -22, 0, -17, 1, 1, PAL.ironDark, {});
    } else {
      P.capsule(0, -24, 0, -17, 1, 1, PAL.ironDark, {});
    }
    // cage: dark machine core + red eye behind bars
    P.disc(s, -8, 5.5, 6, PAL.ironDark.slice(0, 3), { bias: -0.1 });
    // eye: dim ember red at rest (no white core), #ff5040 while tracking, white only on the telegraph flash
    const e = this.eye, white = e > 2.5, hot = e > 1.3;
    if (white) P.glow(s + 0.5, -8, 1.4, EMI.white, EMI.white, { k: 1.4 });
    else if (hot) P.glow(s + 0.5, -8, 1, EMI.red, EMI.red, { k: 1.1 });
    else { P.disc(s + 0.5, -8, 1.6, 1.6, null, { flat: [90, 22, 16], e: [70, 14, 10] }); P.px(s + 0.5, -8, EMI.red, { e: [150, 40, 30] }); }
    const bar = PAL.iron;
    for (let i = -6; i <= 6; i += 3) {
      const top = -16 + Math.round(Math.abs(i) * Math.abs(i) / 14);
      P.capsule(i + s, top, i + s, -1, 0.6, 0.6, bar, {});
    }
    P.capsule(-6 + s, -16 + 2.6, 6 + s, -16 + 2.6, 0.6, 0.6, bar, {}); // ring
    P.capsule(-4 + s, -16.4, 4 + s, -16.4, 0.7, 0.7, bar, {});        // dome cap
    P.capsule(-6.5 + s, -6, 6.5 + s, -6, 0.6, 0.6, bar, {});
    P.capsule(-7 + s, -0.8, 7 + s, -0.8, 1.1, 1.1, PAL.iron, {});       // base ring
    P.capsule(s, -18, s, -17, 1, 1, bar, {});
    // chain links (world -> local)
    const ox = wx + this.cox, oy = wy + this.coy;
    const pts = this.chain.sample(2.5);
    pts.forEach((p, i) => {
      const lx = p.x - ox, ly = p.y - oy;
      const c = i % 2 ? PAL.iron[3] : PAL.iron[2];
      P.px(lx, ly, c); if (i % 2 === 0) { P.px(lx + Math.cos(p.ang + PI / 2), ly + Math.sin(p.ang + PI / 2), PAL.iron[1]); }
    });
    // spiked ball
    const b = this.ball, bx = b.x - ox, by = b.y - oy;
    for (let k = 0; k < 8; k++) { const a = k * PI / 4 + 0.2; P.line(bx + Math.cos(a) * 3, by + Math.sin(a) * 3, bx + Math.cos(a) * 5, by + Math.sin(a) * 5, k % 2 ? PAL.iron[3] : PAL.iron[4]); }
    P.disc(bx, by, 3.4, 3.4, PAL.iron, { tex: [PAL.rust, 0.3, 0.8, 4] });
  }
  drawExtra(r) {
    if (this.kind !== 'hang' || !this.mounted) return;
    const x = Math.round(this.cx), y0 = Math.round(this.anchorTop), y1 = this.body.y - 4;
    for (let y = y0; y < y1; y += 3) r.rect(x - (y % 6 ? 0 : 1), y, y % 6 ? 1 : 3, 2, [0.16, 0.17, 0.2, 1], { z: 7 });
  }
  drawLights(r) {
    const e = this.eye, white = e > 2.5;
    this.light(r, 0.5, -8, white ? [1, 0.95, 0.9] : [1, 0.3, 0.22], 16 + (e - 1) * 12, 0.25 + (e - 1) * 0.3, { halo: 0.2 + (e - 1) * 0.15, z: 12 });
  }
}
