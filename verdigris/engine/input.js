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
// Standard gamepad mapping
const PADMAP = { 0: 'jump', 2: 'attack', 1: 'dash', 5: 'dash', 3: 'special', 9: 'pause', 8: 'map', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };

export class Input {
  constructor(target = window) {
    this.state = {}; this.prev = {}; this.pressTime = {}; this.releaseFlag = {}; this.time = 0;
    this.keys = {}; this.pad = {}; this.onFirstInput = null;
    target.addEventListener('keydown', (e) => {
      const a = KEYMAP[e.code]; if (!a) return;
      e.preventDefault();
      if (!this.keys[a]) this.pressTime[a] = this.time;
      this.keys[a] = true;
      if (this.onFirstInput) { this.onFirstInput(); this.onFirstInput = null; }
    });
    target.addEventListener('keyup', (e) => { const a = KEYMAP[e.code]; if (!a) return; this.keys[a] = false; });
    window.addEventListener('blur', () => { this.keys = {}; });
  }
  // Call once per fixed update step.
  update(dt) {
    this.time += dt; this.lastDt = dt;
    this.pad = {};
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      gp.buttons.forEach((b, i) => { if (b.pressed && PADMAP[i]) this.pad[PADMAP[i]] = true; });
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      if (ax < -0.4) this.pad.left = true; if (ax > 0.4) this.pad.right = true;
      if (ay < -0.5) this.pad.up = true; if (ay > 0.5) this.pad.down = true;
    }
    this.prev = this.state; this.state = {};
    for (const a of new Set([...Object.keys(this.keys), ...Object.keys(this.pad)])) this.state[a] = !!(this.keys[a] || this.pad[a]);
    for (const a in this.state) {
      if (this.state[a] && !this.prev[a] && this.pad[a] && !this.keys[a]) this.pressTime[a] = this.time;
    }
    this.releaseFlag = {};
    for (const a in this.prev) if (this.prev[a] && !this.state[a]) this.releaseFlag[a] = true;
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
