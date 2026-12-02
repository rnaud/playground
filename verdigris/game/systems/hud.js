// game/systems/hud.js — in-engine pixel HUD (drawn through renderer.uiSprite/uiRect at 480x270):
// health flames (top-left, flicker), heart-shard pips, ember counter, minimap (top-right),
// boss bar (bottom), ability banner, room-name banner, interact prompt, lore text box.

import { PixelCanvas, cached, hex } from '../../engine/pixel.js';
import { drawText, textWidth, wrap } from './font.js';
import { drawMinimap } from './map.js';

const C = (h, a = 1) => { const c = hex(h); return [c[0] / 255, c[1] / 255, c[2] / 255, a]; };
export const COL = {
  ember: C('#e8c070'), text: C('#d8efe6'), dim: C('#7fa89c'), brass: C('#b8803a'), brassHi: C('#e0b060'),
  panel: C('#0a1414'), panelA: C('#0a1414'), black: C('#000000'), boss: C('#c84a2a'), bossHi: C('#ff8a4a'), cyan: C('#7ff2ff'),
};

const FLAME = [
  ['...1...', '...1...', '..121..', '..121..', '.12321.', '.12321.', '1233321', '1233321', '.12221.'],
  ['..1....', '..11...', '..121..', '.1221..', '.12321.', '.123321', '1233321', '1233321', '.12221.'],
  ['....1..', '...11..', '..121..', '..1221.', '.12321.', '123321.', '1233321', '1233321', '.12221.'],
];
function genIcons() {
  // frames 0-2 lit flame, 3 empty flame, 4 ember coin, 5 shard pip lit, 6 pip empty — each 9x11 cell
  const pc = new PixelCanvas(9 * 7, 11), pal = { 1: hex('#c04020'), 2: hex('#ffb050'), 3: hex('#fff0c0') }, out = hex('#140604');
  const put = (f, rows, map) => rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) if (map[r[x]]) pc.set(f * 9 + 1 + x, 1 + y, map[r[x]]); });
  FLAME.forEach((rows, f) => put(f, rows, pal));
  // empty: outline of frame 0 only
  const e = hex('#5a6270'), fr = FLAME[0];
  fr.forEach((r, y) => { for (let x = 0; x < 7; x++) if (r[x] !== '.') { const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => (fr[y + dy]?.[x + dx] ?? '.') === '.'); if (edge) pc.set(3 * 9 + 1 + x, 1 + y, e); } });
  put(4, ['..111..', '.12221.', '1223321', '1233321', '1223221', '.12221.', '..111..'], pal);
  put(5, ['.1.', '121', '.1.'], pal);
  put(6, ['.1.', '1.1', '.1.'], { 1: hex('#5a6270') });
  // outlines for lit frames + coin
  for (const f of [0, 1, 2, 4, 5]) {
    const pts = [];
    for (let y = 0; y < 11; y++) for (let x = 0; x < 9; x++) if (!pc.alpha(f * 9 + x, y) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const xx = x + dx; return xx >= 0 && xx < 9 && pc.alpha(f * 9 + xx, y + dy); })) pts.push([f * 9 + x, y]);
    for (const [x, y] of pts) pc.set(x, y, out);
  }
  return pc;
}
const icons = () => cached('ui:icons', genIcons);
const icon = (r, i, x, y, o = {}) => r.uiSprite(icons(), x, y, { sx: i * 9, sy: 0, sw: 9, sh: 11, w: 9, h: 11, ...o });

