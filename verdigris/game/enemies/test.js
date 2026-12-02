// game/enemies/test.js — enemy/boss test harness (owner: enemies).
//   test.html?enemy=husk|lampmoth|sentry|wraith|brute|drowned  [&n=3] [&dx=90]
//   test.html?boss=warden|choir|matron|keeper   (generated wide flat arena)
//   &at=<sec> pre-simulate then freeze (deterministic screenshots) · &god=1 player invulnerable
//   &wall=west (choir on the left wall) · &hb=1 show hurt/attack boxes · &force=<move> boss move override · &phase=2|3 start phase · &px=<x> player x
// Controls: arrows/WASD move, Z/Space jump, X attack.
import { boot, presim, Q } from './harness.js';
import { testroom } from '../testroom.js';
import { ENEMIES, BOSSES } from './index.js';

const BOSS_ENV = {
  warden: { sky: ['#040b0d', '#0c2226', '#2a5a56'], glow: '#6cbcaa', fog: ['#1d3a3b', '#5c9a90'], amb: ['#5a6e6a', '#1e1a16', 0.55], fogc: '#4f8c84', stone: null },
  choir: { sky: ['#030806', '#0a1a14', '#163a2c'], glow: '#3a8a70', fog: ['#0e2620', '#2c5a48'], amb: ['#3a5a50', '#141a16', 0.4], fogc: '#2a5a4a',
    stone: { ramp: ['#070c0a', '#0f1a16', '#18281f', '#22382c', '#2e4a3a', '#3e5e4a'], capRamp: ['#101a14', '#1e3226', '#2e4a38', '#46664e', '#628a6a'], mortar: '#060a08' } },
  matron: { sky: ['#2a0f1e', '#7a2a32', '#e0604a'], glow: '#ff8a5a', fog: ['#3a1a2a', '#8a4a5a'], amb: ['#9a5a5a', '#2a1418', 0.6], fogc: '#6a3a4a',
    stone: { ramp: ['#0c0809', '#181014', '#24181c', '#322226', '#422c30', '#563a3c'], capRamp: ['#1a1014', '#302024', '#4a3034', '#6a4844', '#8a6050'], mortar: '#0a0608' } },
  keeper: { sky: ['#3a1424', '#a83a40', '#ff7a5a'], glow: '#ffb08a', fog: ['#1e4a48', '#5ab0a0'], amb: ['#8a6a6a', '#1e2222', 0.6], fogc: '#4aa094', stone: null },
};

function arena(kind) {
  const W = 60, rows = [];
  for (let y = 0; y < 17; y++) {
    let r = '';
    for (let x = 0; x < W; x++) {
      if (x === 0 || x === W - 1) r += '#';
      else if (y >= 13) r += '#';
      else if (y === 0 && kind === 'choir') r += '#';
      else if (y === 9 && ((x >= 6 && x <= 9) || (x >= 50 && x <= 53)) && kind !== 'choir') r += '=';
      else r += '.';
    }
    rows.push(r);
  }
  const E = BOSS_ENV[kind] || BOSS_ENV.warden;
  return {
    id: 'arena-' + kind, district: kind,
    tiles: rows, height: 272,
    tileStyle: { kind: 'masonry', seed: 5, bh: 7, bw: 19, capH: 5, ...(E.stone || {}) },
    spawns: { default: [Q.has('px') ? +Q.get('px') : 200, 208] },
    wind: [-10, -2],
    env: {
      ambient: { sky: E.amb[0], ground: E.amb[1], strength: E.amb[2] },
      sky: { stops: E.sky, glow: { x: 0.7, y: 0.75, r: 0.5, color: E.glow, strength: 0.5 }, steps: 40 },
      fogColor: { top: E.fog[0], bottom: E.fog[1] },
      bloom: { threshold: 0.78, strength: 0.55 },
      grade: { lift: [0.012, 0.02, 0.025], gamma: [1, 1, 1], gain: [1.02, 1, 0.97], saturation: 0.95, contrast: 1.06, exposure: 1 },
      post: { levels: 48, dither: 0.5, vignette: 0.42 }, halo: 0.55, lightBands: 7, wallPenetration: 6,
    },
    layers: [
      { kind: 'fog', parallax: 0.1, y: 120, h: 110, mode: 'ground', density: 0.5, color: E.fogc, scale: 0.02, speed: 0.04, steps: 48, seed: 3 },
      { kind: 'fog', parallax: 0.5, y: 170, h: 60, mode: 'ground', density: 0.55, color: E.fogc, scale: 0.03, speed: 0.07, steps: 48, seed: 5 },
    ],
    front: [{ kind: 'fog', parallax: 1, y: 196, h: 14, density: 0.35, color: E.fogc, scale: 0.03, speed: 0.1, steps: 5, seed: 13 }],
    props: [],
    lights: [
      { type: 'dir', dir: [-0.55, -1], color: '#ffd29a', intensity: 0.5, z: 0.35, shadow: false },
      { x: 480, y: 120, color: E.glow, radius: 300, intensity: 0.25, z: 60, halo: 0 },
    ],
    emitters: [{ preset: 'mote', x: 480, y: 140, w: 900, h: 120, rate: 3 }],
  };
}

