// Shared world state and helpers. Every module reads and writes the one G object.
export const W = 480, H = 270, GROUND = 236, GRAV = 0.3;
let stored;
try { stored = JSON.parse(localStorage.getItem('liberation.hi')); } catch {}
export const G = {
  run: 0, selected: 0, album: { vehicles: stored?.vehicles & 63, arcade: stored?.arcade|0, rush: stored?.rush|0, open: Math.max(0, Math.min(6, stored?.open | 0)), cards: (stored?.cards | 0) & 127,
    best: Array.isArray(stored?.best) ? stored.best : [] },
  ctx: null, cam: { x: 0, y: 0 }, frame: 0, hitstop: 0, quake: 0,
  players: [], ents: [], pendingBlasts: [], bullets: [], parts: [], popups: [], props: [], spawns: [],
  mission: null, mi: 0, state: 'play', boss: null, lockX: null, banner: null, flash: 0,
  hiscore: Number(stored?.score ?? stored) || 0, stats: { rescued: 0, kills: 0 },
};
export const rnd = (a, b) => a + Math.random() * (b - a);
export const pick = a => a[Math.floor(Math.random() * a.length)];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const overlap = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

// Surface heights are sole contact lines. The raised part of a car or a
// crate stack covers only the middle of the artwork. Ignore passing trains
// when staging stationary characters, even when the train arrives first.
export function topsAt(p,x){
  if(!p.tops || x<=p.x0 || x>=p.x1)return [];
  const cap=p.d?.cap;
  if(cap && (x-p.x<cap[0] || x-p.x>cap[1]))return p.tops.slice(1);
  return p.tops;
}
export function propTop(x, below=-Infinity, fixed=false){
  let y=GROUND;
  for(const p of G.props){
    if(!p.tops || x<=p.x0 || x>=p.x1 || (fixed && p.transient))continue;
    for(const t of topsAt(p,x))if(t>=below-1 && t<y)y=t;
  }
  return y;
}
export function surfaceAt(x,yPrev,yNow){
  const y=propTop(x,yPrev);
  return yNow>=y?y:GROUND;
}

// Carry everything resting on a moving ledge together, before integrating gravity.
export function moveLedge(b,dx,y){
  const old=b.tops[0];
  const resting=a=>a.x>b.x0 && a.x<b.x1 && a.y===old && !a.dead && !a.veh && !(a.vy<0);
  for(const p of G.players)if(p.ground && resting(p)){p.x+=dx;p.y=y}
  for(const e of G.ents)if(['soldier','hostage','item','grenade','fire'].includes(e.k) && resting(e)){
    e.x+=dx;e.y=y;
  }
  // Contact effects ride the same tread as the actors.
  for(const p of G.parts){
    if(p.x<=b.x0 || p.x>=b.x1)continue;
    if(p.k==='boom' && p.base===old){p.base=y;p.x+=dx;p.y+=y-old}
    if(p.k==='dust' && p.y===old+1){p.x+=dx;p.y=y+1}
  }
  b.x+=dx;b.x0+=dx;b.x1+=dx;b.top=b.tops[0]=y;
}
export const alivePlayers = () => G.players.filter(p => p.active && !p.out);
export function nearestPlayer(x, y = 0) {
  let best = null, d = Infinity;
  for (const p of G.players) if (p.active && !p.out && !p.dead) { const dd = Math.abs(p.x - x) + Math.abs(p.y - y) * 0.3; if (dd < d) { d = dd; best = p; } }
  return best;
}
export const onScreen = (x, m = 10) => x > G.cam.x - m && x < G.cam.x + W + m;
export function popup(x, y, text, c = '#ffe27a') { const label={ x, y, text, c, t: 0 }; G.popups.push(label); return label; }
// an extra life at 20 000, 60 000, then every 60 000
const nextLife = s => s < 20000 ? 20000 : 60000 * Math.floor((s + 60000) / 60000);
function give(p, n) { const before = p.score; p.score += n; if (p.score >= nextLife(before) && !p.out) { p.lives++; popup(p.x, p.y - 80, '1UP!', '#9fe29a'); G.onExtraLife?.(p); } }
export function addScore(pl, n, x, y) { if (pl) give(pl, n); else for (const p of G.players) if (p.active) give(p, n); if (x != null) popup(x, y, String(n)); }
