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
const pixels=new Uint8Array(32+4*W*H),info=new Int32Array(pixels.buffer,0,8);
globalThis.frame=(dt,phase,u,v)=>{
  if(!paused&&phase){
    screenCanvas.events[['','pointerdown','pointermove','pointerup','pointercancel'][phase]]({
      button:0,pointerId:1,preventDefault(){},clientX:u*innerWidth,clientY:v*innerHeight
    });
  }
  nowMs+=dt*1000;render(nowMs);
  info.set([W,H,data.score,floor(y/40),paused?1:0,changed?1:0,restart?1:0,data.mute?0:soundEvent]);
  if(!paused){
    if(!started){
      const hint=$('#hint');
      for(let j=0;j<hint.height;j++)for(let i=0;i<hint.width;i++){
        const k=(j*hint.width+i)*4;
        if(hint.data[k+3])screenCanvas.data.set(hint.data.subarray(k,k+4),((H-70+j)*W+Math.floor((W-hint.width)/2)+i)*4);
      }
    }
    pixels.set(screenCanvas.data,32);
  }
  changed=false;soundEvent=0;
  return pixels;
};
