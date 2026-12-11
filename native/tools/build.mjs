import {adventures} from './adventures.mjs';
import {games} from './games.mjs';
import {source} from './source.mjs';
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {build,transform} from 'esbuild';
import * as THREE from 'three';
import {exportMesh} from './mesh.mjs';

process.chdir(import.meta.dirname);
const out = '../Assets/Resources/Bundles/';
mkdirSync(out,{recursive:true});
const put = (name,data) => writeFileSync(out+name,data);
for(const name of ['pebblepaws','murmuration','tandem-rally','topple','floodgate','chimes','bramblewick','qanat'])
  put(name+'.jpg',source('assets/previews/'+name+'.jpg'));
put('AppIcon.png',source('pebblepaws/paw.png'));
put('AppIcon.png.meta',readFileSync('AppIcon.meta'));
const files = [...String(source('pebblepaws/index.html')).matchAll(/<script src="([\w-]+\.js)/g)];
if (!files.length) throw Error('No Pebblepaws scripts');
// Android JavaScriptCore predates optional chaining and nullish coalescing.
const dig = ['(function(){',readFileSync('platform.js'),...files.map(([,file])=>source('pebblepaws/'+file)),
  readFileSync('dig.js'), '})();'].join('\n');
put('Dig.txt',(await transform(dig,{target:'es2017'})).code);

const rally = async (entry,models=false) => {
  const compiled=await build({stdin:{contents:entry,resolveDir:process.cwd()},platform:'neutral',target:models?'esnext':'es2017',
    mainFields:['module','main'],bundle:true,write:false,format:models?'esm':'iife',
    plugins:[{name:'game-source',setup(api){
      if(!models){
        api.onResolve({filter:/^three$/},()=>({path:'math',namespace:'math'}));
        api.onLoad({filter:/.*/,namespace:'math'},()=>({contents:`
          export {Vector3} from 'three/src/math/Vector3.js';
          export {Quaternion} from 'three/src/math/Quaternion.js';
          export {CatmullRomCurve3} from 'three/src/extras/curves/CatmullRomCurve3.js';
        `,resolveDir:process.cwd()}));
      }
      api.onResolve({filter:/^\.\/(models|physics|track)\.js$/},args=>({path:args.path.slice(2),namespace:'rally'}));
      api.onLoad({filter:/.*/,namespace:'rally'},args=>({contents:source('tandem-rally/'+args.path),resolveDir:process.cwd()}));
    }}]});
  return compiled.outputFiles[0].text;
};
const game = await rally(readFileSync('rally.js','utf8'));
if(game.includes('WebGLRenderer')) throw Error('Unexpected renderer in game bundle');
put('Rally.txt',game);
put('Notices.txt',source('tandem-rally/THIRD_PARTY.md')+'\n'+readFileSync('node_modules/three/LICENSE'));
// Execute the web model factories only at build time. All Unity receives is mesh data.
const factories=await rally("export {buildWorld, makeKart} from './models.js'; export {buildTrack} from './track.js';",true);
const {buildWorld,makeKart,buildTrack}=await import('data:text/javascript;base64,'+Buffer.from(factories).toString('base64'));
globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){}})})};
const scene=new THREE.Scene();
const track=buildTrack();
buildWorld(scene,track);
// The distant grass skirt must be below the lowest point of the circuit.
// At the starting line the road lies below the browser skirt's fixed Y.
const skirt=scene.children.find(o=>o.geometry?.type==='CircleGeometry'&&o.geometry.parameters.radius>500);
if(skirt)skirt.position.y=track.H.reduce((a,b)=>Math.min(a,b),0)-2;
put('Meadow.bytes',exportMesh(scene));
put('Kart.bytes',exportMesh(makeKart({riders:['bunny','mouse'],color:0xff7aa8,dark:0xd04a80,shirt:[0xffd84a,0x4ac8ff]}).group));

await games(put);

await adventures(put);
