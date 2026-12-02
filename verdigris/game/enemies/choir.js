// game/enemies/choir.js — The Choir Engine (boss B): a pipe-organ machine built into the vault wall
// (~230x165 px): tiers of verdigris pipes, three arched bellows columns whose glowing cyan cores are the
// weak points (the ONLY hurt boxes), a row of singing stone faces with cyan eyes/mouths, a glowing cyan
// keyboard console (a two-step platform the player climbs to reach the cores). 55 HP (mid boss).
//   columns : pipes on the vault ceiling fire scalding steam columns in patterns (alternate / sweep /
//             gap-near-player). Telegraph 0.6 s: nozzle glows + mist drips + hiss, then 0.7 s column.
//   rings   : the great face sings (mouth opens, eyes flare 0.6 s) -> expanding sound ring with a gap
//             either at floor level (stay down) or jump height (jump); faces light low/high to tell which.
//   stones  : (phase 2+) dust trickles 0.6 s -> masonry falls from the vault.
// Phase 2/3 crack a bellows (steam leak), patterns speed up, rings come in pairs in phase 3.
//   (x, y) = bottom-centre; put it against the right wall of a wide arena with a ceiling
//   (opts.wall = 'west' mirrors the arena logic for a machine on the LEFT wall: open floor to the east).

import { Boss } from './boss.js';
import { PAL, EMI, PI, sstep, lerp, clamp, ramp, safeLight } from './base.js';

const VERD = PAL.verd, STONE = ramp('#0c1210', '#16201c', '#22302a', '#30423a', '#42584c', '#587060');
const COIL = ramp('#1a0e08', '#341c10', '#52301a', '#704424', '#8e5c34');
const CORES = [{ x: 0, y: -96, w: 26, h: 24 }, { x: -48, y: -90, w: 20, h: 20 }, { x: 48, y: -90, w: 20, h: 20 }];

