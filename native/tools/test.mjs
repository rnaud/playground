import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

process.chdir(import.meta.dirname);
const read=name=>readFileSync('../Assets/Resources/Bundles/'+name);
function start(module,options={}){
  const host=vm.createContext(options);
  vm.runInContext(read(module+'.txt').toString(),host);
  return host;
}
const dig=start('Dig');
const step=(phase=0,x=.5,y=.5)=>dig.frame(.05,phase,x,y);
const header=data=>new Int32Array(data.buffer,0,8);
assert.deepEqual(Array.from(header(step()).slice(0,2)),[198,420]);
step(1);
for(let j=0;j<45;j++)step(2);
const saved=header(step(3));
assert(saved[2]>0&&saved[5]===1);
const save=dig.saveData();
assert(JSON.parse(save).dug.length>0);
const again=start('Dig',{initialSave:save});
assert.equal(header(again.frame(.04,0,0,0))[2],saved[2]);
for(const initialSave of ['[object Object]','null']){
  const recovered=start('Dig',{initialSave});
  recovered.frame(.05,1,.5,.5);
  for(let j=0;j<45;j++)recovered.frame(.05,2,.5,.5);
  recovered.frame(.05,3,.5,.5);
  assert(JSON.parse(recovered.saveData()).score>0);
}
dig.command(-3);
assert.equal(header(step())[4],1);
const menu=JSON.parse(dig.menuState());
assert.equal(menu.title,'The burrow');
assert.equal(dig.roomPixels().length,196*108*4);
dig.viewport(530,245);
dig.command(-5);
const resumed=step();
assert.deepEqual(Array.from(header(resumed).slice(0,2)),[530,245]);
assert(new Float32Array(resumed.buffer,2048,new Int32Array(resumed.buffer,2044,1)[0])
  .some((op,i)=>i%16===0&&op===3),'Rotation dropped mine tile uploads');
dig.command(menu.actions.findIndex(a=>a.text==='Workshop'));
assert.equal(JSON.parse(dig.menuState()).title,'Workshop');
// Fold/unfold and rotate with a menu open, preserving the same session.
for(const [width,height] of [[530,245],[388,273],[198,288],[198,420]]){
  dig.viewport(width,height);
  const frame=step();
  assert.equal(frame.byteLength,2048+16384*64);
  assert.deepEqual(Array.from(header(frame).slice(0,3)),[width,height,saved[2]]);
  assert.equal(JSON.parse(dig.menuState()).title,'Workshop');
}
dig.command(-5);
assert.equal(header(step())[4],0);
console.log('Digging, save round trip, burrow, workshop, resume OK');
const kart=start('Rally');
let result=kart.frame(0,0,0,0,0,0);
assert.equal(result.length,352);
assert.equal(result[3],6);
assert(result[8]>3);
for(let j=0;j<360;j++)result=kart.frame(1/60,0,1,0,0,0);
assert(result[0]>15&&result[2]>0);
for(let j=0;j<15;j++)result=kart.frame(1/60,1,1,0,0,0);
assert(result[24]>.8);
result=kart.frame(1/60,0,0,0,0,1);
assert(result.every(Number.isFinite)&&Math.abs(result[15])<=3.1&&result[10]===2);
for(const mesh of ['Meadow','Kart0','Kart1','Kart2','Kart3','Kart4','Kart5','Gift','acorn','honey','Sloop','Buoy']){
  const bytes=read(mesh+'.bytes');
  const n=bytes.readUInt32LE(),m=bytes.readUInt32LE(4);
  assert.equal(bytes.length,8+16*n+4*m);
  for(let j=0;j<m;j++)assert(bytes.readUInt32LE(8+16*n+j*4)<n);
}
console.log('Driving, steering, recovery and mesh indices OK');

// Drive a seeded full field with the game's own AI through all three laps.
const rng=Object.create(Math);
let seed=8;
rng.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const driver=start('Rally',{__autopilot:true,Math:rng});
driver.command(2);
let pickups=false,projectiles=false;
for(let i=0;i<24000;i++){
  result=driver.frame(1/60,0,0,0,0,0);
  if(i%120===0)assert(result.every(Number.isFinite));
  pickups||=result[7]>0;
  projectiles||=result[11]>0;
  if(result[9])break;
}
assert(result[9]>0&&result[1]===4&&pickups&&projectiles);
assert.deepEqual(Array.from({length:6},(_,i)=>result[26+12*i]).sort(),[1,2,3,4,5,6]);
console.log('Finished a six-team, three-lap race with pickups and item use',result[9]);

