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
let prevHeld = {};   // keys held at the end of the previous frame (so per-frame releaseAll()+hold() doesn't re-press)
function hold(a, on = true) { if (on && !input.keys[a] && !prevHeld[a]) input.pressTime[a] = input.time + DT; input.keys[a] = on; held[a] = on; }
function releaseAll() { prevHeld = { ...input.keys }; for (const k in input.keys) input.keys[k] = false; held = {}; }
function step(n = 1, fn) { for (let i = 0; i < n; i++) { update(DT); prevHeld = {}; fn && fn(i); } }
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

// ================================================================== R2 additions
// long flat room for camera measurements (no pits)
{
  const fr = []; for (let y = 0; y < 17; y++) { let r = ''; for (let x = 0; x < 120; x++) r += (y === 0 || x === 0 || x === 119 || y >= 13) ? '#' : '.'; fr.push(r); }
  ROOMS.flat = { ...ROOMS.feel, id: 'flat', name: 'Flat Lab', tiles: fr, hooks: [], entities: [], map: { x: 44, y: 44 } };
}
tests.camera2 = () => {
  room('flat', 200, 208); hold('right'); const tr = [];
  step(240, (i) => { if (i % 10 === 0) tr.push(Math.round(P().center.x - camera.x)); });
  log('CAM2 run right screen x /10f', tr.join(','));
  hold('right', false); hold('left'); const tl = [];
  step(150, (i) => { if (i % 10 === 0) tl.push(Math.round(P().center.x - camera.x)); });
  log('CAM2 turn+run left screen x /10f', tl.join(','));
  releaseAll(); step(90); const c0 = camera.x; hold('right'); step(4); hold('right', false); step(60);
  log('CAM2 4f tap after idle: cam moved', r1(camera.x - c0));
  // combat jitter: alternate facing every 12 f while attacking
  releaseAll(); step(60); const c1 = camera.x; let mx = 0;
  for (let i = 0; i < 120; i++) { if (i % 12 === 0) { releaseAll(); hold(i % 24 ? 'left' : 'right'); press('attack'); } if (i % 12 === 3) releaseAll(); step(1); mx = Math.max(mx, Math.abs(camera.x - c1)); }
  log('CAM2 turn-attack spam 2s: max cam drift', r1(mx));
};

