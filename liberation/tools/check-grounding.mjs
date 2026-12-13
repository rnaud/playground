// Run against the committed art and actual canvas renderer, without a browser.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {blank,load,bounds} from './atlas.mjs';
globalThis.window=globalThis;
globalThis.addEventListener=()=>{};
globalThis.fetch=async()=>({ok:false});
const {G,W,H,GROUND,propTop,surfaceAt}=await import('../js/world.js?v=17');
const {S,IMG}=await import('../js/assets.js?v=17');
const {buildMission,spawn}=await import('../js/missions.js?v=17');
const {prepareStage,tickStage,drawStage,drawCrowd,lineUp}=await import('../js/stage.js?v=17');
const {drawWater,holdSummit}=await import('../js/events.js?v=17');
const {newPlayer,updatePlayer,sheetFor,drawPlayer,playerBox}=await import('../js/player.js?v=17');
const {IN}=await import('../js/input.js?v=17');
const {TYPES}=await import('../js/types.js?v=17');
const {boom,updateParts}=await import('../js/fx.js?v=17');
const {LANE}=await import('../js/enemies.js?v=17');
const {bullet,updateBullets}=await import('../js/combat.js?v=17');

const file=n=>fileURLToPath(new URL('../assets/'+n,import.meta.url));
for(const n of ['street','pageant','bursts','pedestrians','decks','props','destr','items','city','soldier','stride','motion',...['lucien','josette'].flatMap(ch=>[ch,ch+'_heavy',ch+'_shotgun',ch+'_rocket'])]){
  const {cv}=await load(file(n+'.png'));
  S[n]={img:cv,white:cv,f:JSON.parse(readFileSync(file(n+'.json'))).frames};
}
for(const n of ['station','notes','seine'])IMG[n]=(await load(file(n+'.png'))).cv;
function clear(){
  G.ctx=blank(W,H).ctx;
  G.ctx.imageSmoothingEnabled=false;
}
function scene(index,x){
  Object.assign(G,{cam:{x,y:0},frame:0,missionT:0,ents:[],players:[],parts:[],state:'play'});
  buildMission(index); prepareStage(); clear();
}
function rows({x,y,w,h},img){
  const pixels=img.getContext('2d').getImageData(x,y,w,h).data;
  return Array.from({length:h},(_,j)=>{
    let n=0;
    for(let i=0;i<w;i++)if(pixels[4*(w*j+i)+3]>100)n++;
    return n;
  });
}
const full={x:0,y:0,w:W,h:H};
function visible(){
  return bounds({w:W,pixels:G.ctx.getImageData(0,0,W,H)},full);
}
// Compare the collision box to the actual rendered beret, in both directions.
scene(0,0);
for (const ch of ['lucien','josette']) for (const alt of [null,ch==='lucien'?'marcel':'camille'])
for (const weapon of ['smg','heavy','shotgun','rocket']) for (const face of [-1,1])
for (const shootT of [0,8]) for (const lowDistance of [0,8]) {
  const p=Object.assign(newPlayer(0,140),{y:GROUND,ch,alt,weapon,face,shootT,lowDistance,inv:0,ground:true,crouch:true});
  clear();drawPlayer(p);
  const pixels=visible();
  assert(Math.abs(playerBox(p).y0-pixels.y)<=2 && LANE+3<pixels.y);
  assert.equal(pixels.y+pixels.h,GROUND);
  G.players=[p];G.bullets=[];
  const round=y=>{bullet({x:p.x+5,y,vx:-5,vy:0});updateBullets()};
  round(LANE);assert(!p.dead);
  round(pixels.y+5);assert(p.dead);
}
const standing=Object.assign(newPlayer(0,140),{y:GROUND,ground:true,inv:0});
G.players=[standing];
bullet({x:145,y:LANE,vx:-5,vy:0});updateBullets();assert(standing.dead);
G.hitstop=G.quake=0;G.bullets=[];
assert(S.decks.f.entry7);
assert.equal(Object.keys(S.pedestrians.f).length,56);
for(const [id,f] of Object.entries(S.pedestrians.f)){
  const r=rows(f,S.pedestrians.img);
  assert(f.ay===f.h && r.at(-1)>0,id+' sole');
  assert(r.slice(3,-3).every(n=>n>=2),id+' disconnected figure');
}
for(const alt of ['marcel','camille'])for(const weapon of ['smg','heavy','shotgun','rocket']){
  for(const pose of ['base','crouch0','crouch1','jumpdown','shoot0','shoot1','shoot2','up0','up1']){
    const id=alt+weapon+pose;
    assert.deepEqual(sheetFor({alt,weapon},pose),['stride',id]);
    const f=S.stride.f[id];
    assert(rows(f,S.stride.img).slice(-2).some(Boolean),id+' missing feet');
  }
}
for(let i=0;i<7;i++){
  scene(i,0);
  assert(S.decks.f['entry'+i]);
  for(const ride of G.spawns.filter(s=>s.type==='traction')){
    assert(!G.props.some(p=>!p.back && ride.x>p.x0 && ride.x<p.x1),'vehicle inside '+i+' scenery');
  }
}
scene(0,0);
for(let i=0;i<48;i++){
  clear();
  TYPES.soldier.draw({x:240,y:GROUND,fall:i,dying:1});
  const b=visible();
  assert(b.y+b.h===GROUND && b.h<=(i<2?64:62) && b.w<=63,'fall'+i+' registration');
  if([7,25,31,39,46,47].includes(i))assert(b.h<=49,'seated soldier grew in fall'+i);
}
for(let i=0;i<12;i++){
  const f=S.bursts.f['burst'+i];
  assert.equal(f.ay,f.h>>1);
  assert(rows(f,S.bursts.img).at(-1)<f.w*.45,'flat edge on air burst '+i);
  const plume=S.bursts.f['plume'+i];
  assert.equal(plume.ay,plume.h);
}
boom(80,95,1,true);boom(80,GROUND-5,1,true);
assert.deepEqual(G.parts.filter(p=>p.k==='boom').map(p=>p.base),[null,GROUND]);

