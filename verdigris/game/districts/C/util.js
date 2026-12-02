// Shared painting helpers for district kits C and D (owner: district-C/D builder).
import { hex, mixc, mulc, rampAt, clamp, lerp } from '../../../engine/pixel.js';
import { registerProp } from '../../../engine/scene.js';
// registerProp with def-level fog / tint / occluder passthrough (depth cueing for back-wall pieces).
export function reg(name, f) {
  registerProp(name, (d, s) => { const p = f(d, s); if (d.fog !== undefined) p.fog = d.fog; if (d.tint) p.tint = d.tint; if (d.occluder !== undefined) p.occluder = d.occluder; return p; });
}

// Catenary-ish sag curve between two points; returns integer points every `step` px of x.
export function sagPoints(x0, y0, x1, y1, sag, step = 1) {
  const pts = [], n = Math.max(1, Math.round(Math.abs(x1 - x0) / step));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([Math.round(lerp(x0, x1, t)), Math.round(lerp(y0, y1, t) + sag * 4 * t * (1 - t))]);
  }
  return pts;
}
// Draw a 1px sagging wire with optional bulbs (emissive) every `every` px.
export function wire(pc, x0, y0, x1, y1, sag, o = {}) {
  const col = hex(o.color || '#020806');
  const pts = sagPoints(x0, y0, x1, y1, sag, 1);
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i];
    pc.set(x, y, col, { h: 0.3 });
    if (i > 0 && Math.abs(pts[i - 1][1] - y) > 1) for (let k = Math.min(pts[i - 1][1], y) + 1; k < Math.max(pts[i - 1][1], y); k++) pc.set(x, k, col, { h: 0.3 });
    if (o.bulb && o.every && i % o.every === Math.floor(o.every / 2)) {
      const b = hex(o.bulb), core = mixc(b, [255, 255, 235], 0.5);
      pc.set(x, y + 1, core, { e: mulc(core, o.glow ?? 1.4) });
    }
  }
}
// Shaded value for a cylinder cross-section coordinate u in [-1,1] lit from direction lx (-1 left .. 1 right).
export function cyl(u, lx = -0.6, amb = 0.15) {
  const nx = clamp(u, -0.99, 0.99), nz = Math.sqrt(1 - nx * nx);
  const L = [lx, Math.sqrt(Math.max(0, 1 - lx * lx))];
  return amb + Math.max(0, nx * L[0] + nz * L[1]) * (1 - amb);
}
export const put = (pc, ramp, x, y, t, o) => pc.set(x, y, rampAt(ramp, t, x, y), o || { h: 0.5 });
// Window glow colour + emissive.
// Albedo is kept dark so ambient/coloured light can't tint the glow; colour comes from the emissive channel.
export function glowPx(pc, x, y, c, k = 1) { pc.set(x, y, mulc(c, 0.4), { h: 0.2, e: mulc(c, k) }); }
