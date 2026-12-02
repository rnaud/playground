// game/player/fx.js — Wren VFX helpers: ember afterimages (silhouette ghosts in the ember ramp),
// particle recipes (dust, sparks, flame streak, updraft ring, flare ring), audio with fallbacks.
import { PixelCanvas, canvasSet, updateSet, hex } from '../../engine/pixel.js';

const EMBER = ['#401010', '#c04020', '#ff7030', '#ffb040', '#ffd070', '#fff3c0'].map(hex);

// Uploads only the dirty rectangle (bbox of this paint ∪ previous paint) of a PixelCanvas into a texture set,
// packing into preallocated buffers (no per-frame allocation).
export class RectUploader {
  constructor(w, h) { this.w = w; this.h = h; this.alb = new Uint8Array(w * h * 4); this.nrm = new Uint8Array(w * h * 4); this.emi = new Uint8Array(w * h * 4); this.px0 = 0; this.py0 = 0; this.px1 = w - 1; this.py1 = h - 1; }
  upload(gl, set, pc) {
    if (!gl || !set) return;
    const w = pc.w, h = pc.h, A = pc.albedo, Hh = pc.height, N = pc.normal, E = pc.emissive;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) { const row = y * w; for (let x = 0; x < w; x++) if (A[(row + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; } }
    const ux0 = Math.min(x0, this.px0), uy0 = Math.min(y0, this.py0), ux1 = Math.max(x1, this.px1), uy1 = Math.max(y1, this.py1);
    this.px0 = x0; this.py0 = y0; this.px1 = x1; this.py1 = y1;
    if (ux1 < ux0 || uy1 < uy0) return;
    const rw = ux1 - ux0 + 1, rh = uy1 - uy0 + 1;
    let k = 0;
    for (let y = uy0; y <= uy1; y++) for (let x = ux0; x <= ux1; x++, k += 4) {
      const i = y * w + x, a = A[i * 4 + 3];
      this.alb[k] = A[i * 4]; this.alb[k + 1] = A[i * 4 + 1]; this.alb[k + 2] = A[i * 4 + 2]; this.alb[k + 3] = a;
      const hv = Hh[i] < 0 ? 0 : Hh[i] > 1 ? 1 : Hh[i];
      this.nrm[k] = Math.round(N[i * 2] * 127 + 128); this.nrm[k + 1] = Math.round(N[i * 2 + 1] * 127 + 128); this.nrm[k + 2] = Math.round(hv * 255); this.nrm[k + 3] = a && pc.occ[i] ? 255 : 0;
      this.emi[k] = E[i * 3]; this.emi[k + 1] = E[i * 3 + 1]; this.emi[k + 2] = E[i * 3 + 2]; this.emi[k + 3] = 255;
    }
    const n = rw * rh * 4;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.bindTexture(gl.TEXTURE_2D, set.albedo); gl.texSubImage2D(gl.TEXTURE_2D, 0, ux0, uy0, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, this.alb.subarray(0, n));
    gl.bindTexture(gl.TEXTURE_2D, set.nrm); gl.texSubImage2D(gl.TEXTURE_2D, 0, ux0, uy0, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, this.nrm.subarray(0, n));
    gl.bindTexture(gl.TEXTURE_2D, set.emi); gl.texSubImage2D(gl.TEXTURE_2D, 0, ux0, uy0, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, this.emi.subarray(0, n));
  }
}
export function deleteSet(gl, set) { if (gl && set) for (const k of ['albedo', 'nrm', 'emi']) if (set[k]) { gl.deleteTexture(set[k]); set[k] = null; } }

// Ember afterimages: silhouette ghosts in the ember ramp. The deferred G-buffer has no translucency, so the
// fade is an ordered dither (50% -> 33% -> 16% coverage) rebuilt when the ghost's age crosses a level.
export class Afterimages {
  constructor(gl, w, h, n = 4) {
    this.gl = gl; this.list = []; this.up = new RectUploader(w, h);
    for (let i = 0; i < n; i++) {
      const pc = new PixelCanvas(w, h);
      this.list.push({ pc, src: new Uint8Array(w * h * 4), set: gl ? canvasSet(gl, pc) : null, x: 0, y: 0, life: 0, max: 0.22, level: -1, up: new RectUploader(w, h) });
    }
    this.next = 0;
  }
  // Copy the silhouette of src (current Wren raster) into a ghost, coloured by height in the ember ramp.
  capture(src, x, y, life = 0.22) {
    const g = this.list[this.next]; this.next = (this.next + 1) % this.list.length;
    const S = g.src, w = src.w, h = src.h, A = src.albedo; S.fill(0);
    let top = h, bot = 0;
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) if (A[(yy * w + xx) * 4 + 3]) { if (yy < top) top = yy; bot = yy; }
    const span = Math.max(1, bot - top);
    for (let yy = top; yy <= bot; yy++) for (let xx = 0; xx < w; xx++) {
      const i = yy * w + xx; if (!A[i * 4 + 3]) continue;
      const v = 1 - (yy - top) / span;                                // brighter at the top
      const edge = xx + 1 >= w || xx < 1 || !A[(i + 1) * 4 + 3] || !A[(i - 1) * 4 + 3];
      const c = EMBER[Math.min(5, Math.max(1, Math.round(1 + v * 2.6 + (edge ? 1 : 0))))];
      S[i * 4] = c[0]; S[i * 4 + 1] = c[1]; S[i * 4 + 2] = c[2]; S[i * 4 + 3] = 255;
    }
    g.x = x; g.y = y; g.life = g.max = life; g.level = -1;
  }
  update(dt) { for (const g of this.list) if (g.life > 0) g.life -= dt; }
  rebuild(g, level) {
    const pc = g.pc, w = pc.w, h = pc.h, S = g.src, A = pc.albedo, E = pc.emissive, H = pc.height;
    pc.clear();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (!S[i * 4 + 3]) continue;
      const keep = level === 0 ? ((x + y) & 1) === 0 : level === 1 ? (x + 2 * y) % 3 === 0 : (x + 3 * y) % 6 === 0;
      if (!keep) continue;
      A[i * 4] = S[i * 4]; A[i * 4 + 1] = S[i * 4 + 1]; A[i * 4 + 2] = S[i * 4 + 2]; A[i * 4 + 3] = 255;
      E[i * 3] = S[i * 4] * 0.55; E[i * 3 + 1] = S[i * 4 + 1] * 0.35; E[i * 3 + 2] = S[i * 4 + 2] * 0.2; H[i] = 0.3;
    }
    g.level = level;
    if (this.gl) g.up.upload(this.gl, g.set, pc);
  }
  draw(r) {
    for (const g of this.list) {
      if (g.life <= 0 || !g.set) continue;
      const f = g.life / g.max, level = f > 0.66 ? 0 : f > 0.33 ? 1 : 2;
      if (level !== g.level) this.rebuild(g, level);
      r.sprite({ set: g.set, x: 0, y: 0, w: g.pc.w, h: g.pc.h }, g.x, g.y, { z: 9, emissive: 1, occluder: false });
    }
  }
  dispose() { for (const g of this.list) deleteSet(this.gl, g.set); }
}

