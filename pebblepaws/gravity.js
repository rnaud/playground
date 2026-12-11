'use strict';
// Movement uses the same signed surface as the digging tool. The logical
// anchor can be a short step above the floor, with the pose spanning that gap.
const stepHeight=12,gravity=255,glideSpeed=68;
let drop=null,ground=0,stance=0;
function support(a,b){
  // Camp has a short board over the original shaft. The first downward
  // step passes through it, so returning to camp always has a safe footing.
  if(b===0&&abs(a)<=12)return 0;
  const depth=rockDepth(a,b);
  if(depth>=0)return 0;
  if(depth< -stepHeight)return Infinity;
  for(let i=max(1,floor(-depth));i<=stepHeight;i++){
    if(rockDepth(a,b+i)>=-.01)return i;
  }
  return Infinity;
}
function inPool(a,b){
  const nearbyRooms=roomTiles.get(tileCoord(a)+','+tileCoord(b));
  if(!nearbyRooms)return false;
  return nearbyRooms.some(q=>{
    const depth=b-q.b-q.ry+25;
    return q.kind===1&&depth>=0&&depth<=25&&
      abs(a-q.a)<=q.rx*.72*Math.sqrt(1-depth/26);
  });
}
function land(){
  const {speed,wet,startY}=drop;
  drop=null;
  if(y-startY<5)return;
  beat=max(beat,.22);
  pulse(x,y+ground,clamp(speed*.13,14,32),wet?'#7ddfff':'#ffd59a');
  noiseHit(wet ? .44 : .85,.24);
  tone(206,70,.19,.16);
  if(wet){
    for(let i=0;i<3;i++)tone(390+i*85,780+i*85,.16,.08,i*.05);
  }else if(speed>130){
    burst(x,y+ground);
  }
  save();
}
function stepGravity(dt){
  ground=support(x,y);
  const climbing=active&&sin(angle)<-.38;
  if(climbing){drop=null;return}
  if(travel>0)return;
  if(ground!==Infinity){
    if(drop)land();
    return;
  }
  if(!drop){
    drop={startY:y,speed:0,wet:false};
    fracture=null;
  }
  const fall=drop;
  const sideways=active?cos(angle):0;
  const next=x+sideways*78*dt;
  if(rockDepth(next,y-9)<-7&&rockDepth(next,y+stepHeight)<0)x=destX=next;
  fall.speed=min(active?260:glideSpeed,fall.speed+gravity*dt);
  // Sub-pixel sweeps keep narrow ledges solid even at terminal velocity.
  const length=fall.speed*dt,steps=Math.ceil(length);
  for(let i=0;i<steps;i++){
    destY=y+=length/steps;
    if(inPool(x,y+stepHeight)){
      if(!fall.wet)pulse(x,y+stepHeight,26,'#81eaff');
      fall.wet=true;
      fall.speed=min(fall.speed,90);
    }else if(fall.wet&&fall.speed>95)fall.wet=false;
    ground=support(x,y);
    if(ground!==Infinity){land();break}
  }
}
function fallingArt(t){
  if(!drop||drop.wet||y-drop.startY<3)return;
  if(active){
    if(!reduce)for(let i=0;i<5;i++){
      box(x+(i%2?1:-1)*(13+i*2),y-26+(i*13-t*82)%23,1,3+i,'#ffd89185');
    }
    return;
  }
  // The leaf unfurls on release, including when the player walks off a ledge.
  const a=round(x+sin(t*5)*2),b=round(y-31);
  for(const s of [-1,1])line(a+s*15,b,x+s*6,y-10,'#ba9f66');
  oval(a,b,17,4,'#246951');
  for(let i=-15;i<=15;i++){
    const v=b-round(5*(1-(i/16)**2));
    box(a+i,v,1,b-v+1,i<0?'#79bb58':'#48a467');
    box(a+i,v,1,1,'#c7ed7e');
    if(i%5===0)line(a+i,b,a+i*.6,v+1,'#9fd766');
  }
  line(a,b+2,a,b-5,'#fff0a4');line(a,b-5,a+3,b-8,'#aff168');
}
function fallHint(){
  if(!drop||drop.wet||y-drop.startY<9)return;
  const label=active?'LIFT TO GLIDE':'GLIDING';
  const a=round((W-label.length*6)/2),b=round(H*.74);
  box(a-6,b-5,label.length*6+11,17,'#120f1de8');
  letters(label,a,b,active?'#ffd897':'#c4f68d');
}
