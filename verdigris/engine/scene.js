// engine/scene.js — Room container + declarative room format.
// A room is plain JS data (see docs/ENGINE.md):
// { id, district, tiles:[strings], legend, tileStyle, env:{...renderer env},
//   layers:[...], front:[...], fg:[...], props:[{type,x,y,...}], lights:[...],
//   doors:[...], spawns:{name:[x,y]}, platforms:[...], emitters:[...] }
// Props are produced by registered factories so content builders add new types with
// registerProp(type, (def, scene) => ({ sprite, x, y, z, lights, body, update, draw })).

import { TileMap, Physics, T, DEFAULT_LEGEND } from './physics.js';
import { PixelCanvas, canvasSet, bricks, makeRamp, hex, rgbf, valueNoise, hash2, mulc, rampAt } from './pixel.js';
import { Particles } from './particles.js';

const PROPS = new Map();
const TILESTYLES = new Map();
export function registerProp(type, factory) { PROPS.set(type, factory); }
export function registerTileStyle(name, fn) { TILESTYLES.set(name, fn); }
export function hasProp(type) { return PROPS.has(type); }

// Instantiate a prop from its def. Anchor defaults to bottom-centre ('bc'); 'tl' = top-left.
export function makeProp(def, scene) {
  const f = PROPS.get(def.type);
  if (!f) { console.warn('Unknown prop type', def.type); return null; }
  const p = f(def, scene) || {};
  p.def = def;
  if (p.sprite && p.x === undefined) {
    const a = def.anchor || p.anchor || 'bc';
    p.x = a === 'tl' ? def.x : a === 'tc' ? def.x - Math.floor(p.sprite.w / 2) : def.x - Math.floor(p.sprite.w / 2);
    p.y = a === 'tl' || a === 'tc' ? def.y : def.y - p.sprite.h;
  }
  p.z = def.z ?? p.z ?? -10;
  p.parallax = def.parallax ?? p.parallax ?? 1;
  return p;
}

function toLight(l) {
  return { ...l, color: typeof l.color === 'string' ? rgbf(l.color) : (l.color || [1, 1, 1]), base: l.intensity ?? 1 };
}

