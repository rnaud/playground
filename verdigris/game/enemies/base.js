// game/enemies/base.js — shared enemy runtime (owner: enemies).
// Every enemy is a procedural pixel rig: each animation frame its parts are rasterised at 1:1
// into a private PixelCanvas (albedo + analytic normals + emissive) via the Painter below, then
// uploaded with updateSet and drawn through the lit G-buffer. Eyes / grills / abdomens are real
// engine lights. Combat: hurtBoxes / attackBoxes (world AABBs), hit(dmg, fromX, kind) with a
// 2-frame white flash, knockback, sparks, hit-stop; death = the last raster breaks into pixel
// debris particles and embers drop via game.spawnEmbers.

import { makeBody, T } from '../../engine/physics.js';
import { PixelCanvas, canvasSet, updateSet, hex, rgbf, rampAt, lambert, LIGHT_TL, clamp, valueNoise, bayer, mixc } from '../../engine/pixel.js';

export const PI = Math.PI, TAU = Math.PI * 2;
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, t) => { const x = clamp((t - a) / (b - a)); return x * x * (3 - 2 * x); };
export const ramp = (...hs) => hs.map(hex);

// ---------------------------------------------------------------- palettes (ART.md)
export const PAL = {
  iron: ramp('#0e1014', '#1c2028', '#2c313b', '#3a3f4a', '#58606c', '#7a828e'),
  ironDark: ramp('#0a0b0e', '#14171c', '#20232b', '#2e323c', '#444a56'),
  rust: ramp('#1c0f08', '#3a1e10', '#5e3018', '#8a4a2a', '#ac6a3a', '#c88a52'),
  rustDark: ramp('#140a06', '#2a160c', '#462414', '#683820', '#8a4a2a'),
  brass: ramp('#22160a', '#4a3214', '#7a5424', '#b8803a', '#e0b060', '#f4d890'),
  bronze: ramp('#120e0b', '#221a14', '#352a1f', '#4d3d2b', '#6c573c', '#927750', '#b89a68'),
  stone: ramp('#0f0c0a', '#1e1813', '#2e251c', '#433628', '#5e4b36', '#7a6248'),
  fog: ramp('#10241f', '#1e423a', '#326a5c', '#4f9480', '#7cc0a8', '#c3fddc'),
  moth: ramp('#141c1b', '#1f2b29', '#2a3a38', '#3c504c', '#577068', '#7a948a'),
  mothFur: ramp('#1a1f1c', '#2a3532', '#3e4e48', '#5a6c64'),
  amber: ramp('#6a3010', '#c06a20', '#ffb050', '#ffd070', '#fff0b8'),
  coat: ramp('#081a1c', '#0e2628', '#14383c', '#1e4a4a', '#2c605c', '#3e7a72'),
  weed: ramp('#0c1a10', '#1a3020', '#2a4a2c', '#3e6638'),
  verd: ramp('#0a1714', '#122824', '#1c3c34', '#2a5848', '#3e7a62', '#5a9c7e', '#86c2a0'),
  robe: ramp('#08070c', '#120f18', '#1c1724', '#2a2232', '#3a3044', '#4c4058'),
  skin: ramp('#1e1612', '#3a2c22', '#5a4636', '#7a6450', '#9a826a'),
};
export const EMI = {
  cyan: hex('#7ff2ff'), cyanCore: hex('#e8ffff'), red: hex('#ff5040'), redCore: hex('#ffd8c8'),
  amber: hex('#ffd070'), orange: hex('#ff7030'), orangeCore: hex('#ffd890'), teal: hex('#9ffff0'), mint: hex('#c3fddc'), white: hex('#ffffff'),
};
const OUTLINE = hex('#08080b');
const SEP = hex('#0e1216'); // 1 px gap colour separating overlapping masses (o.sep)

