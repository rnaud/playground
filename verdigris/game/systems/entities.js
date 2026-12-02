// game/systems/entities.js — world interactables owned by systems: Wayflame save shrine, ability shrine,
// Ember Heart shard, lore tablet, ember cache, loose embers (magnetised currency), lost-ember cache,
// gates (steam vent / fog veil / rune seal / flag portcullis) and hook rings.
// Every entity follows the Scene entity protocol: update(dt, scene), draw(r, alpha, scene), dead.
// `game` is the systems object from main.js.

import { PixelCanvas, cached, makeRamp, rampAt, hex, hash2, valueNoise, RNG } from '../../engine/pixel.js';
import { overlap } from '../../engine/physics.js';

const STONE = makeRamp(['#0c0a0a', '#1c1816', '#2e2824', '#433a32', '#5c5044', '#7a6a58'], 8);
const BRASS = makeRamp(['#2a1608', '#5a3414', '#8a5a26', '#b8803a', '#e0b060', '#fff0b0'], 8);
const near = (p, x, y, rx, ry) => { const c = p.center; return Math.abs(c.x - x) < rx && Math.abs(c.y - y) < ry; };

// ------------------------------------------------------------------ sprites
function stoneAt(pc, x, y, v) { pc.set(x, y, rampAt(STONE, v + (hash2(x, y, 7) - 0.5) * 0.12, x, y)); }

function genWayflame() {
  const W = 36, H = 46, pc = new PixelCanvas(W, H);
  // stepped plinth
  for (let y = 34; y < H; y++) for (let x = 0; x < W; x++) {
    const step = y >= 42 ? 0 : y >= 38 ? 2 : 4; if (x < step || x >= W - step) continue;
    let v = 0.45 - (y - 34) * 0.02; if (y === 34 || y === 38 || y === 42) v += 0.25; if ((x + (y >> 2) * 5) % 9 === 0) v -= 0.18;
    stoneAt(pc, x, y, v);
  }
  // carved quatrefoil band on the plinth face
  for (let k = 0; k < 3; k++) { const cx = 9 + k * 9, cy = 36; for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) pc.set(cx + dx, cy + dy, STONE[1]); }
  // pinnacles
  for (const px0 of [4, 26]) {
    for (let y = 8; y < 34; y++) for (let x = px0; x < px0 + 6; x++) {
      const v = 0.4 + (x === px0 ? 0.2 : x === px0 + 5 ? -0.2 : 0) + (y % 7 === 0 ? 0.18 : 0); stoneAt(pc, x, y, v);
    }
    for (let y = 0; y < 8; y++) { const w = Math.max(0, Math.floor((y + 1) / 2)); for (let x = -w; x <= w; x++) stoneAt(pc, px0 + 3 + x, y + 1, 0.5 - x * 0.1); }
  }
  // pointed arch back panel + dark niche
  for (let y = 4; y < 34; y++) for (let x = 10; x < 26; x++) {
    const dx = Math.abs(x - 17.5), top = 4 + Math.max(0, (dx - 2) * 1.2) * 0 + (dx > 6 ? 6 : dx * dx / 6);
    if (y < top) continue;
    const inner = dx < 5.5 && y > top + 2 && y < 32;
    if (inner) pc.set(x, y, hex(y > 22 ? '#120e0c' : '#0a0c0e'), { h: 0.1 });
    else stoneAt(pc, x, y, 0.42 + (y === Math.ceil(top) ? 0.3 : 0));
  }
  // brazier bowl on a stem
  for (let x = 12; x < 24; x++) { pc.set(x, 27, BRASS[x < 14 ? 3 : x > 21 ? 2 : 5]); pc.set(x, 28, BRASS[3]); }
  for (let x = 13; x < 23; x++) pc.set(x, 29, BRASS[2]);
  for (let x = 15; x < 21; x++) pc.set(x, 30, BRASS[1]);
  for (let y = 31; y < 34; y++) { pc.set(17, y, BRASS[2]); pc.set(18, y, BRASS[3]); }
  for (let x = 15; x < 21; x++) pc.set(x, 33, BRASS[2]);
  pc.outline(null); pc.computeNormals(1);
  return pc;
}

