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
dig.command(menu.actions.findIndex(a=>a.text==='Workshop'));
assert.equal(JSON.parse(dig.menuState()).title,'Workshop');
dig.command(-5);
assert.equal(header(step())[4],0);
console.log('Digging, save round trip, burrow, workshop, resume OK');
const kart=start('Rally');
let result;
for(let j=0;j<120;j++) result=kart.frame(1/60,0,1,0,0,0);
assert(result[7]>60&&result[8]>0&&result[14]>0);
for(let j=0;j<15;j++)result=kart.frame(1/60,1,1,0,0,0);
assert(result[13]>.8);
result=kart.frame(1/60,0,0,0,0,1);
assert(result.every(Number.isFinite)&&Math.abs(result[7])<5);
for(const mesh of ['Meadow','Kart']){
  const bytes=read(mesh+'.bytes');
  const n=bytes.readUInt32LE(),m=bytes.readUInt32LE(4);
  assert.equal(bytes.length,8+16*n+4*m);
  for(let j=0;j<m;j++)assert(bytes.readUInt32LE(8+16*n+j*4)<n);
}
console.log('Driving, steering, recovery and mesh indices OK');

// Drive the exact shipped adapter using its public pose, with a separate
// copy of the track for choosing a target point ahead of the kart.
import {source} from './source.mjs';
import {build} from 'esbuild';
import {Vector3,Quaternion} from 'three';
const mapBundle=await build({stdin:{contents:source('tandem-rally/track.js').toString(),
  resolveDir:process.cwd()},bundle:true,format:'esm',write:false});
const {buildTrack}=await import('data:text/javascript;base64,'+Buffer.from(mapBundle.outputFiles[0].contents).toString('base64'));
const track=buildTrack(),driver=start('Rally');
let pose=driver.frame(0,0,0,0,0,0);
for(let frame=0;frame<7200&&pose[8]<1;frame++){
  const p=new Vector3(-pose[0],pose[1],pose[2]);
  const q=new Quaternion(pose[3],-pose[4],-pose[5],pose[6]);
  const index=Math.round(pose[8]*track.N+(9+pose[7]/7.2)/track.ds);
  const target=track.point(index).sub(p).applyQuaternion(q.invert());
  const turn=Math.min(1,Math.max(-1,-2.6*Math.atan2(target.x,target.z)));
  pose=driver.frame(1/60,turn,1,0,0,0);
  assert(pose.every(Number.isFinite));
}
assert(pose[8]>=1,'Lap did not finish');
console.log('Full lap OK in',pose[9].toFixed(2),'simulated seconds');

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
  if(desert){
    const pack=read('QanatArt.bytes');
    let i=0;
    for(let p=0;p<pack.length;i++){
      const n=pack.readUInt32LE(p);p+=4;
      assert(n>24&&p+n<=pack.length);
      assert.equal(pack.toString('ascii',p+1,p+4),'PNG');
      const w=pack.readUInt32BE(p+16),h=pack.readUInt32BE(p+20);
      assert(w>0&&h>0&&w*h<4000000);
      game.art(i,w,h).fill(0xff445566);
      p+=n;
    }
    assert.equal(i,43);
  }
  let notes=0;
  function tick(key='',dx=0){
    const f=game.frame(1/30,dx,0,key==='A',key==='X',key==='Y');
    assert.equal(f.byteLength,1024+4*(desert?512*432:256*144));
    const meta=new Float32Array(f.buffer,0,256);
    assert(meta.every(Number.isFinite)&&meta[0]<=31);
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
