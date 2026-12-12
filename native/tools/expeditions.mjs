import {build} from 'esbuild';
import {posix} from 'node:path';
import {readFileSync} from 'node:fs';
import {source} from './source.mjs';
import {exportMesh} from './mesh.mjs';
import * as T from 'three';

function part(src,a,b){
  const i=src.indexOf(a),j=src.indexOf(b,i);
  if(i<0||j<i)throw Error('Missing game section '+a);
  return src.slice(i,j);
}
async function bundle(game,contents,models=false){
  const result=await build({stdin:{contents,resolveDir:process.cwd()},bundle:true,format:'iife',
    platform:'neutral',mainFields:['module','main'],target:models?'esnext':'es2017',write:false,
    plugins:[{name:'web',setup(api){
      api.onResolve({filter:/^\.\.?\//},a=>{
        if(a.namespace==='file' && a.importer!=='<stdin>')return;
        return {namespace:'web',path:posix.join(posix.dirname(a.importer),a.path.split('?')[0])};
      });
      api.onLoad({namespace:'web',filter:/.*/},a=>{
        let contents=String(source(game+'/'+a.path));
        if(game==="thornmeadow"&&a.path==="world.js")contents=contents.replace("function stoneMaterial(color, repeat = 1) {","$& return lambert(color);");
        if(a.path==='level.js')contents=contents.replace('engine/pixelcore','engine/world/grid');
        return {contents,resolveDir:process.cwd()};
      });
    }}]});
  const js=result.outputFiles[0].text;
  if(!models)return js;
  const host={};
  Function('globalThis','location',js)(host,{search:'',pathname:''});
  return host;
}
async function hollow(put){
  const src=String(source('gloamhollow/main.js'));
  const imports=['phys/platformer:createPlatformer','phys/mover:createMoverWorld','phys/ride:createRide',
    'phys/pilot:createPilot','phys/tilemap:createTilemap','phys/triggers:boxesOverlap',
    'core/input:createVirtualInput','fxkit/collide:createCollider','core/scale:setFrame'].map(pair=>{
      const [path,name]=pair.split(':');
      return `import {${name}} from './engine/${path}.js';`;
    }).join('\n');
  put('Hollow.txt',await bundle('gloamhollow',`
    ${imports}
    import {makeLevel,makeRoute} from './level.js';
    const {px}=setFrame(400,300),L=makeLevel(),demo=!!globalThis.demo,calm=0;
    let cue=0;
    const app={audio:{play(type){cue=({jump:1,ignite:3,death:4,blip:2,hit:3})[type]||cue}},events:{emit(){}}};
    ${part(src,'const GLOAM_FEEL','const S_EYE')}
    const ART={hero_acts:0,hero_run8:1,hero_climb:2,hero_hurt:3};
    ${part(src,'function heroFrame','const LANTERN_F')}
    ${part(src,'const map = createTilemap','const cam = createCamera')}
    const col=createCollider({tilemap:createTilemap(L.grid,{walls:false})});
    const lamp=()=>({lit:false,ignite(){return this.lit=true}}),lanterns=L.lanterns.map(()=>({lamp:lamp()})),beacon=lamp();
    const ps={burst(){}},emit={},POOF=0,ZAP=0,WISP=0,groundUnder=()=>0,HERO={reset(){},update(){}},wind={},cam={snap(){}},life={actor(){}};
    ${part(src,'const gloams = [];','    driftMist(G.tick')}
    }
    ${part(src,'const HOLD = createVirtualInput','HERO.reset(hero.anim.x')}
    const input=createVirtualInput(['left','right','up','down','jump','attack']),out=new Float32Array(40);
    globalThis.level=()=>JSON.stringify({ground:L.segs.filter(q=>q[2]>=0).map(([a,b,g])=>({x:a*8,w:(b-a+1)*8,y:g*8})),
      lamps:[...L.lanterns,L.beacon],ledges:L.ledges,ladders:L.ladders});
    let time=0,jump=false,spark=false;
    globalThis.frame=(dt,x,y,a,b)=>{
      time+=Math.min(.1,dt); jump=jump||!!a; spark=spark||!!b;
      while(time>=1/60){
        input.set('left',x<-.2); input.set('right',x>.2); input.set('up',y>.35);input.set('down',y<-.35);
        input.set('jump',jump);input.set('attack',spark);
        input.update();step(1/60,input);time-=1/60;
        jump=time>=1/60&&!!a;spark=time>=1/60&&!!b;
      }
      const A=hero.anim;
      out.fill(0);out.set([cue,A.x,A.y,A.facing,...heroFrame(A,G.tick,G.flash),G.lit,G.deaths,G.dead,G.won,deck.x,deck.y,G.tick,G.banished]);
      cue=0;
      gloams.forEach((g,i)=>out.set([g.ctl.anim.x,g.ctl.anim.y,g.ctl.anim.facing],14+3*i));
      bolts.forEach((b,i)=>out.set([b.x,b.y],26+2*i));
      lanterns.forEach((l,i)=>out[34+i]=+l.lamp.lit);
      return out;
    }`));
  for(const name of ['hero_acts','hero_run8','hero_climb','hero_hurt','gloam','post','lantern','slab','ground','bg_sky','bg_far','bg_mid']){
    const file='gloamhollow/assets/'+name;
    put('Gh_'+name+'.bytes',source(file+'.png'));
    if(!name.startsWith('bg_')&&name!=='ground')put('Frames_'+name+'.txt',source(file+'.json'));
  }
}
export async function expeditions(put){
  await hollow(put);
  await models(put);await noon(put);
  field(put);
  put("Thorns.txt",await bundle("thornmeadow",String(readFileSync("thorns.js"))));
}

