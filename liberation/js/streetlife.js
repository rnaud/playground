// Decorative actors live in world space. They never consume combat spawns.
import { G, GROUND, W, nearestPlayer, onScreen, rnd } from './world.js?v=13';
import { spr } from './assets.js?v=13';
import { debris, dust, loose, smoke, sparks } from './fx.js?v=13';
import { sfx } from './audio.js?v=13';

export function populate(s) {
  s.cafes = [[515,1710,2420,3420],[],[650,1910,3260],[],[],[],[700,1900]][G.mi]
    .map(x=>({x,damage:0,step:0,next:0}));
  s.birds=[];
  if (!G.mission.dark) for(let x=275; x<G.mission.end-530; x+=690)
    for(let i=0;i<3;i++) s.birds.push({x:x+23*i,y:225+i%2*4,i,flight:0});
  s.lifts=G.props.filter(p=>(G.mi===3 && p.n==='walk') || (G.mi===5 && p.n==='pier' && p.x>2000));
  for(const p of s.lifts)p.rest=p.foot;
}
function crumble(cafe) {
  const x=cafe.x, n=++cafe.step;
  cafe.next=G.frame+14;
  if(n===1)sfx.glass();else sfx.crunch();
  debris(x,148,12,['#a3d4dd','#defaff','#729ea8']);
  if(n>=2){
    loose('life'+(6+n),x,137,2,-3);
    loose('life10',x-26,128,-2,-4);
    for(let i=0;i<3;i++)loose('plank',x+i*19-20,144,i*2-2,-3-i);
    for(let i=-1;i<=1;i++)dust(x+43*i,214,6);
    if(n===3)G.quake=Math.max(G.quake,6);
  }
}
export function streetStep(s) {
  for(const p of s.lifts){
    const old=p.top;
    // Hanging roof hoists and floating pontoons have different periods.
    const lift=G.mi===3?Math.round(21+21*Math.sin(G.frame/38+p.x/98)):Math.round(5*Math.sin(G.frame/24+p.x/60));
    p.foot=p.rest-lift; p.top=p.tops[0]=p.foot-p.h;
    for(const h of G.players)if(h.ground && !h.veh && h.y===old && h.x>p.x0 && h.x<p.x1)h.y=p.top;
    for(const e of G.ents)if((e.perch || e.k==='hostage') && e.y===old && e.x>p.x0 && e.x<p.x1)e.y=p.top;
  }
  for(const cafe of s.cafes){
    if(cafe.step===3 || !onScreen(cafe.x,90))continue;
    for(const p of G.parts)if(p.k==='boom' && p.t===1 && Math.abs(p.x-cafe.x)<100)cafe.damage+=14;
    for(const b of G.bullets)if(b.mine && (b.x-cafe.x)*(b.x+b.vx-cafe.x)<=0 && b.vx && b.y>60 && b.y<210)
      cafe.damage+=b.pellet ? .3 : 1;
    if(cafe.damage>=[1,5,10][cafe.step] && G.frame>=cafe.next)crumble(cafe);
  }
  for(const b of s.birds) {
    if(!b.flight && onScreen(b.x,0)){
      const p=nearestPlayer(b.x);
      if((p && Math.abs(b.x-p.x)<80) || G.bullets.some(v=>Math.abs(v.x-b.x)<40))b.flight=1;
    }
    if(b.flight && b.y>-30){
      b.flight++; b.x+=1.15+b.i*.32; b.y-=Math.min(2.1,b.flight*.16)+b.i*.25;
    }
  }
  if(G.mi===5 && G.frame%8===0) for(const p of G.props)if(p.n==='lamp' && onScreen(p.x,10))
    smoke(p.x,GROUND-5,.35,true);
  if(G.state==='win' && G.mission.panorama==='tour' && G.frame%24===0 && !G.reduced){
    const x=G.cam.x+rnd(45,W-45),y=rnd(45,100);
    sparks(x,y,25,['#ffe078','#ffa9a1','#92cdff'][Math.floor(G.frame/24)%3]);sfx.bell();
  }
}
export function drawLife(s) {
  if(!G.mission.dark){
    const drift=(G.frame*.43+G.cam.x*.12)%(W+200);
    spr('city','life14',G.cam.x+drift-72,58+Math.round(4*Math.sin(G.frame/85)),false,{sc:.72,alpha:.7});
  }
  for(const f of s.cafes){
    if(!onScreen(f.x,90))continue;
    spr('city','facade'+f.step,f.x,216);
    if(!f.step){
      const dist=f.x-G.cam.x;
      const frame=Math.min(3,Math.max(0,Math.floor((465-dist)/32)));
      spr('city','life'+(4+frame),f.x-30,143,false,{sc:.67});
    }
  }
  for(const b of s.birds)if(b.y>-30 && onScreen(b.x,25))
    spr('city','life'+(b.flight?1+Math.floor((b.flight+b.i)/4)%3:0),b.x,b.y,false,{sc:.8});
}
