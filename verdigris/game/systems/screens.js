// game/systems/screens.js — title screen, pause menu (resume / controls / quit), death overlay.
// All drawn as UI pixels; main.js owns the mode switching and the world rendering underneath.

import { PixelCanvas, cached, hex, makeRamp, hash2 } from '../../engine/pixel.js';
import { drawText, glyphRows } from './font.js';

const C = (h, a = 1) => { const c = hex(h); return [c[0] / 255, c[1] / 255, c[2] / 255, a]; };

// Big title lettering: each font pixel becomes a 5x5 bevelled verdigris-copper block.
function genTitle(text) {
  const S = 5, adv = 6 * S, W = text.length * adv, H = 7 * S + 3, pc = new PixelCanvas(W + 2, H);
  const pat = makeRamp(['#123a34', '#1f6a5c', '#2f8a78', '#5cb8a0', '#8fd6c8', '#d4fff0'], 8), copper = makeRamp(['#2a1206', '#6a3414', '#a0602a'], 3);
  [...text].forEach((ch, i) => {
    const rows = glyphRows(ch); if (!rows) return;
    rows.forEach((row, gy) => { for (let gx = 0; gx < 5; gx++) if (row[gx] === '1') {
      const on = (x, y) => (rows[y]?.[x] === '1');
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const px = 1 + i * adv + gx * S + x, py = gy * S + y;
        let v = 0.62 - gy * 0.05 + (hash2(px, py, 3) - 0.5) * 0.18;
        if (y === 0 && !on(gx, gy - 1)) v += 0.35; if (x === 0 && !on(gx - 1, gy)) v += 0.15;
        if (y === S - 1 && !on(gx, gy + 1)) v -= 0.3; if (x === S - 1 && !on(gx + 1, gy)) v -= 0.18;
        if (hash2(px >> 1, py >> 1, 9) > 0.86) v -= 0.25; // pitting
        pc.set(px, py, pat[Math.max(0, Math.min(7, Math.round(v * 7)))]);
      }
    } });
  });
  // copper drop shadow / extrusion
  for (let y = H - 1; y >= 0; y--) for (let x = W + 1; x >= 0; x--) if (!pc.alpha(x, y)) { if (pc.alpha(x - 1, y - 1)) pc.set(x, y, copper[1]); else if (pc.alpha(x - 1, y - 2) && pc.alpha(x, y - 1)) pc.set(x, y, copper[0]); }
  for (let y = H - 1; y >= 0; y--) for (let x = W + 1; x >= 0; x--) if (!pc.alpha(x, y) && pc.alpha(x - 1, y - 2) && !pc.alpha(x, y - 1)) pc.set(x, y, copper[0]);
  pc.outline(hex('#050808'));
  return pc;
}

export function drawMenu(r, items, sel, x, y, t, o = {}) {
  items.forEach((it, i) => {
    const on = i === sel, dis = it.disabled;
    const col = dis ? C('#3e5650') : on ? C('#e8c070') : C('#a8c8bc');
    drawText(r, it.label, x, y + i * 14, { color: col, align: o.align || 'center' });
    if (on) {
      const w = it.label.length * 6, fx = (o.align === 'left' ? x : x - w / 2) - 10, fy = y + i * 14;
      const f = Math.floor(t * 8) % 2;
      r.uiRect(fx + 1, fy + 1 - f, 1, 1, C('#fff0c0')); r.uiRect(fx, fy + 2, 3, 3, C('#ffb050')); r.uiRect(fx + 1, fy + 5, 1, 1, C('#c04020'));
    }
  });
}

export const CONTROLS = [
  ['MOVE', 'ARROWS / WASD'], ['JUMP', 'Z / J / SPACE'], ['ATTACK', 'X / K'], ['DASH', 'C / L'],
  ['SPECIAL', 'SHIFT'], ['INTERACT', 'UP'], ['MAP', 'M'], ['PAUSE', 'ESC'], ['GAMEPAD', 'A JUMP  X ATTACK  B DASH'],
];

