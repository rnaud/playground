// GBC tile set, built the way Link's Awakening DX / Oracle screens are (user references: two LA DX overworld
// shots, two Mina shots). Every tile is a 16x16 metatile with at most 4 colours plus the black outline:
// light sand ground, bright grass patches with scalloped dark edges, chunky round trees on wide tan roots,
// regular wave patterns on water, banded cliffs. Shapes are designed, then drawn with code.
import { Bmp, hash, ellipse } from '../pix.js?v=11';

export const C = {
  k: '#181010',
  sand: ['#f8e8a8', '#e8cc78', '#c8a050'],                   // base, tuft, speck
  grass: ['#b0e060', '#70b830', '#2c7818'],                  // fill, tuft, edge line
  leaf: ['#205810', '#48a020', '#88d040', '#c8f070'],         // tree / bush: dark, mid, light, highlight
  fall: ['#702808', '#c05818', '#f0a030', '#f8d870'],         // autumn crown
  root: ['#905018', '#d09048', '#f8d090'],                    // tan roots
  water: ['#1858c0', '#3898f8', '#f0f8ff'],                   // deep line, body, wave
  cliff: ['#703810', '#b87030', '#e8b060'],
  wood: ['#784818', '#c88838', '#f8c878'],
  stone: ['#585868', '#a0a0b0', '#e8e8f0'],
  flower: ['#f8f8f8', '#f8d030', '#e06018'],
  hud: ['#f8e0b0', '#181010'],
};
const K = C.k;

// ---- ground ----
// sand: flat light base with a few small tufts on a regular lattice (LA's sand has sparse green sprigs)
export function sand(tx, ty) {
  const b = new Bmp(16, 16); b.rect(0, 0, 16, 16, C.sand[0]);
  if (hash(tx, ty, 1) < 0.35) { const x = (tx + ty) & 1 ? 3 : 10, y = (tx & 1) ? 4 : 10; tuftW(b, x, y, C.grass[1]); }
  return b;
}
// the LA tuft: a small "w" of three blades
function tuftW(b, x, y, c) { for (const [dx, dy] of [[0, 0], [0, 1], [1, 2], [2, 1], [3, 2], [4, 0], [4, 1]]) b.set(x + dx, y + dy, c); }

// grass patch tile: bright fill with two tufts on a fixed lattice; where a neighbour is sand the edge is a
// scalloped dark line (8 px period, as in LA), so patches read as soft blobs drawn on the sand.
// nb: { n, e, s, w, ne, nw, se, sw } true when that neighbour is grass
export function grass(tx, ty, nb) {
  const b = new Bmp(16, 16), G = C.grass;
  const sc = i => [3, 2, 1, 1, 1, 2, 3, 3][((i % 8) + 8) % 8];   // scallop depth by position along the edge
  const inside = (x, y) => {
    if (!nb.n && y < sc(x + tx * 16)) return false;
    if (!nb.s && 15 - y < sc(x + tx * 16 + 4)) return false;
    if (!nb.w && x < sc(y + ty * 16)) return false;
    if (!nb.e && 15 - x < sc(y + ty * 16 + 4)) return false;
    // inner corners: diagonal sand while both sides are grass
    const corner = (cx, cy) => Math.hypot(x - cx, y - cy) < 3.2;
    if (nb.n && nb.w && !nb.nw && corner(0, 0)) return false;
    if (nb.n && nb.e && !nb.ne && corner(15, 0)) return false;
    if (nb.s && nb.w && !nb.sw && corner(0, 15)) return false;
    if (nb.s && nb.e && !nb.se && corner(15, 15)) return false;
    return true;
  };
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (!inside(x, y)) { b.set(x, y, C.sand[0]); continue; }
    const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
    b.set(x, y, edge ? G[2] : G[0]);
  }
  for (const [x, y] of ((tx + ty) & 1 ? [[2, 4], [9, 11]] : [[9, 3], [3, 10]])) {
    if (inside(x, y) && inside(x + 4, y + 2) && inside(x, y - 1)) tuftW(b, x, y, G[1]);
  }
  return b;
}

export function flowers(tx, ty, nb, f = 0) {   // a grass tile with two little flowers that bob on 2 frames
  const b = grass(tx, ty, nb);
  for (const [x, y] of [[4, 4], [11, 10]]) {
    const o = f && x === 4 ? 1 : 0;
    for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) b.set(x + dx, y + dy - o, C.flower[0]);
    b.set(x, y - o, C.flower[1]); b.set(x, y + 2, C.grass[2]); b.set(x - 1, y + 3, C.grass[2]); b.set(x + 1, y + 3, C.grass[2]);
  }
  return b;
}

