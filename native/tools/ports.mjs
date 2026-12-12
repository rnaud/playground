import {readFileSync,writeFileSync} from 'node:fs';
import {createCanvas,loadImage} from '@napi-rs/canvas';
import {transform} from 'esbuild';
import {source} from './source.mjs';
export const src=file=>String(source(file)),local=file=>readFileSync(file,'utf8');
export function part(s,a,b){
  const i=s.indexOf(a),j=b?s.indexOf(b,i+a.length):s.length;
  if(i<0||j<=i)throw Error('Missing '+a+' through '+b);
  return s.slice(i,j);
}
export async function script(put,id,code){
  const result=await transform('(()=>{\n'+code+'\n})();',{target:'es2017',legalComments:'none'});
  put(id+'.txt',result.code);
}
export const save=(file,data)=>writeFileSync('../Assets/Resources/Bundles/'+file,data);
export const shared=src('shared/sim.js');
export const sim=part(shared,'function mulberry32','const $ =')+part(shared,'const MODEL_DEFS','function bindInput')+part(shared,'function updateWorld');
export const generate=(code,id='country')=>Function('mkCanvas','WORLD_ID','window',code)(createCanvas,id,{ALL_MODELS:true});

// Convert the source voxel functions to exposed surface quads offline. One
// record stores a run of adjacent faces on the same layer with identical ink.
export function pack(put,id,defs,stack=false){
  const offsets={},chunks=[];
  for(const [name,{W,L,H,fn}] of Object.entries(defs)){
    if(!fn||!W||!L||!H)continue;
    const grid=new Int32Array(W*L*H).fill(-1),layer=W*L;
    for(let z=0,i=0;z<H;z++)for(let y=0;y<L;y++)for(let x=0;x<W;x++,i++){
      const color=fn(x,y,z);
      if(color!=null)grid[i]=color;
    }
    const arr=[];
    for(let side=0;side<(stack?6:5);side++){
      const across=side<2,sign=side%2?-1:1,inc=across?W:1;
      const stride=sign*(across?1:side<4?W:layer);
      for(let z=0;z<H;z++)for(let a=0;a<(across?W:L);a++){
        const outside=across?a+sign<0||a+sign>=W:side<4?a+sign<0||a+sign>=L:z+sign<0||z+sign>=H;
        let last=-1;
        for(let b=0,k=z*layer+a*(across?1:W);b<(across?L:W);b++,k+=inc){
          const color=grid[k];
          if(color===-1||(!outside&&!(stack&&side>=4)&&grid[k+stride]!==-1)){last=-1;continue}
          if(color===last&&arr[arr.length-2]<255)arr[arr.length-2]++;
          else arr.push(color,((across?a:b)|((across?b:a)<<10)|(z<<20)),1,side);
          last=color;
        }
      }
    }
    offsets[name]=chunks.length;
    const data=Buffer.alloc(16+arr.length*3);
    [W,L,H,arr.length/4].forEach((v,k)=>data.writeInt32LE(v,4*k));
    for(let j=0,k=16;j<arr.length;j+=4,k+=12){
      data.writeUInt32LE(arr[j]>>>0,k);data.writeUInt32LE(arr[j+1]>>>0,k+4);
      data.writeUInt32LE(arr[j+2]+256*arr[j+3],k+8);
    }
    chunks.push(data);
  }
  put(id+'.bytes',Buffer.concat(chunks));return offsets;
}
export async function cities(put){
  const base=local('city.js'),g=src('getaway/game.js');
  const sourceText=sim+part(g,'// ---------- extra models','const MESH')+
    part(g,'// ---------- city layout','// ---------- render')+
    part(g,'const objective =','function render(now)');
  const built=generate(sourceText+';return {ground,MODEL_DEFS}');
  put('Downtown.bytes',built.ground.toBuffer('image/png'));
  const ids=pack(put,'CityModels',built.MODEL_DEFS);
  const view=part(g,'  const W = scene.width','  for (const o of list) R.draw')
    .replace(/  R\.(begin|ground).*\n/g,'');
  const hud=part(g,"  $('money').textContent",'  if (tgt &&');
  await script(put,'Getaway',base+'const WORLD_ID="country",ids='+JSON.stringify(ids)+';\n'+sourceText+
    '\nconst mesh=name=>MODEL_DEFS[name]; function display(now){\n'+view+hud+
    `for(const [m,x,y,r,p] of list)draw(m.name,x,y,r,p?.lift||0,1,p);
     camera(cam,eye,PITCH);
     guide(here,tgt,eye?eye.yaw+Math.PI/2:cam.a);
     title=$('money').textContent+'   HP '+Math.ceil(P.hp)+'   Heat '+lv+'/4   '+(P.car?'Car '+Math.ceil(P.car.hp)+'%':$('wpn').textContent);
     detail=big.t>0?$('big').textContent:$('job').textContent;
     data[10]=P.car?1:0;data[11]=P.rep;data[12]=P.x;data[13]=P.y;
    }
    globalThis.command=i=>{
      if(i===0)action();
      if(i===1)P.view=P.view==='top'?'fp':'top';
      if(i===3)cam.a=0; if(i===2)do{P.weapon=(P.weapon+1)%4}while(!P.has[P.weapon]);
    };
    play=(dt,dx)=>{if(P.view==='top')cam.a+=dx;else if(!P.car)P.yaw+=dx;
      update(dt);big.t-=dt;display(time*1000)};`);
  const models=generate(sim+';return MODEL_DEFS');
  const cubes=pack(put,'ExploreModels',models,true);
  for(const world of ['country','paris']){
    const name=world==='country'?'Country':'Boulevard';
    put(name+'Map.bytes',generate(sim+';return makeGround()',world).toBuffer('image/png'));
    await script(put,name,base+'const WORLD_ID="'+world+'",ids='+JSON.stringify(cubes)+';\n'+sim+
      `const city=makeWorld(MODEL_DEFS),cam={x:city.player.x,y:city.player.y,a:.6},opt={orbit:false};
      let exploded=false,angle=.88;
      globalThis.command=i=>{if(!i)act(city);if(i===4)exploded=!exploded;if(i===2)opt.orbit=!opt.orbit};
      play=(dt,dx,dy)=>{
        if(city.foot)city.foot.yaw+=dx;else cam.a+=dx;
        angle=clamp(angle+dy,.2,1.52);
        updateWorld(dt,city,cam,opt);
        camera(cam,city.foot,angle);data[9]=exploded?2:1;
        for(const o of city.objects)if(!o.ghost||o.fall)draw(o.m.name,o.x,o.y,o.rot,0,1,o.fall);
        title=(WORLD_ID==='paris'?'Paris':'Countryside')+'    '+(city.foot?'On foot':Math.round(Math.abs(city.player.vel))+' km/h');
        detail=city.foot?(nearestCar(city)?'Enter nearby car':'Move close to a car to enter'):'Drag to orbit   ·   Steer to drive';
        data[10]=city.foot?0:1;
      };`);
  }
}
export async function road(put){
  const game=src('open-road/game.js'),models=src('open-road/models.js'),events=src('open-road/events.js');
  const definitions=part(models,"'use strict'",'function orBake')+
    'function orBake(W,L,H,fn){return {W,L,H,fn}}\n'+part(models,'const orBaked =');
  const logic=part(game,'const PITCH','// ---------- drawing')+part(game,'function damp','// Ground waiting')+
    part(game,'function garageClick','// ---------- start')+part(game,'const sound =','  resize();\n  const R = 520')+'}\n';
  const world=part(src('open-road/world.js'),'const OR_CH','function orLattice');
  const baked=generate(sim+definitions+world+part(game,'const PITCH','// ---------- state')+`
    for(const car of [...CARS,...TRAFFIC,POLICE,BUS,TRACTOR])for(let i=0;i<OR_PAINTS.length;i++)
      MODEL_DEFS[(car.siren?'police':car.kind)+i]=orCarModel(car,i,0,0);
    return MODEL_DEFS`);
  const ids=pack(put,'RoadModels',baked);
  const code=local('city.js')+'const WORLD_ID="country",ids='+JSON.stringify(ids)+';\n'+sim+definitions+world+
    'const OrSound=()=>context,garage=noop;\n'+logic+
    'const OR={G,hooks,earn,toast,speedOf,TRAFFIC,mkCar,persist,skill,eachObjNear,puff,surface};\n'+
    part(events,'(() => {','const trace =')+'})();\n'+local('road.js');
  await script(put,'Road',code);
}
export async function machines(put){
  const g=src('automates/game.js'),art=Function('window',src('automates/art.js')+';return window.ART')({});
  const image=await loadImage(Buffer.from(art.png.split(',')[1],'base64'));
  const setup=part(shared,'function mulberry32','const $ =')+'const MODEL_DEFS={},def=(name,W,L,H,fn)=>MODEL_DEFS[name]={W,L,H,fn};\n'+part(g,'const WALL_FLIP','const LEVEL =')+part(g,'const CS =','// ---------- art:');
  let ids;for(const LEVEL of [1,2]){
    const name='Metro'+LEVEL;
    const code=setup+part(g,'function rayWall','function moveBody')+part(g,'const VPU','function panelMesh')+
      'function panelMesh(name,s){return {name,src:s,W:s.w,H:s.h}}const buildMesh=x=>x;\n'+
      part(g,'const resize =','const damaged =')+part(g,'const GROUND','// ---------- the Metro hall')+
      part(g,'function edgeDist','const MESH =')+part(g,'const ACROSS =','const vaultAt =')+part(g,'const spread =','const M4 =')+
      'return {panels,GROUND,FLOOR_L,CEIL_L,GW,GH,LV,LEVELS,lightAt,tile,heightAt,defs:MODEL_DEFS,GIBS,RIG};';
    const m=Function('ART','atlasImg','mkCanvas','LEVEL',code)(art,image,createCanvas,LEVEL);
    const defs={};
    for(const [k,d] of Object.entries(m.defs))defs[k]={W:d.W,L:d.L,H:d.H,o:d.o};
    if(LEVEL===1)ids=pack(put,"MachineModels",m.defs);
    // Pack the wall sprites and floor/ceiling tiles into a single atlas.
    const tiles=new Map(),atlas=createCanvas(4096,4096),brush=atlas.getContext('2d'),vertices=[];
    function texture(key,s,ground){
      if(tiles.has(key))return tiles.get(key);
      const i=tiles.size;if(i>=256)throw Error('Atlas capacity');
      const size=ground?256:s.w,h=ground?256:s.h;
      const px=brush.createImageData(size,h);
      if(ground)px.data.set(s);
      else for(let j=0;j<h;j++)for(let x=0;x<size;x++){
        const c=s.c[j*size+x],k=((h-1-j)*size+x)*4;
        if(c>=0){px.data[k]=c>>16&255;px.data[k+1]=c>>8&255;px.data[k+2]=c&255;px.data[k+3]=255}
      }
      const a=i%16*256,b=(i>>4)*256;
      brush.putImageData(px,a,b);const entry={a,b,size,h};tiles.set(key,entry);return entry;
    }
    function vertex(x,y,z,t,u,v,l){vertices.push(x,z,-y,(t.a+.5+u*(t.size-1))/4096,1-(t.b+.5+v*(t.h-1))/4096,...l.map(c=>Math.min(1.3,.43+c*1.8)))}
    const corners=[[0,0],[1,0],[1,1],[0,1]];
    for(let y=0;y<m.GH;y++)for(let x=0;x<m.GW;x++){
      const index=y*m.GW+x;
      for(const top of [false,true]){
        const k=(top?m.CEIL_L:m.FLOOR_L)[index];if(k===255||!m.GROUND[k%32])continue;
        const t=texture(k%32,m.GROUND[k%32],true);
        for(const [a,b] of corners){
          const X=(x+a)*16,Y=(y+b)*16;
          const z=top?(k>=32?24:32):m.heightAt(X+.02-.04*a,Y+.02-.04*b);
          vertex(X,Y,z,t,(x%2+a)/2,(y%2+b)/2,m.lightAt(X,Y));
        }
      }
    }
    for(const p of m.panels){
      const t=texture(p.m.name,p.m.src),z=p.lift||0,unit=p.vox||.125;
      for(const [a,b] of corners){
        const X=p.x+(a-.5)*p.m.W*unit*Math.cos(p.rot),Y=p.y+(a-.5)*p.m.W*unit*Math.sin(p.rot);
        vertex(X,Y,z+(1-b)*p.m.H*unit,t,a,b,m.lightAt(X+p.nx*3,Y+p.ny*3));
      }
    }
    // The last tile row can be mostly empty. Upload only used rows with
    // top-down UVs, without a runtime PNG decode or a second 64 MB copy.
    const rows=Math.ceil(tiles.size/16)*256;
    for(let i=4;i<vertices.length;i+=8)vertices[i]=(1-vertices[i])*4096/rows;
    put(name+'Art.bytes',Buffer.from(brush.getImageData(0,0,4096,rows).data.buffer));
    put(name+'City.bytes',Buffer.from(new Float32Array(vertices).buffer));
    const info={LEVEL,ids,GIBS:m.GIBS,RIG:m.RIG,defs,panels:m.panels.map(({m,x,y,nx,ny,lift})=>({m:{name:m.name},x,y,nx,ny,lift}))};
    const logic=local('city.js')+'const native='+JSON.stringify(info)+', {LEVEL,ids,GIBS,RIG,panels}=native;\n'+setup+
      'Object.assign(MODEL_DEFS,native.defs);const keys={},sessionStorage=localStorage,showScreen=noop,FP={eye:9,far:560,focal:274},mesh=n=>n;\n'+
      part(g,'const VPU','const atlasCv')+part(g,'const TUNNEL','const tunnelSprite')+part(g,'const opens =','const panels =')+
      'const chip=noop,restore=noop,damaged=[],hedges=[];let thingsDirty=true;\n'+part(g,'function panelAt','// ---------- floors')+
      part(g,'const WEAPON_VOX','// in the hand')+part(g,'const ACROSS =','const vaultAt =')+part(g,'const spread =','const FARK =')+
      part(g,'const M4 =','function stairMesh')+part(g,'const train =','// ---------- render')+
      local('machines.js')+part(g,'  for (const h of hedges) if (vis','  for (const p of fx) {')+
      part(g,'  if (!P.dead && (state ===','  { const m = MIST')+'}\n';
    await script(put,name,logic);
  }
}

