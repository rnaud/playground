// engine/physics.js — tile collision with integer 1px-step movement (sub-pixel
// remainders), one-way platforms, ladders, hazards, moving platforms, raycasts,
// AABB helpers and a spatial hash.

export const TILE = 16;
export const T = { EMPTY: 0, SOLID: 1, ONEWAY: 2, SPIKE: 3, LADDER: 4, WATER: 5 };
export const DEFAULT_LEGEND = { '#': T.SOLID, 'B': T.SOLID, '=': T.ONEWAY, '^': T.SPIKE, 'H': T.LADDER, '~': T.WATER };

export class TileMap {
  constructor(w, h, size = TILE) { this.w = w; this.h = h; this.size = size; this.t = new Uint8Array(w * h); this.chars = new Array(w * h).fill('.'); }
  static fromStrings(rows, legend = DEFAULT_LEGEND, size = TILE) {
    const h = rows.length, w = Math.max(...rows.map((r) => r.length));
    const m = new TileMap(w, h, size);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ch = rows[y][x] || '.';
      m.chars[y * w + x] = ch;
      m.t[y * w + x] = legend[ch] ?? T.EMPTY;
    }
    return m;
  }
  // Out of bounds: above/below = empty; left/right extend the edge column (a wall at the edge stays a wall,
  // an opening at the edge is a door the body can walk through — the game layer handles the transition).
  get(tx, ty) { if (ty < 0 || ty >= this.h) return T.EMPTY; if (tx < 0) tx = 0; else if (tx >= this.w) tx = this.w - 1; return this.t[ty * this.w + tx]; }
  char(tx, ty) { return (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) ? '.' : this.chars[ty * this.w + tx]; }
  set(tx, ty, v) { if (tx >= 0 && ty >= 0 && tx < this.w && ty < this.h) this.t[ty * this.w + tx] = v; }
  at(px, py) { return this.get(Math.floor(px / this.size), Math.floor(py / this.size)); }
  isSolid(tx, ty) { return this.get(tx, ty) === T.SOLID; }
  get pw() { return this.w * this.size; }
  get ph() { return this.h * this.size; }
}

export const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
export const contains = (a, x, y) => x >= a.x && y >= a.y && x < a.x + a.w && y < a.y + a.h;

export function makeBody(x, y, w, h, extra = {}) {
  return { x, y, w, h, vx: 0, vy: 0, rx: 0, ry: 0, onGround: false, wasGround: false, onWall: 0, hitCeiling: false,
    dropThrough: 0, platform: null, onLadder: false, ...extra };
}