async function noon(put){
  const {b,w,ns,actors}=await bundle('long-noon',`
    import {SplatBuilder} from './splat.js';
    import {buildWorld} from './world.js';
    import {Forge,bake} from './shapes.js';
    import {buildActors} from './actors.js';
    const b=new SplatBuilder(420000),w=buildWorld(b),ns=b.n;
    bake(b,w.ground,0,ns);
    const actors=buildActors(new Forge(b,3));
    bake(b,()=>-1e9,ns,b.n);
    Object.assign(globalThis,{b,w,ns,actors});`,true);
  const {sites,stones,cols}=w;
  // Retain the world and articulated actor data as the original packed
  // 32-byte splats. Unity projects their 3D covariance each frame.
  const splat=String(source('long-noon/splat.js'));
  const pack=Function('b','N',part(splat,'const _f =','// ---------------------------------------------------------------- shaders')+
    part(splat,'    const H = Math.ceil(N / 1024);','    this.dataTex =')+'return buf;');
  put('NoonWorld.bytes',Buffer.from(pack(b,b.n),0,b.n*32));
  const src=String(source('long-noon/game.js'));
  put('Noon.txt',await bundle('long-noon',`
    import {ground,edgeR,isWater,TOWER,VILLAGE,OASIS,GLASS} from './world.js';
    const W={ground,edgeR,...${JSON.stringify({sites,stones,cols})}};
    const A=${JSON.stringify(actors)};
    ${part(src,'function trs(','// ------------------------------------------------------------------ build')}
    ${part(src,'const S = {','// ------------------------------------------------------------------ camera')}
    ${part(src,'const LINES =','function openDialog')}
    ${part(src,'const REGIONS =','function startEnding')}
    function camera(dt){
      ${part(src,'  const ending = S.ending >= 0;', '  const cp = Math.cos(cam.pitch)')}
    }
    function update(dt,ix,iy,run){
      S.t+=dt;
      if(S.dialog||S.ending>=0&&S.stage<3)ix=iy=0;
      ${part(src,'  const s = Math.sin(cam.yawT)','  // ---- dialog typing').replace(/const run = keys.*;/,'')}
      ${part(src,'  // ---- ending','// ------------------------------------------------------------------ main loop')}
    ${readFileSync('noon.js','utf8')}`));
}
async function models(put){
  const {actors}=await bundle('thornmeadow',`
    import * as a from './actors.js';
    globalThis.actors=[a.makeHero(),a.makeDog(),a.makeSlime(),a.makeBoar(),a.makeGoblin(),a.makeWasp(),
      a.makeBoar(true),a.makeWasp(true),a.makeHermit(),a.makeRunestone(),a.makeChest(),a.makeGate(),a.makeTent()];`,true);
  actors.forEach((a,i)=>put('Briar'+i+'.bytes',exportMesh(a.root)));
}

function field(put){
  let seed=5;
  const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  const mesh=(shape,color)=>new T.Mesh(shape,new T.MeshBasicMaterial({color}));
  const land=new T.Group();
  function box(x,y,z,w,h,d,c){
    const m=mesh(new T.BoxGeometry(w,h,d),c);
    m.position.set(-x,y,z);land.add(m);
  }
  box(0,-.25,0,140,.48,140,0xa47147);
  for(let i=0;i<4300;i++){
    const x=rand()*58-29,z=rand()*58-29;
    const path=Math.abs(x+Math.sin(z*.7)*.5)<1.4||Math.abs(z-Math.sin(x*.35))<1.4;
    if(path)box(x,0,z,1.5,.014,1.4,rand()<.6?0xdabc75:0xe2c581);
    else if(i%4)box(x,0,z,rand()+.1,.03,.35,rand()<.5?0x855439:0xca8c4d);
    else {
      box(x,.08,z,.06,.2,.07,0x5e9842);
      box(x,.21,z,.14,.13,.14,[0xffe789,0xffc5b3,0xfefae4,0xc1a1ef][i%7%4]);
    }
  }
  for(let i=0;i<310;i++){
    const x=rand()*54-27,z=rand()*54-27;
    if(Math.max(Math.abs(x),Math.abs(z))<19){
      if(Math.abs(x)<3||Math.abs(z)<3||i%2)continue;
      // Low shrubs leave the player and approaching enemies visible.
      const s=.4+.6*rand();
      box(x,.14,z,s*1.4,.5,s,0x883d29);
      box(x,.41,z,s,.3,s*.85,rand()<.5?0xef9d36:0xcf6029);
      continue;
    }
    const s=.75+rand();
    box(x,s,z,.48,2*s,.48,0x855530);
    box(x,2*s,z,2*s,1.6*s,2*s,0x833e2b);
    box(x,3*s,z,1.5*s,1.2*s,1.5*s,0xca5b28);
    box(x,3.65*s,z,s,.6*s,s,0xf2a535);
  }
  put('Glade.bytes',exportMesh(land));
  put('Briar13.bytes',exportMesh(mesh(new T.OctahedronGeometry(.29),0x53e4ff)));
  put('Briar14.bytes',exportMesh(mesh(new T.RingGeometry(.93,1,48).rotateX(-Math.PI/2),0xffee85)));
  put('Briar15.bytes',exportMesh(mesh(new T.CircleGeometry(.54,16).rotateX(-Math.PI/2),0x634334)));
}