// ---------------------------------------------------------------- Painter
// Draws shaded primitives in a LOCAL frame: origin = (ox, oy) in the canvas, +x = the facing
// direction (mirrored when flip), y down. Shading = Lambert of analytic normals against the
// top-left key light, banded + Bayer-dithered through a dark->light ramp; normals are written
// so the engine's dynamic lights shade the rig too.
export class Painter {
  constructor(pc) { this.pc = pc; this.ox = 0; this.oy = 0; this.f = 1; this.L = LIGHT_TL; this.k = 0.9; this.bands = 4; }
  begin(ox, oy, flip) { this.ox = ox; this.oy = oy; this.f = flip ? -1 : 1; return this; }
  X(x) { return Math.round(this.ox + this.f * x); }
  Y(y) { return Math.round(this.oy + y); }
  // inverse: canvas pixel centre -> local
  lx(px) { return (px + 0.5 - this.ox) * this.f; }
  ly(py) { return py + 0.5 - this.oy; }
  shade(rmp, nx, ny, px, py, o) {
    const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    const v = lambert(nx * this.f, ny, nz, this.L);
    let t = clamp((o && o.bias || 0) + 0.12 + v * 0.95);
    let r = rmp;
    if (o && o.tex) { // secondary material clusters (rust patches, spots) - coarse 2x2 cells, no speckle
      const [r2, amt, sc, seed] = o.tex;
      const n = valueNoise(Math.floor(this.lx(px) / 2) * 2 * sc, Math.floor(this.ly(py) / 2) * 2 * sc, seed || 7);
      if (n > 1 - amt) r = r2;
    }
    return band(r, t, (o && o.bands) || this.bands);
  }
  put(px, py, c, nx, ny, o) {
    facet(nx, ny);
    const e = o && o.e, k = e ? 1 : (o && o.k) || this.k;
    wpx(this.pc, px, py, c[0] * k, c[1] * k, c[2] * k, o && o.h != null ? o.h : 0.8, FN[0] * this.f, FN[1], e);
  }
  // capsule between local points a,b with radii r1,r2
  capsule(ax, ay, bx, by, r1, r2, rmp, o = {}) {
    const AX = this.ox + this.f * ax, AY = this.oy + ay, BX = this.ox + this.f * bx, BY = this.oy + by;
    const R = Math.max(r1, r2);
    const x0 = Math.floor(Math.min(AX, BX) - R - 1), x1 = Math.ceil(Math.max(AX, BX) + R + 1);
    const y0 = Math.floor(Math.min(AY, BY) - R - 1), y1 = Math.ceil(Math.max(AY, BY) + R + 1);
    const dx = BX - AX, dy = BY - AY, ll = dx * dx + dy * dy || 1;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const t = clamp(((px - AX) * dx + (py - AY) * dy) / ll);
      const qx = AX + dx * t, qy = AY + dy * t, r = r1 + (r2 - r1) * t;
      const ex = px - qx, ey = py - qy, d = Math.hypot(ex, ey);
      if (d > r) { if (o.sep && d <= r + 1.1 && this.pc.alpha(x, y)) { const c = o.sep === true ? SEP : o.sep; wpx(this.pc, x, y, c[0], c[1], c[2], 0.3, null); } continue; }
      const nx = ex / (r + 0.6) * this.f, ny = ey / (r + 0.6);
      const edge = o.edge && d > r - 0.85 && (nx * this.f * this.L[0] + ny * this.L[1]) < 0.1;
      this.put(x, y, o.flat ? o.flat : edge ? rmp[0] : this.shade(rmp, nx, ny, x, y, o), nx, ny, o);
    }
  }
  // dome-shaded ellipse at local centre
  disc(cx, cy, rx, ry, rmp, o = {}) {
    const CX = this.ox + this.f * cx, CY = this.oy + cy;
    for (let y = Math.floor(CY - ry - 1); y <= Math.ceil(CY + ry + 1); y++) for (let x = Math.floor(CX - rx - 1); x <= Math.ceil(CX + rx + 1); x++) {
      const u = (x + 0.5 - CX) / rx, v = (y + 0.5 - CY) / ry, d = u * u + v * v;
      if (d > 1) { if (o.sep && ((x + 0.5 - CX) / (rx + 1.1)) ** 2 + ((y + 0.5 - CY) / (ry + 1.1)) ** 2 <= 1 && this.pc.alpha(x, y)) { const c = o.sep === true ? SEP : o.sep; wpx(this.pc, x, y, c[0], c[1], c[2], 0.3, null); } continue; }
      if (o.cut && o.cut(this.lx(x) - cx, this.ly(y) - cy)) continue;
      const nx = u * 0.85 * this.f, ny = v * 0.85;
      this.put(x, y, o.flat ? o.flat : this.shade(rmp, nx, ny, x, y, o), nx, ny, o);
    }
  }
  // polygon (local points); shaded as a soft pillow (normal from centroid offset) unless o.n given
  poly(pts, rmp, o = {}) {
    const P = pts.map(([x, y]) => [this.ox + this.f * x, this.oy + y]);
    let cx = 0, cy = 0, minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
    for (const [x, y] of P) { cx += x; cy += y; minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); }
    cx /= P.length; cy /= P.length;
    const hw = Math.max(1, (maxx - minx) / 2), hh = Math.max(1, (maxy - miny) / 2), pil = o.pillow ?? 0.7;
    for (let y = Math.floor(miny); y <= Math.ceil(maxy); y++) {
      const yc = y + 0.5, xs = [];
      for (let i = 0; i < P.length; i++) {
        const a = P[i], b = P[(i + 1) % P.length];
        if ((a[1] <= yc && b[1] > yc) || (b[1] <= yc && a[1] > yc)) xs.push(a[0] + (yc - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.round(xs[k]); x < Math.round(xs[k + 1]); x++) {
        let nx, ny;
        if (o.n) { nx = o.n[0] * this.f; ny = o.n[1]; } else { nx = clamp((x + 0.5 - cx) / hw, -1, 1) * pil; ny = clamp((yc - cy) / hh, -1, 1) * pil; }
        this.put(x, y, o.flat ? o.flat : this.shade(rmp, nx, ny, x, y, o), nx, ny, o);
      }
    }
  }
  rect(x, y, w, h, rmp, o = {}) { this.poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], rmp, o); }
  // single local pixel (colour, not ramp)
  px(x, y, c, o = NO) { const X = this.X(x) - (this.f < 0 ? 1 : 0), Y = this.Y(y); wpx(this.pc, X, Y, c[0], c[1], c[2], o.h ?? 0.9, o.n ? o.n[0] : null, o.n ? o.n[1] : 0, o.e); }
  line(x0, y0, x1, y1, c, o = {}) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= n; i++) { const t = i / n; this.px(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, typeof c === 'function' ? c(t, i) : c, o); }
  }
  // glowing emissive dot: near-white core + 1-step halo of col
  glow(x, y, r, col, core, o = {}) {
    const k = o.k ?? 1;
    const ec = col.map((v) => Math.min(255, v * k)), cc = core.map((v) => Math.min(255, v * k));
    this.disc(x, y, r + 0.6, r + 0.6, null, { flat: col, e: ec, h: 1 });
    if (r >= 0.9) this.disc(x, y, Math.max(0.6, r - 0.6), Math.max(0.6, r - 0.6), null, { flat: core, e: cc, h: 1 });
    else this.px(x, y, core, { e: cc });
  }
}

