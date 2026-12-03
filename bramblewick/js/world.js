// World building. The fen (overworld) is generated from a seed: ponds from smooth noise, a stone path carved
// by A* from the start clearing to the shrine and the Rootwarren cave, forest by density noise, flora by
// rules (reeds at water, bushes along the path). The Rootwarren (dungeon) has a fixed progression graph
// (keys, locks, boss) with procedurally furnished rooms. Coordinates: tiles are 16 px; props in pixels.
import { rng, hash } from './pix.js?v=7';
import { T, SOLID } from './tiles.js?v=7';

export const TILE = 16, VIEW_W = 256, VIEW_H = 144, ROOM_W = 16, ROOM_H = 9;

class Area {
  constructor(kind, w, h, fill) {
    this.kind = kind; this.w = w; this.h = h;
    this.t = new Uint8Array(w * h).fill(fill);
    this.props = []; this.spawns = []; this.solidProp = new Uint8Array(w * h);
  }
  get(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? (this.kind === 'over' ? T.WATER : T.WALLTOP) : this.t[y * this.w + x]; }
  set(x, y, v) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.t[y * this.w + x] = v; }
  solid(x, y) { return SOLID.has(this.get(x, y)) || (x >= 0 && y >= 0 && x < this.w && y < this.h && this.solidProp[y * this.w + x] > 0); }
  mask(x, y, same = t => t === this.get(x, y)) {
    return (same(this.get(x, y - 1)) ? 1 : 0) | (same(this.get(x + 1, y)) ? 2 : 0) | (same(this.get(x, y + 1)) ? 4 : 0) | (same(this.get(x - 1, y)) ? 8 : 0);
  }
  // props: { type, x, y (pixel position of the BASE centre), solid: [[tx,ty],...], ... }
  add(p) {
    this.props.push(p);
    for (const [tx, ty] of p.solid || []) this.solidProp[ty * this.w + tx]++;
    return p;
  }
  remove(p) {
    const i = this.props.indexOf(p); if (i >= 0) this.props.splice(i, 1);
    for (const [tx, ty] of p.solid || []) this.solidProp[ty * this.w + tx]--;
  }
  free(tx, ty) { return !this.solid(tx, ty) && !this.props.some(p => p.tx === tx && p.ty === ty); }
}

// smooth value noise
function noise(seed) {
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const s = t => t * t * (3 - 2 * t), a = hash(xi, yi, seed), b = hash(xi + 1, yi, seed), c = hash(xi, yi + 1, seed), d = hash(xi + 1, yi + 1, seed);
    return a + (b - a) * s(fx) + (c - a) * s(fy) + (a - b - c + d) * s(fx) * s(fy);
  };
}