const RELIC = {
  dash: { col: '#ff8a3a', draw(pc, cx, cy, c) { for (let i = -5; i <= 5; i++) { pc.set(cx + i, cy - Math.round(i * 0.6), c.hi, { e: c.e }); if (i % 2) for (let k = 1; k < 3; k++) pc.set(cx + i - k, cy - Math.round(i * 0.6) + k, c.mid, { e: c.e2 }); } } },
  hook: { col: '#7ff2ff', draw(pc, cx, cy, c) { for (let a = 0.3; a < Math.PI * 1.25; a += 0.12) pc.set(cx + Math.round(Math.cos(a) * 4), cy + 2 + Math.round(Math.sin(a) * 4), c.hi, { e: c.e }); for (let y = -6; y < 0; y++) pc.set(cx + 4, cy + y + 2, c.mid, { e: c.e2 }); } },
  cling: { col: '#7ff2ff', draw(pc, cx, cy, c) { for (const ox of [-3, 2]) for (let y = -4; y < 4; y++) for (let x = 0; x < 3; x++) pc.set(cx + ox + x, cy + y, y < -2 ? c.hi : c.mid, { e: y < -2 ? c.e : c.e2 }); } },
  flare: { col: '#ffd890', draw(pc, cx, cy, c) { for (let y = -5; y <= 5; y++) for (let x = -3; x <= 3; x++) { const edge = Math.abs(x) === 3 || Math.abs(y) === 5; pc.set(cx + x, cy + y, edge ? c.mid : c.hi, { e: edge ? c.e2 : c.e }); } } },
  updraft: { col: '#ff9a50', draw(pc, cx, cy, c) { for (let y = -6; y <= 6; y++) { const w = 3 - Math.abs(y) / 2.5; for (let x = -w; x <= w; x++) pc.set(cx + Math.round(x + y * 0.3), cy + y, Math.abs(x) < 1 ? c.hi : c.mid, { e: Math.abs(x) < 1 ? c.e : c.e2 }); } } },
};
function genShrine(kind) {
  const W = 30, H = 40, pc = new PixelCanvas(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = Math.abs(x - 14.5), archTop = dx > 11 ? 6 : 2 + dx * dx / 30;
    if (y < archTop) continue;
    const niche = dx < 9 && y > archTop + 4 && y < H - 7;
    if (niche) { pc.set(x, y, hex('#0b1416'), { h: 0.05 }); continue; }
    let v = 0.4 + (dx > 12 ? -0.1 : 0) + (y >= H - 7 && (y === H - 7 || y === H - 3) ? 0.25 : 0) + ((x + (y >> 2) * 4) % 8 === 0 ? -0.15 : 0);
    stoneAt(pc, x, y, v);
  }
  // rune glow lining the niche
  const rc = hex(RELIC[kind]?.col || '#7ff2ff');
  for (let y = 12; y < H - 8; y += 3) { pc.set(6, y, rc, { e: rc.map((v) => v * 0.5) }); pc.set(23, y, rc, { e: rc.map((v) => v * 0.5) }); }
  pc.outline(null); pc.computeNormals(1);
  return pc;
}
function genRelic(kind) {
  const pc = new PixelCanvas(16, 16), base = hex(RELIC[kind]?.col || '#7ff2ff');
  const c = { hi: base.map((v) => Math.min(255, v * 0.6 + 110)), mid: base.map((v) => v * 0.7), e: base, e2: base.map((v) => v * 0.5) };
  (RELIC[kind] || RELIC.flare).draw(pc, 8, 8, c);
  pc.outline(hex('#081012'));
  return pc;
}
function genHeart() {
  const pc = new PixelCanvas(9, 9), rows = ['011000110', '111101111', '111111111', '111111111', '011111110', '001111100', '000111000', '000010000'];
  rows.forEach((r, y) => { for (let x = 0; x < 9; x++) if (r[x] === '1') { const hi = y < 3 && x > 1 && x < 4; pc.set(x, y, hex(hi ? '#fff0c0' : y > 5 ? '#c04020' : '#ff7a30'), { e: hi ? [255, 220, 150] : [255, 110, 40] }); } });
  pc.outline(hex('#200806'));
  return pc;
}
function genTablet() {
  const pc = new PixelCanvas(16, 22);
  for (let y = 0; y < 22; y++) for (let x = 0; x < 16; x++) {
    const top = x < 3 || x > 12 ? 3 : x < 5 || x > 10 ? 1 : 0; if (y < top) continue;
    stoneAt(pc, x, y, 0.5 + (x < 2 ? 0.15 : x > 13 ? -0.15 : 0) + (y > 19 ? -0.15 : 0));
  }
  const g = hex('#7ff2ff');
  for (let y = 5; y < 17; y += 3) for (let x = 4; x < 12; x++) if (hash2(x, y, 3) > 0.35) pc.set(x, y, g.map((v) => v * 0.55), { e: g.map((v) => v * 0.35) });
  pc.outline(null); pc.computeNormals(1);
  return pc;
}
function genCache() {
  const pc = new PixelCanvas(14, 10);
  for (let y = 3; y < 10; y++) for (let x = 0; x < 14; x++) pc.set(x, y, BRASS[y === 3 ? 4 : y === 9 ? 1 : (x % 4 === 0 ? 2 : 3)]);
  for (let x = 2; x < 12; x++) for (let y = 0; y < 3; y++) if (hash2(x, y, 5) > 0.3) pc.set(x, y, hex(y === 0 ? '#fff0b0' : '#ffb050'), { e: [255, 160, 70] });
  pc.outline(hex('#140a04')); pc.computeNormals(1);
  return pc;
}
function genRing() {
  const pc = new PixelCanvas(11, 13);
  for (let y = 0; y < 3; y++) pc.set(5, y, BRASS[2]);
  for (let a = 0; a < Math.PI * 2; a += 0.08) { const x = 5 + Math.round(Math.cos(a) * 4), y = 7 + Math.round(Math.sin(a) * 4); pc.set(x, y, BRASS[Math.sin(a) < -0.2 ? 5 : Math.cos(a) < 0 ? 4 : 2], { h: 1 }); }
  pc.outline(hex('#140a04')); pc.computeNormals(1);
  return pc;
}
function genGrate(w, h, kind) {
  const pc = new PixelCanvas(w, h), rune = hex(kind === 'hook' ? '#7ff2ff' : kind === 'cling' ? '#7ff2ff' : '#ff9a50');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const bar = x % 6 < 2, cross = y % 12 < 2;
    if (bar || cross || y < 3 || y >= h - 2) pc.set(x, y, BRASS[bar && cross ? 4 : bar ? (x % 6 === 0 ? 3 : 2) : 2], { h: 1 });
  }
  if (kind) { const cy = h >> 1, cx = w >> 1; for (let i = -3; i <= 3; i++) { pc.set(cx + i, cy, rune, { e: rune }); pc.set(cx, cy + i, rune, { e: rune }); } }
  pc.outline(hex('#0a0604')); pc.computeNormals(1);
  return pc;
}

