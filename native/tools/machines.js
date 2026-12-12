state='play';reset();
const PARTICLE={},cube=noop;
for(let y=0;y<GH;y++)for(let x=0;x<GW;x++)if(tile(x,y)==='H')hedges.push({x:x*16+8,y:y*16+8,M:M4(x*16+8,y*16+8,0,0)});
const R={tint:noop,front:noop,draw(name,m,scale,flash){
  if(ids[name]==null)return;
  draw(name,m[12],m[13],Math.atan2(m[1],m[0]),m[14],scale,{tilt:Math.atan2(m[6],m[10]),flash});
}};
globalThis.command=i=>{
  if(i===0)boot();
  if(i===1){let k=P.weapon;do{k=(k+1)%4}while(!P.has[k]);P.weapon=k;P.swap=.14;P.reload=0}
  if(i===2)lob();
  if(i===3)reload();
};
play=(dt,dx,dy,flags)=>{
  keys.x=!!(flags&2);keys.shift=!!(flags&8);
  P.yaw+=dx;P.pitch=Math.max(-.75,Math.min(.75,P.pitch-dy));
  if(freeze>0)freeze-=dt;else if(state==='play')update(dt);
  const now=time*1000;
  const fxv=Math.cos(P.yaw),fyv=Math.sin(P.yaw),pace=Math.min(1.4,P.speed/170),stride=Math.abs(Math.cos(P.bob));
  const eye={x:P.x,y:P.y,yaw:P.yaw,z:FP.eye+P.z+(.5-stride)*.55*pace,pitch:Math.atan(P.pitch+P.punch)};
  camera(null,eye);
  title='HP '+Math.ceil(P.hp)+'   '+WEAPONS[P.weapon].name+'   '+P.mag[P.weapon]+'/'+P.ammo[WEAPONS[P.weapon].ammo]+'   '+stats.kills+' down';
  detail=logLines[logLines.length-1]?.t||'';
  data[10]=state==='dead'?-1:state==='won'?1:0;
  data[12]=P.x;data[13]=P.y;data[14]=P.hp;data[17]=P.mag[P.weapon];data[18]=Math.max(0,P.flash);
  actors(now,eye,fxv,fyv,pace,stride);
};
function actors(now,eye,fxv,fyv,pace,stride){
  const time=now/1000,vis=(x,y,r)=>Math.abs(x-P.x)<540&&Math.abs(y-P.y)<540;
  let H=300,W=533,n=0,sideStep=Math.sin(P.bob)*.26*pace;
  const draw=(name,x,y,rot,z,flash)=>{if(vis(x,y))R.draw(name,M4(x,y,z||0,rot),MODEL_DEFS[name]?.o?.vox||VOX,flash)};