export function buildOverworld(seed = 7) {
  // 4x6 screens of 16x8 tiles (Zelda flip-screens; the HUD sits above each screen)
  const W = 64, H = 48, A = new Area('over', W, H, T.GRASS), R = rng(seed);
  A.name = 'THE FEN';
  const water = noise(seed + 1), forest = noise(seed + 2);
  // landmarks sit in the middle of their own screens (screen columns are 16 tiles, rows 8)
  const start = { x: 24, y: 36 }, shrine = { x: 24, y: 28 }, cave = { x: 54 + R.int(0, 2), y: 8 }, secret = { x: 7, y: 19 };
  const near = (p, x, y, r) => Math.hypot(p.x - x, p.y - y) < r;
  const elev = new Set();   // plateau tiles (raised ground)

  // the northern ridge: a plateau across the top of the map whose cliff face holds the Rootwarren's mouth.
  // Its edge steps by whole tiles every few columns (regular, readable jaggies), flat around the cave.
  const ridge = [];
  for (let x = 0, cur = 5; x < W; x++) {
    if (x % 5 === 0) cur = 1 + Math.floor(hash(x, 1, seed) * 3);
    ridge[x] = Math.abs(x - cave.x) <= 3 ? 1 : cur;   // the cave sits high in screen row 0 with room below
    for (let y = 0; y <= ridge[x]; y++) elev.add(y * W + x);
  }
  cave.y = ridge[cave.x] + 2;
  // mesas: small raised plateaus in the meadow with stairs; one holds a chest
  const mesas = [];
  for (let tries = 0; mesas.length < 3 && tries < 200; tries++) {
    const w = R.int(5, 7), h = R.int(2, 3), x0 = R.int(4, W - w - 5), y0 = R.int(13, H - h - 8);
    const cx = x0 + w / 2, cy = y0 + h / 2;
    if ([start, shrine, secret].some(p => near(p, cx, cy, 10)) || mesas.some(m => Math.abs(m.x0 - x0) < 12 && Math.abs(m.y0 - y0) < 9)) continue;
    mesas.push({ x0, y0, w, h });
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (!((x === x0 || x === x0 + w - 1) && y === y0)) elev.add(y * W + x);
  }
  const isElev = (x, y) => elev.has(y * W + x);
  const stairsAt = new Set(mesas.map(m => m.y0 * 0 + (m.x0 + (m.w >> 1))).map((x, i) => `${x},${mesas[i].y0 + mesas[i].h}`));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!isElev(x, y)) continue;
    A.set(x, y, T.HIGH);
    if (!isElev(x, y + 1)) for (const dy of [1, 2]) if (!isElev(x, y + dy)) A.set(x, y + dy, stairsAt.has(`${x},${y + 1}`) ? T.STAIRS : T.CLIFF);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!isElev(x, y)) continue;
    const drop = (dx, dy) => { const t = A.get(x + dx, y + dy); return x + dx >= 0 && x + dx < W && y + dy >= 0 && !isElev(x + dx, y + dy) && t !== T.CLIFF && t !== T.STAIRS; };
    if (drop(-1, 0) || drop(1, 0) || drop(0, -1)) A.set(x, y, T.RIM);
  }
  A.set(cave.x, cave.y, T.DIRT);
  const blockedElev = t => t === T.CLIFF || t === T.RIM || t === T.HIGH || t === T.STAIRS;

  // ponds: noise threshold, kept away from key places
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const n = water(x / 7, y / 6) * 0.8 + water(x / 3, y / 3) * 0.2;
    if (n > 0.66 && A.get(x, y) === T.GRASS && A.get(x, y - 1) !== T.CLIFF && A.get(x, y - 1) !== T.STAIRS && A.get(x, y - 2) !== T.STAIRS && !near(start, x, y, 8) && !near(shrine, x, y, 6) && !near(cave, x, y, 6) && !near(secret, x, y, 5)) A.set(x, y, T.WATER);
  }
  // clean single-tile water specks and peninsulas (they read as noise)
  for (let pass = 0; pass < 2; pass++) for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const n = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => A.get(x + dx, y + dy) === T.WATER).length;
    if (A.get(x, y) === T.WATER && n <= 1) A.set(x, y, T.GRASS);
    if (A.get(x, y) === T.GRASS && n >= 3 && A.get(x, y - 1) !== T.CLIFF) A.set(x, y, T.WATER);
  }

  // stone path by A* (water is crossable but expensive: it becomes a bridge)
  const carve = (a, b) => {
    const cost = (x, y) => (A.get(x, y) === T.WATER ? 9 : 1) + forest(x / 5, y / 5) * 2 + (x < 3 || y < 3 || x > W - 4 || y > H - 4 ? 50 : 0);
    const key = (x, y) => y * W + x, open = [[0, a.x, a.y]], g = new Map([[key(a.x, a.y), 0]]), from = new Map();
    while (open.length) {
      open.sort((p, q) => p[0] - q[0]);
      const [, x, y] = open.shift();
      if (x === b.x && y === b.y) break;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy; if (nx < 1 || ny < 1 || nx >= W - 1 || ny >= H - 1) continue;
        if (blockedElev(A.get(nx, ny)) || blockedElev(A.get(nx + 1, ny))) continue;
        const ng = g.get(key(x, y)) + cost(nx, ny);
        if (ng < (g.get(key(nx, ny)) ?? Infinity)) { g.set(key(nx, ny), ng); from.set(key(nx, ny), key(x, y)); open.push([ng + Math.abs(b.x - nx) + Math.abs(b.y - ny), nx, ny]); }
      }
    }
    let k = key(b.x, b.y);
    while (k !== undefined) {
      const x = k % W, y = (k / W) | 0;
      for (const [dx, dy] of [[0, 0], [1, 0]]) { const t = A.get(x + dx, y + dy); if (blockedElev(t) || t === T.DIRT) continue; A.set(x + dx, y + dy, t === T.WATER || t === T.BRIDGE ? T.BRIDGE : T.PATH); }
      k = from.get(k);
    }
  };
  carve(start, shrine); carve(shrine, { x: cave.x, y: cave.y + 1 }); carve({ x: shrine.x - 4, y: shrine.y + 3 }, { x: secret.x + 2, y: secret.y + 4 });
  // bridges need water on both sides; a lone bridge tile on land becomes path
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (A.get(x, y) === T.BRIDGE && ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => A.get(x + dx, y + dy) === T.WATER)) A.set(x, y, T.PATH);
  // clearings
  for (const [p, r] of [[start, 4], [shrine, 3], [cave, 3]]) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r && A.get(p.x + x, p.y + y) === T.WATER) A.set(p.x + x, p.y + y, T.GRASS);

  // ground zones: plain walking ground (0), lawn (1) in noise-shaped areas, flower beds (2) placed by design
  const meadow = noise(seed + 5);
  A.zone = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) A.zone[y * W + x] = meadow(x / 5, y / 4) > 0.55 ? 1 : 0;
  const bed = (x, y) => { if (A.get(x, y) === T.GRASS) A.zone[y * W + x] = 2; };
  for (let dx = -3; dx <= 3; dx++) if (Math.abs(dx) >= 2) { bed(shrine.x + dx, shrine.y); bed(shrine.x + dx, shrine.y + 1); }   // beds flanking the shrine steps
  for (const dx of [-2, -1, 1, 2]) bed(start.x + dx, start.y - 2);

  const isOpen = (x, y) => (A.get(x, y) === T.GRASS || A.get(x, y) === T.HIGH) && !A.solidProp[y * W + x] && !A.props.some(p => Math.abs(p.tx - x) < 1 && Math.abs(p.ty - y) < 1);
  const reserved = (x, y) => near(start, x, y, 4) || near(shrine, x, y, 3) || near({ x: cave.x, y: cave.y + 1 }, x, y, 3.5);

  // set pieces
  A.add({ type: 'shrine', x: shrine.x * TILE + 8, y: (shrine.y - 1) * TILE + 14, tx: shrine.x, ty: shrine.y - 1, solid: [[shrine.x - 1, shrine.y - 1], [shrine.x, shrine.y - 1], [shrine.x + 1, shrine.y - 1], [shrine.x - 1, shrine.y - 2], [shrine.x, shrine.y - 2], [shrine.x + 1, shrine.y - 2]] });
  A.shrine = { x: shrine.x * TILE + 8, y: shrine.y * TILE };
  A.add({ type: 'cave', x: cave.x * TILE + 8, y: cave.y * TILE + 15, tx: cave.x, ty: cave.y, solid: [] });
  // concept set pieces: a fence by the start clearing, a mossy statue beside the shrine, mesa chests
  for (let x = start.x - 7; x <= start.x - 4; x++) A.add({ type: 'fence', x: x * TILE + 8, y: (start.y + 2) * TILE + 14, tx: x, ty: start.y + 2, solid: [[x, start.y + 2]] });
  A.add({ type: 'statue', x: (shrine.x + 3) * TILE + 8, y: (shrine.y - 1) * TILE + 15, tx: shrine.x + 3, ty: shrine.y - 1, solid: [[shrine.x + 3, shrine.y - 1], [shrine.x + 3, shrine.y - 2]] });
  mesas.forEach((m, i) => {
    const x = m.x0 + (m.w >> 1), y = m.y0 + m.h - 2 >= m.y0 ? m.y0 + m.h - 2 : m.y0;
    if (i === 0) A.add({ type: 'chest', x: x * TILE + 8, y: y * TILE + 14, tx: x, ty: y, solid: [[x, y]], item: 'seedPile', id: 'mesa-chest' });
    else A.add({ type: 'bush', x: x * TILE + 8, y: y * TILE + 14, tx: x, ty: y, solid: [[x, y]], cut: true });
  });
  A.caveDoor = { tx: cave.x, ty: cave.y };
  A.add({ type: 'sign', x: (start.x + 3) * TILE + 8, y: (start.y - 1) * TILE + 14, tx: start.x + 3, ty: start.y - 1, solid: [[start.x + 3, start.y - 1]],
    text: ['THE WICK SHRINE HAS GONE DARK.', 'THE TOADSTOOL MATRIARCH TOOK THE', 'WICKSTONE INTO THE ROOTWARREN, NORTH.'] });
  A.add({ type: 'sign', x: (shrine.x - 3) * TILE + 8, y: (shrine.y + 1) * TILE + 14, tx: shrine.x - 3, ty: shrine.y + 1, solid: [[shrine.x - 3, shrine.y + 1]],
    text: ['CURL UP AND ROLL (K) TO SMASH', 'CRACKED STONE. A SECRET LIES WEST.'] });
  A.start = { x: start.x * TILE + 8, y: start.y * TILE + 8 };

  // secret grove: a frame of 2x2 trees around a chest, its one gap stopped by a cracked boulder
  for (let y = secret.y - 2; y <= secret.y + 3; y++) for (let x = secret.x - 4; x <= secret.x + 3; x++) if (A.get(x, y) === T.WATER || A.get(x, y) === T.PATH) A.set(x, y, T.GRASS);
  for (const [dx, dy] of [[-4, -1], [-2, -1], [0, -1], [2, -1], [-4, 1], [2, 1], [-4, 3], [-2, 3], [2, 3]]) addTree(A, secret.x + dx, secret.y + dy, R);
  const gap = { x: secret.x, y: secret.y + 3 };
  A.add({ type: 'cracked', x: gap.x * TILE + 8, y: gap.y * TILE + 14, tx: gap.x, ty: gap.y, solid: [[gap.x, gap.y]] });
  A.add({ type: 'chest', x: secret.x * TILE + 8, y: secret.y * TILE + 14, tx: secret.x, ty: secret.y, solid: [[secret.x, secret.y]], item: 'heartContainer', id: 'fen-heart' });

  // hollow logs and a mushroom ring
  for (let i = 0, tries = 0; i < 3 && tries < 300; tries++) {
    const x = R.int(4, W - 6), y = R.int(ridge[x] + 5, H - 5);
    if (!isOpen(x, y) || !isOpen(x + 1, y) || A.get(x, y) !== T.GRASS || reserved(x, y) || near(start, x, y, 6)) continue;
    A.add({ type: 'log', x: x * TILE + 16, y: y * TILE + 14, tx: x, ty: y, solid: [[x, y], [x + 1, y]] }); i++;
  }
  for (let tries = 0; tries < 300; tries++) {
    const x = R.int(6, W - 7), y = R.int(ridge[x] + 6, H - 6);
    if (![-2, -1, 0, 1, 2].every(dx => [-1, 0, 1].every(dy => isOpen(x + dx, y + dy) && A.get(x + dx, y + dy) === T.GRASS)) || reserved(x, y) || near(start, x, y, 7)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (Math.abs(Math.hypot(dx, dy) - 2) < 0.5 && A.get(x + dx, y + dy) === T.GRASS)   // a ring of mushroom tiles
      A.add({ type: 'mushrooms', x: (x + dx) * TILE + 8, y: (y + dy) * TILE + 15, tx: x + dx, ty: y + dy, deco: true });
    A.add({ type: 'chest', x: x * TILE + 8, y: y * TILE + 14, tx: x, ty: y, solid: [[x, y]], item: 'seedPile', id: 'ring-chest' });
    break;
  }
  // ---- screen composition (Zelda): every 16x8 screen gets framed corners (2x2 trees), and screens without a
  // landmark get one symmetric focal set piece in the middle: a row of stumps, rocks around a flower bed,
  // a flower bed flanked by bushes, or a pair of trees.
  const SW = 16, SHT = 8;
  const pathy = (x, y) => { const t = A.get(x, y); return t === T.PATH || t === T.BRIDGE || t === T.DIRT; };
  const canTree = (x, y) => [[0, 0], [1, 0], [0, -1], [1, -1]].every(([dx, dy]) => isOpen(x + dx, y + dy) && A.get(x + dx, y + dy) === T.GRASS && !reserved(x + dx, y + dy))
    && ![[-1, 0], [2, 0], [0, 1], [1, 1], [-1, -1], [2, -1], [0, -2], [1, -2]].some(([dx, dy]) => pathy(x + dx, y + dy));
  const freeTile = (x, y) => isOpen(x, y) && A.get(x, y) === T.GRASS && !reserved(x, y) && A.zone[y * W + x] !== 2 && ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => pathy(x + dx, y + dy));
  const landmarks = [start, shrine, cave, secret, ...mesas.map(m => ({ x: m.x0 + m.w / 2, y: m.y0 + m.h / 2 }))];
  const solidAt = (type) => (x, y) => A.add({ type, x: x * TILE + 8, y: y * TILE + 14, tx: x, ty: y, solid: [[x, y]], cut: type === 'bush' });
  const all = (cells) => cells.every(([x, y]) => freeTile(x, y));
  for (let sy = 0; sy < H / SHT; sy++) for (let sx = 0; sx < W / SW; sx++) {
    const x0 = sx * SW, y0 = sy * SHT;
    for (const [tx, ty] of [[x0, y0 + 1], [x0 + 14, y0 + 1], [x0, y0 + 7], [x0 + 14, y0 + 7]]) if (canTree(tx, ty)) addTree(A, tx, ty, R);
    if (landmarks.some(p => p.x >= x0 - 1 && p.x < x0 + SW + 1 && p.y >= y0 - 1 && p.y < y0 + SHT + 1)) continue;
    const cx = x0 + 7, cy = y0 + 3, kind = Math.floor(hash(sx, sy, 404) * 4);
    const bedRect = (xa, xb, ya, yb) => { for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) if (freeTile(x, y)) A.zone[y * W + x] = 2; };
    if (kind === 0) { const row = [-2, -1, 0, 1, 2, 3].map(d => [cx + d, cy + 1]); if (all(row)) row.forEach(([x, y]) => solidAt('stump')(x, y)); }
    else if (kind === 1) { const c = [[cx - 1, cy], [cx + 2, cy], [cx - 1, cy + 2], [cx + 2, cy + 2]]; if (all(c)) { c.forEach(([x, y]) => solidAt('rock')(x, y)); bedRect(cx, cx + 1, cy, cy + 2); } }
    else if (kind === 2) { const c = [[cx - 2, cy], [cx - 2, cy + 1], [cx + 3, cy], [cx + 3, cy + 1]]; if (all(c)) { c.forEach(([x, y]) => solidAt('bush')(x, y)); bedRect(cx - 1, cx + 2, cy, cy + 1); } }
    else if (canTree(cx - 3, cy + 2) && canTree(cx + 3, cy + 2)) { addTree(A, cx - 3, cy + 2, R); addTree(A, cx + 3, cy + 2, R); if (all([[cx, cy + 2], [cx + 1, cy + 2]])) { solidAt('bush')(cx, cy + 2); solidAt('bush')(cx + 1, cy + 2); } }
  }

  // border forest, then scattered forest
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
    const edge = x < 3 || y < 3 || x > W - 4 || y > H - 4;
    const jx = x, jy = y + 1;   // trees sit on the 2-tile grid, as in Zelda's tidy forest walls
    const dens = forest(jx / 6, jy / 6);
    const onRidge = jy < ridge[jx];
    if ((edge || dens > 0.62 || onRidge) && (A.get(jx, jy) !== T.HIGH || onRidge) && [[0, 0], [1, 0], [0, -1], [1, -1]].every(([dx, dy]) => isOpen(jx + dx, jy + dy) && A.zone[(jy + dy) * W + jx + dx] !== 2) && !reserved(jx, jy) && !reserved(jx, jy - 1) && A.get(jx, jy + 1) !== T.PATH && A.get(jx + 1, jy) !== T.PATH && A.get(jx - 1, jy) !== T.PATH && !near(secret, jx, jy, 4.5))
      addTree(A, jx, jy, R);
  }
  // flora by rules
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    if (!isOpen(x, y) || reserved(x, y) || near(secret, x, y, 3)) continue;
    const byWater = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => A.get(x + dx, y + dy) === T.WATER);
    const byPath = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]].some(([dx, dy]) => A.get(x + dx, y + dy) === T.PATH);
    const h = hash(x, y, 50);
    if (A.zone[y * W + x] === 2) continue;
    // groups, not scatter: reeds line the water, reed and bracken beds come in patches of one kind, and
    // bushes line the path in runs of three
    const clump = forest(x / 3 + 40, y / 3 + 40);
    if (byWater && h < 0.8) A.add({ type: 'reeds', v: 0, x: x * TILE + 8, y: y * TILE + 15, tx: x, ty: y, cut: true });
    else if (clump > 0.7 && !byPath && A.get(x, y) !== T.HIGH) A.add({ type: 'reeds', v: hash(Math.floor(x / 4), Math.floor(y / 3), 52) < 0.4 ? 1 : 0, x: x * TILE + 8, y: y * TILE + 15, tx: x, ty: y, cut: true });
    else if (byPath) {
      const horiz = pathy(x, y - 1) || pathy(x, y + 1), run = horiz ? Math.floor(x / 3) * 131 + y : Math.floor(y / 3) * 131 + x;
      if (hash(run, horiz ? 1 : 2, 53) < 0.28) A.add({ type: 'bush', x: x * TILE + 8, y: y * TILE + 14, tx: x, ty: y, solid: [[x, y]], cut: true });
    }
  }
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (A.get(x, y) === T.WATER && A.mask(x, y) !== 15 && hash(x, y, 61) < 0.12)
    A.add({ type: 'post', x: x * TILE + 8, y: y * TILE + 12, tx: x, ty: y });
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (A.get(x, y) === T.WATER && A.mask(x, y) === 15 && hash(x, y, 60) < 0.18)
    A.add({ type: 'lily', x: x * TILE + 8, y: y * TILE + 12, tx: x, ty: y, deco: true, flat: true });

  // meadow patches (flat decals drawn first)
  for (let i = 0, tries = 0; i < 70 && tries < 900; tries++) {
    const x = R.int(2, W - 4), y = R.int(2, H - 3);
    if (A.get(x, y) !== T.GRASS || A.get(x + 1, y) !== T.GRASS || A.get(x - 1, y) !== T.GRASS) continue;
    i++; continue;   // patches retired: Zelda/Mina ground is flat and quiet (loop kept so the RNG sequence is stable)
    A.props.unshift({ type: 'patch', v: i % 4, x: x * TILE + 8, y: y * TILE + 14, tx: -1, ty: -1, deco: true, flat: true, under: true }); i++;
  }
  // enemies
  for (let i = 0, tries = 0; i < 16 && tries < 2000; tries++) {
    const x = R.int(3, W - 4), y = R.int(3, H - 4);
    if (!isOpen(x, y) || near(start, x, y, 10) || near(shrine, x, y, 4)) continue;
    const byWater = [[2, 0], [-2, 0], [0, 2], [0, -2]].some(([dx, dy]) => A.get(x + dx, y + dy) === T.WATER);
    const kind = byWater ? 'slug' : forest(x / 6, y / 6) > 0.5 ? 'moth' : 'toadstool';
    A.spawns.push({ kind, x: x * TILE + 8, y: y * TILE + 8 }); i++;
  }
  return A;
}

