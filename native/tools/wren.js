let elapsed=0,pressed=0;
globalThis.command=i=>pressed|=1<<i;
globalThis.message=()=>[game.mode,game.roomId,game.player?.body?.x,Object.keys(ROOMS).length,packet[0],textures.size,updates.length,Array.from(packet.slice(0,26))].join(' ');
globalThis.frame=(dt,x,y,flags)=>{
  elapsed+=Math.min(.067,dt);pressed|=flags;
  const stepped=elapsed>=1/60;
  while(elapsed>=1/60){
    const keys=input.keys;
    const held=[x<-.36,x>.36,y>.36,y<-.36,pressed&1,pressed&2,pressed&4,pressed&8,pressed&16,pressed&1,pressed&32];
    ['left','right','up','down','jump','attack','dash','special','pause','confirm','map'].forEach((action,i)=>{
      if(!held[i])input.supKey.delete(action);
      if(held[i]&&!keys[action]&&!input.supKey.has(action))input.pressTime[action]=input.time+1/60;
      keys[action]=!!held[i]&&!input.supKey.has(action);
    });
    update(1/60);elapsed-=1/60;pressed=flags;
  }
  if(stepped)pressed=0;render(elapsed*60);
  return packet;
};
