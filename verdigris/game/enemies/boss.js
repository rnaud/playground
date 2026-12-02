// game/enemies/boss.js — shared boss runtime (owner: enemies): dormant -> intro (calls game.bossStart)
// -> fight loop of weighted-random moves (distance-aware, max 2 repeats in a row) -> recover windows;
// phase transitions at 66% / 33% HP (deferred until the current move ends, 1.5 s invulnerable roar beat,
// HP can't drop past the next threshold while it is pending or for 1.5 s after); stagger after 14 hits in 5 s
// (2 s); hazards (shockwaves, steam columns, pools, beams...) that contribute attack boxes; a death
// sequence (sparks + flicker 2.2 s -> shatter into pixel debris + embers -> game.bossDefeated(id)).
// Subclasses implement: moves = [{name, w, phase, when(P)}], startMove(name), updateMove(dt, scene, P),
// paint(P), boxes() -> hurt boxes, hitBoxes() -> active attack boxes, optional idleMove(dt, P).

import { Enemy, PI, clamp, lerp, drawCrescent } from './base.js';

export class Boss extends Enemy {
  constructor(gl, x, y, game, opts, cfg) {
    super(gl, x, y, game, opts, { kb: 0, embers: 30, ...cfg, boss: true });
    this.id = cfg.id; this.name = cfg.name;
    this.phase = 1; this.startPhase = opts.phase || 1;
    this.state = 'dormant'; this.cool = 1.2; this.recent = []; this.hitTimes = []; this.hazards = [];
    this.triggerDist = opts.triggerDist ?? 220; this.started = false; this.lastMove = null;
    if (this.display) this.state = 'idle';
  }
  get maxPhase() { return 3; }
  start() {
    if (this.started) return; this.started = true;
    this.game.bossStart && this.game.bossStart(this);
    this.setState('intro'); this.sfx(this.id + '_roar', 'door');
    if (this.startPhase > 1) { this.phase = this.startPhase; this.hp = this.maxHp * (this.phase === 2 ? 0.6 : 0.3); this.onPhase && this.onPhase(this.phase); }
  }
  think(dt, scene) {
    const P = this.playerInfo();
    this.updateHazards(dt, scene);
    this.cool -= dt;
    // stagger bookkeeping
    this.hitTimes = this.hitTimes.filter((t) => this.t - t < 5);
    // a phase change that came in mid-move waits for the move to finish (never cancels a swing)
    if (this.pendingPhase && (this.state === 'idle' || this.state === 'recover' || this.state === 'stagger')) { const p = this.pendingPhase; this.pendingPhase = 0; this.toPhase(p); }
    switch (this.state) {
      case 'dormant':
        if (this.opts.autoStart ? this.t > 0.6 : (P && P.adx < this.triggerDist && P.ady < 140)) this.start();
        this.idleMove && this.idleMove(dt, P, true);
        return;
      case 'intro':
        this.introUpdate && this.introUpdate(dt);
        if (this.st > (this.introDur || 1.4)) { this.setState('idle'); this.cool = 0.6; }
        this.idleMove && this.idleMove(dt, P, true);
        return;
      case 'transition':
        this.invuln = 0.1;
        if (this.st < dt * 1.5) { this.sfx(this.id + '_roar', 'door'); this.game.shake && this.game.shake(0.5); this.game.flash && this.game.flash([1, 1, 1], 0.06); }
        if (this.st > 1.5) { this.setState('idle'); this.cool = 0.5; this.lockUntil = this.t + 1.5; }
        this.idleMove && this.idleMove(dt, P, true);
        return;
      case 'stagger':
        if (this.st > 2) { this.setState('idle'); this.cool = 0.3; }
        this.idleMove && this.idleMove(dt, P, true);
        return;
      case 'recover':
        this.recoverUpdate && this.recoverUpdate(dt, P);
        if (this.st > this.recoverDur) { this.setState('idle'); }
        this.idleMove && this.idleMove(dt, P, true);
        return;
      case 'idle':
        this.idleMove && this.idleMove(dt, P, false);
        if (this.cool <= 0 && P) { const m = this.pickMove(P); if (m) { this.lastMove = m; this.setState(m); this.startMove(m, P); } }
        return;
      default:
        this.updateMove(dt, scene, P);
    }
  }
  pickMove(P) {
    if (this.opts.force) return this.opts.force;
    const ok = this.moves.filter((m) => this.phase >= (m.phase || 1) && (!m.when || m.when(P, this)));
    const n = this.recent.length;
    const pool = ok.filter((m) => !(n >= 2 && this.recent[n - 1] === m.name && this.recent[n - 2] === m.name));
    if (!pool.length) return null;
    let tot = 0; for (const m of pool) tot += m.w; let r = Math.random() * tot;
    let pick = pool[0]; for (const m of pool) { r -= m.w; if (r <= 0) { pick = m; break; } }
    this.recent.push(pick.name); if (this.recent.length > 4) this.recent.shift();
    return pick.name;
  }
  endMove(recover = 1, cool = 0.4) { this.recoverDur = recover; this.cool = cool * (this.phase === 3 ? 0.8 : 1); this.setState('recover'); }
  get speedMul() { return this.phase === 1 ? 1 : this.phase === 2 ? 1.12 : 1.22; }
  // ----- combat
  get hurtBoxes() { if (this.dying || this.display || this.state === 'dormant') return []; return this.boxes(); }
  get attackBoxes() {
    if (this.dying || this.display || this.state === 'dormant' || this.state === 'intro') return [];
    const out = this.hitBoxes ? this.hitBoxes() : [];
    for (const h of this.hazards) if (h.active !== false && h.damage) { if (h.boxes) out.push(...h.boxes(h)); else out.push({ x: h.x, y: h.y, w: h.w, h: h.h, damage: h.damage, kind: h.kind }); }
    return out;
  }
  hit(dmg, fromX, kind, box) {
    if (this.state === 'dormant') this.start();
    if (this.state === 'transition' || this.state === 'intro') { this.clang(fromX); return false; }
    const killed = super.hit(dmg, fromX, kind, box);
    if (this.dying) return killed;
    this.hitTimes.push(this.t);
    const f = this.hp / this.maxHp, cur = this.pendingPhase || this.phase;
    const want = cur === 1 && f <= 0.66 ? 2 : cur === 2 && f <= 0.33 ? 3 : 0;
    if (want) {
      if (this.state === 'idle' || this.state === 'recover' || this.state === 'stagger') this.toPhase(want);
      else this.pendingPhase = want;
    } else if (this.hitTimes.length >= 14 && this.canStagger !== false && this.state !== 'stagger' && this.state !== 'recover') { this.hitTimes = []; this.cancelMove && this.cancelMove(); this.setState('stagger'); this.sfx(this.id + '_stagger', 'death'); }
    return killed;
  }
  // HP floor: while a phase change is pending / playing / within 1.5 s after it, damage can't skip the next phase
  hpFloor() {
    const locked = this.pendingPhase || this.state === 'transition' || this.t < (this.lockUntil || 0);
    if (!locked) return null;
    const p = this.pendingPhase || this.phase;
    return p === 2 ? this.maxHp * 0.335 : p === 3 ? 1 : this.maxHp * 0.665;
  }
  toPhase(p) { this.phase = p; this.pendingPhase = 0; this.hitTimes = []; this.cancelMove && this.cancelMove(); this.setState('transition'); this.onPhase && this.onPhase(p); }
  die() {
    if (this.dying) return;
    this.dying = true; this.st = 0; this.hazards = []; this.cancelMove && this.cancelMove();
    this.sfx(this.id + '_death', 'death'); this.game.shake && this.game.shake(0.7);
    this.onDeath && this.onDeath();
  }
  updateDying(dt) {
    const P = this.particles, b = this.body;
    if (!this.gone) {
      if (P && Math.random() < dt * 14) {
        const x = b.x + Math.random() * b.w, y = b.y + Math.random() * b.h;
        P.emit('spark', x, y, 6); P.emit('ember', x, y, 2);
        if (Math.random() < 0.3) { this.sfx('boss_crack', 'hit'); this.game.shake && this.game.shake(0.15); }
      }
      this.flash = Math.floor(this.st * 12) % 3 === 0 ? 1 : 0; this.dirty = true;
      if (this.st > 2.2) {
        this.flash = 0; this.dirty = true; this.shatter(1, 320);
        this.game.spawnEmbers && this.game.spawnEmbers(this.cx, this.cy, this.opts.embers ?? this.cfg.embers ?? 30);
        this.game.shake && this.game.shake(1); this.game.flash && this.game.flash([1, 1, 1], 0.1);
        this.sfx('boss_shatter', 'death');
        this.gone = true; this.goneT = this.st;
        this.game.bossDefeated && this.game.bossDefeated(this.id);
      }
    } else if (this.st - this.goneT > 1) this.dead = true;
    this.dyingUpdate && this.dyingUpdate(dt);
  }
  // ----- hazards
  addHazard(h) { h.t = 0; h.life = h.life ?? 1; h.max = h.life; this.hazards.push(h); return h; }
  updateHazards(dt, scene) {
    for (const h of this.hazards) { h.t += dt; h.life -= dt; if (h.vx) h.x += h.vx * dt; if (h.vy) h.y += h.vy * dt; h.update && h.update(dt, h, scene); }
    this.hazards = this.hazards.filter((h) => h.life > 0);
  }
  // Floor shockwave: dithered crescent of dust/fog travelling along the floor (jump it).
  shockwave(x, floorY, dir, speed = 160, o = {}) {
    const self = this, color = o.color || [0.82, 0.95, 0.9];
    return this.addHazard({
      x: x - 7, y: floorY - (o.h || 14), w: 14, h: o.h || 14, vx: dir * speed, life: o.life ?? 1.6, damage: 1, kind: 'shockwave',
      update(dt, h) {
        const fx = h.x + 7 + dir * 8;
        if (self.solidAt(fx, floorY - 6) || !self.groundAt(fx, floorY + 4)) h.life = 0;
        const P = self.particles; if (P && Math.random() < 0.8) P.emit(o.particle || 'dust', h.x + 7, floorY - 2, 1, { vx: [-dir * 10, dir * 30], vy: [-50, -15], color: o.pcolor || ['#9ab8b0', '#d6f0e8'], life: [0.3, 0.6] });
      },
      draw(r, h) { drawCrescent(r, h.x + 7 + dir * 2, floorY, dir, h.h, h.t, clamp(h.life / 0.4), color); },
    });
  }
  drawExtra(r) {
    for (const h of this.hazards) h.draw && h.draw(r, h);
    this.drawHazardLights && this.drawHazardLights(r);
  }
}
export { PI, clamp, lerp };