const domino=start('Topple');
for(let i=0;i<3;i++){
  domino.command(i);
  const layout=domino.frame(0,0);
  assert.equal(layout.byteLength,1936);
  assert(layout.every(Number.isFinite));
  assert(layout[0]>40&&layout[0]<=160);
  for(let j=1;j<layout[0];j++){
    const k=4+j*3;
    assert(Math.hypot(layout[k]-layout[k-3],layout[k+1]-layout[k-2])<layout[2]);
  }
}
domino.command(3);
assert.equal(domino.frame(0,1,-2,0)[0],0);
assert.equal(domino.frame(0,1,2,0)[0],16);
// Smoothing cuts back a sharp turn. Doubling back must not overlap the run.
const retraced=domino.frame(0,1,0,0);
assert(retraced[0]>=10&&retraced[0]<=16);
for(let i=0;i<retraced[0];i++)for(let j=0;j<i-1;j++)
  assert(Math.hypot(retraced[4+3*i]-retraced[4+3*j],retraced[5+3*i]-retraced[5+3*j])>=.259);
console.log('Preset spacing, drawing and crossing prevention OK');
const bells=start('Chimes');
let rings=0;
for(let i=0;i<8;i++){
  bells.command(i);
  const tuning=JSON.parse(bells.tuning());
  assert.equal(tuning.rods.length,8);
  assert(tuning.rods.every(hz=>hz>0));
  for(let j=0;j<70;j++){
    const a=bells.frame(.05,j===0?i:-1,.78);
    assert.equal(a.byteLength,64);
    assert(a.every(Number.isFinite));
    rings+=a.slice(8).some(v=>v>0)?1:0;
  }
}
assert(rings>0);
console.log('Eight tunings, rod impulses and wind strikes OK');
const valley=start('Floodgate');
const survey=(phase=0,x=0,y=0,tool=1,dt=0)=>{
  const bytes=valley.frame(dt,phase,(x+.5)/64,(y+.5)/64,tool);
  assert.equal(bytes.byteLength,16416);
  return new Int32Array(bytes.buffer,0,8);
};
function storm(){
  valley.command(-1);
  let state;
  for(let i=0;i<121;i++){
    state=survey(0,0,0,1,.1);
    if(state[0]!==1)break;
  }
  return state;
}
for(let i=0;i<5;i++){
  valley.command(i);
  const funds=survey()[1];
  assert.equal(storm()[0],3,'An undefended town should flood');
  valley.command(-3);
  survey(1,27,27,-1);
  assert.equal(survey(2,36,27,-1)[1],funds-10);
  valley.command(-2);
  assert.equal(survey()[1],funds);
  survey(1,27,27);
  for(const [x,y] of [[36,27],[36,36],[27,36],[27,27]])survey(2,x,y);
  assert.equal(survey(3)[1],funds-36);
  assert.equal(storm()[0],2,'An enclosed market square should survive');
}
console.log('Five storms, digging, undo, flood loss and levee wins OK');

// Unity decodes the PNGs. Exercise every resource binding here with the exact
// IHDR dimensions and substitute pixels, then inspect the art on the simulator.
function adventure(name,initialSave=''){
  const game=start(name,{initialSave});
  const desert=name==='Qanat';
  const paris=name==='Paris';
  if(desert||paris){
    const pack=read(name+'Art.bytes');
    let i=0;
    for(let p=0;p<pack.length;i++){
      const n=pack.readUInt32LE(p),normal=paris?pack.readUInt32LE(p+4):0;
      p+=paris?12:4;
      assert(n>24&&p+n<=pack.length);
      assert.equal(pack.toString('ascii',p+1,p+4),'PNG');
      const w=pack.readUInt32BE(p+16),h=pack.readUInt32BE(p+20);
      assert(w>0&&h>0&&w*h<4000000);
      if(!paris)game.art(i,w,h).fill(0xff445566);
      if(normal){
        assert.equal(pack.readUInt32BE(p+n+16),w);
        assert.equal(pack.readUInt32BE(p+n+20),h);
        p+=normal;
      }
      p+=n;
    }
    assert.equal(i,paris?64:43);
  }
  let notes=0;
  function tick(key='',dx=0){
    const f=game.frame(1/30,dx,0,key==='A',key==='X',key==='Y');
    assert.equal(f.byteLength,paris?2048+16384*64:1024+4*(desert?512*432:256*144));
    const meta=new Float32Array(f.buffer,0,256);
    assert(meta.every(Number.isFinite)&&meta[0]<=31);
    if(paris){
      const size=new Int32Array(f.buffer,2044,1)[0];
      assert(size>0&&size%16===0&&new Float32Array(f.buffer,2048,size).every(Number.isFinite));
    }
    notes+=meta[0];
    return JSON.parse(game.gameState());
  }
  assert.equal(tick().mode,'title');
  return {game,tick,get notes(){return notes}};
}
const fen=adventure('Bramblewick');
const spawn=fen.tick('A');
assert.equal(spawn.area,'over');
for(let i=0;i<10;i++)fen.tick('',1);
assert(fen.tick('',1).x>spawn.x);
const actions=new Set();
for(let i=0;i<70;i++)actions.add(fen.tick(i===0?'X':i===55?'A':'').action);
assert(actions.has('roll')&&actions.has('strike')&&fen.notes>0);
console.log('Bramblewick movement, roll, strike and audio OK');

