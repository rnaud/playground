// game/systems/fallback.js — stand-ins used only until game/player/wren.js and game/enemies/index.js exist
// (or when an enemy kind is not registered). They implement the CONTRACTS.md interfaces minimally so the
// systems layer (combat bus, HUD, transitions) can be exercised.

import { PlaceholderPlayer } from '../placeholder-player.js';
import { makeBody } from '../../engine/physics.js';

export class FallbackPlayer extends PlaceholderPlayer {
  constructor(gl, x, y, game) {
    super(gl, x, y);
    this.game = game; this.hp = game.state.hp; this.maxHp = game.state.maxHp; this.invuln = 0; this.lock = 0;
    this.atkT = 0; this.atkId = 0; this.dashT = 0; this.dashCd = 0; this.abilities = game.state.abilities;
  }
  update(dt, scene) {
    const g = this.game, b = this.body, ph = scene.physics;
    this.invuln = Math.max(0, this.invuln - dt); this.lock = Math.max(0, this.lock - dt); this.dashCd -= dt;
    // systems handle hazards: hide them from the placeholder's built-in spawn reset
    const hz = ph.hazardAt; ph.hazardAt = () => null;
    if (this.dashT > 0) {
      this.dashT -= dt; this.px = b.x; this.py = b.y; b.vy = 0; b.vx = this.facing * 400; ph.moveBody(b, dt);
      if (this.dashT <= 0) b.vx = this.facing * 120;
    } else if (this.lock > 0) {
      this.px = b.x; this.py = b.y; b.vy = Math.min(330, b.vy + 1280 * dt); ph.moveBody(b, dt);
    } else super.update(dt, scene, g.input, g.audio);
    ph.hazardAt = hz;
    if (this.abilities.dash && this.dashCd <= 0 && g.input.pressed('dash', 0.1)) { this.dashT = 0.16; this.dashCd = 0.4; g.audio.sfx('dash'); }
    if (this.atkT > 0) this.atkT -= dt;
    else if (g.input.pressed('attack', 0.1)) { this.atkT = 0.12; this.atkId++; g.audio.sfx('slash'); }
  }
  get dashing() { return this.dashT > 0; }
  get attackBoxes() {
    if (this.atkT <= 0.04) return [];
    const b = this.body;
    return [{ x: this.facing > 0 ? b.x + b.w : b.x - 22, y: b.y + 1, w: 22, h: 16, damage: 1, kind: 'slash', id: this.atkId }];
  }
  hurt(amount, fromX) {
    if (this.invuln > 0) return false;
    this.hp -= amount; this.invuln = 1.0; this.lock = 0.2;
    const b = this.body, d = (b.x + 4) < fromX ? -1 : 1;
    b.vx = 160 * d; b.vy = -140;
    this.game.hitstop(10); this.game.audio.sfx('hurt');
    return true;
  }
  draw(r, alpha, scene) {
    if (this.invuln > 0 && Math.floor(this.invuln * 15) % 2 === 0) return;
    super.draw(r, alpha);
  }
}

// Training dummy enemy: walks back and forth, 3 HP, contact damage 1.
export class DummyEnemy {
  constructor(gl, x, y, game, opts = {}) {
    this.game = game; this.body = makeBody(x - 7, y - 16, 14, 16); this.hp = opts.hp || 3; this.maxHp = this.hp;
    this.dir = -1; this.flash = 0; this.kx = 0; this.kind = opts.kind || 'dummy'; this.px = this.body.x; this.py = this.body.y;
    // opts.boss: acts as a mini boss (boss bar via game.bossStart, sets flag opts.flag on death)
    if (opts.boss) { this.title = opts.title || 'Training Warden'; this.flag = opts.flag; this.started = false; }
    this.opts = opts;
  }
  get hurtBoxes() { return [this.body]; }
  get attackBoxes() { const b = this.body; return this.dead ? [] : [{ x: b.x + 2, y: b.y + 2, w: b.w - 4, h: b.h - 3, damage: 1, kind: 'contact' }]; }
  update(dt, scene) {
    const b = this.body; this.px = b.x; this.py = b.y;
    if (this.opts.boss && !this.started && this.game.player && Math.abs(this.game.player.center.x - b.x) < 200) { this.started = true; this.game.bossStart(this); }
    this.flash = Math.max(0, this.flash - dt);
    b.vx = this.dir * 30 + this.kx; this.kx *= 0.85;
    b.vy = Math.min(330, b.vy + 1280 * dt);
    scene.physics.moveBody(b, dt);
    if (b.onWall) this.dir = -b.onWall;
    // turn at ledges
    const ahead = this.dir > 0 ? b.x + b.w + 1 : b.x - 1;
    if (b.onGround && scene.map.at(ahead, b.y + b.h + 2) === 0) this.dir *= -1;
  }
  hit(damage, fromX) {
    this.hp -= damage; this.flash = 0.06; this.game.particles.emit('spark', this.body.x + 7, this.body.y + 8, 8); this.game.audio.sfx('hit'); this.kx = ((this.body.x + 7) < fromX ? -1 : 1) * 120;
    if (this.hp <= 0) { this.dead = true; if (this.opts.boss) this.game.bossDefeated(this.flag || 'dummy'); this.game.spawnEmbers(this.body.x + 7, this.body.y + 8, 5); this.game.audio.sfx('death'); return true; }
    return false;
  }
  draw(r, alpha, _scene) {
    const b = this.body;
    const x = Math.round(this.px + (b.x - this.px) * alpha), y = Math.round(this.py + (b.y - this.py) * alpha);
    const c = this.flash > 0 ? [1, 1, 1] : [0.28, 0.24, 0.2];
    r.rect(x, y + 3, 14, 13, c, { z: 8 });
    r.rect(x + 2, y, 10, 4, this.flash > 0 ? [1, 1, 1] : [0.2, 0.17, 0.15], { z: 8 });
    r.rect(x + (this.dir > 0 ? 9 : 3), y + 6, 2, 2, [0.5, 0.95, 1], { emissive: 3, z: 9 });
    r.light({ x: x + 7, y: y + 7, color: [0.5, 0.95, 1], radius: 30, intensity: 0.5, z: 10, shadow: false });
  }
}
