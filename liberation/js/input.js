// Per-player input: keyboard (shared), gamepads 0/1, and on-screen touch controls for player 1.
import { G, GROUND } from './world.js?v=17';
import { initAudio } from './audio.js?v=17';
const raw = new Set(), pressed = new Set(), touchPress = new Set();
const momentary = new Set(['fire', 'bomb', 'jump', 'exit', 'start']);
const ACTIONS = ['left', 'right', 'up', 'down', 'fire', 'jump', 'bomb', 'exit', 'start'];
const K1 = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', KeyE: 'exit', KeyZ: 'fire', KeyJ: 'fire', KeyX: 'jump', KeyK: 'jump', Space: 'jump', KeyC: 'bomb', KeyL: 'bomb', Enter: 'start', Digit1: 'start' };
const K2 = { KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down', KeyR: 'exit', KeyF: 'fire', KeyG: 'jump', KeyH: 'bomb', Digit2: 'start' };
export const sys = { pause: false, mute: false };
export const touch = {};
export let p2Joined = false; export const setP2 = v => { p2Joined = v; };
addEventListener('keydown', e => {
  if (K1[e.code] || K2[e.code] || e.code === 'KeyP' || e.code === 'KeyM') e.preventDefault();
  if (!raw.has(e.code)) { if (e.code === 'KeyP') sys.pause = true; if (e.code === 'KeyM') sys.mute = true; }
  if (!raw.has(e.code) && momentary.has(K1[e.code] || K2[e.code])) pressed.add(e.code);
  raw.add(e.code); initAudio();
});
addEventListener('keyup', e => raw.delete(e.code));
addEventListener('blur', () => {
  raw.clear(); pressed.clear(); touchPress.clear();
  for (const a of ACTIONS) touch[a] = false;
});
export const pads = [{}, {}];
const state = [{}, {}], prev = [{}, {}];
export const IN = [{ k: state[0], hit: {} }, { k: state[1], hit: {} }];
let contextButton;
export function contextAction(p) {
  if (!p || p.dead || p.out || G.state !== 'play') return '';
  return p.veh ? 'EXIT' : p.ground && p.y < GROUND ? 'DROP' : '';
}
export function poll() {
  if (contextButton) {
    const action = contextAction(G.players.find(p => !p.id));
    if (contextButton.textContent !== action) {
      contextButton.textContent = action;
      contextButton.hidden = !action;
    }
  }
  const gp = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
  for (let i = 0; i < 2; i++) {
    const s = {};
    for (const a of ACTIONS) s[a] = false;
    for (const code of raw) {
      const a = K1[code], b = K2[code];
      if (i === 0) { if (a) s[a] = true; if (b && b !== 'start' && !p2Joined) s[b] = true; } // WASD drives P1 until P2 joins
      else if (b === 'start' || (b && p2Joined)) s[b] = true;
    }
    const p = gp[i];
    if (p) {
      const b = j => p.buttons[j]?.pressed, ax = p.axes[0] || 0, ay = p.axes[1] || 0;
      s.left ||= ax < -0.4 || b(14); s.right ||= ax > 0.4 || b(15); s.up ||= ay < -0.5 || b(12); s.down ||= ay > 0.5 || b(13);
      s.fire ||= b(2) || b(1); s.jump ||= b(0); s.exit ||= b(4); s.bomb ||= b(3) || b(5); s.start ||= b(9);
      if (Object.values(s).some(Boolean)) initAudio();
    }
    if (i === 0) for (const a of ACTIONS) s[a] ||= !!touch[a];
    if (i===1 && raw.has('KeyH')) s.bomb=true;
    if (window.__bot) window.__bot(i, s); // test bot (tools/bot.js) can drive either player
    const hit = {};
    for (const a of ACTIONS) { hit[a] = s[a] && !prev[i][a]; prev[i][a] = s[a]; }
    // A whole tap may arrive between successive 60 Hz polls.
    for (const code of pressed) {
      const a = K1[code], b = K2[code];
      const action = i === 0 ? a || (!p2Joined && b !== 'start' && b) : (p2Joined || b === 'start') && b;
      if (i===1 && code==='KeyH')hit.bomb=true;
      if (action) hit[action] = true;
    }
    if (!i) for (const a of touchPress) hit[a] = true;
    // Preserve an entire chord through hit-stop, even on a quick release.
    const player=G.players.find(p=>p.id===i);
    if (contextAction(player) && ((hit.jump && s.down) || (hit.down && s.jump && player.veh))) {
      hit.exit=true;
    }
    IN[i].k = s; IN[i].hit = hit;
  }
  pressed.clear(); touchPress.clear();
}

// ---- touch overlay: d-pad on the left, three buttons on the right; only shown on touch devices
export function setupTouch() {
  const coarse = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const root = document.getElementById('touch'); if (!root) return;
  const show = () => { root.style.display = 'block'; };
  contextButton = root.querySelector('[data-act=exit]');
  if (coarse) show();
  addEventListener('touchstart', show, { once: true, passive: true });
  const bind = (el, fn) => {
    const ids = new Set();
    const upd = () => fn(ids.size > 0);
    el.addEventListener('pointerdown', e => { e.preventDefault(); ids.add(e.pointerId); el.setPointerCapture(e.pointerId); upd(); initAudio(); });
    const off = e => { ids.delete(e.pointerId); upd(); };
    el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('lostpointercapture', off);
  };
  for (const b of root.querySelectorAll('[data-act]')) { const a = b.dataset.act; bind(b, on => { if (on && !touch[a]) touchPress.add(a); touch[a] = on; b.classList.toggle('on', on); }); }
  // d-pad: direction from pointer position within the pad
  const pad = root.querySelector('.dpad'); const act = new Map();
  const apply = () => {
    touch.left = touch.right = touch.up = touch.down = false;
    for (const [, d] of act) for (const k of d) touch[k] = true;
  };
  const dir = e => {
    const r = pad.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5, d = [];
    if (x < -0.15) d.push('left'); if (x > 0.15) d.push('right'); if (y < -0.2) d.push('up'); if (y > 0.2) d.push('down'); return d;
  };
  pad.addEventListener('pointerdown', e => { e.preventDefault(); pad.setPointerCapture(e.pointerId); act.set(e.pointerId, dir(e)); apply(); initAudio(); });
  pad.addEventListener('pointermove', e => { if (act.has(e.pointerId)) { act.set(e.pointerId, dir(e)); apply(); } });
  const end = e => { act.delete(e.pointerId); apply(); };
  pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end); pad.addEventListener('lostpointercapture', end);
}