const desert=adventure('Qanat');
let player=desert.tick('A'),intro=false;
for(let i=0;i<150&&player.scene;i++){
  intro||=player.dialog;
  player=desert.tick(i%6===0?'A':'');
}
assert(intro&&!player.scene&&desert.notes>0);
for(let i=0;i<8;i++)player=desert.tick('',1);
assert.equal(desert.tick('Y').mode,'map');
for(let i=0;i<5;i++)desert.tick();
assert.equal(desert.tick('Y').mode,'play');
desert.game.command(0);
const progress=desert.game.saveData(),resume=adventure('Qanat',progress);
assert.equal(resume.tick('X').mode,'title','Protect the existing journey');
assert.equal(resume.game.saveData(),progress);
const restored=resume.tick('A');
assert.equal(restored.x,player.x);
assert.equal(restored.room,'o:1,2');
const sky=adventure('Qanat',JSON.stringify({...JSON.parse(progress),room:'v:1,1',F:{desertDone:true,pole:true,filled:true,battery:true}}));
assert.equal(sky.tick('A').room,'v:1,1');
for(let i=0;i<16;i++)sky.tick();
assert.equal(sky.tick('Y').mode,'map');
assert(sky.notes>0);
console.log('Qanat paintings, intro, map, save protection, resume and Vael OK');

const fire=start('Firebreak');
function afternoon(){
  let info;
  for(let i=0;i<360;i++)info=header(fire.frame(.1,0,0,0));
  return info;
}
for(let i=0;i<5;i++){
  fire.command(i);
  assert.equal(read('Ridge'+i+'.bytes').length,512*512*4);
  assert.equal(fire.frame(0,0,0,0).length,16416);
  const cut=()=>{fire.frame(0,1,.5,0);fire.frame(0,2,.5,.999);return header(fire.frame(0,3,0,0))};
  assert(cut()[1]<64);
  fire.command(-2);
  assert.equal(header(fire.frame(0,0,0,0))[1],64);
  fire.command(-1);
  assert.equal(afternoon()[0],3,'Unprotected town should burn');
  fire.command(-3);
  cut();fire.command(-1);
  const drops=header(fire.frame(0,0,0,0))[1];
  assert.equal(header(fire.frame(.1,1,.2,.5))[1],drops-1);
  assert.equal(header(fire.frame(.1,2,.2,.5))[1],drops-1);
  if(i===0)assert.equal(afternoon()[0],2,'A defensive line should protect Kettle Creek');
}
console.log('Five valleys, fire spread, undo, water, loss and containment OK');

const boat=start('Tidewater');
let course=boat.frame(0,0,0);
assert.equal(course.byteLength,176);
assert.equal(course[9],95);
for(let i=0;i<12000&&course[8]<8;i++){
  // Steer from the same signed bearing that the player sees.
  const angle=course[10];
  course=boat.frame(1/30,Math.min(1,Math.max(-1,angle*3)),1);
  assert(course.every(Number.isFinite));
}
assert.equal(course[8],8);
const time=course[7];
assert.equal(boat.frame(.1,1,1)[7],time);
boat.command(0);
assert.deepEqual(Array.from(boat.frame(0,0,0).slice(6,10)),[0,0,0,95]);
console.log('Sailing, all eight bells, finish time and new course OK');

