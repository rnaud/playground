'use strict';
// Chamber seeds only describe possible rooms. Nothing is cut into the terrain
// until a tunnel touches a shell. The same seed restores a discovered room on load.
const regions=['ROOT CELLAR','BLUE LIMESTONE','CRYSTAL WORKS','SLEEPING CITY','SPORE SEA'];
const kinds=[
  {name:'FIREFLY NEST',tint:'#ffcd54',gift:'Glow moth'},
  {name:'MOON FALLS',tint:'#59d7ff',gift:'Pond sprite'},
  {name:'BONE VAULT',tint:'#ffd4a2',gift:'Fossil'},
  {name:'VIOLET GEODE',tint:'#d588ff',gift:'Amethyst'},
  {name:'OLD LIFT',tint:'#ffa154',gift:'Clockwork'},
  {name:'STONE GIANT',tint:'#fbd776',gift:'Sun seal'},
  {name:'BLOOM REEF',tint:'#6fffc8',gift:'Sporeling'}
];
const sets=[[0,2,0],[1,2,1],[3,4,3],[5,2,5,4],[6,0,6,3,1]];
function hollow(i,j){
  const r=seed((i*65129+j*44501)^694073);
  const b=250+335*j+round(r(32)-16), zone=layer(b),pool=sets[zone];
  let kind=pool[floor(r(pool.length))];
  if(i===0&&j<=12)kind=[0,1,2,1,0,2,3,4,3,4,2,3,5][j];
  if(zone===4&&j%3===0)kind=6;
  return {id:i+':'+j,a:i*293+round(r(94)-47),b,rx:kind===1?111:86+round(r(9)),ry:kind===1?71:53+round(r(7)),kind};
}
const rooms=new Map(),roomTiles=new Map();
function openRoom(q){
  if(rooms.has(q.id))return;
  rooms.set(q.id,q);
  for(let X=tileCoord(q.a-q.rx-42);X<=q.a+q.rx+42;X+=TILE){
    for(let Y=tileCoord(q.b-q.ry-42);Y<=q.b+q.ry+42;Y+=TILE){
      const id=X+','+Y;
      if(!roomTiles.has(id))roomTiles.set(id,[]);
      roomTiles.get(id).push(q);tiles.delete(id);
    }
  }
}
function roomDistance(q,a,b){
  return (Math.sqrt(((a-q.a)/q.rx)**2+((b-q.b)/q.ry)**2)-1)*q.ry;
}
function nearby(a,b,visit){
  const col=round(a/293),row=round((b-250)/335);
  for(let j=max(0,row-1);j<=row+1;j++)for(let i=col-1;i<=col+1;i++){
    const q=rooms.get(i+':'+j)||hollow(i,j);
    if(abs(q.a-a)<225&&abs(q.b-b)<210)visit(q);
  }
}
function hiddenNearby(a,b){
  let nearest=null,d=Infinity;
  nearby(a,b,q=>{
    if(rooms.has(q.id))return;
    const h=roomDistance(q,a,b);
    if(h<d){nearest=q;d=h}
  });
  return nearest;
}
function revealRoom(a,b,underfoot=false){
  const q=hiddenNearby(a,b);
  if(!q||roomDistance(q,a,b)>14)return;
  data.rooms.push(q.id);
  openRoom(q);
  const tint=kinds[q.kind].tint;
  rings.push({a,b,tint,time:clock,size:92});
  announce(kinds[q.kind].name);
  tone(118,45,.49,.48);chime(-1);
  // An opening below the player's feet is a short, interruptible drop.
  if(underfoot&&b<q.b-14&&abs(a-q.a)<q.rx*.85&&sin(angle)>.42){
    const bottom=q.ry*Math.sqrt(1-((a-q.a)/q.rx)**2);
    drop={bottom:q.b+bottom-(q.kind===1?15:9),speed:26,kind:q.kind};
  }
}
function clue(q,t){
  if(!q)return;
  const range=64+ability(4)*16+data.gear[1]*9;
  const dist=roomDistance(q,x,y-10);
  if(dist>range)return;
  const dir=Math.atan2(q.b-y+10,q.a-x),p=kinds[q.kind].tint;
  const a=x+cos(dir)*23,b=y-10+sin(dir)*23;
  ctx.globalAlpha=clamp((range-dist)/28,.12,.96);
  light(a,b,15,p+'42');
  for(let i=0;i<4;i++){
    const phase=(t*.68+i*.25)%1;
    const u=a+cos(dir)*phase*10+sin(dir)*(i-1.5)*5,v=b+sin(dir)*phase*10-cos(dir)*(i-1.5)*5;
    if(q.kind===1)box(u,v+phase*4,1,3,p);
    else if(q.kind===2){box(u,v,3,1,p);box(u,v-1,1,2,p)}
    else if(q.kind===0||q.kind===6){box(u+3*sin(phase*PI*2),v,1,1,p);light(u,v,4,p+'99')}
    else star(u,v,phase>.6?1:0,p);
  }
  ctx.globalAlpha=1;
}
let nextDrip=0;
function ambience(){
  if(clock<nextDrip)return;
  nextDrip=clock+.37+Math.random()*.34;
  nearby(x,y,q=>{
    if(q.kind!==1||roomDistance(q,x,y)>60)return;
    const volume=rooms.has(q.id) ? .072 : .032;
    tone(430+Math.random()*110,940,.14,volume);
    noiseHit(.39,volume);
  });
}
function pocketLights(t){
  const q=hiddenNearby(x,y);
  clue(q,t);
  // Flecks in the tunnel wall indicate a direction, never the buried object itself.
  let nearest=Infinity,glow;
  deposits(x,y-10,(a,b,k,id)=>{
    const d=hypot(x-a,y-10-b);
    if(d>53+ability(4)*13+data.gear[1]*7||d>=nearest||rockDepth(a,b)<14)return;
    if(k>0&&ability(4)===0&&layer(b)!==2)return;
    nearest=d;glow={a,b,k};
  });
  if(!glow)return;
  const dir=Math.atan2(glow.b-y+10,glow.a-x);
  const u=x+cos(dir)*24,v=y-10+sin(dir)*24;
  const p=glow.k<0?'#ffbf55':crystals[glow.k][3];
  ctx.globalAlpha=.35+.35*sin(t*5);
  star(u,v,1,p);box(u+4*sin(dir),v-4*cos(dir),1,1,p);
  if(ability(4))light(u,v,12,p+'88');
  ctx.globalAlpha=1;
}