// ------------------------------------------------------------------ Wayflame
export class Wayflame {
  constructor(game, x, y, roomId) {
    this.game = game; this.x = x; this.y = y; this.room = roomId;
    this.lit = game.state.lit.has(roomId); this.glow = this.lit ? 1 : 0; this.t = 0;
    this.spr = cached('sys:wayflame', genWayflame);
  }
  get interactable() { return true; }
  update(dt, scene) {
    this.t += dt;
    const g = this.game, p = g.player;
    if (this.lit) this.glow = Math.min(1, this.glow + dt / 0.8);
    if (this.prop && this.prop.setLit && !!this.prop.lit !== this.lit) this.prop.setLit(this.lit);
    if (this.lit && !this.prop && Math.random() < dt * 14) scene.particles.emit('ember', this.x + (Math.random() * 6 - 3), this.y - 20, 1);
    if (!p || g.mode !== 'play') return;
    if (near(p, this.x, this.y - 14, 18, 26)) {
      g.atWayflame = this;
      g.prompt = { x: this.x, y: this.y - 50, text: this.lit ? 'REST' : 'LIGHT' };
      if (g.input.pressed('up', 0.1)) this.interact(scene);
    }
  }
  interact(scene) {
    const g = this.game;
    if (!this.lit) { this.lit = true; g.state.lit.add(this.room); g.audio.sfx('pickup'); g.flash([1, 0.75, 0.45], 0.25); g.shake(0.15); scene.particles.emit('spark', this.x, this.y - 22, 30, { vy: [-160, -20] }); }
    g.restAt(this);
  }
  draw(r) {
    if (this.prop) return; // a dresser prop (e.g. A_wayflame) draws it
    const s = this.spr, bx = this.x - 18, by = this.y - 46;
    r.sprite(s, bx, by, { z: -6, occluder: false });
    const fl = 0.85 + 0.15 * valueNoise(this.t * 9, 1, 4);
    if (this.glow > 0) {
      // flame: stacked emissive rects that flicker on the pixel grid
      const h = Math.round((6 + 3 * valueNoise(this.t * 7, 2, 9)) * this.glow);
      for (let i = 0; i < h; i++) {
        const w = Math.max(1, Math.round((4 - i * 0.55) * this.glow)), sway = Math.round((valueNoise(this.t * 6, i * 0.7, 5) - 0.5) * 2 * (i / h));
        const c = i < 2 ? [1, 0.55, 0.2] : i < 4 ? [1, 0.75, 0.35] : [1, 0.93, 0.7];
        r.rect(bx + 18 - w + sway, by + 26 - i, w * 2, 1, c, { emissive: 3, z: -5 });
      }
      r.light({ x: this.x, y: this.y - 26, color: [1, 0.66, 0.36], radius: 140 * easeOut(this.glow), intensity: 1.15 * fl, z: 24, halo: 0.7, k: 10 });
    } else {
      r.light({ x: this.x, y: this.y - 26, color: [0.45, 0.8, 0.78], radius: 26, intensity: 0.35, z: 12, halo: 0.2, shadow: false });
    }
  }
}
const easeOut = (t) => 1 - (1 - t) * (1 - t);

