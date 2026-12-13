// The two Resistance fighters: movement, frame-by-frame animation, weapons, Molotovs, baguette, and riding the Traction.
import { G, GROUND, GRAV, W, rnd, overlap, surfaceAt, propTop, popup } from './world.js?v=17';
import { CROUCH_HEIGHT, stepPose, paintHero, offset, fullPose, shoulder } from './motion.js?v=17';
import { S, spr } from './assets.js?v=17';
import { dust, muzzle, shell, boom, smoke, sparks, wreckage } from './fx.js?v=17';
import { sfx, voice } from './audio.js?v=17';
import { IN } from './input.js?v=17';
import { TYPES } from './types.js?v=17';
import { bullet, isFoe, boxOf, hurt, blast } from './combat.js?v=17';
import { specs, rideFloor, drive, park, rideAim, drawRide, board, wreck } from './rides.js?v=17';
import { makeProp } from './props.js?v=17';

const BAKED = new Set(['shoot0', 'shoot1', 'up1', 'crouch1', 'jumpdown']); // frames with the muzzle flash painted in
// the weapon in hand: <hero>_<weapon> sheets hold every gun-holding pose; idle breaths use the base pose, and
// melee, throw, hurt, dead and win poses keep the Sten
const ALIAS = { idle1: 'base', idle2: 'base' };
export function sheetFor(pl, key) {
  if(pl.alt){
    const pose=key.startsWith('run') || key.startsWith('idle')?'base':key;
    const id=pl.alt+pl.weapon+pose;
    return ['stride',S.stride.f[id]?id:pl.alt+'smg'+pose];
  }
  if (pl.weapon !== 'smg') { const n = `${pl.ch}_${pl.weapon}`, sh = S[n]; const k = sh && (sh.f[key] ? key : ALIAS[key]); if (k && sh.f[k]) return [n, k]; }
  return [pl.ch, key];
}
export const WEAPONS = {
  smg: { name: 'STEN', cd: 9, hold: 12, speed: 7 },
  heavy: { name: 'MITRAILLEUSE', cd: 5, hold: 5, speed: 8, ammo: 200 },
  shotgun: { name: 'FUSIL', cd: 24, hold: 24, ammo: 30 },
  rocket: { name: 'BAZOOKA', cd: 34, hold: 34, ammo: 15 },
};
export function newPlayer(id, x) {
  return { id, kills:0, rescues:0, streak:0, ch: id ? 'josette' : 'lucien', active: true, out: false, x, y: -30, vx: 0, vy: 0, face: 1, ground: false, crouch: false, up: false,
    anim: 0, distance: 0, lowDistance: 0, moving: false, turn: 0, brake: 0, grace: 0, jumpBuffer: 0, shootT: 0, throwT: 0, meleeT: 0, fireCd: 0, autoT: 0, weapon: 'smg', ammo: 0, bombs: 10, dead: 0, inv: 120, lives: 3, score: 0, land: 0, veh: null, winT: 0 };
}
export function playerBox(pl) {
  if(pl.veh?.model){const d=specs[pl.veh.model];return {x0:pl.x-d.r,x1:pl.x+d.r,y0:pl.y-Math.max(40,d.seat+10),y1:pl.y}}
  if (pl.veh) return { x0: pl.x - 44, x1: pl.x + 44, y0: pl.y - 44, y1: pl.y };
  const h = pl.crouch && pl.ground && !pl.throwT && !pl.meleeT ? CROUCH_HEIGHT : 64; return { x0: pl.x - 9, x1: pl.x + 9, y0: pl.y - h, y1: pl.y };
}
export function hitPlayer(pl, src = '?') {
  if (pl.dead || pl.out || G.boss?.dying || G.state !== 'play') return;
  if (G.dbg && !(pl.inv > 0) && !(pl.veh && pl.veh.inv > 0)) { G.dbg.hits[src] = (G.dbg.hits[src] || 0) + 1; G.dbg.log.push([G.mi, Math.round(pl.x), src, pl.crouch ? 'c' : pl.ground ? 's' : 'a']); }
  if (pl.god) return;
  if (pl.veh) {
    const v=pl.veh;
    if (v.inv > 0) return;
    // One impact per charge, even if a vehicle stays against the bumper.
    const heavy=['ram','brush','stomp','shell'].includes(src);
    v.hp-=heavy ? Math.ceil(v.max/3) : 1;
    v.flash=6; v.inv=heavy ? 45 : 20;
    sfx.clank();
    if (v.hp<=0) wreckCar(pl);
    return;
  }
  if (pl.inv > 0) return;
  pl.vault=pl.dodge=0;pl.dead = 1; pl.jumpBuffer = pl.grace = pl.throwT = pl.meleeT = pl.shootT = pl.fireCd = pl.downShot = 0; pl.crouch = pl.moving = false; pl.vy = -4.5; pl.vx = -1.6 * pl.face; pl.ground = false; pl.weapon = 'smg'; sfx.hurt(pl.ch); G.hitstop = 6; G.quake = 8;
}
function wreckCar(pl) {
  const v = pl.veh; pl.veh = null; v.dead = true;
  wreckage(pl.x, pl.y, true); boom(pl.x, pl.y - 10, 1.8); blast(pl.x, pl.y - 20, 60, 10, { by: pl });
  if(v.model)wreck(v);else G.props.push(makeProp('wreck', pl.x));
  pl.vy = -6.5; pl.vault=pl.dodge=0;pl.ground = false; pl.inv = 100; popup(pl.x, pl.y - 70, 'EJECT!', '#ffcf5c');
}
const tip = (pl, key, which = 't') => { const legs = stepPose(pl), full = fullPose(pl, legs);
  if (full) {
    const f = S.stride.f[full]||S.cast.f[full];
    return { x: pl.x + (f.tx - f.ax) * pl.face, y: pl.y + f.ty - f.ay };
  }
  const [n, k] = sheetFor(pl, key), f = S[n].f[k]; return { x: pl.x + shoulder(pl, legs) * pl.face + ((which === 'u' ? f.ux : which === 'b' ? f.bx : f.tx) - f.ax + 1) * pl.face, y: pl.y + offset(pl, legs, f) - (f.ay - (which === 'u' ? f.uy : which === 'b' ? f.by : f.ty)) }; };

