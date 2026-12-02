// engine/input.js — keyboard + Gamepad API with buffered presses.
// Actions: left right up down jump attack dash special pause confirm map.
// input.down(a)            held this frame
// input.pressed(a, buf)    pressed within the last `buf` seconds (consumes)
// input.released(a)        released this frame

const KEYMAP = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  KeyZ: 'jump', KeyJ: 'jump', Space: 'jump', KeyX: 'attack', KeyK: 'attack', KeyC: 'dash', KeyL: 'dash',
  ShiftLeft: 'special', ShiftRight: 'special', Escape: 'pause', Enter: 'confirm', KeyM: 'map',
};
const ACTIONS = ['left', 'right', 'up', 'down', 'jump', 'attack', 'dash', 'special', 'pause', 'confirm', 'map'];
// Standard gamepad mapping
const PADMAP = { 0: 'jump', 2: 'attack', 1: 'dash', 5: 'dash', 3: 'special', 9: 'pause', 8: 'map', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };

export class Input {
  constructor(target = window) {
    this.state = {}; this.prev = {}; this.pressTime = {}; this.releaseFlag = {}; this.time = 0;
    this.keys = {}; this.pad = {}; this.onFirstInput = null; this.supKey = new Set(); this.supPad = new Set();
    target.addEventListener('keydown', (e) => {
      const a = KEYMAP[e.code]; if (!a) return;
      e.preventDefault();
      if (e.repeat && this.supKey.has(a)) return; // held through releaseAll(): needs a fresh press
      if (!this.keys[a]) this.pressTime[a] = this.time;
      this.keys[a] = true;
      if (this.onFirstInput) { this.onFirstInput(); this.onFirstInput = null; }
    });
    target.addEventListener('keyup', (e) => { const a = KEYMAP[e.code]; if (!a) return; this.keys[a] = false; this.supKey.delete(a); });
    window.addEventListener('blur', () => { this.keys = {}; });
  }
  // Call once per fixed update step.
  // Allocation-free: fixed ACTIONS list, persistent boolean maps (pad/state/prev/releaseFlag are reused).
  update(dt) {
    this.time += dt; this.lastDt = dt;
    const pad = this.pad;
    for (let k = 0; k < ACTIONS.length; k++) pad[ACTIONS[k]] = false;
    const pads = navigator.getGamepads ? navigator.getGamepads() : null;
    if (pads) for (let p = 0; p < pads.length; p++) {
      const gp = pads[p]; if (!gp) continue;
      const bs = gp.buttons;
      for (let i = 0; i < bs.length; i++) { const a = PADMAP[i]; if (a && bs[i] && bs[i].pressed) pad[a] = true; }
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      if (ax < -0.4) pad.left = true; if (ax > 0.4) pad.right = true;
      if (ay < -0.5) pad.up = true; if (ay > 0.5) pad.down = true;
    }
    if (this.supPad.size) for (const a of this.supPad) { if (!pad[a]) this.supPad.delete(a); else pad[a] = false; }
    const st = this.prev; this.prev = this.state; this.state = st; // swap buffers
    const rf = this.releaseFlag;
    for (let k = 0; k < ACTIONS.length; k++) {
      const a = ACTIONS[k], on = !!(this.keys[a] || pad[a]);
      st[a] = on;
      if (on && !this.prev[a] && pad[a] && !this.keys[a]) this.pressTime[a] = this.time;
      rf[a] = !!this.prev[a] && !on;
    }
  }
  // Drop every held action and buffered press; held keys/buttons count again only after release + re-press
  // (used for hazard respawn / cutscene input locks).
  releaseAll() {
    for (const a in this.keys) if (this.keys[a]) { this.supKey.add(a); this.keys[a] = false; }
    for (const a in this.pad) if (this.pad[a]) this.supPad.add(a);
    this.pad = {}; this.pressTime = {};
    for (const a in this.state) this.state[a] = false;
  }
  down(a) { return !!this.state[a]; }
  axisX() { return (this.down('right') ? 1 : 0) - (this.down('left') ? 1 : 0); }
  axisY() { return (this.down('down') ? 1 : 0) - (this.down('up') ? 1 : 0); }
  pressed(a, buffer = 0) {
    const t = this.pressTime[a];
    if (t === undefined) return false;
    if (this.time - t <= buffer + (this.lastDt || 0) + 1e-6) { delete this.pressTime[a]; return true; }
    return false;
  }
  released(a) { return !!this.releaseFlag[a]; }
  consume(a) { delete this.pressTime[a]; }
}
