// Smaller groups follow the original crossings. Each crossing has two slots.
// A champion travels to the last order even when the player lifts a finger.
const base=new Uint32Array(W*H);
const lanesX=v=>180+v*1.45;
let night,gate,lanes,gold,hero,wave,slot,spawned,left,breaches,phase,spawn,raiders,shots,message,until;
function reset(n){
  level=n;night=levels[n];gate=lanesX(night.gate);seed=night.seed||43+n;
  lanes=night.crossings.map(q=>({x:lanesX(q.x),w:Math.max(22,q.w*1.7),slots:[null,null]}));
  gold=night.gold;phase=wave=breaches=clock=slot=spawned=end=until=0;raiders=[];shots=[];
  hero={x:gate,y:155,tx:gate,ty:155,cool:0};message='';
  pen=base;
  rect(0,0,W,H,0x4c6153);
  for(let i=0;i<1800;i++)rect(random()*W,random()*H,3,2,random()<.5?0x596b50:0x415747);
  for(let i=0;i<95;i++){
    const x=random()*W,y=25+random()*147;
    if((y<66||y>114)&&lanes.every(q=>Math.abs(q.x-x)>37)&&Math.abs(x-gate)>28)pine(x,y,9+Math.floor(random()*11));
  }
  rect(0,65,W,50,0x283649);rect(0,72,W,40,0x24607b);
  for(let i=0;i<195;i++)rect(random()*W,73+random()*36,8,1,0x388696);
  for(const l of lanes){
    const r=Math.round(l.w/2);
    for(let y=0;y<175;y++){
      const x=l.x+(gate-l.x)*Math.max(0,y-115)/60;
      rect(x-r,y,2*r,1,0x977555);
    }
    for(let y=63;y<116;y+=4)rect(l.x-r,y,r*2,3,0xc59663);
    for(const sign of [-1,1]){
      rect(l.x+sign*r,62,2,54,0x543939);
      for(let y=63;y<117;y+=12)rect(l.x+sign*r-1,y,4,3,0xf0c07b);
    }
  }
  rect(0,176,W,40,0x363746);
  for(let i=0;i<3;i++)for(let j=-1;j<25;j++)
    rect(j*16+8*(i%2),177+9*i,15,8,i===0?0x98939a:0x685e70);
  for(let x=2;x<W;x+=12)rect(x,171,7,8,0xbeb6a7);
  rect(gate-10,174,20,28,0x392330);
  for(const x of [gate-16,gate+16]){
    rect(x-6,166,12,36,0x787080);rect(x-7,164,14,6,0xc9bea6);flag(x,163,0xf3ba51);
  }
  pen=screen;
}
function say(text){message=text;until=clock+1.5}
function target(x,y){
  if(end)return;
  if(phase){
    hero.tx=clamp(x,8,W-8);hero.ty=clamp(y,115,168);cue=1;return;
  }
  let best=Infinity,lane,s;
  for(const l of lanes)for(const i of [0,1]){
    const d=Math.hypot(l.x-x,slotY(i)-y);
    if(d<best){best=d;lane=l;s=i}
  }
  if(best>29){say('Tap a marked crossing');cue=4;return}
  const previous=lane.slots[s];
  if(previous){gold+=tools[previous.type].cost;lane.slots[s]=null;cue=2;return}
  const type=night.tools[slot],cost=tools[type].cost;
  if(gold<cost){say('Need '+cost+' gold');cue=4;return}
  lane.slots[s]={type,hp:24,cool:0};gold-=cost;cue=3;
}
function begin(){
  if(end){reset(level);return}
  if(phase)return;
  phase=1;spawn=spawned=0;left=Math.round(12+Math.sqrt(night.waves[wave].n)*.31+wave*5);
  cue=1;say('Tap below the bridges to rally');
}
const slotY=i=>i?121:64;
function shot(from,to,damage){
  shots.push({x:from.x,y:from.y,u:to.x,v:to.y,t:.13});to.hp-=damage;
}
function tick(dt){
  if(end)return;
  clock+=dt;
  if(!phase)return;
  const dx=hero.tx-hero.x,dy=hero.ty-hero.y,d=Math.max(.01,Math.hypot(dx,dy));
  hero.x+=dx*Math.min(1,dt*86/d);hero.y+=dy*Math.min(1,dt*86/d);hero.cool-=dt;
  spawn-=dt;
  const spec=night.waves[wave];
  if(left&&spawn<=0){
    const k=random(),kind=k<spec.mix[0]?0:k<spec.mix[0]+spec.mix[1]?1:2;
    const lane=lanes[spawned++%lanes.length],offset=(random()-.5)*(lane.w-7);
    raiders.push({x:lane.x+offset,y:15,lane,offset,kind,hp:kinds[kind].hp,slow:0});
    left--;spawn=.45/(1+.13*level+.13*wave);
  }
  for(const q of lanes)for(const [i,s] of q.slots.entries()){
    if(!s)continue;
    s.cool-=dt;
    const y=slotY(i),foes=raiders.filter(e=>e.lane===q&&e.hp>0&&Math.abs(e.y-y)<(s.type<2?6:s.type===2?19:53));
    if(!foes.length)continue;
    if(s.type===0){
      for(const e of foes){e.slow=1;s.hp-=dt*kinds[e.kind].chop;e.hp-=dt*.5}
    }else if(s.type===1){for(const e of foes){e.slow=.7;e.hp-=dt*1.3;s.hp-=dt*.55}}
    else if(s.cool<=0){
      const origin={x:q.x,y};
      for(const e of foes.slice(0,s.type===3?1:6))shot(origin,e,s.type===2?1.3:2);
      s.cool=s.type===3 ? .55 : 1.8;
    }
    if(s.hp<=0)q.slots[i]=null;
  }
  for(const e of raiders){
    if(e.hp<=0)continue;
    e.y+=dt*13*kinds[e.kind].speed*(1-e.slow);e.slow=0;
    e.x=e.lane.x+e.offset+(gate-e.lane.x)*Math.max(0,e.y-115)/60;
    if(Math.hypot(e.x-hero.x,e.y-hero.y)<24&&hero.cool<=0){shot(hero,e,1.5);hero.cool=.64;cue=2}
    if(e.hp>0&&e.y>=174){breaches++;e.hp=0;cue=4}
  }
  shots=shots.filter(s=>(s.t-=dt)>0);
  raiders=raiders.filter(e=>e.hp>0);
  if(breaches>=6){end=-1;cue=4}
  else if(!left&&!raiders.length){
    phase=0;cue=3;
    if(++wave===night.waves.length)end=1;
    else {gold+=night.bounty;say('Wave held!   Reinforce')}
  }
}
function draw(){
  screen.set(base);
  for(const q of lanes)for(const [i,s] of q.slots.entries()){
    const x=q.x,y=slotY(i);
    if(!s){
      if(!phase){
        oval(x,y,11,10,0x2a3035);rect(x-5,y-1,11,3,0xf9da85);rect(x-1,y-5,3,11,0xf9da85);
      }
      continue;
    }
    const c=[0xcf8748,0xcedeef,0xef5c26,0x79c9ce,0xe4bf68][s.type];
    rect(x-10,y-4,21,11,0x3c2930);
    for(let j=-8;j<=8;j+=4)rect(x+j,y-6,2,11,c);
    rect(x-10,y+8,Math.ceil(21*s.hp/24),2,0xaad469);
  }
  for(const e of raiders){
    const r=e.kind===1?4:3;
    oval(e.x,e.y+3,r+1,2,0x313041);
    rect(e.x-r,e.y-r,2*r,2*r,[0xbb4442,0x663b44,0xf99247][e.kind]);
    rect(e.x-2,e.y-5,4,3,0xf5b481);rect(e.x-2,e.y-6,5,2,0x463845);
  }
  if(Math.hypot(hero.tx-hero.x,hero.ty-hero.y)>3)marker(hero.tx,hero.ty,0xffe991);
  oval(hero.x,hero.y+3,7,3,0x293747);
  rect(hero.x-4,hero.y-6,9,9,0x359dd2);rect(hero.x-3,hero.y-10,7,5,0xfcd290);
  flag(hero.x+5,hero.y+1,0x8ae4ff);
  for(const s of shots)line(s.x,s.y,s.u,s.v,0xffed80);
}
globalThis.command=id=>{
  if(id>=0)reset(id);
  else if(id===-1)begin();
  else if(!phase)slot=(slot+1)%night.tools.length;
};
globalThis.title=()=>night.name;
globalThis.status=()=>end>0?'Gate held!':end<0?'Gate breached':clock<until?message:
 phase?'Wave '+(wave+1)+'/3   •   Breaches '+breaches+'/6':gold+' gold   •   Tap + to build';
globalThis.tool=()=>phase?'Rally':tools[night.tools[slot]].name+'  '+tools[night.tools[slot]].cost;
globalThis.frame=(dt,pressed,x,y)=>{
  if(pressed===1)target(x*W,y*H);
  tick(Math.min(.08,dt));draw();
  header.set([cue,end,level,phase,gold,breaches,wave,hero.x]);cue=0;return packet;
};
reset(0);
