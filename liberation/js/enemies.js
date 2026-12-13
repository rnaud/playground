// Enemies, hostages and pickups. Soldiers start off guard (eating, napping), die in several cartoon ways;
// sidecars and trucks bring more of them; the bosses include two rail vehicles, a tank and the steam walker.
import { G, GROUND, GRAV, W, rnd, pick, overlap, surfaceAt, propTop, nearestPlayer, addScore, popup, onScreen } from './world.js?v=17';
import { openRoute, breakPier } from './stage.js?v=17';
import { civilian, march, windup } from './motion.js?v=17';
import { S, spr } from './assets.js?v=17';
import { boom, dust, smoke, sparks, debris, muzzle, loose, wreckage } from './fx.js?v=17';
import { sfx, stopMusic, voice } from './audio.js?v=17';
import { TYPES } from './types.js?v=17';
import { bullet, blast } from './combat.js?v=17';
import { playerBox, hitPlayer } from './player.js?v=17';
import { makeProp } from './props.js?v=17';

// Enemy fire is readable and fair: ground shots fly flat above a crouched head (LANE), so crouching ducks under them and
// jumping clears them; perched snipers aim down at you; and only a few enemy bullets may be in the air at once.
export const LANE = GROUND - 58;
export const fireBudget = () => 3 + Math.min(2,G.mi) + (G.players.filter(p => p.active && !p.out).length > 1 ? 2 : 0);
const liveShots = () => G.bullets.reduce((n, b) => n + (!b.mine && !b.shell ? 1 : 0), 0);
export const canFire = (extra = 0) => liveShots() + extra < fireBudget();
// no point-blank shots from foot soldiers or vehicles: up close you get the chance to swing the baguette instead
const pointBlank = (x, y) => G.players.some(p => p.active && !p.dead && !p.out && Math.abs(p.x - x) < 40 && Math.abs(p.y - 30 - y) < 50);
const fireAt = (x, y, vx, vy = 0, src = '?', lane) => { if (!canFire() || (src !== 'tank' && src !== 'draisine' && pointBlank(x, y))) return false; bullet({ mine: false, x, y, vx, vy, life: 260, src, lane }); sfx.enemyShot(); G.dbg && (G.dbg.shots[src] = (G.dbg.shots[src] || 0) + 1); return true; };
function highLane(x) {
  const p=nearestPlayer(x);
  return p?.veh && p.ground ? p.y-30 : LANE;
}
const flat = (e, dir, speed, src) => fireAt(e.x + dir * 30, e.y - 38, dir * speed, 0, src, highLane(e.x));
function aimed(e, P, speed, src) { // from a perch: straight at the player's chest
  if (Math.abs(P.x - e.x) < 64) return false; // too close below the perch: hold fire
  const x = e.x + e.face * 26, y = e.y - 40, dx = P.x - x, dy = (P.y - 34) - y, d = Math.hypot(dx, dy) || 1;
  return fireAt(x, y, dx / d * speed, dy / d * speed, src);
}

