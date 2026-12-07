import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(n,c,next){return next(n==='three'?new URL('../vendor/three.module.js',import.meta.url).href:n,c)}});
const {CAST,varyCast,PROPORTION_TWEAKS}=await import('../proportions.js');
const {CHARACTERS}=await import('../characters.js');
const {makeRig,makeState,play,update}=await import('../anim.js');

test('coastal families have distinct mass and limb relationships',()=>{
 const body=n=>CHARACTERS[n].build(1,0).rig;
 const compact=body('wayfarer'),gran=body('harbor_gran'),strong=body('shipwright'),slim=body('reed'),pear=body('matron');
 assert.ok(strong.sh.R[0]/strong.H>slim.sh.R[0]/slim.H*2);
 assert.ok(gran.faceZ/gran.H>compact.faceZ/compact.H*1.3);
 assert.ok(pear.solids[0][2][0]/pear.H > strong.solids[0][2][0]/strong.H*.85); // Rose-like breadth continues through the trunk; no pinched hourglass.
 assert.ok(slim.hips[1]/slim.H>strong.hips[1]/strong.H*1.5);
 assert.ok(new Set(Object.keys(CAST).map(n=>JSON.stringify(body(n).solids))).size===8);
});
test('seeded relatives repeat exactly and preserve their family',()=>{
 for(const name of Object.keys(CAST))for(let seed=0;seed<32;seed++){
  const a=varyCast(name,seed);assert.deepEqual(a,varyCast(name,seed));assert.notDeepEqual(a,varyCast(name,seed+1));
  const base=CHARACTERS[name].build(1,0).rig,r=CHARACTERS[name].build(1,0,a).rig;
  assert.ok(r.H/base.H>.89&&r.H/base.H<1.11);
  assert.ok(r.sh.R[0]/r.H/(base.sh.R[0]/base.H)>.75);
 }
});
test('independent hip, waist and forearm controls do not resize the head or upper arm',()=>{
 const build=k=>CHARACTERS.wayfarer.build(1,0,k),a=build({}),b=build({hips:1.5,waist:1.4,forearms:1.7});
 assert.deepEqual(a.rig.head,b.rig.head);assert.deepEqual(a.rig.sh,b.rig.sh);assert.deepEqual(a.rig.el,b.rig.el);
 assert.ok(b.rig.hip.R[0]>a.rig.hip.R[0]*1.4);assert.ok(b.rig.armR>a.rig.armR*1.6);
});
test('all family poses and slider extremes retain finite articulated joints',()=>{
 for(const name of Object.keys(CAST)){
  const variants=[{},varyCast(name,42),{legs:.5,torso:1.3},{height:.6,head:1.8,legs:.5},...PROPORTION_TWEAKS.flatMap(([k,,lo,hi])=>[{[k]:lo},{[k]:hi}])];
  for(const k of variants){
   const parts=CHARACTERS[name].build(1,0,k),j=parts.rig;
   if(j.skirt)assert.ok(j.skirt.y<j.hips[1],'hem stays below the hips even with shortened legs');
   for(const side of ['L','R']){assert.ok(j.hip[side][1]>j.kn[side][1]);assert.ok(j.kn[side][1]>j.an[side][1]);}
   for(const p of parts){assert.ok(p.geometry.attributes.position.array.every(Number.isFinite));p.geometry.dispose();}
   const R=makeRig(j),st=makeState('idle',R);
   for(const clip of ['walk','run','jump','emote_happy','emote_sad','emote_scared','greet']){play(st,clip,true,R.clips);for(let i=0;i<36;i++){update(R,st,1/30,{speed:clip==='run'?3:clip==='walk'?1:0});assert.ok(Object.values(st.M).every(m=>m.elements.every(Number.isFinite)),`${name}/${clip}/${JSON.stringify(k)}`);}}
  }
 }
});

// Slice actual generated surfaces, not just recipe parameters. A single build
// multiplier or a hidden flared pelvis cannot satisfy these silhouette checks.
function section(parts,y){
 const points=[];for(const p of parts){if(![0,1].includes(p.slot)||p.bone&&p.bone!=='skirt')continue;const a=p.geometry.attributes.position;for(let i=0;i<a.count;i+=3)for(let k=0;k<3;k++){const v=i+k,w=i+(k+1)%3,ay=a.getY(v),by=a.getY(w);if((ay<=y&&y<by)||(by<=y&&y<ay)){const t=(y-ay)/(by-ay);points.push([a.getX(v)+(a.getX(w)-a.getX(v))*t,a.getZ(v)+(a.getZ(w)-a.getZ(v))*t]);}}}
 return{width:Math.max(...points.map(p=>p[0]))-Math.min(...points.map(p=>p[0])),depth:Math.max(...points.map(p=>p[1]))-Math.min(...points.map(p=>p[1]))};
}
test('the compact trunk stays straight, while the broad pirate tapers above a low waist',()=>{
 const a=CHARACTERS.wayfarer.build(1,0),H=a.rig.H,levels=[.38,.42,.46,.50].map(y=>section(a,y*H));
 assert.ok(Math.max(...levels.map(x=>x.width))/Math.min(...levels.map(x=>x.width))<1.16,'no egg-shaped widening between waist and chest');
 const b=CHARACTERS.shipwright.build(1,0),h=b.rig.H,waist=section(b,h*.38),chest=section(b,h*.55);assert.ok(chest.width>waist.width*1.35,'a deliberate wedge-shaped upper body');
 const c=CHARACTERS.matron.build(1,0),hh=c.rig.H,hip=section(c,hh*.41),mid=section(c,hh*.48);assert.ok(hip.width/mid.width<1.15,'broad clothing must not balloon around a pinched waist');
 for(const parts of [a,b,c])for(const p of parts)p.geometry.dispose();
});
