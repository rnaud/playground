// HUD, banners, title, tally, game over and the ending.
import { G, W, H } from './world.js?v=17';
import { S, IMG, ui } from './assets.js?v=17';
import { drawText, drawTextC, textWidth } from './font.js?v=17';
import { WEAPONS } from './player.js?v=17';
import { TYPES } from './types.js?v=17';
import { p2Joined, contextAction } from './input.js?v=17';

const ctx = () => G.ctx;
function panel(x, y, w, h) { const c = ctx(); c.fillStyle = 'rgba(20,14,24,0.72)'; c.fillRect(x, y, w, h); c.fillStyle = '#ffe27a'; c.fillRect(x, y, w, 1); c.fillRect(x, y + h - 1, w, 1); }
function head(id, x, y) { // a life: the fighter's face from the portrait, in a little dark ring
  const c = ctx(), f = S.portraits.f[id]; c.fillStyle = '#1a1020'; c.fillRect(x - 1, y - 1, 12, 12); c.fillStyle = id ? '#d04a3a' : '#3a6ad0'; c.fillRect(x, y, 10, 10);
  c.drawImage(S.portraits.img, f.x + 2, f.y + 1, f.w - 4, f.w - 4, x, y, 10, 10);
}
function beret(x, y, c2) { const c = ctx(); c.fillStyle = '#1a1020'; c.fillRect(x - 1, y + 1, 12, 6); c.fillStyle = '#2c2c34'; c.fillRect(x, y + 2, 10, 4); c.fillRect(x + 2, y + 1, 6, 1); c.fillStyle = c2; c.fillRect(x + 1, y + 6, 8, 2); }

function playerPanel(pl, right) {
  const c = ctx(), x0 = right ? W - 132 : 6;
  const px = right ? W - 32 : 6;
  // portrait in a frame
  c.fillStyle = '#1a1020'; c.fillRect(px - 1, 4, 28, 30); c.fillStyle = pl.id ? '#d04a3a' : '#3a6ad0'; c.fillRect(px, 5, 26, 28);
  if(pl.alt){
    const f=S.stride.f[pl.alt+'smgbase'];
    c.drawImage(S.stride.img,f.x+Math.max(0,f.ax-13),f.y,26,28,px,5,26,28);
  }else ui('portraits', pl.ch==='josette'?1:0, px, pl.dead && pl.dead < 15 ? 7 : 5);
  if (pl.dead) { c.fillStyle = 'rgba(210,42,34,0.46)'; c.fillRect(px, 5, 26, 28); }
  if (pl.out) { c.fillStyle = 'rgba(10,6,14,0.6)'; c.fillRect(px, 5, 26, 28); }
  const tx = right ? x0 : x0 + 30;
  drawText(c, (pl.id ? '2UP ' : '1UP ') + String(pl.score).padStart(7, '0'), tx, 6, pl.id ? '#ff9a8a' : '#ffe27a');
  panel(tx - 2, 16, 98, 12);
  const wp = WEAPONS[pl.veh ? 'heavy' : pl.weapon];
  const arms = pl.veh ? 'AUTO' : pl.weapon === 'smg' ? '*' : String(pl.ammo);
  drawText(c, pl.veh ? 'AUTO' : wp.name.slice(0, 4), tx, 19, '#ffcf5c'); drawText(c, pl.veh ? '' : arms, tx + 28, 19, pl.weapon === 'smg' ? '#fff' : '#ff9a3a');
  drawText(c, 'MOLO', tx + 52, 19, '#ffcf5c'); drawText(c, String(pl.bombs), tx + 78, 19, '#fff');
  for (let i = 0; i < Math.min(6, Math.max(0, pl.lives)); i++) head(pl.ch==='josette'?1:0, tx + i * 12, 30);
  if (pl.lives > 6) drawText(c, 'x' + pl.lives, tx + 74, 33, '#fff');
  const action=contextAction(pl);
  if(action) drawText(c,action+'  DOWN+JUMP',tx,43,'#ffe27a',1,'#150f1c');
  if (pl.veh) { const v = pl.veh, bw = 40; c.fillStyle = '#1a1020'; c.fillRect(tx + 50, 32, bw + 2, 5); c.fillStyle = '#4ac05a'; c.fillRect(tx + 51, 33, Math.round(bw * v.hp / v.max), 3); }
  if (pl.out && G.state === 'play') drawText(c, 'OUT', tx, 31, '#ff5030');
}

