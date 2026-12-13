import { G, GROUND, popup, clamp } from './world.js?v=17';
import { S, spr } from './assets.js?v=17';
import { fleet } from './tour.js?v=17';
import { loose, sparks, debris } from './fx.js?v=17';
import { sfx } from './audio.js?v=17';

// Acceleration, coasting and suspension vary independently of the hero.
// The launch rides the river below the footpath. Its physics, boarding
// box, driver and rendered hull all use the same waterline.
export const rideFloor=model=>model==='launch'?GROUND+20:GROUND;
export const specs={
  moto:  {speed:3.35,acc:.28,drag:.22,jump:5.4,hp:7,seat:19,r:38,part:'wheel'},
  blind: {speed:1.95,acc:.09,drag:.13,jump:3.2,hp:18,seat:53,r:59,part:'district15'},
  tram:  {speed:3.1,acc:.04,drag:.035,jump:0,hp:14,seat:25,r:69,part:'finale7'},
  launch:{speed:2.85,acc:.12,drag:.05,jump:3.7,hp:9,seat:26,r:52,part:'finale11'},
  wing:  {speed:3,acc:.16,drag:.09,jump:0,hp:8,seat:35,r:49,part:'finale12'}
};
export function board(v,p){
  if(v.boardHint)v.boardHint.t=50;
  const first=!(G.album.vehicles & (1<<fleet.indexOf(v.model||'traction')));
  G.album.vehicles|=1<<fleet.indexOf(v.model||'traction');
  v.speed=v.speed||0;v.landing=8;
  p.vx=v.speed;p.vy=0;p.ground=v.y>=rideFloor(v.model);p.up=p.crouch=false;p.moving=false;
  p.meleeT=p.throwT=p.vault=p.dodge=0;
  if(first)G.save?.();
  if(v.model)popup(v.x,v.y-93,v.model==='wing'?'HOLD JUMP TO FLY':v.model==='tram'?'LEFT TO BRAKE':'UP + FIRE TO AIM','#fff1af');
}
export function park(v){
  if(v.model==='tram' && !v.started && v.x-G.cam.x<315){
    v.started=true;v.speed=.5;sfx.bell();popup(v.x,112,'LE TRAM !');
  }
  if(v.model==='tram' && v.started && !v.stopped){
    v.speed=Math.min(1.3,v.speed+.016);v.x+=v.speed;
    if(v.x>G.cam.x+380){v.speed=0;v.stopped=true}
  }
}
export function drive(p,k,hit){
  const v=p.veh,d=specs[v.model],dir=Number(!!k.right)-Number(!!k.left);
  if(v.landing)v.landing--;
  let goal=dir*d.speed,rate=dir?d.acc:d.drag;
  if(v.model==='tram'){
    goal=k.left?0:k.right?d.speed:1.35;
    rate=k.left?.16:d.acc;
    if(k.left && v.speed>.8 && !(G.frame%5))sparks(p.x+50,GROUND,3,'#ffd371');
  }
  v.speed+=clamp(goal-v.speed,-rate,rate);p.vx=v.speed;
  if(Math.abs(p.vx)>.05)p.face=Math.sign(p.vx);
  if(v.model==='wing'){
    const lift=k.jump || (k.up && !k.fire);
    p.vy=clamp(p.vy+(lift?-.24:k.down?.32:.1),-2.55,3.5);
    if(p.y<=83 && p.vy<0)p.vy=0;
    p.vy-=.3; // Gravity is integrated once by the common vehicle step.
    v.open=lift || p.y<GROUND-4;
  }else if(hit.jump && p.ground && d.jump){p.vy=-d.jump;p.ground=false;sfx.jump()}
  if(v.model==='launch' && p.ground && Math.abs(p.vx)>1 && !(G.frame%4))
    debris(p.x-p.face*51,p.y,3,['#8dcce9','#fff']);
}
export function wreck(v){
  const d=specs[v.model];
  loose(d.part,v.x,v.y-35,1.7,-5);
  G.stage.hulks.push({key:v.model+'3',x:v.x,y:v.y,vy:0,flip:v.rider.face<0});
}
const seats={moto:-8,blind:19,tram:47,launch:0,wing:-4};
export function rideAim(p,k) {
  const model=p.veh.model, d=specs[model];
  const horizontal=Number(!!k.right)-Number(!!k.left);
  const dy=k.up ? -1 : model==='wing' && k.down ? 1 : 0;
  const dx=dy ? horizontal : p.face;
  const speed=8/Math.hypot(dx,dy);
  const cabin=model==='tram'||!model;
  const x=p.x+(seats[model]||0)*p.face;
  const y=p.y-(cabin?34:model==='blind' && !dy?44:d.seat+9);
  const reach=cabin?30:23;
  return {x:x+(dy<0 ? (dx || p.face)*12 : dx*reach),
    y:y+(dy<0 ? -25 : dy*15), vx:dx*speed, vy:dy*speed};
}
export function drawRide(v,sheetFor){
  const p=v.rider,d=specs[v.model],flip=(p?.face??v.facing)<0,sign=flip?-1:1;
  const moving=Math.abs(v.speed||0)>.1;
  let frame=v.hp<=v.max*.35?2:v.model==='wing'?Number(!!v.open):moving?(G.frame>>3)%2:0;
  const bounce=(v.spring||0)+(v.model==='launch'?2*Math.sin(G.frame/12):moving?Math.sin(G.frame*.37):0);
  const lean=v.model==='wing'?(p?.vy||0)*.035:v.model==='launch'?Math.sin(G.frame/15)*.04:0;
  const c=G.ctx;
  c.save();c.translate(Math.round(v.x-G.cam.x),Math.round(v.y-G.cam.y+bounce));c.rotate(lean*sign);
  spr('pageant',v.model+frame,G.cam.x,G.cam.y,flip,{white:v.flash>0 && v.flash%2===0});
  if(p){
    const [sheet,id]=sheetFor(p,p.up && v.model!=='tram'?'up0':p.shootT>4?'shoot1':'base');
    const crop=Math.min(31,S[sheet].f[id].h-25);
    const dx=seats[v.model]*sign;
    // Put the waist inside the cockpit or cab. The window on the tram
    // is smaller, so keep the driver behind the window frame.
    const sc=v.model==='tram' ? .72 : .88;
    if(v.model==='tram'){
      c.save();c.beginPath();c.rect(dx-9,-51,18,20);c.clip();
    }
    spr(sheet,id,G.cam.x+dx,G.cam.y-d.seat+crop*sc+(v.landing||0)*.5,flip,{sc,crop});
    if(v.model==='tram')c.restore();
    if(v.model==='moto' && v.passenger)spr('hostage',2,G.cam.x+16*sign,G.cam.y-2,flip,{sc:.74,crop:22});
  }else if((G.frame>>4)%2) spr('pageant','finale14',G.cam.x,G.cam.y-S.pageant.f[v.model+frame].h-4);
  c.restore();
}