// ---------- foot soldiers
function soldierBox(e) { return { x0: e.x - 11, x1: e.x + 11, y0: e.y - 54, y1: e.y }; }
function credit(by,n=1){
  G.stats.kills+=n;
  if(!by)return;
  by.kills+=n;
  by.streak=G.frame-by.chainAt<120?Math.min(5,by.streak+1):1;
  by.chainAt=G.frame;
}
function killSoldier(e, dir, how, by) {
  if (e.st === 'gag') scatter(e);
  e.dying = 1; e.ground = false; credit(by);
  const kind=how==='melee'?1:how==='boom'?2:0;
  e.fall=(G.stats.kills%4+kind*4)*4; e.knock=dir<0;
  e.burnt = how === 'fire' || (how === 'boom' && Math.random() < 0.45);
  if (e.burnt) { e.vx = 0; e.vy = how === 'boom' ? -2 : 0; }
  else { e.vx = (dir || 1) * (how === 'boom' ? 3 : how === 'melee' ? 3.4 : 1.6); e.vy = how === 'boom' ? -5 : how === 'melee' ? -3.5 : -2.6; }
  const pts = e.k === 'officer' ? 500 : e.k === 'mg' ? 800 : how === 'melee' ? 300 : e.burnt ? 200 : 100;
  addScore(by, pts*(G.run===1 && by?by.streak:1), e.x, e.y - 60); sfx.yelp();
  // a dead officer sends nearby troops running
  if (e.k === 'officer') for (const o of G.ents) if (o.k === 'soldier' && !o.dying && Math.abs(o.x - e.x) < 220 && Math.random() < 0.7) { o.st = 'surrender'; o.t = 0; o.passive = true; o.pdir = Math.sign(o.x - (by ? by.x : e.x)) || 1; }
  // Nearby troops lose their footing briefly without delaying a committed attack.
  for (const o of G.ents) if (o.k === 'soldier' && o.st === 'advance' && !o.dying &&
    !o.stumbled && Math.abs(o.x - e.x)<94) {
    o.st = 'trip'; o.stumbled = true; o.t = 0;
  }
  // wake everyone near a commotion
  alertNear(e.x, 150);
}
function scatter(e) {
  if (e.gag === 'eat') {
    loose('bread', e.x - 11, e.y - 39, -1.25, -3.9);
    debris(e.x - 11, e.y - 43, 6, ['#e8aa53','#fff0b1']);
  } else {
    sparks(e.x - 16, e.y - 42, 7, '#bcf4ff');
    loose('helmet', e.x, e.y - 49, 1.05, -4.3);
  }
}
function surprise(e, delay) {
  if (e.wake != null) return;
  e.wake = delay;
}
function alertNear(x, r) {
  for (const o of G.ents) if (o.k === 'soldier' && o.st === 'gag' && Math.abs(o.x - x) < r && !o.dying)
    surprise(o, o.gag === 'nap' ? 13 : 5);
}
function stepDying(e) {
  e.dying++;
  if (e.burnt) { if (e.dying % 7 === 0 && e.dying < 60) smoke(e.x + rnd(-4, 4), e.y - 40, 0.45); }
  e.vy += GRAV; e.x += e.vx; e.y += e.vy;
  const gy = propTop(e.x, e.y - 10);
  if (e.y >= gy && e.vy > 0) { if (!e.ground) dust(e.x, gy, 5); e.y = gy; e.vy = 0; e.vx *= 0.7; e.ground = true; }
  if (e.dying > (e.burnt ? 140 : 110)) e.dead = true;
}
function soldierGravity(e) {
  const gy = propTop(e.x, e.y - 4);
  if (e.vy < 0 || e.y < gy - 1) { e.vy += GRAV; e.y = Math.min(gy, e.y + e.vy); if (e.y >= gy) { dust(e.x, gy, 3); e.vy = 0; } } else { e.y = gy; e.vy = 0; }
}
TYPES.soldier = {
  enemy: true, box: soldierBox,
  hurt(e, n, dir, how, by) { if (e.dying) return; e.hp -= n; e.flash = 4; if (e.hp <= 0) killSoldier(e, dir, how, by); else if (e.st === 'gag') { e.st = 'alert'; e.t = 0; } },
  update(e) {
    e.t++; e.anim++; if (e.flash > 0) e.flash--;
    if (e.delay > 0) { e.delay--; return; }
    if (e.dying) return stepDying(e);
    if(G.boss?.dying && e.st!=='drop'){e.st='panic';e.passive=true}
    if(e.st==='drop'){
      e.x=e.landing+Math.sin(e.t/24+e.drift)*20;
      e.y+=1.9;
      const floor=surfaceAt(e.x,e.y-1.9,e.y);
      if(e.y>=floor){
        e.y=floor; e.t=0; dust(e.x,e.y,6); sfx.land();
        if(floor<GROUND){e.perch=true;e.st='idle';e.cd=22}
        else {e.st='trip';e.targetX=e.x-52}
      }
      return;
    }
    soldierGravity(e);
    const P = nearestPlayer(e.x, e.y), on = onScreen(e.x, 0);
    if (G.state === 'win' && e.st !== 'panic') { e.st = 'panic'; e.t = 0; }
    if (!P) return;
    const dx = P.x - e.x, adx = Math.abs(dx);
    if (e.st !== 'panic' && e.st !== 'gag' && e.st !== 'surrender') e.face = dx < 0 ? -1 : 1;
    switch (e.st) {
      case 'trip':
        e.x += (e.runFace || e.face) * (1-e.t/21);
        if(e.t === 8) dust(e.x,e.y,3);
        if(e.t >= 20){ e.st='advance'; e.t=0; }
        break;
      case 'surrender':
        if(e.t===1) popup(e.x,e.y-78,'ASSEZ !','#fff2b0');
        if(e.t>50){ e.st='panic'; e.t=0; }
        break;
      case 'gag': // eating, napping: wakes when you get close
        if (e.gag === 'smoke' && on && e.t%60===40) smoke(e.x-16,e.y-45,.26,true);
        if (on && (adx < 110 || G.bullets.some(b => b.mine && Math.abs(e.x - b.x) < 170))) {
          surprise(e, e.gag === 'nap' ? 11 : 0); alertNear(e.x, 120);
        }
        if (e.wake != null && e.wake-- <= 0) { scatter(e); e.st = 'alert'; e.t = 0; }
        break;
      case 'alert': if (e.t === 1) { e.vy = e.gag === 'nap' ? -3.3 : -2.6; e.y -= 1; sfx.alert(); } if (e.t > 34) { e.st = 'idle'; e.cd = rnd(6, 30); } break;
      case 'idle':
        if (!on) break;
        if (--e.cd < 0) {
          const r = Math.random();
          if (e.nade && adx > 80 && adx < 240 && !G.ents.some(g => g.k === 'grenade')) { e.st = 'throw'; e.t = 0; } // one grenade in the air at a time
          else if (!e.perch && (adx > 210 || (r < 0.28 && adx > 90))) { e.st = 'advance'; e.t = 0; e.targetX = P.x - e.face * rnd(110, 170); }
          else if (G.frame - (G.lastVolley || -99) < 24 || !canFire(1) || (e.behind && !e.behind.dead && e.x > e.behind.x - 92)) e.cd = rnd(8, 20); // stagger: no two soldiers open fire together
          else { e.st = 'shoot'; e.t = 0; G.lastVolley = G.frame; }
        }
        break;
      case 'advance': case 'retreat': {
        const d = (e.targetX ?? e.x) - e.x; e.runFace = Math.sign(d) || e.face;
        const step = Math.min(Math.abs(d), e.st === 'retreat' ? 1.7 : [1.3,1.55,1.05][e.gait||0]);
        e.stride = (e.stride || 0) + step;
        e.x += Math.sign(d) * step;
        if (Math.abs(d) < 2 || e.t > 200) { e.st = 'idle'; e.cd = rnd(10, 50); }
        break;
      }
      case 'shoot':
        if (e.t === 28) { const ok = e.y < GROUND - 4 ? aimed(e, P, e.trainGuard ? 1.8 : 2, 'sniper') : flat(e, e.face, 2.3, 'soldier'); if (!ok) e.t = 20; }
        if (e.t > 58) { e.st = 'idle'; e.cd = e.perch && !e.trainGuard ? rnd(26,54) : rnd(50,110); }
        break;
      case 'throw':
        if (e.t === 22) G.ents.push({ k: 'grenade', x: e.x + e.face * 6, y: e.y - 56, vx: e.face * Math.min(3.2, adx / 46), vy: -3.8, t: 0, bounces: 0 });
        if (e.t > 40) { e.st = 'idle'; e.cd = rnd(70, 130); }
        break;
      case 'panic':
        e.pdir = e.pdir || (Math.sign(e.x - P.x) || 1); e.x += 1.9 * e.pdir; e.stride = (e.stride || 0) + 1.9;
        if (e.t > 260 || !onScreen(e.x, 40)) e.dead = true;
        break;
    }
  },
  draw(e) {
    if (e.delay > 0) return;
    if (e.dying && e.dying > (e.burnt ? 110 : 80) && (e.dying >> 2) % 2) return;
    const fl = e.face > 0, w = e.flash > 0 && e.flash % 2 === 0;
    if (e.dying) {
      if (e.burnt) return spr('soldier', e.dying < 50 ? 'burnt0' : 'burnt1', e.x + (e.dying < 50 && (e.dying >> 1) % 2 ? 1 : 0), e.y, fl);
      return spr('pageant','fall'+(e.fall+Math.min(3,Math.floor(e.dying/6))),e.x,e.y,e.knock);
    }
    switch (e.st) {
      case 'drop':
        spr('encore',e.y<208?'silk0':'silk1',e.x,e.y-53);
        return spr('soldier','base',e.x,e.y,fl);
      case 'trip': return spr('city','gags'+(8+Math.min(3,Math.floor(e.t/5))),e.x,e.y,fl);
      case 'surrender': return spr('city','gags'+(12+Math.min(3,Math.floor(e.t/7))),e.x,e.y,fl);
      case 'gag': {
        if(e.gag==='argue'||e.gag==='smoke'){
          const debate=e.gag==='argue', beat=debate?8:15;
          const index=(Math.floor((e.t+(e.partner===1?16:0))/beat)%4)+(debate?0:4);
          return spr('city','gags'+index,e.x,e.y,debate?e.partner===1:fl);
        }
        const n = e.gag === 'nap' ? 32 : 16;
        const dx = e.wake != null ? (e.wake % 4 < 2 ? 1 : -1) : 0;
        return spr('soldier', e.gag + (Math.floor(e.anim / n) % 2), e.x+dx, e.y, fl, { white: w });
      }
      case 'alert': {
        if (e.t < 2) return spr('soldier', 'base', e.x, e.y + 1, fl);
        if (e.t < 22) {
          const dx = [0,-2,-3,-2,0,1,0][Math.floor((e.t - 2) / 3)];
          return spr('soldier', 'alert', e.x + dx * e.face, e.y, fl, { white: w, trim: 16 });
        }
        return spr('soldier', e.t < 28 ? 'base' : 'aim0', e.x, e.y, fl, { white: w });
      }
      case 'advance': case 'retreat': return march(e, false, w);
      case 'shoot': {
        const pose = e.t < 7 ? 'base' : e.t < 28 ? 'aim0' : e.t < 32 ? 'aim1' : e.t < 44 ? 'aim2' : 'aim0';
        const recoil = e.t >= 28 ? Math.max(0, 3 - Math.floor((e.t - 28) / 2)) : 0;
        spr('soldier', pose, e.x - e.face * recoil, e.y, fl, { white: w });
        if (e.t >= 14 && e.t < 28 && (e.t >> 2) % 2) glint(e.x + e.face * 30, e.y - 36);
        return;
      }
      case 'throw': return windup(e, w);
      case 'panic': return march(e, true, w);
      default: {
        const watch = Math.floor((e.anim+e.x)%150);
        return spr('soldier', watch>122?'aim2':'base',e.x,e.y,fl,{white:w});
      }
    }
  },
};
TYPES.officer = {
  enemy: true, box: soldierBox,
  hurt(e, n, dir, how, by) { if (e.dying) return; e.hp -= n; e.flash = 4; sfx.yelp(); if (e.hp <= 0) killSoldier(e, dir, how, by); },
  update(e) {
    e.t++; if (e.flash > 0) e.flash--; if (e.delay > 0) { e.delay--; return; }
    if (e.dying) return stepDying(e);
    soldierGravity(e);
    const P = nearestPlayer(e.x, e.y); if (!P || !onScreen(e.x, 0)) return;
    e.face = P.x < e.x ? -1 : 1;
    if (e.st === 'idle' && --e.cd < 0) { e.st = Math.random() < 0.35 ? 'order' : 'shoot'; e.t = 0; e.shots = 3; }
    if (e.st === 'order' && e.t === 8) { popup(e.x, e.y - 70, 'ALLEZ !', '#ffdf85'); sfx.alert(); alertNear(e.x, 170); }
    if (e.st === 'order' && e.t > 50) { e.st = 'shoot'; e.t = 0; e.shots = 3; for (const o of G.ents) if (o.k === 'soldier' && o.st === 'idle') o.cd = Math.min(o.cd, 5 + Math.floor(Math.abs(o.x - e.x) / 16)); }
    if (e.st === 'shoot') { if (e.t % 18 === 0 && e.shots > 0 && (e.y < GROUND - 4 ? aimed(e, P, 2.4, 'officer') : flat(e, e.face, 2.5, 'officer'))) e.shots--; if (e.shots <= 0 && e.t > 60) { e.st = 'idle'; e.cd = rnd(60, 120); } }
  },
  draw(e) {
    if (e.delay > 0) return; if (e.dying && e.dying > 80 && (e.dying >> 2) % 2) return;
    if (e.dying && e.burnt) return spr('soldier', e.dying < 50 ? 'burnt0' : 'burnt1', e.x, e.y, e.face > 0);
    spr('officer', e.dying ? (e.ground ? 3 : 2) : e.st === 'shoot' && e.t % 18 < 4 ? 1 : 0, e.x + (e.st === 'order' ? Math.round(3 * Math.sin(e.t / 6)) : 0), e.y, e.face > 0, { white: e.flash > 0 && e.flash % 2 === 0 });
  },
};
// machine-gun nest: a gunner behind a sandbag wall (the wall is a prop)
TYPES.mg = {
  enemy: true, metal: false,
  box: e => ({ x0: e.x - 26, x1: e.x + 28, y0: e.y - 62, y1: e.y }),
  hurt(e, n, dir, how, by) {
    if (e.dying) return; e.hp -= n; e.flash = 4;
    if (e.hp <= 0) {
      e.dying = 1; credit(by); addScore(by, 800, e.x, e.y - 60); boom(e.x, e.y - 10, 1.6); boom(e.x + 18, e.y - 30, 1);
      G.props = G.props.filter(p => !(p.n === 'sand' && Math.abs(p.x - e.x) < 30));
      debris(e.x, e.y - 20, 14, ['#c8a060', '#8a6a3a']);
    }
  },
  update(e) {
    e.t++; if (e.flash > 0) e.flash--; if (e.dying) { if (++e.dying > 30) e.dead = true; return; }
    const P = nearestPlayer(e.x); if (!P || !onScreen(e.x, 0)) return;
    // a 36-frame wind-up (the gunner's barrel glints) before each 4-shot burst above a crouched head
    if (--e.cd === 36) {
      e.warn=36; sfx.alert();
      if(!P.veh && P.y===GROUND)popup(e.x-24,e.y-86,'DUCK!','#ffe27a');
    }
    if (e.warn > 0) e.warn--;
    if (e.cd < 0) { e.burst = 4; e.cd = 150; }
    if (e.burst > 0 && e.t % 8 === 0 && fireAt(e.x - 26, LANE, -2.8, 0, 'mg',highLane(e.x))) e.burst--;
    e.shooting = e.burst > 0;
  },
  draw(e) { if (e.dying) return; spr('soldier', e.shooting && (e.t % 8) < 3 ? 'aim1' : 'aim0', e.x + 6, e.y - 16, false, { white: e.flash > 0 && e.flash % 2 === 0 }); if (e.warn > 0 && (e.warn >> 2) % 2) glint(e.x - 28, LANE); },
  behindProps: true,
};

