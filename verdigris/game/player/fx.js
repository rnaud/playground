// game/player/fx.js — Wren VFX helpers: ember afterimages (silhouette ghosts in the ember ramp),
// particle recipes (dust, sparks, flame streak, updraft ring, flare ring), audio with fallbacks.
import { PixelCanvas, canvasSet, updateSet, hex } from '../../engine/pixel.js';

const EMBER = ['#401010', '#c04020', '#ff7030', '#ffb040', '#ffd070', '#fff3c0'].map(hex);

export class Afterimages {
  constructor(gl, w, h, n = 4) {
    this.gl = gl; this.list = [];
    for (let i = 0; i < n; i++) {
      const pc = new PixelCanvas(w, h);
      this.list.push({ pc, set: gl ? canvasSet(gl, pc) : null, x: 0, y: 0, life: 0, max: 0.22 });
    }
    this.next = 0;
  }
  // Copy the silhouette of src (current Wren raster) into a ghost, coloured by height in the ember ramp.
  capture(src, x, y, life = 0.22) {
    const g = this.list[this.next]; this.next = (this.next + 1) % this.list.length;
    const pc = g.pc; pc.clear();
    let top = src.h, bot = 0;
    for (let yy = 0; yy < src.h; yy++) for (let xx = 0; xx < src.w; xx++) if (src.albedo[(yy * src.w + xx) * 4 + 3]) { top = Math.min(top, yy); bot = Math.max(bot, yy); }
    const span = Math.max(1, bot - top);
    for (let yy = top; yy <= bot; yy++) for (let xx = 0; xx < src.w; xx++) {
      if (!src.albedo[(yy * src.w + xx) * 4 + 3]) continue;
      const v = 1 - (yy - top) / span;                                // brighter at the top
      const edge = !src.albedo[(yy * src.w + xx + 1) * 4 + 3] || !src.albedo[(yy * src.w + xx - 1) * 4 + 3];
      const c = EMBER[Math.min(5, Math.max(1, Math.round(1.5 + v * 3 + (edge ? 1 : 0))))];
      pc.set(xx, yy, c, { h: 0.3, e: [c[0] * 0.9, c[1] * 0.6, c[2] * 0.4] });
    }
    if (this.gl) updateSet(this.gl, g.set, pc);
    g.x = x; g.y = y; g.life = g.max = life;
  }
  update(dt) { for (const g of this.list) if (g.life > 0) g.life -= dt; }
  draw(r) {
    for (const g of this.list) {
      if (g.life <= 0 || !g.set) continue;
      const f = g.life / g.max;
      r.sprite({ set: g.set, x: 0, y: 0, w: g.pc.w, h: g.pc.h }, g.x, g.y, { z: 9, emissive: 1.4 * f, occluder: false, tint: [1, 1, 1, 0.25 + 0.6 * f] });
    }
  }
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
