'use strict';
const $=s=>document.querySelector(s);
const screenCanvas=$('#game');
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const slot='pebblepaws-v1';
let data={x:0,y:0,score:0,deepest:0,finds:0,dug:[],taken:[],mute:false};
try{ Object.assign(data,JSON.parse(localStorage.getItem(slot))); }catch{}
let {x,y}=data, taken=new Set(data.taken);
let W,H,sky,decor,cabin,hudScale;
let camX=x,camY=y,face=1,clock=0,paused=false,started=data.dug.length>0;
let beat=0,angle=PI/2,active=false,hit=0,shake=0,walk=0;
let pointer=null,keys=new Set(),particles=[],notice=null;
const dirtCache=new Map(), soilCache=new Map(), holes=new Map();
const tileCoord=v=>floor(v/TILE)*TILE;
function save(){
  data.x=round(destX);data.y=round(destY);data.deepest=max(data.deepest,floor(destY/40));data.taken=Array.from(taken);
  try{localStorage.setItem(slot,JSON.stringify(data))}catch{}
}
function mark(a,b){
  for(let X=tileCoord(a-25);X<=a+25;X+=TILE){
    for(let Y=max(0,tileCoord(b-25));Y<=b+25;Y+=TILE){
      const id=X+','+Y;
      if(!holes.has(id))holes.set(id,[]);
      holes.get(id).push([a-X,b-Y]);
      dirtCache.delete(id);
    }
  }
}
for(let i=0;i<data.dug.length;i+=2)mark(data.dug[i],data.dug[i+1]);
function carve(a,b){
  a=round(a);b=round(b);
  const list=holes.get(tileCoord(a)+','+tileCoord(b));
  if(list?.some(([u,v])=>(a-tileCoord(a)-u)**2+(b-tileCoord(b)-v)**2<36))return false;
  mark(a,b);data.dug.push(a,b);return true;
}
function tile(X,Y){
  const id=X+','+Y;
  if(!dirtCache.has(id)){
    if(!soilCache.has(id)){
      if(soilCache.size>75)soilCache.delete(soilCache.keys().next().value);
      soilCache.set(id,dirt(X,Y));
    }
    const base=soilCache.get(id),path=holes.get(id);
    const c=path?paint(buffer(TILE,TILE),()=>ctx.drawImage(base,0,0)):base;
    if(path)paint(c,()=>{
      const p=strata[layer(Y)];
      for(const [rad,col] of [[24,p[0]],[23,p[3]],[21,p[5]],[20,'#171321']]){
        for(const [a,b] of path){
          oval(a,b,rad,rad,col);
          const n=seed((X+a)*7613+(Y+b)*273);
          for(let j=0;j<5;j++){
            const rot=n(2*PI);
            oval(a+round(18*cos(rot)),b+round(18*sin(rot)),rad-16,rad-16,col);
          }
        }
      }
      const r=seed(X*537+Y);
      for(let j=0;j<140;j++){
        const a=r(TILE),b=r(TILE);
        if(path.some(([u,v])=>(u-a)**2+(v-b)**2<310))box(a,b,r(4),r(3),'#31213494');
      }
    });
    if(dirtCache.size>75)dirtCache.delete(dirtCache.keys().next().value);
    dirtCache.set(id,c);
  }
  return dirtCache.get(id);
}
function resize(){
  const zoom=clamp(max(innerWidth/630,min(innerHeight/316,innerWidth/174)),1.45,5);
  W=screenCanvas.width=round(innerWidth/zoom);
  H=screenCanvas.height=round(innerHeight/zoom);
  ctx=screenCanvas.getContext('2d',{alpha:false}); ctx.imageSmoothingEnabled=false;
  sky=landscape(W,round(H*.445)+2);
  cabin=-clamp(round(W*.32),66,108);
  decor=grove(-410,cabin,820);
  hudScale=min(innerWidth<360?1.68:2.05,max(1.76,innerHeight/345),innerWidth/183);
  hudScale=max(1.57,min(2.7,hudScale+(innerWidth>630?.45:0)));
  hud();hint();
  if(paused)draw();
}
function hud(){
  const sc=data.score+'', d=floor(y/40)+'m';
  const w=22+max(2,sc.length)*6;
  const scale=min(hudScale,(innerWidth*.47-15)/(w+23+max(17,11+d.length*3)));
  badge($('#score'),w,22,scale,()=>{
    frame(w,22);gem(10,11,1);letters(sc,round((w-6*sc.length+12)/2),7);
  });
  $('#score').ariaLabel=sc+' crystals';
  badge($('#album canvas'),22,22,scale,()=>{
    frame(22,22);
    ctx.translate(2,4);ctx.scale(.85,.85);chest(10,8);
  });
  badge($('#depth'),max(34,22+d.length*6),22,scale,()=>{
    const w=ctx.canvas.width;
    frame(w,22);
    box(8,7,2,7,'#ffd470');line(5,11,8,14,'#ffd470',2);line(8,14,11,11,'#ffd470',2);
    letters(d,17,7);
  });
  $('#depth').ariaLabel=d+' deep';
  badge($('#pause canvas'),22,22,scale,()=>{
    frame(22,22);box(7,6,3,10,cream);box(12,6,3,10,cream);
  });
  badge($('#sound canvas'),22,22,scale,()=>{
    frame(22,22);
    box(5,9,5,4,cream);
    for(let i=0;i<4;i++)box(7+i,9-i,1,4+i*2,cream);
    if(data.mute){line(13,9,16,12,cream);line(13,12,16,9,cream)}
    else{box(12,9,1,4,cream);box(15,8,1,6,cream);box(14,7,1,1,cream);box(14,14,1,1,cream)}
  });
  $('#sound').ariaLabel=data.mute?'Unmute':'Mute';
}
function hint(){
  $('#hint').hidden=started;
  if(started)return;
  badge($('#hint'),126,46,hudScale,()=>{
    const i=round(6*sin(clock*2.4));
    ctx.save();ctx.translate(0,24);frame(126,22);letters('HOLD & DRAG TO DIG',10,8);ctx.restore();
    for(const s of [-1,1]){
      const x=63+s*23;
      line(x,10,x+s*5,10,ink,4);
      line(x,11,x+s*5,11,'#ffd473',2);
      for(let j=0;j<5;j++){
        box(x+s*(6+j),6+j,1,12-2*j,ink);
        if(j<4)box(x+s*(6+j),8+j,1,8-2*j,'#ffd473');
      }
    }
    sprite(57+i,2,[
      '..kkkk........','..kwwk........','..kwwk........','..kwwk........','..kwwkkk......','..kwwkwwkkk...',
      '..kwwkwwkwwkk.','..kwwkwwkwwkwk','..kwwwwwwwwkwk','kkkwwwwwwwwwwk','kwwwwwwwwwwwwk',
      '.kwwwwwwwwwwwk','..kwwwwwwwwwsk','...kwwwwwwwssk','....kwwwwwssk.','....ksssssssk.','.....kkkkkkk..'
    ],{k:ink,w:cream,s:'#e79959'});
  });
}
const chestOffset=j=>j===0?65:round(sin(j*8)*62);
function treasures(left,top,callback){
  for(let i=floor((left-44)/88);i<=(left+W+44)/88;i++){
    for(let j=max(0,floor((top-76)/70));j<(top+H+10)/70;j++){
      const id=i+':'+j;
      if(taken.has(id))continue;
      const r=seed((i*74531+j*71579)^52914);
      let a=i*88+round(r(42))-21,b=44+j*70+round(r(30))-15,k=floor(r(4));
      if(j===0&&abs(i)<3){
        a=[-161,-62,7,72,166][i+2];b=[37,57,32,67,42][i+2];k=[1,0,1,2,0][i+2];
      }
      if(j===1&&abs(i)<3){
        a=[-189,-106,-51,45,130][i+2];b=[96,124,91,127,107][i+2];k=[2,1,3,0,3][i+2];
      }
      const row=max(0,round((b-111)/380));
      const delta=a-chestOffset(row);
      if(abs(b-111-row*380)<32&&abs(delta-round(delta/255)*255)<36)continue;
      callback(a,b,k,id);
    }
  }
  for(let j=max(0,floor((top-160)/380));j<=(top+H)/380;j++){
    const id='box'+j,b=111+380*j;
    const a=round(x/255)*255+chestOffset(j);
    for(let u=a-510;u<=a+510;u+=255){
      const key=id+':'+u;
      if(!taken.has(key))callback(u,b,-1,key);
    }
  }
}
// A glowbug points to the nearest unopened chest, even beyond the camera.
let bugX=0,bugY=0;
function firefly(){
  let distance=Infinity, target=0;
  const row=max(0,round((y-111)/380));
  for(let j=max(0,row-2);j<=row+2;j++){
    const offset=chestOffset(j);
    const col=round((x-offset)/255);
    for(let i=col-2;i<=col+2;i++){
      const u=i*255+offset, v=111+j*380;
      if(taken.has('box'+j+':'+u))continue;
      const dist=hypot(u-x,v-y);
      if(dist<distance){
        distance=dist;target=Math.atan2(v-y,u-x);
      }
    }
  }
  const t=reduce?0:clock;
  const a=x+bugX+sin(t*3)*2,b=y-14+bugY+cos(t*4)*2;
  light(a,b,14,'#ffca2870');
  if(sin(t*32)>-.25){box(a-3,b-2,2,2,cream);box(a+2,b-2,2,2,cream)}
  oval(a,b,2,2,'#ffaf20');box(a-1,b-1,3,2,'#fffba3');
  if(distance<Infinity){
    bugX+=(cos(target)*34-bugX)*.15;
    bugY+=(sin(target)*34-bugY)*.15;
  }
}
function draw(){
  let left=round(camX-W*.5),top=round(camY-H*.445);
  if(shake>0&&!reduce){left+=round(sin(clock*160)*shake);top+=round(cos(clock*124)*shake)}
  ctx.save();ctx.translate(-left,-top);
  if(top<0){
    ctx.drawImage(sky,left,-sky.height);
    for(let offset=round(x/820)*820-820;offset<x+1230;offset+=820){
      ctx.drawImage(decor,-410+offset,-90);
      for(let i=0;i<6;i++){
        const p=(clock*.32+i/6)%1;
        ctx.globalAlpha=.57*(1-p);
        oval(cabin+14+offset+sin(p*9)*4-p*11,-65-p*40,round(2+5*p),round(2+4*p),cream);
      }
      ctx.globalAlpha=1;
    }
    if(!reduce)for(let i=0;i<26;i++){
      const X=left+((i*51+sin(i*113)*33+100+clock*2)%W),Y=-7-abs(sin(i*17+clock*.14))*78;
      ctx.globalAlpha=.55+.44*sin(i*43+clock*2);
      light(X,Y,5,'#ffec5288');box(X,Y,1,1,'#ffffab');
    }
    ctx.globalAlpha=1;
  }
  for(let X=tileCoord(left);X<left+W;X+=TILE)
    for(let Y=max(tileCoord(top),0);Y<top+H;Y+=TILE)ctx.drawImage(tile(X,Y),X,Y);
  const shade=ctx.createRadialGradient(x,y-5,28,x,y-5,max(160,H*.81));
  shade.addColorStop(0,'#150e2100');shade.addColorStop(1,'#100b20b8');
  box(left,max(0,top),W,H,shade);
  treasures(left,top,(a,b,k)=>{
    if(k>=0)cluster(a,b,k,clock);
    else{
      light(a,b,30,'#ffae3947');chest(a,b);
      star(a+7,b-8,round(1.5+sin(clock*4)),cream);
    }
  });
  light(x,y-12,55,'#ffb34727');
  oval(x,y,12,2,'#180f21aa');
  if(data.score>=10)firefly();
  const swing=hit>0?-.25+hit*2:active?-1.45*(1-beat/.24):null;
  cat(x,y,clock,face,walk>0,swing,face<0?Math.atan2(sin(angle),-cos(angle)):angle);
  for(const o of particles){
    ctx.globalAlpha=min(1,o.life*6);
    if(o.shard!==undefined){
      const q=clamp(1-o.life/.36,0,1)**2;
      const a=o.x*(1-q)+x*q,b=o.y*(1-q)+(y-10)*q;
      gem(a,b,o.shard,.55);
    }
    else if(o.label)letters(o.label,o.x-5,o.y);
    else if(o.glint)star(o.x,o.y,round(o.life*5),o.c);
    else box(o.x,o.y,o.w,o.w,o.c);
  }
  ctx.globalAlpha=1;
  ctx.restore();
}