function moth(a,b,t,k){
  const wing=round(2*sin(t*13));
  const c=['#ffbf59','#63dfff','#7dfdb9'][k%3];
  light(a,b,16,c+'55');
  for(const s of [-1,1]){
    oval(a+s*4,b-1,3,3+wing,c);
    box(a+s*5-1,b-2,2,2,cream);
    box(a+s*3,b+2,2,2,c);
  }
  oval(a,b,2,3,'#6e3847');box(a-1,b-2,3,2,cream);
}
function bones(x,y,s){
  ctx.save();ctx.translate(round(x),round(y));ctx.scale(s,s);
  const c='#d9b38e',h='#ffe0af';
  for(let j=0;j<24;j++){
    const a=-52+j*4,b=-round(7*cos(j*.33));
    box(a,b,3,4,c);box(a,b+1,3,1,h);
    if(j>=6&&j<17){
      const len=round(23*sin((j-5)*.26));
      line(a,b,a-2,b-len*.55,c,2);line(a-2,b-len*.55,a+2,b-len,h);
      line(a,b+2,a-2,b+len*.65,c,2);line(a-2,b+len*.65,a+2,b+len,c);
    }
  }
  oval(47,-2,10,9,c);oval(56,1,8,5,h);oval(48,-3,3,4,'#452c37');
  line(43,-6,37,-19,h,2);line(48,-8,48,-15,h,2);
  for(let i=0;i<4;i++)box(53+i*3,6,1,3,h);
  ctx.restore();
}
function crystalSpire(x,y,h,w,k,slope=0){
  const p=crystals[k];
  for(let i=0;i<h;i++){
    const r=round(w*min(1,(h-i)/w*.69)),u=x+round(i*slope);
    box(u-r,y-i,2*r+1,1,p[1]);box(u-r,y-i,r+1,1,p[2]);
    if(i>h-w*1.7)box(u-r,y-i,r+1,1,p[3]);
    box(u-r,y-i,1,1,p[3]);
  }
}
function gear(x,y,r,t){
  for(let i=0;i<10;i++){
    const a=i*.628+t;
    box(x+cos(a)*r-3,y+sin(a)*r-3,6,6,'#aa6547');
  }
  oval(x,y,r,r,'#794339');oval(x,y,r-3,r-3,'#332332');
  for(let i=0;i<5;i++)line(x,y,x+cos(i*1.257+t)*r,y+sin(i*1.257+t)*r,'#975237',2);
  oval(x,y,4,4,'#d9914d');box(x-1,y-1,2,2,ink);
}
function giant(x,y,awake,t){
  const stone='#77738a';
  for(const s of [-1,1]){
    oval(x+s*28,y+13,13,19,'#41465b');
    box(x+s*28-8,y+11,17,8,stone);
  }
  box(x-22,y-23,45,50,'#41465b');box(x-19,y-21,38,36,stone);
  for(let i=-2;i<=2;i++)box(x+8*i-3,y-26-abs(i)*2,6,10,'#b69661');
  for(const s of [-1,1]){
    box(x+s*10-6,y-9,13,9,'#34324a');
    box(x+s*10-3,y-6,7,awake?5:1,awake?'#ffdf77':'#ad99a1');
    if(awake)light(x+s*10,y-4,15,'#ffc55c99');
  }
  box(x-3,y-8,7,13,'#afa2a1');box(x-8,y+9,17,2,'#44364a');
  if(!awake)letters('Z',x+26,y-21+sin(t)*3,'#e5c6ac');
}
function pool(q,t){
  const w=round(q.rx*.72),h=q.ry;
  light(-22,6,70,'#41c3ff70');
  for(let i=0;i<16;i++){
    const a=-36+i*2,b=-h+round(a*a/270);
    box(a,b,2,h-b-19,i%3===0?'#4e9cd1':'#3278af');
    for(let j=0;j<3;j++)box(a,b+(i*7+j*35+t*(i%3+3)*17)%(h-b-30),1,8,'#92edff');
  }
  for(let i=0;i<26;i++){
    const d=round(w*Math.sqrt(1-i/26));
    box(-d,h-25+i,d*2,1,i<2?'#adeef5':i<7?'#397daf':'#265182');
  }
  for(let i=0;i<32;i++)box(sin(i*53)*50+sin(t*2+i)*3,h-24+i%14,2+i%6,1,'#81dfff');
  for(let i=0;i<15;i++)oval(-24+19*sin(i*47+t),h-25-abs(round(sin(t*3+i)*4)),4,2,'#b3f5fc');
}
function roomArt(q,t){
  const k=q.kind,h=q.ry,w=q.rx,r=seed(q.b*759+q.a);
  const done=data.claimed.includes(q.id);
  ctx.save();ctx.translate(q.a,q.b);
  light(0,0,h+16,kinds[k].tint+'3d');
  for(let i=0;i<24;i++){
    const a=round(r(w*1.8)-w*.9),f=round(h*Math.sqrt(1-(a/w)**2));
    const c=k===1?'#23507a':k===6?'#1b5650':'#483145';
    line(a,-f,a,-f+r(14),c,3);line(a,f,a,f-r(13),c,4);
    if(i%3===0&&k!==4&&k!==5)vine(a,-f,round(r(16)+7),r);
  }
  if(k===0||k===6){
    for(let j=0;j<19;j++){
      const a=round(sin(j*29)*w*.78),v=h*Math.sqrt(1-(a/w)**2);
      if(k===6){
        const top=v-13-r(42);
        for(let i=0;i<v-top;i++)box(a+sin(i*.16+t)*2,v-i,2,1,'#36a484');
        oval(a,top,6,5,'#5797ad');star(a,top,3,'#b8ffd0');light(a,top,14,'#48ffa984');
      }else caps(a,v,round(5+r(13)),j%3===0);
    }
    for(let j=0;j<31;j++){
      const a=59*sin(j*3.5+t*.27),v=34*cos(j*12+t*.61);
      light(a,v,6,'#fbe85679');box(a,v,1,1,'#ffff9a');
    }
  }
  if(k===1)pool(q,t);
  if(k===2)bones(-4,-6,1);
  if(k===3){
    for(let j=-6;j<=6;j++){
      const a=j*11,v=h*Math.sqrt(1-(a/w)**2);
      const spire=round(r(37)+14);
      crystalSpire(a,v,done?round(spire*.22):spire,6,j%3?3:1,-j*.043);
      if(j%2===0){ctx.save();ctx.scale(1,-1);crystalSpire(a,v,round(r(27)+8),5,3);ctx.restore()}
    }
    light(7,5,61,'#cc77ff4e');
  }
  if(k===4){
    for(let i=-2;i<=2;i++){
      box(i*29-3,-39,6,80,'#523134');box(i*29-2,-39,1,80,'#975448');
    }
    gear(-30,-10,21,t*.6);gear(5,-22,13,-t);gear(35,6,18,t*.78);
    box(-69,28,138,5,'#b67648');box(-69,33,138,2,'#603343');
    lantern(54,-22);lantern(-54,-22);
  }
  if(k===5){
    for(let i of [-60,-44,44,60]){
      box(i-5,-33,10,68,'#484158');box(i-3,-33,2,68,'#77637a');
      box(i-7,-34,14,6,'#978189');box(i-7,28,14,7,'#856d7b');
    }
    giant(0,-4,done,t);
  }
  if(!done){
    const v=round(16+sin(t*2)*3);
    light(0,v,18,kinds[k].tint+'bb');
    if(k===0||k===1||k===6)moth(0,v,t,k===6?2:k);
    else if(k===2)relic(2,0,v);
    else gem(0,v,k===3?3:0);
    star(6,v-7,round(1.5+sin(t*4)),cream);
  }
  ctx.restore();
}
