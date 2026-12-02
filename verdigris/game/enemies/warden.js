// game/enemies/warden.js — The Causeway Warden (boss A, ~135 px tall = 1/2 screen): colossal armoured
// automaton with a gothic tracery torso, a caged cyan lamp for a head, a bronze bell-hammer for a right
// arm, a gauntlet fist, chains swinging from the shoulders. 60 HP (fight ~60-70 s for a spacing player). Follows
// references/anim/warden-attack/NOTES.md:
//   slam  : wind-up back 0.35 s -> overhead hold 0.75 s (tremble, lamp brightens, rumble) -> 2-frame drop
//           -> floor shockwaves both ways (jump) + shake -> hammer planted 1.3 s: LAMP FLARE weak-point
//           window (white flare, then pulsing red: all damage x2, head box x3) -> drag back.
//           Phase 3: a quick second slam toward the player (follow-up, 0.3 s).
//   sweep : bell pulled back low 0.55 s (lamp flash + chain rattle) -> low horizontal sweep (jump it).
//   beam  : (phase 2+) lamp charges 0.6 s -> searing lamp beam sweeps along the floor toward the player.
//   stomp : (anti-hug, player < 50 px) 0.45 s boot lift + lamp flicker -> stomp, 2 short feet shockwaves.
//   phase 1 at range (> 170 px): walks at 40 px/s and may fire the beam.
// Weak point: only the HEAD hurtbox takes bonus damage (x3 in the slam window, when the Warden kneels and the
// head box drops to jump + up-slash height; x1.5 otherwise). Phases at 66% / 33% (deferred until the move
// ends). Stagger after 14 hits in 5 s (kneels, lamp flickers).

import { Boss } from './boss.js';
import { PAL, EMI, ik2, PI, sstep, lerp, clamp, ramp, safeLight } from './base.js';
import { VerletChain } from '../../engine/anim.js';

const SH = [30, -92];                       // hammer shoulder (local)
const L1 = 38, L2 = 58;                     // upper arm, fore+haft (to bell centre)
const POSES = { rest: [56, -20], back: [-38, -66], over: [-4, -176], plant: [66, -20], low: [-62, -30], sweepEnd: [70, -30] };
const toPolar = ([x, y]) => [Math.atan2(y - SH[1], x - SH[0]), Math.hypot(x - SH[0], y - SH[1])];
const fromPolar = ([a, d]) => [SH[0] + Math.cos(a) * d, SH[1] + Math.sin(a) * d];
function swing(p0, p1, f, dir = 0) { // interpolate in polar around the shoulder (arcs, not lines)
  let [a0, d0] = toPolar(p0), [a1, d1] = toPolar(p1);
  if (dir > 0 && a1 < a0) a1 += PI * 2; if (dir < 0 && a1 > a0) a1 -= PI * 2;
  if (!dir) { while (a1 - a0 > PI) a1 -= PI * 2; while (a1 - a0 < -PI) a1 += PI * 2; }
  return fromPolar([a0 + (a1 - a0) * f, d0 + (d1 - d0) * f]);
}
const BRONZE = PAL.bronze, BELL = ramp('#2a1c0e', '#4e3418', '#7a5426', '#a87a3a', '#cfa258', '#ecd090');

