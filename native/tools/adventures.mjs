// Bundle the original adventures. Replace browser boot and asset requests at
// build time, keeping the animation, gamepad, sound and simulation modules.
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {posix} from 'node:path';
import {source} from './source.mjs';

function cut(text,from,to,replacement=''){
  const i=text.indexOf(from),j=to?text.indexOf(to,i):text.length;
  if(i<0||j<i)throw Error('Adventure source changed near '+from);
  return text.slice(0,i)+replacement+text.slice(j);
}
function qanat(text,put){
  const sheets=JSON.parse(text.match(/const SHEETS = (\[.*?\]);/)[1].replaceAll("'",'"'));
  const frames={},images=[];
  for(const id of sheets){
    frames[id]=JSON.parse(source('qanat/assets/'+id+'.json')).frames;
    images.push([id,id]);
  }
  // Read the room keys as data. Never evaluate the game during packaging.
  const rooms=[...String(source('qanat/maps.js')).matchAll(/^\s*'([a-z]:\d+,\d+)':/gm)].map(m=>m[1]);
  if(!rooms.length)throw Error('Missing Qanat room list');
  for(const id of [...rooms,'o:1,0_lit','c:1,1_wet'])
    images.push(['room:'+id,'rooms/'+id.replace(/[:,]/g,'_')]);
  const pack=[];
  for(const [,name] of images){
    const png=source('qanat/assets/'+name+'.png');
    const size=Buffer.alloc(4);
    size.writeUInt32LE(png.length);
    pack.push(size,png);
  }
  put('QanatArt.bytes',Buffer.concat(pack));
  text=cut(text,'function load(src)','function spr(',`
    Object.assign(A,${JSON.stringify(frames)});
    for(const s of SHEETS) for(const [k,v] of Object.entries(AX[s]||{})) A[s][k].ax=v;
    const names=${JSON.stringify(images.map(([name])=>name))};
    globalThis.art=(i,w,h)=> {
      if(!names[i])throw Error('Unknown painting');
      const img=IMG[names[i]]=new PixelSurface(w,h);
      img.opaque=names[i].startsWith('room:');
      return img.pixels;
    };
  `);
  text=cut(text,'// touch:','// ------------------------------------------------------------------ state');
  text=cut(text,'function fit()','let last =');
  text=cut(text,'loadAll().then(',null,`
    globalThis.gameState=()=>JSON.stringify({mode,room,x:P.x,y:P.y,dialog:!!dialog,scene:!!scene});
    globalThis.checkpoint=()=>{if((mode==='play'||mode==='map')&&!scene&&!dialog&&!P.glide&&!P.act)save()};
    requestAnimationFrame(frame);
  `);
  // Poll on every display frame so a short tap survives a frame with no fixed update.
  text=text.replace('pollPad(); musicTick();','musicTick();').replace('function frame(t) {','function frame(t) { pollPad();');
  text=text.replace('function update() {','let confirmNew=false; function update() {')
    .replace('if (pressed.a || pressed.start) startGame(loadSave()); else if (pressed.b) startGame(null);',
      `if (pressed.a || pressed.start) { confirmNew=false; startGame(loadSave()); }
       else if (pressed.b) {
         if (confirmNew || !loadSave()) { confirmNew=false; startGame(null); }
         else confirmNew=true;
       }`)
    .replace("sv ? 'Z: continue    X: new journey'", "confirmNew ? 'X again replaces save' : sv ? 'Z: continue    X: new journey'");
  return text.replace(/\bZ\b/g,'A').replaceAll('Arrows to walk','Stick to walk')
    .replaceAll('Enter to close','Map to close').replace('arrows move   A talk / strike   X throw fluid   Enter map   M mute','Stick move   A talk / strike   X throw fluid   Y map');
}

function bramble(text){
  return text.replaceAll('PRESS ENTER','PRESS A')
    .replace("slot(3, 'B', ic.needle); slot(30, 'A', ic.ball)","slot(3, 'A', ic.needle); slot(30, 'X', ic.ball)")
    .replace('MOVE: ARROWS / WASD    STRIKE: J Z SPACE','STICK TO MOVE    A TO STRIKE')
    .replace('ROLL: K X SHIFT    MUTE: M','X TO ROLL')
    + '\nglobalThis.gameState=()=>JSON.stringify({mode:G.mode,x:G.hero?.x,y:G.hero?.y,action:G.hero?.state,area:G.area?.kind});';
}

export async function adventures(put){
  const host=readFileSync('pixels.js','utf8')+'\n'+readFileSync('voices.js','utf8');
  for(const [name,path,main] of [['Bramblewick','bramblewick/js','game.js'],['Qanat','qanat','main.js']]){
    const result=await build({entryPoints:['./'+main],write:false,bundle:true,format:'iife',target:'es2017',
      platform:'neutral',banner:{js:host},plugins:[{name,setup(api){
        api.onResolve({filter:/^\.\.?\//},({importer,path})=>{
          const file=posix.join(posix.dirname(importer),path.split('?')[0]);
          if(!/^(art\/)?\w+\.js$/.test(file))throw Error('Unexpected module '+file);
          return {path:file,namespace:name};
        });
        api.onLoad({filter:/.*/,namespace:name},({path:file})=>{
          let contents=String(source(path+'/'+file));
          if(file===main)contents=name==='Qanat'?qanat(contents,put):bramble(contents);
          return {contents};
        });
      }}]});
    const body=result.outputFiles[0].text;
    if(/\b(fetch|eval|XMLHttpRequest|WebSocket)\s*\(/.test(body))throw Error('Unexpected runtime dependency');
    put(name+'.txt',body);
  }
}
