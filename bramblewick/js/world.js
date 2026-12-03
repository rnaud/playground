// World building. The fen (overworld) is generated from a seed: ponds from smooth noise, a stone path carved
// by A* from the start clearing to the shrine and the Rootwarren cave, forest by density noise, flora by
// rules (reeds at water, bushes along the path). The Rootwarren (dungeon) has a fixed progression graph
// (keys, locks, boss) with procedurally furnished rooms. Coordinates: tiles are 16 px; props in pixels.
import { rng, hash } from './pix.js?v=11';
import { T, SOLID } from './tiles.js?v=11';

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
  const start = { x: 28, y: 36 }, shrine = { x: 24, y: 28 }, cave = { x: 54 + R.int(0, 2), y: 8 }, secret = { x: 7, y: 19 };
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

  // ponds smaller than 8 tiles read as accidents: fill them back in
  { const seen = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (seen[y * W + x] || A.get(x, y) !== T.WATER) continue;
      const cells = [[x, y]]; seen[y * W + x] = 1;
      for (let i = 0; i < cells.length; i++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cells[i][0] + dx, ny = cells[i][1] + dy;
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && !seen[ny * W + nx] && A.get(nx, ny) === T.WATER) { seen[ny * W + nx] = 1; cells.push([nx, ny]); }
      }
      if (cells.length < 8) for (const [cx, cy] of cells) A.set(cx, cy, T.GRASS);
    } }
  // Tansy's burrow: the path starts at its door (Zelda paths always lead somewhere)
  const burrow = { x: start.x, y: start.y - 1 };
  const burrowCells = [[-1, -1], [0, -1], [1, -1], [-1, 0], [0, 0], [1, 0]].map(([dx, dy]) => [burrow.x + dx, burrow.y + dy]);
  for (const [x, y] of burrowCells) A.set(x, y, T.GRASS);
  const blockedCell = new Set(burrowCells.map(([x, y]) => y * W + x));

  // stone path by A* (water is crossable but expensive: it becomes a bridge)
  const carve = (a, b) => {
    const cost = (x, y) => (A.get(x, y) === T.WATER ? 9 : 1) + forest(x / 5, y / 5) * 2 + (x < 3 || y < 3 || x > W - 4 || y > H - 4 ? 50 : 0);
    // state = tile and heading, so a turn can cost extra
    const DIR4 = [[1, 0], [-1, 0], [0, 1], [0, -1]], key = (x, y, d) => (y * W + x) * 5 + d;
    const open = [[0, a.x, a.y, 4]], g = new Map([[key(a.x, a.y, 4), 0]]), from = new Map();
    let end = null;
    while (open.length) {
      open.sort((p, q) => p[0] - q[0]);
      const [, x, y, d] = open.shift();
      if (x === b.x && y === b.y) { end = key(x, y, d); break; }
      DIR4.forEach(([dx, dy], nd) => {
        const nx = x + dx, ny = y + dy; if (nx < 1 || ny < 1 || nx >= W - 1 || ny >= H - 1) return;
        if (blockedElev(A.get(nx, ny)) || blockedElev(A.get(nx + 1, ny)) || blockedCell.has(ny * W + nx) || blockedCell.has(ny * W + nx + 1)) return;
        const ng = g.get(key(x, y, d)) + cost(nx, ny) + (d !== 4 && d !== nd ? 6 : 0), k2 = key(nx, ny, nd);
        if (ng < (g.get(k2) ?? Infinity)) { g.set(k2, ng); from.set(k2, key(x, y, d)); open.push([ng + Math.abs(b.x - nx) + Math.abs(b.y - ny), nx, ny, nd]); }
      });
    }
    let k = end;
    while (k !== undefined && k !== null) {
      const x = Math.floor(k / 5) % W, y = Math.floor(k / 5 / W);
      for (const [dx, dy] of [[0, 0], [1, 0]]) { const t = A.get(x + dx, y + dy); if (blockedElev(t) || t === T.DIRT) continue; A.set(x + dx, y + dy, t === T.WATER || t === T.BRIDGE ? T.BRIDGE : T.PATH); }
      k = from.get(k);
    }
  };
  // the shrine forecourt: a 3-tile plaza centred on its steps, so the path arrives at the door
  const plaza = { x: shrine.x - 1, y: shrine.y + 1 };
  carve(start, plaza); carve(plaza, { x: cave.x, y: cave.y + 1 });
  for (let x = shrine.x - 1; x <= shrine.x + 1; x++) for (const y of [shrine.y, shrine.y + 1]) A.set(x, y, T.PATH);
  // the grove branch leaves from the nearest point of the main path, so it never starts in the grass
  { let best = null, bd = Infinity;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (A.get(x, y) === T.PATH && A.get(x + 1, y) === T.PATH) { const d = Math.hypot(x - secret.x, y - secret.y - 4); if (d < bd) { bd = d; best = { x, y }; } }
    carve(best, { x: secret.x + 2, y: secret.y + 4 }); }
  // bridges need water on both sides; a lone bridge tile on land becomes path
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (A.get(x, y) === T.BRIDGE && ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => A.get(x + dx, y + dy) === T.WATER)) A.set(x, y, T.PATH);
  // clearings
  for (const [p, r] of [[start, 4], [shrine, 3], [cave, 3]]) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r && A.get(p.x + x, p.y + y) === T.WATER) A.set(p.x + x, p.y + y, T.GRASS);

  // ground zones: plain walking ground (0), lawn (1) in noise-shaped areas, flower beds (2) placed by design
  const meadow = noise(seed + 5);
  A.zone = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) A.zone[y * W + x] = meadow(x / 5, y / 4) > 0.55 ? 1 : 0;
  // a lawn is an area, not a sprinkle: drop patches under 6 tiles, fill holes under 4
  for (const [want, min] of [[1, 6], [0, 4]]) {
    const seen = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (seen[y * W + x] || A.zone[y * W + x] !== want) continue;
      const cells = [[x, y]]; seen[y * W + x] = 1;
      for (let i = 0; i < cells.length; i++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cells[i][0] + dx, ny = cells[i][1] + dy;
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && !seen[ny * W + nx] && A.zone[ny * W + nx] === want) { seen[ny * W + nx] = 1; cells.push([nx, ny]); }
      }
      if (cells.length < min) for (const [cx, cy] of cells) A.zone[cy * W + cx] = 1 - want;
    }
  }
  const bed = (x, y) => { if (A.get(x, y) === T.GRASS) A.zone[y * W + x] = 2; };
  for (let dx = -3; dx <= 3; dx++) if (Math.abs(dx) >= 2) { bed(shrine.x + dx, shrine.y); bed(shrine.x + dx, shrine.y + 1); }   // beds flanking the shrine steps
  for (const [dx, dy] of [[-2, 0], [-2, 1], [2, 0], [2, 1]]) bed(start.x + dx, start.y + dy);   // beds flanking the burrow door

  const isOpen = (x, y) => (A.get(x, y) === T.GRASS || A.get(x, y) === T.HIGH) && !A.solidProp[y * W + x] && !A.props.some(p => Math.abs(p.tx - x) < 1 && Math.abs(p.ty - y) < 1);
  const reserved = (x, y) => near(start, x, y, 4) || near(shrine, x, y, 3) || near({ x: cave.x, y: cave.y + 1 }, x, y, 3.5);

  // set pieces
  A.add({ type: 'shrine', x: shrine.x * TILE + 8, y: (shrine.y - 1) * TILE + 14, tx: shrine.x, ty: shrine.y - 1, solid: [[shrine.x - 1, shrine.y - 1], [shrine.x, shrine.y - 1], [shrine.x + 1, shrine.y - 1], [shrine.x - 1, shrine.y - 2], [shrine.x, shrine.y - 2], [shrine.x + 1, shrine.y - 2]] });
  A.shrine = { x: shrine.x * TILE + 8, y: shrine.y * TILE };
  A.add({ type: 'burrow', x: burrow.x * TILE + 8, y: burrow.y * TILE + 15, tx: burrow.x, ty: burrow.y, solid: burrowCells });
  A.add({ type: 'cave', x: cave.x * TILE + 8, y: cave.y * TILE + 15, tx: cave.x, ty: cave.y, solid: [] });
  // concept set pieces: a fence by the start clearing, a mossy statue beside the shrine, mesa chests
  for (let x = start.x - 9; x <= start.x - 6; x++) A.add({ type: 'fence', x: x * TILE + 8, y: (start.y + 2) * TILE + 14, tx: x, ty: start.y + 2, solid: [[x, start.y + 2]] });
  A.add({ type: 'statue', x: (shrine.x + 3) * TILE + 8, y: (shrine.y - 1) * TILE + 15, tx: shrine.x + 3, ty: shrine.y - 1, solid: [[shrine.x + 3, shrine.y - 1], [shrine.x + 3, shrine.y - 2]] });
  mesas.forEach((m, i) => {
    const x = m.x0 + (m.w >> 1), y = m.y0 + m.h - 2 >= m.y0 ? m.y0 + m.h - 2 : m.y0;
    if (i === 0) A.add({ type: 'chest', x: x * TILE + 8, y: y * TILE + 14, tx: x, ty: y, solid: [[x, y]], item: 'seedPile', id: 'mesa-chest' });
    else A.add({ type: 'bush', x: x * TILE + 8, y: y * TILE + 14, tx: x, ty: y, solid: [[x, y]], cut: true });
  });
  A.caveDoor = { tx: cave.x, ty: cave.y };
  A.add({ type: 'sign', x: (start.x - 2) * TILE + 8, y: (start.y - 1) * TILE + 14, tx: start.x - 2, ty: start.y - 1, solid: [[start.x - 2, start.y - 1]],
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
  // Screen walls (Zelda): a row of 2x2 trees straddles every seam between screens, so each screen is a room
  // framed on all four sides by half-trees. Gaps are the exits: wherever a path crosses, plus a 2-tile gap in
  // the middle of seams chosen so every screen is reachable (a random spanning tree over the screen grid,
  // plus a few extra openings for loops). Seams over water or cliffs are already closed.
  const NSX = W / SW, NSY = H / SHT, seamTrees = [], exitCells = new Set();
  const crossesPath = (cells) => cells.some(([x, y]) => pathy(x, y));
  const vSeam = (k, sy) => ({ v: true, k, sy, cells: Array.from({ length: SHT }, (_, i) => [k * SW - 1, sy * SHT + i]).concat(Array.from({ length: SHT }, (_, i) => [k * SW, sy * SHT + i])) });
  const hSeam = (sx, k) => ({ v: false, sx, k, cells: Array.from({ length: SW }, (_, i) => [sx * SW + i, k * SHT - 1]).concat(Array.from({ length: SW }, (_, i) => [sx * SW + i, k * SHT])) });
  const seams = [];
  for (let sy = 0; sy < NSY; sy++) for (let k = 1; k < NSX; k++) seams.push({ ...vSeam(k, sy), a: sy * NSX + k - 1, b: sy * NSX + k });
  for (let sx = 0; sx < NSX; sx++) for (let k = 1; k < NSY; k++) seams.push({ ...hSeam(sx, k), a: (k - 1) * NSX + sx, b: k * NSX + sx });
  const par = Array.from({ length: NSX * NSY }, (_, i) => i), find = i => par[i] === i ? i : (par[i] = find(par[i]));
  for (const sm of seams) if (crossesPath(sm.cells)) { sm.open = 'path'; par[find(sm.a)] = find(sm.b); }
  const order = seams.filter(sm => !sm.open).sort((p, q) => hash(p.a, p.b, 405) - hash(q.a, q.b, 405));
  for (const sm of order) if (find(sm.a) !== find(sm.b)) { sm.open = 'gap'; par[find(sm.a)] = find(sm.b); }
  for (const sm of order) if (!sm.open && hash(sm.a, sm.b, 406) < 0.3) sm.open = 'gap';
  for (const sm of seams) {
    // tree slots along the seam: vertical seams hold trees at tx = 16k-1 and ty = y0, y0+2, ... (each covering
    // ty-1..ty); horizontal seams at ty = 8k and tx = x0-1, x0+1, ...; the middle slot is the gap.
    const slots = sm.v ? [0, 2, 4, 6].map(j => [sm.k * SW - 1, sm.sy * SHT + j]) : [0, 2, 4, 6, 8, 10, 12, 14].map(j => [sm.sx * SW - 1 + j, sm.k * SHT]);
    slots.forEach(([tx, ty], i) => {
      const mid = sm.v ? i === 2 : i === 4;
      if (sm.open === 'gap' && mid) { for (const [dx, dy] of [[0, 0], [1, 0], [0, -1], [1, -1]]) exitCells.add((ty + dy) * W + tx + dx); return; }
      const cells = [[0, 0], [1, 0], [0, -1], [1, -1]].map(([dx, dy]) => [tx + dx, ty + dy]);
      if (!cells.every(([x, y]) => x >= 0 && y >= 0 && x < W && y < H && isOpen(x, y) && (A.get(x, y) === T.GRASS || A.get(x, y) === T.HIGH) && !reserved(x, y) && A.zone[y * W + x] !== 2)) return;
      if (cells.some(([x, y]) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => pathy(x + dx, y + dy) || A.get(x + dx, y + dy) === T.STAIRS))) return;   // never block a path or the foot of stairs
      if (near(secret, tx, ty, 4.5)) return;
      seamTrees.push(addTree(A, tx, ty, R));
    });
  }
  for (let sy = 0; sy < H / SHT; sy++) for (let sx = 0; sx < W / SW; sx++) {
    const x0 = sx * SW, y0 = sy * SHT;
    if (landmarks.some(p => p.x >= x0 - 1 && p.x < x0 + SW + 1 && p.y >= y0 - 1 && p.y < y0 + SHT + 1)) continue;
    const cx = x0 + 7, cy = y0 + 3, kind = Math.floor(hash(sx, sy, 404) * 4);
    const bedRect = (xa, xb, ya, yb) => { for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) if (freeTile(x, y)) A.zone[y * W + x] = 2; };
    if (kind === 0) { const row = [-2, -1, 0, 1, 2, 3].map(d => [cx + d, cy + 1]); if (all(row)) row.forEach(([x, y]) => solidAt('stump')(x, y)); }
    else if (kind === 1) { const c = [[cx - 1, cy], [cx + 2, cy], [cx - 1, cy + 2], [cx + 2, cy + 2]]; if (all(c)) { c.forEach(([x, y]) => solidAt('rock')(x, y)); bedRect(cx, cx + 1, cy, cy + 2); } }
    else if (kind === 2) { const c = [[cx - 2, cy], [cx - 2, cy + 1], [cx + 3, cy], [cx + 3, cy + 1]]; if (all(c)) { c.forEach(([x, y]) => solidAt('bush')(x, y)); bedRect(cx - 1, cx + 2, cy, cy + 1); } }
    else if (canTree(cx - 3, cy + 2) && canTree(cx + 3, cy + 2)) { addTree(A, cx - 3, cy + 2, R); addTree(A, cx + 3, cy + 2, R); if (all([[cx, cy + 2], [cx + 1, cy + 2]])) { solidAt('bush')(cx, cy + 2); solidAt('bush')(cx + 1, cy + 2); } }
  }

  // border forest, then scattered forest
  // (trees at the map edge hang half off it, like the seam walls)
  const oob = (x, y) => x < 0 || y < 0 || x >= W || y >= H;
  const cellOK = (x, y) => oob(x, y) || (isOpen(x, y) && A.zone[y * W + x] !== 2 && !exitCells.has(y * W + x));
  for (let jy = 0; jy <= H; jy += 2) for (let jx = -1; jx < W; jx += 2) {
    const edge = jx < 2 || jy < 3 || jx > W - 4 || jy > H - 3;
    const cx = Math.min(W - 1, Math.max(0, jx)), dens = forest(cx / 6, jy / 6);
    const onRidge = jy < ridge[cx];
    const tile = A.get(cx, Math.min(H - 1, jy));
    if ((edge || dens > 0.62 || onRidge) && (tile !== T.HIGH || onRidge) && [[0, 0], [1, 0], [0, -1], [1, -1]].every(([dx, dy]) => cellOK(jx + dx, jy + dy)) && !reserved(jx, jy) && !reserved(jx, jy - 1) && A.get(jx, jy + 1) !== T.PATH && A.get(jx, jy + 1) !== T.STAIRS && A.get(jx + 1, jy + 1) !== T.STAIRS && A.get(jx + 1, jy + 1) !== T.PATH && A.get(jx + 2, jy) !== T.PATH && A.get(jx - 1, jy) !== T.PATH && !near(secret, jx, jy, 4.5))
      addTree(A, jx, jy, R);
  }
  // keep every chest and door reachable: if one is walled in, open all seams of its screen
  const passable = (x, y) => !A.solid(x, y) || A.props.some(p => p.tx === x && p.ty === y && (p.cut || p.type === 'cracked'));
  const reach = () => {
    const seen = new Uint8Array(W * H), q = [[start.x, start.y]]; seen[start.y * W + start.x] = 1;
    for (let i = 0; i < q.length; i++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = q[i][0] + dx, ny = q[i][1] + dy;
      if (nx >= 0 && ny >= 0 && nx < W && ny < H && !seen[ny * W + nx] && (passable(nx, ny) || A.get(nx, ny) === T.STAIRS)) { seen[ny * W + nx] = 1; q.push([nx, ny]); }
    }
    return seen;
  };
  for (let pass = 0; pass < 6; pass++) {
    const seen = reach();
    const lost = A.props.filter(p => (p.type === 'chest' && p.id !== 'fen-heart') || p.type === 'cave').filter(p => ![[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dx, dy]) => seen[(p.ty + dy) * W + p.tx + dx]));
    A.lostTargets = lost.length;
    if (!lost.length) break;
    for (const p of lost) {
      const sx = Math.floor(p.tx / SW), sy = Math.floor(p.ty / SHT);
      for (const t of seamTrees.filter(t => t && Math.abs(Math.floor((t.tx + 1) / SW) - sx) <= 1 && Math.abs(Math.floor(t.ty / SHT) - sy) <= 1 && A.props.includes(t))) A.remove(t);
    }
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
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (A.get(x, y) === T.WATER && A.mask(x, y) === 15 && hash(x, y, 60) < 0.3)
    A.add({ type: 'lily', v: hash(x, y, 62) < 0.35 ? 1 : 0, x: x * TILE + 8, y: y * TILE + 12, tx: x, ty: y, deco: true, flat: true });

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
  // GBC ground classes (Link's Awakening DX construction): 0 sand, 1 grass patch, 2 grass with flowers.
  // Paths and dirt are sand corridors; the meadow noise lays bright grass patches over the sand; flower beds
  // stay flowers; plateau tops are grass. Patches under 4 tiles are dropped so edges read as soft blobs.
  A.ground = new Uint8Array(W * H);
  const mead = noise(seed + 11);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = A.get(x, y), i = y * W + x;
    A.ground[i] = t === T.HIGH || t === T.RIM ? 1 : t !== T.GRASS ? 0 : A.zone[i] === 2 ? 2 : mead(x / 4, y / 3) > 0.42 ? 1 : 0;
  }
  for (const [want, min] of [[1, 4], [0, 3]]) {
    const seen = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const g = A.ground[y * W + x] ? 1 : 0;
      if (seen[y * W + x] || g !== want || A.get(x, y) !== T.GRASS) continue;
      const cells = [[x, y]]; seen[y * W + x] = 1;
      for (let i = 0; i < cells.length; i++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cells[i][0] + dx, ny = cells[i][1] + dy;
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && !seen[ny * W + nx] && (A.ground[ny * W + nx] ? 1 : 0) === want && A.get(nx, ny) === T.GRASS) { seen[ny * W + nx] = 1; cells.push([nx, ny]); }
      }
      if (cells.length < min) for (const [cx, cy] of cells) A.ground[cy * W + cx] = want ? 0 : 1;
    }
  }
  if (seed === 7) for (const [id, m] of Object.entries(HAND)) applyHand(A, id, m);
  return A;
}

