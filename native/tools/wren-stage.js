// The original pixel engine writes procedural sprite data here. Unity owns
// all GPU resources and consumes only textures used by the visible draws.
const window={addEventListener(){}},navigator={},performance={now:()=>0};
const console={warn(){},log(){},error(...args){throw Error(args.join(' '))}};
let saved=globalThis.initialSave||'',changed=false,sound=0;
const localStorage={getItem:k=>k==='verdigris.save'?saved||null:null,
  setItem(k,s){if(k==='verdigris.save'){saved=s;changed=true}},removeItem(k){this.setItem(k,'')}};
const packet=new Float32Array(256+8192*16),textures=new Map(),updates=[];
let bound,serial=0;
function allocate(gl,w,h,options={}){
  return {w,h,bytes:options.data||new Uint8Array(w*h*4),dirty:true};
}
const storage={
  pixelStorei(){},deleteTexture(){},bindTexture(_,t){bound=t},
  texSubImage2D(_,level,x,y,w,h,format,type,bytes){
    const dst=bound.bytes;
    for(let j=0;j<h;j++)dst.set(bytes.subarray(j*w*4,(j+1)*w*4),((y+j)*bound.w+x)*4);
    bound.dirty=true;
  }
};
globalThis.roomPixels=()=>updates.pop();
globalThis.saveData=()=>saved;
function use(set){
  if(!set.id)set.id=++serial;
  if(!textures.has(set.id)){
    textures.set(set.id,set);
    if(set.albedo.dirty||set.nrm.dirty||set.emi.dirty||!set.live){
      set.albedo.dirty=set.nrm.dirty=set.emi.dirty=false;
      updates.push(set.albedo.bytes,set.nrm.bytes,set.emi.bytes);set.fresh=true;
    }
  }
  set.live=true;
}
let last=[];
function submit(r){
  const e=r.env;let n=0;updates.length=0;textures.clear();
  function quad(s,x,y,w,h,u,v,u1,v1,c,em,fog,flags,pass,bright=1){
    if(x+w<0||y+h<0||x>480||y>270||w<=0||h<=0||n>=8192)return;
    use(s);
    const k=256+16*n++;
    packet[k]=s.id;packet[k+1]=s.fresh?s.w:0;packet[k+2]=s.h;s.fresh=false;
    packet[k+3]=x;packet[k+4]=y;packet[k+5]=w;packet[k+6]=h;
    packet[k+7]=((flags&1)?u1:u)/s.w;packet[k+8]=((flags&2)?v1:v)/s.h;
    packet[k+9]=((flags&1)?u:u1)/s.w;packet[k+10]=((flags&2)?v:v1)/s.h;
    packet[k+11]=c[0]*bright;packet[k+12]=c[1]*bright;packet[k+13]=c[2]*bright;packet[k+14]=c[3]??1;
    packet[k+15]=(flags&4?8:0)+pass+Math.min(.99,em/8)+16*Math.round(fog*100);
  }
  function layer(l){
    if(l.kind!=='sprites')return;
    const p=l.parallax??.5;
    for(const a of l.items){
      const s=a.sprite,[x,y]=r.toBuf(a.x,a.y,p,l.parallaxY??p);
      quad(s.set,x-1,y-1,s.w,s.h,s.x,s.y,s.x+s.w,s.y+s.h,a.tint||l.tint||[1,1,1,1],a.emissive??l.emissive??1,a.fog??l.fog??0,a.flipX?1:0,0,l.bright??1);
    }
  }
  function list(items,pass){
    const d=pass===2?0:1;
    items.sort((a,b)=>a.z-b.z||a.i-b.i);
    for(const a of items)quad(a.set,a.x-d,a.y-d,a.w,a.h,a.u0,a.v0,a.u1,a.v1,a.tint,a.emis,a.fog,a.flags,pass);
  }
  e.layers.forEach(layer);list(r.world,1);e.front.forEach(layer);list(r.front,0);
  e.fg.forEach(layer);list(r.fg,0);list(r.uiItems,2);
  for(const s of last)if(!textures.has(s.id))s.live=false;
  last=Array.from(textures.values());updates.reverse();
  packet.set([n,+changed,sound,r.fade,r.dim,r.flash,Math.min(16,r.lights.length),e.ambient.strength,
    ...r._c(e.sky.stops[0]),...r._c(e.sky.stops[e.sky.stops.length-1]),...r._c(e.fogColor.bottom),
    ...r._c(e.ambient.sky),...r.flashColor,...r.fadeColor]);
  changed=false;sound=0;
  for(let i=0;i<packet[6];i++){
    const l=r.lights[i];packet.set([l.x-r.cam.x,l.y-r.cam.y,l.radius,l.intensity,...r._c(l.color),l.z||16],32+i*8);
  }
}
