import { G, W } from './world.js?v=15';
import { S, IMG, ui } from './assets.js?v=15';
import { drawTextC } from './font.js?v=15';
import { IN } from './input.js?v=15';
import { sfx } from './audio.js?v=15';

const modes=['CAMPAIGN','ARCADE','BOSS RUSH','GALLERY'];
const names=['MONTMARTRE','LE METRO','LA SEINE','LES TOITS','LA GARE','LES VOUTES','TOUR EIFFEL'];
const pins=[[270,46],[202,86],[177,149],[285,107],[237,64],[125,129],[70,146]];
const crew=['lucien','josette','marcel','camille'];
const abilities=['ALL ROUNDER','ALL ROUNDER','HIGH JUMP','FAST RUN'];
export const fleet=['traction','moto','blind','tram','launch','wing'];
const rides=['TRACTION','SIDECAR','BLINDE','TRAMWAY','CANOT','AVION'];
const cards=()=>G.album.cards.toString(2).split('1').length-1;
const unlocked=()=>2+Number(cards()>=2)+Number(cards()>=4);
const heroes=[0,1], rush=[0,1,2,4,6];
let menu=0,index=0,map=false;
export function selectHero(p){
  const i=heroes[p.id];
  p.ch=crew[i%2]; p.alt=i>=2?crew[i]:null;
  return p;
}
export function nextMission(){return G.run===2?rush[rush.indexOf(G.mi)+1]:G.mi+1}
export function tourInput(){
  const h=IN[0].hit,move=Number(h.right)-Number(h.left);
  if(h.down||h.up){menu=(menu+(h.down?1:3))%4;map=false;sfx.bell()}
  if(menu===3){
    if(move)index=(index+move+17)%17;
    if(h.start||h.fire||h.jump||IN[1].hit.start)menu=0;
    return false;
  }
  if(!menu && move){
    map=true; G.selected=(G.selected+move+G.album.open+1)%(G.album.open+1);sfx.bell();
  }
  for(let i=0;i<2;i++)if(IN[i].hit.bomb && (i || !IN[1].hit.bomb)){
    heroes[i]=(heroes[i]+1)%unlocked();sfx.coin();
  }
  G.run=menu;
  return true;
}
export function setupRush(){
  G.cam.x=G.mission.end-W;
  G.props=G.props.filter(p=>p.x>=G.cam.x && p.n==='pier');
  G.spawns=G.spawns.filter(s=>s.at===G.cam.x);
  G.stage.crossings=[];
  G.stage.summit=G.mi===6;
  for(const p of G.players){
    p.x+=G.cam.x; p.weapon='heavy'; p.ammo=180; p.bombs=5;
  }
}
export function recordRun(){
  if(!G.run)return;
  const key=G.run===1?'arcade':'rush';
  G.album[key]=Math.max(G.album[key],G.players.reduce((n,p)=>n+p.score,0));
}
const gold='#ffda83',blue='#aae5ff';
function band(x,y,w,h){
  const c=G.ctx;c.fillStyle='rgba(19,18,29,0.9)';c.fillRect(x,y,w,h);
  c.fillStyle='#d89151';c.fillRect(x,y,w,1);c.fillRect(x,y+h-1,w,1);
}
function text(t,x,y,color=gold,size=1){drawTextC(G.ctx,t,x,y,color,size)}
function centered(sheet,id,x,y,scale){
  const f=S[sheet].f[id];ui(sheet,id,x-f.w*scale/2,y-f.h*scale/2,scale);
}
function gallery(t){
  G.ctx.drawImage(IMG.plan,0,0);band(52,14,376,235);
  text('COLLECTION',240,25,gold,2);
  const n=index;
  let caption='',detail='';
  if(n<4){
    caption=crew[n];detail=abilities[n];
    if(n<unlocked()){
      const frame=Math.floor(t/3)%16;
      if(n<2)centered('cast',crew[n]+'run'+frame,240,119,2);
      else centered('stride',crew[n%2]+'extra'+frame,240,119,2);
    }else detail='FIND '+(n===2?2:4)+' POSTCARDS TO UNLOCK';
  }else if(n<10){
    const i=n-4;caption=rides[i];
    if(G.album.vehicles&(1<<i)){
      if(!i)centered('traction_empty','base',240,121,1.5);
      else centered('pageant',fleet[i]+(Math.floor(t/30)%4),240,121,1.4);
    }else detail='DRIVE THIS VEHICLE TO COLLECT IT';
  }else{
    caption=names[n-10];
    if(G.album.cards&(1<<(n-10)))centered('encore','postcards'+(n-10),240,118,1.08);
    else detail='FIND THE BLUE DOOR';
  }
  text(caption,240,191,'#fff',2);text(detail,240,212,blue);
  text('LEFT    '+(n+1)+' / 17    RIGHT      FIRE TO RETURN',240,231);
}
export function drawTour(t){
  if(menu===3)return gallery(t);
  if(!menu && map){
    G.ctx.drawImage(IMG.plan,0,0);
    pins.forEach(([x,y],i)=>{
      const active=i===G.selected;
      band(x-9,y-8,19,18);text(i+1,x,y-3,active?gold:i<=G.album.open?'#fff':'#948578');
      if(active)ui('pageant','finale14',x-7,y-27+Math.round(Math.sin(t/9)*2));
    });
    band(312,24,158,144);
    centered('encore','postcards'+G.selected,391,77,.74);
    text(names[G.selected],391,134);
    text('RANK '+(G.album.best[G.selected]||'-')+'   '+(G.selected+1)+' / 7',391,150,blue);
  }
  band(0,177,480,93);
  modes.forEach((m,i)=>text(m,[76,196,301,410][i],187,i===menu?gold:'#928d97',i===menu?2:1));
  text(['LEFT / RIGHT   MAP     '+cards()+' OF 7 CARDS     '+(G.album.open+1)+' DISTRICTS OPEN',
    'ONE CREDIT   CHAIN KOS FOR X5    BEST '+G.album.arcade,
    'FIVE BOSSES   ONE CREDIT    BEST '+G.album.rush][menu],240,209,blue);
  text('C  '+crew[heroes[0]]+'     H  '+crew[heroes[1]]+'      UP / DOWN  MODE',240,224);
  text('ENTER  SOLO       2  CO-OP       P  PAUSE       M  MUTE',240,239,'#fff');
  text('ARROWS   Z FIRE   X JUMP   C THROW       P2 WASD   F G H',240,253,'#cdcbcb');
}
