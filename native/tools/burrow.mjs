import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import * as THREE from 'three';
import {source} from './source.mjs';
import {exportMesh} from './mesh.mjs';
const read=n=>String(source('burrow/'+n+'.js'));
function cut(s,a,b){
  const i=s.indexOf(a),j=b?s.indexOf(b,i):s.length;
  if(i<0||j<=i)throw Error('Missing Burrow section '+a);
  return s.slice(i,j).replaceAll('export ','');
}

// Bake the original GPU generator into two X-major channels. Keep the whole
// world editable, including regions outside the camera's rolling 48 m cube.
function bake({H,FEAT:F,noise}){
  const density=Buffer.alloc(512*128*512),material=Buffer.alloc(density.length);
  const mix=(a,b,t)=>a+(b-a)*t,clamp=x=>Math.min(1,Math.max(0,x));
  const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
  const sample=(x,y,z,ch)=>{
    const a=Math.floor(x),b=Math.floor(y),c=Math.floor(z),u=x-a,v=y-b,w=z-c;
    const lookup=(j,k)=>{
      const offset=((j&63)*64+(k&63)*4096)*4+ch;
      return mix(noise[offset+(a&63)*4],noise[offset+((a+1)&63)*4],u);
    };
    return mix(mix(lookup(b,c),lookup(b+1,c),v),mix(lookup(b,c+1),lookup(b+1,c+1),v),w)/255;
  };
  const nz=(x,y,z,scale,ch)=>sample(x*64/scale-.5,y*64/scale-.5,z*64/scale-.5,ch);
  const {hollow:h,hollowR:r,lake:l,lakeR:t,cellar:c,cellarH:b}=F;
  for(let k=0;k<512;k++)for(let i=0;i<512;i++){
    const x=i*.75-192,z=k*.75-192,o=k*512+i;
    const gx=(H.h[o+(i<511?1:0)]-H.h[o-(i>0?1:0)])/1.5;
    const gz=(H.h[o+(k<511?512:0)]-H.h[o-(k>0?512:0)])/1.5;
    const normal=1/Math.sqrt(1+gx*gx+gz*gz);
    const hol=((x-h.x)/r.x)**2+((z-h.z)/r.z)**2,lake=((x-l.x)/t.x)**2+((z-l.z)/t.z)**2;
    const cellar=Math.max(Math.abs(x-c.x)-b.x,Math.abs(z-c.z)-b.z);
    const near=F.geodes.find(g=>(x-g.x)**2+(z-g.z)**2<16);
    for(let j=0;j<128;j++){
      const y=j*.75-70,index=i+j*512+k*65536,d=H.h0[o]-y;
      let s=(H.h[o]-y)*normal,m=d<.75?0:d<4.35?1:d<7.9?2:4;
      if(d>13&&y>-66&&nz(x,y,z,260,2)>.658){
        const a=nz(x,y*1.7,z,168,0)-.5,b=nz(x,y*1.7,z,168,1)-.5;
        const radius=.03+smooth(.6,.82,nz(x+31,y*1.7+7,z+19,61,0))*.045;
        s=Math.min(s,Math.max(14.5-d,-65-y,(Math.sqrt(a*a+b*b)-radius)*52+Math.max(.66-nz(x,y,z,260,2),0)*520));
      }
      if(hol<2||lake<2){
        const bump=nz(x,y,z,23,2)-.5;
        s=Math.min(s,Math.max((Math.sqrt(hol+((y-h.y)/r.y)**2)-1)*6.5+bump*3.2,h.y-r.y*.52-y+bump*1.2),
          (Math.sqrt(lake+((y-l.y)/t.y)**2)-1)*8.5+bump*4);
      }
      s=Math.min(s,Math.max(cellar,Math.abs(y-c.y)-b.y));
      if(d>2&&d<11&&cellar>6&&hol>1.7&&nz(x+11.3,y*2.3,z+4.1,66,3)+(nz(x,y,z,41,2)-.5)*.25>.64)m=3;
      if(m===4&&Math.abs(nz(x,y,z,41,1)-.5+(nz(x+11.3,y*2.3,z+4.1,66,0)-.5)*.35)<.01)m=5;
      if(near){
        const dst=Math.sqrt((x-near.x)**2+(y-near.y)**2+(z-near.z)**2)-near.w;
        s=Math.min(s,dst);if(dst<.85)m=6;
      }
      density[index]=j<3?255:j>125?0:Math.round(255*clamp(s/1.5+.5));
      material[index]=m;
    }
  }
  return [density,material];
}