function addTree(A, tx, ty, R) {
  const autumn = hash(tx, ty, 9) < 0.25;
  A.add({ type: 'tree', variant: autumn ? 'autumn' : 'willow', v: Math.floor(hash(tx, ty, 10) * (autumn ? 2 : 3)), x: tx * TILE + 16, y: ty * TILE + 15, tx, ty, solid: [[tx, ty], [tx + 1, ty], [tx, ty - 1], [tx + 1, ty - 1]] });   // a 2x2 block
}

// ---------- the Rootwarren ----------
// Room graph (gx, gy). Doors: N/E/S/W -> { to, lock: 'key'|'boss'|'shutter'|null }.
const ROOMS = {
  '1,3': { name: 'ROOTWARREN', kind: 'entrance', doors: { N: null, W: null, E: null, S: 'exit' } },
  '0,3': { kind: 'fight', foes: ['toadstool', 'toadstool', 'toadstool'], reward: 'key', doors: { E: 'shutter' } },
  '2,3': { kind: 'candles', reward: 'key', dark: true, doors: { W: null } },
  '1,2': { kind: 'spikes', foes: ['moth', 'moth'], doors: { S: null, N: 'key' } },
  '1,1': { kind: 'wisps', foes: ['wisp', 'wisp'], dark: true, doors: { S: null, W: 'key', E: 'cracked', N: 'boss' } },
  '0,1': { kind: 'fight', foes: ['beetle', 'beetle', 'toadstool'], reward: 'bossKey', doors: { E: 'shutter' } },
  '2,1': { kind: 'treasure', reward: 'heartContainer', doors: { W: null } },
  '1,0': { name: 'THE MATRIARCH', kind: 'boss', foes: ['matriarch'], doors: { S: 'shutter' } },
};
const DIRS = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
export const OPP = { N: 'S', S: 'N', E: 'W', W: 'E' };

