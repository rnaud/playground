import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {source} from './source.mjs';
import {exportMesh} from './mesh.mjs';
import {LEVELS,SHOP,LOOT_VALUE} from '../../undermine/levels.js';

const read=name=>String(source('undermine/'+name+'.js'));
function section(s,a,b){
  const start=s.indexOf(a),end=b?s.indexOf(b,start):s.length;
  if(start<0||end<=start)throw Error('Missing Undermine section '+a);
  return s.slice(start,end).replaceAll('export ','');
}
export async function heist(put){
  const world=read('world'),game=read('game'),scene=read('scene');
  // Keep the full CPU volume and original rules. Unity takes the place of
  // the two WebGPU textures and consumes the dirty flag after a stroke.
  const core=section(read('env'),'const CELL','const MAX_LIGHTS')+
    section(world,'const N =','function makeNoiseTexture')+
    `const volData=new Uint8Array(N*4),projData=new Uint8Array(NX*NY*4);
     const volTex={addLayerUpdate(){},layerUpdates:{clear(){}}},projTex={};`+
    section(world,'function makeBuildings');
  const tools=section(scene,'const box =','function makeSign')+
    'function makeSign(){return litMat(0x704232)}\n'+
    section(scene,'function makeProp','function makeRails')+
    section(scene,'function makeTools','void uniform');
  const mat=color=>new THREE.MeshBasicMaterial({color});
  const {World,buildStreet,makeProp,makePump,makeCart,makeTools}=Function(
    'THREE','litMat','glowMat','facadeMat','vec3',core+tools+
    ';return {World,buildStreet,makeProp,makePump,makeCart,makeTools}')(THREE,mat,mat,()=>mat(0x70584d),()=>0);
  const streets=LEVELS.map((L,i)=>{
    const w=new World();
    w.generate(L);
    put('Ground'+i+'.bytes',Buffer.from(w.d));
    const street=buildStreet(L,w);
    const loot=street.loot.map(({pos,group,kind})=>{
      group.removeFromParent();group.position.setScalar(0);
      if(i===0)put(kind+'.bytes',exportMesh(group));
      return {kind,pos:pos.toArray()};
    });
    put('Street'+i+'.bytes',exportMesh(street.group));
    return {c:w.cellarBox,v:w.vaultBox,stairs:street.stairs.toArray(),loot};
  });
  for(const [name,obj] of Object.entries({brace:makeProp(2,0),engine:makePump(),cart:makeCart(),...makeTools().userData.tools})){
    obj.visible=true;put('Heist_'+name+'.bytes',exportMesh(obj));
  }
  const constants={LEVELS,SHOP,LOOT_VALUE,streets};
  const script=`import {Vector3} from 'three/src/math/Vector3.js';
    const THREE={Vector3,Group:class{add(){}remove(){}clear(){}}};
    const ${Object.entries(constants).map(([k,v])=>k+'='+JSON.stringify(v)).join(',')};
    ${core}
    ${section(game,'const R =','  _animate(dt) {')}
    _animate(){}
    }
    ${readFileSync('heist.js','utf8')}`;
  const result=await build({stdin:{contents:script,resolveDir:process.cwd()},bundle:true,format:'iife',target:'es2017',write:false});
  put('Undermine.txt',result.outputFiles[0].text);
}
