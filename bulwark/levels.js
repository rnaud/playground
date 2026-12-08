// Bulwark: the nights and the ground they are fought on. Nothing GPU here: for a level this builds the
// gorge, its crossings, the wall and keep as raw mesh arrays, which square metres can be walked on,
// the distance from every walkable cell to the gate, and the light the braziers throw on the ground.
//
// The map is 256 m square. The horde gathers on the north bank (z < 0), crosses the gorge at z = 0 by
// whatever bridges or old causeways the level has, runs the killing ground and tries the gate in the
// curtain wall at z = WALLZ. Everything that reaches the gate passage is a breach.

import { Geo, hex, rng } from './geo.js';

export const HALF = 128, H = 256, G = 128, CELL = 2;
export const RW = 14;                       // half-width of the gorge
export const WALLZ = 52, WALL_T = 4, WALL_H = 9;
export const DEPTH = -12, WATER_Y = -10.5;
export const BODY_H = 0.1;                  // how much one fallen body raises a square metre of ground

// tools: name, cost, key
export const TOOLS = [
  { id: 'barricade', name: 'Barricade', cost: 20, key: '1', tip: 'A stake palisade, 6 m. They must climb or hack through it. Scroll to turn.' },
  { id: 'caltrops', name: 'Caltrops', cost: 15, key: '2', tip: 'Iron spikes in a 5 m patch: slows and bleeds whoever crosses. Wears out.' },
  { id: 'cauldron', name: 'Oil cauldron', cost: 35, key: '3', tip: 'On the wall. During the night press Q and click within 50 m to pour burning oil.' },
  { id: 'ballista', name: 'Ballista', cost: 55, key: '4', tip: 'On the wall. Skewers a line of attackers every few seconds, out to 85 m.' },
  { id: 'catapult', name: 'Catapult', cost: 85, key: '5', tip: 'In the yard. Lobs stones 40–150 m into the thickest of them. Scatters what it does not kill.' },
];

// kinds of attacker: hit points, speed, size, how hard they hack
export const KINDS = [
  { name: 'raider', hp: 1, speed: 1.8, scale: 1.0, chop: 1 },
  { name: 'brute', hp: 3.2, speed: 1.45, scale: 1.22, chop: 2.5 },
  { name: 'runner', hp: 0.6, speed: 3.0, scale: 0.92, chop: 0.6 },
];