// ---------- generic waypoint bot
// wp: {x,y} stand at feet (x,y) · {hook:true,x,y} hook ring near · {climb:+1|-1, y} wall-climb until feet<y · {exit:'R'|'L'|'U'|'D'}
function routeBot(plan, opts = {}) {
  const res = []; let pi = 0, wi = 0, t0 = 0, jumpHold = 0, wpT = 0, hpAt = game.state.hp, deaths = 0, wasDead = false, lastRoom = game.roomId, roomT = 0;
  const A = game.state.abilities;
  const MAX = 60 * (opts.secs || 300);
  for (let i = 0; i < MAX; i++) {
    if (game.playerDead && !wasDead) { deaths++; res.push(`DIED ${game.roomId} @${B().x},${B().y}`); }
    wasDead = game.playerDead;
    if (game.state.hp < (routeBot.lastHp ?? game.state.hp)) { let ne = null, nd = 1e9; for (const e of game.enemies) { const d = Math.hypot(e.cx - P().center.x, e.cy - P().center.y); if (d < nd) { nd = d; ne = e; } } res.push(`HIT ${game.roomId} @${B().x},${B().y} by ${ne ? (ne.kind + ':' + ne.state + ':' + Math.round(nd) + 'px') : 'hazard?'}`); }
    routeBot.lastHp = game.state.hp;
    if (game.roomId !== lastRoom) {
      res.push(`${lastRoom} ${r1((i - roomT) / 60)}s hp-${hpAt - game.state.hp}`); hpAt = game.state.hp; roomT = i; lastRoom = game.roomId;
      const k = plan.findIndex((p) => p[0] === game.roomId); if (k >= 0) { pi = k; wi = 0; wpT = 0; }
      if (opts.stopAt && game.roomId === opts.stopAt) break;
    }
    if (game.mode === 'textbox' || game.mode === 'cinematic') { releaseAll(); if (game.mode === 'textbox') press('confirm'); step(1); continue; }
    if (game.playerDead || game.mode !== 'play') { releaseAll(); step(1); continue; }
    const pl = plan[pi]; if (!pl || pl[0] !== game.roomId) { releaseAll(); step(1); continue; }
    const wp = pl[1][wi]; const p = P(), b = p.body, c = p.center, feet = b.y + b.h;
    releaseAll();
    if (!wp) { step(1); continue; }
    wpT++;
    if (opts.trace && i % 4 === 0) res.push(`t${i}:w${wi}:${b.x},${feet}${b.onGround ? 'G' : ''}:${p.state}`);
    if (wpT > 60 * (wp.t || 10)) { res.push(`STUCK ${game.roomId} wp${wi} ${JSON.stringify(wp)} at ${b.x},${b.y}`); break; }
    // fight anything adjacent
    let tgt = null; for (const e of game.enemies) { if (e.dead || e.dying || e.isBoss) continue; if (Math.abs(e.cx - c.x) < 30 && Math.abs(e.cy - c.y) < 30) tgt = e; }
    if (tgt && !opts.noFight && i % 5 === 0 && b.onGround) { hold(tgt.cx < c.x ? 'left' : 'right'); press('attack'); if (tgt.cy < c.y - 16) hold('up'); step(1); continue; }
    if (tgt && !opts.noFight && i % 5 === 0 && !b.onGround) { press('attack'); }
    if (wp.exit) {
      const d = wp.exit; if (d === 'R') hold('right'); if (d === 'L') hold('left');
      if (d === 'U') { const dx = (wp.x ?? c.x) - c.x; if (Math.abs(dx) > 3) hold(dx > 0 ? 'right' : 'left'); if (jumpHold > 0) { hold('jump'); jumpHold--; } else if (b.onGround) { press('jump'); jumpHold = 22; } else if (b.vy > 0 && A.updraft && p.airJumps > 0) press('jump'); }
      if (d === 'D') { const dx = (wp.x ?? c.x) - c.x; if (Math.abs(dx) > 3) hold(dx > 0 ? 'right' : 'left'); else if (b.onGround) { hold('down'); press('jump'); } }
      if ((d === 'R' || d === 'L') && b.onGround && jumpHold === 0) {
        const s2 = d === 'R' ? 1 : -1, ax = s2 > 0 ? b.x + b.w + 6 : b.x - 7, ta = scene.map.at(ax, feet + 2), wa = scene.map.at(ax, feet - 4);
        if (b.onWall === s2 || wa === 1 || !(ta === 1 || ta === 2)) { press('jump'); jumpHold = 22; }
      }
      if (jumpHold > 0 && d !== 'U') { hold('jump'); jumpHold--; }
      step(1); continue;
    }
    if (wp.climb) {
      if (b.onGround && wp.x !== undefined && Math.abs(wp.x - c.x) > 3) { hold(wp.x > c.x ? 'right' : 'left'); step(1); continue; }
      hold(wp.climb > 0 ? 'right' : 'left');
      if (jumpHold > 0) { hold('jump'); jumpHold--; }
      if (b.onGround || p.sliding) { press('jump'); jumpHold = 20; }
      else if (!b.onGround && !p.sliding && b.vy > 40 && p.wallCoyote > 0) press('jump');
      if (feet < wp.y) { wi++; wpT = 0; }
      step(1); continue;
    }
    if (wp.hook) {
      const dx = wp.x - c.x; if (Math.abs(dx) > 6) hold(dx > 0 ? 'right' : 'left');
      if (p.state === 'swing') { if ((wp.rel === 'R' && b.vx > 150 && c.x > wp.x) || (wp.rel === 'L' && b.vx < -150 && c.x < wp.x) || p.hook?.t > 3) { press('jump'); wi++; wpT = 0; } }
      else if (b.onGround) { press('jump'); jumpHold = 20; }
      else if (b.vy > -60) press('special');
      if (jumpHold > 0) { hold('jump'); jumpHold--; }
      step(1); continue;
    }
    const dx = wp.x - c.x, dy = feet - wp.y; // dy>0: target is higher
    if (Math.abs(dx) > 3) hold(dx > 0 ? 'right' : 'left');
    if (jumpHold > 0) { hold('jump'); jumpHold--; }
    else if (b.onGround && dy > 6 && Math.abs(dx) < (wp.jd || 44)) { press('jump'); jumpHold = 22; }
    else if (b.onGround && dy < -6 && Math.abs(dx) < 10 && p.standingOnOneway && p.standingOnOneway(scene.physics)) { hold('down'); press('jump'); }
    else if (!b.onGround && b.vy > 20 && feet > wp.y - 2 && dy > 0 && A.updraft && p.airJumps > 0 && wp.dj !== false) { press('jump'); jumpHold = 18; }
    if (!b.onGround && b.vy > -50 && Math.abs(dx) > 40 && A.dash && wp.dash && p.dashCd <= 0 && p.airDashes > 0) press('dash');
    if (b.onGround && Math.abs(dx) < (wp.tol || 10) && Math.abs(dy) < 6) { wi++; wpT = 0; }
    step(1);
  }
  res.push(`end ${game.roomId} t=${r1(game.state.playTime)} hp=${game.state.hp}/${game.state.maxHp} deaths=${deaths}`);
  return res;
}
const T16 = (tx) => tx * 16 + 8, F16 = (ty) => ty * 16; // tile col centre / feet y on top of row ty
const ROUTES = {
  A1_causeway_bridge: [{ exit: 'R', t: 30 }],
  A2_lamplighters_rest: [{ exit: 'R', t: 15 }],
  A3_spire_footing: [{ x: T16(35), y: F16(28) }, { x: T16(30), y: F16(26), jd: 400 }, { x: T16(35), y: F16(24), jd: 400 }, { x: T16(37), y: F16(24), tol: 4 }, { x: T16(45), y: F16(22), jd: 400 }, { exit: 'R' }],   // R3: 2-tile stair
  A4_chain_gallery: [{ x: T16(39), y: F16(11) }, { x: T16(43), y: F16(9), jd: 400 }, { x: T16(45), y: F16(9), tol: 4 }, { x: T16(49), y: F16(7), jd: 400 }, { x: T16(48), y: F16(7), tol: 4 }, { exit: 'R' }],   // R3: 2+2+2 climb, exit R jumps the 3-tile gap
  A5_warden_vestibule: [{ exit: 'R', t: 15 }],
  // C route (abilities=all): up from A4 hatch
  C1_smog_stairs: [{ x: T16(13), y: F16(33), tol: 4 }, { x: T16(16), y: F16(30), jd: 400 }, { x: T16(19), y: F16(30), tol: 4 }, { x: T16(24), y: F16(27), jd: 400 }, { x: T16(22), y: F16(27), tol: 4 }, { x: T16(17), y: F16(24), jd: 400 }, { x: T16(14), y: F16(24), tol: 4 }, { x: T16(8), y: F16(22), jd: 400 }, { x: T16(10), y: F16(22), tol: 4 }, { x: T16(15), y: F16(19), jd: 400 }, { x: T16(18), y: F16(19), tol: 4 }, { x: T16(24), y: F16(16), jd: 400 }, { x: T16(21), y: F16(16), tol: 4 }, { x: T16(16), y: F16(13), jd: 400 }, { x: T16(13), y: F16(13), tol: 4 }, { x: T16(5), y: F16(11), jd: 400, dash: true }, { x: T16(7), y: F16(11), tol: 4 }, { x: T16(12), y: F16(8), jd: 400 }, { x: T16(12), y: F16(5) }, { x: T16(13), y: F16(2) }, { exit: 'U', x: T16(13) }],
  C2_lantern_rooftops: [{ x: T16(47), y: F16(14) }, { x: T16(52), y: F16(12), jd: 120 }, { x: T16(56), y: F16(12), tol: 4 }, { x: T16(66), y: F16(11), jd: 400, dash: true }, { exit: 'R', t: 40 }],
  C3_lantern_market: [{ exit: 'R', t: 15 }],
  C4_belfry_shrine: [{ x: T16(6), y: F16(27) }, { x: T16(9), y: F16(27), tol: 4 }, { x: T16(17), y: F16(24), jd: 400, dash: true }, { x: T16(22), y: F16(24), tol: 4 }, { x: T16(26), y: F16(21), jd: 400 }, { x: T16(24), y: F16(21), tol: 4 }, { x: T16(17), y: F16(19), jd: 400 }, { x: T16(14), y: F16(19), tol: 4 }, { x: T16(13), y: F16(16), jd: 400 }, { x: T16(13), y: F16(13) }, { x: T16(6), y: F16(13), t: 8 }, { exit: 'R', t: 20 }],
};
tests.apath = () => {
  room('A1_causeway_bridge', 72, 208);
  if (Q.get('mhp')) { game.state.maxHp = +Q.get('mhp'); game.state.hp = game.state.maxHp; }
  const plan = Object.entries(ROUTES).filter(([k]) => k[0] === 'A');
  log('APATH', routeBot(plan, { stopAt: 'A6_warden_arena', secs: 300 }).join(' | '));
};
tests.cpath = () => {
  // start in A4 under the C1 hatch with abilities from the URL
  room('A4_chain_gallery', T16(41), F16(2));
  if (Q.get('mhp')) { game.state.maxHp = +Q.get('mhp'); game.state.hp = game.state.maxHp; }
  const plan = [['A4_chain_gallery', [{ exit: 'U', x: T16(41) }]], ...Object.entries(ROUTES).filter(([k]) => k[0] === 'C')];
  log('CPATH', routeBot(plan, { stopAt: 'C5_bridge_of_strings', secs: 300 }).join(' | '), 'abil', Object.keys(game.state.abilities).filter((k) => game.state.abilities[k]).join('+'));
};
tests.d3 = () => {
  // enter D3 from D2 (top-left door), drop down the right side, grab cling, climb the pillar, exit to D4
  room('D3_foundry_shaft', 40, 208);
  if (Q.get('mhp')) { game.state.maxHp = +Q.get('mhp'); game.state.hp = game.state.maxHp; }
  const plan = [['D3_foundry_shaft', [{ x: T16(25), y: F16(47), t: 12 }, { x: T16(5), y: F16(47), t: 12, tol: 14 }, { climb: 1, x: T16(13) - 2, y: F16(30) - 4, t: 25 }, { x: T16(5), y: F16(30), jd: 70 }, { exit: 'L' }]]];
  const r = routeBot(plan, { stopAt: 'D4_slag_gantries', secs: 120, trace: !!Q.get('trace') });
  log('D3', r.join(' | '), 'cling=', game.state.abilities.cling);
};