// Pick one of `bands` shades spread over the ramp (hard clusters, no dither).
export function band(r, t, bands = 4) {
  const n = r.length, b = Math.min(bands, n);
  const k = Math.min(b - 1, Math.floor(clamp(t) * b));
  return r[Math.round(k * (n - 1) / Math.max(1, b - 1))];
}
// Snap a normal to 8 directions x 2 tilts (flat / bevel / rim) -> stepped engine lighting.
// (writes into the shared FN scratch, no allocation)
const FN = new Float32Array(2), NO = {};
const DIRS = Array.from({ length: 9 }, (_, i) => [Math.cos((i - 4) * PI / 4), Math.sin((i - 4) * PI / 4)]);
export function facet(nx, ny) {
  const l = Math.sqrt(nx * nx + ny * ny); if (l < 0.25) { FN[0] = 0; FN[1] = 0; return FN; }
  const d = DIRS[Math.round(Math.atan2(ny, nx) / (PI / 4)) + 4], m = l < 0.62 ? 0.25 : 0.5;
  FN[0] = d[0] * m; FN[1] = d[1] * m; return FN;
}
// Direct pixel write (no option objects). nx === null -> leave the normal to computeNormals.
export function wpx(pc, x, y, r, g, b, h, nx, ny, e) {
  x |= 0; y |= 0; if (x < 0 || y < 0 || x >= pc.w || y >= pc.h) return;
  const i = y * pc.w + x, j = i * 4, A = pc.albedo;
  A[j] = r; A[j + 1] = g; A[j + 2] = b; A[j + 3] = 255; pc.height[i] = h;
  if (nx !== null && nx !== undefined) { pc.normal[i * 2] = nx; pc.normal[i * 2 + 1] = ny; pc.hasN[i] = 1; }
  if (e) { pc.emissive[i * 3] = e[0]; pc.emissive[i * 3 + 1] = e[1]; pc.emissive[i * 3 + 2] = e[2]; }
}

// 2-bone IK (local coords). Returns elbow point. bend = +1/-1 picks the elbow side.
export function ik2(ax, ay, bx, by, l1, l2, bend = 1) {
  let dx = bx - ax, dy = by - ay; let d = Math.hypot(dx, dy) || 1e-6;
  const dm = Math.min(d, l1 + l2 - 0.01); const s = dm / d; dx *= s; dy *= s; d = dm;
  const a = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  const base = Math.atan2(dy, dx) + a * bend;
  return [ax + Math.cos(base) * l1, ay + Math.sin(base) * l1, ax + dx, ay + dy];
}