export function drawHUD(clearTime) {
  const c = ctx();
  const [p1, p2] = G.players;
  if (p1) playerPanel(p1, false);
  if (p2) playerPanel(p2, true);
  else if (!p2Joined && G.state === 'play' && (G.frame >> 5) % 2) drawText(c, 'PRESS 2 TO JOIN', W - 96, 8, '#c8c8d8');
  drawTextC(c, 'HI ' + String(Math.max(G.hiscore, ...G.players.map(p => p.score))).padStart(7, '0'), W / 2, 6, '#c8c8d8');
  drawTextC(c, G.run===2?'BOSS RUSH':G.run===1?'CHAIN X'+Math.max(...G.players.map(p=>G.frame-p.chainAt<120?p.streak:1)):'OTAGES ' + G.stats.rescued, W / 2, 16, '#9fd8ff');
  if (p2 && !p1.dead && !p2.dead && !p1.out && !p2.out && Math.abs(p1.x - p2.x) < 50) {
    // Keep the labels on the outside even when 2P crosses to the left.
    const left=p1.x<=p2.x?p1:p2;
    for (const p of G.players) {
      const x = Math.max(9,Math.min(W-9,Math.round(p.x-G.cam.x)+(p===left?-9:9)));
      drawTextC(c, p.id ? '2P' : '1P', x, Math.max(54, Math.round(p.y - 82)), p.id ? '#ff987d' : '#8fdaff', 1, '#150f1c');
    }
  }
  const b = G.boss;
  if (b && !b.dying && b.st !== 'enter') {
    if (G.players.some(p=>p.veh)) drawTextC(c,'AIM HIGH  X4',240,30,'#ffe27a');
    const bw = 180, x = W / 2 - bw / 2, y = H - 14; c.fillStyle = '#1a1020'; c.fillRect(x - 2, y - 2, bw + 4, 8);
    c.fillStyle = '#5a2020'; c.fillRect(x, y, bw, 4); c.fillStyle = b.hp < b.max * 0.4 && (G.frame >> 3) % 2 ? '#ffb040' : '#ff5030'; c.fillRect(x, y, Math.round(bw * b.hp / b.max), 4);
    drawTextC(c, b.k === 'draisine' && G.mi === 4 ? 'LA LOCOMOTIVE' : TYPES[b.k].name, W / 2, y - 11, '#ffcf5c');
  }
  if (b?.st==='enter' && !b.dying && b.t<110){
    const h=Math.min(26,b.t,110-b.t);
    c.fillStyle='#19111f';c.fillRect(0,0,W,h);c.fillRect(0,H-h,W,h);
    if(h>18){
      drawTextC(c,G.banner?.sub || TYPES[b.k].name,240,9,'#ffdc84');
      drawTextC(c,['LA CLOCHE !   SAUTE !','ATTENTION AU DEPART !','A COUVERT !','','EN VOITURE !','','DERNIER ETAGE !'][G.mi],240,253,'#fff');
    }
  }else if (G.banner) {
    const bn = G.banner;
    const n = Math.min(bn.text.length, Math.floor(bn.t / 3)), sc = bn.small ? 2 : 3, y = bn.small ? 58 : 70;
    if (!bn.warn || (bn.t >> 3) % 2) drawTextC(c, bn.text.slice(0, n), W / 2, y, bn.warn ? '#ff5030' : bn.win ? '#ffffff' : '#ffcf5c', sc, '#1a1020');
    if (bn.sub && bn.t > bn.text.length * 3 + 10) drawTextC(c, bn.sub, W / 2, y + 26, '#ffffff', 1);
  }
  for (const p of G.popups) {
    const half=Math.ceil(textWidth(p.text)/2)+4;
    const x=Math.round(p.x-G.cam.x);
    if(x < -half || x > W+half)continue;
    const y=Math.max(44,Math.round(p.y-G.cam.y-p.t*.4));
    drawTextC(c,p.text,Math.max(half,Math.min(W-half,x)),y,p.c,1);
  }
  if (G.state === 'clear' && clearTime > 12) drawTextC(c, 'MISSION COMPLETE!', W / 2, 90, '#ffcf5c', 3, '#1a1020');
}

