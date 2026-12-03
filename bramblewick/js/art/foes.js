// Enemies, authored pixel by pixel after references/gen/enemies.png. 16x16 unless noted.
// Each has an anticipation frame (the tell before it acts), so the player can read and react.
import { P } from '../palette.js?v=10';
import { Bmp, grid, ellipse } from '../pix.js?v=10';
import { squash } from './hero.js?v=10';

const k = P.ink;

// Toadstool: hops at you. Frames: stand, crouch (tell), air (stretched), land (squashed).
const TOAD_K = { k, 1: P.water[1], 2: P.water[2], 3: P.water[3], e: P.egg, f: P.cream[1], F: P.cream[0], r: P.water[0] };   // blue caps: red is Tansy's alone
const TOAD = [          // 16x18: cap and face are the head (12 rows), then a stubby torso with arms, legs and feet
  '.....kkkkkk.....',
  '...kk3ee222kk...',
  '..k33ee2222e2k..',
  '.k32ee2222ee21k.',
  '.k32222ee22211k.',
  'k22222ee2222111k',
  'k11111111111111k',
  '.kkFffffffffFkk.',
  '..kFfekffekfFk..',
  '..kFfkkffkkfFk..',
  '..kFfffkkfffFk..',
  '...kFFFFFFFFk...',
  '..kFkFffffFkFk..',
  '..kfkFffffFkfk..',
  '...kkFFFFFFkk...',
  '...kFk....kFk...',
  '..kFFFk..kFFFk..',
  '..kkkkk..kkkkk..',
];
const toad = grid(TOAD, TOAD_K);
// idle: a 4-beat breath (stand, settle, stand, rise); jump: crouch tell, stretched rise, stretched fall, big impact squash, recover
export const TOADSTOOL = { stand: toad, crouch: squash(toad, 2, 11), air: squash(toad, -2, 11), fall: squash(toad, -1, 11), impact: squash(toad, 3, 11), land: squash(toad, 1, 11),
  idle: [toad, squash(toad, 1, 11), toad, squash(toad, -1, 11)] };

// Candle wisp: floats, flares its flame (tell) and spits an ember.
const WISP_K = { k, 1: P.flame[0], 2: P.flame[1], 3: P.flame[2], 4: P.flame[3], e: P.egg, f: P.cream[1], F: P.cream[0], r: P.red[2] };
const WISP_BODY = [
  '.....kkkkkk.....',
  '...keefffffFk...',
  '...kfkkffkkFk...',
  '...kfrrffrrFk...',
  '...kefffffFFk...',
  '..kefffkkfFFFk..',
  '..keffffffFFFk..',
  '...keffffFFFk...',
  '....keffFFk.....',
  '.....keFFk......',
  '......kk........',
];
const FLAMES = [
  ['.......k........', '......k2k.......', '......k32k......', '.....k3432k.....', '.....k3443k.....', '......k33k......'],
  ['........k.......', '.......k2k......', '......k32k......', '.....k3432k.....', '.....k3443k.....', '......k33k......'],
  ['......k..k......', '.....k2kk2k.....', '.....k3223k.....', '....k343432k....', '....k344443k....', '.....k3333k.....'],  // flare (tell)
];
const WISP3 = FLAMES.map(fl => { const b = new Bmp(16, 17); b.blit(grid(fl, WISP_K), 0, 0); b.blit(grid(WISP_BODY, WISP_K), 0, 6); return b; });
// flicker loop [0..3] (the flame mirrored on alternate beats so it never repeats exactly), [4] the flare tell
const wispMirror = (() => { const b = new Bmp(16, 17); b.blit(grid(FLAMES[0], WISP_K), 0, 0, true); b.blit(grid(WISP_BODY, WISP_K), 0, 6); return b; })();
export const WISP = [WISP3[0], WISP3[1], wispMirror, WISP3[1], WISP3[2]];

