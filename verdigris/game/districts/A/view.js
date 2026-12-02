// District viewer (district-A/E builder tool): renders any registered room with a free camera, no player.
// URL: view.html?room=A_showcase&cx=240&cy=0&t=3&debug=albedo&hud=0
// Keys: arrows / WASD pan (shift = fast), ` cycles debug views, [ ] step time.
import { Renderer } from '../../../engine/renderer.js';
import { Scene } from '../../../engine/scene.js';
import { ROOMS, withDistrict } from '../../rooms/index.js';

const Q = new URLSearchParams(location.search);
const canvas = document.getElementById('game'), hud = document.getElementById('hud'), errBox = document.getElementById('err');
const showErr = (m) => { errBox.style.display = 'block'; errBox.textContent += m + '\n'; document.title = 'ERR ' + m.slice(0, 80); };
window.addEventListener('error', (e) => showErr(String(e.message || e.error)));
window.addEventListener('unhandledrejection', (e) => showErr('Promise: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));
const cerr = console.error.bind(console); console.error = (...a) => { cerr(...a); showErr(a.map(String).join(' ').slice(0, 1500)); };

const VIEWS = [null, 'albedo', 'normal', 'light', 'sdf', 'occ', 'emissive', 'fog', 'bg'];
const renderer = new Renderer(canvas, { width: 480, height: 270, debug: Q.get('debug') || null });
const scene = new Scene(renderer);
const id = Q.get('room') || 'A_showcase';
const def = ROOMS[id];
if (!def) showErr(`room ${id} not found; have: ${Object.keys(ROOMS).join(', ')}`);
const t0 = performance.now();
scene.load(withDistrict(def));
const loadMs = performance.now() - t0;
const v = def.view || {};
const cam = { x: Q.has('cx') ? +Q.get('cx') : (v.cx ?? 0), y: Q.has('cy') ? +Q.get('cy') : (v.cy ?? scene.bounds.h - 270) };
const clampCam = () => {
  cam.x = Math.max(0, Math.min(scene.bounds.w - 480, cam.x));
  cam.y = Math.max(0, Math.min(scene.bounds.h - 270, cam.y));
};
clampCam();
// pre-roll time so animated things (chains, steam, particles) are settled for screenshots
const pre = Q.has('t') ? +Q.get('t') : 2;
for (let i = 0; i < pre * 60; i++) scene.update(1 / 60);

const keys = {};
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'Backquote') { const i = (VIEWS.indexOf(renderer.debugView) + 1) % VIEWS.length; renderer.debugView = VIEWS[i]; }
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
function resize() { const d = window.devicePixelRatio || 1; canvas.width = Math.floor(innerWidth * d); canvas.height = Math.floor(innerHeight * d); }
window.addEventListener('resize', resize); resize();
let last = performance.now(), fps = 60;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; fps = fps * 0.95 + (1 / Math.max(dt, 1e-3)) * 0.05;
  const sp = (keys.ShiftLeft || keys.ShiftRight ? 480 : 140) * dt;
  if (keys.ArrowLeft || keys.KeyA) cam.x -= sp; if (keys.ArrowRight || keys.KeyD) cam.x += sp;
  if (keys.ArrowUp || keys.KeyW) cam.y -= sp; if (keys.ArrowDown || keys.KeyS) cam.y += sp;
  clampCam();
  scene.update(dt);
  const c0 = performance.now();
  renderer.begin(cam, scene.t); scene.draw(1); renderer.render();
  if (Q.get('hud') !== '0') hud.textContent = `${id}  cam ${cam.x.toFixed(0)},${cam.y.toFixed(0)}  ${fps.toFixed(0)} fps  cpu ${(performance.now() - c0).toFixed(2)} ms  draws ${renderer.stats.drawCalls}  load ${loadMs.toFixed(0)} ms  atlas ${renderer.atlas.pages.length}p\narrows pan (shift fast) · \` debug view: ${renderer.debugView || 'final'}`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__view = { renderer, scene, cam };
