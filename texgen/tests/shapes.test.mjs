import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(n,c,next){return next(n==='three'?new URL('../vendor/three.module.js',import.meta.url).href:n,c)}});
const T=await import('../vendor/three.module.js');
const {CHARACTERS}=await import('../characters.js');
const {varyCast}=await import('../proportions.js');
function bounds(parts,pick){const box=new T.Box3();for(const p of parts.filter(pick)){p.geometry.computeBoundingBox();box.union(p.geometry.boundingBox)}return box;}
const dispose=parts=>parts.forEach(p=>p.geometry.dispose());
test('reference silhouettes retain compact ears, deep heads and small grandmother feet',()=>{
 const child=CHARACTERS.wayfarer.build(1,0),gran=CHARACTERS.harbor_gran.build(1,0);
 const ch=bounds(child,p=>p.bone==='head'),gh=bounds(gran,p=>p.bone==='head'),dress=bounds(gran,p=>p.bone==='skirt'),shoe=bounds(gran,p=>p.bone==='footR');
 const c=ch.getSize(new T.Vector3()),g=gh.getSize(new T.Vector3()),d=dress.getSize(new T.Vector3()),f=shoe.getSize(new T.Vector3());
 assert.ok(c.x/child.rig.H<.5,'ears must not dominate the child silhouette');
 assert.ok(c.z/child.rig.H>.32,'child cranium has real profile depth');
 assert.ok(g.x/d.x>1.5&&g.x/d.x<1.9,'grandmother head dominates the compact dress');
 assert.ok(g.z/gran.rig.H>.43,'grandmother head is broad in profile as well as front');
 assert.ok(f.z/g.x<.20,'only small feet should emerge beneath the dress');
 assert.ok(Math.abs(gh.getCenter(new T.Vector3()).z)/gran.rig.H<.065,'no exaggerated forward head offset');
 dispose(child);dispose(gran);
});
test('authored scalps stay outside their matching face surfaces after head shaping',()=>{
 const material=new T.MeshBasicMaterial({side:T.DoubleSide});
 for(const name of ['wayfarer','harbor_gran'])for(const tweaks of [{},varyCast(name,42),{headWidth:1.4,headDepth:.7},{headWidth:.65,headDepth:1.35}]){
  const parts=CHARACTERS[name].build(1,0,tweaks),head=parts.filter(p=>p.bone==='head');
  const face=[head.find(p=>p.slot===3),head.find(p=>p.slot===9),...head.filter(p=>p.slot===8)].map(p=>{const m=new T.Mesh(p.geometry,material);m.updateMatrixWorld();return m;});
  const center=new T.Vector3(...parts.rig.solids[1][1]),hair=head.find(p=>p.slot===4).geometry.attributes.position,ray=new T.Raycaster();
  for(let i=0;i<hair.count;i++){
   const vertex=new T.Vector3().fromBufferAttribute(hair,i),direction=vertex.clone().sub(center),distance=direction.length();ray.set(center,direction.normalize());
   for(const hit of ray.intersectObjects(face,false))assert.ok(hit.distance<distance+1e-5,`${name}: skin breaks through scalp at vertex ${i}`);
  }
  dispose(parts);
 }
 material.dispose();
});
test('shipwright shoulder contour slopes and chest projects ahead of the upper shoulder plane',()=>{
 const parts=CHARACTERS.shipwright.build(1,0),H=parts.rig.H,g=parts[0].geometry,p=g.attributes.position;
 let maxX=0;for(let i=0;i<p.count;i++)maxX=Math.max(maxX,Math.abs(p.getX(i)));
 let center=-Infinity,outer=-Infinity;for(let i=0;i<p.count;i++){if(Math.abs(p.getX(i))<maxX*.1)center=Math.max(center,p.getY(i));if(Math.abs(p.getX(i))>maxX*.9)outer=Math.max(outer,p.getY(i));}
 assert.ok(center-outer>H*.055,'sloping shoulders, not a flat table below the neck');
 const chestY=parts.rig.hips[1]+(parts.rig.sh.R[1]-parts.rig.hips[1])*.65;
 let chestFront=-Infinity,shoulderFront=-Infinity;
 for(let i=0;i<p.count;i++){if(Math.abs(p.getY(i)-chestY)<H*.035)chestFront=Math.max(chestFront,p.getZ(i));if(p.getY(i)>parts.rig.sh.R[1]+H*.02)shoulderFront=Math.max(shoulderFront,p.getZ(i));}
 assert.ok(chestFront-shoulderFront>H*.035,'ribcage projection remains visible in profile');dispose(parts);
});