// Audio is unlocked by the first gesture. Each hit has one short transient,
// while gem and chest notes can ring over the next stroke.
let audio,bus,rustle;
function unlock(){
  if(data.mute)return;
  try{
    if(!audio){
      audio=new (window.AudioContext||window.webkitAudioContext)();
      bus=audio.createGain();bus.gain.value=.48;bus.connect(audio.destination);
      rustle=audio.createBuffer(1,round(audio.sampleRate*.13),audio.sampleRate);
      const samples=rustle.getChannelData(0);
      let last=0;
      for(let i=0;i<samples.length;i++){
        last=.65*last+.35*(2*Math.random()-1);
        samples[i]=last*(1-i/samples.length)**3;
      }
    }
    if(audio.state!=='running')audio.resume().catch(()=>{});
  }catch{}
}
function tone(f,end,dur,volume,delay=0,type='sine'){
  if(!bus||data.mute)return;
  const t=audio.currentTime+delay,o=audio.createOscillator(),g=audio.createGain();
  o.type=type; o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(end,t+dur);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(volume,t+.004);
  g.gain.exponentialRampToValueAtTime(.0001,t+dur);
  o.connect(g);g.connect(bus);o.start(t);o.stop(t+dur+.01);
}
function knock(){
  if(!bus||data.mute)return;
  const s=audio.createBufferSource();
  s.buffer=rustle;s.playbackRate.value=.76+Math.random()*.35;s.connect(bus);s.start();
  tone(230+Math.random()*40,65,.133,.39);
  tone(833+Math.random()*72,680,.046,.12,0,'triangle');
  tone(420,170,.046,.09,.05);
}
function chime(k){
  const notes=k<0?[523,659,784,988,1046,1568]:[[523,784],[659,988],[784,1175],[880,1318]][k];
  notes.forEach((n,i)=>{
    tone(n,n,.52,.19,i*.068);
    tone(n*2,n*2,.24,.04,i*.068);
  });
}
const names=['Honeycomb','Lucky clover','Moon shell','Wild berry','Sea star','Sunflower','Bluebell','Tiny crown','Heart of gold'];
function relic(i,x,y){
  const palette={k:ink,y:'#ffbd38',o:'#d1692b',w:cream,r:'#ee4c53',p:'#ff9379',a:'#5adeab',t:'#339078',l:'#a58afa',b:'#6356bb'};
  const rows=[
    ['..yyyyy..','.ywwyyyy.','yyyooyyyy','yyoyyoyyy','yoyyyyoyo','yyoyyoyyo','oyyooyyyo','.oyyyoyo.','..ooooo..'],
    ['.aaa.aaa.','awaaawaaa','aaataataa','.ataataa.','..taaat..','.aaaataa.','awaatataa','aaattataa','.tt..att.'],
    ['...www...','..wwppw..','.wwppplw.','wwpwlpplw','wpwppwlpl','lwpwpwpll','.lllppll.','..ppwpp..','..lllll..'],
    ['....t.aaa','....taat.','.tt.t....','..atttaa.','.prraprr.','pwwrrpwrp','prrrprrrr','.rrr.rrr.','..o...o..'],
    ['....p....','...pw....','...prr...','pppwwpppp','.pwpyprr.','..prrrr..','..pwprr..','.ppp.rrr.','.p.....r.'],
    ['..yy.yy..','.yyyooyy.','yyoookoyy','yyoookoyy','.yyoooyy.','..yy.yy..','.a..t..a.','..aatat..','....t....'],
    ['....aa...','..aat.t..','..t...t..','.wll..t..','.llb..t..','llblb.t.a','b.b.b.ta.','......t..','......t..'],
    ['....y....','y...w...y','wy.yyy.yw','ywyyyyywy','oyyyryyyo','.yoorooy.','.ywwyyyy.','.ooooooo.'],
    ['.yyy.yyy.','ywwwywwyy','ywwyyyyyy','yyyyyyyyo','oyyyyyyyo','.oyyyyyo.','..oyyyo..','...oyo...','....o....']
  ][i];
  sprite(x-4,y-4,rows,palette);
}
function announce(text,icon=-1){
  notice={text,icon,until:clock+2.5};
}
function burst(a,b,k){
  const isOre=k!==undefined;
  const colors=isOre?crystals[max(0,k)]:strata[layer(b)];
  const n=reduce?3:isOre?25:13;
  for(let i=0;i<n;i++){
    const t=Math.random()*2*PI, speed=25+Math.random()*70;
    particles.push({x:a,y:b,vx:speed*cos(t),vy:speed*sin(t)-30,life:.19+Math.random()*.29,
      c:colors[2+floor(Math.random()*3)],w:1+floor(Math.random()*3),glint:isOre&&i%2===0});
  }
}
function collect(a,b){
  treasures(a-W*.5,b-H*.5,(u,v,k,id)=>{
    if(hypot(a-u,b-v)>(k<0?34:29))return;
    taken.add(id);
    const points=k<0?10:k===3?3:k===2?2:1;
    if(data.score<10&&data.score+points>=10){
      bugX=u-x;bugY=v-y;
      guideAt=clock+(k<0?2.6:.2);
    }
    data.score+=points;
    burst(u,v,k);chime(k);
    if(!reduce)for(let j=0;j<5;j++){
      particles.push({x:u,y:v,vx:cos(j*1.256)*74,vy:sin(j*1.256)*65-47,life:.38+j*.046,shard:max(0,k)});
    }
    particles.push({x:u,y:v-7,vx:0,vy:-36,life:.85,label:'+'+points});
    if(k<0){
      const i=data.finds;
      data.finds++;
      if(i<9)announce(i===8?'SET COMPLETE':names[i].toUpperCase(),i);
      else announce('BONUS CRYSTALS');
    }
    hud();
  });
}

