// Keep the game's 60 Hz simulation and canvas draw order. The phone uses the
// original sprite and lighting data with Unity handling rasterization and audio.
import {source} from './source.mjs';
import {readFileSync,readdirSync} from 'node:fs';
import {build} from 'esbuild';
const web=file=>String(source('liberation/js/'+file+'.js'));
function section(s,start,end){
  const i=s.indexOf(start),j=s.indexOf(end,i);
  if(i<0||j<=i)throw Error('Libération adapter lost '+start);
  return s.slice(i,j);
}
export async function liberation(put){
  const main=web('main'),assets=web('assets');
  const list=id=>JSON.parse(main.match(new RegExp('const '+id+' = (\\[[^;]+\\]);'))[1].replaceAll("'",'"'));
  const sheets=list('SHEETS'),images=list('IMAGES'),names=sheets.concat(images);
  const pack=[],meta={},imagesById={};
  const normals=new Set(JSON.parse(section(assets,'export const NORMALS','export const GLOW').match(/\[.*?\]/s)[0].replaceAll("'",'"')));
  const glow=new Set(JSON.parse(assets.match(/export const GLOW = new Set\((\[.*?\])/)[1].replaceAll("'",'"')));
  for(const [id,name] of names.entries()){
    const png=source('liberation/assets/'+name+'.png');
    const normal=normals.has(name)?source('liberation/assets/'+name+'_n.png'):Buffer.alloc(0);
    const info=Buffer.alloc(12);
    info.writeUInt32LE(png.length);info.writeUInt32LE(normal.length,4);info.writeUInt32LE(glow.has(name)?1:0,8);
    pack.push(info,png,normal);
    imagesById[name]={id,width:png.readUInt32BE(16),height:png.readUInt32BE(20)};
    if(sheets.includes(name))meta[name]=JSON.parse(source('liberation/assets/'+name+'.json')).frames;
  }
  put('ParisArt.bytes',Buffer.concat(pack));
  const lighting=web('lighting');
  const audio=readdirSync('../../liberation/assets/audio').filter(f=>f.endsWith('.mp3')).sort();
  for(const file of audio)put('Paris_'+file,source('liberation/assets/audio/'+file));
  put('ParisTracks.txt',audio.map(f=>f.slice(0,-4)).join('\n'));
  const files={
    assets:`import {G} from './world.js';
      export const S={},IMG={};
      const images=${JSON.stringify(imagesById)},meta=${JSON.stringify(meta)};
      export function prepare(){
        G.IMG=IMG;
        for(const [name,img] of Object.entries(images)){
          if(meta[name])S[name]={img,f:meta[name],white:{...img,variant:1},dark:{...img,variant:2}};
          else IMG[name]=img;
        }
      }
      ${assets.slice(assets.indexOf('export const fr ='))}`,
    lighting:`import { G,W,H } from './world.js';
      ${section(lighting,'const norm3','// upload the three canvases')}
      export function illuminate(name){
        const scene=SCENES[name]||SCENES.day;
        if(name==='unlit')lights.length=0;else collect(scene);
        const block=new Float32Array(batch.buffer,1024,255);
        block.set([...scene.amb,scene.bands,...scene.sun,lights.length,...scene.dir]);
        lights.forEach((l,i)=>block.set([l.x,l.y,l.z,l.r,...l.c],12+i*7));
      }`,
    audio:`const clips=${JSON.stringify(audio)};
      let track=0,last=-1;
      export function music(name){track=clips.indexOf(name+'.mp3')+1}
      export function stopMusic(){track=0}
      export function sync(){events[3]=track}
      export function voice(name,{chance=1}={}){
        if(Math.random()<=chance&&now-last>200){events[4]=clips.indexOf('v_'+name+'.mp3')+1;last=now}
      }
      export function initAudio(){}
      export function setRoom(){}
      export function toggleMute(){}
      function tone(hz,end=.4,duration=.1,wave=4){
        if(events[0]>=20)return;
        events.set([wave,hz,hz*end,.125,0,duration,.003,0],8+8*events[0]++);
      }
      const hit=()=>tone(500),blast=()=>tone(220,.1,.5),fire=()=>tone(900,.2,.12);
      export const sfx={accordion:()=>{tone(392,1,.36,2);tone(495,1,.36,2)},street:mi=>tone([765,120,165][mi],mi===0?1.3:.8,.14,0),step:(mi,raised)=>tone(raised?305:mi===1?440:180,.45,.045,1),bell:()=>tone(880,1,.4,0),rumble:()=>tone(95,.4,.8,3),shot:fire,enemyShot:()=>tone(600,.3,.07),boom:blast,rocket:blast,cannon:blast,
        shotgun:()=>tone(520,.1,.22),heavy:fire,jump:()=>tone(210,2,.18,1),land:hit,
        hurt:ch=>voice(ch==='josette'?'hurt_f':'hurt_m'),alert:()=>voice('alert'),
        yelp:()=>voice('die1',{chance:.3}),coin:()=>tone(730,2,.32,0),pickup:()=>tone(550,1.5,.25,1),
        clank:()=>tone(1650,.8,.09,2),crunch:()=>tone(145,.4,.2),glass:()=>tone(2900,.2,.21),free:()=>tone(700,1.5,.18,1),hit,alarm:()=>tone(440,2,.4,2),
        swing:()=>tone(950,.15,.14),thwack:()=>tone(260,.24,.14),throw:()=>tone(350,2,.13),engine:()=>tone(100,1.2,.12,3)};`,
    tour:web('tour').replace('ENTER  SOLO       2  CO-OP       P  PAUSE       M  MUTE','X LUCIEN    A JOSETTE    Y CHANGE HERO')
      .replace('ARROWS   Z FIRE   X JUMP   C THROW       P2 WASD   F G H','X FIRE    A JUMP    Y THROW')
      .replace("text('C  '+crew[heroes[0]]+'     H  '+crew[heroes[1]]","text('Y  '+crew[heroes[0]]"),
    input:web('input').split('// ---- touch overlay')[0],
    hud:web('hud').replace(/  else if \(!p2Joined.*\n/,'\n')
      .replace('if ((t >> 5) % 2 === 0) drawTextC', 'drawTextC')
      .replaceAll('pl.id','(pl.ch==="josette"?1:0)')
      .replace('PRESS 1 OR ENTER: 1 PLAYER    PRESS 2: 2 PLAYERS','X: LUCIEN     A: JOSETTE')
      .replace("H - 52, '#ffffff', 1", "H - 58, '#ffdf88', 2")
      .replace('P1 ARROWS  Z FIRE  X JUMP  C MOLOTOV     P2 WASD  F G H','X FIRE   A JUMP   Y THROW')
      .replace('UP AIMS HIGH - FIRE UP CLOSE: BAGUETTE - JUMP ON THE TRACTION TO DRIVE','UP TO AIM    DOWN TO DUCK')
      .replace('P PAUSE   M MUTE','JUMP ON A CAR TO DRIVE'),
    main:section(main,'import { G','import { Dual')
      .replace('loadAll, spr','prepare, spr').replace('audioState, tapMix','sync').replace(', setupTouch','')+
      `import {illuminate} from './lighting.js';
       const lit=false,ui=new ParisCanvas(true),ctx=ui,world=new ParisCanvas();G.ctx=world;
       `+section(main,"let mode = 'title'",'let last = 0')
      .replace('titleT = 0, paused','titleT = 45, paused')
      .replace("voice(two ? 'josette' : 'lucien');","if(!G.players[0].alt && IN[0].hit.jump)G.players[0].ch='josette';voice(G.players[0].ch);")+
      readFileSync('paris.js','utf8')
  };
  const pixels=readFileSync('pixels.js','utf8');
  const host=readFileSync('raster.js','utf8')+section(pixels,'const ink','function blend')+
    section(pixels,'const pad=','globalThis.command=')+readFileSync('paris-canvas.js','utf8');
  const result=await build({entryPoints:['./main.js'],bundle:true,format:'iife',write:false,target:'es2017',
    banner:{js:host},plugins:[{name:'paris',setup(api){
      api.onResolve({filter:/^\.\/\w+\.js/},a=>({namespace:'paris',path:a.path.slice(2).split('.')[0]}));
      api.onLoad({namespace:'paris',filter:/.*/},a=>({contents:files[a.path]??web(a.path)}));
    }}]});
  put('Paris.txt',result.outputFiles[0].text);
}
