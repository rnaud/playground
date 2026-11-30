'use strict';
// Open Road: an endless sprite-stacked driving game. The map comes from world.js, the models from models.js, and the
// crash maths (shapes, hit, bump) from ../shared/sim.js. This file is the driving, the traffic, the jobs and the drawing.
(() => {
const PITCH = 50 * Math.PI / 180, SQ = Math.sin(PITCH), LIFT = Math.cos(PITCH), CH = OR_CH, TAU = Math.PI * 2;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), rnd = (a, b) => a + Math.random() * (b - a), KMH = 0.9;

// ---------- the cars you can own ----------
const CARS = [
  { id: 'runabout', name: 'Wooden Cart', blurb: 'Honest, slow, yours.', kind: 'cart', price: 0, accel: 205, top: 180, steer: 2.3, grip: 1, off: 0.45, mass: 1, hp: 100, fare: 1 },
  { id: 'pocket', name: 'Ladybird', blurb: 'Small and nimble. Turns on a coin.', kind: 'beetle', price: 450, accel: 215, top: 176, steer: 2.7, grip: 1.05, off: 0.5, mass: 0.85, hp: 90, fare: 1 },
  { id: 'cab', name: 'Pumpkin Coach', blurb: 'Passengers adore it: fares pay 60% more.', kind: 'pumpkin', price: 900, accel: 225, top: 198, steer: 2.3, grip: 1, off: 0.45, mass: 1.05, hp: 115, fare: 1.6 },
  { id: 'hauler', name: 'Garden Tortoise', blurb: 'Heavy and tough. Wins every shunt.', kind: 'turtle', price: 1500, accel: 190, top: 172, steer: 2.0, grip: 0.92, off: 0.5, mass: 1.6, hp: 200, fare: 1.25 },
  { id: 'trailhand', name: 'Racing Snail', blurb: 'Barely slows down off the road.', kind: 'snail', price: 2200, accel: 240, top: 196, steer: 2.25, grip: 0.96, off: 0.92, mass: 1.25, hp: 145, fare: 1 },
  { id: 'summit', name: 'Walking House', blurb: 'Strides over anything, shrugs off knocks.', kind: 'walker', price: 3000, accel: 250, top: 205, steer: 2.2, grip: 1, off: 1, mass: 1.45, hp: 180, fare: 1.2 },
  { id: 'rallye', name: 'Teapot', blurb: 'Slippery when hot. Drifts score 50% more.', kind: 'teapot', price: 3800, accel: 300, top: 238, steer: 2.6, grip: 0.9, off: 0.8, mass: 1, hp: 110, fare: 1, drift: 1.5 },
  { id: 'corsa', name: 'Comet Cloud', blurb: 'Fastest thing under the sky. Fragile.', kind: 'cloud', price: 6500, accel: 345, top: 290, steer: 2.5, grip: 1.22, off: 0.3, mass: 0.95, hp: 85, fare: 1.1 },
];
const POLICE = { kind: 'beetle', siren: true, accel: 300, top: 232, steer: 2.5, grip: 1.1, off: 0.7, mass: 1.25, hp: 170 };
const TRAFFIC = [{ kind: 'cart', accel: 180, top: 150, steer: 2.3, grip: 1, off: 0.4, mass: 1, hp: 90 }, { kind: 'beetle', accel: 175, top: 145, steer: 2.5, grip: 1, off: 0.4, mass: 0.85, hp: 80 },
  { kind: 'pumpkin', accel: 175, top: 150, steer: 2.2, grip: 1, off: 0.4, mass: 1.1, hp: 100 }, { kind: 'turtle', accel: 185, top: 150, steer: 2.2, grip: 1, off: 0.8, mass: 1.4, hp: 140 },
  { kind: 'snail', accel: 170, top: 140, steer: 2.1, grip: 0.95, off: 0.4, mass: 1.5, hp: 150 }, { kind: 'teapot', accel: 190, top: 150, steer: 2.2, grip: 0.95, off: 0.7, mass: 1.25, hp: 120 }];
const BUS = { kind: 'caravan', accel: 120, top: 128, steer: 1.6, grip: 0.9, off: 0.3, mass: 3.2, hp: 300 }, TRACTOR = { kind: 'haycart', accel: 90, top: 62, steer: 2, grip: 1, off: 1, mass: 1.7, hp: 170 };
for (const k of CARS) { k.top = Math.round(k.top * 1.2); k.accel = Math.round(k.accel * 1.3); }    // arcade gearing: everything is quick
POLICE.top = Math.round(POLICE.top * 1.2); POLICE.accel = Math.round(POLICE.accel * 1.3);
const TOP = Math.max(...CARS.map(k => k.top)), POWER = Math.max(...CARS.map(k => k.accel));
const PAINT_PRICE = 120, DAY = 360, SEASON = 300, GRAV = 190;

// ---------- state ----------
const save = (() => { try { return JSON.parse(localStorage.getItem('open-road-1')) || {}; } catch (e) { return {}; } })();
const G = {
  cash: save.cash != null ? save.cash : 150, owned: save.owned || ['runabout'], paints: save.paints || {}, stats: Object.assign({ fares: 0, drift: 0, escapes: 0, km: 0, busted: 0 }, save.stats),
  cars: [], player: null, clock: 0.36, season: save.season || 1, seasonT: 0, wx: { on: false, amount: 0, timer: 25, kind: 'rain' },
  heat: 0, evade: 0, bust: 0, grace: 0, spd0: 0, waiting: [], fare: null, fareCool: 3, chain: { score: 0, mult: 1, t: 0, age: 0, n: 0, last: '', list: [] }, zoom: 1, lastHit: 0, parts: [], toasts: [],
  cam: { x: 0, y: 0, a: 0, mode: save.cam === 0 ? 0 : 1, shake: 0 }, wet: 0, banner: '', extra: save.extra || {}, freeze: false, racing: false, modal: false, lastRoad: null, paused: true, t: 0, place: '', saveT: 0, horn: false,
};
// cam.mode 1 keeps the map north-up (the default); 0 swings the camera round behind you.
const persist = () => { try { localStorage.setItem('open-road-1', JSON.stringify({ cash: G.cash, owned: G.owned, paints: G.paints, stats: G.stats, car: G.player.spec.id, season: G.season, cam: G.cam.mode, extra: G.extra })); } catch (e) { /* private mode: play on without saving */ } };
// A skill: points on the running chain. Each new kind of skill in a chain raises the multiplier, and all of them fill the boost.
function skill(name, pts) {
  const K = G.chain, P = G.player; K.score += pts; K.t = 2.6; P.boost = Math.min(1, P.boost + pts / 700);
  if (K.last !== name) { K.last = name; K.n++; K.mult = 1 + Math.min(4, K.n >> 1); if (K.list[0] !== name) { K.list.unshift(name); K.list.length = Math.min(3, K.list.length); } }
}
const toast = (text, kind) => { G.toasts.push({ text, kind: kind || '', t: 3.2 }); if (G.toasts.length > 4) G.toasts.shift(); };
const earn = (n, why) => { G.cash += n; toast(`${why} +$${n}`, 'cash'); sound.cash(); };

function mkCar(spec, paint, x, y, heading) {
  const full = groundShape(OR_BODIES[spec.kind] ? spec.kind : 'car'), fp = { cx: 0, cy: 0, hw: Math.min(full.hw || full.r || 8, 8), hl: clamp(full.hl || full.r || 14, 11, 22) };   // every ride is a box that fits a lane, whatever its shape
  return { spec, paint, x, y, heading, vx: 0, vy: 0, w: 0, vel: 0, vl: 0, mass: spec.mass, slip: 0, swing: 0, fp, br: Math.hypot(fp.hw, fp.hl) + 1, hp: spec.hp, endF: 0, endR: 0, f: 0, r: 0,
    z: 0, vz: 0, air: 0, spin: 0, boost: 0.5, boosting: 0, near: 0, g: 0, fld: null, flat: 0, ramps: [], model: null, ai: null, inp: null, surf: null, sliding: false, smoke: 0, dead: false };
}
const modelOf = c => c.model || (c.model = orCarModel(c.spec, c.paint, c.f, c.r));
const speedOf = c => Math.hypot(c.vx, c.vy);

// ---------- what the wheels are on ----------
const ROUGH = [0.88, 0.84, 0.86, 0.84, 0.82];                         // how much of its top speed a road car keeps on each biome's ground: nearly all of it
const snowyAt = b => G.season === 3 || (b === 3 && G.season !== 1);
function surface(c) {
  const f = c.fld = orFields(c.x, c.y), b = orPick(f[0], f[1], f[2]), rn = orRoadNear(c.x, c.y), e = rn.s && rn.s.e, road = !!e && rn.d < e.hw + 2, s = c.surf || (c.surf = {}), wet = G.wx.amount;
  s.biome = b; s.road = road; s.type = road ? e.type : -1; s.near = rn.s; s.water = b === 5 && !road && G.season !== 3; s.ice = b === 5 && !road && G.season === 3; s.snowy = snowyAt(b); s.cloud = b === 3 && orVariant(3, orVar(c.x, c.y)) === 1; s.rainbow = road && b === 5 && e.rainbow;
  if (road && e.type) { s.speed = 1; s.grip = (s.snowy ? 0.8 : 1) * (1 - 0.17 * wet); }
  else if (road) { s.speed = 0.92; s.grip = (s.snowy ? 0.66 : 0.8) * (1 - 0.14 * wet); }                                  // a dirt track: nearly as quick, a good deal looser
  else if (s.ice) { s.speed = 0.95; s.grip = 0.4; }
  else if (s.water) { s.speed = 0.5; s.grip = 0.6; }                                                                 // lakes are shallow: you plough through in a wall of spray
  else { s.speed = ROUGH[b] + (1 - ROUGH[b]) * c.spec.off; s.grip = (b === 2 || b === 4 ? 0.78 : s.snowy ? 0.7 : 0.86) * (1 - 0.08 * wet); }
  // the climate fields and how they change across the next few px, so ground() can follow the lie of the land between frames cheaply
  const fx = orFields(c.x + 6, c.y), fy = orFields(c.x, c.y + 6);
  c.fdx = [0, 1, 2].map(k => (fx[k] - f[k]) / 6); c.fdy = [0, 1, 2].map(k => (fy[k] - f[k]) / 6); c.fx0 = c.x; c.fy0 = c.y;
  c.flat = orFlat(rn); c.ramps.length = 0;
  for (let cy = Math.floor((c.y - 40) / CH); cy <= Math.floor((c.y + 40) / CH); cy++) for (let cx = Math.floor((c.x - 40) / CH); cx <= Math.floor((c.x + 40) / CH); cx++) for (const r of orChunk(cx, cy).ramps) if (Math.abs(r.x - c.x) < 60 && Math.abs(r.y - c.y) < 60) c.ramps.push(r);
  c.g = ground(c, c.x, c.y); c.gt = terrain(c, c.x, c.y);
}
// Height of the land under (x, y) as this car sees it: the terrain, plus any jump it is on. A jump is a wedge that
// rises along its length and ends in a drop, so driven the right way it throws the car; from any other side it is just a bump.
const F3 = [0, 0, 0];
function terrain(c, x, y) {
  const dx = x - c.fx0, dy = y - c.fy0; for (let k = 0; k < 3; k++) F3[k] = c.fld[k] + c.fdx[k] * dx + c.fdy[k] * dy;
  return orHeight(x, y, F3, c.flat);
}
function ground(c, x, y) {
  let h = terrain(c, x, y);
  for (const r of c.ramps) { const dx = x - r.x, dy = y - r.y, u = dx * r.c + dy * r.s; if (u > 0 && u < 26 && Math.abs(dy * r.c - dx * r.s) < 9) h += u * 0.42; }
  return h;
}

// ---------- one small step of a car ----------
// The engine pushes along the nose, steering turns the nose, and the tyres drag the car's motion round after it. If
// they are asked for too much (a hard turn at speed, ice, the handbrake) they let go and the car slides until it slows.
function step(c, h, inp) {
  const S = c.spec, sf = c.surf;
  if (!inp && speedOf(c) < 1 && Math.abs(c.w) < 0.05) { c.vx = c.vy = c.w = c.vel = c.vl = 0; c.sliding = false; return; }
  const flying = c.z >= 4;
  if (flying && inp && c.hp > 0) { c.w += inp.steer * 9 * h; c.spin += Math.abs(c.w) * h; }      // in the air the steering spins the car
  c.heading += c.w * h; c.w *= Math.exp(-(flying ? 0.6 : 5.5) * h);
  if (c.slip > 0) c.slip -= h;
  const go = inp && c.hp > 0 && c.z < 4 && !G.freeze, hb = go && inp.hb, x0 = c.x, y0 = c.y;   // wheels off the ground: no engine, no steering, no grip
  if (c.z <= 0) {                                                     // gravity along the slope: hills slow the climb and hurry the descent
    const sx = clamp((ground(c, c.x + 1.5, c.y) - c.g) / 1.5, -1.5, 1.5), sy = clamp((ground(c, c.x, c.y + 1.5) - c.g) / 1.5, -1.5, 1.5);
    if (speedOf(c) > 4 || sx * sx + sy * sy > 0.09) { const m = Math.hypot(sx, sy), k = ((sf.road ? 20 : 45) + (m > 0.9 ? (m - 0.9) * 1500 / m : 0)) * h; c.vx -= sx * k; c.vy -= sy * k; }   // gentle on hills, brutal on cliff faces
  }
  if (go) c.heading += inp.steer * S.steer * (hb ? 1.35 : 1) * clamp(c.vel / 60, -1, 1) / (1 + Math.abs(c.vel) / 760) * h;
  let fx = Math.cos(c.heading), fy = Math.sin(c.heading), vf = c.vx * fx + c.vy * fy, vl = c.vy * fx - c.vx * fy;
  if (c.swing > 0) {                                                  // glancing off a wall: the nose swings round to follow the car
    c.swing -= h;
    if (vf > 15) { c.heading += wrap(Math.atan2(c.vy, c.vx) - c.heading) * Math.min(1, 9 * h); fx = Math.cos(c.heading); fy = Math.sin(c.heading); vf = c.vx * fx + c.vy * fy; vl = c.vy * fx - c.vx * fy; }
  }
  if (go) {
    const bite = Math.min(1, sf.grip + 0.45), boost = inp.boost && c.boost > 0.02;
    if (boost) { c.boost = Math.max(0, c.boost - h / 3); c.boosting = 0.1; }
    // a hard launch off the line, extra shove while the tail is out so a drift keeps its speed, and the boost on top
    if (inp.gas > 0 || boost) vf += S.accel * (c.hp > 30 ? 1 : 0.8) * bite * (boost ? 1.7 : inp.gas) * (1 + 0.5 * clamp(1 - Math.abs(vf) / (S.top * 0.45), 0, 1) + (c.sliding ? 0.35 : 0)) * h;
    else if (inp.gas < 0) vf += (vf > 6 ? -S.accel * 1.9 * bite : vf > -S.top * 0.3 ? -S.accel * 0.6 : 0) * -inp.gas * h;   // brake, then reverse
    if (hb) vf *= Math.exp(-1.1 * h);
  } else if (c.z < 4) vf *= Math.exp(-1.8 * h);
  if (c.boosting > 0) c.boosting -= h;
  vf *= Math.exp(-S.accel * (c.boosting > 0 ? 1.7 / 1.3 : 1) / (S.top * (c.z < 4 ? sf.speed : 1.5)) * h);   // boosting tops out 30% above the car's top speed                  // drag sized so the engine runs out at the car's top speed on this surface
  const g = S.grip * sf.grip, av = Math.abs(vl);
  c.sliding = hb || (c.sliding ? av > 28 * g : av > 78 * g);
  vl *= Math.exp(-(c.z >= 4 ? 0 : c.slip > 0 ? 1.2 : hb ? 1 : c.sliding ? 2 * g * (S.drift ? 0.7 : 1) : 9 * Math.min(1, g + 0.25)) * h);
  c.vx = fx * vf - fy * vl; c.vy = fy * vf + fx * vl; c.vel = vf; c.vl = vl;
  c.x += c.vx * h; c.y += c.vy * h;
  // up and down: the car follows the ground until the ground falls away faster than the car can, and then it flies
  const g1 = ground(c, c.x, c.y), t1 = terrain(c, c.x, c.y), rise = g1 - c.g, wall = t1 - c.gt > 0.9 * speedOf(c) * h + 0.7, sp = speedOf(c);
  if (c.z <= 0) {
    if (wall) {                                                       // the land itself is too steep to climb: a cliff is a wall
      c.x = x0; c.y = y0; c.vx *= -0.25; c.vy *= -0.25; c.vz = 0;
      if (sp > 20) crash(c, null, sp * c.mass * 0.9, { px: x0 + c.vx / sp * -40, py: y0 + c.vy / sp * -40 });
      return;
    }
    const grav = GRAV * (sf.cloud ? 0.4 : 1), fall = c.vz - grav * h;                   // on the cloud sea everything floats
    if (c.g + fall * h > g1 + 0.06) { c.z = c.g + fall * h - g1; c.vz = fall; c.air = 0; c.spin = 0; }
    else c.vz = clamp(rise / h, -400, Math.min(190, sp * 0.7));
  } else {
    c.vz -= GRAV * (sf.cloud ? 0.4 : 1) * h; c.z += c.vz * h - rise; c.air += h;
    if (wall && c.z < 0) {                                            // flew into the face of a cliff
      c.x = x0; c.y = y0; c.vx *= -0.25; c.vy *= -0.25; c.z = 0; c.vz = 0;
      if (sp > 20) crash(c, null, sp * c.mass * 0.9, { px: x0 + c.vx / sp * -40, py: y0 + c.vy / sp * -40 });
      return;
    }
    if (c.z <= 0) { const down = -c.vz; c.z = 0; c.vz = 0; land(c, down); }
  }
  c.g = g1; c.gt = t1;
}
function land(c, down) {
  if (c.air < 0.12) return;
  for (let i = 0; i < 6; i++) puff(c.x, c.y, 1, rnd(-40, 40), rnd(-40, 40), rnd(10, 30), 0.5, GROUND_DUST[c.surf.ice ? 5 : c.surf.snowy ? 3 : c.surf.biome], 2);
  if (down > 230) crash(c, null, (down - 150) * c.mass, { px: c.x + Math.cos(c.heading) * 10, py: c.y + Math.sin(c.heading) * 10 });   // a heavy landing bends things
  if (c !== G.player) return;
  G.cam.shake = Math.max(G.cam.shake, Math.min(5, down / 60)); sound.knock();
  if (c.air > 0.3 && c.hp > 0) { G.extra.air = Math.max(G.extra.air || 0, +c.air.toFixed(2)); skill(c.air > 1 ? 'Big air' : 'Air', c.air * 140); if (c.spin > 5.5) skill(c.spin > 11.5 ? '720 spin' : '360 spin', c.spin * 30); }
}

// ---------- crashes ----------
function hurt(c, j, m) {
  const dv = j / c.mass;
  if (dv < 45) return;
  if (c === G.player) G.lastHit = G.t;
  const d = (dv - 45) * 0.06, front = (m.px - c.x) * Math.cos(c.heading) + (m.py - c.y) * Math.sin(c.heading) > 0;
  c.hp = Math.max(c === G.player ? 5 : 0, c.hp - d); if (front) c.endF += d; else c.endR += d;
  const f = Math.min(3, c.endF / 13 | 0), r = Math.min(3, c.endR / 13 | 0);
  if (f !== c.f || r !== c.r) { c.f = f; c.r = r; c.model = null; }
}
function crash(a, b, j, m) {
  hurt(a, j, m); if (b) hurt(b, j, m);
  const P = G.player, mine = a === P || b === P;
  if (j > 25) for (let i = 0; i < Math.min(10, j / 18); i++) puff(m.px, m.py, 3, rnd(-70, 70), rnd(-70, 70), rnd(20, 70), 0.35, i & 1 ? '#ffd257' : '#ff9a3a', 1, 160);
  for (const c of [a, b]) if (c && c.ai && c.hp <= 0) { c.ai = null; if (c.spec.siren && mine) addHeat(1, 'Wrecked a police car'); }
  if (!mine || j < 25) return;
  const other = a === P ? b : a;
  G.cam.shake = Math.min(7, j / 30); sound.crash(j);
  if (j > 70 && G.chain.score > 0) { if (G.chain.score > 60) toast('Skill chain lost', 'bad'); Object.assign(G.chain, { score: 0, mult: 1, t: 0, age: 0, n: 0, last: '', list: [] }); }
  if (G.fare && j > 60) { G.fare.comfort = Math.max(0, G.fare.comfort - 0.25); toast(G.fare.comfort > 0 ? 'Passenger: "Careful!"' : 'Passenger: "No tip for you."', 'bad'); }
  if (!other || G.spd0 < 35) return;                                 // being hit while stopped is not your crime
  if (other.spec.siren) addHeat(0.7, 'Hit a police car'); else if (j > 45) addHeat(0.5, 'Hit and run');
}
function smash(c, o, m) {                                              // a building, a boulder, a landmark: it bursts into its own colours and leaves a heap
  const d = MODEL_DEFS[orLookName(o.kind, G.season)], k = o.s || 1, br = o.shape.br, hex = v => '#' + v.toString(16).padStart(6, '0');
  for (let i = 0, n = clamp(br * 2.4, 16, 80); i < n; i++) {
    let col = null; for (let t = 0; t < 6 && col == null; t++) col = d.fn(Math.random() * d.W | 0, Math.random() * d.L | 0, Math.random() * d.H | 0);
    if (col == null) continue;
    const a = rnd(0, TAU), r = rnd(0, br * 0.9);
    puff(o.x + Math.cos(a) * r, o.y + Math.sin(a) * r, rnd(2, d.H * k * 0.8), c.vx * rnd(0.15, 0.7) + rnd(-60, 60), c.vy * rnd(0.15, 0.7) + rnd(-60, 60), rnd(40, 170), rnd(0.8, 1.7), hex(col), rnd(2, 4.5), 280);
  }
  for (let i = 0; i < 10; i++) puff(o.x + rnd(-br, br) * 0.7, o.y + rnd(-br, br) * 0.7, rnd(2, 10), rnd(-25, 25), rnd(-25, 25), rnd(10, 30), rnd(0.8, 1.6), i & 1 ? '#d8d0c4' : '#b8aea2', rnd(4, 8));
  hurt(c, c.mass * (45 + br * 3), m);
  { const f = clamp(1 - br / 70, 0.45, 0.85); c.vx *= f; c.vy *= f; }
  const want = br / 8; let best = 1; for (const q of [0.6, 1, 1.3, 1.7, 2.2, 3]) if (Math.abs(q - want) < Math.abs(best - want)) best = q;
  Object.assign(o, { kind: 'rubble', s: best, rot: rnd(0, TAU), shape: null, ghost: true, big: 0, breakable: false, float: 0 });
  skill('Demolition', 40 + br * 5); sound.crash(220); G.cam.shake = Math.max(G.cam.shake, Math.min(7, 4 + br / 10));
}
function addHeat(n, why) { if (G.grace > 0) return; if (G.heat < 1 && G.heat + n >= 1) toast(why + ': the police are after you', 'bad'); G.heat = Math.min(5, G.heat + n); G.evade = 0; }
const eachObjNear = (x, y, pad, fn) => {
  for (let cy = Math.floor((y - pad) / CH); cy <= Math.floor((y + pad) / CH); cy++) for (let cx = Math.floor((x - pad) / CH); cx <= Math.floor((x + pad) / CH); cx++) for (const o of orChunk(cx, cy).objs) fn(o);
};
const SMALL = new Set(['lamp', 'lantern', 'teabush', 'ember', 'mailbox', 'shroom', 'shroom_b', 'crystal', 'crystal_p', 'scrub', 'bush', 'fern', 'reeds', 'flowers', 'agave', 'barrel', 'umbrella', 'speedcam']);
function collide(c) {
  eachObjNear(c.x, c.y, 84, o => {
    if (o.ghost || !o.shape || c.z > (o.breakable ? 6 : 22)) return;         // in the air you clear the small stuff
    const dx = o.shape.x - c.x, dy = o.shape.y - c.y, reach = o.shape.br + c.br;
    if (dx * dx + dy * dy > reach * reach) return;
    const m = hit(carShape(c), o.shape);
    if (!m) return;
    if (o.kind && o.kind.startsWith('bigshroom')) { c.z = Math.max(c.z, 3); c.vz = 145; c.air = 0; c.spin = 0; if (c === G.player) { skill('Bounce', 60); sound.knock(); } return; }   // toadstools are springy
    const sp = speedOf(c) || 1, k = o.s || 1, into = -(c.vx * m.nx + c.vy * m.ny);
    // Nothing is too solid to drive through, only too solid to drive through slowly: a wall or a boulder gives way to a car that
    // hits it hard enough for its size, and stops one that does not. Big trees and rocks need a run-up too.
    if (!o.breakable && o.kind && c === G.player && into > clamp(30 + o.shape.br * 4, 70, 230)) return smash(c, o, m);
    if (!o.breakable || (k >= 1.7 && sp < 40 + 28 * k)) { const j = bump(c, null, m, 0.2, 0.25); if (j > 0) crash(c, null, j, m); return; }
    const big = !SMALL.has(o.kind) || k >= 1.7;
    o.fall = { dx: c.vx / sp, dy: c.vy / sp, t: 0, a: 0 }; o.ghost = true;         // flattened: it only costs some speed and a scratch
    { const f = big ? Math.max(0.8, 1 - 0.015 * k * k) : 0.997; c.vx *= f; c.vy *= f; }         // you go through it like it is not there
    if (c === G.player) { skill(o.kind === 'board' ? 'Bonus board' : 'Wreckage', o.kind === 'board' ? 120 : big ? 30 : 12); if (o.kind === 'board') { const key = Math.round(o.x) + ',' + Math.round(o.y), B = G.extra.boards || (G.extra.boards = {}); if (!B[key]) { B[key] = 1; earn(100, 'Bonus board smashed'); } } }
    if (c === G.player) { sound.knock(); G.cam.shake = Math.max(G.cam.shake, big ? 2.5 : 1); 
      for (let i = 0; i < 6; i++) puff(o.x, o.y, 8, rnd(-40, 40), rnd(-40, 40), rnd(20, 60), 0.6, o.kind === 'lamp' ? '#c8ccd6' : o.kind === 'cactus' ? '#4fa55e' : ['#3f9a4b', '#5fae4e', '#e08a2a', '#f2f6fa'][G.season], 1, 140); }
  });
}

// ---------- drivers: traffic follows the roads, the police follow you ----------
const laneOf = (e, ai) => (e.type === 2 ? e.hw * (ai.slot ? 0.74 : 0.26) : e.hw / 2) + ai.shift;      // highways have two lanes each way
const nextOf = ai => ai.route && ai.ri + 1 < ai.route.length ? ai.route[ai.ri + 1] : nextEdge(ai.e, ai.fwd);   // racers have a route; everyone else picks a turning
function nextEdge(e, fwd) { const n = fwd ? e.b : e.a, opts = orNodeEdges(n[0], n[1]).filter(o => o[0] !== e); return opts.length ? opts[Math.random() * opts.length | 0] : [e, !fwd]; }
function pathPoint(ai, k) {                                           // the road point `k` steps ahead of this driver, shifted into its lane
  let e = ai.e, fwd = ai.fwd, i = ai.i + (fwd ? k : -k);
  if (i < 0 || i >= e.pts.length) {                                   // past the junction: carry on down the road it will take next
    if (!ai.next) ai.next = nextOf(ai);
    const over = fwd ? i - (e.pts.length - 1) : -i; e = ai.next[0]; fwd = ai.next[1];
    i = fwd ? Math.min(over, e.pts.length - 1) : Math.max(0, e.pts.length - 1 - over);
  }
  const p = e.pts[i], s = fwd ? 1 : -1, lane = laneOf(e, ai);
  return { x: p.x - p.ty * s * lane, y: p.y + p.tx * s * lane, tx: p.tx * s, ty: p.ty * s };
}
function follow(c, dt) {
  const ai = c.ai;
  for (let n = 0; n < 6; n++) {                                       // tick along the road as the car passes each point
    const p = pathPoint(ai, 0);
    if ((c.x - p.x) * p.tx + (c.y - p.y) * p.ty <= 0) break;
    ai.i += ai.fwd ? 1 : -1;
    if (ai.i < 0 || ai.i >= ai.e.pts.length) { const nx = ai.next || nextOf(ai); ai.e = nx[0]; ai.fwd = nx[1]; ai.next = null; if (ai.route) ai.ri++; ai.i = ai.fwd ? 0 : ai.e.pts.length - 1; }
  }
  const t = pathPoint(ai, 5 + (Math.abs(c.vel) / 60 | 0)), far = pathPoint(ai, 12 + (Math.abs(c.vel) / 12 | 0)), d = wrap(Math.atan2(t.y - c.y, t.x - c.x) - c.heading);
  const fx = Math.cos(c.heading), fy = Math.sin(c.heading), look = 44 + Math.abs(c.vel) * 0.5;
  const ahead = (q, wide) => { const dx = q.x - c.x, dy = q.y - c.y, f = dx * fx + dy * fy; return f > 0 && f < look && Math.abs(dy * fx - dx * fy) < wide; };
  // brake for whatever is in the lane ahead and going the same way (or not going at all); oncoming cars pass in their own lane
  let stop = ai.push > 0 ? false : G.cars.some(q => q !== c && ahead(q, 13) && (speedOf(q) < 8 || Math.cos(q.heading - c.heading) > 0.2));
  const bend = Math.abs(wrap(Math.atan2(far.ty, far.tx) - c.heading));
  if (ai.push > 0) ai.push -= dt;
  if (ai.racer) { ai.shift += ((stop ? -2 * laneOf(ai.e, { slot: ai.slot, shift: 0 }) - 2 : 0) - ai.shift) * Math.min(1, 3 * dt); stop = false; }   // racers pull out and overtake instead of queueing
  if (stop && Math.abs(c.vel) < 5) { if ((ai.wait += dt) > 4) { ai.wait = 0; if (Math.hypot(c.x - G.player.x, c.y - G.player.y) > 460) c.dead = true; else ai.push = 2; } } else ai.wait = 0;   // stuck in a jam: leave if nobody is looking, else nose through
  if (ai.rev > 0) { ai.rev -= dt; return { gas: -1, steer: -Math.sign(d || 1), hb: false }; }
  if (!stop && Math.abs(c.vel) < 5) { ai.stuck += dt; if (ai.stuck > 2.5) { ai.stuck = 0; ai.rev = 1.1; } } else ai.stuck = 0;
  const want = stop ? 0 : ai.speed * [0.72, 1, 1.35][ai.e.type] * clamp(1.15 - bend * 0.75, 0.3, 1) * (c.surf.grip < 0.85 ? 0.8 : 1);
  return { gas: clamp((want - c.vel) / 25, -1, 1), steer: clamp(d * 2.4, -1, 1), hb: false };
}
function chase(c, dt) {
  const P = G.player, ai = c.ai, tx = P.x + P.vx * 0.35, ty = P.y + P.vy * 0.35, d = wrap(Math.atan2(ty - c.y, tx - c.x) - c.heading), dist = Math.hypot(P.x - c.x, P.y - c.y);
  if (ai.rev > 0) { ai.rev -= dt; return { gas: -1, steer: -Math.sign(d || 1), hb: false }; }
  if (Math.abs(c.vel) < 6 && dist > 60) { ai.stuck += dt; if (ai.stuck > 1.2) { ai.stuck = 0; ai.rev = 0.9; } } else ai.stuck = 0;
  const boxing = dist < 52 && speedOf(P) < 30;                         // close and you are slow: hold you there instead of ramming
  return { gas: boxing ? -0.2 : Math.abs(d) > 1.3 ? 0.45 : 1, steer: clamp(d * 2.6, -1, 1), hb: Math.abs(d) > 1.1 && c.vel > 100 };
}
const roadSpot = (lo, hi) => {                                        // a random point of road somewhere in a ring round the player
  const P = G.player, a = Math.random() * TAU, d = rnd(lo, hi), k = orChunk(Math.floor((P.x + Math.cos(a) * d) / CH), Math.floor((P.y + Math.sin(a) * d) / CH));
  const s = k.road[Math.random() * k.road.length | 0];
  return s && Math.hypot(s.x - P.x, s.y - P.y) > lo * 0.85 ? s : null;
};
function spawnOn(s, spec, chasing) {
  const fwd = Math.random() < 0.5, dir = fwd ? 1 : -1, slot = Math.random() < 0.5 ? 1 : 0, lane = laneOf(s.e, { slot, shift: 0 }), x = s.x - s.ty * dir * lane, y = s.y + s.tx * dir * lane;
  if (G.cars.some(q => Math.hypot(q.x - x, q.y - y) < 70)) return null;
  const c = mkCar(spec, Math.random() * OR_PAINTS.length | 0, x, y, Math.atan2(s.ty * dir, s.tx * dir));
  c.ai = { e: s.e, i: s.i, fwd, slot, shift: 0, speed: Math.min(rnd(85, 120), spec.top * 0.92), next: null, stuck: 0, rev: 0, wait: 0, push: 0, chase: !!chasing };
  if (chasing) c.heading = Math.atan2(G.player.y - y, G.player.x - x);
  c.vx = Math.cos(c.heading) * c.ai.speed * 0.8; c.vy = Math.sin(c.heading) * c.ai.speed * 0.8; c.vel = c.ai.speed * 0.8;
  G.cars.push(c); return c;
}
function population(dt) {
  const P = G.player; let traffic = 0, cops = 0;
  for (const c of G.cars) {
    if (c === P || (c.ai && c.ai.racer)) continue;
    const d = Math.hypot(c.x - P.x, c.y - P.y);
    if (d > (c.ai && c.ai.chase ? 1100 : 780) || (c.surf && c.surf.water && d > 300)) c.dead = true;
    else if (c.ai && c.ai.chase) cops++; else if (c.ai) traffic++;
  }
  G.cars = G.cars.filter(c => !c.dead);
  if (traffic < 9) { const s = roadSpot(430, 600); const u = Math.random(); if (s) spawnOn(s, u < 0.1 ? POLICE : u < 0.16 ? BUS : u < 0.21 && s.e.type < 2 ? TRACTOR : TRAFFIC[Math.random() * TRAFFIC.length | 0]); }
  if (G.heat >= 1 && cops < Math.min(4, Math.floor(G.heat))) { const s = roadSpot(380, 520); if (s) spawnOn(s, POLICE, true); }
}

// ---------- the law ----------
function police(dt) {
  const P = G.player, sp = speedOf(P); let seen = false, close = false;
  for (const c of G.cars) {
    if (!c.spec.siren || !c.ai) continue;
    const d = Math.hypot(c.x - P.x, c.y - P.y);
    if (G.heat < 1 && !G.racing && d < 170 && sp > (P.surf.type === 2 ? 330 : 250)) addHeat(1, 'Speeding past a patrol car');
    if (G.heat >= 1) { c.ai.chase = true; if (d < 340) seen = true; if (d < 50) close = true; }
    else if (c.ai.chase) {                                            // called off: find the nearest road and go back on patrol
      const rn = orRoadNear(c.x, c.y); c.ai.chase = false;
      if (rn.s) { c.ai.e = rn.s.e; c.ai.i = rn.s.i; c.ai.fwd = rn.s.tx * Math.cos(c.heading) + rn.s.ty * Math.sin(c.heading) > 0; c.ai.next = null; } else c.dead = true;
    }
  }
  G.grace -= dt;
  if (G.heat < 1) { G.heat = Math.max(0, G.heat - dt * 0.04); G.bust = 0; return; }
  if (seen) G.evade = 0; else if ((G.evade += dt) > 6 + G.heat * 2) {
    const stars = Math.floor(G.heat); G.heat = 0; G.evade = 0; G.stats.escapes++; earn(60 * stars, 'Escaped the police');
  }
  if (close && sp < 22 || P.hp <= 0) G.bust += dt; else G.bust = Math.max(0, G.bust - dt * 2);
  if (G.bust > 2.2) {
    const fine = Math.min(G.cash, Math.round(80 * Math.floor(G.heat) + G.cash * 0.15));
    G.cash -= fine; G.heat = 0; G.bust = 0; G.grace = 8; G.stats.busted++; G.fare = null; P.vx = P.vy = 0;
    if (P.hp < P.spec.hp * 0.4) repair(P, 0.4);
    toast(`Busted. Fine: $${fine}`, 'bad'); sound.crash(80); persist();
  }
}

// ---------- fares ----------
const NAME_A = ['Bramble', 'Ash', 'Clover', 'Dun', 'Elm', 'Fox', 'Gold', 'Hazel', 'Iron', 'Juniper', 'King', 'Lark', 'Mill', 'North', 'Oak', 'Pine', 'Quarry', 'Red', 'Stone', 'Thorn', 'Under', 'Vale', 'West', 'Yarrow'];
const NAME_B = ['ford', 'wick', 'ham', 'ton', 'field', 'bridge', 'mere', 'stead', 'combe', 'haven', 'cross', 'gate'];
const placeName = n => orTown(n) ? NAME_A[orHash(n[0], n[1], 21) * 24 | 0] + NAME_B[orHash(n[0], n[1], 22) * 12 | 0] : 'the crossroads';
function fares(dt) {
  const P = G.player, sp = speedOf(P);
  G.waiting = G.waiting.filter(w => Math.hypot(w.x - P.x, w.y - P.y) < 1100);
  if (G.waiting.length < 3) {
    const s = roadSpot(240, 640), side = Math.random() < 0.5 ? 1 : -1;
    if (s && orBiome(s.x, s.y) !== 5 && !G.waiting.some(w => Math.hypot(w.x - s.x, w.y - s.y) < 200)) G.waiting.push({ x: s.x - s.ty * side * (s.e.hw + 7), y: s.y + s.tx * side * (s.e.hw + 7), rot: Math.atan2(-side * s.ty, -side * s.tx), look: 1 + (Math.random() * 6 | 0), t: Math.random() * 9 });
  }
  G.fareCool -= dt;
  if (!G.fare && !G.racing && G.fareCool < 0 && P.hp > 0 && sp < 12) for (const w of G.waiting) {
    if (Math.hypot(w.x - P.x, w.y - P.y) > 38) continue;
    const here = [Math.round(P.x / OR_GRID), Math.round(P.y / OR_GRID)];
    for (let tries = 0; tries < 30 && !G.fare; tries++) {            // somewhere a few junctions away, preferably a village
      const n = [here[0] + (Math.random() * 7 | 0) - 3, here[1] + (Math.random() * 7 | 0) - 3], es = orNodeEdges(n[0], n[1]);
      if (!es.length || (tries < 15 && !orTown(n))) continue;
      const e = es[Math.random() * es.length | 0], p = e[1] ? e[0].pts[9] : e[0].pts[e[0].pts.length - 10], dist = Math.hypot(p.x - P.x, p.y - P.y);
      if (dist < 600) continue;
      G.fare = { x: p.x, y: p.y, dist, pay: Math.round((10 + dist * 0.035) * P.spec.fare), limit: dist / 85 + 14, t: 0, comfort: 1, look: w.look, name: placeName(n) };
    }
    if (!G.fare) break;
    G.waiting.splice(G.waiting.indexOf(w), 1); sound.door();
    toast(`Fare to ${G.fare.name}: ${(G.fare.dist / 1000).toFixed(1)} km, $${G.fare.pay} plus tip`);
    break;
  }
  const F = G.fare; if (!F) return;
  F.t += dt;
  if (P.hp <= 0) { G.fare = null; toast('Your passenger walked off', 'bad'); return; }
  if (Math.hypot(F.x - P.x, F.y - P.y) < 46 && sp < 14) {
    const tip = fareTip(F); G.fare = null; G.fareCool = 2.5; G.stats.fares++; sound.door();
    earn(F.pay + tip, tip ? `Fare $${F.pay} and a $${tip} tip` : `Fare, no tip`); persist();
  }
}
const fareTip = F => Math.round(F.pay * 0.6 * clamp(1 - F.t / F.limit, 0, 1) * F.comfort);

// ---------- garage ----------
function repair(c, to) { c.hp = Math.max(c.hp, c.spec.hp * to); const left = 1 - c.hp / c.spec.hp; c.endF = Math.min(c.endF, left * 40); c.endR = Math.min(c.endR, left * 40); c.f = Math.min(3, c.endF / 13 | 0); c.r = Math.min(3, c.endR / 13 | 0); c.model = null; }
const repairCost = c => Math.ceil((c.spec.hp - c.hp) * 2);
function switchCar(id) {
  const P = G.player, spec = CARS.find(k => k.id === id), n = mkCar(spec, G.paints[id] != null ? G.paints[id] : CARS.indexOf(spec) % OR_PAINTS.length, P.x, P.y, P.heading);
  n.mass *= 1.6; n.boost = P.boost;
  G.cars[G.cars.indexOf(P)] = n; G.player = n; surface(n);
}
function tow() {                                                      // R: back onto the nearest road you drove, patched up enough to move
  const P = G.player;
  if (G.heat >= 1) return toast('No tow truck will come with the police on you', 'bad');
  if (!G.lastRoad) return;
  const fee = Math.min(G.cash, P.hp <= 0 ? 90 : 30);
  G.cash -= fee; Object.assign(P, G.lastRoad, { vx: 0, vy: 0, w: 0, vel: 0, vl: 0 }); if (P.hp < P.spec.hp * 0.5) repair(P, 0.5);
  G.cam.x = P.x; G.cam.y = P.y; toast(`Towed back to the road: $${fee}`); persist();
}

// ---------- particles ----------
function puff(x, y, z, vx, vy, vz, life, col, size, grav) { if (G.parts.length < 500) G.parts.push({ x, y, z, vx, vy, vz, life, max: life, col, size, grav: grav || 0 }); }
const GROUND_DUST = ['#8a9a5a', '#6a7a4a', '#d9b56c', '#e9f0f4', '#e6d49a', '#bfe0f5'];
function effects(dt) {
  eachObjNear(G.player.x, G.player.y, 380, o => {                     // a thread of smoke from every chimney
    if (!SMOKY.has(o.kind) || Math.random() > 0.04) return;
    const dx = MODEL_DEFS[orLookName(o.kind, 1)].W / 2 - 5.5;
    puff(o.x + Math.cos(o.rot) * dx, o.y + Math.sin(o.rot) * dx, 17, rnd(1, 7), rnd(-3, 3), rnd(8, 14), rnd(1.6, 2.8), '#f6f2ec', 3);
  });
  const S = G.ship || (G.ship = { x: 1e9, y: 0, a: 0 }), P0 = G.player;      // an airship is always crossing the sky somewhere near
  if (!S.pin && Math.hypot(S.x - P0.x, S.y - P0.y) > 1100) { const a = Math.random() * TAU; S.x = P0.x + Math.cos(a) * 800; S.y = P0.y + Math.sin(a) * 800; S.a = a + Math.PI + rnd(-0.5, 0.5); S.kind = ['airship', 'whale', 'balloon', 'balloon'][Math.random() * 4 | 0]; }
  S.x += Math.cos(S.a) * (S.speed || 36) * dt; S.y += Math.sin(S.a) * (S.speed || 36) * dt;
  for (const c of G.cars) {
    const sp = speedOf(c), sf = c.surf, bx = c.x - Math.cos(c.heading) * 11, by = c.y - Math.sin(c.heading) * 11;
    if (!sf) continue;
    if (c.hp < c.spec.hp * 0.5 && (c.smoke -= dt) < 0) {                // a hurt engine smokes, a dead one burns
      c.smoke = c.hp <= 0 ? 0.05 : c.hp < c.spec.hp * 0.25 ? 0.09 : 0.2;
      const nx = c.x + Math.cos(c.heading) * 10, ny = c.y + Math.sin(c.heading) * 10;
      puff(nx, ny, 5, rnd(-6, 6), rnd(-6, 6), rnd(14, 26), rnd(0.8, 1.4), c.hp <= 0 ? '#22232a' : c.hp < c.spec.hp * 0.25 ? '#4a4d5a' : '#b6b8c7', 3);
      if (c.hp <= 0 && Math.random() < 0.4) puff(nx, ny, 4, rnd(-8, 8), rnd(-8, 8), rnd(18, 30), 0.35, '#ff9a3a', 2);
    }
    if (c.boosting > 0) for (let i = 0; i < 2; i++) puff(bx, by, 3, -c.vx * 0.2 + rnd(-12, 12), -c.vy * 0.2 + rnd(-12, 12), rnd(0, 10), rnd(0.15, 0.3), i ? '#8fd0ff' : '#ffffff', 2);
    if (sp < 40 || c.z > 1) continue;
    const wheels = [[-Math.sin(c.heading) * 6, Math.cos(c.heading) * 6], [Math.sin(c.heading) * 6, -Math.cos(c.heading) * 6]];
    if (sf.water) { for (let i = 0; i < 3; i++) puff(bx, by, 1, rnd(-50, 50), rnd(-50, 50), rnd(40, 110), 0.6, i ? '#bfe0f5' : '#ffffff', 2, 260); continue; }
    if (c.sliding && sp > 50) {
      if (sf.road && !sf.snowy && Math.random() < 0.5) puff(bx, by, 1, rnd(-10, 10), rnd(-10, 10), rnd(8, 18), rnd(0.5, 0.9), '#e8e6df', 3);
      for (const w of wheels) mark(bx + w[0], by + w[1], sf.snowy || sf.ice ? 'rgba(110,135,160,.45)' : sf.road ? 'rgba(18,18,22,.4)' : 'rgba(70,50,30,.3)');
    } else if (!sf.road && (sf.snowy || sf.biome === 2 || sf.biome === 4)) for (const w of wheels) mark(bx + w[0], by + w[1], sf.snowy ? 'rgba(120,145,170,.3)' : 'rgba(120,90,50,.22)');   // tracks in snow and sand
    if ((!sf.road || sf.type === 0) && sp > 70 && Math.random() < 0.45) puff(bx, by, 1, rnd(-14, 14), rnd(-14, 14), rnd(6, 16), rnd(0.4, 0.8), GROUND_DUST[sf.ice ? 5 : sf.snowy ? 3 : sf.biome], 2);
  }
  for (const p of G.parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z = Math.max(0, p.z + p.vz * dt); p.vz -= p.grav * dt; }
  G.parts = G.parts.filter(p => p.life > 0);
}
function mark(x, y, col) {                                            // tyre marks are painted straight onto the ground and stay there
  const k = orChunks.get(Math.floor(x / CH) + ',' + Math.floor(y / CH));
  if (!k || !k.ground) return;
  const g = k.ground.getContext('2d'); g.fillStyle = col; g.fillRect(((x - k.x) * RS) | 0, ((y - k.y) * RS) | 0, 2 * RS, 2 * RS);
}

// ---------- sky: clock, seasons, weather ----------
const AMBIENT = [[0, 76, 70, 150], [0.2, 76, 70, 150], [0.27, 255, 176, 160], [0.34, 255, 255, 255], [0.68, 255, 255, 255], [0.77, 255, 168, 140], [0.85, 90, 74, 158], [1, 76, 70, 150]];   // moonlit violet nights, rose dawns and dusks
function ambient() {
  let i = 1; while (AMBIENT[i][0] < G.clock) i++;
  const a = AMBIENT[i - 1], b = AMBIENT[i], u = (G.clock - a[0]) / (b[0] - a[0]), dim = 1 - 0.24 * G.wx.amount;
  return [0, 1, 2].map(k => (a[k + 1] + (b[k + 1] - a[k + 1]) * u) * dim);
}
function setSeason(n) {
  G.season = (n + 4) % 4; G.seasonT = 0;
  toast(['Spring: blossom, showers and soft ground', 'Summer: dry roads, long days', 'Autumn: leaves down, rain about', 'Winter: snow on the roads and the lakes are frozen. Drive across them'][G.season], 'season');
}
function sky(dt) {
  G.clock = (G.clock + dt / DAY) % 1;
  if ((G.seasonT += dt) > SEASON) setSeason(G.season + 1);
  const wx = G.wx, b = G.player.surf.biome;
  if ((wx.timer -= dt) < 0) { wx.on = Math.random() < [0.4, 0.14, 0.45, 0.5][G.season]; wx.timer = rnd(35, 80); }
  wx.amount = clamp(wx.amount + (wx.on ? dt : -dt) * 0.3, 0, 1);
  wx.kind = snowyAt(b) ? 'snow' : b === 2 ? 'dust' : 'rain';
}

// ---------- one frame of the world ----------
function update(dt) {
  const P = G.player, up = keys.w || keys.arrowup, dn = keys.s || keys.arrowdown, lf = keys.a || keys.arrowleft, rt = keys.d || keys.arrowright;
  G.t += dt; G.spd0 = speedOf(P); sky(dt);
  for (const c of G.cars) surface(c);
  P.inp = { boost: !!keys.shift && !G.freeze, gas: G.freeze ? 0 : (up ? 1 : 0) - (dn ? 1 : 0), steer: (rt ? 1 : 0) - (lf ? 1 : 0), hb: !!keys[' '] };
  for (const c of G.cars) if (c !== P) c.inp = !c.ai || c.hp <= 0 || G.freeze && c.ai.racer ? null : c.ai.chase ? chase(c, dt) : follow(c, dt);
  let fastest = 0; for (const c of G.cars) fastest = Math.max(fastest, speedOf(c));
  const steps = clamp(Math.ceil(fastest * dt / 3), 1, 8), h = dt / steps;
  for (let k = 0; k < steps; k++) {
    for (const c of G.cars) step(c, h, c.inp);
    for (const c of G.cars) if (c.inp || speedOf(c) > 1) collide(c);
    for (let i = 0; i < G.cars.length; i++) for (let j = i + 1; j < G.cars.length; j++) {
      const a = G.cars[i], b = G.cars[j];
      if (Math.abs(a.x - b.x) > 64 || Math.abs(a.y - b.y) > 64 || a.z > 9 || b.z > 9 || (!a.inp && !b.inp && speedOf(a) < 1 && speedOf(b) < 1)) continue;
      const m = hit(carShape(a), carShape(b));
      if (m) { const jn = bump(a, b, m, 0.3, 0.35); if (jn > 0) crash(a, b, jn, m); }
    }
  }
  const sp = speedOf(P), sf = P.surf;
  G.stats.km += sp * dt / 1000;
  if (sf.road && sp > 20 && P.vel > 0 && sf.near) G.lastRoad = { x: sf.near.x, y: sf.near.y, heading: P.heading };
  // skills: everything flashy you do adds to a chain; keep it going for a bigger multiplier, bank it by not crashing
  const K = G.chain, live = P.hp > 0 && P.z < 4;
  if (live && sp > 70 && Math.abs(P.vl) > 34) skill('Drift', Math.abs(P.vl) * dt * 0.5 * (P.spec.drift || 1));
  if (live && sp > P.spec.top * 0.93) skill(P.boosting > 0 ? 'Boost' : 'Speed', 22 * dt);
  if (live && sf.water && sp > 60) skill('Splash', 30 * dt);
  if (live && sf.rainbow && sp > 60) { skill('Rainbow road', 40 * dt); P.boost = Math.min(1, P.boost + dt * 0.2); }
  for (const c of G.cars) {                                           // a near miss: past another car at speed with a coat of paint to spare
    if (c === P || (c.near -= dt) > 0 || sp < 130) continue;
    const d = Math.hypot(c.x - P.x, c.y - P.y);
    if (d < 34 && d > 17 && Math.hypot(P.vx - c.vx, P.vy - c.vy) > 110) { c.near = 3; skill('Near miss', 70); }
  }
  if (K.score > 0 && ((K.t -= dt) <= 0 || (K.age += dt) > 25)) {             // a chain banks when you ease off, or after 25 seconds whatever happens
    const pay = Math.round(K.score * K.mult / 50); G.stats.drift = Math.max(G.stats.drift, Math.round(K.score * K.mult));
    if (pay >= 5) earn(pay, `${K.list.slice().reverse().join(' + ')}${K.mult > 1 ? ' x' + K.mult : ''}`);
    Object.assign(K, { score: 0, mult: 1, t: 0, age: 0, n: 0, last: '', list: [] });
  }
  P.boost = Math.min(1, P.boost + dt * 0.03);                          // the boost trickles back on its own, and skills fill it fast
  if (P.hp > 0 && P.hp < P.spec.hp && G.t - G.lastHit > 4) { P.hp = Math.min(P.spec.hp, P.hp + 5 * dt); if (P.hp >= P.spec.hp && (P.f || P.r)) repair(P, 1); }   // damage wears off if you keep it clean
  G.zoom = damp(G, 'zoom', (G.cam.mode ? 1.12 : 1) + 0.24 * clamp(sp / 330, 0, 1) + (P.boosting > 0 ? 0.05 : 0), 0.7, dt);              // pull the camera back as you go faster
  effects(dt); fares(dt); police(dt); population(dt);
  for (const fn of hooks.update) fn(dt);
  eachObjNear(P.x, P.y, 420, o => { if (o.fall) { o.fall.t += dt; o.fall.a = 1.45 * Math.min(1, Math.pow(o.fall.t / 0.45, 2)); } });
  const n = [Math.round(P.x / OR_GRID), Math.round(P.y / OR_GRID)], node = orNode(n[0], n[1]), place = orTown(n) && Math.hypot(node.x - P.x, node.y - P.y) < 260 ? placeName(n) : '';
  if (place && place !== G.place) toast('Welcome to ' + place, 'season'); G.place = place;
  // camera: sits behind the car and swings round after it, looking a little way down the road
  const cam = G.cam;
  // The car is held still on the screen and only the look-ahead moves: easing the camera after the car makes the car itself
  // swim about. The view leans the way you are going, further the faster you go, on a spring, so it starts and stops gently
  // and a crash does not throw it. Turning is sprung the same way, and waits while you are in the air or backing up.
  const lead = Math.min(0.34, 150 / (sp + 1)) * (cam.mode ? 1 : 0.55);
  damp(cam, 'lx', P.vx * lead, 0.55, dt); damp(cam, 'ly', P.vy * lead, 0.55, dt);
  cam.x = P.x + cam.lx; cam.y = P.y + cam.ly;
  const turnTo = cam.mode ? 0 : sp > 8 && P.vel > -5 && P.z < 4 ? P.heading + Math.PI / 2 : cam.a;
  cam.at = cam.a + wrap(turnTo - cam.a); damp(cam, 'a', cam.at, cam.mode ? 0.25 : 0.32, dt);
  cam.shake *= Math.exp(-7 * dt); if (cam.shake < 0.6) cam.shake = 0;
  for (const t of G.toasts) t.t -= dt; G.toasts = G.toasts.filter(t => t.t > 0);
  if ((G.saveT += dt) > 6) { G.saveT = 0; persist(); }
  orTrim(P.x, P.y);
  sound.frame({ speed: Math.abs(P.vel), top: P.spec.top, boost: P.boosting > 0, gas: P.hp > 0 ? Math.max(Math.abs(P.inp.gas), P.boosting > 0 ? 1 : 0) : 0, slide: P.sliding && sp > 50 ? clamp((Math.abs(P.vl) - 20) / 90, 0, 1) : 0, road: sf.road, rain: G.wx.kind === 'rain' ? G.wx.amount : 0,
    siren: G.heat >= 1 ? clamp(1 - Math.min(...G.cars.filter(c => c.ai && c.ai.chase).map(c => Math.hypot(c.x - P.x, c.y - P.y)), 600) / 600, 0.15, 1) : 0, horn: G.horn, dead: P.hp <= 0 });
}

// ---------- drawing ----------
const cv = $('scene'), g = cv.getContext('2d'), RS = OR_RS;
// The canvas holds RS pixels to the unit, and everything here still draws in units: every transform set on it is scaled up
// on the way in. Only pictures made at the finer scale (sprites, fine models, the ground) say so, by drawing at 1/RS size.
{ const set = g.setTransform.bind(g); g.setTransform = (a, b, c, d, e, f) => set(a * RS, b * RS, c * RS, d * RS, e * RS, f * RS); }
let light = mkCanvas(cv.width / RS, cv.height / RS), lg = light.getContext('2d');
const glow = (r, gr, b) => { const c = mkCanvas(64, 64), x = c.getContext('2d'), gd = x.createRadialGradient(32, 32, 0, 32, 32, 32); gd.addColorStop(0, `rgba(${r},${gr},${b},1)`); gd.addColorStop(0.4, `rgba(${r},${gr},${b},.45)`); gd.addColorStop(1, `rgba(${r},${gr},${b},0)`); x.fillStyle = gd; x.fillRect(0, 0, 64, 64); return c; };
const GLOW = { warm: glow(255, 214, 150), white: glow(255, 250, 235), red: glow(255, 60, 60), blue: glow(70, 120, 255), cyan: glow(120, 230, 255), pink: glow(255, 150, 240) };
// things that shine at night: [colour, reach of the light on the ground, strength, height of the bright spot]
const SHINE = { ember: ['warm', 40, 0.9, 4], market0: ['warm', 30, 0.7, 8], market1: ['warm', 30, 0.7, 8], market2: ['warm', 30, 0.7, 8], lantern: ['warm', 58, 0.95, 11], crystal: ['cyan', 46, 0.8, 10], crystal_p: ['pink', 46, 0.8, 9], spire: ['cyan', 120, 1, 26], shroom_b: ['cyan', 26, 0.6, 8], bigshroom_b: ['cyan', 64, 0.8, 17], wizard: ['pink', 64, 0.85, 29] };
const CLOUD = (() => { const c = mkCanvas(128, 128), x = c.getContext('2d'), gd = x.createRadialGradient(64, 64, 8, 64, 64, 64); gd.addColorStop(0, 'rgba(52,40,110,.6)'); gd.addColorStop(0.6, 'rgba(52,40,110,.4)'); gd.addColorStop(1, 'rgba(52,40,110,0)'); x.fillStyle = gd; x.fillRect(0, 0, 128, 128); return c; })();
const VIGNETTE = (() => { const c = mkCanvas(96, 96), x = c.getContext('2d'), gd = x.createRadialGradient(48, 48, 26, 48, 48, 68); gd.addColorStop(0, 'rgba(60,30,90,0)'); gd.addColorStop(1, 'rgba(60,30,90,.24)'); x.fillStyle = gd; x.fillRect(0, 0, 96, 96); return c; })();
const SMOKY = new Set(['cottage', 'plum', 'slate', 'logcabin', 'lodge', 'slogcabin', 'slodge']);
const CONE = (() => { const c = mkCanvas(128, 96), x = c.getContext('2d'), gd = x.createRadialGradient(0, 48, 4, 0, 48, 128); gd.addColorStop(0, 'rgba(255,246,214,1)'); gd.addColorStop(0.5, 'rgba(255,246,214,.5)'); gd.addColorStop(1, 'rgba(255,246,214,0)');
  x.fillStyle = gd; x.beginPath(); x.moveTo(0, 44); x.lineTo(128, 6); x.lineTo(128, 90); x.lineTo(0, 52); x.fill(); return c; })();
const FLAKES = Array.from({ length: 150 }, () => ({ x: Math.random(), y: Math.random(), s: rnd(0.5, 1.5) }));
let px = Math.round;                                                  // where a thing lands on screen: on a pixel, unless the view is turned (see render)
function drawStack(m, x, y, rot, lean) {
  m = orHi(m) || m;                                                   // the fine model once it is ready
  const R = m.rs || 1, lx = lean ? lean[0] / R : 0, ly = lean ? lean[1] / R : 0, lk = lean ? lean[2] : 1, lift = LIFT / R, sub = lean ? Math.min(4, Math.max(1, Math.ceil(Math.hypot(lx, ly) * RS))) : 1;
  const S = orLit(m, rot);
  for (let i = 0; i < m.H; i++) for (let s = 0; s < sub; s++) {
    g.setTransform(1, 0, 0, SQ, px(x + (i + s / sub) * lx), px(y - (i + s / sub) * (lift * lk - ly)));
    g.rotate(rot); if (R > 1) g.scale(1 / R, 1 / R); orSlice(g, S, m, i);
  }
}
// Plants and rocks never move, so each is stacked once per season and per 1/64 of a turn into a single picture (with its
// shadow) and drawn from then on with one drawImage instead of twenty. Cars, buildings and falling things stay live stacks.
// Sprites are measured in the model's own pixels; `rs` says how many of those go to a unit, and cx, cy are in units.
const SPRITES = new Map(), turnsOf = m => m.W * m.L * m.H > 20000 ? 32 : 64, turnOf = (rot, T) => ((Math.round(rot / TAU * T) % T) + T) % T;
let spriteDue = 0, frameNo = 0;
// Every picture lives on one of a few big sheets, packed in rows, rather than on a canvas of its own. When the sheets are
// full the oldest is wiped and used again; whatever was on it is stacked afresh if it is ever wanted.
const PAGES = [], PAGE = 2048, scratch = mkCanvas(64, 64), sx = scratch.getContext('2d');
function pageRoom(w, h) {
  w += 2; h += 2; let p = PAGES[PAGES.length - 1];
  if (p && p.x + w > PAGE) { p.x = 0; p.y += p.row; p.row = 0; }
  if (!p || p.y + h > PAGE) {
    const old = PAGES.length >= 10 ? PAGES.shift() : null;
    if (old) { for (const [set, i] of old.refs) set[i] = undefined; old.g.setTransform(1, 0, 0, 1, 0, 0); old.g.clearRect(0, 0, PAGE, PAGE); }
    const c = old ? old.c : mkCanvas(PAGE, PAGE); p = { c, g: old ? old.g : c.getContext('2d'), x: 0, y: 0, row: 0, refs: [] }; p.g.imageSmoothingEnabled = false; PAGES.push(p);
  }
  const at = { p, x: p.x + 1, y: p.y + 1 }; p.x += w; p.row = Math.max(p.row, h); return at;
}
// A shadow is the thing itself laid over on the ground away from the sun: every slice slid a little further than the one
// below. So a tall tree throws a long shadow and a bush a short one, each in its own shape. Drawn on the scratch canvas.
const SUN = [0.55, 0.24];
function shadowOf(m, a) {
  const S = orLit(m, a), D = Math.ceil(Math.hypot(m.W, m.L)) + 4, w = D + Math.ceil(m.H * SUN[0]) + 2, h = Math.ceil(D * SQ + m.H * SUN[1]) + 4, cx = D / 2 | 0, cy = Math.ceil(D * SQ / 2) + 1;
  if (scratch.width < w || scratch.height < h) { scratch.width = Math.max(scratch.width, w); scratch.height = Math.max(scratch.height, h); }
  sx.setTransform(1, 0, 0, 1, 0, 0); sx.globalCompositeOperation = 'source-over'; sx.clearRect(0, 0, w, h); sx.imageSmoothingEnabled = false;
  for (let k = 0; k < m.H; k++) { sx.setTransform(1, 0, 0, SQ, cx + Math.round(k * SUN[0]), cy + Math.round(k * SUN[1])); sx.rotate(a); orSlice(sx, S, m, k); }
  sx.setTransform(1, 0, 0, 1, 0, 0); sx.globalCompositeOperation = 'source-in'; sx.fillStyle = '#1c2440'; sx.fillRect(0, 0, w, h);
  return { w, h, cx, cy };
}
// Nothing that stands still is stacked more than once: each model is stacked per season and per turn into a single picture
// (with its shadow) and drawn from then on with one drawImage. Fine models take a while to stack, so only a few ms of that
// is done per frame; until its picture is ready a thing shows the nearest turn it has, or its coarse model.
// Pictures are measured in the model's own pixels; cx, cy, w and h are in units.
function sprite(m0, rot) {
  const m = orHi(m0) || m0, T = turnsOf(m), i = turnOf(rot, T); let set = SPRITES.get(m);
  if (!set) SPRITES.set(m, set = []);
  if (set[i]) return set[i];
  if (m.rs && performance.now() > spriteDue) { for (let d = 1; d <= 3; d++) { const near = set[(i + d) % T] || set[(i - d + T) % T]; if (near) return near; } return sprite1(m.lo, rot); }
  return sprite1(m, rot);
}
function sprite1(m, rot) {
  const T = turnsOf(m), i = turnOf(rot, T), R = m.rs || 1; let set = SPRITES.get(m);
  if (!set) SPRITES.set(m, set = []);
  if (set[i]) return set[i];
  const a = i / T * TAU, sh = shadowOf(m, a), D = Math.ceil(Math.hypot(m.W, m.L)) + 6, h0 = Math.ceil(D * SQ + m.H * LIFT) + 4, w = D + Math.ceil(m.H * SUN[0]), h = h0 + Math.ceil(m.H * SUN[1]), cx = D / 2 | 0, cy = h0 - Math.ceil(D * SQ / 2) - 2;
  const at = pageRoom(w, h), x = at.p.g, S = orLit(m, a);
  x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.beginPath(); x.rect(at.x, at.y, w, h); x.clip();
  x.globalAlpha = 0.42; x.drawImage(scratch, 0, 0, sh.w, sh.h, at.x + cx - sh.cx, at.y + cy - sh.cy, sh.w, sh.h); x.globalAlpha = 1;
  for (let k = 0; k < m.H; k++) { x.setTransform(1, 0, 0, SQ, at.x + cx, at.y + Math.round(cy - k * LIFT)); x.rotate(a); orSlice(x, S, m, k); }
  x.restore();
  at.p.refs.push([set, i]);
  return set[i] = { c: at.p.c, sx: at.x, sy: at.y, sw: w, sh: h, cx: cx / R, cy: cy / R, w: w / R, h: h / R };
}
// Ease obj[key] towards `to`, arriving in about T seconds: a critically damped spring (it keeps its speed in obj[key + 'V']),
// so unlike a plain blend it starts gently as well as stopping gently, and gives the same motion at any frame rate.
function damp(obj, key, to, T, dt) {
  const w = 2 / T, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), d = (obj[key] || 0) - to, v = obj[key + 'V'] || 0, t = (v + w * d) * dt;
  obj[key + 'V'] = (v - w * t) * e; return obj[key] = to + (d + t) * e;
}
// Ground waiting to be painted, nearest the camera first, for a few ms a frame. Ground left far behind is let go.
const painting = [];
function paintWork(ms) {
  const t = performance.now(), d = k => Math.hypot(k.x + CH / 2 - G.cam.x, k.y + CH / 2 - G.cam.y);
  if (painting.length > 1) painting.sort((a, b) => d(a[0]) - d(b[0]));
  while (painting.length && performance.now() - t < ms) if (painting[0][1].next().done) painting.shift();
  if (frameNo % 90 === 0) for (const k of orChunks.values()) if (k.ground && d(k) > 1100) { k.ground = null; k.gv = -1; }
}
function resize() {
  // More pixels across the same screen is a wider view. The canvas only comes in steps, so it is made a little bigger than the
  // view and the middle of it is shown (G.vw by G.vh px, as fractions): the zoom then glides instead of ticking over.
  const vw = G.vw = 640 * G.zoom, vh = G.vh = clamp(vw * innerHeight / innerWidth, 300, 720), W = Math.ceil((vw + 2) / 8) * 8, H = Math.ceil((vh + 2) / 2) * 2;
  if (cv.width !== W * RS || cv.height !== H * RS) { cv.width = W * RS; cv.height = H * RS; }
  if (light.width !== W || light.height !== H) { light.width = W; light.height = H; }
  g.imageSmoothingEnabled = false;
}
function render() {
  // Shake is a short sway rather than noise: whole pixels here, the fraction left over through the same slide as the camera's (below). The camera itself is held to the pixel grid as
  // well: every object is rounded to a pixel on its own, so a camera between two pixels makes them tick over one at a time.
  const W = cv.width / RS, H = cv.height / RS, C0 = G.cam, P = G.player, sh = Math.min(3, C0.shake * 0.5), shx = Math.sin(G.t * 34) * sh, shy = Math.cos(G.t * 27) * sh * 0.7, ax = W / 2 + Math.round(shx), ay = (H * (C0.mode ? 0.5 : 0.64) | 0) + Math.round(shy);
  const ca = Math.abs(C0.a) < 2e-3 ? 0 : C0.a, c = Math.cos(-ca), s = Math.sin(-ca), ut = C0.x * c - C0.y * s, vt = (C0.x * s + C0.y * c) * SQ, snap = v => Math.round(v * RS) / RS, cu = snap(ut), cw = snap(vt) / SQ;
  // A turned view cannot sit on the pixel grid: hard pixels crawl as it swings. So the chase camera draws filtered and between pixels instead.
  const turned = ca !== 0, cam = turned ? { x: C0.x, y: C0.y, a: ca, mode: C0.mode } : { x: cu * c + cw * s, y: cw * c - cu * s, a: ca, mode: C0.mode };
  // Held to the grid, the view would scroll in uneven whole steps. So the fraction it was rounded by is kept, and the finished picture
  // is slid by it when shown (fx.js, or the canvas's own transform); things that move are drawn between pixels, as they do not share it.
  const shift = [(turned ? 0 : ut - cu) + Math.round(shx) - shx, (turned ? 0 : vt - snap(vt)) + Math.round(shy) - shy], exact = v => v, crisp = live => { px = turned || live ? exact : snap; g.imageSmoothingEnabled = turned || live; };
  crisp(false);
  const scr = (x, y) => { const dx = x - cam.x, dy = y - cam.y; return [ax + dx * c - dy * s, ay + (dx * s + dy * c) * SQ, dx * s + dy * c]; };
  frameNo++; spriteDue = performance.now() + 5;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.fillStyle = '#1b1e26'; g.fillRect(0, 0, W, H);
  const ground = () => { g.setTransform(1, 0, 0, 1, 0, 0); g.translate(ax, ay); g.scale(1, SQ); g.rotate(-cam.a); g.translate(-cam.x, -cam.y); };
  ground();
  const R = Math.hypot(W / 2, Math.max(ay, H - ay) / SQ) + 12, vis = []; let budget = 1;
  for (let cy = Math.floor((cam.y - R - 200) / CH); cy <= Math.floor((cam.y + R + 200) / CH); cy++) for (let cx = Math.floor((cam.x - R - 200) / CH); cx <= Math.floor((cam.x + R + 200) / CH); cx++) {
    const k = orChunk(cx, cy), seen = k.x < cam.x + R && k.x + CH > cam.x - R && k.y < cam.y + R && k.y + CH > cam.y - R;
    if (!k.lat && budget > 0) { budget--; k.lat = orLattice(k); }           // one piece of groundwork a frame, ahead of where you are looking
    if (k.gv !== G.season && !k.pj && (k.lat || seen)) painting.push([k, k.pj = orPaintJob(k, G.season)]);   // painted a little each frame (paintWork), so a new season sweeps in
    if (seen && !k.ground && k.pj) for (const step of k.pj);         // unless it is already in view with nothing to show
    if (!seen || !k.ground) continue;
    g.drawImage(k.ground, k.x, k.y, k.ground.width / RS, k.ground.height / RS);
    for (const o of k.objs) {
      if (!o.kind) continue;
      const p = scr(o.x, o.y), m = orLookS(o.kind, G.season, o.s), far = 14 + m.W;
      if (p[0] < -far || p[0] > W + far || p[1] < -far || p[1] > H + far + m.H * LIFT) continue;
      vis.push({ p, m, rot: o.rot - cam.a, fall: o.fall, o });
    }
  }
  // cloud shadows drift over the land, and the water glitters
  if (!G.fxOn) for (let i = 0; i < 7; i++) {                          // (the shader layer draws softer ones of its own)
    const T = 1700, x = ((orHash(i, 1, 95) * T + G.t * 16 - cam.x) % T + T) % T - T / 2 + cam.x, y = ((orHash(i, 2, 95) * T + G.t * 6 - cam.y) % T + T) % T - T / 2 + cam.y, w = 320 + orHash(i, 3, 95) * 280;
    g.globalAlpha = 0.36; g.drawImage(CLOUD, x - w / 2, y - w * 0.35, w, w * 0.7);
  }
  if (G.season < 3) { g.fillStyle = '#fff';
    for (let gy = Math.floor((cam.y - R) / 56); gy <= (cam.y + R) / 56; gy++) for (let gx = Math.floor((cam.x - R) / 56); gx <= (cam.x + R) / 56; gx++) {
      const hs = orHash(gx, gy, 96), tw = Math.sin(G.t * 2.4 + hs * 40); if (tw < 0.84) continue;
      const x = (gx + orHash(gx, gy, 97)) * 56, y = (gy + hs) * 56; if (orBiome(x, y) !== 5) continue;
      g.globalAlpha = (tw - 0.84) * 6; g.fillRect(x - 2, y, 5, 1); g.fillRect(x, y - 3, 1, 7);
    } }
  g.globalAlpha = 1;
  // job markers lie on the ground
  const ring = (x, y, r, col, dash) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.lineWidth = 3; g.strokeStyle = col; g.setLineDash(dash); g.lineDashOffset = -G.t * 20; g.stroke(); g.setLineDash([]); };
  for (const fn of hooks.ground) fn(g, ring);
  for (const w of G.waiting) if (!G.fare && !G.racing) ring(w.x, w.y, 30 + Math.sin(G.t * 4) * 2, 'rgba(255,207,92,.9)', [8, 6]);
  if (G.fare) { ring(G.fare.x, G.fare.y, 44, 'rgba(120,255,150,.95)', [10, 6]); g.fillStyle = 'rgba(120,255,150,.16)'; g.beginPath(); g.arc(G.fare.x, G.fare.y, 44, 0, TAU); g.fill(); }
  for (const car of G.cars) { const p = scr(car.x, car.y); if (p[0] > -40 && p[0] < W + 40 && p[1] > -40 && p[1] < H + 50) vis.push({ p, m: modelOf(car), rot: car.heading - Math.PI / 2 - cam.a, car }); }
  for (const w of G.waiting) { const p = scr(w.x, w.y); if (p[0] > -20 && p[0] < W + 20 && p[1] > -20 && p[1] < H + 30) vis.push({ p, m: orModel('walker' + w.look + ((G.t * 2 + w.t | 0) & 1 && G.fare == null ? 'b' : '')), rot: w.rot - cam.a, ped: w }); }
  for (const fn of hooks.vis) fn(vis, scr, W, H);
  vis.sort((a, b) => a.p[2] - b.p[2]);
  g.globalAlpha = 0.42;
  for (const v of vis) {                                               // shadows of whatever is stacked live: cars, creatures, things falling over
    if (v.flat = v.o && !v.fall && !v.o.float) continue;
    const m = orHi(v.m) || v.m, R = m.rs || 1; crisp(true);
    g.setTransform(1, 0, 0, SQ, px(v.p[0] + 3), px(v.p[1] + 2 * SQ)); g.rotate(v.rot); if (R > 1) g.scale(1 / R, 1 / R); g.drawImage(m.shadow, -m.W / 2, -m.L / 2);
  }
  g.globalAlpha = 1;
  for (const v of vis) {
    if (v.flat) { const sp = sprite(v.m, v.rot); crisp(false); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(sp.c, sp.sx, sp.sy, sp.sw, sp.sh, px(v.p[0]) - sp.cx, px(v.p[1]) - sp.cy, sp.w, sp.h); continue; }
    const f = v.fall, k = f ? Math.sin(f.a) : 0; crisp(true); drawStack(v.m, v.p[0], v.p[1] - (v.car ? v.car.z * LIFT : v.o && v.o.float ? (v.o.float + Math.sin(G.t * 1.1 + v.o.x) * 2.5) * LIFT : (v.lift || 0) * LIFT), v.rot, f ? [(f.dx * c - f.dy * s) * k, (f.dx * s + f.dy * c) * SQ * k, Math.cos(f.a)] : null);
  }
  g.setTransform(1, 0, 0, 1, 0, 0); crisp(true);
  for (const p of G.parts) { const q = scr(p.x, p.y), a = p.life / p.max; g.globalAlpha = Math.min(1, a * 1.6) * 0.8; g.fillStyle = p.col; const sz = p.size * (p.grav ? 1 : 1 + (1 - a) * 1.6); g.fillRect(q[0] - sz / 2, q[1] - p.z * LIFT - sz / 2, sz, sz); }
  g.globalAlpha = 1;
  { const S = G.ship, q = S && scr(S.x, S.y);                          // the airship sails over everything, its shadow on the ground far below
    if (q && q[0] > -80 && q[0] < W + 80 && q[1] > -60 && q[1] < H + 160) { const m = orModel(S.kind || 'airship'), rot = S.a - Math.PI / 2 - cam.a;
      g.globalAlpha = 0.22; g.setTransform(1.15, 0, 0, 1.15 * SQ, q[0] + 6, q[1] + 6); g.rotate(rot); g.drawImage(m.shadow, -m.W / 2, -m.L / 2); g.globalAlpha = 1;
      drawStack(m, q[0], q[1] - (96 + Math.sin(G.t * 0.8) * 4) * LIFT, rot); g.setTransform(1, 0, 0, 1, 0, 0); } }
  crisp(false);
  if (!G.fare && !G.racing) for (const w of G.waiting) { const q = scr(w.x, w.y), y = q[1] - 24 - Math.abs(Math.sin(G.t * 3 + w.t)) * 5; g.fillStyle = '#ffcf5c'; g.beginPath(); g.moveTo(q[0] - 5, y - 7); g.lineTo(q[0] + 5, y - 7); g.lineTo(q[0], y); g.fill(); }
  if (G.fare) { const q = scr(G.fare.x, G.fare.y), gd = g.createLinearGradient(0, q[1] - 90, 0, q[1]); gd.addColorStop(0, 'rgba(120,255,150,0)'); gd.addColorStop(1, 'rgba(120,255,150,.55)'); g.fillStyle = gd; g.fillRect(q[0] - 4, q[1] - 90, 8, 90); }

  // light: fill a second canvas with the colour of the sky, add every lamp and headlight to it, then multiply the picture by it
  const amb = ambient(), night = clamp((205 - (amb[0] + amb[1] + amb[2]) / 3) / 140, 0, 1);
  if (night > 0.02 || G.wx.amount > 0.02) {
    lg.setTransform(1, 0, 0, 1, 0, 0); lg.globalCompositeOperation = 'source-over'; lg.globalAlpha = 1; lg.fillStyle = `rgb(${amb[0] | 0},${amb[1] | 0},${amb[2] | 0})`; lg.fillRect(0, 0, W, H);
    if (night > 0.05) {
      lg.globalCompositeOperation = 'lighter';
      const spot = (img, x, y, r, a) => { lg.globalAlpha = a; lg.drawImage(img, x - r, y - r * SQ, r * 2, r * 2 * SQ); };
      for (const v of vis) {
        if (v.car) {
          if (v.car.hp <= 0) continue;
          const hd = v.car.heading - cam.a, len = v.car.fp.hl, nx = v.p[0] + Math.cos(hd) * (len - 2), ny = v.p[1] + Math.sin(hd) * (len - 2) * SQ;
          lg.setTransform(1, 0, 0, SQ, nx, ny - 3); lg.rotate(hd); lg.globalAlpha = night * 0.85; lg.drawImage(CONE, 0, -48); lg.setTransform(1, 0, 0, 1, 0, 0);
          spot(GLOW.red, v.p[0] - Math.cos(hd) * len, v.p[1] - Math.sin(hd) * len * SQ, 14, night * 0.6);
          if (v.car.spec.siren && v.car.ai && v.car.ai.chase) spot((G.t * 5 | 0) & 1 ? GLOW.red : GLOW.blue, v.p[0], v.p[1] - 6, 70, 0.9);
        } else if (v.o && !v.o.ghost && SHINE[v.o.kind]) { const q = SHINE[v.o.kind]; spot(GLOW[q[0]], v.p[0], v.p[1], q[1], night * q[2]); }
        else if (v.o && v.o.kind === 'lighthouse') { lg.setTransform(2.4, 0, 0, 2.4 * SQ, v.p[0], v.p[1] - 38 * LIFT); lg.rotate(G.t * 0.9); lg.globalAlpha = night; lg.drawImage(CONE, 0, -48); lg.setTransform(1, 0, 0, 1, 0, 0); spot(GLOW.warm, v.p[0], v.p[1], 50, night * 0.7); }
        else if (v.o && (OR_BUILDINGS[v.o.kind] || OR_BUILDINGS[v.o.kind.slice(1)])) spot(GLOW.warm, v.p[0], v.p[1] - 4, 34, night * 0.5);   // lit windows
      }
    }
    g.globalCompositeOperation = 'multiply'; g.drawImage(light, 0, 0); g.globalCompositeOperation = 'source-over';
    if (night > 0.05) { g.globalCompositeOperation = 'lighter';
      for (const v of vis) {
        if (v.o && !v.o.ghost && SHINE[v.o.kind]) { const q = SHINE[v.o.kind], r = q[1] > 100 ? 16 : 8; g.globalAlpha = night * 0.9; g.drawImage(GLOW[q[0]], v.p[0] - r, v.p[1] - q[3] * LIFT - r, r * 2, r * 2); }
        else if (v.o && v.o.kind === 'lighthouse') { g.globalAlpha = night; g.drawImage(GLOW.white, v.p[0] - 14, v.p[1] - 38 * LIFT - 14, 28, 28); }
        else if (v.car && v.car.spec.siren && v.car.ai && v.car.ai.chase) { g.globalAlpha = 0.9; g.drawImage((G.t * 5 | 0) & 1 ? GLOW.red : GLOW.blue, v.p[0] - 10, v.p[1] - 8 * LIFT - 10, 20, 20); }
      }
      for (const p of G.parts) if (p.glow) { const q = scr(p.x, p.y), r = p.size * 3; g.globalAlpha = night * Math.min(1, p.life / p.max * 2); g.drawImage(GLOW[p.glow], q[0] - r, q[1] - p.z * LIFT - r, r * 2, r * 2); }   // lanterns let go into the night, wisps, fallen stars
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
  } else for (const v of vis) if (v.car && v.car.spec.siren && v.car.ai && v.car.ai.chase) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.8; g.drawImage((G.t * 5 | 0) & 1 ? GLOW.red : GLOW.blue, v.p[0] - 12, v.p[1] - 8 * LIFT - 12, 24, 24); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }

  // the air itself: a wash of warm light, soft dark corners, and whatever is drifting on the breeze
  { const gd = g.createLinearGradient(0, 0, W, H); gd.addColorStop(0, 'rgba(255,214,170,.3)'); gd.addColorStop(1, 'rgba(150,190,255,.26)'); g.globalCompositeOperation = 'soft-light'; g.fillStyle = gd; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; }
  g.drawImage(VIGNETTE, 0, 0, W, H);
  if (G.wx.amount < 0.3) for (let i = 0; i < 44; i++) {
    const f = FLAKES[i], t = G.t;
    if (night > 0.5) {                                                // fireflies
      const a = Math.max(0, Math.sin(t * 1.7 * f.s + i * 3)); if (a < 0.1) continue;
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = a * 0.9; g.drawImage(i & 3 ? GLOW.warm : GLOW.cyan, (f.x + Math.sin(t * 0.3 * f.s + i) * 0.03) * W - 4, (f.y + Math.cos(t * 0.25 * f.s + i * 2) * 0.04) * H - 4, 8, 8); g.globalCompositeOperation = 'source-over';
    } else {                                                          // petals in spring, pollen in summer, leaves in autumn, glints of frost in winter
      const x = ((f.x + t * 0.02 * f.s + Math.sin(t * f.s + i) * 0.012) % 1) * W, y = ((f.y + t * (G.season === 1 ? 0.008 : 0.035) * f.s) % 1) * H;
      g.globalAlpha = G.season === 3 ? Math.max(0, Math.sin(t * 3 * f.s + i)) * 0.8 : G.season === 1 ? 0.45 : 0.8;
      g.fillStyle = [i & 1 ? '#ffc4dc' : '#ffffff', '#fff8c8', i & 1 ? '#f08a3a' : '#e8c040', '#ffffff'][G.season]; g.fillRect(x | 0, y | 0, G.season === 1 ? 1 : 2, G.season === 2 ? 2 : 1);
    }
  }
  g.globalAlpha = 1;
  // weather falls in front of everything
  const wx = G.wx.amount;
  if (wx > 0.02) {
    const kind = G.wx.kind, n = FLAKES.length * wx | 0, t = G.t;
    if (kind === 'dust') { g.fillStyle = `rgba(214,170,100,${0.2 * wx})`; g.fillRect(0, 0, W, H); }
    g.strokeStyle = kind === 'rain' ? 'rgba(200,222,255,.55)' : 'rgba(226,190,130,.6)'; g.fillStyle = '#fff'; g.lineWidth = 1; g.beginPath();
    for (let i = 0; i < n; i++) {
      const f = FLAKES[i];
      if (kind === 'snow') { const x = ((f.x + Math.sin(t * f.s + i) * 0.01 + t * 0.01 * f.s) % 1) * W, y = ((f.y + t * 0.09 * f.s) % 1) * H; g.fillRect(x | 0, y | 0, f.s > 1 ? 2 : 1, f.s > 1 ? 2 : 1); }
      else if (kind === 'rain') { const x = ((f.x + 1 - (t * 0.25 * f.s) % 1) % 1) * W, y = ((f.y + t * 1.5 * f.s) % 1) * H; g.moveTo(x, y); g.lineTo(x - 2, y + 9); }
      else { const x = ((f.x + t * 0.8 * f.s) % 1) * W, y = ((f.y + t * 0.05) % 1) * H; g.moveTo(x, y); g.lineTo(x + 12, y + 1); }
    }
    g.stroke();
  }
  const fast = clamp((speedOf(P) / P.spec.top - 0.72) / 0.4, 0, 1) + (P.boosting > 0 ? 0.5 : 0);
  if (fast > 0.02) {                                // speed lines down the edges of the screen
    g.strokeStyle = '#fff'; g.lineWidth = 1;
    for (let i = 0; i < 18; i++) { const x = (i & 1 ? W - 1 : 1) + (i & 1 ? -1 : 1) * orHash(i, 1, 90) * W * 0.3, y = (orHash(i, 2, 90) + G.t * (1.6 + orHash(i, 3, 90))) % 1 * (H + 60) - 60; g.globalAlpha = fast * 0.3 * (1 - orHash(i, 1, 90)); g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 30 + fast * 40); g.stroke(); }
    g.globalAlpha = 1;
  }
  hudCanvas(W, H, scr);
  const mr = Math.round(44 * G.vw / 640); G.view = { W, H, vw: G.vw, vh: G.vh, ax, ay, cam, shift, night, scr, mr, mx: Math.round((W + G.vw) / 2) - mr - 8, my: Math.round((H + G.vh) / 2) - mr - 8 };   // for the shader layer
}
// Arrows to the job, and a small map that turns with the camera.
function hudCanvas(W, H, scr) {
  const P = G.player, cam = G.cam, c = Math.cos(-cam.a), s = Math.sin(-cam.a);
  const target = hooks.target && hooks.target() || (G.fare ? [G.fare, '#78ff96'] : G.waiting.length && G.fareCool < 0 ? [G.waiting.reduce((a, b) => Math.hypot(a.x - P.x, a.y - P.y) < Math.hypot(b.x - P.x, b.y - P.y) ? a : b), '#ffcf5c'] : null);
  if (target) {
    const q = scr(target[0].x, target[0].y), m = 32;
    if (q[0] < m || q[0] > W - m || q[1] < m || q[1] > H - m) {
      const dx = q[0] - W / 2, dy = q[1] - H / 2, k = Math.min((W / 2 - m) / Math.abs(dx || 1), (H / 2 - m) / Math.abs(dy || 1)), x = W / 2 + dx * k, y = H / 2 + dy * k, a = Math.atan2(dy, dx);
      g.setTransform(1, 0, 0, 1, x, y); g.rotate(a); g.fillStyle = target[1]; g.strokeStyle = '#14151c'; g.lineWidth = 2; g.beginPath(); g.moveTo(10, 0); g.lineTo(-6, -7); g.lineTo(-2, 0); g.lineTo(-6, 7); g.closePath(); g.stroke(); g.fill(); g.setTransform(1, 0, 0, 1, 0, 0);
    }
  }
  const mr = Math.round(44 * G.vw / 640), mx = Math.round((W + G.vw) / 2) - mr - 8, my = Math.round((H + G.vh) / 2) - mr - 8, k = 0.075 * G.vw / 640, cell = mr / 5.5;
  const mapXY = (x, y) => { const dx = (x - P.x) * k, dy = (y - P.y) * k; return [mx + dx * c - dy * s, my + dx * s + dy * c]; };
  g.save(); g.beginPath(); g.arc(mx, my, mr, 0, TAU); g.clip();
  for (let j = -6; j < 6; j++) for (let i = -6; i < 6; i++) {         // the land under the map: undo the camera's turn to find what is there
    const rx = (i + 0.5) * cell, ry = (j + 0.5) * cell, wx = P.x + (rx * c + ry * s) / k, wy = P.y + (-rx * s + ry * c) / k;
    g.fillStyle = '#' + OR_GROUND[orBiome(wx, wy)][G.season].toString(16).padStart(6, '0'); g.fillRect(mx + i * cell, my + j * cell, cell, cell);
  }
  g.fillStyle = 'rgba(16,18,26,.35)'; g.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
  const gx = Math.round(P.x / OR_GRID), gy = Math.round(P.y / OR_GRID);
  for (let t = 0; t < 3; t++) {                                       // tracks thin and brown, roads white, highways thick and yellow
    g.strokeStyle = ['#b08a5a', '#f4f1e6', '#ffd257'][t]; g.lineWidth = [1, 1.5, 2.6][t]; g.beginPath();
    for (let iy = gy - 2; iy <= gy + 1; iy++) for (let ix = gx - 2; ix <= gx + 1; ix++) for (let d = 0; d < 2; d++) {
      const e = orEdge(ix, iy, d); if (!e || e.type !== t) continue;
      for (let i = 0; i < e.pts.length; i += 4) { const q = mapXY(e.pts[i].x, e.pts[i].y); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }
      const q = mapXY(e.pts[e.pts.length - 1].x, e.pts[e.pts.length - 1].y); g.lineTo(q[0], q[1]);
    }
    g.stroke();
  }
  const dot = (x, y, col, r) => { const q = mapXY(x, y), d = Math.hypot(q[0] - mx, q[1] - my), u = d > mr - 3 ? (mr - 3) / d : 1; g.fillStyle = col; g.beginPath(); g.arc(mx + (q[0] - mx) * u, my + (q[1] - my) * u, r, 0, TAU); g.fill(); };
  for (const fn of hooks.map) fn(g, mapXY, dot);
  if (!G.fare && !G.racing) for (const w of G.waiting) dot(w.x, w.y, '#ffcf5c', 2.5);
  if (G.fare) dot(G.fare.x, G.fare.y, '#78ff96', 3.5);
  for (const car of G.cars) if (car.spec.siren && car.ai) dot(car.x, car.y, car.ai.chase && (G.t * 5 | 0) & 1 ? '#ff4050' : '#5a8cff', 2.5);
  g.restore();
  const hd = P.heading - cam.a;
  g.setTransform(1, 0, 0, 1, mx, my); g.rotate(hd); g.fillStyle = '#fff'; g.strokeStyle = '#14151c'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(6, 0); g.lineTo(-4, -4); g.lineTo(-4, 4); g.closePath(); g.stroke(); g.fill(); g.setTransform(1, 0, 0, 1, 0, 0);
  g.strokeStyle = 'rgba(244,241,230,.7)'; g.lineWidth = 2; g.beginPath(); g.arc(mx, my, mr, 0, TAU); g.stroke();
}