export class HUD {
  constructor(game) { this.game = game; this.t = 0; this.roomBanner = null; this.abilityBanner = null; this.textBox = null; this.hpShown = 0; this.emberShown = 0; this.hurtBlink = 0; this.toast = null; }
  showRoomName(name, sub) { this.roomBanner = { name, sub, t: 0, dur: 3.0 }; }
  showAbility(name, hint) { this.abilityBanner = { name, hint, t: 0, dur: 3.2 }; }
  showToast(text) { this.toast = { text, t: 0, dur: 2.2 }; }
  update(dt) {
    this.t += dt;
    const m = this.game.mode;
    if (m === 'play' || m === 'cinematic' || m === 'textbox') for (const k of ['roomBanner', 'abilityBanner', 'toast']) { const b = this[k]; if (b) { b.t += dt; if (b.t > b.dur) this[k] = null; } }
    const st = this.game.state;
    if (st.hp < this.hpShown) this.hurtBlink = 0.5;
    this.hpShown = st.hp; this.hurtBlink = Math.max(0, this.hurtBlink - dt);
    // ember counter rolls toward the real value
    const d = st.embers - this.emberShown;
    this.emberShown += Math.sign(d) * Math.max(1, Math.ceil(Math.abs(d) * dt * 8)); if (Math.sign(st.embers - this.emberShown) !== Math.sign(d)) this.emberShown = st.embers;
  }
  draw(r) {
    const g = this.game, st = g.state;
    // health flames
    for (let i = 0, n = Math.min(st.maxHp | 0, 12); i < n; i++) {
      const lit = i < st.hp, f = lit ? Math.floor((this.t * 6 + i * 1.7) % 3) : 3;
      const blink = !lit && i === st.hp && this.hurtBlink > 0 && Math.floor(this.hurtBlink * 15) % 2 === 0;
      icon(r, blink ? 0 : f, 6 + i * 10, 5);
    }
    // heart shard pips (4 = +1 flame)
    if (st.heartShards > 0) for (let k = 0; k < 4; k++) r.uiSprite(icons(), 8 + st.maxHp * 10 + (k % 2) * 4, 6 + Math.floor(k / 2) * 4, { sx: (k < st.heartShards ? 5 : 6) * 9 + 1, sy: 1, sw: 3, sh: 3, w: 3, h: 3 });
    // embers
    icon(r, 4, 6, 17);
    drawText(r, String(Math.max(0, Math.round(this.emberShown))), 18, 19, { color: COL.ember });
    // minimap
    if (g.world && !g.noMinimap) drawMinimap(r, g, 480 - 66, 5);
    // boss bar
    const b = g.boss;
    if (b && !b.dead) {
      const max = b.maxHp || b.hp0 || 1, f = Math.max(0, Math.min(1, b.hp / max)), W = 220, x = 240 - W / 2, y = 252;
      drawText(r, (b.title || b.name || 'BOSS').toUpperCase(), 240, y - 10, { color: COL.text, align: 'center' });
      r.uiRect(x - 2, y - 2, W + 4, 8, COL.brass); r.uiRect(x - 1, y - 1, W + 2, 6, COL.black);
      r.uiRect(x, y, Math.round(W * f), 4, COL.boss); r.uiRect(x, y, Math.round(W * f), 1, COL.bossHi);
    }
    // interact prompt (world -> screen)
    if (g.prompt && g.mode === 'play') {
      const v = g.camera.view, sx = Math.round(g.prompt.x - v.x), sy = Math.round(g.prompt.y - v.y) + Math.round(Math.sin(this.t * 4));
      const label = 'UP ' + g.prompt.text, w = textWidth(label);
      r.uiRect(sx - w / 2 - 3, sy - 2, w + 6, 11, COL.panelA); r.uiRect(sx - w / 2 - 3, sy + 9, w + 6, 1, COL.brass);
      drawText(r, label, sx, sy, { color: COL.text, align: 'center', shadow: null });
    }
    // room name banner (dithered fade in/out)
    const banners = g.mode === 'play' || g.mode === 'cinematic' || g.mode === 'textbox';
    const rb = banners ? this.roomBanner : null;
    if (rb && !this.abilityBanner) {
      const a = Math.min(1, rb.t / 0.5, (rb.dur - rb.t) / 0.7);
      const w = textWidth(rb.name.toUpperCase(), 2);
      drawText(r, rb.name.toUpperCase(), 240, 62, { scale: 2, align: 'center', color: [...COL.text.slice(0, 3), a], shadow: [0, 0, 0, a] });
      r.uiRect(240 - w / 2, 80, w, 1, [...COL.brass.slice(0, 3), a]);
      if (rb.sub) drawText(r, rb.sub.toUpperCase(), 240, 85, { align: 'center', color: [...COL.dim.slice(0, 3), a], shadow: [0, 0, 0, a] });
    }
    const tb = banners ? this.toast : null;
    if (tb) { const a = Math.min(1, tb.t / 0.2, (tb.dur - tb.t) / 0.5); drawText(r, tb.text, 240, 200, { align: 'center', color: [...COL.ember.slice(0, 3), a], shadow: [0, 0, 0, a] }); }
    // ability banner
    const ab = banners ? this.abilityBanner : null;
    if (ab) {
      const a = Math.min(1, ab.t / 0.3, (ab.dur - ab.t) / 0.6);
      r.uiRect(0, 104, 480, 46, [0.02, 0.04, 0.04, a]);
      r.uiRect(0, 104, 480, 1, [...COL.brass.slice(0, 3), a]); r.uiRect(0, 149, 480, 1, [...COL.brass.slice(0, 3), a]);
      drawText(r, 'ABILITY GAINED', 240, 110, { align: 'center', color: [...COL.dim.slice(0, 3), a], shadow: null });
      drawText(r, ab.name, 240, 121, { scale: 2, align: 'center', color: [...COL.ember.slice(0, 3), a] });
      drawText(r, ab.hint, 240, 139, { align: 'center', color: [...COL.text.slice(0, 3), a], shadow: null });
    }
  }
  // Lore / dialogue text box (modal; main handles input).
  drawTextBox(r, box) {
    const lines = wrap(box.text, 380), h = 18 + lines.length * 10 + (box.title ? 12 : 0), x = 40, y = 270 - h - 16, w = 400;
    r.uiRect(x - 1, y - 1, w + 2, h + 2, COL.brass); r.uiRect(x, y, w, h, [0.03, 0.06, 0.06, 1]);
    let ty = y + 8;
    if (box.title) { drawText(r, box.title.toUpperCase(), x + 10, ty, { color: COL.ember }); ty += 12; }
    const shown = Math.floor(box.t * 90);
    let n = 0;
    for (const L of lines) { const s = L.slice(0, Math.max(0, shown - n)); n += L.length; drawText(r, s, x + 10, ty, { color: COL.text }); ty += 10; }
    if (shown >= n && Math.floor(this.t * 2) % 2 === 0) drawText(r, '>', x + w - 12, y + h - 10, { color: COL.ember, shadow: null });
    return shown >= n;
  }
}
