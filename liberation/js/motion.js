// The upper and lower sheets meet at the belt. Frame offsets affect paint only.
import { S, spr } from './assets.js?v=17';
import { G } from './world.js?v=17';

export function body(sheet, key, legs, x, y, flip, hip, cut, opt = {}) {
  const dy = S.motion.f[legs].dy;
  spr('motion', legs, x + (flip ? -hip : hip), y, flip, opt);
  spr(sheet, key, x, y + dy + (opt.lift || 0), flip, { ...opt, crop: cut });
}

export function stepPose(p) {
  if (p.dead || p.veh || G.state !== 'play' || p.meleeT || p.throwT || p.downShot > 0) return null;
  if (!p.ground) return 'air' + Math.max(0, Math.min(8, Math.floor((p.vy + 6.75) / 1.5)));
  if (p.crouch) return 'low' + (Math.floor((p.lowDistance + 1e-6) / 4) % 8);
  if (p.land > 2) return 'land';
  if (p.land || p.turn) return 'plant';
  if (p.brake) return 'brake';
  if (p.moving) return 'run' + (Math.floor((p.distance + 1e-6) / 3.4) % 16);
  return null;
}

// Register each low torso by the beret. Individual crouch cels have
// different foot pivots, even on consecutive frames of the same hero.
export const CROUCH_HEIGHT=52;
export function offset(p, legs, frame) {
  return legs ? S.motion.f[p.ch + legs].dy + (p.crouch ? frame.ay-CROUCH_HEIGHT : 0) : 0;
}

// One lookup controls both the rendered cel and its projected action point.
export function fullPose(p, legs) {
  if (!legs || p.up || p.crouch || p.land || p.vault || p.dodge) return null;
  const step=Math.floor((p.distance+1e-6)/3.4)%16;
  if (!p.ground) {
    const frame=Number(legs.slice(3));
    if(p.alt)return p.weapon==='smg'?p.ch+'extra'+(16+Math.min(7,frame)):null;
    return p.ch+'air'+(['smg','heavy','shotgun','rocket'].indexOf(p.weapon)*9+frame);
  }
  if (p.alt) return p.moving && p.weapon==='smg'?p.ch+'extra'+step:null;
  if (p.weapon!=='smg')return p.moving?p.ch+p.weapon+(step+(p.shootT||p.autoT>1?16:0)):null;
  if (!p.shootT && (p.turn || p.brake))
    return p.ch + 'pivot' + (p.turn ? 8 - p.turn : 16 - p.brake);
  if (p.moving) return p.ch + (p.shootT || p.autoT>1 ? 'fire' : 'run') + (Math.floor((p.distance + 1e-6) / 3.4) % 16);
  return null;
}

