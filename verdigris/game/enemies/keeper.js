// game/enemies/keeper.js — The Keeper (final boss F): a gaunt hooded lamplighter elder (~50 px, 2x Wren)
// floating over a dissolving fog robe, a cage-lantern staff with a pale cyan flame, a corona of small
// hanging lanterns. 90 HP over 3 phases.
//   teleport : dissolves into fog 0.5 s -> fog swirls where he will re-form (telegraph) -> re-forms.
//   beam     : raises the lantern 0.6 s (flare + eye flash + sound) -> lantern beam along the aim line to
//              the first wall (phase 2+: a fan of 3).
//   sweep    : close range: staff drawn back 0.45 s -> sweeping blow.
//   summon   : (phase 2+) staff raised 0.7 s -> 2 Fog Wraiths rise (max 3 alive).
// Phase 3 = DARKNESS: arena lights, sky and fog go out (only Wren's lantern lights the arena; uses
// game.setDarkness(on) if systems provides it, else dims scene/env itself and restores on death).
// His lantern turns dark (a dull ember); telegraphs remain readable via eye flashes + sound.

import { Boss } from './boss.js';
import { PAL, EMI, ik2, PI, sstep, lerp, clamp, ditherMask, ramp, safeLight } from './base.js';
import { FogWraith } from './wraith.js';

const ROBE = ramp('#120f1a', '#1e1a2a', '#2c2640', '#3a3450', '#4a4462', '#5c5676'), BEARD = ramp('#5a5a58', '#7e7e78', '#a8a89e', '#cecabc');

