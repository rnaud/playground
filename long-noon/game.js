// game.js — The Long Noon: walk, talk, gather three sun-shards, light the Lantern.
import { SplatBuilder, SplatRenderer } from './splat.js?v=1';
import { Forge, bake } from './shapes.js?v=1';
import { buildWorld, isWater, WATER, TOWER, OASIS, GLASS, SPINE, VILLAGE } from './world.js?v=1';
import { buildActors } from './actors.js?v=1';

const $ = (s) => document.querySelector(s);
const canvas = $('#scene');
const qs = new URLSearchParams(location.search);

// ------------------------------------------------------------------ 3x4 matrices (row-major)
function trs(x, y, z, yaw = 0, pitch = 0, roll = 0, sx = 1, sy = sx, sz = sx) {
  const cy = Math.cos(yaw), syw = Math.sin(yaw), cx = Math.cos(pitch), sxp = Math.sin(pitch), cz = Math.cos(roll), szr = Math.sin(roll);
  // Ry * Rx * Rz
  const a = [cy, 0, syw, 0, 1, 0, -syw, 0, cy], b = [1, 0, 0, 0, cx, -sxp, 0, sxp, cx], c = [cz, -szr, 0, szr, cz, 0, 0, 0, 1];
  const ab = m3(a, b), r = m3(ab, c);
  return new Float32Array([r[0] * sx, r[1] * sy, r[2] * sz, x, r[3] * sx, r[4] * sy, r[5] * sz, y, r[6] * sx, r[7] * sy, r[8] * sz, z]);
}
function m3(a, b) { const r = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]); return r; }
function mul(A, B) {
  const r = new Float32Array(12);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) r[i * 4 + j] = A[i * 4] * B[j] + A[i * 4 + 1] * B[4 + j] + A[i * 4 + 2] * B[8 + j];
    r[i * 4 + 3] = A[i * 4] * B[3] + A[i * 4 + 1] * B[7] + A[i * 4 + 2] * B[11] + A[i * 4 + 3];
  }
  return r;
}
const HIDE = trs(0, -2000, 0);
const lerp = (a, b, t) => a + (b - a) * t;
const angLerp = (a, b, t) => { let d = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI; return a + d * t; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ------------------------------------------------------------------ build
let R, W, A, ns;
function build() {
  const t0 = performance.now();
  const b = new SplatBuilder(420000);
  W = buildWorld(b);
  ns = b.n;
  bake(b, W.ground, 0, ns);
  A = buildActors(new Forge(b, 3));
  bake(b, () => -1e9, ns, b.n);
  R = new SplatRenderer(canvas);
  R.upload(b, ns);
  window.__stats = { n: b.n, ns, ms: performance.now() - t0 }; console.log(`[long-noon] ${b.n} splats (${ns} static, ${b.n - ns} on actors) built in ${(performance.now() - t0).toFixed(0)} ms`);
  return b.n;
}

// ------------------------------------------------------------------ state
const S = {
  t: 0, stage: 0, shards: [false, false, false], carried: 0, glow: 0, dusk: 0, ending: -1,
  dialog: null, regionAt: '', bannerT: 0,
};
const P = { x: 0.5, z: 9.5, y: 0, yaw: Math.PI, speed: 0, phase: 0, target: null, carry: [] };
const cam = { x: P.x, y: 0, z: P.z, yaw: Math.PI / 4, yawT: Math.PI / 4, zoom: 19, zoomT: 19, pitch: (30 * Math.PI) / 180 };
const keys = new Set();
let npcs, beasts = [], shardsAt = [];

function setupActors() {
  const s = W.sites;
  npcs = [
    { key: 'ilo', ...A.npcs.ilo, x: s.ilo.x, z: s.ilo.z, yaw: 0, home: 0 },
    { key: 'sarrow', ...A.npcs.sarrow, x: s.sarrow.x, z: s.sarrow.z, yaw: 0 },
    { key: 'vael', ...A.npcs.vael, x: s.vael.x, z: s.vael.z, yaw: 0 },
    { key: 'pim', ...A.npcs.pim, x: s.pim.x, z: s.pim.z, yaw: 0 },
  ];
  for (const n of npcs) { n.yaw = Math.atan2(VILLAGE[0] - n.x, VILLAGE[1] - n.z); n.home = n.yaw; W.cols.push({ x: n.x, z: n.z, r: 0.45 }); }
  const zones = [[-1, -21, 9], [11, 30, 6], [-25, 9, 6]];
  A.beasts.forEach((b, k) => {
    const [zx, zz, zr] = zones[k];
    beasts.push({ ...b, zx, zz, zr, x: zx, z: zz, yaw: k * 2, tx: zx, tz: zz, phase: k, wait: 0, speed: 0 });
  });
  shardsAt = [s.shardRibs, s.shardGlass, s.shardOasis].map((p) => ({ ...p }));
}

// ------------------------------------------------------------------ terrain queries / movement
function stoneAt(x, z) { for (const s of W.stones) if (Math.hypot(x - s.x, z - s.z) < s.r + 0.28) return s; return null; }
function heightAt(x, z) { const s = stoneAt(x, z); const g = W.ground(x, z); return s && g < s.y ? s.y : g; }
function blocked(x, z) {
  const st = stoneAt(x, z);
  if (!st && isWater(x, z)) return true;
  return false;
}
function resolve(x, z, rad = 0.35) {
  for (const c of W.cols) {
    if (c.r) {
      const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), m = c.r + rad;
      if (d < m && d > 1e-5) { x = c.x + (dx / d) * m; z = c.z + (dz / d) * m; }
    } else {
      const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
      let lx = (x - c.x) * cy - (z - c.z) * sy, lz = (x - c.x) * sy + (z - c.z) * cy;
      const q = Math.hypot(lx / (c.rx + rad), lz / (c.rz + rad));
      if (q < 1 && q > 1e-5) { lx /= q; lz /= q; x = c.x + lx * cy + lz * sy; z = c.z - lx * sy + lz * cy; }
    }
  }
  const r = Math.hypot(x, z), th = Math.atan2(z, x), m = W.edgeR(th) - 1.4;
  if (r > m) { x *= m / r; z *= m / r; }
  return [x, z];
}
function moveTo(ent, nx, nz, rad) {
  let [x, z] = resolve(nx, nz, rad);
  if (blocked(x, z)) {
    // slide along one axis if the other is blocked
    const [ax, az] = resolve(nx, ent.z, rad), [bx, bz] = resolve(ent.x, nz, rad);
    if (!blocked(ax, az)) [x, z] = [ax, az]; else if (!blocked(bx, bz)) [x, z] = [bx, bz]; else return false;
  }
  ent.x = x; ent.z = z; return true;
}

