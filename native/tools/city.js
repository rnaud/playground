const timers=[];
function setTimeout(fn,ms){timers.push({fn,remaining:ms/1000})}
const data=new Float32Array(32+4096*10);
let title='',detail='',time=0,play,stored=globalThis.initialSave||'',changed=false;
const scene={width:640,height:360},window={ALL_MODELS:true};
const localStorage={getItem:()=>stored,setItem:(id,value)=>{stored=value;changed=true}};
const nodes={},$=id=>nodes[id]||(nodes[id]={style:{},classList:{toggle(){}},firstChild:{style:{}},lastChild:{style:{}}});
const noop=()=>{},context=new Proxy({},{get:()=>noop});
const mkCanvas=()=>({getContext:()=>context});
globalThis.saveData=()=>stored;
globalThis.message=()=>title+'\n'+detail;
globalThis.viewport=(w,h)=>{scene.width=w;scene.height=h};
function camera(cam,eye,pitch){
  data[1]=eye?1:0;data[2]=eye?eye.x:cam.x;data[3]=eye?eye.y:cam.y;
  data[4]=eye?eye.yaw:cam.a;data[5]=eye?eye.pitch||0:pitch;data[6]=eye?eye.z||9:scene.height;
}
function guide(p,q,a){
  if(!q)return;
  data[7]=Math.atan2(q.y-p.y,q.x-p.x)-a;
  data[8]=Math.hypot(q.x-p.x,q.y-p.y);
}
function draw(name,x,y,r=0,z=0,scale=1,pose=null){
  if(data[0]>=4096||ids[name]==null)return;
  const k=32+10*data[0]++;
  data[k]=ids[name];data[k+1]=x;data[k+2]=y;data[k+3]=r;data[k+4]=z;data[k+5]=scale;
  data[k+6]=pose?.angle||pose?.tilt||0;data[k+7]=pose?.flash||0;
}
globalThis.frame=(dt,x,y,dx,dy,flags)=>{
  data.fill(0,0,32);data[9]=1;
  dt=Math.min(dt,.05);time+=dt;
  keys.w=y>.2||!!(flags&8);keys.s=y<-.2;keys.a=x<-.18;keys.d=x>.18;
  keys[' ']=!!(flags&1);keys.shift=!!(flags&2);keys.q=!!(flags&4);keys.e=!!(flags&16);
  for(let i=timers.length-1;i>=0;i--)if((timers[i].remaining-=dt)<=0)timers.splice(i,1)[0].fn();
  play(dt,dx,dy,flags);
  data[15]=+changed;changed=false;
  return data;
};
