// Tansy, the hedgehog tinker. 16x16 frames, authored pixel by pixel after references/gen/hero-sheet.png.
// Light from the top-left. Spines: russet ramp with eggshell tips; face mask: cream; scarf: teal.
// 3 views (down, right, up); left is right mirrored. Walk = 4 frames: bodies bob 1 px over alternating feet.
// Squash / stretch frames are made by removing / doubling whole pixel rows and columns (volume kept), never
// by scaling, so every frame stays on the pixel grid. The scarf tail is drawn live in game.js (follow-through).
import { P } from '../palette.js?v=2';
import { Bmp, grid, ellipse } from '../pix.js?v=2';

const K = {
  k: P.ink, 1: P.russet[0], 2: P.russet[1], 3: P.russet[2], 4: P.russet[3], e: P.egg,
  f: P.cream[1], F: P.cream[0], p: P.red[3], t: P.teal[1], T: P.teal[0], l: P.teal[2], B: P.bark[2],
};

// Chibi proportions, as in Zelda and Mina: the head is 12 of 16 rows (75%), eyes big and set low in the face,
// the body a small nub under it and tiny feet. Body rows 0..13; feet rows 14..15 come from FEET.
const TOP = [
  '....k.k..k.k....',
  '..k.kek..kek.k..',
  '.kek33e33e33kek.',
  'ke3343e44e3433ek',
];
const DOWN = [...TOP,
  'k3e3Ff3333fF3e3k',
  'k32FffF22FffF23k',
  'k2ffffffffffff2k',
  'k1ffekffffekff1k',
  'k1ffkkffffkkff1k',
  'k1pfkkffffkkfp1k',
  'k11FfffkkfffF11k',
  '.k11FFFFFFFF11k.',
  '..kkTtllttTTkk..',
  '..k2kfBffFTk2k..',
];
const DOWN_BLINK = DOWN.map((r, y) => y === 7 || y === 8 ? 'k1ffffffffffff1k' : r);
const UP = [...TOP,
  'k3e3343ee3433e3k',
  'k32e23433432e23k',
  'k2e2323ee3232e2k',
  'k12e23233232e21k',
  'k1232e2332e2321k',
  'k12123222232121k',
  'k11212122121211k',
  '.k111111111111k.',
  '..kkTtlTTltTkk..',
  '..k2k1BTT1Tk2k..',
];
const SIDE = [
  '...k.k.k........',
  '..kek3kek.k.....',
  '.ke33e3e33kFk...',
  'ke3343e433kfFk..',
  'k343e3443Fffffk.',
  'k3e2322Fffekffk.',
  'k2e2321fffkkfffk',
  'k22321pffkkfffkk',
  'k12121Fffffffkk.',
  'k1212FFffffFk...',
  '.k1121FFFFFk....',
  '..kk1111kkk.....',
  '...kTtllTk......',
  '..kBBkFFk.......',
];
const SIDE_BLINK = SIDE.map((r, y) => y === 5 ? 'k3e2322Fffffffk.' : y === 6 ? 'k2e2321ffffffffk' : r);

const FEET = {
  down: [['....k11kk11k....', '.....kk..kk.....'],   // stand / passing
         ['....k11k.kk.....', '.....kk.........'],   // left foot down
         ['.....kk.k11k....', '..........kk....']],  // right foot down
  side: [['....k1kk1k......', '.....k..k.......'],
         ['...k1k..k1k.....', '....k....k......'],
         ['.....k1k1k......', '......kk........']],
};

function frame(body, feet, bob) {
  const b = new Bmp(16, 16);
  b.blit(grid(feet, K), 0, 14);
  b.blit(grid(body, K), 0, bob);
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
  for (const [dir, body, feet] of [['down', DOWN, FEET.down], ['up', UP, FEET.down], ['right', SIDE, FEET.side]]) {
    // walk: contact L (body up), passing (squashed 1 px: weight down), contact R, passing
    const pass = squash(frame(body, feet[0], 0), 1, 11);
    out[dir] = [frame(body, feet[0], 0), frame(body, feet[1], -1), pass, frame(body, feet[2], -1), pass];
  }
  out.left = out.right.map(f => f.flipX());
  out.blink = { down: frame(DOWN_BLINK, FEET.down[0], 0), up: out.up[0], right: frame(SIDE_BLINK, FEET.side[0], 0) };
  out.blink.left = out.blink.right.flipX();
  // attack: anticipation pose (lean back, 1 px squash) then strike pose (lean in, stance wide)
  out.windup = { down: squash(frame(DOWN, FEET.down[0], 0), 1), up: squash(frame(UP, FEET.down[0], 0), 1), right: squash(frame(SIDE, FEET.side[0], 0), 1) };
  out.windup.left = out.windup.right.flipX();
  out.strike = { down: frame(DOWN, FEET.down[0], 1), up: frame(UP, FEET.down[0], -1), right: frame(SIDE, FEET.side[1], 0) };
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
    ellipse(b, 8, 8, 6.2, 6.2, (x, y, nx, ny) => {
      const l = nx * 0.7 + ny * 0.7;
      return l < -0.55 ? P.russet[3] : l < -0.05 ? P.russet[2] : l < 0.55 ? P.russet[1] : P.russet[0];
    });
    for (const [r, n, off] of [[2.6, 5, 0], [4.8, 8, 0.4]]) for (let s = 0; s < n; s++) {
      const a = (s / n) * Math.PI * 2 + off + f * (Math.PI / 2) / (n / 2);
      const x = Math.floor(8 + Math.cos(a) * r), y = Math.floor(8 + Math.sin(a) * r);
      b.set(x, y, P.egg);
      b.set(x + 1, y + 1, P.russet[0]);   // tip casts a 1 px shadow down-right
    }
    for (let s = 0; s < 8; s++) {
      const a = s * Math.PI / 4 + f * Math.PI / 8, x = Math.floor(8 + Math.cos(a) * 7.1), y = Math.floor(8 + Math.sin(a) * 7.1);
      b.set(x, y, P.russet[1]);
    }
    frames.push(b.outline());
  }
  return frames;
}

export const HERO = build();