// water: bright body with a regular pattern of white wave strokes that shifts on 4 frames (LA)
export function water(tx, ty, f = 0, nb) {
  const b = new Bmp(16, 16), W = C.water; b.rect(0, 0, 16, 16, W[1]);
  for (let row = 0; row < 4; row++) for (let i = 0; i < 2; i++) {
    const x0 = ((i * 8 + (row % 2) * 4 + f * 2) % 16), y0 = row * 4 + 1;
    for (const [dx, dy] of [[0, 1], [1, 0], [2, 0], [3, 1], [4, 1], [5, 0]]) b.set((x0 + dx) % 16, y0 + dy, W[2]);
  }
  if (nb) {   // a dark bank line where water meets land (top and left get the thick shadow)
    if (!nb.n) for (let x = 0; x < 16; x++) { b.set(x, 0, K); b.set(x, 1, W[0]); b.set(x, 2, W[0]); }
    if (!nb.w) for (let y = 0; y < 16; y++) { b.set(0, y, K); b.set(1, y, W[0]); }
    if (!nb.e) for (let y = 0; y < 16; y++) b.set(15, y, K);
    if (!nb.s) for (let x = 0; x < 16; x++) b.set(x, 15, K);
  }
  return b;
}

// cliff face (LA ledges): a lit lip on the top tile, then rounded vertical rock ribs, 4 px wide with a light
// left edge, a mid body and a dark right edge, offset by 2 px every 8 rows so the face reads as stacked rock
export function cliff(tx, top) {
  const b = new Bmp(16, 16), Q = C.cliff;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (top && y < 4) { b.set(x, y, y === 3 ? K : y === 0 ? Q[1] : Q[2]); continue; }
    const band = Math.floor((y + (top ? 4 : 0)) / 8), rx = (x + band * 2) & 3;
    const ry = (y + (top ? 4 : 0)) & 7;
    b.set(x, y, ry === 7 ? K : rx === 3 ? K : rx === 0 ? Q[2] : ry === 6 || rx === 2 ? Q[0] : Q[1]);
  }
  return b;
}

// ---- objects ----
// LA tree, 32x32 (2x2 metatiles): a chunky crown with a bumpy top, light-to-dark bands with a scalloped
// boundary, inner dark drips, sitting on a wide tan skirt of roots split into lobes.
export function tree(pal = C.leaf) {
  const b = new Bmp(32, 32), L = pal, R = C.root;
  // roots: a trapezoid from the trunk out to the full width at the bottom, split into four lobes
  for (let y = 18; y < 31; y++) {
    const t = (y - 18) / 12, x0 = Math.round(10 - t * 9), x1 = Math.round(21 + t * 9);
    for (let x = x0; x <= x1; x++) {
      const u = x - 16, lobe = Math.abs(u) < 1 + t * 2 ? 0 : 1;
      const div = [-9, -3, 3, 9].some(d => Math.abs(u - d * t) < 0.6 && y > 22);
      b.set(x, y, div ? R[0] : x < 16 ? R[2] : R[1]);
      if (y === 30 || (y > 26 && (x === x0 || x === x1))) b.set(x, y, R[0]);
    }
  }
  // crown silhouette
  const top = x => 2 + [3, 2, 1, 1, 0, 0, 1, 2, 1, 0, 0, 1, 2, 2, 3, 4][Math.floor(Math.abs(x - 15.5))] * 0 + (Math.abs(x - 15.5) > 12 ? 4 : Math.abs(x - 15.5) > 9 ? 2 : 0) + ((x >> 2) % 2 ? 1 : 0);
  const bot = x => 20 + ((x % 8) >= 2 && (x % 8) <= 5 ? 2 : 0) - (Math.abs(x - 15.5) > 13 ? 3 : 0);
  for (let x = 1; x < 31; x++) for (let y = top(x); y < bot(x); y++) {
    const wave = 11 + Math.round(Math.sin(x * Math.PI / 4) * 1.5), wave2 = 16 + Math.round(Math.sin(x * Math.PI / 4 + 2) * 1.5);
    let c = y < wave ? L[2] : y < wave2 ? L[1] : L[0];
    if (y === wave || y === wave2) c = y === wave ? L[1] : L[0];
    b.set(x, y, c);
  }
  // highlights: two cloud-shaped light blobs in the top band, light from the top-left
  for (const [cx, cy, rx, ry] of [[10, 6, 5, 2.4], [20, 5, 4, 2], [7, 9, 2.5, 1.2]]) ellipse(b, cx, cy, rx, ry, () => L[3]);
  // dark drips hanging from the band boundary
  for (let x = 3; x < 29; x += 4) { const y = 12 + Math.round(Math.sin(x * Math.PI / 4) * 1.5); b.set(x, y + 1, L[0]); b.set(x, y + 2, L[0]); }
  return b.outline(K);
}

