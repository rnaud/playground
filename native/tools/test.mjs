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