// ------------------------------------------------------------------ pickups
class Pickup {
  constructor(game, def, key) { this.game = game; this.def = def; this.key = key; this.x = def.x; this.y = def.y; this.t = Math.random() * 6; }
  collect() { this.game.state.collected.add(this.key); this.dead = true; }
}

export class AbilityShrine extends Pickup {
  constructor(game, def, key) {
    super(game, def, key); this.kind = def.id; this.spr = cached('sys:shrine:' + this.kind, () => genShrine(this.kind)); this.relic = cached('sys:relic:' + this.kind, () => genRelic(this.kind)); this.taken = game.state.abilities[this.kind];
    // boss-room shrines: hidden until the flag is set (def.hiddenFlag or WORLD's after:'flag:x'), then rise
    this.hideFlag = def.hiddenFlag || (def.after ? String(def.after).replace(/^flag:/, '') : null);
    this.rise = this.hidden ? 0 : 1;
  }
  get hidden() { return !!(this.hideFlag && !this.game.state.flags[this.hideFlag]); }
  update(dt, scene) {
    this.t += dt; const g = this.game, p = g.player;
    if (this.prop) this.prop.taken = this.taken || this.hidden;
    if (this.hidden) return;
    if (this.rise < 1) { this.rise = Math.min(1, this.rise + dt / 1.4); if (Math.random() < 0.5) scene.particles.emit('ember', this.x + Math.random() * 24 - 12, this.y - 2, 1, { vy: [-60, -20] }); if (this.rise < 1) return; }
    if (this.taken || !p || g.mode !== 'play') return;
    if (Math.random() < dt * 6) scene.particles.emit('mote', this.x + Math.random() * 12 - 6, this.y - 18, 1, { color: [RELIC[this.kind]?.col || '#7ff2ff'] });
    if (near(p, this.x, this.y - 18, 14, 24)) { this.taken = true; this.game.state.collected.add(this.key); g.grantAbility(this.kind, { x: this.x, y: this.y - 20 }); }
  }
  draw(r) {
    if (this.hidden || this.prop) return;
    const sink = Math.round((1 - this.rise) * 40);
    if (sink > 0) { if (sink < 40) r.sprite(this.spr, this.x - 15, this.y - 40 + sink, { z: -6, occluder: false, sh: 40 - sink, h: 40 - sink }); return; }
    r.sprite(this.spr, this.x - 15, this.y - 40, { z: -6, occluder: false });
    const col = hex(RELIC[this.kind]?.col || '#7ff2ff').map((v) => v / 255);
    if (!this.taken) {
      const bob = Math.round(Math.sin(this.t * 2.2) * 2);
      r.sprite(this.relic, this.x - 8, this.y - 30 + bob, { z: -5, emissive: 1.6, occluder: false });
      r.light({ x: this.x, y: this.y - 22, color: col, radius: 70, intensity: 0.9, z: 18, halo: 0.6, shadow: false });
    } else r.light({ x: this.x, y: this.y - 22, color: col, radius: 30, intensity: 0.3, z: 18, shadow: false });
  }
}

