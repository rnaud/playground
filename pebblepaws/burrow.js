'use strict';
const defaultJourney={
  rooms:[],claimed:[],gifts:[0,0,0,0,0,0,0],gems:[0,0,0],
  traits:[0,0,0,0,0,0],gear:[0,0,0],strikes:0,breaks:0,
  nextChoice:26,pending:[],weakTip:false
};
const gearNames=['Brass pick','Oil lamp','Grip gloves'];
const gearEffects=['Swing faster and reach farther','Spot glints farther away','Aim at a wider weak point'];
const sum=values=>values.reduce((a,b)=>a+b,0);
function makeOffer(){
  const r=seed(data.breaks*5381);
  const list=upgrades.map((_,i)=>i).filter(i=>ability(i)<3);
  while(data.pending.length<3&&list.length)data.pending.push(list.splice(floor(r(list.length)),1)[0]);
  if(!data.pending.length)data.nextChoice=Number.MAX_SAFE_INTEGER;
  else{offerAt=clock+.75;hud();save()}
}
function choices(){
  if(!data.pending.length)return;
  page('Choose a gift');
  $('#detail').textContent='Keep one for all your future digs.';
  for(const i of data.pending){
    row(i,upgrades[i][0]+'  '+['','II','III'][ability(i)],upgrades[i][1],()=>{
      data.traits[i]++;
      data.pending=[];data.nextChoice=data.breaks+max(120,235-8*sum(data.traits));
      offerAt=Infinity;
      hud();save();resume();chime(1);announce(upgrades[i][0].toUpperCase());
    });
  }
  $('#resume').textContent='Choose later';
  offerAt=Infinity;
}
function emblem(i){
  const c=buffer(20,20);
  badge(c,20,20,2,()=>{
    if(i===0||i===6){
      line(5,16,14,5,'#eda856',2);line(5,5,12,5,cream,2);
      line(12,5,16,10,cream,2);box(10,5,3,3,'#96d2de');
      if(i===0)star(4,10,2,'#e99aff');
    }
    if(i===1){gem(10,10,0);star(4,4,2,cream)}
    if(i===2){
      oval(9,11,8,6,'#ad6d60');oval(11,12,6,4,'#e19a6a');box(9,9,2,3,ink);
      box(15,10,3,3,'#ff9883');box(5,15,4,2,cream);
    }
    if(i===3){crystalSpire(6,16,10,3,1,-.2);crystalSpire(11,16,14,4,3,.23)}
    if(i===4||i===7)lantern(10,11);
    if(i===5)for(let j=0;j<6;j++){
      oval(j*3+2,10+round(3*sin(j)),2,3,j%2?'#ff976f':'#ffd886');
      box(16,6,1,2,ink);
    }
    if(i===8){
      box(4,8,12,8,'#c87948');for(let j=0;j<4;j++)box(4+j*3,4-j%2*2,2,8,'#ffcc73');
      box(14,10,4,4,'#f29c55');box(5,15,10,3,'#833b36');
    }
  });
  return c;
}
function row(i,label,sub,click,cost){
  const b=document.createElement('button'),text=document.createElement('span'),small=document.createElement('small');
  b.className='option';text.textContent=label;small.textContent=sub;text.append(small);
  b.append(emblem(i),text);
  if(cost!==undefined){
    const tag=document.createElement('strong');tag.textContent=cost?cost+' G':'Max';
    b.append(tag);b.disabled=!cost||data.score<cost;
  }
  b.onclick=click;$('#extras').append(b);
}
function button(label,fn,parent=$('#actions')){
  const b=document.createElement('button');b.textContent=label;b.onclick=fn;parent.append(b);return b;
}
let view='',roomIndex=0,homeFrame=0;
function page(title){
  release();paused=true;
  if(bus)bus.gain.value=0;
  view=title;
  $('#panel').hidden=false;$('header').inert=true;
  const width=title.length*6;
  badge($('#title'),width,8,min(3.5,(innerWidth*.85-38)/width),()=>letters(title.toUpperCase(),0,0,'#ffda97'));
  $('#title').ariaLabel=title;
  $('#grid').hidden=true;$('#sound').hidden=true;
  $('#room').hidden=true;$('#grid').replaceChildren();
  $('#tabs').replaceChildren();$('#actions').replaceChildren();$('#extras').replaceChildren();
  $('#detail').textContent='';$('#stats').textContent='';
  $('#resume').textContent='Back to mine';
  $('article').scrollTop=0;
  $('#resume').focus({preventScroll:true});
}
function workshop(){
  page('Workshop');
  $('#stats').textContent=data.score+' gold in your pouch';
  for(let i=0;i<3;i++){
    const level=data.gear[i],cost=level===3?0:[15,45,95][level];
    row(6+i,gearNames[i]+'  '+level+'/3',gearEffects[i],()=>{
      if(!cost||data.score<cost||data.gear[i]!==level)return;
      data.score-=cost;data.gear[i]++;save();hud();workshop();
    },cost);
  }
  button('Burrow',()=>burrow());
  button('My gifts',gifts);
}
function gifts(){
  page('My gifts');
  if(!sum(data.traits))$('#detail').textContent='Break rock to discover your first gift.';
  for(let i=0;i<6;i++)if(ability(i)){
    const b=document.createElement('div');
    b.className='owned';b.append(emblem(i),upgrades[i][0]+' '+['','I','II','III'][ability(i)]);
    $('#extras').append(b);
  }
  goal();
  button('Workshop',workshop);
}
function goal(){
  if(data.pending.length)button('Choose a gift',choices);
  else $('#stats').textContent=data.nextChoice>1e6?'All gifts mastered':(data.nextChoice-data.breaks)+' rocks to the next gift';
}
function menu(album){
  page(album?'Keepsakes':'Pebblepaws');
  $('#stats').textContent='Best depth '+data.deepest+' m  ·  '+data.score+' gold  ·  '+min(9,data.finds)+'/9 keepsakes';
  $('#grid').hidden=!album;$('#sound').hidden=album;
  $('#detail').textContent=album?(data.finds>=9?'All nine keepsakes found!':'Dig up buried chests to fill your shelves.'):'Hold to dig. Drag up to climb. Lift to glide. Falls are safe.\nAim at stars. Lift to bank your bonus or keep going. Five stars bank 30 gold. A miss costs only the unbanked bonus.';
  if(album)for(let i=0;i<9;i++){
    const b=document.createElement('button'),c=buffer(15,15),found=data.finds>i;
    badge(c,15,15,2.75,()=>found?relic(i,7,7):letters('?',5,4,'#886171'));
    b.ariaLabel=found?names[i]:'Undiscovered keepsake';
    b.append(c);$('#grid').append(b);
    b.onclick=()=>{
      $('#grid .current')?.classList.remove('current');b.classList.add('current');
      $('#detail').textContent=found?names[i]:'Find another sparkling chest to unlock a keepsake.';
    };
  }
  button('Burrow',()=>burrow());
  if(!album){
    button('My gifts',gifts);button('Workshop',workshop);
    if(x||y)button('To camp',toCamp);
    button('Reset game',confirmReset).className='reset';
  }
  if(data.pending.length)button('Choose a gift',choices);
}
function confirmReset(){
  page('Start over');
  $('#detail').textContent='Erase your Pebblepaws save in this browser? You will lose your tunnels, gold, upgrades, rescues and keepsakes. This cannot be undone.';
  $('#stats').textContent='Other Playground games are unaffected.';
  button('Cancel',()=>menu(false));
  button('Erase save',()=>{
    // A new run identifier also retires stale autosaves in other tabs.
    try{
      localStorage.setItem(slot,JSON.stringify({run:Date.now(),mute:data.mute}));
    }catch{
      $('#detail').textContent='Could not reset storage. Your game is still here.';
      return;
    }
    reloadMine();
  }).className='erase';
}
function toCamp(){
  x=y=camX=camY=destX=destY=travel=hit=beat=shake=lastDepth=0;
  ground=stance=boost=0;particles=[];notice=fracture=drop=mole=drift=null;
  chains.length=0;rings.length=0;hud();save();resume();
}
function resume(){
  $('#panel').hidden=true;paused=false;view='';last=performance.now();accum=0;
  $('header').inert=false;
  if(bus)bus.gain.value=data.mute?0:.48;
}
function burrow(index=0){
  page('The burrow');
  const pets=data.gifts[0]+data.gifts[1]+data.gifts[6];
  const rooms=[
    ['Hearth',true,''],
    ['Garden',pets,'Rescue a creature in a hollow to open the garden.'],
    ['Museum',data.gifts[2],'Find the fossil in a bone vault to open the museum.'],
    ['Vault',data.finds>=3||data.gifts[3]||data.gifts[5],'Find three keepsakes, a giant geode or a sun seal to open the vault.']
  ];
  roomIndex=index;
  const count=(n,word)=>n+' '+word+(n===1?'':'s');
  const descriptions=[
    'Your crystals light the hearth. Tap a room to see what opens it.',
    pets+' little '+(pets===1?'friend lives':'friends live')+' in the garden.',
    count(data.gifts[2],'fossil')+' from the bone vaults.',
    count(min(9,data.finds),'keepsake')+', '+count(data.gifts[3],'geode')+' and '+count(data.gifts[5],'sun seal')+'.'
  ];
  rooms.forEach(([name,open,hint],i)=>{
    const b=button(name,()=>{if(open)burrow(i);else $('#detail').textContent=hint},$('#tabs'));
    b.className=i===index?'selected':open?'':'locked';
    b.setAttribute('aria-label',name+(open?'':' locked'));
  });
  $('#room').hidden=false;
  drawHome(reduce?0:performance.now()/1000);
  $('#detail').textContent=descriptions[index];
  $('#stats').textContent=data.score+' gold  ·  '+count(sum(data.gems),'crystal')+'  ·  '+count(data.rooms.length,'cavern');
  button('Workshop',workshop);
  button('Keepsakes',()=>menu(true));
  if(data.pending.length)button('Choose a gift',choices);
}
function drawHome(t){
  paint($('#room'),()=>{
    const r=seed(425),w=196;
    box(0,0,w,108,'#100e1c');
    oval(98,61,101,57,'#472634');oval(98,61,96,53,'#221728');
    for(let i=0;i<16;i++){
      const dx=round(92*Math.sqrt(1-((i*5+16-57)/51)**2));
      box(98-dx,16+i*5,dx*2,4,roomIndex===1?'#29433d':roomIndex===2?'#443340':'#562c34');
      for(let j=0;j<6;j++)box(97-dx+r(2*dx-10),17+i*5,4+r(8),1,'#21152470');
    }
    for(let i=0;i<4;i++){
      box(7+i*3,91+i*4,182-i*6,3,'#844537');
      box(7+i*3,91+i*4,182-i*6,1,'#d7834a');
    }
    for(const a of [17,172]){
      box(a,29,7,63,'#241521');box(a+1,30,4,60,'#a15637');box(a+1,30,1,60,'#dc8854');
      for(let j=0;j<4;j++)box(a-1,44+13*j,9,2,'#382232');
    }
    line(18,37,75,9,'#281723',6);line(118,9,173,37,'#281723',6);
    line(18,37,75,9,'#bd6b42',2);line(118,9,173,37,'#bd6b42',2);
    for(let i=0;i<13;i++){
      const a=round(20+r(154));
      vine(a,11+round(abs(a-98)*.34),floor(r(13)+4),r);
    }
    for(const a of [32,163]){
      box(a,32,1,16,'#301b22');lantern(a,50);light(a,50,31,'#ff952c61');
    }
    oval(95,93,43,6,'#312038');oval(95,92,40,5,'#b95045');oval(95,92,34,3,'#f4985c');
    oval(95,92,28,2,'#af4551');
    if(roomIndex===0){
      // Hearth, shelves, handwoven blanket and minerals from the mine.
      box(78,23,36,65,'#291b28');
      for(let i=0;i<10;i++)for(let j=0;j<3;j++){
        box(78+j*12+i%2,24+i*6,11,5,['#714048','#673846','#8e4a40'][floor(r(3))]);
      }
      box(73,55,46,5,'#482135');box(73,55,46,2,'#e7904b');
      oval(96,74,13,11,'#261524');box(83,74,27,15,'#201521');
      for(let i=0;i<9;i++){
        const a=87+i*2,h=5+round(4*sin(i*95+t*6))+min(i,8-i)*2;
        box(a,87-h,3,h,'#ef4e27');box(a,90-h,2,h-3,'#ffba3e');
      }
      light(96,79,38+sin(t*8)*2,'#ffa3278f');
      for(let j=0;j<2;j++){
        box(125,49+19*j,33,3,'#b9613f');
        for(let i=0;i<3;i++)if(data.finds>i+3*j)relic(i+3*j,130+i*11,44+19*j);
      }
      box(25,78,45,11,'#b56339');box(27,74,39,9,'#368880');box(26,73,14,7,cream);
      for(let i=0;i<5;i++)box(42+i*5,75,2,7,'#62c3a1');
      for(let i=0;i<min(3,sum(data.gems));i++){
        const k=data.gems.map((n,i)=>n?i+1:0).filter(Boolean);
        gem(83+i*13,48,k[i%k.length]);
        light(83+i*13,47,10,crystals[k[i%k.length]][0]+'77');
      }
      if(data.gifts[4])gear(96,32,8,t*.3);
    }
    if(roomIndex===1){
      for(let i=0;i<24;i++)caps(18+r(154),86,round(5+r(16)),i%3);
      const breeds=[0,1,6].filter(k=>data.gifts[k]);
      for(let i=0;i<min(8,data.gifts[0]+data.gifts[1]+data.gifts[6]);i++)
        moth(92+52*sin(i*23+t*.5),51+16*cos(i*6.8+t),t+i,breeds[i%breeds.length]===6?2:breeds[i%breeds.length]);
    }
    if(roomIndex===2){
      bones(94,49,1);
      for(let i=0;i<min(5,data.gifts[2]);i++){
        box(32+i*22,79,15,10,'#c98752');relic(2,39+i*22,73);
      }
    }
    if(roomIndex===3){
      for(let i=0;i<3;i++){
        box(65,43+18*i,66,4,'#d47539');
        for(let j=0;j<3;j++)if(data.finds>i*3+j)relic(i*3+j,76+22*j,37+18*i);
      }
      crystalSpire(44,89,26+min(data.gifts[3],5)*4,8,3,.14);
      if(data.gifts[5])star(97,20,6,'#ffdc83');
    }
    cat(139,91,t,-1,false,null,0);
    if(ability(2)){oval(60,89,7,5,'#96504e');box(62,87,2,2,ink);box(66,89,3,2,'#f68988')}
  });
}
