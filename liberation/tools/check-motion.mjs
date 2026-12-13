// Run with Node 22+ from any directory. Exercise the actual gameplay modules without rendering.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
let slot = '12500';
globalThis.localStorage = { getItem: () => slot, setItem: (_,v) => { slot = v; } };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.fetch = async () => ({ ok: false });

const { G, GROUND } = await import('../js/world.js?v=13');
const { S } = await import('../js/assets.js?v=13');
const { newPlayer, updatePlayer } = await import('../js/player.js?v=13');
const { IN } = await import('../js/input.js?v=13');
const { stepPose, fullPose } = await import('../js/motion.js?v=13');
const { TYPES } = await import('../js/types.js?v=13');
const { buildMission, spawn } = await import('../js/missions.js?v=13');
const { prepareStage, tickStage } = await import('../js/stage.js?v=13');
await import('../js/enemies.js?v=13');
const { updateDoor, roomStep, doorX, finishMission } = await import('../js/album.js?v=13');
assert.equal(G.hiscore,12500);
for (const n of ['cast','city','motion','street','props','destr','lucien','josette','soldier']) {
  S[n] = { f: JSON.parse(readFileSync(new URL('../assets/' + n + '.json', import.meta.url))).frames };
}
function hero(id = 0) {
  G.ents = []; G.props = []; G.bullets = [];
  const p = Object.assign(newPlayer(id, 60), { y: GROUND, ground: true });
  G.players = [p]; return p;
}
function tick(p, k, hit = {}) {
  IN[p.id] = { k, hit };
  updatePlayer(p);
  const pose = stepPose(p);
  if (pose) assert(S.motion.f[p.ch + pose], 'Missing ' + p.ch + pose);
  return pose;
}
for (const id of [0, 1]) {
  const p = hero(id);
  const run = Array.from({ length: 60 }, () => tick(p, { right: true }));
  assert.equal(Math.round(p.x - 60), 102);
  assert.equal(new Set(run.filter(k => k.startsWith('run'))).size, 16);
  const cycle = (k,n) => Array.from({length:n},()=>{
    const legs=tick(p,k,{fire:k.fire && !p.autoT});
    const id=fullPose(p,legs);
    assert(S.cast.f[id], 'Missing cel '+id);
    return id;
  });
  assert.equal(new Set(cycle({left:true},8)).size,8);
  assert.equal(new Set(cycle({},8)).size,8);
  cycle({right:true},8);
  assert.equal(new Set(cycle({right:true},32)).size,16);
  assert.equal(new Set(cycle({right:true,fire:true},32)).size,16);
  const before=p.x;
  const crouch = Array.from({ length: 60 }, () => tick(p, { down: true, right: true }));
  assert.equal(Math.round(p.x - before), 48);
  assert.equal(new Set(crouch).size, 8);
  const arc = fire => {
    const h = hero(id);
    return Array.from({ length: 43 }, (_, i) => tick(h, { jump: true, right: true, fire }, { jump: !i, fire: !i }));
  };
  assert.deepEqual(arc(true), arc(false));
  assert.equal(new Set(arc(true)).size, 9);
  assert(arc(true).every(k => k.startsWith('air')));
}
const p = hero();
p.ground = false; p.y = GROUND - 3; p.vy = 2;
tick(p, {jump: true}, {jump: true}); tick(p, {}); tick(p, {});
assert(p.vy < 0, 'Pre-landing jump was lost');
const h = hero();
h.x = 10;
for (let i = 0; i < 12; i++) tick(h, {left:true});
assert.equal(h.distance, 0, 'Feet should stop at camera boundary');
h.x = 60; h.y = 190;
tick(h, {}); tick(h, {}); tick(h, {jump:true}, {jump:true});
assert(h.vy < 0, 'Ledge grace failed');
const late = hero(); late.y = 190;
for (let i = 0; i < 4; i++) tick(late, {});
tick(late, {jump:true}, {jump:true});
assert(late.vy > 0, 'Ledge grace never expired');

