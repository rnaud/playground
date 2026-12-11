// Bake a local survey around the market square, with one simulation cell per
// 3 x 3 metres. Keep the web layout's elevation, water level, roads and houses.
export function bakeValley(w,ix,put){
  const {square:q,def}=w, originX=q.x-96,originZ=q.z-96;
  const land=[],river=[],houses=[],pixels=Buffer.alloc(320*320*4);
  const at=(x,z)=>w.idx(originX+x,originZ+z);
  const height=i=>w.b[i]+w.s[i];
  for(let z=0;z<64;z++)for(let x=0;x<64;x++){
    const i=at(x*3+1,z*3+1);
    land.push(+height(i).toFixed(2));
    river.push(w.water[i]>.1?+(height(i)+w.water[i]).toFixed(2):0);
  }
  const rgb=h=>[h>>16,(h>>8)&255,h&255];
  function dot(x,y,c,k=1){
    x=Math.round(x);y=Math.round(y);
    if(x<0||y<0||x>=320||y>=320)return;
    const i=(x+y*320)*4;
    for(let j=0;j<3;j++)pixels[i+j]=Math.max(0,Math.min(255,c[j]*k));
    pixels[i+3]=255;
  }
  const u=x=>(x-originX)*5/3,v=z=>(z-originZ)*5/3;
  const dirt=rgb(0xdabf8e),grass=rgb(0x89ae66),hill=rgb(0x50845b);
  for(let y=0;y<320;y++)for(let x=0;x<320;x++){
    const X=x*.6,Z=y*.6,i=at(X,Z);
    let c=height(i)>height(at(96,96))+1.3?hill:grass;
    for(const f of w.fields){
      const dx=X+originX-f.x,dz=Z+originZ-f.z;
      if(Math.abs(dx)<f.rx&&Math.abs(dz)<f.rz)c=rgb((x+y)%6<3?0xc89b4c:0xe0bf62);
    }
    if(w.road[i]>0)c=dirt;
    const light=(height(at(X+1,Z+1))-height(at(X-1,Z-1)))*.16;
    dot(x,y,c,Math.max(.65,Math.min(1.26,.94+light+w.R()*.12)));
  }
  function rect(x,y,w,h,c){
    for(let j=0;j<h;j++)for(let i=0;i<w;i++)dot(x+i,y+j,rgb(c));
  }
  function tree(x,y,s){
    for(let j=0;j<s;j++){
      const r=Math.ceil(j*.45);
      rect(x-r+2,y+j+2,2*r+1,1,0x537653);
      rect(x-r,y+j,r+1,1,0x3b7951);
      rect(x+1,y+j,r,1,0x235648);
    }
  }
  for(const t of w.trees)tree(u(t.x),v(t.z),Math.floor(t.s*9));
  for(const h of w.houses){
    const x=Math.round(u(h.x)),y=Math.round(v(h.z));
    if(x<4||x>315||y<4||y>315)continue;
    houses.push(Math.floor(y/5)*64+Math.floor(x/5));
    const r=Math.ceil(h.w*.73);
    rect(x-r+2,y-1,r*2+3,9,0x5b6849);
    rect(x-r,y-1,r*2,6,0xffe6b9);rect(x-1,y+1,2,4,0x5d4641);
    rect(x-r-1,y-4,2*r+2,5,0x803f37);
    rect(x-r-1,y-6,2*r+2,4,0xd75d3f);rect(x-r,y-6,2*r,1,0xff9858);
    if(h.kind==='church')rect(x-1,y-10,3,5,0xfff0cf);
  }
  rect(145,148,30,24,0xfcdc85);rect(147,150,26,20,0xa88358);
  rect(148,151,24,18,0xeac987);
  for(let y=-8;y<=8;y++)for(let x=-8;x<=8;x++)
    if(x*x+y*y<=64)dot(x+160,y+160,rgb(x*x+y*y<=30?0x4399b8:0xfff0c8));
  put('Valley'+ix+'.bytes',pixels);
  return {land,river,houses,name:def.name,storms:def.storms};
}