export class HeartShard extends Pickup {
  constructor(game, def, key) { super(game, def, key); this.spr = cached('sys:heart', genHeart); }
  update(dt, scene) {
    this.t += dt; const g = this.game, p = g.player;
    if (Math.random() < dt * 3) scene.particles.emit('ember', this.x, this.y, 1);
    if (p && g.mode === 'play' && near(p, this.x, this.y, 10, 14)) { this.collect(); g.collectHeartShard(this.x, this.y); }
  }
  draw(r) {
    const bob = Math.round(Math.sin(this.t * 3) * 1.5);
    r.sprite(this.spr, this.x - 4, this.y - 4 + bob, { z: 5, emissive: 1.8, occluder: false });
    r.light({ x: this.x, y: this.y, color: [1, 0.5, 0.25], radius: 40, intensity: 0.7, z: 12, halo: 0.5, shadow: false });
  }
}

export class LoreTablet extends Pickup {
  constructor(game, def, key) { super(game, def, key); this.spr = cached('sys:tablet', genTablet); }
  update(dt) {
    const g = this.game, p = g.player; if (!p || g.mode !== 'play') return;
    if (near(p, this.x, this.y - 10, 14, 22)) {
      g.prompt = { x: this.x, y: this.y - 32, text: 'READ' };
      if (g.input.pressed('up', 0.1)) { g.state.collected.add(this.key); g.showText(this.def.text || loreText(this.def.id), this.def.title); }
    }
  }
  draw(r) { r.sprite(this.spr, this.x - 8, this.y - 22, { z: -6, occluder: false }); }
}

export class EmberCache extends Pickup {
  constructor(game, def, key) { super(game, def, key); this.spr = cached('sys:cache', genCache); }
  update(dt) {
    const g = this.game, p = g.player;
    if (p && g.mode === 'play' && near(p, this.x, this.y - 5, 12, 16)) { this.collect(); g.spawnEmbers(this.x, this.y - 8, this.def.n || 25); g.audio.sfx('pickup'); g.save(); }
  }
  draw(r) { r.sprite(this.spr, this.x - 7, this.y - 10, { z: -4, emissive: 1.5, occluder: false }); r.light({ x: this.x, y: this.y - 6, color: [1, 0.6, 0.3], radius: 30, intensity: 0.5, z: 10, shadow: false }); }
}

// Embers dropped on death: one pickup holding the whole sum.
export class LostEmbers {
  constructor(game, x, y, n) { this.game = game; this.x = x; this.y = y; this.n = n; this.t = 0; }
  update(dt, scene) {
    this.t += dt; const g = this.game, p = g.player;
    if (Math.random() < dt * 10) scene.particles.emit('ember', this.x + Math.random() * 8 - 4, this.y - 4, 1);
    if (p && g.mode === 'play' && near(p, this.x, this.y - 6, 12, 16)) { this.dead = true; g.state.lostEmbers = null; g.spawnEmbers(this.x, this.y - 8, this.n, true); g.audio.sfx('pickup'); }
  }
  draw(r) {
    for (let i = 0; i < 6; i++) { const a = this.t * 2 + i * 1.05; r.rect(Math.round(this.x + Math.cos(a) * 5), Math.round(this.y - 8 + Math.sin(a) * 3), 2, 2, [1, 0.6, 0.25], { emissive: 2.5, z: 6 }); }
    r.light({ x: this.x, y: this.y - 8, color: [1, 0.55, 0.25], radius: 36, intensity: 0.8, z: 10, shadow: false });
  }
}

