import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(n,c,next){return next(n==='three'?new URL('../vendor/three.module.js',import.meta.url).href:n,c)}});
const {Vector3,Matrix4}=await import('../vendor/three.module.js');
const {CAST,varyCast}=await import('../proportions.js');
const {CHARACTERS}=await import('../characters.js');
const {makeRig,makeState,play,update,parentRel}=await import('../anim.js');
const point=(part,i)=>new Vector3().fromBufferAttribute(part.geometry.attributes.position,i);
function shared(a,b){
 const pairs=[];
 for(let i=0;i<a.geometry.attributes.position.count;i++){
  const p=point(a,i);if(pairs.some(([j])=>p.distanceTo(point(a,j))<1e-6))continue;
  for(let j=0;j<b.geometry.attributes.position.count;j++)if(p.distanceTo(point(b,j))<1e-6){pairs.push([i,j]);break;}
 }
 return pairs;
}
function posed(part,i,R,st){
 const p=point(part,i).sub(R.o[part.bone]),w=part.fixed?.[i]||0;
 if(w)p.lerp(p.clone().applyMatrix4(parentRel(R,st,part.bone,new Matrix4())),w);
 return p.applyMatrix4(st.M[part.bone]);
}
test('coastal cuffs, elbows, knees and boot collars share closed seams throughout motion',()=>{
 for(const name of [...Object.keys(CAST),'mariner','islander'])for(const tweaks of [{},varyCast(CHARACTERS[name].castFamily||'wayfarer',42)]){
  const parts=CHARACTERS[name].build(1,0,tweaks),R=makeRig(parts.rig),st=makeState('idle',R),seams=[];
  for(const side of ['L','R']){
   const part=(bone,slot)=>parts.find(p=>p.bone===bone+side&&(slot===undefined||p.slot===slot));
   const arm=part('arm'),sleeve=parts.find(p=>p.bone==='fore'+side&&p.slot!==7),cuff=part('fore',7),thigh=part('thigh'),calf=parts.find(p=>p.bone==='shin'+side&&p.slot!==7),trim=part('shin',7),shoe=part('foot');
   assert.ok(arm.fixed.some(w=>w===1),'shoulder root follows chest');
   assert.ok(arm.fixed.some(w=>w>0&&w<1),'shoulder blends gradually');
   assert.ok(arm.fixed.some(w=>w===0),'elbow follows upper arm');
   for(const [a,b,label] of [[arm,sleeve,'elbow'],[sleeve,cuff,'cuff'],[thigh,calf,'knee'],[calf,trim,'ankle trim'],[trim,shoe,'boot']]){
    const pairs=shared(a,b);assert.equal(pairs.length,6,`${name}/${side}/${label}: complete matching hexagonal ring`);
    seams.push({a,b,pairs,label});
   }
  }
  for(const clip of ['run','jump','emote_happy','emote_scared','greet']){
   play(st,clip,true,R.clips);
   for(let frame=0;frame<30;frame++){
    update(R,st,1/15,{speed:clip==='run'?3:0});
    for(const {a,b,pairs,label} of seams)for(const [i,j] of pairs)assert.ok(posed(a,i,R,st).distanceTo(posed(b,j,R,st))<2e-6,`${name}/${clip}/${label}: seam separated at frame ${frame}`);
   }
  }
  for(const p of parts)p.geometry.dispose();
 }
});