// ---------- generic boss bot: walk to the trigger, then mash/space/idle
tests.boss = () => {
  const id = Q.get('arena') || 'A6_warden_arena', def = ROOMS[id];
  const trig = def.bossTrigger || { x: 320, y: def.tiles.length * 16 - 64 };
  room(id, trig.x - 40, trig.y);
  game.state.maxHp = +(Q.get('mhp') || 99); game.state.hp = game.state.maxHp;
  let started = -1;
  for (let i = 0; i < 400 && started < 0; i++) { releaseAll(); hold(trig.x > P().center.x ? 'right' : 'left'); step(1); if (game.boss) started = i; }
  releaseAll();
  const w = game.boss; if (!w) { log('BOSS never started', id, 'player', B().x, B().y, 'arena', JSON.stringify(game.arena)); return; }
  const ev = []; let prev = '', hp0 = game.state.hp; const dmg = []; let lastWhp = w.hp; const whp = []; let jumpHold = 0, deaths = 0;
  const mode = Q.get('mode') || 'mash', N = 60 * +(Q.get('secs') || 180);
  const A = game.state.abilities; let endT = -1;
  for (let i = 0; i < N; i++) {
    if (w.dead || w.gone) { endT = i; ev.push(`DEAD@${r1(i / 60)}`); break; }
    if (game.playerDead) { deaths++; ev.push(`WREN DIED@${r1(i / 60)}`); break; }
    const p = P(), b = p.body;
    // target: the weakest exposed hurtbox, else body
    const hb = (w.hurtBoxes || []); let tg = hb.find((h) => h.weak) || hb[hb.length - 1] || w.body;
    const tx = tg ? tg.x + tg.w / 2 : w.cx, ty = tg ? tg.y + tg.h / 2 : w.cy;
    const dx = tx - p.center.x, dy = ty - p.center.y;
    releaseAll();
    const threat = (w.hazards || []).some((h) => Math.abs((h.x + (h.w || 14) / 2) - p.center.x) < 44 && Math.abs((h.y + (h.h || 14) / 2) - p.center.y) < 40);
    if (mode === 'mash') {
      if (Math.abs(dx) > 18) hold(dx > 0 ? 'right' : 'left');
      if (i % 4 === 0) { press('attack'); if (dy < -24) hold('up'); }
      if (dy < -30 && b.onGround && jumpHold === 0) { press('jump'); jumpHold = 22; }
    } else if (mode === 'space') {
      const open = ['recover', 'stagger'].includes(w.state) || w.weakOpen;
      const want = open ? 14 : 90;
      if (Math.abs(dx) > want + 8) hold(dx > 0 ? 'right' : 'left'); else if (Math.abs(dx) < want - 8) hold(dx > 0 ? 'left' : 'right');
      if (open && Math.abs(dx) < 30 && i % 4 === 0) { press('attack'); if (dy < -24) hold('up'); }
      if (open && dy < -30 && b.onGround && jumpHold === 0) { press('jump'); jumpHold = 22; }
    }
    if (jumpHold > 0) { hold('jump'); jumpHold--; } else if (threat && b.onGround && mode !== 'idle') { press('jump'); jumpHold = 20; }
    else if (threat && !b.onGround && A.updraft && p.airJumps > 0 && b.vy > 0 && mode !== 'idle') press('jump');
    step(1);
    if (w.state !== prev) { ev.push(`${r1(i / 60)}:${w.state}`); prev = w.state; }
    if (game.state.hp < hp0) { dmg.push(`${r1(i / 60)}(${w.state})`); hp0 = game.state.hp; }
    if (w.hp !== lastWhp) { whp.push(`${r1(i / 60)}:${r1(w.hp)}`); lastWhp = w.hp; }
  }
  log('BOSS', id, w.name || w.kind, 'maxHp', w.maxHp, 'mode', mode, 'kill', endT >= 0 ? r1(endT / 60) + 's' : 'NO', 'hpLeft', r1(w.hp), 'dmgTaken', dmg.length);
  log('STATES', ev.slice(0, 80).join(' '));
  log('HP', whp.slice(0, 40).join(' '), whp.length > 40 ? '...' : '');
  log('DMG', dmg.join(' '));
  log('FLAGS', JSON.stringify(game.state.flags), 'arena', JSON.stringify(game.arena && { started: game.arena.started, done: game.arena.done }));
};