// ---------- the panels round the picture ----------
const setText = (id, t) => { const e = $(id); if (e.textContent !== t) e.textContent = t; };
const setHtml = (id, t) => { const e = $(id); if (e._h !== t) { e._h = t; e.innerHTML = t; } };
function hud() {
  const P = G.player, sp = speedOf(P), hp = P.hp / P.spec.hp, F = G.fare;
  setText('cash', '$' + Math.round(G.cash).toLocaleString('en-US')); setText('carname', P.spec.name);
  setText('speed', String(Math.round(sp * KMH)));
  $('hp').style.width = Math.round(hp * 100) + '%'; $('hp').style.background = hp > 0.5 ? '#78ff96' : hp > 0.25 ? '#ffcf5c' : '#ff5a5a';
  const hr = Math.floor(G.clock * 24), mn = Math.floor(G.clock * 24 * 60) % 60, wx = G.wx.amount > 0.3 ? { rain: 'Rain', snow: 'Snow', dust: 'Dust storm' }[G.wx.kind] : 'Clear';
  setText('info', `${OR_SEASONS[G.season]} · ${String(hr).padStart(2, '0')}:${String(mn - mn % 10).padStart(2, '0')} · ${wx} · ${G.place || orBiomeName(P.x, P.y)}`);
  const stars = Math.floor(G.heat);
  setHtml('heat', stars ? '<b>' + '★'.repeat(stars) + '</b>' + '☆'.repeat(5 - stars) + (G.bust > 0.3 ? ' <i>BUSTED IN ' + Math.max(0, 2.2 - G.bust).toFixed(1) + '</i>' : G.evade > 1 ? ' <i>losing them…</i>' : '') : '');
  setHtml('job', hooks.job && hooks.job() || (F ? `<b>${F.name}</b> ${Math.round(Math.hypot(F.x - P.x, F.y - P.y))} m<br>Fare $${F.pay} · tip $${fareTip(F)}` : P.hp <= 0 ? 'Engine dead. <b>R</b> calls a tow truck'
    : G.waiting.length ? 'Stop beside a waving passenger to take a fare' : ''));
  setText('drift', G.banner || (G.chain.score > 15 ? `${G.chain.list.slice().reverse().join(' + ').toUpperCase()}  ${Math.round(G.chain.score)}${G.chain.mult > 1 ? ' x' + G.chain.mult : ''}` : ''));
  $('boost').style.width = Math.round(P.boost * 100) + '%';
  setHtml('toasts', G.toasts.map(t => `<div class="${t.kind}" style="opacity:${Math.min(1, t.t).toFixed(2)}">${t.text}</div>`).join(''));
}
function garage(open) {
  const P = G.player, el = $('garage');
  if (open && (speedOf(P) > 8 || G.heat >= 1)) return toast(G.heat >= 1 ? 'Lose the police first' : 'Stop the car to open the garage', 'bad');
  G.paused = open; el.classList.toggle('open', open);
  if (!open) return persist();
  const bar = (label, v) => `<span>${label}</span><i><b style="width:${Math.round(clamp(v, 0.08, 1) * 100)}%"></b></i>`, cost = repairCost(P);
  el.innerHTML = `<div class="sheet"><header><h2>Garage</h2><span class="money">$${Math.round(G.cash).toLocaleString('en-US')}</span></header>
    <div class="cars">${CARS.map(k => { const own = G.owned.includes(k.id), cur = P.spec === k;
      return `<div class="car${cur ? ' cur' : ''}"><canvas width="72" height="56" data-thumb="${k.id}"></canvas><h3>${k.name}</h3><p>${k.blurb}</p>
        <div class="bars">${bar('Speed', k.top / TOP)}${bar('Power', k.accel / POWER)}${bar('Grip', k.grip / 1.22)}${bar('Off-road', k.off)}${bar('Armour', k.hp / 200)}</div>
        <button data-car="${k.id}"${cur || (!own && G.cash < k.price) ? ' disabled' : ''}>${cur ? 'Driving' : own ? 'Drive' : 'Buy $' + k.price.toLocaleString('en-US')}</button></div>`; }).join('')}</div>
    <div class="row"><span>Paint ($${PAINT_PRICE})</span>${OR_PAINTS.map((p, i) => `<button class="sw${P.paint === i ? ' on' : ''}" data-paint="${i}" title="${p[0]}" style="background:#${p[1].toString(16).padStart(6, '0')}"></button>`).join('')}</div>
    <div class="row"><button data-repair${cost && G.cash > 0 ? '' : ' disabled'}>${cost ? 'Repair $' + Math.min(cost, Math.floor(G.cash)) : 'No damage'}</button>
      <span class="stat">Fares ${G.stats.fares} · Best drift ${G.stats.drift} · Escapes ${G.stats.escapes} · ${G.stats.km.toFixed(1)} km driven</span><button data-close>Back to the road (G)</button></div></div>`;
  el.querySelectorAll('canvas').forEach(t => { const k = CARS.find(q => q.id === t.dataset.thumb), x = t.getContext('2d'), m = orCarModel(k, G.paints[k.id] != null ? G.paints[k.id] : CARS.indexOf(k) % OR_PAINTS.length, 0, 0);
    x.imageSmoothingEnabled = false; const S = orLit(m, -0.9); for (let i = 0; i < m.H; i++) { x.setTransform(2, 0, 0, 2 * SQ, 36, 40 - i * LIFT * 2); x.rotate(-0.9); orSlice(x, S, m, i); } });
}
function garageClick(e) {
  const d = e.target.dataset, P = G.player; if (!d) return;
  if (d.close != null) return garage(false);
  if (d.car) { const k = CARS.find(q => q.id === d.car); if (!G.owned.includes(k.id)) { if (G.cash < k.price) return; G.cash -= k.price; G.owned.push(k.id); sound.cash(); } switchCar(k.id); }
  else if (d.paint != null) { const i = +d.paint; if (i === P.paint || G.cash < PAINT_PRICE) return; G.cash -= PAINT_PRICE; P.paint = i; G.paints[P.spec.id] = i; P.model = null; }
  else if (d.repair != null) { const pay = Math.min(repairCost(P), Math.floor(G.cash)); G.cash -= pay; repair(P, Math.min(1, (P.hp + pay / 2) / P.spec.hp)); }
  else return;
  garage(true);
}