// ---------------------------------------------------------------- Enemy base
export class Enemy {
  // cfg: { w, h (hitbox), cw, ch (canvas), oy (feet row in canvas, default ch-2), hp, embers, kb (knockback mult),
  //        gravity, z, name, boss }
  constructor(gl, x, y, game, opts = {}, cfg = {}) {
    this.gl = gl; this.game = game || {}; this.opts = opts; this.cfg = cfg;
    this.body = makeBody(Math.round(x - cfg.w / 2), Math.round(y - cfg.h), cfg.w, cfg.h);
    this.maxHp = this.hp = opts.hp ?? cfg.hp ?? 3;
    this.facing = opts.facing ?? -1;
    this.cw = cfg.cw; this.ch = cfg.ch; this.cox = cfg.cox ?? Math.floor(cfg.cw / 2); this.coy = cfg.coy ?? cfg.ch - 2;
    this.pc = new PixelCanvas(this.cw, this.ch); this.painter = new Painter(this.pc);
    this.set = gl ? canvasSet(gl, this.pc) : null; this.sprite = { set: this.set, x: 0, y: 0, w: this.cw, h: this.ch };
    this.flash = 0; this.kbT = 0; this.dead = false; this.dying = false; this.invuln = 0;
    this.state = 'idle'; this.st = 0; this.t = Math.random() * 10; this.prev = { x: this.body.x, y: this.body.y };
    this.home = { x, y }; this.display = !!opts.display; this.lastFrame = -1; this.dirty = true;
    this.fps = cfg.fps ?? 12; this.gravity = cfg.gravity ?? 900; this.maxFall = 330;
    this.contactDamage = cfg.contact ?? 1; this.z = cfg.z ?? 8;
  }
  // ----- helpers
  get scene() { return this._scene || this.game.scene; }
  get particles() { const s = this.scene; return (s && s.particles) || this.game.particles; }
  get player() { const g = this.game; return g.player || (this.scene && this.scene.player) || null; }
  get cx() { return this.body.x + this.body.w / 2; }
  get cy() { return this.body.y + this.body.h / 2; }
  get feetY() { return this.body.y + this.body.h; }
  get center() { return { x: this.cx, y: this.cy }; }
  setState(s) { if (this.state !== s) { this.state = s; this.st = 0; this.dirty = true; } }
  sfx(name, fallback) { const a = this.game.audio; if (!a || !a.sfx) return; const ok = a.sfx(name); if (!ok && fallback) a.sfx(fallback); }
  // quantised animation clock (pixel-art frame holds)
  q(t, fps = this.fps) { return Math.floor(t * fps + 1e-6) / fps; }
  playerInfo() {
    const p = this.player; if (!p || !p.body) return null;
    const c = p.center || { x: p.body.x + p.body.w / 2, y: p.body.y + p.body.h / 2 };
    const dx = c.x - this.cx, dy = c.y - this.cy;
    return { p, x: c.x, y: c.y, dx, dy, dist: Math.hypot(dx, dy), adx: Math.abs(dx), ady: Math.abs(dy), side: Math.sign(dx) || 1 };
  }
  los(x0, y0, x1, y1) {
    const ph = this.scene && this.scene.physics; if (!ph) return true;
    const d = Math.hypot(x1 - x0, y1 - y0); if (d < 1) return true;
    const h = ph.raycast(x0, y0, x1 - x0, y1 - y0, d);
    return !h.hit || h.dist >= d - 2;
  }
  tileAt(px, py) { const m = this.scene && this.scene.map; return m ? m.at(px, py) : T.EMPTY; }
  solidAt(px, py) { return this.tileAt(px, py) === T.SOLID; }
  groundAt(px, py) {
    const t = this.tileAt(px, py); if (t === T.SOLID || t === T.ONEWAY) return true;
    const ph = this.scene && this.scene.physics;
    if (ph) for (const p of ph.platforms) if (px >= p.x && px < p.x + p.w && py >= p.y && py < p.y + p.h) return true;
    return false;
  }
  ledgeAhead(dir, ahead = 2) { const b = this.body; const fx = dir > 0 ? b.x + b.w + ahead : b.x - ahead - 1; return !this.groundAt(fx, b.y + b.h + 2) && !this.groundAt(fx, b.y + b.h + 9); }
  wallAhead(dir, ahead = 2) { const b = this.body; if (b.onWall === dir) return true; const fx = dir > 0 ? b.x + b.w + ahead : b.x - ahead - 1; return this.solidAt(fx, b.y + b.h - 4) || this.solidAt(fx, b.y + 2) || this.solidAt(fx, b.y + b.h / 2); }
  // standard walker physics step (gravity + knockback decay + tile collision)
  walkPhysics(dt, scene, targetVx, accel = 600) {
    const b = this.body;
    if (this.kbT > 0) { this.kbT -= dt; b.vx *= Math.pow(0.85, dt * 60); }
    else if (targetVx !== null && targetVx !== undefined) {
      if (b.vx < targetVx) b.vx = Math.min(targetVx, b.vx + accel * dt); else b.vx = Math.max(targetVx, b.vx - accel * dt);
    }
    // never get knocked / walk off a ledge unless intended
    if (b.onGround && b.vx && !this.allowFall && this.ledgeAhead(Math.sign(b.vx), 1)) b.vx = 0;
    b.vy = Math.min(this.maxFall, b.vy + this.gravity * dt);
    scene.physics.moveBody(b, dt);
    if (scene.physics.hazardAt(b) === 'pit' && !this.dying) this.die(true);
  }
  flyPhysics(dt, scene, collide = true) {
    const b = this.body;
    if (this.kbT > 0) { this.kbT -= dt; b.vx *= Math.pow(0.88, dt * 60); b.vy *= Math.pow(0.88, dt * 60); }
    if (collide && scene.physics) scene.physics.moveBody(b, dt); else { b.x += b.vx * dt; b.y += b.vy * dt; }
  }
  // ----- combat
  get hurtBoxes() { if (this.dying || this.display) return []; const b = this.body; return [{ x: b.x, y: b.y, w: b.w, h: b.h }]; }
  get attackBoxes() {
    if (this.dying || this.display || !this.contactDamage) return [];
    const b = this.body; const out = [{ x: b.x + 2, y: b.y + 2, w: b.w - 4, h: b.h - 3, damage: this.contactDamage, kind: 'contact' }];
    if (this.extraAttackBoxes) out.push(...this.extraAttackBoxes());
    return out;
  }
  canHurt(kind) { return true; }
  // part (4th arg): the overlapped hurtbox object, its index in hurtBoxes, or its `part` name.
  resolvePart(part) {
    if (part == null) return undefined;
    if (typeof part === 'object') return part;
    const hb = this.hurtBoxes || [];
    if (typeof part === 'number') return hb[part];
    return hb.find((h) => h.part === part);
  }
  hit(dmg = 1, fromX = this.cx - this.facing, kind = 'slash', part) {
    if (this.dying || this.dead || this.display) return false;
    const box = this.resolvePart(part), fin = kind === 'finisher' || kind === 'heavy';
    if (this.invuln > 0 || !this.canHurt(kind, box)) { this.clang(fromX); return false; }
    const mult = this.damageMult ? this.damageMult(kind, box) : 1;
    this.hp -= dmg * mult; this.flash = 2; this.dirty = true;
    if (this.hpFloor) { const f = this.hpFloor(); if (f != null && this.hp < f) this.hp = f; }
    const dir = Math.sign(this.cx - fromX) || -this.facing;
    // light hits nudge (60 px/s, 0.08 s) so the 3-hit chain connects; the finisher launches
    const kb = (this.cfg.kb ?? 1) * (fin ? 220 : 60);
    if (kb > 0) { this.body.vx = dir * kb; if (fin && this.cfg.kb !== 0) this.body.vy = Math.min(this.body.vy, -80 * (this.cfg.kb ?? 1)); this.kbT = fin ? 0.14 : 0.08; }
    const P = this.particles;
    if (P) {
      P.emit('spark', this.cx - dir * this.body.w * 0.3, this.cy, 8, { vx: [dir * 40, dir * 220], vy: [-140, 40] });
      P.emit('spark', this.cx - dir * this.body.w * 0.3, this.cy, 3, { color: ['#ffffff'], life: [0.08, 0.16], vx: [dir * 80, dir * 260], vy: [-60, 60] });
    }
    this.sfx('enemy_hit', 'hit');
    this.onHit && this.onHit(dmg, fromX, kind, dir, box);
    if (this.hp <= 0) { this.hp = 0; this.game.hitstop && this.game.hitstop(8); this.die(); return true; }
    this.game.hitstop && this.game.hitstop(fin ? 6 : 3);
    return false;
  }
  clang(fromX) {
    const P = this.particles; const dir = Math.sign(this.cx - fromX) || 1;
    P && P.emit('spark', this.cx - dir * this.body.w * 0.4, this.cy, 4, { color: ['#c8e8ff', '#ffffff'], vx: [-dir * 40, -dir * 160] });
    this.sfx('clang', 'land');
  }
  die(silent = false) {
    if (this.dying) return;
    this.dying = true; this.st = 0; this.flash = 0;
    if (!silent) {
      this.shatter();
      const n = this.opts.embers ?? this.cfg.embers ?? 2;
      if (n && this.game.spawnEmbers) this.game.spawnEmbers(this.cx, this.cy, n);
      this.sfx('enemy_death', 'death');
      this.game.shake && this.game.shake(this.cfg.boss ? 0.8 : 0.25);
    }
    this.onDeath && this.onDeath();
    if (!this.cfg.boss) this.dead = true;
  }
  // break the last raster into pixel debris (physical particles in their own colours)
  shatter(stride = 1, max = this.cfg.boss ? 260 : 70) {
    const P = this.particles; if (!P) return;
    const pc = this.pc, wx = this.drawX ?? (this.cx - this.cox), wy = this.drawY ?? (this.feetY - this.coy);
    const cxl = this.cx - wx, cyl = this.cy - wy;
    let count = 0; const total = this.countOpaque(stride); const keep = Math.min(1, max / Math.max(1, total));
    for (let y = 0; y < pc.h; y += stride) for (let x = 0; x < pc.w; x += stride) {
      const i = y * pc.w + x; if (!pc.albedo[i * 4 + 3]) continue;
      if (Math.random() > keep) continue;
      const c = '#' + [0, 1, 2].map((k) => pc.albedo[i * 4 + k].toString(16).padStart(2, '0')).join('');
      const dx = x - cxl, dy = y - cyl, d = Math.hypot(dx, dy) || 1;
      const sp = 30 + Math.random() * 90;
      P.emit({ life: [0.6, 1.3], size: Math.random() < 0.35 ? 2 : 1, vx: dx / d * sp + (Math.random() - 0.5) * 30, vy: dy / d * sp - 60 - Math.random() * 90, gravity: 460, drag: 0.6, color: c, emissive: 0, fade: true, wind: 0.02 }, wx + x, wy + y, 1);
      count++;
    }
    P.emit('ember', this.cx, this.cy, 6 + (this.cfg.boss ? 20 : 0), { spread: this.body.w / 2 });
    P.emit('dust', this.cx, this.feetY - 2, 8, { spread: this.body.w / 2 });
    return count;
  }
  countOpaque(stride) { let n = 0; const pc = this.pc; for (let y = 0; y < pc.h; y += stride) for (let x = 0; x < pc.w; x += stride) if (pc.albedo[(y * pc.w + x) * 4 + 3]) n++; return n; }
  // ----- frame
  update(dt, scene) {
    this._scene = scene || this._scene;
    this.prev.x = this.body.x; this.prev.y = this.body.y;
    this.t += dt; this.st += dt;
    if (this.flash > 0) { this.flash--; if (this.flash === 0) this.dirty = true; }
    if (this.invuln > 0) this.invuln -= dt;
    if (this.dead) return;
    if (this.dying) { this.updateDying && this.updateDying(dt, this.scene); return; }
    if (this.display) { this.displayUpdate ? this.displayUpdate(dt, this.scene) : null; return; }
    this.think(dt, this.scene);
  }
  think() {}
  // draw(r, alpha, scene) [Scene entity API] or draw(alpha, scene) [CONTRACTS]
  draw(a, b, c) {
    let r, alpha;
    if (typeof a === 'number' || a === undefined) { alpha = a ?? 1; r = this.game.renderer; } else { r = a; alpha = b ?? 1; }
    if (!r || this.disposed || (this.dead && !this.cfg.boss)) return;
    const bx = this.prev.x + (this.body.x - this.prev.x) * alpha, by = this.prev.y + (this.body.y - this.prev.y) * alpha;
    const fx = Math.round(bx + this.body.w / 2), fy = Math.round(by + this.body.h);
    const wx = fx - this.cox, wy = fy - this.coy;
    this.drawX = wx; this.drawY = wy;
    if (!(this.dying && this.cfg.boss && this.gone)) {
      // repaint only when the quantised anim frame changes; `dirty` / alwaysRaster are capped at 24 fps
      const frame = Math.floor(this.t * this.fps), gate = Math.floor(this.t * 24);
      if (frame !== this.lastFrame || ((this.dirty || this.alwaysRaster) && gate !== this.lastGate) || this.flash > 0 || this._flashWas) {
        this.lastFrame = frame; this.lastGate = gate; this.dirty = false; this._flashWas = this.flash > 0;
        const pc = this.pc; pc.clear();
        this.painter.begin(this.cox, this.coy, this.facing < 0);
        this.paint(this.painter, pc, wx, wy);
        if (this.rim !== false) rimLight(pc, this.rimColor(), this.facing < 0 ? 1 : -1, this.rimK ?? 1);
        selOutline(pc, this.outlineColor || OUTLINE);
        if (this.post) this.post(pc);
        if (this.flash > 0) whiten(pc);
        pc.computeNormals(1);
        uploadDirty(this.gl, this.set, pc, this);
      }
      r.sprite(this.sprite, wx, wy, { z: this.z, emissive: this.emissiveMul ?? 1.0, occluder: false, tint: this.tint });
    }
    this.drawLights && this.drawLights(r, wx, wy, fx, fy);
    this.drawExtra && this.drawExtra(r, alpha);
    if (this.game.debugBoxes) this.debugBoxes(r);
  }
  // rim colour = the room's ambient sky colour lifted ~30% (value separation in dark rooms, R2-animation #3)
  rimColor() {
    const env = (this.scene && this.scene.env) || (this.game.renderer && this.game.renderer.env) || null;
    const key = env && env.ambient && env.ambient.sky;
    if (this._rimKey === key && this._rimC) return this._rimC;
    const c = typeof key === 'string' ? hex(key) : [96, 150, 146];
    const L = Math.max(c[0], c[1], c[2]) || 1, k = Math.max(1, 150 / L);   // normalise very dark skies up to a readable value
    this._rimKey = key; this._rimC = c.map((v) => Math.min(255, v * k * 0.7 + 255 * 0.3 * 0.6));
    return this._rimC;
  }
  // free the private GL textures (systems calls this when the room unloads)
  dispose() {
    const gl = this.gl, s = this.set; if (!gl || !s) return;
    for (const k of ['albedo', 'nrm', 'emi']) if (s[k]) { gl.deleteTexture(s[k]); s[k] = null; }
    this.set = null; this.sprite.set = null; this.disposed = true;
    if (this.onDispose) this.onDispose();
  }
  // local canvas point -> world (for lights placed on rig parts)
  w(lx, ly) { const fx = this.drawX != null ? this.drawX + this.cox : this.cx, fy = this.drawY != null ? this.drawY + this.coy : this.feetY; return [fx + (this.facing < 0 ? -lx : lx), fy + ly]; }
  // local -> world from the live body (sim-time, not interpolated)
  wb(lx, ly) { return [this.cx + (this.facing < 0 ? -lx : lx), this.feetY + ly]; }
  light(r, lx, ly, color, radius, intensity, o = {}) {
    let [x, y] = this.w(lx, ly);
    r.light({ x, y, color: typeof color === 'string' ? rgbf(color) : color.length === 3 && color[0] > 1.5 ? color.map((v) => v / 255) : color, radius, intensity, z: o.z ?? 20, halo: o.halo ?? 0.6, shadow: o.shadow ?? false, k: o.k ?? 8, falloff: o.falloff, type: o.type, dir: o.dir, cone: o.cone, range: o.range });
  }
  debugBoxes(r) {
    for (const h of this.hurtBoxes) r.rect(h.x, h.y, h.w, h.h, [0.2, 1, 0.3, 0.35], { pass: 'front', z: 90 });
    for (const a of this.attackBoxes) r.rect(a.x, a.y, a.w, a.h, [1, 0.2, 0.2, 0.45], { pass: 'front', z: 91 });
  }
}

