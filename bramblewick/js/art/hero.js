// Tansy, the hedgehog tinker. 16x20 frames (roll: 16x16), authored pixel by pixel after references/gen/hero-sheet.png.
// Light from the top-left. Spines: russet ramp with eggshell tips; face mask: cream; scarf: teal.
// 3 views (down, right, up); left is right mirrored. Walk = 4 frames: alternating legs, a 1 px dip on the passing beat.
// Squash / stretch frames are made by removing / doubling whole pixel rows and columns (volume kept), never
// by scaling, so every frame stays on the pixel grid. The scarf tail is drawn live in game.js (follow-through).
import { P } from '../palette.js?v=10';
import { Bmp, grid, ellipse } from '../pix.js?v=10';

// Four colours plus black, as Link and Mina use: spine shade, spine light, face cream, scarf teal. The grids keep
// their finer letters (they document intent), but they all collapse onto these four.
const SPINE = P.russet[1], SPINE_L = P.russet[2], FACE = P.cream[1], SCARF = P.teal[2];
const K = {
  b: SPINE, k: P.ink, 1: SPINE, 2: SPINE, 3: SPINE_L, 4: SPINE_L, e: FACE,
  f: FACE, F: FACE, p: FACE, t: SCARF, T: SCARF, l: SCARF, B: SPINE,
};

// Chibi proportions, as in Zelda GBC and Mina: a 16x20 frame with an 11-row head (55%), big low-set eyes,
// and a real 9-row body under it, not a nub: scarf, round cream belly, arms with hands, satchel on a strap,
// and stubby two-tone legs with feet. Body rows 0..16; legs rows 17..19 come from LEGS (they animate).
const mirror = half => half.map(r => r + [...r].reverse().join(''));
const HEAD_DOWN = [
  ...mirror(['.....k.k', '..k.kek3', '.kek3e33', 'ke343e34', 'k34kk343', 'k3kFFk2f']),
  'k21kffffffffk12k',
  'k1ffekffffekff1k',
  'k1ffkkffffkkff1k',
  'k1pfkkfkkfkkfp1k',
  '.k11FffffffF11k.',
];
const BODY_DOWN = mirror(['.kkTtlll', 'k2kTTttt', 'k2kfffff', 'kfkFffff', '.kk2Ffff', '..k21FFF']);
// satchel strap from the left shoulder to the bag on the right hip
const strap = (rows, px, bag) => {
  const r = rows.map(x => [...x]);
  for (const [x, y] of px) r[y][x] = 'B';
  for (const [x, y, c] of bag) r[y][x] = c;
  return r.map(x => x.join(''));
};
const BAG_R = [[10, 14, 'k'], [11, 14, 'B'], [12, 14, 'B'], [13, 14, 'k'], [10, 15, 'k'], [11, 15, 'b'], [12, 15, 'B'], [13, 15, 'k'], [10, 16, 'k'], [11, 16, 'k'], [12, 16, 'k'], [13, 16, 'k']];
const DOWN = strap([...HEAD_DOWN, ...BODY_DOWN], [[5, 13], [6, 13], [7, 14], [8, 14], [9, 15]], BAG_R);
const DOWN_BLINK = DOWN.map((r, y) => y === 7 ? 'k1ffffffffffff1k' : y === 9 ? 'k1pffffkkffffp1k' : r);
const UP = strap([
  ...mirror(['.....k.k', '..k.kek3', '.kek3e33', 'ke343e34', 'k34kk343', 'k3k12k3e', 'k2e2k232', 'k12e2323', 'k1232e32', 'k12123e2', '.k112121']),
  ...mirror(['.kkTtTTt', 'k2kTTTTT', 'k2k2e232', 'kfk12e21', '.kk2121e', '..k11111']),
], [[10, 13], [9, 13], [8, 14], [7, 14], [6, 15]], BAG_R.map(([x, y, c]) => [15 - x, y, c]));
const SIDE = [
  '...k.k.k........',
  '..kek3kek.k.....',
  '.ke33e3e33kek...',
  'ke3343e4334kkk..',
  'k343e344e3kFFk..',
  'k3e3343e3kFfffk.',
  'k2e2343Fffffffk.',
  'k2e232Ffffekfffk',
  'k1232Fffffkkffkk',
  'k1212Fffffkkpffk',
  '.k1212FFfffffFk.',
  '..kk1TtllttTk...',
  '..k21kTTTTkffk..',
  '.k212kBBkfffk...',
  '.k121kBbkFffk...',
  '..k11kkkFFFk....',
  '...k111FFFk.....',
];
const SIDE_BLINK = SIDE.map((r, y) => y === 7 ? 'k2e232Fffffffffk' : r);