// The alternate loadouts share the foot contacts, with independent shoulder travel.
export function shoulder(p, legs) {
  if (!legs || p.crouch || p.up) return 0;
  const swing = p.moving ? Math.round(2 * Math.cos(p.distance * Math.PI / 27.2)) : 0;
  return swing - (p.shootT >= 8 ? 2 : p.shootT >= 6 ? 1 : 0);
}
export function paintHero(p, sheet, key, legs) {
  const flip = p.face < 0;
  const opts = { white: p.inv > 0 ? 0.23 + Math.sin(p.inv * 0.24) * 0.15 : 0 };
  if((p.vault || p.dodge) && !p.dead && G.state==='play'){
    const k=p.alt?p.alt+'smgland':'land';
    return spr(p.alt?'stride':p.ch,k,p.x,p.y,flip,opts);
  }
  if (legs) {
    // The loose end of each armband follows the stride a little late.
    if (!p.crouch && !p.up && (p.moving || !p.ground)) {
      const c = G.ctx;
      const phase = (p.anim + p.id * 7) * .32;
      c.save();
      c.translate(Math.round(p.x - G.cam.x) + (flip ? 10 : -10), Math.round(p.y - G.cam.y) - 41 + offset(p, legs));
      if (flip) c.scale(-1, 1);
      c.rotate(.15 * Math.sin(phase) + p.vy * .026);
      spr('motion', p.ch === 'lucien' ? 'blue' : 'red', G.cam.x, G.cam.y, false, opts);
      c.restore();
    }
    const full = fullPose(p, legs);
    if (full) return spr(S.stride.f[full]?'stride':'cast',full,p.x-(p.shootT>=8?p.face:0),p.y,flip,opts);
    if(p.crouch){
      const f=S[sheet].f[key], lift=f.ay-CROUCH_HEIGHT;
      return body(sheet,key,p.ch+legs,p.x,p.y,flip,-2,lift+13,{...opts,lift});
    }
    if(p.alt){
      if(p.land)return spr(sheet,key,p.x,p.y,flip,opts);
      const foot=p.ch+'extra'+(p.ground?Math.floor(p.distance/3.4)%16:16+Math.min(7,Number(legs.slice(3))));
      const f=S.stride.f[foot], dy=offset(p,legs);
      spr('stride',foot,p.x,p.y,flip,{...opts,trim:f.h-26});
      return spr(sheet,key,p.x+shoulder(p,legs)*p.face,p.y+dy,flip,{...opts,crop:25+dy});
    }
    const up = key.startsWith('up');
    const hip = up ? -4 : -3;
    const shift = shoulder(p, legs);
    body(sheet, key, p.ch + legs, p.x + shift * p.face, p.y, flip, hip - shift, 26, opts);
  } else {
    const breath = !p.dead && !p.shootT && !p.throwT && !p.meleeT && G.state === 'play' && p.ground;
    const idle = (p.anim + p.id * 73) % (p.ch === 'lucien' ? 243 : 287);
    if(p.alt)return spr(sheet,key,p.x,p.y,flip,opts);
    if (breath && !p.up && !p.crouch && !p.moving && p.weapon === 'smg' && idle>=142 && idle<206) {
      spr('encore', p.ch+'idle'+Math.floor((idle-142)/8), p.x, p.y, flip, opts);
    } else if (breath && p.weapon !== 'smg') {
      // Keep the boots fixed while the shoulders rise on the inhale.
      const inhale = (p.anim + 17 * p.id) % 72 < 30;
      spr(sheet, key, p.x, p.y, flip, { ...opts, trim: S[sheet].f[key].h - 25 });
      spr(sheet, key, p.x, p.y - (inhale ? 1 : 0), flip, { ...opts, crop: inhale ? 24 : 25 });
    } else spr(sheet, key, p.x, p.y, flip, opts);
  }
}

// Full figures stay on one baseline. Advance by distance, including the
// last short step before a stop, so a stationary crowd never runs in place.
const strides = {
  march:[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15],
  flee:[0,1,7,2,3,4,6,5,8,9,10,11,12,13,15,14],
  civilian:[0,1,2,5,7,8,10,9,12,13,14,15,4,6,11,3]
};
export function march(e, panic, white) {
  const left=(panic?e.pdir:e.runFace||e.face)<0;
  const action=panic?'flee':'march';
  const phase=Math.floor((e.stride||0)/(panic?3.7:4.2))%16;
  spr('pedestrians',action+strides[action][phase],e.x,e.y,left,{white});
}
export function civilian(x,y,left,distance){
  if(distance==null){
    const wave=Math.floor((G.frame+Math.abs(Math.round(x))) / 7)%14;
    spr('pedestrians','salute'+Math.min(wave,14-wave),x,y,left);
  }else{
    const phase=Math.floor(distance/4)%16;
    spr('pedestrians','civilian'+strides.civilian[phase],x,y,left);
  }
}

// Rotate the throwing sleeve around the shoulder. The prop leaves the hand at tick 22.
export function windup(e, white) {
  const ctx = G.ctx, sh = S.enemy_b, f = sh.f[0], t = e.t;
  const turn = t < 12 ? .52 * (1 - t / 12) : t < 18 ? -.24 * (t - 12) / 6 :
    t < 25 ? -.24 + (t - 18) * .46 : 2.98 - (t - 25) * .035;
  const lean = Math.round(t < 17 ? -2 * t / 17 : t < 24 ? -2 + (t - 17) * .7 : 3 * (41 - t) / 17);
  ctx.save(); ctx.translate(Math.round(e.x - G.cam.x), Math.round(e.y - G.cam.y));
  ctx.scale(e.face, 1);
  ctx.translate(-8, 0);
  const blit = (x,y,w,h,a,b) => {
    ctx.drawImage(sh.img, f.x+x,f.y+y,w,h,a,b,w,h);
    if (white) { ctx.globalAlpha = .6; ctx.drawImage(sh.white,f.x+x,f.y+y,w,h,a,b,w,h); ctx.globalAlpha = 1; }
  };
  blit(0,34,f.w,30,-26,-30);
  ctx.translate(lean,0);
  blit(20,0,f.w-20,34,-6,-64);
  ctx.translate(-5,-37); ctx.rotate(turn);
  blit(0,t < 22 ? 0 : 14,20,t < 22 ? 34 : 20,-21,t < 22 ? -27 : -13);
  ctx.restore();
}