export function bush(pal = C.leaf) {   // round 1-tile bush, banded like the tree
  const b = new Bmp(16, 16), L = pal;
  ellipse(b, 8, 8.5, 7, 6.2, (x, y, nx, ny) => ny > 0.35 ? L[0] : ny > -0.2 ? L[1] : L[2]);
  ellipse(b, 6, 5, 2.6, 1.4, () => L[3]);
  for (const x of [4, 8, 12]) b.set(x, 9, L[0]);
  return b.outline(K);
}

export function rock() {
  const b = new Bmp(16, 16), S = C.stone;
  ellipse(b, 8, 9, 7, 5.5, (x, y, nx, ny) => nx * 0.6 + ny * 0.8 > 0.35 ? S[0] : nx * 0.6 + ny * 0.8 > -0.4 ? S[1] : S[2]);
  for (const [x, y] of [[7, 7], [8, 8], [8, 9], [9, 10]]) b.set(x, y, S[0]);
  return b.outline(K);
}

export function stump() {   // a cut log end standing up (LA's pegs): rings on top, bark below
  const b = new Bmp(16, 16), W = C.wood;
  for (const ox of [2, 9]) {
    for (let y = 5; y < 15; y++) for (let x = ox; x < ox + 5; x++) b.set(x, y, x === ox ? W[2] : x === ox + 4 ? W[0] : W[1]);
    ellipse(b, ox + 2, 4.5, 2.5, 1.6, (x, y, nx, ny) => Math.hypot(nx, ny) > 0.6 ? W[1] : W[2]);
  }
  return b.outline(K);
}

export function sign() {
  const b = new Bmp(16, 16), W = C.wood;
  b.rect(2, 3, 12, 7, W[1]); b.rect(2, 3, 12, 1, W[2]); b.rect(2, 9, 12, 1, W[0]);
  for (const [x, y] of [[4, 5], [5, 5], [7, 5], [9, 5], [10, 5], [5, 7], [6, 7], [8, 7], [10, 7]]) b.set(x, y, W[0]);
  b.rect(7, 10, 2, 5, W[1]); b.set(7, 10, W[0]);
  return b.outline(K);
}

export function fence() {
  const b = new Bmp(16, 16), W = C.wood;
  for (const x of [1, 12]) b.rect(x, 3, 3, 12, W[1]), b.rect(x, 3, 1, 12, W[2]);
  for (const y of [6, 10]) b.rect(0, y, 16, 2, W[1]), b.rect(0, y, 16, 1, W[2]);
  return b.outline(K);
}

// Tansy's burrow in LA's house construction: a mound roof of thatch bands over a round door
export function burrow() {
  const b = new Bmp(48, 32), Q = C.cliff, W = C.wood;
  ellipse(b, 24, 30, 23, 27, (x, y, nx, ny) => {
    if (y > 30 || y < 3) return null;
    const band = Math.floor((y - 3) / 5);
    return (y - 3) % 5 === 4 ? Q[0] : band % 2 ? Q[1] : Q[2];
  });
  for (let x = 2; x < 46; x++) b.set(x, 30, K);
  ellipse(b, 24, 26, 6, 7, (x, y, nx, ny) => y > 29 ? null : Math.hypot(nx, ny) > 0.82 ? K : x % 3 === 0 ? W[0] : W[1]);
  for (let y = 26; y < 30; y++) { b.set(18, y, K); b.set(30, y, K); for (let x = 19; x < 30; x++) b.set(x, y, x % 3 === 0 ? W[0] : W[1]); }
  b.set(27, 27, C.flower[1]);
  ellipse(b, 36, 17, 2.5, 2.5, (x, y, nx, ny) => Math.hypot(nx, ny) > 0.7 ? K : C.flower[1]);
  return b.outline(K);
}

// fen touches in the same construction
export function cattails() {   // LA's tall-grass tile, fen style: blades with brown cattail heads
  const b = new Bmp(16, 16), G = C.grass, W = C.wood;
  for (const [x, h] of [[2, 9], [5, 13], [8, 10], [11, 14], [13, 8]]) {
    for (let y = 15; y > 15 - h; y--) b.set(x, y, y > 11 ? G[2] : G[1]);
    if (h > 9) { b.rect(x - 1, 15 - h, 3, 4, W[1]); b.set(x - 1, 15 - h, W[2]); b.set(x, 14 - h, G[1]); }
  }
  for (const [x, y] of [[3, 13], [4, 12], [9, 13], [10, 12], [12, 12], [6, 14]]) b.set(x, y, G[0]);
  return b.outline(K);
}
export function lily() {   // a lily pad with a notch, sitting on the water
  const b = new Bmp(16, 16), L = C.leaf;
  ellipse(b, 8, 9, 6, 4, (x, y, nx, ny) => (nx > 0 && Math.abs(ny) < 0.25) ? null : ny > 0.3 ? L[1] : L[2]);
  b.set(6, 7, C.flower[0]); b.set(7, 6, C.flower[0]); b.set(8, 7, C.flower[0]); b.set(7, 7, C.flower[1]);
  return b.outline(K);
}
