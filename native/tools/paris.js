packet=batch;events=new Float32Array(packet.buffer,0,256);
let acc=0,pending=0,ready=false;
G.mission=MISSIONS[0];
globalThis.frame=(dt,x=0,y=0,a=0,b=0,throwing=0)=>{
  if(!ready){prepare();ready=true}
  events[0]=events[4]=0;
  now+=dt*1000;
  pad.axes[0]=x;pad.axes[1]=-y;
  // A tap that fits between physics ticks must survive until the next tick.
  const mask=(a?1:0)|(b?2:0)|(throwing?8:0);
  pending|=mask;acc+=Math.min(.1,dt)*60;
  while(acc>=1){
    for(const i of [0,1,3])pad.buttons[i].pressed=!!((mask|pending)&(1<<i));
    pending=0;update();acc--;
  }
  render();sync();
  illuminate(mode==='title'?'unlit':G.mission.light||'day');
  events[1]=+dirty;dirty=false;
  return submit();
};
globalThis.gameState=()=>{
  const p=G.players[0];
  return JSON.stringify({mode,mission:G.mi,state:G.state,hero:p?.ch,x:p?.x,y:p?.y,score:p?.score,
    bullets:G.bullets.length,bombs:p?.bombs,lives:p?.lives,frame:G.frame});
};
