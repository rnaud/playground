// District viewer (district-B/F builder tool): renders any registered room with a free camera, no player.
// URL: view.html?room=B_showcase&cx=&cy=  (camera top-left; defaults to room.view or 0,0)
//      &debug=albedo|normal|light|...  &hud=1  &t=<seconds to pre-simulate>
// Keys: arrows / WASD pan (shift = fast), ` cycles debug views.
import { Renderer } from '../../../engine/renderer.js';
import { Scene } from '../../../engine/scene.js';
import '../../props.js';
import { ROOMS, withDistrict } from '../../rooms/index.js';

const Q = new URLSearchParams(location.search);
const canvas = document.getElementById('game'), hud = document.getElementById('hud'), errBox = document.getElementById('err');
const showErr = (m) => { errBox.style.display = 'block'; errBox.textContent += m + '\n'; document.title = 'ERR ' + m.slice(0, 80); };
window.addEventListener('error', (e) => showErr(String(e.message || e.error)));
window.addEventListener('unhandledrejection', (e) => showErr('Promise: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));

const VIEWS = [null, 'albedo', 'normal', 'light', 'sdf', 'occ', 'emissive', 'fog', 'bg'];
const renderer = new Renderer(canvas, { width: 480, height: 270, debug: Q.get('debug') || null });
const scene = new Scene(renderer);
const id = Q.get('room') || 'B_showcase';
let def = ROOMS[id];
if (!def) { try { const m = await import(`../../rooms/${id[0]}/${id.slice(2)}.js`); def = m.default || m.room; } catch (e) { showErr(String(e)); } }
if (!def) showErr('unknown room ' + id + ' (have: ' + Object.keys(ROOMS).join(', ') + ')');
const t0 = performance.now();
scene.load(withDistrict(def));
const loadMs = performance.now() - t0;
const v = def.view || [0, 0];
const cam = { x: Q.has('cx') ? +Q.get('cx') : v[0], y: Q.has('cy') ? +Q.get('cy') : v[1] };
const keys = {};
window.addEventListener('keydown', (e) => {
  keys[e.code] = true; keys.shift = e.shiftKey;
  if (e.code === 'Backquote') { const i = (VIEWS.indexOf(renderer.debugView) + 1) % VIEWS.length; renderer.debugView = VIEWS[i]; }
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; keys.shift = e.shiftKey; });
function resize() { const d = window.devicePixelRatio || 1; canvas.width = Math.floor(innerWidth * d); canvas.height = Math.floor(innerHeight * d); }
window.addEventListener('resize', resize); resize();
const pre = +(Q.get('t') || 0);
for (let i = 0; i < pre * 60; i++) scene.update(1 / 60);
let last = performance.now(), acc = 0, frames = 0, fps = 0, fpsT = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const sp = (keys.shift ? 400 : 120) * dt;
  if (keys.ArrowLeft || keys.KeyA) cam.x -= sp; if (keys.ArrowRight || keys.KeyD) cam.x += sp;
  if (keys.ArrowUp || keys.KeyW) cam.y -= sp; if (keys.ArrowDown || keys.KeyS) cam.y += sp;
  acc += dt; while (acc >= 1 / 60) { acc -= 1 / 60; scene.update(1 / 60); }
  const a = performance.now();
  renderer.begin({ x: Math.round(cam.x), y: Math.round(cam.y) }, scene.t);
  scene.draw(1);
  renderer.render();
  const ms = performance.now() - a;
  frames++; fpsT += dt; if (fpsT > 0.5) { fps = frames / fpsT; frames = 0; fpsT = 0; }
  if (Q.get('hud') === '1') hud.textContent = `${id}  cam ${cam.x | 0},${cam.y | 0}  ${fps.toFixed(0)} fps  cpu ${ms.toFixed(2)} ms  draws ${renderer.stats.drawCalls} quads ${renderer.stats.quads} lights ${renderer.stats.lights}  load ${loadMs.toFixed(0)} ms  view ${renderer.debugView || 'final'}`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__view = { renderer, scene, cam };