// a pulsing glint where a gun is about to fire
function glint(x, y) { const c = G.ctx; c.mode = 'emit'; const sx = Math.round(x - G.cam.x), sy = Math.round(y - G.cam.y); c.fillStyle = '#fff6c0'; c.fillRect(sx - 3, sy, 7, 1); c.fillRect(sx, sy - 3, 1, 7); c.fillStyle = '#ffffff'; c.fillRect(sx - 1, sy - 1, 3, 3); c.mode = 'skip'; }

// ---------- vehicles
TYPES.sidecar = {
  enemy: true, metal: true, vehicle: true,
  box: e => ({ x0: e.x - 50, x1: e.x + 50, y0: e.y - 60, y1: e.y }),
  hurt(e, n, dir, how, by) {
    if (e.dying) return; e.hp -= n; e.flash = 4;
    if (e.hp <= 0) {
      e.dying = 1; credit(by,2); addScore(by, 1000, e.x, e.y - 70); boom(e.x, e.y - 10, 1.5);
      for (const ox of [-14, 16]) G.ents.push({ k: 'soldier', enemy: true, x: e.x + ox, y: e.y - 30, vx: rnd(1.5, 3) * (ox > 0 ? 1 : -1), vy: -5, t: 0, anim: 0, hp: 0, face: -1, fall:ox<0?16:28, dying: 1, ground: false, st: 'idle' });
    }
  },
  update(e) {
    if (e.delay > 0) { e.delay--; e.x = G.cam.x + W + 70; return; }
    e.t++; if (e.flash > 0) e.flash--;
    if (e.dying) { e.dying++; if (e.dying % 8 === 0 && e.dying < 120) smoke(e.x + rnd(-20, 20), e.y - 30, 0.8); if (e.dying > 200 && e.x < G.cam.x-80) e.dead = true; return; }
    const tx = G.cam.x + W - 120;
    if (e.x > tx + 2) { e.x -= 2.2; if (G.frame % 10 === 0) sfx.engine(); }
    else { e.x = Math.max(G.cam.x + W / 2, Math.min(tx, e.x + Math.sin(e.t * 0.03) * 0.6)); }
    if (--e.cd === 30) e.warn = 30;
    if (e.warn > 0) e.warn--;
    if (e.cd < 0) { e.burst = 4; e.cd = 150; }
    const P = nearestPlayer(e.x); if (P && e.x <= tx + 2 && Math.abs(P.x - e.x) > 30) e.face = P.x < e.x ? -1 : 1; // turns to face you
    if (e.burst > 0 && e.t % 7 === 0 && fireAt(e.x + (e.face || -1) * 30, e.y - 35, (e.face || -1) * 3, 0, 'sidecar',highLane(e.x))) e.burst--;
  },
  draw(e) {
    if (e.delay > 0) return;
    if (e.dying) return spr('sidecar', 'wreck', e.x, e.y, e.face > 0);
    const key = e.burst > 0 && e.t % 6 < 3 ? 'fire' : (e.t >> 3) % 2 ? 'drive1' : 'base';
    spr('sidecar', key, e.x, e.y + ((e.t >> 2) % 2), e.face > 0, { white: e.flash > 0 && e.flash % 2 === 0 });
    if (e.warn > 0 && (e.warn >> 2) % 2) glint(e.x + (e.face || -1) * 31, e.y - 35);
  },
};
TYPES.truck = {
  enemy: true, metal: true, vehicle: true,
  box: e => ({ x0: e.x - 80, x1: e.x + 80, y0: e.y - 86, y1: e.y }),
  hurt(e, n, dir, how, by) {
    if (e.dying) return; e.hp -= n; e.flash = 4;
    if (e.hp <= 0) {
      wreckage(e.x, e.y, true); e.dying = 1; addScore(by, 2000, e.x, e.y - 90); boom(e.x - 30, e.y - 20, 1.8); boom(e.x + 40, e.y - 30, 1.4);
      const p = makeProp('wreck', e.x); p.d = { sh: 'truck', f: 'wreck', tops: [0.25] }; p.w = 170; p.h = 92; p.top = GROUND + 2 - 92; p.tops = [p.top + 26]; p.x0 = e.x - 80; p.x1 = e.x + 80; G.props.push(p);
      e.dead = true;
    }
  },
  update(e) {
    e.t++; if (e.flash > 0) e.flash--;
    const tx = e.stopX ?? G.cam.x + W - 100;
    if (e.st === 'enter') { e.x -= 1.6; if (G.frame % 12 === 0) { sfx.engine(); smoke(e.x + 86, e.y - 8, 0.5, true); } if (e.x <= tx) { e.st = 'unload'; e.t = 0; } }
    if (e.st === 'unload' && e.t % 40 === 20 && e.dropped < e.troops) {
      e.dropped++; G.ents.push({ k: 'soldier', enemy: true, x: e.x + 80, y: e.y - 46, vy: -2.2, vx: 0, t: 0, anim: 0, hp: 1, face: -1, st: 'advance', targetX: e.x - 112 - e.dropped * 26, cd: 30, nade: e.dropped === 2, behind: e }); // off the tailgate, then round behind the truck
      sfx.land();
    }
  },
  draw(e) { spr('truck', e.st === 'enter' && (e.t >> 3) % 2 ? 'drive1' : 'base', e.x, e.y, false, { white: e.flash > 0 && e.flash % 2 === 0 }); },
};

