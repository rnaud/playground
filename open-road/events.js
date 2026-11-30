'use strict';
// Open Road's things to do and find, on top of the driving in game.js: races against rivals, speed traps, drift
// zones, landmarks to discover, a route finder, and the full map with a waypoint you can set.
(() => {
const { G, hooks, earn, toast, speedOf } = OR, X = G.extra, TAU = Math.PI * 2, $id = id => document.getElementById(id);
for (const k of ['traps', 'zones', 'races', 'found', 'towns', 'roads']) X[k] = X[k] || {};   // best scores and what has been discovered, saved with the game
const clock = t => `${t / 60 | 0}:${(t % 60).toFixed(1).padStart(4, '0')}`, km = px => (px / 1000).toFixed(1) + ' km';
const nodesNear = (x, y, r, fn) => { const gx = Math.round(x / OR_GRID), gy = Math.round(y / OR_GRID); for (let iy = gy - r; iy <= gy + r; iy++) for (let ix = gx - r; ix <= gx + r; ix++) fn(ix, iy); };

// ---------- finding the way: shortest path over the road network ----------
const other = (o, n) => o[1] ? o[0].b : o[0].a;                       // the junction at the far end of a road, seen from where it was listed
function findRoute(from, rn, to) {
  const tn = [Math.round(to.x / OR_GRID), Math.round(to.y / OR_GRID)]; let goal = null, gd = 1e9;
  nodesNear(to.x, to.y, 1, (ix, iy) => { const p = orNode(ix, iy), d = Math.hypot(p.x - to.x, p.y - to.y); if (d < gd && orNodeEdges(ix, iy).length) { gd = d; goal = [ix, iy]; } });
  if (!goal) return null;
  const fn = [Math.round(from.x / OR_GRID), Math.round(from.y / OR_GRID)], x0 = Math.min(fn[0], tn[0]) - 3, x1 = Math.max(fn[0], tn[0]) + 3, y0 = Math.min(fn[1], tn[1]) - 3, y1 = Math.max(fn[1], tn[1]) + 3;
  if ((x1 - x0) * (y1 - y0) > 1600) return null;                      // too far to plan: just follow the arrow
  const cost = new Map([[goal + '', 0]]), par = new Map(), open = [goal], done = new Set();
  while (open.length) {                                               // spread out from the goal, nearest junction first
    let bi = 0; for (let i = 1; i < open.length; i++) if (cost.get(open[i] + '') < cost.get(open[bi] + '')) bi = i;
    const n = open.splice(bi, 1)[0], nk = n + '';
    if (done.has(nk)) continue; done.add(nk);
    for (const o of orNodeEdges(n[0], n[1])) {
      const m = other(o), mk = m + '', c = cost.get(nk) + o[0].pts.length * [1.3, 1, 0.75][o[0].type];   // highways count as shorter, tracks as longer
      if (m[0] < x0 || m[0] > x1 || m[1] < y0 || m[1] > y1 || (cost.has(mk) && cost.get(mk) <= c)) continue;
      cost.set(mk, c); par.set(mk, [o[0], n]); open.push(m);
    }
  }
  const path = [{ x: from.x, y: from.y }]; let at = null;
  if (rn && rn.s) {                                                   // on a road: leave by whichever end is nearer the goal
    const e = rn.s.e, ca = cost.get(e.a + ''), cb = cost.get(e.b + ''), viaA = (ca == null ? 1e9 : ca) + rn.s.i, viaB = (cb == null ? 1e9 : cb) + e.pts.length - 1 - rn.s.i;
    if (Math.min(viaA, viaB) >= 1e9) return null;
    if (viaA <= viaB) { for (let i = rn.s.i; i >= 0; i -= 3) path.push(e.pts[i]); at = e.a; } else { for (let i = rn.s.i; i < e.pts.length; i += 3) path.push(e.pts[i]); at = e.b; }
  } else { let bd = 1e9; nodesNear(from.x, from.y, 1, (ix, iy) => { const p = orNode(ix, iy), d = Math.hypot(p.x - from.x, p.y - from.y); if (d < bd && cost.has(ix + ',' + iy)) { bd = d; at = [ix, iy]; } }); if (!at) return null; }
  for (let guard = 0; guard < 200 && par.has(at + ''); guard++) {
    const [e, next] = par.get(at + ''), fwd = e.a[0] === at[0] && e.a[1] === at[1];
    if (fwd) for (let i = 0; i < e.pts.length; i += 3) path.push(e.pts[i]); else for (let i = e.pts.length - 1; i >= 0; i -= 3) path.push(e.pts[i]);
    at = next;
  }
  const g = orNode(goal[0], goal[1]); path.push(g, { x: to.x, y: to.y });
  return path;
}
let gps = null, gpsT = 0, wp = null;
function navigate(dt) {
  const P = G.player, to = race ? null : G.fare || wp;
  if (wp && Math.hypot(wp.x - P.x, wp.y - P.y) < 70) { wp = null; toast('You have arrived'); }
  if (!to) { gps = null; return; }
  if ((gpsT -= dt) < 0 || !gps) { gpsT = 1.2; gps = findRoute(P, P.surf.road ? { s: P.surf.near } : null, to); }
}

// ---------- discovering the map ----------
function discover() {
  const P = G.player, sf = P.surf;
  if (sf.road) X.roads[sf.near.e.key] = 1;
  nodesNear(P.x, P.y, 1, (ix, iy) => {
    const p = orNode(ix, iy), key = ix + ',' + iy;
    if (!X.towns[key] && orTown([ix, iy]) && Math.hypot(p.x - P.x, p.y - P.y) < 260) X.towns[key] = 1;
    const m = orLandmark(ix, iy);
    if (m && !X.found[key] && Math.hypot(m.x - P.x, m.y - P.y) < 130) { X.found[key] = m.name; earn(75, 'Discovered ' + m.name); OR.persist(); }
  });
}

// ---------- speed traps and drift zones ----------
let lastTrap = '', trapT = 0, zone = null;
function traps(dt) {
  const P = G.player, sf = P.surf, sp = speedOf(P), e = sf.road ? sf.near.e : null;
  trapT -= dt;
  if (e && e.trap >= 0 && Math.abs(sf.near.i - e.trap) <= 1 && (lastTrap !== e.key || trapT < 0)) {     // through the camera: your speed against your best here
    const kmh = Math.round(sp * 0.9), best = X.traps[e.key] || 0; lastTrap = e.key; trapT = 4;
    if (kmh > best && kmh >= 60) { X.traps[e.key] = kmh; earn(Math.round(kmh / 4), `Speed trap ${kmh} km/h` + (best ? `, was ${best}` : '')); } else if (kmh >= 60) toast(`Speed trap ${kmh} km/h (best ${best})`);
  }
  const inZone = e && e.zone && sf.near.i >= e.zone[0] && sf.near.i <= e.zone[1];
  if (inZone && (!zone || zone.e !== e)) { zone = { e, score: 0 }; toast('Drift zone: slide all the way through', 'season'); }
  if (zone) {
    if (inZone || !e) { if (sp > 70 && Math.abs(P.vl) > 34 && P.z < 1) zone.score += Math.abs(P.vl) * dt * 0.4 * (P.spec.drift || 1); if (!e && (zone.off = (zone.off || 0) + dt) > 2) zone = null; }
    else if (e !== zone.e || !inZone) {                               // out the far end: bank the zone
      const score = Math.round(zone.score), zk = zone.e.key, best = X.zones[zk] || 0; zone = null;
      if (score > best && score >= 40) { X.zones[zk] = score; earn(Math.round(score / 4), `Drift zone ${score}` + (best ? `, was ${best}` : '')); } else if (score >= 40) toast(`Drift zone ${score} (best ${best})`);
    }
  }
}

// ---------- races ----------
const hop = (a, b) => {                                               // the road from junction a to its neighbour b, as [road, forwards?]
  const dx = b[0] - a[0], dy = b[1] - a[1], e = dx === 1 ? orEdge(a[0], a[1], 0) : dx === -1 ? orEdge(b[0], b[1], 0) : dy === 1 ? orEdge(a[0], a[1], 1) : orEdge(b[0], b[1], 1);
  return e ? [e, dx === 1 || dy === 1] : null;
};
const raceInfo = new Map();
// What a race is: a loop round four junctions if the roads allow it (two laps), otherwise a sprint over five roads.
function describe(r) {
  if (raceInfo.has(r.key)) return raceInfo.get(r.key);
  const A = [r.ix, r.iy], B = r.fwd ? r.e.b : r.e.a, dx = B[0] - A[0], dy = B[1] - A[1]; let route = null, laps = 1;
  for (const s of orHash(r.ix, r.iy, 71) < 0.5 ? [1, -1] : []) {
    const C = [B[0] - dy * s, B[1] + dx * s], D = [A[0] - dy * s, A[1] + dx * s], legs = [[r.e, r.fwd], hop(B, C), hop(C, D), hop(D, A)];
    if (legs.every(Boolean)) { route = legs.concat(legs); laps = 2; break; }
  }
  if (!route) {
    route = [[r.e, r.fwd]]; const seen = new Set([A + '', B + '']); let at = B;
    for (let k = 0; k < 4; k++) {
      const opts = orNodeEdges(at[0], at[1]).filter(o => !seen.has(other(o) + ''));
      if (!opts.length) break;
      const o = opts[orHash(at[0] * 7 + k, at[1], 70) * opts.length | 0]; at = other(o); seen.add(at + ''); route.push(o);
    }
  }
  const cps = route.map(o => { const n = other(o), p = orNode(n[0], n[1]); return { x: p.x, y: p.y, len: o[0].pts.length * OR_RSTEP }; }), len = cps.reduce((a, c) => a + c.len, 0);
  const info = { route, cps, laps, len, name: orName([r.ix, r.iy]) + (laps > 1 ? ' Circuit' : ' Sprint'), purse: Math.round(150 + len * 0.05) };
  raceInfo.set(r.key, info); return info;
}
let race = null, offer = null;
function startRace(r) {
  const P = G.player, info = describe(r), s = r.fwd ? 1 : -1, p = r.e.pts[r.i], lane = r.e.hw / 2;
  Object.assign(P, { x: p.x - p.ty * s * lane, y: p.y + p.tx * s * lane, heading: r.heading, vx: 0, vy: 0, w: 0, vel: 0, vl: 0 });
  for (const c of G.cars) if (c !== P && Math.hypot(c.x - P.x, c.y - P.y) < 320) c.dead = true;      // clear the grid
  G.cars = G.cars.filter(c => !c.dead);
  const rivals = [0.95, 0.99, 1.03].map((k, j) => {                   // three rivals built to be about as quick as whatever you are driving
    const q = r.e.pts[r.i + s * 4 * (j + 1)], side = j & 1 ? -1 : 1, spec = Object.assign({}, P.spec, { kind: ['hatch', 'sport', 'sedan'][j], stripe: j === 1, sign: false, top: P.spec.top * k, accel: P.spec.accel * k, grip: 1.15, mass: 1, hp: 1e6 });
    const c = OR.mkCar(spec, (P.paint + 2 + j * 2) % OR_PAINTS.length, q.x - q.ty * s * lane * side, q.y + q.tx * s * lane * side, r.heading);
    c.ai = { e: r.e, i: r.i + s * 4 * (j + 1), fwd: r.fwd, slot: 0, shift: side < 0 ? -2 * lane : 0, speed: spec.top * 0.97, next: null, stuck: 0, rev: 0, wait: 0, push: 0, chase: false, racer: true, route: info.route, ri: 0, done: 0 };
    G.cars.push(c); return c;
  });
  race = { r, info, rivals, next: 0, t: 0, count: 3.2, finished: 0, off: 0 }; G.racing = true; G.freeze = true; G.fare = null; offer = null;
}
function endRace(msg) {
  for (const c of race.rivals) if (c.ai) { c.ai.racer = false; c.ai.route = null; c.ai.shift = 0; c.ai.speed = 100; c.spec = OR.TRAFFIC[0]; c.hp = Math.min(c.hp, 90); }
  race = null; G.racing = false; G.freeze = false; G.banner = ''; if (msg) toast(msg, 'bad');
}
function racing(dt) {
  const P = G.player, sp = speedOf(P);
  offer = null;
  if (!race) {                                                        // parked on a start line: offer its race
    if (sp < 10 && !G.fare && G.heat < 1 && P.hp > 0) nodesNear(P.x, P.y, 1, (ix, iy) => { const r = orRace(ix, iy); if (r && Math.hypot(r.x - P.x, r.y - P.y) < 40) offer = r; });
    return;
  }
  const info = race.info, cps = info.cps;
  if (race.count > 0) { race.count -= dt; G.banner = race.count > 0.2 ? String(Math.ceil(race.count - 0.2)) : 'GO'; if (race.count <= 0) G.freeze = false; return; }
  race.t += dt; G.banner = race.t < 0.8 ? 'GO' : '';
  for (const c of race.rivals) if (c.ai && c.ai.racer && c.ai.ri >= info.route.length && !c.ai.done) c.ai.done = ++race.finished;
  if (P.hp <= 0) return endRace('Race over: your engine is dead');
  const cp = cps[race.next], d = Math.hypot(cp.x - P.x, cp.y - P.y);
  if (d < 72) race.next++;
  if ((race.off = P.surf.road || d < 200 ? 0 : race.off + dt) > 12) return endRace('Race abandoned');
  const mine = race.next + 1 - Math.min(1, d / cp.len);
  race.place = 1 + race.rivals.filter(c => c.ai && (c.ai.done || c.ai.ri + (c.ai.fwd ? c.ai.i : c.ai.e.pts.length - 1 - c.ai.i) / c.ai.e.pts.length > mine)).length;
  if (race.next < cps.length) return;
  const place = 1 + race.finished, best = X.races[race.r.key], prize = Math.round(info.purse * [1, 0.5, 0.25, 0.1][place - 1]), t = race.t;
  if (!best || t < best) X.races[race.r.key] = +t.toFixed(1);
  endRace(); earn(prize, `${['1st', '2nd', '3rd', '4th'][place - 1]} in the ${info.name}, ${clock(t)}` + (!best ? '' : t < best ? ', a new best' : '')); OR.persist();
}
const key = k => {
  if (k === 'enter' && offer && !G.paused) startRace(offer);
  else if (k === 'escape' && race && !G.modal) endRace('Race abandoned');
  else if (k === 'v' || k === 'tab' || (k === 'escape' && G.modal)) toggleMap();
};
hooks.key = key;

// ---------- what this adds to the picture ----------
hooks.update.push(dt => { discover(); traps(dt); racing(dt); navigate(dt); });
hooks.job = () => {
  if (race) { const i = race.info, per = i.cps.length / i.laps; return `<b>${i.name}</b> ${i.laps > 1 ? `lap ${Math.min(i.laps, (race.next / per | 0) + 1)}/${i.laps}` : `checkpoint ${Math.min(race.next + 1, i.cps.length)}/${i.cps.length}`} · ${['1st', '2nd', '3rd', '4th'][(race.place || 4) - 1]} of 4 · ${clock(race.t)}`; }
  if (offer) { const i = describe(offer), best = X.races[offer.key]; return `<b>${i.name}</b> ${i.laps > 1 ? '2 laps, ' : ''}${km(i.len)}, 3 rivals, $${i.purse} to win${best ? ', best ' + clock(best) : ''}<br>Press <b>Enter</b> or tap here to race`; }
  if (wp && !G.fare) return `Waypoint: ${Math.round(Math.hypot(wp.x - G.player.x, wp.y - G.player.y))} m`;
  return '';
};
hooks.target = () => race && race.next < race.info.cps.length ? [race.info.cps[race.next], '#6ab8ff'] : wp && !G.fare ? [wp, '#c58cff'] : null;
const trace = (g, pts, from, col, w, range) => {                      // a line along a list of points, only the part near the player
  const P = G.player; g.beginPath(); let pen = false;
  for (let i = from; i < pts.length; i++) { const p = pts[i]; if (Math.abs(p.x - P.x) > range || Math.abs(p.y - P.y) > range) { pen = false; continue; } if (pen) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); pen = true; }
  g.lineWidth = w; g.strokeStyle = col; g.setLineDash([10, 8]); g.lineDashOffset = -G.t * 30; g.stroke(); g.setLineDash([]);
};
hooks.ground.push((g, ring) => {                                      // painted on the road: the line to follow, checkpoints, start lines
  if (race) {
    const cps = race.info.cps;
    for (let k = race.next; k < Math.min(cps.length, race.next + 2); k++) { ring(cps[k].x, cps[k].y, 60, k === race.next ? 'rgba(106,184,255,.95)' : 'rgba(106,184,255,.35)', [14, 8]); }
    for (let k = race.next; k < Math.min(race.info.route.length, race.next + 2); k++) { const o = race.info.route[k]; trace(g, o[1] ? o[0].pts : o[0].pts.slice().reverse(), 0, 'rgba(106,184,255,.5)', 5, 560); }
  } else {
    if (gps) trace(g, gps, 1, G.fare ? 'rgba(120,255,150,.5)' : 'rgba(197,140,255,.55)', 5, 560);
    nodesNear(G.player.x, G.player.y, 1, (ix, iy) => { const r = orRace(ix, iy); if (r) ring(r.x, r.y, 34, 'rgba(244,241,230,.9)', [6, 6]); });
    if (wp) ring(wp.x, wp.y, 40, 'rgba(197,140,255,.9)', [10, 6]);
  }
});
hooks.map.push((g, mapXY, dot) => {                                   // the same on the minimap, plus what is near
  const line = (pts, col) => { g.strokeStyle = col; g.lineWidth = 2.5; g.beginPath(); pts.forEach((p, i) => { const q = mapXY(p.x, p.y); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.stroke(); };
  if (race) { for (let k = race.next; k < race.info.route.length; k++) line(race.info.route[k][0].pts.filter((p, i) => i % 4 === 0), '#6ab8ff'); for (const c of race.rivals) dot(c.x, c.y, '#ff8a3a', 2.5); }
  else if (gps) line(gps, G.fare ? '#78ff96' : '#c58cff');
  if (!race) nodesNear(G.player.x, G.player.y, 2, (ix, iy) => {
    const r = orRace(ix, iy), m = orLandmark(ix, iy);
    if (r && Math.hypot(r.x - G.player.x, r.y - G.player.y) < 560) { const q = mapXY(r.x, r.y); g.fillStyle = '#f4f1e6'; g.fillRect(q[0] - 2.5, q[1] - 2.5, 5, 5); g.fillStyle = '#1b1b22'; g.fillRect(q[0] - 2.5, q[1] - 2.5, 2.5, 2.5); g.fillRect(q[0], q[1], 2.5, 2.5); }
    if (m && Math.hypot(m.x - G.player.x, m.y - G.player.y) < 560) { const q = mapXY(m.x, m.y); g.fillStyle = X.found[m.key] ? '#ffcf5c' : '#c58cff'; g.beginPath(); g.moveTo(q[0], q[1] - 4); g.lineTo(q[0] + 3.5, q[1] + 3); g.lineTo(q[0] - 3.5, q[1] + 3); g.fill(); }
  });
  if (wp && !G.fare && !race) dot(wp.x, wp.y, '#c58cff', 3.5);
});

// ---------- the full map ----------
const mc = $id('map'), view = { x: 0, y: 0, k: 0.12 };
let drag = null;
function toggleMap(force) {
  const open = force != null ? force : !G.modal;
  if (open && (G.paused || $id('garage').classList.contains('open'))) return;
  G.modal = open; G.paused = open; mc.classList.toggle('open', open); $id('maphelp').classList.toggle('open', open);
  if (open) { view.x = G.player.x; view.y = G.player.y; drawMap(); } else OR.persist();
}
function drawMap() {
  const W = mc.width = innerWidth, H = mc.height = innerHeight, g = mc.getContext('2d'), k = view.k, P = G.player, sx = x => (x - view.x) * k + W / 2, sy = y => (y - view.y) * k + H / 2, cell = 8;
  let prev = 0;
  for (let j = 0; j < H; j += cell) for (let i = 0; i < W; i += cell) {       // the land: biome colour, shaded by which way it slopes
    const x = view.x + (i + cell / 2 - W / 2) / k, y = view.y + (j + cell / 2 - H / 2) / k, f = orFields(x, y), b = orPick(f[0], f[1], f[2]), h = orHeight(x, y, f, 0), col = OR_GROUND[b][G.season];
    const s = b === 5 || !i ? 1 : clamp(1 + (h - prev) * k * 0.9, 0.7, 1.25); prev = h;
    g.fillStyle = `rgb(${Math.min(255, (col >> 16 & 255) * s) | 0},${Math.min(255, (col >> 8 & 255) * s) | 0},${Math.min(255, (col & 255) * s) | 0})`; g.fillRect(i, j, cell, cell);
  }
  g.fillStyle = 'rgba(20,21,28,.18)'; g.fillRect(0, 0, W, H);
  const gx0 = Math.floor((view.x - W / 2 / k) / OR_GRID) - 1, gx1 = Math.ceil((view.x + W / 2 / k) / OR_GRID) + 1, gy0 = Math.floor((view.y - H / 2 / k) / OR_GRID) - 1, gy1 = Math.ceil((view.y + H / 2 / k) / OR_GRID) + 1;
  const each = fn => { for (let iy = gy0; iy <= gy1; iy++) for (let ix = gx0; ix <= gx1; ix++) fn(ix, iy); }, path = (pts, a, b) => { g.beginPath(); for (let i = a; i <= b; i += 2) g.lineTo(sx(pts[i].x), sy(pts[i].y)); g.lineTo(sx(pts[b].x), sy(pts[b].y)); g.stroke(); };
  g.lineJoin = g.lineCap = 'round';
  for (let pass = 0; pass < 2; pass++) each((ix, iy) => { for (let d = 0; d < 2; d++) {   // roads you have driven are bright, the rest faint
    const e = orEdge(ix, iy, d); if (!e) continue; const seen = X.roads[e.key];
    if (!pass) { g.strokeStyle = 'rgba(20,21,28,.55)'; g.lineWidth = [2, 3, 5][e.type] * (k > 0.1 ? 1.4 : 1) + 2; }
    else { g.globalAlpha = seen ? 1 : 0.4; g.strokeStyle = ['#c9a06a', '#f4f1e6', '#ffd257'][e.type]; g.lineWidth = [2, 3, 5][e.type] * (k > 0.1 ? 1.4 : 1); }
    path(e.pts, 0, e.pts.length - 1); g.globalAlpha = 1;
    if (pass && e.zone) { g.strokeStyle = '#ff8a3a'; g.lineWidth = 2; g.setLineDash([4, 4]); path(e.pts, e.zone[0], e.zone[1]); g.setLineDash([]); }
  } });
  if (gps || race) { g.strokeStyle = race ? '#6ab8ff' : G.fare ? '#78ff96' : '#c58cff'; g.lineWidth = 4; g.setLineDash([8, 6]); if (race) race.info.route.forEach(o => path(o[0].pts, 0, o[0].pts.length - 1)); else path(gps, 0, gps.length - 1); g.setLineDash([]); }
  g.font = '600 12px ui-monospace, Menlo, monospace'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(20,21,28,.85)';
  const label = (t, x, y, col) => { g.strokeText(t, x, y); g.fillStyle = col; g.fillText(t, x, y); };
  each((ix, iy) => {
    const key = ix + ',' + iy, p = orNode(ix, iy), x = sx(p.x), y = sy(p.y);
    if (orTown([ix, iy]) && orNodeEdges(ix, iy).length) { g.fillStyle = X.towns[key] ? '#f4f1e6' : 'rgba(244,241,230,.45)'; g.beginPath(); g.arc(x, y, 4, 0, TAU); g.fill(); if (X.towns[key] && k > 0.07) label(orName([ix, iy]), x, y - 8, '#f4f1e6'); }
    const m = orLandmark(ix, iy), r = orRace(ix, iy);
    if (m) { const mx = sx(m.x), my = sy(m.y), f = X.found[key]; g.fillStyle = f ? '#ffcf5c' : '#c58cff'; g.beginPath(); g.moveTo(mx, my - 7); g.lineTo(mx + 6, my + 5); g.lineTo(mx - 6, my + 5); g.fill(); if (f && k > 0.1) label(f, mx, my + 18, f ? '#ffcf5c' : '#c58cff'); }
    if (r) { const rx = sx(r.x), ry = sy(r.y), best = X.races[key]; for (let q = 0; q < 4; q++) { g.fillStyle = q % 3 ? '#1b1b22' : '#f4f1e6'; g.fillRect(rx - 6 + (q & 1) * 6, ry - 6 + (q >> 1) * 6, 6, 6); } if (k > 0.14) label(describe(r).name + (best ? ' ' + clock(best) : ''), rx, ry + 20, '#bfe0ff'); }
    for (let d = 0; d < 2; d++) { const e = orEdge(ix, iy, d); if (!e || e.trap < 0) continue; const t = e.pts[e.trap], best = X.traps[e.key]; g.fillStyle = '#f0b429'; g.fillRect(sx(t.x) - 3, sy(t.y) - 3, 6, 6); if (best && k > 0.14) label(best + ' km/h', sx(t.x), sy(t.y) - 7, '#f0b429'); }
  });
  if (G.fare) { g.fillStyle = '#78ff96'; g.beginPath(); g.arc(sx(G.fare.x), sy(G.fare.y), 7, 0, TAU); g.fill(); label(G.fare.name, sx(G.fare.x), sy(G.fare.y) - 11, '#78ff96'); }
  if (wp) { g.fillStyle = '#c58cff'; g.beginPath(); g.arc(sx(wp.x), sy(wp.y), 7, 0, TAU); g.fill(); label('Waypoint', sx(wp.x), sy(wp.y) - 11, '#c58cff'); }
  g.setTransform(1, 0, 0, 1, sx(P.x), sy(P.y)); g.rotate(P.heading); g.fillStyle = '#fff'; g.strokeStyle = '#14151c'; g.lineWidth = 2; g.beginPath(); g.moveTo(11, 0); g.lineTo(-7, -7); g.lineTo(-3, 0); g.lineTo(-7, 7); g.closePath(); g.stroke(); g.fill(); g.setTransform(1, 0, 0, 1, 0, 0);
  const n = o => Object.keys(o).length;
  $id('maphelp').textContent = `${OR_SEASONS[G.season]} · ${n(X.towns)} villages · ${n(X.found)} landmarks · ${n(X.roads)} roads driven · ${n(X.races)} races won or run · click: set waypoint · drag: pan · wheel: zoom · V or Esc: close`;
}
mc.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; mc.setPointerCapture(e.pointerId); });
mc.addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY; view.x -= dx / view.k; view.y -= dy / view.k; drawMap(); });
mc.addEventListener('pointerup', e => {
  if (drag && drag.moved < 6) { const x = view.x + (e.clientX - mc.width / 2) / view.k, y = view.y + (e.clientY - mc.height / 2) / view.k; wp = wp && Math.hypot(wp.x - x, wp.y - y) < 14 / view.k ? null : { x, y }; gps = null; gpsT = 0; if (wp && !G.fare && !race) gps = findRoute(G.player, G.player.surf.road ? { s: G.player.surf.near } : null, wp); drawMap(); }
  drag = null;
});
mc.addEventListener('wheel', e => { e.preventDefault(); view.k = clamp(view.k * (e.deltaY < 0 ? 1.2 : 1 / 1.2), 0.035, 0.45); drawMap(); }, { passive: false });
addEventListener('keydown', e => { const k = e.key.toLowerCase(); if (k === 'tab') e.preventDefault(); if (!e.repeat && $id('title').classList.contains('gone')) key(k); });
addEventListener('resize', () => { if (G.modal) drawMap(); });
$id('job').addEventListener('click', () => key('enter'));
Object.assign(OR, { describe, startRace, findRoute, toggleMap, drawMap, raceState: () => race, setWaypoint: p => { wp = p; gps = null; gpsT = 0; }, gpsPath: () => gps });
})();
