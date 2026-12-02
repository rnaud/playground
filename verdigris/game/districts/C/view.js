// District viewer (district-C/D builder tool): loads a room by ?room=<id> with a free camera, no player.
// ?cx=&cy= camera top-left (world px), ?t= fixed time (s) for deterministic shots, ?shot=1 hides HUD,
// ?debug=albedo|normal|light|... G-buffer views. Arrow keys / WASD pan (Shift = fast).
import { Renderer } from '../../../engine/renderer.js';
import { Scene } from '../../../engine/scene.js';
import { ROOMS, withDistrict } from '../../rooms/index.js';

const Q = new URLSearchParams(location.search);
const canvas = document.getElementById('game'), hud = document.getElementById('hud'), errBox = document.getElementById('err');
function showErr(m) { errBox.style.display = 'block'; errBox.textContent += m + '\n'; document.title = 'ERR ' + m.slice(0, 80); }
window.addEventListener('error', (e) => showErr(String(e.message || e.error)));
window.addEventListener('unhandledrejection', (e) => showErr('Promise: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));
const cerr = console.error.bind(console); console.error = (...a) => { cerr(...a); showErr(a.map(String).join(' ').slice(0, 2000)); };

const renderer = new Renderer(canvas, { width: 480, height: 270, debug: Q.get('debug') || null });
const scene = new Scene(renderer);
const id = Q.get('room') || (location.pathname.includes('/D/') ? 'D_showcase' : 'C_showcase');
let room = ROOMS[id];
if (room && Q.get('generic') === '1') room = { ...room, layers: undefined, fg: undefined, front: undefined, props: [] }; // preview the district's generic layers
if (!room) showErr(`room '${id}' not found. Known: ${Object.keys(ROOMS).join(', ')}`);
const t0 = performance.now();
scene.load(withDistrict(room));
const loadMs = performance.now() - t0;
const B = scene.bounds, view = room.view || [0, B.h - 270];
const cam = { x: Q.has('cx') ? +Q.get('cx') : view[0], y: Q.has('cy') ? +Q.get('cy') : view[1] };
const keys = {};
addEventListener('keydown', (e) => { keys[e.code] = true; }); addEventListener('keyup', (e) => { keys[e.code] = false; });
function resize() { const d = devicePixelRatio || 1; canvas.width = Math.floor(innerWidth * d); canvas.height = Math.floor(innerHeight * d); }
addEventListener('resize', resize); resize();
const fixedT = Q.has('t') ? +Q.get('t') : null;
let last = performance.now(), fpsAcc = 0, fpsN = 0, fps = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const sp = (keys.ShiftLeft || keys.ShiftRight ? 600 : 160) * dt;
  if (keys.ArrowLeft || keys.KeyA) cam.x -= sp; if (keys.ArrowRight || keys.KeyD) cam.x += sp;
  if (keys.ArrowUp || keys.KeyW) cam.y -= sp; if (keys.ArrowDown || keys.KeyS) cam.y += sp;
  cam.x = Math.max(B.x, Math.min(B.x + B.w - 480, cam.x)); cam.y = Math.max(B.y, Math.min(B.y + Math.max(270, B.h) - 270, cam.y));
  scene.update(dt);
  if (fixedT !== null) scene.t = fixedT;
  const a = performance.now();
  renderer.begin(cam, scene.t); scene.draw(1); renderer.render();
  fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  if (Q.get('shot') !== '1') hud.textContent = `${id}  cam ${cam.x.toFixed(0)},${cam.y.toFixed(0)}  ${fps.toFixed(0)} fps  cpu ${(performance.now() - a).toFixed(2)} ms  draws ${renderer.stats.drawCalls} quads ${renderer.stats.quads} lights ${renderer.stats.lights}  load ${loadMs.toFixed(0)} ms  atlas ${renderer.atlas.pages.length}p\narrows/WASD pan, shift fast`;
  requestAnimationFrame(frame);
}
if (Q.get('bench')) { // ?bench=N : GPU-synchronous timing of N frames into document.title
  const N = +Q.get('bench') || 120, gl = renderer.gl; gl.finish();
  const b0 = performance.now();
  for (let i = 0; i < N; i++) { scene.update(1 / 60); renderer.begin(cam, scene.t); scene.draw(1); renderer.render(); gl.finish(); }
  document.title = `BENCH ${id} ${((performance.now() - b0) / N).toFixed(2)} ms/frame draws ${renderer.stats.drawCalls} quads ${renderer.stats.quads} load ${loadMs.toFixed(0)} ms atlas ${renderer.atlas.pages.length}p`;
}
requestAnimationFrame(frame);
window.__view = { renderer, scene, cam };
