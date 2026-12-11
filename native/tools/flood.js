import maps from './levels.js';
const n=64, size=n*n, buffer=new Uint8Array(32+size*4);
const info=new Int32Array(buffer.buffer,0,8);
const water=new Float32Array(size),next=new Float32Array(size),barrier=new Int8Array(size);
const budget=[48,58,68,76,82];
let map,storm,level,mode,tick,rest,wet,drowned,last,history,spent,houseLoss;
const at=(x,y)=>x+y*n;
function load(id){
  level=id;map=maps[id<2?0:1];storm=map.storms[id<2?id:id-2];
  mode=spent=tick=rest=wet=houseLoss=0;history=[];last=-1;
  barrier.fill(0);resetWater();
}
function resetWater(){
  water.fill(0);drowned=new Set();
  for(let i=0;i<size;i++)if(map.river[i])water[i]=map.river[i]-map.land[i];
}
function edit(x,y,tool){
  if(x<0||x>=n||y<0||y>=n||Math.abs(x-31.5)<3&&Math.abs(y-31.5)<3)return;
  const i=at(x,y);
  if(map.river[i]||barrier[i]||spent>=budget[level])return;
  barrier[i]=tool;spent++;
}
globalThis.command=id=>{
  if(id>=0)load(id);
  if(id===-1&&mode===0){
    mode=1;tick=wet=houseLoss=rest=0;resetWater();
  }
  if(id===-2&&mode===0&&history.length){
    const old=history.pop();barrier.set(old.grid);spent=old.spent;
  }
  if(id===-3){mode=tick=wet=houseLoss=rest=0;resetWater()}
};
globalThis.title=()=>map.name+'  /  '+storm.name;
const ground=i=>map.land[i]+(barrier[i]>0?4.8:barrier[i]*1.9);
function step(){
  // Conservative edge transfers. Each outgoing edge is capped at a
  // quarter of the donor cell's depth. River stage is the forcing boundary.
  const t=++tick/720;
  const surge=(storm.surge[0]+.72)*Math.sin(Math.PI*Math.min(1,t/(storm.peak*2)))**2;
  for(let i=0;i<size;i++){
    if(map.river[i])water[i]=map.river[i]+surge-map.land[i];
    next[i]=water[i];
  }
  function flow(i,j){
    const d=(ground(i)+water[i]-ground(j)-water[j])*.22;
    const move=Math.max(-water[j]*.25,Math.min(d,water[i]*.25));
    next[i]-=move;next[j]+=move;
  }
  for(let i=0;i<size;i++){
    if(i%n!==n-1)flow(i,i+1);
    if(i<size-n)flow(i,i+n);
  }
  water.set(next);
  let deep=0;
  for(let y=30;y<=33;y++)for(let x=30;x<=33;x++)deep=Math.max(deep,water[at(x,y)]);
  if(deep>.18)wet++;
  for(const i of map.houses)if(water[i]>.3)drowned.add(i);
  houseLoss=drowned.size;
  if(wet>=32)mode=3;
  else if(tick>=720)mode=2;
}
globalThis.frame=(dt,phase,u,v,tool)=>{
  if(mode===0&&phase>0){
    const x=Math.floor(u*n),y=Math.floor(v*n);
    if(phase===1){
      if(history.length===32)history.shift();
      history.push({spent,grid:barrier.slice()});last=-1;
    }
    if(phase===3||x<0||x>=n||y<0||y>=n)last=-1;
    else{
      const a=last<0?x:last%n,b=last<0?y:Math.floor(last/n);
      const length=Math.max(1,Math.abs(a-x),Math.abs(b-y));
      for(let k=0;k<=length;k++)edit(Math.round(a+(x-a)*k/length),Math.round(b+(y-b)*k/length),tool);
      last=at(x,y);
    }
  }
  if(mode===1){
    rest+=Math.min(dt,.1)*60;
    while(rest>=1&&mode===1){step();rest--}
  }
  info.set([mode,budget[level]-spent,tick,wet,houseLoss,map.houses.length,history.length,level]);
  for(let i=0;i<size;i++){
    const k=32+i*4,d=water[i];
    if(d>.026){
      buffer[k]=35;buffer[k+1]=Math.max(104,187-d*30);buffer[k+2]=211;
      buffer[k+3]=Math.min(246,104+d*135);
    }else if(barrier[i]){
      buffer[k]=barrier[i]>0?255:81;buffer[k+1]=barrier[i]>0?148:56;
      buffer[k+2]=barrier[i]>0?53:52;buffer[k+3]=255;
    }else buffer[k+3]=0;
  }
  return buffer;
};