// Beetle knight: walks, lowers its horn (tell), then charges. Shield blocks hits from the front.
const BEETLE_K = { k, 1: P.olive[1], 2: P.olive[2], 3: P.olive[3], 4: P.olive[4], e: P.egg, b: P.bark[2], B: P.bark[3], y: P.gold[2] };
const BEETLE_TOP = [      // big helmet head with huge eyes (9 rows of 18)
  '.k..........k...',
  '.k3k......k3k...',
  '..k3kkkkkk3k....',
  '..k33444333k....',
  '.k3344443332k...',
  '.k3kkkkkkkk2k...',
  '.k3keekkeek2k...',
  '.k3keekkeek2k...',
  '.k2kkkkkkkk1k...',
  '..k2232221kbBbk.',      // shell torso with an arm on the shield and a belt, then real legs
  '.k12322211kByBk.',
  '.k1k222211kbBbk.',
  '..kk22y211kbBbk.',
  '...k21111k.kbk..',
  '...k1kkk1k......',
];
const BEETLE_LEGS = [['...k1k.k1k......', '..k11k.k11k.....', '..kkkk.kkkk.....'],
                     ['...k1k.k1k......', '..k11k.kkk......', '..kkkk..........'],
                     ['...k1k.k1k......', '...kkk.k11k.....', '.......kkkk.....']];
// with its spear held upright on the left (18 px wide): shaft of bark, a stone-and-eggshell head
function withSpear(b, lower = 0) {
  const o = new Bmp(19, 20);
  for (let y = 2 + lower; y < 18; y++) { o.set(1, y, P.bark[3]); o.set(2, y, P.bark[1]); }
  for (const [x, y, c] of [[1, 0, P.egg], [0, 1, P.stone[3]], [1, 1, P.egg], [2, 1, P.stone[2]], [1, 2, P.stone[2]]]) o.set(x, y + lower, c);
  o.blit(b, 3, 2);
  return o.outline();
}
const beetleBase = BEETLE_LEGS.map(l => grid([...BEETLE_TOP, ...l], BEETLE_K));
// [0..3] walk (step, bob down, step, bob up), [4] horn lowered (the charge tell)
const bt = [withSpear(beetleBase[1]), withSpear(squash(beetleBase[0], 1, 7), 1), withSpear(beetleBase[2], 1), withSpear(squash(beetleBase[0], -1, 7))], btTell = withSpear(squash(beetleBase[0], 2, 7), 3);
export const BEETLE = [...bt, btTell];   // [2] = horn lowered, the charge tell

// Bog slug: slow, leaves slime that slows you. Two frames of a crawl (stretch / gather).
const SLUG_K = { k, 1: P.olive[1], 2: P.olive[2], 3: P.olive[3], 4: P.olive[4], e: P.egg, f: P.cream[1], F: P.cream[0] };
const SLUG = [
  '................',
  '................',
  '................',
  '.keek.keek......',
  '.kekk.kekk......',
  '..kk3kk3kk......',
  '...k33333kk.....',
  '..k34433333kk...',
  '.k344333333333k.',
  '.k3332222222222k',
  'k322ffffff22221k',
  'k22FFFFFFFF2111k',
  '.kkkkkkkkkkkkkk.',
  '................',
  '................',
  '................',
];
const slug = grid(SLUG, SLUG_K);
// inchworm crawl: stretch, gather, bunch, gather
export const SLUGS = [squash(slug, -1, 9), slug, squash(slug, 1, 9), squash(slug, 2, 9), squash(slug, 1, 9), slug];

// Dust moth: flutters in loops. Wings up / wings down.
const MOTH_K = { k, s: P.bark[2], f: P.cream[1], F: P.dirt[3], r: P.red[2], b: P.bark[2] };
const MOTH_UP = [        // fuzzy round head, huge red eyes
  '...k........k...',
  '....k......k....',
  'kkk..k....k..kkk',
  'kffk..kkkk..kffk',
  'kfsfkkFffFkkfsfk',
  'kffskFffffFksffk',
  '.kffkrrFFrrkffk.',
  '.kfskrrFFrrksfk.',
  '..kkkkFFFFkkkk..',
  '......kFFk......',
  '.....kFsFFk.....',
  '....kkFFsFkk....',
  '.....kkFFkk.....',
  '....k.kkkk.k....',
];
const MOTH_DOWN = [
  '................',
  '...k........k...',
  '....k......k....',
  '......kkkk......',
  'kkk..kFffFk..kkk',
  'kffkkFffffFkkffk',
  'kfsfkrrFFrrkfsfk',
  'kffskrrFFrrksffk',
  '.kffkkFFFFkkffk.',
  '..kkk.kFFk.kkk..',
  '.....kFsFFk.....',
  '....kkFFsFkk....',
  '.....kkFFkk.....',
  '....k.kkkk.k....',
];
const mUp = grid(MOTH_UP, MOTH_K), mDown = grid(MOTH_DOWN, MOTH_K);
// wingbeat: up, mid (the down pose with its body lifted a pixel), down, mid
export const MOTH = [mUp, squash(mDown, -1, 6), mDown, squash(mDown, -1, 6)];