// ---------- bosses
function bossDeath(e, big, cx = e.x) {
  e.dying++;
  if (e.dying % 9 === 0 && e.dying < 120) boom(cx + rnd(-big, big), e.y - rnd(20, 100), rnd(0.8, 1.4));
  if (e.dying === 46 || e.dying === 104) wreckage(cx + (e.dying === 46 ? -15 : 21), e.y - 16, true);
  if (e.dying === 120) { boom(cx, e.y - 60, 2.2); G.hitstop = 10; }
  if (e.dying % 5 === 0) smoke(cx + rnd(-big * 0.6, big * 0.6), e.y - rnd(70, 110), rnd(0.9, 1.4));
  const beat=[12,15,21,0,11,0,8][G.mi];
  if(e.dying<114 && !(e.dying%beat)){
    loose(['district15','finale6','finale11','','finale5','','finale7'][G.mi],cx,e.y-90,rnd(-3,2),-5);
    if(G.mi===2)debris(cx-68,GROUND,12,['#96def4','#f0faff']);
    if(G.mi===4)smoke(cx-67,127,1.7,true);
    if(G.mi===6)sparks(cx+rnd(-95,90),99,15,'#ffe8a0');
  }
  if(e.dying===124){popup(cx-156,GROUND-59,['MON MOULIN !','MES BILLETS !','A LA NAGE !','','EN RETARD !','','OH LA LA !'][G.mi]);sfx.thwack()}
  if (e.dying === (G.mi===6?207:170)) G.onBossDown?.();
  if (e.dying === 235 && e.k === 'tank') e.dead = true;
}
function bossHurt(e, n, by) {
  if (e.dying || e.st === 'enter') return; e.hp -= n; e.flash = 4; addScore(by, 10);
  if (e.k === 'walker') {
    const next = e.hp <= e.max*.32 ? 2 : e.hp <= e.max*.67 ? 1 : 0;
    while (e.phase<next) {
      e.phase++; e.st='rest'; e.cd=102; e.ct=e.pattern=0; e.y=GROUND;
      breakPier(); wreckage(e.x-25,GROUND-55,true);
      boom(e.x+26,e.y-73,1.2); sfx.rumble();
      popup(e.x-70,75,e.phase===1?'PRESSION !':'SURCHAUFFE !','#ffb654');
    }
  }
  if(e.k==='draisine' && !e.phase && e.hp<=e.max*.4){
    e.phase=1; e.st='fight'; e.cd=85; e.ct=0; e.pattern=1;
    wreckage(e.x-32,e.y-62,true); sfx.clank(); e.dir=1;
  }
  if (e.k === 'tank') {
    const phase = e.hp <= e.max * .33 ? 2 : e.hp <= e.max * .68 ? 1 : 0;
    while ((e.phase || 0) < phase) {
      e.phase = (e.phase || 0) + 1;
      breakPier();
      e.push = 82; e.st = 'fight'; e.cd = 110;
      wreckage(e.x + 66, e.y - 35, false);
      popup(e.x + 30, e.y - 123, 'BACK UP !', '#ffbd67');
    }
  }
  if (e.hp <= 0) { G.bullets=G.bullets.filter(b=>b.mine); credit(by);e.dying = 1; addScore(by, 10000, e.x, e.y - 120); G.hitstop = 8; stopMusic(); }
}
function lobShell(e, x, y) {
  const P = nearestPlayer(x); if (!P) return;
  const dist = Math.max(40, x - P.x), vy = -4.2, tf = 2 * -vy / GRAV;
  bullet({ mine: false, shell: true, x, y, vx: -dist / tf, vy, life: 400 }); sfx.cannon(); G.quake = 10;
}
TYPES.tank = {
  enemy: true, metal: true, boss: true, name: 'CHAR LOURD', front: e => e.x + 2,
  box: e => ({ x0: e.x + 10, x1: e.x + 190, y0: e.y - 110, y1: e.y }),
  hurt: (e, n, dir, how, by) => bossHurt(e, n, by),
  update(e) {
    e.t++; e.anim++; if (e.flash > 0) e.flash--;
    if (e.dying) { bossDeath(e, 90, e.x + 100); return; }
    const minX = G.lockX + 235 - 34 * (e.phase || 0), maxX = G.lockX + W - 200 - 31 * (e.phase || 0), rage = e.hp < e.max * 0.4;
    if (e.st === 'enter') { e.x -= 0.8; if (e.x <= maxX) { e.st = 'fight'; e.dir = -1; } for (const p of G.players) if (p.x > e.x - 10) p.x = e.x - 10; }
    else {
      if (e.push > 0) {
        e.push--;
        if(e.push<45)e.x = Math.max(minX, e.x - 1.6);
        if (e.push<45 && e.push % 6 === 0) dust(e.x + 25, GROUND, 5);
      } else e.x += e.dir * (rage ? 0.7 : 0.45); if (e.x < minX) e.dir = 1; if (e.x > maxX) e.dir = -1;
      if (--e.cd <= 0) { e.st = ['cannon', 'mg', 'cannon', 'cannon'][(e.attack = (e.attack || 0) + 1) % (rage ? 4 : 2)]; e.ct = 0; e.cd = rage ? 95 : 140; }
      if (e.st === 'cannon') { e.ct++; if (e.ct === 24) { lobShell(e, e.x - 6, e.y - 102); e.recoil = 8; } if (e.ct > 40) e.st = 'fight'; }
      if (e.st === 'mg') { e.ct++; if (e.ct > 20 && e.ct % 8 === 0 && e.ct < 70) fireAt(e.x + 18, e.y - 46, -3, 0, 'tank',highLane(e.x)); if (e.ct > 80) e.st = 'fight'; }
      if (e.recoil > 0) e.recoil--;
      if (e.t % 4 === 0) smoke(e.x + 190, e.y - 70, 0.3, true);
      if (rage && e.t % 6 === 0) smoke(e.x + rnd(80, 160), e.y - rnd(80, 100), rnd(0.6, 1));
      if(e.push>0 && e.push<45)for (const p of G.players) if (p.active && !p.dead && overlap(playerBox(p), { x0: e.x + 5, x1: e.x + 190, y0: e.y - 60, y1: e.y })) hitPlayer(p, 'ram');
    }
  },
  draw(e) {
    const fire = e.st === 'cannon' && e.ct >= 24 && e.ct < 32, i = e.dying ? 2 : fire ? 1 : (e.hp < e.max * 0.4 ? 2 : 0);
    const rearX = e.x + 200 + (e.recoil > 0 ? 3 : 0);
    spr('tank', i, rearX, e.y, false, { anchor: 'rear', white: e.flash > 2 ? 0.35 : 0, dark: e.dying > 120, alpha: e.dying > 175 ? Math.max(0, (235 - e.dying) / 60) : 1 });
    if (!e.dying && e.st === 'cannon' && e.ct < 24 && e.ct % 8 < 5) glint(e.x, e.y - 100);
    if (!e.dying && e.st === 'mg' && e.ct <= 20 && (e.ct >> 2) % 2) glint(e.x + 16, e.y - 46);
  },
  shadow: e => [e.x + 104, 104],
};
TYPES.draisine = {
  enemy: true, metal: true, boss: true, name: 'DRAISINE BLINDEE', front: e => e.x - 96,
  box: e => ({ x0: e.x - 95, x1: e.x + 95, y0: e.y - 115, y1: e.y }),
  hurt: (e, n, dir, how, by) => bossHurt(e, n, by),
  update(e) {
    e.t++; if (e.flash > 0) e.flash--;
    if (e.dying) { bossDeath(e, 90); return; }
    const minX = G.lockX + 250, maxX = G.lockX + W - 110, rage = e.hp < e.max * 0.4;
    if (e.st === 'enter') { e.x -= 1.1; if (G.frame % 8 === 0) sfx.engine(); if (e.x <= maxX) { e.st = 'fight'; e.dir = -1; } for (const p of G.players) if (p.x > e.x - 100) p.x = e.x - 100; return; }
    // The same double bell as the passing trains. A rush ends in a long platform stop.
    if (--e.cd <= 0) {
      const cycle = rage ? ['rush', 'troops', 'mg', 'rush', 'cannon'] : ['rush', 'mg', 'cannon'];
      e.st = cycle[(e.pattern || 0) % cycle.length]; e.pattern = (e.pattern || 0) + 1;
      e.ct = 0; e.cd = e.st === 'rush' ? 185 : rage ? 100 : 135;
    }
    e.ct = (e.ct || 0) + 1;
    if (e.st === 'rush') {
      if (e.ct === 1) popup(e.x-85,98,'RECULE !','#ffdd92');
      if (e.ct === 1 || e.ct === 28) sfx.bell();
      if (e.ct === 45) sfx.rumble();
      if (e.ct < 45) e.x = Math.min(maxX, e.x + 2);
      else if (e.ct < 78) {
        e.x = Math.max(minX - (G.mi===1 ? 0 : 28), e.x - (G.mi===1 ? 3.7 : 4.5));
        if (e.ct % 3 === 0) sparks(e.x + 55, GROUND - 5, 3, '#ffc766');
      } else if (e.ct === 78) { sfx.clank(); G.quake = 6; }
      else if (e.ct > 125) e.x = Math.min(maxX, e.x + 3);
    } else {
      e.x += e.dir * (rage ? 1 : 0.6); if (e.x < minX) e.dir = 1; if (e.x > maxX) e.dir = -1;
    }
    if(e.st==='cannon' && e.ct===1)sfx.alarm();
    if (e.st === 'cannon' && e.ct === 32) { lobShell(e, e.x - 80, e.y - 95); }
    if (e.st === 'mg' && e.ct > 20 && e.ct % 8 === 0 && e.ct < 72 && fireAt(e.x - 97, e.y - 56, -3, 0, 'draisine',highLane(e.x))) muzzle(e.x - 97, e.y - 56, 'l', false, 4);
    if (e.st === 'troops' && e.ct === 10) { for (let i = 0; i < 2; i++) G.ents.push({ k: 'soldier', enemy: true, x: e.x - 20 + i * 30, y: e.y - 120, vy: -3, vx: 0, t: 0, anim: 0, hp: 1, face: -1, st: 'advance', targetX: e.x - 140 - i * 40, cd: 30 }); }
    if (G.mi===4 && e.t%12===0)smoke(e.x-61,e.y-107,.47,true);
    if (e.ct > 70 && e.st !== 'rush') e.st = 'fight';
    if (rage && e.t % 7 === 0) { smoke(e.x + rnd(-60, 60), e.y - rnd(80, 110), rnd(0.5, 0.9)); if (Math.random() < 0.3) sparks(e.x + rnd(-60, 60), e.y - rnd(30, 90), 3); }
    if (e.st==='rush' && e.ct>=45 && e.ct<78 && e.x>minX-(G.mi===1?0:28)) for (const p of G.players) if (p.active && !p.dead && overlap(playerBox(p), { x0: e.x - 95, x1: e.x + 90, y0: e.y - 60, y1: e.y })) hitPlayer(p, 'ram'); // only the forward charge can hit a player
  },
  draw(e) {
    const key = e.dying ? (e.dying > 120 ? 'wreck' : 'hurt') : e.st === 'cannon' && e.ct >= 32 && e.ct < 40 ? 'fire' : e.hp < e.max * 0.4 ? 'hurt' : 'base';
    const railYard = G.mi===4;
    const frame = railYard ? 'engine'+({base:0,fire:1,hurt:2,wreck:3})[key] : key;
    spr(railYard?'encore':'draisine', frame, e.x, e.y + ((e.t >> 3) % 2 && !e.dying ? 1 : 0), false, { white: e.flash > 2 ? 0.35 : 0, dark: e.dying > 120 && key !== 'wreck' });
    if (!e.dying && e.st === 'cannon' && e.ct < 32 && e.ct%6<4) glint(e.x-80,e.y-95);
    if (!e.dying && e.st === 'rush' && e.ct < 45 && e.ct % 12 < 7) glint(e.x - 25, e.y - 116);
    if (!e.dying && e.st === 'mg' && e.ct <= 20 && (e.ct >> 2) % 2) glint(e.x - 98, e.y - 56);
  },
  shadow: e => [e.x, 100],
};