// Loose ember currency: bursts out, settles, then magnetises to the player.
export class Ember {
  constructor(game, x, y, value = 1) {
    this.game = game; this.x = x; this.y = y; this.value = value; this.t = 0;
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, s = 60 + Math.random() * 90;
    this.vx = Math.cos(a) * s; this.vy = Math.sin(a) * s; this.px = x; this.py = y;
  }
  update(dt, scene) {
    this.t += dt; this.px = this.x; this.py = this.y;
    const p = this.game.player;
    if (this.t > 0.35 && p) {
      const c = p.center, dx = c.x - this.x, dy = c.y - this.y, d = Math.hypot(dx, dy) || 1;
      const pull = Math.min(1400, 300 + this.t * 900);
      this.vx += dx / d * pull * dt; this.vy += dy / d * pull * dt; this.vx *= 0.9; this.vy *= 0.9;
      if (d < 8) { this.dead = true; this.game.addEmbers(this.value); return; }
    } else {
      this.vy += 420 * dt; this.vx *= 0.97;
      const m = scene.map;
      if (m.at(this.x, this.y + this.vy * dt + 1) === 1 && this.vy > 0) this.vy *= -0.4;
    }
    this.x += this.vx * dt; this.y += this.vy * dt;
    if (this.t > 6) { this.dead = true; this.game.addEmbers(this.value); }
  }
  draw(r, alpha) {
    const x = Math.round(this.px + (this.x - this.px) * alpha), y = Math.round(this.py + (this.y - this.py) * alpha);
    const big = this.value > 1, c = (Math.floor(this.t * 12) % 3) ? [1, 0.7, 0.3] : [1, 0.95, 0.7];
    r.rect(x, y, big ? 2 : 1, big ? 2 : 1, c, { emissive: 3, z: 12 });
  }
}

// ------------------------------------------------------------------ hook rings
export class HookRing {
  constructor(game, x, y) { this.game = game; this.x = x; this.y = y; this.spr = cached('sys:ring', genRing); }
  update() {}
  draw(r) {
    r.sprite(this.spr, this.x - 5, this.y - 7, { z: -3, occluder: false });
    if (this.game.state.abilities.hook) r.light({ x: this.x, y: this.y, color: [0.5, 0.95, 1], radius: 18, intensity: 0.35, z: 8, shadow: false });
  }
}

