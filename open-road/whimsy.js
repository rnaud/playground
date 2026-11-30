'use strict';
// Open Road's living things and small wonders: creatures that scatter as you pass, wisps and lanterns at night, stars
// that fall to be caught, geysers that throw you into the air, and portals that join the landmarks you have found.
(() => {
const { G, hooks, earn, toast, skill, speedOf, eachObjNear } = OR, X = G.extra, TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a);
X.stars = X.stars || 0;
const night = () => G.clock < 0.24 || G.clock > 0.82;
const glow = (x, y, z, vx, vy, vz, life, colour, size) => { if (G.parts.length < 500) G.parts.push({ x, y, z, vx, vy, vz, life, max: life, col: 'rgba(0,0,0,0)', size, grav: 0, glow: colour }); };   // a light that only shows after dark

// ---------- creatures ----------
// Each kind lives somewhere, comes in a group, and has its own pace. None can be hit: they hop out of the way.
const KINDS = { sheep: [4, 12, 95], deer: [2, 16, 150], fox: [1, 20, 150], hare: [2, 18, 160], crab: [3, 8, 60], duck: [3, 9, 70], wisp: [3, 10, 50] };
const HOME = ['sheep', 'deer', 'fox', 'hare', 'crab', 'duck'];
let critters = [], spawnT = 0;
function creatures(dt) {
  const P = G.player, sp = speedOf(P);
  critters = critters.filter(c => Math.hypot(c.x - P.x, c.y - P.y) < 640 && (c.kind !== 'wisp' || night()));
  if ((spawnT -= dt) < 0 && critters.length < 18) {
    spawnT = 0.4;
    const a = Math.random() * TAU, d = rnd(240, 430), x = P.x + Math.cos(a) * d, y = P.y + Math.sin(a) * d, b = orBiome(x, y), rn = orRoadNear(x, y);
    if (!rn.s || rn.d > rn.s.e.hw + 20) {
      const kind = night() && b < 5 && Math.random() < 0.5 ? 'wisp' : b === 5 && G.season === 3 ? null : HOME[b];
      if (kind) for (let i = 0; i < KINDS[kind][0]; i++) critters.push({ kind, x: x + rnd(-22, 22), y: y + rnd(-22, 22), hx: x, hy: y, a: Math.random() * TAU, tx: x, ty: y, wait: rnd(0, 3), flee: 0, t: Math.random() * 9 });
    }
  }
  let scattered = 0;
  for (const c of critters) {
    const K = KINDS[c.kind], dx = c.x - P.x, dy = c.y - P.y, d = Math.hypot(dx, dy) || 1;
    c.t += dt;
    if (d < 78 && sp > 25 && c.flee <= 0) { c.flee = 1.4; c.a = Math.atan2(dy, dx) + rnd(-0.5, 0.5); scattered++; }
    let v = 0;
    if (c.flee > 0) { c.flee -= dt; v = K[2]; }
    else if (c.wait > 0) c.wait -= dt;
    else { const tx = c.tx - c.x, ty = c.ty - c.y; if (Math.hypot(tx, ty) < 4) { c.tx = c.hx + rnd(-46, 46); c.ty = c.hy + rnd(-46, 46); c.wait = c.kind === 'wisp' ? 0 : rnd(0.5, 4); } else { c.a = Math.atan2(ty, tx); v = K[1]; } }
    const nx = c.x + Math.cos(c.a) * v * dt, ny = c.y + Math.sin(c.a) * v * dt, wet = orBiome(nx, ny) === 5;
    if (c.kind === 'wisp' || wet === (c.kind === 'duck')) { c.x = nx; c.y = ny; } else { c.a += Math.PI * 0.7; c.tx = c.hx; c.ty = c.hy; }   // ducks keep to the water, everything else keeps out
    c.moving = v > 0;
    if (c.kind === 'wisp' && Math.random() < 0.5) glow(c.x, c.y, 6 + Math.sin(c.t * 3) * 2, 0, 0, 0, 0.12, 'cyan', 4);
  }
  if (scattered > 1) skill('Scatter', 12 * scattered);
}
hooks.vis.push((vis, scr, W, H) => {
  const cam = G.cam;
  for (const c of critters) {
    const p = scr(c.x, c.y); if (p[0] < -20 || p[0] > W + 20 || p[1] < -20 || p[1] > H + 30) continue;
    vis.push({ p, m: orModel(c.kind), rot: c.a - Math.PI / 2 - cam.a, lift: c.kind === 'wisp' ? 5 + Math.sin(c.t * 3) * 2 : c.flee > 0 ? Math.abs(Math.sin(c.t * 13)) * 5 : c.moving ? Math.abs(Math.sin(c.t * 8)) * 1.2 : 0 });
  }
  for (const s of stars) { const p = scr(s.x, s.y); if (s.fall <= 0 && p[0] > -20 && p[0] < W + 20 && p[1] > -20 && p[1] < H + 30) vis.push({ p, m: orModel('star'), rot: G.t * 1.5, lift: 4 + Math.sin(G.t * 3 + s.x) * 1.5 }); }
});

// ---------- falling stars ----------
let stars = [], starT = 12, shower = 0, showerT = 70;
function starfall(dt) {
  const P = G.player;
  stars = stars.filter(s => (s.life -= dt) > 0 && Math.hypot(s.x - P.x, s.y - P.y) < 900);
  if (night() && shower <= 0 && (showerT -= dt) < 0) { shower = 26; showerT = rnd(160, 280); starT = 0; toast('A meteor shower! Stars are coming down everywhere', 'season'); }
  if (shower > 0) { shower -= dt; if (Math.random() < 0.3) { const a = Math.random() * TAU, d = rnd(60, 420); glow(P.x + Math.cos(a) * d, P.y + Math.sin(a) * d, rnd(60, 160), 220, 40, -160, 0.5, 'white', 2); } }   // streaks across the sky
  if (night() && (starT -= dt) < 0 && stars.length < (shower > 0 ? 8 : 3)) {
    starT = shower > 0 ? rnd(0.8, 2) : rnd(14, 26);
    const a = Math.random() * TAU, d = rnd(220, 460), x = P.x + Math.cos(a) * d, y = P.y + Math.sin(a) * d;
    if (orBiome(x, y) < 5) { stars.push({ x, y, fall: 1.6, life: 75 }); if (stars.length === 1) toast('A star is falling. Catch it where it lands', 'season'); }
  }
  for (const s of stars) {
    if (s.fall > 0) { s.fall -= dt; const h = s.fall * 260; for (let i = 0; i < 2; i++) glow(s.x + h * 0.5 + rnd(-2, 2), s.y, h, rnd(-8, 8), rnd(-8, 8), 0, 0.5, i ? 'warm' : 'white', 3 + s.fall * 2); if (s.fall <= 0) { G.cam.shake = Math.max(G.cam.shake, 1.5); for (let i = 0; i < 14; i++) glow(s.x, s.y, 3, rnd(-60, 60), rnd(-60, 60), rnd(20, 60), 0.7, 'warm', 3); } continue; }
    if (Math.random() < 0.4) glow(s.x + rnd(-5, 5), s.y + rnd(-5, 5), 5, 0, 0, rnd(8, 20), 0.8, 'warm', 3);
    if (Math.hypot(s.x - P.x, s.y - P.y) < 24) { s.life = 0; X.stars++; skill('Star catcher', 150); earn(40, `Caught a fallen star (${X.stars})`); burst = { x: s.x, y: s.y, t: 0 }; }
  }
}

// ---------- lanterns let go at night, geysers, portals ----------
let burst = null, portalT = 0, marketT = -99;
function wonders(dt) {
  const P = G.player, dark = night();
  eachObjNear(P.x, P.y, 320, o => {
    if (dark && o.big && o.kind && (OR_BUILDINGS[o.kind] || OR_BUILDINGS[o.kind.slice(1)]) && Math.random() < 0.012) glow(o.x + rnd(-8, 8), o.y + rnd(-8, 8), 14, rnd(-4, 8), rnd(-4, 4), rnd(14, 24), rnd(4, 7), 'warm', 3);   // the lantern festival: every house sends one up now and then
    if (o.kind && o.kind.startsWith('market') && G.t - marketT > 45 && speedOf(P) < 110 && Math.hypot(o.x - P.x, o.y - P.y) < 52) { marketT = G.t; P.boost = 1; skill('Market day', 40); toast('The floating market hands you something fizzy. Boost full', 'season'); }
    if (o.kind !== 'geyser') return;
    const phase = (G.t + orHash(o.x, o.y, 91) * 9) % 9;                // each geyser blows for a second and a half every nine
    if (phase > 1.6) { if (phase > 8.2 && Math.random() < 0.3) OR.puff(o.x, o.y, 1, rnd(-6, 6), rnd(-6, 6), rnd(10, 20), 0.5, '#e8f8ff', 2); return; }
    for (let i = 0; i < 3; i++) OR.puff(o.x + rnd(-2, 2), o.y + rnd(-2, 2), 2, rnd(-14, 14), rnd(-14, 14), rnd(90, 190), rnd(0.5, 0.9), i ? '#e8f8ff' : '#bfe8ff', 3, 160);
    for (const c of G.cars) if (c.z < 4 && Math.hypot(c.x - o.x, c.y - o.y) < 14) { c.z = 4; c.vz = 195; c.air = 0; c.spin = 0; if (c === P) { skill('Geyser', 90); G.cam.shake = 3; } }
  });
  if (burst && (burst.t += dt * 1.1) > 1) burst = null;
  portalT -= dt;
  const gx = Math.round(P.x / OR_GRID), gy = Math.round(P.y / OR_GRID);
  for (let iy = gy - 1; iy <= gy + 1; iy++) for (let ix = gx - 1; ix <= gx + 1; ix++) {
    const m = orLandmark(ix, iy);
    if (!m || portalT > 0 || P.z > 6 || Math.hypot(m.px - P.x, m.py - P.y) > 13) continue;
    const keys = Object.keys(X.found || {}).filter(k => k !== m.key).sort(), at = keys.filter(k => k > m.key)[0] || keys[0], to = at && orLandmark(...at.split(',').map(Number));
    portalT = 3;
    if (!to) { toast('This portal is asleep. Find another landmark to wake it', 'season'); continue; }
    const d = Math.hypot(to.px - to.x, to.py - to.y), ux = (to.px - to.x) / d, uy = (to.py - to.y) / d, sp = speedOf(P);
    Object.assign(P, { x: to.px + ux * 26, y: to.py + uy * 26, heading: Math.atan2(uy, ux), vx: ux * sp, vy: uy * sp, w: 0, z: 0, vz: 0 });   // out of the far portal, still moving, facing the road
    OR.surface(P); G.cam.x = P.x; G.cam.y = P.y; if (!G.cam.mode) G.cam.a = P.heading + Math.PI / 2; burst = { x: P.x, y: P.y, t: 0 };
    skill('Portal', 80); toast('Through the portal to ' + to.name, 'season');
  }
}
hooks.magic.push(add => {
  const P = G.player, gx = Math.round(P.x / OR_GRID), gy = Math.round(P.y / OR_GRID);
  for (let iy = gy - 1; iy <= gy + 1; iy++) for (let ix = gx - 1; ix <= gx + 1; ix++) { const m = orLandmark(ix, iy); if (m) add(m.px, m.py, 2, X.found && X.found[m.key] ? 2 : 4); }
  if (burst) add(burst.x, burst.y, 4, burst.t);
  for (const s of stars) if (s.fall <= 0) add(s.x, s.y, 5, 3);
});
hooks.map.push((g, mapXY, dot) => { for (const s of stars) if (s.fall <= 0) dot(s.x, s.y, '#fff3a0', 3); });

// ---------- a procession of spirits along the road at night ----------
let parade = null, paradeT = 45;
const marcher = k => { const e = parade.e, i = Math.round(parade.i - parade.dir * k * 1.9); if (i < 0 || i >= e.pts.length) return null; const p = e.pts[i], s = parade.dir; return { x: p.x - p.ty * s * (e.hw - 5), y: p.y + p.tx * s * (e.hw - 5), a: Math.atan2(p.ty * s, p.tx * s) }; };
function spirits(dt) {
  const P = G.player; paradeT -= dt;
  if (!parade) {
    if (night() && paradeT < 0) { const a = Math.random() * TAU, d = rnd(200, 380), rn = orRoadNear(P.x + Math.cos(a) * d, P.y + Math.sin(a) * d);
      if (rn.s && rn.s.e.type < 2) { parade = { e: rn.s.e, i: rn.s.i, dir: Math.random() < 0.5 ? 1 : -1, life: 70 }; paradeT = rnd(100, 170); toast('A procession of spirits is out on the road', 'season'); } else paradeT = 3; }
    return;
  }
  parade.i += parade.dir * 20 * dt / OR_RSTEP; parade.life -= dt;
  for (let k = 0; k < 10; k++) { const m = marcher(k); if (m && Math.random() < 0.35) glow(m.x, m.y, 9, 0, 0, 2, 0.25, k % 3 ? 'warm' : 'cyan', 3); }
  if (!night() || parade.life < 0 || !marcher(0)) parade = null;
}
hooks.vis.push((vis, scr, W, H) => { if (parade) for (let k = 0; k < 10; k++) { const m = marcher(k); if (!m) continue; const p = scr(m.x, m.y); if (p[0] > -20 && p[0] < W + 20 && p[1] > -20 && p[1] < H + 30) vis.push({ p, m: orModel('spirit'), rot: m.a - Math.PI / 2 - G.cam.a, lift: 2 + Math.sin(G.t * 2.5 + k) * 1.5 }); } });

// ---------- the post: collect letters at a village's box, deliver them to three others ----------
let letters = null, letterT = 0, airRace = null, airT = 25;
const nodes = (r, fn) => { const P = G.player, gx = Math.round(P.x / OR_GRID), gy = Math.round(P.y / OR_GRID); for (let iy = gy - r; iy <= gy + r; iy++) for (let ix = gx - r; ix <= gx + r; ix++) fn(ix, iy); };
function post(dt) {
  const P = G.player, slow = speedOf(P) < 15; let here = null;
  letterT -= dt;
  nodes(1, (ix, iy) => { const b = orMailbox(ix, iy); if (b && Math.hypot(b.x - P.x, b.y - P.y) < 34) here = b; });
  if (!letters) {
    if (!here || !slow || letterT > 0 || G.fare || G.racing || airRace) return;
    const far = []; nodes(4, (ix, iy) => { const b = orMailbox(ix, iy), d = b && Math.hypot(b.x - P.x, b.y - P.y); if (b && b.key !== here.key && d > 400) far.push(Object.assign({ d, pay: Math.round(15 + d * 0.03) }, b)); });
    far.sort((a, b) => a.d - b.d); letterT = 12;
    if (!far.length) return toast('No post to carry from here today');
    letters = { list: far.slice(0, 3), t: 0, cur: '' };
    return toast('Letters for ' + letters.list.map(l => l.name).join(', ') + '. Stop at each village\'s red box');
  }
  if (here && slow) { const i = letters.list.findIndex(l => l.key === here.key); if (i >= 0) { const l = letters.list.splice(i, 1)[0]; earn(l.pay, 'Letter delivered to ' + l.name); letters.cur = ''; } }
  if (!letters.list.length) { earn(60, 'Post round finished'); skill('Postie', 120); letters = null; letterT = 25; OR.setWaypoint(null); OR.persist(); return; }
  let best = letters.list[0]; for (const l of letters.list) if (Math.hypot(l.x - P.x, l.y - P.y) < Math.hypot(best.x - P.x, best.y - P.y)) best = l;
  letters.near = best;
  if ((letters.t -= dt) < 0 && !airRace && Math.hypot(best.x - P.x, best.y - P.y) > 90) { letters.t = 2; if (letters.cur !== best.key) { letters.cur = best.key; OR.setWaypoint({ x: best.x, y: best.y }); } }
}

// ---------- racing the airship: drive under it and it challenges you to the next village ----------
function skyRace(dt) {
  const P = G.player, S = G.ship; airT -= dt;
  if (!S) return;
  if (!airRace) {
    if (airT > 0 || S.kind !== 'airship' || G.fare || G.racing || letters || P.z > 6 || Math.hypot(S.x - P.x, S.y - P.y) > 36) return;
    const far = []; nodes(4, (ix, iy) => { if (!orTown([ix, iy]) || !orNodeEdges(ix, iy).length) return; const p = orNode(ix, iy), d = Math.hypot(p.x - P.x, p.y - P.y); if (d > 1300 && d < 2600) far.push({ x: p.x, y: p.y, name: orName([ix, iy]) }); });
    airT = 20; if (!far.length) return;
    airRace = Object.assign({ t: 0 }, far[Math.random() * far.length | 0]); S.pin = true; S.speed = P.spec.top * 0.6; OR.setWaypoint({ x: airRace.x, y: airRace.y });
    return toast('The airship captain waves down: race you to ' + airRace.name + '!', 'season');
  }
  airRace.t += dt; S.a = Math.atan2(airRace.y - S.y, airRace.x - S.x);
  const mine = Math.hypot(airRace.x - P.x, airRace.y - P.y), theirs = Math.hypot(airRace.x - S.x, airRace.y - S.y), over = mine < 62 || theirs < 30 || airRace.t > 150;
  if (!over) return;
  if (mine < 62) { skill('Sky race', 200); earn(200, 'Beat the airship to ' + airRace.name); } else toast(theirs < 30 ? 'The airship got to ' + airRace.name + ' first' : 'The airship gave up waiting', 'bad');
  airRace = null; S.pin = false; S.speed = 36; airT = 70; OR.setWaypoint(null); OR.persist();
}
{ const before = hooks.job; hooks.job = () => {
  const P = G.player;
  if (airRace) { const S = G.ship; return `<b>Race the airship</b> to ${airRace.name}: you ${Math.round(Math.hypot(airRace.x - P.x, airRace.y - P.y))} m, it ${Math.round(Math.hypot(airRace.x - S.x, airRace.y - S.y))} m`; }
  if (letters && letters.near) return `<b>Post round</b> ${letters.list.length} letter${letters.list.length > 1 ? 's' : ''} left · ${letters.near.name} ${Math.round(Math.hypot(letters.near.x - P.x, letters.near.y - P.y))} m`;
  return before ? before() : '';
}; }
hooks.update.push(dt => { creatures(dt); starfall(dt); wonders(dt); spirits(dt); post(dt); skyRace(dt); });
OR.whimsy = { critters: () => critters, stars: () => stars, dropStar: (x, y) => stars.push({ x, y, fall: 0.2, life: 75 }), letters: () => letters, airRace: () => airRace, parade: () => parade, startParade: () => { paradeT = -1; }, startShower: () => { showerT = -1; } };
})();