// pick the authored frame for the current state
export function pose(pl) {
  if (pl.dead) return pl.ground ? (pl.dead > 30 ? 'dead0' : 'hurt1') : (pl.vy < -1 ? 'hurt0' : 'hurt1');
  if (G.state === 'win' || G.state === 'tally' || G.state === 'clear') return (pl.winT >> 4) % 2 ? 'win1' : 'win0';
  if (pl.meleeT > 0) return pl.meleeT > 11 ? 'melee0' : pl.meleeT > 5 ? 'melee1' : 'melee2';
  if (pl.throwT > 0) return pl.throwT > 10 ? 'throw0' : pl.throwT > 5 ? 'throw1' : 'throw2';
  // Aiming and firing change the torso without cancelling the airborne arc or the stride.
  if (!pl.ground && pl.downShot > 0) return 'jumpdown';
  // Josette's second low cel points 13 px lower. Keep the sight line
  // steady for her and Camille and use the animated flash from fire().
  if (pl.crouch) return pl.shootT > 5 && pl.ch==='lucien' ? 'crouch1' : 'crouch0';
  if (pl.up) return pl.shootT > 5 ? 'up1' : 'up0';
  if (pl.moving || !pl.ground || pl.turn || pl.land || pl.brake) return pl.ch === 'lucien' ? 'run2' : 'run6';
  if (pl.shootT > 0) return pl.shootT > 7 ? 'shoot0' : pl.shootT > 4 ? 'shoot1' : 'shoot2';
  return ['base', 'idle1', 'base', 'idle2'][Math.floor(pl.anim / 14) % 4];
}

