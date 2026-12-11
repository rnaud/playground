import {CHIMES} from './data.js';
import {ChimePhysics,windAt} from './physics.js';
let sim,time=0,rest=0,id;
const state=new Float32Array(16);
globalThis.command=n=>{
  id=n;
  const rods=CHIMES[id].rods;
  sim=new ChimePhysics(rods.map(f=>.22*Math.pow(rods[0]/f,.25)));
  sim.onStrike=(i,speed)=>state[i+8]=Math.max(state[i+8],Math.pow(speed/.1,.7));
};
globalThis.tuning=()=>JSON.stringify(CHIMES[id]);
globalThis.frame=(dt,key,wind)=>{
  state.fill(0);
  if(key>=0)sim.impulseRod(key,.095,.04);
  rest+=Math.min(dt,.05);
  while(rest>=1/480){
    rest-=1/480;time+=1/480;
    sim.step(1/480,windAt(time,wind));
  }
  sim.rods.forEach((r,i)=>state[i]=(r.x.x-sim.attach(i).x)/r.rp);
  return state;
};
