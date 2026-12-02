// game/systems/world.js — WORLD.md glue: tile-marker extraction, the global door graph (rooms placed on the
// cell grid by room.map {x,y}), boss/lever/shrine tables from docs/WORLD.md.
// Room data always wins; markers in the tile strings are only used for categories the room file leaves out.

import { DEFAULT_LEGEND, T } from '../../engine/physics.js';

export const CELL_W = 480, CELL_H = 272, TS = 16;
export const ENEMY_CHAR = { e: 'husk', m: 'lampmoth', c: 'sentry', w: 'wraith', b: 'brute', d: 'drowned' };
export const FLOATING = new Set(['m', 'w', 'H']);
// Letters that are markers in WORLD rooms: never collide (overrides any legend entry).
export const MARKER_CHARS = 'DHSABPemcwbdLl*?!GF';
export const ROOM_ABILITY = { A6_warden_arena: 'dash', C4_belfry_shrine: 'hook', D3_foundry_shaft: 'cling', D6_foundry_matron: 'flare', B5_choir_engine: 'updraft' };
export const BOSS_ROOM = {
  A6_warden_arena: { kind: 'warden', tx: 40, title: 'The Causeway Warden', hp: 40 },
  B5_choir_engine: { kind: 'choir', tx: 4, title: 'The Choir Engine', hp: 55 },
  D6_foundry_matron: { kind: 'matron', tx: 30, title: 'The Foundry Matron', hp: 60 },
  F4_keeper_arena: { kind: 'keeper', tx: 30, title: 'The Keeper', hp: 90 },
};
export const BOSS_KINDS = new Set(['warden', 'choir', 'matron', 'keeper']);
// G gates (WORLD §1.3): which flag opens them
export const GATE_FLAG = { A6_warden_arena: 'lever:D7_sluice_stairs', B1_reliquary_gate: 'lever:B1_reliquary_gate', D6_foundry_matron: 'boss:matron' };
export const FAST_TRAVEL_ROOM = 'C3_lantern_market';

export function roomSize(def) { return { tw: Math.max(...def.tiles.map((s) => s.length)), th: def.tiles.length }; }
const ch = (def, x, y) => (def.tiles[y] && def.tiles[y][x]) || '.';

// Legend used for a room: room legend fully replaces the default; marker letters are forced EMPTY
// (gates/veils get their own colliders from systems).
export function sanitizeLegend(def) {
  if (!def.legend) return null;
  const L = def.legendMerge ? { ...DEFAULT_LEGEND, ...def.legend } : { ...def.legend };
  const used = new Set(def.tiles.join(''));
  for (const c of MARKER_CHARS) if (used.has(c) || c in L) L[c] = T.EMPTY;
  return L;
}
function solidChar(def, c, legend) {
  if (c === 'G' || c === 'F') return true;
  if (MARKER_CHARS.includes(c)) return false;
  const L = legend || (def.legend ? (def.legendMerge ? { ...DEFAULT_LEGEND, ...def.legend } : def.legend) : DEFAULT_LEGEND);
  return L[c] === T.SOLID || L[c] === T.WATER; // water edges are never doors
}