export function updatePlayer(pl) {
  if (!pl.active || pl.out) return;
  const k = IN[pl.id].k, hit = IN[pl.id].hit;
  if (pl.inv > 0) pl.inv--;
  if (G.state !== 'play') {
    // A train can leave or a platform collapse during the celebration.
    pl.winT++; pl.vx=0; pl.moving=false;
    if(!pl.veh){
      if(G.state==='win' && pl.finishX!=null){
        const dx=pl.finishX-pl.x;
        pl.vx=Math.sign(dx)*Math.min(2.35,Math.abs(dx));
        pl.x+=pl.vx;pl.face=dx?Math.sign(dx):1;
        pl.moving=!!dx;
        pl.distance+=Math.abs(pl.vx);
        pl.anim++;
      }
      pl.vy+=GRAV;
      const floor=surfaceAt(pl.x,pl.y,pl.y+pl.vy);
      pl.y+=pl.vy;
      pl.ground=pl.vy>=0 && pl.y>=floor;
      if(pl.ground){pl.y=floor;pl.vy=0}
    }
    return;
  }
  if (pl.dead) {
    pl.dead++; pl.vy += GRAV; pl.x += pl.vx; pl.y += pl.vy;
    const gy = propTop(pl.x, pl.y - 10);
    if (pl.y >= gy) { pl.y = gy; pl.vy = 0; pl.vx *= 0.8; if (!pl.ground) { dust(pl.x, pl.y, 6); sfx.land(); } pl.ground = true; }
    if (pl.dead > 85) {
      pl.lives--;
      if (pl.lives < 0) { pl.out = true; return; }
      Object.assign(pl, { dead: 0, x: G.cam.x + 70 + pl.id * 30, y: -30, vy: 0, vx: 0, ground: false, inv: 150, bombs: Math.max(pl.bombs, 5), spawnFall: true });
      for (const e of G.ents) if (isFoe(e) && Math.abs(e.x - pl.x) < 120 && !TYPES[e.k].boss && !e.perch && e.k !== 'mg' && !TYPES[e.k].vehicle) e.x += 90; // room to land; snipers keep their perch
    }
    return;
  }
  if (pl.veh) return updateCar(pl, k, hit);
  if (pl.exitT) pl.exitT--;
  if (!k.down) pl.exitHeld=false;
  if(pl.vault)pl.vault--; if(pl.dodge)pl.dodge--;
  if(k.fire||k.up||k.down||hit.bomb)pl.vault=pl.dodge=0;
  const previousX = pl.x, facing = pl.face, moving = pl.moving;
  pl.crouch = k.down && pl.ground; pl.up = k.up && !k.down;
  if (pl.ground && pl.y < GROUND && (hit.exit || (hit.jump && k.down))) {
    // Move below just this tread. Keep lower platforms eligible for landing.
    pl.y += 2; pl.vy = 2.5;
    pl.ground = pl.crouch = false;
    pl.jumpBuffer = pl.grace = pl.vault = pl.land = pl.brake = pl.turn = 0;
  } else if (hit.jump) pl.jumpBuffer = 5;
  if (pl.turn) pl.turn--;
  if (pl.brake) pl.brake--;
  const speed = (pl.crouch ? 0.8 : pl.alt==='camille'?2.05:1.7)*(pl.wading?.76:1);
  pl.vx = (k.right ? speed : 0) - (k.left ? speed : 0);
  if (pl.vx) pl.face = Math.sign(pl.vx);
  if (pl.meleeT > 0 || pl.throwT > 0) pl.vx *= 0.3;
  if (pl.jumpBuffer && (pl.ground || pl.grace)) {
    pl.jumpBuffer = pl.grace = pl.land = pl.turn = pl.brake = 0; pl.crouch = false; pl.vy = pl.alt==='marcel'?-7.45:-6.6; pl.ground = false;
    sfx.jump(); dust(pl.x, pl.y, 3);
  }
  pl.vy += GRAV; if (!k.jump && pl.vy < -2.5) pl.vy += 0.25;
  const prevY = pl.y; pl.x += pl.vx; pl.y += pl.vy;
  clampX(pl);
  const was = pl.ground; pl.ground = false;
  if (pl.vy >= 0) { const sy = pl.spawnFall ? GROUND : surfaceAt(pl.x, prevY, pl.y); if (pl.y >= sy) { pl.y = sy; pl.vy = 0; pl.ground = true; pl.spawnFall = false; pl.downShot = 0; pl.crouch = !!k.down; } } // a respawn drops to the street, never onto a sniper's perch
  if (pl.ground && pl.y < GROUND && propTop(pl.x, pl.y - 2) > pl.y + 2) pl.ground = false;
  if(!pl.ground && pl.vx && pl.vy>=0 && pl.vy<2.5 && !k.fire && !k.down && !k.up && !pl.throwT && !pl.meleeT){
    // Catch a missed ledge only while pressing into its edge.
    const top=propTop(pl.x+pl.face*6,pl.y-8);
    if(top<GROUND && top<pl.y && pl.y-top<8){pl.x+=pl.face*6;clampX(pl);if(propTop(pl.x,top)===top){pl.y=top;pl.vy=0;pl.ground=true;pl.vault=6}}
  }
  if (pl.ground && !was) { pl.land = 5; dust(pl.x, pl.y, 4); sfx.land(); }
  if (pl.land > 0) pl.land--;
  if (pl.jumpBuffer) pl.jumpBuffer--;
  if (pl.ground) pl.grace = 0;
  else if (was) pl.grace = 3;
  else if (pl.grace) pl.grace--;
  if (!pl.ground) pl.crouch = false;
  const travel = Math.min(speed, Math.abs(pl.x - previousX));
  pl.moving = pl.ground && !!pl.vx && travel > 0.01;
  if (pl.moving) {
    pl.brake = 0;
    if (pl.crouch) pl.lowDistance += travel;
    else {
      if (!moving || facing !== pl.face) { pl.distance = 0; pl.turn = facing !== pl.face ? 8 : 0; }
      const step = Math.floor(pl.distance / 27.2);
      pl.distance += travel;
      if (Math.floor(pl.distance / 27.2) !== step) sfx.step(G.mission?.sound ?? G.mi, pl.y < GROUND);
    }
  } else if (moving && pl.ground && !pl.crouch) {
    pl.turn = 0; pl.brake = 8; dust(pl.x, pl.y, 3);
  }
  if (pl.downShot > 0) pl.downShot--;
  // get in the car
  for (const e of G.ents) if (!pl.spawnFall && !pl.exitT && !pl.exitHeld && e.k === 'traction' && !e.rider && !e.dead && overlap(playerBox(pl), { x0: e.x - 30, x1: e.x + 30, y0: e.y - 40, y1: e.y }) && (pl.vy > 0 || k.down)) {
    pl.veh = e; e.rider = pl; e.passenger = G.stats.rescued > 0; pl.x = e.x; pl.y = e.y; pl.face = 1; board(e,pl); sfx.engine(); voice('car'); if(!e.model)popup(pl.x, pl.y - 70, 'EN VOITURE!', '#9fd8ff'); return;
  }
  // fire / melee
  if (pl.fireCd > 0) pl.fireCd--;
  pl.autoT = k.fire ? pl.autoT + 1 : 0;
  const Wp = WEAPONS[pl.weapon];
  if ((hit.fire || (k.fire && pl.fireCd <= 0 && pl.autoT > 1)) && pl.fireCd <= 0 && pl.meleeT <= 0 && pl.throwT <= 0) {
    const near = !pl.up && G.ents.find(e => isFoe(e) && !TYPES[e.k].boss && !TYPES[e.k].vehicle && Math.abs(e.x - (pl.x + pl.face * 18)) < (e.k === 'mg' ? 34 : 24) && Math.abs(e.y - pl.y) < 30);
    if (near) { pl.meleeT = 16; pl.fireCd = 18; pl.meleeHit = near; sfx.swing(); }
    else { fire(pl); pl.fireCd = hit.fire ? Wp.cd : Wp.hold; }
  }
  if (pl.meleeT > 0) {
    if (pl.meleeT === 10 && pl.meleeHit && !pl.meleeHit.dying && !pl.meleeHit.dead && Math.abs(pl.meleeHit.x-pl.x)<61 && Math.abs(pl.meleeHit.y-pl.y)<40) { pl.x+=3*pl.face; clampX(pl); hurt(pl.meleeHit, 5, pl.face, 'melee', pl); sfx.thwack(); G.hitstop = 5; G.quake=4; sparks(pl.meleeHit.x, pl.y - 30, 6, '#fff3c0'); }
    pl.meleeT--;
  }
  if (pl.shootT > 0) pl.shootT--;
  if (hit.bomb && pl.bombs > 0 && pl.throwT <= 0 && G.ents.filter(e => e.k === 'molotov' && e.by === pl).length < 2) { pl.throwT = 15; }
  if (pl.throwT === 10) { pl.bombs--; sfx.throw(); G.ents.push({ k: 'molotov', by: pl, x: pl.x + pl.face * 10, y: pl.y - 50, vx: 3.1 * pl.face + pl.vx * 0.4, vy: -3.4, t: 0 }); }
  if (pl.throwT > 0) pl.throwT--;
  pl.anim++;
}
function clampX(pl) {
  const minX = G.cam.x + 10, maxX = (G.lockX != null ? G.lockX + W - 14 : G.cam.x + W - 14);
  pl.x = Math.max(minX, Math.min(maxX, pl.x));
  for (const e of G.ents) if (e.k === 'mg' && !e.dying && pl.x > e.x - 40 && pl.x < e.x + 20) pl.x = e.x - 40;
  for (const e of G.ents) if (e.k === 'truck' && !e.dying && pl.ground && pl.x > e.x - 84 && pl.x < e.x + 80) pl.x = e.x - 84;
  if (G.boss && !G.boss.dying) { const fx = TYPES[G.boss.k].front(G.boss); if (pl.x > fx) pl.x = fx; }
}
function fire(pl) {
  const wp = pl.weapon; pl.shootT = 10;
  const down = !pl.ground && IN[pl.id].k.down;
  if (down) pl.downShot = 8;
  const key = pose(pl);
  let dir = pl.up ? 'up' : down ? 'down' : (pl.face > 0 ? 'r' : 'l');
  const t = tip(pl, key, dir === 'up' ? 'u' : dir === 'down' ? 'b' : 't');
  const dx = dir === 'up' || dir === 'down' ? 0 : pl.face, dy = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
  if (wp === 'shotgun') {
    for (let i = 0; i < 7; i++) { const a = (i - 3) * 0.08 + rnd(-0.03, 0.03); const c = Math.cos(a), s = Math.sin(a); bullet({ mine: true, by: pl, x: t.x, y: t.y, vx: (dx * c - dy * s) * 7.5, vy: (dx * s + dy * c) * 7.5, dmg: 2, life: 13, pellet: true }); }
    muzzle(t.x, t.y, dir, true, 7); sfx.shotgun(); G.quake = Math.max(G.quake, 3);
  } else if (wp === 'rocket') {
    G.ents.push({ k: 'rocket', by: pl, x: t.x, y: t.y, vx: dx * 2 || 0, vy: dy * 6, t: 0 }); muzzle(t.x, t.y, dir, true, 6); sfx.rocket();
    if (dy) { G.ents[G.ents.length - 1].vx = 0; }
  } else {
    const heavy = wp === 'heavy', sp = WEAPONS[wp].speed, spr0 = heavy ? rnd(-0.07, 0.07) : 0;
    bullet({ mine: true, by: pl, x: t.x, y: t.y, vx: dx * sp + (dy ? spr0 * sp : 0), vy: dy * sp + (dx ? spr0 * sp : 0), dmg: 1, heavy });
    if (!BAKED.has(key) || heavy) muzzle(t.x, t.y, dir, heavy, heavy ? 4 : 6);
    heavy ? sfx.heavy() : sfx.shot();
    shell(pl.x, t.y + 4, pl.face);
  }
  if (WEAPONS[wp].ammo) { pl.ammo--; if (pl.ammo <= 0) { pl.weapon = 'smg'; popup(pl.x, pl.y - 70, 'STEN', '#ffffff'); } }
}

