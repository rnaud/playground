// The original game owns movement, the tools, water, stress, patrols and loot.
// A small pose block precedes the exact 160 x 48 x 80 RGBA density volume.
const packet=new Uint8Array(8192+volData.length),status=new Float32Array(packet.buffer,0,2048);
const U={},MAX_STRAIN=12,STRAIN_PTS=Array.from({length:MAX_STRAIN},()=>({set(){}}));
for(const n of ['dust','waterY','alarm','dawn'])U[n]={value:0};
const model=()=>({position:V(),rotation:{},userData:{clear(){},add(){},sacks:[],wheel:{rotation:{x:0}},lightOn:{}}});
const makeGuard=model,makeMiner=model,makeProp=model,makeCart=model,makePump=model,makeRails=model;
const fx={chunks(){},puff(){},sparks(){},spray(){},trickle(){}};
let cue=0,dirty=false,level=0,g;
const sound={drill(){}};
for(const [i,group] of ['step swing pick','bark burst collapse creak deny lose whistle','coin till vault win','clink clunk gasp knock splash ui'].entries())
  for(const n of group.split(' '))sound[n]=()=>cue=i+1;
const tools=['pick','drill','prop','pump'];
const world=new World();
world.onDirty=()=>{dirty=true};
globalThis.art=()=>volData;
let save={wallet:400,kit:{props:8,pumps:1,quiet:0,lamp:0,cart:0,lung:0},unlocked:1,sel:0,best:[]};
if(globalThis.initialSave)save=JSON.parse(initialSave);
globalThis.saveData=()=>JSON.stringify(save);
globalThis.shop=()=>JSON.stringify({items:SHOP.map(item=>{
  const key=item.id==='pump'?'pumps':item.id;
  return {name:item.name,price:item.price,available:save.wallet>=item.price&&(!item.max||save.kit[key]<item.max)};
})});
globalThis.brief=()=>LEVELS[level].name+'\n'+LEVELS[level].brief;
globalThis.message=()=>g.result?(g.result.win?'Escaped  ·  $'+g.result.score:g.result.text):
  (g.prompt||g.hint||g.tutText||'').replace(/<\/?kbd>/g,'').replace(/\bE\b/g,'Act').replace('LMB','Use').replace('RMB','Prop').replace('Press X','Tap Map');
globalThis.command=id=>{
  if(id>=100){
    const item=SHOP[id-100],key=item.id==='pump'?'pumps':item.id;
    if(JSON.parse(shop()).items[id-100].available){save.wallet-=item.price;save.kit[key]+=item.stack||1}
    return;
  }
  if(id<0){
    if(id===-1)g.interact();
    if(id===-2)g.T_x=true;
    if(id<=-3)g.setTool(tools[-3-id]);
    return;
  }
  level=id;
  const L=LEVELS[id],s=streets[id];
  world.L=L;world.cellarBox=s.c;world.vaultBox=s.v;world.burst=[];
  world.dug.fill(0);world.nFlag=0;world.vaultOpen=false;world.connect(true);dirty=true;
  const on=(type,r)=>{
    if(type!=='end'||!r.win)return;
    save.wallet+=r.score;save.kit.props=g.kit.props;
    save.best[id]=Math.max(save.best[id]||0,r.score);
    save.unlocked=Math.max(save.unlocked,Math.min(LEVELS.length,id+2));save.sel=Math.min(id+1,LEVELS.length-1);
  };
  g=new Game(world,{fx,sound,root:new THREE.Group(),on});
  const kit={...save.kit};kit.props=Math.max(kit.props,L.kit?.props||0);
  g.load(L,id,kit,{stairs:V().fromArray(s.stairs),loot:s.loot.map(it=>({kind:it.kind,pos:V().fromArray(it.pos),group:model()}))});
};
globalThis.frame=(dt,x,z,yaw,pitch,buttons)=>{
  g.yaw-=yaw;g.pitch=Math.max(-1.45,Math.min(1.45,g.pitch-pitch));
  for(let left=Math.min(.1,dt);left>0;left-=1/60)
    g.update(Math.min(left,1/60),{x,z,use:buttons&1,jump:buttons&2,run:buttons&4});
  const L=LEVELS[level],target=g.banked>=L.quota?g.street.stairs:g.carried.length>=g.capacity||g.carried.length&&g.banked+g.carried.reduce((n,k)=>n+LOOT_VALUE[k],0)>=L.quota?L.cellar:L.vault;
  const goal=target===L.vault?0:target===L.cellar?1:2;
  const dir=Math.atan2(g.pos.x-target.x,g.pos.z-target.z)-g.yaw;
  status.set([cue,+dirty,g.pos.x,g.pos.y,g.pos.z,g.yaw,g.pitch,g.clock,g.banked,L.quota,
    g.carried.length,g.capacity,tools.indexOf(g.tool),g.kit.props,g.pumpsLeft(),g.noise,g.breath,
    Math.max(...g.guards.map(a=>a.susp)),g.water.level,g.swingT,g.drilling?1:0,g.result?g.result.win?1:-1:0,
    goal,dir,Math.hypot(g.pos.x-target.x,g.pos.z-target.z),(target.floor??target.y)-g.pos.y,
    save.wallet,save.unlocked,save.sel,g.kit.lamp,g.stats.dug,Math.max(0,...Array.from(g.strain.values()))]);
  if(dirty){packet.set(volData,8192);dirty=false}
  let n=0;
  function object(type,p,angle=0,h=1){status.set([type,-p.x,p.y,p.z,angle,h],64+6*n++)}
  for(const it of g.street.loot)if(!it.taken)object(it.kind==='gold'?0:1,it.pos);
  for(const a of g.props)object(2,a.p,a.mesh.rotation.y||0,(a.y1-a.y0)/2);
  for(const a of g.pumps)object(3,a.p,a.mesh.rotation.y);
  if(g.cart)object(4,g.cart.pos,g.cart.mesh.rotation.y||0);
  for(const a of g.guards)object(5,a.pos,a.face);
  status[32]=n;cue=0;
  return packet;
};
const section=new Uint32Array(NX*NY);
globalThis.roomPixels=()=>{
  const L=g.L;
  for(let j=0;j<NY;j++)for(let i=0;i<NX;i++){
    const k=j*NX+i,x=wx(i),y=wy(j);
    let c=y>0?0xff38251e:y<L.wt?0xff634421:0xff483143;
    if(L.mains.some(p=>Math.abs(p.y-y)<.25))c=0xff436ba3;
    if(projData[k*4])c=y<g.water.level?0xffffcc44:0xffe5d4cd;
    for(const b of [L.cellar,L.vault])if(Math.abs(x-b.x)<b.w/2&&y>b.floor&&y<b.floor+b.h)c=b===L.cellar?0xff93e360:0xff52c8f2;
    section[k]=c;
  }
  for(const a of g.guards)section[iy(1)*NX+ix(a.pos.x)]=0xff386fff;
  section[iy(g.pos.y+.5)*NX+ix(g.pos.x)]=0xffee44ff;
  return section;
};