export class Warden extends Boss {
  constructor(gl, x, y, game, opts = {}) {
    super(gl, x, y, game, opts, { id: 'warden', name: 'The Causeway Warden', w: 60, h: 124, cw: 232, ch: 204, cox: 104, coy: 196, hp: 60, embers: 30, debrisStride: 2, fps: 12 });
    this.bell = POSES.rest.slice(); this.lamp = this.display ? 1 : 0; this.lampRed = 0; this.weak = 0; this.kneel = 0; this.breath = 0;
    this.chains = [-1, 1].map((s, i) => new VerletChain(12, 6, x + s * 26, y - 88, { damping: 0.96, iterations: 4, gravity: 360, seed: i * 5 }));
    this.moves = [
      { name: 'slam', w: 3, when: (P) => P.adx < 170 && P.adx > 34 },
      { name: 'sweep', w: 2.2, when: (P) => P.adx < 120 },
      { name: 'stomp', w: 4, when: (P) => P.adx < 50 },                     // anti-hug: feet shockwaves
      { name: 'beam', w: 1.5, when: (P, b) => b.phase === 1 && P.adx > 170 }, // phase-1 gap closer
      { name: 'beam', w: 2, phase: 2, when: (P) => P.adx > 50 },
    ];
    this.introDur = 1.6; this.beamT = 0; this.facing = opts.facing ?? -1;
  }
  introUpdate(dt) { this.lamp = sstep(0.2, 1.4, this.st) * (this.st > 0.5 && this.st < 0.7 ? 0.3 : 1); }
  idleMove(dt, P, locked) {
    const b = this.body; let vx = 0;
    if (!locked && P) {
      if (P.adx > 8 && P.side !== this.facing && this.state === 'idle') this.facing = P.side;
      if (P.adx > 110 && !this.wallAhead(this.facing, 4)) vx = this.facing * (P.adx > 170 ? 40 : 24);
    }
    const pv = b.x;
    this.walkPhysics(dt, this.scene, vx, 200);
    this.walking = Math.abs(b.x - pv) > 0.01 && this.state === 'idle';
    if (this.walking) { const s0 = this.stepPh || 0; this.stepPh = s0 + dt * 2.2; if (Math.floor(s0 / PI) !== Math.floor(this.stepPh / PI)) { this.sfx('warden_step', 'land'); this.game.shake && this.game.shake(0.12); this.particles && this.particles.emit('dust', this.cx + this.facing * (Math.floor(this.stepPh / PI) % 2 ? 16 : -16), this.feetY - 1, 6, { spread: 6 }); } }
    if (this.state === 'idle' || this.state === 'dormant' || this.state === 'intro' || this.state === 'transition' || this.state === 'stagger') this.bell = this.lerpBell(POSES.rest, dt * 6);
    if (this.state === 'transition') { this.lamp = 1.4 + Math.sin(this.st * 30) * 0.4; this.bell = swing(POSES.rest, POSES.over, sstep(0, 0.5, this.st) * (1 - sstep(1.1, 1.5, this.st))); }
    if (this.state === 'stagger') { this.kneel = Math.min(1, this.kneel + dt * 6); this.lamp = Math.random() < 0.3 ? 0.2 : 0.8; } else this.kneel = Math.max(0, this.kneel - dt * 3);
    this.kneelT = 0;
    if (this.state === 'idle') this.lamp += (1 - this.lamp) * Math.min(1, dt * 4);
    if (this.state === 'recover') this.recoverUpdate(dt, P);
    this.updateChains(dt);
  }
  lerpBell(p, k) { return [this.bell[0] + (p[0] - this.bell[0]) * Math.min(1, k), this.bell[1] + (p[1] - this.bell[1]) * Math.min(1, k)]; }
  startMove(m, P) {
    this.mv = { t: 0, from: this.bell.slice(), hit: false, x: P ? P.x : this.cx + this.facing * 80, follow: this.phase === 3 };
    if (m === 'slam') this.sfx('warden_windup', 'door');
    if (m === 'sweep') this.sfx('warden_chains', 'door');
    if (m === 'beam') this.sfx('warden_charge', 'pickup');
    if (m === 'stomp') this.sfx('warden_windup', 'door');
  }
  cancelMove() { this.smear = null; this.weak = 0; this.lampRed = 0; this.beamOn = false; this.sweeping = false; this.lift = 0; }
  updateMove(dt, scene, P) {
    const m = this.mv, st = this.st, sp = this.speedMul;
    this.idleMoveLocked(dt);
    if (this.state === 'slam') {
      const t1 = 0.35 / sp, t2 = t1 + 0.75 / sp, t3 = t2 + 0.12, t4 = t3 + 1.3;
      if (st < t1) { this.bell = swing(m.from, POSES.back, sstep(0, 1, st / t1)); this.lamp = 1.2; }
      else if (st < t2) { const tr = Math.round(Math.sin(st * 45)); this.bell = swing(POSES.back, POSES.over, sstep(0, 0.5, (st - t1) / (t2 - t1))); this.bell[0] += tr; this.lamp = 1.2 + 0.6 * ((st - t1) / (t2 - t1)); if (st - dt < t1) this.sfx('warden_rumble', 'door'); }
      else if (st < t3) { const f = Math.min(1, (st - t2) / 0.1); this.bell = swing(POSES.over, POSES.plant, f, 1); this.smear = [0.15, 0.35, 0.55].map((d) => swing(POSES.over, POSES.plant, Math.max(0, f - d), 1)); }
      else if (st < t4) {
        this.bell = POSES.plant.slice(); this.smear = null;
        if (!m.hit) { m.hit = true; this.impact(); }
        const w = st - t3; this.weak = 1; this.kneelT = 1; this.lamp = w < 0.25 ? 1.8 : 1.3; this.lampRed = w < 0.25 ? 0 : 0.6 + 0.4 * Math.sin(w * 14);
        if (m.follow && w > 0.35) { this.weak = 0; this.lampRed = 0; this.mv = { t: 0, from: this.bell.slice(), hit: false, follow: false }; this.setState('slam2'); this.sfx('warden_windup', 'door'); return; }
      } else { this.weak = 0; this.lampRed = 0; this.endMove(0.6, 0.6); this.recoverFrom = this.bell.slice(); }
    } else if (this.state === 'slam2') { // quick follow-up (phase 3)
      if (st < 0.3) { this.bell = swing(m.from, POSES.over, sstep(0, 1, st / 0.3), -1); this.lamp = 2; }
      else if (st < 0.4) { const f = (st - 0.3) / 0.1; this.bell = swing(POSES.over, POSES.plant, f, 1); this.smear = [0.15, 0.35, 0.55].map((d) => swing(POSES.over, POSES.plant, Math.max(0, f - d), 1)); }
      else if (st < 1.6) { this.bell = POSES.plant.slice(); this.smear = null; if (!m.hit) { m.hit = true; this.impact(); } const w = st - 0.4; this.weak = 1; this.kneelT = 1; this.lamp = w < 0.25 ? 1.8 : 1.3; this.lampRed = w < 0.25 ? 0 : 0.6 + 0.4 * Math.sin(w * 14); }
      else { this.weak = 0; this.lampRed = 0; this.endMove(0.6, 0.6); this.recoverFrom = this.bell.slice(); }
    } else if (this.state === 'sweep') {
      const t1 = 0.55 / sp, t2 = t1 + 0.3;
      if (st < t1) { this.bell = swing(m.from, POSES.low, sstep(0, 1, st / (t1 * 0.6))); this.lamp = Math.floor(st * 10) % 2 ? 2.2 : 1; }
      else if (st < t2) { if (st - dt < t1) this.sfx('warden_sweep', 'slash'); this.bell = swing(POSES.low, POSES.sweepEnd, sstep(0, 1, (st - t1) / 0.3), -1); this.bell[1] = Math.min(this.bell[1], -18); this.sweeping = true; this.lamp = 1.4; }
      else { this.sweeping = false; this.endMove(0.9, 0.5); this.recoverFrom = this.bell.slice(); }
    } else if (this.state === 'stomp') { // 0.45 s telegraph (body rises, front boot lifts, lamp flickers) -> stomp
      const t1 = 0.45 / sp;
      if (st < t1) { this.lift = sstep(0, 1, st / t1); this.lamp = Math.floor(st * 12) % 2 ? 1.8 : 1; }
      else if (st < t1 + 0.16) { this.lift = 0; if (!m.hit) { m.hit = true; this.stompImpact(); } this.stompBox = true; }
      else { this.stompBox = false; this.endMove(0.7, 0.4); }
    } else if (this.state === 'beam') {
      const t1 = 0.6 / sp, t2 = t1 + 1.4;
      this.bell = this.lerpBell(POSES.rest, dt * 6);
      if (st < t1) { this.lamp = 1.2 + st * 3 + (Math.floor(st * 16) % 2) * 0.5; this.beamOn = false; this.beamX = this.cx + this.facing * 30; }
      else if (st < t2) {
        if (st - dt < t1) this.sfx('warden_beam', 'dash');
        this.beamOn = true; this.lamp = 3;
        const f = (st - t1) / (t2 - t1), far = P ? clamp(Math.abs(P.x - this.cx) + 60, 90, 300) : 220;
        this.beamX = this.cx + this.facing * lerp(24, far, sstep(0, 1, f));
        if (this.particles && Math.random() < 0.6) this.particles.emit('spark', this.beamX, this.feetY - 2, 2, { color: ['#c8ffff', '#7ff2ff'], vy: [-120, -30] });
      } else { this.beamOn = false; this.endMove(1.0, 0.5); }
    }
  }
  stompImpact() {
    const fy = this.feetY, b = this.body;
    for (const d of [-1, 1]) this.shockwave(this.cx + d * (b.w / 2 + 2), fy, d, 200, { life: 0.45, h: 12 });
    this.game.shake && this.game.shake(0.45); this.game.hitstop && this.game.hitstop(3); this.sfx('warden_slam', 'land');
    this.particles && this.particles.emit('dust', this.cx, fy - 2, 18, { spread: b.w / 2, vx: [-80, 80], vy: [-60, -10] });
  }
  idleMoveLocked(dt) {
    const b = this.body; this.walking = false; this.walkPhysics(dt, this.scene, 0, 400); this.updateChains(dt);
    // weak window: kneel forward so the head is reachable with a jump + up-slash
    this.kneel = this.kneelT ? Math.min(1, this.kneel + dt * 8) : Math.max(0, this.kneel - dt * 3);
    this.kneelT = 0;
  }
  recoverUpdate(dt) { this.bell = this.lerpBell(POSES.rest, dt * 2.5); this.lamp += (1 - this.lamp) * Math.min(1, dt * 4); }
  impact() {
    const [bx] = this.wb(POSES.plant[0], 0), fy = this.feetY;
    this.shockwave(bx, fy, 1, 160 * this.speedMul); this.shockwave(bx, fy, -1, 160 * this.speedMul);
    this.game.shake && this.game.shake(0.6); this.game.hitstop && this.game.hitstop(4);
    this.sfx('warden_slam', 'land');
    const P = this.particles;
    if (P) { P.emit('dust', bx, fy - 2, 24, { spread: 14, vx: [-90, 90], vy: [-70, -10] }); P.emit('spark', bx, fy - 6, 12, {}); P.emit('steam', bx, fy - 4, 10, { spread: 16, vy: [-40, -10], color: ['#9ac8bc', '#d0f4ea'] }); }
  }
  updateChains(dt) {
    for (const [i, c] of this.chains.entries()) {
      const [x, y] = this.wb(i ? 40 : -42, -90 + this.kneel * 17);
      c.pin(0, x, y);
      c.update(dt, [-this.body.vx * 20, 0], this.t);
    }
  }
  displayUpdate(dt) { this.t += 0; this.updateChains(dt); this.lamp = 1; }
  dumpInfo() { return { cool: this.cool, chain: this.chains[0].pts.slice(0, 3).map((p) => [Math.round(p.x), Math.round(p.y)]), mv: this.lastMove, bell: this.bell.map(Math.round) }; }
  get weakOpen() { return this.weak > 0; }
  // weak-point bonus applies to the HEAD hurtbox only (x3 while the lamp is open, else x1.5)
  damageMult(kind, box) { return box && box.part === 'head' ? (this.weakOpen ? 3 : 1.5) : 1; }
  boxes() {
    const b = this.body, out = [{ x: b.x + 4, y: b.y + 16, w: b.w - 8, h: b.h - 16, part: 'body' }];
    const [hx, hy] = this.wb(0, -122 + this.kneel * 17);
    // during the weak window the head box reaches down to the shoulders (jump + up-slash from the floor)
    out.unshift(this.weakOpen ? { x: hx - 17, y: hy - 8, w: 34, h: 40, part: 'head', weak: true } : { x: hx - 15, y: hy - 16, w: 30, h: 30, part: 'head' });
    return out;
  }
  hitBoxes() {
    const out = [];
    const [bx, by] = this.wb(this.bell[0], this.bell[1]);
    const active = (this.state === 'slam' && this.st > (0.35 + 0.75) / this.speedMul && this.st < (0.35 + 0.75) / this.speedMul + 0.22) || (this.state === 'slam2' && this.st > 0.3 && this.st < 0.5);
    if (active) out.push({ x: bx - 20, y: by - 18, w: 40, h: 38, damage: 1, kind: 'hammer' });
    if (this.sweeping) out.push({ x: bx - 20, y: by - 10, w: 40, h: 20, damage: 1, kind: 'hammer' }); // low, along the floor
    if (this.stompBox) { const b = this.body; out.push({ x: b.x - 14, y: this.feetY - 30, w: b.w + 28, h: 30, damage: 1, kind: 'stomp' }); }
    if (this.beamOn) {
      const [hx, hy] = this.wb(4, -122), tx = this.beamX, ty = this.feetY - 4;
      for (let i = 2; i <= 10; i++) { const f = i / 10; out.push({ x: lerp(hx, tx, f) - 5, y: lerp(hy, ty, f) - 5, w: 10, h: 10, damage: 1, kind: 'beam' }); }
      out.push({ x: tx - 10, y: ty - 10, w: 20, h: 14, damage: 1, kind: 'beam' });
    }
    // contact (legs)
    const b = this.body; out.push({ x: b.x, y: b.y + 64, w: b.w, h: b.h - 64, damage: 1, kind: 'contact' }); // full width below the waist
    return out;
  }
  // ------------------------------------------------------------ rendering
  paint(P, pc, wx, wy) {
    const k = this.kneel * 17, br = this.walking ? (Math.floor(this.stepPh / (PI / 2)) % 2) : Math.round(Math.sin(this.t * 2) * 0.6 + 0.4);
    const lift = this.lift || 0, oy = k + br - Math.round(lift * 3);
    const T = (s, a = 0.25) => ({ tex: [PAL.stone, a, 0.18, s] });
    const ox0 = wx + this.cox, oy0 = wy + this.coy, fl = this.facing < 0 ? -1 : 1;
    // back chain
    const chain = (c, dark) => c.sample(2).forEach((p, i) => {
      const x = (p.x - ox0) * fl, y = p.y - oy0, k = dark ? 0.7 : 1, cA = PAL.rust[4].map((v) => v * k), cB = PAL.rust[2].map((v) => v * k);
      if (i % 2 === 0) { P.px(x - 1, y, cA); P.px(x + 1, y, cB); P.px(x, y, [20, 12, 8]); } else { P.px(x, y, cA); P.px(x, y + 1, cB); }
    });
    chain(this.chains[0], true);
    // ---- back arm: gauntlet fist
    const bs = [-32, -92 + oy];
    const [be1, be2, bf1, bf2] = ik2(bs[0], bs[1], -40, -34 + oy * 0.6, 30, 30, 1);
    P.capsule(bs[0], bs[1], be1, be2, 9, 8, PAL.bronze.slice(0, 5), { ...T(3), edge: true });
    P.capsule(be1, be2, bf1, bf2, 8.5, 10, PAL.bronze.slice(0, 5), { ...T(4), edge: true });
    P.poly([[bf1 - 11, bf2 - 6], [bf1 + 8, bf2 - 8], [bf1 + 11, bf2 + 6], [bf1 + 6, bf2 + 14], [bf1 - 9, bf2 + 13], [bf1 - 13, bf2 + 4]], PAL.bronze.slice(0, 5), T(5));
    for (let i = 0; i < 4; i++) P.line(bf1 - 8 + i * 5, bf2 + 6, bf1 - 8 + i * 5, bf2 + 13, PAL.bronze[0]);
    // ---- legs + boots
    const leg = (s, back) => {
      const step = this.walking ? Math.sin(this.stepPh + (back ? PI : 0)) * 4 : 0;
      const hx = s * 14, hy = -48 + oy, fx = s * 17 + step, fy = -10;
      const fy2 = fy - (this.kneel && !back ? 6 : 0) - (!back ? Math.round(lift * 10) : 0);
      const [kx, ky] = ik2(hx, hy, fx, fy2, 20, 20, -1);
      const rp = back ? PAL.bronze.slice(0, 5) : BRONZE;
      P.capsule(hx, hy, kx, ky, 10, 9, rp, { ...T(s + 7), edge: true });
      P.poly([[kx - 9, ky - 7], [kx + 9, ky - 8], [kx + 11, ky + 3], [kx, ky + 8], [kx - 10, ky + 3]], rp, T(s + 9)); // knee plate
      P.capsule(kx, ky, fx, fy2, 9, 10, rp, { ...T(s + 11), edge: true });
      P.poly([[fx - 13, fy2 - 4], [fx + 12, fy2 - 5], [fx + 17, fy2 + 4], [fx + 17, fy2 + 10], [fx - 14, fy2 + 10]], rp, { n: [0, -0.5], ...T(s + 13) });
    };
    leg(-1, true); leg(1, false);
    // ---- tracery skirt plates
    for (let i = -3; i <= 3; i++) {
      const x = i * 7, len = 26 - Math.abs(i) * 2 + (i % 2 ? 4 : 0);
      P.poly([[x - 3.5, -58 + oy], [x + 3.5, -58 + oy], [x + 3, -58 + len + oy], [x, -54 + len + oy], [x - 3, -58 + len + oy]], PAL.bronze.slice(1), { n: [0, 0.2], ...T(20 + i) });
      P.line(x, -56 + oy, x, -60 + len + oy, PAL.bronze[1]);
    }
    // ---- torso: cathedral tracery
    P.poly([[-31, -106 + oy], [31, -106 + oy], [27, -78 + oy], [24, -56 + oy], [-24, -56 + oy], [-27, -78 + oy]], BRONZE, { pillow: 0.5, ...T(30, 0.3) });
    for (let i = -1; i <= 1; i++) { // three pointed gothic windows
      const cx = i * 15, y0 = -96 + oy, y1 = -66 + oy;
      P.poly([[cx - 5.5, y1], [cx - 5.5, y0 + 6], [cx - 3, y0 + 1], [cx, y0 - 2], [cx + 3, y0 + 1], [cx + 5.5, y0 + 6], [cx + 5.5, y1]], null, { flat: [16, 10, 8], n: [0, 0] });
      P.line(cx, y0 + 2, cx, y1, PAL.bronze[4]); P.line(cx - 5, y0 + 12, cx + 5, y0 + 12, PAL.bronze[4]);
      P.line(cx - 4, y0 + 6, cx, y0 + 2, PAL.bronze[5]); P.line(cx + 4, y0 + 6, cx, y0 + 2, PAL.bronze[3]);
      P.disc(cx, y0 + 7, 1.6, 1.6, null, { flat: [40, 24, 14], e: [40, 18, 6] });
    }
    P.line(-30, -104 + oy, 30, -104 + oy, PAL.bronze[5]); P.line(-29, -103 + oy, 29, -103 + oy, PAL.bronze[2]);
    for (let x = -28; x <= 28; x += 4) P.rect(x, -109 + oy, 2, 3, BRONZE, { n: [0, -0.6] });   // gallery crenels
    P.rect(-26, -62 + oy, 52, 5, PAL.bronze.slice(1), { n: [0, -0.3] });                           // belt
    P.rect(-7, -64 + oy, 14, 9, BRONZE, { pillow: 0.9 });
    P.line(-24, -59 + oy, 24, -59 + oy, PAL.bronze[5]);
    // ---- lamp head (cage) with cyan core
    const hy = -122 + oy, red = this.lampRed, L = this.lamp;
    P.disc(0, hy, 17, 17, null, { flat: [6, 16, 18], cut: (x, y) => y > 12 });
    // weak window: lamp turns warm white then pulsing red so it never merges with cyan room art behind the head
    const wk = this.weakOpen;
    const core = red > 0 ? [255, Math.round(150 - red * 90), Math.round(130 - red * 90)] : wk ? [255, 226, 176] : EMI.cyan;
    const cc = red > 0 || wk ? [255, 240, 214] : EMI.cyanCore;
    const ek = clamp(0.25 + L * 0.3, 0, 1.0); // emissive below the bloom blow-out
    P.disc(0, hy + 1, 8, 11, null, { flat: core.map((v) => v * 0.55), e: core.map((v) => Math.min(255, v * ek * 0.55)), h: 1 });
    P.disc(0, hy + 1, 5, 8, null, { flat: core, e: core.map((v) => Math.min(255, v * ek)), h: 1 });
    P.disc(0, hy + 1, 1.5, 3.5, null, { flat: cc, e: cc.map((v) => Math.min(255, v * ek)), h: 1 });
    for (let x = -15; x <= 15; x += 5) { // cage bars follow the dome
      const top = hy - Math.sqrt(Math.max(0, 1 - (x / 17) ** 2)) * 17;
      P.capsule(x, top + 1, x, hy + 12, 0.9, 0.9, BRONZE, {});
    }
    P.capsule(-16, hy + 12, 16, hy + 12, 2, 2, BRONZE, {});
    P.capsule(-16, hy - 4, 16, hy - 4, 1, 1, BRONZE, {});
    P.capsule(-13, hy - 11, 13, hy - 11, 0.9, 0.9, BRONZE, {});
    // spires / pinnacles
    const spire = (x, y, h, w) => P.poly([[x - w, y], [x + w, y], [x, y - h]], BRONZE, { n: [-0.3, -0.4] });
    spire(0, hy - 16, 12, 3); spire(-11, hy - 11, 8, 2); spire(11, hy - 11, 8, 2); spire(-30, -106 + oy, 9, 2); spire(30, -106 + oy, 9, 2);
    // ---- pauldrons
    P.disc(-30, -96 + oy, 15, 12, PAL.bronze.slice(0, 6), { ...T(40, 0.3), bias: -0.05 });
    // front chain (in front of torso, behind arm)
    chain(this.chains[1], false);
    // ---- drop smear: 4 px trail along the bell arc (2-frame drop)
    if (this.smear) { let p0 = this.smear[2]; for (const p1 of [this.smear[1], this.smear[0], this.bell]) { P.capsule(p0[0], p0[1], p1[0], p1[1], 2, 2, null, { flat: BELL[3], h: 0.5 }); p0 = p1; } }
    // ---- hammer arm (front)
    const [ex, ey, bx, by] = ik2(SH[0], SH[1] + oy, this.bell[0], this.bell[1] + (this.state === 'idle' ? oy : 0), L1, L2, this.bell[1] < -90 ? 1 : -1);
    P.capsule(SH[0], SH[1] + oy, ex, ey, 9, 8.5, BRONZE, { ...T(50), edge: true });
    const ux = (bx - ex) / L2, uy = (by - ey) / L2, vx = -uy, vy = ux;
    const wr = [ex + ux * 26, ey + uy * 26];
    P.capsule(ex, ey, wr[0], wr[1], 9, 10, BRONZE, { ...T(51), edge: true });
    P.disc(ex, ey, 7, 7, BRONZE, { bias: 0.1 });
    for (let k2 = 8; k2 < 26; k2 += 7) { const cx2 = ex + ux * k2, cy2 = ey + uy * k2; P.line(cx2 + vx * 9, cy2 + vy * 9, cx2 - vx * 9, cy2 - vy * 9, PAL.bronze[1]); }
    P.capsule(wr[0], wr[1], bx - ux * 16, by - uy * 16, 3, 3, PAL.iron, {});
    const B = (u, v) => [bx + ux * u + vx * v, by + uy * u + vy * v];
    P.poly([B(-20, -6), B(-20, 6), B(-15, 10), B(-6, 13), B(8, 17), B(14, 21), B(17, 21), B(17, -21), B(14, -21), B(8, -17), B(-6, -13), B(-15, -10)], BELL, { tex: [ramp('#1c3a30', '#2a5a48', '#3e7a62', '#5a9c7e', '#86c2a0'), 0.18, 0.2, 61], pillow: 0.75 });
    P.line(...B(13, -20), ...B(13, 20), BELL[1]); P.line(...B(-2, -14), ...B(-2, 14), BELL[4]);
    P.line(...B(16, -21), ...B(16, 21), BELL[5]);
    P.disc(...B(-20, 0), 3, 3, BELL, {});
    P.disc(-30 + 60, -96 + oy, 15, 12, BRONZE, { ...T(41, 0.3), bias: 0.05 }); // front pauldron over the arm root
    P.line(18, -103 + oy, 42, -100 + oy, PAL.bronze[6]);
    this._head = [0, hy];
  }
  drawLights(r) {
    if (this.gone) return;
    const [hx, hy] = this._head || [0, -122], L = this.lamp, red = this.lampRed;
    const col = red > 0 ? [1, 0.45 - red * 0.2, 0.35 - red * 0.2] : this.weakOpen ? [1, 0.88, 0.7] : [0.5, 0.95, 1];
    // red weak-point light stays local (r <= 24, I <= 0.4) - the cage emissive carries the red;
    // the cyan lamp lights the arena moderately and its flare is clamped to the cage
    if (red > 0 || this.weakOpen) this.light(r, hx, hy + 1, col, 24, 0.4, { halo: 0.15, z: 20 });
    else this.light(r, hx, hy - 8, col, 70 + Math.min(L, 1.6) * 20, 0.35 + Math.min(L, 1.6) * 0.2, { halo: 0.2 + Math.min(L, 1.6) * 0.1, z: 40, shadow: true, k: 10 });
    if (this.beamOn) {
      const [x0, y0] = this.w(hx + 4, hy), tx = this.beamX, ty = this.feetY - 2;
      const dx = tx - x0, dy = ty - y0, d = Math.hypot(dx, dy);
      safeLight(r, { x: x0, y: y0, color: [0.7, 1, 1], radius: d + 40, intensity: 1.0, z: 30, type: 'spot', dir: [dx / d, dy / d], cone: 0.1, halo: 0.08, shadow: false });
      safeLight(r, { x: tx, y: ty - 4, color: [0.7, 1, 1], radius: 34, intensity: 0.9, z: 10, halo: 0.3 });
    }
  }
  drawExtra(r) {
    super.drawExtra(r);
    if (this.beamOn) { // beam core: dithered rect line
      const [x0, y0] = this.w(4, -122 + this.kneel * 10), tx = this.beamX, ty = this.feetY - 2;
      const n = Math.ceil(Math.hypot(tx - x0, ty - y0) / 2);
      for (let i = 0; i <= n; i++) { const f = i / n; r.rect(Math.round(lerp(x0, tx, f)) - 1, Math.round(lerp(y0, ty, f)) - 1, 3, 3, [0.75, 1, 1, 0.85], { pass: 'front', z: 70, emissive: 1.3 }); }
    }
  }
}
