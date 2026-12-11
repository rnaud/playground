import {DOM,layout,smoothPath} from './build.js';

let path=[], count=0;
const state=new Float32Array(4+160*3);
state.set([0,DOM.t*2,DOM.h*2,DOM.w*2]);
function arrange(){
  count=0;
  for(const [x,z,yaw] of layout(smoothPath(path,3))){
    if(count===160)break;
    // Reject crossings where the tiles would start interpenetrating.
    for(let i=0;i<count-1;i++){
      if((x-state[4+3*i])**2+(z-state[5+3*i])**2<.26**2){
        state[0]=count;return;
      }
    }
    state.set([x,z,yaw],4+3*count++);
  }
  state[0]=count;
}
globalThis.command=id=>{
  path=[];
  if(id===0){
    for(let i=0;i<=120;i++){
      const angle=i*.12, r=2.63-i*.018;
      path.push([r*Math.cos(angle),r*Math.sin(angle)*1.2]);
    }
  }else if(id===1){
    for(let i=0;i<=80;i++)path.push([1.92*Math.sin(i*Math.PI/25),-3.3+i*.083]);
  }else if(id===2){
    for(let i=0;i<86;i++){
      const a=i*Math.PI/44;
      path.push([2.55*Math.sin(a),2.8*Math.sin(2*a)*.72]);
    }
    // Lift the second crossing into a separate loop.
    path=path.map(([x,z],i)=>[x,z+1.18*Math.cos(i*Math.PI/44)]);
  }
  arrange();
};
globalThis.frame=(dt,draw,x,z)=>{
  if(draw && count<160 && Math.abs(x)<2.88 && Math.abs(z)<3.42){
    const last=path[path.length-1];
    if(!last||Math.hypot(x-last[0],z-last[1])>.12){
      path.push([x,z]);arrange();
    }
  }
  return state;
};
