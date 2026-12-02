// game/main.js — bootstrap: renderer, loop, input, audio, camera, room loading, debug overlay.
// URL params: ?room=<id>  ?x=&y= spawn  ?shot=1 (no HUD)  ?debug=1|albedo|normal|light|sdf|fog|emissive|occ|bg

import { Renderer } from '../engine/renderer.js';
import { Loop } from '../engine/loop.js';
import { Input } from '../engine/input.js';
import { Audio } from '../engine/audio.js';
import { Camera } from '../engine/camera.js';
import { Scene } from '../engine/scene.js';
import './props.js';
import { testroom } from './testroom.js';
import { PlaceholderPlayer } from './placeholder-player.js';

export const ROOMS = { testroom };

const Q = new URLSearchParams(location.search);
const SHOT = Q.get('shot') === '1';
const DEBUG = Q.get('debug');
const VIEWS = [null, 'albedo', 'normal', 'light', 'sdf', 'occ', 'emissive', 'fog', 'bg'];

const canvas = document.getElementById('game');
const hud = document.getElementById('hud');
const errBox = document.getElementById('err');
function showErr(msg) { errBox.style.display = 'block'; errBox.textContent += msg + '\n'; document.title = 'ERR ' + msg.slice(0, 80); }
window.addEventListener('error', (e) => showErr(String(e.message || e.error)));
window.addEventListener('unhandledrejection', (e) => showErr('Promise: ' + (e.reason && e.reason.message || e.reason)));
const cerr = console.error.bind(console);
console.error = (...a) => { cerr(...a); showErr(a.map(String).join(' ').slice(0, 2000)); };

const renderer = new Renderer(canvas, { width: 480, height: 270, debug: DEBUG && DEBUG !== '1' ? DEBUG : null });
const input = new Input();
const audio = new Audio();
input.onFirstInput = () => { audio.unlock(); audio.ambient(scene.def.district); };
const camera = new Camera(480, 270);
const scene = new Scene(renderer);

function loadRoom(id) {
  const t0 = performance.now();
  scene.load(ROOMS[id] || testroom);
  const sp = scene.spawns.default;
  const x = Q.has('x') ? +Q.get('x') : sp[0], y = Q.has('y') ? +Q.get('y') : sp[1];
  scene.player = scene.addEntity(new PlaceholderPlayer(renderer.gl, x, y));
  scene.player.update = function (dt, sc) { PlaceholderPlayer.prototype.update.call(this, dt, sc, input, audio); };
  camera.setBounds(scene.bounds.x, scene.bounds.y, scene.bounds.w, scene.bounds.h);
  const c = scene.player.center;
  camera.snap({ x: c.x, y: c.y, vx: 0, vy: 0, facing: 1, onGround: true });
  scene.loadMs = performance.now() - t0;
}
loadRoom(Q.get('room') || 'testroom');

let viewIdx = Math.max(0, VIEWS.indexOf(renderer.debugView));
window.addEventListener('keydown', (e) => {
  if (e.code === 'Backquote') { viewIdx = (viewIdx + 1) % VIEWS.length; renderer.debugView = VIEWS[viewIdx]; }
});

function resize() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.floor(window.innerWidth * dpr); canvas.height = Math.floor(window.innerHeight * dpr);
}
window.addEventListener('resize', resize); resize();

const loop = new Loop({
  update(dt) {
    input.update(dt);
    scene.update(dt);
    const p = scene.player, c = p.center;
    camera.update({ x: c.x, y: c.y, vx: p.body.vx, vy: p.body.vy, facing: p.facing, onGround: p.body.onGround }, dt);
  },
  render(alpha) {
    renderer.begin(camera.view, scene.t);
    scene.draw(alpha);
    renderer.render();
    if (!SHOT && DEBUG) {
      const s = loop.stats, r = renderer.stats;
      hud.textContent = `${s.fps.toFixed(0)} fps  cpu ${s.frameMs.toFixed(2)} ms (upd ${s.updateMs.toFixed(2)} / rnd ${s.renderMs.toFixed(2)})\n` +
        `draws ${r.drawCalls}  quads ${r.quads}  lights ${r.lights}  particles ${scene.particles.list.length}\n` +
        `view ${renderer.debugView || 'final'} (\` to cycle)  scale ${renderer.scale}x  load ${scene.loadMs.toFixed(0)} ms  atlas ${renderer.atlas.pages.length}p ${(renderer.atlas.used / (renderer.atlas.size ** 2) * 100).toFixed(0)}%\n` +
        `player ${scene.player.body.x},${scene.player.body.y}  cam ${camera.x.toFixed(1)},${camera.y.toFixed(1)}`;
    }
  },
});
if (SHOT) loop.noBlurPause = true;
if (!SHOT && !DEBUG) hud.textContent = 'arrows/WASD move · Z/Space jump · ` debug views · ?debug=1 stats';
if (SHOT) hud.style.display = 'none';
// ?bench=1 : synchronous GPU-timed benchmark of N rendered frames (gl.finish per frame)
if (Q.get('bench')) {
  const N = +Q.get('bench') > 1 ? +Q.get('bench') : 120, gl = renderer.gl;
  for (let i = 0; i < 10; i++) { renderer.begin(camera.view, i / 60); scene.draw(1); renderer.render(); }
  gl.finish();
  let t0 = performance.now(), tu = 0;
  for (let i = 0; i < N; i++) {
    const a = performance.now(); scene.update(1 / 60); tu += performance.now() - a;
    renderer.begin(camera.view, scene.t); scene.draw(1); renderer.render(); gl.finish();
  }
  const ms = (performance.now() - t0) / N;
  const msg = `BENCH ${N} frames: ${ms.toFixed(2)} ms/frame (update ${(tu / N).toFixed(2)} ms) draws ${renderer.stats.drawCalls} quads ${renderer.stats.quads} lights ${renderer.stats.lights} canvas ${canvas.width}x${canvas.height}`;
  console.log(msg); document.title = msg; hud.style.display = 'block'; hud.textContent = msg;
}
// ?autoplay=1 : deterministic scripted-input smoke test (run right, jump, run left) stepped
// synchronously at 60 Hz; reports into document.title and the HUD. Useful in headless Chrome.
if (Q.get('autoplay')) {
  const script = [[0, 'right', true], [0.5, 'jump', true], [0.75, 'jump', false], [1.6, 'right', false], [1.7, 'left', true], [2.0, 'jump', true], [2.1, 'jump', false], [2.6, 'left', false]];
  let k = 0, minY = 1e9, maxX = -1e9, lands = 0, wasG = true;
  const b = scene.player.body, y0 = b.y, x0 = b.x;
  for (let i = 0; i < 60 * 3.2; i++) {
    const t = i / 60;
    while (k < script.length && script[k][0] <= t) { const [, a2, v] = script[k++]; if (v && !input.keys[a2]) input.pressTime[a2] = input.time + 1 / 60; input.keys[a2] = v; }
    loop.update(1 / 60);
    minY = Math.min(minY, b.y); maxX = Math.max(maxX, b.x);
    if (b.onGround && !wasG) lands++; wasG = b.onGround;
  }
  const msg = `AUTOPLAY start=${x0},${y0} end=${b.x},${b.y} maxX=${maxX} jumpH=${y0 - minY} lands=${lands} ground=${b.onGround} cam=${camera.x.toFixed(1)},${camera.y.toFixed(1)}`;
  document.title = msg; console.log(msg); hud.style.display = 'block'; hud.textContent = msg;
}
window.__verdigris = { renderer, scene, camera, loop, input, audio, loadRoom };
loop.start();
