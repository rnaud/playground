// Firebreak's tactical map. One step per simulated minute. Share the board
// protocol with Floodgate: state, supplies, time, danger, losses, homes, undo.
import maps from './surveys.js';
import {LEVELS,DAY_START,DAY_END} from './levels.js';
import {FUEL_PARAMS} from './world.js';
const n=64, size=n*n, pixels=new Uint8Array(32+size*4);
const info=new Int32Array(pixels.buffer,0,8), colors=new Uint32Array(pixels.buffer,32);
const heat=new Float32Array(size),age=new Uint8Array(size),wet=new Uint8Array(size);
const cut=new Uint8Array(size),neighbors=[];
for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++)if(x||y)neighbors.push([x,y,Math.hypot(x,y)]);
let mode,level,map,time,rest,drops,earth,last,history,loss,wind;
const at=(x,y)=>x+y*n;
const cell=(x,y)=>at(Math.floor(x*n),Math.floor(y*n));
function forecast(){
  const keys=level.wind;
  let i=1;
  while(i<keys.length-1&&keys[i].t<time)i++;
  const a=keys[i-1],b=keys[i],t=(time-a.t)/(b.t-a.t);
  const angle=(a.from+(b.from-a.from)*t)*Math.PI/180;
  wind={x:-Math.sin(angle),y:Math.cos(angle),speed:a.spd+(b.spd-a.spd)*t};
}
function reset(){
  mode=rest=loss=0;time=DAY_START;drops=level.drops;last=-1;earth=64;history=[];
  heat.fill(0);age.fill(0);wet.fill(0);cut.fill(0);forecast();
}
globalThis.command=id=>{
  if(id>=0){level=LEVELS[id];map=maps[id];reset()}
  if(id===-1&&mode===0)mode=1;
  if(id===-2&&mode===0&&history.length){
    const old=history.pop();earth=old.earth;cut.set(old.cut);
  }
  if(id===-3)reset();
};
globalThis.title=()=>level.name;
function step(){
  time++;forecast();
  for(const g of map.ignitions)if(time===g.t)age[cell(g.x,g.y)]=1;
  for(let i=0;i<size;i++){
    if(wet[i])wet[i]--;
    if(!age[i]||age[i]===255)continue;
    const x=i%n,y=i>>6;
    for(const [dx,dy,d] of neighbors){
      if(x+dx<0||x+dx>=n||y+dy<0||y+dy>=n)continue;
      const j=at(x+dx,y+dy);
      if(age[j]||cut[j]||wet[j])continue;
      const push=(wind.x*dx+wind.y*dy)/d;
      const slope=(map.land[j]-map.land[i])/32;
      const dry=Math.max(.15,level.dry-.006*map.damp[j]);
      heat[j]+=.041*dry*FUEL_PARAMS[map.fuel[j]][0]/d*
        Math.exp(Math.min(2.4,push*(.84+wind.speed*1.8)+slope));
    }
    if(++age[i]>14+FUEL_PARAMS[map.fuel[i]][1]*12)age[i]=255;
  }
  for(let i=0;i<size;i++)if(!age[i]&&heat[i]>=1)age[i]=1;
  loss=map.homes.reduce((a,i)=>a+(age[i]>0),0);
  if(loss>Math.floor(map.homes.length*level.loseFrac))mode=3;
  else if(time>=DAY_END)mode=2;
}
function dig(i){
  if(!earth||cut[i]||map.fuel[i]===4||!FUEL_PARAMS[map.fuel[i]][0])return;
  if(map.ignitions.some(g=>cell(g.x,g.y)===i))return;
  cut[i]=1;earth--;
}
function drop(x,y){
  if(!drops)return;
  drops--;
  for(let j=0;j<size;j++)if((j%n-x)**2+((j>>6)-y)**2<=16){
    wet[j]=38;heat[j]=0;
    if(age[j]<255&&map.fuel[j]!==4)age[j]=0;
  }
}
globalThis.frame=(dt,phase,u,v)=>{
  if(phase===1)last=-1;
  if(phase>0&&phase<3&&u>=0&&v>=0&&u<1&&v<1){
    const i=cell(u,v),x=i%n,y=i>>6;
    if(mode===0){
      if(last<0)history.push({earth,cut:cut.slice()});
      const a=last<0?x:last%n,b=last<0?y:last>>6;
      const steps=Math.max(1,Math.abs(x-a),Math.abs(y-b));
      for(let k=0;k<=steps;k++)dig(at(Math.round(a+(x-a)*k/steps),Math.round(b+(y-b)*k/steps)));
      if(last<0&&history[history.length-1].earth===earth)history.pop();
      else last=i;
    }else if(mode===1&&phase===1)drop(x,y);
  }else if(phase)last=-1;
  if(mode===1){
    rest+=Math.min(dt,.1)*10;
    while(rest>=1&&mode===1){step();rest--}
  }
  const bearing=Math.round(Math.atan2(wind.x,-wind.y)*4/Math.PI+8)%8;
  info.set([mode,mode?drops:earth,time-DAY_START,bearing,loss,map.homes.length,history.length,Math.floor(map.homes.length*level.loseFrac)]);
  for(let i=0;i<size;i++)colors[i]=age[i]===255?0xe3322831:age[i]?((age[i]+i)%3?0xff1957ff:0xff39dfff):
    cut[i]?0xff60ebff:wet[i]?0xbafaad46:0;
  for(const g of map.ignitions)if(time<g.t){
    const i=cell(g.x,g.y);
    for(const offset of [-64,-1,0,1,64])colors[i+offset]=offset?0xff254aff:0xffcbffff;
  }
  return pixels;
};