export class Physics {
  constructor(map) { this.map = map; this.platforms = []; }
  addPlatform(p) { // {x,y,w,h, oneway, path:[[x,y],...], speed, t}
    Object.assign(p, { vx: 0, vy: 0, rx: 0, ry: 0 }); this.platforms.push(p); return p;
  }
  // Is the rectangle blocked? dirY>0 means moving down (one-way platforms only block downward
  // movement when the body's bottom was at/above their top).
  blocked(b, x, y, dirY, prevBottom) {
    const m = this.map, s = m.size;
    const x0 = Math.floor(x / s), x1 = Math.floor((x + b.w - 1) / s), y0 = Math.floor(y / s), y1 = Math.floor((y + b.h - 1) / s);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      const t = m.get(tx, ty);
      if (t === T.SOLID) return true;
      if (t === T.ONEWAY && dirY > 0 && !b.dropThrough && prevBottom <= ty * s && y + b.h > ty * s) return true;
    }
    for (const p of this.platforms) {
      if (!(x < p.x + p.w && x + b.w > p.x && y < p.y + p.h && y + b.h > p.y)) continue;
      if (!p.oneway) return true;
      if (dirY > 0 && !b.dropThrough && prevBottom <= p.y) return true;
    }
    return false;
  }
  // Move a body by its velocity over dt, one pixel at a time on each axis.
  moveBody(b, dt) {
    b.wasGround = b.onGround; b.onWall = 0; b.hitCeiling = false;
    if (b.dropThrough > 0) b.dropThrough -= dt;
    this.moveX(b, b.vx * dt);
    b.onGround = false;
    this.moveY(b, b.vy * dt);
    // ground probe (also when standing still)
    if (!b.onGround && b.vy >= 0 && this.blocked(b, b.x, b.y + 1, 1, b.y + b.h)) b.onGround = true;
    // walls probe
    if (this.blocked(b, b.x + 1, b.y, 0, 0)) b.onWall = 1; else if (this.blocked(b, b.x - 1, b.y, 0, 0)) b.onWall = -1;
    b.platform = b.onGround ? this.platforms.find((p) => b.x < p.x + p.w && b.x + b.w > p.x && b.y + b.h === p.y) || null : null;
  }
  moveX(b, amt) {
    b.rx += amt; let move = Math.round(b.rx); if (!move) return false; b.rx -= move;
    const s = Math.sign(move);
    while (move) {
      if (this.blocked(b, b.x + s, b.y, 0, 0)) {
        // step up a 1px lip when grounded (smooth over uneven art)
        b.vx = 0; b.rx = 0; return true;
      }
      b.x += s; move -= s;
    }
    return false;
  }
  moveY(b, amt) {
    b.ry += amt; let move = Math.round(b.ry); if (!move) return false; b.ry -= move;
    const s = Math.sign(move);
    while (move) {
      if (this.blocked(b, b.x, b.y + s, s, b.y + b.h)) {
        if (s > 0) b.onGround = true; else b.hitCeiling = true;
        b.vy = 0; b.ry = 0; return true;
      }
      b.y += s; move -= s;
    }
    return false;
  }
  // Advance moving platforms along their paths and carry riders.
  updatePlatforms(dt, bodies = []) {
    for (const p of this.platforms) {
      if (!p.path || p.path.length < 2) continue;
      p.t = (p.t || 0) + dt * (p.speed || 30);
      // ping-pong along polyline by distance
      const segs = []; let total = 0;
      for (let i = 0; i < p.path.length - 1; i++) { const a = p.path[i], c = p.path[i + 1]; const l = Math.hypot(c[0] - a[0], c[1] - a[1]); segs.push(l); total += l; }
      let d = p.t % (total * 2); if (d > total) d = total * 2 - d;
      let i = 0; while (i < segs.length - 1 && d > segs[i]) { d -= segs[i]; i++; }
      const a = p.path[i], c = p.path[i + 1], f = segs[i] ? d / segs[i] : 0;
      const nx = Math.round(a[0] + (c[0] - a[0]) * f), ny = Math.round(a[1] + (c[1] - a[1]) * f);
      const dx = nx - p.x, dy = ny - p.y;
      const riders = bodies.filter((b) => b.x < p.x + p.w && b.x + b.w > p.x && b.y + b.h === p.y);
      p.x = nx; p.y = ny; p.vx = dx / dt; p.vy = dy / dt;
      for (const r of riders) { this.moveX(r, dx); r.y += dy; if (dy > 0) r.onGround = true; }
      // push bodies out horizontally if a solid platform moves into them
      if (!p.oneway) for (const b of bodies) if (!riders.includes(b) && overlap(b, p)) { if (dx > 0) b.x = p.x + p.w; else if (dx < 0) b.x = p.x - b.w; }
    }
  }
  // Tile at a point / hazards overlapping a box.
  hazardAt(b) {
    const m = this.map, s = m.size;
    const x0 = Math.floor(b.x / s), x1 = Math.floor((b.x + b.w - 1) / s), y0 = Math.floor(b.y / s), y1 = Math.floor((b.y + b.h - 1) / s);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      const t = m.get(tx, ty);
      if (t === T.SPIKE) { // spikes occupy the lower half of the tile
        if (b.y + b.h > ty * s + s * 0.5) return 'spike';
      }
      if (t === T.WATER) return 'water';
    }
    if (b.y > m.ph + 32) return 'pit';
    return null;
  }
  onLadder(b) { const cx = b.x + b.w / 2; return this.map.at(cx, b.y + b.h - 1) === T.LADDER || this.map.at(cx, b.y + 2) === T.LADDER; }
  // DDA raycast against solid tiles. Returns {hit, x, y, dist, nx, ny, tx, ty}.
  raycast(x, y, dx, dy, maxDist = 512, solidOneway = false) {
    const m = this.map, s = m.size, len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
    let tx = Math.floor(x / s), ty = Math.floor(y / s);
    const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1;
    const tdx = Math.abs(s / (dx || 1e-9)), tdy = Math.abs(s / (dy || 1e-9));
    let tmx = dx > 0 ? ((tx + 1) * s - x) / dx : dx < 0 ? (x - tx * s) / -dx : Infinity;
    let tmy = dy > 0 ? ((ty + 1) * s - y) / dy : dy < 0 ? (y - ty * s) / -dy : Infinity;
    let dist = 0, nx = 0, ny = 0;
    for (let i = 0; i < 256 && dist <= maxDist; i++) {
      const t = m.get(tx, ty);
      if (t === T.SOLID || (solidOneway && t === T.ONEWAY && ny < 0)) return { hit: true, x: x + dx * dist, y: y + dy * dist, dist, nx, ny, tx, ty };
      if (tmx < tmy) { dist = tmx; tmx += tdx; tx += stepX; nx = -stepX; ny = 0; } else { dist = tmy; tmy += tdy; ty += stepY; nx = 0; ny = -stepY; }
    }
    return { hit: false, x: x + dx * maxDist, y: y + dy * maxDist, dist: maxDist, nx: 0, ny: 0 };
  }
}

// Uniform-grid spatial hash for entity broadphase.
export class SpatialHash {
  constructor(cell = 64) { this.cell = cell; this.map = new Map(); }
  clear() { this.map.clear(); }
  _k(x, y) { return x * 73856093 ^ y * 19349663; }
  insert(o) {
    const c = this.cell, x0 = Math.floor(o.x / c), x1 = Math.floor((o.x + o.w) / c), y0 = Math.floor(o.y / c), y1 = Math.floor((o.y + o.h) / c);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const k = this._k(x, y); let a = this.map.get(k); if (!a) this.map.set(k, a = []); a.push(o); }
  }
  query(r, out = []) {
    const c = this.cell, seen = new Set(), x0 = Math.floor(r.x / c), x1 = Math.floor((r.x + r.w) / c), y0 = Math.floor(r.y / c), y1 = Math.floor((r.y + r.h) / c);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const a = this.map.get(this._k(x, y)); if (!a) continue;
      for (const o of a) if (!seen.has(o) && overlap(o, r)) { seen.add(o); out.push(o); }
    }
    return out;
  }
}
