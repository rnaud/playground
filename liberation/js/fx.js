// Visual effects: explosions, smoke, dust, impacts, muzzle flashes, debris, casings. Authored sprites where we have them.
import { G, GROUND, GRAV, rnd, propTop } from './world.js?v=17';
import { S, spr } from './assets.js?v=17';
import { sfx } from './audio.js?v=17';

const P = (o) => G.parts.push({ t: 0, ...o });
// Props keep moving independently of their owner, even when it has already gone.
export function loose(key, x, y, vx, vy, life = 95) {
  P({ k: 'loose', key, x, y, vx, vy, life, gravity: .24, angle: 0, spin: vx * .1 });
}
export function wreckage(x, y, vehicle) {
  if (vehicle) {
    loose('wheel', x - 36, y - 2, -2.2, -4, 150);
    loose('panel', x + 28, y - 39, 1.4, -6, 175);
    P({ k: 'aftershock', x: x + 26, y, t: -14 });
  } else {
    for (let i = 0; i < 4; i++) loose('plank', x + i * 11 - 20, y - 50, (i - 1.5) * 1.4, -2 - i, 145 + i * 15);
  }
}
export function boom(x, y, big = 1, quiet = false) {
  // A footed plume needs a floor. Elevated impacts expand around the hit.
  const floor = propTop(x, y - 2);
  const base = floor-y <= 12 ? floor : null;
  P({ k: 'boom', x, y, big, base });
  for (let i = 0; i < 2 + big * 2; i++) P({ k: 'smoke', x: x + rnd(-14, 14) * big, y: y - rnd(20, 50) * big, vx: rnd(-0.3, 0.3), vy: rnd(-0.7, -0.3), t: -rnd(10, 22), life: rnd(50, 80), sc: big * rnd(0.8, 1.3) });
  for (let i = 0; i < 6 * big; i++) P({ k: 'debris', x, y: y - 10, vx: rnd(-2.5, 2.5) * big, vy: rnd(-4, -1.5) * big, life: rnd(30, 60), c: Math.random() < 0.5 ? '#3a2f2a' : '#8a7a6a' });
  if (!G.shakeLock) {
    G.quake = Math.max(G.quake, big > 1.5 ? 10 : 6);
    G.flash = Math.max(G.flash, big > 1.4 ? 2 : 0); G.shakeLock = 14;
  }
  if (!quiet) sfx.boom(big);
}
export function smoke(x, y, sc = 1, light = false) { P({ k: 'smoke', x, y, vx: rnd(-0.2, 0.3), vy: rnd(-0.9, -0.4), life: rnd(50, 80), sc, light }); }
export function sparks(x, y, n = 4, c = '#ffe27a') { for (let i = 0; i < n; i++) P({ k: 'spark', x, y, vx: rnd(-2, 2), vy: rnd(-2.5, 0.5), life: rnd(8, 16), c }); }
export function debris(x, y, n, colors) { for (let i = 0; i < n; i++) P({ k: 'debris', x: x + rnd(-10, 10), y, vx: rnd(-3, 3), vy: rnd(-5, -1.5), life: rnd(40, 70), c: colors[i % colors.length], sz: Math.random() < 0.3 ? 3 : 2 }); }
export function dust(x, y, n = 4) {
  const k = n >= 5 ? 2 : 1;
  for (let i = 0; i < k; i++) P({ k: 'dust', x: x + (i ? 6 : -6), y: y + 1, vx: i ? 0.25 : -0.25, vy: 0, life: 15, flip: !i, sc: n >= 6 ? 1.3 : 1 });
}
export const impact = (x, y) => P({ k: 'impact', x, y, life: 10 });
export const muzzle = (x, y, dir, big = false, life = 6) => P({ k: 'muzzle', x, y, dir, big, life });
export const shell = (x, y, face, c = '#e8b040') => P({ k: 'shell', x, y, vx: -face * rnd(0.6, 1.4), vy: rnd(-2.5, -1.5), life: 50, c });