export async function burrow(put){
  const env=read('env'),w=read('world'),p=read('player'),f=read('flora'),main=read('main');
  const shared=cut(env,'const CELL','const U =')+cut(env,'const FEAT','const UF =')+cut(env,'const GEODE_COLORS');
  const heights=cut(w,'const hbi','const heightTex')+cut(w,'(function placeFeatures','// ------------------------------------------------------------------ the volume');
  const player=cut(p,'const R =','function part')+cut(p,'class Player','export { R');
  const prop=(geo,color)=>new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color}));
  const lib=Function('THREE','part','prop',shared+
    cut(w,'function rng','const noiseTex')+'const H=makeHeights();'+heights+player+
    cut(f,'const casts','// ------------------------------------------------------------------ grass')+
    cut(f,'function tube','  const woodM')+'const woodM=new THREE.MeshBasicMaterial(),leafM=woodM;'+
    cut(f,'const variants','export function makeSurround')+
    cut(f,'function makeCellar','  const m = new THREE.MeshBasicNodeMaterial')+
    'const m=new THREE.MeshBasicMaterial();'+cut(f,'const mesh = casts(new THREE.InstancedMesh(geo, m, n))')+
    ';return {H,FEAT,Player,makeTrees,makeCellar,makeCrystals,noise:makeNoiseTexture().image.data}')(THREE,prop,prop);
  const mole=new lib.Player(),bones=[];
  mole.group.traverse(o=>{if(o.isMesh)bones.push(o)});
  bones.forEach((o,i)=>put('Mole'+i+'.bytes',exportMesh(new THREE.Mesh(o.geometry,o.material))));
  const crystals=lib.makeCrystals();
  crystals.instanceColor=crystals.geometry.getAttribute('icol');
  put('Gems.bytes',exportMesh(crystals));
  put('Cellar.bytes',exportMesh(lib.makeCellar()));
  const trees=lib.makeTrees({x:30,z:2}),instances=[];
  for(let i=0;i<5;i++){
    const variant=new THREE.Group();
    for(let k=0;k<2;k++){
      const tree=trees.children[i*2+k],geo=tree.geometry,attr=geo.attributes.color;
      for(let j=0;j<attr.count;j++){
        const s=.55+.45*attr.getY(j);
        if(k)attr.setXYZ(j,.12*s,.32*s,.045*s);else attr.setXYZ(j,.15,.09,.046);
      }
      variant.add(prop(geo,0xffffff));
      if(!k)for(let j=0;j<tree.count;j++){
        const m=new THREE.Matrix4();tree.getMatrixAt(j,m);
        instances.push({i,m:m.toArray()});
      }
    }
    put('Oak'+i+'.bytes',exportMesh(variant));
  }
  put('Copse.txt',JSON.stringify({instances,bones:bones.length}));
  const script=`import {Vector3} from "three/src/math/Vector3.js";
import {Vector4} from "three/src/math/Vector4.js";
import {Color} from "three/src/math/Color.js";
import {Matrix4} from "three/src/math/Matrix4.js";
import {Quaternion} from "three/src/math/Quaternion.js";
import {Group} from "three/src/objects/Group.js";
import {PerspectiveCamera} from "three/src/cameras/PerspectiveCamera.js";
    const stub=class{translate(){}};
    const THREE={Vector3,Vector4,Color,Matrix4,Quaternion,Group,SphereGeometry:stub,ConeGeometry:stub,
      CylinderGeometry:stub,CircleGeometry:stub,TorusGeometry:stub};
    function part(geometry){const g=new Group();g.geometry=geometry;g.isPart=true;return g}
    const H={h:new Float32Array(512*512),h0:new Float32Array(512*512)},U={playerFade:{}},WN=64;
    ${shared}
    function place(){${heights}}
    ${cut(w,'const hbi','const heightTex')}
    ${cut(w,'const DIG_RATE','const rateOf')}
    class World{
      edit(op){const amount=this._mirror(op);if(amount>0){flush();dirty=true}return amount}
      ${cut(w,'  _mirror(op','  wake(n)')}
      ${cut(w,'  _tri(arr','export { WN')}
    ${player}
    ${cut(main,'const state =','const pips')}
    ${cut(main,'const _a = new THREE.Vector3()', '// ------------------------------------------------------------------',)}
    ${readFileSync('burrow.js','utf8')}`;
  const result=await build({stdin:{contents:script,resolveDir:process.cwd()},bundle:true,format:'iife',target:'es2017',write:false});
  put('Burrow.txt',result.outputFiles[0].text);
  put('Hills.bytes',Buffer.concat([Buffer.from(lib.H.h.buffer),Buffer.from(lib.H.h0.buffer)]));
  bake(lib).forEach((data,i)=>put('Soil'+i+'.bytes',gzipSync(data,{level:2})));
}
