setupActors();
// The final stone ends just short of the islet. Keep the approach forgiving
// for analog controls without changing the island or the underlying map.
for(const stone of W.stones)stone.r+=.48;
let cue=0,pressed=false,bannerText='',until=0;
const out=new Float32Array(32+256*12);
const R={setObject(id,m){out.set(m,32+id*12)}};
const chime=()=>cue=3,updateGoal=()=>{};
function banner(title,sub,ms=3200){bannerText=title+'\n'+sub;until=S.t+ms/1000}
function startEnding(){S.ending=0;cue=3}
function openDialog(name,lines,done){S.dialog={name,lines,i:0,done}}
function advanceDialog(){
  const d=S.dialog;
  if(++d.i===d.lines.length){S.dialog=null;d.done?.()}
}
globalThis.speech=()=>S.dialog?S.dialog.name+'\n'+S.dialog.lines[S.dialog.i]:bannerText;
globalThis.command=turn=>{cam.yawT+=turn*Math.PI/2};
globalThis.frame=(dt,x,y,a,b)=>{
  dt=Math.min(.06,dt);
  if(a&&!pressed)interact();
  pressed=!!a;
  const prev=S.ending;
  update(dt,x,y,b);
  if(prev<1.4&&S.ending>=1.4)chime();
  if(prev<4.2&&S.ending>=4.2)banner('Evening, at last','The Long Noon is over',6000);
  if(S.ending>=10.5)S.stage=3;
  camera(dt);pose();
  let target=3,dist=Infinity;
  shardsAt.forEach((q,i)=>{
    const d=Math.hypot(q.x-P.x,q.z-P.z);
    if(!S.shards[i]&&d<dist){target=i;dist=d}
  });
  const it=nearestInteract(),q=shardsAt[target]||{x:0,z:0};
  out.set([cue,P.x,P.y,P.phase,P.carry.length,target,q.x-P.x,q.z-P.z,
    S.stage,S.dialog?1:S.t<until?2:0,it?it.kind==='npc'?1:2:0,P.z,
    cam.x,cam.y,cam.z,cam.yaw,cam.zoom,S.glow,S.dusk,S.t,+S.shards[0]+2*S.shards[1]+4*S.shards[2],cam.yawT,S.ending]);
  cue=0;
  return out;
};
