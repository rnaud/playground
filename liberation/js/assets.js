// Sprite atlases: <name>.png + <name>.json. Old sheets list frames in an array, new ones in a dict by name.
import { G } from './world.js?v=17';
import { register, solid, mirrored } from './lighting.js?v=17';
export const S = {}, IMG = {};
const V = 17;
const loadImg = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('missing ' + src)); i.src = src; });
function whiteOf(img) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); return c;
}
function darkOf(img) { // charred version for burnt and wrecked things
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(20,14,16,0.72)'; x.fillRect(0, 0, c.width, c.height); return c;
}
// normal maps: <name>_n.png painted by Nano Banana where listed; glowing or distant ones get a zero normal (unlit), the rest flat
export const NORMALS = new Set(['pedestrians', 'stride', 'pageant', 'encore', 'cast', 'city', 'motion', 'street', 'lucien', 'josette', 'lucien_heavy', 'lucien_shotgun', 'lucien_rocket', 'josette_heavy', 'josette_shotgun', 'josette_rocket', 'soldier', 'sidecar', 'truck', 'traction', 'traction_empty', 'draisine', 'destr', 'enemy_b', 'officer', 'hostage', 'tank', 'props', 'enemy_run',
  'bg_street', 'ground2', 'metro_bg', 'metro_ground']);
export const GLOW = new Set(['fire', 'bursts', 'muzzle', 'impact', 'bg_far', 'seine', 'title']); // glowing, or too far away to catch the light
async function normalsFor(n, img, targets) {
  let nm;
  if (NORMALS.has(n)) nm = await loadImg(`assets/${n}_n.png?v=${V}`).catch(() => null);
  if (!nm) nm = solid(img, GLOW.has(n) ? '#808080' : '#8080ff');
  const f = GLOW.has(n) || !NORMALS.has(n) ? nm : mirrored(nm);
  for (const t of targets) register(t, nm, f);
}
export async function loadAll(sheets, images) {
  await Promise.all(sheets.map(async n => {
    const [img, meta] = await Promise.all([loadImg(`assets/${n}.png?v=${V}`), fetch(`assets/${n}.json?v=${V}`).then(r => r.json())]);
    S[n] = { img, white: whiteOf(img), dark: darkOf(img), f: meta.frames };
    await normalsFor(n, img, [img, S[n].dark]);
  }));
  await Promise.all(images.map(async n => { IMG[n] = await loadImg(`assets/${n}.png?v=${V}`); await normalsFor(n, IMG[n], [IMG[n]]); }));
  G.IMG = IMG;
}
export const fr = (name, key) => S[name].f[key];

// draw a frame with its anchor at world (x,y). opt: flip, white (hit flash), dark, alpha, dy, anchor ('rear'|'foot'), sc
export function spr(name, key, x, y, flip = false, opt = {}) {
  const sh = S[name], f = sh && sh.f[key]; if (!f) return;
  const ctx = G.ctx, cam = G.cam;
  const ax = opt.anchor === 'rear' && f.fr != null ? f.fr : opt.anchor === 'foot' && f.fl != null ? (f.fl + f.fr) / 2 : f.ax;
  const sc = (f.sc ?? 1) * (opt.sc ?? 1);
  ctx.save(); ctx.translate(Math.round(x - cam.x), Math.round(y - cam.y + (opt.dy || 0))); if (flip) ctx.scale(-1, 1);
  if (sc !== 1) ctx.scale(sc, sc);
  if (opt.alpha != null) ctx.globalAlpha = opt.alpha;
  const dx = -Math.round(ax), trim = opt.trim || 0, dy = trim - (f.ay ?? f.h);
  const h = f.h - trim - (opt.crop || 0);
  ctx.drawImage(opt.dark ? sh.dark : sh.img, f.x, f.y + trim, f.w, h, dx, dy, f.w, h);
  if (opt.white) { ctx.globalAlpha = (opt.alpha ?? 1) * (typeof opt.white === 'number' ? opt.white : 0.6); ctx.drawImage(sh.white, f.x, f.y + trim, f.w, h, dx, dy, f.w, h); }
  ctx.restore();
}
// draw a frame unanchored at screen coords (for UI)
export function ui(name, key, x, y, sc = 1) {
  const sh = S[name], f = sh.f[key]; G.ctx.drawImage(sh.img, f.x, f.y, f.w, f.h, Math.round(x), Math.round(y), Math.round(f.w * sc), Math.round(f.h * sc));
}
