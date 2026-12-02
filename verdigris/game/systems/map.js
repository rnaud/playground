// game/systems/map.js — world map data (rooms placed on the cell grid via room.map {x,y}),
// full map screen (M / Select) and the HUD minimap. Cells: one room cell = 480x272 px (30x17 tiles).

import { hex } from '../../engine/pixel.js';
import { drawText } from './font.js';

const C = (h, a = 1) => { const c = hex(h); return [c[0] / 255, c[1] / 255, c[2] / 255, a]; };
export const DISTRICT_COL = {
  A: ['#2f8a78', '#8fd6c8'], B: ['#2f7a66', '#7ff2ff'], C: ['#9a7a3a', '#e8c070'],
  D: ['#9a4a2a', '#f08060'], E: ['#2a5a7a', '#7fc8e8'], F: ['#8a7a6a', '#fff0c0'],
};
export const DISTRICT_NAME = { A: 'THE CAUSEWAY', B: 'RELIQUARY GATE', C: 'LANTERN DISTRICT', D: 'RUSTFALL REFINERY', E: 'THE DROWNED WORKS', F: 'THE SPIRE' };

// Build map metadata for every room that has a `map` cell position.
export function buildWorldMap(rooms) {
  const cells = {};
  for (const id in rooms) {
    const r = rooms[id]; if (!r.map || r.debug) continue;
    const tw = Math.max(...r.tiles.map((s) => s.length)), th = r.tiles.length;
    const w = Math.max(1, Math.round(tw * 16 / 480)), h = Math.max(1, Math.round(th * 16 / 272));
    const doors = (r.doors || []).map((d) => {
      // fractional position of the door along its edge
      const f = (d.side === 'L' || d.side === 'R') ? (d.at + 0.5) / th : (d.at + 0.5) / tw;
      return { side: d.side, f, to: d.to };
    });
    cells[id] = { id, x: r.map.x, y: r.map.y, w, h, district: r.district || 'A', doors, name: r.name || id, tw, th };
  }
  return cells;
}

// Draw one room rect at pixel cell size (cw x ch) with origin (ox, oy) in map cells.
function drawRoom(r, c, ox, oy, cw, ch, sx, sy, o) {
  const x = sx + (c.x - ox) * cw, y = sy + (c.y - oy) * ch, w = c.w * cw, h = c.h * ch;
  const pal = DISTRICT_COL[c.district] || DISTRICT_COL.A;
  const fill = o.current ? C(o.blink ? '#c3fddc' : pal[1], 1) : C(pal[0], 1);
  if (o.clip && (x + w < o.clip[0] || y + h < o.clip[1] || x > o.clip[0] + o.clip[2] || y > o.clip[1] + o.clip[3])) return;
  const cl = (X, Y, W, H, col) => {
    if (o.clip) { const [cx, cy, cW, cH] = o.clip; const x0 = Math.max(X, cx), y0 = Math.max(Y, cy), x1 = Math.min(X + W, cx + cW), y1 = Math.min(Y + H, cy + cH); if (x1 <= x0 || y1 <= y0) return; r.uiRect(x0, y0, x1 - x0, y1 - y0, col, { z: o.z }); }
    else r.uiRect(X, Y, W, H, col, { z: o.z });
  };
  cl(x + 1, y + 1, w - 1, h - 1, fill);
  if (o.detail) {
    cl(x + 1, y + 1, w - 1, 1, C(pal[1], 0.9));
    for (const d of c.doors) {
      const tick = C('#e8f8f0');
      if (d.side === 'L') cl(x, y + Math.round(d.f * h) - 1, 2, 2, tick);
      if (d.side === 'R') cl(x + w - 1, y + Math.round(d.f * h) - 1, 2, 2, tick);
      if (d.side === 'U') cl(x + Math.round(d.f * w) - 1, y, 2, 2, tick);
      if (d.side === 'D') cl(x + Math.round(d.f * w) - 1, y + h - 1, 2, 2, tick);
      if (o.unexplored && !o.visited.has(d.to)) { // stub for unexplored exits
        const s = C('#e8c070');
        if (d.side === 'L') cl(x - 3, y + Math.round(d.f * h) - 1, 3, 1, s);
        if (d.side === 'R') cl(x + w + 1, y + Math.round(d.f * h) - 1, 3, 1, s);
        if (d.side === 'U') cl(x + Math.round(d.f * w) - 1, y - 3, 1, 3, s);
        if (d.side === 'D') cl(x + Math.round(d.f * w) - 1, y + h + 1, 1, 3, s);
      }
    }
    if (o.lit) { const fx = x + Math.floor(w / 2) - 1, fy = y + Math.floor(h / 2) - 2; cl(fx + 1, fy, 1, 1, C('#fff0c0')); cl(fx, fy + 1, 3, 2, C('#ffb050')); }
  }
  return { x, y, w, h };
}

function playerCellPos(g, c) {
  const p = g.player; if (!p || !c) return null;
  const cc = p.center;
  return { fx: Math.max(0, Math.min(0.999, cc.x / (c.tw * 16))) * c.w, fy: Math.max(0, Math.min(0.999, cc.y / (c.th * 16))) * c.h };
}

export function drawMinimap(r, g, x, y) {
  const W = 60, H = 26, cw = 8, ch = 5, cells = g.world.cells, cur = cells[g.roomId];
  r.uiRect(x, y, W, H, C('#b8803a')); r.uiRect(x + 1, y + 1, W - 2, H - 2, C('#0a1414'));
  if (!cur) return;
  const pp = playerCellPos(g, cur);
  const ox = cur.x + pp.fx - (W / cw) / 2, oy = cur.y + pp.fy - (H / ch) / 2;
  const clip = [x + 1, y + 1, W - 2, H - 2];
  for (const id of g.state.visited) { const c = cells[id]; if (c) drawRoom(r, c, ox, oy, cw, ch, x, y, { current: id === g.roomId, clip, z: 1 }); }
  if (Math.floor(g.hud.t * 4) % 2 === 0) r.uiRect(Math.round(x + (cur.x + pp.fx - ox) * cw) - 1, Math.round(y + (cur.y + pp.fy - oy) * ch) - 1, 2, 2, C('#ffb050'), { z: 2 });
}

