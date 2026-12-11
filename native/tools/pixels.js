// Pixel operations for the two adventures. A little-endian RGBA buffer is
// shared between the renderer and Unity, with a 1 KiB header for cue events.
if(!Array.prototype.flatMap)Array.prototype.flatMap=function(f){return [].concat(...this.map(f))};
if(!Object.fromEntries)Object.fromEntries=entries=>{const o={};for(const [k,v] of entries)o[k]=v;return o};
const ink=new Map();
function color(css){
  let p=ink.get(css);
  if(p!==undefined)return p;
  if(css[0]==='#'){
    if(css.length===4)css=css.replace(/[^#]/g,'$&$&');
    const n=parseInt(css.slice(1),16);
    p=(n>>16)|(n&65280)|((n&255)<<16)|0xff000000;
  }else{
    const [r,g,b,a]=css.slice(5,-1).split(',').map(Number);
    p=r|(g<<8)|(b<<16)|(Math.round(255*Math.max(0,Math.min(1,a)))<<24);
  }
  if(ink.size<1024)ink.set(css,p);
  return p;
}
function blend(dst,src,a,add){
  const b=add?1:1-a;
  return 0xff000000 | Math.min(255,(src&255)*a+(dst&255)*b)
    | Math.min(255,(src>>8&255)*a+(dst>>8&255)*b)<<8
    | Math.min(255,(src>>16&255)*a+(dst>>16&255)*b)<<16;
}
class PixelSurface{
  constructor(w=0,h=0){
    this.width=w;this.height=h;this.style={};this.stack=[];
    this.x=0;this.y=0;this.flip=1;this.globalAlpha=1;
    this.top=0;this.bottom=Infinity;
    if(w)this.getContext();
  }
  getContext(){
    if(!this.pixels)this.pixels=new Uint32Array(this.width*this.height);
    return this;
  }
  createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}}
  putImageData(image){this.pixels.set(new Uint32Array(image.data.buffer))}
  save(){this.stack.push([this.x,this.y,this.flip,this.globalAlpha,this.top,this.bottom,this.fillStyle])}
  restore(){[this.x,this.y,this.flip,this.globalAlpha,this.top,this.bottom,this.fillStyle]=this.stack.pop()}
  translate(x,y){this.x+=x*this.flip;this.y+=y}
  scale(x){this.flip*=x}
  beginPath(){}
  rect(x,y,w,h){this.bounds=[y,y+h]}
  clip(){[this.top,this.bottom]=this.bounds}
  ellipse(x,y,rx,ry){this.ring=[x,y,rx,ry]}
  stroke(){
    const [x,y,rx,ry]=this.ring,old=this.fillStyle;
    this.fillStyle=this.strokeStyle;
    const n=Math.ceil(2*Math.PI*Math.max(rx,ry));
    for(let i=0;i<n;i++){
      const a=i*2*Math.PI/n;
      this.fillRect(x+rx*Math.cos(a)-1,y+ry*Math.sin(a)-1,this.lineWidth,this.lineWidth);
    }
    this.fillStyle=old;
  }
  fillRect(x,y,w,h){
    x=Math.round(this.x+x);y=Math.round(this.y+y);
    const end=Math.min(this.width,x+Math.round(w)),last=Math.min(this.height,this.bottom,y+Math.round(h));
    x=Math.max(0,x);y=Math.max(y,this.top);
    if(x>=end||y>=last)return;
    const d=this.pixels,p=color(this.fillStyle),a=(p>>>24)*this.globalAlpha/255;
    if(a===1&&end===this.width&&x===0){d.fill(p,y*this.width,last*this.width);return}
    for(;y<last;y++){
      const row=y*this.width;
      if(a===1&&end-x>8)d.fill(p,row+x,row+end);
      else for(let i=row+x;i<row+end;i++)d[i]=a===1?p:blend(d[i],p,a,false);
    }
  }
  drawImage(src,sx,sy,sw,sh,x,y,w,h){
    if(x===undefined){
      x=sx;y=sy;w=sw||src.width;h=sh||src.height;
      sx=sy=0;sw=src.width;sh=src.height;
    }
    x=Math.round(this.x+(this.flip<0?-x-w:x));y=Math.round(this.y+y);
    const left=Math.max(0,-x),right=Math.min(this.width-x,Math.round(w));
    const top=Math.max(0,this.top-y),bottom=Math.min(this.height-y,this.bottom-y,Math.round(h));
    if(right<=left||bottom<=top)return;
    const d=this.pixels,s=src.pixels,alpha=this.globalAlpha,add=this.globalCompositeOperation==='lighter';
    const plain=sw===w&&sh===h&&this.flip===1;
    if(plain&&src.opaque&&alpha===1&&left===0&&right===src.width&&top===0&&bottom===src.height){
      d.set(s,y*this.width+x);return;
    }
    for(let j=top;j<bottom;j++){
      const row=(y+j)*this.width+x,from=(sy+(plain?j:Math.floor(j*sh/h)))*src.width+sx;
      if(plain&&src.opaque&&alpha===1){d.set(s.subarray(from+left,from+right),row+left);continue}
      for(let i=left;i<right;i++){
        const p=s[from+(plain?i:Math.floor((this.flip<0?w-1-i:i)*sw/w))],a=p>>>24;
        if(!a)continue;
        d[row+i]=a===255&&alpha===1&&!add?p:blend(d[row+i],p,a*alpha/255,add);
      }
    }
  }
}
const ImageData=class{constructor(data){this.data=data}};
const screenPixels=new PixelSurface();
const document={getElementById:()=>screenPixels,createElement:()=>new PixelSurface()};
const pad={buttons:Array.from({length:16},()=>({pressed:false})),axes:[0,0]};
const navigator={getGamepads:()=>[pad]};
const innerWidth=512,innerHeight=432,window=globalThis,addEventListener=()=>{};
let restart=false,dirty=false,stored=globalThis.initialSave||null;
const location={reload(){restart=true}},URLSearchParams=class{get(){return null}has(){return false}};
const localStorage={getItem:()=>stored,setItem(k,v){stored=v;dirty=true},removeItem(){stored=null;dirty=true}};
let loop,now=1,packet,events;
const requestAnimationFrame=fn=>{loop=fn},performance={now:()=>now};
globalThis.saveData=()=>stored||'';
globalThis.command=()=>{if(globalThis.checkpoint)globalThis.checkpoint()};
globalThis.frame=(dt,x=0,y=0,a=0,b=0,map=0)=>{
  if(!packet){
    packet=new Uint8Array(1024+screenPixels.width*screenPixels.height*4);
    screenPixels.pixels=new Uint32Array(packet.buffer,1024);
    events=new Float32Array(packet.buffer,0,256);
  }
  events[0]=0;
  pad.axes[0]=x;pad.axes[1]=-y;
  pad.buttons[0].pressed=!!a;pad.buttons[1].pressed=!!b;pad.buttons[9].pressed=!!map;
  now+=Math.min(dt,.06667)*1000;
  runTimers();loop(now);flushAudio();
  events[1]=dirty?1:0;events[2]=restart?1:0;
  dirty=false;
  return packet;
};