// The eye, steam vents and stomping feet telegraph separate beats.
// Keep the lower body in the player's lane even while the machine rears up.
TYPES.walker = {
  enemy:true, metal:true, boss:true, name:'LE LEVIATHAN',
  front:e=>e.x-103,
  box:e=>({x0:e.x-98,x1:e.x+99,y0:e.y-115,y1:e.y}),
  hurt:(e,n,dir,how,by)=>bossHurt(e,e.st==='rest'?2*n:n,by),
  shadow:e=>[e.x,110],
  update(e) {
    e.t++;
    if (e.flash>0)e.flash--;
    if(e.dying){
      if(e.dying%18===0 && e.dying<115)loose('wheel',e.x,e.y-72,rnd(-4,1),-5);
      return bossDeath(e,103);
    }
    const home=G.lockX+364;
    if(e.st==='enter'){
      e.x=Math.max(home,e.x-1.55);
      if(e.t%24===0){sfx.rumble();dust(e.x-83,GROUND,7);G.quake=4}
      if(e.x<=home){e.st='rest';e.ct=0;e.cd=40}
      return;
    }
    if(--e.cd<=0){
      const cycle=[['stomp','pulse','vent'],['pulse','stomp','vent','stomp'],['vent','pulse','stomp']][e.phase];
      e.st=cycle[(e.pattern||0)%cycle.length];e.pattern=(e.pattern||0)+1;
      e.ct=0;e.cd=196-14*e.phase;
      sfx.alarm();
      popup(e.x-68,90,({stomp:'SAUTE !',pulse:'A TERRE !',vent:'VAPEUR !'})[e.st],'#ffe58a');
    }
    e.ct++;
    const t=e.ct;
    if(e.st==='stomp'){
      if(t<44)e.y=GROUND-Math.round(17*Math.sin(t*Math.PI/88));
      else if(t<=50)e.y=GROUND-Math.round((50-t)*17/6);
      if(t===50){
        G.quake=8;dust(e.x-75,GROUND,10);sfx.rumble();
        bullet({mine:false,x:e.x-95,y:GROUND-7,vx:-2.35,vy:0,src:'stomp'});
      }
    }else if(e.st==='pulse'){
      if(t>=46 && t<98 && (t-46)%15===0 && fireAt(e.x-98,LANE,-2.7,0,'walker',highLane(e.x)))
        muzzle(e.x-98,LANE,'l',false,5);
    }else if(e.st==='vent'){
      if(t<44 && t%4===0)smoke(e.x-24,e.y-111,.54,true);
      if(t===46)lobShell(e,e.x-64,e.y-85);
    }
    const target=home-e.phase*26-Math.round(18*Math.sin(e.t/58));
    e.x+=Math.max(-.8,Math.min(.8,target-e.x));
    if(e.phase && e.t%7===0)smoke(e.x+55,e.y-85,.6);
    if(t===108){
      e.st='rest'; sfx.clank(); popup(e.x-50,e.y-116,'X2 !','#ffe27a');
      for(let i=0;i<5;i++)smoke(e.x-35+i*10,e.y-104,.65,true);
    }
  },
  draw(e) {
    const t=e.ct||0, f=e.dying>94?3:e.phase===2 || e.dying?2:(e.t>>4)%2;
    spr('city','leviathan'+f,e.x,e.dying?GROUND:e.y,false,{white:e.flash>2 ? .36 : 0,dark:e.dying>115});
    if(e.dying)return;
    if(e.st==='rest' && t%10<6)glint(e.x-85,e.y-72);
    if(e.st==='stomp' && t<50)glint(e.x-88,GROUND-10);
    if(e.st==='pulse' && t<46)glint(e.x-97,LANE);
    if(e.st==='vent' && t<46)glint(e.x-30,e.y-105);
  }
};