// Hit flash = palette swap to two light shades (no emissive -> no bloom ball).
const FL_HI = hex('#e8f0f0'), FL_LO = hex('#98a6aa');
export function whiten(pc) {
  const A = pc.albedo, E = pc.emissive;
  for (let i = 0, n = pc.w * pc.h; i < n; i++) if (A[i * 4 + 3]) {
    const lum = A[i * 4] * 0.3 + A[i * 4 + 1] * 0.59 + A[i * 4 + 2] * 0.11, c = lum > 40 ? FL_HI : FL_LO;
    A[i * 4] = c[0]; A[i * 4 + 1] = c[1]; A[i * 4 + 2] = c[2]; E[i * 3] = E[i * 3 + 1] = E[i * 3 + 2] = 0;
  }
}
// Selective outline: dark outline on the shadow side (below / right of the light), a darkened copy of the
// neighbour on the lit side (top / left) so silhouettes stay crisp without a uniform black line.
let _olBuf = new Int32Array(4096);
// 1 px rim on the top + back silhouette edge (opaque pixels with an empty neighbour above or behind), skipping
// emissive pixels: blends albedo toward the rim colour and adds a faint emissive so it survives unlit rooms.
let _rimBuf = new Int32Array(1024);
export function rimLight(pc, col, back = -1, k = 1) {
  const w = pc.w, h = pc.h, A = pc.albedo, E = pc.emissive; let n = 0;
  for (let y = 1; y < h; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; if (!A[i * 4 + 3]) continue;
    if (A[(i - w) * 4 + 3] && A[(i + back) * 4 + 3]) continue;
    if (E[i * 3] + E[i * 3 + 1] + E[i * 3 + 2] > 60) continue;
    if (n >= _rimBuf.length) { const nb = new Int32Array(_rimBuf.length * 2); nb.set(_rimBuf); _rimBuf = nb; }
    _rimBuf[n++] = i;
  }
  const a = 0.5 * k, e = 0.14 * k;
  for (let q = 0; q < n; q++) {
    const i = _rimBuf[q], j = i * 4;
    A[j] += (col[0] - A[j]) * a; A[j + 1] += (col[1] - A[j + 1]) * a; A[j + 2] += (col[2] - A[j + 2]) * a;
    E[i * 3] = Math.max(E[i * 3], col[0] * e); E[i * 3 + 1] = Math.max(E[i * 3 + 1], col[1] * e); E[i * 3 + 2] = Math.max(E[i * 3 + 2], col[2] * e);
  }
}