// ---------- start ----------
const sound = OrSound(), hooks = { update: [], ground: [], map: [], frame: [], magic: [], vis: [], job: null, target: null };
function begin() {
  let n = [0, 0];                                                     // start in the nearest village that is not in a lake
  search: for (let r = 0; r < 12; r++) for (let iy = -r; iy <= r; iy++) for (let ix = -r; ix <= r; ix++) {
    const p = orNode(ix, iy);
    if (Math.max(Math.abs(ix), Math.abs(iy)) === r && orTown([ix, iy]) && orNodeEdges(ix, iy).length > 2 && orBiome(p.x, p.y) < 2) { n = [ix, iy]; break search; }
  }
  const e = orNodeEdges(n[0], n[1])[0], i = e[1] ? 8 : e[0].pts.length - 9, p = e[0].pts[i], dir = e[1] ? 1 : -1, id = G.owned.includes(save.car) ? save.car : 'runabout', spec = CARS.find(k => k.id === id);
  G.player = mkCar(spec, G.paints[id] != null ? G.paints[id] : CARS.indexOf(spec) % OR_PAINTS.length, p.x - p.ty * dir * 10, p.y + p.tx * dir * 10, Math.atan2(p.ty * dir, p.tx * dir));
  G.player.mass *= 1.6;                                                // yours is the hero car: it shoves traffic aside and shrugs off knocks
  G.cars = [G.player]; G.cam.x = G.player.x; G.cam.y = G.player.y; G.cam.a = G.cam.mode ? 0 : G.player.heading + Math.PI / 2; surface(G.player);
  G.lastRoad = { x: G.player.x, y: G.player.y, heading: G.player.heading };
  resize();
  const R = 520; for (let cy = Math.floor((G.cam.y - R) / CH); cy <= Math.floor((G.cam.y + R) / CH); cy++) for (let cx = Math.floor((G.cam.x - R) / CH); cx <= Math.floor((G.cam.x + R) / CH); cx++) orPaint(orChunk(cx, cy), G.season);
}
function go() { if (G.modal || !G.paused || $('garage').classList.contains('open')) return; G.paused = false; $('title').classList.add('gone'); sound.start(); }
function bind() {
  addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (/^(arrow| $)/.test(k)) e.preventDefault();
    if (e.repeat || G.modal) return;
    if ($('garage').classList.contains('open')) { if (k === 'g' || k === 'escape') garage(false); return; }
    if (G.paused) return go();
    keys[k] = true;
    if (k === 'g') garage(true); else if (k === 'r') tow(); else if (k === 'c') { G.cam.mode ^= 1; toast(G.cam.mode ? 'Camera: steady, north up' : 'Camera: follows behind you'); persist(); } else if (k === 'm') toast(sound.toggle() ? 'Sound on' : 'Sound off'); else if (k === 'n') setSeason(G.season + 1); else if (k === 'h') G.horn = true;
  });
  addEventListener('keyup', e => { const k = e.key.toLowerCase(); keys[k] = false; if (k === 'h') G.horn = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; G.horn = false; });
  addEventListener('resize', resize);
  $('title').addEventListener('click', go);
  $('garage').addEventListener('click', garageClick);
  document.querySelectorAll('#pad button').forEach(b => {
    const set = on => e => { e.preventDefault(); go(); if (b.dataset.k === 'g') { if (on) garage(true); return; } if (b.dataset.k === 'v') { if (on && hooks.key) hooks.key('v'); return; } keys[b.dataset.k] = on; b.classList.toggle('down', on); };
    b.addEventListener('pointerdown', set(true)); ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => b.addEventListener(t, set(false))); b.addEventListener('contextmenu', e => e.preventDefault());
  });
}
let last = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
  if (!G.paused) update(dt);
  resize(); render(); hud(); paintWork(4); orWork(5);
  for (const fn of hooks.frame) fn();
  requestAnimationFrame(frame);
}
begin(); bind();
window.OR = { stats: () => ({ pages: PAGES.length, models: SPRITES.size, painting: painting.length, baking: orJobs.length }), paintWork, G, CARS, POLICE, update, render, hud, garage, garageClick, setSeason, switchCar, spawnOn, roadSpot, addHeat, repair, tow, mkCar, step, resize, surface, follow, ground, hooks, earn, toast, skill, eachObjNear, puff, speedOf, persist, laneOf, TRAFFIC, cv, SQ, LIFT };
requestAnimationFrame(frame);
})();
