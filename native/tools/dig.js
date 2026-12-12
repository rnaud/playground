// Bind existing game actions to the native HUD and menus.
let options=[],soundEvent=0;
unlock=()=>{};
knock=broken=>{soundEvent=broken?2:1};
chime=()=>{soundEvent=3};
function label(node){
  if(typeof node==='string')return node;
  return [node.textContent,...node.children.map(label)].filter(Boolean).join(' · ');
}
globalThis.menuState=()=>{
  options=[].concat(...['#tabs','#extras','#grid','#actions'].map(id=>$(id).children));
  if(!$('#sound').hidden)options.push($('#sound'));
  options.push($('#resume'));
  return JSON.stringify({title:view,detail:$('#detail').textContent.replace('in this browser','on this device'),
    stats:$('#stats').textContent,actions:options.map(b=>({text:label(b)||b.ariaLabel,disabled:!!b.disabled||!b.onclick}))});
};
globalThis.command=id=>{
  if(id===-1)release();
  else if(id===-2)menu(false);
  else if(id===-3)burrow();
  else if(id===-4)menu(true);
  else if(id===-5)resume();
  else if(!options[id].disabled)options[id].onclick();
};
globalThis.saveData=()=>stored||'';
globalThis.roomPixels=()=>$('#room').data;
let pixels,info;
globalThis.viewport=(width,height)=>{
  if(pointer)release();
  innerWidth=width*2;innerHeight=height*2;
  resize();
  // resize can draw a paused frame that Unity never consumes. Reissue
  // those tile uploads on the first playable frame of the new viewport.
  used=0;tiles.clear();strip=null;
  pixels=batch;
  info=new Int32Array(pixels.buffer,0,8);
};
viewport(W,H);
globalThis.frame=(dt,phase,u,v)=>{
  if(!paused&&phase){
    screenCanvas.events[['','pointerdown','pointermove','pointerup','pointercancel'][phase]]({
      button:0,pointerId:1,preventDefault(){},clientX:u*innerWidth,clientY:v*innerHeight
    });
  }
  used=0;nowMs+=dt*1000;render(nowMs);
  info.set([W,H,data.score,floor(y/40),paused?1:0,changed?1:0,restart?1:0,data.mute?0:soundEvent]);
  if(!paused&&!started&&used){
    const hint=$('#hint');
    for(let j=0;j<hint.height;j++)for(let i=0;i<hint.width;i++){
      const k=(j*hint.width+i)*4,d=hint.data;
      if(d[k+3])emit(1,i+floor((W-hint.width)/2),H-70+j,1,1,d[k]+256*d[k+1]+65536*d[k+2]);
    }
  }
  changed=false;soundEvent=0;
  return submit();
};