export function selOutline(pc, dark = OUTLINE) {
  const w = pc.w, h = pc.h, A = pc.albedo; let n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (A[i * 4 + 3]) continue;
    // empty pixel above/left of the sprite = lit side (tinted neighbour); below/right = dark outline
    const dn = y + 1 < h && A[(i + w) * 4 + 3], rt = x + 1 < w && A[(i + 1) * 4 + 3];
    const up = y > 0 && A[(i - w) * 4 + 3], lf = x > 0 && A[(i - 1) * 4 + 3];
    if (!dn && !rt && !up && !lf) continue;
    if (n + 2 > _olBuf.length) { const nb = new Int32Array(_olBuf.length * 2); nb.set(_olBuf); _olBuf = nb; }
    _olBuf[n++] = i; _olBuf[n++] = up || lf ? -1 : dn ? i + w : i + 1;
  }
  for (let k = 0; k < n; k += 2) {
    const i = _olBuf[k], src = _olBuf[k + 1], j = i * 4, x = i % w, y = (i / w) | 0;
    if (src < 0) wpx(pc, x, y, dark[0], dark[1], dark[2], 0.1, null);
    else { const q = src * 4; wpx(pc, x, y, A[q] * 0.42 + dark[0] * 0.3, A[q + 1] * 0.42 + dark[1] * 0.3, A[q + 2] * 0.42 + dark[2] * 0.3, 0.1, null); }
    void j;
  }
}

