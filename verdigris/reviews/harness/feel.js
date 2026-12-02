// reviews/harness/feel.js — R1 gameplay-feel critic measurement harness (critic-owned; not game code).
// Loads the real game (game/main.js) with the page's URL params, stops the rAF loop and drives
// window.__verdigris.update(1/60) synchronously with scripted inputs, logging trajectories.
// Usage: feel.html?room=A5_warden_vestibule&shot=1&fresh=1&test=<name>[&abilities=all]
// Results go into <pre id=out> (read with chrome --dump-dom) and document.title.
import { testroom } from '../../game/testroom.js';

const Q = new URLSearchParams(location.search);
const out = [];
const log = (...a) => out.push(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '));
const r1 = (v) => Math.round(v * 10) / 10;

await import('../../game/main.js');
const V = window.__verdigris; V.loop.stop();
const { game, input, update, camera, scene, loadRoom, ROOMS, renderer } = V;
const DT = 1 / 60;

// ------------------------------------------------------------------ custom feel room
// 60x17: walls at col 0/59, floor row 13, pit cols 30-37 (floor at row 16, 48 px deep, not a hazard),
// wall-jump shaft cols 55-58 (inner wall col 54 rows 3-10), a hook ring, a spike strip, a ledge.
const rows = [];
for (let y = 0; y < 17; y++) {
  let s = '';
  for (let x = 0; x < 60; x++) {
    let c = '.';
    if (y === 0 || x === 0 || x === 59) c = '#';
    if (y >= 13 && !(x >= 30 && x <= 37 && y < 16)) c = '#';
    if (x === 54 && y >= 3 && y <= 10) c = '#';
    if (y === 12 && x >= 44 && x <= 46) c = '^';
    if (y === 9 && x >= 20 && x <= 24) c = '#';           // ledge 4 tiles up (64 px) at cols 20-24
    s += c;
  }
  rows.push(s);
}
ROOMS.feel = {
  env: testroom.env, layers: testroom.layers, fg: testroom.fg, front: testroom.front, wind: testroom.wind, tileStyle: testroom.tileStyle,
  id: 'feel', name: 'Feel Lab', district: 'A', map: { x: 40, y: 40 }, tiles: rows,
  legend: { '#': 1, '=': 2, '^': 3, '~': 5 },
  spawns: { default: [100, 208] }, doors: [], pickups: [], gates: [],
  hooks: [{ x: 13 * 16 + 8, y: 4 * 16 + 8 }],
  entities: (Q.get('enemy') ? [{ kind: Q.get('enemy'), x: +(Q.get('ex') || 300), y: +(Q.get('ey') || 208), opts: {} }] : []),
  lights: [],
};

// ------------------------------------------------------------------ helpers
const P = () => game.player, B = () => game.player.body;
let held = {};
function press(a) { input.pressTime[a] = input.time + DT; input.keys[a] = true; held[a] = true; }
function hold(a, on = true) { if (on && !input.keys[a]) input.pressTime[a] = input.time + DT; input.keys[a] = on; held[a] = on; }
function releaseAll() { for (const k in input.keys) input.keys[k] = false; held = {}; }
function step(n = 1, fn) { for (let i = 0; i < n; i++) { update(DT); fn && fn(i); } }
function room(id, x, y) { releaseAll(); loadRoom(id, { x, y, newPlayer: true }); game.mode = 'play'; step(20); }
const st = () => { const b = B(); return { x: b.x, y: b.y, vx: r1(b.vx), vy: r1(b.vy), g: b.onGround ? 1 : 0, s: P().state }; };

const tests = {};

// ---------- jump arc: full hold, taps of k frames
tests.jump = () => {
  const res = [];
  for (const k of [1, 2, 3, 4, 6, 8, 10, 12, 15, 20, 30, 60]) {
    room('feel', 100, 208);
    const y0 = B().y; let minY = y0, apexF = 0, landF = -1, f = 0, xs = [];
    press('jump');
    step(120, (i) => {
      if (i + 1 >= k) hold('jump', false);
      f = i + 1; const b = B();
      if (b.y < minY) { minY = b.y; apexF = f; }
      if (i > 2 && b.onGround && landF < 0) landF = f;
      if (k === 60) xs.push(y0 - b.y);
    });
    res.push({ holdF: k, height: y0 - minY, apexF, airF: landF });
    if (k === 60) log('fullJumpTrace(px above floor per frame)', xs.slice(0, 45).join(','));
  }
  log('JUMP', res);
  // horizontal reach: running full jump
  room('feel', 60, 208);
  hold('right'); step(30);
  const x0 = B().x; press('jump'); let land = -1, f = 0;
  step(120, (i) => { f++; if (i > 2 && B().onGround && land < 0) land = B().x; if (i > 40) hold('jump', false); });
  log('RUN_JUMP_REACH px', land - x0, 'tiles', r1((land - x0) / 16));
  // ledge test: jump onto 4-tile ledge (64px) at cols 20-24 -> should fail (max 52)
};

// ---------- ground accel / decel / turn
tests.run = () => {
  room('feel', 200, 208);
  let f = 0, tMax = -1; const x0 = B().x;
  hold('right'); step(40, (i) => { if (tMax < 0 && B().vx >= 120) tMax = i + 1; });
  const vtop = B().vx;
  hold('right', false); let stopF = -1; const xs = B().x;
  step(30, (i) => { if (stopF < 0 && B().vx === 0) stopF = i + 1; });
  log('RUN accel frames to 120:', tMax, 'vtop', vtop, 'decel frames to 0:', stopF, 'slide px', B().x - xs);
  // turn-around at full speed
  room('feel', 200, 208); hold('right'); step(30); hold('right', false); hold('left');
  let tf = -1; step(30, (i) => { if (tf < 0 && B().vx <= -120) tf = i + 1; });
  log('TURN frames from +120 to -120:', tf);
  // air control: jump straight up then hold right at apex
  room('feel', 200, 208); press('jump'); step(10); hold('right'); let af = -1; step(30, (i) => { if (af < 0 && B().vx >= 120) af = i + 1; });
  log('AIR accel frames 0->120:', af);
};

// ---------- coyote: run off the pit edge (col 30 starts at x=480), tap jump k frames after leaving ground
tests.coyote = () => {
  const res = [];
  for (const k of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
    room('feel', 400, 208); hold('right');
    let left = -1, jumped = false;
    step(80, (i) => {
      if (left < 0 && !B().onGround) left = i;
      if (left >= 0 && i === left + k) press('jump');
      if (left >= 0 && i === left + k + 1) hold('jump', false);
      if (left >= 0 && i > left + k && i <= left + k + 2 && B().vy < -200) jumped = true;
    });
    res.push(`${k}f:${jumped ? 'JUMP' : 'no'}`);
  }
  log('COYOTE (frames after first airborne frame; tap)', res.join(' '));
};

// ---------- buffer: short hop (held 4f), tap jump k frames before landing
tests.buffer = () => {
  const hop = (k, land) => {
    room('feel', 100, 208); press('jump'); let ok = false, landed = -1;
    step(90, (i) => {
      if (i === 3) hold('jump', false);
      if (k && i === land - k) press('jump');
      if (k && i === land + 6) hold('jump', false);
      if (landed < 0 && i > 3 && B().onGround) landed = i;
      if (landed >= 0 && i <= landed + 2 && B().vy < -100) ok = true;
    });
    return { landed, ok };
  };
  const land = hop(0).landed; const res = [];
  for (const k of [1, 2, 4, 6, 7, 8, 9, 10, 12]) res.push(`${k}f:${hop(k, land).ok ? 'JUMP' : 'no'}`);
  log('BUFFER (tap k frames before landing frame', land, ')', res.join(' '));
  room('feel', 100, 208); press('jump'); let n = 0, g0 = true;
  step(150, (i) => { const g = B().onGround; if (!g && g0) n++; g0 = g; });
  log('HOLD JUMP 150f -> jumps:', n);
  // attack buffer: press attack k frames before landing from hop
  const ab = [];
  for (const k of [2, 4, 6, 8]) {
    room('feel', 100, 208); press('jump'); let got = null;
    step(60, (i) => { if (i === 3) hold('jump', false); if (i === land - k) { press('attack'); } if (i === land - k + 1) hold('attack', false); if (P().attack && !got) got = P().attack.name + '@' + i; });
    ab.push(`${k}f:${got}`);
  }
  log('ATTACK pressed k f before landing ->', ab.join(' '));
};

// ---------- dash
tests.dash = () => {
  room('feel', 100, 208);
  const x0 = B().x; press('dash'); let f = 0, endF = -1, frozen = 0, lastX = x0; const tr = [];
  step(40, (i) => { const b = B(); tr.push(b.x - x0); if (b.x === lastX && P().state === 'dash') frozen++; lastX = b.x; if (endF < 0 && P().state !== 'dash' && i > 0) endF = i; });
  log('DASH ground: frames in dash', endF, 'dist at end', tr[endF], 'total after 40f', B().x - x0, 'frozen frames', frozen, 'trace', tr.slice(0, 20).join(','));
  // air dash: height change and second dash
  room('feel', 100, 208); press('jump'); step(15); const y0 = B().y, xa = B().x; press('dash'); step(14); hold('jump', false);
  log('AIR DASH dy during dash', B().y - y0, 'dx', B().x - xa);
  press('dash'); step(3); log('second air dash allowed?', P().state === 'dash');
  // dash cooldown on ground: spam
  room('feel', 100, 208); let dashes = 0, prev = '';
  for (let i = 0; i < 90; i++) { if (i % 2 === 0) press('dash'); step(1); if (P().state === 'dash' && prev !== 'dash') dashes++; prev = P().state; }
  log('DASH spam over 1.5s ->', dashes, 'dashes');
  // dash into the wall pit edge: dash off ledge keeps height?
  // dash buffered during attack
  room('feel', 100, 208); press('attack'); step(4); press('dash'); let dashedAt = -1; step(30, (i) => { if (dashedAt < 0 && P().state === 'dash') dashedAt = i + 5; });
  log('DASH pressed 4f into atk1 -> starts at frame', dashedAt, '(attack cancels into dash?)');
};

// ---------- wall slide / wall jump (right wall of shaft: col 54 inner wall x=864..880, outer col 59 x=944)
tests.wall = () => {
  // jump against inner wall face from the left side (wall at x=864, rows 3-10 => y 48..176)
  room('feel', 840, 208); hold('right'); press('jump'); const tr = [];
  let slideVy = [];
  step(60, (i) => { const b = B(); tr.push([b.x, b.y, r1(b.vy), P().sliding ? 1 : 0].join(':')); if (P().sliding) slideVy.push(b.vy); });
  log('WALL contact trace', tr.slice(0, 60).join(' '));
  log('WALL slide vy samples', slideVy.slice(-5));
  // wall jump: while sliding press jump with right held (toward wall)
  press('jump'); const wj = [];
  step(30, (i) => { const b = B(); wj.push([b.x, b.y, r1(b.vx), r1(b.vy)].join(':')); });
  log('WALLJUMP (holding toward wall)', wj.join(' '));
  // climb attempt: alternating wall jumps in shaft cols 55-58 (x 880..944)
  room('feel', 900, 208); releaseAll();
  let maxUp = 0; const y0 = B().y; let dir = 1;
  hold('right'); press('jump');
  for (let i = 0; i < 240; i++) {
    step(1);
    const b = B();
    if (P().sliding || (b.onWall && !b.onGround)) { hold(dir > 0 ? 'right' : 'left', false); dir = -dir; hold(dir > 0 ? 'right' : 'left'); press('jump'); }
    maxUp = Math.max(maxUp, y0 - b.y);
  }
  log('SHAFT climb (4-wide, alternating) max height px', maxUp, 'final y', B().y);
  // single-wall neutral climb: hold toward wall, jump each time we slide
  room('feel', 920, 208); releaseAll(); hold('right'); press('jump'); let m2 = 0; const y1 = B().y;
  for (let i = 0; i < 240; i++) { step(1); if (P().sliding) { press('jump'); } m2 = Math.max(m2, y1 - B().y); }
  log('SAME-WALL climb holding toward wall: max height px', m2);
};

// ---------- hook (ring at 216,72): stand under-left and press special
tests.hook = () => {
  room('feel', 150, 208); hold('right'); press('jump'); step(16); press('special');
  const tr = []; let attachF = -1;
  step(80, (i) => { const b = B(); tr.push([b.x, b.y, P().state[0]].join(':')); if (attachF < 0 && P().state === 'swing') attachF = i; });
  log('HOOK from jump (dist to ring ~', Math.round(Math.hypot(216 - 154, 72 - 160)), ') attachF', attachF, 'trace', tr.join(' '));
  // reach test: from ground at several distances
  const res = [];
  for (const dx of [40, 80, 100, 110, 120, 130, 150]) {
    room('feel', 216 - dx, 208); press('special'); let ok = false; step(30, () => { if (P().state === 'swing' || P().state === 'hookThrow') ok = ok || P().state; });
    const c = P().center;
    res.push(`${dx}:${ok || 'none'}(d=${Math.round(Math.hypot(216 - (216 - dx), 72 - (208 - 13)))})`);
  }
  log('HOOK ground reach', res.join(' '));
  // swing amplitude + release: hold right while swinging, release with jump at max forward
  room('feel', 150, 208); press('jump'); step(14); press('special'); hold('right');
  let maxVx = 0, best = null; const xs = [];
  step(150, (i) => { const b = B(); if (P().state === 'swing') { xs.push(Math.round(b.x)); if (b.vx > maxVx) { maxVx = b.vx; } } });
  log('SWING pump 150f: maxVx', r1(maxVx), 'x range', Math.min(...xs), Math.max(...xs), 'state', P().state);
  press('jump'); const rel = []; step(60, () => rel.push(B().x)); log('RELEASE dx over 1s', rel[59] - rel[0]);
};

// ---------- combat vs husk
tests.combo = () => {
  // mash attack in air-free: frame of each swing start
  room('feel', 100, 208); const starts = []; let prevA = null;
  for (let i = 0; i < 90; i++) { if (i % 3 === 0) press('attack'); step(1); const a = P().attack; if (a && a !== prevA) starts.push(`${i}:${a.name}`); prevA = a; }
  log('COMBO mash every 3f -> swing starts', starts.join(' '));
  room('feel', 100, 208); const s2 = []; prevA = null;
  for (let i = 0; i < 120; i++) { if (i % 20 === 0) press('attack'); step(1); const a = P().attack; if (a && a !== prevA) s2.push(`${i}:${a.name}`); prevA = a; }
  log('COMBO press every 20f -> swing starts', s2.join(' '));
  room('feel', 100, 208); const s3 = []; prevA = null;
  for (let i = 0; i < 120; i++) { if (i % 30 === 0) press('attack'); step(1); const a = P().attack; if (a && a !== prevA) s3.push(`${i}:${a.name}`); prevA = a; }
  log('COMBO press every 30f -> swing starts', s3.join(' '));
  // running attack speed
  room('feel', 100, 208); hold('right'); step(20); press('attack'); const v = []; step(18, () => v.push(r1(B().vx))); log('RUN+ATTACK vx', v.join(','));
};

tests.husk = () => {
  // husk at x=300 facing left; Wren at 200. god off. Stand still: log husk states + Wren damage.
  room('feel', 200, 208);
  const h = game.enemies[0]; let prev = '', t0 = 0; const ev = [];
  let hp0 = game.state.hp, hits = [];
  step(600, (i) => {
    if (h.state !== prev) { ev.push(`${r1(i / 60)}s:${h.state}`); prev = h.state; }
    if (game.state.hp < hp0) { hits.push(`${r1(i / 60)}s hp${game.state.hp} kb=${r1(B().vx)},${r1(B().vy)} inv=${r1(P().invuln)}`); hp0 = game.state.hp; }
  });
  log('HUSK states (wren idle at 100px)', ev.slice(0, 30).join(' '));
  log('HUSK damage on idle wren', hits.join(' | '));
  // kill husk with combo: approach and mash
  room('feel', 200, 208); const h2 = game.enemies[0]; let killF = -1, hs = 0; const hpT = [];
  let lastHp = h2.hp, stopF = 0;
  for (let i = 0; i < 400; i++) {
    const dx = h2.cx - P().center.x;
    releaseAll();
    if (Math.abs(dx) > 26) hold(dx > 0 ? 'right' : 'left'); else if (i % 4 === 0) press('attack');
    const before = input.time; step(1);
    if (h2.hp !== lastHp) { hpT.push(`${i}:${h2.hp} kbvx=${r1(h2.body.vx)} wrenRecoil=${r1(B().vx)}`); lastHp = h2.hp; }
    if (h2.dead && killF < 0) { killF = i; break; }
  }
  log('HUSK kill: frames', killF, 'hp trace', hpT.join(' | '), 'wren hp', game.state.hp);
};

tests.iframes = () => {
  room('feel', 200, 208); const h = game.enemies[0];
  // stand inside the husk: count damage events over 4 s
  let hp0 = game.state.hp; const hits = [];
  game.state.maxHp = 99; game.state.hp = 99; hp0 = 99;
  step(240, (i) => { const b = B(); b.x = h.body.x + 2; if (game.state.hp < hp0) { hits.push(r1(i / 60)); hp0 = game.state.hp; } });
  log('IFRAMES: damage times while overlapping husk', hits.join(','));
};

// ---------- enemy telegraph log (god=1 so we watch the full cycle)
tests.tele = () => {
  room('feel', +(Q.get('wx') || 200), 208);
  const e = game.enemies[0]; let prev = ''; const ev = [];
  step(900, (i) => { if (e.state !== prev) { ev.push(`${r1(i / 60)}:${e.state}`); prev = e.state; } });
  log('TELE', Q.get('enemy'), ev.slice(0, 40).join(' '));
};

// ---------- camera
tests.camera = () => {
  room('A1_causeway_bridge', 100, 208);
  const tr = []; hold('right');
  step(240, (i) => { if (i % 10 === 0) tr.push(`${Math.round(P().center.x - camera.x)}`); });
  log('CAM run right: player screen x every 10f', tr.join(','));
  hold('right', false); hold('left'); const tl = [];
  step(120, (i) => { if (i % 6 === 0) tl.push(`${Math.round(P().center.x - camera.x)}`); });
  log('CAM turn left: screen x every 6f', tl.join(','));
  // deadzone: small taps
  releaseAll(); step(120); const c0 = camera.x; hold('right'); step(4); hold('right', false); step(60);
  log('CAM 4f tap: player moved', 'cam moved', r1(camera.x - c0));
  // jump in place: camera y
  releaseAll(); step(60); const cy0 = camera.y; let maxD = 0; press('jump'); step(60, () => { maxD = Math.max(maxD, Math.abs(camera.y - cy0)); });
  log('CAM jump in place: max cam y delta', r1(maxD), 'room h 272 view 270 -> clamped');
  // A3 tall room: drop from the high ledge (row 7 cols 38-49 top y=112) to the floor y=480
  room('A3_spire_footing', 700, 112);
  const fy = []; hold('right'); let minS = 999, maxS = -999;
  step(120, (i) => { const sy = P().center.y - camera.y; minS = Math.min(minS, sy); maxS = Math.max(maxS, sy); if (i % 6 === 0) fy.push(`${Math.round(sy)}`); });
  log('CAM A3 fall: player screen y every 6f', fy.join(','), 'max', Math.round(maxS), '(view h 270)');
  // A3: jump up the scaffold, measure screen y extremes
  log('CAM A3 final cam', r1(camera.x), r1(camera.y), 'player', B().x, B().y);
};

// ---------- door transition A1 -> A2
tests.door = () => {
  room('A1_causeway_bridge', 1380, 208); hold('right');
  const tr = []; let r0 = game.roomId, switchF = -1;
  step(80, (i) => { tr.push(`${i}:${game.roomId === r0 ? 'A1' : 'A2'}:${B().x}:${r1(B().vx)}:f${r1(renderer.fade)}`); if (switchF < 0 && game.roomId !== r0) switchF = i; });
  log('DOOR run A1->A2', tr.slice(0, 60).join(' '));
  // jump through door
  room('A1_causeway_bridge', 1380, 208); hold('right'); step(20); press('jump'); const tj = [];
  step(60, (i) => tj.push(`${game.roomId.slice(0, 2)}:${B().x},${B().y}:${r1(B().vy)}:f${r1(renderer.fade)}`));
  log('DOOR jump A1->A2', tj.join(' '));
  // immediate back-track: walk left right after arriving
  releaseAll(); hold('left'); const tb = []; step(60, (i) => tb.push(`${game.roomId.slice(0, 2)}:${B().x}`)); log('DOOR immediate return', tb.join(' '));
};

// ---------- death / respawn loop
tests.death = () => {
  room('A2_lamplighters_rest', 100, 208);
  // light the wayflame: walk to it & press up
  hold('right'); let lit = false;
  step(200, () => { if (Math.abs(P().center.x - 254) < 8) { releaseAll(); press('up'); } });
  releaseAll(); step(120);
  log('WAYFLAME', JSON.stringify(game.state.wayflame), 'lit', [...(game.state.lit || [])]);
  room('A3_spire_footing', 300, 480);
  game.state.embers = 50;
  game.damagePlayer(9, 0);
  const tr = []; let ctrl = -1;
  step(400, (i) => { tr.push(`${game.mode[0]}${r1(renderer.fade)}`); if (ctrl < 0 && game.mode === 'play' && renderer.fade === 0 && !game.playerDead) ctrl = i; });
  log('DEATH: frames until control', ctrl, r1(ctrl / 60) + 's', 'room', game.roomId, 'pos', B().x, B().y, 'lostEmbers', JSON.stringify(game.state.lostEmbers));
  log('DEATH trace (mode/fade per 10f)', tr.filter((_, i) => i % 10 === 0).join(' '));
  // hazard: A1 broken span (cols 31-33) water
  room('A1_causeway_bridge', 420, 208); hold('right'); const hz = []; const hp0 = game.state.hp;
  step(120, (i) => hz.push(`${B().x},${B().y}:f${r1(renderer.fade)}:${game.mode[0]}`));
  log('HAZARD water span: hp', hp0, '->', game.state.hp, 'trace', hz.filter((_, i) => i % 4 === 0).join(' '));
};

// ---------- critical path bot: A1 -> A6 (hold right, jump at walls/gaps, attack enemies ahead)
tests.path = () => {
  const god = Q.get('god') === '1';
  room('A1_causeway_bridge', 72, 208);
  game.state.maxHp = +(Q.get('mhp') || 5); game.state.hp = game.state.maxHp;
  const log2 = []; let cur = game.roomId, t0 = 0, stuck = 0, lastX = 0, jumpHold = 0, hpAt = game.state.hp, deaths = 0, wasDead = false;
  const m = () => scene.map;
  const MAX = 60 * 240;
  for (let i = 0; i < MAX; i++) {
    const p = P(), b = p.body;
    if (game.roomId !== cur) { log2.push(`${cur} ${r1((i - t0) / 60)}s hpLost=${hpAt - game.state.hp}`); cur = game.roomId; t0 = i; hpAt = game.state.hp; }
    if (game.roomId === 'A6_warden_arena') break;
    if (game.playerDead && !wasDead) { deaths++; log2.push(`DIED in ${cur} at ${b.x},${b.y}`); }
    wasDead = game.playerDead;
    if (game.mode === 'textbox') { press('confirm'); step(1); continue; }
    releaseAll();
    // enemy ahead?
    let target = null;
    for (const e of game.enemies) { if (e.dead || e.dying) continue; const dx = e.cx - p.center.x, dy = e.cy - p.center.y; if (Math.abs(dx) < 34 && Math.abs(dy) < 40) target = e; }
    if (target) { if (target.cx < p.center.x) hold('left'); else hold('right'); if (i % 5 === 0) { input.keys.right = input.keys.left = false; press('attack'); if (target.cy < p.center.y - 20) hold('up'); } }
    else hold('right');
    const ahead = b.x + b.w + 6, footY = b.y + b.h + 2;
    const tAhead = m().at(ahead, footY), wallA = m().at(b.x + b.w + 3, b.y + b.h - 4);
    if (jumpHold > 0) { hold('jump'); jumpHold--; }
    else if (b.onGround && (tAhead === 0 || tAhead === 3 || tAhead === 5 || wallA === 1 || b.onWall === 1)) { press('jump'); jumpHold = 22; }
    step(1);
    if (Math.abs(b.x - lastX) < 1) stuck++; else stuck = 0; lastX = b.x;
    if (stuck > 240) { log2.push(`STUCK in ${cur} at ${b.x},${b.y}`); stuck = 0; break; }
  }
  log2.push(`end ${game.roomId} t=${r1(game.state.playTime)} hp=${game.state.hp} deaths=${deaths}`);
  log('PATH', log2.join(' | '));
};

// ---------- warden fight bot
tests.warden = () => {
  room('A6_warden_arena', 200, 208);
  game.state.maxHp = 99; game.state.hp = 99;
  hold('right'); let started = -1;
  for (let i = 0; i < 200 && started < 0; i++) { step(1); if (game.boss) started = i; }
  releaseAll();
  const w = game.boss; const ev = []; let prev = '', hp0 = game.state.hp; const dmg = []; let lastWhp = w ? w.hp : 0; const whp = [];
  const mode = Q.get('mode') || 'mash';
  let jumpHold = 0;
  const N = 60 * +(Q.get('secs') || 120);
  for (let i = 0; i < N; i++) {
    if (!w || w.dead || w.gone) { ev.push(`DEAD@${r1(i / 60)}`); break; }
    const p = P(), b = p.body, dx = w.cx - p.center.x;
    releaseAll();
    if (mode === 'mash') {
      // stay at ~26 px from the warden's body edge, mash attack, jump any shockwave within 40 px
      const edge = dx > 0 ? w.body.x - (b.x + b.w) : b.x - (w.body.x + w.body.w);
      if (edge > 10) hold(dx > 0 ? 'right' : 'left'); else if (edge < 2) hold(dx > 0 ? 'left' : 'right');
      if (i % 4 === 0) press('attack');
      const sw = (w.hazards || []).some((h) => Math.abs(h.x + 7 - p.center.x) < 40 && Math.sign(h.vx) === Math.sign(p.center.x - (h.x + 7)));
      if (jumpHold > 0) { hold('jump'); jumpHold--; } else if (sw && b.onGround) { press('jump'); jumpHold = 20; }
    }
    if (mode === 'space') {
      const edge = dx > 0 ? w.body.x - (b.x + b.w) : b.x - (w.body.x + w.body.w);
      const open = w.state === 'recover' || w.state === 'stagger' || w.weak > 0;
      const want = open ? 4 : 70;
      if (edge > want + 6) hold(dx > 0 ? 'right' : 'left'); else if (edge < want - 6) hold(dx > 0 ? 'left' : 'right');
      if (open && edge < 12 && i % 4 === 0) press('attack');
      const sw = (w.hazards || []).some((h) => Math.abs(h.x + 7 - p.center.x) < 40 && Math.sign(h.vx) === Math.sign(p.center.x - (h.x + 7)));
      if (jumpHold > 0) { hold('jump'); jumpHold--; } else if (sw && b.onGround) { press('jump'); jumpHold = 20; }
    }
    if (mode === 'idle') { /* stand still at spawn distance */ }
    step(1);
    if (w.state !== prev) { ev.push(`${r1(i / 60)}:${w.state}`); prev = w.state; }
    if (game.state.hp < hp0) { dmg.push(`${r1(i / 60)}s(${w.state})`); hp0 = game.state.hp; }
    if (w.hp !== lastWhp) { whp.push(`${r1(i / 60)}:${r1(w.hp)}`); lastWhp = w.hp; }
  }
  log('WARDEN start frame', started, 'hp', w && w.hp);
  log('WARDEN states', ev.join(' '));
  log('WARDEN hp', whp.join(' '));
  log('WREN dmg taken', dmg.length, dmg.join(' '));
};

// ---------- warden geometry: head hurtbox vs Wren up-slash reach
tests.wgeo = () => {
  room('A6_warden_arena', 600, 208);
  // force-spawn boss by walking to trigger
  B().x = 324; step(5);
  const w = game.boss; if (!w) { log('no boss'); return; }
  const bx = w.boxes();
  log('WARDEN body', JSON.stringify({ x: w.body.x, y: w.body.y, w: w.body.w, h: w.body.h }), 'hurtboxes', JSON.stringify(bx));
  log('WREN floor feet 208: full-jump apex feet', 208 - 52, 'upslash top', 208 - 52 - 36, 'perch top 160 -> apex feet', 160 - 52, 'upslash top', 160 - 52 - 36);
  // damageMult test: does box.weak ever reach damageMult?
  log('damageMult(slash, undefined) during weak', (w.weak = 1, w.damageMult('slash', undefined)), 'with weak box', w.damageMult('slash', { weak: true }));
  w.weak = 0;
};

// ---------- room walk sanity per room: list A rooms enemies + gates
tests.rooms = () => {
  for (const id of ['A1_causeway_bridge', 'A2_lamplighters_rest', 'A3_spire_footing', 'A4_chain_gallery', 'A5_warden_vestibule', 'A6_warden_arena']) {
    room(id, undefined, undefined);
    log(id, 'enemies', game.enemies.map((e) => `${e.kind}@${Math.round(e.cx)},${Math.round(e.feetY)}`).join(' '), 'spawn', JSON.stringify(scene.spawns.default), 'size', scene.map.pw, scene.map.ph);
  }
};

tests.huskdbg = () => {
  room('feel', 200, 208); const h = game.enemies[0]; const tr = [];
  step(240, (i) => { if (i % 10 === 0) tr.push(`${i}:${h.state}:hx${Math.round(h.cx)},${Math.round(h.feetY)}:f${h.facing}:wx${Math.round(P().center.x)}:ab${h.attackBoxes.length}:hp${game.state.hp}:inv${r1(P().invuln)}`); });
  log(tr.join(' '));
  log('enemies in scene.entities?', scene.entities.includes(h) || scene.entities.some((e) => e.src === h), 'game.enemies', game.enemies.length, 'kind', h.kind, 'dead', h.dead, 'display', h.display, 'harmless', h.harmless);
};
tests.combodist = () => {
  // husk to the right, facing the player; Wren stands 14 px from it and mashes (no movement)
  room('feel', 260, 208); const h = game.enemies[0]; h.facing = -1; h.body.x = 280; step(1);
  const tr = []; let prevA = null, lastHp = h.hp;
  for (let i = 0; i < 70; i++) {
    if (i % 3 === 0) press('attack'); step(1);
    const a = P().attack; const gap = Math.round(h.body.x - (B().x + B().w));
    if (a && a !== prevA) tr.push(`${i}:${a.name}:gap${gap}`); prevA = a;
    if (h.hp !== lastHp) { tr.push(`${i}:HIT->${h.hp}:gap${gap}`); lastHp = h.hp; }
    if (h.dead) { tr.push(`${i}:DEAD`); break; }
  }
  log('COMBO vs husk (stationary mash)', tr.join(' '));
};
tests.pogo = () => {
  // spikes at cols 44-46 row 12 (x 704..752, top half y 200..208). Jump from x=690 and down-slash over them.
  room('feel', 680, 208); hold('right'); press('jump'); const tr = []; let hp0 = game.state.hp, bounced = 0;
  step(90, (i) => {
    if (i === 14) { hold('down'); press('attack'); }
    if (i === 30) press('attack');
    if (i === 46) press('attack');
    if (i === 62) press('attack');
    if (B().vy < -200 && i > 5) bounced++;
    if (i % 3 === 0) tr.push(`${B().x},${B().y}:${r1(B().vy)}`);
  });
  log('POGO over spikes: hp', hp0, '->', game.state.hp, 'frames with vy<-200', bounced, 'trace', tr.join(' '));
};
tests.hurt = () => {
  room('feel', 200, 208); const x0 = B().x; P().hurt(1, B().x + 10); const tr = []; let locked = 0;
  step(60, (i) => { tr.push(`${B().x - x0},${208 - 18 - B().y}`); });
  log('HURT knockback (dx,dy above floor) per frame', tr.join(' '));
  // input after hurt: hold right immediately: when does vx turn positive?
  room('feel', 200, 208); P().hurt(1, B().x + 10); hold('right'); let f = -1; step(60, (i) => { if (f < 0 && B().vx > 0) f = i; });
  log('HURT control regained (vx>0 holding toward) at frame', f, '(incl 10f hitstop)');
};
tests.bufdbg = () => {
  room('feel', 100, 208); press('jump'); const tr = [];
  step(30, (i) => {
    if (i === 3) hold('jump', false);
    if (i === 18) press('jump');
    if (i === 19) hold('jump', false);
    tr.push(`${i}:y${B().y}:vy${r1(B().vy)}:g${B().onGround ? 1 : 0}:c${r1(P().coyote * 60)}:pt${input.pressTime.jump !== undefined ? r1((input.time - input.pressTime.jump) * 60) : '-'}:${P().state}:${P().clip}`);
  });
  log(tr.join(' '));
};
const name = Q.get('test') || 'jump';
try { (tests[name] || (() => log('no test', name)))(); } catch (e) { log('HARNESS ERROR', String(e.stack || e)); }
document.getElementById('out').textContent = out.join('\n');
document.title = 'FEEL done ' + name;
