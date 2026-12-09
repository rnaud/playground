// The island's people: everyone who lives on Gullwind Isles besides the seven, made from the island's own plan.
// Plain data and arithmetic, no three.js and no page: node tests run it as it is (tests/people.test.mjs).
//
// makePopulation(plan) fills every home of the plan (one household per door, sized by the kind of house) with a family:
// names (never the same twice on one island), ages, who is married to whom and whose child is whose, a trade taken from the
// island's own workplaces (a baker works at a bakery, a fisher on the quay or a jetty), where they work, their neighbours,
// how they look (which of texgen's coastal body families, which colours) and how they sound. The same island number always
// gives the same people. The seven hand-written islanders stay as they are, with their homes and work in the old village.
//
// A day for anyone is a short list of steps (scheduleFor): at home, at work, at a gathering place at midday or in the
// evening, at the festival at dusk; and where they are at any moment (whereAt) is worked out from that list on demand:
// walking the island's walk graph between steps at their own pace, feet on the plan's height grid. Nothing has to run for
// someone nobody is looking at.
import { EVE } from './eve.js';

const TAU = Math.PI * 2;
export const hashOf = (s) => { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
export const rng = (seed) => { let x = (seed >>> 0) || 1; return () => { x = (x + 0x6d2b79f5) | 0; let t = Math.imul(x ^ (x >>> 15), x | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const pick = (r, list) => list[Math.floor(r() * list.length) % list.length];
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// ---- names: two lists written for this island, then made-up ones from syllables once they run out
const SHE = ['Edda', 'Wenna', 'Isla', 'Maren', 'Tilde', 'Oona', 'Brisa', 'Calla', 'Dessa', 'Elin', 'Fenna', 'Greta', 'Hesper', 'Ilse', 'Juna', 'Kesta', 'Lark', 'Morwen', 'Nessa', 'Orla', 'Perri', 'Quinna', 'Rhea', 'Sela', 'Tamsin', 'Una', 'Vela', 'Wren', 'Yara', 'Zelie', 'Alba', 'Briony', 'Cora', 'Delphine', 'Eira', 'Fern', 'Gilly', 'Hollis', 'Ivy', 'Jessamy', 'Kara', 'Liesl', 'Meg', 'Nell', 'Olive', 'Posy', 'Rue', 'Saffi', 'Thea', 'Ulla', 'Verity', 'Willa', 'Ada', 'Bea', 'Clem', 'Dora', 'Effie', 'Fay', 'Gwen', 'Hattie', 'Iona', 'Lottie', 'Mab', 'Nan', 'Opal', 'Pru', 'Rosa', 'Sukie', 'Tess', 'Viv', 'Agna', 'Bryn', 'Cressa', 'Dilys', 'Elva', 'Freya', 'Hild', 'Ines', 'Jenna', 'Liv', 'Mairi', 'Nora', 'Pell', 'Sanna', 'Teja', 'Ysolde'];
const HE = ['Aldo', 'Barnaby', 'Cato', 'Dacey', 'Emrys', 'Fitch', 'Gideon', 'Hal', 'Ivo', 'Jory', 'Kester', 'Linus', 'Merrick', 'Nils', 'Orrin', 'Perrin', 'Quill', 'Rafe', 'Silas', 'Tobin', 'Ulric', 'Vane', 'Wystan', 'Zeb', 'Alder', 'Bastian', 'Corin', 'Dunstan', 'Ebb', 'Fennick', 'Garth', 'Hobb', 'Idris', 'Jago', 'Kell', 'Lorne', 'Mabon', 'Ned', 'Oswin', 'Piers', 'Ross', 'Sol', 'Tam', 'Udo', 'Wilf', 'Abe', 'Bertil', 'Col', 'Dov', 'Elric', 'Fergus', 'Gil', 'Huw', 'Ike', 'Jem', 'Lew', 'Mal', 'Noll', 'Ott', 'Rook', 'Sim', 'Teo', 'Val', 'Wat', 'Arno', 'Brannoc', 'Davin', 'Eamon', 'Folke', 'Gwil', 'Hamish', 'Ilan', 'Joss', 'Kai', 'Leif', 'Magnus', 'Niall', 'Olaf', 'Rune', 'Stig', 'Torin', 'Wyn'];
const SURNAMES = ['Gullstone', 'Saltmarsh', 'Netherby', 'Brindle', 'Copperpot', 'Driftwood', 'Fairwind', 'Greyling', 'Harrow', 'Inkwell', 'Juniper', 'Kettle', 'Larkspur', 'Mossback', 'Nettle', 'Oakhart', 'Pebble', 'Quayle', 'Reedwell', 'Shingle', 'Thrift', 'Underhill', 'Vetch', 'Whitsand', 'Yarrow', 'Barley', 'Cobble', 'Dunlin', 'Eddy', 'Flint', 'Gorse', 'Heron', 'Kelp', 'Limpet', 'Marram', 'Nook', 'Orrick', 'Puffin', 'Rill', 'Sorrel', 'Tern', 'Wick', 'Bramble', 'Cresset', 'Dory', 'Fathom', 'Glimmer', 'Hawthorn', 'Lantern', 'Mallow', 'Oarsby', 'Penn', 'Rushlight', 'Skerry', 'Tansy', 'Weatherby', 'Brack', 'Coble', 'Dulse', 'Ferrow', 'Gannet', 'Holm', 'Kittiwake', 'Lugg', 'Mizzen', 'Pollack', 'Selkie', 'Thole', 'Wrack'];
const SYL = ['Ar', 'Bel', 'Cor', 'Dan', 'El', 'Fen', 'Gar', 'Hal', 'Is', 'Jor', 'Kel', 'Lor', 'Mar', 'Nor', 'Os', 'Pel', 'Ren', 'Sal', 'Tor', 'Ul', 'Ves', 'Wil', 'Bri', 'Cal', 'Dor', 'Eb', 'Fal', 'Gil'], SHE_END = ['a', 'ella', 'ine', 'wyn', 'isa', 'ette', 'ora', 'ia'], HE_END = ['an', 'ric', 'o', 'us', 'ard', 'en', 'ock', 'im'];

// ---- trades: what someone of each trade is called, and the work their body does (the motion model's words)
export const TRADE_INFO = {
  fishing: { who: 'a fisher', acts: ['mends a net', 'casts a fishing line', 'coils a rope'] }, boats: { who: 'a boatwright', acts: ['saws a plank', 'hammers a nail', 'paints a boat'] },
  farming: { who: 'a farmer', acts: ['digs with a spade', 'pulls up weeds', 'carries a sack'] }, baking: { who: 'a baker', acts: ['kneads dough', 'stirs a pot', 'carries a basket'] },
  market: { who: 'a stallholder', acts: ['arranges goods on a stall', 'counts coins', 'waves both arms'] }, carpentry: { who: 'a carpenter', acts: ['planes a board', 'saws a plank', 'measures a plank'] },
  smithing: { who: 'a smith', acts: ['hammers on an anvil', 'pumps the bellows', 'lifts a heavy box'] }, herding: { who: 'a herder', acts: ['leans on a fence', 'whistles to the sheep', 'carries a bale of hay'] },
  lookout: { who: 'a lookout', acts: ['shades eyes and looks far', 'looks through a telescope', 'writes in a notebook'] }, crafts: { who: 'a potter', acts: ['shapes clay with both hands', 'weaves a basket', 'paints a pot'] },
  milling: { who: 'a miller', acts: ['carries a sack', 'lifts a heavy box', 'sweeps the floor'] }, woodcutting: { who: 'a woodcutter', acts: ['chops wood', 'carries a log', 'stacks logs'] },
  orchard: { who: 'an orchard keeper', acts: ['picks fruit from a tree', 'carries a basket', 'prunes a branch'] }, weaving: { who: 'a weaver', acts: ['knits', 'spins wool', 'folds cloth'] },
  brewing: { who: 'a brewer', acts: ['stirs a pot', 'rolls a barrel', 'wipes a table'] }, washing: { who: 'a washer', acts: ['hangs up washing', 'scrubs the ground', 'wrings out a cloth'] },
  water: { who: 'a water carrier', acts: ['carries a bucket', 'pulls a rope', 'pours water'] }, gathering: { who: 'a forager', acts: ['picks flowers', 'carries a basket', 'kneels and gathers'] },
  keeping: { who: 'a housekeeper', acts: ['sweeps the floor', 'beats a rug', 'hangs up washing'] },
};
const NATURES = ['cheerful and loud', 'quiet and watchful', 'quick to laugh', 'proud of their work', 'a worrier', 'nosy, in a kind way', 'blunt but fair', 'dreamy', 'stubborn as a mule', 'generous to a fault', 'shy with strangers', 'full of stories', 'always in a hurry', 'slow and careful', 'a terrible singer who sings anyway', 'superstitious about the sea', 'fond of a joke', 'tidy to the point of fuss', 'easily flustered', 'warm and motherly', 'gruff until you know them', 'a born gossip', 'thoughtful', 'restless'];
const DREAMS = ['to see the mainland once', 'to win the harbour race', 'to have the best stall on market day', 'to build a house with a red roof', 'to catch the great silver fish', 'to learn to read the stars', 'to sing at the festival', 'to have their own boat', 'to plant an orchard', 'to make peace with an old friend', 'to see their children settled', 'to travel past the islet', 'to bake a cake as tall as a door', 'to find a lost family ring', 'to keep bees', 'to write down every story their grandmother told'];
// ---- looks: texgen's coastal body families, colours from a few short lists (so textures are shared between people)
const CLOTH = [[0.62, 0.22, 0.18], [0.2, 0.36, 0.62], [0.24, 0.5, 0.3], [0.78, 0.6, 0.22], [0.5, 0.3, 0.55], [0.85, 0.82, 0.7], [0.3, 0.55, 0.62], [0.55, 0.16, 0.26], [0.35, 0.35, 0.4], [0.62, 0.66, 0.3], [0.82, 0.5, 0.55], [0.18, 0.28, 0.35], [0.4, 0.6, 0.82], [0.45, 0.25, 0.2]];
const HAIR = [[0.15, 0.1, 0.08], [0.32, 0.2, 0.12], [0.55, 0.36, 0.18], [0.78, 0.6, 0.32], [0.6, 0.22, 0.12], [0.1, 0.1, 0.12], [0.42, 0.3, 0.22], [0.25, 0.16, 0.1]], GREY = [[0.78, 0.78, 0.76], [0.62, 0.62, 0.62], [0.9, 0.88, 0.84]];
const SKIN = [[0.98, 0.8, 0.64], [0.92, 0.7, 0.52], [0.8, 0.58, 0.4], [0.63, 0.42, 0.28], [0.48, 0.32, 0.22], [0.96, 0.76, 0.6]];
export const FAMILIES = ['matron', 'dockhand', 'shipwright', 'reed', 'skipper', 'wayfarer', 'harbor_gran', 'sage'];
const BODY = { f: { adult: ['matron', 'matron', 'skipper', 'reed', 'wayfarer', 'dockhand'], young: ['skipper', 'wayfarer', 'reed'], child: ['wayfarer', 'skipper'], elder: ['harbor_gran', 'harbor_gran', 'matron'] },
  m: { adult: ['dockhand', 'shipwright', 'reed', 'wayfarer', 'dockhand', 'skipper'], young: ['wayfarer', 'skipper', 'reed'], child: ['wayfarer', 'skipper'], elder: ['sage', 'sage', 'dockhand'] } };
/** Walking pace in metres a second, by body: short legs go slower. */
export const PACE = { matron: 1.05, dockhand: 0.95, shipwright: 1.15, reed: 1.25, skipper: 1.0, wayfarer: 1.0, harbor_gran: 0.7, sage: 0.85 };
const VOICES = { f: ['Bella', 'Rosie', 'Luna'], m: ['Bruno', 'Hugo', 'Jasper', 'Leo'] };
// how many live behind one door
const SIZES = { cottage: [2, 4], porch: [3, 5], tall: [2, 4], row2: [1, 3], row3: [1, 3], row4: [1, 3], shop: [2, 4], bakery: [2, 4], inn: [2, 4], workshop: [2, 3] };

/** Places round a point to stand at, on the same ground, clear of buildings, trees and each other: rings outward from r0, gap apart.
 *  level: the height they must be within tol of (a jetty party stands on the land by it). Deterministic. */
export function ringSpots(plan, cx, cz, n, { r0 = 2, gap = 0.9, y = null, tol = 0.45, face = null, rMax = 40, pad = 0.35, taken = [] } = {}) {
  const out = [], ly = y ?? plan.heightAt(cx, cz), fx = face ? face[0] : cx, fz = face ? face[1] : cz;
  for (let r = r0, ring = 0; out.length < n && r < rMax; r += gap, ring++) {
    const m = Math.max(6, Math.floor((TAU * r) / gap)), off = (ring * 0.618) % 1;
    for (let k = 0; k < m && out.length < n; k++) {
      const a = ((k + off) / m) * TAU, x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r, h = plan.heightAt(x, z);
      if (!(Math.abs(h - ly) < tol) || h < 0.2) continue;
      if (blocked(plan, x, z, pad)) continue;
      if (taken.some((t) => Math.hypot(t[0] - x, t[1] - z) < gap * 0.8)) continue;
      out.push({ x, y: h, z, ry: Math.atan2(fx - x, fz - z), ring });
    }
  }
  return out;
}
/** Whether a point is inside a building, a tree, a boat... (the plan's obstacles), with a margin. */
export function blocked(plan, x, z, pad = 0.35) {
  for (const o of plan.obstacles) {
    if (o.kind === 'circle') { if (Math.hypot(x - o.x, z - o.z) < o.r + pad) return true; continue; }
    const dx = x - o.x, dz = z - o.z, c = Math.cos(o.ry), s = Math.sin(o.ry), lx = dx * c - dz * s, lz = dx * s + dz * c;
    if (Math.abs(lx) < o.hw + pad && Math.abs(lz) < o.hd + pad) return true;
  }
  return false;
}

/** Everyone on the island made from this plan. core: the hand-written islanders (coast.js VILLAGERS), kept as they are. */
export function makePopulation(plan, { core = [] } = {}) {
  const r = rng(hashOf(`people/${plan.seed}`)), people = [], byId = new Map(), used = new Set(core.map((v) => v.name));
  const nameOf = (g) => { const list = g === 'f' ? SHE : HE; for (let t = 0; t < 6; t++) { const n = pick(r, list); if (!used.has(n)) { used.add(n); return n; } }
    for (let t = 0; t < 400; t++) { const n = pick(r, SYL) + pick(r, g === 'f' ? SHE_END : HE_END); if (!used.has(n) && !used.has(n.toLowerCase())) { used.add(n); return n; } }
    const n = `${pick(r, list)} ${people.length}`; used.add(n); return n; };
  const surUsed = new Map(), surname = () => { const s = pick(r, SURNAMES), k = (surUsed.get(s) || 0) + 1; surUsed.set(s, k); return s; };
  const homes = plan.homes.filter((h) => plan.buildings[h.building]?.type !== 'core'); // the old village's houses are the seven's
  // households first, then trim or grow them so the island holds 250 to 450 people
  const sizes = homes.map((h) => { const [a, b] = SIZES[plan.buildings[h.building]?.type] || [1, 3]; return a + Math.floor(r() * (b - a + 1)); });
  let total = sizes.reduce((t, n) => t + n, 0);
  for (let i = 0; total > 440 && i < sizes.length * 4; i++) { const k = i % sizes.length; if (sizes[k] > 1) { sizes[k]--; total--; } }
  for (let i = 0; total < 260 && i < sizes.length * 4; i++) { const k = (i * 7) % sizes.length; if (sizes[k] < 6) { sizes[k]++; total++; } }
  const workplaces = plan.workplaces.filter((p) => p.trades?.some((t) => TRADE_INFO[t] && t !== 'gathering') || p.trades?.includes('gathering'));
  const gatherings = plan.gatherings.length ? plan.gatherings : plan.places;
  const nearestOf = (list, x, z) => list.reduce((b, p) => (!b || Math.hypot(p.at[0] - x, p.at[1] - z) < Math.hypot(b.at[0] - x, b.at[1] - z) ? p : b), null);
  const households = [];
  homes.forEach((h, hi) => {
    const n = sizes[hi], fam = surname(), members = [], hr = rng(hashOf(`home/${plan.seed}/${h.id}`));
    const add = (band, g, extra = {}) => { const age = band === 'child' ? 6 + Math.floor(hr() * 8) : band === 'young' ? 14 + Math.floor(hr() * 11) : band === 'adult' ? 25 + Math.floor(hr() * 35) : 60 + Math.floor(hr() * 24);
      const p = { id: `g${people.length}`, idx: people.length, name: nameOf(g), surname: fam, gender: g, age, band, home: h.id, household: [], family: { spouse: null, parents: [], children: [], siblings: [] }, ...extra }; people.push(p); byId.set(p.id, p); members.push(p); return p; };
    const roll = hr();
    if (n === 1) add(roll < 0.25 ? 'elder' : roll < 0.4 ? 'young' : 'adult', hr() < 0.5 ? 'f' : 'm');
    else {
      const elderly = roll < 0.18, g0 = hr() < 0.5 ? 'f' : 'm', a = add(elderly ? 'elder' : 'adult', g0), b = add(elderly ? 'elder' : 'adult', g0 === 'f' ? 'm' : 'f');
      a.family.spouse = b.id; b.family.spouse = a.id; if (Math.abs(a.age - b.age) > 12) b.age = Math.max(b.band === 'elder' ? 60 : 25, a.age - 4 + Math.floor(hr() * 8));
      for (let k = 2; k < n; k++) {
        if (!elderly && k === n - 1 && n >= 4 && hr() < 0.35) { const gp = add('elder', hr() < 0.6 ? 'f' : 'm'); gp.family.children.push(a.id); a.family.parents.push(gp.id); continue; } // a grandparent living with them
        const c = add(elderly ? 'adult' : a.age > 42 && hr() < 0.5 ? 'young' : 'child', hr() < 0.5 ? 'f' : 'm');
        if (elderly) c.age = Math.min(c.age, Math.max(25, Math.min(a.age, b.age) - 22)); else c.age = Math.min(c.age, Math.max(6, Math.min(a.age, b.age) - 18));
        for (const par of [a, b]) { par.family.children.push(c.id); c.family.parents.push(par.id); }
      }
    }
    const kids = members.filter((m) => m.family.parents.length); for (const k of kids) k.family.siblings = kids.filter((o) => o !== k && o.family.parents[0] === k.family.parents[0]).map((o) => o.id);
    for (const m of members) m.household = members.map((o) => o.id);
    households.push({ home: h, members, surname: fam });
  });
  // trades: each workplace takes a share of the workers by its size, nearest homes first
  const workers = people.filter((p) => p.band === 'adult' || (p.band === 'young' && p.age >= 16) || (p.band === 'elder' && p.age < 70 && r() < 0.35));
  const cap = workplaces.reduce((t, w) => t + (w.capacity || 2), 0), atHome = Math.round(workers.length * 0.08), share = (workers.length - atHome) / Math.max(1, cap);
  const quota = new Map(workplaces.map((w) => [w.id, Math.max(1, Math.ceil((w.capacity || 2) * share))]));
  const homeOf = new Map(plan.homes.map((h) => [h.id, h]));
  const order = workers.slice().sort((a, b) => hashOf(`${plan.seed}/${a.id}`) - hashOf(`${plan.seed}/${b.id}`));
  order.forEach((p, i) => {
    const h = homeOf.get(p.home);
    if (i < atHome) { p.trade = pick(r, ['keeping', 'weaving', 'crafts', 'washing']); p.workplace = null; return; }
    let best = null, bd = 1e9; for (const w of workplaces) { if (!(quota.get(w.id) > 0)) continue; const d = Math.hypot(w.at[0] - h.x, w.at[1] - h.z) * (0.6 + r() * 0.8); if (d < bd) { bd = d; best = w; } }
    if (!best) best = workplaces[Math.floor(r() * workplaces.length)];
    quota.set(best.id, (quota.get(best.id) || 1) - 1);
    const trades = best.trades.filter((t) => TRADE_INFO[t] && t !== 'gathering'); p.trade = trades.length ? pick(r, trades) : 'gathering'; p.workplace = best.id;
  });
  for (const p of people) if (p.trade === undefined) { p.trade = null; p.workplace = null; }
  // where each of them stands: at work (the place's own spots, then rings round it), at home (by their door), at their gathering place
  const placeById = new Map(plan.places.map((p) => [p.id, p])), atWork = new Map();
  const workSpots = (w, k) => { if (!atWork.has(w.id)) atWork.set(w.id, { own: w.spots.map(([x, y, z, ry]) => ({ x, y, z, ry })), extra: null });
    const s = atWork.get(w.id); if (k < s.own.length) return s.own[k];
    if (!s.extra || s.extra.length <= k - s.own.length) s.extra = ringSpots(plan, w.at[0], w.at[1], (k - s.own.length + 1) * 2 + 4, { r0: 2.2, gap: 1.1, y: w.y, taken: s.own.map((o) => [o.x, o.z]) });
    return s.extra[k - s.own.length] || s.own[k % s.own.length]; };
  const workCount = new Map(), hangCount = new Map(), hangSpots = new Map();
  const hangSpot = (g, k) => { if (!hangSpots.has(g.id) || hangSpots.get(g.id).length <= k) hangSpots.set(g.id, ringSpots(plan, g.at[0], g.at[1], k + 12, { r0: 1.6, gap: 1.05, y: g.y })); const l = hangSpots.get(g.id); return l[k] || l[k % Math.max(1, l.length)] || { x: g.at[0], y: g.y, z: g.at[1], ry: g.ry }; };
  for (const p of people) {
    const h = homeOf.get(p.home), pr = rng(hashOf(`p/${plan.seed}/${p.id}`)), dy = plan.heightAt(h.doorAt[0], h.doorAt[1]);
    p.door = { x: h.doorAt[0], y: dy, z: h.doorAt[1], ry: h.ry, node: h.node }; p.step = { x: h.x, y: plan.heightAt(h.x, h.z), z: h.z, ry: h.ry, node: h.node }; p.district = h.district;
    if (p.workplace) { const w = placeById.get(p.workplace), k = workCount.get(w.id) || 0; workCount.set(w.id, k + 1); p.workSpot = { ...workSpots(w, k), node: w.node }; }
    else if (p.trade) p.workSpot = { ...p.step, ry: p.step.ry };
    const g = nearestOf(gatherings, h.x, h.z), kk = hangCount.get(g.id) || 0; hangCount.set(g.id, kk + 1); p.hangout = g.id; p.hangSpot = { ...hangSpot(g, kk), node: g.node };
    const band = p.band === 'young' && p.age < 17 ? 'young' : p.band, fam = pick(pr, BODY[p.gender][band]);
    p.look = { family: fam, scale: band === 'child' ? 0.68 + pr() * 0.1 : band === 'young' ? 0.88 + pr() * 0.08 : 0.95 + pr() * 0.1,
      k: { mainColor: pick(pr, CLOTH), secondColor: pick(pr, CLOTH), hairColor: p.band === 'elder' ? pick(pr, GREY) : pick(pr, HAIR), skinColor: pick(pr, SKIN) } };
    p.pace = PACE[fam] * (band === 'child' ? 0.95 : band === 'elder' ? 0.85 : 1) * (0.9 + pr() * 0.2);
    p.lane = (pr() - 0.5) * 1.1; p.wake = band === 'elder' ? 7 + pr() * 1.5 : band === 'child' ? 7.2 + pr() : 6 + pr() * 1.4;
    p.voice = band === 'child' ? (p.gender === 'f' ? 'Kiki' : 'Leo') : pick(pr, VOICES[p.gender]); p.rate = 0.9 + pr() * 0.25; p.pitch = band === 'child' ? 1.12 + pr() * 0.1 : band === 'elder' ? 0.86 + pr() * 0.06 : 0.92 + pr() * 0.14;
    p.nature = pick(pr, NATURES); p.dream = pick(pr, DREAMS); p.goes = pr() < (band === 'elder' ? 0.75 : 0.93); p.lunchHome = pr() < 0.45;
    p.role = roleOf(p, placeById, plan);
  }
  // neighbours: who lives in the three nearest other homes
  const doors = households.map((hh) => ({ hh, x: hh.home.doorAt[0], z: hh.home.doorAt[1] }));
  for (const d of doors) { const near = doors.filter((o) => o !== d).sort((a, b) => Math.hypot(a.x - d.x, a.z - d.z) - Math.hypot(b.x - d.x, b.z - d.z)).slice(0, 3).flatMap((o) => o.hh.members.filter((m) => m.band !== 'child')).slice(0, 6).map((m) => m.id); for (const m of d.hh.members) m.neighbours = near; }
  const pop = { seed: plan.seed, plan, people, byId, households, placeById, homeOf, core: core.map((v) => v.id), cache: new Map(), cacheDay: null };
  return pop;
}
function roleOf(p, placeById, plan) {
  const where = (id) => { const w = placeById.get(id); if (!w) return ''; const d = plan.districts.find((x) => x.id === w.district); return w.core ? w.label : `${w.label}${d && !w.label.includes(d.label.replace(/^the /, '')) ? ` in ${d.label}` : ''}`; };
  if (p.band === 'child') return `a child of the ${p.surname} family`;
  if (!p.trade) return p.band === 'elder' ? `a retired islander of the ${p.surname} family` : `one of the ${p.surname} family`;
  const who = TRADE_INFO[p.trade]?.who || `a ${p.trade} hand`;
  return p.workplace ? `${who} at ${where(p.workplace)}` : `${who}, working from home`;
}
/** How someone is related to someone else, in plain words ('wife', 'son', 'neighbour'), or ''. */
export function relation(pop, a, b) {
  const f = a.family; if (f.spouse === b.id) return b.gender === 'f' ? 'wife' : 'husband';
  if (f.children.includes(b.id)) return b.gender === 'f' ? 'daughter' : 'son'; if (f.parents.includes(b.id)) return b.gender === 'f' ? 'mother' : 'father';
  if (f.siblings.includes(b.id)) return b.gender === 'f' ? 'sister' : 'brother'; if (a.household.includes(b.id)) return 'family'; if (a.neighbours?.includes(b.id)) return 'neighbour'; return '';
}
/** The people closest to someone: family first, then neighbours, as [{ id, name, rel }]. */
export function circleOf(pop, p) { return [...p.household.filter((id) => id !== p.id), ...(p.neighbours || [])].map((id) => pop.byId.get(id)).filter(Boolean).map((o) => ({ id: o.id, name: o.name, rel: relation(pop, p, o), role: o.role })); }

// ---- the day
export const SPEED_HOUR = EVE.HOUR; // real seconds in a village hour by day: a pace in metres a second walks pace × this many metres an hour
const HOME_KIND = 'inside';
/** Someone's day: [{ from, kind, place, spot, action }] in order. kind: inside (at home, not seen), work, stand, talk, play, cheer.
 *  fest: { place, hour, until, slot } when there is a gathering at dusk and this person has a place in it (slot: { x, y, z, ry }). */
export function scheduleFor(pop, p, day = 1, fest = null) {
  const r = rng(hashOf(`day/${pop.seed}/${p.id}/${day}`)), out = [], acts = TRADE_INFO[p.trade]?.acts || ['stands and looks around'];
  const at = (from, kind, place, spot, action = '') => out.push({ from: Math.round(from * 100) / 100, kind, place, spot, action });
  at(0, HOME_KIND, 'home', p.door);
  const evening = fest && fest.slot ? fest : null, far = evening ? Math.hypot(evening.slot.x - p.door.x, evening.slot.z - p.door.z) * 1.45 / (p.pace * SPEED_HOUR) : 0; // hours to walk there, roughly: the road is longer than the crow flies
  const lastOut = evening ? Math.max(14.3, evening.hour - far - 0.25 - r() * 0.45) : 18 + r() * 1.5; // set off in time to be there by dusk
  if (p.band === 'child' || (p.band === 'young' && !p.trade) || (p.band === 'elder' && !p.trade)) { // the day of someone who does not work: their gathering place, home for lunch, out again
    const kind = p.band === 'elder' ? 'talk' : 'play';
    at(p.wake + 1 + r(), kind, p.hangout, p.hangSpot, p.band === 'elder' ? 'sits and talks' : 'plays tag');
    at(12 + r() * 0.5, HOME_KIND, 'home', p.door); at(13.6 + r() * 0.8, kind, p.hangout, p.hangSpot, p.band === 'elder' ? 'sits and talks' : 'skips along');
  } else {
    at(p.wake + 0.2 + r() * 0.4, 'work', p.workplace || 'home', p.workSpot, acts[0]);
    const noon = 11.8 + r() * 0.7; at(noon, p.lunchHome ? HOME_KIND : 'talk', p.lunchHome ? 'home' : p.hangout, p.lunchHome ? p.door : p.hangSpot, 'eats lunch');
    at(noon + 1 + r() * 0.3, 'work', p.workplace || 'home', p.workSpot, acts[1 % acts.length]);
    if (lastOut > 16.5) at(15.5 + r() * 0.6, 'work', p.workplace || 'home', p.workSpot, acts[2 % acts.length]);
  }
  if (evening && p.goes) { at(lastOut, ['cheer', 'talk', 'stand', 'cheer'][Math.floor(r() * 4)], evening.place, evening.slot, 'claps both hands'); at(evening.until + r() * 0.6, HOME_KIND, 'home', p.door); }
  else if (!evening) { at(lastOut, 'talk', p.hangout, p.hangSpot, 'talks with neighbours'); at(20.5 + r() * 1.2, HOME_KIND, 'home', p.door); }
  else at(lastOut, HOME_KIND, 'home', p.door); // stays at home tonight
  for (let i = 1; i < out.length; i++) if (out[i].from <= out[i - 1].from) out[i].from = out[i - 1].from + 0.05;
  return out;
}
/** The way from one spot to another over the walk graph, as points with the distance walked to each: { pts: [[x, y, z]], len: [0, ...], total }. */
export function routeBetween(pop, a, b) {
  const plan = pop.plan, ids = a.node != null && b.node != null && a.node !== b.node ? plan.path(a.node, b.node) || [] : [], pts = [[a.x, a.y, a.z]];
  for (const id of ids) { const n = plan.graph.nodes[id]; pts.push([n.x, n.y, n.z]); }
  pts.push([b.x, b.y, b.z]);
  // a node just behind the start or past the end is a step back: cut it
  if (pts.length > 3) { const [p0, p1, p2] = pts; if (Math.hypot(p2[0] - p0[0], p2[2] - p0[2]) < Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) + 0.01 && Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) < 4) pts.splice(1, 1); }
  if (pts.length > 3) { const n = pts.length, [q0, q1, q2] = [pts[n - 3], pts[n - 2], pts[n - 1]]; if (Math.hypot(q2[0] - q0[0], q2[2] - q0[2]) < Math.hypot(q1[0] - q0[0], q1[2] - q0[2]) + 0.01 && Math.hypot(q2[0] - q1[0], q2[2] - q1[2]) < 4) pts.splice(n - 2, 1); }
  const len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]));
  return { pts, len, total: len[len.length - 1] };
}
/** The point a distance s along a route, with a sideways lane (tapered to nothing at both ends) so people walking the same street do not tread in one line. */
export function along(plan, R, s, lane = 0) {
  const { pts, len, total } = R; s = Math.max(0, Math.min(total, s));
  let i = 1; while (i < len.length - 1 && len[i] < s) i++;
  const a = pts[i - 1], b = pts[i], seg = Math.max(1e-6, len[i] - len[i - 1]), t = Math.max(0, Math.min(1, (s - len[i - 1]) / seg)), dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1;
  const taper = Math.min(1, s / 2, (total - s) / 2), x = a[0] + dx * t + (dz / l) * lane * taper, z = a[2] + dz * t - (dx / l) * lane * taper;
  return { x, y: plan.heightAt(x, z), z, yaw: Math.atan2(dx, dz) };
}
/** Where someone is at an hour of a day: { x, y, z, yaw, mode, entry, index }. mode: inside (not to be drawn), walk, or the kind of what they are at.
 *  Pure: the same day and hour always give the same place. A detour (p.detour: { day, hour, entry, at: { x, y, z, node } }) set by the page walks them
 *  from where they were seen last to the step of their day that was on then (entry: its index), and holds them there until the next step. */