// Generate the cels at build time. The phone only runs the RPG and composites
// the stage, moving characters and foreground in Unity.
export async function jazz(put){
  const game=src('hock-shop-blues/game.js'),cv=createCanvas(960,540);
  put('JazzBand.bytes',swing(game));
  cv.clientWidth=960;cv.addEventListener=()=>{};
  const doc={createElement:()=>createCanvas(1,1),getElementById:()=>cv,querySelectorAll:()=>[]};
  const paint=part(game,'(() => {','let last = performance').replace('PRESS ENTER / TAP TO START','TAP TO START')
    .replace(part(game,'  const sx0 = b.shake','// ---------- TITLE SCREEN'),'}\n');
  const art=Function('document','window','addEventListener',src('hock-shop-blues/upa.js')+'\nreturn '+paint+
    'return {SCENES,MO,drawPerson,drawTrumpet,drawTitle, FOES, stage(id){battle={f:FOES[id]}; drawBattle()}};})();')(doc,{},()=>{});
  const encode=(name,c)=>put('Jazz'+name+'.bytes',c.toBuffer('image/png'));
  art.drawTitle();encode('Title',cv);
  const cast={mo:art.MO};
  for(const [id,sc] of Object.entries(art.SCENES)){
    for(const n of sc.npcs)cast[n.id]=n.spec;
    for(const layer of ['draw','mid','fg']){
      if(!sc[layer])continue;
      const board=createCanvas(sc.w,540);
      for(let x=0;x<sc.w;x+=960){
        const g=cv.getContext('2d');g.clearRect(0,0,960,540);g.save();sc[layer](x,0);g.restore();
        board.getContext('2d').drawImage(cv,x,0);
      }
      encode(id+layer,board);sc[layer]=true;
    }
  }
  for(const id of Object.keys(art.FOES)){art.stage(id);encode(id+'Stage',cv);}
  const poses=['idle','talk','dance','clap','hold','play','walk'];
  for(const [id,spec] of Object.entries(cast)){
    const board=createCanvas(256*8,288*poses.length),g=board.getContext('2d');
    for(const [row,pose] of poses.entries())for(let i=0;i<8;i++){
      g.save();g.translate(i*256+128,row*288+272);
      art.drawPerson(g,spec,0,0,1,i/12,pose==='walk'?'idle':pose,pose==='walk',120);
      g.restore();
    }
    encode(id,board);
  }
  const horn=createCanvas(256,288);art.drawTrumpet(horn.getContext('2d'),124,168,.1,.58);encode('Horn',horn);
  const scenes=JSON.stringify(art.SCENES,(k,v)=>k==='spec'?undefined:v);
  const rules=part(game,'const FLOOR','function wrap')+part(game,'// ---------- state','function drawTrans')+
    part(game,'let walkTo','// ---------- draw').replace('Pick with ← → or 1–4.','Choose a move.');
  const actors=part(game,'  for (const n of sc.npcs)','  g.restore();\n\n  if (sc.mid)').replace('drawPerson(g, n.spec,','person(n.id,');
  await script(put,'Jazz','const SCENES='+scenes+',poses='+JSON.stringify(poses)+';\n'+local('jazz.js').replace('/*RULES*/',()=>rules).replace('/*ACTORS*/',actors));
}

