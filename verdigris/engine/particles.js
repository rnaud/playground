// engine/particles.js — CPU particle pool: 1-2px pixel particles, emissive embers,
// sparks, dust, dithered steam puffs. Drawn through the renderer's batcher into the
// G-buffer (lit, can emit) or the front forward pass.

import { rgbf } from './pixel.js';

export const PRESETS = {
  ember: { life: [1.2, 2.6], size: [1, 1], vx: [-8, 8], vy: [-30, -12], gravity: -6, drag: 0.6, color: ['#ffb060', '#ff7030'], emissive: 2.2, fade: true, flicker: 0.3 },
  spark: { life: [0.2, 0.5], size: [1, 1], vx: [-120, 120], vy: [-140, 20], gravity: 400, drag: 1.5, color: ['#fff0b0', '#ffa040'], emissive: 3, fade: true },
  dust: { life: [0.6, 1.4], size: [1, 1], vx: [-15, 15], vy: [-12, -2], gravity: 20, drag: 2, color: ['#8a7a60', '#5a4c3a'], emissive: 0, fade: true },
  mote: { life: [3, 6], size: [1, 1], vx: [-4, 4], vy: [-4, 2], gravity: 0, drag: 0.2, color: ['#bff5e6', '#7fe0d0'], emissive: 1.2, fade: true, flicker: 0.5, wind: 1 },
  steam: { life: [1.2, 2.4], size: [3, 6], vx: [-6, 6], vy: [-26, -12], gravity: -8, drag: 0.8, color: ['#a8e0d4', '#e8fff8'], emissive: 0, fade: true, dither: true, grow: 3, pass: 'front' },
  drip: { life: [0.8, 1.2], size: [1, 2], vx: [0, 0], vy: [10, 30], gravity: 500, drag: 0, color: ['#4a8a84'], emissive: 0.4, fade: false },
};

export class Particles {
  constructor(max = 2048) {
    this.max = max; this.list = []; this.wind = [0, 0];
  }
  // emit(preset|opts, x, y, count, overrides)
  emit(p, x, y, count = 1, over = {}) {
    const P = typeof p === 'string' ? { ...PRESETS[p], ...over } : { ...p, ...over };
    const r = (a) => Array.isArray(a) ? a[0] + Math.random() * (a[1] - a[0]) : a;
    for (let i = 0; i < count && this.list.length < this.max; i++) {
      // colour: '#hex' | ['#hex', ...] (random pick) | [r,g,b] floats 0..1 | [r,g,b] bytes
      const one = Array.isArray(P.color) && typeof P.color[0] === 'number';
      const col = one ? P.color : Array.isArray(P.color) ? P.color[Math.floor(Math.random() * P.color.length)] : P.color;
      const life = r(P.life);
      this.list.push({
        x: x + r(P.spread || 0) * (Math.random() * 2 - 1), y: y + r(P.spreadY ?? P.spread ?? 0) * (Math.random() * 2 - 1),
        vx: r(P.vx), vy: r(P.vy), life, max: life, size: r(P.size), g: P.gravity || 0, drag: P.drag || 0,
        c: Array.isArray(col) && typeof col[0] === 'number' ? (col.some((v) => v > 1.001) ? col.map((v) => v / 255) : col.slice(0, 3)) : rgbf(col || '#ffffff'), em: P.emissive || 0, fade: P.fade, dither: P.dither, grow: P.grow || 0, flicker: P.flicker || 0,
        pass: P.pass || 'world', wind: P.wind ?? 0.3, seed: Math.random() * 100,
      });
    }
  }
  update(dt, t = 0) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      p.life -= dt;
      if (p.life <= 0) { L[i] = L[L.length - 1]; L.pop(); continue; }
      p.vy += p.g * dt;
      const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k;
      p.x += (p.vx + this.wind[0] * p.wind + Math.sin(t * 2 + p.seed) * 3 * p.wind) * dt;
      p.y += (p.vy + this.wind[1] * p.wind) * dt;
    }
  }
  draw(r, t = 0) {
    for (const p of this.list) {
      const f = p.life / p.max;
      let a = p.fade ? Math.min(1, f * 2.5) : 1;
      const s = Math.max(1, Math.round(p.size + p.grow * (1 - f)));
      let em = p.em;
      if (p.flicker) em *= 1 - p.flicker * (0.5 + 0.5 * Math.sin(t * 20 + p.seed * 7));
      if (!p.dither && a < 1) a = a > 0.5 ? 1 : a * 2; // pixel particles: binary-ish alpha via dither in shader
      r.rect(Math.round(p.x - s / 2), Math.round(p.y - s / 2), s, s, [p.c[0], p.c[1], p.c[2], a], { emissive: em, pass: p.pass, z: 50 });
    }
  }
}
