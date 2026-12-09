// The village is Gullwind Coast, texgen's Wind Waker study island, exactly as texgen builds it: nothing is added to
// the world. Since Gullwind Isles (texgen/waker-isles.js) it is the old core of a much bigger island made from a number;
// the seven people and their places are still the core's, and the rest of the island is there to walk to.
// This file says who the seven are, where things happen, and how to get from one place to another: over the island's
// walk graph when there is one (texgen/isles-plan.js), else over the coast's three parts (meadow, hill, jetty).
import { COAST_ROUTE } from '../texgen/waker-world.js';
import { planIsles } from '../texgen/isles-plan.js';

/** The world the village lives in, and how a number becomes an island. */
export const WORLD = 'waker_isles';
export const newSeed = () => 1 + Math.floor(Math.random() * 99999);
let ISLAND = null;
/** The island being lived on (a plan from planIsles), or null on the plain coast. */
export const island = () => ISLAND;
/** Live on the island made from this number (null: the plain coast). Returns its plan. */
export function setIsland(seed) { ISLAND = seed == null ? null : typeof seed === 'object' ? seed : planIsles(seed); return ISLAND; }

/** Where things happen. at: where someone stands to be "at" the place; ry: the way they face there; zone: which part of the island; spread: how far apart people stand. */
export const PLACES = {
  crossroads: { label: 'the crossroads', at: [0.5, 9.5], ry: 0, zone: 'low' },
  cottage: { label: 'the big cottage', at: [-6.6, 6.6], ry: -2.2, zone: 'low' },
  eastcottage: { label: 'the east cottage', at: [5.6, 2.6], ry: 2.6, zone: 'low' },
  flowers: { label: 'the flower patch', at: [12.4, 8.6], ry: Math.PI, zone: 'low' },
  oldtree: { label: 'the old tree', at: [-15.5, 3.5], ry: -1.9, zone: 'low' },
  meadow: { label: 'the south meadow', at: [-4, 16.5], ry: 0.4, zone: 'low', spread: 1.3 },
  jetty: { label: 'the jetty', at: [2, 30], ry: Math.PI / 2, zone: 'dock', spread: 1.1 },
  lookout: { label: 'the wind lookout', at: [-3.2, -9.2], ry: -2.4, zone: 'high' },
  hilltop: { label: 'the hilltop', at: [3.5, -12.5], ry: Math.PI / 2, zone: 'high' },
  home: { label: 'home', at: [0, 0], ry: 0, zone: 'low' }, // each villager has their own door: see VILLAGERS[].home
};

