// game/enemies/lineup.js — all enemies side by side (animated idle, display mode) at 3x
// (1440x810 window) on a neutral slate backdrop, for comparison with references/locked/enemy-lineup.png.
//   lineup.html            enemies (+ Wren stand-in at left)
//   lineup.html?bosses=1   bosses (each in display mode, scaled 1:1, two screens wide -> &page=0|1)
//   &lit=0 flat ambient only · &state=<state> force a display pose (e.g. crouch, telegraph) · &at=<s> presim
//   · &frame=<n> lampmoth flap frame · &dbg=1 states in the title
import { boot, Q, presim } from './harness.js';
import { ENEMIES, BOSSES } from './index.js';

const W = 30, rows = [];
for (let y = 0; y < 17; y++) rows.push(y >= 14 ? '#'.repeat(W) : '.'.repeat(W));
const lit = Q.get('lit') !== '0';
const room = {
  id: 'lineup', tiles: rows, height: 272,
  tileStyle: { kind: 'masonry', seed: 2, bh: 7, bw: 19, capH: 4, ramp: ['#14181e', '#1a1f26', '#20262e', '#262c35', '#2c333c', '#323a44'], capRamp: ['#1a1f26', '#262c35', '#323a44', '#3e4652', '#4a5360'], mortar: '#101318' },
  spawns: { default: [24, 224] },
  env: {
    ambient: { sky: '#8a96a8', ground: '#3a3e48', strength: lit ? 0.85 : 1.25 },
    sky: { stops: ['#1c222b', '#232a34', '#283039'], steps: 24 },
    fogColor: { top: '#232a34', bottom: '#2a323c' },
    bloom: { threshold: 0.8, strength: 0.45 },
    grade: { lift: [0, 0, 0], gamma: [1, 1, 1], gain: [1, 1, 1], saturation: 1, contrast: 1, exposure: 1 },
    post: { levels: 64, dither: 0.3, vignette: 0.1 }, halo: 0.4, lightBands: 7,
  },
  layers: [], props: [],
  lights: lit ? [{ type: 'dir', dir: [-0.6, -1], color: '#fff0dc', intensity: 0.55, z: 0.4, shadow: false }] : [],
};
const bosses = Q.get('bosses') === '1';
const game = boot(room, { fixedCam: [240, 135], noPlayer: bosses, spawn: [26, 224] });
const sc = game.scene, floor = 224, st = Q.get('state');
const add = (C, x, y, o = {}) => { if (!C) return null; const e = new C(game.gl, x, y, game, { display: true, facing: -1, ...(Q.has('frame') ? { frame: +Q.get('frame') } : {}), ...o }); if (st) e.setState(st); sc.addEntity(e); return e; };
if (!bosses) {
  // the real Wren (idle) as the scale bar at x=26. Spacing mirrors the ref lineup.
  game.player.facing = 1;
  const slots = [['husk', 62], ['lampmoth', 108], ['sentry', 160], ['wraith', 214], ['brute', 290], ['drowned', 368]];
  const only = Q.get('only'); for (const [k, x] of slots) if (!only || only.split(',').includes(k)) add(ENEMIES[k], x, k === 'lampmoth' ? floor - 22 : k === 'sentry' ? floor - 64 : floor, k === 'sentry' ? { anchorLen: 0 } : {});
  if (!game.isWren) game.player.update = function (dt, s) { this.anim.update(dt); this.rig.solve(); this.lanternPhase += dt; };
} else {
  const page = +(Q.get('page') || 0);
  const list = page === 0 ? [['warden', 150], ['matron', 360]] : [['keeper', 110], ['choir', 330]];
  for (const [k, x] of list) add(BOSSES[k], x, floor, {});
}
presim(game, +(Q.get('at') || 0.6), false); // deterministic: headless shots don't advance the rAF loop
game.loop.start();
document.getElementById('hud').style.display = 'none';
if (Q.get('dbg')) setInterval(() => { document.title = 'DBG ' + sc.entities.map((e) => `${e.constructor.name}:${e.state}:${(e.st || 0).toFixed(2)}:${(e.t || 0).toFixed(2)}`).join(' '); }, 500);