const W = (n, spawn, len, mix = [1, 0, 0], torch = 0.1) => ({ n, spawn, len, mix, torch });
export const LEVELS = [
  {
    name: 'Ashford Bridge', tag: 'First night · the tutorial', seed: 11,
    blurb: 'One narrow bridge, one gate, a few hundred raiders to learn on. Block the bridge mouth, pour the oil when they bunch up, and keep your champion out of the crush.',
    crossings: [{ x: 0, w: 9, kind: 'bridge' }], gate: 0, gold: 140, heroes: 1, limit: 120, arrows: 3, tools: [0, 1, 2],
    waves: [W(420, 22, 50), W(900, 30, 60, [0.9, 0.1, 0]), W(1500, 34, 70, [0.85, 0.1, 0.05])], rocks: [[-40, -60, 5], [45, -75, 6], [70, -30, 4]],
    bounty: 70,
  },
  {
    name: 'Greywater', tag: 'Second night · the causeway', seed: 23,
    blurb: 'An old dam crosses the gorge downstream of the bridge. It is slow going, and the horde will find it the moment you choke the bridge.',
    crossings: [{ x: -18, w: 10, kind: 'bridge' }, { x: 68, w: 5, kind: 'causeway' }], gate: -10, gold: 200, heroes: 2, limit: 200, arrows: 5, tools: [0, 1, 2, 3],
    waves: [W(1600, 30, 60, [0.85, 0.1, 0.05]), W(3200, 40, 70, [0.75, 0.15, 0.1]), W(5200, 45, 80, [0.7, 0.15, 0.15], 0.14)], rocks: [[30, -50, 7], [-70, -40, 6], [20, 34, 3.5]],
    bounty: 110,
  },
  {
    name: 'The Twin Spans', tag: 'Third night · two bridges', seed: 37,
    blurb: 'Two bridges, a long killing ground, and the first of the siege engines. Make them pick a bridge, then drop stones on the one they picked.',
    crossings: [{ x: -52, w: 9, kind: 'bridge' }, { x: 52, w: 9, kind: 'bridge' }], gate: 0, gold: 300, heroes: 3, limit: 300, arrows: 6, tools: [0, 1, 2, 3, 4],
    waves: [W(3000, 35, 65, [0.8, 0.12, 0.08]), W(6000, 45, 75, [0.7, 0.15, 0.15]), W(9000, 50, 85, [0.65, 0.2, 0.15], 0.15)], rocks: [[0, -45, 8], [-95, -70, 6], [95, -70, 6], [0, 30, 5]],
    bounty: 150,
  },
  {
    name: 'Kingsgate', tag: 'Fourth night · the broad bridge', seed: 41,
    blurb: 'The king’s road crosses here on a bridge twenty paces wide. There is no choking it: only slowing it, and burning what bunches.',
    crossings: [{ x: 10, w: 22, kind: 'bridge' }], gate: 10, gold: 360, heroes: 3, limit: 420, arrows: 8, tools: [0, 1, 2, 3, 4],
    waves: [W(6000, 40, 70, [0.75, 0.15, 0.1]), W(10000, 50, 80, [0.65, 0.2, 0.15]), W(15000, 55, 90, [0.6, 0.22, 0.18], 0.16)], rocks: [[-60, -60, 7], [70, -55, 8], [-40, 32, 4], [60, 30, 4]],
    bounty: 190,
  },
  {
    name: 'The Last Bulwark', tag: 'Fifth night · everything comes', seed: 53,
    blurb: 'A wide bridge and two causeways, and every warband north of the gorge. Hold until dawn and the song is yours.',
    crossings: [{ x: -78, w: 5, kind: 'causeway' }, { x: 0, w: 16, kind: 'bridge' }, { x: 84, w: 5, kind: 'causeway' }], gate: 0, gold: 460, heroes: 3, limit: 600, arrows: 10, tools: [0, 1, 2, 3, 4],
    waves: [W(10000, 45, 75, [0.7, 0.18, 0.12]), W(16000, 55, 85, [0.62, 0.2, 0.18]), W(24000, 60, 95, [0.55, 0.25, 0.2], 0.18)], rocks: [[-40, -50, 7], [40, -50, 7], [-30, 34, 4], [36, 30, 4]],
    bounty: 240,
  },
];

export const GATE_W = 7;
export const terrainY = (x, z) => {
  const az = Math.abs(z);
  const n = Math.sin(x * 0.31 + z * 0.17) * 0.6 + Math.sin(x * 0.07 - z * 0.5) * 0.9 + Math.sin(x * 1.3 + z * 0.9) * 0.2;
  let y = 0;
  if (az < RW + 1.5) { const t = Math.min(1, Math.max(0, (RW + 1.5 - az) / 4.5)); y = DEPTH * t * t * (3 - 2 * t) + n * t * (1 - t) * 3; }
  const edge = Math.max(Math.abs(x) - (HALF - 4), z < 0 ? -z - (HALF - 4) : z - (HALF + 30), 0);
  y += edge * edge * 0.035 + (edge > 0 ? n * Math.min(1, edge / 10) * 2 : 0);
  return y;
};

