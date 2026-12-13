// Set pieces use world coordinates so a second player can take the lower route.
import { G, W, GROUND, onScreen, popup, clamp } from './world.js?v=14';
import { spr } from './assets.js?v=14';
import { smoke, debris, dust, sparks, loose } from './fx.js?v=14';
import { sfx } from './audio.js?v=14';
import { spawn } from './missions.js?v=14';

const top=(x,y,w,key)=>({n:'roof',d:{},x,x0:x-w/2,x1:x+w/2,top:y,tops:[y],key});
const over=(p,b)=>p.x>b.x0 && p.x<b.x1;
function remove(b){G.props=G.props.filter(q=>q!==b)}
function cue(text,sub){G.banner={text,sub,t:0,small:true};sfx.bell()}
export function setupEvents(s){
  s.spans=[];s.water=290;s.elevation=0;
  if(G.run===2)return;
  if(G.mi===2 || G.mi===3){
    const roofs=G.mi===3;
    for(let i=0;i<(roofs?8:6);i++){
      const line=roofs && i%3===1;
      const b=top((roofs?1200:2080)+i*151,line?137:182,line?148:152,line?'district12':roofs?'crossing4':'crossing3');
      b.line=line;s.spans.push(b);
    }
    // Install only when approached. Existing rescue platforms keep their authored heights.
  }
}
function crossing(s){
  for(const b of s.spans){
    if(!b.active && onScreen(b.x,90)){b.active=true;G.props.push(b)}
    if(!b.active || b.gone)continue;
    const near=G.players.some(p=>!p.dead&&!p.out&&p.x>b.x0+10);
    if(!near && !b.age)continue;
    b.age=(b.age||0)+1;
    if(b.line){
      for(const p of G.players)if(p.ground && !p.veh && p.y===b.top && over(p,b)){
        p.vy=-5.6;p.ground=false;b.wobble=16;sfx.swing();
      }
      if(b.wobble)b.wobble--;
      continue;
    }
    if(b.age===1){dust(b.x,b.top,6);sfx.crunch()}
    if(b.age===72){
      remove(b);loose('district14',b.x,b.top+25,-1,-4);
      G.quake=5; sfx.rumble();
    }
    if(b.age>=72){b.drop=(b.age-71)**2*.18;if(b.drop>100)b.gone=true}
  }
}
function tide(s){
  if(G.mi===2){
    s.water=290-clamp((G.cam.x-1350)*.45,0,70);
    if(G.boss)s.water=G.boss.phase?209:220;
  }else if(G.mi===5 && G.cam.x>750){
    if(!s.flood){s.flood=1;cue('LA CRUE !','JUMP BETWEEN PONTOONS')}
    s.water=G.lockX==null?Math.max(179,s.water-.118):Math.min(290,s.water+1);
  }
  for(const p of G.players){
    p.wading=!p.veh && s.water<214 && p.y>s.water;
    if(p.wading && Math.abs(p.vx)>.3 && !(G.frame%6))
      debris(p.x,s.water,3,['#d6ffff','#78accd']);
  }
}
function pursuit(s){
  if(G.cam.x<840 || G.boss)return;
  if(!s.chase){s.chase={x:G.cam.x-160};cue('ATTENTION !','OUTRUN THE EXPRESS')}
  const engine=s.chase;
  engine.x=clamp(engine.x+1.53,G.cam.x-185,G.cam.x-40);
  if(G.frame%8===0)smoke(engine.x+64,130,.45,true);
  if(G.frame%90===0)sfx.bell();
  for(const p of G.players)if(!p.dead&&!p.out && p.x<engine.x+96 && p.y>175){
    p.x=engine.x+96; p.vy=-4.8;p.ground=false;
    if(p.veh){p.veh.x=p.x;p.veh.y=p.y}
    if(!engine.next || G.frame>engine.next){engine.next=G.frame+24;sfx.clank();sparks(p.x,p.y,5,'#ffc267')}
  }
}
export function holdSummit(){
  const s=G.stage;
  if(G.mi!==6 || s.summit || G.cam.x<G.mission.end-W)return false;
  if(!s.liftsUp){
    s.liftsUp=[top(G.cam.x+115,188,150,'crossing2'),top(G.cam.x+298,136,150,'crossing2')];
    G.props.push(...s.liftsUp);
    cue('PREMIER ETAGE','RIDE THE LIFTS   REACH THE TOP FOR A BONUS');
    s.climb=0;
  }
  const t=++s.climb;
  s.elevation=t*1.25;
  if(t===165)cue('DEUXIEME ETAGE','ENCORE UN EFFORT !');
  if(t===50||t===132||t===214)spawn({type:'soldier',parachute:true,x:G.cam.x+(t===132?126:370),drift:0});
  for(const [i,b] of s.liftsUp.entries()){
    const old=b.top;
    b.top=b.tops[0]=(i?136:188)+Math.round(12*Math.sin(t/26));
    for(const p of G.players)if(!p.veh && p.ground && p.y===old && over(p,b)){
      p.y=b.top;
      if(i && !p.liftPrize){p.liftPrize=true;p.bombs+=3;popup(p.x,p.y-70,'+3 MOLO')}
    }
  }
  if(t<320)return true;
  for(const b of s.liftsUp)remove(b);
  s.summit=true;s.liftsUp=null;G.quake=6;sfx.bell();
  return false;
}
export function tickEvents(s){
  for(const h of s.hulks)if(h.y<GROUND)h.y=Math.min(GROUND,h.y+(h.vy+=.3));
  if(G.run===2)return;
  if(G.mi===2 || G.mi===3){
    if(!s.cued && G.cam.x>(G.mi===2?1510:820)){
      s.cued=true;cue(G.mi===2?'LE PONT !':'SUR LES TOITS !',G.mi===2?'TAKE THE BOAT OR CROSS THE BRIDGE':'BOUNCE ON THE LAUNDRY')
    }
    crossing(s);
  }
  if(G.mi===5 || G.mi===2)tide(s);
  if(G.mi===4)pursuit(s);
  if(G.mi===0 && !s.tramCue && G.cam.x>2090){s.tramCue=true;cue('SANS FREINS !','BOARD THE RUNAWAY TRAM')}
  if(G.mi===1 && !s.metroCue && G.cam.x>110){s.metroCue=true;cue('CORRESPONDANCE','JUMP BETWEEN THE TWO TRAINS')}
}
export function drawEvents(s){
  for(const b of s.spans)if(b.active&&!b.gone && onScreen(b.x,85)){
    const dy=b.drop || (b.wobble?Math.sin(b.wobble)*3:b.age>35?G.frame%3:0);
    spr('pageant',b.key,b.x,b.top+(b.line?44:56)+dy);
  }
  if(s.chase&&!G.boss)spr('encore','engine1',s.chase.x,229,true);
  for(const h of s.hulks)if(onScreen(h.x,100))spr('pageant',h.key,h.x,h.y,h.flip);
  if(s.liftsUp){
    for(let i=-1;i<3;i++)for(let j=0;j<4;j++)
      spr('pageant','finale8',G.cam.x+j*150+75,i*125+s.elevation%125,false,{alpha:.72});
    for(const b of s.liftsUp)spr('pageant',b.key,b.x,b.top+58);
  }
}
export function drawWater(){
  const s=G.stage;
  if(s.water>270)return;
  const dx=(G.frame+G.cam.x)%160;
  for(let i=0;i<4;i++)spr('pageant','crossing'+((G.frame>>4)%2),G.cam.x+80-dx+160*i,s.water+83,i%2===1,{alpha:G.mi===2?.67:.52});
}
