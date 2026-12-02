// game/enemies/matron.js — The Foundry Matron (boss D, ~165x125 px): a riveted furnace sphere on four
// girder legs, glowing belly furnace door, flames from the top, two crane arms: a chain HOOK and a slag
// LADLE. 60 HP.
//   grab   : hook arm rears up 0.6 s (belly flare + chain rattle) -> swoops down onto where the player
//            stood -> hook stuck in the floor 1.0 s (punish window) -> retracts.
//   pour   : ladle swings overhead to the player 0.7 s (ladle glows, drips sparks) -> molten pour 0.8 s
//            -> leaves a slag pool burning for 3 s. Phase 3 pours twice.
//   summon : (phase 2+) belly door gapes 0.6 s -> births 1-2 Husks (max 2 alive). Door open = x2 damage.
// Walks toward the player on its girder legs. Phases at 66/33 %. Ref: boss-foundry-matron.png.

import { Boss } from './boss.js';
import { PAL, EMI, ik2, PI, sstep, lerp, clamp, ramp, safeLight } from './base.js';
import { Husk } from './husk.js';

const IRON = ramp('#0c0a0c', '#181418', '#241e24', '#322a30', '#443a40', '#5a4e52', '#76666a');
const LAVA = [hexA('#ff7a20'), hexA('#ffb040'), hexA('#ffe090')];
function hexA(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
const HS = [40, -100], LS = [-40, -100], AL = 66; // hook / ladle shoulders, arm length

export class FoundryMatron extends Boss {
  constructor(gl, x, y, game, opts = {}) {
    super(gl, x, y, game, opts, { id: 'matron', name: 'The Foundry Matron', w: 96, h: 124, cw: 270, ch: 196, cox: 135, coy: 190, hp: 60, embers: 50, debrisStride: 2, fps: 12 });
    this.ha = -0.5; this.hc = 26; this.la = PI + 0.7; this.tilt = 0; this.door = 0; this.belly = this.display ? 1 : 0.3; this.pouring = false; this.minions = [];
    this.moves = [
      { name: 'grab', w: 3, when: (P) => P.adx < 100 },
      { name: 'pour', w: 2.6, when: (P) => P.adx < 105 },
      { name: 'summon', w: 1.6, phase: 2, when: () => this.minions.filter((m) => !m.dead).length < 2 },
    ];
    this.introDur = 1.6; this.stepPh = 0; this.facing = opts.facing ?? -1;
  }
  introUpdate() { this.belly = sstep(0.2, 1.4, this.st); this.ha = lerp(0.3, -0.5, sstep(0, 1.2, this.st)); }
  idleMove(dt, P, locked) {
    const b = this.body; let vx = 0;
    if (!locked && P && this.state === 'idle') { if (P.adx > 10) this.facing = P.side; if (P.adx > 90 && !this.wallAhead(this.facing, 30)) vx = this.facing * 20; }
    const pv = b.x; this.walkPhysics(dt, this.scene, vx, 200);
    this.walking = Math.abs(b.x - pv) > 0.01;
    if (this.walking) { const s0 = this.stepPh; this.stepPh += dt * 3; if (Math.floor(s0 / PI) !== Math.floor(this.stepPh / PI)) { this.sfx('matron_step', 'land'); this.game.shake && this.game.shake(0.08); } }
    if (this.state === 'idle' || this.state === 'recover' || this.state === 'stagger' || this.state === 'transition') {
      this.ha += (-0.5 + Math.sin(this.t * 1.3) * 0.08 - this.ha) * Math.min(1, dt * 3); this.hc += (26 - this.hc) * Math.min(1, dt * 3);
      this.la += (PI + 0.7 + Math.sin(this.t * 1.1) * 0.06 - this.la) * Math.min(1, dt * 3); this.tilt += (0 - this.tilt) * Math.min(1, dt * 4);
      this.door += (0 - this.door) * Math.min(1, dt * 3); this.belly += (1 - this.belly) * Math.min(1, dt * 3);
    }
    if (this.state === 'transition') { this.belly = 1.5 + Math.sin(this.st * 30) * 0.5; this.door = 0.6; }
    if (this.state === 'stagger') { this.belly = 0.5; this.ha += (0.6 - this.ha) * Math.min(1, dt * 4); this.hc = 40; }
    this.minions = this.minions.filter((m) => !m.dead);
    const Pp = this.particles;
    if (Pp && Math.random() < dt * 14) { const [x, y] = this.wb(-10 + Math.random() * 20, -128); Pp.emit('ember', x, y, 1, { vy: [-60, -20] }); }
    if (Pp && Math.random() < dt * 5) { const [x, y] = this.wb(-14 + Math.random() * 28, -132); Pp.emit('steam', x, y, 3, { color: ['#241c20', '#3a3034', '#4a4044'], vy: [-30, -16], vx: [-6, 6], spread: 2, life: [1, 1.8], size: [1, 2], grow: 1, dither: true, pass: 'world' }); } // dithered puffs of 1-2 px
  }
  // world-space shoulder of an arm
  sh(s) { return this.wb(s[0], s[1]); }
  armTipLocal(s, a, L = AL) { return [s[0] + Math.cos(a) * L, s[1] + Math.sin(a) * L]; }
  startMove(m, P) {
    this.mv = { x: P ? P.x : this.cx + this.facing * 80, hit: false, pours: this.phase === 3 ? 2 : 1 };
    if (m === 'grab') { if (P) this.facing = P.side; this.mv.x = clamp(this.mv.x, this.cx - 100, this.cx + 100); } // target + facing locked at telegraph start
    if (m === 'grab') this.sfx('matron_chain', 'door');
    if (m === 'pour') this.sfx('matron_ladle', 'door');
    if (m === 'summon') this.sfx('matron_roar', 'door');
  }
  cancelMove() { this.pouring = false; }
  // local angle for an arm whose tip should sit above world x
  aimAngle(s, wx, up = 18) {
    const [sx] = this.wb(s[0], s[1]); const dxw = (wx - sx) * this.facing;
    const c = clamp(dxw / AL, -0.98, 0.98); return -Math.acos(c);
  }
  updateMove(dt, scene, P) {
    const st = this.st, sp = this.speedMul, m = this.mv;
    this.idleMove(dt, P, true);
    if (this.state === 'grab') {
      const t1 = 0.6 / sp, t2 = t1 + 0.3, t3 = t2 + 1.0, t4 = t3 + 0.5;
      if (st < t1) { this.ha = lerp(this.ha, -1.35, Math.min(1, dt * 8)); this.hc = lerp(this.hc, 10, Math.min(1, dt * 8)); this.belly = 1.6; }
      else if (st < t2) {
        const f = sstep(0, 1, (st - t1) / 0.3); const target = this.aimAngle(HS, m.x);
        this.ha = lerp(-1.35, target, f);
        const [tx, ty] = this.armTipLocal(HS, this.ha), floorDist = -ty - 12;
        this.hc = lerp(10, floorDist, f);
        if (f >= 1 && !m.hit) { m.hit = true; this.sfx('matron_hook', 'land'); this.game.shake && this.game.shake(0.35); const [hx, hy] = this.hookWorld(); this.particles && (this.particles.emit('spark', hx, hy + 8, 14), this.particles.emit('dust', hx, hy + 10, 10, { spread: 6 })); }
      } else if (st < t3) { if (this.particles && Math.random() < dt * 6) { const [hx, hy] = this.hookWorld(); this.particles.emit('spark', hx, hy + 8, 2); } }
      else if (st < t4) { this.hc = lerp(this.hc, 26, Math.min(1, dt * 6)); this.ha = lerp(this.ha, -0.5, Math.min(1, dt * 5)); }
      else this.endMove(0.5, 0.5);
    } else if (this.state === 'pour') {
      const t1 = 0.7 / sp, t2 = t1 + 0.8;
      const lt = st % (t2 + 0.3);
      if (lt < t1) { // ladle swings over to the player
        if (P && lt < t1 * 0.7) m.x = P.x;
        const [sx] = this.wb(LS[0], LS[1]); const dxw = (m.x - sx) * this.facing; const target = Math.atan2(-30, clamp(dxw, -AL, AL));
        this.la = lerp(this.la, target + 2 * PI, Math.min(1, dt * 7));
        this.tilt = lerp(this.tilt, 0.15, Math.min(1, dt * 6)); this.pouring = false;
        if (this.particles && Math.random() < dt * 10) { const [lx, ly] = this.ladleWorld(); this.particles.emit('spark', lx, ly + 6, 1, { vy: [20, 60], vx: [-10, 10], gravity: 300 }); }
      } else if (lt < t2) {
        if (!this.pouring) { this.pouring = true; this.sfx('matron_pour', 'dash'); const [lx] = this.ladleWorld(); m.px = lx + this.facing * 8; }
        this.tilt = lerp(this.tilt, 1.1, Math.min(1, dt * 10));
        if (lt > t1 + 0.35 && !m.pool) { m.pool = true; this.pool(m.px); }
        if (this.particles && Math.random() < dt * 30) this.particles.emit('spark', m.px, this.feetY - 2, 1, { color: ['#ffb040', '#ff7a20'], vy: [-140, -40] });
      } else {
        this.pouring = false; this.tilt = lerp(this.tilt, 0, Math.min(1, dt * 6));
        if (st > (t2 + 0.3) * m.pours - 0.01) { this.endMove(1.0, 0.6); return; }
        m.pool = false; if (P) m.x = P.x;
      }
    } else if (this.state === 'summon') {
      this.door = Math.min(1, this.door + dt * 3); this.belly = 1.8;
      if (st > 0.6 / sp && !m.hit) {
        m.hit = true; this.sfx('matron_birth', 'death');
        const n = this.minions.filter((q) => !q.dead).length < 1 && this.phase === 3 ? 2 : 1;
        for (let i = 0; i < n; i++) {
          const [x] = this.wb(18 + i * 18, 0);
          const h = new Husk(this.gl, x, this.feetY, this.game, { facing: this.facing });
          h.state = 'chase'; h.body.vx = this.facing * 80; h.body.vy = -120;
          scene.addEntity(h); this.minions.push(h);
        }
        const [dx, dy] = this.wb(16, -82); this.particles && (this.particles.emit('ember', dx, dy, 20, { vx: [-40, 40] }), this.particles.emit('spark', dx, dy, 14));
      }
      if (st > 1.3) this.endMove(0.8, 0.5);
    }
  }
  pool(x) {
    const self = this, fy = this.feetY;
    this.addHazard({ x: x - 18, y: fy - 5, w: 36, h: 5, life: 2.0, kind: 'slag', damage: 1, // hot 1.4 s, then crusts over (safe) 0.6 s
      draw(r, h) {
        const a = clamp(h.life / 0.8);
        for (let i = 0; i < 36; i += 2) { const hh = 2 + ((i * 7 + Math.floor(h.t * 8)) % 3 === 0 ? 1 : 0); r.rect(Math.round(h.x + i), fy - hh, 2, hh, [1, 0.5 + 0.2 * ((i / 2) % 2), 0.15, 1], { z: 9, emissive: 1.2 * a }); }
      },
      light(r, h) { safeLight(r, { x: h.x + 18, y: fy - 4, color: [1, 0.5, 0.2], radius: 40, intensity: 0.5 * clamp(h.life / 0.8), z: 10, halo: 0.25 }); },
      update(dt, h) { h.damage = h.life > 0.6 ? 1 : 0; if (self.particles && Math.random() < dt * 6) self.particles.emit('ember', h.x + Math.random() * 36, fy - 4, 1); },
    });
  }
  hookWorld() { const [tx, ty] = this.armTipLocal(HS, this.ha); return this.wb(tx, ty + this.hc + 6); }
  ladleWorld() { const [tx, ty] = this.armTipLocal(LS, this.la); return this.wb(tx + 14, ty + 18); }
  boxes() {
    const b = this.body, [dx, dy] = this.wb(16, -84);
    const out = [{ x: b.x + 4, y: b.y, w: b.w - 8, h: b.h - 42 }]; // boiler belly reachable by a grounded/up slash
    if (this.door > 0.4) out.push({ x: dx - 12, y: dy - 14, w: 24, h: 28, weak: true });
    return out;
  }
  damageMult(kind, box) { return box && box.weak ? 2 : 1; }
  hitBoxes() {
    const out = [];
    if (this.state === 'grab' && this.st > 0.6 / this.speedMul) { const [hx, hy] = this.hookWorld(); out.push({ x: hx - 8, y: hy - 6, w: 16, h: 16, damage: 1, kind: 'hook' }); }
    if (this.pouring && this.mv && this.mv.px != null) { const [lx, ly] = this.ladleWorld(); out.push({ x: this.mv.px - 5, y: ly, w: 10, h: this.feetY - ly, damage: 1, kind: 'molten' }); }
    const b = this.body; if (this.door <= 0.4 && this.state !== 'recover' && this.state !== 'stagger') out.push({ x: b.x + 14, y: b.y + 14, w: b.w - 28, h: b.h - 70, damage: 1, kind: 'contact' }); // boiler only (leg gap walkable); off in recover/stagger or while the furnace door is open (punish windows)
    return out;
  }
  drawHazardLights(r) { for (const h of this.hazards) h.light && h.light(r, h); }
  // ------------------------------------------------------------ rendering
  paint(P, pc, wx, wy) {
    const T = (s, a = 0.22) => ({ tex: [PAL.rustDark, a, 0.2, s] });
    const walk = this.walking ? this.stepPh : 0;
    const bob = this.walking ? Math.round(Math.abs(Math.sin(walk)) * 2) : Math.round(Math.sin(this.t * 1.5));
    const oy = -bob;
    // girder legs: back pair first (darker), front pair last
    const leg = (hx, hy, kx, ky, fx, dark, ph) => {
      const lift = this.walking ? Math.max(0, Math.sin(walk + ph)) * 4 : 0, sw = this.walking ? Math.cos(walk + ph) * 4 : 0;
      const rp = dark ? IRON.slice(0, 5) : IRON;
      const K = [kx + sw * 0.5, ky + oy * 0.5 - lift], F = [fx + sw, -lift];
      P.capsule(hx, hy + oy, K[0], K[1], 7, 6, rp, { ...T(hx & 7), edge: true });
      P.capsule(K[0], K[1], F[0], F[1] - 6, 6, 5, rp, { ...T(fx & 7), edge: true });
      for (let k = 0.2; k < 1; k += 0.25) { P.px(lerp(hx, K[0], k), lerp(hy + oy, K[1], k), rp[rp.length - 1]); P.px(lerp(K[0], F[0], k), lerp(K[1], F[1] - 6, k), rp[rp.length - 1]); }
      P.disc(K[0], K[1], 6, 6, rp, { bias: 0.1 });
      P.poly([[F[0] - 10, F[1] - 6], [F[0] + 10, F[1] - 6], [F[0] + 13, F[1]], [F[0] - 13, F[1]]], rp, { n: [0, -0.5] });
    };
    leg(-16, -62, -40, -38, -48, true, PI); leg(16, -62, 40, -38, 46, true, 0);
    // ladle arm (back) behind the body when at rest
    const drawLadle = () => {
      const [tx, ty] = this.armTipLocal(LS, this.la);
      this.gantry(P, LS[0], LS[1] + oy, tx, ty + oy, true);
      const lx = tx, ly = ty + oy + 14, tl = this.tilt;
      P.line(tx - 5, ty + oy, lx - 7, ly - 2, IRON[3]); P.line(tx + 5, ty + oy, lx + 7, ly - 2, IRON[3]);
      const c = Math.cos(tl) * 1.6, s = Math.sin(tl) * 1.6, Rt = (u, v) => [lx + u * c - v * s, ly + 4 + u * s + v * c];
      P.poly([Rt(-10, -3), Rt(10, -3), Rt(8, 7), Rt(4, 10), Rt(-4, 10), Rt(-8, 7)], IRON, T(81));
      P.poly([Rt(-9, -3), Rt(9, -3), Rt(8, -1), Rt(-8, -1)], null, { flat: LAVA[1], e: LAVA[1].map((v) => v * 0.9) });
    };
    if (Math.cos(this.la) < 0) drawLadle();
    // furnace sphere
    const cy = -88 + oy;
    P.disc(0, cy, 47, 41, IRON, { ...T(60, 0.28), bias: -0.02 });
    for (let k = -3; k <= 3; k++) { // meridian plate seams + rivets
      const x = k * 13; for (let y = -36; y < 36; y += 2) { const xx = x * Math.sqrt(Math.max(0, 1 - (y / 41) ** 2)); P.px(xx, cy + y, IRON[1]); if (y % 8 === 0) P.px(xx + 2, cy + y, IRON[6]); }
    }
    P.capsule(-46, cy + 22, 46, cy + 22, 3.5, 3.5, IRON, {}); // band
    for (let x = -42; x <= 42; x += 7) P.px(x, cy + 21, IRON[6]);
    // top dome + chimney stubs
    P.disc(0, cy - 38, 18, 7, IRON, T(61)); P.rect(-6, cy - 48, 12, 6, IRON, { n: [0, -0.4] });
    P.capsule(-14, cy - 40, -15, cy - 50, 2.5, 2.5, IRON, {}); P.capsule(16, cy - 40, 17, cy - 52, 2.5, 2.5, IRON, {});
    for (let i = 0; i < 7; i++) { // flame tongues licking out of the cap
      const fx = -10 + i * 3.4, fh = 3 + ((i * 5 + Math.floor(this.t * 10)) % 4), lean = Math.sin(this.t * 6 + i * 1.7) * 1.5;
      P.poly([[fx - 1.8, cy - 47], [fx + 1.8, cy - 47], [fx + lean, cy - 47 - fh]], null, { flat: LAVA[i % 2], e: LAVA[i % 2].map((v) => v * 0.8) });
    }
    // small status lamps
    for (const [x, y] of [[-30, -6], [-34, 10], [34, -10]]) P.px(x, cy + y, LAVA[0], { e: [255, 90, 30] });
    // belly furnace door (front): arch rim + glowing interior, opens to x2 damage window
    const g = this.belly, dw = 12 + this.door * 4, dh = 16 + this.door * 3, dx = 16, dy = cy + 4;
    P.disc(dx, dy, dw + 4, dh + 4, IRON, { bias: 0.15 });
    P.disc(dx, dy, dw, dh, null, { flat: LAVA[0], e: LAVA[0].map((v) => Math.min(255, v * g * 0.7)), cut: (x, y) => y > dh * 0.75 });
    for (let k = 0; k < 4; k++) P.disc(dx + Math.sin(this.t * 3 + k) * 2, dy - 2 + k * 2, dw * (0.7 - k * 0.15), dh * (0.6 - k * 0.12), null, { flat: LAVA[k > 1 ? 2 : 1], e: LAVA[k > 1 ? 2 : 1].map((v) => Math.min(255, v * g * (0.7 + k * 0.1))) });
    if (this.door < 0.3) for (let k = -2; k <= 2; k++) P.line(dx + k * 4.5, dy - dh + 3, dx + k * 4.5, dy + dh * 0.7, IRON[2]);
    P.rect(dx - dw - 2, dy + dh * 0.7, dw * 2 + 4, 3, IRON, { n: [0, -0.5] });
    // front legs
    leg(-26, -60, -52, -36, -62, false, PI * 0.5); leg(26, -60, 52, -36, 62, false, PI * 1.5);
    // shoulder hubs
    P.disc(LS[0], LS[1] + oy, 10, 10, IRON, { bias: 0.05 }); P.disc(LS[0], LS[1] + oy, 3, 3, IRON.slice(0, 3), {});
    if (Math.cos(this.la) >= 0) drawLadle();
    // hook arm (front)
    const [hx, hy] = this.armTipLocal(HS, this.ha);
    this.gantry(P, HS[0], HS[1] + oy, hx, hy + oy, false);
    const sway = this.state === 'idle' ? Math.sin(this.t * 2) * 1.5 : 0, hk = [hx + sway, hy + oy + this.hc];
    for (let y = 0; y < this.hc; y += 3) { const t = y / Math.max(1, this.hc); P.px(hx + sway * t, hy + oy + y, y % 6 ? IRON[5] : IRON[3]); P.px(hx + sway * t + (y % 6 ? 0 : 1), hy + oy + y + 1, IRON[2]); }
    P.capsule(hk[0], hk[1], hk[0], hk[1] + 6, 2.5, 2.5, IRON, {});
    P.capsule(hk[0], hk[1] + 6, hk[0] + 5, hk[1] + 12, 2.6, 2.4, IRON, { edge: true });
    P.capsule(hk[0] + 5, hk[1] + 12, hk[0] + 1, hk[1] + 17, 2.4, 2.2, IRON, { edge: true });
    P.capsule(hk[0] + 1, hk[1] + 17, hk[0] - 5, hk[1] + 14, 2.2, 1.4, IRON, { edge: true });
    P.disc(HS[0], HS[1] + oy, 10, 10, IRON, { bias: 0.08 }); P.disc(HS[0], HS[1] + oy, 3, 3, IRON.slice(0, 3), {});
    this._door = [dx, dy];
  }
  gantry(P, x0, y0, x1, y1, dark) {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, vx = -uy * 4, vy = ux * 4;
    const rp = dark ? IRON.slice(0, 5) : IRON;
    P.capsule(x0 + vx, y0 + vy, x1 + vx, y1 + vy, 1.6, 1.6, rp, {}); P.capsule(x0 - vx, y0 - vy, x1 - vx, y1 - vy, 1.6, 1.6, rp, {});
    for (let k = 0; k < L - 6; k += 7) { const a = [x0 + ux * k + vx, y0 + uy * k + vy], b = [x0 + ux * (k + 7) - vx, y0 + uy * (k + 7) - vy]; P.line(a[0], a[1], b[0], b[1], rp[2]); }
    P.disc(x1, y1, 7, 7, rp, { bias: 0.1 }); P.disc(x1, y1, 2, 2, rp.slice(0, 2), {});
  }
  drawLights(r) {
    if (this.gone) return;
    const [dx, dy] = this._door || [16, -84], g = this.belly;
    this.light(r, dx + 18, dy + 10, [1, 0.5, 0.2], 90 + this.door * 40, Math.min(0.75, 0.4 + g * 0.25), { halo: 0.3, z: 30, shadow: true });
    this.light(r, 0, -146, [1, 0.55, 0.25], 40, 0.45, { halo: 0.3, z: 20 });
    if (this.pouring && this.mv && this.mv.px != null) safeLight(r, { x: this.mv.px, y: this.feetY - 16, color: [1, 0.55, 0.2], radius: 56, intensity: 0.7, z: 14, halo: 0.3 });
  }
  drawExtra(r) {
    super.drawExtra(r);
    if (this.pouring && this.mv && this.mv.px != null) {
      // thick molten stream: 3-5 px wide, #ffd070 core, #ff7030 edges, 1 px sine wobble, drips + splash crown
      const [, ly] = this.ladleWorld(), x0 = Math.round(this.mv.px), fy = this.feetY, t = this.t, y0 = Math.round(ly) + 2;
      const CORE = [1, 0.82, 0.44, 1], EDGE = [1, 0.44, 0.19, 1], DARK = [0.7, 0.24, 0.08, 1];
      for (let y = y0; y < fy; y++) {
        const u = (y - y0) / Math.max(1, fy - y0), wob = Math.round(Math.sin(y * 0.45 - t * 14)), w = 3 + Math.round(u * 2) + ((y + Math.floor(t * 20)) % 5 === 0 ? 1 : 0);
        const x = x0 + wob - (w >> 1);
        r.rect(x, y, 1, 1, EDGE, { z: 20, emissive: 1.1 }); r.rect(x + w - 1, y, 1, 1, DARK, { z: 20, emissive: 0.8 });
        r.rect(x + 1, y, w - 2, 1, CORE, { z: 21, emissive: 1.4 });
      }
      for (let i = 0; i < 4; i++) { const ph = (t * 3 + i * 0.27) % 1, dx = (i % 2 ? 3 : -3) + Math.round(Math.sin(i * 7) * 1); r.rect(x0 + dx, Math.round(lerp(y0 + 6, fy - 2, ph)), 1, 2, EDGE, { z: 21, emissive: 1.1 }); } // drips
      const cr = Math.floor(t * 12) % 3; // splash crown: 3-frame cycle of flung droplets
      for (let i = -3; i <= 3; i++) { if (!i) continue; const h = 2 + (3 - Math.abs(i)) + (cr === Math.abs(i) % 3 ? 2 : 0); r.rect(x0 + i * 2, fy - h, 1, 1, i % 2 ? CORE : EDGE, { z: 22, emissive: 1.2 }); r.rect(x0 + i * 2, fy - h + 1, 1, 1, EDGE, { z: 22, emissive: 1 }); }
      r.rect(x0 - 4, fy - 2, 9, 2, CORE, { z: 22, emissive: 1.3 });

    }
  }
}