// ---------- full loop: rest at A5, die in A6 with embers, respawn, recover embers; then fast travel
tests.loop = () => {
  room('A5_warden_vestibule', 200, 208);
  const wf = ROOMS.A5_warden_vestibule.wayflame || {}; const out2 = [];
  // walk to the wayflame and press up
  for (let i = 0; i < 300 && !game.state.lit.has('A5_warden_vestibule'); i++) { releaseAll(); const dx = (wf.x ?? 248) - P().center.x; if (Math.abs(dx) > 4) hold(dx > 0 ? 'right' : 'left'); else press('up'); step(1); }
  step(60); out2.push(`lit A5=${game.state.lit.has('A5_warden_vestibule')} wayflame=${JSON.stringify(game.state.wayflame)}`);
  game.state.embers = 77;
  room('A6_warden_arena', 340, 208); // trigger -> boss
  let t = 0; while (!game.playerDead && t < 60 * 120) { releaseAll(); step(1); t++; }
  out2.push(`died after ${r1(t / 60)}s idle in A6; lostEmbers=${JSON.stringify(game.state.lostEmbers)} embers=${game.state.embers}`);
  let ctrl = -1; for (let i = 0; i < 600; i++) { releaseAll(); step(1); if (ctrl < 0 && game.mode === 'play' && !game.playerDead && renderer.fade === 0) { ctrl = i; break; } }
  out2.push(`respawn control after ${r1(ctrl / 60)}s in ${game.roomId} at ${B().x},${B().y} hp=${game.state.hp}/${game.state.maxHp}`);
  // run back into A6 and pick up the embers (boss wakes again: arena)
  let got = false, tt = 0, startEm = game.state.embers;
  for (let i = 0; i < 60 * 40 && !got; i++) {
    releaseAll(); const le = game.state.lostEmbers;
    if (game.roomId !== 'A6_warden_arena') hold('right'); else if (le) hold(le.x > P().center.x ? 'right' : 'left');
    if (B().onWall && B().onGround) press('jump');
    step(1); tt = i; if (!game.state.lostEmbers && game.state.embers > startEm) got = true;
    if (game.playerDead) { out2.push(`died again during runback at ${r1(i / 60)}s`); break; }
  }
  step(180);
  out2.push(`runback+recover: ${got ? 'OK' : 'FAIL'} in ${r1(tt / 60)}s embers=${game.state.embers} room=${game.roomId}`);
  log('LOOP', out2.join(' | '));
};
tests.pitdbg = () => {
  room('A1_causeway_bridge', 72, 208); const tr = []; let was = false;
  step(1);
  for (let i = 0; i < 600; i++) { releaseAll(); hold('right'); step(1); const b = B(); if (i % 6 === 0 || game.playerDead !== was) tr.push(`${i}:${b.x},${b.y}:hp${game.state.hp}:${game.mode}:d${game.playerDead ? 1 : 0}:f${r1(renderer.fade)}`); was = game.playerDead; if (game.roomId !== 'A1_causeway_bridge') break; }
  log(tr.slice(40, 100).join(' '));
};
tests.c1dbg = () => {
  room('C1_smog_stairs', T16(12), F16(33)); const tr = [];
  for (let i = 0; i < 90; i++) { releaseAll(); if (i < 30) hold('right'); if (i === 30) press('jump'); if (i > 30 && i < 52) hold('jump'); step(1); const b = B(); if (i % 3 === 0) tr.push(`${i}:${b.x},${b.y + b.h}:g${b.onGround ? 1 : 0}:vy${r1(b.vy)}`); }
  log('C1 entry feet trace', tr.join(' '), 'map at feet', scene.map.at(B().x + 4, B().y + 19), 'ph', scene.map.ph);
};
tests.jdbg = () => {
  const [rm, x, y, dir, holdF, runF] = (Q.get('args') || 'A3_spire_footing,516,432,1,40,0').split(',');
  room(rm, +x, +y); const tr = [];
  for (let i = 0; i < 70; i++) { releaseAll(); if (i >= +runF) hold(+dir > 0 ? 'right' : 'left'); if (i === +runF) press('jump'); else if (i > +runF && i < +runF + +holdF) hold('jump'); step(1); const b = B(); if (i % 2 === 0) tr.push(`${b.x},${b.y + b.h}${b.onGround ? 'G' : ''}`); }
  log('JDBG', rm, tr.join(' '));
};
tests.a3dbg = () => {
  room('A3_spire_footing', 40, 480);
  log(routeBot([['A3_spire_footing', ROUTES.A3_spire_footing]], { stopAt: 'A4_chain_gallery', secs: 20, trace: true }).join(' '));
};
tests.misc2 = () => {
  // dash-jump: dash on ground, press jump 5 f into the dash
  room('feel', 100, 208); press('dash'); let j = -1; step(5); press('jump'); step(30, (i) => { if (j < 0 && B().vy < -200) j = i; }); hold('jump', false);
  log('DASHJUMP: jump fired', j >= 0 ? `at +${j}f` : 'NO', 'x', B().x);
  // ledge nudge: fall past the pit's far edge (x=608) missing by 1..4 px
  const res = [];
  for (const miss of [1, 2, 3, 4, 5]) { room('feel', 560, 150); const b = B(); b.x = 608 - b.w - 0 + 0 - miss + b.w - b.w; b.x = 608 - b.w + 0 - miss + 0; b.x = 600 - miss; b.vx = 0; b.vy = 50; P().airT = 1; let landed = null; step(40, () => { if (B().onGround && !landed) landed = `${B().x},${B().y + 18}`; }); res.push(`miss${miss}:${landed}`); }
  log('LEDGE nudge (body right edge short of the ledge by k px)', res.join(' '));
  // min hop
  room('feel', 100, 208); press('jump'); hold('jump', false); let mn = 0; const y0 = B().y; step(40, () => { mn = Math.max(mn, y0 - B().y); }); log('MIN HOP px', mn);
};
tests.wweak = () => {
  room('A6_warden_arena', 324, 208); step(5);
  const w = game.boss; if (!w) { log('no boss'); return; }
  w.opts.force = 'slam'; const ev = []; let prev = null;
  for (let i = 0; i < 60 * 8; i++) {
    releaseAll(); B().x = 560; step(1);
    const head = w.hurtBoxes.find((h) => h.part === 'head') || {};
    const key = `${w.state}:${head.weak ? 'W' : '-'}:${head.y}-${head.y + head.h}`;
    if (key !== prev) { ev.push(`${r1(i / 60)}:${key}`); prev = key; }
  }
  log('WARDEN slam cycle head box (y range, W=weak)', ev.join(' '));
  log('Wren upslash top from floor', 208 - 51 - 36, 'from perch', 160 - 51 - 36);
  // camera zone: Wren far left, boss at its spot
  w.opts.force = null; B().x = 60; for (let i = 0; i < 120; i++) { releaseAll(); B().x = 60; step(1); }
  log('BOSS CAM: wren x', B().x, 'boss cx', Math.round(w.cx), 'cam x', r1(camera.x), 'boss on-screen x', Math.round(w.cx - camera.x), 'wren screen x', Math.round(P().center.x - camera.x));
};
tests.nudge = () => {
  // body right edge 1-3 px short of the pit's far ledge (x=608, top y=208); fall from various heights (vy at the lip varies)
  let ok = 0, n = 0; const det = [];
  for (const miss of [1, 2, 3]) for (let h = 0; h < 12; h++) {
    room('feel', 560, 100); const b = B(); b.x = 600 - miss; b.y = 120 + h * 3; b.vx = 0; b.vy = 80; P().airT = 1; b.onGround = false;
    let res = 'pit'; step(40, () => { if (B().onGround && res === 'pit') res = B().y + 18 === 208 ? 'ledge' : 'pit'; });
    n++; if (res === 'ledge') ok++; if (h < 3) det.push(`m${miss}h${h}:${res}`);
  }
  log('LEDGE NUDGE success', ok, '/', n, det.join(' '));
};
tests.bosscam = () => {
  room('A6_warden_arena', 324, 208); step(5); const w = game.boss; const tr = [];
  for (let i = 0; i < 300; i++) { releaseAll(); hold('left'); step(1); if (i % 30 === 0) tr.push(`wren${Math.round(P().center.x - camera.x)}/boss${Math.round(w.cx - camera.x)}`); }
  log('BOSSCAM walking left to the wall (screen x, view 0..480)', tr.join(' '));
};
tests.travel = () => {
  game.state.lit.add('A2_lamplighters_rest'); game.state.lit.add('C3_lantern_market');
  room('C3_lantern_market', 100, 208);
  const wf = ROOMS.C3_lantern_market.wayflame; const o = [];
  for (let i = 0; i < 300; i++) { releaseAll(); const dx = wf.x - P().center.x; if (Math.abs(dx) > 3) hold(dx > 0 ? 'right' : 'left'); else { step(1); break; } step(1); }
  releaseAll(); step(5); press('map'); step(2); o.push(`mode=${game.mode} atWayflame=${!!game.atWayflame}`);
  // choose A2 (cycle until selected) then confirm
  let sel = null;
  for (let k = 0; k < +(Q.get('n') || 1); k++) { press('right'); step(2); releaseAll(); step(1); }
  press('jump'); let t = -1; for (let i = 0; i < 200; i++) { releaseAll(); step(1); if (game.roomId !== 'C3_lantern_market' && game.mode === 'play' && renderer.fade === 0) { t = i; break; } }
  o.push(`after confirm: room=${game.roomId} mode=${game.mode} t=${r1(t / 60)}s pos=${B().x},${B().y}`);
  log('TRAVEL', o.join(' | '));
};

const name = Q.get('test') || 'jump';
try { (tests[name] || (() => log('no test', name)))(); } catch (e) { log('HARNESS ERROR', String(e.stack || e)); }
document.getElementById('out').textContent = out.join('\n');
document.title = 'FEEL done ' + name;