// Dither-erase pixels of a canvas: keep where keep(x,y) returns true (ordered transparency in-sprite).
export function ditherMask(pc, fn) {
  for (let y = 0; y < pc.h; y++) for (let x = 0; x < pc.w; x++) {
    const i = y * pc.w + x; if (!pc.albedo[i * 4 + 3]) continue;
    const a = fn(x, y); if (a < 1 && a <= bayer(x, y)) pc.erase(x, y);
  }
}

// Brightness of scene light at a world point (lights + the player's lantern). 0..~2
export function lightLevelAt(scene, x, y, player) {
  let L = 0;
  if (scene && scene.lights) for (const l of scene.lights) {
    if (l.parallax && l.parallax !== 1) continue;
    const R = l.radius || 60, d = Math.hypot(l.x - x, l.y - y); if (d > R) continue;
    const f = 1 - (d / R) ** 2; L += f * f * (l.base ?? l.intensity ?? 1);
  }
  if (player && player.body) {
    const c = player.center || { x: player.body.x + 4, y: player.body.y + 9 };
    const R = player.lanternRadius || 70, d = Math.hypot(c.x - x, c.y - y);
    if (d < R) { const f = 1 - (d / R) ** 2; L += f * f * 1.2; }
  }
  return L;
}

export { mixc, hex, rgbf, clamp, valueNoise, bayer };

