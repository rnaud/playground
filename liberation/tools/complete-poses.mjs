// Append the last twelve poses per alternate to the free shelf of stride.
// Keep every existing UV and normal map registration intact.
import fs from 'node:fs';
import {load,blank,key,region,bounds,fit,save} from './atlas.mjs';

const dir='art/raw/edition/';
const make=process.argv.includes('--generate');
const {generate}=make?await import('./nb.mjs'):{};
const names=['marcel','camille'];
const path='assets/stride';
const frames=JSON.parse(fs.readFileSync(path+'.json')).frames;
const source=blank(1200,1800);
source.ctx.fillStyle='#000';source.ctx.fillRect(0,0,1200,1800);
const jobs=await Promise.all(names.map(async (alt,j)=>{
  const hero=j?'josette':'lucien';
  const refs=JSON.parse(fs.readFileSync(dir+alt+'.json')).slice(36);
  const guide=blank(1200,900),g=guide.ctx;
  const output=dir+alt+'-tail.png',ref=dir+alt+'-tail-guide.png';
  g.fillStyle='#ff00ff';g.fillRect(0,0,1200,900);g.imageSmoothingEnabled=false;
  const pics={};
  for(const [i,[wp,,f]] of refs.entries()){
    const pic=pics[wp]??=await load('assets/'+hero+'_'+wp+'.png');
    g.drawImage(pic.cv,f.x,f.y,f.w,f.h,i%4*300+150-Math.round(f.w*1.5),Math.floor(i/4)*300+150-Math.round(f.h*1.5),f.w*3,f.h*3);
  }
  fs.writeFileSync(ref,guide.cv.toBuffer('image/png'));
  if(make && !fs.existsSync(output))await generate(output,'Original Libération 1944 arcade game. Change the costume and identity of ALL twelve actors in the FIRST image to the exact same character as the SECOND image. Keep the first image layout, all 12 poses and all props intact. Precise hand-clustered pixel art, fully isolated sprites facing right with strong outlines. EXACT 4 columns and 3 rows, one character centered per cell with wide pure magenta #FF00FF margins. No text, shadow, or ground. No clipping.',[ref,dir+alt+'.png'],{aspect:'4:3',size:'2K'});
  const pic=await load(output);key(pic);
  pic.ctx.putImageData(pic.pixels,0,0);
  source.ctx.drawImage(pic.cv,0,j*900,1200,900);
  return {pic,refs};
}));
const nm=dir+'tail-normal.png',ref=dir+'tail-source.png';

fs.writeFileSync(ref,source.cv.toBuffer('image/png'));
if(make && !fs.existsSync(nm))await generate(nm,'Convert this 4 column, 6 row sprite sheet to a tangent space normal map, without changing any framing, shape, spacing, or position. OpenGL xyz, forward lavender, right pink, up green. No source colors or shadows, pure black background.',[ref],{aspect:'2:3',size:'2K'});
const normal=await load(nm);key(normal,true);
const dst=await load(path+'.png'),nd=await load(path+'_n.png');
const shelf=944;
const tail=new Set(jobs.flatMap(({refs},j)=>refs.map(([wp,k])=>names[j]+wp+k)));
for(const [id,f] of Object.entries(frames))if(f.y+f.h>shelf && !tail.has(id))throw Error('stride shelf used by '+id);
for(const pic of [dst,nd])pic.pixels.data.fill(0,4*shelf*pic.w);
let x=2;
for(const [j,{pic,refs}] of jobs.entries())for(const [i,[wp,k,base]] of refs.entries()){
  const cell={x:i%4,y:Math.floor(i/4),w:1,h:1};
  const box=region(cell,pic.w/4,pic.h/3);
  const s=bounds(pic,box,5),id=names[j]+wp+k;
  if(s.w>=box.w-1 || s.h>=box.h-1)throw Error('clipped '+id);
  const f={...base,x,y:shelf};
  if(f.x+f.w>=dst.w || f.y+f.h>=dst.h)throw Error('shelf overflow '+id);
  frames[id]=f;
  const ns=region({...s,y:s.y+j*pic.h},normal.w/pic.w,normal.h/(2*pic.h));
  fit(pic,s,dst,f); fit(normal,ns,nd,f,dst);
  x+=f.w+2;
}
for(let i=4*shelf*dst.w;i<dst.pixels.data.length;i+=4)if(dst.pixels.data[i+3]&&!nd.pixels.data[i+3])nd.pixels.data.set([128,128,255,255],i);
save(dst,path+'.png');save(nd,path+'_n.png');
fs.writeFileSync(path+'.json',JSON.stringify({frames})+'\n');
console.log('Completed 24 poses at',x,shelf);
