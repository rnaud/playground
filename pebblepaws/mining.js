'use strict';
const upgrades=[
 ['Echo Pick','Every fifth strike sends a shockwave through rock.'],
 ['Golden Touch','Turn an occasional patch of ordinary stone into gold.'],
 ['Mole Companion','A friendly mole digs a tunnel beside yours.'],
 ['Crystal Resonance','Shatter nearby crystal clusters in a wider chain.'],
 ['Fortune Lantern','Find rare veins and hidden rooms from farther away.'],
 ['Earthworm','Burrow through soft ground in a single long sweep.']
];
const ability=i=>data.traits[i];
const rings=[],chains=[];
let boost=0,mole=null,drift=null,offerAt=Infinity;
const matter=[
  {name:'loam',color:'#c67540',beats:1,pitch:165},
  {name:'slate',color:'#9980a0',beats:3,pitch:410},
  {name:'crystal',color:'#c990ff',beats:2,pitch:960},
  {name:'limestone',color:'#68bdd9',beats:2,pitch:560},
  {name:'amber',color:'#ffb740',beats:2,pitch:270}
];
function material(a,b){
  const n=noise(a*1.4,b,35);
  if(n<.36)return 0;
  if(n>.79)return 1;
  return [4,3,2,1,2][layer(b)];
}
function zoneDecor(left,top,t){
  // Scatter details on exposed rock only. Deterministic seeds keep them still.
  for(let i=floor(left/26);i<=(left+W)/26;i++)for(let j=max(1,floor(top/24));j<=(top+H)/24;j++){
    const a=i*26+round(hash(i,j)*21),b=j*24+round(hash(j,i)*17),d=rockDepth(a,b);
    if(d<0||d>7||hypot(a-x,b-y)>145)continue;
    const z=layer(b);
    if(z===0){
      for(let k=0;k<4;k++)line(a+k*2,b+k*2,a+k*2+2,b+k*2+sin(k)*4,'#a36147');
      if(hash(j,i)<.26)caps(a,b,4,0);
    }else if(z===1){
      box(a,b,2,4,'#74c1e0');box(a,b+(t*12+a%6+8)%10,1,2,'#b1f1fd');
    }else if(z===2)crystalSpire(a,b,8,2,3,.25);
    else if(z===3){
      box(a-4,b-2,8,5,'#7d5844');box(a-3,b-1,6,1,'#e9bf67');box(a-1,b,1,2,'#e9bf67');
    }else{
      light(a,b,8,'#46dfa374');box(a,b,2,2,'#99ffd8');box(a+sin(t)*2,b-4,1,1,'#ffb1b5');
    }
  }
}
// Only bonus gold is at stake. Ordinary pickups always go straight to the pouch.
const starValues=[2,5,10,18,30];
let streak=0,starMessage=null;
const starTime=()=>data.weakTip ? .86 : 1.36;
function onStar(dir){
  // Arrow keys only aim in 45 degree increments.
  const radius=(!pointer&&keys.size?6.5:5)+data.gear[2]*.7;
  return hypot(x+19*cos(dir)-fracture.u,y-10+19*sin(dir)-fracture.v)<radius;
}
function bankStars(){
  if(!streak)return;
  const amount=starValues[streak-1];
  data.score+=amount;
  streak=0;hud();
  starMessage={label:'BANKED +'+amount+' GOLD',until:clock+1.45};
  tone(784,784,.21,.12);tone(1175,1175,.28,.09,.08);
  save();
}
function scoreStar(hit){
  if(hit){
    streak++;
    starMessage=null;
    tone(440*2**(streak/5),880,.18,.16);
    if(streak===starValues.length)bankStars();
  }else if(streak){
    streak=0;
    starMessage={label:'STREAK ENDED',until:clock+1.15};
    tone(392,262,.19,.09);
  }
}
function streakDisplay(){
  const ready=fracture?.weak;
  const text=streak?'LIFT TO BANK +'+starValues[streak-1]:
    ready?(pointer?'DRAG TO THE STAR':'AIM AT THE STAR'):starMessage?.until>clock?starMessage.label:'';
  if(!text)return;
  const a=round((W-text.length*6)/2),b=round(H*.32);
  box(a-6,b-5,text.length*6+11,streak?26:17,'#130e1de8');
  letters(text,a,b,'#ffe699');
  if(streak)for(let i=0;i<5;i++)star(W/2+(i-2)*10,b+14,2,i<streak?'#ffcc54':'#705359');
}
function hintWeak(f){
  const aimed=onStar(angle),color=aimed?'#9dffb2':'#ffe65a';
  light(f.u,f.v,13,aimed?'#70ffa9b0':'#ffb334b0');
  oval(f.u,f.v,9,9,'#180e22eb');
  const remaining=clamp(beat/f.window,0,1);
  if(active)for(let i=0;i<remaining*24;i++){
    const a=i*PI/12-PI/2;
    box(f.u+cos(a)*8,f.v+sin(a)*8,1,1,color);
  }
  // A five-point star, distinct from the little four-way ore glints.
  const rows=[0,0,1,5,4,3,2,3,3];
  for(let i=0;i<rows.length;i++){
    const r=rows[i];
    box(f.u-r,f.v-5+i,r*2+1,1,color);
  }
  box(f.u-1,f.v+3,3,1,'#180e22');
  box(f.u-1,f.v-2,2,2,cream);
}
function oreBurst(a,b,k,count=12,delay=0){
  if(reduce)return;
  for(let j=0;j<count&&particles.length<240;j++){
    const dir=j*2.4,vel=42+Math.random()*65;
    const life=.77+Math.random()*.48;
    particles.push({x:a,y:b,vx:cos(dir)*vel,vy:sin(dir)*vel-58,life,age:-delay,shard:k,});
  }
}
function updateDust(dt){
  for(let i=particles.length-1;i>=0;i--){
    const p=particles[i];
    if(p.age!==undefined){
      p.age+=dt;
      if(p.age<0)continue;
    }
    p.life-=dt;
    if(p.life<=0){particles.splice(i,1);continue}
    const gem=p.shard!==undefined;
    if(gem&&p.life<.52){
      // Curl into the satchel after the initial scatter.
      const d=clamp(p.life/.52,0,1);
      const a=x+cos(p.age*12)*d*13,b=y-10+sin(p.age*12)*d*13;
      p.x+=(a-p.x)*dt*12;p.y+=(b-p.y)*dt*12;
      continue;
    }
    let u=p.x+p.vx*dt,v=p.y+p.vy*dt;
    if(gem&&p.age>.075&&rockDepth(u,v)>0&&rockDepth(p.x,p.y)<=0){
      if(rockDepth(u,p.y)>0){p.vx*=-.65;u=p.x}
      else{p.vy*=-.57;v=p.y}
    }
    p.x=u;p.y=v;p.vy+=(gem?265:190)*dt;
  }
}
function pulse(a,b,size,tint){
  rings.push({a,b,tint,time:clock,size});
}
function waveArt(){
  for(const r of rings){
    const p=(clock-r.time)/.52;
    if(p>1||p<0||reduce)continue;
    const rad=r.size*Math.sqrt(p);
    ctx.globalAlpha=(1-p)*.8;
    for(let i=0;i<58;i++)box(r.a+cos(i*.1083)*rad,r.b+sin(i*.1083)*rad,2,1,r.tint);
  }
  ctx.globalAlpha=1;
  if(mole&&clock<mole.until){
    const {u,v}=mole;
    oval(u,v,7,5,'#64435a');oval(u+2,v,5,4,'#a57068');
    box(u+1,v-2,2,2,ink);box(u+6,v-1,3,2,'#ffafa0');
    box(u-4,v+3,4,2,cream);box(u+2,v+3,4,2,cream);
    if(sin(clock*22)>0)box(u-7,v+3,2,2,'#de915a');
  }
  if(drift&&clock<drift.until){
    for(let i=0;i<6;i++)oval(drift.a-i*drift.dx*3,drift.b-i*drift.dy*3+sin(i+clock*17)*2,2,2,i%2?'#f3866a':'#ffd39a');
  }
}
// A chain reserves its rewards immediately, so a save mid-animation neither
// loses the ore nor lets it pay twice. Only bursts and notes are staggered.
function harvest(u,v,k,id,delay=0){
  if(taken.has(id))return;
  taken.add(id);
  const gold=k===0||k<0;
  data.score+=k<0?10:gold?3:2+k;
  if(k>0)data.gems[k-1]++;
  if(k<0){
    const i=data.finds++;
    if(i<9)announce(i===8?'SET COMPLETE':names[i].toUpperCase(),i);
    else announce('BONUS GOLD');
  }
  if(k>=0&&v>11){carve(u,v);revealRoom(u,v)}
  chains.push({u,v,k,at:clock+delay});
}
function collect(a,b,reach=18){
  const targets=[];
  deposits(a,b,(u,v,k,id)=>{
    if(hypot(a-u,b-v)<=reach+(k<0?4:0)&&rockDepth(u,v)<14)targets.push({u,v,k,id});
  });
  if(!targets.length)return false;
  const queue=targets.slice();
  for(let i=0;i<queue.length&&i<16;i++){
    const {u,v,k,id}=queue[i];
    harvest(u,v,k,id,i*.067);
    if(k<0)continue;
    const range=k===0?22:25+ability(3)*14;
    deposits(u,v,(x,y,t,key)=>{
      if(t<0||((k===0)!==(t===0)))return;
      if(hypot(x-u,y-v)<=range&&!queue.some(it=>it.id===key))queue.push({u:x,v:y,k:t,id:key});
    });
  }
  hud();return true;
}
let nextNote=0;
function payout(){
  for(let i=chains.length-1;i>=0;i--){
    const {u,v,k,at}=chains[i];
    if(at>clock)continue;
    chains.splice(i,1);
    burst(u,v,k);
    if(k<0||clock>=nextNote){chime(k);nextNote=clock+.06}
    oreBurst(u,v,max(0,k),k===0?25:13);
    pulse(u,v,27,crystals[max(k,0)][3]);
  }
  while(rings.length&&clock-rings[0].time>.55)rings.shift();
}
function tunnel(a,b){
  if(b<-8)return false;
  const dug=carve(a,b);
  if(dug){revealRoom(a,b);collect(a,b)}
  return dug;
}
function shaft(a,b,count,dx,dy){
  for(let j=1;j<=count;j++)tunnel(a+j*12*dx,b+j*12*dy);
}
function visitRooms(){
  if(y<90)return;
  nearby(x,y,q=>{
    if(!rooms.has(q.id)||data.claimed.includes(q.id))return;
    if(hypot(x-q.a,y-10-(q.b+16))>30)return;
    data.claimed.push(q.id);
    const k=q.kind;
    data.gifts[k]++;
    data.score+=8;
    pulse(q.a,q.b,76,kinds[k].tint);
    chime(-1);oreBurst(q.a,q.b+16,0,18);
    if(k===3){
      for(let i=0;i<9;i++){
        const a=q.a+(i-4)*14,b=q.b+q.ry-12-abs(i-4)*3;
        harvest(a,b,3,'geode'+q.id+'#'+i,i*.09);
      }
    }
    if(k===0||k===6){
      for(let j=-1;j<=1;j++)shaft(q.a,q.b+q.ry,5,j*.74,.9);
    }
    if(k===1||k===4)boost=clock+12;
    if(k===5){
      shaft(q.a,q.b+q.ry,7,0,1);
      for(let j=0;j<6;j++)harvest(q.a,q.b+q.ry+j*13,0,'seal'+q.id+'#'+j,.08*j);
    }
    announce(['MOTH RESCUED','SPRITE RESCUED','FOSSIL FOUND','GEODE BURST','LIFT BOOST','GIANT AWAKENS','SPORELING HOME'][k]);
    hud();save();
  });
}
function bonusCut(a,b,dx,dy,m,perfect){
  if(perfect){
    pulse(a,b,35,'#ffed94');
    tone(895,1175,.18,.15);
    shaft(a,b,2,dx,dy);
  }
  if(ability(1)&&hash(a|0,b|0)<.12*ability(1)){
    data.score+=4;oreBurst(a,b,0,16);chime(0);hud();
  }
  if(ability(2)){
    const u=round(a+dy*43),v=round(b-dx*43);
    if(v>0){
      tunnel(u,v);mole={u,v,until:clock+1.25};
      if(ability(2)>1)shaft(u,v,ability(2)-1,dx,dy);
    }
  }
  if(ability(5)&&m===0){
    const count=2+ability(5);
    shaft(a,b,count,dx,dy);
    drift={a:a+dx*count*12,b:b+dy*count*12,dx,dy,until:clock+.55};
  }
}
function shockwave(a,b){
  const power=ability(0);
  if(!power||data.strikes%5!==0)return;
  pulse(a,b,52+power*8,'#ffdd90');tone(165,39,.43,.43);
  for(let j=0;j<10;j++){
    const dir=j*PI/5;
    tunnel(round(a+cos(dir)*(22+6*power)),round(b+sin(dir)*(22+6*power)));
  }
}
function strike(){
  if(pointer)pointer.struck=true;
  axeAngle=angle;
  const dx=abs(cos(angle))<.001?0:cos(angle),dy=abs(sin(angle))<.001?0:sin(angle);
  const step=11+data.gear[0]+(boost>clock?3:0);
  const a=x+step*dx,b=max(0,y+step*dy);
  impactX=round(x+dx*19);impactY=round(y-10+dy*19);
  const blocked=(y>0||b>0)&&rockDepth(a,b-10)>-14;
  const m=material(impactX,impactY),mat=matter[m];
  beat=period-data.gear[0]*.017-(boost>clock ? .064 : 0);
  const perfect=!!(fracture?.weak&&onStar(angle));
  if(fracture?.weak){
    scoreStar(perfect);
    fracture.weak=false;
    data.weakTip=true;
  }
  if(blocked){
    hit=.155;data.strikes++;
    let hardness=mat.beats;
    treasures(x,y-10,(u,v,k)=>{
      if(hypot(a-u,b-10)<=(k<0?22:18))hardness=max(2,hardness);
    });
    if(y===0)hardness=2;
    const same=fracture&&hypot(impactX-fracture.x,impactY-fracture.y)<16;
    const count=same?fracture.count+1:1;
    const f=mat.pitch;
    tone(f*1.3,f,.13,.125,0,m===2?'sine':'triangle');
    noiseHit(m===0 ? .53 : 1.4,.1);
    if(count<hardness&&!perfect){
      if(!same){
        const dir=angle+(hash(impactX,impactY)<.5?1:-1)*.46;
        fracture={x:impactX,y:impactY,angle,seed:round(clock*777),count,
          weak:y>0&&(!data.weakTip||m===1||data.strikes%3===0),u:x+19*cos(dir),v:y-10+19*sin(dir)};
        if(fracture.weak){
          fracture.shown=clock;
          fracture.window=beat=starTime();
          tone(988,988,.14,.08);
        }
      }else fracture.count=count;
      shake=1;knock(false,false);burst(impactX,impactY,undefined,m);
      shockwave(impactX,impactY);
      return;
    }
    if(y===0)carve(x,-9);
    carve(a,b-10);revealRoom(a,b-10);
    const ore=collect(a,b-10);
    knock(true,ore);burst(impactX,impactY,undefined,m);
    const hollow=hiddenNearby(a,b);
    if(hollow&&roomDistance(hollow,a,b)<47)tone(202,114,.48,.25);
    shake=ore?2.5:1.8;
    data.breaks++;
    bonusCut(a,b-10,dx,dy,m,perfect);
    shockwave(a,b-10);
    if(data.breaks>=data.nextChoice&&!data.pending.length)makeOffer();
  }else{
    beat=.132;if(y>0)collect(a,b-10);
    tone(170,100,.08,.068);
  }
  fracture=null;destX=a;destY=b;
  travel=blocked?min(.174,beat-.012):.119;
}