export function updateParts() {
  if (G.shakeLock) G.shakeLock--;
  for (const p of G.parts) {
    p.t++;
    if (p.k === 'boom') {
      if (p.t >= 24) p.dead = true;
      // A floor can disappear during the effect. Release the cloud at its
      // current centre instead of leaving the plume's foot in the sky.
      if(p.base!=null && propTop(p.x,p.base)!==p.base){
        p.y=p.base-30*p.big; p.base=null;
      }
      continue;
    }
    if (p.k === 'muzzle') { if (p.t >= p.life) p.dead = true; continue; }
    if (p.t < 0) continue;
    if (p.k === 'aftershock') { p.dead = true; boom(p.x, p.y - 10, .75, true); sfx.clank(); continue; }
    if (p.k === 'loose') {
      p.vy += p.gravity; p.angle += p.spin;
      if (p.y + p.vy >= GROUND && p.vy > 0) {
        p.y = GROUND;
        p.vy = p.vy > 1.2 ? -p.vy * .42 : 0;
        if (p.key === 'wheel') { p.vx *= .98; p.spin = p.vx / 12; }
        else { p.vx *= .48; if (!p.vy) p.angle = p.spin = 0; }
      }
    }
    p.x += p.vx || 0; p.y += p.vy || 0;
    if (p.k === 'debris' || p.k === 'spark' || p.k === 'shell') { p.vy += GRAV * 0.8; if (p.y > GROUND + 2 && p.vy > 0) { p.y = GROUND + 2; p.vy *= -0.35; p.vx *= 0.6; } }
    if (p.t > p.life) p.dead = true;
  }
  G.parts = G.parts.filter(p => !p.dead);
}
export function drawParts(front) {
  const ctx = G.ctx, cam = G.cam;
  for (const p of G.parts) {
    if (p.t < 0) continue;
    const x = Math.round(p.x - cam.x), y = Math.round(p.y - cam.y);
    if (p.k === 'loose') {
      if (front !== (p.y < GROUND - 3)) continue;
      const h = p.key === 'wheel' ? 12 : 4;
      ctx.save(); ctx.translate(x, y - h); ctx.rotate(p.angle);
      spr(S.pageant.f[p.key]?'pageant':p.key.startsWith('life') ? 'city' : 'motion', p.key, cam.x, cam.y + h, false, { sc:p.key==='plank' ? .65 : 1, alpha: Math.min(1, (p.life - p.t) / 24) });
      ctx.restore(); continue;
    }
    if (p.k === 'smoke') {
      if (front) continue;
      const sh = S.smoke, i = Math.min(3, Math.floor(p.t / p.life * 4)), f = sh.f[i], sc = p.sc || 1;
      ctx.globalAlpha = p.light ? 0.45 : Math.min(1, 1.6 * (1 - p.t / p.life));
      ctx.drawImage(sh.img, f.x, f.y, f.w, f.h, Math.round(x - f.w * sc / 2), Math.round(y - f.h * sc / 2), Math.round(f.w * sc), Math.round(f.h * sc)); ctx.globalAlpha = 1;
      continue;
    }
    if (!front) continue;
    if (p.k === 'boom') {
      const air = p.base == null;
      const frame = Math.min(11,Math.floor(p.t/2));
      const rise = air ? p.t*.42 : Math.max(0,p.t-14)*.85;
      spr('bursts',(air?'burst':'plume')+frame,p.x,(air?p.y:p.base+2)-rise,false,
        {sc:Math.round(p.big*8)/8,alpha:Math.min(1,(24-p.t)/6)});
    }
    else if (p.k === 'muzzle') {
      const sh = S.muzzle, f = sh.f[Math.min(3, Math.floor(p.t * 4 / p.life))], sc = p.big ? 1.5 : 1;
      ctx.save(); ctx.translate(x, y); ctx.rotate(typeof p.dir==='number' ? p.dir : { r: 0, l: Math.PI, up: -Math.PI / 2, down: Math.PI / 2 }[p.dir]); if (p.dir === 'l') ctx.scale(1, -1);
      ctx.drawImage(sh.img, f.x, f.y, f.w, f.h, -2, Math.round(-f.h * sc / 2), Math.round(f.w * sc), Math.round(f.h * sc)); ctx.restore();
    }
    else if (p.k === 'impact') { const f = S.impact.f[Math.min(4, p.t >> 1)]; ctx.drawImage(S.impact.img, f.x, f.y, f.w, f.h, x - (f.w >> 1), y - (f.h >> 1), f.w, f.h); }
    else if (p.k === 'dust') {
      const f = S.dust.f[Math.min(4, Math.floor(p.t / 3))], sc = p.sc || 1, w = Math.round(f.w * sc * 0.8), h = Math.round(f.h * sc * 0.8);
      ctx.save(); ctx.translate(x, y); if (p.flip) ctx.scale(-1, 1); ctx.drawImage(S.dust.img, f.x, f.y, f.w, f.h, -(w >> 1), -h, w, h); ctx.restore();
    }
    else if (p.k === 'debris') { ctx.fillStyle = p.c; const s = p.sz || 2; ctx.fillRect(x, y, s, s); }
    else if (p.k === 'spark') { ctx.fillStyle = p.c; ctx.mode = 'emit'; ctx.fillRect(x, y, 1 + (p.t < 4), 1 + (p.t < 4)); ctx.mode = 'skip'; }
    else if (p.k === 'shell') { ctx.fillStyle = p.c; ctx.fillRect(x, y, 2, 1); }
  }
}
// soft pixel blob shadow on the surface below
export function shadow(x, y, rx, surfaceY) {
  const ctx = G.ctx, gy = surfaceY, k = Math.min(1,Math.max(.35,1-(gy-y)/145));
  if(x+rx<G.cam.x || x-rx>G.cam.x+480)return;
  const r = Math.round(rx*k), ry = Math.max(2,Math.min(6,Math.round(r*.19)));
  ctx.fillStyle = `rgba(14,10,24,${0.54 * k})`;
  const cx = Math.round(x - G.cam.x), cy = Math.round(gy - G.cam.y);
  for (let j = -ry; j <= ry; j++) { const w = Math.round(r * Math.sqrt(1 - (j / (ry + 0.5)) ** 2)); ctx.fillRect(cx - w, cy + j, w * 2, 1); }
}
