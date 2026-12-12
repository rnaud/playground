// Small, offline host for the exact canvas operations used by Pebblepaws.
// One packed RGBA surface per frame, with no callbacks per primitive.
const paletteCache=new Map();
function rgba(hex){
  if(!paletteCache.has(hex)){
    const n=parseInt(hex.slice(1,7),16);
    paletteCache.set(hex,[n>>16,n>>8&255,n&255,hex.length===9?parseInt(hex.slice(7),16):255]);
  }
  return paletteCache.get(hex);
}
class Element {
  constructor(){
    this.style={};this.children=[];this.events={};this.classList={add(){},remove(){}};
    this.textContent='';this.hidden=false;
  }
  replaceChildren(){this.children=[]}
  append(...nodes){this.children.push(...nodes)}
  setPointerCapture(){}
  setAttribute(){}
  focus(){}
  addEventListener(type,fn){this.events[type]=fn}
}
class Surface extends Element {
  constructor(){super();this.matrix=[1,1,0,0];this.stack=[];this.globalAlpha=1}
  getContext(){
    if(!this.data || this.data.length!==this.width*this.height*4)
      this.data=new Uint8ClampedArray(this.width*this.height*4);
    return this;
  }
  save(){this.stack.push([this.matrix.slice(),this.globalAlpha,this.fillStyle])}
  restore(){[this.matrix,this.globalAlpha,this.fillStyle]=this.stack.pop()}
  translate(x,y){const m=this.matrix;m[2]+=x*m[0];m[3]+=y*m[1]}
  scale(x,y){this.matrix[0]*=x;this.matrix[1]*=y}
  drawImage(src,x,y){
    emit(7,this.matrix[2]+x,this.matrix[3]+y,src.slot,0);
  }
  createRadialGradient(x,y,r,xx,yy,R){
    const m=this.matrix,stops=[];
    return {cx:m[2]+m[0]*x,cy:m[3]+m[1]*y,r,R,stops,addColorStop(t,hex){stops.push([t,rgba(hex)])}};
  }
  fillRect(x,y,w,h){
    const m=this.matrix,W=this.width,d=this.data;
    x=Math.round(m[2]+x*m[0]);y=Math.round(m[3]+y*m[1]);
    w*=m[0];h*=m[1];
    if(w<0){x+=w;w=-w}
    if(h<0){y+=h;h=-h}
    const right=this.record?x+w:Math.min(W,x+w),bottom=this.record?y+h:Math.min(this.height,y+h);
    if(!this.record){x=Math.max(0,x);y=Math.max(0,y);}
    if(x>=right||y>=bottom)return;
    const g=typeof this.fillStyle==='string'?null:this.fillStyle;
    const c=g?g.stops[0][1]:rgba(this.fillStyle);
    const a=c[3]*this.globalAlpha/255;
    if(this===screenCanvas){
      const rgb=c[0]+256*c[1]+65536*c[2];
      if(!g)emit(1,x,y,right-x,bottom-y,rgb,a);
      else{
        const mid=g.stops[1],end=g.stops[g.stops.length-1];
        emit(2,x,y,right-x,bottom-y,rgb,a,g.cx,g.cy,g.r,g.R,mid[0],
          mid[1][3]*this.globalAlpha/255,end[1][3]*this.globalAlpha/255);
      }
      return;
    }
    for(let j=y;j<bottom;j++){
      let k=(j*W+x)*4;
      for(let i=x;i<right;i++,k+=4){
        let alpha=a;
        if(g){
          const dx=i+.5-g.cx,dy=j+.5-g.cy;
          const t=Math.min(1,Math.max(0,(Math.sqrt(dx*dx+dy*dy)-g.r)/(g.R-g.r)));
          // Pebblepaws lights have a constant hue with two or three opacity stops.
          const s=g.stops,ix=s.length===3&&t>s[1][0]?1:0,l=s[ix],u=s[ix+1];
          alpha=(l[1][3]+(u[1][3]-l[1][3])*(t-l[0])/(u[0]-l[0]))*this.globalAlpha/255;
        }
        d[k]+=alpha*(c[0]-d[k]);d[k+1]+=alpha*(c[1]-d[k+1]);d[k+2]+=alpha*(c[2]-d[k+2]);d[k+3]=255;
      }
    }
  }
}
const elements=new Map(),window=new Element();
const document=Object.assign(new Element(),{
  createElement:tag=>tag==='canvas'?new Surface():new Element(),
  querySelector(key){
    if(!elements.has(key))elements.set(key,new Surface());
    return elements.get(key);
  }
});
document.querySelector('#room').width=196;
document.querySelector('#room').height=108;
let stored=globalThis.initialSave||null,changed=false,restart=false,nowMs=0,render;
// The first native build could write "[object Object]" after loading a save.
// A bad value must not prevent every later localStorage.setItem call.
if(stored){
  try{
    const parsed=JSON.parse(stored);
    if(!parsed||!Array.isArray(parsed.dug))stored=null;
  }catch{stored=null}
}
const localStorage={getItem:()=>stored,setItem:(k,v)=>{stored=v;changed=true}};
const location={reload(){restart=true}};
const performance={now:()=>nowMs},requestAnimationFrame=fn=>{render=fn};
const matchMedia=()=>({matches:false});
let innerWidth=396,innerHeight=globalThis.viewportHeight||840;
