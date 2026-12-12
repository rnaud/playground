const packet=new Uint8Array(4096+WN**3*2),out=new Float32Array(packet.buffer,0,1024);
const soil=[new Uint8Array(NX*NY*NZ),new Uint8Array(NX*NY*NZ),new Uint8Array(H.h.buffer),new Uint8Array(H.h0.buffer)];
globalThis.art=i=>soil[i];
const world=new World(),player=new Player(world),camera=new PerspectiveCamera(),parts=[];
player.group.traverse(m=>{if(m.isPart)parts.push(m)});
const win=world.win={o:[0,0,0],ready:false,d:packet.subarray(4096,4096+WN**3),m:packet.subarray(4096+WN**3),w:new Uint8Array(WN**3)};
const fx={chunks(){},puff(){}},sound={dig(){cue=1},drill(){cue=2},pile(){cue=1}};
let cue=0,dirty=true,pingT=0,notice='',noticeT=0;
function rows(store){
  const [x,y,z]=win.o;
  for(let k=0;k<WN;k++)for(let j=0;j<WN;j++){
    const at=x+(j+y)*NX+(k+z)*NX*NY,i=j*WN+k*WN*WN;
    if(store){
      soil[0].set(win.d.subarray(i,i+WN),at);soil[1].set(win.m.subarray(i,i+WN),at);
    }else{
      win.d.set(soil[0].subarray(at,at+WN),i);win.m.set(soil[1].subarray(at,at+WN),i);
    }
    const wet=Math.min(1,Math.max(0,(WATER_Y-OY)/CELL-y-j+.5));
    if(wet)for(let l=i;l<i+WN;l++)win.w[l]=(255-win.d[l])*wet;
    else win.w.fill(0,i,i+WN);
  }
}
function flush(){rows(true)}
function center(){
  const p=player.pos;
  const next=[p.x-OX,p.y-OY,p.z-OZ].map((v,i)=>Math.max(0,Math.min((i===1?NY:NX)-WN,Math.round(v/CELL)-WN/2)));
  if(win.ready&&next.every((v,i)=>Math.abs(v-win.o[i])<12))return;
  win.ready=dirty=true;win.o=next;rows(false);
}
globalThis.command=id=>{
  if(id===0){
    place();
    FEAT.geodes.forEach((g,i)=>FINDS[i].p.set(g.x,g.y,g.z));
    player.spawn(30,2);player.yaw=-2.2;player.pitch=.18;
    state.started=true;state.drillT=-2;center();
  }
  if(id===1)drill();
  if(id===2){pingT=5;cue=3}
  if(id===3)state.xray=!state.xray;
};
globalThis.message=()=>notice;
globalThis.frame=(dt,x,z,dx,dy,flags)=>{
  dt=Math.min(dt,.065);state.time+=dt;state.digT-=dt;state.fillT-=dt;pingT-=dt;noticeT-=dt;
  const input={x,z,dig:flags&1,jump:flags&2,fill:flags&4,run:flags&8};
  player.yaw-=dx;player.pitch=Math.max(-1.46,Math.min(1.52,player.pitch+dy));
  player.update(dt,input);center();
  if(input.dig&&state.digT<=0){state.digT=.1;digTick()}
  if(input.fill&&state.fillT<=0){state.fillT=.13;fillTick()}
  player.camera(camera,dt,state.xray);
  const p=player.pos;
  let nearest=Infinity,angle=0,below=0;
  FINDS.forEach((f,i)=>{
    if(state.found[i])return;
    if(f.test(p)){
      state.found[i]=true;state.nFound++;cue=3;
      notice=f.name+'  ·  '+(state.nFound===8?'All eight found':f.sub);noticeT=5;
    }else if(f.p.distanceTo(p)<nearest){
      nearest=f.p.distanceTo(p);angle=Math.atan2(p.x-f.p.x,p.z-f.p.z)-player.yaw;
      below=f.p.y-p.y;
    }
  });
  out.set([+dirty,state.nFound,player.carried,landAt(p.x,p.z)-p.y+R,+state.xray,U.playerFade.value,
    OX+win.o[0]*CELL,OY+win.o[1]*CELL,OZ+win.o[2]*CELL,p.x,p.y,p.z,pingT,nearest,Math.atan2(Math.sin(angle),Math.cos(angle)),
    cue,below,noticeT,Math.max(0,state.drillT+1.8-state.time),player.inWater]);
  camera.updateMatrixWorld();camera.matrixWorld.toArray(out,20);
  parts.forEach((part,i)=>{
    const j=36+i*16;
    part.matrixWorld.toArray(out,j);out[j+15]=+part.visible;
  });
  dirty=false;cue=0;
  return packet;
};
