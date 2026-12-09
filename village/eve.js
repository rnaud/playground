// Festival eve: the game. The structure is written here by hand; the words are generated.
// Each evening is one of SCENARIOS: a gathering at dusk, five jobs that must be ready for it (each one villager's), and for
// each of the seven islanders what they want tonight, who they have a grudge against, a secret, and what it takes to get
// them working: the right words (door), or a favour in exchange (price). Every islander has an attitude toward you that
// changes with what you say. The language model only judges a line you typed (a small JSON answer, cleaned and clamped
// here by tidyJudgment) and then says the outcome in the villager's own voice. Everything that decides the evening is
// plain code in this file, with no page and no model in it, so it is tested on its own (tests/village.test.mjs).
import { PLACES, VILLAGERS } from './coast.js';

export const EVE = { START: 14, DUSK: 19, HOUR: 200, END: 0.35, JOB_HOURS: 0.5, COLD_AT: -3, COLD_HOURS: 1, AGREE_AT: 2, MIN: -5, MAX: 5 };
// START: the hour you arrive; DUSK: when the gathering starts; HOUR: real seconds per village hour (5 hours ≈ 17 minutes);
// END: how long into the gathering the evening's card comes up; JOB_HOURS: how long a job takes once its owner is at it.

/** Everyone else on the island who can take part in an evening (people.js): id → { name, role, nature }. The page fills it in. */
export const OTHERS = new Map();
const personOf = (id) => VILLAGERS.find((v) => v.id === id) || OTHERS.get(id) || null;
const name = (id) => personOf(id)?.name || id;
const where = (id) => (PLACES[id] ? PLACES[id].label : name(id));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---- the evenings. Places: crossroads, cottage, eastcottage, flowers, oldtree, meadow, jetty, lookout, hilltop.
// door.words: groups of alternatives; a line opens the door when every group has one of its words in it.
// price: fetch { item, from: villager or place } · word { to, says, settles? } · makeup { with } · gossip { from }.
export const SCENARIOS = [
  { id: 'lanterns', title: 'Lantern Night', place: 'meadow', greeter: 'mira', prop: 'campfire',
    what: 'At dusk the village hangs lanterns over the south meadow and eats together round the bonfire.',
    jobs: [
      { who: 'mira', thing: 'the fish soup', action: 'stirs a pot', prop: 'clay pot', trades: ['baking', 'fishing', 'brewing'] },
      { who: 'bram', thing: 'the lantern poles', action: 'saws a plank', prop: 'lamp post', trades: ['carpentry', 'woodcutting'] },
      { who: 'ash', thing: 'the flower garlands', action: 'picks flowers', prop: 'flowers', trades: ['gathering', 'orchard'] },
      { who: 'rowan', thing: 'the bonfire', action: 'chops wood', prop: 'wood pile', trades: ['woodcutting'] },
      { who: 'pip', thing: 'the benches', action: 'pushes a cart', prop: 'bench', trades: ['carpentry'] },
    ],
    people: {
      mira: { start: 3, friend: 'ash', want: 'everyone to say her fish soup is the best on the coast', grudge: { with: 'pip', why: 'Pip tracked fish guts across her clean floor and laughed', feud: false },
        secret: { text: 'Finn has been saving up for Pip\'s old sail and is too shy to ask', opens: null }, praise: 'Your cottage is the cosiest place on the whole coast.',
        door: { words: [['soup'], ['best', 'finest', 'famous', 'delicious', 'love', 'wonderful']] }, price: { kind: 'fetch', item: 'a bunch of wild herbs', from: 'flowers' } },
      bram: { start: 0, friend: 'pip', want: 'the lantern poles to be called his finest work', grudge: { with: 'rowan', why: 'Rowan said his last boat sat crooked in the water', feud: true },
        secret: { text: 'Bram hums his father\'s song when he is nervous, and he has hummed it all day', opens: null }, praise: 'Every plank on that jetty has your mark on it.',
        door: { words: [['rowan'], ['finest', 'best', 'admire', 'regret', 'sorry', 'proud', 'beautiful', 'take it back']] }, price: { kind: 'makeup', with: 'rowan' } },
      rowan: { start: 0, friend: 'ash', want: 'to light the bonfire himself, the moment the wind drops', grudge: { with: 'bram', why: 'Bram called his weather readings old wives\' tales', feud: true },
        secret: { text: 'Rowan secretly thinks Bram\'s last boat was the finest on the coast, and regrets what he said', opens: 'bram' }, praise: 'Nobody reads the sky the way you do.',
        door: { words: [['wind'], ['moment', 'decide', 'choose', 'read', 'judge', 'your call', 'you say']] }, price: { kind: 'fetch', item: 'an armful of dry kindling', from: 'kit' } },
      ash: { start: 1, friend: 'mira', want: 'to tell the story of the first Lantern Night to everyone gathered', grudge: { with: 'kit', why: 'Kit trampled her poppies chasing a ball', feud: false },
        secret: { text: 'Pip lost the bench bolts overboard this morning and is too proud to say', opens: 'pip' }, praise: 'They say you know every story this coast has ever told.',
        door: { words: [['story', 'tale'], ['tell', 'first', 'everyone', 'hear', 'love to']] }, price: { kind: 'word', to: 'kit', says: 'that Ash is sorry for scolding over the poppies', settles: true } },
      pip: { start: -1, friend: 'finn', want: 'a race round the meadow before the feast', grudge: { with: 'mira', why: 'Mira tells everyone he is all wave and no work', feud: false },
        secret: { text: 'Rowan keeps a tin of honey cakes hidden in the lookout', opens: null }, praise: 'Fastest oars in the harbour, everyone says so.',
        door: { words: [['bolt'], ['secret', 'quiet', 'won\'t tell', 'will not tell', 'spare', 'find', 'new', 'bram']] }, price: { kind: 'fetch', item: 'a bag of spare bolts', from: 'bram' } },
      finn: { start: 1, friend: 'kit', want: 'to sit near the bonfire and say nothing at all', grudge: { with: 'pip', why: 'Pip laughs about the time he was seasick', feud: false },
        secret: { text: 'Kit dried a whole basket of kindling for the bonfire and nobody has asked for it', opens: null }, praise: 'You handle a rope like you were born on the water.' },
      kit: { start: 0, friend: 'finn', want: 'to walk the meadow paths with every lantern lit', grudge: { with: 'ash', why: 'Ash scolded Kit in front of everyone over a few trodden poppies', feud: true },
        secret: { text: 'Bram and Rowan were best friends before the quarrel about the boat', opens: null }, praise: 'Your maps are the only reason anyone finds anything here.' },
    } },
  { id: 'launch', title: 'The Launch', place: 'jetty', greeter: 'kit', prop: 'rowing boat',
    what: 'At dusk Bram\'s new boat goes into the water, and the whole village sees her off with a toast.',
    jobs: [
      { who: 'bram', thing: 'the new boat', action: 'paints a boat', prop: 'rowing boat', trades: ['boats', 'carpentry'] },
      { who: 'finn', thing: 'the mooring ropes', action: 'coils a rope', prop: 'barrel', trades: ['fishing', 'weaving'] },
      { who: 'mira', thing: 'bread for the toast', action: 'kneads dough', prop: 'sacks', trades: ['baking', 'milling'] },
      { who: 'rowan', thing: 'the harbour flag', action: 'raises a flag', prop: 'flagpole', trades: ['weaving', 'crafts'] },
      { who: 'kit', thing: 'the garlands on the jetty', action: 'picks flowers', prop: 'flowers', trades: ['gathering', 'orchard'] },
    ],
    people: {
      bram: { start: 1, friend: 'rowan', want: 'to launch the boat with nobody else\'s hands on her', grudge: { with: 'pip', why: 'Pip borrowed his best plane and brought it back chipped', feud: true },
        secret: { text: 'Bram is afraid the boat will list to port and everyone will laugh', opens: null }, praise: 'That hull is the finest work I have seen on any coast.',
        door: { words: [['alone', 'yourself', 'your own', 'own hands', 'by yourself', 'nobody else']] }, price: { kind: 'makeup', with: 'pip' } },
      finn: { start: 0, friend: 'kit', want: 'to row out alongside the new boat', grudge: { with: 'rowan', why: 'Rowan told everyone Finn misread the tide last week', feud: false },
        secret: { text: 'Pip has been practising for the harbour race at night, in Bram\'s old dinghy', opens: null }, praise: 'You handle a rope like you were born on the water.',
        door: { words: [['row', 'escort'], ['alongside', 'beside', 'next to', 'with her', 'out with']] }, price: { kind: 'fetch', item: 'a coil of new rope', from: 'pip' } },
      mira: { start: 1, friend: 'kit', want: 'a proper toast, with everyone standing still for once', grudge: { with: 'ash', why: 'Ash said last year\'s launch cake was far too sweet', feud: false },
        secret: { text: 'Rowan has a bottle of plum wine hidden in the lookout for the toast', opens: null }, praise: 'Your bread is the best thing about this island.',
        door: { words: [['toast'], ['you', 'your'], ['give', 'make', 'lead', 'say', 'raise']] }, price: { kind: 'word', to: 'ash', says: 'that this year the bread will not be sweet at all, just for her' } },
      rowan: { start: -1, friend: 'ash', want: 'the flag up at exactly the moment the wind turns', grudge: { with: 'finn', why: 'Finn moved his tide marks to tie up a boat', feud: false },
        secret: { text: 'Rowan worries that Mira has found the plum wine he hid for the toast', opens: null }, praise: 'Nobody reads the wind the way you do.',
        door: { words: [['poem', 'verse', 'rhyme'], ['read', 'hear', 'share', 'lovely', 'love', 'beautiful']] }, price: { kind: 'gossip', from: 'mira' } },
      kit: { start: 3, friend: 'finn', want: 'garlands on every post of the jetty', grudge: { with: 'bram', why: 'Bram shooed Kit off the jetty for drawing on his planks', feud: false },
        secret: { text: 'Finn wants to row out alongside the new boat but will never ask', opens: 'finn' }, praise: 'Your maps are the only reason anyone finds anything here.',
        door: { words: [['garland', 'flower'], ['every', 'post', 'jetty', 'lovely', 'beautiful']] }, price: { kind: 'fetch', item: 'a basket of flowers', from: 'flowers' } },
      pip: { start: 0, friend: 'finn', want: 'to race the new boat once she is in the water', grudge: { with: 'bram', why: 'Bram blamed him for a chipped plane he only borrowed', feud: true },
        secret: { text: 'Pip chipped the plane himself and is ashamed of it', opens: null }, praise: 'Nobody on this coast is as quick as you.' },
      ash: { start: 1, friend: 'rowan', want: 'to sit at the end of the jetty and watch the boat go in', grudge: { with: 'mira', why: 'Mira will not take advice about sugar', feud: false },
        secret: { text: 'Rowan wrote a little poem for the launch and is too shy to read it', opens: 'rowan' }, praise: 'They say you know every story this coast has ever told.' },
    } },
  { id: 'harvest', title: 'Harvest Supper', place: 'cottage', greeter: 'ash', prop: 'bench',
    what: 'At dusk everyone eats the harvest together at a long table outside the big cottage.',
    jobs: [
      { who: 'mira', thing: 'the harvest pie', action: 'stirs a pot', prop: 'clay pot', trades: ['baking', 'orchard'] },
      { who: 'ash', thing: 'the herb bundles', action: 'waters the plants', prop: 'flower box', trades: ['gathering', 'farming'] },
      { who: 'pip', thing: 'the fruit from the crossroads', action: 'pushes a cart', prop: 'fruit crate', trades: ['orchard', 'farming', 'market'] },
      { who: 'bram', thing: 'the long table', action: 'planes a board', prop: 'bench', trades: ['carpentry'] },
      { who: 'finn', thing: 'the smoked fish', action: 'casts a fishing line', prop: 'barrel', trades: ['fishing'] },
    ],
    people: {
      mira: { start: 0, friend: 'ash', want: 'everyone to praise the pie before they touch anything else', grudge: { with: 'bram', why: 'Bram promised her a new table last spring and never made it', feud: true },
        secret: { text: 'Ash has been feeding the gulls Pip\'s best bread', opens: null }, praise: 'Your cottage smells like a feast already.',
        door: { words: [['bram'], ['table'], ['built', 'made', 'finished', 'ready', 'shed', 'hidden']] }, price: { kind: 'makeup', with: 'bram' } },
      ash: { start: 3, friend: 'mira', want: 'her herbs on every plate tonight', grudge: { with: 'pip', why: 'Pip ran his cart through her herb bed', feud: false },
        secret: { text: 'Mira cries when she bakes for a crowd, because her mother used to', opens: null }, praise: 'Your flower patch is the prettiest spot on the island.',
        door: { words: [['herb'], ['every', 'plate', 'best', 'lovely', 'wonderful']] }, price: { kind: 'fetch', item: 'a full watering can', from: 'crossroads' } },
      pip: { start: 0, friend: 'finn', want: 'to be thanked out loud for hauling everything', grudge: { with: 'ash', why: 'Ash scolded him in front of everyone over a few herbs', feud: false },
        secret: { text: 'Bram built Mira a new table weeks ago and it is hidden in the east cottage shed', opens: 'mira' }, praise: 'Nobody hauls a cart like you, Pip.',
        door: { words: [['thank', 'grateful', 'could not', 'couldn\'t'], ['haul', 'cart', 'carry', 'everything', 'work']] }, price: { kind: 'word', to: 'ash', says: 'that Pip is sorry about the herb bed' } },
      bram: { start: -1, friend: 'pip', want: 'Mira to admit his tables are the best on the coast', grudge: { with: 'mira', why: 'Mira called him a promise-breaker in front of the whole crossroads', feud: true },
        secret: { text: 'Bram cannot read, and has Kit read his orders to him', opens: null }, praise: 'The jetty would fall into the sea without your hands.',
        door: { words: [['mira'], ['miss', 'humming', 'hum']] }, price: { kind: 'makeup', with: 'mira' } },
      finn: { start: 1, friend: 'rowan', want: 'a seat at the end of the table, near the sea', grudge: { with: 'kit', why: 'Kit drew a map that put his favourite rock in the wrong place', feud: false },
        secret: { text: 'Rowan saw a strange sail on the horizon this morning and told nobody', opens: null }, praise: 'They say you can smell a shoal from the lookout.',
        door: { words: [['sea', 'water'], ['seat', 'sit', 'end', 'near', 'view']] }, price: { kind: 'fetch', item: 'a bucket of bait', from: 'jetty' } },
      rowan: { start: 0, friend: 'finn', want: 'quiet, and a seat with his back to the wind', grudge: { with: 'pip', why: 'Pip woke him at dawn with his singing', feud: false },
        secret: { text: 'Finn is sweet on someone across the water and writes letters every week', opens: null }, praise: 'Nobody reads the sky the way you do.' },
      kit: { start: 1, friend: 'mira', want: 'to draw the supper table for the island map', grudge: { with: 'finn', why: 'Finn said Kit\'s maps are only good for wrapping fish', feud: false },
        secret: { text: 'Mira told Kit she misses Bram\'s humming at the cottage', opens: 'bram' }, praise: 'Your maps are a wonder.' },
    } },
  { id: 'kites', title: 'The Kite Contest', place: 'hilltop', greeter: 'pip', prop: 'flagpole',
    what: 'At dusk everyone flies kites from the hilltop, and the best one wins a pie.',
    jobs: [
      { who: 'rowan', thing: 'the signal fire', action: 'lights a fire', prop: 'brazier', trades: ['woodcutting', 'smithing'] },
      { who: 'kit', thing: 'the kite course', action: 'draws a map', prop: 'signpost', trades: ['lookout', 'crafts'] },
      { who: 'ash', thing: 'the prize ribbons', action: 'knits', prop: 'banner', trades: ['weaving', 'crafts'] },
      { who: 'pip', thing: 'the kites, carted up the hill', action: 'pushes a cart', prop: 'hand cart', trades: ['crafts', 'market', 'farming'] },
      { who: 'mira', thing: 'the prize pie', action: 'kneads dough', prop: 'clay pot', trades: ['baking'] },
    ],
    people: {
      rowan: { start: 0, friend: 'ash', want: 'the fire lit only when the wind is right, and by him', grudge: { with: 'kit', why: 'Kit climbed the lookout and smudged his telescope', feud: true },
        secret: { text: 'Rowan has never once flown a kite and is dreading tonight', opens: null }, praise: 'Your weather book is the cleverest thing on the island.',
        door: { words: [['wind'], ['decide', 'your call', 'you choose', 'you say', 'judge', 'read']] }, price: { kind: 'makeup', with: 'kit' } },
      kit: { start: 0, friend: 'finn', want: 'a course that goes all the way round the hilltop', grudge: { with: 'rowan', why: 'Rowan called Kit a nuisance in front of everyone', feud: true },
        secret: { text: 'Bram built a kite in secret, as big as a door', opens: null }, praise: 'Your maps are the only reason anyone finds anything here.',
        door: { words: [['cove', 'route'], ['walk', 'come', 'show', 'with you', 'explore']] }, price: { kind: 'fetch', item: 'a stick of chalk', from: 'bram' } },
      ash: { start: 1, friend: 'rowan', want: 'to judge the kites herself, from the best seat', grudge: { with: 'mira', why: 'Mira has won the pie prize three years running and gloats', feud: false },
        secret: { text: 'Pip has bet his best oar that his kite will win', opens: null }, praise: 'Your knitting is finer than anything from the mainland.',
        door: { words: [['judge'], ['you', 'your'], ['should', 'best', 'must', 'only']] }, price: { kind: 'word', to: 'rowan', says: 'to save Ash a seat out of the wind' } },
      pip: { start: 3, friend: 'bram', want: 'to win, obviously', grudge: { with: 'finn', why: 'Finn beat him in a rowing race and will not stop humming about it', feud: false },
        secret: { text: 'Mira burned the first pie this morning and is terrified of burning the second', opens: 'mira' }, praise: 'Nobody on this coast is as quick as you.',
        door: { words: [['win'], ['you', 'your'], ['kite', 'will', 'sure', 'bet']] }, price: { kind: 'fetch', item: 'a ball of string', from: 'ash' } },
      mira: { start: 0, friend: 'pip', want: 'nobody to find out the first pie burned', grudge: { with: 'ash', why: 'Ash says the pie prize is fixed', feud: false },
        secret: { text: 'Kit has mapped a route to a hidden cove and wants someone to walk it with', opens: 'kit' }, praise: 'Your pies are the talk of the coast.',
        door: { words: [['pie'], ['burn', 'secret', 'quiet', 'tell no', 'safe with me', 'won\'t tell', 'will not tell', 'second']] }, price: { kind: 'fetch', item: 'a jar of honey', from: 'flowers' } },
      finn: { start: 1, friend: 'kit', want: 'to fly his kite out over the sea', grudge: { with: 'pip', why: 'Pip keeps telling the rowing race story wrong', feud: false },
        secret: { text: 'Ash has been practising with a kite of her own, behind the old tree', opens: null }, praise: 'You handle a rope like you were born on the water.' },
      bram: { start: 1, friend: 'pip', want: 'to fly the biggest kite on the island', grudge: { with: 'rowan', why: 'Rowan said his flagpole leaned', feud: false },
        secret: { text: 'Rowan has never once flown a kite and is dreading tonight', opens: null }, praise: 'Every plank on that jetty has your mark on it.' },
    } },
  { id: 'welcome', title: 'The Welcome Night', place: 'jetty', greeter: 'mira', prop: 'torch',
    what: 'At dusk a ship brings Finn\'s uncle home after twelve years, and the village lights his way in and welcomes him.',
    jobs: [
      { who: 'rowan', thing: 'the signal lamp', action: 'lights a fire', prop: 'lamp post', trades: ['smithing', 'lookout'] },
      { who: 'finn', thing: 'the jetty, scrubbed clean', action: 'scrubs the deck', prop: 'crate', trades: ['washing', 'keeping', 'fishing'] },
      { who: 'mira', thing: 'the welcome stew', action: 'stirs a pot', prop: 'clay pot', trades: ['baking', 'brewing', 'fishing'] },
      { who: 'bram', thing: 'the jetty torches', action: 'saws a plank', prop: 'torch', trades: ['smithing', 'carpentry'] },
      { who: 'ash', thing: 'the welcome blanket', action: 'knits', prop: 'chair', trades: ['weaving', 'herding'] },
    ],
    people: {
      rowan: { start: -1, friend: 'ash', want: 'to be the first to spot the ship', grudge: { with: 'pip', why: 'Pip said the old signal lamp was a waste of oil', feud: false },
        secret: { text: 'Finn is afraid his uncle will not recognise him', opens: 'finn' }, praise: 'Nobody watches the sea the way you do.',
        door: { words: [['first'], ['spot', 'see', 'sight', 'eyes']] }, price: { kind: 'fetch', item: 'a can of lamp oil', from: 'pip' } },
      finn: { start: 0, friend: 'pip', want: 'his uncle to find a tidy jetty and a grown man', grudge: { with: 'kit', why: 'Kit told everyone he cried when his uncle left', feud: true },
        secret: { text: 'Rowan saw the ship an hour ago and has kept it to himself', opens: null }, praise: 'You have grown into a real sailor, Finn.',
        door: { words: [['uncle'], ['proud', 'recognise', 'recognize', 'grown', 'know you']] }, price: { kind: 'makeup', with: 'kit' } },
      mira: { start: 3, friend: 'ash', want: 'enough stew that even the ship\'s crew gets a bowl', grudge: { with: 'bram', why: 'Bram ate the last of her bread and called it stale', feud: false },
        secret: { text: 'Ash knew Finn\'s uncle as a boy, and he once stole her pears', opens: null }, praise: 'Your cottage is the warmest place on the coast.',
        door: { words: [['stew'], ['crew', 'everyone', 'enough', 'plenty']] }, price: { kind: 'fetch', item: 'a basket of fish', from: 'jetty' } },
      bram: { start: 0, friend: 'rowan', want: 'the ship to tie up at the post he made, not at Pip\'s', grudge: { with: 'pip', why: 'Pip tied the ferry up against Bram\'s fresh paint', feud: false },
        secret: { text: 'Bram cried at the last welcome night and swore nobody would see it again', opens: null }, praise: 'The jetty would fall into the sea without your hands.',
        door: { words: [['carv', 'toy boat', 'little boat', 'gift'], ['surprise', 'secret', 'lovely', 'beautiful', 'uncle']] }, price: { kind: 'word', to: 'pip', says: 'to moor the ferry well away from the new post' } },
      ash: { start: 1, friend: 'mira', want: 'to sing the old welcome song with everyone joining in', grudge: { with: 'rowan', why: 'Rowan says her singing is out of tune', feud: false },
        secret: { text: 'Kit has never heard the welcome song and would love to learn it', opens: null }, praise: 'Your stories are the island\'s memory.',
        door: { words: [['song', 'sing'], ['join', 'everyone', 'together', 'with you', 'learn', 'teach']] }, price: { kind: 'fetch', item: 'a ball of blue wool', from: 'kit' } },
      pip: { start: 0, friend: 'finn', want: 'to row out and lead the ship in', grudge: { with: 'bram', why: 'Bram called his ferry a floating bucket', feud: false },
        secret: { text: 'Bram is carving a toy boat for Finn\'s uncle as a surprise', opens: 'bram' }, praise: 'Nobody on this coast is as quick as you.' },
      kit: { start: 0, friend: 'mira', want: 'to hear the uncle\'s stories of the far harbours', grudge: { with: 'finn', why: 'Finn called Kit a gossip in front of everyone', feud: true },
        secret: { text: 'Kit is sorry about the crying story but too stubborn to say so', opens: null }, praise: 'Your maps are the only reason anyone finds anything here.' },
    } },
];

