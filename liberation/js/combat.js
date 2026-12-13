// Bullets, thrown and fired projectiles, fire on the ground, and area blasts.
import { G, GROUND, GRAV, W, rnd, overlap, propTop } from './world.js?v=17';
import { S, spr } from './assets.js?v=17';
import { boom, impact, sparks, smoke, dust, debris } from './fx.js?v=17';
import { sfx } from './audio.js?v=17';
import { hurtProp, propBox } from './props.js?v=17';
import { TYPES } from './types.js?v=17';
import { hitPlayer, playerBox } from './player.js?v=17';

export const isFoe = e => !e.dead && TYPES[e.k]?.enemy && !e.dying && !(e.delay > 0) && !e.passive;
export const boxOf = e => TYPES[e.k].box(e);
export function hurt(e, n, dir, how, by) { const T = TYPES[e.k]; if (T?.hurt) T.hurt(e, n, dir, how, by); }

export function blast(x, y, r, dmg, o = {}) {
  for (const e of G.ents) {
    if (isFoe(e)) {
      const b = boxOf(e), cx = Math.max(b.x0, Math.min(x, b.x1)), cy = Math.max(b.y0, Math.min(y, b.y1));
      if (Math.hypot(cx - x, cy - y) < r) hurt(e, dmg, Math.sign(e.x - x) || 1, 'boom', o.by);
    } else if (e.k === 'hostage' && Math.abs(e.x - x) < r) TYPES.hostage.free(e, o.by);
  }
  for (const p of [...G.props]) if (p.hp && !p.dead) { const b = propBox(p); const cx = Math.max(b.x0, Math.min(x, b.x1)), cy = Math.max(b.y0, Math.min(y, b.y1)); if (Math.hypot(cx - x, cy - y) < r) hurtProp(p, dmg, 'boom',o.by); }
  if(o.hurtsPlayers)for(const p of G.players){
    const dist=Math.abs(p.x-x);
    if(!p.dead && !p.veh && dist>=r-6 && dist<r+23 && Math.abs(p.y-y)<r+30){
      p.dodge=10;dust(p.x,p.y,3);
    }
  }
  if (o.hurtsPlayers) for (const pl of G.players) if (pl.active && !pl.dead && Math.abs(pl.x - x) < r - 6 && Math.abs(pl.y - 20 - y) < r) hitPlayer(pl, o.src || 'blast');
}
export function updatePending() {
  for (const b of G.pendingBlasts) if (--b.t <= 0) { b.done = true; blast(b.x, b.y, b.r, b.dmg, { hurtsPlayers: false,by:b.by }); }
  G.pendingBlasts = G.pendingBlasts.filter(b => !b.done);
}

