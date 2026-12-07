// The village is Gullwind Coast, texgen's Wind Waker study island, exactly as texgen builds it: nothing is added to
// the world. This file only says who its seven people are, where on the island things happen, and how to get from
// one part of it to another (the meadow, the hill reached by the graded path, and the jetty down at the water).
import { COAST_ROUTE } from '../texgen/waker-world.js';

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

/** The people: texgen's own coast cast, found in the world by name. home: [x, z, facing, zone]; voice and rate: which KittenTTS voice speaks for them, and how fast. */
export const VILLAGERS = [
  { id: 'mira', name: 'Mira', role: 'keeps the big cottage', nature: 'sunny, up before dawn, loves gossip', dream: 'to host a feast for the whole coast', home: [-7.2, 5.6, 0.6, 'low'], voice: 'Bella', rate: 1.0 },
  { id: 'finn', name: 'Finn', role: 'a young sailor', nature: 'shy, dreamy, always watching the sea', dream: 'to sail past the horizon', home: [6.3, 2.2, 0.4, 'low'], voice: 'Jasper', rate: 1.0 },
  { id: 'rowan', name: 'Rowan', role: 'the lookout keeper', nature: 'thoughtful, slow to speak, reads the wind', dream: 'to see a ship nobody has seen before', home: [-4.6, -9.6, 0.8, 'high'], voice: 'Bruno', rate: 0.9 },
  { id: 'pip', name: 'Pip', role: 'the ferry skipper', nature: 'cheerful, restless, waves at everyone', dream: 'to win the harbour race', home: [-8.4, 6.6, 0.9, 'low'], voice: 'Leo', rate: 1.1 },
  { id: 'ash', name: 'Ash', role: 'the harbour grandmother', nature: 'curious, kind, knows every story', dream: 'to walk up to the lookout one more time', home: [-11.6, 13.6, 1.3, 'low'], voice: 'Luna', rate: 0.85 },
  { id: 'bram', name: 'Bram', role: 'the shipwright', nature: 'steady, proud of his work, hums while he works', dream: 'to launch a boat he built alone', home: [-12.4, 14.8, 1.6, 'low'], voice: 'Hugo', rate: 0.95 },
  { id: 'kit', name: 'Kit', role: 'a wanderer', nature: 'thoughtful, playful, plans long walks', dream: 'to map every path on the island', home: [7.4, 2.9, 0.2, 'low'], voice: 'Kiki', rate: 1.05 },
];

const R = COAST_ROUTE.map(([x, , z]) => [x, z]), RAMP = [R[3], R[4], R[5], R[6]], JETTY = [[2, 20], [2, 27]];
/** Which part of the island a height belongs to. */
export const zoneOf = (y) => (y > 7 ? 'high' : y > 1.95 ? 'ramp' : y < 1.2 ? 'dock' : 'low');
/** The points to walk through, in order, to get from one part of the island to another (the destination itself is not included). */
export function route(from, to) {
  if (from === to) return [];
  if (from === 'ramp') return to === 'high' ? [R[5], R[6]] : [R[3], ...route('low', to)];
  if (from === 'low') return to === 'high' ? RAMP.slice() : JETTY.slice();
  if (from === 'high') return [...RAMP].reverse().concat(route('low', to));
  return [JETTY[0], ...route('low', to)]; // from the dock
}
