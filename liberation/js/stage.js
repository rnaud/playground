// Moving scenery and optional high paths. All timing belongs to the simulation.
import { G, W, GROUND, moveLedge, popup, nearestPlayer } from './world.js?v=17';
import { bistroStep, bistroDraw } from './bistro.js?v=17';
import { setupEvents, tickEvents, drawEvents } from './events.js?v=17';
import { spawn } from './missions.js?v=17';
import { populate, streetStep, drawLife } from './streetlife.js?v=17';
import { civilian } from './motion.js?v=17';
import { spr, IMG } from './assets.js?v=17';
import { makeProp, breakProp } from './props.js?v=17';
import { sfx } from './audio.js?v=17';
import { shadow, debris, sparks, smoke, wreckage } from './fx.js?v=17';

export function prepareStage() {
  G.stage = { hulks:[], crossings: [80, 1010, 1990], trains: [], rescued: false, crowd: [] };
  populate(G.stage);setupEvents(G.stage);
  G.stage.total = G.spawns.filter(s => s.type === 'hostage').length;
}
function shift(p, dx) { p.x += dx; p.x0 += dx; p.x1 += dx; }
export function openRoute(x) {
  if (G.stage.rescued) return;
  const start = G.props.find(p => p.x === x && p.tops);
  if (!start) return;
  G.stage.rescued = true;
  const bridge = makeProp(['awning','walk','pier','awning','walk','pier','awning'][G.mi], x);
  // Join the artwork edge to edge. Span the collision inset so a running
  // player can cross the seam without dropping through it.
  shift(bridge, (start.w + bridge.w) / 2);
  bridge.x0 = start.x1 - 1;
  G.props.push(bridge);
  popup(x + 72, bridge.top - 15, ({awning:'AU CAFE !', walk:'PASSERELLE !', pier:'SUR LE QUAI !'})[bridge.n], '#ffdf85');
  sparks(x + 80, bridge.top, 8, '#f5c166');
  sfx.bell();
}

function metro(stage) {
  if (stage.crossings.length && G.cam.x >= stage.crossings[0]) {
    stage.crossings.shift(); stage.trains.push({ age: 0, x: G.cam.x - 130, y:112, dx:4.5 });
    if(G.mi===1)stage.trains.push({age:0,x:G.cam.x+555,y:173,dx:-1.65,near:true});
  }
  for (const train of stage.trains) {
    train.age++;
    if (train.age === 1 || train.age === 28) sfx.bell();
    if (train.age === 45) sfx.rumble();
    if (train.age < 45) continue;
    train.x += train.dx;
    // One continuous roof across the three cars. Moving off either end restores normal gravity.
    if (!train.roof) {
      train.roof = { n: 'roof', d: {}, x: train.x, x0: train.x - (train.near?98:546), x1: train.x + (train.near?546:98), tops: [train.y], transient:true };
      G.props.push(train.roof);
      if(G.mi===1){
        spawn({type:'soldier',x:train.x+(train.near?65:-76)});
        train.guard=G.ents.at(-1);
        Object.assign(train.guard,{y:train.y,trainGuard:true,perch:true,st:'idle',cd:68});
      }
    } else {
      moveLedge(train.roof,train.dx,train.y);
    }
    if(train.x >= G.cam.x+1060 || train.x<G.cam.x-600){
      G.props=G.props.filter(q=>q!==train.roof);train.done=true;
      if(train.guard && !train.guard.dying)train.guard.dead=true;
    }
    if (train.age % 12 === 0 && train.age < 260) sfx.step(1, false);
  }
  stage.trains = stage.trains.filter(tr => !tr.done);
}