const CHUNK_O = { z: 0, occluder: true };
// Deep-mass fill (style review #3): solid tiles >= 1 tile inside a mass get a faint emissive floor (their own albedo
// texture + the district 'deep' colour) so unlit interiors read as dressed wall instead of flat #000. Exposed
// tiles get 1/3 of it, tiles 1+ deep the full floor (banded, no gradient).
// tileStyle.deep: false | '#hex' | { color, k (strength multiplier, default 1), tex (albedo share, default 0.45),
//   lum (target emissive luminance of the deep colour in bytes, default 45) }.
export const DEEP_DEFAULT = { A: '#272b21', B: '#10412b', C: '#125545', D: '#2e3844', E: '#1e4a4a', F: '#2f6a5a' };
export class Scene {
  constructor(renderer) { this.r = renderer; this.gl = renderer.gl; this.t = 0; }
  load(def) {
    // free the previous room's baked tile textures (room transitions would otherwise leak GPU memory)
    for (const c of this.chunks || []) for (const k of ['albedo', 'nrm', 'emi']) this.gl.deleteTexture(c.sprite.set[k]);
    // entities/props of the old room own private textures (enemy rasters, props with canvasSet): dispose them.
    // The persistent player (this.player, or anything with e.persistent) survives room changes.
    for (const e of this.entities || []) { const o = e.src || e; if (o === this.player || o.persistent) continue; try { o.dispose && o.dispose(); } catch (err) { console.error('dispose', err); } }
    for (const p of this.props || []) { try { p.dispose && p.dispose(); } catch (err) { console.error('dispose', err); } }
    this.def = def;
    // A room legend fully REPLACES the default one (WORLD.md rooms: only '# = ^ ~' collide; letters are markers).
    // Set legendMerge:true to extend DEFAULT_LEGEND instead.
    const legend = def.legend ? (def.legendMerge ? { ...DEFAULT_LEGEND, ...def.legend } : def.legend) : DEFAULT_LEGEND;
    this.map = TileMap.fromStrings(def.tiles, legend);
    this.physics = new Physics(this.map);
    this.bounds = { x: 0, y: 0, w: this.map.pw, h: def.height ?? this.map.ph };
    this.particles = new Particles(def.maxParticles || 2048);
    this.particles.wind = def.wind || [0, 0];
    this.particles.setTint(def.steamDistrict || def.district); // steam puffs tinted per district
    this.entities = [];
    // environment: resolve sprite items in layers
    const env = { ...(def.env || {}) };
    const resolveLayers = (arr) => (arr || []).map((L) => L.kind === 'sprites' ? { ...L, items: L.items.map((it) => this._layerItem(it)).filter(Boolean) } : L);
    env.layers = resolveLayers(def.layers); env.front = resolveLayers(def.front); env.fg = resolveLayers(def.fg);
    this.env = env;
    this.r.setEnvironment(env);
    // tiles -> baked chunks
    this.chunks = this.bakeTiles(def.tileStyle || { kind: 'masonry' });
    // props, lights, platforms, emitters
    this.props = (def.props || []).map((p) => makeProp(p, this)).filter(Boolean);
    this.lights = (def.lights || []).map(toLight);
    for (const p of this.props) for (const l of p.lights || []) this.lights.push(toLight({ parallax: p.parallax, ...l }));
    for (const p of this.props) if (p.body) this.physics.addPlatform({ ...p.body });
    for (const pl of def.platforms || []) this.physics.addPlatform({ ...pl });
    this.emitters = (def.emitters || []).map((e) => ({ acc: 0, ...e }));
    this.doors = def.doors || [];
    this.spawns = def.spawns || { default: [32, 32] };
    return this;
  }
  _layerItem(it) {
    if (it.sprite) return it;
    const p = makeProp({ anchor: 'bc', ...it }, this);
    if (!p || !p.sprite) return null;
    return { sprite: p.sprite, x: p.x, y: p.y, flipX: it.flipX, tint: it.tint, emissive: it.emissive, fog: it.fog };
  }
  bakeTiles(style) {
    const fn = TILESTYLES.get(style.kind) || TILESTYLES.get('masonry');
    const CH = 256, out = [], m = this.map;
    const dv = style.deep ?? DEEP_DEFAULT[this.def && this.def.district], dO = typeof dv === 'string' ? { color: dv } : dv;
    const deep = dO && dO.color ? { c: hex(dO.color), k: dO.k ?? 1, tex: dO.tex ?? 0.45, lum: dO.lum ?? 45 } : null;
    for (let cy = 0; cy < m.ph; cy += CH) for (let cx = 0; cx < m.pw; cx += CH) {
      const w = Math.min(CH, m.pw - cx), h = Math.min(CH, m.ph - cy);
      // skip empty chunks
      let any = false;
      for (let ty = Math.floor(cy / m.size); ty < Math.ceil((cy + h) / m.size) && !any; ty++)
        for (let tx = Math.floor(cx / m.size); tx < Math.ceil((cx + w) / m.size); tx++) if (m.get(tx, ty) !== T.EMPTY && m.get(tx, ty) !== T.WATER) { any = true; break; }
      if (!any) continue;
      const pc = new PixelCanvas(w, h);
      fn(pc, m, cx, cy, style);
      if (deep) deepFill(pc, m, cx, cy, deep);
      pc.occluder = true;
      pc.computeNormals(style.bevel ?? 1.2);
      const set = canvasSet(this.gl, pc);
      out.push({ sprite: { set, x: 0, y: 0, w, h }, x: cx, y: cy });
    }
    return out;
  }
  addEntity(e) { this.entities.push(e); return e; }
  // Approx. backdrop luminance 0..1 behind a world point (renderer's async 1/8-res probe of the last frames;
  // 0 until the first readback lands). Wren uses > 0.35 to switch to her full outline.
  backdropLum(x, y) { const v = this.r && this.r.backdropLum ? this.r.backdropLum(x, y) : -1; return v < 0 ? 0 : v; }
  update(dt) {
    this.t += dt;
    const bodies = this._bodies || (this._bodies = []); bodies.length = 0;
    for (const e of this.entities) if (e.body) bodies.push(e.body);
    this.physics.updatePlatforms(dt, bodies);
    for (const p of this.props) p.update && p.update(dt, this.t, this);
    for (const e of this.emitters) {
      e.acc += dt * (e.rate || 10);
      while (e.acc >= 1) { e.acc -= 1; this.particles.emit(e.preset, e.x + (Math.random() * 2 - 1) * (e.w || 0) / 2, e.y + (Math.random() * 2 - 1) * (e.h || 0) / 2, 1, e.over || {}); }
    }
    this.particles.update(dt, this.t);
    for (const e of this.entities) e.update && e.update(dt, this);
    // in-place compaction (keeps order, no new array per step)
    const E = this.entities; let k = 0;
    for (let i = 0; i < E.length; i++) if (!E[i].dead) E[k++] = E[i];
    E.length = k;
  }
  // Queue everything into the renderer for this frame (call after renderer.begin).
  draw(alpha = 1) {
    const r = this.r, t = this.t;
    for (const c of this.chunks) r.sprite(c.sprite, c.x, c.y, CHUNK_O);
    for (const p of this.props) {
      if (p.draw) p.draw(r, t, this);
      else if (p.sprite) {
        const o = p._o || (p._o = {}); // per-prop option object, refreshed in place
        o.z = p.z; o.parallax = p.parallax; o.occluder = p.occluder; o.emissive = p.emissive ?? 1; o.fog = p.fog || 0; o.flipX = p.def.flipX; o.pass = p.pass; o.tint = p.tint;
        r.sprite(p.sprite, p.x, p.y, o);
      }
    }
    for (const l of this.lights) {
      let I = l.base;
      if (l.flicker) I *= 1 - l.flicker * (0.5 + 0.5 * (valueNoise(t * (l.flickerHz || 8), l.x * 0.1, 3) * 1.2 - 0.1));
      const q = l._q || (l._q = {}); Object.assign(q, l); q._q = undefined; q.intensity = I; r.light(q);
    }
    // characters (anything with a physics body) are tagged in the G-buffer so front fog can't wipe their silhouette
    for (const e of this.entities) { if (!e.draw) continue; r.entityMask = !!(e.body && !e.noEntityMask); e.draw(r, alpha, this); }
    r.entityMask = false;
    this.particles.draw(r, t);
  }
}