export class ChoirEngine extends Boss {
  constructor(gl, x, y, game, opts = {}) {
    super(gl, x, y, game, opts, { id: 'choir', name: 'The Choir Engine', w: 220, h: 160, cw: 244, ch: 184, cox: 122, coy: 178, hp: 72, embers: 45, gravity: 0, fps: 10, debrisStride: 2, contact: 0 });
    this.side = opts.wall === 'west' ? -1 : 1; // +1: machine on east wall, arena to the west
    this.facing = 1; this.sing = 0; this.eyes = this.display ? 1 : 0.2; this.breath = 0; this.cracked = [false, false, false]; this.faceCue = 0;
    this.moves = [
      { name: 'columns', w: 3 },
      { name: 'rings', w: 2.4 },
      { name: 'stones', w: 2, phase: 2 },
      { name: 'vent', w: 12, when: () => this.hugT > 0.5 },   // anti-hug: plinth/console steam blast over its own face
    ];
    this.hugT = 0;
    this.introDur = 1.8; this.canStagger = true;
  }
  mount(scene) {
    this.mounted = true;
    const ph = scene && scene.physics; if (!ph) return;
    const fx = this.cx, fy = this.feetY;
    ph.addPlatform({ x: fx - 108, y: fy - 14, w: 216, h: 6, oneway: true });   // plinth step
    ph.addPlatform({ x: fx - 46, y: fy - 40, w: 92, h: 6, oneway: true });    // keyboard console top
    const sd = this.side;
    const up = ph.raycast(fx - sd * 140, fy - 30, 0, -1, 400);
    this.ceilY = up.hit ? up.y : fy - 250;
    const far = ph.raycast(fx - sd * 120, fy - 30, -sd, 0, 900);
    this.arenaFar = far.hit ? far.x + sd * 8 : fx - sd * 460; // far edge of the open floor
  }
  introUpdate() { this.eyes = sstep(0.3, 1.6, this.st); }
  idleMove(dt, Pi) {
    if (!this.mounted) this.mount(this.scene);
    this.hugT = Pi && Math.abs(Pi.x - this.cx) < 78 ? this.hugT + dt : Math.max(0, this.hugT - dt * 2);
    this.breath += dt * (1 + (this.phase - 1) * 0.3);
    if (this.state === 'idle' || this.state === 'recover') { this.eyes += (1 - this.eyes) * Math.min(1, dt * 3); this.sing = Math.max(0, this.sing - dt * 3); this.faceCue = 0; }
    if (this.state === 'transition') { this.sing = 1; this.eyes = 1.5 + Math.sin(this.st * 25) * 0.5; }
    if (this.state === 'stagger') { this.eyes = Math.random() < 0.4 ? 0.1 : 0.6; this.sing = 0.3; }
    // cracked bellows leak steam
    const P = this.particles;
    if (P) this.cracked.forEach((c, i) => { if (c && Math.random() < dt * 8) { const [x, y] = this.wb(CORES[i].x, CORES[i].y - 18); P.emit('steam', x, y, 1, { vx: [-20, 20], vy: [-30, -10] }); } });
  }
  onPhase(p) { this.cracked[p === 2 ? 1 : 2] = true; this.game.shake && this.game.shake(0.6); const P = this.particles; if (P) { const i = p === 2 ? 1 : 2, [x, y] = this.wb(CORES[i].x, CORES[i].y); P.emit('spark', x, y, 20); P.emit('steam', x, y, 16, { spread: 10 }); } }
  get slots() { // steam column x positions across the open floor
    const sd = this.side, A = this.arenaFar ?? (this.cx - sd * 460), B = this.cx - sd * 116;
    const L = Math.min(A, B), R = Math.max(A, B), n = Math.max(4, Math.floor((R - L) / 34));
    const out = []; for (let i = 0; i < n; i++) out.push(L + 14 + i * (R - L - 28) / (n - 1)); return out;
  }
  startMove(m, P) {
    const sp = this.speedMul;
    if (m === 'columns') {
      const S = this.slots, pat = ['alt', 'sweep', 'gap'][Math.floor(Math.random() * 3)];
      this.sfx('choir_hiss', 'dash');
      const fire = (x, delay) => this.column(x, delay);
      if (pat === 'alt') { S.forEach((x, i) => { if (i % 2 === 0) fire(x, 0); }); S.forEach((x, i) => { if (i % 2) fire(x, 1.25 / sp); }); }
      else if (pat === 'sweep') { const dir = Math.random() < 0.5; S.forEach((x, i) => fire(x, (dir ? i : S.length - 1 - i) * 0.22 / sp)); }
      else { let k = 0, best = 1e9; S.forEach((x, i) => { const d = Math.abs(x - (P ? P.x : 0)); if (d < best) { best = d; k = i; } }); const g0 = clamp(k + (Math.random() < 0.5 ? 1 : -1), 0, S.length - 2); S.forEach((x, i) => { if (i !== g0 && i !== g0 + 1) fire(x, 0); }); }
      this.mvEnd = (pat === 'alt' ? 1.25 : pat === 'sweep' ? this.slots.length * 0.22 : 0) / sp + 1.4;
      this.faceCue = 0;
    } else if (m === 'rings') {
      this.ringsLeft = this.phase === 3 ? 2 : 1; this.ringT = 0; this.sfx('choir_inhale', 'door');
      this.gapLow = Math.random() < 0.5; this.faceCue = this.gapLow ? 1 : 2;
    } else if (m === 'stones') {
      this.sfx('choir_rumble', 'door'); this.game.shake && this.game.shake(0.3);
      const sd = this.side, A = (this.arenaFar ?? this.cx - sd * 460) + sd * 10, B = this.cx - sd * 112;
      const xs = [], px = P ? P.x : this.cx - sd * 200; for (let i = 0; i < 3 + this.phase; i++) xs.push(clamp(px + (i - 1.5) * 38 + (Math.random() - 0.5) * 16, Math.min(A, B), Math.max(A, B)));
      xs.forEach((x, i) => this.stone(x, i * 0.18));
      this.mvEnd = 2.2;
    } else if (m === 'vent') {
      this.hugT = 0; this.sfx('choir_hiss', 'dash'); this.vent(); this.mvEnd = 0.8 / sp + 0.5 + 0.2;
    }
  }
  updateMove(dt, scene, P) {
    this.idleMove(dt, P);
    const st = this.st;
    if (this.state === 'columns' || this.state === 'stones' || this.state === 'vent') { this.eyes = 1.3; if (st > this.mvEnd) this.endMove(0.8, 0.6); }
    else if (this.state === 'rings') {
      this.ringT += dt;
      const tele = 0.6 / this.speedMul;
      this.sing = sstep(0, tele, this.ringT); this.eyes = 1 + this.sing * 1.2;
      if (this.ringT > tele) { this.ring(this.gapLow); this.ringsLeft--; this.ringT = 0; this.gapLow = !this.gapLow; this.faceCue = this.gapLow ? 1 : 2; this.sfx('choir_sing', 'pickup'); if (this.ringsLeft <= 0) { this.faceCue = 0; this.endMove(1.4, 0.5); } }
    }
  }
  cancelMove() { this.hazards = this.hazards.filter((h) => h.kind === 'ring' || h.t > 0.5); }
  column(x, delay) {
    const self = this, top = (this.ceilY ?? this.feetY - 250), bot = this.feetY;
    this.addHazard({ x: x - 7, y: top, w: 14, h: bot - top, life: delay + 0.6 + 0.75, kind: 'steam', damage: 0, active: false,
      update(dt, h) {
        const tt = h.t - delay;
        h.active = tt > 0.6 && tt < 1.3; h.damage = h.active ? 1 : 0;
        if (tt > 0 && tt < 0.6 && self.particles && Math.random() < dt * 20) self.particles.emit('drip', x + (Math.random() - 0.5) * 6, top + 6, 1, { color: ['#bfeee4'] });
        if (h.active && self.particles && Math.random() < dt * 40) self.particles.emit('steam', x, lerp(top, bot, Math.random()), 1, { vx: [-14, 14], vy: [10, 40], life: [0.3, 0.6], pass: 'front' });
        if (tt > 0.6 && tt - dt <= 0.6) self.sfx('choir_jet', 'dash');
      },
      draw(r, h) {
        const tt = h.t - delay; if (tt < 0) return;
        r.rect(x - 4, top, 8, 5, [0.16, 0.26, 0.22, 1], { z: 6 }); // nozzle
        const glow = tt < 0.6 ? (Math.floor(tt * 12) % 2 ? 1 : 0.4) : 1;
        r.rect(x - 2, top + 5, 4, 2, [0.5, 1, 0.95, 1], { emissive: 2 * glow, z: 6 });
        if (tt < 0.6) { for (let y = top + 8; y < bot; y += 9) r.rect(x, y + Math.floor(tt * 40) % 9, 1, 2, [0.7, 0.95, 0.9, 0.7], { pass: 'front', z: 60, emissive: 0.4 }); return; }
        const a = tt < 1.3 ? 1 : clamp(1 - (tt - 1.3) / 0.15);
        const w = 12 + Math.round(Math.sin(h.t * 30) * 1);
        r.rect(x - w / 2, top + 6, w, bot - top - 6, [0.82, 0.96, 0.92, 0.55 * a], { pass: 'front', z: 60, emissive: 0.5 });
        r.rect(x - 3, top + 6, 6, bot - top - 6, [0.95, 1, 1, 0.8 * a], { pass: 'front', z: 61, emissive: 0.9 });
      },
      light(r) { const tt = this.t - delay; if (tt > 0.6 && tt < 1.3) safeLight(r, { x, y: (top + bot) / 2, color: [0.7, 1, 0.95], radius: 60, intensity: 0.5, z: 20, halo: 0.6 }); },
    });
  }
  // Anti-hug vent: 0.8 s telegraph (plinth grilles + face eyes flicker, hissing drips) -> 0.5 s steam blast
  // covering the machine front from the floor to the core shelf. Back off to dodge.
  vent() {
    const self = this, sp = this.speedMul, tele = 0.8 / sp, fy = this.feetY, x0 = this.cx - 86, W = 172, top = fy - 112;
    this.addHazard({ x: x0, y: top, w: W, h: fy - top, life: tele + 0.55, kind: 'vent', damage: 0, active: false,
      update(dt, h) {
        const tt = h.t; h.active = tt > tele && tt < tele + 0.5; h.damage = h.active ? 1 : 0;
        if (tt > tele && tt - dt <= tele) { self.sfx('choir_jet', 'dash'); self.game.shake && self.game.shake(0.2); }
        const P = self.particles; if (!P) return;
        if (tt < tele && Math.random() < dt * 30) P.emit('drip', x0 + Math.random() * W, fy - 14, 1, { color: ['#bfeee4'] });
        if (h.active && Math.random() < dt * 90) P.emit('steam', x0 + Math.random() * W, fy - 4 - Math.random() * 30, 1, { vx: [-20, 20], vy: [-120, -60], life: [0.3, 0.6], pass: 'front' });
      },
      draw(r, h) {
        const tt = h.t;
        if (tt < tele) { const on = Math.floor(tt * 12) % 2 ? 1 : 0.35; for (let x = 4; x < W; x += 12) r.rect(Math.round(x0 + x), fy - 13, 4, 2, [0.5, 1, 0.95, 1], { z: 8, emissive: 1.2 * on }); return; }
        const a = clamp(1 - (tt - tele - 0.4) / 0.15), ph = Math.floor(tt * 20) & 1;
        for (let x = 0; x < W; x += 2) { const hh = Math.round((fy - top) * (0.55 + 0.45 * Math.abs(Math.sin(x * 0.21 + tt * 9)))); if (((x >> 1) + ph) & 1) r.rect(Math.round(x0 + x), fy - hh, 2, hh, [0.82, 0.96, 0.92, 0.35 * a], { pass: 'front', z: 60, emissive: 0.3 }); }
      },
    });
  }
  ring(gapLow) {
    const self = this, [cx, cy] = this.wb(0, -54), floor = this.feetY, N = 28, sd = this.side;
    const gap = gapLow ? [floor - 26, floor + 4] : [floor - 78, floor - 38];
    this.addHazard({ x: cx, y: cy, w: 0, h: 0, life: 3.2, kind: 'ring', damage: 1, R: 10,
      update(dt, h) { h.R += dt * 110 * self.speedMul; },
      boxes(h) {
        const out = [];
        for (let i = 0; i < N; i++) {
          const a = PI * 0.5 + (i / (N - 1)) * PI, x = cx + sd * Math.cos(a) * h.R, y = cy + Math.sin(a) * h.R * 0.9;
          if (y > gap[0] && y < gap[1]) continue; if (y > floor + 2) continue;
          out.push({ x: x - 5, y: y - 5, w: 10, h: 10, damage: 1, kind: 'ring' });
        }
        return out;
      },
      draw(r, h) { // solid 2 px arc + 1 px #a8f0e8 leading edge + dithered trailing band
        const n = Math.ceil(h.R * PI / 1.5), a0 = clamp(h.life / 0.6);
        for (let i = 0; i <= n; i++) {
          const a = PI * 0.5 + (i / n) * PI, ca = sd * Math.cos(a), sa = Math.sin(a) * 0.9;
          const x = cx + ca * h.R, y = cy + sa * h.R;
          if ((y > gap[0] && y < gap[1]) || y > floor) continue;
          r.rect(Math.round(x) - 1, Math.round(y) - 1, 2, 2, [0.45, 0.95, 0.9, 0.95 * a0], { pass: 'front', z: 62, emissive: 1.1 });
          r.rect(Math.round(cx + ca * (h.R + 2)), Math.round(cy + sa * (h.R + 2)), 1, 1, [0.66, 0.94, 0.91, a0], { pass: 'front', z: 63, emissive: 1.6 });
          if (i & 1) r.rect(Math.round(cx + ca * (h.R - 4)), Math.round(cy + sa * (h.R - 4)), 1, 1, [0.35, 0.8, 0.75, 0.6 * a0], { pass: 'front', z: 61, emissive: 0.6 });
        }
      },
    });
  }
  stone(x, delay) {
    const self = this, top = (this.ceilY ?? this.feetY - 250) + 2, floor = this.feetY;
    this.addHazard({ x: x - 6, y: top, w: 12, h: 12, life: delay + 3, kind: 'stone', damage: 0, vy: 0,
      update(dt, h) {
        const tt = h.t - delay;
        if (tt < 0.6) { h.damage = 0; if (tt > 0 && self.particles && Math.random() < dt * 25) self.particles.emit('dust', x + (Math.random() - 0.5) * 8, top + 2, 1, { vy: [20, 60], gravity: 200 }); return; }
        h.damage = 1; h.vy = (h.vy || 0) + 700 * dt; h.y += h.vy * dt;
        if (h.y + 12 >= floor) { h.life = 0; self.sfx('choir_stone', 'land'); self.game.shake && self.game.shake(0.12); const P = self.particles; if (P) { P.emit('dust', x, floor - 2, 10, { spread: 5 }); P.emit({ life: [0.5, 1], size: 2, vx: [-60, 60], vy: [-120, -40], gravity: 500, color: ['#30423a', '#42584c', '#22302a'], fade: true }, x, floor - 4, 6); } }
      },
      draw(r, h) { if (h.t - delay < 0.6) return; r.rect(Math.round(h.x), Math.round(h.y), 12, 10, [0.17, 0.24, 0.21, 1], { z: 9, occluder: true }); r.rect(Math.round(h.x) + 1, Math.round(h.y), 10, 2, [0.3, 0.4, 0.34, 1], { z: 9 }); r.rect(Math.round(h.x) + 2, Math.round(h.y) + 9, 9, 1, [0.08, 0.1, 0.09, 1], { z: 9 }); },
    });
  }
  boxes() { return CORES.map((c) => { const [x, y] = this.wb(c.x, c.y); return { x: x - c.w / 2, y: y - c.h / 2, w: c.w, h: c.h, weak: true }; }); }
  hitBoxes() { return []; }
  drawHazardLights(r) { for (const h of this.hazards) h.light && h.light(r); }
  // ------------------------------------------------------------ rendering
  paint(P) {
    const T = (s, a = 0.25) => ({ tex: [STONE, a, 0.2, s] });
    // back pipe tiers (symmetric organ fan)
    const pipe = (x, top, bot, r, shade = 0) => {
      P.capsule(x, top, x, bot, r, r, shade ? VERD.slice(0, 5) : VERD, { edge: true, tex: [PAL.rustDark, 0.12, 0.3, Math.abs(x) + 3] });
      P.rect(x - r - 1, top - 1, r * 2 + 2, 3, VERD, { n: [0, -0.5] });
      P.line(x - r + 1, top + 4, x - r + 1, bot - 2, VERD[5]);
    };
    for (let i = 0; i < 14; i++) { const x = (i - 6.5) * 9, h = 162 - Math.abs(i - 6.5) * 6 + (i % 2 ? 8 : 0); pipe(x, -h, -100, 3.2, 1); }
    for (let i = 0; i < 10; i++) { const s = i < 5 ? -1 : 1, k = i % 5, x = s * (70 + k * 8), h = 132 - k * 9 + (k % 2) * 6; pipe(x, -h, -40, 3.4, 0); }
    // big side pipe bundles curving to the floor
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
      const x0 = s * (88 + k * 7); P.capsule(x0, -110 + k * 10, x0 + s * 6, -20, 4.5, 5, COIL.map((c) => c.map((v) => v * 0.9)), { edge: true, tex: [VERD, 0.25, 0.25, k + 9] });
      P.capsule(x0 + s * 6, -20, x0 + s * 16, -2, 5, 5.5, COIL, { edge: true });
    }
    // bellows arches + coils (+ cores)
    const breathe = Math.sin(this.breath * 2.2);
    const bellows = (i, cx, top, w) => {
      const bot = -70;
      P.poly([[cx - w / 2 - 4, bot], [cx - w / 2 - 4, top + w / 2], [cx, top - 3], [cx + w / 2 + 4, top + w / 2], [cx + w / 2 + 4, bot]], VERD, { pillow: 0.6, ...T(i + 30, 0.2) });
      P.poly([[cx - w / 2, bot], [cx - w / 2, top + w / 2 + 2], [cx, top + 2], [cx + w / 2, top + w / 2 + 2], [cx + w / 2, bot]], null, { flat: [10, 8, 6], n: [0, 0] });
      const n = Math.floor((bot - top - 8) / 4.5), sq = this.cracked[i] ? 0 : breathe;
      for (let k = 0; k < n; k++) { // ribbed leather pleats: lit top edge, dark crease, mid face
        const y = Math.round(top + 8 + k * (4.5 + sq * 0.4)), ww = Math.round(w / 2 - 1 - (k === 0 ? 3 : 0) - (k % 2));
        P.rect(cx - ww, y, ww * 2, 3, COIL.slice(1, 4), { n: [0, -0.3] }); P.line(cx - ww, y, cx + ww - 1, y, COIL[4]); P.line(cx - ww - 1, y + 3, cx + ww, y + 3, COIL[0]);
      }
      const c = CORES[i], ek = this.cracked[i] ? 0.25 : 0.35 + 0.2 * (0.5 + 0.5 * breathe);
      const cw2 = c.w * 0.3, ch2 = c.h * 0.42; // faceted crystal heart caged in the coils
      P.poly([[cx, c.y + 2 - ch2], [cx + cw2, c.y + 2], [cx, c.y + 2 + ch2], [cx - cw2, c.y + 2]], null, { flat: [40, 150, 160], e: EMI.cyan.map((v) => v * ek * 0.7) });
      P.poly([[cx, c.y + 2 - ch2 * 0.6], [cx + cw2 * 0.45, c.y + 2], [cx, c.y + 2 + ch2 * 0.5], [cx - cw2 * 0.3, c.y + 2]], null, { flat: EMI.cyan, e: EMI.cyan.map((v) => v * ek) });
      P.px(cx - 1, c.y, EMI.cyanCore, { e: EMI.cyanCore.map((v) => v * ek) });
      for (let k = -1; k <= 1; k += 2) P.line(cx + k * (cw2 + 2), c.y - ch2, cx + k * (cw2 + 2), c.y + ch2 + 3, COIL[3]);
      if (this.cracked[i]) { P.line(cx - 4, c.y - 6, cx + 2, c.y + 8, [4, 4, 4]); P.line(cx + 2, c.y + 8, cx + 5, c.y + 2, [4, 4, 4]); }
    };
    bellows(1, -48, -128, 26); bellows(2, 48, -128, 26); bellows(0, 0, -156, 36);
    // face shelf + faces
    P.rect(-78, -70, 156, 6, STONE, { n: [0, -0.6], ...T(40) });
    const faces = [[-60, 7], [-40, 7], [-21, 7], [0, 11], [21, 7], [40, 7], [60, 7]];
    faces.forEach(([x, r], i) => {
      const big = i === 3, cy = big ? -50 : -48, ry = r * 1.3;
      P.disc(x, cy, r, ry, STONE, { ...T(50 + i, 0.3), bias: 0.05 });
      const low = this.faceCue === 1 && !big && (i < 3 ? 1 : 0), high = this.faceCue === 2 && !big && (i > 3 ? 1 : 0);
      const cue = low || high ? 1.8 : 0;
      const ek = clamp(this.eyes + cue * (Math.floor(this.t * 8) % 2 ? 1 : 0.5), 0, 2.4), ec = EMI.cyan.map((v) => Math.min(255, v * ek * 0.8));
      // weathered stone mask: straight brow ridge, narrow slit eyes, one thin mouth slit (no teeth)
      const ex = big ? 4 : 3, ey = Math.round(cy - ry * 0.25), ew = big ? 3 : 2;
      P.line(x - ex - 2, ey - 2, x + ex + 2, ey - 2, STONE[4]); P.line(x - ex - 2, ey - 1, x + ex + 2, ey - 1, STONE[1]);
      P.rect(x - ex - ew / 2, ey, ew, 1, null, { flat: EMI.cyan, e: ec }); P.rect(x + ex - ew / 2, ey, ew, 1, null, { flat: EMI.cyan, e: ec });
      const open = Math.round(big ? 1 + this.sing * 3 : 1 + this.sing * 1.5), mw = big ? 4 : 2, my = Math.round(cy + ry * 0.4);
      P.rect(x - mw - 1, my - 1, mw * 2 + 2, open + 2, STONE.slice(0, 2), {});
      P.rect(x - mw, my, mw * 2, open, null, { flat: EMI.cyan.map((v) => v * 0.6), e: ec.map((v) => Math.min(255, v * (0.6 + (big ? 1.4 : 0.6) * this.sing))) }); // mouth glows up during the ring telegraph
      P.px(x - 1, cy + ry * 0.05, STONE[1]); P.px(x - ex - 1, ey + 2, STONE[1]); P.px(x + ex + 1, ey + 3, STONE[1]); // nose shadow + cracks
      P.line(x, cy - ry * 0.1, x, cy + ry * 0.2, STONE[1]);
    });
    // console + keyboard
    P.rect(-50, -40, 100, 26, STONE, { pillow: 0.5, ...T(60) });
    P.rect(-40, -36, 80, 14, null, { flat: [8, 14, 12] });
    for (let row = 0; row < 3; row++) for (let k = -38 + row; k < 38; k += 2) {
      const lit = this.sing > 0.2 && (k * 7 + row + Math.floor(this.t * 10)) % 5 === 0 ? 2 : 1;
      P.px(k, -34 + row * 4, EMI.cyan, { e: EMI.cyan.map((v) => v * 0.45 * lit * clamp(this.eyes, 0.2, 1.4)) });
      P.px(k, -33 + row * 4, [30, 120, 120], { e: [10, 50, 50] });
    }
    P.rect(-50, -41, 100, 2, STONE.slice(2), { n: [0, -0.8] });
    // plinth
    P.rect(-112, -14, 224, 14, STONE, { n: [0, -0.2], ...T(70, 0.35) });
    for (let x = -108; x < 110; x += 12) P.line(x, -12, x, -1, STONE[0]);
    P.line(-112, -14, 112, -14, STONE[5]);
  }
  drawLights(r) {
    if (this.gone) return;
    const e = clamp(this.eyes, 0, 2.4);
    this.light(r, 0, -52, [0.5, 0.95, 1], 70 + this.sing * 30, 0.2 + e * 0.2, { halo: 0.25 + this.sing * 0.25, z: 40 });
    this.light(r, 0, -30, [0.5, 0.95, 1], 44, 0.15 * e + 0.08, { halo: 0.15, z: 20 });
    CORES.forEach((c, i) => this.light(r, c.x, c.y + 2, [0.55, 0.95, 1], 26, this.cracked[i] ? 0.18 : 0.4, { halo: 0.3, z: 20 }));
  }
}