// r.light() wrapper.
export function safeLight(r, o) { r.light(o); } // (engine now guards NaN lights; kept as the single call site)

// Upload only the bounding box of painted pixels (union with the previous frame's box so stale pixels
// get cleared), packing into per-canvas cached buffers: no per-frame typed-array allocation.
export function uploadDirty(gl, set, pc, owner) {
  if (!gl || !set) return;
  const w = pc.w, h = pc.h, A = pc.albedo;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) { const row = y * w; for (let x = 0; x < w; x++) if (A[(row + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; } }
  const pb = owner._bb;
  if (x1 < 0) { if (!pb) return; x0 = pb[0]; y0 = pb[1]; x1 = pb[2]; y1 = pb[3]; owner._bb = null; }
  else { owner._bb = [x0, y0, x1, y1]; if (pb) { x0 = Math.min(x0, pb[0]); y0 = Math.min(y0, pb[1]); x1 = Math.max(x1, pb[2]); y1 = Math.max(y1, pb[3]); } }
  const rw = x1 - x0 + 1, rh = y1 - y0 + 1, n = rw * rh;
  const ex = pc._enUp || (pc._enUp = { a: new Uint8Array(w * h * 4), n: new Uint8Array(w * h * 4), e: new Uint8Array(w * h * 4) });
  const EA = ex.a, EN = ex.n, EE = ex.e, H = pc.height, N = pc.normal, E = pc.emissive, O = pc.occ;
  let k = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++, k += 4) {
    const i = y * w + x, j = i * 4, a = A[j + 3];
    EA[k] = A[j]; EA[k + 1] = A[j + 1]; EA[k + 2] = A[j + 2]; EA[k + 3] = a;
    EN[k] = N[i * 2] * 127 + 128; EN[k + 1] = N[i * 2 + 1] * 127 + 128; EN[k + 2] = (H[i] < 0 ? 0 : H[i] > 1 ? 1 : H[i]) * 255; EN[k + 3] = a ? (pc.occluder ? 255 : O[i]) : 0;
    EE[k] = E[i * 3]; EE[k + 1] = E[i * 3 + 1]; EE[k + 2] = E[i * 3 + 2]; EE[k + 3] = 255;
  }
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.bindTexture(gl.TEXTURE_2D, set.albedo); gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, y0, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, EA.subarray(0, n * 4));
  gl.bindTexture(gl.TEXTURE_2D, set.nrm); gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, y0, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, EN.subarray(0, n * 4));
  gl.bindTexture(gl.TEXTURE_2D, set.emi); gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, y0, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, EE.subarray(0, n * 4));
}

// Dithered fog crescent (floor shockwave visual): 1 px clusters, solid core, 50 % dithered soft edge,
// leaning in the travel direction. x = leading edge, floorY = floor line.
export function drawCrescent(r, x, floorY, dir, H, t, a, color = [0.82, 0.95, 0.9], W = 16) {
  const x0 = Math.round(x), ph = Math.floor(t * 20) & 1;
  for (let i = 0; i < W; i++) {
    const u = i / (W - 1), hh = Math.round(H * Math.pow(Math.sin(PI * u), 0.8) * (u > 0.6 ? 1 : 0.55 + 0.75 * u));
    const px = x0 - dir * (W - 1 - i);
    for (let j = 0; j < hh; j++) {
      const outer = j > hh * 0.55 || i < 4;
      if (outer && ((px + j + ph) & 1)) continue;
      const core = !outer && j < hh * 0.35, c = core ? CR_CORE : color;
      r.rect(px, floorY - 1 - j, 1, 1, [c[0], c[1], c[2], a], { pass: 'front', z: 60, emissive: core ? 0.5 : 0.25 });
    }
  }
}
const CR_CORE = [0.92, 1, 0.97];