{
  const walk=start("Hollow");
  let pose;
  for(let i=0;i<211;i++){
    pose=walk.frame(1/60,1,0,i>=160,0);
    if(i===180)assert(pose[2]<210,'Jump should clear the first gap');
  }
  assert.equal(pose[6],1);
  assert.equal(pose[2],240);
  assert(pose[1]>=390&&pose[7]===0);
  const fall=start("Hollow");
  for(let i=0;i<300;i++)pose=fall.frame(1/60,i<201?1:0,0,0,0);
  assert.equal(pose[7],1);
  assert.equal(pose[1],184);
  for(const hz of [30,60,90,120]){
    const pilot=start("Hollow",{demo:true});
    for(let i=0;i<hz*50;i++)pose=pilot.frame(1/hz,0,0,0,0);
    assert(pose.every(Number.isFinite)&&pose[9]>0&&pose[6]===5&&pose[7]===0);
  }
  console.log('Canyon jump, checkpoint respawn, ladders, moving deck and beacon OK');
}
{
  const desert=start('Noon');
  let q=desert.frame(0,0,0,0,0);
  for(const [x,z] of [[15,8],[25,21],[15,8],[24,-21],[-19,-13],[0,0]]){
    for(let i=0;i<300;i++){
      const dx=x-q[1],dz=z-q[11],d=Math.hypot(dx,dz);
      if(d<.22)break;
      const c=Math.cos(q[21]),s=Math.sin(q[21]);
      q=desert.frame(.03,(dx*c-dz*s)/d,(-dz*c-dx*s)/d,0,1);
    }
  }
  assert.equal(q[4],3);
  desert.frame(.02,0,0,1,0);
  assert.match(desert.speech(),/Lantern/);
  desert.frame(.02,0,0,0,0);
  desert.frame(.02,0,0,1,0);
  desert.command(1);
  for(let i=0;i<240;i++)q=desert.frame(.05,0,0,0,0);
  assert(q[8]===3&&q[18]===1&&q[15]>2&&q.every(Number.isFinite));
  assert(read('NoonWorld.bytes').length>3200000);
  console.log('Oasis crossing, three sun-shards, Lantern dialogue and dusk OK');
}
for(const survival of [false,true]){
  const game=start('Thorns',{survival});
  let s=game.frame(0,0,0,0,0);
  for(let i=0;i<4000&&!s[7];i++){
    // Follow the compass. Stay in striking range but out of contact with bosses.
    const d=Math.max(1,Math.hypot(s[12],s[13]));
    const speed=s[14]?Math.max(-1,Math.min(1,d-2.7)):1;
    s=survival?game.frame(.04,0,0,s[6]&&s[1]>=5,s[6]&&s[1]<5):
      game.frame(.04,s[12]/d*speed,s[13]/d*speed,1,0);
    assert(s.every(Number.isFinite)&&s[9]<=64);
  }
  assert.equal(s[7],1);
  if(survival)assert(s[4]>1&&s[3]>=120);
  else assert.equal(s[2],9);
}
console.log('Thornback, Matriarch, survival upgrades and dawn OK');

for(const [key,hero] of [['A','josette'],['X','lucien']]){
  const {tick,game}=adventure('Paris');
  assert.equal(tick(key).hero,hero);
  for(let i=0;i<24;i++)tick();
  // A short tap at 120 Hz, followed by a held direction and fire.
  game.frame(1/120,1,0,1,1);
  for(let i=0;i<6;i++)game.frame(1/60,1,0,0,1);
  const p=JSON.parse(game.gameState());
  assert(p.x>60&&p.y<236&&p.bullets>0);
  for(let i=0;i<9;i++)tick(i===0?'Y':'',1);
  assert.equal(tick().bombs,9);
}
for (let mi=3; mi<=6; mi++) {
  const {tick}=adventure('Paris',JSON.stringify({score:12000,cards:127,best:['B','C','S'],open:6}));
  for(let i=0;i<mi;i++){ tick('',1); tick(); }
  assert.equal(tick('X').mission,mi);
  for(let i=0;i<85;i++) tick(i%6===0?'X':'',1);
}
console.log('Libération sprites, both heroes, input, save selection and four new districts OK');

