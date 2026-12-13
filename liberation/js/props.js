// Street furniture and destructibles. Decor stands on the sidewalk; cover and destructibles stand on the road.
import { G, H, GROUND, rnd } from './world.js?v=16';
import { S, spr } from './assets.js?v=16';
import { shadow, boom, debris, smoke, sparks, wreckage } from './fx.js?v=16';
import { sfx } from './audio.js?v=16';

// sheet, frame, back = decor on the sidewalk, tops = platform heights as fractions of the sprite height from its top (or px if > 1)
export const PROPDEF = {
  awning: { sh: 'street', f: 'awning', tops: [8] },
  walk: { sh: 'street', f: 'walk', tops: [3] },
  pier: { sh: 'street', f: 'pier', tops: [4] },
  barricade: { sh: 'props', f: 0, tops: [18] },
  wreck: { sh: 'props', f: 1, tops: [22] },
  lamp: { sh: 'props', f: 2, back: true },
  column: { sh: 'props', f: 3, back: true },
  cratesOld: { sh: 'props', f: 4, tops: [5,31], cap:[-15,14] },
  stall: { sh: 'props', f: 5, back: true },
  metro: { sh: 'props', f: 6, back: true },
  sand: { sh: 'props', f: 7 },
  car: { sh: 'destr', f: 0, tops: [5,32], cap:[-33,19], hp: 14, brk: 'car' },
  drum: { sh: 'destr', f: 1, hp: 4, brk: 'drum', tops: [3] },
  scaffold: { sh: 'destr', f: 3, tops: [16,63], hp: 26, brk: 'scaffold', blastOnly: true },
  crates: { sh: 'destr', f: 4, tops: [5,36], cap:[-18,18], hp: 6, brk: 'crates' },
  cart: { sh: 'destr', f: 5, hp: 5, brk: 'cart' },
};
const SIDEWALK = H - 70 + 17;
export function makeProp(n, x) {
  const d = PROPDEF[n], f = S[d.sh].f[d.f], back = !!d.back, foot = back ? SIDEWALK : GROUND + 2;
  const top = foot - f.h;
  const p = { n, d, x, w: f.w, h: f.h, back, foot, top, x0: x - f.w / 2 + 5, x1: x + f.w / 2 - 5, hp: d.hp || 0, maxhp: d.hp || 0, flash: 0 };
  if (d.tops && !back) p.tops = d.tops.map(t => Math.round(top + (t <= 1 ? t * f.h : t)));
  if(n==='walk'||n==='pier'||n==='awning')p.top=p.tops[0];
  if (n === 'sand') p.tops = null; // machine-gun nests are walls
  return p;
}
export const propBox = p => ({ x0: p.x0, x1: p.x1, y0: p.top + 4, y1: p.foot });

export function hurtProp(p, n, how, by) {
  if(by)p.by=by;
  if (!p.hp || p.dead) return false;
  if (p.n === 'cart' && how === 'gun') {
    if (!p.rolling) { p.rolling = 1; sfx.crunch(); }
    return true;
  }
  if (p.d.blastOnly && how !== 'boom' && how !== 'fire') return false;
  p.hp -= n; p.flash = 3;
  if (p.hp <= 0) breakProp(p);
  return true;
}
export function breakProp(p) {
  if (p.dead) return; p.dead = true;
  const cx = p.x, cy = p.foot - p.h / 2;
  if (p.n === 'car' || p.n === 'cart' || p.n === 'scaffold' || p.n === 'crates') wreckage(cx, p.foot, p.n === 'car');
  switch (p.d.brk) {
    case 'car': boom(cx, p.foot - 10, 1.7); G.pendingBlasts.push({ x: cx, y: p.foot - 20, r: 89, by:p.by, dmg: 12, t: 2 }); G.props.push(makeProp('wreck', cx)); for (let i = 0; i < 4; i++) smoke(cx + rnd(-30, 30), p.foot - 40, 1.2); break;
    case 'drum': boom(cx, p.foot - 4, 1.35); G.pendingBlasts.push({ x: cx, y: p.foot - 16, r: 79, by:p.by, dmg: 10, t: 4 }); break;
    case 'crates': debris(cx, cy, 16, ['#b98a4a', '#7a5428', '#e0b070']); sfx.thwack(); if (Math.random() < 0.45) G.ents.push({ k: 'item', type: Math.random() < 0.5 ? 'bombs' : 'medal', x: cx, y: cy, vy: -3, t: 0 }); break;
    case 'cart': debris(cx, cy, 18, ['#6ab04a', '#3a8030', '#8a5a2a']); sfx.thwack(); break;
    case 'scaffold': debris(cx, cy, 30, ['#a07040', '#6a4a26', '#c89860']); debris(cx, p.top + 20, 14, ['#a07040', '#6a4a26']); sfx.boom(0.6); G.quake = Math.max(G.quake, 8); break;
  }
  G.props = G.props.filter(q => q !== p);
}
export function updateProps() {
  for (const p of G.props) {
    if (p.flash > 0) p.flash--;
    if (p.n === 'drum' && p.hp > 0 && p.hp < p.maxhp && G.frame % 6 === 0) sparks(p.x, p.foot - 18, 1, '#ffb040');
    if (p.n === 'car' && p.hp > 0 && p.hp < p.maxhp / 2 && G.frame % 10 === 0) smoke(p.x + 20, p.foot - 30, 0.7);
  }
}
export function drawProps(back) {
  for (const p of G.props) {
    if (p.n === 'roof' || p.back !== back) continue;
    if (p.x + p.w < G.cam.x - 10 || p.x - p.w > G.cam.x + 480 + 10) continue;
    if(!p.hoist)shadow(p.x,p.foot,p.w*.43,p.foot-1);
    if(p.hoist){
      for(const dx of [-59,59])spr('decks','cable',p.x+dx,p.top+4);
      spr('decks','hanger',p.x,p.top);
      continue;
    }
    const f = p.n === 'drum' && p.hp < p.maxhp ? 2 : p.d.f;
    spr(p.d.sh, f, p.x, p.foot + (p.rolling ? (G.frame >> 2) % 2 : 0), false, { anchor: 'foot', white: p.flash > 0 && p.flash % 2 === 1 });
  }
}