// ---------- bullets
export function bullet(o) { G.bullets.push({ life: 80, dmg: 1, ...o }); }
export function updateBullets() {
  for (const b of G.bullets) {
    b.life--; if (b.shell) b.vy += GRAV;
    if (b.lane != null) b.y += (b.lane - b.y) * 0.22; // enemy MG rounds rise from the muzzle into the high lane
    b.x += b.vx; b.y += b.vy;
    if (b.life <= 0 || b.x < G.cam.x - 30 || b.x > G.cam.x + W + 30 || b.y < -30) { b.dead = true; continue; }
    if (b.shell) {
      let hitP = null; for (const pl of G.players) if (pl.active && !pl.dead && overlap({ x0: b.x - 6, x1: b.x + 6, y0: b.y - 6, y1: b.y + 6 }, playerBox(pl))) hitP = pl;
      if (b.y >= GROUND - 4 || hitP) { b.dead = true; boom(b.x, Math.min(b.y, GROUND - 4), 1.4); blast(b.x, b.y - 10, 34, 0, { hurtsPlayers: true, src: 'shell' }); }
      continue;
    }
    const bb = { x0: b.x - 3, x1: b.x + 3, y0: b.y - 2, y1: b.y + 2 };
    if (b.mine) {
      for (const e of G.ents) {
        if (isFoe(e) && overlap(bb, boxOf(e))) {
          b.dead=true;
          // A mounted shot high on the boss rewards lining up a diagonal
          // approach, jumping, or flying over the lower armour.
          const armour=b.mounted && TYPES[e.k].boss;
          const high=armour && b.y<e.y-62;
          hurt(e,armour ? (high?4:1) : b.dmg, Math.sign(b.vx)||1,'gun',b.by);
          impact(b.x,b.y);
          const metal=TYPES[e.k].metal;
          sparks(b.x,b.y,high?6:2,high?'#ffcf5c':metal?'#fff':'#ffd27a');
          metal ? sfx.clank() : sfx.hit();
          break;
        }
        if (e.k === 'hostage' && e.st === 'tied' && overlap(bb, { x0: e.x - 12, x1: e.x + 12, y0: e.y - 36, y1: e.y })) { b.dead = true; TYPES.hostage.free(e, b.by); break; }
      }
      if (!b.dead) for (const p of G.props) if (p.hp && !p.d.blastOnly && overlap(bb, propBox(p))) { b.dead = true; hurtProp(p,b.dmg,'gun',b.by);impact(b.x,b.y);
        if(p.n==='crates'||p.n==='cart'){debris(b.x,b.y,4,['#ac6839','#e3af63']);sfx.thwack()}
        else {sparks(b.x,b.y,5,'#daf6ff');sfx.clank()} break; }
      if (!b.dead && b.y > GROUND) { b.dead = true; dust(b.x,GROUND,3);impact(b.x, GROUND); }
    } else {
      for (const pl of G.players) if (pl.active && !pl.dead && overlap(bb, playerBox(pl))) { b.dead = true; hitPlayer(pl, b.src || 'bullet'); break; }
      if (b.y > GROUND) b.dead = true;
    }
  }
  G.bullets = G.bullets.filter(b => !b.dead);
}
export function drawBullets() {
  const ctx = G.ctx; ctx.mode = 'emit'; // tracers glow: they stay bright in the dark
  for (const b of G.bullets) {
    const x = Math.round(b.x - G.cam.x), y = Math.round(b.y - G.cam.y);
    if (b.shell) { ctx.fillStyle='#ff9b4b';ctx.fillRect(x-5,y-4,10,8);ctx.fillStyle = '#2a2420'; ctx.fillRect(x - 4, y - 3, 8, 6); ctx.fillStyle = '#6a5a48'; ctx.fillRect(x - 3, y - 2, 3, 2); ctx.fillStyle = '#ffb040'; ctx.fillRect(x + 3, y - 1, 2, 2); continue; }
    if (b.mine) {
      const c = b.pellet ? '#ffe0a0' : b.heavy ? '#ff9a3a' : '#fff2a0', th = b.heavy ? 3 : 2, len = b.pellet ? 4 : 7;
      ctx.fillStyle = c;
      if (b.heavy && Math.abs(b.vx)>1 && Math.abs(b.vy)>1) {
        for(let j=5;j>=0;j--)ctx.fillRect(x-j*Math.sign(b.vx)-1,y-j*Math.sign(b.vy)-1,th,th);
        ctx.fillStyle='#fff';ctx.fillRect(x-1,y-1,2,2);
      } else if (Math.abs(b.vx) >= Math.abs(b.vy)) { ctx.fillRect(x - (b.vx > 0 ? len - 1 : 0), y - 1, len, th); ctx.fillStyle = '#fff'; ctx.fillRect(x + (b.vx > 0 ? -1 : 0), y - 1, 2, 2); }
      else { ctx.fillRect(x - 1, y - (b.vy < 0 ? 0 : len - 1), th, len); }
    } else { // enemy rounds: big, outlined and trailed so you can read their lane
      const d = Math.sign(b.vx) || 0; ctx.fillStyle = 'rgba(255,80,48,0.45)'; ctx.fillRect(x-d*9,y-Math.round(b.vy*3)-1,2,2);ctx.fillRect(x-d*6,y-Math.round(b.vy*2)-1,2,2);
      ctx.fillStyle = '#1a1020'; ctx.fillRect(x - 3, y - 3, 6, 6); ctx.fillStyle = '#ff5030'; ctx.fillRect(x - 2, y - 2, 4, 4); ctx.fillStyle = '#ffe080'; ctx.fillRect(x - 1, y - 1, 2, 2); }
  }
  ctx.mode = 'skip';
}

