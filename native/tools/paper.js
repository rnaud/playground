function renderChapterDots(){dirty=true}
const walk=new WalkField({radius,step:stepSize}),keys=new Set(),focus=null;
const heroPos={x:HERO_AT[0],y:0,z:HERO_AT[1]},H={hero:{group:{position:heroPos}}};
const vel={x:0,z:0,set(x,y,z){this.x=x;this.z=z}};
const wrapA=a=>Math.atan2(Math.sin(a),Math.cos(a));
let heading=0,yawRate=0,walked=0,gait=0,moved=false,lean=0,leanV=0,facing=1,steering=null,time=0;
const window={__papercraft:{steer(x,z){steering=x==null?null:[x,z]}}},flags={TEST:false};
const foundChapters=new Set(),LIFE={floaters:[]};
let activeChapterId=-1,dismissedId=-1,autoRoute=null,chapter=null,dirty=true;
walk.solids=solids.map(o=>({...o,base:o.base??-Infinity,top:o.top??Infinity}));
walk.block((x,z)=>x< -25||x>25||z< -29||z>10||Math.abs(x-moatX(z))<2.65);
const [bx,bz]=STORY_CHAPTERS[2].pos,yaw=Math.atan2(pathX(bz+.5)-pathX(bz-.5),1);
walk.add({heightAt(x,z){
  const lx=(x-bx)*Math.cos(yaw)-(z-bz)*Math.sin(yaw),lz=(x-bx)*Math.sin(yaw)+(z-bz)*Math.cos(yaw);
  return Math.abs(lx)<=hw-.12&&Math.abs(lz)<=hs+.25?deckH(lz)+T:null;
}});
function openChapter(id,force){
  if(!force&&id===dismissedId)return;
  chapter=STORY_CHAPTERS[id];foundChapters.add(id);activeChapterId=id;dismissedId=-1;dirty=true;
}
for(const s of SPINNERS)s.group={position:{},rotation:{},scale:{x:1,multiplyScalar(k){this.x*=k}},visible:true};
function interactions(t,dt){
  /*STORY*/
}
const data=new Float32Array(96);
globalThis.command=id=>{
  if(id<0){dismissedId=activeChapterId;chapter=null;}
  else{chapter=null;startWalkToChapter(id);}
  dirty=true;
};
globalThis.message=()=>JSON.stringify({chapter,found:foundChapters.size,total:SPINNERS.filter(s=>s.collected).length});
globalThis.frame=(dt,x,y)=>{
  dt=Math.min(.05,dt);time+=dt;
  if(Math.hypot(x,y)>.2){cancelAutoWalk();steering=[x,-y];if(chapter)globalThis.command(-1)}
  else if(!autoRoute)steering=null;
  walkStep(dt);interactions(time,dt);
  data.set([heroPos.x,heroPos.y,heroPos.z,heading,walked,gait,lean,+dirty]);dirty=false;
  let i=8;
  for(const s of SPINNERS){data.set([s.x,s.group.position.y,s.z,s.group.rotation.y,s.group.visible?s.group.scale.x:0],i);i+=5;}
  return data;
};