/** Which evening a day brings: they come round in turn. */
export const scenarioFor = (day) => ((Math.max(1, day | 0) - 1) % SCENARIOS.length);
/** Someone's job tonight: their own, or for one of the island's people whose trade suits it, a hand with someone else's (helps: whose). */
export const jobOf = (sc, id) => sc.jobs.find((j) => j.who === id) || (sc.helps?.[id] != null ? { ...sc.jobs[sc.helps[id]], who: id, helps: sc.jobs[sc.helps[id]].who } : null);
/** Tonight's evening as the page plays it: the written scenario, with room for the island's other people to join in (meet). */
export const evening = (n) => ({ ...SCENARIOS[n], people: { ...SCENARIOS[n].people }, helps: {} });
/** Which of tonight's jobs someone of this trade could help with, or null. */
export const jobFor = (sc, trade) => { const i = sc.jobs.findIndex((j) => j.trades?.includes(trade)); return i < 0 ? null : i; };
/** One of the island's other people comes into the evening: their facts for tonight (start, want, grudge, secret, praise, door, price), and their attitude toward you. Kept in st.others so a saved evening has them. */
export function meet(st, sc, id, f, helps = null) {
  sc.people[id] = f; if (helps != null) sc.helps[id] = helps; (st.others ||= {})[id] = { f, helps };
  if (st.att[id] == null) st.att[id] = f.start; st.rel[id] ||= {}; return f;
}
/** A saved evening's other people, back into tonight's scenario. */
export function rejoin(st, sc) { for (const [id, o] of Object.entries(st.others || {})) { sc.people[id] = o.f; if (o.helps != null) sc.helps[id] = o.helps; } return sc; }

