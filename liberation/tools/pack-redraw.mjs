// Register Nano Banana 3 art at the existing animation anchors. Run from liberation/.
import fs from 'node:fs';
import {blank,load,bounds,key,fit,save,region} from './atlas.mjs';
const dir='art/raw/redraw/';
const json=path=>JSON.parse(fs.readFileSync(path));
const jobs=json(dir+'layout.json');
const motion=json('art/guides/poses.json').frames, street=json('art/guides/street.json').frames;
const objects={wheel:[24,24],bread:[19,11],helmet:[24,15],panel:[40,16],plank:[44,9]};
for(const [i,k] of ['blue','red'].entries())motion[k]={x:650,y:482+i*10,w:16,h:5,ax:15,ay:2,dy:0};
const guide=await load('art/guides/poses.png');
const atlas={motion:blank(720,528),street:blank(512,240)};
for(const {name,keys,cols,rows} of jobs){
  const raw=await load(dir+name+'.png');
  key(raw,false);
  for(const [i,k] of keys.entries()){
    if(keys.indexOf(k)!==i)continue;
    const box=region({x:i%cols,y:Math.floor(i/cols),w:1,h:1},raw.w/cols,raw.h/rows);
    const s=bounds(raw,box,4),f=street[k]||motion[k];
    let d=f;
    if(objects[k]){
      const [w,h]=objects[k];
      d={x:f.x+f.ax-Math.floor(w/2),y:f.y+f.ay-h,w,h};
    }else if(motion[k]&&k!=='blue'&&k!=='red'){
      // Only the extents come from the guide. All color comes from Gemini.
      d=bounds(guide,f);
      if(!k.includes('air'))d.h=Math.min(d.h,f.y+f.ay-d.y);
      const ratio=(s.w/s.h)/(d.w/d.h);
      if(ratio<.72||ratio>1.4)console.warn('Inspect aspect',k,s,d);
    }
    fit(raw,s,street[k]?atlas.street:atlas.motion,d);
  }
}
async function normals(name,frames,aspect){
  const pic=atlas[name],input=dir+name+'-diffuse.png',output=dir+name+'-normal.png';
  const ref=blank(pic.w*2,pic.h*2);
  ref.ctx.fillStyle='black';ref.ctx.fillRect(0,0,ref.w,ref.h);
  ref.ctx.imageSmoothingEnabled=false;ref.ctx.drawImage(pic.cv,0,0,ref.w,ref.h);
  fs.writeFileSync(input,ref.cv.toBuffer('image/png'));
  if(!fs.existsSync(output)){
    if(!process.argv.includes('--normals'))return console.log('Missing',output,'use --normals to generate');
    const {generate}=await import('./nb.mjs');
    await generate(output,'Convert every sprite in this game sprite sheet to its tangent-space normal map for 2D lighting. OpenGL convention. Red points right, green up, blue toward viewer. Preserve every silhouette, position, scale, empty margin and pose EXACTLY. Do not move or redraw any object. Camera-facing surfaces are lavender blue (128,128,255), right-facing pink-red, left-facing teal-green-blue, upward light green-yellow, downward purple. Show subtle rounded volume, surface details, bevels and folds. Smooth gradients. No color from original, no lighting, outlines, text or shadows. Keep background pure black everywhere outside the sprites.',[input],{aspect,size:'2K'});
  }
  const raw=await load(output),dst=blank(pic.w,pic.h);
  key(raw,true);
  // The model sometimes eliminates empty bottom padding or omits tiny accessories.
  const height=Object.values(frames).reduce((h,f)=>Math.max(h,f.y+f.h),0);
  const sy=name==='street'?bounds(raw,{x:0,y:0,w:raw.w,h:raw.h},4).h/height:raw.h/pic.h;
  for(const [key,f] of Object.entries(frames)){
    if(key==='blue'||key==='red')continue;
    const box=region(f,raw.w/pic.w,sy);
    fit(raw,bounds(raw,box),dst,bounds(pic,f),pic);
  }
  let pixels=0,flat=0;
  for(let i=0;i<dst.pixels.data.length;i+=4){
    if(!pic.pixels.data[i+3])continue;
    pixels++;
    if(!dst.pixels.data[i+3]){dst.pixels.data.set([128,128,255,255],i);flat++}
  }
  console.log(name,'normal coverage',((1-flat/pixels)*100).toFixed(1)+'%');
  save(dst,'assets/'+name+'_n.png');
}
for(const [name,pic] of Object.entries(atlas)){
  save(pic,'assets/'+name+'.png');
  fs.writeFileSync('assets/'+name+'.json',JSON.stringify({frames:name==='motion'?motion:street})+'\n');
}
await Promise.all([normals('motion',motion,'4:3'),normals('street',street,'21:9')]);
