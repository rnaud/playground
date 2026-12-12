// The same long waves drive the player and the Unity sea surface.
const U={windDir:{value:{x:.8,y:.6}},windSpeed:{value:18}};
const field=new Field(),data=new Float32Array(12+4*BUOY_COUNT);
field.list=Array.from({length:BUOY_COUNT},()=>({}));
let boat,time,elapsed;
function wave(x,z){
  return .26*Math.sin(.34*x+.23*z-1.82*time)+.13*Math.sin(.55*z-.21*x-2.25*time);
}
const ocean={height(i){
  const [x,z]=HULL_PROBES[i],c=Math.cos(boat.heading),s=Math.sin(boat.heading);
  return wave(boat.x+c*x-s*z,boat.z+s*x+c*z);
}};
globalThis.command=()=>{
  boat=new Sloop();boat.throttle=1;
  time=elapsed=0;
  field.scatter(0,0,boat.heading);
};
globalThis.command();
globalThis.frame=(dt,steer,sail)=>{
  if(field.rung<BUOY_COUNT){
    const duration=Math.min(.1,dt);
    time+=duration;
    if(sail||elapsed){
      elapsed+=duration;
      // Compress long crossings. Substep so the hull springs remain stable.
      const steps=Math.ceil(duration*90);
      for(let i=0;i<steps;i++){
        boat.update(2.5*duration/steps,{steer,trim:sail?1:-1},ocean,0,.3);
        for(const b of field.list)if(!b.rung&&Math.hypot(b.x-boat.x,b.z-boat.z)<RING_RADIUS){
          b.rung=true;field.rung++;
        }
      }
    }
  }
  const nearest=field.nearest(boat.x,boat.z);
  const a=nearest?Math.atan2(nearest.buoy.z-boat.z,nearest.buoy.x-boat.x)-boat.heading:0;
  data.set([-boat.x,boat.y,boat.z,boat.heading,boat.pitch,boat.roll,boat.speed,elapsed,
    field.rung,nearest?nearest.dist:0,Math.atan2(Math.sin(a),Math.cos(a)),time]);
  for(let i=0;i<BUOY_COUNT;i++){
    const b=field.list[i];
    data.set([-b.x,wave(b.x,b.z),b.z,b.rung?1:0],12+i*4);
  }
  return data;
};
