// Keep the original invalidation rules. The matching native cache stores
// the tile pixels, so only new tunnel strokes and chambers cross the bridge.
const slots=new Array(70);
let nextTile=0;
function tile(X,Y){
  const key=X+','+Y;
  if(tiles.has(key))return tiles.get(key);
  const path=tunnels.get(key),chambers=roomTiles.get(key);
  if(!path&&!chambers&&(Y>=TILE||Y< -TILE*2))return null;
  const slot=nextTile;nextTile=(slot+1)%slots.length;
  const old=slots[slot];
  if(old&&tiles.get(old.key)===old)tiles.delete(old.key);
  const record={key,slot};
  tiles.set(key,record);slots[slot]=record;
  emit(3,X,Y,slot,0);
  if(path)for(const [a,b] of path)emit(4,a-X,b-Y,0,0);
  if(chambers)for(const q of chambers)emit(5,q.a-X,q.b-Y,q.rx,q.ry);
  emit(6,0,0,0,0);
  return record;
}
// The vines, moss and trestle are deterministic. Replay the same drawing
// commands while panning within the cached strip. Keep drifting motes live.
let strip;
function cachedEntrance(left,right){
  const m=ctx.matrix;
  if(!strip||left<strip.left||right>strip.right||strip.cuts!==data.dug.length){
    const start=used,lo=left-36,hi=right+36;
    ctx.record=true;
    entranceArt(lo,hi,0);
    ctx.record=false;
    strip={left:lo,right:hi,x:m[2],y:m[3],cuts:data.dug.length,list:ops.slice(start,used)};
  }else{
    emit(8,m[2]-strip.x,m[3]-strip.y,0,0);
    ops.set(strip.list,used);used+=strip.list.length;
    emit(8,0,0,0,0);
  }
}