export class TitleScreen {
  constructor(game) { this.game = game; this.sel = 0; this.t = 0; this.items = []; }
  open(hasSave) {
    this.t = 0;
    this.items = [{ id: 'continue', label: 'CONTINUE', disabled: !hasSave }, { id: 'new', label: 'NEW GAME' }, { id: 'controls', label: 'CONTROLS' }];
    this.sel = hasSave ? 0 : 1; this.showControls = false;
  }
  update(dt, input) {
    this.t += dt;
    if (this.showControls) { if (input.pressed('confirm') || input.pressed('jump') || input.pressed('pause') || input.pressed('attack')) this.showControls = false; return null; }
    const mv = (d) => { let s = this.sel; do { s = (s + d + this.items.length) % this.items.length; } while (this.items[s].disabled); this.sel = s; this.game.audio.sfx('step'); };
    if (input.pressed('down')) mv(1);
    if (input.pressed('up')) mv(-1);
    if (input.pressed('confirm') || input.pressed('jump') || input.pressed('attack')) {
      const it = this.items[this.sel];
      if (it.id === 'controls') { this.showControls = true; return null; }
      return it.id;
    }
    return null;
  }
  draw(r) {
    const spr = cached('ui:title', () => genTitle('VERDIGRIS'));
    const a = Math.min(1, this.t / 1.5);
    const y = 54 + Math.round(Math.sin(this.t * 0.8) * 1.5);
    r.uiSprite(spr, 240 - Math.floor(spr.w / 2), y, { tint: [1, 1, 1, a] });
    drawText(r, 'A TALE OF THE LAST LAMPLIGHTER', 240, y + spr.h + 8, { align: 'center', color: C('#8fd6c8', a) });
    if (this.showControls) { drawControls(r, 150); return; }
    if (this.t > 0.6) drawMenu(r, this.items, this.sel, 240, 168, this.t);
    drawText(r, 'Z / ENTER SELECT', 240, 252, { align: 'center', color: C('#5a7a70'), shadow: null });
  }
}

export function drawControls(r, y) {
  r.uiRect(110, y - 8, 260, CONTROLS.length * 11 + 14, C('#0a1414', 0.85));
  CONTROLS.forEach(([a, k], i) => {
    drawText(r, a, 122, y + i * 11, { color: C('#e8c070') });
    drawText(r, k, 358, y + i * 11, { color: C('#d8efe6'), align: 'right' });
  });
}

export class PauseMenu {
  constructor(game) { this.game = game; this.sel = 0; this.t = 0; this.items = [{ id: 'resume', label: 'RESUME' }, { id: 'map', label: 'MAP' }, { id: 'controls', label: 'CONTROLS' }, { id: 'quit', label: 'QUIT TO TITLE' }]; }
  open() { this.sel = 0; this.t = 0; this.showControls = false; }
  update(dt, input) {
    this.t += dt;
    if (this.showControls) { if (input.pressed('confirm') || input.pressed('jump') || input.pressed('pause') || input.pressed('attack')) this.showControls = false; return null; }
    if (input.pressed('pause')) return 'resume';
    if (input.pressed('down')) { this.sel = (this.sel + 1) % this.items.length; this.game.audio.sfx('step'); }
    if (input.pressed('up')) { this.sel = (this.sel + this.items.length - 1) % this.items.length; this.game.audio.sfx('step'); }
    if (input.pressed('confirm') || input.pressed('jump') || input.pressed('attack')) {
      const id = this.items[this.sel].id;
      if (id === 'controls') { this.showControls = true; return null; }
      return id;
    }
    return null;
  }
  draw(r) {
    drawText(r, 'PAUSED', 240, 70, { scale: 2, align: 'center', color: C('#8fd6c8') });
    if (this.showControls) { drawControls(r, 110); return; }
    drawMenu(r, this.items, this.sel, 240, 120, this.t);
    const st = this.game.state, ab = Object.entries(st.abilities).filter(([, v]) => v).map(([k]) => k.toUpperCase());
    drawText(r, 'EMBERS ' + st.embers + '    SHARDS ' + st.heartShards + '/4', 240, 200, { align: 'center', color: C('#e8c070') });
    if (ab.length) drawText(r, ab.join('  '), 240, 212, { align: 'center', color: C('#7fa89c') });
  }
}
