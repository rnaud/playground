// Mechanical keying and registration of Nano Banana 3 campaign artwork.
import fs from 'node:fs';
import {blank,load,bounds,key,fit,save,region} from './atlas.mjs';
const dir='art/raw/campaign/';
const cast=blank(960,640),city=blank(960,640);
const atlas={cast,city,encore:blank(864,576)},frames={cast:{},city:{},encore:{}};
function cell(pic,i,cols,rows){return region({x:i%cols,y:Math.floor(i/cols),w:1,h:1},pic.w/cols,pic.h/rows)}
async function source(name){
  const pic=await load(dir+name+'.png');
  key(pic,false);return pic;
}
let seq=0;
for(const ch of ['lucien','josette'])for(const act of ['run','fire','pivot']){
  const name=ch+act,raw=await source(name),ref=await source(name+'-ref');
  for(let i=0;i<16;i++){
    const box=cell(raw,i,4,4),s=bounds(raw,box,6);
    const guide=cell(ref,i,4,4),base=bounds(ref,guide,4);
    const x=seq%12*80,y=Math.floor(seq++/12)*80,h=Math.round(base.h/4);
    const w=Math.round(s.w*h/s.h),left=Math.round((base.x-guide.x)/4-41);
    const f={x:x+40+left,y:y+74-h,w,h,ax:-left,ay:h};
    if(w>72||f.x<x||f.x+w>x+80||s.x<=box.x||s.x+s.w>=box.x+box.w)throw Error(name+i+' bad registration '+JSON.stringify({s,f}));
    fit(raw,s,cast,f);
    // Find the frontmost pixel of the prop near the hands.
    let tx=0,ty=0;
    for(let v=21;v<h-18;v++)for(let u=tx;u<w;u++)if(cast.pixels.data[((f.y+v)*cast.w+f.x+u)*4+3]){tx=u;ty=v}
    frames.cast[name+i]={...f,tx,ty};
  }
}
async function group(name,cols,rows,layout,target='city'){
  const pic=await source(name);
  for(let i=0;i<cols*rows;i++){
    const box=cell(pic,i,cols,rows);
    // Account for the album sheet's wider outer margin.
    if(name==='postcards'){box.y=Math.round(pic.h*(.049+.231*Math.floor(i/2)));box.h=Math.round(.21*pic.h)}
    const s=bounds(pic,box,5);
    const [x,y,width,height,stretch]=layout(i);
    const w=stretch?width:Math.min(width,Math.round(s.w*height/s.h));
    const h=stretch?height:Math.min(height,Math.round(s.h*width/s.w));
    const f={x,y,w,h,ax:Math.floor(w/2),ay:h};
    if(s.x===box.x||s.y===box.y||s.x+s.w===box.x+box.w||s.y+s.h===box.y+box.h)console.warn('check',name,i);
    fit(pic,s,atlas[target],f);frames[target][name+i]=f;
  }
}
await group('gags',4,4,i=>[i%8*78,Math.floor(i/8)*80,69,i>=12?72:62]);
await group('life',4,4,i=>[i%8*78,160+Math.floor(i/8)*82,...(i<4?[26,i?23:16]:i<8?[68,74,true]:[[26,23],[35,27],[22,16],[29,24],[20,22],[24,20],[42,17],[32,28]][i-8])]);
await group('facade',2,2,i=>[636+i%2*160,Math.floor(i/2)*178,152,i===3?43:168,true]);
await group('doors',3,2,i=>[20+i*90,538,...(i<3?[45,76,true]:[41,28,true])]);
await group('leviathan',2,2,i=>[i*237,368,226,i===3?94:145,true]);
await group('postcards',2,4,i=>[i%4*211,300+Math.floor(i/4)*135,198,124,true],'encore');
await group('engine',2,2,i=>[i*216,164,204,i===3?91:119,true],'encore');
await group('silk',2,1,i=>[630+i*114,12,108,104],'encore');
for(const [j,ch] of ['lucien','josette'].entries())
  await group(ch+'idle',4,2,i=>[i*76,j*80,72,66],'encore');
for(const [name,pic] of Object.entries(atlas)){
  save(pic,'assets/'+name+'.png');
  fs.writeFileSync('assets/'+name+'.json',JSON.stringify({frames:frames[name]})+'\n');
}
const surf=await load(dir+'surfaces.png');
for(const [i,n] of ['roofs','yard','vault','tour','cellar'].entries()){
  const bg=await load(dir+n+'.png'),pic=blank(n==='cellar'?480:624,270);
  fit(bg,{x:0,y:0,w:bg.w,h:bg.h},pic,{x:0,y:0,w:pic.w,h:i<4?211:270});
  if(i<4){
    const edges=[.015,.193,.372,.69,.99];
    const s={x:0,y:Math.round(surf.h*edges[i]),w:surf.w,h:Math.round(surf.h*(edges[i+1]-edges[i]))};
    fit(surf,{...s,y:s.y+Math.floor(s.h*.15),h:Math.round(s.h*.7)},pic,{x:0,y:210,w:pic.w,h:60});
  }
  save(pic,'assets/'+n+'.png');
}
async function normals(name){
  const pic=atlas[name],file=dir+name+'-normal.png',ref=dir+name+'-source.png';
  const c=blank(pic.w*2,pic.h*2);
  c.ctx.fillStyle='black';c.ctx.fillRect(0,0,c.w,c.h);c.ctx.imageSmoothingEnabled=false;
  c.ctx.drawImage(pic.cv,0,0,c.w,c.h);fs.writeFileSync(ref,c.cv.toBuffer('image/png'));
  if(!fs.existsSync(file)){
    if(!process.argv.includes('--normals'))return;
    const {generate}=await import('./nb.mjs');
    await generate(file,'Convert the complete attached 2D game sprite sheet into a tangent space normal map. Preserve EXACTLY every sprite pose, silhouette, framing, all empty gaps and positions. OpenGL red points right, green up, blue toward viewer. Flat surfaces lavender RGB 128 128 255, right pink, left cyan, upward light green, downward purple. Rounded forms and volume, show fabric folds. No original colors, no shadows. Background solid black. Keep the entire image including empty margins.',[ref],{aspect:"3:2",size:'2K'});
  }
  const raw=await load(file),dst=blank(pic.w,pic.h);key(raw,true);
  fit(raw,{x:0,y:0,w:raw.w,h:raw.h},dst,{x:0,y:0,w:pic.w,h:pic.h},pic);
  let total=0,flat=0;
  for(let i=0;i<pic.pixels.data.length;i+=4)if(pic.pixels.data[i+3]){
    total++;
    if(!dst.pixels.data[i+3]){dst.pixels.data.set([128,128,255,255],i);flat++}
  }
  console.log(name,'normal coverage',Math.round(100-100*flat/total));
  save(dst,'assets/'+name+'_n.png');
}
await Promise.all(Object.keys(atlas).map(normals));
for(const [sheet,dict] of Object.entries(frames))for(const [k,a] of Object.entries(dict))for(const [n,b] of Object.entries(dict))if(k<n && a.x<b.x+b.w && b.x<a.x+a.w && a.y<b.y+b.h && b.y<a.y+a.h)throw Error(sheet+' overlap '+k+' '+n);