export function buildDungeon(seed = 7) {
  const rooms = {};
  for (const [id, def] of Object.entries(ROOMS)) {
    const [gx, gy] = id.split(',').map(Number), R = rng(seed * 31 + gx * 7 + gy * 13);
    const A = new Area('room', ROOM_W, ROOM_H, T.FLOOR);
    Object.assign(A, { id, gx, gy, def, dark: !!def.dark, name: def.name, doors: {}, cleared: false });
    for (let x = 0; x < ROOM_W; x++) { A.set(x, 0, T.WALLTOP); A.set(x, 1, T.WALL); A.set(x, ROOM_H - 1, T.WALLTOP); }
    for (let y = 0; y < ROOM_H; y++) { A.set(0, y, T.WALLTOP); A.set(ROOM_W - 1, y, T.WALLTOP); }
    // doors: openings + state; the neighbour's matching door shares the lock
    for (const d of ['N', 'S', 'E', 'W']) {
      let lock = def.doors[d];
      const [dx, dy] = DIRS[d], nb = ROOMS[`${gx + dx},${gy + dy}`];
      if (lock === undefined && nb && nb.doors[OPP[d]] !== undefined) lock = nb.doors[OPP[d]] === 'shutter' ? null : nb.doors[OPP[d]];
      if (lock === undefined) continue;
      if (lock === 'exit' && d !== 'S') continue;
      const door = { dir: d, lock, open: lock === null || lock === 'exit' || lock === 'shutter' || lock === 'cracked', to: lock === 'exit' ? 'over' : `${gx + dx},${gy + dy}` };
      A.doors[d] = door;
      for (const [tx, ty] of doorCells(d)) A.set(tx, ty, T.DOORWAY);
    }
    furnish(A, def, R);
    rooms[id] = A;
  }
  return { rooms, start: '1,3' };
}