// ------------------------------------------------------------------ gates
// need: 'dash' steam vent (pushes back unless dashing) · 'flare' fog veil (solid until flared) ·
// 'hook'|'cling'|'updraft' rune-sealed grate (opens once owned) · 'flag:<f>' portcullis (opens when flag set).
export class Gate {
  constructor(game, def, scene, key) {
    this.game = game; this.def = def; this.key = key;
    this.x = def.x; this.y = def.y; this.w = def.w; this.h = def.h; this.need = def.need || 'flag:none';
    this.kind = this.need === 'dash' ? 'vent' : this.need === 'flare' ? 'veil' : this.need.startsWith('flag:') ? 'flag' : 'seal';
    this.t = Math.random() * 10; this.open = this.isOpen(); this.anim = this.open ? 1 : 0;
    this.solid = null;
    if (this.kind !== 'vent' && !this.open) this.solid = scene.physics.addPlatform({ x: this.x, y: this.y, w: this.w, h: this.h, oneway: false });
    if (this.kind === 'seal' || this.kind === 'flag') this.spr = cached(`sys:grate:${this.w}x${this.h}:${this.kind === 'seal' ? this.need : ''}`, () => genGrate(this.w, this.h, this.kind === 'seal' ? this.need : null));
  }
  isOpen() {
    const st = this.game.state;
    if (this.kind === 'veil') return !!st.flags['veil:' + this.key];
    if (this.kind === 'flag') return !!st.flags[this.need.slice(5)];
    if (this.kind === 'seal') return !!st.abilities[this.need];
    return false;
  }
  setOpen(scene) {
    this.open = true;
    if (this.solid) { const i = scene.physics.platforms.indexOf(this.solid); if (i >= 0) scene.physics.platforms.splice(i, 1); this.solid = null; }
    if (this.kind === 'veil') { this.game.state.flags['veil:' + this.key] = true; this.game.save(); }
    this.game.audio.sfx('door'); this.game.shake(0.15);
    if (this.prop && this.prop.setOpen) this.prop.setOpen(1);
  }
  // Called by main after the player moved (prev = body x before the step).
  update(dt, scene) {
    this.t += dt;
    const g = this.game, p = g.player;
    if (this.open) this.anim = Math.min(1, this.anim + dt / (this.kind === 'veil' ? 0.9 : 0.6));
    if (this.def.lock && !this.open) this.anim = Math.max(0, this.anim - dt / 0.35); // arena lock slams down
    if (this.prop && !this.prop.setOpen && 'open' in this.prop) this.prop.open = this.anim;
    if (!this.open) {
      if (this.kind === 'flag' || this.kind === 'seal') { if (this.isOpen()) this.setOpen(scene); }
      else if (this.kind === 'veil') {
        const fl = g.flareEvents.find((f) => Math.hypot(f.x - (this.x + this.w / 2), f.y - (this.y + this.h / 2)) < f.r + Math.max(this.w, this.h) / 2);
        if (fl || (p && g.state.abilities.flare && (p.flaring || p.flare > 0) && near(p, this.x + this.w / 2, this.y + this.h / 2, this.w / 2 + 70, this.h / 2 + 70))) {
          this.setOpen(scene); scene.particles.emit('ember', this.x + this.w / 2, this.y + this.h / 2, 40, { vx: [-60, 60], vy: [-80, 10] });
        }
      }
    }
    if (this.kind === 'vent') {
      if (Math.random() < dt * 30) scene.particles.emit('steam', this.x + Math.random() * this.w, this.y + this.h, 1, { vy: [-120, -60], life: [0.5, this.h / 80 + 0.4] });
      if (p) {
        const b = p.body, dashing = g.state.abilities.dash && isDashing(p);
        if (!dashing && overlap(b, this)) {
          const from = (b.x + b.w / 2) < this.x + this.w / 2 ? -1 : 1;
          b.x = from < 0 ? this.x - b.w : this.x + this.w; b.vx = from * 160; if (b.vy > -60) b.vy = -90;
          if (!this.hissT || this.t - this.hissT > 0.4) { this.hissT = this.t; g.audio.sfx('dash'); scene.particles.emit('steam', b.x + b.w / 2, b.y + 9, 8); }
        }
      }
    }
  }
  draw(r, alpha, scene) {
    const t = this.t;
    if (this.kind === 'vent') {
      // vent mouth + a column of dithered steam blocks
      r.rect(this.x - 2, this.y + this.h - 4, this.w + 4, 4, [0.16, 0.13, 0.1], { z: 2 });
      // rising steam jet: 2 px cells, fbm-ish noise scrolling up, banded teal ramp, dithered alpha thinning upward
      const RAMP = [[0.42, 0.68, 0.64], [0.6, 0.84, 0.78], [0.78, 0.95, 0.9], [0.94, 1, 0.98]];
      for (let y = 0; y < this.h; y += 2) {
        const up = 1 - y / this.h, wob = Math.round(Math.sin((y + t * 40) * 0.08) * 2 * (1 - up));
        for (let x = -2; x < this.w + 2; x += 2) {
          const n = valueNoise((x + 3) * 0.18, (y + t * 110) * 0.07, 7) * 0.65 + valueNoise(x * 0.5, (y + t * 160) * 0.2, 9) * 0.35;
          const edge = Math.min(x + 2, this.w + 2 - x) / 4;
          const v = n * Math.min(1, edge) * (0.55 + 0.45 * up);
          if (v < 0.24) continue;
          const c = RAMP[Math.min(3, Math.floor((v - 0.24) * 6))];
          r.rect(this.x + x + wob, this.y + y, 2, 2, [c[0], c[1], c[2], Math.min(1, 0.45 + v)], { pass: 'front', z: 3, emissive: 0.3 });
        }
      }
      r.light({ x: this.x + this.w / 2, y: this.y + this.h - 6, color: [1, 0.55, 0.3], radius: 40, intensity: 0.5, z: 8, shadow: false });
    } else if (this.kind === 'veil') {
      if (this.anim >= 1) return;
      for (let y = 0; y < this.h; y += 3) for (let x = 0; x < this.w; x += 3) {
        const n = valueNoise((x + t * 6) * 0.08, (y + t * 4) * 0.08, 3), burn = this.anim * 1.4 - (1 - y / this.h) * 0.4;
        if (n < burn) continue;
        const edge = n < burn + 0.08;
        r.rect(this.x + x, this.y + y, 3, 3, edge ? [1, 0.6, 0.25, 1] : [0.5, 0.72, 0.68, 0.55 + n * 0.4], { pass: 'front', z: 3, emissive: edge ? 3 : 0.1 });
      }
    } else {
      if (this.prop) return; // dresser portcullis (B_gate / A_door_gate) draws it
      const lift = Math.round(this.anim * (this.h - 4));
      if (lift < this.h - 4) r.sprite(this.spr, this.x, this.y, { z: 1, occluder: true, sh: this.h - lift, h: this.h - lift, sy: lift });
    }
  }
}
// Lever ('!'): Up pulls it, sets state.flags[flag] (opens the matching flag gate, here or in another room).
export class Lever {
  constructor(game, x, y, flag) {
    this.game = game; this.x = x; this.y = y; this.flag = flag; this.t = 0;
    this.on = !!game.state.flags[flag]; this.a = this.on ? 1 : 0;
  }
  update(dt, scene) {
    this.t += dt; const g = this.game, p = g.player;
    this.a += ((this.on ? 1 : 0) - this.a) * Math.min(1, dt * 14);
    if (this.on || !p || g.mode !== 'play') return;
    if (near(p, this.x, this.y - 12, 14, 22)) {
      g.prompt = { x: this.x, y: this.y - 40, text: 'PULL' };
      if (g.input.pressed('up', 0.1)) {
        this.on = true; g.state.flags[this.flag] = true; g.save();
        g.audio.sfx('lever'); g.shake(0.25); scene.particles.emit('spark', this.x, this.y - 18, 14, { vy: [-120, -20] });
        g.hud.showToast('SOMEWHERE, A GATE GRINDS OPEN');
      }
    }
  }
  draw(r) {
    const x = this.x, y = this.y;
    r.rect(x - 6, y - 4, 12, 4, [0.24, 0.2, 0.17], { z: 1 });
    r.rect(x - 4, y - 7, 8, 3, [0.35, 0.29, 0.22], { z: 1 });
    // handle: rotates from left-up to right-up as it's pulled (drawn as 2 px steps)
    const ang = -2.3 + this.a * 1.6;
    for (let i = 0; i < 9; i++) r.rect(Math.round(x + Math.cos(ang) * i) - 1, Math.round(y - 6 + Math.sin(ang) * i) - 1, 2, 2, i > 6 ? [0.9, 0.62, 0.3] : [0.45, 0.38, 0.3], { z: 1.1, emissive: i > 6 ? 0.6 : 0 });
    if (!this.on) r.light({ x, y: y - 14, color: [1, 0.6, 0.3], radius: 22, intensity: 0.35, z: 10, shadow: false });
  }
}
export function isDashing(p) { return !!(p.dashing || p.isDashing || p.state === 'dash' || (p.dashT > 0)); }

// ------------------------------------------------------------------ lore fallback texts
const LORE = {
  default: 'THE STONE IS WORN SMOOTH. ONLY A FEW WORDS REMAIN: "...AND THE FLAME SHALL BE FED..."',
  heartlamp: 'THE HEARTLAMP BURNS AT THE CROWN OF THE SPIRE. WHILE IT BURNS, THE FOG KNEELS.',
  guild: 'LAMPLIGHTERS GUILD, CAUSEWAY STATION. RELIGHT EVERY WAYFLAME BEFORE THE BELL. NONE MAY CARRY FLAME BEYOND THE GATE UNSWORN.',
  keeper: 'THE KEEPER HAS CLOSED THE SPIRE. NO MORE ARE TO BE SENT UP.',
};
export function loreText(id) { return LORE[id] || LORE.default; }