function boardFrame(board,dt=.08,press=0,x=0,y=0){
  const data=board.frame(dt,press,x,y);
  assert.equal(data.byteLength,32+360*216*4);
  return new Float32Array(data.buffer,0,8);
}
{
  const cave=start('Burrow'),hills=read('Hills.bytes');
  for(let j=0;j<2;j++){
    cave.art(j).set(gunzipSync(read('Soil'+j+'.bytes')));
    cave.art(j+2).set(hills.subarray(j*1048576,(j+1)*1048576));
  }
  cave.command(0);
  const advance=(flags=0,y=0)=>new Float32Array(cave.frame(.05,0,1,0,y,flags).buffer,0,36).slice();
  assert.equal(advance()[0],1);
  assert.equal(advance()[0],0);
  for(let i=0;i<30;i++)advance(1,i===0?1.2:0);
  const dug=advance();
  assert(dug[2]>0&&dug[3]>1);
  cave.command(1);
  assert(advance()[2]>dug[2]);
  cave.command(2);cave.command(3);
  const cutaway=advance();
  assert(cutaway[4]===1&&cutaway[12]>0&&cutaway[13]>0);
  let s;
  const mine=start('Undermine');
  const tick=(dt=0,forward=0,buttons=0)=>new Float32Array(mine.frame(dt,0,forward,0,0,buttons).buffer,0,64);
  for(let n=0;n<5;n++){
    const ground=read('Ground'+n+'.bytes');
    assert.equal(ground.length,160*48*80*4);
    mine.art().set(ground);mine.command(n);
    assert.equal(tick()[1],1);
    const before=tick()[2];
    for(let j=0;j<150;j++)s=tick(.05,1,1);
    assert(s.every(Number.isFinite)&&s[30]>0&&s[2]>before);
    mine.command(-4);
    assert.equal(tick()[12],1);
  }
  mine.command(100);
  assert.equal(JSON.parse(mine.saveData()).wallet,250);
  mine.art().set(read('Ground0.bytes'));mine.command(0);
  for(let i=0;i<6000&&!tick()[21];i++)tick(.1);
  assert.equal(tick()[21],-1);
  assert.match(mine.message(),/Dawn/);
  console.log('Burrow movement, digging, drill, sonar and cross-section, Undermine volume, movement, excavation, tools, equipment and dawn OK');
}
{
  const {LEVELS}=await import('../../bulwark/levels.js');
  const siege=start('Bulwark');
  for(const [n,night] of LEVELS.entries()){
    siege.command(n);siege.command(-2);siege.command(-2);
    for(const l of night.crossings)for(const y of [64,121])
      boardFrame(siege,0,1,(180+l.x*1.45)/360,y/216);
    let s;
    for(let i=0;i<1600;i++){
      s=boardFrame(siege);
      if(s[1])break;
      if(!s[3])siege.command(-1);
    }
    assert.equal(s[1],1,night.name);
  }
  siege.command(0);siege.command(-1);
  const before=boardFrame(siege,0,1,.75,.65)[7];
  const moved=boardFrame(siege)[7];
  assert(moved>before&&moved<270);
  console.log('All five nights and champion travel after releasing the order OK');
}
for(let n=0;n<8;n++){
  const site=JSON.parse(read('Site'+n+'.txt'));
  const bytes=read('Rubble'+n+'.bytes');
  let offset=0;
  for(const p of site.pieces){
    const length=bytes.readFloatLE(offset);
    assert(length>0&&length%9===0&&p.vol>0);
    offset+=4+4*length;
  }
  assert.equal(offset,bytes.length);
}
console.log('All eight Condemned structures and fragment buffers OK');