// ------------------------------------------------------------------ camera
let view = new Float32Array(16), camInfo = null;
function updateCamera(dt) {
  const ending = S.ending >= 0;
  const tx = ending ? lerp(P.x, TOWER[0], 0.6) : P.x, tz = ending ? lerp(P.z, TOWER[1], 0.6) : P.z;
  const ty = ending ? W.sites.lantern.y * 0.55 : P.y + 0.9;
  const k = 1 - Math.exp(-dt * 5);
  cam.x = lerp(cam.x, tx, k); cam.z = lerp(cam.z, tz, k); cam.y = lerp(cam.y, ty, k);
  cam.yaw = angLerp(cam.yaw, cam.yawT, 1 - Math.exp(-dt * 7));
  if (Math.abs(((cam.yawT - cam.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.002) cam.yaw = cam.yawT;
  cam.zoom = lerp(cam.zoom, ending ? Math.max(cam.zoomT, 30) : cam.zoomT, 1 - Math.exp(-dt * 6));
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), s = Math.sin(cam.yaw), c = Math.cos(cam.yaw);
  const back = [s * cp, sp, c * cp], right = [c, 0, -s], up = [-s * sp, cp, -c * sp];
  const e = [cam.x + back[0] * 200, cam.y + back[1] * 200, cam.z + back[2] * 200];
  const w = R.fw, h = R.fh, halfH = cam.zoom / 2, halfW = halfH * (w / h), ppu = h / (2 * halfH);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  view.set([right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0, -dot(right, e), -dot(up, e), -dot(back, e), 1]);
  // snap the camera to whole render pixels so splat edges and ink lines never crawl
  view[12] = Math.round(view[12] * ppu) / ppu; view[13] = Math.round(view[13] * ppu) / ppu;
  const pan = [(view[12] / halfW * 0.5 + 0.5) * w, (view[13] / halfH * 0.5 + 0.5) * h];
  camInfo = { view, fwd: [-back[0], -back[1], -back[2]], back, right, up, halfW, halfH, near: 1, far: 420, pan, ink: Math.max(1, Math.round(h / 760)) };
}
function project(x, y, z) {
  const c = camInfo, v = c.view;
  const vx = c.right[0] * x + c.right[1] * y + c.right[2] * z + v[12];
  const vy = c.up[0] * x + c.up[1] * y + c.up[2] * z + v[13];
  return [(vx / c.halfW * 0.5 + 0.5), (vy / c.halfH * 0.5 + 0.5)];
}
function pickGround(cssX, cssY) {
  const c = camInfo, v = c.view;
  const vx = ((cssX / innerWidth) * 2 - 1) * c.halfW, vy = (1 - (cssY / innerHeight) * 2) * c.halfH;
  const o = [0, 1, 2].map((i) => c.right[i] * (vx - v[12]) + c.up[i] * (vy - v[13]) + c.back[i] * (0 - v[14]));
  let prev = null;
  for (let t = 120; t < 300; t += 0.25) {
    const x = o[0] + c.fwd[0] * t, y = o[1] + c.fwd[1] * t, z = o[2] + c.fwd[2] * t;
    if (y < heightAt(x, z)) return prev || [x, z];
    prev = [x, z];
  }
  return null;
}

// ------------------------------------------------------------------ dialogue
const LINES = {
  ilo: () => {
    const n = S.shards.filter(Boolean).length;
    if (S.stage >= 3) return ['Listen. Do you hear it? That low hum is what evening sounds like.', 'Walk where you like now. The desert finally has a tomorrow.'];
    if (n === 3) return ['All three! I can feel them from here, warm as bread.', 'Go on. Set them in the Lantern\'s cradle at the foot of the tower.'];
    if (S.stage === 0) {
      S.stage = 1;
      return [
        'Ah, a walker. The noon has stood still for so long that I stopped counting shadows.',
        'See the Lantern on its stem? It is meant to drink the sun and let the evening come. It has been dark since its shards fell.',
        'Three sun-shards. One rests in the ribs of the Old Sleeper, to the northwest. One sings in the glass garden, to the northeast. One sank in the Blue Oasis, to the southeast.',
        n ? `You already carry ${n}? Then the road is shorter than I feared.` : 'Follow the threads of light that hang from the sky. Bring the shards home, and we will finally have an evening.',
      ];
    }
    return [n ? `${['None', 'One', 'Two'][n]} of three. The sky already feels heavier. Keep walking.` : 'The threads of light hang over the shards. Northwest, northeast, southeast.'];
  },
  sarrow: () => S.shards[0]
    ? ['You took the shard from the Sleeper? It did not seem to mind. I think it sighed.', 'If you ever need a map of somewhere that keeps moving, you know where my tent is.']
    : ['Don\'t mind me. I sell maps of places that move.', 'The Sleeper was here before the dunes were. Walk under its ribs. The thread of light falls right down its spine.'],
  vael: () => S.shards[1]
    ? ['The song dropped a whole tone when you lifted it. It was beautiful.']
    : ['Shh. The glass is singing in thirds today.', 'Your shard is on the old plinth at the heart of the garden. See how the crystals lean toward it, like sunflowers?'],
  pim: () => S.shards[2]
    ? ['You\'re good at hopping. I\'m still better.']
    : ['I dropped a pebble in the oasis and it took three days to land!', 'The shard is on the little island. Hop the stepping stones. Don\'t fall in, the water is very deep and very blue.'],
};
function openDialog(name, lines, done) {
  S.dialog = { name, lines, i: 0, ch: 0, done };
  $('#dlg').hidden = false; $('#dlgName').textContent = name; renderDialog();
}
function renderDialog() { const d = S.dialog; $('#dlgText').textContent = d.lines[d.i].slice(0, Math.floor(d.ch)); }
function advanceDialog() {
  const d = S.dialog; if (!d) return;
  const full = d.lines[d.i].length;
  if (d.ch < full) { d.ch = full; renderDialog(); return; }
  d.i++;
  if (d.i >= d.lines.length) { S.dialog = null; $('#dlg').hidden = true; d.done && d.done(); updateGoal(); return; }
  d.ch = 0; renderDialog();
}

// ------------------------------------------------------------------ hud
function banner(title, sub = '', ms = 3200) {
  const b = $('#banner'); b.querySelector('b').textContent = title; b.querySelector('span').textContent = sub;
  b.classList.add('on'); clearTimeout(banner.t); banner.t = setTimeout(() => b.classList.remove('on'), ms);
}
function updateGoal() {
  const n = S.shards.filter(Boolean).length;
  let g;
  if (S.stage >= 3) g = 'Evening has come. Wander as long as you like.';
  else if (n === 3) g = 'Bring the three sun-shards to the Lantern.';
  else if (S.stage === 0) g = n ? `Sun-shards ${n}/3 · Ask Ilo by the coral-banded dome what they are for.` : 'Talk to Ilo by the coral-banded dome.';
  else g = `Find the three sun-shards · ${n}/3`;
  $('#goal').textContent = g;
}
let ac;
function chime(base = 660) {
  try {
    ac = ac || new AudioContext();
    const t = ac.currentTime;
    [1, 1.5, 2].forEach((m, i) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = base * m;
      g.gain.setValueAtTime(0, t + i * 0.09); g.gain.linearRampToValueAtTime(0.07, t + i * 0.09 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.09 + 1.6);
      o.connect(g).connect(ac.destination); o.start(t + i * 0.09); o.stop(t + i * 0.09 + 1.7);
    });
  } catch (e) { /* audio is optional */ }
}

const REGIONS = [
  { name: 'Lantern Village', sub: 'where the noon never ends', x: VILLAGE[0], z: VILLAGE[1], r: 14 },
  { name: 'The Old Sleeper', sub: 'bones older than the dunes', x: -18, z: -15, r: 10 },
  { name: 'The Singing Glass', sub: 'a garden that hums in thirds', x: GLASS[0], z: GLASS[1], r: 10 },
  { name: 'The Blue Oasis', sub: 'very deep, very blue', x: OASIS[0], z: OASIS[1], r: 12 },
];

// ------------------------------------------------------------------ interaction
function nearestInteract() {
  let best = null, bd = 2.6;
  for (const n of npcs) { const d = Math.hypot(n.x - P.x, n.z - P.z); if (d < bd) { bd = d; best = { kind: 'npc', n, label: 'Talk', x: n.x, z: n.z, y: heightAt(n.x, n.z) + 2.1 }; } }
  const dt = Math.hypot(TOWER[0] - P.x, TOWER[1] - P.z);
  if (dt < 5.4 && S.stage < 3) best = { kind: 'lantern', label: S.shards.every(Boolean) ? 'Set the shards' : 'Look up', x: TOWER[0], z: TOWER[1], y: heightAt(...TOWER) + 2.2 };
  return best;
}
function interact() {
  if (S.dialog) { advanceDialog(); return; }
  if (S.ending >= 0 && S.stage < 3) return;
  const it = nearestInteract(); if (!it) return;
  if (it.kind === 'npc') { const n = it.n; n.talking = true; openDialog(n.name, LINES[n.key](), () => { n.talking = false; }); }
  else if (S.shards.every(Boolean)) {
    openDialog('The Lantern', ['You lift the three sun-shards into the cradle. They hum, and the hum climbs the stem like water up a reed...'], startEnding);
  } else openDialog('The Lantern', ['A tall coral stem with a glass globe at the top, dull and grey as an old pearl. Three empty settings ring the cradle.']);
}
function startEnding() {
  S.ending = 0; chime(440);
  setTimeout(() => chime(550), 1400);
  setTimeout(() => banner('Evening, at last', 'the Long Noon is over', 6000), 4200);
  setTimeout(() => { S.stage = 3; updateGoal(); $('#end').hidden = false; }, 10500);
}

// ------------------------------------------------------------------ simulation
function update(dt) {
  S.t += dt;
  // ---- player
  let ix = 0, iy = 0;
  if (!S.dialog && (S.ending < 0 || S.stage >= 3)) {
    if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) iy += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) iy -= 1;
  }
  const s = Math.sin(cam.yawT), c = Math.cos(cam.yawT);
  let mx = c * ix - s * iy, mz = -s * ix - c * iy;
  if (ix || iy) P.target = null;
  else if (P.target && !S.dialog) {
    const dx = P.target[0] - P.x, dz = P.target[1] - P.z, d = Math.hypot(dx, dz);
    if (d < 0.25) P.target = null; else { mx = dx / d; mz = dz / d; }
  }
  const ml = Math.hypot(mx, mz);
  const run = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const want = ml > 0 ? (run ? 7 : 4.2) : 0;
  P.speed = lerp(P.speed, want, 1 - Math.exp(-dt * 10));
  if (ml > 0) {
    mx /= ml; mz /= ml;
    P.yaw = angLerp(P.yaw, Math.atan2(mx, mz), 1 - Math.exp(-dt * 12));
    if (!moveTo(P, P.x + mx * P.speed * dt, P.z + mz * P.speed * dt, 0.35)) P.target = null;
  }
  P.phase += dt * P.speed * 2.2;
  P.y = lerp(P.y, heightAt(P.x, P.z), 1 - Math.exp(-dt * 18));

  // ---- shards
  shardsAt.forEach((sh, k) => {
    if (S.shards[k]) return;
    const reach = k === 1 ? 3.3 : 1.5;
    if (Math.hypot(sh.x - P.x, sh.z - P.z) < reach) {
      S.shards[k] = true; P.carry.push(k); chime(660 + k * 110);
      const n = S.shards.filter(Boolean).length;
      banner(`Sun-shard ${n} of 3`, ['from the ribs of the Old Sleeper', 'from the heart of the Singing Glass', 'from the island in the Blue Oasis'][k]);
      updateGoal();
    }
  });
  // ---- regions
  const reg = REGIONS.find((r) => Math.hypot(r.x - P.x, r.z - P.z) < r.r);
  const rn = reg ? reg.name : '';
  if (rn !== S.regionAt) { S.regionAt = rn; if (reg && S.t > 1.5 && S.t - S.bannerT > 6) { banner(reg.name, reg.sub, 2600); S.bannerT = S.t; } }

  // ---- beasts
  for (const b of beasts) {
    if (b.wait > 0) { b.wait -= dt; b.speed = lerp(b.speed, 0, 1 - Math.exp(-dt * 3)); }
    else {
      const dx = b.tx - b.x, dz = b.tz - b.z, d = Math.hypot(dx, dz);
      if (d < 0.6) {
        b.wait = 2 + Math.random() * 5;
        for (let i = 0; i < 20; i++) {
          const a = Math.random() * 6.28, r = Math.random() * b.zr, x = b.zx + Math.cos(a) * r, z = b.zz + Math.sin(a) * r;
          if (!isWater(x, z) && Math.hypot(x - OASIS[0], z - OASIS[1]) > 11 && !W.cols.some((c2) => c2.r && Math.hypot(c2.x - x, c2.z - z) < c2.r + 1.5)) { b.tx = x; b.tz = z; break; }
        }
      } else {
        b.yaw = angLerp(b.yaw, Math.atan2(dx, dz), 1 - Math.exp(-dt * 1.5));
        b.speed = lerp(b.speed, 1.3, 1 - Math.exp(-dt * 2));
        const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
        b.x += fx * b.speed * dt; b.z += fz * b.speed * dt;
      }
    }
    b.phase += dt * b.speed * 1.6;
  }
  // ---- npcs face the player while close
  for (const n of npcs) {
    const d = Math.hypot(P.x - n.x, P.z - n.z);
    const want2 = d < 4.5 ? Math.atan2(P.x - n.x, P.z - n.z) : n.home;
    n.yaw = angLerp(n.yaw, want2, 1 - Math.exp(-dt * 4));
  }
  // ---- dialog typing
  if (S.dialog) { const d = S.dialog; const full = d.lines[d.i].length; if (d.ch < full) { d.ch = Math.min(full, d.ch + dt * 55); renderDialog(); } }
  // ---- ending
  if (S.ending >= 0) {
    S.ending += dt;
    S.glow = clamp((S.ending - 1.8) / 3, 0, 1);
    S.dusk = clamp((S.ending - 2.5) / 9, 0, 1);
  }
}