const lead = hero(); lead.x = 350;
for (const [x,gag] of [[440,'eat'],[470,'nap']]) spawn({type:'soldier', x, gag});
const heights = [[],[]];
for (let i = 0; i < 55; i++) for (const [j,e] of G.ents.entries()) {
  TYPES.soldier.update(e); heights[j].push(GROUND - e.y);
}
assert(heights.every(a => Math.max(...a) > 9));
assert(heights[1].findIndex(v => v > 0) > heights[0].findIndex(v => v > 0));
for (const [mi, platform] of ['awning', 'walk', 'pier', 'awning', 'walk', 'pier', 'awning'].entries()) {
  const rescuer = hero();
  buildMission(mi); prepareStage();
  const rescues = G.spawns.filter(s => s.type === 'hostage' && s.route);
  assert.equal(rescues.length, 1, 'Expected one high rescue in ' + G.mission.sub);
  spawn(rescues[0]);
  const civilian = G.ents[0];
  assert(civilian.y < GROUND, 'Rescue should be on an upper path');
  const before = G.props.length;
  G.cam.x = civilian.x - 145;
  rescuer.x = civilian.x - 65;
  for (let i=0; i<40; i++) tick(rescuer,{right:true,jump:true},{jump:i===0});
  assert(rescuer.ground && rescuer.y===civilian.y,'Could not jump onto ' + G.mission.sub);
  TYPES.hostage.update(civilian);
  assert(G.stage.rescued);
  assert.equal(G.props.length, before + 1);
  const extension = G.props.at(-1);
  assert.equal(extension.n, platform);
  assert(extension.x > civilian.x);
  assert(!G.props.slice(0,-1).some(p => p.tops && Math.abs(p.x - extension.x) < (p.w + extension.w) / 2),
    'Route extension overlaps another platform in ' + G.mission.sub);
  G.cam.x = civilian.x - 100;
  for (let t = 0; t < 75; t++) tick(rescuer, { right: true });
  assert(rescuer.x > extension.x0 && rescuer.x < extension.x1 && rescuer.ground);
  assert.equal(rescuer.y, extension.top, 'Running across the seam should reach the new platform');
}
for(let mi=0;mi<7;mi++){
  const a=hero(), b=newPlayer(1,0);
  G.players.push(b);
  buildMission(mi); prepareStage();
  const street=G.props;
  a.x=doorX(); G.cam.x=a.x-145;
  function enter(){
    IN[0]={hit:{},k:{up:true}};
    for(let i=0;i<10;i++)updateDoor();
    assert(G.stage.room);
  }
  enter();
  IN[0]={hit:{},k:{left:true}};
  for(let i=0;i<20 && G.stage.room;i++)roomStep();
  assert(!G.stage.room && !G.stage.visited);
  enter();
  for(let i=0;i<250 && G.stage.room;i++){
    IN[0]={hit:{jump:i===68},k:{right:true,jump:i>=68}};
    roomStep();
  }
  assert(!G.stage.room && G.stage.visited && G.stage.card);
  assert.equal(G.players[0],a); assert.equal(G.props,street);
  assert.equal(a.score,2000);
  assert.equal(b.bombs,12);
  IN[0]={hit:{},k:{up:true}};
  for(let i=0;i<30;i++)updateDoor();
  assert(!G.stage.room,'One bonus per mission');
  G.mstart={rescued:0}; G.stats.rescued=G.stage.total;
  finishMission(7);
  assert.equal(G.stage.grade,'S');
}
const record=JSON.parse(slot);
assert.equal(record.open,6); assert.equal(record.score,12500);
assert.equal(record.cards,127); assert.equal(record.best.join(''),'SSSSSSS');
console.log('Animation cels, room retries, co-op rewards, seven cards, ranks and legacy score migration passed.');
const rider = hero(); buildMission(1); prepareStage();
G.cam.x = 90; G.missionT = 150;
for (let i = 0; i < 120; i++) tickStage(0);
const roof = G.props.find(p => p.n === 'roof');
rider.y = roof.tops[0]; rider.x = roof.x;
tickStage(0); assert.equal(rider.x, roof.x);
for (let i = 0; i < 300; i++) tickStage(0);
assert(!G.props.includes(roof));
buildMission(2); prepareStage(); spawn(G.spawns.at(-1));
G.boss.st = 'fight';
for (let i = 1; i >= 0; i--) {
  TYPES.tank.hurt(G.boss, 110, 0, '', rider);
  assert.equal(G.props.filter(q => q.n === 'pier').length, i);
}
console.log('Both heroes, grounded stride, jump arc, jump forgiveness, sentries, all seven rescue routes, train and collapsing piers passed.');