// Render the original sixteen-beat bass, chord and brush pattern for Unity.
function swing(game){
  const rate=22050,out=new Float32Array(8*rate);
  function tone(f,t,d,type,gain,attack=.006){
    for(let i=0;i<d*rate;i++){
      const s=i/rate,p=2*Math.PI*f*s;
      const wave=type==='triangle'?Math.asin(Math.sin(p))*2/Math.PI:type==='noise'?Math.random()*2-1:Math.sin(p);
      out[Math.round(t*rate)+i]+=.45*wave*gain*(s<attack?s/attack:Math.pow(.0001/gain,(s-attack)/(d-attack)));
    }
  }
  Function('tone','noise',part(game,'const mtof','function audioInit')+
    'let AC={currentTime:7.8},musicOn=true,nextBeat=0,tempo=120,step=0;'+
    part(game,'function music()','const sfx').replace('if (nextBeat < AC.currentTime)','if (false)')+'music()')(tone,(t,d,g)=>tone(0,t,d,'noise',g));
  return Buffer.from(out.buffer);
}

export async function verdigris(put){
  const {build}=await import('esbuild'),{resolve,dirname}=await import('node:path');
  const r=src('verdigris/engine/renderer.js'),m=src('verdigris/game/main.js');
  const renderer=`import {Atlas,setAtlas,rgbf} from './pixel.js';
    import {whiteSet,FLIP_X,SOLID,EMIT_SOLID} from './gl.js';
    const MAX_LIGHTS=64,ENTITY=16;
    `+part(r,'export class Renderer','  // Every GL resource').replace('createContext(canvas)','storage')+
    part(r,'  _initGL()','    this.white = whiteSet')+'this.white=whiteSet(gl);}\n'+
    part(r,'  _c(h)','  _makeTargets')+part(r,'  setEnvironment','  // Optional final')+
    part(r,'  begin(cam, time)','  render()')+'setPalette(){} render(){submit(this)} }\n'+part(r,'const ONE =');
  const main=part(m,'import { Renderer','const Q =')+
    "const Q={get:()=>null,has:()=>false}, canvas={},hudEl={};\n"+
    part(m,'const SHOT','const canvas =')+
    part(m,'const ROOMS =','let viewIdx').replaceAll('await import(','require(')+
    part(m,'function compact','const loop =')+local('wren.js');
  const result=await build({entryPoints:['verdigris/game/main.js'],target:'es2017',platform:'neutral',format:'iife',
    banner:{js:'(()=>{'+local('wren-stage.js')},footer:{js:'})();'},bundle:true,write:false,
    plugins:[{name:'rooms',setup(b){
      b.onResolve({filter:/.*/},a=>({path:a.importer?resolve(dirname(a.importer),a.path):resolve('/',a.path),namespace:'games'}));
      b.onLoad({filter:/.*/,namespace:'games'},({path})=>{
        let contents=src(path.slice(1));
        const districts=[...'ABCDEF'];
        if(path.endsWith('/game/districts/index.js'))contents='export const DISTRICTS={'+districts.map(id=>id+':require("./'+id+'.js").district').join(',')+'};';
        if(path.endsWith('/game/rooms/index.js')){
          const entries=new Set(['',...districts.map(x=>x+'/')].flatMap(x=>Function(src('verdigris/game/rooms/'+x+'manifest.js').replace('export const MANIFEST =','return '))()));
          contents=part(contents,'import { DISTRICTS','// Per-district')+[...entries].map(file=>' {const m=require("./'+file+'"), r=m.default||m.room; ROOMS[r.id]=r;}').join('\n')+part(contents,'// Merge district');
        }
        if(path.endsWith('/game/main.js'))contents=main;
        if(path.endsWith('/engine/renderer.js'))contents=renderer;
        if(path.endsWith('/engine/gl.js'))contents=contents.replace('export function createTexture(', 'export const createTexture=allocate;function unused(');
        if(path.endsWith('/game/systems/screens.js'))contents=contents.replace('Z / ENTER SELECT','JUMP TO SELECT')
          .replace('ARROWS / WASD','STICK').replace('Z / J / SPACE','JUMP').replace('X / K','STRIKE')
          .replace('C / L','DASH').replace('SHIFT','SKILL').replace("'MAP', 'M'","'MAP', 'MAP'").replace("'ESC'","'PAUSE'").replace('B DASH','RB DASH');
        if(path.endsWith('/engine/audio.js'))contents='export class Audio{ambient(){} unlock(){} sfx(k){sound=k==="step"?0:k==="pickup"?3:2}}';
        return {contents};
      });
    }}]});
  await script(put,'Verdigris',result.outputFiles[0].text);
}
export async function giant(put){
  const {build}=await import('esbuild'),{resolve}=await import('node:path');
  const {exportMesh}=await import('./mesh.mjs');
  const file=n=>src('colossus/'+n+'.js'),m=file('main');
  const code=part(m,'import *','import { Sound')+part(m,'const clamp','const isTouch')+
    `const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(55,1,.2,7000);
    let cue=0,note='';
    const noop=()=>{}, sound=new Proxy({chime(){cue=3},land(){cue=1},call(){cue=4}},{get:(o,k)=>o[k]||noop});
    function banner(msg,sub,duration=4){note=msg;bannerT=duration}
    const renderer={},FUR=[['low',12]],furIdx=0,applyFur=noop,readInput=noop;
    `+part(m,'let world, beast','// ------------------------------------------------------------------ HUD').replace('const sound = new Sound();','')+
    part(m,'function updateCamera','  // HUD').replace(/      const dots = [^\n]+\n[^\n]+/,'')+
    'bannerT-=dt;}\n'+part(m,'function init()', '  renderer.compile')+'}\n'+local('giant.js');
  async function compile(bake,obstacles){
    const result=await build({stdin:{contents:code,resolveDir:resolve('../../colossus')},bundle:true,write:false,target:'es2017',format:'iife',platform:'neutral',mainFields:['module','main'],nodePaths:[resolve('node_modules')],define:{BAKE:String(bake)},plugins:[{name:'valley',setup(b){
      b.onLoad({filter:/colossus\/.*\.js$/},({path})=>{
        let contents=src('colossus/'+path.split('/').pop());
        if(path.endsWith('/beast.js')){
          contents=contents.replace(part(contents,'      const c = document.createElement','    })();'),'return null;\n');
          if(!bake)contents=contents.replace('const geo = buildGeometry();','const geo={base:new THREE.BufferGeometry(),shell:new THREE.BufferGeometry(),fin:new THREE.BufferGeometry()};').replace('= makeFurTexture();','= null;');
        }
        if(path.endsWith('/world.js')){
          if(bake)contents=contents.replace(part(contents,'  // ---- sky dome','  // ---- trees and rocks'),'').replace('spots.length < 760','spots.length < 160');
          const rest=bake?'':('world.obstacles='+JSON.stringify(obstacles)+';');
          contents=part(contents,'// Colossus:',bake?'  // ---- grass':'  // ---- fog')+rest+'scene.traverse(o=>o.userData.valley=true);world.update=world.focusShadow=world.puff=world.puffSmall=()=>{};return world;}\n'+part(contents,'export function mulberry');
        }
        return {contents};
      });
    }}]});
    return result.outputFiles[0].text;
  }
  const host={};
  Function('globalThis','document',await compile(true))(host,{createElement:()=>createCanvas(1,1)});
  const {ground,parts,hide,obstacles}=host.geometry;
  ground.traverse(o=>{if(o.isMesh)o.material.map=null});
  put('Valley.bytes',exportMesh(ground));
  const list=[],add=arr=>list.push(Buffer.from(arr.buffer,arr.byteOffset,arr.byteLength));
  add(new Uint32Array([parts.length]));
  for(const obj of [hide,...parts]){
    const g=obj.geometry,{position,normal,color,skinIndex,skinWeight,aFur}=g.attributes;
    const n=position.count;
    add(new Uint32Array([n,g.index?.count||n]));
    add(position.array);add(normal.array);
    if(obj===hide){add(color.array);add(Float32Array.from(skinIndex.array));add(skinWeight.array);add(aFur.array)}
    add(Uint32Array.from(g.index?.array||Array.from({length:n},(_,i)=>i)));
  }
  put('Lanternback.bytes',Buffer.concat(list));
  put('Giant.txt',await compile(false,obstacles));
}
export async function paper(put){
  const {build}=await import('esbuild'),{resolve}=await import('node:path'),{Path2D,DOMMatrix}=await import('@napi-rs/canvas');
  const scene=src('banjo-kazooie/scene.js'),h=src('banjo-kazooie/harness.js');
  const entry=part(scene,'import *','// ---- 9.')+`
    for(const h of H.hinges)h.set(1,0);
    for(let i=0;i<160;i++)for(const h of H.hinges)h.update(1/60);
    H.scene.updateMatrixWorld(true);
    returnScene({H,STORY_CHAPTERS,SPINNERS,LIFE,THREE});`;
  const built=await build({stdin:{contents:entry,resolveDir:resolve('../../banjo-kazooie')},bundle:true,write:false,platform:'neutral',mainFields:['module','main'],alias:{papercraft:resolve('../../banjo-kazooie')},nodePaths:[resolve('node_modules')],plugins:[{name:'paper',setup(b){
    b.onLoad({filter:/harness\.js$/},()=>({contents:part(h,'import *','  function start()').replace(part(h,'  const renderer =','  const scene ='),'  const renderer={capabilities:{getMaxAnisotropy:()=>1}};\n')+'function start(){} return H;}'}));
  }}]});
  let world;
  Function('DOMMatrix','returnScene','Path2D','document','location','innerWidth','innerHeight','devicePixelRatio','window',built.outputFiles[0].text)(DOMMatrix,w=>world=w,Path2D,{createElement:()=>createCanvas(1,1),getElementById:()=>null},{search:'?res=0.55'},960,540,1,{});
  const {H,SPINNERS,STORY_CHAPTERS,THREE}=world;
  const maps=new Map(),groups=new Map();let tris=0;
  H.scene.traverseVisible(o=>{
    if(!o.isMesh)return;
    const g=o.geometry;
    for(const mat of [].concat(o.material)){
      const t=mat.map?.image;
      if(t)maps.set(t,t.width*t.height);
    }
    tris+=g.index?.count||g.attributes.position.count;
  });
  console.log(maps.size,'prints',Array.from(maps.values()).reduce((a,b)=>a+b,0),tris,'indices',H.walk.solids.length,Object.keys(H.walk),SPINNERS.length);
  const atlas=createCanvas(4096,4096),ctx=atlas.getContext('2d');
  let x=0,y=0,row=0;
  for(const img of [...maps.keys()].sort((a,b)=>b.height-a.height)){
    if(x+img.width+2>4096){x=0;y+=row;row=0;}
    if(y+img.height>4096)throw Error('Paper atlas full');
    ctx.drawImage(img,x+1,y+1);maps.set(img,[x+1,y+1]);x+=img.width+2;row=Math.max(row,img.height+2);
  }
  ctx.fillStyle='#fff';ctx.fillRect(4090,4090,6,6);
  put('Prints.bytes',atlas.toBuffer('image/png'));
  // Batch the printed scenery into spatial cells. Keep the hero's moving
  // hinges and each collectible separate so Unity can pose them directly.
  const nodes=[H.hero.group,...SPINNERS.map(s=>s.group)];
  const joints=[];
  H.hero.group.traverse(o=>{o.saved=o.matrix.clone()});
  H.heroStride(.7,1);H.hero.group.updateMatrixWorld(true);
  H.hero.group.traverse(o=>{if(!o.saved.equals(o.matrix))joints.push(o)});
  H.heroStride(0,0);H.hero.group.updateMatrixWorld(true);
  nodes.push(...joints);
  const p=new THREE.Vector3(),uv=new THREE.Vector2(),c=new THREE.Color(),n=new THREE.Vector3();
  const sun=new THREE.Vector3(-.8,.95,.55).normalize();
  const batch=id=>{if(!groups.has(id))groups.set(id,[]);return groups.get(id)};
  H.scene.traverseVisible(o=>{
    if(!o.isMesh)return;
    const g=o.geometry,m=o.matrixWorld.clone();
    let a=o;while(a&&!nodes.includes(a))a=a.parent;
    const id=nodes.indexOf(a);
    if(a)m.premultiply(a.matrixWorld.clone().invert());
    if(id>SPINNERS.length)m.premultiply(new THREE.Matrix4().makeScale(1.18,1.18,1.18));
    const target=batch(id>=0?id:'cell'+Math.floor(m.elements[12]/12)+'_'+Math.floor(m.elements[14]/12));
    const mats=[].concat(o.material);
    for(const r of mats.length>1?g.groups:[{start:0,count:g.index?.count||g.attributes.position.count,materialIndex:0}]){
      const mat=mats[r.materialIndex],img=mat.map?.image;
      for(let j=r.start;j<r.start+r.count;j++){
        const k=g.index?g.index.getX(j):j;
        p.fromBufferAttribute(g.attributes.position,k).applyMatrix4(m);
        n.fromBufferAttribute(g.attributes.normal,k).transformDirection(m);
        uv.fromBufferAttribute(g.attributes.uv,k);
        let u=4093,v=4093;
        if(img&&r.materialIndex!==1){
          uv.multiply(mat.map.repeat).add(mat.map.offset);
          const [tx,ty]=maps.get(img);
          u=tx+Math.min(1,Math.max(0,uv.x))*img.width;v=ty+(1-Math.min(1,Math.max(0,uv.y)))*img.height;
        }
        c.copy(mat.color).convertLinearToSRGB().multiplyScalar(.82+.24*Math.max(0,n.dot(sun)));
        target.push(p.x,p.y,p.z,c.getHex('srgb-linear'),u/4096,1-v/4096);
      }
    }
  });
  const out=[Buffer.from(new Int32Array([groups.size]).buffer)];
  for(const [id,list] of groups){
    const a=new Float32Array(list),t=new Uint32Array(a.buffer);
    for(let i=3;i<a.length;i+=6)t[i]=0xff000000|(list[i]>>>16)|((list[i]&255)<<16)|(list[i]&65280);
    const index=typeof id==='string'?-1:id;
    let offset=new THREE.Vector3();
    if(index>SPINNERS.length)offset.setFromMatrixPosition(H.hero.group.matrixWorld.clone().invert().multiply(nodes[index].matrixWorld));
    out.push(Buffer.from(new Int32Array([index,list.length/6]).buffer),Buffer.from(new Float32Array(offset.toArray()).buffer),Buffer.from(a.buffer));
  }
  put('Spiral.bytes',Buffer.concat(out));
  const def={heroHeight:H.heroHeight,STORY_CHAPTERS,solids:H.walk.solids,radius:H.walk.radius,stepSize:H.walk.step,
    SPINNERS:SPINNERS.map(({group,...s})=>s)};
  const bridge=part(scene,'  const hs = span / 2','  const base = { ...H.cardOpts');
  const rules=Object.entries(def).map(([k,v])=>'const '+k+'='+JSON.stringify(v)+';').join('\n')+
    part(src('banjo-kazooie/lib/paper-motion.js'),'export class WalkField').replace('export ','')+
    part(scene,'const moatX','const H =')+
    'const span=10.6,width=3.8,rampAngle=22,crownAngle=6,rampShare=.55;'+bridge+
    part(scene,'function cancelAutoWalk','// Any manual')+part(scene,'function startWalkToChapter','function renderChapterDots')+
    part(h,'    const SPEED =','\n')+part(h,'    function walkStep','      H.heroStride')+'}\n';
  await script(put,'Paper',rules+local('paper.js').replace('/*STORY*/',()=>part(scene,'  const hx = H.hero','\n});\n\nH.onRestart')));
  if(joints.length!==5||SPINNERS.length!==9)throw Error('Spiral Mountain rig changed');

}