// A shelf is a separate, optional path. Losing it always leaves the street reachable.
export function breakPier() {
  const p = G.props.filter(p => (p.n==='pier'||p.key==='lift') && p.x > G.lockX).sort((a,b) => b.x - a.x)[0];
  if (!p) return;
  if(p.key==='lift'){
    sparks(p.x,p.top,15,'#ffcf8d');
    debris(p.x,p.top,18,['#332e35','#a78064']);
  }else{wreckage(p.x,p.foot,false);debris(p.x,p.top,18,['#b48048','#653e2d'])}
  G.props = G.props.filter(q => q !== p);
  G.quake = 9; sfx.crunch();
}
// Preserve left/right order even when the heroes finish on top of one
// another. Walk them into the open space beside the wreck before saluting.
export function lineUp(){
  const cast=G.players.filter(p=>p.active&&!p.out&&!p.dead).sort((a,b)=>a.x-b.x);
  for(const [i,p] of cast.entries()){
    if(p.veh){
      Object.assign(p.veh,{rider:null,stopped:true,speed:0,vy:0});
      p.veh=null;p.ground=false;p.vy=-4;
    }
    p.finishX=G.cam.x+132+(i-(cast.length-1)/2)*48;
    p.crouch=p.up=p.moving=false;
    p.brake=p.turn=p.land=p.shootT=p.autoT=p.throwT=p.meleeT=p.downShot=p.dodge=p.vault=0;
  }
}
export function tickStage(winTime) {
  const stage = G.stage;
  streetStep(stage);bistroStep(stage);tickEvents(stage);
  if (G.mi === 1 || G.mi === 4) metro(stage);
  if (G.state === 'play' && !G.boss && G.missionT % 270 === 85) sfx.street(G.mission.sound ?? G.mi);
  if (G.mi === 2 && !G.boss && G.state !== 'win' && G.frame % 14 === 0) {
    const boat = boatX();
    if (boat > -80 && boat < 550) smoke(G.cam.x + boat + 10, 143, .26, true);
  }
  for (const p of G.props) {
    if (p.n !== 'cart' || !p.rolling) continue;
    shift(p, 2.6);
    if (G.frame % 6 === 0) debris(p.x - 25, GROUND, 2, ['#8c6e55']);
    const obstacle = G.props.find(q => q !== p && !q.back && q.x > p.x && q.x0 < p.x + 34);
    if (obstacle || ++p.rolling > 155) {
      if (obstacle?.n === 'drum') {obstacle.by=p.by;breakProp(obstacle)}
      breakProp(p); sfx.crunch();
    }
  }
  for (const v of G.ents) if (v.k === 'traction' && !v.rider && !v.hinted) {
    const p = nearestPlayer(v.x);
    if (p && Math.abs(v.x - p.x) < 145) {
      v.hinted = true;
      if(!v.started)v.boardHint=popup(v.x, v.y - 80, 'JUMP IN!', '#ffdd72');
    }
  }
  if (G.state !== 'win') return;
  const n=Math.min(8,Math.ceil(G.stats.rescued/2));
  if (stage.crowd.length < n && winTime > 20 && winTime % 14 === 0) {
    const i = stage.crowd.length;
    // Fill from the middle out. Leave a space around each player.
    stage.places ??= [214,266,176,304,138,342,100,380,62,418,24,456].filter(x=>
      G.players.every(p=>p.out || Math.abs(x+G.cam.x-(p.finishX??p.x))>(p.veh?65:32)));
    const target=stage.places[i];
    if(target!=null)stage.crowd.push({ stride: i * 3, x: target>W/2 ? W + 22 : -22, target });
  }
  for (const h of stage.crowd) {
    const dx = Math.sign(h.target - h.x) * Math.min(2, Math.abs(h.target - h.x));
    h.x += dx; h.stride += Math.abs(dx);
  }
  if (winTime < 235 && winTime % 5 === 0) debris(G.cam.x + (winTime * 73 % W), 50, 6, ['#4d8ee8','#fff0ce','#e04236']);
}
const boatX = () => 620 - (G.missionT * .33 + G.cam.x * .22) % 770;
export function drawStage() {
  const c = G.ctx, stage = G.stage;
  if(G.mi===2) spr('street','barge',G.cam.x+boatX(),180+Math.round(Math.sin(G.frame/20)),false,{sc:.76});
  drawLife(stage);bistroDraw(stage);
  for (const tr of stage.trains) {
    if (tr.age < 45) {
      if (tr.age % 14 < 7) { c.mode = 'emit'; c.fillStyle = '#ffb54d'; c.fillRect(2, 142, 4, 12); c.mode = 'skip'; }
    } else for (let i = 0; i < 3; i++) {
      const x = tr.x + (tr.near?224:-224)*i;
      if (Math.abs(x-G.cam.x-W/2)<365){
        spr('street','metro',x,tr.y+89,!!tr.near);
        // Cover the gap between consecutive roofs with an actual tread.
        if(i) spr('decks','lift',x+(tr.near?-112:112),tr.y,false,{sc:.26});
      }
    }
  }
  // The near station edge occludes both passing trains. People and
  // freight are always rendered after this strip, even during a crossing.
  if(G.mi===1){
    const w=IMG.station.width;
    for(let x=-Math.round(G.cam.x%w);x<W;x+=w)c.drawImage(IMG.station,x,208-G.cam.y);
  }
  drawEvents(stage);
}

export function drawCrowd() {
  for (const h of G.stage.crowd) {
    const arrived = h.x === h.target;
    const x=G.cam.x+h.x;
    shadow(x,GROUND,13,GROUND);
    civilian(x,GROUND,h.target>W/2,arrived?null:h.stride);
    if(arrived){
      const left=h.target>W/2;
      spr('items',3,x+(left?-14:14),GROUND-37,left,{sc:.85});
    }
  }
}
