// Mesh handles keep the racing code's position and animation state. Unity
// consumes poses below and draws the exported models in the same order.
const window=globalThis,performance={now:()=>raceT*1000};
function makeKart(){return {swapT:0}}
function makeItemMesh(){return {position:new THREE.Vector3(),rotation:{x:0,y:0},scale:{setScalar(){}}}}
function makeGiftBox(){return makeItemMesh()}
let shake=0,cue=0,lag=0,actions=0;
function emit(){}
function flash(){}
function confetti(){}
function rv(s){return new THREE.Vector3((Math.random()-.5)*s,(Math.random()-.5)*s,(Math.random()-.5)*s)}
const bump=()=>cue=2,ding=()=>cue=3,click=()=>cue=1;
const sound={boost:ding,finish:ding,pickup:ding,lap:ding,hit:bump,throw:click,rescue:bump,
  bump,hop:click,swap:click,land:click,beep:go=>cue=go?3:4};
const result=new Float32Array(352);
const item=id=>[null,'sprout','acorn','honey'].indexOf(id);
globalThis.command=team=>{
  selected=team;makeRacers(team);
  state='countdown';stateT=3.4;raceT=lag=actions=0;
  shots.length=0;
  for(const b of boxes)b.respawn=0;
};
command(0);
globalThis.frame=(dt,steer,throttle,brake,drift,flags)=>{
  cue=0;actions|=flags;lag+=Math.min(dt,.1);
  while(lag>=DT&&state!=='done'){
    step({steer,throttle,brake,drift:!!drift,reset:actions&1,item:actions&2,swap:actions&4});
    for(const k of karts)k.model.swapT=Math.max(0,k.model.swapT-DT);
    lag-=DT;actions=0;
  }
  result.set([player.speed*3.6,player.lap,raceT,player.place_,player.boost,player.driftDir,
    item(player.items[0]),item(player.items[1]),state==='countdown'?stateT:0,player.finish,cue,Math.min(48,shots.length),
    player.si,player.crash,player.mtCharge,player.lat||0]);
  for(const k of karts){
    const {pos:p,q}=k;
    result.set([-p.x,p.y,p.z,q.x,-q.y,-q.z,q.w,T.surf(p.x,p.z).h,k.steerSmooth,k.crash,
      k.place_,k.finish],16+12*TEAMS.indexOf(k.team));
  }
  for(let i=0;i<boxes.length;i++){
    const {p,respawn}=boxes[i];result.set([-p.x,p.y,p.z,respawn],88+4*i);
  }
  for(let i=0;i<result[11];i++){
    const {pos:p,kind}=shots[i];result.set([-p.x,p.y,p.z,item(kind)],136+4*i);
  }
  return result;
};