// tile depth = Chebyshev distance (in tiles, capped at 3) to the nearest non-solid tile; per pixel it is
// bilinearly interpolated between tile centres and quantised to flat bands (1/3, 2/3, 1 of the deep floor).
function deepFill(pc, m, ox, oy, deep) {
  const S = m.size, R = 3, solid = (x, y) => (x < 0 || y < 0 || x >= m.w || y >= m.h) ? true : m.get(x, y) === T.SOLID;
  const tx0 = Math.floor(ox / S) - 1, ty0 = Math.floor(oy / S) - 1, tw = Math.ceil(pc.w / S) + 3, th = Math.ceil(pc.h / S) + 3;
  const D = new Float32Array(tw * th);
  for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) {
    const tx = tx0 + i, ty = ty0 + j; let d = 0;
    if (solid(tx, ty)) { d = R; for (let r = 1; r <= R && d === R; r++) for (let v = -r; v <= r && d === R; v++) for (let u = -r; u <= r; u++) if ((Math.abs(u) === r || Math.abs(v) === r) && !solid(tx + u, ty + v)) { d = r - 1; break; } }
    D[j * tw + i] = d;
  }
  const A = pc.albedo, E = pc.emissive, c = deep.c, tex = deep.tex;
  // scale so the deep colour itself emits at luminance `lum` (bytes, default 45 ~ L 0.18 before grade/levels;
  // anything much lower is crushed to #000 by the post levels quantiser)
  const k = deep.k * deep.lum / Math.max(4, 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);
  for (let y = 0; y < pc.h; y++) {
    const fy = (oy + y + 0.5) / S - 0.5 - ty0, j0 = Math.floor(fy), wy = fy - j0;
    for (let x = 0; x < pc.w; x++) {
      const i4 = (y * pc.w + x) * 4; if (!A[i4 + 3]) continue;
      if (m.get(Math.floor((ox + x) / S), Math.floor((oy + y) / S)) !== T.SOLID) continue;
      const fx = (ox + x + 0.5) / S - 0.5 - tx0, i0 = Math.floor(fx), wx = fx - i0;
      const d = (D[j0 * tw + i0] * (1 - wx) + D[j0 * tw + i0 + 1] * wx) * (1 - wy) + (D[(j0 + 1) * tw + i0] * (1 - wx) + D[(j0 + 1) * tw + i0 + 1] * wx) * wy;
      const q = Math.floor(Math.min(1, (d + 0.5) / 1.5) * 3 + 0.001) / 3 * k; // flat bands: exposed tiles 1/3, full from 1 tile deep
      if (q <= 0) continue;
      const i3 = (y * pc.w + x) * 3;
      for (let ch = 0; ch < 3; ch++) {
        const e = (A[i4 + ch] * tex + c[ch] * (1 - tex)) * q;
        if (e > E[i3 + ch]) E[i3 + ch] = e;
      }
    }
  }
}