export class Keeper extends Boss {
  constructor(gl, x, y, game, opts = {}) {
    super(gl, x, y - 8, game, opts, { id: 'keeper', name: 'The Keeper', w: 16, h: 46, cw: 96, ch: 84, cox: 48, coy: 78, hp: 90, embers: 80, gravity: 0, fps: 12, debrisStride: 1 });
    this.fade = 1; this.lamp = this.display ? 1 : 0.3; this.eyes = 1; this.raise = 0; this.swingA = 0; this.dark = false; this.minions = []; this.hover = y - 8;
    this.moves = [
      { name: 'beam', w: 3, when: (P) => P.adx > 40 },
      { name: 'teleport', w: 2, when: (P) => true },
      { name: 'sweep', w: 3, when: (P) => P.adx < 46 && P.ady < 50 },
      { name: 'pulse', w: 5, when: (P) => P.adx < 56 && this.hugT > 0.6 },   // anti-hug: fog burst + floor rings
      { name: 'summon', w: 1.4, phase: 2, when: () => this.minions.filter((m) => !m.dead).length < 2 },
    ];
    this.introDur = 2; this.facing = opts.facing ?? -1; this.corona = 0; this.hugT = 0;
  }
  introUpdate() { this.fade = sstep(0, 1.2, this.st); this.lamp = sstep(0.8, 1.8, this.st); }
  onPhase(p) { if (p === 3) this.setDark(true); }
  onDeath() { this.setDark(false); }
  setDark(on) {
    this.dark = on; const g = this.game, sc = this.scene, r = g.renderer;
    if (g.setDarkness) { g.setDarkness(on); return; }
    if (!sc || !r) return;
    if (on && !this._saved) {
      this._saved = { env: sc.env, lights: sc.lights.map((l) => l.base) };
      const e = sc.env;
      r.setEnvironment({ ...e, ambient: { ...(e.ambient || {}), strength: 0.025 }, sky: { ...(e.sky || {}), stops: ['#010102', '#020304', '#030506'], glow: null }, layers: [], front: [], godrays: null, halo: 0.6 });
      sc.lights.forEach((l) => { l.base *= 0.03; });
    } else if (!on && this._saved) {
      r.setEnvironment(this._saved.env); sc.lights.forEach((l, i) => { l.base = this._saved.lights[i]; }); this._saved = null;
    }
  }
  idleMove(dt, P, locked) {
    const b = this.body;
    if (!locked && P && this.state === 'idle' && P.adx > 6) this.facing = P.side;
    // float: hover above the floor, drift to keep a duel distance
    let vx = 0;
    if (!locked && P && this.state === 'idle') { if (P.adx < 60) vx = -P.side * 20; else if (P.adx > 150) vx = P.side * 24; }
    b.vx += (vx - b.vx) * Math.min(1, dt * 3);
    const ty = this.hover - b.h + Math.sin(this.t * 1.4) * 3 - (this.state === 'summon' ? 6 : 0);
    b.vy = (ty - b.y) * 3;
    this.flyPhysics(dt, this.scene);
    if (this.state === 'idle' || this.state === 'recover') { this.raise += (0 - this.raise) * Math.min(1, dt * 5); this.swingA += (0 - this.swingA) * Math.min(1, dt * 5); this.lamp += ((this.dark ? 0.25 : 1) - this.lamp) * Math.min(1, dt * 4); this.eyes += (1 - this.eyes) * Math.min(1, dt * 4); }
    if (this.state === 'transition') { this.raise = 1; this.eyes = 2.5; this.lamp = this.phase === 3 ? 1 - sstep(0, 1.2, this.st) * 0.75 : 2; }
    if (this.state === 'stagger') { this.fade = Math.random() < 0.2 ? 0.6 : 1; this.lamp = 0.3; }
    this.minions = this.minions.filter((m) => !m.dead);
    this.corona += dt;
    this.hugT = P && P.adx < 56 && P.ady < 60 ? this.hugT + dt : Math.max(0, this.hugT - dt * 2);
    const Pp = this.particles;
    if (Pp && this.fade > 0.3 && Math.random() < dt * 10) Pp.emit('steam', this.cx + (Math.random() - 0.5) * 16, this.feetY - 2, 1, { color: ['#1e423a', '#326a5c', '#4f9480'], vy: [-6, 6], vx: [-14, 14], size: [3, 5], life: [0.8, 1.4], pass: 'world', dither: true });
  }
  startMove(m, P) {
    this.mv = { aim: P ? [P.x, P.y] : [this.cx + this.facing * 100, this.feetY], hit: false };
    if (m === 'beam') this.sfx('keeper_charge', 'pickup');
    if (m === 'teleport') this.sfx('keeper_fade', 'dash');
    if (m === 'sweep') this.sfx('keeper_staff', 'door');
    if (m === 'summon') this.sfx('keeper_call', 'door');
    if (m === 'pulse') this.sfx('keeper_charge', 'door');
  }
  cancelMove() { this.beams = null; this.fade = 1; this.burstT = 0; }
  updateMove(dt, scene, P) {
    const st = this.st, sp = this.speedMul, m = this.mv;
    this.idleMove(dt, P, true);
    if (this.state === 'beam') {
      const t1 = 0.6 / sp, t2 = t1 + 0.9;
      if (st < t1) { this.raise = sstep(0, 0.3, st); this.lamp = (this.dark ? 0.6 : 1.4) + (Math.floor(st * 14) % 2) * 0.8; this.eyes = 2.4; if (P) { m.aim = [P.x, P.y]; this.facing = P.side; } }
      else if (st < t2) {
        if (!this.beams) {
          this.sfx('keeper_beam', 'dash');
          const [lx, ly] = this.lanternWorld(), base = Math.atan2(m.aim[1] - ly, m.aim[0] - lx);
          const angs = this.phase >= 2 ? [base - 0.28, base, base + 0.28] : [base];
          this.beams = angs.map((a) => { const h = scene.physics.raycast(lx, ly, Math.cos(a), Math.sin(a), 420); return { x0: lx, y0: ly, x1: h.x, y1: h.y }; });
          for (const bm of this.beams) this.particles && this.particles.emit('spark', bm.x1, bm.y1, 10, { color: ['#c8ffff', '#7ff2ff'] });
        }
        this.lamp = 2.4;
      } else { this.beams = null; this.endMove(0.9, 0.5); }
    } else if (this.state === 'teleport') {
      if (st < 0.5) { this.fade = 1 - st / 0.5; if (!m.dest && st > 0.4) m.dest = this.pickDest(P, scene); }
      else if (st < 1.0) {
        this.fade = 0; if (!m.dest) m.dest = this.pickDest(P, scene);
        if (this.particles && Math.random() < dt * 30) this.particles.emit('steam', m.dest[0] + (Math.random() - 0.5) * 20, m.dest[1] - Math.random() * 40, 1, { color: ['#326a5c', '#4f9480', '#7cc0a8'], vx: [-20, 20], vy: [-20, 10], pass: 'world' });
        if (!m.moved && st > 0.75) { m.moved = true; const b = this.body; b.x = Math.round(m.dest[0] - b.w / 2); b.y = Math.round(m.dest[1] - b.h); this.prev.x = b.x; this.prev.y = b.y; this.hover = m.dest[1]; if (P) this.facing = Math.sign(P.x - this.cx) || 1; }
      } else if (st < 1.5) { this.fade = (st - 1.0) / 0.5; }
      else { this.fade = 1; if (P) { this.facing = P.side; m.aim = [P.x, P.y]; } this.endMove(0.3, 0.15); }
    } else if (this.state === 'sweep') {
      const t1 = 0.45 / sp;
      if (st < t1) { this.swingA = -sstep(0, 1, st / t1); this.eyes = 2.2; }
      else if (st < t1 + 0.2) { if (st - dt < t1) this.sfx('keeper_swing', 'slash'); this.swingA = lerp(-1, 1.2, (st - t1) / 0.2); }
      else this.endMove(0.7, 0.5);
    } else if (this.state === 'pulse') { // 0.5 s: robe gathers, eyes + lantern flicker -> fog burst (shove) + 2 floor rings
      const t1 = 0.5 / sp;
      if (st < t1) { this.raise = sstep(0, t1, st) * 0.5; this.eyes = 2.4; this.lamp = 0.6 + (Math.floor(st * 16) % 2) * 0.8;
        if (this.particles && Math.random() < dt * 40) { const a = Math.random() * PI * 2; this.particles.emit('steam', this.cx + Math.cos(a) * 30, this.feetY - 16 + Math.sin(a) * 18, 1, { color: ['#326a5c', '#7cc0a8'], vx: [-Math.cos(a) * 60, -Math.cos(a) * 40], vy: [-Math.sin(a) * 40, -Math.sin(a) * 20], pass: 'world' }); } }
      else if (!m.hit) {
        m.hit = true; this.sfx('keeper_burst', 'slash'); this.burstT = 0.18; this.hugT = 0;
        const fy = this.hover + 8; for (const d of [-1, 1]) this.shockwave(this.cx + d * 10, fy, d, 170, { h: 12, life: 0.9, pcolor: ['#326a5c', '#7cc0a8'] });
        this.particles && this.particles.emit('steam', this.cx, this.feetY - 10, 24, { spread: 26, color: ['#326a5c', '#4f9480', '#7cc0a8'], pass: 'world' });
      } else if (st > t1 + 0.9) this.endMove(0.5, 0.4);
      if (this.burstT > 0) this.burstT -= dt;
    } else if (this.state === 'summon') {
      this.raise = Math.min(1, this.raise + dt * 4); this.lamp = this.dark ? 0.8 : 1.8; this.eyes = 2;
      if (st > 0.7 / sp && !m.hit) {
        m.hit = true; this.sfx('keeper_summon', 'death');
        for (const s of [-1, 1]) {
          const x = clamp((P ? P.x : this.cx) + s * 60, 40, (scene.map ? scene.map.pw : 900) - 40);
          const w = new FogWraith(this.gl, x, this.hover - 4, this.game, {}); w.fade = 0; w.setState('fadein');
          scene.addEntity(w); this.minions.push(w);
          this.particles && this.particles.emit('steam', x, this.hover - 14, 14, { spread: 10, color: ['#326a5c', '#7cc0a8'], pass: 'world' });
        }
      }
      if (st > 1.3) this.endMove(0.8, 0.5);
    }
  }
  pickDest(P, scene) {
    const W = scene && scene.map ? scene.map.pw : 900;
    const px = P ? P.x : this.cx;
    let side = Math.random() < 0.5 ? -1 : 1; let x = px + side * (90 + Math.random() * 50);
    if (x < 40 || x > W - 40) { side = -side; x = px + side * (90 + Math.random() * 50); }
    return [clamp(x, 40, W - 40), this.home.y];
  }
  lanternWorld() { const L = this.lanternLocal(); return this.wb(L[0], L[1]); }
  lanternLocal() {
    const r = this.raise, sw = this.swingA;
    const hand = [8 + r * 4 + sw * 4, -27 - r * 10 + Math.abs(sw) * 2];
    const a = -PI / 2 + 0.2 + sw * 0.9 - r * 0.25;
    return [hand[0] + Math.cos(a) * 26, hand[1] + Math.sin(a) * 26, hand, a];
  }
  get tangible() { return this.fade > 0.6; }
  boxes() { if (!this.tangible) return []; const b = this.body; return [{ x: b.x, y: b.y, w: b.w, h: b.h - 8 }]; }
  hitBoxes() {
    const out = [];
    if (this.beams) for (const bm of this.beams) {
      const n = Math.ceil(Math.hypot(bm.x1 - bm.x0, bm.y1 - bm.y0) / 10);
      for (let i = 1; i <= n; i++) { const f = i / n; out.push({ x: lerp(bm.x0, bm.x1, f) - 5, y: lerp(bm.y0, bm.y1, f) - 5, w: 10, h: 10, damage: 1, kind: 'beam' }); }
    }
    if (this.state === 'sweep' && this.swingA > -0.6 && this.st < 0.45 / this.speedMul + 0.2) { const b = this.body, fy = this.hover + 8; out.push({ x: this.facing > 0 ? b.x + b.w - 4 : b.x - 28, y: b.y + 4, w: 32, h: 32, damage: 1, kind: 'staff' }, { x: b.x - 4, y: b.y + 20, w: b.w + 8, h: fy - b.y - 20, damage: 1, kind: 'staff' }); }
    if (this.burstT > 0) { const b = this.body, fy = this.hover + 8; out.push({ x: b.x - 26, y: b.y - 4, w: b.w + 52, h: fy - b.y + 4, damage: 1, kind: 'burst' }); }
    if (this.tangible) { const b = this.body; out.push({ x: b.x + 3, y: b.y + 6, w: b.w - 6, h: b.h - 16, damage: 1, kind: 'contact' }); }
    return out;
  }
  // ------------------------------------------------------------ rendering
  paint(P) {
    // ~50 px stooped bearded elder (2x Wren); staff-lantern held above the head; fog robe tongues.
    const t = this.q(this.t, 10), [lx, ly, hand, sa] = this.lanternLocal();
    const tx = (s) => ({ tex: [ROBE.slice(1), 0.3, 0.3, s], pillow: 0.5 });
    const cor = (front, b) => { for (let i = 0; i < 4; i++) { const a = this.corona * 0.5 + i * PI / 2; if ((Math.sin(a) > 0.2) !== front) continue; this.miniLantern(P, Math.round(Math.cos(a) * 16 - 4), Math.round(-48 + Math.sin(a) * 4 - (i % 2) * 4), b); } };
    cor(false, 0.5);
    // fog robe: 4 tapering tongues trailing back (dithered off in post)
    const FOG = PAL.fog.slice(0, 4);
    for (let k = 0; k < 4; k++) {
      const x0 = 7 - k * 5, sw = Math.round(Math.sin(t * 2.4 + k * 1.7) * 1.5), tipX = x0 - 5 - k * 1.5 + sw, tipY = -1 - (k % 2) * 3;
      P.poly([[x0 + 2, -16], [x0 - 4, -16], [tipX, tipY]], k % 2 ? ROBE.slice(0, 4) : FOG, { tex: [ROBE, 0.4, 0.3, 4] });
    }
    // back arm: gaunt reaching claw
    const bh = [-9 - this.raise * 3, -23 - this.raise * 10];
    P.capsule(-4, -36, bh[0], bh[1] + 4, 2.2, 1.8, ROBE.slice(0, 4), { edge: true });
    for (let k = -1; k <= 1; k++) P.line(bh[0], bh[1] + 5, bh[0] - 2 + k * 1.5, bh[1] + 9, PAL.skin[1]);
    // robe body (stooped: shoulders pushed forward)
    P.poly([[-6, -38], [4, -40], [8, -34], [9, -24], [9, -15], [5, -12], [-7, -12], [-10, -17], [-9, -28], [-8, -34]], ROBE, tx(4));
    for (let k = 0; k < 3; k++) P.line(-5 + k * 4, -33, -6 + k * 4.5, -14, ROBE[0]); // folds
    for (let k = 0; k < 5; k++) P.px(-8 + k * 3.5, -12 + (k % 2), ROBE[0]);        // ragged hem notches
    P.line(-4, -31, 6, -30, PAL.brass[2]); P.px(1, -30, PAL.brass[3]); P.px(1, -29, PAL.brass[1]); // chain + medallion
    // hood: peak pulled back, deep cowl forward over the face
    P.poly([[-7, -38], [-7, -44], [-5, -48], [-1, -50], [3, -49], [6, -46], [8, -41], [8, -37], [5, -35], [-5, -36]], ROBE, tx(5)); // blunt rounded cowl
    P.disc(4, -41, 2.8, 3.2, null, { flat: [12, 9, 9] });            // cowl shadow
    P.rect(4, -44, 3, 5, PAL.skin.slice(1, 4), {});                 // gaunt face (profile)
    P.px(7, -42, PAL.skin[2]); P.px(7, -41, PAL.skin[1]); P.px(4, -44, PAL.skin[0]); P.px(5, -40, PAL.skin[0]); // nose, brow, cheek hollow
    const ek = this.eyes, ec = EMI.cyanCore.map((v) => Math.min(255, v * 0.55 * ek));
    P.px(6, -42, EMI.cyanCore, { e: ec });
    // pale beard wedge (5 px wide at the chin, tapering to a point at the chest), 2 strand shades
    P.poly([[3, -40], [8, -40], [7, -35], [5, -29 + Math.round(Math.sin(t * 2) * 0.6)], [3, -34]], BEARD.slice(1), { n: [0.2, -0.2] });
    P.line(5, -39, 5, -32, BEARD[0]); P.px(7, -39, BEARD[3]); P.px(6, -37, BEARD[3]);
    // front arm + staff + lantern
    P.capsule(4, -36, hand[0], hand[1], 2.2, 1.8, ROBE, { edge: true });
    const [s0x, s0y] = [hand[0] - Math.cos(sa) * 26, hand[1] - Math.sin(sa) * 26];
    P.capsule(s0x, s0y, lx, ly + 2, 1, 1, ramp('#1a120c', '#2e2016', '#463020', '#5e4430'), {});
    P.disc(hand[0], hand[1], 1.6, 1.6, PAL.skin, {});
    this.lantern(P, lx, ly);
    cor(true, 0.8);
  }
  lantern(P, x, y) {
    const L = this.lamp, dark = this.dark;
    const flame = dark ? [90, 60, 120] : EMI.cyan, core = dark ? [150, 110, 170] : EMI.cyanCore, k = clamp(L, 0, 2.4) * (dark ? 0.4 : 0.6);
    P.rect(x - 3, y - 3, 6, 6, null, { flat: flame.map((v) => v * 0.45), e: flame.map((v) => Math.min(255, v * k * 0.4)) });
    P.rect(x - 1, y - 2, 2, 4, null, { flat: flame, e: flame.map((v) => Math.min(255, v * k)) });
    P.px(x, y, core, { e: core.map((v) => Math.min(255, v * k)) });
    const iron = PAL.ironDark;
    for (const dx of [-3, 3]) P.line(x + dx, y - 4, x + dx, y + 3, iron[3]);
    P.line(x - 3, y - 4, x + 3, y - 4, iron[2]); P.line(x - 4, y + 4, x + 4, y + 4, iron[2]);
    P.poly([[x - 2, y - 5], [x + 2, y - 5], [x, y - 8]], iron, {}); P.px(x, y - 9, iron[4]);
  }
  miniLantern(P, x, y, b) {
    const dark = this.dark, c = dark ? [70, 50, 90] : EMI.cyan;
    P.line(x, y - 6, x, y - 3, PAL.ironDark[3]);
    P.rect(x - 1, y - 3, 2, 3, null, { flat: c.map((v) => v * 0.8), e: c.map((v) => v * 0.5 * b * (dark ? 0.4 : 1)) });
    P.px(x - 1, y - 3, PAL.ironDark[3]); P.px(x + 1, y - 3, PAL.ironDark[3]); P.px(x, y + 1, PAL.ironDark[3]);
  }
  post(pc) {
    const f = this.fade, coy = this.coy;
    ditherMask(pc, (x, y) => {
      const i = y * pc.w + x;
      if (pc.emissive[i * 3 + 1] > 120 && f > 0.1) return 1;
      const tail = clamp((y - (coy - 14)) / 10);
      return clamp(f * (1 - tail * 0.9));
    });
  }
  drawLights(r) {
    if (this.gone || this.fade < 0.05) return;
    const [lx, ly] = this.lanternLocal(), L = this.lamp, dark = this.dark;
    this.light(r, lx, ly, dark ? [0.4, 0.3, 0.6] : [0.55, 0.95, 1], dark ? 22 : 54 + L * 20, (dark ? 0.2 : 0.3 + L * 0.22) * this.fade, { halo: dark ? 0.15 : 0.2, z: 24, shadow: !dark });
    if (this.eyes > 1.5) this.light(r, 6, -42, [0.8, 1, 1], 12, 0.3 * (this.eyes - 1), { halo: 0.3, z: 10 });
    if (this.beams) for (const bm of this.beams) {
      const dx = bm.x1 - bm.x0, dy = bm.y1 - bm.y0, d = Math.hypot(dx, dy) || 1;
      safeLight(r, { x: bm.x0, y: bm.y0, color: [0.7, 1, 1], radius: d + 30, intensity: 0.9, z: 24, type: 'spot', dir: [dx / d, dy / d], cone: 0.08, halo: 0.08, shadow: false });
      safeLight(r, { x: bm.x1, y: bm.y1, color: [0.7, 1, 1], radius: 30, intensity: 0.9, z: 8, halo: 0.3 });
    }
  }
  drawExtra(r) {
    super.drawExtra(r);
    if (this.beams) for (const bm of this.beams) {
      const n = Math.ceil(Math.hypot(bm.x1 - bm.x0, bm.y1 - bm.y0) / 2);
      for (let i = 0; i <= n; i++) { const f = i / n; r.rect(Math.round(lerp(bm.x0, bm.x1, f)) - 1, Math.round(lerp(bm.y0, bm.y1, f)) - 1, 3, 3, [0.75, 1, 1, 0.9], { pass: 'front', z: 70, emissive: 2.4 }); }
    }
  }
}