function tricolour(x, y, w) { const c = ctx(), t = Math.round(w / 3); c.fillStyle = '#1f3c9a'; c.fillRect(x, y, t, 3); c.fillStyle = '#f4f0e8'; c.fillRect(x + t, y, t, 3); c.fillStyle = '#d02a2a'; c.fillRect(x + 2 * t, y, w - 2 * t, 3); }
export function drawTitle(t) {
  const c = ctx();
  // slow push-in on the illustration
  const z = 1 + Math.min(1, t / 400) * 0.04, img = IMG.title;
  c.drawImage(img, Math.round(W / 2 - W * z / 2), Math.round(H / 2 - H * z / 2 + 6), Math.round(W * z), Math.round(H * z));
  const gr = c.createLinearGradient(0, 0, 0, 70); gr.addColorStop(0, 'rgba(14,8,20,0.85)'); gr.addColorStop(1, 'rgba(14,8,20,0)'); c.fillStyle = gr; c.fillRect(0, 0, W, 70);
  const g2 = c.createLinearGradient(0, H - 80, 0, H); g2.addColorStop(0, 'rgba(14,8,20,0)'); g2.addColorStop(0.45, 'rgba(14,8,20,0.82)'); g2.addColorStop(1, 'rgba(14,8,20,0.92)'); c.fillStyle = g2; c.fillRect(0, H - 80, W, 80);
  const drop = Math.max(0, 40 - t * 1.5);
  drawTextC(c, 'LIBERATION', W / 2, 8 - drop, '#ffcf5c', 4, '#1a1020');
  tricolour(W / 2 - 90, 40 - drop, 180);
  drawTextC(c, 'PARIS  1944', W / 2, 46 - drop, '#ffffff', 1, '#1a1020');

}

export function drawTally(t, m, next) {
  const c = ctx();
  c.fillStyle = 'rgba(12,8,16,0.82)'; c.fillRect(0, 0, W, H);
  tricolour(W / 2 - 110, 40, 220);
  drawTextC(c, m.name + ' TERMINEE', W / 2, 52, '#ffcf5c', 2);
  drawTextC(c, m.sub, W / 2, 72, '#e8e0d0', 1);
  const st = G.mstart || { rescued: 0, kills: 0 }, rows = [['OTAGES LIBERES', G.stats.rescued - st.rescued, 500], ['ENNEMIS', G.stats.kills - st.kills, 50]];
  rows.forEach(([label, n, pts], i) => {
    if (t < 30 + i * 30) return;
    const shown = Math.min(n, Math.ceil(n * (t - 30 - i * 30) / 40));
    drawText(c, label, W / 2 - 110, 100 + i * 18, '#ffffff');
    drawText(c, String(shown).padStart(3, ' ') + ' X ' + pts, W / 2 + 20, 100 + i * 18, '#9fd8ff');
  });
  if (t > 75) drawTextC(c, 'OTAGES  ' + (G.stats.rescued - st.rescued) + ' / ' + G.stage.total, W / 2, 134, '#9fd8ff', 1);
  G.players.forEach((p, i) => { if (t > 100) drawTextC(c, (i ? '2UP ' : '1UP ') + String(p.score).padStart(7, '0'), W / 2 + (G.players.length > 1 ? (i ? 70 : -70) : 0), 150, i ? '#ff9a8a' : '#ffe27a', 1); });
  if(t>75)drawTextC(c, G.run===2?'BOSS RUSH': 'RANK '+G.stage.grade+'   '+(G.stage.ending||''),240,169,'#ffcf5c');
  if(t>100)results(c,210);
  if (t > 100) drawTextC(c, next ? 'PRESS FIRE: ' + next : 'PRESS FIRE', W / 2, 190, '#ffffff', 1);
}

function results(c,y){
  G.players.forEach((p,i)=>drawTextC(c,(p.alt||p.ch)+'   '+p.kills+' KO   '+p.rescues+' SAVED',240,y+13*i,i?'#ff9a8a':'#9fd8ff'));
}
export function drawOver(t, cont) {
  const c = ctx();
  c.fillStyle = 'rgba(10,6,14,0.62)'; c.fillRect(0, 0, W, H);
  drawTextC(c, 'GAME OVER', W / 2, 90, '#ff5030', 4);
  if (cont > 0) { drawTextC(c, 'CONTINUE? ' + Math.ceil(cont / 60), W / 2, 136, '#ffcf5c', 2); if ((t >> 4) % 2) drawTextC(c, 'PRESS FIRE', W / 2, 160, '#fff', 1); }
}

export function drawEnding(t) {
  const c = ctx();
  if (t > 200) {
    c.fillStyle = 'rgba(12,8,16,0.55)'; c.fillRect(0, 47, W, 110);
    results(c,111);
    drawTextC(c,G.run===2?'BOSS RUSH COMPLETE':G.stage.ending,240,54,'#ffe27a',2);
    const tot = G.players.reduce((a, p) => a + p.score, 0);
    drawTextC(c, 'SCORE ' + tot + '   OTAGES ' + G.stats.rescued + '   ENNEMIS ' + G.stats.kills, W / 2, 78, '#ffe27a', 1);
    drawTextC(c, 'MERCI, CAMARADES   RANK '+G.stage.grade+'   CARTES '+G.album.cards.toString(2).replace(/0/g,'').length+'/7', W / 2, 94, '#ffffff', 1);
    if (t > 300 && (t >> 5) % 2 === 0) drawTextC(c, 'PRESS FIRE', W / 2, 142, '#fff', 1);
  }
}
export { textWidth };
