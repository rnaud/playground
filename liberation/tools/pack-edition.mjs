import fs from 'node:fs';
import {blank,load,bounds,key,fit,save,region} from './atlas.mjs';
const dir='art/raw/edition/';
const atlas={stride:blank(1536,1024),pageant:blank(1152,768)},frames={stride:{},pageant:{}};
const slots=['smg','heavy','shotgun','rocket'];
function cell(pic,i,n,m){
  return region({x:i%n,y:Math.floor(i/n),w:1,h:1},pic.w/n,pic.h/m);
}
const pending={stride:[],pageant:[]};
async function group(name,n,m,layout,target='pageant'){
 const pic=await load(dir+name+'.png');key(pic);
 for(let i=0;i<n*m;i++){
   const box=cell(pic,i,n,m);
   if(name==='josetteheavy'||name==='josetterocket'){box.x=340*(i%n);box.w=340}
   const s=bounds(pic,box,6);
   if(s.w>=box.w-1||s.h>=box.h-1)console.log('inspect',name,i);
   let [width,height,exact,meta={},id=name+i]=layout(i,s);
   const w=exact?width:Math.min(width,Math.round(s.w*height/s.h));
   const h=exact?height:Math.min(height,Math.round(s.h*width/s.w));
   const f={ax:Math.floor(w/2),ay:h,...meta,w,h};
   pending[target].push({id,pic,s,f});
 }
}
for(const ch of ['lucien','josette']){
 for(const act of ['heavy','shotgun','rocket','air','extra']){
   const n=ch+act,guide=await load(dir+n+'-guide.png');key(guide);
   const air=act==='air',extra=act==='extra',cols=air?6:4,rows=air?6:extra?6:8;
   await group(n,cols,rows,(i,s)=>{
     const box=cell(guide,i,cols,rows),base=bounds(guide,box,4);
     const w=Math.round(base.w/4),h=Math.round(base.h/4);
     const ax=40-Math.round((base.x-box.x)/4),ay=78-Math.round((base.y-box.y)/4);
     return [w,h,true,{ax,ay,tx:w-1,ty:ay-34}];
   },'stride');
 }
 const alt=ch==='lucien'?'marcel':'camille';
 if(fs.existsSync(dir+alt+'.png')){
   const poses=JSON.parse(fs.readFileSync(dir+alt+'.json'));
   await group(alt,6,6,i=>{
     const [wp,k,f]=poses[i];return [f.w,f.h,true,f,alt+wp+k];
   },'stride');
 }
}
for(const [name,w,h] of [['moto',92,42],['blind',138,72],['tram',156,94],['launch',128,45],['wing',122,55],['mill',204,139]]){
 await group(name,2,2,i=>[w,i===3?Math.round(.6*h):h,true]);
}
// Helmet diameters measured on the packed attack/defeat sheets, in frame order.
// Register the actor against the standing soldier (18 px across the helmet).
// Raised arms, a flying helmet and folded legs must never resize his body.
const helmet = [
  19,18,21,22, 22,22,23,30, 24,26,24,25, 22,22,25,26,
  22,25,24,24, 21,22,23,30, 23,29,25,25, 24,26,26,30,
  24,26,23,27, 22,27,26,23, 20,21,21,22, 27,28,29,30
];
for(let j=0;j<3;j++)await group('tumble'+j,4,4,i=>{
 const k=j*16+i;
 return [76,64,false,{sc:+(18/helmet[k]).toFixed(3)},'fall'+k];
});
await group('people',4,4,i=>i<8?[64,60]:i<12?[38,25]:[[50,41],[16,12],[11,10],[9,23]][i-12]);
await group('district',4,4,i=>i<3?[132,56,true]:i<8?[54,48]:i<11?[52,54,true]:[[24,24],[154,50,true],[80,70],[40,34],[32,32]][i-11]);
await group('finale',4,4,i=>i<4?[57,56]:[[46,46],[26,40],[35,35],[24,32],[150,31,true],[138,45,true],[65,48],[38,32],[19,13],[16,23],[14,16],[23,22]][i-4]);
if(fs.existsSync(dir+'crossing.png'))await group('crossing',2,3,i=>i<2?[160,85,true]:i===5?[39,80]:[152,63,true]);
for(const [name,pic] of Object.entries(atlas)){
 let x=1,y=1,end=1;
 for(const {id,pic:src,s,f} of pending[name].sort((a,b)=>b.f.h-a.f.h)){
   if(x+f.w>=pic.w){x=1;y=end+2}
   f.x=x;f.y=y;x+=f.w+2;end=Math.max(end,y+f.h);
   if(end>pic.h)throw Error('overflow '+name);
   frames[name][id]=f;fit(src,s,pic,f);
 }
 console.log(name,end,pending[name].length);
 save(pic,'assets/'+name+'.png');fs.writeFileSync('assets/'+name+'.json',JSON.stringify({frames:frames[name]})+'\n');
}
const notes=await load(dir+'notes.png');key(notes);
const paper=blank(640,36);
for(let i=0;i<8;i++){
  const src=bounds(notes,cell(notes,i,2,4),6);
  fit(notes,src,paper,{x:i*80,y:0,w:80,h:36});
}
save(paper,'assets/notes.png');
for(const n of ['room0','room1','room2','room3','room4','room5','room6','plan','summit']){
 const src=await load(dir+n+'.png'),dst=blank(480,270);
 fit(src,{x:0,y:0,w:src.w,h:src.h},dst,{x:0,y:0,w:480,h:270});save(dst,'assets/'+n+'.png');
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
// The first 6x6 reference only has room for 36 of 48 poses.
if(fs.existsSync(dir+'marcel-tail.png') && fs.existsSync(dir+'camille-tail.png') && fs.existsSync(dir+'tail-normal.png')){
  await import('./complete-poses.mjs');
}else console.warn('Alternate poses incomplete. Run node tools/complete-poses.mjs --generate.');
for(const [sheet,dict] of Object.entries(frames))for(const [k,a] of Object.entries(dict))for(const [n,b] of Object.entries(dict))if(k<n && a.x<b.x+b.w && b.x<a.x+a.w && a.y<b.y+b.h && b.y<a.y+a.h)throw Error(sheet+' overlap '+k+' '+n);
