// Enemies, authored pixel by pixel after references/gen/enemies.png. 16x16 unless noted.
// Each has an anticipation frame (the tell before it acts), so the player can read and react.
import { P } from '../palette.js';
import { Bmp, grid, ellipse } from '../pix.js';
import { squash } from './hero.js';

const k = P.ink;

// Toadstool: hops at you. Frames: stand, crouch (tell), air (stretched), land (squashed).
const TOAD_K = { k, 1: P.red[1], 2: P.red[2], 3: P.red[3], e: P.egg, f: P.cream[1], F: P.cream[0], r: P.red[0] };
const TOAD = [
  '................',
  '.....kkkkkk.....',
  '...kk3ee222kk...',
  '..k33ee2222e2k..',
  '.k32ee2222ee21k.',
  '.k32222ee22211k.',
  'k22222ee2222111k',
  'k11111111111111k',
  '.kkFffffffffFkk.',
  '..kFkffffffkFk..',
  '..kFfkkffkkfFk..',
  '..kFfkkffkkfFk..',
  '...kFFfkkfFFk...',
  '..kFFk....kFFk..',
  '..kkk......kkk..',
  '................',
];
const toad = grid(TOAD, TOAD_K);
export const TOADSTOOL = { stand: toad, crouch: squash(toad, 2, 9), air: squash(toad, -1, 9), land: squash(toad, 1, 9) };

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
export const WISP = FLAMES.map(fl => { const b = new Bmp(16, 17); b.blit(grid(fl, WISP_K), 0, 0); b.blit(grid(WISP_BODY, WISP_K), 0, 6); return b; });

// Beetle knight: walks, lowers its horn (tell), then charges. Shield blocks hits from the front.
const BEETLE_K = { k, 1: P.leaf[0], 2: P.leaf[1], 3: P.leaf[2], 4: P.leaf[3], e: P.egg, b: P.bark[2], B: P.bark[3], y: P.gold[2] };
const BEETLE_TOP = [      // big helmet head with huge eyes, small shell body (chibi)
  '.k..........k...',
  '.k3k......k3k...',
  '..k3kkkkkk3k....',
  '..k33444333k....',
  '.k3344443332k...',
  '.k3kkkkkkkk2k...',
  '.k3keekkeek2k...',
  '.k3keekkeek2k...',
  '.k2kkkkkkkk1k...',
  '..k2232221kbBbk.',
  '..k2322211kByBk.',
  '..k2222111kbBbk.',
  '...k21111k.kbk..',
];
const BEETLE_LEGS = [['...k1k.k1k......', '..kk...kk.......', '................'], ['....k1kk1k......', '...kk..kk.......', '................']];
export const BEETLE = BEETLE_LEGS.map(l => grid([...BEETLE_TOP, ...l], BEETLE_K));
BEETLE.push(squash(BEETLE[0], 2, 7));   // [2] = horn lowered, the charge tell

// Bog slug: slow, leaves slime that slows you. Two frames of a crawl (stretch / gather).
const SLUG_K = { k, 1: P.leaf[0], 2: P.leaf[1], 3: P.leaf[2], 4: P.leaf[3], e: P.egg, f: P.cream[1], F: P.cream[0] };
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
export const SLUGS = [slug, squash(slug, 1, 9)];

// Dust moth: flutters in loops. Wings up / wings down.
const MOTH_K = { k, s: P.stone[1], f: P.cream[1], F: P.cream[0], r: P.red[2], b: P.bark[2] };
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
  '......kFFk......',
  '.......kk.......',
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
  '......kFFk......',
  '.......kk.......',
];
export const MOTH = [grid(MOTH_UP, MOTH_K), grid(MOTH_DOWN, MOTH_K)];

// The Toadstool Matriarch, dungeon boss: 40x36, drawn with pixel-centre ellipses in hard bands.
// Frames: stand, crouch (tell), air (stretch), land (squash), hurt.
function matriarch() {
  const b = new Bmp(40, 36);
  // stem / face
  ellipse(b, 20, 26, 11, 9, (x, y, nx, ny) => (nx < -0.55 || ny > 0.5) ? P.cream[0] : P.cream[1]);
  // cap: a wide dome, banded from the top-left light
  ellipse(b, 20, 15, 19, 12, (x, y, nx, ny) => {
    if (ny > 0.45) return null;
    const l = nx * 0.6 + ny * 0.8 + (((x * 7 + y * 3) % 5) === 0 ? 0.06 : 0);   // staggered band edges
    return ny > 0.28 ? P.red[0] : l < -0.62 ? P.red[3] : l < 0.05 ? P.red[2] : P.red[1];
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
  // feet
  b.rect(10, 33, 6, 2, P.cream[0]); b.rect(25, 33, 6, 2, P.cream[0]);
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
