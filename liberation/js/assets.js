// Sprite atlases: <name>.png + <name>.json. Old sheets list frames in an array, new ones in a dict by name.
import { G } from './world.js?v=3';
export const S = {}, IMG = {};
const V = 3;
const loadImg = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('missing ' + src)); i.src = src; });
function whiteOf(img) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); return c;
}
function darkOf(img) { // charred version for burnt and wrecked things
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(20,14,16,0.72)'; x.fillRect(0, 0, c.width, c.height); return c;
}
export async function loadAll(sheets, images) {
  await Promise.all(sheets.map(async n => {
    const [img, meta] = await Promise.all([loadImg(`assets/${n}.png?v=${V}`), fetch(`assets/${n}.json?v=${V}`).then(r => r.json())]);
    S[n] = { img, white: whiteOf(img), dark: darkOf(img), f: meta.frames };
  }));
  await Promise.all(images.map(async n => { IMG[n] = await loadImg(`assets/${n}.png?v=${V}`); }));
}
export const fr = (name, key) => S[name].f[key];

// draw a frame with its anchor at world (x,y). opt: flip, white (hit flash), dark, alpha, dy, anchor ('rear'|'foot'), sc
export function spr(name, key, x, y, flip = false, opt = {}) {
  const sh = S[name], f = sh && sh.f[key]; if (!f) return;
  const ctx = G.ctx, cam = G.cam;
  const ax = opt.anchor === 'rear' && f.fr != null ? f.fr : opt.anchor === 'foot' && f.fl != null ? (f.fl + f.fr) / 2 : f.ax;
  const sc = opt.sc || 1;
  ctx.save(); ctx.translate(Math.round(x - cam.x), Math.round(y - cam.y + (opt.dy || 0))); if (flip) ctx.scale(-1, 1);
  if (sc !== 1) ctx.scale(sc, sc);
  if (opt.alpha != null) ctx.globalAlpha = opt.alpha;
  const dx = -Math.round(ax), dy = -(f.ay ?? f.h);
  ctx.drawImage(opt.dark ? sh.dark : sh.img, f.x, f.y, f.w, f.h, dx, dy, f.w, f.h);
  if (opt.white) { ctx.globalAlpha = (opt.alpha ?? 1) * (typeof opt.white === 'number' ? opt.white : 0.6); ctx.drawImage(sh.white, f.x, f.y, f.w, f.h, dx, dy, f.w, f.h); }
  ctx.restore();
}
// draw a frame unanchored at screen coords (for UI)
export function ui(name, key, x, y, sc = 1) {
  const sh = S[name], f = sh.f[key]; G.ctx.drawImage(sh.img, f.x, f.y, f.w, f.h, Math.round(x), Math.round(y), Math.round(f.w * sc), Math.round(f.h * sc));
}