export const FX = {
  dust(P, x, y, n = 4, dir = 0) {
    if (!P) return;
    P.emit('dust', x, y, n, { vx: dir ? [dir * 10, dir * 40] : [-22, 22], vy: [-16, -3], life: [0.35, 0.7], color: ['#8a8070', '#6a6050', '#a09684'], spread: 2 });
  },
  sparks(P, x, y, dir, n = 8) {
    if (!P) return;
    P.emit('spark', x, y, n, { vx: dir > 0 ? [30, 190] : [-190, -30], vy: [-150, 30], color: ['#fff3c0', '#ffd070', '#ffb040'] });
    P.emit('ember', x, y, 2, { vx: [-20, 20], vy: [-40, -10] });
  },
  flame(P, x, y, dir) { // flat flame streak hugging the floor behind the dash
    if (!P) return;
    P.emit({ life: [0.12, 0.3], size: [1, 2], vx: [-dir * 40, -dir * 10], vy: [-30, -4], gravity: -40, drag: 3, color: ['#ff7030', '#ffb040', '#ffd070', '#fff0c0'], emissive: 2.6, fade: true, flicker: 0.4 }, x, y, 2, { spread: 1 });
    if (Math.random() < 0.5) P.emit('ember', x, y - 3, 1, { vx: [-dir * 30, dir * 5], vy: [-40, -10], life: [0.4, 0.9] });
  },
  ring(P, x, y, color = ['#c3fddc', '#8fd6b8'], n = 10, speed = 70) {
    if (!P) return;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      P.emit({ life: [0.25, 0.4], size: [1, 1], vx: Math.cos(a) * speed, vy: Math.sin(a) * speed * 0.35, gravity: 0, drag: 4, color, emissive: 1.8, fade: true }, x, y, 1);
    }
  },
  flareBurst(P, x, y) {
    if (!P) return;
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2, s = 160 + Math.random() * 60;
      P.emit({ life: [0.35, 0.6], size: [1, 2], vx: Math.cos(a) * s, vy: Math.sin(a) * s, gravity: 0, drag: 3.5, color: ['#fff0c0', '#ffd070', '#ffb050'], emissive: 3, fade: true }, x, y, 1);
    }
    P.emit('ember', x, y, 12, { vx: [-60, 60], vy: [-80, 10], spread: 6 });
  },
  wallSpeck(P, x, y) { if (P) P.emit('dust', x, y, 1, { vx: [-6, 6], vy: [-24, -8], life: [0.25, 0.45], color: ['#c8c0b0', '#a09684'] }); },
};

const KNOWN = new Set(['jump', 'land', 'step', 'slash', 'hit', 'dash', 'pickup', 'door', 'death', 'hurt']);
// Play `name` if engine/audio knows it, else the fallback (new sfx are requested in STATUS.md).
export function sfx(audio, name, fallback) {
  if (!audio || !audio.sfx) return;
  audio.sfx(KNOWN.has(name) || !fallback ? name : fallback);
}