// ---------- hostages & pickups
export const ITEMSPR = { heavy: ['items', 0], bombs: ['items2', 2], shotgun: ['items2', 0], rocket: ['items2', 1], medal: ['items', 4], bread: ['items', 5], flag: ['items', 3] };
TYPES.hostage = {
  update(h) {
    h.t++;
    const gy = propTop(h.x, h.y - 4); if (h.y < gy) { h.vy = (h.vy || 0) + GRAV; h.y = Math.min(gy, h.y + h.vy); } else h.y = gy;
    if(h.y===gy)h.vy=0;
    if (h.st === 'tied') { for (const p of G.players) if (p.active && !p.dead && (!h.route || p.y < h.y + 15) && overlap(playerBox(p), { x0: h.x - 14, x1: h.x + 14, y0: h.y - 40, y1: h.y })) TYPES.hostage.free(h, p); }
    else if (h.st === 'freed') { if (h.t > 30) { h.st = 'salute'; h.t = 0; } }
    else if (h.st === 'salute') { if (h.t === 20) G.ents.push({ k: 'item', type: h.drop, x: h.x + 12, y: h.y - 30, vx: Math.max(-2.5, Math.min(3.6, ((h.rescuer?.x ?? h.x) - h.x) / 25 + (h.rescuer?.vx || 0))), vy: -3, t: 0 }); if (h.t > 50) { h.st = 'run'; h.t = 0; } }
    else if (h.st === 'run') { h.x -= 2.2; if (h.x < G.cam.x - 40) h.dead = true; }
  },
  free(h, by) { if (h.st !== 'tied') return; h.st = 'freed'; h.t = 0; h.rescuer = by; if (h.route) openRoute(h.x); G.stats.rescued++; if(by)by.rescues++; sfx.free(); addScore(by, 200, h.x, h.y - 50); popup(h.x, h.y - 62, 'MERCI!', '#9fd8ff'); },
  draw(h) {
    if(h.st==='run')return civilian(h.x,h.y,true,h.t*2.2);
    if(h.st==='salute')return civilian(h.x,h.y,false);
    const i = { tied: 0, freed: 1, salute: 2 }[h.st];
    spr('hostage',i,h.x,h.y);
  },
};
TYPES.item = {
  update(it) {
    it.t++; it.x += it.vx || 0; it.vy = (it.vy || 0) + GRAV; it.y += it.vy; const gy = propTop(it.x, it.y - 6); if (it.y > gy) { it.y = gy; it.vy = 0; it.vx = 0; }
    for (const p of G.players) if (p.active && !p.dead && !it.dead && overlap(playerBox(p), { x0: it.x - 12, x1: it.x + 12, y0: it.y - 24, y1: it.y })) TYPES.item.take(it, p);
    if (it.t > 900) it.dead = true;
  },
  take(it, p) {
    it.dead = true; sfx.pickup(); if (['heavy', 'shotgun', 'rocket', 'bombs'].includes(it.type)) voice(it.type);
    const WEAP = { heavy: 200, shotgun: 30, rocket: 15 };
    if (WEAP[it.type]) { p.weapon = it.type; p.ammo = WEAP[it.type]; G.banner = { text: { heavy: 'MITRAILLEUSE!', shotgun: 'FUSIL A POMPE!', rocket: 'BAZOOKA!' }[it.type], t: 0, small: true }; }
    if (it.type === 'bombs') { p.bombs += 10; popup(it.x, it.y - 30, 'MOLOTOV +10', '#9fe29a'); }
    if (it.type === 'medal') { addScore(p, 1000, it.x, it.y - 30); sfx.coin(); }
    if (it.type === 'bread') addScore(p, 500, it.x, it.y - 30);
  },
  draw(it) { const [sh, f] = ITEMSPR[it.type]; spr(sh, f, it.x, it.y, false, { dy: Math.round(Math.sin(it.t * 0.12) * 1.5) - 1 }); },
};