// ---------- projectiles & fire (entities)
TYPES.grenade = { // enemy stick grenade
  update(g) {
    g.t++; g.vy += GRAV; g.x += g.vx; g.y += g.vy;
    const gy = propTop(g.x, g.y - 8);
    if (g.y >= gy && g.vy > 0) { g.y = gy; if (g.bounces++ < 1) { g.vy = -g.vy * 0.4; g.vx *= 0.6; sfx.clank(); } else g.fuse = (g.fuse || 0) + 1; }
    // it lands, bounces once, then fizzes for half a second (time to step away) before it goes off
    let hit = g.fuse > 30;
    if (g.t > 12 && !g.bounces) for (const pl of G.players) if (pl.active && !pl.dead && overlap({ x0: g.x - 3, x1: g.x + 3, y0: g.y - 3, y1: g.y + 3 }, playerBox(pl))) hit = true;
    if (g.fuse > 0 && g.fuse % 4 === 0) sparks(g.x, g.y - 8, 1, '#ffb040');
    if (hit) { g.dead = true; boom(g.x, g.y, 1); blast(g.x, g.y - 10, 28, 0, { hurtsPlayers: true, src: 'grenade' }); }
  },
  draw(g) {
    const f = S.items.f[2]; const ctx = G.ctx;
    ctx.save(); ctx.translate(Math.round(g.x - G.cam.x), Math.round(g.y - G.cam.y - 6));
    ctx.rotate(Math.round(g.t * (g.vx > 0 ? 0.35 : -0.35) / (Math.PI / 4)) * (Math.PI / 4));
    ctx.drawImage(S.items.img, f.x, f.y, f.w, f.h, -6, -6, 12, 12); ctx.restore();
  },
};
TYPES.molotov = { // player's Molotov cocktail: shatters on anything and leaves burning petrol
  update(m) {
    m.t++; m.vy += GRAV; m.x += m.vx; m.y += m.vy;
    if (m.t % 3 === 0) G.parts.push({ k: 'spark', x: m.x - m.vx, y: m.y - 8, vx: 0, vy: -0.5, t: 0, life: 10, c: '#ffb040' });
    let hit = m.y >= propTop(m.x, m.y - 8);
    for (const e of G.ents) if (isFoe(e) && overlap({ x0: m.x - 5, x1: m.x + 5, y0: m.y - 5, y1: m.y + 5 }, boxOf(e))) hit = true;
    for (const p of G.props) if (p.hp && overlap({ x0: m.x - 4, x1: m.x + 4, y0: m.y - 4, y1: m.y + 4 }, propBox(p))) hit = true;
    if (hit) {
      m.dead = true; sfx.glass(); sfx.boom(0.6);
      const gy = propTop(m.x, m.y - 8);
      blast(m.x, m.y - 6, 22, 4, { by: m.by });
      G.ents.push({ k: 'fire', x: m.x, y: gy, w: 54, t: 0, life: 150, by: m.by });
      sparks(m.x, m.y, 8, '#ffb040'); smoke(m.x, m.y - 10, 0.8);
    }
  },
  draw(m) {
    const f = S.items2.f[3], ctx = G.ctx;
    ctx.save(); ctx.translate(Math.round(m.x - G.cam.x), Math.round(m.y - G.cam.y - 6));
    ctx.rotate(Math.round(m.t * (m.vx > 0 ? 0.3 : -0.3) / (Math.PI / 4)) * (Math.PI / 4));
    ctx.drawImage(S.items2.img, f.x, f.y, f.w, f.h, -Math.round(f.w / 2), -Math.round(f.h / 2), f.w, f.h); ctx.restore();
  },
};
TYPES.fire = {
  update(f) {
    // An elevated patch belongs to its support. Extinguish it if that
    // support collapses, leaves the station, or goes underwater.
    f.t++;
    if (f.t > f.life || propTop(f.x,f.y)!==f.y || f.y>G.stage.water) { f.dead = true; return; }
    if (f.t % 8 === 0) {
      const box = { x0: f.x - f.w / 2, x1: f.x + f.w / 2, y0: f.y - 26, y1: f.y + 2 };
      for (const e of G.ents) if (isFoe(e) && overlap(box, boxOf(e))) hurt(e, 1, 0, 'fire', f.by);
      for (const p of G.props) if (p.hp && overlap(box, propBox(p))) hurtProp(p, 1, 'fire');
    }
    if (f.t % 9 === 0) smoke(f.x + rnd(-f.w / 3, f.w / 3), f.y - 26, 0.5);
  },
  draw(f) {
    const a = f.t > f.life - 30 ? (f.life - f.t) / 30 : Math.min(1, f.t / 6), i = (f.t >> 2) % 6;
    const sh = S.fire, ctx = G.ctx; ctx.globalAlpha = a;
    for (const ox of [-15, 0, 15]) {
      if(propTop(f.x+ox,f.y)!==f.y)continue;
      const fi = sh.f[(i + (ox ? 2 : 0) + 6) % 6]; ctx.drawImage(sh.img, fi.x, fi.y, fi.w, fi.h, Math.round(f.x + ox - G.cam.x - fi.w / 2), Math.round(f.y - G.cam.y - fi.h + 2), fi.w, fi.h); }
    ctx.globalAlpha = 1;
  },
  back: true,
};
TYPES.rocket = {
  update(r) {
    r.t++; r.vx += Math.sign(r.vx) * 0.25; r.vx = Math.max(-9, Math.min(9, r.vx)); r.x += r.vx; r.y += r.vy;
    if (r.t % 2 === 0) G.parts.push({ k: 'smoke', x: r.x - Math.sign(r.vx) * 10, y: r.y, vx: 0, vy: -0.2, t: 0, life: 30, sc: 0.35, light: true });
    let hit = r.y > GROUND || r.x > G.cam.x + W + 20 || r.x < G.cam.x - 20;
    for (const e of G.ents) if (isFoe(e) && overlap({ x0: r.x - 6, x1: r.x + 6, y0: r.y - 3, y1: r.y + 3 }, boxOf(e))) hit = true;
    for (const p of G.props) if (p.hp && !p.d.blastOnly && overlap({ x0: r.x - 6, x1: r.x + 6, y0: r.y - 3, y1: r.y + 3 }, propBox(p))) hit = true;
    if (hit) { r.dead = true; if (r.x > G.cam.x - 10 && r.x < G.cam.x + W + 10) { boom(r.x, r.y + 10, 1.2); blast(r.x, r.y, 40, 12, { by: r.by }); } }
  },
  draw(r) { spr('items2', 4, r.x, r.y + 4, r.vx < 0, { anchor: 'center' }); },
};
export { dust };
