import vm from 'node:vm';
import {build} from 'esbuild';
import {resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {readFileSync,writeFileSync} from 'node:fs';
import {createCanvas} from '@napi-rs/canvas';
import * as T from 'three';
import {source} from './source.mjs';
const read=f=>String(source(f)),out='../Assets/Resources/Bundles/';
const put=(id,data)=>writeFileSync(out+id,data);
export async function bundle(dir,contents,patch=x=>x){
 const result=await build({stdin:{contents,resolveDir:resolve('../../'+dir)},bundle:true,write:false,
    platform:'neutral',format:'iife',mainFields:['module','main'],target:'es2017',nodePaths:[resolve('node_modules')],
    plugins:[{name:'adapt',setup(b){b.onLoad({filter:/\.js$/},({path})=>{
      if(!path.includes('node_modules'))return {contents:patch(readFileSync(path,'utf8'),path)};
    })}}]});
 return result.outputFiles[0].text;
}
// Unity stores packed vertices in local space. Keep each joint's transform separate.
export function pack(root,bone=()=>0){
 root.updateMatrixWorld(true);
 const parts=[],p=new T.Vector3(),n=new T.Vector3(),c=new T.Color(),col=new T.Color();
 let total=0;
 root.traverseVisible(o=>{
   if(!o.isMesh||o.material.side===T.BackSide)return;
   const g=o.geometry,a=g.attributes;
   if(!a.position.count)return;
   const id=bone(o),normal=new T.Matrix3().getNormalMatrix(o.matrixWorld);
   const tint=o.material.color||new T.Color(0xffffff),b=Buffer.alloc(16*a.position.count);
   for(let i=0;i<a.position.count;i++){
     p.fromBufferAttribute(a.position,i).applyMatrix4(o.matrixWorld);
     if(a.normal)n.fromBufferAttribute(a.normal,i).applyNormalMatrix(normal);else n.set(0,1,0);
     c.copy(tint);if(a.color)c.multiply(col.fromBufferAttribute(a.color,i));
     const rgb=c.getHex(), j=i*16;
     for(let k=0;k<3;k++){
       b.writeFloatLE(p.getComponent(k),j+4*k);
       b[j+12+k]=rgb>>(16-8*k);
     }
     b[j+15]=Array.isArray(id)?0:id>>8;
   }
   const info=Buffer.alloc(12),indices=g.index?.array;
   info.writeUInt32LE(a.position.count);info.writeUInt32LE(indices?.length||0,4);
   info.writeUInt32LE(Array.isArray(id)?1:0,8);
   const extra=Buffer.alloc(a.position.count*6);
   for(let i=0;i<a.position.count;i++){
     if(a.normal)n.fromBufferAttribute(a.normal,i).applyNormalMatrix(normal);
     const j=i*6;
     extra[j]=Math.round(n.x*127);extra[j+1]=Math.round(n.y*127);extra[j+2]=Math.round(n.z*127);
     if(Array.isArray(id)){
       extra[j+3]=id[a.skinIndex.getX(i)];extra[j+4]=id[a.skinIndex.getY(i)];extra[j+5]=Math.round(a.skinWeight.getY(i)*255);
     } else extra[j+3]=extra[j+4]=id;
   }
   total+=a.position.count;
   parts.push(info,b,extra);
   if(indices)parts.push(Buffer.from(new Uint32Array(indices).buffer));
 });
 if(!total)throw Error('empty model');
 const head=Buffer.alloc(4);head.writeInt32LE(total);
 return Buffer.concat([head,...parts]);
}
import {MeshoptSimplifier as opt} from 'three/addons/libs/meshopt_simplifier.module.js';
// Limit the cost of repeated distant vegetation and high resolution field meshes.
function gardenLod(root){
 root.traverse(o=>{
   if(!o.isMesh)return;
   const g=o.geometry,{position}=g.attributes;
   if(position.count<300)return;
   const indices=g.index?.array||Uint32Array.from({length:position.count},(_,i)=>i);
   const [lod]=opt.simplifySloppy(indices,position.array,3,null,Math.min(12000,3*Math.floor(indices.length/12)),.025);
   if(!lod.length)return;
   const [map,n]=opt.compactMesh(lod);
   for(const [key,a] of Object.entries(g.attributes)){
     const b=new Float32Array(n*a.itemSize);
     for(let i=0;i<map.length;i++)if(map[i]<n)for(let j=0;j<a.itemSize;j++)b[map[i]*a.itemSize+j]=a.array[i*a.itemSize+j];
     g.setAttribute(key,new T.BufferAttribute(b,a.itemSize));
   }
   g.setIndex(new T.BufferAttribute(lod,1));
 });
}
export async function sand(){
 await opt.ready;
 const ctx={};
 Function('globalThis',await bundle('sand3d-live',`import {build,loadCsg} from './build.js';import {PLACE,SCATTER} from '../sand3d-world/layout.js';Object.assign(globalThis,{build,loadCsg,PLACE,SCATTER});`))(ctx);
 if(!await ctx.loadCsg())throw Error('CSG required');
 const items=[...JSON.parse(read('sand3d-live/data/programs.json')).items,...JSON.parse(read('sand3d-world/data/world.json')).items];
 const task=spawn('python3',['-B','sand.py'],{stdio:['ignore','pipe','inherit']});
 const done=new Promise(resolve=>task.on('exit',resolve));
 let i=0,bytes=0;
 const models=[];
 try{
 for await(const line of createInterface({input:task.stdout})){
   const item=items[i],{root,joints,pose}=ctx.build(JSON.parse(line));
   const box=new T.Box3().setFromObject(root),s=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
   const k=i<100?1/Math.max(s.x,s.y,s.z):item.h?item.h/s.y:item.w?item.w/Math.max(s.x,s.z):1;
   const m=new T.Matrix4().makeRotationY((item.yaw||0)*Math.PI/180).multiply(new T.Matrix4().makeScale(k,k,k))
     .multiply(new T.Matrix4().makeTranslation(-center.x,-box.min.y-(item.sink||0)/k,-center.z));
   root.matrix.premultiply(m);root.updateMatrixWorld(true);
   const nodes=[...new Set(joints.map(j=>j.object))];
   if(nodes.length>118)throw Error(item.id);
   const inv=nodes.map(o=>o.matrixWorld.clone().invert());
   if(i>=165)gardenLod(root);
   const data=pack(root,o=>{ for(;o;o=o.parent)if(nodes.includes(o))return nodes.indexOf(o)+1;return 0; });
   put('Model'+i+'.bytes',data);bytes+=data.length;
   const frames=[];
   if(nodes.length)for(let t=0;t<=16;t++){
     for(const j of joints)j.value=(Math.abs(j.hi)>Math.abs(j.lo)?j.hi:j.lo)*t/16;
     pose();nodes.forEach((o,n)=>frames.push(...o.matrixWorld.clone().multiply(inv[n]).elements));
   }
   models.push({id:item.id,title:item.title,x:s.x*k,y:s.y*k,z:s.z*k,hang:!!item.hang,frames});
   if(i<100)put('Source'+i+'.txt',item.attribution+'\n\n'+item.program);
   if(++i%20===0)console.log('Sand3D',i,Math.round(bytes/1e6),'MB');
 }
 if(await done||i!==items.length)throw Error('incomplete Sand3D build '+i);
 } finally {task.kill()}
 put('Museum.txt',JSON.stringify({models,spots:ctx.PLACE,scatter:ctx.SCATTER}));
 put('SandCredits.txt',items.map(it=>it.title+' — '+it.attribution).join('\n'));
}

// Bind the supplied GLBs once. On the device the same rig and motion code drive
// the original rigid pivots and each two-weight chain, without a GLTF decoder.
export async function toys(){
 for(const [name,dir] of [['Kit','leaf-kit'],['Keeper','lantern-keeper']]){
   const ctx={},base=dir+'/js';
   const loader=await bundle(base,"import {buildRig} from './rig.js';globalThis.rig=buildRig()",s=>s.replace('loader.loadAsync(`${base}${name}.glb`)','loader.parseAsync(part(name),"")'));
   Function('globalThis','part','document',loader)(ctx,id=>Uint8Array.from(source(dir+'/assets/parts/'+id+'.glb')).buffer,{createElement:()=>createCanvas(64,48)});
   const {root}=await ctx.rig,all=[],order=[],inv=[];
   root.traverse(o=>all.push(o));
   function add(o,inverse){
     const i=order.indexOf(all.indexOf(o));if(i>=0)return i;
     inv.push((inverse||o.matrixWorld.clone().invert()).elements);
     return order.push(all.indexOf(o))-1;
   }
   put(name+'.bytes',pack(root,o=>o.skeleton?o.skeleton.bones.map((b,i)=>add(b,o.skeleton.boneInverses[i])):add(o)));
   if(order.length>118)throw Error(name);
   const runtime=await bundle(base,`
     import {buildRig} from './rig.js';
     import {Character,PRINCIPLES} from './motion.js';
     import {Matrix4} from 'three';
     const rig=buildRig(),c=new Character(rig),all=[],m=new Matrix4();
     rig.root.traverse(o=>all.push(o));
     const bones=${JSON.stringify(order)}.map(i=>all[i]),bind=${JSON.stringify(inv)}.map(a=>new Matrix4().fromArray(a));
     const f=new Float32Array(4+bones.length*16);
     globalThis.info=()=>JSON.stringify({bones:bones.length,names:PRINCIPLES.map(p=>p[1]),notes:PRINCIPLES.map(p=>p[2])});
     globalThis.command=i=>{
       if(i===0)c.jump();else if(i===1||i===2)c.play(i===1?'wave':'take');
       else if(i>=10){const k=PRINCIPLES[i-10][0];c.P[k]=!c.P[k]}
       else if(i===3)c.params.weight=(c.params.weight+.25)%1.25;
       else if(i===4)c.params.ex=c.params.ex>=2?.5:c.params.ex+.5;
     };
     globalThis.frame=(dt,x,y,run,lx,ly)=>{
       c.update(dt,{move:{x,y},run,look:lx===9?null:{x:lx+c.pos.x,y:ly,z:c.pos.z+1}});
       rig.root.updateMatrixWorld(true);
       f.set([c.pos.x,c.y,c.pos.z,c.P.staging?1:0]);
       for(let i=0;i<bones.length;i++)m.multiplyMatrices(bones[i].matrixWorld,bind[i]).toArray(f,4+i*16);
       return f;
     }`,(s,path)=>path.endsWith('/rig.js')?s.replace(/async function loadParts[\s\S]*?return out;\s*}/,`
       function loadParts(){
         const out={};
         for(const key of ${name==='Kit'?'Object.keys(PARTS)':'NAMES'}){
           const geo=new THREE.BufferGeometry();
           geo.setAttribute('position',new THREE.Float32BufferAttribute([],3));
           out[key]={geo,mat:new THREE.MeshBasicMaterial()};
         }
         return out;
       }`).replace('async function buildRig','function buildRig').replace('await loadParts','loadParts'):s);
   const test={};Function('globalThis',runtime)(test);
   console.log(name,order.length,test.frame(.016,1,0,1,9,0).length);
   put(name+'Script.txt',runtime);
 }
}
import {loadImage} from '@napi-rs/canvas';
export async function story(){
 const ctx={};
 Function('globalThis',await bundle('ffvii-story',`
 import {chapters} from './story.js';import {cues} from './film.js';
 import {frames} from './cards.js';import {stage} from './art.js';import {cardstock} from './material.js';
 Object.assign(globalThis,{stage,frames,cues,chapters,defs:cardstock()});`))(ctx);
 const sheet=await loadImage(source('ffvii-story/cards.webp'));
 const chapters=[];
 for(let i=0;i<ctx.cues.length;i++){
   const {ground,cards}=ctx.stage(i),pieces=[];
   const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="640" viewBox="-750 -310 1500 640"><defs>'+ctx.defs.match(/<radialGradient[\s\S]*?<\/radialGradient>/)[0]+'</defs>'+ground.replace(/<rect[^>]+url\(#fiber\)[^>]+>/,'')+'</svg>';
   const canvas=createCanvas(1500,640);
   canvas.getContext('2d').drawImage(await loadImage(Buffer.from(svg)),0,0);
   put('Page'+i+'.bytes',canvas.toBuffer('image/png'));
   for(const match of cards.matchAll(/data-kind="(\w+)" data-x="(.*?)" data-scale="(.*?)" data-row="(.*?)".*?href="#(piece-.*?)"/g)){
     const [,kind,x,s,y,id]=match;
     const [dx,dy,w,h,u,v,sw,sh]=ctx.frames[id];
     pieces.push({x:+x,y:+y,s:+s,kind,dx,dy,w,h,u,v,sw,sh});
   }
   if(!pieces.length)throw Error('No pieces');
   const c=ctx.chapters[i]||{title:'Five hundred years later',place:'The ruins of Midgar',paragraphs:ctx.chapters.at(-1).paragraphs.slice(-1)};
   chapters.push({...c,cues:ctx.cues[i],pieces});
 }
 const atlas=createCanvas(2048,4308);atlas.getContext('2d').drawImage(sheet,0,0);
 put('Cards.bytes',atlas.toBuffer('image/png'));put('Journey.txt',JSON.stringify({chapters}));
}
export async function materials(){
 const code=await bundle('texgen',`
 import {generate,MATERIALS,STYLES,OVERLAYS} from './texgen.js';
 const materials=Object.keys(MATERIALS),styles=Object.keys(STYLES),overlays=Object.keys(OVERLAYS);
 globalThis.info=()=>JSON.stringify({materials,styles,overlays});
 globalThis.frame=(seed,i,j,k,hue,scale)=>generate({seed,material:materials[i],style:styles[j],overlay:overlays[k],hue,scale,w:64,h:64}).data;`);
 put('Materials.txt',code);
 const ctx={};Function('globalThis',code)(ctx);console.log(ctx.frame(1,0,0,0,0,1).length);
 const art={};
 Function('globalThis',await bundle('texgen',`import {CHARACTERS} from './characters.js';import {ASSETS} from './assets.js';import {generate} from './texgen.js';Object.assign(globalThis,{CHARACTERS,ASSETS,generate})`))(art);
 const titles=[];
 for(const [key,c] of Object.entries({...art.CHARACTERS,...art.ASSETS})){
   const group=new T.Group(),colors=c.slots.map(slot=>{
     if(!slot.material)return new T.Color(...(slot.flat||slot.color||[.5,.5,.5]));
     const {data}=art.generate({...slot,w:16,h:16}),color=new T.Color(0);let n=0;
     for(let i=0;i<data.length;i+=4)if(data[i+3]){color.r+=data[i];color.g+=data[i+1];color.b+=data[i+2];n++}
     return color.multiplyScalar(1/Math.max(1,255*n)).convertSRGBToLinear();
   });
   for(const p of c.build(1)){
     const o=new T.Mesh(p.geometry,new T.MeshBasicMaterial({color:colors[p.slot]}));group.add(o);
   }
   const box=new T.Box3().setFromObject(group),s=box.getSize(new T.Vector3());
   group.scale.setScalar(1/Math.max(s.x,s.y,s.z));group.position.copy(box.getCenter(new T.Vector3())).multiplyScalar(-group.scale.x);
   put('Sample'+titles.length+'.bytes',pack(group));titles.push(c.label||key);
 }
 put('Cast.txt',titles.join('\n'));
}
export async function forms(){
 const ctx={};
 Function('globalThis',await bundle('mycelia',"import {build} from './mesher.js';import {NAMES} from './forms.js'; Object.assign(globalThis,{build,NAMES})"))(ctx);
 put('Forms.txt',ctx.NAMES.join('\n'));
 for(let i=0;i<6;i++){
   const {lodPos,lodTris}=ctx.build(i,{target:52000,sdfRes:56,lod:2});
   console.log(i,lodPos.length,lodTris.length);
   const a=new Int32Array([lodPos.length/3,lodTris.length]);
   put('Form'+i+'.bytes',Buffer.concat([a,lodPos,new Int32Array(lodTris)].map(v=>Buffer.from(v.buffer,v.byteOffset,v.byteLength))));
 }
}
const mesh=(geometry,color=0xffffff)=>new T.Mesh(geometry,new T.MeshBasicMaterial({color}));
export async function coast(){
 const ctx={};
 Function('globalThis',await bundle('texgen',`import {PARENT} from './anim.js';globalThis.bones=Object.keys(PARENT);import {COAST_DEF} from './waker-world.js';import {ASSETS} from './assets.js';import {CHARACTERS} from './characters.js';Object.assign(globalThis,{COAST_DEF,ASSETS,CHARACTERS})`))(ctx);
 const coast=new T.Group(),spots=[];
 const palette={sand:0xf9d789,ww_meadow:0x89ca45,ww_cliff:0xb2875d,ww_roof:0xcc6241,ww_wood:0x925833,ww_leaf:0x54a534,ww_bark:0x955637};
 function tint(slot){
   if(slot?.colorA)return new T.Color(...slot.colorA).convertSRGBToLinear();
   return palette[slot?.material||slot]||0xe5c795;
 }
 ctx.COAST_DEF.build({
   add(g,slot){coast.add(mesh(g,tint(slot)))},
   water(){},sky(){},gem(){},flock(){},
   put(key,x,y,z,angle=0,s=1){
     const c=ctx.ASSETS[key],group=new T.Group();
     for(const p of c.build(1))group.add(mesh(p.geometry,tint(c.slots[p.slot])));
     group.rotation.y=angle;group.position.set(x,y,z);group.scale.setScalar(s);coast.add(group);
   },
   npc(key,x,y,z,angle,opts){
     if(!opts.personName)return;
     const c=ctx.CHARACTERS[key]||ctx.ASSETS[key],group=new T.Group();
     for(const p of c.build(1)){
       const o=mesh(p.geometry,tint(c.slots[p.slot]));
       o.bone=ctx.bones.indexOf(p.bone||'chest');
       if(o.bone<0)throw Error('Unknown joint '+p.bone);
       group.add(o);
     }
     put('Islander'+spots.length+'.bytes',pack(group,o=>o.bone));spots.push({x,y,z,name:opts.personName});
   }
 });
 console.log(spots.length);
 put('Coast.bytes',pack(coast));put('Island.txt',JSON.stringify({spots}));
}
export async function town(){
 const c={};
 Function('globalThis',await bundle('festival',`import {planTown} from './town.js';import {buildBody,bakeClips,CLIP} from './rig.js';Object.assign(globalThis,{planTown,buildBody,bakeClips,CLIP})`,s=>s.replaceAll('three/webgpu','three')))(c);
 const t=c.planTown();console.log(c.CLIP,t.geo.position.length,t.walk.length);
 for(const [name,data] of [['Town',t.geo],['Glow',t.glow]]){
   const g=new T.BufferGeometry();
   for(const key of ['position','normal','color'])g.setAttribute(key,new T.BufferAttribute(data[key],3));
   g.setIndex(new T.BufferAttribute(data.index,1));put(name+'.bytes',pack(mesh(g)));
 }
 put('Walk.bytes',Buffer.from(t.walk));
 const body=c.buildBody(1),{skin,position,aux}=body.attributes;
 const color=[],ids=[],weights=[];
 const palette=[0xe4a17e,0x271930,0xd3484b,0x575893,0x331929,0xe59e55,0xeda440,0xffdd76,0x2e212d,0x914450];
 for(let i=0;i<position.count;i++){
   color.push(...new T.Color(palette[skin.getW(i)]).toArray());
   ids.push(skin.getX(i),skin.getY(i));weights.push(skin.getZ(i),1-skin.getZ(i));
 }
 body.setAttribute('color',new T.Float32BufferAttribute(color,3));
 body.setAttribute('skinIndex',new T.Float32BufferAttribute(ids,2));
 body.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,2));
 put('Guest.bytes',pack(mesh(body),()=>Array.from({length:18},(_,i)=>i)));
 put('Dances.bytes',Buffer.from(c.bakeClips().tex.image.data.buffer));
}
export async function trees(){
 const ctx={};Function('globalThis',await bundle('million-trees',`import {buildSpecies} from './trees.js';globalThis.trees=buildSpecies()`))(ctx);
 for(const [i,a] of ctx.trees.entries()){
   const f=new Float32Array(a.vertices),u=new Uint8Array(a.vertices);
   const p=[],c=[],n=[];
   for(let j=0;j<f.length;j+=10){
     p.push(...f.subarray(j,j+3));n.push(...f.subarray(j+3,j+6));
     const layer=u[j*4+35],tint=new T.Color([3,4,10].includes(layer)?0x785444:[0x32704b,0x8dba54,0xbad555,0x316149,0xe38439,0x829737][i]);
     c.push(...tint.multiplyScalar(.22+u[j*4+32]/240).toArray());
   }
   const g=new T.BufferGeometry();
   for(const [k,b] of Object.entries({position:p,normal:n,color:c}))g.setAttribute(k,new T.Float32BufferAttribute(b,3));
   g.setIndex(new T.BufferAttribute(a.indices,1));
   const root=mesh(g);await opt.ready;gardenLod(root);
   put('Tree'+i+'.bytes',pack(root));
   // Crown silhouette from the supplied branch vertices, sampled in height bands.
   const crown=new T.Group(),palette=[0x32704b,0x8dba54,0xbad555,0x316149,0xe38439,0x829737];
   const trunk=mesh(new T.CylinderGeometry(.06,.29,a.height*.88,5),0x755439);
   trunk.position.y=a.height*.44;crown.add(trunk);
   for(let level=0;level<5;level++){
     const y=a.height*(.32+level*.142);
     let reach=.15;
     for(let j=0;j<f.length;j+=10)if(Math.abs(f[j+1]-y)<a.height*.09)
       reach=Math.max(reach,Math.hypot(f[j],f[j+2]));
     const piece=mesh(new T.IcosahedronGeometry(1),new T.Color(palette[i]).multiplyScalar(.56+.14*level));
     piece.position.set(Math.cos(level*2)*reach*.16,y,Math.sin(level*2)*reach*.16);
     piece.rotation.y=level;piece.scale.set(reach*.96,a.height*.18,reach*.96);crown.add(piece);
   }
   put('Crown'+i+'.bytes',pack(crown));
 }
}
export async function planet(){
 const ctx={};Function('globalThis',await bundle('planetfall',`import * as p from './planet.js';globalThis.p=p`))(ctx);
 const {terrainHeight,SITE_DIR,R,biome,info,col}=ctx.p;
 const center=new T.Vector3(...SITE_DIR),east=new T.Vector3().crossVectors(new T.Vector3(0,1,0),center).normalize();
 const north=new T.Vector3().crossVectors(center,east),v=new T.Vector3(),tint=new T.Color();
 for(const [i,width] of [0,95000,4100,210].entries()){
   const g=i===0?new T.SphereGeometry(1,320,160):new T.PlaneGeometry(width,width,200,200);
   const a=g.attributes.position,colors=[];
   for(let j=0;j<a.count;j++){
     if(!i)v.fromBufferAttribute(a,j);else v.copy(center).addScaledVector(east,a.getX(j)/R).addScaledVector(north,a.getY(j)/R).normalize();
     const h=terrainHeight(v.x,v.y,v.z,i?width/200:18000);
     biome(h,1,v.y,info,0,0);
     if(h<0)tint.set(0x246492);else tint.setRGB(col[0],col[1],col[2]);
     colors.push(...tint.toArray());
     if(i)a.setXYZ(j,a.getX(j),Math.max(0,h),-a.getY(j));
     else{v.multiplyScalar(1+Math.max(0,h)/R);a.setXYZ(j,v.x,v.y,v.z)}
   }
   g.computeVertexNormals();g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
   put('Planet'+i+'.bytes',pack(mesh(g)));
 }
 put('Site.txt',JSON.stringify({x:center.x,y:center.y,z:center.z,h:terrainHeight(...SITE_DIR,1)}));
}
// Each original style owns its own scene, update loop, ray tests, action and
// camera. Replace only its WebGL pipeline. Bake geometry, stream local-to-world
// matrices in a fixed table to Unity, reserving slots for newly spawned pieces.
export async function paintings(){
 const {STYLES}=await import('data:text/javascript;base64,'+source('painting-styles/lib/catalog.js').toString('base64'));
 for(const [index,style] of STYLES.entries()){
   const code=await bundle('painting-styles',`
   import {createDemo} from './styles/${style.id}.js';
   const input={keys:new Set(),axis:()=>axis,consumeDrag:()=>drag,pointer:{x:0,y:0}};
   let axis={x:0,y:0},drag={dx:0,dy:0},elapsed=0;
   globalThis.window={innerWidth:1000,innerHeight:620};
   const gradient={addColorStop(){}};
   const fake=new Proxy({},{get:(_,key)=>key==='getImageData'?()=>({data:[]}):()=>gradient});
   if(!globalThis.document)globalThis.document={createElement:()=>({getContext:()=>fake})};
   const timers=[];
   globalThis.setTimeout=(fn,ms)=>timers.push({fn,at:elapsed+ms*.001});
   let hit=0,status='';
   const demo=createDemo({input,renderer:{shadowMap:{}},audio:{chime(){hit=1},chord(){hit=2}},setStatus:s=>status=s,captureMode:false});
   const {scene,camera}=globalThis.stage;
   const nodes=[];
   function register(){
     scene.traverse(o=>{
       if(o.isMesh&&o.material.side!==1&&o.pose==null){
         o.pose=nodes.length;nodes.push(o);
       }
     });
   }
   demo.update(.001,0);register();globalThis.nodes=nodes;
   const buf=new Float32Array(16*(${style.count||0}+2));
   globalThis.command=k=>{if(k===0)input.onAction?.();else input.onClick?.(input.pointer);register()};
   globalThis.viewport=(w,h)=>demo.resize(w,h,1);
   globalThis.status=()=>status;
   globalThis.frame=(dt,x,y,dx,dy,pointer)=>{
     axis.x=x;axis.y=y;drag.dx=dx;drag.dy=dy;elapsed+=dt;
     input.pointer.x=Math.floor(pointer/10000)/1000-1;input.pointer.y=(pointer%10000)/1000-1;
     while(timers.length&&timers[0].at<=elapsed)timers.shift().fn();
     demo.update(dt,elapsed);scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);
     camera.matrixWorld.toArray(buf,0);buf[16]=camera.fov;buf[17]=hit;hit=0;buf.fill(0,32);
     for(let i=0;i<Math.min(nodes.length,buf.length/16-2);i++){
       const o=nodes[i];if(!o.visible||!o.parent)continue;
       o.matrixWorld.toArray(buf,32+i*16);
     }
     return buf;
   } `,(s,path)=>path.endsWith('common.js')?s.replace(/export function makeFbmTexture[\s\S]*?export const GLSL_NOISE/,`
   export function makeFbmTexture(){return new THREE.Texture()}
   export const makeCraquelureTexture=makeFbmTexture,makeGessoReliefTexture=makeFbmTexture,makeGoldLeafTexture=makeFbmTexture;
   export const GLSL_NOISE`).replace(/export class PainterlyPipeline[\s\S]*?export class InputState/,`
   export class PainterlyPipeline{constructor(r,scene,camera){globalThis.stage={scene,camera}}resize(){}render(){}}
   export class InputState`):s);
   const ctx={};
   Function('globalThis','window','document',code)(ctx,{innerWidth:1000,innerHeight:620},{createElement:()=>createCanvas(64,64)});
   ctx.frame(.016,1,0,0,0,10001000);
   for(let i=0;i<12;i++)ctx.command(0);
   const group=new T.Group();
   for(const o of ctx.nodes){
     const m=o.material,u=m.uniforms||{},color=m.color||Object.values(u).find(x=>x.value?.isColor)?.value||new T.Color(style.accent);
     const piece=mesh(o.geometry,color);piece.pose=o.pose;group.add(piece);
   }
   style.count=ctx.nodes.length;
   const bytes=pack(group,o=>o.pose);
   console.log(style.id,style.count,bytes.length);
   put('Art'+index+'.bytes',bytes);
   const runtime=code.replace(/new Float32Array\(16 \* \(0 \+ 2\)\)/,'new Float32Array('+(16*(style.count+2))+')');
   const test=vm.createContext({});vm.runInContext(runtime,test);
   if(test.frame(.016,0,0,0,0,0).length!==16*(style.count+2))throw Error(code.match(/.*const buf = .*/)?.[0]||'buffer mismatch');
   put('Art'+index+'Script.txt',runtime);
 }
 put('ArtList.txt',JSON.stringify({styles:STYLES}));
}
export function glass(){
 const s=read('pour/vessels.js'),defs=Function(s.slice(s.indexOf('const WALL'),s.indexOf('function strokeOutline'))+';return DEFS;')();
 put('Glass.txt',JSON.stringify({items:defs.map(d=>({name:d.name,x:d.home[0],z:-d.home[1],y:d.rest||0,
   profile:d.chain.slice(1).map(([r,h],i)=>[...d.chain[i],r,h]).concat(d.extra||[]).flat()}))}));
}
export async function robot(){
 const code=await bundle('nedo-lab',`
 import {geometry} from './scenes.js';
 const a=new Float32Array(1+7*24000);
 globalThis.frame=(time,x,y,z,mode,score)=>{
   const g=geometry({mode:mode&1?'lab':'game',hand:[x,y,z],held:!!(mode&2),goal:score,score,time});
   a[0]=g.p.length/3;a.set(g.p,1);a.set(g.c,1+g.p.length);return a;
 };`,(s,path)=>path.endsWith('scenes.js')?s.slice(s.indexOf('import { Geometry'),s.indexOf('export function scarfMesh'))+s.slice(s.indexOf('export const targets')):s);
 const test=vm.createContext({});vm.runInContext(code,test);
 for(let i=0;i<4;i++)console.log('Robot vertices',test.frame(0,.1,.5,.1,i,3)[0]);
 put('Robot.txt',code);
}