// ------------------------------------------------------------------ pose everything
function pose() {
  const t = S.t;
  // player
  const pl = A.player, sw = Math.sin(P.phase) * Math.min(1, P.speed / 4) * 0.55;
  const bob = Math.abs(Math.cos(P.phase)) * Math.min(1, P.speed / 4) * 0.06;
  const root = trs(P.x, P.y + bob, P.z, P.yaw, Math.min(P.speed, 7) * 0.012);
  R.setObject(pl.body, root);
  R.setObject(pl.legL, mul(root, trs(-0.12, 0.62, 0, 0, sw)));
  R.setObject(pl.legR, mul(root, trs(0.12, 0.62, 0, 0, -sw)));
  R.setObject(pl.scarf, mul(root, trs(0, 1.5, -0.05, Math.sin(t * 2.3) * 0.15, -0.15 - P.speed * 0.05 + Math.sin(t * 3.1) * 0.06)));
  R.setObject(pl.shadow, trs(P.x, heightAt(P.x, P.z), P.z, 0));
  // villagers
  for (const n of npcs) {
    const by = Math.sin(t * 1.4 + n.x) * 0.02;
    R.setObject(n.id, trs(n.x, heightAt(n.x, n.z) + by, n.z, n.yaw, n.talking ? Math.sin(t * 6) * 0.03 : 0));
  }
  // beasts
  for (const b of beasts) {
    const y = W.ground(b.x, b.z), amp = Math.min(1, b.speed / 1.3) * 0.32;
    const rb = trs(b.x, y + Math.abs(Math.sin(b.phase)) * 0.06 * amp * 3, b.z, b.yaw, 0, Math.sin(b.phase) * 0.02);
    R.setObject(b.body, mul(rb, trs(0, 0, 0, 0, 0, 0)));
    b.legs.forEach((l, i) => {
      const ph = b.phase + ((i === 0 || i === 3) ? 0 : Math.PI);
      R.setObject(l.id, mul(rb, trs(l.hx, 3.05, l.hz, 0, Math.sin(ph) * amp)));
    });
    R.setObject(b.shadow, trs(b.x + 0.2, y, b.z, b.yaw));
  }
  // rays
  A.rays.forEach((r, k) => {
    let rad = 24 + k * 7, cy = 19 + k * 2.5, cx = 0, cz = 0, w = (0.045 + k * 0.01) * (k % 2 ? -1 : 1);
    const e = clamp((S.ending - 3) / 6, 0, 1);
    if (e > 0) { rad = lerp(rad, 5.5 + k * 1.6, e); cy = lerp(cy, W.sites.lantern.y + 1.5 + k * 1.3, e); }
    const a = t * w + k * 2.1 + (e > 0 ? e * 0 : 0);
    const x = cx + Math.cos(a) * rad, z = cz + Math.sin(a) * rad;
    const yaw = Math.atan2(-Math.sin(a) * Math.sign(w), Math.cos(a) * Math.sign(w));
    const flap = Math.sin(t * 1.3 + k * 1.7) * 0.32;
    const rr = trs(x, cy + Math.sin(t * 0.7 + k) * 0.6, z, yaw, Math.sin(t * 1.3 + k * 1.7 - 1) * 0.05, -Math.sign(w) * 0.22);
    R.setObject(r.body, rr);
    R.setObject(r.wingL, mul(rr, trs(-0.5, 0, 0, 0, 0, -flap)));
    R.setObject(r.wingR, mul(rr, trs(0.5, 0, 0, 0, 0, flap)));
  });
  // shards: at their sites, orbiting the walker, then the Lantern
  const L = W.sites.lantern;
  shardsAt.forEach((sh, k) => {
    let m;
    if (!S.shards[k]) m = trs(sh.x, sh.y + Math.sin(t * 1.6 + k) * 0.15, sh.z, t * 1.2 + k);
    else {
      const ci = P.carry.indexOf(k), a = t * 1.8 + ci * (Math.PI * 2 / 3);
      const px = P.x + Math.cos(a) * 0.75, py = P.y + 1.9 + Math.sin(t * 2 + ci) * 0.1, pz = P.z + Math.sin(a) * 0.75;
      if (S.ending >= 0) {
        const e = clamp(S.ending / 2.2, 0, 1), ee = e * e * (3 - 2 * e);
        const la = t * 1.1 + k * (Math.PI * 2 / 3);
        const lx = L.x + Math.cos(la) * 1.15, ly = L.y + Math.sin(t * 1.5 + k) * 0.25, lz = L.z + Math.sin(la) * 1.15;
        m = trs(lerp(px, lx, ee), lerp(py, ly, ee) + Math.sin(e * Math.PI) * 3, lerp(pz, lz, ee), t * 2 + k, 0, 0, 0.6);
      } else m = trs(px, py, pz, t * 2 + k, 0, 0, 0.6);
    }
    R.setObject(A.shards[k], m);
  });
}