const LEGS = {
  down: [['...kBBk..kBBk...', '..kBBbk..kbBBk..', '..kkkkk..kkkkk..'],   // stand / passing
         ['...kBBk..kBBk...', '..kBBbk..kkkk...', '..kkkkk.........'],   // left foot down, right lifted
         ['...kBBk..kBBk...', '...kkkk..kbBBk..', '.........kkkkk..']],  // right foot down
  side: [['....kBBkBBk.....', '...kBBkkBBbk....', '...kkkk.kkkk....'],
         ['...kBBk.kBBk....', '..kBBk...kBBk...', '..kkk.....kkk...'],   // stride
         ['.....kBBBk......', '.....kBBbk......', '.....kkkkk......']],  // legs passing
};

function frame(body, legs, bob) {
  const b = new Bmp(16, 20), g = grid(body, K);
  b.blit(grid(legs, K), 0, 17);
  b.blit(g, 0, bob);
  if (bob < 0) for (let x = 0; x < 16; x++) { const h = g.hex(x, g.h - 1); if (h) b.set(x, 16, h); }   // no gap above the legs
  return b;
}

// Squash: drop `n` rows at row `at` (everything above slides down), then widen by doubling the centre column
// n times so the mass reads the same. Stretch is the inverse. Bottom row (feet) stays planted.
export function squash(b, n, at = 6) {
  if (!n) return b;
  const rows = new Bmp(b.w, b.h), out = new Bmp(b.w, b.h), cx = b.w >> 1, m = Math.abs(n);
  for (let y = 0; y < b.h; y++) {
    const sy = n > 0
      ? (y >= at + n ? y : y >= n ? y - n : -1)              // drop n rows at `at`, top slides down
      : (y > at ? y : y >= at - m ? at : y + m);             // double row `at`, top slides up
    if (sy >= 0) for (let x = 0; x < b.w; x++) { const h = b.hex(x, sy); if (h) rows.set(x, y, h); }
  }
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const sx = x >= cx ? x : n > 0 ? Math.min(x + m, cx - 1) : x - m;   // widen / narrow the left half
    const h = sx >= 0 ? rows.hex(sx, y) : null; if (h) out.set(x, y, h);
  }
  return out;
}

// frames[dir][i]: dir in down/up/right/left; i = 0 stand, 1..4 walk
function build() {
  const out = {};
  for (const [dir, body, feet] of [['down', DOWN, LEGS.down], ['up', UP, LEGS.down], ['right', SIDE, LEGS.side]]) {
    // walk: contact L (body up), passing (squashed 1 px: weight down), contact R, passing
    const pass = squash(frame(body, feet[0], 0), 1, 13);
    out[dir] = [frame(body, feet[0], 0), frame(body, feet[1], -1), pass, frame(body, feet[2], -1), pass];
  }
  out.left = out.right.map(f => f.flipX());
  out.blink = { down: frame(DOWN_BLINK, LEGS.down[0], 0), up: out.up[0], right: frame(SIDE_BLINK, LEGS.side[0], 0) };
  out.blink.left = out.blink.right.flipX();
  // attack: anticipation pose (lean back, 1 px squash) then strike pose (lean in, stance wide)
  out.windup = { down: squash(frame(DOWN, LEGS.down[0], 0), 1), up: squash(frame(UP, LEGS.down[0], 0), 1), right: squash(frame(SIDE, LEGS.side[0], 0), 1) };
  out.windup.left = out.windup.right.flipX();
  out.strike = { down: frame(DOWN, LEGS.down[0], 1), up: frame(UP, LEGS.down[0], -1), right: frame(SIDE, LEGS.side[1], 0) };
  out.strike.left = out.strike.right.flipX();
  // idle breath: 1 px squash on the exhale
  out.breath = { down: squash(out.down[0], 1), up: squash(out.up[0], 1), right: squash(out.right[0], 1) };
  out.breath.left = out.breath.right.flipX();
  out.roll = rollFrames();
  out.curl = squash(out.roll[0], 2, 8);    // squash going into / out of the roll
  return out;
}

// Curled ball, 14x14 with spikes; four turns. Body shaded top-left to bottom-right in hard bands, eggshell
// spine tips on two rings that rotate with the frame.
function rollFrames() {
  const frames = [];
  for (let f = 0; f < 4; f++) {
    const b = new Bmp(16, 16);
    ellipse(b, 8, 8, 6.2, 6.2, (x, y, nx, ny) => nx * 0.7 + ny * 0.7 < 0 ? SPINE_L : SPINE);
    for (const [r, n, off] of [[2.6, 5, 0], [4.8, 8, 0.4]]) for (let s = 0; s < n; s++) {
      const a = (s / n) * Math.PI * 2 + off + f * (Math.PI / 2) / (n / 2);
      const x = Math.floor(8 + Math.cos(a) * r), y = Math.floor(8 + Math.sin(a) * r);
      b.set(x, y, FACE);
      b.set(x + 1, y + 1, SPINE);   // tip casts a 1 px shadow down-right
    }
    for (let s = 0; s < 8; s++) {
      const a = s * Math.PI / 4 + f * Math.PI / 8, x = Math.floor(8 + Math.cos(a) * 7.1), y = Math.floor(8 + Math.sin(a) * 7.1);
      b.set(x, y, SPINE);
    }
    frames.push(b.outline());
  }
  return frames;
}

export const HERO = build();
