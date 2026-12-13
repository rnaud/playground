import fs from 'node:fs';
import {createRequire} from 'node:module';
const {createCanvas,loadImage}=createRequire(import.meta.url)('../../native/tools/node_modules/@napi-rs/canvas');
function blank(w,h){
  const cv=createCanvas(w,h),ctx=cv.getContext('2d');
  return {cv,ctx,w,h,pixels:ctx.createImageData(w,h)};
}
async function load(file){
  const img=await loadImage(file), pic=blank(img.width,img.height);
  pic.ctx.drawImage(img,0,0);
  pic.pixels=pic.ctx.getImageData(0,0,img.width,img.height);
  return pic;
}
function bounds(pic,f,threshold=1){
  const rows=new Uint16Array(f.h),cols=new Uint16Array(f.w);
  for(let y=0;y<f.h;y++)for(let x=0;x<f.w;x++){
    if(pic.pixels.data[4*((y+f.y)*pic.w+x+f.x)+3]){rows[y]++;cols[x]++}
  }
  const full=n=>n>=threshold;
  const x=cols.findIndex(full),y=rows.findIndex(full);
  if(x<0||y<0)throw Error('empty frame at '+JSON.stringify(f));
  return {x:f.x+x,y:f.y+y,w:cols.findLastIndex(full)-x+1,h:rows.findLastIndex(full)-y+1};
}
function key(pic,normal){
  const data=pic.pixels.data;
  for(let i=0;i<data.length;i+=4){
    const spill=Math.min(data[i],data[i+2])-data[i+1];
    if(normal?data[i+2]<95:spill>72)data[i+3]=0;
    else if(!normal && spill>16){
      data[i]-=spill-16; data[i+2]-=spill-16;
    }
  }
}
// Coverage sampling keeps fine braces and boot tips, with hard alpha for the pixel renderer.
function fit(src,s,dst,d,mask){
  const a=src.pixels.data,b=dst.pixels.data;
  for(let y=0;y<d.h;y++)for(let x=0;x<d.w;x++){
    const j=4*((y+d.y)*dst.w+x+d.x);
    if(mask&&!mask.pixels.data[j+3])continue;
    let count=0,r=0,g=0,blue=0;
    const x0=Math.round(x*s.w/d.w),x1=Math.round((x+1)*s.w/d.w);
    const y0=Math.round(y*s.h/d.h),y1=Math.round((y+1)*s.h/d.h);
    for(let v=y0;v<y1;v++)for(let u=x0;u<x1;u++){
      const i=4*((v+s.y)*src.w+u+s.x);
      if(!a[i+3])continue;
      count++;r+=a[i];g+=a[i+1];blue+=a[i+2];
    }
    if(!count||count<(x1-x0)*(y1-y0)*(mask ? .15 : .4))continue;
    const scale=mask?1:4;
    b[j]=scale*Math.round(r/count/scale);b[j+1]=scale*Math.round(g/count/scale);
    b[j+2]=scale*Math.round(blue/count/scale);b[j+3]=255;
  }
}
function save(pic,file){
  pic.ctx.putImageData(pic.pixels,0,0);
  fs.writeFileSync(file,pic.cv.toBuffer('image/png'));
}
function region(f,sx,sy){
  const x=Math.round(f.x*sx),y=Math.round(f.y*sy);
  return {x,y,w:Math.round((f.x+f.w)*sx)-x,h:Math.round((f.y+f.h)*sy)-y};
}
export {blank,load,bounds,key,fit,save,region};