scene(1,100);
const box=G.props.find(p=>p.n==='crates');
assert.equal(propTop(box.x),box.tops[0]);
assert.equal(propTop(box.x+25),box.tops[1]);
assert.equal(surfaceAt(box.x,box.top-1,GROUND),box.tops[0]);
for(let t=0;t<170;t++){G.frame++;tickStage(0)}
assert.equal(G.stage.trains.length,2);
const roof=G.stage.trains[0];
const fire={k:'fire',x:roof.x,y:roof.y,w:54,t:0,life:150};
G.ents.push(fire);
boom(fire.x,fire.y,1,true);
const burst=G.parts.find(p=>p.k==='boom');
const before=G.stage.trains.map(tr=>tr.x);
G.players=G.stage.trains.map((tr,id)=>Object.assign(newPlayer(id,tr.x),{y:tr.y,ground:true}));
tickStage(0);
G.stage.trains.forEach((tr,i)=>assert.equal(G.players[i].x,before[i]+tr.dx));
TYPES.fire.update(fire);
assert(!fire.dead && fire.x===roof.x && burst.x===roof.x && burst.base===roof.y);
for(const tr of G.stage.trains){
  assert.equal(tr.guard.y,tr.y);
  assert(tr.guard.x>tr.roof.x0 && tr.guard.x<tr.roof.x1);
}
spawn({type:'hostage',x:box.x});
assert.equal(G.ents.at(-1).y,box.tops[0]);
drawStage();
const strip=()=>G.ctx.getImageData(0,GROUND-12,W,H-GROUND+12).data;
const platform=strip();
assert(platform.every((v,i)=>i%4!==3 || v===255));
for(const tr of G.stage.trains)G.props=G.props.filter(p=>p!==tr.roof);
G.stage.trains=[];
TYPES.fire.update(fire);updateParts();
assert(fire.dead && burst.base==null,'effect left floating on a missing train');
clear();drawStage();
const stripData=strip();
assert(platform.every((v,i)=>v===stripData[i]),'train visible through station');

// Leave the platform during the victory animation. Gravity must resume.
G.state='win';
updatePlayer(G.players[0]);
assert(!G.players[0].ground);

scene(2,1540);
const ride=G.spawns.find(s=>s.model==='launch');
spawn(ride);
const boat=G.ents[0],driver=Object.assign(newPlayer(0,ride.x),{y:164,ground:false,vy:2});
G.players=[driver];
IN[0]={k:{right:true},hit:{}};
for(let t=0;t<32 && !driver.veh;t++)updatePlayer(driver);
assert.equal(driver.veh?.model,'launch','running jump into the boat');
const passenger=G.spawns.find(s=>s.type==='hostage' && s.bridge);
G.cam.x=passenger.at;
spawn(passenger);
tickStage(0);
const tied=G.ents.at(-1);
assert(tied.y<GROUND && propTop(tied.x)===tied.y);
assert(boat.y>G.stage.water && G.stage.water>GROUND);
for(const frame of [0,16,79,159]){
  clear();G.frame=frame;G.cam.y=frame%3-1;drawWater();
  assert(G.ctx.getImageData(0,251,W,H-251).data.every((v,i)=>i%4!==3 || v===255),'scenery visible through water');
}

scene(6,0);G.cam.x=G.mission.end-W;
assert(holdSummit());
assert(!G.props.some(p=>p.n==='pier' && p.x1>G.cam.x));
const lifts=G.stage.liftsUp;
G.players=lifts.map((b,i)=>Object.assign(newPlayer(i,b.x),{y:b.top,ground:true}));
for(let i=1;i<320;i++){
  holdSummit();
  lifts.forEach((b,j)=>assert.equal(G.players[j].y,b.top));
}
G.state='win';G.stats.rescued=28;
for(const p of G.players){p.x=G.cam.x+470;p.y=GROUND;IN[p.id]={k:{},hit:{}}}
lineUp();
for(let t=1;t<=250;t++){
  G.frame++;tickStage(t);
  for(const p of G.players){
    const old=p.x;updatePlayer(p);assert(Math.abs(p.x-old)<3,'victory teleport');
  }
}
assert(G.players.every(p=>p.ground && p.x===p.finishX && p.x<G.cam.x+W-30 && !p.moving));
assert(Math.abs(G.players[0].x-G.players[1].x)>=40);
assert.equal(G.stage.crowd.length,8);
for(const h of G.stage.crowd){
  assert.equal(h.target,h.x);
  assert(G.players.every(p=>Math.abs(p.x-G.cam.x-h.x)>32));
}
clear();drawCrowd();
for(const h of G.stage.crowd){
  const feet=G.ctx.getImageData(h.x-12,GROUND-2,24,2).data;
  assert(feet.some((v,i)=>i%4===3 && v>200),'floating crowd member');
}
console.log('Grounding passed for 56 full figures, 72 alternate poses, 48 falls, 24 effects, trains, crates, launch, river, lifts and victory crowd.');