export function doorCells(d) {
  return d === 'N' ? [[7, 0], [8, 0], [7, 1], [8, 1]] : d === 'S' ? [[7, 8], [8, 8]] : d === 'W' ? [[0, 4], [0, 5]] : [[15, 4], [15, 5]];
}

function furnish(A, def, R) {
  const used = new Set(), clear = (x, y) => {
    if (x < 1 || y < 2 || x > 14 || y > 7) return false;
    if ((x === 7 || x === 8) && (y <= 3 || y >= 6)) return false;          // N/S door lanes
    if ((y === 4 || y === 5) && (x <= 2 || x >= 13)) return false;         // E/W door lanes
    return !used.has(x + ',' + y);
  };
  const put = (p) => { used.add(p.tx + ',' + p.ty); return A.add(p); };
  const at = (tx, ty, o) => put({ x: tx * TILE + 8, y: ty * TILE + 14, tx, ty, ...o });
  // corner candles in every room; lit unless the room is dark and is the candle puzzle
  for (const [tx, ty] of [[2, 2], [13, 2]]) at(tx, ty, { type: 'candle', lit: def.kind !== 'candles', solid: [[tx, ty]], wall: true });
  if (R() < 0.8) A.props.push({ type: 'roots', v: 'tl', x: 16, y: 16, tx: -1, ty: -1, deco: true, flat: true });
  if (R() < 0.8) A.props.push({ type: 'roots', v: 'tr', x: 240, y: 16, tx: -1, ty: -1, deco: true, flat: true });
  if (def.kind === 'candles') {
    for (const [tx, ty] of [[4, 6], [11, 6], [7, 4]]) at(tx, ty, { type: 'candle', lit: false, puzzle: true, solid: [[tx, ty]] });
  }
  if (def.kind === 'spikes') {
    for (let x = 3; x <= 12; x++) for (const y of [4, 5]) if (x !== 7 && x !== 8 && R() < 0.8) put({ type: 'spikes', x: x * TILE + 8, y: y * TILE + 15, tx: x, ty: y, flat: true, hazard: true });
  }
  if (def.kind === 'wisps') {
    for (const [x, y] of [[5, 3], [10, 3], [5, 6], [10, 6]]) A.set(x, y, T.PIT);
    const doorE = A.doors.E;
    if (doorE) at(14, 4, { type: 'cracked', solid: [[14, 4]], blocksDoor: 'E' }), at(14, 5, { type: 'cracked', solid: [[14, 5]], blocksDoor: 'E' });
  }
  if (def.kind === 'treasure') at(8, 4, { type: 'chest', solid: [[8, 4]], item: def.reward, id: A.id + '-chest' });
  if (def.kind === 'entrance') {
    at(4, 6, { type: 'sign', solid: [[4, 6]], text: ['DEEPER IN, THE MATRIARCH NAPS ON', 'THE WICKSTONE. ROLL TO DODGE HER', 'LANDING. STRIKE WHILE SHE IS STUCK.'] });
  }
  // pots and blocks for cover (not in the boss room)
  if (def.kind !== 'boss' && def.kind !== 'treasure') {
    const n = def.kind === 'entrance' ? 4 : R.int(2, 4);
    for (let i = 0, tries = 0; i < n && tries < 80; tries++) {
      const x = R.int(1, 14), y = R.int(2, 7);
      if (!clear(x, y) || A.get(x, y) !== T.FLOOR) continue;
      const pot = R() < 0.6; at(x, y, { type: pot ? 'pot' : 'pillar', solid: [[x, y]], cut: pot });
      i++;
    }
  }
  // foes
  A.spawns = (def.foes || []).map((kind, i) => kind === 'matriarch' ? { kind, x: 8 * TILE, y: 4 * TILE } : { kind, x: (4 + ((i * 5) % 9)) * TILE + 8, y: (3 + (i % 3) * 2) * TILE + 8 });
}