// ------------------------------------------------------------------ main loop
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  let w = innerWidth * dpr, h = innerHeight * dpr;
  const k = Math.min(1, Math.sqrt(2.8e6 / (w * h)));
  R.resize(Math.round(w * k), Math.round(h * k));
}
let last = 0, frames = 0, fpsT = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
  update(dt);
  updateCamera(dt);
  pose();
  R.u.time = S.t; R.u.glow = S.glow; R.u.dusk = S.dusk;
  R.u.beamMask = (S.shards[0] ? 1 : 0) | (S.shards[1] ? 2 : 0) | (S.shards[2] ? 4 : 0);
  const L = W.sites.lantern; R.u.lantern = project(L.x, L.y, L.z);
  R.render(camInfo);
  // prompt bubble
  const it = !S.dialog && S.ending < 0 ? nearestInteract() : (S.stage >= 3 && !S.dialog ? nearestInteract() : null);
  const pr = $('#prompt');
  if (it) { const [u, v] = project(it.x, it.y, it.z); pr.hidden = false; pr.style.left = `${u * innerWidth}px`; pr.style.top = `${(1 - v) * innerHeight}px`; pr.querySelector('span').textContent = it.label; }
  else pr.hidden = true;
  frames++; fpsT += dt; if (fpsT > 1) { $('#fps').textContent = `${Math.round(frames / fpsT)} fps`; frames = 0; fpsT = 0; }
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------------ input
addEventListener('keydown', (e) => {
  if (e.repeat && (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyF')) return;
  keys.add(e.code);
  if (!started) { if (e.code === 'Space' || e.code === 'Enter') begin(); return; }
  if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyF') { e.preventDefault(); interact(); }
  if (e.code === 'KeyQ') cam.yawT += Math.PI / 2;
  if (e.code === 'KeyE') cam.yawT -= Math.PI / 2;
  if (e.code === 'Minus') cam.zoomT = clamp(cam.zoomT * 1.15, 11, 48);
  if (e.code === 'Equal') cam.zoomT = clamp(cam.zoomT / 1.15, 11, 48);
  if (e.code.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
canvas.addEventListener('wheel', (e) => { e.preventDefault(); cam.zoomT = clamp(cam.zoomT * Math.exp(e.deltaY * 0.0012), 11, 48); }, { passive: false });
canvas.addEventListener('pointerdown', (e) => {
  if (!started) return;
  if (S.dialog) { advanceDialog(); return; }
  const g = pickGround(e.clientX, e.clientY); if (g) P.target = g;
});
$('#dlg').addEventListener('pointerdown', (e) => { e.stopPropagation(); advanceDialog(); });
$('#prompt').addEventListener('pointerdown', (e) => { e.stopPropagation(); interact(); });
$('#rotL').addEventListener('click', () => { cam.yawT += Math.PI / 2; });
$('#rotR').addEventListener('click', () => { cam.yawT -= Math.PI / 2; });
$('#endBtn').addEventListener('click', () => { $('#end').hidden = true; });
addEventListener('resize', () => R && resize());

let started = false;
function begin() {
  if (started || !R) return;
  started = true; $('#title').classList.add('gone'); setTimeout(() => $('#title').remove(), 900);
  updateGoal();
  setTimeout(() => banner('The Long Noon', 'Lantern Village', 3000), 500);
}
$('#title').addEventListener('click', begin);

requestAnimationFrame(() => setTimeout(() => {
  try {
    build(); setupActors(); resize();
    P.y = heightAt(P.x, P.z); cam.y = P.y;
    if (qs.has('cam')) { const [x, z, zoom] = qs.get('cam').split(',').map(Number); P.x = x; P.z = z; cam.x = x; cam.z = z; if (zoom) cam.zoom = cam.zoomT = zoom; }
    if (qs.has('yaw')) cam.yaw = cam.yawT = Math.PI / 4 + Number(qs.get('yaw')) * Math.PI / 2;
    if (qs.has('end')) { S.shards = [true, true, true]; P.carry = [0, 1, 2]; S.stage = 1; P.x = 1; P.z = 6; cam.x = 1; cam.z = 6; startEnding(); S.ending = Number(qs.get('end')) || 0; }
    $('#loading').textContent = 'Click or press Space to begin';
    $('#title').classList.add('ready');
    if (qs.has('play')) begin();
    requestAnimationFrame(frame);
  } catch (err) {
    console.error(err);
    $('#loading').textContent = String(err.message || err);
  }
}, 30));