const bossKind = Q.get('boss'), enemyKind = Q.get('enemy') || (bossKind ? null : 'husk');
const room = bossKind ? arena(bossKind) : (Q.get('room') === 'arena' ? arena('warden') : testroom);
const spawn = !bossKind && Q.has('px') ? [+Q.get('px'), 192] : null;
const game = boot(room, { spawn });
const hud = document.getElementById('hud');
const sc = game.scene, p = game.player;
const opts = {};
if (Q.has('force')) opts.force = Q.get('force');
if (Q.has('phase')) opts.phase = +Q.get('phase');
if (Q.has('facing')) opts.facing = +Q.get('facing');
if (Q.has('wall')) opts.wall = Q.get('wall'); // choir: &wall=west
if (bossKind) {
  const C = BOSSES[bossKind];
  const x = bossKind === 'choir' ? (opts.wall === 'west' ? 134 : 826) : 620;
  sc.addEntity(new C(game.gl, x, 208, game, { ...opts, autoStart: true }));
} else {
  const C = ENEMIES[enemyKind], n = +(Q.get('n') || 1), dx = +(Q.get('dx') || 90);
  const fy = p.body.y + p.body.h;
  for (let i = 0; i < n; i++) {
    const x = p.center.x + dx + i * 40;
    const y = enemyKind === 'lampmoth' ? fy - 40 - i * 8 : enemyKind === 'sentry' ? fy - 96 : fy;
    sc.addEntity(new C(game.gl, x, y, game, { ...opts }));
  }
}
if (Q.has('at')) presim(game, +Q.get('at'), Q.get('freeze') !== '0');
game.loop.start();
const SHOT = Q.get('shot') === '1';
setInterval(() => {
  if (SHOT) { hud.style.display = 'none'; return; }
  const es = sc.entities.filter((e) => e !== p).map((e) => `${e.constructor.name} ${e.state} hp ${Math.ceil(e.hp)}/${e.maxHp}`).join('\n');
  hud.textContent = `${bossKind || enemyKind}  ·  arrows move · Z jump · X attack · player hp ${p.hp}\n${es}`;
}, 200);
// &dump=1 : write entity diagnostics into document.title (read with chrome --dump-dom)
if (Q.get('dump')) {
  const info = sc.entities.filter((e) => e !== p).map((e) => ({ k: e.constructor.name, s: e.state, st: +e.st.toFixed(2), hp: e.hp, x: Math.round(e.body.x), y: Math.round(e.body.y), extra: e.dumpInfo ? e.dumpInfo() : undefined }));
  document.title = 'DUMP ' + JSON.stringify(info);
}