// The moving endpoint is always inside excavated ground. One accepted swing
// completes even if the finger lifts between contact and the next footfall.
let destX=x,destY=y,travel=0,axeAngle=angle;
const period=.24;
function strike(){
  if(pointer)pointer.struck=true;
  axeAngle=angle;
  const dx=cos(angle),dy=sin(angle),stride=16;
  const a=x+stride*(abs(dx)<.001?0:dx),b=max(0,y+stride*(abs(dy)<.001?0:dy));
  let cleared=false;
  if(y>0||b>0){
    if(y===0)carve(x,-8);
    cleared=carve(a,b-13);
  }
  destX=a;destY=b;travel=.18;beat=period;
  if(cleared){
    const u=a+dx*12,v=b-12+dy*13;
    knock();burst(u,v);hit=.135;shake=1.2;
    collect(a,b-11);
  }else tone(160,100,.075,.12);
}
function tick(dt){
  clock+=dt;
  if(clock>guideAt){
    if(notice?.until>clock)guideAt=notice.until;
    else{announce('FOLLOW THE GLOWBUG');guideAt=Infinity}
  }
  let dx=0,dy=1;
  if(pointer){
    dx=pointer.x-pointer.ox;dy=pointer.y-pointer.oy;
    if(hypot(dx,dy)<9){dx=0;dy=1}
  }else if(keys.size){
    dx=Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft'));
    dy=Number(keys.has('ArrowDown'))-Number(keys.has('ArrowUp'));
    if(!dx&&!dy)dy=1;
  }
  if(active){
    angle=Math.atan2(dy,dx);
    if(y===0&&dy<0&&dx!==0)angle=dx<0?PI:0;
    if(abs(cos(angle))>.08)face=cos(angle)>0?1:-1;
  }
  beat=max(0,beat-dt);hit=max(0,hit-dt);shake=max(0,shake-dt*17);
  if(active&&beat===0)strike();
  if(travel>0){
    const n=min(1,dt/travel);
    x+=(destX-x)*n;y+=(destY-y)*n;
    travel=max(0,travel-dt);
    data.deepest=max(data.deepest,floor(y/40));
    if(floor(y/40)!==lastDepth){
      lastDepth=floor(y/40);hud();
      if(lastDepth>0&&lastDepth%24===0)announce(['AMBER HOLLOW','MOONSTONE VEIN','JADE GROTTO'][layer(y)]);
    }
  }
  walk=travel;
  camX+=(x-camX)*(1-Math.exp(-dt*11));camY+=(y-camY)*(1-Math.exp(-dt*11));
  for(let i=particles.length-1;i>=0;i--){
    const p=particles[i];
    p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;
    if(!p.label)p.vy+=185*dt;
    if(p.life<=0)particles.splice(i,1);
  }
}
let lastDepth=floor(y/40),guideAt=Infinity;
function controls(){
  if(active){
    const dx=cos(angle),dy=sin(angle),a=x-camX+W*.5+dx*30,b=y-camY+H*.445-12+dy*30;
    ctx.globalAlpha=.85;
    for(const s of [-1,1]){
      line(a,b,a-dx*4+s*dy*4,b-dy*4-s*dx*4,ink,3);
      line(a+1,b+1,a+1-dx*4+s*dy*4,b+1-dy*4-s*dx*4,cream);
    }
    ctx.globalAlpha=1;
  }
  if(hit>0&&!reduce){
    const u=x-camX+W*.5,v=y-camY+H*.445-12;
    ctx.globalAlpha=hit/.135;
    for(let i=0;i<20;i++){
      const a=axeAngle-face*i*.071;
      box(u+cos(a)*22,v+sin(a)*22,i<10?2:1,i<10?2:1,cream);
    }
    ctx.globalAlpha=1;
  }
  if(notice&&clock<notice.until){
    const {text,icon}=notice,w=text.length*6+(icon>=0?26:14);
    ctx.save();ctx.translate(round((W-w)/2),round(H*.25));
    frame(w,21);letters(text,icon>=0?19:7,7);
    if(icon>=0)relic(icon,10,10);
    ctx.restore();
  }
}
function start(){
  if(!active){
    started=true;$('#hint').hidden=true;active=true;
    if(!beat)beat=.045;
    unlock();
  }
}
function release(){
  pointer=null;keys.clear();active=false;save();
}
screenCanvas.addEventListener('pointerdown',e=>{
  if(paused||pointer||e.button!==0)return;
  e.preventDefault();
  screenCanvas.setPointerCapture(e.pointerId);
  pointer={id:e.pointerId,x:e.clientX,y:e.clientY,ox:e.clientX,oy:e.clientY};
  start();
});
screenCanvas.addEventListener('pointermove',e=>{
  if(e.pointerId!==pointer?.id)return;
  const p=pointer;
  p.x=e.clientX;p.y=e.clientY;
  const dx=p.x-p.ox,dy=p.y-p.oy,d=hypot(dx,dy);
  if(d>46){p.ox=p.x-dx*46/d;p.oy=p.y-dy*46/d}
});
for(const end of ['pointerup','pointercancel','lostpointercapture']){
  screenCanvas.addEventListener(end,e=>{
    if(e.pointerId!==pointer?.id)return;
    if(end==='pointerup'&&!pointer.struck&&travel===0){
      const dx=pointer.x-pointer.ox,dy=pointer.y-pointer.oy;
      angle=hypot(dx,dy)<9?PI/2:Math.atan2(dy,dx);
      strike();
    }
    release();
  });
}
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'){paused?resume():menu(false);return}
  if(!paused&&e.key.startsWith('Arrow')){
    e.preventDefault();keys.add(e.key);start();
  }
});
window.addEventListener('keyup',e=>{
  if(keys.delete(e.key)&&!keys.size&&!pointer)release();
});
function menu(album){
  release();paused=true;
  if(bus)bus.gain.value=0;
  $('#panel').hidden=false;
  $('header').inert=true;
  const title=album?'KEEPSAKES':'PEBBLEPAWS';
  badge($('#title'),title.length*6,7,4,()=>letters(title,0,0,'#ffdd84'));
  $('#title').ariaLabel=title;
  $('#stats').textContent='Best depth '+data.deepest+' m  ·  '+data.score+' crystals  ·  '+min(9,data.finds)+'/9 found';
  $('#grid').hidden=!album;
  $('#home').hidden=album||(!x&&!y);
  $('#grid').replaceChildren();
  $('#detail').textContent=album?(data.finds>=9?'All nine keepsakes found!':'Dig up chests to find all nine keepsakes.'):'Hold anywhere to dig down. Drag to steer in any direction. Lift to rest. '+(data.score<10?'Collect 10 crystals to meet a glowbug.':'Your glowbug points toward the nearest chest.');
  if(album)for(let i=0;i<9;i++){
    const b=document.createElement('button'),c=buffer(15,15);
    const found=data.finds>i;
    badge(c,15,15,2.75,()=>found?relic(i,7,7):letters('?',5,4,'#886171'));
    b.ariaLabel=found?names[i]:'Undiscovered keepsake';
    b.append(c);$('#grid').append(b);
    b.onclick=()=>{
      $('#grid .current')?.classList.remove('current');b.classList.add('current');
      $('#detail').textContent=found?names[i]:'Find another sparkling chest to unlock a keepsake.';
    };
  }
  $('#resume').focus({preventScroll:true});
}
function resume(){
  $('#panel').hidden=true;paused=false;
  $('header').inert=false;
  if(bus)bus.gain.value=data.mute?0:.48;
}
$('#home').onclick=()=>{
  x=y=camX=camY=destX=destY=travel=hit=beat=shake=lastDepth=0;
  particles=[];notice=null;hud();save();resume();
};
$('#album').onclick=()=>menu(true);
$('#pause').onclick=()=>menu(false);
$('#resume').onclick=resume;
$('#panel').onclick=e=>{if(e.target===$('#panel'))resume()};
$('#sound').onclick=()=>{
  data.mute=!data.mute;
  unlock();
  if(bus)bus.gain.value=data.mute?0:.48;
  if(!data.mute)chime(1);
  hud();save();
};
window.addEventListener('resize',resize);
window.addEventListener('blur',release);
window.addEventListener('pagehide',release);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){release();if(audio)audio.suspend().catch(()=>{})}
});
let last=performance.now(),accum=0,nextSave=5;
function loop(now){
  if(!paused&&!active&&!travel&&!particles.length&&now-last<30){requestAnimationFrame(loop);return}
  const frame=clamp((now-last)/1000,0,.08);
  last=now;
  if(!paused){
    accum+=frame;
    while(accum>=1/120){tick(1/120);accum-=1/120}
    if(clock>=nextSave){nextSave=clock+5;if(active)save()}
    draw();controls();
    if(!started&&!reduce&&floor(clock*12)!==floor((clock-frame)*12))hint();
  }
  requestAnimationFrame(loop);
}
resize();requestAnimationFrame(loop);
