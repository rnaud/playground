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
let stars = [], starT = 12;
function starfall(dt) {
  const P = G.player;
  stars = stars.filter(s => (s.life -= dt) > 0 && Math.hypot(s.x - P.x, s.y - P.y) < 900);
  if (night() && (starT -= dt) < 0 && stars.length < 3) {
    starT = rnd(14, 26);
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
let burst = null, portalT = 0;
function wonders(dt) {
  const P = G.player, dark = night();
  eachObjNear(P.x, P.y, 320, o => {
    if (dark && o.big && o.kind && (OR_BUILDINGS[o.kind] || OR_BUILDINGS[o.kind.slice(1)]) && Math.random() < 0.012) glow(o.x + rnd(-8, 8), o.y + rnd(-8, 8), 14, rnd(-4, 8), rnd(-4, 4), rnd(14, 24), rnd(4, 7), 'warm', 3);   // the lantern festival: every house sends one up now and then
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
    OR.surface(P); G.cam.x = P.x; G.cam.y = P.y; G.cam.a = P.heading + Math.PI / 2; burst = { x: P.x, y: P.y, t: 0 };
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
hooks.update.push(dt => { creatures(dt); starfall(dt); wonders(dt); });
OR.whimsy = { critters: () => critters, stars: () => stars, dropStar: (x, y) => stars.push({ x, y, fall: 0.2, life: 75 }) };
})();