export class MapScreen {
  constructor(game) { this.game = game; this.panX = 0; this.panY = 0; this.t = 0; this.travel = null; }
  // travel: list of {room, name} destinations (lit Wayflames) or null when fast travel is unavailable here
  open(travel = null) {
    this.panX = 0; this.panY = 0; this.t = 0; this.travel = travel && travel.length > 1 ? travel : null;
    this.sel = this.travel ? Math.max(0, this.travel.findIndex((d) => d.room === this.game.roomId)) : 0;
  }
  // returns the chosen destination room id on confirm (travel mode), else null
  update(dt, input) {
    this.t += dt;
    if (this.travel) {
      const n = this.travel.length;
      if (input.pressed('right') || input.pressed('down')) this.sel = (this.sel + 1) % n;
      if (input.pressed('left') || input.pressed('up')) this.sel = (this.sel + n - 1) % n;
      if (input.pressed('jump') || input.pressed('confirm')) { const d = this.travel[this.sel]; return d.room === this.game.roomId ? 'close' : d.room; }
      return null;
    }
    const s = 6 * dt; // cells / s
    this.panX += input.axisX() * s; this.panY += input.axisY() * s;
  }
  draw(r) {
    const g = this.game, cells = g.world.cells, cur = cells[g.roomId];
    r.uiRect(0, 0, 480, 270, C('#050a0a', 0.9));
    r.uiRect(16, 16, 448, 238, C('#b8803a')); r.uiRect(17, 17, 446, 236, C('#0a1414'));
    drawText(r, 'MAP', 28, 24, { color: C('#e8c070') });
    if (cur) drawText(r, (DISTRICT_NAME[cur.district] || '') + '  -  ' + cur.name.toUpperCase(), 452, 24, { color: C('#7fa89c'), align: 'right' });
    const cw = 16, ch = 9, clip = [18, 36, 444, 200];
    const pp = cur ? playerCellPos(g, cur) : { fx: 0, fy: 0 };
    const tsel = this.travel && cells[this.travel[this.sel].room];
    const fcx = tsel ? tsel.x + tsel.w / 2 : (cur ? cur.x + pp.fx : 0), fcy = tsel ? tsel.y + tsel.h / 2 : (cur ? cur.y + pp.fy : 0);
    const ox = fcx + this.panX - (clip[2] / cw) / 2, oy = fcy + this.panY - (clip[3] / ch) / 2;
    let n = 0;
    for (const id of g.state.visited) {
      const c = cells[id]; if (!c) continue; n++;
      drawRoom(r, c, ox, oy, cw, ch, clip[0], clip[1], { current: id === g.roomId, blink: Math.floor(this.t * 2) % 2 === 0, detail: true, unexplored: true, visited: g.state.visited, lit: g.state.lit.has(id), clip, z: 1 });
    }
    if (cur && Math.floor(this.t * 2) % 2 === 0) {
      const px = Math.round(clip[0] + (cur.x + pp.fx - ox) * cw), py = Math.round(clip[1] + (cur.y + pp.fy - oy) * ch);
      r.uiRect(px - 1, py - 1, 3, 3, C('#ffb050'), { z: 3 });
    }
    if (!n) drawText(r, 'NO ROOMS CHARTED', 240, 130, { align: 'center', color: C('#7fa89c') });
    if (this.travel) {
      for (const d of this.travel) {
        const c = cells[d.room]; if (!c) continue;
        const on = d === this.travel[this.sel];
        const px = Math.round(clip[0] + (c.x + c.w / 2 - ox) * cw), py = Math.round(clip[1] + (c.y + c.h / 2 - oy) * ch);
        if (px < clip[0] || py < clip[1] || px > clip[0] + clip[2] || py > clip[1] + clip[3]) continue;
        if (on) { const k = Math.floor(this.t * 4) % 2; r.uiRect(px - 4 - k, py - 4 - k, 9 + 2 * k, 9 + 2 * k, C('#ffd27a'), { z: 4 }); r.uiRect(px - 3 - k, py - 3 - k, 7 + 2 * k, 7 + 2 * k, C('#0a1414'), { z: 4.1 }); }
        r.uiRect(px - 1, py - 2, 3, 4, C(on ? '#fff0b0' : '#ff9a40'), { z: 4.2 });
      }
      const d = this.travel[this.sel];
      drawText(r, 'TRAVEL TO: ' + d.name.toUpperCase(), 240, 212, { align: 'center', color: C('#ffd27a') });
      drawText(r, 'ARROWS CHOOSE    JUMP TRAVEL    M CLOSE', 240, 242, { align: 'center', color: C('#7fa89c'), shadow: null });
    } else drawText(r, 'ARROWS PAN    M / ESC CLOSE', 240, 242, { align: 'center', color: C('#7fa89c'), shadow: null });
    // legend
    let lx = 28;
    for (const k of Object.keys(DISTRICT_COL)) {
      if (![...g.state.visited].some((id) => cells[id]?.district === k)) continue;
      r.uiRect(lx, 228, 6, 4, C(DISTRICT_COL[k][0])); drawText(r, DISTRICT_NAME[k], lx + 9, 226, { color: C('#7fa89c'), shadow: null });
      lx += 12 + DISTRICT_NAME[k].length * 6;
    }
  }
}