export function planLevel(L) {
  const R = rng(L.seed * 7919 + 1);
  const geo = new Geo(), glow = new Geo();
  const lamps = [];                  // x, y, z, r, g, b, sprite size, reach, flicker
  const rects = [], discs = [];
  const FIRE = hex(0xff8a32), EMBER = hex(0xff5a1e), PALE = hex(0xffc98a);
  const lamp = (x, y, z, col, power, size, reach, flick = 0.25) => lamps.push([x, y, z, col[0] * power, col[1] * power, col[2] * power, size, reach, flick]);
  const STONE = hex(0x77716a, 0.6), DSTONE = hex(0x57534f, 0.6), WOOD = hex(0x5a3f2a, 0.7), IRON = hex(0x2a2a30, 0.7), ROOF = hex(0x3a2a2c, 0.6);

  const brazier = (x, y, z, s = 1) => {
    geo.lathe(x, z, [[y - 0.9 * s, 0.08 * s], [y - 0.2 * s, 0.12 * s], [y - 0.1 * s, 0.45 * s], [y + 0.15 * s, 0.5 * s]], 7, IRON, { cap: false });
    glow.lathe(x, z, [[y + 0.05 * s, 0.42 * s], [y + 0.35 * s, 0.3 * s], [y + 0.75 * s, 0.05 * s]], 6, [FIRE[0] * 2.4, FIRE[1] * 2.4, FIRE[2] * 2.4], { kind: 3 });
    lamp(x, y + 0.5 * s, z, FIRE, 7 * s, 2.6 * s, 18 * s, 0.35);
  };

  // ---- crossings
  for (const c of L.crossings) {
    const hw = c.w / 2, z0 = -RW - 2, z1 = RW + 2;
    if (c.kind === 'bridge') {
      geo.box(c.x - hw, -1.3, z0, c.x + hw, 0, z1, STONE, { kind: 1, seed: 3 });
      for (const s of [-1, 1]) {
        geo.box(c.x + s * hw - (s > 0 ? 0.6 : 0), 0, z0, c.x + s * hw + (s < 0 ? 0.6 : 0), 1.1, z1, DSTONE, { kind: 1, seed: 5 });
        for (const z of [z0 + 0.5, z1 - 0.5]) brazier(c.x + s * (hw - 0.3), 2.0, z, 0.8), geo.beam([c.x + s * (hw - 0.3), 0, z], [c.x + s * (hw - 0.3), 1.3, z], 0.12, IRON);
      }
      for (const zc of [-RW * 0.42, RW * 0.42]) geo.box(c.x - hw + 0.4, DEPTH - 2, zc - 1.6, c.x + hw - 0.4, -1.3, zc + 1.6, DSTONE, { kind: 1, seed: 9 });
      // the arch soffits between the piers
      for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI, b = (k + 1) / 6 * Math.PI, r = RW * 0.42 - 1.6, y0 = -1.3 - 4.5; const za = Math.cos(a) * r, zb = Math.cos(b) * r, ya = y0 + Math.sin(a) * 4.5, yb = y0 + Math.sin(b) * 4.5; geo.quad([c.x - hw + 0.4, ya, za], [c.x + hw - 0.4, ya, za], [c.x + hw - 0.4, yb, zb], [c.x - hw + 0.4, yb, zb], DSTONE); }
    } else {
      // an old dam: a rough stone causeway with no rails, slick and broken along its edges
      geo.box(c.x - hw, DEPTH - 1, -RW - 2, c.x + hw, -0.35, RW + 2, DSTONE, { kind: 1, seed: 13 });
      for (let z = -RW - 1; z <= RW + 1; z += 1.6) { const s = R() < 0.5 ? -1 : 1; geo.blob(c.x + s * (hw + 0.2), -0.4 + R() * 0.3, z, 0.7 + R() * 0.5, 0.5, 0.7, DSTONE, R); }
      lamp(c.x, 1.5, -RW - 3, EMBER, 2, 1.2, 9);
    }
  }

  // ---- the wall, its towers, the gatehouse, the keep behind
  const gx = L.gate, gw = GATE_W;
  const wallSeg = (x0, x1) => {
    if (x1 - x0 < 0.5) return;
    geo.box(x0, -1, WALLZ, x1, WALL_H, WALLZ + WALL_T, STONE, { kind: 1, seed: 1 });
    for (let x = x0 + 0.6; x < x1 - 0.8; x += 2.2) geo.box(x, WALL_H, WALLZ - 0.1, x + 1.2, WALL_H + 1.3, WALLZ + 0.7, STONE, { kind: 1, seed: 2 });
    rects.push([x0, WALLZ, x1, WALLZ + WALL_T]);
  };
  wallSeg(-HALF - 40, gx - gw / 2); wallSeg(gx + gw / 2, HALF + 40);
  const tower = (x, w, h, z = WALLZ - 1.5) => {
    geo.box(x - w / 2, -1, z, x + w / 2, h, z + w, STONE, { kind: 4, seed: x * 0.1 });
    for (let k = 0; k < 4; k++) for (let t = -w / 2 + 0.5; t < w / 2 - 0.6; t += 1.9) {
      const a = [x + t, z], cx = [[x + t, z - 0.1], [x + w / 2 - 0.6, z + w / 2 + t], [x + t, z + w - 0.6], [x - w / 2 - 0.1, z + w / 2 + t]][k];
      void a; geo.box(cx[0], h, cx[1], cx[0] + (k % 2 ? 0.7 : 1.1), h + 1.3, cx[1] + (k % 2 ? 1.1 : 0.7), STONE, { kind: 1, seed: 4 });
    }
    rects.push([x - w / 2, z, x + w / 2, z + w]);
  };
  tower(gx - gw / 2 - 4, 8, 15); tower(gx + gw / 2 + 4, 8, 15);
  geo.box(gx - gw / 2, 6.5, WALLZ - 0.5, gx + gw / 2, 15, WALLZ + WALL_T, STONE, { kind: 1, seed: 7 });
  for (let x = -120; x <= 120; x += 42) if (Math.abs(x - gx) > 18) tower(x, 7, 13);
  for (let x = gx - 60; x <= gx + 60; x += 12) if (Math.abs(x - gx) > 9) brazier(x, WALL_H + 0.5, WALLZ + 0.9, 1);
  brazier(gx - gw / 2 - 4, 15.6, WALLZ + 2.5, 1.2); brazier(gx + gw / 2 + 4, 15.6, WALLZ + 2.5, 1.2);
  // the keep
  const kx = gx * 0.5, kz = 98;
  geo.box(kx - 13, -1, kz - 11, kx + 13, 24, kz + 11, STONE, { kind: 4, seed: 11 });
  for (const [dx, dz] of [[-13, -11], [13, -11], [-13, 11], [13, 11]]) { geo.lathe(kx + dx, kz + dz, [[-1, 4], [30, 4], [30, 4.6], [31.5, 4.6]], 10, STONE, { kind: 4, seed: dx }); geo.lathe(kx + dx, kz + dz, [[31.5, 4.8], [38, 0.2]], 10, ROOF); }
  for (let x = kx - 12; x < kx + 12; x += 2.3) geo.box(x, 24, kz - 11.2, x + 1.2, 25.3, kz - 10.4, STONE, { kind: 1, seed: 6 });
  lamp(kx, 27, kz - 12, PALE, 3, 1.6, 0);
  // yard: a few roofs and a well-lit court
  for (let k = 0; k < 9; k++) {
    const x = (R() - 0.5) * 200, z = 66 + R() * 50; if (Math.abs(x - kx) < 22 && z > 82) continue; if (Math.abs(x - gx) < 14) continue;
    const w = 6 + R() * 6, d = 5 + R() * 4, h = 3 + R() * 2.5;
    geo.box(x - w / 2, -0.5, z - d / 2, x + w / 2, h, z + d / 2, hex(0x6a5a48, 0.55), { kind: 4, seed: k });
    geo.quad([x - w / 2 - 0.6, h, z - d / 2 - 0.6], [x + w / 2 + 0.6, h, z - d / 2 - 0.6], [x + w / 2 + 0.6, h + d * 0.4, z], [x - w / 2 - 0.6, h + d * 0.4, z], ROOF);
    geo.quad([x + w / 2 + 0.6, h, z + d / 2 + 0.6], [x - w / 2 - 0.6, h, z + d / 2 + 0.6], [x - w / 2 - 0.6, h + d * 0.4, z], [x + w / 2 + 0.6, h + d * 0.4, z], ROOF);
  }
  brazier(gx - 8, 1.2, WALLZ + 9, 1.1); brazier(gx + 8, 1.2, WALLZ + 9, 1.1);

  // ---- the north bank: rocks, dead trees, the horde's camp fires on the ridge
  const ROCK = hex(0x6e675e, 0.75);
  const rock = (x, z, r) => { for (let k = 0; k < 7; k++) { const a = R() * 6.28, d = R() * r * 0.45; geo.blob(x + Math.cos(a) * d, r * 0.25, z + Math.sin(a) * d, r * (0.55 + R() * 0.3), r * (0.35 + R() * 0.25), r * (0.55 + R() * 0.3), ROCK, R); } discs.push([x, z, r * 0.85]); };
  for (const [x, z, r] of L.rocks) rock(x, z, r);
  const pine = (x, z, s) => {
    geo.lathe(x, z, [[-0.3, 0.3 * s], [6 * s, 0.12 * s]], 5, hex(0x2a1f18, 0.7));
    for (let k = 0; k < 3; k++) geo.lathe(x, z, [[(1.6 + k * 1.6) * s, (2.4 - k * 0.6) * s], [(3.6 + k * 1.6) * s, 0.05]], 7, hex([0x1b2a22, 0x203026, 0x18241e][k], 0.6));
  };
  for (let k = 0; k < 70; k++) { const x = (R() - 0.5) * 300, z = -HALF - 4 - R() * 60; pine(x, z, 1 + R() * 0.8); }
  for (let k = 0; k < 40; k++) { const s = R() < 0.5 ? -1 : 1, x = s * (HALF - 2 + R() * 30), z = -HALF + R() * (HALF + 40); if (z > -RW - 4 && z < RW + 4) continue; pine(x, z, 0.9 + R() * 0.8); }
  for (let k = 0; k < 14; k++) {
    const x = (R() - 0.5) * 240, z = -HALF - 10 - R() * 40;
    lamp(x, terrainY(x, z) + 1, z, k % 3 ? FIRE : EMBER, 5, 2.2, 13, 0.45);
    glow.lathe(x, z, [[terrainY(x, z), 0.8], [terrainY(x, z) + 1.4, 0.05]], 6, [FIRE[0] * 2, FIRE[1] * 1.6, FIRE[2]], { kind: 3 });
    for (let t = 0; t < 2; t++) { const tx = x + (R() - 0.5) * 14, tz = z - 4 - R() * 6, ty = terrainY(tx, tz); geo.lathe(tx, tz, [[ty - 0.5, 3], [ty + 3.6, 0.1]], 6, hex(0x3a3024, 0.5)); }
  }

  // ---------------------------------------------------------------- what can be walked on (1 m cells)
  const walk = new Uint8Array(H * H), slow = new Float32Array(H * H).fill(1);
  for (let j = 0; j < H; j++) for (let i = 0; i < H; i++) {
    const x = i - HALF + 0.5, z = j - HALF + 0.5, k = j * H + i;
    let ok = Math.abs(z) > RW + 0.8 && z < WALLZ;
    for (const c of L.crossings) if (Math.abs(x - c.x) < c.w / 2 - (c.kind === 'bridge' ? 0.9 : 0.4) && Math.abs(z) < RW + 2) { ok = true; if (c.kind !== 'bridge') slow[k] = 2.3; }
    if (Math.abs(x - gx) < gw / 2 - 0.6 && z >= WALLZ - 1 && z < WALLZ + WALL_T + 1) ok = true;
    if (Math.abs(x) > HALF - 3 || z < -HALF + 3) ok = false;
    walk[k] = ok ? 1 : 0;
  }
  for (const [x0, z0, x1, z1] of rects) for (let j = Math.max(0, Math.floor(z0 + HALF)); j <= Math.min(H - 1, Math.floor(z1 + HALF)); j++) for (let i = Math.max(0, Math.floor(x0 + HALF)); i <= Math.min(H - 1, Math.floor(x1 + HALF)); i++) {
    const x = i - HALF + 0.5; if (Math.abs(x - gx) < gw / 2 - 0.6 && j - HALF + 0.5 < WALLZ + WALL_T + 1) continue; walk[j * H + i] = 0;
  }
  for (const [cx, cz, r] of discs) for (let j = Math.max(0, Math.floor(cz - r + HALF)); j <= Math.min(H - 1, Math.floor(cz + r + HALF)); j++) for (let i = Math.max(0, Math.floor(cx - r + HALF)); i <= Math.min(H - 1, Math.floor(cx + r + HALF)); i++) if (Math.hypot(i - HALF + 0.5 - cx, j - HALF + 0.5 - cz) < r) walk[j * H + i] = 0;
  const sdf = new Float32Array(H * H);
  for (let k = 0; k < H * H; k++) sdf[k] = walk[k] ? 99 : 0;
  const relax = (k, o, w) => { const v = sdf[o] + w; if (v < sdf[k]) sdf[k] = v; };
  for (let j = 1; j < H - 1; j++) for (let i = 1; i < H - 1; i++) { const k = j * H + i; relax(k, k - 1, 1); relax(k, k - H, 1); relax(k, k - H - 1, 1.414); relax(k, k - H + 1, 1.414); }
  for (let j = H - 2; j > 0; j--) for (let i = H - 2; i > 0; i--) { const k = j * H + i; relax(k, k + 1, 1); relax(k, k + H, 1); relax(k, k + H + 1, 1.414); relax(k, k + H - 1, 1.414); }
  for (let k = 0; k < H * H; k++) sdf[k] = Math.min(8, sdf[k] - 0.5);

  // coarse cells
  const cw = new Uint8Array(G * G), cslow = new Float32Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const a = (j * 2) * H + i * 2, n = walk[a] + walk[a + 1] + walk[a + H] + walk[a + H + 1];
    cw[j * G + i] = n >= 2 ? 1 : 0; cslow[j * G + i] = Math.max(slow[a], slow[a + 1], slow[a + H], slow[a + H + 1]);
  }
  // the goal: the gate passage
  const goal = new Uint8Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const x = i * CELL - HALF + 1, z = j * CELL - HALF + 1; if (cw[j * G + i] && Math.abs(x - gx) < gw / 2 && z > WALLZ + 1) goal[j * G + i] = 1; }

  // distances by fast sweeping, weighted by how slow the ground is
  const phi = new Float32Array(G * G), BIG = 1e4;
  for (let k = 0; k < G * G; k++) phi[k] = goal[k] ? 0 : BIG;
  for (let it = 0; it < 16; it++) {
    let change = 0;
    for (const [sj, si] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) for (let jj = 0; jj < G; jj++) {
      const j = sj > 0 ? jj : G - 1 - jj;
      for (let ii = 0; ii < G; ii++) {
        const i = si > 0 ? ii : G - 1 - ii, k = j * G + i;
        if (!cw[k] || goal[k]) continue;
        const f = cslow[k];
        const a = Math.min(i > 0 ? phi[k - 1] : BIG, i < G - 1 ? phi[k + 1] : BIG), b = Math.min(j > 0 ? phi[k - G] : BIG, j < G - 1 ? phi[k + G] : BIG);
        if (a >= BIG && b >= BIG) continue;
        const d = Math.abs(a - b) >= f ? Math.min(a, b) + f : (a + b + Math.sqrt(2 * f * f - (a - b) * (a - b))) / 2;
        if (d < phi[k] - 1e-4) { change = Math.max(change, phi[k] >= BIG ? 1 : phi[k] - d); phi[k] = d; }
      }
    }
    if (change < 0.01) break;
  }
  const fstat = new Float32Array(G * G);
  for (let k = 0; k < G * G; k++) fstat[k] = !cw[k] ? -1 : goal[k] ? 0 : cslow[k];

  // braziers' light on the ground
  const light = new Float32Array(G * G * 4);
  for (const [x, y, z, r, g, b, , reach] of lamps) {
    if (!reach) continue;
    const s2 = (reach * 0.3) ** 2 + (y - 1.0) ** 2 * 0.45, rc = Math.ceil(reach / CELL);
    const ci = Math.floor((x + HALF) / CELL), cj = Math.floor((z + HALF) / CELL);
    for (let j = Math.max(0, cj - rc); j <= Math.min(G - 1, cj + rc); j++) for (let i = Math.max(0, ci - rc); i <= Math.min(G - 1, ci + rc); i++) {
      const dx = i * CELL - HALF + 1 - x, dz = j * CELL - HALF + 1 - z, d2 = dx * dx + dz * dz; if (d2 > reach * reach) continue;
      const w = 1 / (1 + d2 / s2) ** 1.3 * (1 - d2 / (reach * reach)) ** 2 * 0.32, k = (j * G + i) * 4;
      light[k] += r * w; light[k + 1] += g * w; light[k + 2] += b * w;
    }
  }
  // the spawn ground: a band along the north edge
  return { geo: geo.arrays(), glow: glow.arrays(), lamps, walk, slow, sdf, cw, goal, phi, fstat, light, gate: gx, keep: [kx, kz] };
}

// where in the wall-top a thing can stand, and the killing ground
export const onWall = (z) => z > WALLZ - 1 && z < WALLZ + WALL_T + 1;
export const inYard = (z) => z > WALLZ + WALL_T + 3 && z < HALF - 4;