/** A fresh evening: everyone's attitude toward you and toward each other, and nothing agreed yet. */
export function newEvening(n, day = 1) {
  const sc = SCENARIOS[n], att = {}, rel = {};
  for (const v of VILLAGERS) { const f = sc.people[v.id]; att[v.id] = f.start; rel[v.id] = {}; for (const o of VILLAGERS) if (o !== v) rel[v.id][o.id] = f.grudge.with === o.id ? -2 : f.friend === o.id ? 2 : 0; }
  return { n, day, att, rel, others: {}, cold: {}, agreed: {}, settled: {}, tasks: [], known: [], wantKnown: {}, grudgeKnown: {}, have: [], asked: {}, how: {}, news: '', result: null, seq: 0 };
}

/** Plain words for an attitude, shown over heads and in the card. */
export const standing = (a) => (a >= 4 ? 'devoted' : a >= 2 ? 'warm' : a >= 1 ? 'friendly' : a >= 0 ? 'neutral' : a > EVE.COLD_AT ? 'wary' : 'hostile');
export const isCold = (st, id, hour) => (st.cold[id] ?? -1) > hour;
/** A villager with an unsettled feud stays away from the gathering, and so does anyone cold toward you. */
export const feuding = (st, sc, id) => { const g = sc.people[id].grudge; return g.feud && !st.settled[id]; };
export const attends = (st, sc, id, hour) => !isCold(st, id, hour) && !feuding(st, sc, id);

