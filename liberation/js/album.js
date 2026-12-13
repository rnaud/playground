// One save slot shared with the native adapter. Accept the old plain high score.
import { G, GROUND, W, addScore, popup } from './world.js?v=17';
import { IN } from './input.js?v=17';
import { spr, ui, IMG } from './assets.js?v=17';
import { drawTextC } from './font.js?v=17';
import { shadow } from './fx.js?v=17';
import { updatePlayer, drawPlayer } from './player.js?v=17';
import { makeProp, drawProps } from './props.js?v=17';
import { sfx, setRoom } from './audio.js?v=17';

const grades = ['C','B','A','S'];
export function finishMission(count) {
  const s = G.stage;
  if (s.grade) return;
  if(G.run===2){ s.grade='RUSH'; saveAlbum(); return; }
  const rescued = G.stats.rescued - G.mstart.rescued;
  const perfect = rescued === s.total;
  const grade = perfect && s.card && !s.continues ? 3 :
    perfect || (s.card && rescued >= s.total / 2) ? 2 : rescued >= s.total / 2 ? 1 : 0;
  s.grade = grades[grade];
  s.perfect=perfect;
  s.ending=perfect && s.card?'TOUT PARIS EN FETE':perfect?'TOUS EN LIBERTE':s.card?'MESSAGE TRANSMIS':'RENDEZ-VOUS A PARIS';
  G.album.best[G.mi] = grades[Math.max(grade, grades.indexOf(G.album.best[G.mi]))];
  G.album.open = Math.max(G.album.open, Math.min(count-1, G.mi+1));
  saveAlbum();
}
export function saveAlbum() {
  G.hiscore = Math.max(G.hiscore,...G.players.map(p=>p.score));
  try { localStorage.setItem('liberation.hi', JSON.stringify({...G.album, score:G.hiscore})); } catch {}
}
export function doorX() { return [1440,936,1150,735,990,745,865][G.mi]; }
const atDoor=p=>p.active && !p.out && !p.dead && !p.veh && p.ground &&
  Math.abs(p.x-doorX())<29 && Math.abs(p.y-GROUND)<4;
export function updateDoor() {
  if (G.state !== 'play' || G.stage.visited || G.boss) return;
  const s = G.stage;
  const near = G.players.find(p => atDoor(p) && IN[p.id].k.up && !IN[p.id].k.fire);
  s.hold = near ? (s.hold || 0) + 1 : 0;
  if (s.hold < 10) return;
  // Freeze the exact street encounter. The room uses its own actors and collision list.
  const saved = {};
  for (const k of ['players','props','ents','parts','bullets','popups','cam','banner','quake','flash','pendingBlasts'])
    saved[k] = G[k];
  s.room = {saved,t:0};setRoom(true);
  G.players = saved.players.filter(p=>p.active && !p.out && !p.dead).map(p=>({
    ...p,veh:null,x:52+p.id*33,y:GROUND,vx:0,vy:0,ground:true,face:1,inv:0,moving:false,
    up:false,crouch:false,brake:0,turn:0,land:0,jumpBuffer:0,shootT:0,meleeT:0,throwT:0
  }));
  const ledge = makeProp(['pier','walk','awning'][G.mi%3],220);
  Object.assign(G,{cam:{x:0,y:0},props:[ledge],ents:[],parts:[],popups:[],bullets:[],pendingBlasts:[],
    banner:null,quake:0,flash:0});
  sfx.bell();
}
export function roomStep() {
  const s=G.stage, r=s.room;
  r.t++;
  for(const p of G.players){
    const input=IN[p.id];
    IN[p.id]={k:{left:input.k.left,right:input.k.right,jump:input.k.jump,down:input.k.down},hit:{jump:input.hit.jump,exit:input.hit.exit}};
    updatePlayer(p); IN[p.id]=input;
    if(!s.card && Math.abs(p.x-220)<27 && p.y<=G.props[0].top+5){
      s.card=true; r.winner=p.id; r.found=r.t; sfx.pickup();
      G.album.cards |= 1 << G.mi;
      saveAlbum();
    }
  }
  // Leaving empty-handed keeps the door available for another attempt.
  if(!G.players.some(p=>p.x>423 || (p.x<38 && r.t>10)))return;
  Object.assign(G,r.saved);setRoom(!!G.mission.dark);
  s.room=null; s.visited=!!s.card; s.hold=0;
  for (const p of G.players) if (!p.dead && !p.out) p.inv = Math.max(p.inv, 36);
  if(s.card){
    const p=G.players.find(p=>p.id===r.winner);
    addScore(p,2000,p.x,p.y-70);
    for(const h of G.players)if(!h.out) h.bombs+=2;
    popup(p.x,p.y-90,'CARTE + 2 MOLO','#fff5b8');
  }
  saveAlbum();
  sfx.bell();
}
export function drawRoom() {
  const s=G.stage,c=G.ctx,r=s.room;
  c.drawImage(IMG['room'+G.mi],0,0);
  entrance(441,GROUND,7,2);
  spr('pageant',['people12','crossing5','finale11','district3','district15','finale13','finale15'][G.mi],120,GROUND);
  spr('decks','board',344,GROUND,false,{sc:.78});
  c.drawImage(IMG.notes,80*(s.card?7:G.mi),0,80,36,304,147,80,36);
  drawProps(false);
  if(!s.card)spr('encore','postcards'+G.mi,220,G.props[0].top-16+Math.round(3*Math.sin(r.t/12)),false,{sc:.23});
  for(const p of G.players){shadow(p.x,p.y,14,p.ground?p.y:GROUND);drawPlayer(p)}
}
export function roomLabels(c) {
  const s=G.stage;
  drawTextC(c,s.card?'CARTE '+(G.mi+1)+'  +2000':['LA CUISINE','LE SIGNAL','LA CABINE','LE GRENIER','LE DEPOT','LA CRYPTE','RADIO PARIS'][G.mi],W/2,16,'#ffdd88',2);
  drawTextC(c,s.card?'BONUS  +2 MOLO':'JUMP FOR THE POSTCARD',W/2,40,'#ffffff');
  if (s.card) {
    const t = Math.min(1,(s.room.t-s.room.found)/12);
    const scale=.23+.42*t;
    ui('encore','postcards'+G.mi,80-99*scale,61-62*scale,scale);
  }
  drawTextC(c,'EXIT',441,119,'#ffdd88');
}
function entrance(x,floor,index,state){
  shadow(x,floor,32,floor);
  spr('decks','entry'+index,x,floor);
  spr('city','doors'+state,x,floor-4,false,{sc:.9});
}
export function drawDoor() {
  const x=doorX(),s=G.stage;
  if(x<G.cam.x-40 || x>G.cam.x+W+40)return;
  const close=G.players.some(atDoor);
  entrance(x,GROUND-4,G.mi,s.visited?2:close?1:0);
}
export function doorLabel(c) {
  if(!G.stage.visited && G.state==='play' && !G.boss && G.players.some(atDoor))
    drawTextC(c,'HOLD UP',Math.round(doorX()-G.cam.x),114,'#ffe398');
}
