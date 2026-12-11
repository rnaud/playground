import {Kart, DT} from './physics.js';
import {buildTrack} from './track.js';

const track=buildTrack(),kart=new Kart('light',track);
let lag=0,elapsed=0,progress=0,started=false;
function place(i){
  kart.si=i;
  const point=track.point(i);
  point.y+=.6;
  kart.place(point,track.heading[i]);
  kart.speed=kart.steerSmooth=kart.flipT=0;
}
place(0);
const state=new Float32Array(15);
globalThis.frame=(dt,steer,gas,brake,drift,reset)=>{
  if(reset)place(kart.si);
  if(gas)started=true;
  Object.assign(kart.input,{steer,throttle:gas,brake,drift:!!drift});
  lag+=Math.min(dt,.1);
  while(lag>=DT){
    const previous=kart.si;
    kart.step(DT);
    track.follow(kart);
    let delta=kart.si-previous;
    if(Math.abs(delta)>track.N/2) delta-=Math.sign(delta)*track.N;
    progress+=delta;
    if(started) elapsed+=DT;
    if(kart.pos.y < -20 || kart.flipT>1)place(kart.si);
    lag-=DT;
  }
  const {pos:p,q}=kart;
  state.set([-p.x,p.y,p.z,q.x,-q.y,-q.z,q.w,kart.speed*3.6,progress/track.N,elapsed,
    kart.boost,kart.driftDir,track.surf(p.x,p.z).h,kart.steerSmooth,kart.touch]);
  return state;
};