// ---- hand-built screens (Link's Awakening DX: key screens are composed by hand, not generated) ----
// Each screen is two 16x8 layers. Terrain: '?' keep, '.' sand, ',' grass, '*' flowers, '=' path, '~' water,
// '^' high ground, 'C' cliff. Props: '?' or 'K' keep (K marks a story prop: burrow, shrine, statue, sign, chest,
// cracked stone), ' ' clear, 'T' a 2x2 tree (all four cells), 'b' bush, 'o' rock, 'u' stump, 'F' fence,
// 'v' cattails, 'l' lily pad. Edge rows and columns stay '?' so the seam walls and exits are untouched.
// They are drawn for the default world (seed 7); other seeds keep the generated screens.
const HAND = {
  // Tansy's burrow: the path comes down from the shrine and turns to her door; a fenced pond corner opposite
  '1,4': { ground: [
    '????????????????',
    '?r,,,..==..,,,,?',
    '?C,,,..==.,,,,,?',
    '?C.....==..,,,,?',
    '?......======**?',
    '?~~~..,,,,,,,,,?',
    '?~~~.,,,,,,,,,,?',
    '????????????????'], props: [
    '????????????????',
    '??TTTT   b     ?',
    '??TTTT   b KKK ?',
    '??v       KKKK ?',
    '?              ?',
    '? l v     u  TT?',
    '?   v FFFFu  TT?',
    '????????????????'] },
  // the Wick Shrine: centred on a plaza, the north road skirts it on the west, a hedge and two trees frame it
  '1,3': { ground: [
    '????????????????',
    '?,,.=====.,,,,,?',
    '?,,.==....,,,,,?',
    '?,,.==....,,,,,?',
    '?,,.=======.,,,?',
    '?,,.,**========?',
    '?...,**==**,...?',
    '????????????????'], props: [
    '????????????????',
    '?TT        bbbb?',
    '?TT    KKK K TT?',
    '? v    KKK K TT?',
    '? o          o ?',
    '?    K         ?',
    '? uu        bb ?',
    '????????????????'] },
  // the secret grove: a ring of trees around a flower bed and the chest; the path ends at the cracked stone
  '0,2': { ground: [
    '????????????????',
    '?,,,,,,,,,,,,,,?',
    '?,,,,,,,,,,,,,,?',
    '?,,,,****,,,,,,?',
    '?,,,,****,,,..,?',
    '?,,,,,,..,,,..,?',
    '?,,,,,,.===?????',
    '????????????????'], props: [
    '????????????????',
    '?TTTTTTTTTT    ?',
    '?TTTTTTTTTT    ?',
    '?TTTT  K TT v  ?',
    '?TTTT    TT  u ?',
    '?TTTTTT o   bb ?',
    '?TTTTTTK   ?????',
    '????????????????'] },
  // the Rootwarren's mouth: a symmetric forecourt under the ridge, rocks, bushes and stumps either side
  '3,0': { ground: [
    '????????????????',
    '????????????????',
    '????????????????',
    '????????????????',
    '???,,.==.,,,????',
    '???,*.==.*,,????',
    '?..,,.==.,,?????',
    '????????????????'], props: [
    '????????????????',
    '????????????????',
    '????????????????',
    '????????????????',
    '??? o    o  ????',
    '???b      b ????',
    '?  u      u?????',
    '????????????????'] },
};
const STORY = new Set(['burrow', 'shrine', 'statue', 'sign', 'chest', 'cracked', 'cave']);
function applyHand(A, id, m) {
  const [sx, sy] = id.split(',').map(Number), x0 = sx * 16, y0 = sy * 8;
  if (m.ground.length !== 8 || m.props.length !== 8 || [...m.ground, ...m.props].some(r => r.length !== 16)) throw new Error('hand screen ' + id + ': rows must be 16x8');
  const TER = { '.': [T.GRASS, 0], ',': [T.GRASS, 1], '*': [T.GRASS, 2], '=': [T.PATH, 0], '~': [T.WATER, 0], '^': [T.HIGH, 1], C: [T.CLIFF, 0], r: [T.RIM, 1] };
  for (let j = 0; j < 8; j++) for (let i = 0; i < 16; i++) {
    const c = m.ground[j][i], x = x0 + i, y = y0 + j; if (c === '?') continue;
    const [t, g] = TER[c]; A.set(x, y, t); A.ground[y * A.w + x] = g; A.zone[y * A.w + x] = g === 2 ? 2 : 0;
  }
  const authored = (x, y) => x >= x0 && y >= y0 && x < x0 + 16 && y < y0 + 8 && !'?K'.includes(m.props[y - y0][x - x0]);
  for (const p of [...A.props]) if (!STORY.has(p.type) && ((p.solid || []).some(([x, y]) => authored(x, y)) || authored(p.tx, p.ty))) A.remove(p);
  const used = new Set();
  for (let j = 0; j < 8; j++) for (let i = 0; i < 16; i++) {
    const c = m.props[j][i], x = x0 + i, y = y0 + j; if (!authored(x, y) || c === ' ' || used.has(x + ',' + y)) continue;
    const base = { x: x * TILE + 8, y: y * TILE + 14, tx: x, ty: y };
    if (c === 'T') { for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) used.add((x + dx) + ',' + (y + dy)); addTree(A, x, y + 1); }
    else if (c === 'b') A.add({ ...base, type: 'bush', solid: [[x, y]], cut: true });
    else if (c === 'o' || c === 'u' || c === 'F') A.add({ ...base, type: { o: 'rock', u: 'stump', F: 'fence' }[c], solid: [[x, y]] });
    else if (c === 'v') A.add({ ...base, type: 'reeds', v: 0, y: y * TILE + 15, cut: true });
    else if (c === 'l') A.add({ ...base, type: 'lily', v: 0, y: y * TILE + 12, deco: true, flat: true });
    else throw new Error('hand screen ' + id + ': unknown prop ' + c);
  }
  A.spawns = A.spawns.filter(s => { const tx = Math.floor(s.x / TILE), ty = Math.floor(s.y / TILE); return !(tx >= x0 && ty >= y0 && tx < x0 + 16 && ty < y0 + 8 && A.solid(tx, ty)); });
}