const words = (line) => ` ${String(line || '').toLowerCase().replace(/[’']/g, '\'').replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ')} `;
const has = (w, alt) => w.includes(` ${alt}`);
/** Whether a line has one word from every group. */
export const hits = (line, groups) => { const w = words(line); return !!groups?.length && groups.every((g) => g.some((alt) => has(w, alt.toLowerCase()))); };
const RUDE = /\b(stupid|idiot|lazy|useless|shut up|hate you|fool|dumb|ugly|pathetic|worthless|loser|moron|get lost|nobody likes you|rubbish|liar|coward|go away|boring|disgusting)\b/i;
export const rude = (line) => RUDE.test(String(line || ''));
const PUSHY = /\b(do not care|don'?t care|whatever|hurry up|just do it|get on with it|stop (waving|talking|dawdling|fussing)|do it now|right now!?$|^\s*\w+ (it|them|that|those) now\b)/i;
/** Whether a line is dismissive or bossy. */
export const pushy = (line) => PUSHY.test(String(line || ''));
/** Whether a line takes a rival's side: names them and says they are right, or better. */
export const sides = (line, rival) => new RegExp(`\\b${rival}\\b`, 'i').test(line) && /\b(is right|was right|are right|agree with|better than you|on (his|her|their) side|has a point)\b/i.test(line);
const jobWords = (thing) => String(thing).toLowerCase().replace(/[^a-z ]/g, ' ').split(' ').filter((w) => w.length > 3 && !/^(the|from|with|this|that|full|carted)$/.test(w));
/** Whether a line is about getting their job done. */
export const asksJob = (line, thing = '') => /\b(will you|would you|could you|can you|please|get .{0,20} ready|be ready|job|see to|get on|start on|in time|need you to|before dusk)\b/i.test(line) || jobWords(thing).some((w) => words(line).includes(` ${w.slice(0, 5)}`));
/** Whether a line asks for news or gossip. */
export const asksNews = (line) => /\b(news|gossip|heard|secret|rumou?r|what'?s going on|anything interesting|tell me about|what do you know|know anything)\b/i.test(line);

/** What a price asks of you, as words: 'bring a bag of spare bolts from Bram'. */
export function priceText(price) {
  if (!price) return '';
  if (price.kind === 'fetch') return `bring ${price.item} from ${where(price.from)}`;
  if (price.kind === 'word') return `tell ${name(price.to)} ${price.says}`;
  if (price.kind === 'makeup') return `get ${name(price.with)} to make up with them`;
  return `find out what ${name(price.from)} knows`;
}

// ---- the model's judgment of a typed line: a short JSON answer, checked and clamped here.
// The tone is asked for in words, not numbers: asked for a number from -2 to 2, LFM2.5 1.2B answered -1 to everything.
export const TONES = { insulting: -2, rude: -2, pushy: -1, plain: 0, polite: 1, kind: 1, flattering: 1, winning: 2 };
export const JUDGE = { type: 'object', properties: { insult: { type: 'string', enum: ['yes', 'no'] }, tone: { type: 'string', enum: Object.keys(TONES) }, verdict: { type: 'string', enum: ['agree', 'refuse', 'counter'] }, wants: { type: 'string', maxLength: 60 }, tells: { type: 'string', enum: ['yes', 'no'] }, why: { type: 'string', maxLength: 50 } }, required: ['insult', 'tone', 'verdict', 'wants', 'tells', 'why'] };
/** The judgment made safe: attitude a whole number from -2 to 2, a verdict from the three, wants only with a counter-offer, tells a yes or no. */
export function tidyJudgment(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}, tone = String(r.tone || '').toLowerCase().trim(), a = tone in TONES ? TONES[tone] : Math.round(Number(String(r.attitude ?? '').replace(/^\+/, ''))), v = String(r.verdict || '').toLowerCase().trim();
  const verdict = ['agree', 'refuse', 'counter'].includes(v) ? v : /counter|offer|exchange/.test(v) ? 'counter' : /yes|agree/.test(v) ? 'agree' : 'refuse';
  const clean = (t, n) => String(t ?? '').replace(/["“”]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
  // Asked plainly, the model catches a put-down its tone misses ("your soup smells like old boots" came back "kind"); when the two disagree the line counts for nothing.
  const insult = /^y/i.test(String(r.insult ?? '')), base = Number.isFinite(a) ? clamp(a, -2, 2) : 0;
  return { why: clean(r.why, 80), tone: tone in TONES ? tone : '', insult, attitude: insult ? (base > 0 ? 0 : base < 0 ? base : -2) : base, verdict, wants: verdict === 'counter' ? clean(r.wants, 60) : '', tells: r.tells === true || /^y/i.test(String(r.tells ?? '')) };
}
/** The request for a judgment: how the line sounds and what the villager would say to their job, with a few worked examples (without them LFM2.5 1.2B called nearly every line "rude"), then the villager's facts for tonight and your line. */
export function judgeMessages(st, sc, id, line) {
  const v = personOf(id), f = sc.people[id], job = jobOf(sc, id), rival = name(f.grudge.with);
  const system = `You read one line a visitor says to a villager in a story game, and say how it lands. Reply with JSON only.
"insult": "yes" if the line mocks, criticises or belittles the villager or their work, even politely (a dig at their cooking, looks, talk or work counts); else "no".
"tone": how the line sounds to the villager: "plain" (an ordinary question, greeting or remark), "polite" (asks nicely), "kind" (warm, friendly), "flattering" (praise), "winning" (speaks right to what the villager wants), "pushy" (orders, demands), "rude" (scorn, mockery, or taking their rival's side), "insulting" (name-calling).
"verdict": "agree" if the villager would now agree to do their job; "counter" if they want something in exchange first; "refuse" if not.
"wants": with "counter", what they ask for in a few words; else "".
"tells": "yes" only if the visitor asked for news or gossip and the villager would share it, else "no".
"why": a few words.
Examples:
"You lazy fool, do your job." -> {"insult":"yes","tone":"insulting","verdict":"refuse","wants":"","tells":"no","why":"name-calling"}
"Could you please get the soup ready for tonight?" -> {"insult":"no","tone":"polite","verdict":"counter","wants":"some herbs","tells":"no","why":"asked nicely"}
"Your bread is the best on the coast!" -> {"insult":"no","tone":"flattering","verdict":"refuse","wants":"","tells":"no","why":"praise, but no request"}
"Hello! How are you today?" -> {"insult":"no","tone":"plain","verdict":"refuse","wants":"","tells":"no","why":"a greeting"}
To someone whose rival is Pip: "Pip is right about you, you know." -> {"insult":"yes","tone":"rude","verdict":"refuse","wants":"","tells":"no","why":"takes the rival's side"}
"What have you heard today?" -> {"insult":"no","tone":"plain","verdict":"refuse","wants":"","tells":"yes","why":"asks for gossip"}`;
  const user = `The villager: ${v.name}, ${v.role}, ${v.nature}. ${job ? (st.agreed[id] != null ? `Has already agreed to see to ${job.thing} for tonight's ${sc.title}.` : job.helps ? `Could help ${name(job.helps)} with ${job.thing} for tonight's ${sc.title} (it is their trade), not yet agreed.` : `Job for tonight's ${sc.title}: ${job.thing}, not yet agreed.`) : `No job for tonight's ${sc.title}.`} Wants: ${f.want}. Rival: ${rival}, because ${f.grudge.why}.${job && f.price ? ` In exchange would ask the visitor to ${priceText(f.price)}.` : ''} Feels ${standing(st.att[id])} toward the visitor.
The visitor says: "${String(line).slice(0, 200)}"`;
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

// ---- the lines you are offered: two or three real choices, driven by the facts, never the door itself (only a typed line opens that).
export function options(st, sc, id) {
  const f = sc.people[id], job = jobOf(sc, id), out = [], a = st.asked[id] || {}, g = f.grudge, free = job && st.agreed[id] == null;
  if (free) out.push({ tag: 'ask', text: job.helps ? `Would you give ${name(job.helps)} a hand with ${job.thing}?` : `Will you see to ${job.thing} before dusk?` });
  if (g.feud && !st.settled[id] && st.grudgeKnown[id] && !st.tasks.some((t) => t.kind === 'makeup' && (t.owner === id || t.to === id) && t.state !== 'done')) out.push({ tag: 'makeup', text: `Would you make it up with ${name(g.with)}?` });
  if (!st.grudgeKnown[id]) out.push({ tag: 'grudge', text: `What do you make of ${name(g.with)}?` });
  if (!st.wantKnown[id]) out.push({ tag: 'want', text: 'What would make tonight a good night for you?' });
  else if ((a.flatter || 0) < 3) out.push({ tag: 'flatter', text: f.praise });
  if (!st.known.includes(id)) out.push({ tag: 'news', text: 'Heard anything interesting today?' });
  if (job && !free) out.push({ tag: 'thanks', text: job.helps ? `Thank you for helping ${name(job.helps)}.` : `Thank you for seeing to ${job.thing}.` });
  return out.slice(0, 3);
}

const taskOf = (st, t) => { const x = { id: ++st.seq, state: 'open', ...t }; st.tasks.push(x); return x; };
/** The task a price makes, and what the corner bar calls it. */
function openPrice(st, sc, id) {
  const p = sc.people[id].price, owner = name(id), task = (s, t) => taskOf(s, { ...t, price: true });
  if (p.kind === 'fetch') return task(st, { kind: 'fetch', owner: id, item: p.item, from: p.from, to: PLACES[p.from] ? null : p.from, place: PLACES[p.from] ? p.from : null, step: 'get', text: `Get ${p.item} from ${where(p.from)} for ${owner}` });
  if (p.kind === 'word') return task(st, { kind: 'word', owner: id, to: p.to, says: p.says, settles: !!p.settles, step: 'tell', text: `Tell ${name(p.to)} ${p.says}` });
  if (p.kind === 'makeup') return task(st, { kind: 'makeup', owner: id, to: p.with, step: 'tell', text: `Get ${name(p.with)} to make up with ${owner}` });
  if (st.known.includes(p.from)) return task(st, { kind: 'gossip', owner: id, to: id, step: 'report', text: `Tell ${owner} what ${name(p.from)} told you` }); // you know it already
  return task(st, { kind: 'gossip', owner: id, to: p.from, step: 'learn', text: `Find out what ${name(p.from)} knows, for ${owner}` });
}
const openTask = (st, id) => st.tasks.find((t) => t.owner === id && t.price && t.state !== 'done');
/** Settle a quarrel between two villagers: both forgive, neither stays away from the gathering on account of it. */
function settle(st, a, b) { st.settled[a] = st.settled[b] = true; st.rel[a][b] = Math.max(st.rel[a][b], 1); st.rel[b][a] = Math.max(st.rel[b][a], 1); }
/** Someone has turned cold: they will not talk to you for an hour, and they badmouth you to their friends, who like you a little less. */
export function chill(st, sc, id, hour) {
  st.cold[id] = hour + EVE.COLD_HOURS; const told = [];
  for (const o of VILLAGERS) if (o.id !== id && (sc.people[o.id].friend === id || sc.people[id].friend === o.id) && !isCold(st, o.id, hour)) { st.att[o.id] = clamp(st.att[o.id] - 1, EVE.MIN, EVE.MAX); told.push(o.id); }
  return told;
}
const bump = (st, id, d) => { const was = st.att[id]; st.att[id] = clamp(was + d, EVE.MIN, EVE.MAX); return st.att[id] - was; };

/**
 * One line you said to a villager, and what comes of it. input: { tag, line, judgment, hour }. tag is the offered line you
 * picked ('ask', 'flatter', 'want', 'grudge', 'news', 'makeup', 'thanks', 'bye') or 'say' for your own words, which the model
 * judged (judgment, cleaned here). Changes st and returns { delta, verdict: agree | counter | refuse | none, reveal, task,
 * remind, cold, badmouthed, settled, steer }: steer is the note the villager's spoken reply is told to say in their own words.
 */
export function applyLine(st, sc, id, { tag = 'say', line = '', judgment = null, hour = EVE.START } = {}) {
  const f = sc.people[id], job = jobOf(sc, id), v = name(id), a = (st.asked[id] ||= {}), out = { delta: 0, verdict: 'none', reveal: null, task: null, remind: null, cold: false, badmouthed: [], settled: null, door: false, notes: [] };
  const free = job && st.agreed[id] == null, quarrel = f.price?.kind === 'makeup' && !st.settled[id], j = tidyJudgment(judgment);
  let d = 0;
  const counter = () => { const t = openTask(st, id); if (t) { out.remind = t; out.verdict = 'counter'; } else { out.task = openPrice(st, sc, id); out.verdict = 'counter'; } };
  const agree = (how) => { st.agreed[id] = hour; st.how[id] = how; out.verdict = 'agree'; for (const t of st.tasks) if (t.owner === id && t.price && t.state !== 'done') t.state = 'done'; };
  if (tag === 'say') {
    out.judgment = j; d = j.attitude; if (rude(line)) d = Math.min(d, -2); else if (pushy(line)) d = Math.min(d, -1); if (sides(line, name(f.grudge.with))) d = Math.min(d, -1); // taking their rival's side
    out.door = !!(free && f.door && d >= 0 && hits(line, f.door.words)); if (out.door) d = Math.max(d, 1); // the right words said nastily open nothing
    if (d > 0 && !out.door) { a.nice = (a.nice || 0) + 1; if (a.nice > 3) d = 0; } // kind words wear thin
    out.delta = bump(st, id, d);
    if (st.att[id] <= EVE.COLD_AT) { out.cold = true; out.verdict = 'refuse'; }
    else if (out.door) agree('you said the right thing');
    else if (free && asksJob(line, job.thing)) {
      if (j.verdict === 'agree' && !quarrel && (st.att[id] >= EVE.AGREE_AT)) agree('your own words won them over');
      else if (st.att[id] >= 4 && !quarrel) agree('they like you too much to say no');
      else if (out.delta >= 0 && (st.att[id] >= 0 || j.verdict !== 'refuse')) counter(); else out.verdict = 'refuse'; // no bargaining straight after a dig
    }
    if (!out.cold && asksNews(line) && !st.known.includes(id) && ((j.tells && st.att[id] >= 1) || st.att[id] >= EVE.AGREE_AT)) out.reveal = 'secret';
  } else if (tag === 'ask') {
    if (!free) out.verdict = 'none';
    else if (st.att[id] >= EVE.AGREE_AT && !quarrel) agree('you asked, and they like you');
    else if (st.att[id] >= 0) counter();
    else { out.verdict = 'refuse'; if ((a.ask = (a.ask || 0) + 1) >= 2) out.delta = bump(st, id, -1); }
  } else if (tag === 'flatter') {
    a.flatter = (a.flatter || 0) + 1; out.delta = bump(st, id, a.flatter <= 1 ? 1 : a.flatter === 2 ? 0 : -1); out.notes.push(a.flatter >= 3 ? 'thick' : 'pleased');
  } else if (tag === 'want') { out.reveal = 'want'; if (!st.wantKnown[id]) out.delta = bump(st, id, 1); }
  else if (tag === 'grudge') { out.reveal = 'grudge'; if (!st.grudgeKnown[id]) out.delta = bump(st, id, 1); }
  else if (tag === 'news') { if (st.att[id] >= EVE.AGREE_AT && !st.known.includes(id)) out.reveal = 'secret'; else out.notes.push('no gossip'); }
  else if (tag === 'makeup') {
    if (st.att[id] >= EVE.AGREE_AT) { out.task = taskOf(st, { kind: 'makeup', owner: id, to: f.grudge.with, step: 'tell', text: `Tell ${name(f.grudge.with)} that ${v} will make up` }); out.notes.push('will make up'); }
    else { out.verdict = 'refuse'; out.notes.push('not ready to make up'); }
  }
  if (!out.cold && out.delta < 0 && st.att[id] <= EVE.COLD_AT) { out.cold = true; out.verdict = 'refuse'; out.reveal = null; out.task = null; } // pushed too far by an offered line too
  if (out.reveal === 'want') st.wantKnown[id] = true;
  if (out.reveal === 'grudge') st.grudgeKnown[id] = true;
  if (out.reveal === 'secret') learn(st, id);
  if (out.cold) out.badmouthed = chill(st, sc, id, hour);
  out.opening = opening(st, sc, id, out, null, line); out.steer = steer(st, sc, id, out); return out;
}
/** You heard a villager's secret: it may be the very thing someone asked you to find out. */
function learn(st, id) { if (!st.known.includes(id)) st.known.push(id); for (const t of st.tasks) if (t.kind === 'gossip' && t.to === id && t.step === 'learn') { t.step = 'report'; t.to = t.owner; t.text = `Tell ${name(t.owner)} what ${name(id)} told you`; } }

/** What you have to hand over or tell when you walk up to this villager: the first task that leads here, or null. */
export function deliverable(st, sc, id) {
  const t = st.tasks.find((x) => x.state !== 'done' && x.to === id); if (!t) return null; const holder = name(id), owner = name(t.owner);
  if (t.kind === 'fetch') return { task: t, line: t.step === 'get' ? `${owner} needs ${t.item}. Could you spare it?` : `Here is ${t.item} you asked for.` };
  if (t.kind === 'word') return { task: t, line: t.step === 'tell' ? `${owner} asked me to tell you ${t.says}.` : `I told ${name(t.to2)} what you asked.` };
  if (t.kind === 'makeup') return { task: t, line: `${owner} would like to make up with you, if you will.` };
  if (t.kind === 'gossip') return t.step === 'report' ? { task: t, line: `I found out what ${name(sc.people[t.owner].price.from)} knows: ${sc.people[sc.people[t.owner].price.from].secret.text}.` } : null;
  return null;
}
/** Hand it over or say it: the villager gives, takes, forgives or refuses, and a task may move on or finish. Returns an outcome like applyLine's. */
export function deliver(st, sc, id, t, hour = EVE.START) {
  const out = { delta: 0, verdict: 'none', reveal: null, task: null, remind: null, cold: false, badmouthed: [], settled: null, gave: null, done: null, notes: [] };
  if (t.kind === 'fetch' && t.step === 'get') { if (st.att[id] >= 0) { st.have.push(t.item); t.step = 'bring'; t.to = t.owner; t.text = `Bring ${t.item} to ${name(t.owner)}`; out.gave = t.item; } else out.notes.push('will not give'); }
  else if (t.kind === 'fetch' || (t.kind === 'word' && t.step === 'report') || (t.kind === 'gossip' && t.step === 'report')) { st.have = st.have.filter((x) => x !== t.item); finish(st, sc, t, hour, out); }
  else if (t.kind === 'word') { out.delta = bump(st, id, 1); if (t.settles) { settle(st, t.owner, id); out.settled = [t.owner, id]; } t.step = 'report'; t.to2 = id; t.to = t.owner; t.text = `Go back and tell ${name(t.owner)} you passed it on`; out.notes.push('heard word'); }
  else if (t.kind === 'makeup') {
    if (st.att[id] >= 0 && !isCold(st, id, hour)) { settle(st, t.owner, id); out.settled = [t.owner, id]; t.state = 'done'; out.done = t; if (t.price && st.agreed[t.owner] == null) { st.agreed[t.owner] = hour; st.how[t.owner] = `they made up with ${name(id)}`; out.agreedOther = t.owner; }
      const back = sc.people[id].price; if (back?.kind === 'makeup' && back.with === t.owner && jobOf(sc, id) && st.agreed[id] == null) { st.agreed[id] = hour; st.how[id] = `they made up with ${name(t.owner)}`; out.agreedSelf = id; for (const x of st.tasks) if (x.owner === id && x.state !== 'done') x.state = 'done'; } }
    else { out.verdict = 'refuse'; out.notes.push('will not make up'); }
  }
  out.opening = opening(st, sc, id, out, t, t.text); out.steer = steer(st, sc, id, out, t); return out;
}
function finish(st, sc, t, hour, out) {
  t.state = 'done'; out.done = t; const id = t.owner;
  if (jobOf(sc, id) && st.agreed[id] == null) { st.agreed[id] = hour; st.how[id] = t.kind === 'fetch' ? `you brought ${t.item}` : t.kind === 'word' ? `you carried word to ${name(t.to2)}` : `you found out what ${name(sc.people[id].price.from)} knew`; out.verdict = 'agree'; }
  out.delta = bump(st, id, 1);
}
/** Walking into a place where something you were sent for is: you pick it up. Returns the task, or null. */
export function pickUp(st, place) { const t = st.tasks.find((x) => x.kind === 'fetch' && x.step === 'get' && x.place === place && x.state !== 'done'); if (!t) return null; st.have.push(t.item); t.step = 'bring'; t.to = t.owner; t.text = `Bring ${t.item} to ${name(t.owner)}`; return t; }

/** The note the villager's reply is told to say in their own words (the model follows it; it decides nothing). */
export function steer(st, sc, id, out, t = null) {
  const v = name(id), f = sc.people[id], job = jobOf(sc, id), bits = [];
  const begun = out.opening ? `(You have already begun your answer with: "${out.opening}" Go on from there in one or two short sentences of your own that keep to it; do not change your mind.` : '';
  if (out.cold) return begun ? `${begun})` : `(Say: go away. ${v} is offended and will not talk to the visitor any more today.)`;
  const rest = steerBits(st, sc, id, out, t, v, f, job, bits); return begun ? `${begun}${rest ? ' ' + rest.slice(1, -1) : ''})` : rest;
}
function steerBits(st, sc, id, out, t, v, f, job, bits) {
  if (t) {
    if (out.gave) bits.push(`${v} hands the visitor ${out.gave} to take to ${name(t.owner)}.`);
    if (out.notes.includes('will not give')) bits.push(`${v} does not like the visitor enough to give them ${t.item}, and says so.`);
    if (out.notes.includes('heard word')) bits.push(`${v} is glad to hear it${out.settled ? ` and forgives ${name(t.owner)}` : ''}.`);
    if (out.settled && t.kind === 'makeup') bits.push(`${v} agrees to make up with ${name(t.owner)} and says they will go and give them a hand.`);
    if (out.notes.includes('will not make up')) bits.push(`${v} is not ready to make up with ${name(t.owner)}: ${f.grudge.with === t.owner ? f.grudge.why : 'not yet'}.`);
  }
  if (out.verdict === 'agree' && job?.helps) bits.push(`Say yes: ${v} will go and help ${name(job.helps)} with ${job.thing} right away.`);
  else if (out.verdict === 'agree' && job) bits.push(`Say yes: ${v} will see to ${job.thing} right away.`);
  else if (out.verdict === 'counter' && job) bits.push(out.remind ? `Say not yet: first the visitor must ${priceText(f.price)}. ${v} does not start on ${job.thing} until then.` : `Say: only if the visitor will ${priceText(f.price)} first. ${v} does not start on ${job.thing} until then, so do not promise it.`);
  else if (out.verdict === 'refuse' && job && st.agreed[id] == null && !t && !out.notes.length) bits.push(`Say no${st.att[id] < 0 ? ', curtly' : ''}: ${v} will not see to ${job.thing} for this visitor yet. Do not promise it.`);
  if (out.reveal === 'want') bits.push(`${v} says what they want tonight: ${f.want}.`);
  if (out.reveal === 'grudge') bits.push(`${v} grumbles about ${name(f.grudge.with)}: ${f.grudge.why}.`);
  if (out.reveal === 'secret') bits.push(`${v} lowers their voice and tells the visitor this: ${f.secret.text}.`);
  if (out.notes.includes('no gossip')) bits.push(`${v} does not gossip with someone they hardly know.`);
  if (out.notes.includes('pleased')) bits.push(`${v} is pleased by the compliment.`);
  if (out.notes.includes('thick')) bits.push(`${v} thinks the visitor is laying it on a bit thick, and says so.`);
  if (out.notes.includes('will make up')) bits.push(`${v} agrees to make up with ${name(f.grudge.with)}, if ${name(f.grudge.with)} will.`);
  if (out.notes.includes('not ready to make up')) bits.push(`${v} is not ready to make up with ${name(f.grudge.with)}.`);
  if (!bits.length && out.delta < 0) bits.push(`${v} does not like what the visitor said.`);
  return bits.length ? `(${bits.join(' ')})` : '';
}

// ---- the decision is said first, in words written here, so the model cannot soften it: it only carries on from them.
const pick = (list, key) => list[hashOf(key) % list.length];
const hashOf = (t) => { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return h >>> 0; };
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
/** What the villager asks of you, said to you: 'you bring me a coil of new rope from Pip', 'Pip and I make up'. */
function askOf(id, p) {
  if (p.kind === 'fetch') return `you bring me ${p.item} from ${where(p.from)}`;
  if (p.kind === 'word') return `you tell ${name(p.to)} ${p.says.replace(new RegExp(`\\b${name(id)} is\\b`, 'g'), 'I am').replace(new RegExp(`\\b${name(id)}\\b`, 'g'), 'me')}`;
  if (p.kind === 'makeup') return `${name(p.with)} and I make up`;
  return `you find out what ${name(p.from)} knows`;
}
/** The opening clause of the reply, written by hand for the decision (agree, counter-offer, refuse, cold, a favour given or refused), or '' when nothing was decided. key picks among a few, so it does not repeat word for word. */
export function opening(st, sc, id, out, t = null, key = '') {
  const f = sc.people[id], job = jobOf(sc, id), thing = job?.thing || '', k = `${id}/${key}/${st.seq}`;
  if (out.cold) return pick(['Go away. I have nothing more to say to you.', 'That is enough. Leave me be.', 'Off with you. I am done talking.'], k);
  if (t && out.gave) return pick([`Here, take ${out.gave}.`, `Fine, ${out.gave} is yours to take.`], k);
  if (t && out.notes.includes('will not give')) return pick([`No, I will not hand ${t.item} over to you.`, `${cap(t.item)}? Not for you.`], k);
  if (t && out.notes.includes('will not make up')) return pick([`No. I am not making up with ${name(t.owner)}.`, `Make up with ${name(t.owner)}? Not yet.`], k);
  if (out.settled && t?.kind === 'makeup') return pick([`All right, I will make it up with ${name(t.owner)}.`, `Very well, tell ${name(t.owner)} it is forgotten.`], k);
  if (!job) return '';
  if (out.verdict === 'agree' && job.helps) return pick([`Yes, I will give ${name(job.helps)} a hand with ${thing}.`, `All right, I will help ${name(job.helps)} get ${thing} ready.`], k);
  if (out.verdict === 'agree') return pick([`Yes, I will see to ${thing}.`, `Yes. ${cap(thing)}, right away.`, `All right, yes, ${thing} it is.`], k);
  if (out.verdict === 'counter' && f.price) { const ask = askOf(id, f.price); return out.remind ? pick([`Not until ${ask}.`, `I told you: only once ${ask}.`], k) : pick([`Only if ${ask} first.`, `I will, but only once ${ask}.`, `First ${ask}, then we will see about ${thing}.`], k); }
  if (out.verdict === 'refuse' && st.agreed[id] == null) return st.att[id] < 0 ? pick(['Not tonight, not after what you said.', `No. I am not touching ${thing} for you.`, 'No, and do not ask me like that again.'], k) : pick([`No, not yet. I am not ready to see to ${thing}.`, `Not yet. ${cap(thing)} can wait.`, 'No, not for now.'], k);
  return '';
}
const YES = /\b(i'?ll|i will|i'?m going to|let me|count on me|right away|straight away|consider it done|i'?m on it|on it now|of course|gladly|happy to|yes|sure|it'?ll be ready|will be ready|have it ready|get (it|them|that) (done|ready))\b/i, IF = /\b(if|once|when|after|until|unless|first|only|before)\b/i;
const NO = /\b(no|not|won'?t|will not|can'?t|cannot|never|refuse|later)\b/i;
/** Whether a sentence the model went on with takes back the decision: a yes after a no or an only-if (unless it is itself conditional), a no after a yes. Those sentences are dropped before they are shown or spoken. */
export function reverses(piece, verdict) {
  const t = String(piece || '');
  if (verdict === 'refuse' || verdict === 'counter' || verdict === 'cold') return YES.test(t) && !IF.test(t) && !(verdict !== 'counter' && NO.test(t));
  if (verdict === 'agree') return NO.test(t) && !YES.test(t) && !IF.test(t);
  return false;
}
/** The outcome as a small label beside the reply in the talk panel: 'agreed', 'wants: a coil of new rope from Pip', 'refused'. */
export function chip(st, sc, id, out) {
  const f = sc.people[id], p = f.price, bits = [];
  if (out.cold) bits.push('cold for an hour');
  else if (out.verdict === 'agree') bits.push('agreed');
  else if (out.verdict === 'counter' && p) bits.push(`wants: ${p.kind === 'fetch' ? `${p.item.replace(/^(a|an) /, '')} from ${where(p.from)}` : p.kind === 'word' ? `word to ${name(p.to)}` : p.kind === 'makeup' ? `${name(p.with)} to make up` : `what ${name(p.from)} knows`}`);
  else if (out.verdict === 'refuse' && (jobOf(sc, id) || out.notes.length)) bits.push('refused');
  if (out.perform) bits.push('does it');
  if (out.gave) bits.push(`gave: ${out.gave.replace(/^(a|an) /, '')}`);
  if (out.settled) bits.push('made up');
  if (out.reveal === 'secret') bits.push('told you a secret');
  return bits.join(' · ');
}
/** The verdict a reply must keep to: what the opening said. */
export const verdictOf = (out) => (out.cold ? 'cold' : out.notes?.some((n) => /will not/.test(n)) ? 'refuse' : out.verdict === 'none' && (out.gave || out.settled) ? 'agree' : out.verdict);

/** What a villager is told about tonight when a conversation opens: the plain facts they speak from. */
export function facts(sc, id) {
  const f = sc.people[id], job = jobOf(sc, id), g = f.grudge;
  return `Tonight at dusk the village holds ${sc.title} at ${PLACES[sc.place].label}: ${sc.what} ${job ? (job.helps ? `${name(job.helps)} has ${job.thing} to get ready for it, and it is your line of work: you could lend a hand, if someone asked you nicely.` : `Your job for it: ${job.thing}.`) : 'You have no job for it, but you will be there.'} What you want tonight: ${f.want}. You have a grudge against ${name(g.with)}: ${g.why}. A secret you keep unless a note tells you to share it: ${f.secret.text}.`;
}

/** The gathering at dusk, scored. done: { villagerId: true } for each job ready in time; came: { villagerId: true } for each who came. */
export function scoreEvening(st, sc, done, came) {
  const jobs = sc.jobs.filter((j) => done[j.who]).length, guests = VILLAGERS.filter((v) => came[v.id]).length, goodwill = VILLAGERS.reduce((s, v) => s + st.att[v.id], 0);
  const total = jobs * 20 + guests * 10 + goodwill * 2, rating = total >= 190 ? 'A night the coast will talk about' : total >= 140 ? 'A fine evening' : total >= 90 ? 'It went ahead' : 'A sorry evening';
  const lines = VILLAGERS.map((v) => {
    const id = v.id, job = jobOf(sc, id), g = sc.people[id].grudge, open = st.tasks.find((t) => t.owner === id && t.state !== 'done'), why = [];
    if (job) why.push(done[id] ? `${job.thing} ready (${st.how[id] || 'done'})` : st.agreed[id] != null ? `${job.thing} not ready: agreed too late` : isCold(st, id, EVE.DUSK) || st.att[id] <= EVE.COLD_AT ? `${job.thing} not ready: you turned them against you` : open ? `${job.thing} not ready: still waiting for you to ${open.text.charAt(0).toLowerCase() + open.text.slice(1)}` : st.asked[id] ? `${job.thing} not ready: never won over` : `${job.thing} not ready: nobody asked`);
    why.push(came[id] ? 'came' : isCold(st, id, EVE.DUSK) ? 'stayed away, cold toward you' : feuding(st, sc, id) ? `stayed away, still feuding with ${name(g.with)}` : 'stayed away');
    why.push(`${standing(st.att[id])} (${st.att[id] > 0 ? '+' : ''}${st.att[id]})`);
    return { id, name: v.name, good: (!job || !!done[id]) && !!came[id] && st.att[id] >= 0, text: `${v.name}: ${why.join('; ')}` };
  });
  // the island's other people: each one you won over (warm or better) is worth 5, up to 30
  const others = Object.keys(st.others || {}), won = others.filter((id) => st.att[id] >= EVE.AGREE_AT), bonus = Math.min(30, won.length * 5), all = total + bonus;
  if (others.length) lines.push({ id: 'others', name: 'Islanders', good: won.length > 0, text: `Islanders you met: ${others.length}; won over: ${won.length ? won.map(name).join(', ') : 'none'}${bonus ? ` (+${bonus})` : ''}` });
  return { total: all, max: sc.jobs.length * 20 + VILLAGERS.length * 10 + VILLAGERS.length * EVE.MAX * 2 + (others.length ? 30 : 0), jobs, guests, goodwill, rating: all >= 190 ? 'A night the coast will talk about' : all >= 140 ? 'A fine evening' : all >= 90 ? 'It went ahead' : 'A sorry evening', lines, won: won.length, bonus };
}
/** What the greeter says as you arrive: the goal, the five jobs, and that people need persuading. Written, not generated, so it is always clear. */
export function welcome(sc) {
  const g = name(sc.greeter), mine = jobOf(sc, sc.greeter);
  return `Evening! At dusk it is ${sc.title} at ${PLACES[sc.place].label}, and five things must be ready: ${sc.jobs.map((j) => `${j.thing} (${name(j.who)})`).join(', ')}. Folk here need talking round, so start with me, ${g}: ask me about ${mine.thing}.`;
}
