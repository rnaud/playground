// Moving scenery and optional high paths. All timing belongs to the simulation.
import { G, W, GROUND, popup, nearestPlayer } from './world.js?v=14';
import { bistroStep, bistroDraw } from './bistro.js?v=14';
import { setupEvents, tickEvents, drawEvents } from './events.js?v=14';
import { spawn } from './missions.js?v=14';
import { populate, streetStep, drawLife } from './streetlife.js?v=14';
import { body } from './motion.js?v=14';
import { spr } from './assets.js?v=14';
import { makeProp, breakProp } from './props.js?v=14';
import { sfx } from './audio.js?v=14';
import { debris, sparks, smoke, wreckage } from './fx.js?v=14';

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
      train.roof = { n: 'roof', d: {}, x: train.x, x0: train.x - (train.near?100:550), x1: train.x + (train.near?550:103), tops: [train.y] };
      G.props.push(train.roof);
      if(G.mi===1){
        spawn({type:'soldier',x:train.x+(train.near?65:-76)});
        train.guard=G.ents.at(-1);
        Object.assign(train.guard,{y:train.y,perch:true,st:'idle',cd:68});
      }
    } else {
      for (const p of G.players) if (p.ground && !p.dead && !p.veh && p.y === train.y && p.x >= train.roof.x0 && p.x <= train.roof.x1)
        p.x += train.dx;
      if(train.guard && !train.guard.dying)train.guard.x+=train.dx;
      shift(train.roof, train.dx);
    }
    if(train.x >= G.cam.x+1060 || train.x<G.cam.x-600){
      G.props=G.props.filter(q=>q!==train.roof);train.done=true;
      if(train.guard)train.guard.dead=true;
    }
    if (train.age % 12 === 0 && train.age < 260) sfx.step(1, false);
  }
  stage.trains = stage.trains.filter(tr => !tr.done);
}

// A shelf is a separate, optional path. Losing it always leaves the street reachable.
export function breakPier() {
  const p = G.props.filter(p => p.n === 'pier' && p.x > G.lockX).sort((a,b) => b.x - a.x)[0];
  if (!p) return;
  wreckage(p.x, p.foot, false); debris(p.x, p.top, 18, ['#b48048','#653e2d']);
  G.props = G.props.filter(q => q !== p);
  G.quake = 9; sfx.crunch();
}
export function tickStage(winTime) {
  const stage = G.stage;
  streetStep(stage);bistroStep(stage);tickEvents(stage);
  if (G.mi === 1 || G.mi === 4) metro(stage);
  if (G.state === 'play' && !G.boss && G.missionT % 270 === 85) sfx.street(G.mission.sound ?? G.mi);
  if (G.mi === 2 && !G.boss && G.state !== 'win' && G.frame % 14 === 0) {
    const boat = boatX();
    if (boat > -80 && boat < 550) smoke(G.cam.x + boat + 14, 131, .26, true);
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
      v.hinted = true; if(!v.started)popup(v.x, v.y - 80, 'JUMP IN!', '#ffdd72');
    }
  }
  if (G.state !== 'win') return;
  const n = Math.min(9, Math.ceil(G.stats.rescued / 2));
  if (stage.crowd.length < n && winTime > 20 && winTime % 14 === 0) {
    const i = stage.crowd.length;
    stage.crowd.push({ stride: i * 3, x: i % 2 ? W + 22 : -22, target: 240 + (i % 2 ? -1 : 1) * (36 + Math.floor(i / 2) * 38) });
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
  drawLife(stage);bistroDraw(stage);drawEvents(stage);
  for (const tr of stage.trains) {
    if (tr.age < 45) {
      if (tr.age % 14 < 7) { c.mode = 'emit'; c.fillStyle = '#ffb54d'; c.fillRect(2, 142, 4, 12); c.mode = 'skip'; }
    } else for (let i = 0; i < 3; i++) {
      const x = tr.x + (tr.near?224:-224)*i;
      if (Math.abs(x - G.cam.x - W/2) < 360) spr('street', 'metro', x, tr.y+94, !!tr.near);
    }
  }
  if (G.mi === 2 && !G.boss) spr('street','barge',G.cam.x + boatX(), 184 + Math.round(Math.sin(G.frame / 20)), false);
  for (const h of stage.crowd) {
    const arrived = h.x === h.target;
    if (arrived) spr('hostage', 2, G.cam.x + h.x, 216, h.target < 240);
    else body('hostage', 3, 'civilianrun' + (Math.floor(h.stride / 2.7) % 16), G.cam.x + h.x, 216, h.target < 240, -10, 20);
    if (arrived) spr('items', 3, G.cam.x + h.x + 8, 172 + Math.sin(G.frame * .1 + h.x) * 2, false, { sc: .85 });
  }
}