// The Toadstool Matriarch (violet: the boss colour), dungeon boss: 40x36, drawn with pixel-centre ellipses in hard bands.
// Frames: stand, crouch (tell), air (stretch), land (squash), hurt.
function matriarch() {
  const b = new Bmp(40, 44);
  // body under the head: a round torso with stubby arms, then two legs with broad feet
  ellipse(b, 20, 36, 9, 5, (x, y, nx, ny) => nx < -0.5 || ny > 0.45 ? P.cream[0] : P.cream[1]);
  for (const ax of [8, 32]) ellipse(b, ax, 33, 2.6, 3.6, (x, y, nx) => nx < 0 ? P.cream[1] : P.cream[0]);
  for (const lx of [13, 23]) { b.rect(lx, 39, 4, 2, P.cream[0]); b.rect(lx - 2, 41, 8, 2, P.violet[1]); b.rect(lx - 1, 41, 3, 1, P.violet[2]); }
  // stem / face
  ellipse(b, 20, 25, 11, 8.5, (x, y, nx, ny) => (nx < -0.55 || ny > 0.5) ? P.cream[0] : P.cream[1]);
  // cap: a wide dome, banded from the top-left light
  ellipse(b, 20, 15, 19, 12, (x, y, nx, ny) => {
    if (ny > 0.45) return null;
    const l = nx * 0.6 + ny * 0.8 + (((x * 7 + y * 3) % 5) === 0 ? 0.06 : 0);   // staggered band edges
    return ny > 0.28 ? P.violet[0] : l < -0.62 ? P.violet[3] : l < 0.05 ? P.violet[2] : P.violet[1];
  });
  // spots: 2x2 / 3x3 eggshell clusters with a 1 px shade, placed by hand
  for (const [x, y, s] of [[9, 9, 3], [17, 5, 3], [27, 8, 3], [33, 13, 2], [13, 15, 2], [22, 12, 2], [5, 15, 2]]) {
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) if (!(s === 3 && (i + j === 0 || i + j === 4 || (i === 2 && j === 0) || (i === 0 && j === 2)))) b.set(x + i, y + j, P.egg);
    b.set(x + s, y + s - 1, P.cream[0]);
  }
  // brim shadow line on the face
  for (let x = 10; x < 31; x++) b.set(x, 21, P.cream[0]);
  // eyes (angry brows) and mouth
  for (const [ex, dir] of [[14, 1], [24, -1]]) {
    b.rect(ex, 24, 3, 3, k); b.set(ex + (dir > 0 ? 0 : 2), 24, P.egg);
    b.set(ex + (dir > 0 ? -1 : 3), 22, k); b.set(ex + (dir > 0 ? 0 : 2), 23, k); b.set(ex + 1, 23, k);
  }
  for (let x = 17; x < 24; x++) b.set(x, 30, k);
  b.set(16, 29, k); b.set(24, 29, k);
  return b.outline();
}
const mat = matriarch();
export const MATRIARCH = {
  stand: mat, crouch: squash(mat, 3, 22), air: squash(mat, -2, 22), land: squash(mat, 2, 22),
  hurt: mat.recolor(h => h === P.ink ? null : P.egg),
};

// Ember shot (wisp) and spore (matriarch): tiny projectiles, 2 frames each.
export const EMBER = [grid(['.k.', 'k3k', '.k.'], { k: P.flame[0], 3: P.flame[3] }), grid(['k3k', '343', 'k3k'], { k: P.flame[0], 3: P.flame[2], 4: P.flame[3] })];
export const SPORE = [grid(['.kk.', 'k32k', 'k22k', '.kk.'], { k, 3: P.violet[3], 2: P.violet[2] }), grid(['.kk.', 'k23k', 'k22k', '.kk.'], { k, 3: P.violet[3], 2: P.violet[2] })];
