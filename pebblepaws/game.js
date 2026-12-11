'use strict';
const $=s=>document.querySelector(s);
const screenCanvas=$('#game');
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const slot='pebblepaws-v1';
let data={x:0,y:0,score:0,deepest:0,finds:0,dug:[],taken:[],mute:false};
try{ Object.assign(data,JSON.parse(localStorage.getItem(slot))); }catch{}
let {x,y}=data, taken=new Set(data.taken);
let W,H,hudScale;
let camX=x,camY=y,face=1,clock=0,paused=false,started=data.dug.length>0;
let beat=0,angle=PI/2,active=false,hit=0,shake=0,walk=0;
let pointer=null,keys=new Set(),particles=[],notice=null;
function save(){
  data.x=round(destX);data.y=round(destY);
  data.deepest=max(data.deepest,floor(destY/40));data.taken=Array.from(taken);
  try{localStorage.setItem(slot,JSON.stringify(data))}catch{}
}
for(let i=0;i<data.dug.length;i+=2)registerCut(data.dug[i],data.dug[i+1]);
function resize(){
  const zoom=clamp(max(innerWidth/530,min(innerHeight/273,innerWidth/198)),1.4,6);
  W=screenCanvas.width=round(innerWidth/zoom);
  H=screenCanvas.height=round(innerHeight/zoom);
  ctx=screenCanvas.getContext('2d',{alpha:false});ctx.imageSmoothingEnabled=false;
  hudScale=clamp(innerWidth/204,1.65,2.25);
  hud();hint();
  if(paused)draw();
}
function hud(){
  const sc=String(data.score),d=floor(y/40)+'m';
  badge($('#score'),20+sc.length*6,18,hudScale,()=>{
    light(8,9,9,'#ffb32650');gem(8,9,0);letters(sc,18,5,'#ffdda3');
  });
  $('#album').ariaLabel=sc+' crystals and '+min(9,data.finds)+' keepsakes';
  badge($('#depth'),d.length*6+12,16,hudScale,()=>{
    line(1,6,4,9,'#aa877f');line(4,9,7,6,'#aa877f');letters(d,12,4,'#e4c7bc');
  });
  $('#depth').ariaLabel=d+' deep';
  badge($('#pause canvas'),18,18,hudScale,()=>{
    box(5,4,2,9,'#e4c7bc');box(10,4,2,9,'#e4c7bc');
  });
  $('#sound').textContent=data.mute?'Sound off':'Sound on';
}
function hint(){
  $('#hint').hidden=started;
  if(started)return;
  badge($('#hint'),132,28,hudScale,()=>{
    const shift=round(7*sin(clock*2));
    for(let i=-22;i<=22;i+=4)box(66+i,6,1,1,'#76504c');
    for(const s of [-1,1]){
      line(66+s*22,6,66+s*19,3,'#d08b67');
      line(66+s*22,6,66+s*19,9,'#d08b67');
    }
    light(66+shift,6,7,'#ffbe5ca1');star(66+shift,6,3,'#ffdd93');
    letters('HOLD & DRAG TO DIG',12,18,'#e1b7a4');
  });
}
const chestOffset=j=>j===0?65:round(sin(j*8)*62);
function treasures(a,b,callback){
  // Existing finds keep their save IDs. Extra small seams branch from the first shaft.
  const offer=(u,v,k,id)=>{
    if(taken.has(id))return;
    const dist=hypot(a-u,b-v);
    if(dist>76)return;
    const cover=rockDepth(u,v);
    if(cover>=14)return;
    callback(u,v,k,id,clamp((14-cover)/7,0,1)*clamp((76-dist)/26,0,1));
  };
  for(let i=round(a/88)-2;i<=round(a/88)+2;i++){
    for(let j=max(0,floor(b/70)-2);j<=floor(b/70)+1;j++){
      const r=seed((i*74531+j*71579)^52914);
      let u=i*88+round(r(42))-21,v=44+j*70+round(r(30))-15;
      if(j===0&&i===0){u=10;v=6}
      if(j===0&&i===1){u=61;v=36}
      if(j===0&&i===-1){u=-69;v=22}
      const row=max(0,round((v-111)/380)),delta=u-chestOffset(row);
      if(abs(v-111-row*380)<28&&abs(delta-round(delta/255)*255)<32)continue;
      const k=r()<.65?0:1+floor(r(3));
      const id=i+':'+j;
      offer(u,v,k,id);
      if(j>0&&r()<.55)offer(u+(r()<.5?-15:15),v+13,k,'vein'+id);
    }
  }
  for(const [u,v,k] of [[-12,43,0],[11,56,0],[27,78,1],[-33,102,0],[-25,119,0],[20,153,2]])
    offer(u,v,k,'camp'+v);
  const row=round((b-111)/380);
  if(row>=0){
    const offset=chestOffset(row),u=round((a-offset)/255)*255+offset;
    offer(u,111+380*row,-1,'box'+row+':'+u);
  }
}
function firefly(t){
  const row=max(0,round((y-111)/380)),offset=chestOffset(row);
  const u=round((x-offset)/255)*255+offset,v=111+380*row;
  const near=hypot(x-u,y-v)<94&&!taken.has('box'+row+':'+u);
  const direction=near?Math.atan2(v-y,u-x):t*.95;
  const a=x+cos(direction)*(near?26:16),b=y-15+sin(direction)*(near?26:10)+sin(t*4)*2;
  light(a,b,near?12:6,'#ffb32c76');
  if(near)star(a,b,1,'#fff5a9');else box(a,b,2,2,'#ffdb77');
}
function draw(){
  const left=round(camX-W*.5+(!reduce?sin(clock*172)*shake:0));
  const top=round(camY-H*.53+(!reduce?cos(clock*127)*shake:0));
  const t=reduce?0:clock;
  ctx.save();ctx.translate(-left,-top);
  cavern(left,top,W,H);
  if(top<0)entrance(left,left+W,t);
  // A tight pool of lamplight. The far end of an old tunnel falls back into shadow.
  const shade=ctx.createRadialGradient(x,y-14,31,x,y-14,174);
  shade.addColorStop(0,'#03030700');shade.addColorStop(.6,'#03030766');shade.addColorStop(1,'#030307ed');
  box(left,top,W,H,shade);
  light(x,y-14,60,'#e9742828');light(x+face*7,y-17,27,'#ff9f2a22');
  treasures(x,y-10,(a,b,k,id,alpha)=>{
    ctx.globalAlpha=alpha;
    if(k>=0)cluster(a,b,k,t);
    else{
      light(a,b,22,'#ffae3947');chest(a,b);
      star(a+7,b-8,round(1.5+sin(t*4)),cream);
    }
  });
  ctx.globalAlpha=1;
  if(data.score>=10)firefly(t);
  if(fracture)drawCracks(fracture);
  if(ground<=13)oval(x,y+ground,10,1,'#0c0914ba');
  const direction=hit>0?axeAngle:angle;
  const local=face<0?Math.atan2(sin(direction),-cos(direction)):direction;
  const windup=clamp(beat/.12,0,1);
  const swing=hit>0 ? .2*sin(hit*20) : active ? -2.65*sin(windup*PI) : null;
  const kick=reduce?0:hit*16;
  cat(x-cos(direction)*kick,y+stance-sin(direction)*kick,t,face,walk>0,swing,local);
  effects();
  ctx.restore();
}
function drawCracks(f){
  const r=seed(f.seed);
  for(let j=0;j<4;j++){
    let a=f.x,b=f.y;
    const dir=f.angle+(j-1.5)*.9;
    for(let i=0;i<4;i++){
      const u=a+cos(dir)*3+r(5)-2.5,v=b+sin(dir)*3+r(5)-2.5;
      line(a,b,u,v,hit>.06?'#fff4bb':'#e69269');
      a=u;b=v;
    }
  }
}
function effects(){
  if(active||hit>0){
    const u=x+cos(angle)*18,v=y-10+sin(angle)*18;
    const phase=reduce?0:clock*1.7;
    ctx.globalAlpha=.48;
    for(let i=0;i<20;i++){
      const a=i*PI/10+phase;
      line(u+cos(a)*15,v+sin(a)*15,u+cos(a+.13)*15,v+sin(a+.13)*15,'#ffebc5');
    }
    ctx.globalAlpha=1;
  }
  if(hit>0&&!reduce){
    const life=hit/.155;
    ctx.globalAlpha=life;
    light(impactX,impactY,24,'#ff9236ae');
    for(let i=0;i<28;i++){
      const a=axeAngle-face*(i*.06-.32);
      const w=round(1+(28-i)*.11);
      box(x+cos(a)*20-w*.5,y-10+sin(a)*20-w*.5,w,w,i<17?'#fffce8':'#ffb356');
    }
    star(impactX,impactY,round(life*6),'#ffffff');
  }
  ctx.globalAlpha=1;
  for(const o of particles){
    ctx.globalAlpha=min(1,o.life*7);
    if(o.shard!==undefined){
      const q=clamp(1-o.life/.44,0,1)**2;
      const a=o.x*(1-q)+x*q,b=o.y*(1-q)+(y-13)*q;
      const p=crystals[o.shard];
      light(a,b,8,p[0]+'99');
      box(a-2,b-1,5,4,p[2]);box(a-1,b-2,3,4,p[3]);box(a-1,b-2,2,2,cream);
    }else if(o.glint)star(o.x,o.y,round(o.life*5),o.c);
    else box(o.x,o.y,o.w,o.w,o.c);
  }
  ctx.globalAlpha=1;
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
// Short, dry pick taps, a lower fracture and a scattering of little stones.
function noiseHit(rate,volume,delay=0){
  if(!bus||data.mute)return;
  const source=audio.createBufferSource(),level=audio.createGain();
  level.gain.value=volume;source.buffer=rustle;source.playbackRate.value=rate;
  source.connect(level);level.connect(bus);source.start(audio.currentTime+delay);
}
function knock(broken,ore){
  const f=.94+Math.random()*.11;
  noiseHit(2.7,.38);
  tone(350*f,135,.09,.34,0,'triangle');
  tone(1100*f,1070*f,.101,.10);
  tone(1950*f,1850*f,.043,.044);
  if(!broken)return;
  noiseHit(.8,.5);
  tone(165*f,55,.196,.55);
  for(let i=0;i<(ore?12:5);i++){
    const d=.02+i*(ore ? .034 : .028)+Math.random()*.024;
    const pitch=160+Math.random()*310;
    noiseHit(1+Math.random(),.115,d);
    tone(pitch*1.5,pitch*.72,.08,.185,d,'triangle');
  }
}
function chime(k){
  const notes=k<0?[523,659,784,1046]:[[880,1175],[659,988],[784,1175],[880,1318]][k];
  notes.forEach((n,i)=>{
    tone(n,n,.28,.08,i*.08+.04);
    tone(n*2,n*2,.13,.025,i*.08+.04);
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
  const ore=k!==undefined;
  const colors=ore?crystals[max(0,k)]:stone[layer(b)];
  const n=reduce?3:ore?22:12;
  for(let i=0;i<n;i++){
    const t=Math.random()*2*PI, speed=22+Math.random()*75;
    particles.push({x:a,y:b,vx:speed*cos(t),vy:speed*sin(t)-36,life:.15+Math.random()*.29,
      c:colors[2+floor(Math.random()*(ore?3:5))],w:1+floor(Math.random()*3),glint:ore&&i%2===0});
  }
}
function collect(a,b){
  let ore=false;
  treasures(a,b,(u,v,k,id)=>{
    if(hypot(a-u,b-v)>(k<0?22:18))return;
    taken.add(id);ore=true;
    data.score+=k<0?10:k===3?3:k===2?2:1;
    burst(u,v,k);chime(k);
    if(!reduce)for(let j=0;j<8;j++){
      particles.push({x:u,y:v,vx:cos(j*PI/4)*84,vy:sin(j*PI/4)*68-65,life:.44+j*.039,shard:max(0,k)});
    }
    if(k<0){
      const i=data.finds++;
      if(i<9)announce(i===8?'SET COMPLETE':names[i].toUpperCase(),i);
      else announce('BONUS CRYSTALS');
    }
    hud();
  });
  return ore;
}

// A weak seam yields at once. Harder pockets show cracks before breaking.
// Turning away drops the old contact without committing a step in that direction.
let destX=x,destY=y,travel=0,axeAngle=angle;
let fracture=null,impactX=x,impactY=y;
let ground=null,stance=0;
// Settle onto the newly opened ledge. Keep the pick target in world space
// so landing and recoil cannot pull the next stroke away from the thumb.
function settle(dt){
  if(travel>0||ground===null||walk>0){
    ground=0;
    while(ground<=13&&rockDepth(x,y+ground)<0)ground++;
  }
  const target=ground<=13?min(ground,10):0;
  stance+=(target-stance)*(1-Math.exp(-dt*(target<stance?28:15)));
}

const period=.275;
function strike(){
  if(pointer)pointer.struck=true;
  axeAngle=angle;
  const dx=abs(cos(angle))<.001?0:cos(angle),dy=abs(sin(angle))<.001?0:sin(angle);
  const step=11;
  const a=x+step*dx,b=max(0,y+step*dy);
  impactX=round(x+dx*19);impactY=round(y-10+dy*19);
  const blocked=(y>0||b>0)&&rockDepth(a,b-10)>-14;
  beat=period;
  if(blocked){
    hit=.155;
    let hard=(y===0&&dy>.4)||noise(impactX,impactY,23)>.56;
    treasures(x,y-10,(u,v,k)=>{
      if(hypot(a-u,b-10)<=(k<0?22:18))hard=true;
    });
    const cracked=fracture&&hypot(impactX-fracture.x,impactY-fracture.y)<16;
    if(hard&&!cracked){
      fracture={x:impactX,y:impactY,angle,seed:round(clock*777)};
      shake=1;knock(false,false);burst(impactX,impactY);
      return;
    }
    if(y===0)carve(x,-9);
    carve(a,b-10);
    const ore=collect(a,b-10);
    knock(true,ore);burst(impactX,impactY);
    shake=ore?2.5:1.8;
  }else{
    beat=.145;if(y>0)collect(a,b-10);
    tone(170,96,.08,.087);
  }
  fracture=null;destX=a;destY=b;
  travel=blocked ? .174 : .136;
}

function tick(dt){
  clock+=dt;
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
  settle(dt);
  walk=travel;
  camX+=(x-camX)*(1-Math.exp(-dt*11));camY+=(y-camY)*(1-Math.exp(-dt*11));
  for(let i=particles.length-1;i>=0;i--){
    const p=particles[i];
    p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;
    p.vy+=185*dt;
    if(p.life<=0)particles.splice(i,1);
  }
}
let lastDepth=floor(y/40);
function controls(){
  if(notice&&clock<notice.until){
    const {text,icon}=notice,w=text.length*6+(icon>=0?15:0);
    ctx.save();ctx.translate(round((W-w)/2),round(H*.23));
    ctx.globalAlpha=min(1,(notice.until-clock)*3);
    box(-4,0,w+8,17,'#090612c7');
    letters(text,icon>=0?15:0,5,'#ffdfac');
    if(icon>=0)relic(icon,6,8);
    ctx.restore();
  }
}
function start(){
  if(!active){
    started=true;$('#hint').hidden=true;active=true;
    if(!beat)beat=.078;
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
    if(end==='pointerup'&&!pointer.struck&&travel===0&&beat<=.08){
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
  $('#sound').hidden=album;
  $('#home').hidden=album||(!x&&!y);
  $('#grid').replaceChildren();
  $('#detail').textContent=album?(data.finds>=9?'All nine keepsakes found!':'Dig up chests to find all nine keepsakes.'):'Hold to dig. Drag to steer. Keep striking cracked rock to break through. '+(data.score<10?'Collect 10 crystals to meet a glowbug.':'Your glowbug brightens near buried chests.');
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
  ground=stance=0;particles=[];notice=fracture=null;hud();save();resume();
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