// ---------------------------------------------------------------- markers
export function scanMarkers(def) {
  const { tw, th } = roomSize(def), out = { hooks: [], wayflame: null, shrines: [], hearts: [], lore: [], levers: [], enemies: [], boss: null, spawn: null, gates: [], veils: [] };
  const seen = new Set();
  const floorY = (ty) => (ty + 1) * TS;
  for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
    const c = ch(def, x, y), cx = x * TS + 8;
    if (c === 'H') out.hooks.push({ x: cx, y: y * TS + 8 });
    else if (c === 'S') out.wayflame = { x: cx, y: floorY(y) };
    else if (c === 'A') out.shrines.push({ x: cx, y: floorY(y) });
    else if (c === '*') out.hearts.push({ x: cx, y: y * TS + 8, tx: x, ty: y });
    else if (c === '?') out.lore.push({ x: cx, y: floorY(y), tx: x, ty: y });
    else if (c === '!') out.levers.push({ x: cx, y: floorY(y) });
    else if (c === 'B') out.boss = { x: cx, y: floorY(y), tx: x, ty: y };
    else if (c === 'P') out.spawn = [cx, floorY(y)];
    else if (ENEMY_CHAR[c]) {
      const e = { kind: ENEMY_CHAR[c], x: cx, y: FLOATING.has(c) ? y * TS + 8 : floorY(y), opts: {} };
      if (c === 'c') { e.y = y * TS + 8; e.opts.wall = ch(def, x - 1, y) === '#' ? 'L' : ch(def, x + 1, y) === '#' ? 'R' : ch(def, x, y - 1) === '#' ? 'U' : 'D'; }
      out.enemies.push(e);
    } else if ((c === 'G' || c === 'F') && !seen.has(y * tw + x)) {
      // flood the connected run into one rect
      const stack = [[x, y]]; let x0 = x, x1 = x, y0 = y, y1 = y; seen.add(y * tw + x);
      while (stack.length) {
        const [px, py] = stack.pop();
        x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = px + dx, ny = py + dy;
          if (nx < 0 || ny < 0 || nx >= tw || ny >= th || seen.has(ny * tw + nx) || ch(def, nx, ny) !== c) continue;
          seen.add(ny * tw + nx); stack.push([nx, ny]);
        }
      }
      (c === 'G' ? out.gates : out.veils).push({ x: x0 * TS, y: y0 * TS, w: (x1 - x0 + 1) * TS, h: (y1 - y0 + 1) * TS });
    }
  }
  return out;
}

// Find the wayflame feet position of a room (data or 'S' marker).
export function wayflameOf(def) {
  if (!def) return null;
  if (def.wayflame) return def.wayflame;
  for (let y = 0; y < def.tiles.length; y++) { const x = def.tiles[y].indexOf('S'); if (x >= 0) return { x: x * TS + 8, y: (y + 1) * TS }; }
  return null;
}

// ---------------------------------------------------------------- global door graph
// For every room with map:{x,y}: edge tiles that are open (not solid) and face an open tile of the neighbouring
// room in global tile space form a door run {side, a, b (tile range along the edge), to}.
export function buildDoorGraph(rooms) {
  const placed = Object.values(rooms).filter((r) => r.map && r.tiles);
  const info = new Map();
  for (const r of placed) { const { tw, th } = roomSize(r); info.set(r.id, { r, tw, th, gx: r.map.x * 30, gy: r.map.y * 17 }); }
  const owner = (gx, gy) => { for (const I of info.values()) if (gx >= I.gx && gy >= I.gy && gx < I.gx + I.tw && gy < I.gy + I.th) return I; return null; };
  const open = (I, x, y) => !solidChar(I.r, ch(I.r, x, y));
  const graph = {};
  for (const I of info.values()) {
    const runs = [];
    const edge = (side, n, f) => {
      let cur = null;
      for (let k = 0; k <= n; k++) {
        let hit = null;
        if (k < n) {
          const [x, y, dx, dy] = f(k);
          if (open(I, x, y)) { const N = owner(I.gx + x + dx, I.gy + y + dy); if (N && N !== I && open(N, I.gx + x + dx - N.gx, I.gy + y + dy - N.gy)) hit = N.r.id; }
        }
        if (cur && (hit !== cur.to)) { runs.push(cur); cur = null; }
        if (hit && !cur) cur = { side, a: k, b: k, to: hit };
        else if (hit) cur.b = k;
      }
    };
    edge('L', I.th, (k) => [0, k, -1, 0]); edge('R', I.th, (k) => [I.tw - 1, k, 1, 0]);
    edge('U', I.tw, (k) => [k, 0, 0, -1]); edge('D', I.tw, (k) => [k, I.th - 1, 0, 1]);
    graph[I.r.id] = runs;
  }
  return graph;
}