// ------------------------------------------------------------------ default tile style
// Masonry: brick courses in world space; exposed tops get a lit capstone course,
// exposed bottoms a dark soffit, one-way tiles a timber/iron beam, spikes iron teeth.
registerTileStyle('masonry', (pc, m, ox, oy, st) => {
  const S = m.size;
  const ramp = (st.ramp || ['#0f0b08', '#1e1610', '#30241a', '#463526', '#5e4832', '#785c40']).map(hex);
  const capRamp = (st.capRamp || ['#1e1711', '#3e3022', '#64503a', '#8e7254', '#b8966c']).map(hex);
  const mortar = st.mortar || '#110d0a';
  const tx0 = Math.floor(ox / S), ty0 = Math.floor(oy / S), tx1 = Math.ceil((ox + pc.w) / S), ty1 = Math.ceil((oy + pc.h) / S);
  for (let ty = ty0; ty < ty1; ty++) for (let tx = tx0; tx < tx1; tx++) {
    const t = m.get(tx, ty), px = tx * S - ox, py = ty * S - oy;
    if (t === T.SOLID) {
      const up = m.get(tx, ty - 1) === T.SOLID, dn = ty + 1 >= m.h ? true : m.get(tx, ty + 1) === T.SOLID;
      bricks(pc, px, py, S, S, { ramp, mortar, bh: st.bh || 5, bw: st.bw || 13, ox, oy, seed: st.seed || 1, topLight: 0.14, depthShade: 0 });
      // depth darkening of deep faces: rows further from exposed top get darker
      let depth = 0; for (let k = 1; k < 4; k++) if (m.get(tx, ty - k) === T.SOLID) depth++; else break;
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const d = (depth * S + j) / (S * 2.2);
        if (d > 0.25) pc.tint(px + i, py + j, 1 - Math.min(0.55, (d - 0.25) * 0.5));
      }
      if (!up) { // capstone course
        const capH = st.capH || 4;
        for (let j = 0; j < capH; j++) for (let i = 0; i < S; i++) {
          const wx = tx * S + i, seg = Math.floor((wx + 3) / 19), lx = (wx + 3) - seg * 19;
          let v = 0.55 + hash2(seg, ty, 9) * 0.25 + (valueNoise(wx * 0.3, j, 4) - 0.5) * 0.3;
          if (j === 0) v += 0.35; if (j === capH - 1) v -= 0.45; if (lx === 0) v = 0.05;
          pc.set(px + i, py + j, rampAt(capRamp, v, px + i, py + j), { h: j === 0 ? 1 : 0.8, n: [0, j === 0 ? -0.8 : j === capH - 1 ? 0.6 : -0.2] });
        }
        for (let i = 0; i < S; i++) { pc.tint(px + i, py + capH, 0.5); pc.tint(px + i, py + capH + 1, 0.75); }
        // weeds / rubble flecks on top
        for (let i = 0; i < S; i++) if (hash2(tx * S + i, ty, 21) < 0.08) pc.set(px + i, py - 1, mulc(capRamp[2], 0.7), { h: 0.9 });
      }
      if (!dn) for (let j = S - 3; j < S; j++) for (let i = 0; i < S; i++) pc.tint(px + i, py + j, 0.45 + (j - S + 3) * -0.1);
      const lf = m.get(tx - 1, ty) === T.SOLID || tx === 0, rt = m.get(tx + 1, ty) === T.SOLID || tx === m.w - 1;
      if (!lf) for (let j = 0; j < S; j++) { pc.tint(px, py + j, 1.25); }
      if (!rt) for (let j = 0; j < S; j++) { pc.tint(px + S - 1, py + j, 0.5); }
    } else if (t === T.ONEWAY) {
      for (let i = 0; i < S; i++) {
        pc.set(px + i, py, capRamp[3], { h: 1, n: [0, -0.8] }); pc.set(px + i, py + 1, capRamp[2]); pc.set(px + i, py + 2, capRamp[1]); pc.set(px + i, py + 3, ramp[0]);
        if (i % 8 === 2) { pc.set(px + i, py + 4, ramp[1]); pc.set(px + i, py + 5, ramp[0]); }
      }
    } else if (t === T.SPIKE) {
      for (let k = 0; k < S; k += 4) for (let j = 0; j < 7; j++) {
        const w = Math.floor((7 - j) / 3);
        for (let i = -w; i <= w; i++) pc.set(px + k + 2 + i, py + S - 1 - j, i < 0 ? hex('#6a7470') : hex('#2a302e'), { h: 0.8 });
      }
    } else if (t === T.LADDER) {
      for (let j = 0; j < S; j++) { pc.set(px + 3, py + j, hex('#3a2e22')); pc.set(px + 12, py + j, hex('#3a2e22')); if (j % 5 === 2) for (let i = 4; i < 12; i++) pc.set(px + i, py + j, hex('#6a5238')); }
    }
  }
});