for(const name of ['Getaway','Road','Country','Boulevard','Metro1','Metro2']){
  const host=start(name);
  host.viewport(640,360);
  for(let i=0;i<360;i++){
    if(i%80===0)host.command(i/80%4);
    const frame=host.frame(1/30,.18,1,.003,0,i%2?1:2);
    assert.equal(frame.length,32+4096*10);
    assert(frame[0]>=0&&frame[0]<=4096);
    if(i%60===0)assert(frame.slice(0,32+10*frame[0]).every(Number.isFinite),name);
    if(name.startsWith('Metro'))assert(frame[18]>=0,'Expired muzzle flash must not darken the scene');
    if(name==='Road'&&frame[16])assert.equal(host.roomPixels().byteLength,256*256*4);
  }
  assert(host.message().includes('\n'));
  if(name==='Road')assert(JSON.parse(host.garageInfo()).name);
}
console.log('Driving, walking, camera changes, garage and both Automates missions OK');
{
  const jazz=start('Jazz');
  function run(frames,axis=0,advance=false){
    for(let i=0;i<frames;i++){
      if(advance&&i%8===0)jazz.command(0);
      const d=jazz.frame(1/30,axis);
      assert(d[0]>0&&d[0]<=16);
      for(let k=0;k<d[0];k++)assert(d[10+k*7]>=0);
    }
    return JSON.parse(jazz.message());
  }
  jazz.command(0);run(29);
  for(let i=0;i<20&&JSON.parse(jazz.message()).mode==='talk';i++)run(10,0,true);
  run(246,1);
  assert(run(1).line.includes('Slick Eddie'));
  run(85,0,true);
  assert.equal(run(1).mode,'battle');
  for(let i=0;i<100&&JSON.parse(jazz.message()).mode!=='walk';i++)run(8,0,true);
  assert.equal(run(1).mode,'walk');
  console.log('Hock Shop Blues intro, street, duel and return OK');
}
{
  const world=start('Verdigris');
  function advance(n,flags){
    for(let i=0;i<n;i++){
      const data=world.frame(1/30,1,0,i===0?flags:0);
      assert.equal(data.length,256+8192*16);assert(data[0]>0);
      for(let j=256;j<256+16*data[0];j+=16){
        const w=data[j+1],h=data[j+2];
        if(w)for(let k=0;k<3;k++){
          const pixels=world.roomPixels();
          assert.equal(pixels.byteLength,w*h*4);
          if(k===0&&w===1&&h===1)assert.equal(pixels[0],255);
        }
      }
    }
    return world.message();
  }
  assert.match(advance(2,0),/^title /);
  assert.match(advance(80,1),/^play /);
  assert.match(advance(3,32),/^map /);
  assert.match(advance(3,32),/^play /);
  console.log('Verdigris atlas uploads, title, causeway and map OK');
}
{
  const giant=start('Giant'),n=read('Lanternback.bytes').readUInt32LE();
  for(let i=0;i<90;i++){
    const frame=giant.frame(1/60,.2,1,.01,0,i===10?1:2);
    assert.equal(frame.length,1024+16*n);assert(frame.every(Number.isFinite));
  }
  const paper=start('Paper');
  for(let id=0;id<5;id++){
    paper.command(id);
    for(let i=0;i<350;i++)paper.frame(1/30,0,0);
  }
  assert.equal(JSON.parse(paper.message()).found,5);
  console.log('Lanternback skeleton and five Spiral Mountain chapters OK');
}

const shelves=read('Shelves.txt').toString().split('\n').map(s=>s.split(','));
assert.deepEqual(shelves.map(s=>s.length),[24,20]);
assert.equal(new Set(shelves.flat()).size,44);
for(const id of shelves.flat())assert(read(id+'.jpg').length>1000);
for(const name of ['Kit','Keeper']){
  const toy=start(name+'Script'),info=JSON.parse(toy.info());
  assert.equal(info.names.length,12);
  const tick=x=>toy.frame(1/60,x,0,1,9,0);
  for(let i=0;i<40;i++)tick(1);
  const x=tick(1)[0];assert(x>0);
  for(let i=0;i<60;i++)tick(-1);
  assert(tick(-1)[0]<x);
  toy.command(0);let peak=0;
  for(let i=0;i<150;i++){const f=tick(0);assert(f.every(Number.isFinite));peak=Math.max(peak,f[1])}
  assert(peak>.05);assert(Math.abs(tick(0)[1])<.01);
}
const museum=JSON.parse(read('Museum.txt'));
assert.equal(museum.models.length,200);
for(let i=0;i<200;i++)assert(read('Model'+i+'.bytes').readInt32LE()>0);
for(const spot of [...museum.spots,...museum.scatter])assert(museum.models.slice(100).some(m=>m.id===spot.id));
for(let i=0;i<8;i++){
  const art=start('Art'+i+'Script');art.viewport(844,390);art.command(0);assert.equal(typeof art.status(),'string');
  assert(art.frame(.016,1,0,2,0,10001000).every(Number.isFinite));
}
assert.equal(start('Materials').frame(1,0,0,0,0,1).length,64*64*4);
assert.equal(JSON.parse(read('Journey.txt')).chapters.length,12);
console.log('Both shelves, character motion, scenes and Sand3D collections OK');