export function whereAt(pop, p, day, hour, fest = null) {
  const list = dayOf(pop, p, day, fest); let k = 0; for (let i = 0; i < list.length; i++) if (list[i].from <= hour) k = i;
  const e = list[k], speed = p.pace * SPEED_HOUR, d = p.detour;
  if (d && (d.day !== day || d.entry !== k)) p.detour = null; // their day has moved on: the detour is over
  else if (d && hour >= d.hour) { // walking back to their day from wherever they were last seen; once there they stay till the next step
    const R = (d.route ||= routeBetween(pop, d.at, e.spot)), s = (hour - d.hour) * speed;
    if (s < R.total) return { ...along(pop.plan, R, s, p.lane * 0.5), mode: 'walk', entry: e, index: k };
    return { x: e.spot.x, y: e.spot.y, z: e.spot.z, yaw: e.spot.ry, mode: e.kind, entry: e, index: k };
  }
  if (k > 0) {
    const R = (e.route ||= routeBetween(pop, list[k - 1].spot, e.spot)), s = (hour - e.from) * speed;
    if (s < R.total) { const q = along(pop.plan, R, s, p.lane); return { ...q, mode: 'walk', entry: e, index: k }; }
  }
  return { x: e.spot.x, y: e.spot.y, z: e.spot.z, yaw: e.spot.ry, mode: e.kind, entry: e, index: k };
}
/** The day list, kept for the day (and the evening's gathering) so routes are worked out once. */
export function dayOf(pop, p, day, fest = null) {
  const key = `${day}/${fest?.key || ''}`; if (pop.cacheDay !== key) { pop.cache.clear(); pop.cacheDay = key; }
  let list = pop.cache.get(p.id); if (!list) { list = scheduleFor(pop, p, day, fest && fest.slots ? { ...fest, slot: fest.slots.get(p.id) || null } : null); pop.cache.set(p.id, list); }
  return list;
}
/** Places for everyone at the gathering: rings round where it happens, nearest homes in front. centre: [x, z] of what they gather round; ids in any order.
 *  On a jetty or a deck (lower than the land by it) the crowd stands on the land at its foot, facing it. Returns a Map id → spot. */
export function festivalSlots(pop, centre, ids, { r0 = 3.6, gap = 0.85, node = null } = {}) {
  const plan = pop.plan; let [cx, cz] = centre, y = plan.heightAt(cx, cz);
  if (y < 1.2) { for (let t = 0; t < 60; t++) { const l = Math.hypot(cx, cz) || 1; cx -= (cx / l) * 0.5; cz -= (cz / l) * 0.5; y = plan.heightAt(cx, cz); if (y > 1.4) break; } } // on the planks: the crowd stands ashore
  const spots = ringSpots(plan, cx, cz, ids.length, { r0, gap, y, tol: 0.45, face: centre, rMax: 60, pad: 0.3 });
  const ppl = ids.map((id) => pop.byId.get(id)).filter(Boolean).sort((a, b) => Math.hypot(a.door.x - cx, a.door.z - cz) - Math.hypot(b.door.x - cx, b.door.z - cz));
  const n0 = node ?? plan.nearestNode(cx, y, cz), out = new Map(); ppl.forEach((p, i) => { if (spots[i]) out.set(p.id, { ...spots[i], node: n0 }); });
  return out;
}