/** The people: texgen's own coast cast, found in the world by name. trade: what their work consists of, each thing with the place it is done (a repertoire the language model is offered, not a schedule); home: [x, z, facing, zone]; voice and rate: which KittenTTS voice speaks for them, and how fast. */
// Voices are cast to the body, by measured pitch (Bruno 106 Hz, Hugo 159, Jasper 167, Leo 176, Bella 197, Rosie 202, Luna 203, Kiki 270): the burly shipwright has the deepest, the old lookout a low slow one, the grandmother a lowered one. rate is the pace (Bella and Leo speak slowly, so theirs is higher); pitch makes the same voice deeper (<1) or lighter (>1).
export const VILLAGERS = [
  { id: 'mira', name: 'Mira', role: 'keeps the big cottage', nature: 'sunny, up before dawn, loves gossip', dream: 'to host a feast for the whole coast', trade: [['sweeps the floor','cottage'],['wipes a table','cottage'],['stirs a pot','cottage'],['kneads dough','cottage'],['beats a rug','cottage'],['hangs up washing','cottage'],['carries a basket','crossroads'],['picks flowers','flowers']], home: [-7.2, 5.6, 0.6, 'low'], voice: 'Bella', rate: 1.2, pitch: 0.97 },
  { id: 'finn', name: 'Finn', role: 'a young sailor', nature: 'shy, dreamy, always watching the sea', dream: 'to sail past the horizon', trade: [['coils a rope','jetty'],['casts a fishing line','jetty'],['mends a net','jetty'],['scrubs the deck','jetty'],['pulls a rope','jetty'],['lifts a heavy box','jetty'],['shades eyes and looks far','lookout']], home: [6.3, 2.2, 0.4, 'low'], voice: 'Jasper', rate: 0.97, pitch: 1.0 },
  { id: 'rowan', name: 'Rowan', role: 'the lookout keeper', nature: 'thoughtful, slow to speak, reads the wind', dream: 'to see a ship nobody has seen before', trade: [['shades eyes and looks far','lookout'],['looks through a telescope','lookout'],['writes in a notebook','lookout'],['points ahead','lookout'],['raises a flag','hilltop'],['chops wood','hilltop'],['lights a fire','hilltop']], home: [-4.6, -9.6, 0.8, 'high'], voice: 'Hugo', rate: 0.88, pitch: 0.88 },
  { id: 'pip', name: 'Pip', role: 'the ferry skipper', nature: 'cheerful, restless, waves at everyone', dream: 'to win the harbour race', trade: [['rows a boat','jetty'],['pulls a rope','jetty'],['lifts a heavy box','jetty'],['waves both arms','jetty'],['scrubs the ground','jetty'],['pushes a cart','crossroads'],['carries a sack','crossroads']], home: [-8.4, 6.6, 0.9, 'low'], voice: 'Leo', rate: 1.3, pitch: 1.08 },
  { id: 'ash', name: 'Ash', role: 'the harbour grandmother', nature: 'curious, kind, knows every story', dream: 'to walk up to the lookout one more time', trade: [['picks flowers','flowers'],['waters the plants','flowers'],['sits down','oldtree'],['knits','oldtree'],['feeds the birds','crossroads'],['stirs a pot','home'],['walks slowly with a stick','meadow']], home: [-11.6, 13.6, 1.3, 'low'], voice: 'Luna', rate: 0.9, pitch: 0.88 },
  { id: 'bram', name: 'Bram', role: 'the shipwright', nature: 'steady, proud of his work, hums while he works', dream: 'to launch a boat he built alone', trade: [['saws a plank','jetty'],['hammers a nail','jetty'],['paints a boat','jetty'],['carries a plank','jetty'],['chops wood','oldtree'],['planes a board','eastcottage'],['measures a plank','eastcottage']], home: [-12.4, 14.8, 1.6, 'low'], voice: 'Bruno', rate: 0.95, pitch: 0.92 },
  { id: 'kit', name: 'Kit', role: 'a wanderer', nature: 'thoughtful, playful, plans long walks', dream: 'to map every path on the island', trade: [['draws a map','crossroads'],['skips along','meadow'],['picks flowers','meadow'],['balances on one leg','oldtree'],['climbs up','hilltop'],['looks around','lookout'],['throws a stone','jetty'],['kicks a ball','meadow']], home: [7.4, 2.9, 0.2, 'low'], voice: 'Kiki', rate: 1.0, pitch: 0.82 },
];

const R = COAST_ROUTE.map(([x, , z]) => [x, z]), RAMP = [R[3], R[4], R[5], R[6]], JETTY = [[2, 20], [2, 27]];
const inCore = (x, z) => Math.hypot(x, z) < 27;
/** Which part of the island a height belongs to: in the old village, its high ground, the ramp, the meadow or the jetty; given x and z on the
 *  bigger island, outside the old village, the district it is in ('harbour', 'fields', ...) with its level ('fields:3.2'). */
export const zoneOf = (y, x, z) => (x != null && ISLAND && !inCore(x, z) ? `${ISLAND.districtAt(x, z)}:${ISLAND.levelAt(x, z).y ?? 'sea'}` : y > 7 ? 'high' : y > 1.95 ? 'ramp' : y < 1.2 ? 'dock' : 'low');
/** The points to walk through, in order, to get from one place to another (the destination itself is not included).
 *  Zones ('low', 'high', 'ramp', 'dock'): the coast's own three-part way. Spots ({ x, y, z }): over the island's walk graph, as [x, z] pairs. */
export function route(from, to) {
  if (typeof from === 'object' && from) {
    if (ISLAND) return ISLAND.route(from, to).map(([x, , z]) => [x, z]);
    return route(zoneOf(from.y), to.zone || zoneOf(to.y ?? 1.6));
  }
  if (from === to) return [];
  if (from === 'ramp') return to === 'high' ? [R[5], R[6]] : [R[3], ...route('low', to)];
  if (from === 'low') return to === 'high' ? RAMP.slice() : JETTY.slice();
  if (from === 'high') return [...RAMP].reverse().concat(route('low', to));
  return [JETTY[0], ...route('low', to)]; // from the dock
}