// ---------- the Traction: a commandeered car with mattresses on the roof
TYPES.traction = {
  update(e) {
    if(e.rider)return;
    if(e.model)park(e);
    e.t = (e.t || 0) + 1;
    const floor=rideFloor(e.model);
    e.vy = (e.vy || 0) + GRAV;
    e.y = Math.min(floor, e.y + e.vy);
    if(e.y===floor)e.vy=0;
  },
  draw(e) {
    if(e.model)return drawRide(e,sheetFor);
    const pl = e.rider, moving = pl && pl.vx, flip = (pl?.face??e.facing)<0;
    const key = e.hp <= 5 ? 'hurt' : 'base';
    const bob = Math.round((e.spring || 0) + (moving ? Math.sin((e.angle || 0) * 1.5) : 0));
    spr('traction_empty', key, e.x, e.y + bob, flip, { white: e.flash > 0 && e.flash % 2 === 0 });
    // Suspension rocks the body above the two independently rotating tyres.
    const c = G.ctx;
    for (const axle of [-39, 36]) {
      c.save(); c.translate(Math.round(e.x - G.cam.x + (flip ? -axle : axle)), Math.round(e.y - G.cam.y) - 10);
      c.rotate(e.angle || 0);
      spr('motion','wheel',G.cam.x,G.cam.y + 11,false,{sc:.92});
      c.restore();
    }
    if (pl) { // whoever is driving sits in the window, gun out over the bonnet
      const ctx = G.ctx, d = flip ? -1 : 1, sx = Math.round(e.x - G.cam.x), sy = Math.round(e.y - G.cam.y) + bob;
      ctx.save(); ctx.beginPath(); const wx0 = d > 0 ? sx - 30 : sx + 30 - 50; ctx.rect(wx0, sy - 46, 50, 15); ctx.clip();
      if (e.passenger) spr('hostage', 2, e.x - d * 20, e.y - 10 + bob, flip, {sc:.62});
      spr(...sheetFor(pl, pl.shootT > 4 ? 'shoot1' : 'base'), e.x + d * 1, e.y + 4 + bob, flip, { sc: 0.75 });
      ctx.restore();
      ctx.fillStyle = '#1a1020'; ctx.fillRect(d > 0 ? sx + 8 : sx - 28, sy - 35, 20, 3); ctx.fillStyle = '#4a4650'; ctx.fillRect(d > 0 ? sx + 9 : sx - 27, sy - 34, 18, 1);
    }
    if (!pl && (G.frame >> 4) % 2) { G.ctx.fillStyle = '#ffe27a'; const x = Math.round(e.x - G.cam.x), y = Math.round(e.y - G.cam.y - 70); G.ctx.fillRect(x - 1, y, 3, 8); G.ctx.fillRect(x - 4, y + 5, 9, 2); G.ctx.fillRect(x - 3, y + 7, 7, 1); G.ctx.fillRect(x - 2, y + 8, 5, 1); }
  },
};
function updateCar(pl, k, hit) {
  const v = pl.veh; if (v.bounce) v.bounce--; if (v.flash > 0) v.flash--; if (v.inv > 0) v.inv--;
  const d=specs[v.model],r=d?.r||46;
  if (hit.exit || (hit.jump && k.down) || (hit.down && k.jump)) {
    v.rider=null; v.stopped=true; v.speed=0; v.open=false;
    pl.veh=null; pl.vy=-6; pl.vx=0; pl.ground=false;
    pl.inv=Math.max(pl.inv,40); pl.exitT=46; pl.exitHeld=!!k.down;
    pl.jumpBuffer=pl.grace=pl.downShot=pl.shootT=0;
    pl.crouch=pl.up=false;
    sfx.jump();
    return;
  }
  if (!d && pl.vx && !(k.right || k.left)) { v.bounce = 7; dust(v.x, v.y, 5); }
  if(d)drive(pl,k,hit);else {pl.vx = (k.right ? 2.3 : 0) - (k.left ? 2.3 : 0); if (pl.vx) pl.face = Math.sign(pl.vx);}
  if (!d && hit.jump && pl.ground) { pl.vy = -4.6; pl.ground = false; sfx.jump(); }
  pl.vy += GRAV; const prevY = pl.y; pl.x += pl.vx; pl.y += pl.vy;
  v.facing=pl.face;
  v.springV = ((v.springV || 0) - .22 * (v.spring || 0) + (v.bounce === 6 ? 1.9 : 0)) * .78;
  v.spring = (v.spring || 0) + v.springV;
  const minX = G.cam.x + r, maxX = G.cam.x + W - r; pl.x = Math.max(minX, Math.min(maxX, pl.x));
  if (G.boss && !G.boss.dying) { const fx = TYPES[G.boss.k].front(G.boss) - r + 4; if (pl.x > fx) pl.x = fx; }
  for (const e of G.ents) if ((e.k === 'mg' || e.k === 'truck') && pl.y>158 && !e.dying && pl.x > e.x - (e.k === 'truck' ? 124 : 70) && pl.x < e.x + 20) pl.x = e.x - (e.k === 'truck' ? 124 : 70);
  const floor=rideFloor(v.model);
  pl.ground=false;
  if(pl.vy>=0 && pl.y>=floor){
    if(prevY<floor-4){
      v.bounce=7;
      if(v.model!=='launch'){dust(pl.x-30,floor,5);dust(pl.x+30,floor,5)}
      sfx.land();
    }
    pl.y=floor;pl.vy=0;pl.ground=true;
  }
  v.angle = (v.angle || 0) + (pl.x - v.x) / 11;
  v.x = pl.x; v.y = pl.y;
  if (pl.vx && G.frame % 14 === 0) { sfx.engine(); smoke(pl.x - pl.face * 46, pl.y - 10, 0.4, true); }
  if (v.hp <= 5 && G.frame % (v.hp <= 2 ? 5 : 16) === 0) smoke(pl.x + pl.face * 30, pl.y - 34, 0.6);
  // run them over
  const front = { x0: pl.x - 40, x1: pl.x + 44, y0: pl.y - 40, y1: pl.y };
  for (const e of G.ents) if (isFoe(e) && !TYPES[e.k].vehicle && !TYPES[e.k].boss && e.k !== 'mg' && overlap(front, boxOf(e))) { hurt(e, 6, pl.face, 'melee', pl); sfx.crunch(); }
  if (pl.fireCd > 0) pl.fireCd--;
  pl.up = !!k.up;
  if ((hit.fire || k.fire) && pl.fireCd <= 0) {
    pl.fireCd = 6; pl.shootT = 8;
    const shot=rideAim(pl,k);
    muzzle(shot.x,shot.y,Math.atan2(shot.vy,shot.vx),true,4);
    bullet({mine:true,by:pl,...shot,dmg:2,mounted:true,heavy:true});
    sfx.heavy(); shell(shot.x-pl.face*15,shot.y,pl.face);
  }
  if (pl.shootT > 0) pl.shootT--;
  if (hit.bomb && pl.bombs > 0) { pl.bombs--; sfx.throw(); G.ents.push({ k: 'molotov', by: pl, x: pl.x + pl.face * 10, y: pl.y - 50, vx: 3.4 * pl.face + pl.vx * 0.5, vy: -3.6, t: 0 }); }
}

export function drawPlayer(pl) {
  if (!pl.active || pl.out || pl.veh) return;

  if(!pl.dead && (G.state==='win' || G.state==='clear') && (!pl.ground || pl.moving)){
    const legs=pl.ground?'run'+Math.floor(pl.distance/3.4)%16:'air'+Math.min(8,Math.max(0,Math.floor((pl.vy+6.75)/1.5)));
    const [sheet,key]=sheetFor(pl,'base');
    return paintHero(pl,sheet,key,legs);
  }
  const [n, k] = sheetFor(pl, pose(pl));
  paintHero(pl, n, k, stepPose(pl));
}
