const W=960,H=540,C={},EDDIE={},LOU={},FELD={},AUGIE={},keys=new Set(),hit=new Set();
/*RULES*/
const frameData=new Float32Array(128);
let tempo=120,restart=false,headline='',line='',count=0,cue=0;
const location={reload:()=>restart=true};
function audioInit(){}
function music(){}
const sfx={blip(){},hit(){cue=2},coin(){cue=3},miss(){cue=1},heal(){cue=3},fanfare(){cue=3},door(){cue=1},lick(){cue=4}};
globalThis.command=i=>hit.add(['Enter','ArrowUp','ArrowDown'][i]);
globalThis.message=()=>JSON.stringify({headline,line,mode});
const names=['Title','Horn',...Object.keys(FOES).map(k=>k+'Stage'),'mo'];
for(const [id,s] of Object.entries(SCENES)){
  names.push(id+'draw',id+'mid',id+'fg',...s.npcs.map(n=>n.id));
}
globalThis.names=()=>names.join(',');
function sprite(name,x,y,w,h,cell=-1,dir=1){
  const k=10+count++*7;
  frameData.set([names.indexOf(name),x,y,w,h,cell,dir],k);
}
function person(id,x,y,dir,t,pose,moving,bpm,scale=1){
  const cell=poses.indexOf(moving?'walk':pose)*8+Math.floor(t*12*bpm/120)%8;
  sprite(id,x-128*scale,y-272*scale,256*scale,288*scale,cell,dir);
}
function choices(list,i){return list.map((v,j)=>j===i?'[ '+v+' ]':v).join('    ')}
globalThis.frame=(dt,axis)=>{
  keys.clear();
  if(axis)keys.add(axis>0?'ArrowRight':'ArrowLeft');
  update(Math.min(.05,dt));count=0;
  headline=line='';
  const sc=SCENES[scene],b=battle,s=dlgStep(),near=nearest();
  let select=false;
  if(mode==='title')sprite('Title',0,0,W,H);
  else if(b){
    sprite(b.id+'Stage',0,0,W,H);
    for(let j=0;j<2;j++){
      const active=b.phase==='msg'&&b.cur&&b.cur.who===(j?b.f.name:'Mo');
      person(j?b.id:'mo',290+380*j+(b.shake[j]>0?Math.sin(time*80)*8:0),440,j?-1:1,time,active?(b.f.set==='cutting'?'play':'talk'):'idle',false,tempo,1.26);
    }
    headline='Mo   '+P.nerve+'/'+P.max+'     ·     '+b.f.name+'   '+b.fn+'/'+b.f.nerve;
    select=b.phase==='items'||b.phase==='menu';
    if(select)line=choices(b.phase==='items'?itemList().map(it=>it[1]):MOVES[b.f.set].map(it=>it[0]),b.sel);
    else line=!b.cur||b.phase==='intro'?b.f.title:(b.cur.who?b.cur.who+'   ':'')+b.cur.t.slice(0,b.shown);
  }else{
    sprite(scene+'draw',-camX,0,sc.w,H);
    /*ACTORS*/
    for(let i=1;i<count;i++)frameData[11+i*7]-=camX;
    if(sc.mid)sprite(scene+'mid',-camX,0,sc.w,H);
    const pose=mode==='end'?'play':s&&s.who==='Mo'?'talk':'idle';
    person('mo',player.x-camX,FLOOR,player.dir,time,pose,player.moving,tempo);
    if(F.trumpet&&pose!=='play')sprite('Horn',player.x-camX-128,FLOOR-272,256,288,-1,player.dir);
    sprite(scene+'fg',-camX,0,sc.w,H);
    headline=money(P.cents)+'   ·   Lv '+P.lv+'   ·   '+(toast.t>0?toast.s:banner.t>0?banner.s:objective());
    if(s){
      headline=s.who||sc.title;line=(s.text||s.ask).slice(0,dlg.shown);
      select=s.opts&&dlg.shown>=s.ask.length;
      if(select)line+='\n'+choices(s.opts.map(o=>o[0]),dlg.sel);
    }else if(mode==='end'){
      headline='The End';line=endT>9?'Play again':'Mo played the late set till four in the morning.';
    }else if(near)line=near.n?near.n.name:near.d.label;
    if(card){headline=card.title;line=card.sub;}
  }
  frameData.set([count,+(mode==='walk'),+!!select,+restart,cue,tempo,+!!trans,mode==='title'?1:0]);
  cue=0;return frameData;
};
