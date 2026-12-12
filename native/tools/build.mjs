import {cities,road,machines,jazz,verdigris,giant,paper} from './ports.mjs';
import {race,teams,pads} from './race.mjs';
import {arcade} from './arcade.mjs';
import {expeditions} from './expeditions.mjs';
import {tidewater} from "./tidewater.mjs";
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
// Keep category membership, order and preview identifiers in one place.
const home=String(source('index.html'));
const shelves=['games','tech-demos'].map(id=>{
  const section=home.split('<section id="'+id+'"')[1].split('</section>')[0];
  return Array.from(section.matchAll(/src="assets\/previews\/([a-z0-9-]+)\.jpg/g),m=>m[1]);
});
const ids=shelves.flat();
const library=Array.from(readFileSync('../Assets/Scripts/Playground.cs','utf8').matchAll(/^        \("([a-z0-9-]+)","/gm),m=>m[1]);
if(new Set(ids).size!==ids.length||ids.length!==library.length||library.some(id=>!ids.includes(id)))
  throw Error('Website and Unity library must match');
put('Shelves.txt',shelves.map(list=>list.join(',')).join('\n'));
for(const name of ids)
  put(name+'.jpg',source('assets/previews/'+name+'.jpg'));
put('AppIcon.png',source('pebblepaws/paw.png'));
put('AppIcon.png.meta',readFileSync('AppIcon.meta'));
const files = [...String(source('pebblepaws/index.html')).matchAll(/<script src="([\w-]+\.js)/g)];
if (!files.length) throw Error('No Pebblepaws scripts');
// Android JavaScriptCore predates optional chaining and nullish coalescing.
const dig = ['(function(){',readFileSync('raster.js'),readFileSync('platform.js'),...files.map(([,file])=>{
  const src=String(source('pebblepaws/'+file));
  if(file!=='cave.js')return src;
  const a=src.indexOf('function tile('),b=src.indexOf('function cavern(');
  if(a<0||b<=a)throw Error('Pebblepaws tile boundary changed');
  const c=src.indexOf('function entrance(',b),d=src.indexOf('    light(-33,-28,36',c);
  if(c<=b||d<=c)throw Error('Pebblepaws entrance changed');
  return src.slice(0,a)+readFileSync('mine.js')+src.slice(b,c)+
    src.slice(c,d).replace('function entrance','function entranceArt')+'}}\n'+
    'function entrance(left,right,t){cachedEntrance(left,right); if(left< -24&&right> -90){\n'+src.slice(d);

}),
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
const game = await rally(race());
if(game.includes('WebGLRenderer')) throw Error('Unexpected renderer in game bundle');
put('Rally.txt',game);
put('Notices.txt',source('tandem-rally/THIRD_PARTY.md')+'\n'+readFileSync('node_modules/three/LICENSE')+
  '\n'+source('gloamhollow/THIRD_PARTY.md')+'\n'+String(readFileSync('node_modules/three/LICENSE')).replace(/Copyright .*/, 'Copyright (c) xikhar (pixelcore)'));
// Execute the web model factories only at build time. All Unity receives is mesh data.
const factories=await rally(teams+"export {TEAMS}; export {buildWorld, makeKart,makeGiftBox,makeItemMesh} from './models.js'; export {buildTrack,HALF} from './track.js';",true);
const {buildWorld,makeKart,makeGiftBox,makeItemMesh,buildTrack,TEAMS,HALF}=await import('data:text/javascript;base64,'+Buffer.from(factories).toString('base64'));
globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){}})})};
const scene=new THREE.Scene();
const track=buildTrack();
buildWorld(scene,track);
// The distant grass skirt must be below the lowest point of the circuit.
// At the starting line the road lies below the browser skirt's fixed Y.
const skirt=scene.children.find(o=>o.geometry?.type==='CircleGeometry'&&o.geometry.parameters.radius>500);
if(skirt)skirt.position.y=track.H.reduce((a,b)=>Math.min(a,b),0)-2;
function addPad(i,lat,width){
  const p=track.point(i,lat);
  const slope=Math.atan((track.trackH((i+1)%track.N,lat)-track.trackH(i,lat))/track.ds);
  for(let j=0;j<5;j++){
    const strip=new THREE.Mesh(new THREE.PlaneGeometry(width,.7),new THREE.MeshBasicMaterial({color:j%2?0xff9a2a:0xffe25a}));
    strip.rotation.set(-Math.PI/2-slope,track.heading[i],Math.PI,'YXZ');
    strip.position.copy(p);strip.position.y+=.14;strip.translateY((j-2)*.68);
    scene.add(strip);
  }
}
Function('addPad','T','HALF',pads)(addPad,track,HALF);
put('Meadow.bytes',exportMesh(scene));
TEAMS.forEach((team,i)=>put('Kart'+i+'.bytes',exportMesh(makeKart(team).group)));
put('Teams.txt',TEAMS.map(t=>t.name+'  ·  '+t.cls).join('\n'));
put('Gift.bytes',exportMesh(makeGiftBox()));
for(const kind of ['honey','acorn'])put(kind+'.bytes',exportMesh(makeItemMesh(kind)));

await games(put);

await adventures(put);
await tidewater(put);
await expeditions(put);
await arcade(put);

await cities(put);await road(put);await machines(put);await jazz(put);await verdigris(put);await paper(put);await giant(put);

// Generate native data from the same authored sources as the website.
const studio=await import('./studio.mjs');
for(const task of ['robot','glass','toys','story','materials','forms','coast','town','trees','planet','paintings','sand'])await studio[task]();
const credits=['million-trees/THIRD_PARTY.md','nedo-lab/THIRD_PARTY.md','nedo-lab/vendor/LICENSE-Apache-2.0'].map(f=>String(source(f)));
credits.push('Sand3D · CC BY 4.0 · Unity mesh conversion and mobile levels of detail\n'+readFileSync(out+'SandCredits.txt','utf8'));
put('Notices.txt',readFileSync(out+'Notices.txt','utf8')+'\n'+credits.join('\n'));