// The downhill sweeper backs up with a warning bell, charges, then stalls.
TYPES.mill={
  ...TYPES.walker,name:'LE MOULIN FOU',
  hurt:(e,n,dir,how,by)=>bossHurt(e,e.st==='stall'?2*n:n,by),
  update(e){
    e.t++;if(e.flash)e.flash--;
    if(e.dying)return bossDeath(e,97);
    const home=G.lockX+364;
    if(e.st==='enter'){
      e.x=Math.max(home,e.x-2);
      if(e.x===home){e.st='bell';e.ct=0}
      return;
    }
    const t=++e.ct;
    if(t===1||t===24){sfx.bell();if(t===1)popup(e.x-68,79,'JUMP THE BRUSH !')}
    if(t===52){e.st='rush';sfx.rumble()}
    if(t>=52 && t<81){
      e.x=Math.max(G.lockX+218,e.x-3.65);
      if(t%3===0)dust(e.x-91,GROUND,3);
      for(const p of G.players)if(!p.dead && !p.out && playerBox(p).x1>=e.x-107 && p.y>GROUND-17 && !(p.veh && p.veh.model==='tram'))hitPlayer(p,'brush');
    }
    if(t===81){
      e.st='stall';G.quake=6;sfx.crunch();popup(e.x-60,110,'X2 !');
      loose('district15',e.x,e.y-65,-1,-4);
    }
    if(t>=130){
      e.st='reverse';e.x=Math.min(home,e.x+2.3);
      if(e.hp<e.max*.5 && t===164)lobShell(e,e.x-60,e.y-88);
      if(t===206){e.st='bell';e.ct=0}
    }
  },
  draw(e){
    const i=e.dying>90?3:e.hp<e.max*.5?2:e.st==='rush'?1:0;
    spr('pageant','mill'+i,e.x,e.y,false,{white:e.flash>2?.4:0,dark:e.dying>126});
    if(e.st==='bell' && !e.dying && (e.t>>2)%2)glint(e.x-86,GROUND-13);
  }
};
export function drawMachinery(e){
  const x=e.x+(e.k==='tank'?100:0),t=e.dying||0, rail=e.k==='draisine';
  const y=e.y-(e.k==='mill'?86:rail?101:111);
  const c=G.ctx;
  if(t<68){
    const dx=e.k==='mill'?-75:rail?27:57;
    const dy=e.k==='mill'?18:rail?21:51;
    c.save();c.translate(Math.round(x+dx-G.cam.x),Math.round(e.y-dy-G.cam.y));
    c.rotate(e.t*(e.st==='rush'?.32:.09));
    spr('pageant','finale4',G.cam.x,G.cam.y+16,false,{sc:.69});c.restore();
    if(e.hp>e.max*.4)spr('pageant','finale6',x+24,y+49+Math.sin(e.t/4)*4,false,{sc:.66});
    else spr('pageant','finale7',x+24,y+44,false,{sc:.68});
  }
  const flight=Math.min(1,Math.max(0,(t-48)/76));
  const dx=flight*145, rise=4*flight*(1-flight)*(G.mi===6?115:86);
  const f=t>123?3:t>48?2:t||e.flash>1||e.st==='enter'?1:0;
  if(t<212)spr('pageant','finale'+f,x-18-dx,(y+11)*(1-flight)+GROUND*flight-rise+Math.sin(e.t/7)*2,true,{sc:.73});
}