function addTree(A, tx, ty, R) {
  // one tree type per screen (Zelda never mixes seasons in a screen): about a third of the screens are autumn
  const sx = Math.floor(Math.max(0, tx) / 16), sy = Math.floor(Math.max(0, ty - 1) / 8), autumn = hash(sx, sy, 9) < 0.3;
  const solid = [[tx, ty], [tx + 1, ty], [tx, ty - 1], [tx + 1, ty - 1]].filter(([x, y]) => x >= 0 && y >= 0 && x < A.w && y < A.h);
  return A.add({ type: 'tree', variant: autumn ? 'autumn' : 'willow', v: Math.floor(hash(tx, ty, 10) * (autumn ? 4 : 6)), x: tx * TILE + 16, y: ty * TILE + 15, tx, ty, solid });   // a 2x2 block
}
// Forest canopy (Zelda): trees that touch share one canopy. Each tree learns which neighbours it has on the
// 2-tile grid; a tree with another directly south hides its trunk under a full crown, and the game fills the
// seams between neighbours with the canopy's darkest colour so no ground shows through.
export function linkTrees(A) {
  const at = new Map(A.props.filter(p => p.type === 'tree').map(p => [p.tx + ',' + p.ty, p]));
  for (const p of at.values()) {
    const n = (dx, dy) => { const q = at.get((p.tx + dx) + ',' + (p.ty + dy)); return !!q && q.variant === p.variant; };
    p.nb = { n: n(0, -2), s: n(0, 2), e: n(2, 0), w: n(-2, 0), se: n(2, 2) };
  }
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
  // pale roots grow through the walls (references/gen2/dun-a), from the top corners down the side walls
  if (R() < 0.85) A.props.push({ type: 'roots', v: 'tl', x: 0, y: 8, tx: -1, ty: -1, deco: true, flat: true });
  if (R() < 0.85) A.props.push({ type: 'roots', v: 'tr', x: 256, y: 8, tx: -1, ty: -1, deco: true, flat: true });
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
