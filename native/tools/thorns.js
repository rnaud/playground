// Compact two-shrine campaign and a shorter night with shared combat and poses.
const night=!!globalThis.survival,hero={x:0,z:-2},dog={x:-1,z:-3};
const out=new Float32Array(16+64*6),enemies=[],gems=[];
const points=[[8,0,1], [9,-8,3],[9,-13,0],[9,-9,-4],[10,-10,0],[11,0,8],
  [6,0,14],[12,13,0],[7,12,-12]];
const distance=q=>Math.hypot(q.x-hero.x,q.z-hero.z);
const edge=n=>Math.max(-17,Math.min(17,n));
let hp=10,stage=0,time=0,angle=0,cue=0,inv=0,roll=0,dash=0,attack=0,kills=0;
let xp=0,level=1,power=1,choose=false,spawn=0,wave=0,finished=0,down=false;
function add(type,x,z){
  enemies.push({type,x,z,hp:[0,0,2,5,4,2,16,20][type],hit:0,angle:0,charge:0});
}
if(!night){
  for(const [type,x,z] of [[2,-5,0],[2,-12,-3],[3,-11,5],[4,10,-1],[4,12,2],[5,9,-8],[5,15,-10]])add(type,x,z);
}
function update(dt,x,z,a,b){
  const press=(a||b)&&!down;
  down=!!(a||b);
  if(finished)return;
  if(choose){
    if(press){
      if(a)power++;else hp=Math.min(10,hp+6);
      choose=false;cue=3;
    }
    return;
  }
  time+=dt;inv-=dt;dash-=dt;roll-=dt;attack-=dt;
  if(x*x+z*z>.04)angle=Math.atan2(x,z);
  if(!night&&b&&dash<=0){roll=.24;dash=.87;inv=.42;cue=1}
  hero.x=edge(hero.x+dt*(roll>0?13*Math.sin(angle):5*x));
  hero.z=edge(hero.z+dt*(roll>0?13*Math.cos(angle):5*z));
  const goal=points[stage];
  if(!night&&goal&&stage!==6&&stage!==8&&Math.hypot(hero.x-goal[1],hero.z-goal[2])<1.9){
    stage++;cue=3;hp=Math.min(10,hp+1);
    if(stage===6||stage===8)add(...points[stage]);
  }
  if(night){
    if(time>=120){finished=1;cue=3;return}
    spawn-=dt;
    if(spawn<=0&&enemies.length<26){
      const t=wave++*2.4;
      add(wave%38===0?6:2+wave%Math.min(4,1+Math.floor(time/14)),hero.x+8*Math.sin(t),hero.z+8*Math.cos(t));
      spawn=Math.max(.27,1-time*.007);
    }
  }
  const swing=attack<=0&&(night?enemies.some(q=>distance(q)<3):a);
  if(swing){attack=night ? .62 : .36;cue=1}
  let near=null;
  for(const e of enemies){
    const d=Math.max(.01,distance(e)),dx=(hero.x-e.x)/d,dz=(hero.z-e.z)/d;
    const boss=e.type>=6;
    e.hit-=dt;
    if(!night&&d>7&&!boss)continue;
    if(night&&d>24){
      e.x=hero.x+dx*9;e.z=hero.z+dz*9;continue;
    }
    if(!boss&&(!near||d<distance(near)))near=e;
    let speed=e.type===5?3.1:e.type===2?1.45:2.1;
    // Old Thornback winds up, commits to a line and is vulnerable while dazed.
    if(e.type===6){
      e.charge=(e.charge+dt)%3.6;
      if(e.charge<1.3)e.angle=Math.atan2(dx,dz);
      speed=e.charge<1.3?2:e.charge<1.95?0:e.charge<2.45?12:0;
    }else e.angle=Math.atan2(dx,dz);
    if(d>.65||speed>5){
      e.x=edge(e.x+dt*speed*Math.sin(e.angle));e.z=edge(e.z+dt*speed*Math.cos(e.angle));
    }
    if(swing&&d<(boss?3.65:3.05)&&(night||e.type!==6||e.charge>=2.45)){
      e.hp-=night?power:2;e.hit=.14;
      if(!boss){e.x-=dx*.8;e.z-=dz*.8}
      cue=2;
    }
    if(d<(boss?1.55:.96)&&e.hp>0&&inv<=0&&(e.type!==6||speed>0)){
      hp-=boss?2:1;inv=1.1;cue=4;
    }
  }
  if(!night){
    const target=near||hero,dist=Math.hypot(target.x-dog.x,target.z-dog.z);
    if(dist>(near ? .75 : 1.45)){dog.x+=dt*6*(target.x-dog.x)/dist;dog.z+=dt*6*(target.z-dog.z)/dist}
    else if(near&&near.hit<=0){near.hp--;near.hit=.55}
  }
  for(let i=enemies.length-1;i>=0;i--){
    const e=enemies[i];
    if(e.hp>0)continue;
    kills++;enemies.splice(i,1);
    if(night){
      if(gems.length>=30)gems.shift();
      gems.push({x:e.x,z:e.z});
    }else if(e.type>=6){
      stage++;hp=10;cue=3;
      if(stage===points.length)finished=1;
    }
  }
  for(let i=gems.length-1;i>=0;i--){
    const q=gems[i],d=distance(q);
    if(d<1){
      gems.splice(i,1);cue=3;
      if(++xp>=4+level*2){level++;xp=0;choose=true}
    }else if(d<4){q.x+=dt*7*(hero.x-q.x)/d;q.z+=dt*7*(hero.z-q.z)/d}
  }
  if(hp<=0){hp=0;finished=-1}
}
globalThis.frame=(dt,x,z,a,b)=>{
  update(Math.min(dt,.05),x,z,a,b);
  const goal=points[stage]||[0,0,0];
  let n=0;
  function entity(type,x,z,yaw=0,size=1,y=0){
    if(n>=64)throw Error('entity limit');
    out.set([type,x,z,yaw,size,y],16+6*n++);
  }
  entity(0,hero.x,hero.z,angle+(attack>.22?attack*10:0),inv>0?.91:1,roll>0?.4:.055*Math.abs(Math.sin(time*13))*Math.hypot(x,z));
  if(!night){
    entity(1,dog.x,dog.z,Math.atan2(hero.x-dog.x,hero.z-dog.z));
    points.forEach(([kind,x,z],i)=>{
      if(kind===6||kind===7||(i===5&&stage>5))return;
      entity(kind,x,z);
      if(i===stage)entity(14,x,z,0,1.45,.06);
    });
  }
  for(const e of enemies){
    entity(e.type,e.x,e.z,e.angle,e.hit>0?.8:1,e.type===5||e.type===7?1+.12*Math.sin(6*time):0);
    if(e.type===6&&e.charge>=1.3&&e.charge<1.95)entity(14,e.x,e.z,0,2,.06);
  }
  for(const q of gems)entity(13,q.x,q.z,3*time,1,.5);
  if(attack>(night ? .44 : .18))entity(14,hero.x,hero.z,0,3,.25);
  const boss=enemies.find(e=>e.type>=6);
  out.set([cue,hp,stage,time,level,xp,+choose,finished,kills,n,hero.x,hero.z,
    (boss&&!night?boss.x:goal[1])-hero.x,(boss&&!night?boss.z:goal[2])-hero.z,boss?.hp||0,+!!(boss&&boss.charge>=2.45)]);
  cue=0;return out;
};
