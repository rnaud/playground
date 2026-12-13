import { G, GROUND, W, nearestPlayer, onScreen, popup } from './world.js?v=16';
import { spr, IMG } from './assets.js?v=16';
import { loose, debris, shadow } from './fx.js?v=16';
import { civilian } from './motion.js?v=16';
import { sfx } from './audio.js?v=16';

export function bistroStep(s){
  for(const f of s.cafes){
    if(!onScreen(f.x,250))continue;
    const p=nearestPlayer(f.x);
    if(!p)continue;
    const dist=Math.abs(p.x-f.x);
    if(!f.song && dist<260){f.song=true;sfx.accordion()}
    if(!f.escape && (dist<134 || f.damage>0)){
      f.escape=1;popup(f.x+25,151,'LE VIN !','#ffefa4');
    }
    if(f.escape && ++f.escape===25)popup(f.x-62,157,'PAR ICI !','#b4faff');
    if(!f.dishes && (f.damage>0 || p.veh && dist<70)){
      f.dishes=true;sfx.glass();
      for(let j=-1;j<2;j++)loose('people'+(j===0?13:14),f.x+j*6,181,1.8*j,-3.7-j);
    }
    if(!f.sag && G.players.some(h=>h.veh && h.y>183 && Math.abs(h.x-f.x)<90)){
      f.sag=1;sfx.crunch();
    }
    if(f.sag && ++f.sag===13){loose('plank',f.x,158,-1,-4);debris(f.x,156,13,['#ce553a','#e5ca87'])}
  }
  if(G.state==='clear'||G.state==='win'){
    s.cheer=(s.cheer||0)+1;
    if(s.cheer===20)popup(G.cam.x+98,136,'BRAVO !');
    if(s.cheer===43 && s.perfect)popup(G.cam.x+375,125,'VIVE PARIS !');
  }
}
function flag(x,y){spr('pageant','district'+(8+[0,1,2,1][(G.frame>>3)%4]),x,y)}
// Space the sidewalk signs around doors, lamps, hoists and cafe fronts.
// The first pair in each district includes a handwritten note on the left.
const signs=[
  [218,665,1250,2000,2485,3020,3740],
  [240,710,1290,2060,2740],
  [285,920],
  [232,1404,1974,2500],
  [210,772,1410,1900,2580],
  [297,1095,1630,2060,2540],
  [248,1250,1680,2510]
];
export function bistroDraw(s){
  for(const [j,x] of signs[G.mi].entries()){
    if(!onScreen(x,155))continue;
    spr('decks','board',x,221);
    spr('pageant','district'+(4+(j+G.mi)%3),x,141,false,{sc:.70});
    if(!G.mission.dark && !(G.mi===0 && !j)){
      spr('decks','post',x+65,220);
      flag(x+88,108);
    }
    if(!j){
      const c=G.ctx;
      c.save();spr('decks','board',x-62,221);c.translate(Math.round(x-62-G.cam.x),126);c.rotate(-.07);
      c.drawImage(IMG.notes,G.mi*80,0,80,36,-36,-16,72,32);c.restore();
    }
  }
  for(const f of s.cafes){
    if(!onScreen(f.x,250))continue;
    const t=f.escape||0,x=f.x;
    if(f.step<3)spr('pageant','district'+(!f.sag?0:f.sag<13?1:2),x,163+Math.min(37,f.sag||0));
    if(t<89){
      const u=Math.max(0,t-9);
      const pose=Math.floor(u/5)%4;
      spr('pageant','people'+(4+pose),x-28-u*2,215,true,{sc:.8});
      spr('pageant','people'+pose,x+38+u*2.35,216,false,{sc:.86});
    }
    spr('pageant','people12',x,222);
    if(!f.dishes){
      spr('pageant','people13',x-7,185);
      spr('pageant','people14',x+8,184);
    }
    if(t<39){
      const v=Math.max(0,t-12)/27;
      spr('pageant','people'+(8+(v>0?3:Math.floor(t/4)%3)),x-45+t*1.7,226-91*v-30*Math.sin(v*Math.PI),false,{sc:.8});
    }
  }
  if(s.cheer && s.card){
    const x=G.cam.x+W-s.cheer*2.6;
    spr('pageant','finale12',x,118+Math.sin(s.cheer/18)*15,true,{sc:1.4});
    if(s.perfect){
      spr('decks','post',G.cam.x+W/2-23,GROUND);
      flag(G.cam.x+W/2,Math.max(124,210-s.cheer*2));
    }
  }
  if(s.cheer && G.state==='clear')for(const [i,x] of [38,83,W-82,W-37].entries()){
    if(i%2 && !s.perfect)continue;
    const a=Math.min(1,s.cheer/29),xx=G.cam.x+(x<W/2?x*a:W-(W-x)*a);
    shadow(xx,GROUND,13,GROUND);
    const left=i>1;
    civilian(xx,GROUND,left,a<1?a*(left?W-x:x):null);
    if(a===1 && i%2)spr('items',3,xx+(left?-14:14),GROUND-37,left,{sc:.85});
  }
}
