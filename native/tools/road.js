const SMOKY = new Set(["cottage","plum","slate","logcabin","lodge","slogcabin","slodge"]);
begin();G.paused=false;
let choice=0;
globalThis.garageInfo=()=>{
  const p=G.player,c=CARS[choice];
  return JSON.stringify({name:c.name,detail:c.blurb,owned:G.owned.includes(c.id),price:c.price,
    cash:Math.floor(G.cash),repair:repairCost(p),paint:OR_PAINTS[(p.paint+1)%OR_PAINTS.length][0]});
};
globalThis.command=i=>{
  if(i===0)hooks.key('enter');
  if(i===1){G.cam.mode^=1;persist()}
  if(i===2)tow();
  if(i===3)choice=(choice+1)%CARS.length;
  if(i===4)choice=(choice+CARS.length-1)%CARS.length;
  if(i>=5&&i<=7)garageClick({target:{dataset:[{car:CARS[choice].id},{repair:1},{paint:(G.player.paint+1)%OR_PAINTS.length}][i-5]}});
  if(i===8)hooks.key('escape');
};
const roadPixels=new Uint32Array(256*256),rgba=c=>(0xff000000|c>>16&255|c&65280|(c&255)<<16);
globalThis.roomPixels=()=>new Uint8Array(roadPixels.buffer);
let ox,oy,season;
function paintRoad(cx,cy,chunks){
  if(ox===cx&&oy===cy&&season===G.season)return;
  ox=cx;oy=cy;season=G.season;data[16]=1;
  const x0=cx*CH-512,y0=cy*CH-512;
  data[17]=x0;data[18]=y0;
  for(let y=0;y<256;y+=4)for(let x=0;x<256;x+=4){
    const col=rgba(OR_GROUND[orBiome(x0+x*4,y0+y*4)][season]);
    for(let k=0;k<4;k++)roadPixels.fill(col,(y+k)*256+x,(y+k)*256+x+4);
  }
  function spot(p,r,c){
    const x=(p.x-x0)/4,y=(p.y-y0)/4;
    for(let v=Math.max(0,Math.ceil(y-r));v<=Math.min(255,y+r);v++){
      const w=Math.sqrt(Math.max(0,r*r-(y-v)*(y-v))),l=Math.max(0,Math.ceil(x-w)),h=Math.min(256,Math.floor(x+w)+1);
      if(h>l)roadPixels.fill(c,v*256+l,v*256+h);
    }
  }
  for(let j=0;j<3;j++)for(const c of chunks)for(const p of c.road){
    const e=p.e;
    if(j===0)spot(p,e.hw/4+1,rgba(0x968675));
    if(j===1)spot(p,e.hw/4,rgba(e.type?0x555565:0xc79768));
    if(j===2&&e.type&&(Math.abs(p.x*p.tx+p.y*p.ty)%38)<18)spot(p,.8,rgba(0xffdd87));
  }
}
play=(dt,dx,dy,flags)=>{
  update(dt);
  const p=G.player,cam=G.cam,cx=Math.round(cam.x/CH),cy=Math.round(cam.y/CH);
  camera(cam,null,PITCH);data[6]*=G.zoom||1;
  const chunks=[];
  for(let y=cy-2;y<cy+2;y++)for(let x=cx-2;x<cx+2;x++){
    const c=orChunk(x,y);chunks.push(c);
    for(const o of c.objs)if(o.kind&&Math.abs(o.x-cam.x)<540&&Math.abs(o.y-cam.y)<500)
      draw(orLookName(o.kind,G.season),o.x,o.y,o.rot,0,o.s||1,o.fall);
  }
  paintRoad(cx,cy,chunks);
  for(const c of G.cars)draw((c.spec.siren?'police':c.spec.kind)+c.paint,c.x,c.y,c.heading-Math.PI/2,c.z);
  if(!G.fare&&!G.racing)for(const w of G.waiting)draw('walker2',w.x,w.y,0,0,1.5);
  const target=hooks.target()?.[0]||G.fare||G.waiting.reduce((a,b)=>!a||Math.hypot(b.x-p.x,b.y-p.y)<Math.hypot(a.x-p.x,a.y-p.y)?b:a,null);
  guide(p,target,cam.a);
  data[12]=p.x;data[13]=p.y;data[14]=p.vel;data[19]=p.boost;
  title='$'+Math.floor(G.cash)+'   '+Math.round(speedOf(p)*KMH)+' km/h   HP '+Math.round(p.hp)+'   Boost '+Math.round(p.boost*100)+'%';
  detail=(hooks.job()||G.toasts[G.toasts.length-1]?.text||(G.fare?'Fare to '+G.fare.name:G.heat>=1?'Evade the police':'Stop near a passenger for a fare')).replace(/<[^>]*>/g,'');
};
