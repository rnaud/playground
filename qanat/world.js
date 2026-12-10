// The world of Qanat: rooms (16x12 tiles of 32 px), what stands in them, who lives there, and what they say.
// Tile legend. Solid unless marked walkable.
//   .  sand / floor (walk)        ,  paved path (walk)        v  dry basin floor (walk)
//   D  dune bank                  R  red rock / cliff          #  city wall
//   h  house                      t  tent                      T  the great tree's trunk
//   W  the well                   S  the ship                  B  bone / giant remains
//   K  the giant's skull          m  the skull's mouth (walk: the door to the cave)
//   ~  deep water                 X  cave wall                 M  mural wall
//   V  giant's teeth              =  stone water gutter        Y  hearth wall
//   H  the Hearth butte           d  the Hearth door (walk once opened)
//   o  the ball's groove (walk)   p  palm / dry shrub          F  camp fire
//   g  a glyph seal in a wall (opens when shot with fluid)
export const TILE = 32, COLS = 16, ROWS = 12;
export const WALK = new Set(['.', ',', 'v', 'm', 'o', 'd']);

export const ROOMS = {
  // ---------------------------------------------------------------- the desert (3 x 3)
  'o:0,0': { name: 'The Great Ribcage', area: 'desert', map: [
    'DDDDDDDDDDDDDDDD',
    'DD............DD',
    'D..B.B.B.B.B...D',
    'D..B.......B...D',
    'D..B.......B...D',
    'D..B.......B...D',
    'D..B.B.B.B.B...D',
    'D..............D',
    'D.....DD.......D',
    'D..........DD..D',
    'DD............DD',
    'DDDDDD....DDDDDD'],
    paint: 'a huge bleached ribcage of a long-dead giant lying in the dunes: the rib bones B rise from the sand in two curved rows, an enclosure of ribs open in the middle; scattered vertebrae; dune banks D frame the room, an opening to the south',
  },
  'o:1,0': { name: 'Qanat', area: 'city', map: [
    '################',
    '##hh##TTTT##hh##',
    '#hh..TTTTTT..hh#',
    '#....TTTTTT....#',
    '#.....TTTT.....#',
    '#..............,',
    '#..h....,,....,,',
    '#.hh...WW,...hh#',
    '#.....,WW,...hh#',
    '#h....,,,,.....#',
    '##.....,,.....##',
    '######.,,.######'],
    paint: 'the plaza of an old desert city: the enormous grey-violet trunk T of a great ancient tree grows up from the middle of the top, its giant roots spreading over the plaza flagstones, its bare dead branches and dark cold crown spilling over the top of the picture (the tree is dark, cold and unlit, a little sad); rose and apricot adobe houses h with blue domes and arched doors; thick city walls # round the edge; a round stone well W in the middle of the plaza; paved paths , from the south gate and to the east gate; hanging cloth awnings and clay pots, unlit lanterns',
  },
  'o:2,0': { name: 'The Back Gate', area: 'desert', map: [
    'RRRRRRRRRRRRRRRR',
    'R....KKKKKK....R',
    'R...KKKKKKKK...R',
    'R...KKKKKKKK...R',
    'R....KKmmKK....R',
    '........,,.....R',
    ',,,,,,,,,,.....R',
    '#.......,,.....R',
    '#..DD...,,..p..R',
    '#.......,,.....R',
    '#.....D.,,.....R',
    'RRRRRR.,,.RRRRRR'],
    paint: 'outside the back gate of the city: the gigantic half-buried skull K of a long-dead giant lies in the sand facing down toward the viewer, ivory bone with cracks, two dark eye sockets marked with painted glyphs, its open mouth m a dark doorway between huge teeth at the bottom of the skull; red-rock cliffs R round the edges; the end of the city wall # on the left; a sandy path , leading from the gate on the left to the skull mouth and south',
  },
  'o:0,1': { name: 'The Salt Pool', area: 'desert', map: [
    'RRRRRR....RRRRRR',
    'R..............R',
    'R...~~~~~......R',
    'R..~~~~~~~~....R',
    'R..~~~~~~~~~...R',
    'R...~~~~~~~.....',
    'R....~~~~.......',
    'R..............R',
    'R....RR........R',
    'R..........RR..R',
    'RR............RR',
    'RRRRRR....RRRRRR'],
    paint: 'a salt flat with a still pool ~ of pale turquoise water with white salt crust shores and little salt crystals, lavender and pink cracked salt ground, small rock outcrops R, rose cliffs round the edges with openings north, east and south',
  },
  'o:1,1': { name: 'The Camps', area: 'desert', map: [
    'DDDDDD.,,.DDDDDD',
    'D.tt...,,....ttD',
    'D.tt...,,....ttD',
    'D......,,......D',
    'D...F..,,..F...D',
    '......,,,,......',
    '......,,,,......',
    'D.tt...,,...tt.D',
    'D.tt...,,...tt.D',
    'D......,,......D',
    'DD.....,,.....DD',
    'DDDDDD.,,.DDDDDD'],
    paint: 'pilgrim camps on the sand outside the city: colourful patched tents t in coral, saffron, turquoise and violet with rugs in front, two ring-of-stone camp fire pits F (unlit stones only), cushions, clay jars and drums lying about, a trodden sandy road , running north to south through the middle and crossing east-west, dune banks D at the edges',
  },
  'o:2,1': { name: 'The Bone Dunes', area: 'desert', map: [
    'DDDDDD....DDDDDD',
    'D..............D',
    'D..BBBBBBB.....D',
    'D..B.B.B.B.....D',
    'D...........DD.D',
    '...............D',
    '...............D',
    'D....DD........D',
    'D.........B.B..D',
    'D..........B...D',
    'DD............DD',
    'DDDDDDDDDDDDDDDD'],
    paint: 'rolling apricot dunes with the giant remains B of an ancient creature half buried: a long spine and ribs poking from the sand, a giant hand bone; wind ripples in the sand; dune banks D round the edges',
  },
  'o:0,2': { name: 'The Masked Head', area: 'desert', map: [
    'DDDDDD....DDDDDD',
    'DD............DD',
    'D...RR.....D...D',
    'D...RR.........D',
    'D.........DD...D',
    'D...BBB.........',
    'D...BBB.........',
    'D..........RR..D',
    'D...DD.........D',
    'D..............D',
    'DD............DD',
    'DDDDDDDDDDDDDDDD'],
    paint: 'deep southern dunes: a huge stone masked face B of an ancient giant statue half sunk in the sand, staring up; rose rock outcrops R; wind ripples; dune banks D round the edges with openings north and east',
  },
  'o:1,2': { name: 'The Landing', area: 'desert', map: [
    'DDDDDD.,,.DDDDDD',
    'DDD....,,....DDD',
    'DD.....,,.....RD',
    'D......,,......D',
    'D..SSS.,,......D',
    '...SSS,,,,......',
    '...SSS,,,,......',
    'D.......,,.....D',
    'D..B........p..D',
    'D.....BB.......D',
    'DDD..........DDD',
    'DDDDDDDDDDDDDDDD'],
    paint: 'the landing site in the open desert: a large round spherical spaceship S (a cream and teal ball with a coral band and round portholes, its hull dark and powerless, a scorched scar on it) resting on three short legs on the sand, a short ramp; landing skid marks in the sand; a few half-buried bones B; a dry shrub p; a trodden path , leading north; dune banks D round the edges',
  },
  'o:2,2': { name: 'The Red Rocks', area: 'desert', map: [
    'RRRRRRRRRRRRRRRR',
    'RRRRRHHHHHHRRRRR',
    'RRRRHHHHHHHHRRRR',
    'RRR.HHHHHHHH.RRR',
    'RR..HHHHddHHH.RR',
    '......,,,,...RRR',
    '.......,,.....RR',
    'R......,,.....RR',
    'R..RR..,,.....RR',
    'R.............RR',
    'RR...RR.....RRRR',
    'RRRRRRRRRRRRRRRR'],
    paint: 'red rock country: a tall rose-red stone butte H with a carved round doorway d at its foot (a heavy round stone door disc), a tall stone chimney on top, glyphs carved round the door, terraced red cliffs R all round, a sandy path , leading up to the door from the west',
  },
  // ---------------------------------------------------------------- inside the giant (2 x 2)
  'c:0,1': { name: "The Giant's Jaw", area: 'cave', map: [
    'XXXXXXX..XXXXXXX',
    'XX............XX',
    'X..............X',
    'X..XX......XX..X',
    'X..............X',
    'X..............g',
    'X..............g',
    'X..XX......XX..X',
    'X..............X',
    'X..............X',
    'XXV.V.V..V.V.VXX',
    'XXXXXXX..XXXXXXX'],
    paint: 'inside the mouth of a dead giant: a cave floor of pale sand and old bone, walls X of curved ivory bone and dark plum rock, two pillars of bone XX on each side, a row of huge teeth V along the bottom with a gap in the middle (the way out, sunlight coming in), an opening to the north, a sealed round glyph door g in the right wall; dim, violet shadows, shafts of light',
  },
  'c:0,0': { name: 'The Mural', area: 'cave', map: [
    'XXXXXXXXXXXXXXXX',
    'XXXXXMMMMMMXXXXX',
    'X..............X',
    'X..............X',
    'X...B......B...X',
    'X...............',
    'X...............',
    'X...B......B...X',
    'X..............X',
    'X..............X',
    'X..............X',
    'XXXXXXX..XXXXXXX'],
    paint: 'a chamber inside a dead giant: a great painted mural M on the top wall showing giants carrying water jars across the desert under a star, faded ochre, turquoise and coral paint; walls X of ivory bone and dark plum rock; four small bone stumps B; a sandy floor; openings to the east and south',
  },
  'c:1,0': { name: 'The Vertebrae', area: 'cave', map: [
    'XXXXXXXXXXXXXXXX',
    'X..............X',
    'X..BB......BB..X',
    'X..BB......BB..X',
    'X..............X',
    '...............X',
    '...............X',
    'X..BB......BB..X',
    'X..BB......BB..X',
    'X..............X',
    'X..............X',
    'XXXXXXX..XXXXXXX'],
    paint: 'a long hall inside a dead giant: four great vertebra bones BB standing like pillars, walls X of ribs and dark plum rock, faint glowing violet fungus in cracks, a sandy floor with bone shards, openings to the west and south',
  },
  'c:1,1': { name: 'The Dry Pool', area: 'cave', map: [
    'XXXXXXX..XXXXXXX',
    'X.........====XX',
    'X.........=..=XX',
    'X.........=..=XX',
    'X.............XX',
    'g....vvvvvv....X',
    'g....vvvvvv....X',
    'X....vvvvvv....X',
    'X....vvvvvv....X',
    'X..............X',
    'X..............X',
    'XXXXXXXXXXXXXXXX'],
    paint: 'the heart chamber of a dead giant: a large round sunken pool basin v of carved pale stone in the middle, completely DRY, cracked, with a faint coral stain; a carved stone water gutter = coming from the top right wall and running down to the basin, also dry; walls X of ribs and dark plum rock with hanging dry roots; a sealed round glyph door g in the left wall; an opening to the north',
    wet: 'the same chamber, but the round pool basin is now FULL of glowing living water swirling turquoise, violet and coral, and water runs down the stone gutter into it, wet sparkles; everything else identical',
  },
  // ---------------------------------------------------------------- the Givers' Hearth (1 x 2)
  'h:0,1': { name: 'The Hall of Marks', area: 'hearth', map: [
    'YYYYYYY..YYYYYYY',
    'YY............YY',
    'Y..............Y',
    'Y..oooooooooo..Y',
    'Y.............YY',
    'Y..............Y',
    'Y...YY....YY...Y',
    'Y..............Y',
    'Y..............Y',
    'Y..............Y',
    'YY............YY',
    'YYYYYYY..YYYYYY'+'Y'],
    paint: 'inside an ancient round stone hall of rose-red stone, the makers\' Hearth: a long straight carved groove o running across the floor from left to right with a round hole at its right end, old glowing marks in the floor tiles, two square stone pillars YY, warm shafts of light, a heavy stone grille gate in the top wall (the way north, closed) with a bronze chain running along the wall to the right end of the groove; the entrance at the bottom',
  },
  'h:0,0': { name: 'The Hearth', area: 'hearth', map: [
    'YYYYYYYYYYYYYYYY',
    'YYYYYY....YYYYYY',
    'YY............YY',
    'Y..............Y',
    'Y..............Y',
    'Y..............Y',
    'Y..............Y',
    'Y..............Y',
    'Y..............Y',
    'YY............YY',
    'YYY..........YYY',
    'YYYYYYY..YYYYYYY'],
    paint: 'the great round hearth hall of the makers, rose-red stone: a wide circular arena floor of fitted stones with a big carved ring pattern and the glyph of three dots over an arc in its centre, a raised stone shelf with an empty stone dais at the top middle where a light seeps out, walls Y with old fire-blackened niches, warm amber light; the entrance at the bottom',
  },
};

// Where the walls open. A room's neighbours are found by coordinate; the dungeons' doors to the outside:
export const DOORS = {
  // from the skull's mouth tile in o:2,0 to the jaw's south gap, and back
  'o:2,0': [{ x: 8, y: 4, w: 1, to: 'c:0,1', at: [8, 10.6], dir: 'up' }],
  'c:0,1': [{ x: 7, y: 11, w: 2, to: 'o:2,0', at: [8.5, 5.6], dir: 'down' }],
  'o:2,2': [{ x: 7, y: 4, w: 2, to: 'h:0,1', at: [8, 10.6], dir: 'up', needs: 'hearthOpen' }],
  'h:0,1': [{ x: 7, y: 11, w: 2, to: 'o:2,2', at: [8, 5.7], dir: 'down' }],
  'v:0,1': [{ x: 7, y: 3, w: 2, to: 'a:0,1', at: [8, 10.6], dir: 'up' }],
  'a:0,1': [{ x: 7, y: 11, w: 2, to: 'v:0,1', at: [8, 4.8], dir: 'down' }],
};

// People. x, y in tiles (feet). frame = index in the npc atlas.
export const NPCS = {
  'o:1,1': [
    { id: 'ama', frame: 1, x: 3.0, y: 5.9, name: 'Ama' },
    { id: 'speaker', frame: 2, x: 10.5, y: 3.3, name: 'The Speaker' },
    { id: 'sefa', frame: 4, x: 13.2, y: 5.9, name: 'Sefa' },
    { id: 'bako', frame: 5, x: 3, y: 9.6, name: 'Bako' },
    { id: 'teo', frame: 7, x: 12.5, y: 9.6, name: 'Teo' },
  ],
  'o:1,0': [
    { id: 'nour', frame: 0, x: 10.6, y: 5.7, name: 'Nour' },
    { id: 'hessa', frame: 3, x: 6.2, y: 8.6, name: 'Hessa' },
    { id: 'ilo', frame: 6, x: 12, y: 9.6, name: 'Ilo' },
  ],
  'o:0,1': [{ id: 'oum', frame: 8, x: 12.5, y: 8.6, name: 'Oum' }],
  'o:2,1': [{ id: 'marrow', sheet: 'cast2', frame: 0, x: 9.3, y: 8.6, name: 'Marrow' }],
};
// Where the bike waits until Marrow gives it away (cast2 frame 1), and where escorted people stand once they are home.
export const BIKE_AT = ['o:2,1', 7.4, 8.65];
export const HOME = { oum: ['o:1,1', 7.5, 3.4], iloWait: ['o:2,0', 6.2, 6.4] };

// Foes per room: kind and tile position. Each room's foes come back when you return.
export const FOES = {
  'o:0,2': [['skitter', 8, 3], ['skitter', 12, 9], ['skitter', 3, 9]],
  'o:2,1': [['skitter', 6, 5], ['skitter', 12, 7], ['skitter', 9, 2]],
  'o:0,0': [['skitter', 13, 8], ['skitter', 7, 9]],
  'o:2,2': [['skitter', 4, 9], ['skitter', 11, 8]],
  'c:0,1': [['moth', 5, 5], ['moth', 10, 7]],
  'c:1,0': [['moth', 5, 5], ['moth', 10, 4], ['skitter', 8, 9], ['skitter', 13, 5]],
  'c:1,1': [['moth', 3, 9], ['moth', 12, 9]],
  'h:0,1': [['warden', 4, 8], ['warden', 11, 8]],
  'h:0,0': [['boss', 8, 4.5]],
};

// What everyone says. A line list per state; the first matching state (top to bottom) is used.
// Each entry: [condition(flags) or null, lines]. '|' in a line marks a new page.
export const TALK = {
  ama: [
    [f => f.treeLit, ['It burns! Child, it burns! Nobody goes thirsty at my fires, and tonight nobody goes dark either.']],
    [f => f.filled, ['You smell of the giant\'s pool. So the water runs again...', 'Then why is the tree still cold? Water is not fire, child. Ask Nour.']],
    [f => f.battery, ['An empty jar on your hip, like mine. Fill it where the water is.', 'The Speaker knows the old words about the giant. Listen to him.']],
    [null, ['Sit, sit. Nobody goes thirsty at my fires.', 'The tree in the city went out the night your ball came down from the sky. Like a lamp in a draught.', 'Go up to Qanat. Nour will want to see one who fell from the sky.']],
  ],
  speaker: [
    [f => f.treeLit, ['The fire was carried, and the fire was carried home. Sing, all of you!']],
    [f => f.filled, ['The fire was carried, and the fire must be carried. So say the old words, little star.']],
    [null, ['Little star. You came down in the night the tree went dark.', 'The old words say: where the giant\'s eyes are marked, its mouth is a door.', 'The giant lies outside the back gate of Qanat, to the east of the plaza.']],
  ],
  sefa: [
    [f => f.treeLit, ['Now I can play the feast song. Listen... no, closer.']],
    [null, ['I play what the listener is missing.', '...For you, it is a slow song. Somebody far away. Somebody you have not called in a long time.']],
  ],
  bako: [
    [f => f.treeLit, ['The light went over, then a boy came, then the fire came back. I will make a song of it. A short one; I am old.']],
    [null, ['I saw the burn on your ship. Three dots over an arc.', 'The same mark is on the giants\' bones, and on the Givers\' chest in the city. Nobody knows why.']],
  ],
  teo: [
    [f => f.drumBack, ['Listen to it! Boom. Boom. Thank you, little star.']],
    [f => f.drum, ['MY DRUM! Where was it?', 'In the ribcage? The wind rolls it like a wheel... Here, take this. My grandmother said it keeps a heart going.'], 'giveDrum'],
    [null, ['The wind took my drum. It rolled away like a wheel, out to the west and north.', 'There is a great ribcage out there. Things get caught in it.']],
  ],
  nour: [
    [f => f.treeLit, ['You gave us back our light, child, before you saw to your own ship.', 'Qanat pays its debts. Go down to your ship. We will meet you there.']],
    [f => f.spark, ['The spark-stone. Warm, and breathing, like my grandmother said.', 'Set it in the well, child. Set it in the water.']],
    [f => f.wellFull, ['The water came up the roots... and the tree drinks, and stays cold.', 'Living water does not burn by itself. My grandmother told me: the Givers lit the tree once, long ago, with a stone carried from their Hearth.', 'The spark-stone. It lies in the Givers\' Hearth, in the red rocks far to the south-east. Past your ship, child, and east.'], 'knowHearth'],
    [f => f.battery, ['Sixty years I guarded an empty jar.', 'Where the water is, it fills. Find the water first. It rises from beneath the giants.']],
    [null, ['Come closer. Let me see you, one who fell from the sky.', 'The old words say the Givers\' chest opens for one who fell from the sky. I have sat beside it for sixty years.', 'Go on. Lay your hand on it.']],
  ],
  hessa: [
    [f => f.treeLit, ['Look at it burn. Cool colours, like the drinking. I had only heard about them.']],
    [f => f.wellFull, ['It is full! The water climbed up the roots while I watched!', 'And still the tree is cold. Grandmother Nour will know why.']],
    [null, ['The well is dry. Every year the water rises from beneath the giants, and the tree drinks.', 'Not this year. Something blocks it, down under the city.']],
  ],
  ilo: [
    [f => f.treeLit, ['Is that what it looks like? I never saw it lit. I was too little last year.']],
    [f => f.bead, ['Did you use the bead yet? It works on doors. Mostly.']],
    [f => f.iloWait && f.filled, ['You came out! Was it scary? Did it have a tongue? Was it dark? Did you see its brain?', '...Here. My lucky bead. It is for doors. Now you have it, I do not need to go in.'], 'bead'],
    [f => f.iloWait, ['I am not going in. I am only looking. Mother said looking is allowed.']],
    [f => f.fol === 'ilo', ['Is it far? Is it this way? Are you sure it is this way?']],
    [f => f.battery && !f.fol, ['You are going to the skull! Take me. I will not go in. I only want to see the door.'], 'follow'],
    [null, ['Do you have a mother?', '...Mine says the skull outside the back gate is a door. I am not allowed to go.']],
  ],
  oum: [
    [f => f.treeLit && f.oumHome, ['I saw it light from my mat. Worth the knees.']],
    [f => f.oumHome, ['Forty-two knots now. One of them is yours.']],
    [f => f.fol === 'oum', ['Slowly, child. The camps are not going anywhere, and neither is the sky.']],
    [f => f.fol, ['You have company already. I can wait; waiting is the one thing I am fast at.']],
    [null, ['I fell behind the procession. My knees.', 'I saw the light that night. It sang, and it turned over the city like it was looking for something, and the tree went dark under it.', 'If you ever meet it, ask it why it turned.', 'Now lend me an arm as far as the camps, to the east. I walk slowly, and I see more for it.'], 'follow'],
  ],
  marrow: [
    [f => f.treeLit, ['Burning or cold, Qanat does not hand its fire to just anyone. You must lie better than I do.']],
    [f => f.bike, ['Bring her back with the paint on. That is all I ask. That, and a share.']],
    [f => f.filled, ['What is that glow on your hip? ...That would run her.', 'Take the bike. It is not a gift: I am investing in you.', 'Z beside her to climb on. Z or X to get off. She will not fit through doors, and neither would I.'], 'giveBike'],
    [null, ['Marrow, salvager. Everything I say is a lie, except the price.', 'I looked over your wreck, sky-person. Very magnetic. Nothing worth selling.', 'My compass has pointed at your ship since the night you came down. Bad for business.', 'That hoverbike is mine. I never found a fuel that would wake her.']],
  ],
  pilgrim: [
    [f => f.treeLit, ['It burns, and we came in time. Oum will say she saw it first.']],
    [null, ['We walk to the tree that drinks. We walk every year.', 'The Speaker says it will be lit when we arrive. The Speaker says that every year.']],
  ],
};

export const SIGNS = {
  ship: [
    [f => f.treeLit, null, 'ending'],
    [f => f.spark, ['The ship is dark. The spark-stone warms your hand. It belongs to the city first.']],
    [null, ['The ship is dark and still. Not a hum.', '"It needs power," you say to nobody.']],
  ],
};

// ================================================================== Vael: "The Waiting Bird"
// A silent, bone-white country of needle spires, arches and a lone tower. Its tiles:
//   C  white bluff / cliff        P  needle spire              A  broken arch / ruin
//   z  the gulf: haze far below (solid; with the fluid wings you glide over it)
//   w  a vent of rising wind (walk; with the wings it lifts you)
//   I  the Aerie (the makers' house of the birds)     q  a door into or out of it (walk)
//   U  the lone tower             y  open sky round the balcony (solid)    G  the tower's window wall
//   L  the stone hand             E  the stone ear                         O  the Aerie's bone lattice walls
//   N  a stone screen against the gusts               Q  the Aerie's eye gate (opens when its eye is shot)
//   n  the roost's rim
WALK.add('w'); WALK.add('q');
Object.assign(ROOMS, {
  'v:1,1': { name: 'The Landing', area: 'vael', map: [
    'CCCCCCC..CCCCCCC',
    'C......,,......C',
    'C.PP...,,....P.C',
    'C.PP...,,......C',
    'C..SSS.,,......C',
    '...SSS.,,.......',
    '...SSS,,,,,,,,,,',
    'C......,.....PPC',
    'C..P...,.......C',
    'C......,...A...C',
    'CC.....,......CC',
    'CCCCCCCCCCCCCCCC'],
    paint: 'a silent bone-white plain under a pale sky: fine pale cream and peach sand with faint ripples and small flat white stones; tall thin white needle spires P rising from the sand, casting long lavender shadows; the hero\'s small round cream and coral landing pod (the ship S, a dented sphere on three legs with a ramp, smoking a little) landed on the left; a faint stone path , of worn flagstones runs north and east; one broken white stone arch A; low white bluffs C frame the screen, openings to the north, west and east',
  },
  'v:0,1': { name: 'The Aerie', area: 'vael', map: [
    'C..CCIIIIIIICCCC',
    'C...CIIIIIIIC..C',
    'C....IIIIIII...C',
    'C....IIqqIII...C',
    'C.....,,,,.....C',
    'C.....,,,,......',
    'C..P...,,,,,,,,,',
    'C..........P...C',
    'C.PP...........C',
    'C......A.......C',
    'CC...........CCC',
    'CCCCCCCCCCCCCCCC'],
    paint: 'the great white house of the makers on the pale plain, seen from above: the Aerie I, a broad round plinth with a great drum and a narrower drum on it, banded in ochre, carved glyph lines running up the drum like the lines on a wing, and a crown of tall stone feathers leaning out round a perch at the top; a tall dark arched doorway q in the middle of its south face with broad white steps , coming down from it to the sand; needle spires P, a broken arch A, white bluffs C round the edges, openings to the north-west corner and to the east',
  },
  'v:0,0': { name: 'The Listening Stone', area: 'vael', map: [
    'CCCCCCCCCCCCCCCC',
    'CEEE...........C',
    'CEEE....zzzzzzzC',
    'C.......zzzzzzzC',
    'C...P...zz...zzC',
    'C.......zz...zzC',
    'C.......zzzzzzzC',
    'C.....P.zzzzzzzC',
    'C...............',
    'C...............',
    'C..A.......P...C',
    'C..CCCCCCCCCCCCC'],
    paint: 'a high white tableland broken by a gulf: in the top-left corner a giant ear E carved into the white rock wall, its curves smooth and pale; on the right a deep gulf z drops away to blue haze and tiny far-off spires far below, with one small flat island of white rock standing alone in the middle of the gulf (the light patch inside the gulf); pale cream ground, needle spires P, a broken arch A, white bluffs C round the edges, openings in the south-west corner and to the east',
  },
  'v:1,0': { name: 'The Stone Hand', area: 'vael', map: [
    'CCCCCCCCCCCCCCCC',
    'C..PP......PP..C',
    'C..PP..LLL.PP..C',
    'C......LLL.....C',
    'C......LLL.....C',
    'C..............C',
    'C.P.........P..C',
    'C..............C',
    '...............C',
    '...............C',
    'CC.....,,.....CC',
    'CCCCCCC..CCCCCCC'],
    paint: 'a field of tall white needle spires P, and in the middle the giant palm of a stone hand L rising from the sand, palm up, old and cracked, its fingers broken off short (the open ground in front of it is clear and flat); pale cream sand, little flat stones, a worn path , to the south; white bluffs C round the edges, openings to the west and the south',
  },
  'v:2,1': { name: 'The Lone Tower', area: 'vael', map: [
    'CCCCCCUUUUCCCCCC',
    'C.....UUUU.....C',
    'C....UUUUUU....C',
    'C....UUUUUU.ww.C',
    'C...........ww.C',
    '...............C',
    '...............C',
    'C...P..........C',
    'C.........,,...C',
    'C..A......,,...C',
    'CC..........P.CC',
    'CCCCCCCCCCCCCCCC'],
    paint: 'the foot of a lone, impossibly tall round white stone tower U rising out of the top of the picture, seen from above, its base wide and its sides sheer and smooth with no door; beside it on the right a round vent w in the ground ringed with small white feathers, where wind rises; drawings of a great bird scratched in the sand in front of the tower; pale cream sand, a needle spire P, a broken arch A, white bluffs C, an opening to the west',
  },
  'v:2,0': { name: 'The Balcony', area: 'vael', map: [
    'yyyyyyyyyyyyyyyy',
    'yyyyGGGGGGGGyyyy',
    'yyyyGGGGGGGGyyyy',
    'yyyy........yyyy',
    'yyyy........yyyy',
    'yyyy........yyyy',
    'yyyy........yyyy',
    'yyyyy..ww..yyyyy',
    'yyyyyy....yyyyyy',
    'yyyyyyyyyyyyyyyy',
    'yyyyyyyyyyyyyyyy',
    'yyyyyyyyyyyyyyyy'],
    paint: 'the balcony at the very top of the lone tower, high above the clouds: a small round floor of white stone with a low parapet, open sky and soft clouds y all round it and the bone-white land tiny far below; at the top the tower\'s wall G with one tall arched window and a stone sill in front of it, a dim little room with a map behind the glass; a round vent w in the balcony floor ringed with feathers, where wind rises from below',
  },
  'a:0,1': { name: 'The Hall of Winds', area: 'aerie', map: [
    'OOOOOOOQQOOOOOOO',
    'OOOOOOOQQOOOOOOO',
    'OO............OO',
    'OO..NN....NN..OO',
    'OO............OO',
    'OO....NN.NN...OO',
    'OO............OO',
    'OO..NN....NN..OO',
    'OO............OO',
    'OO.....NN.....OO',
    'OO............OO',
    'OOOOOOOqqOOOOOOO'],
    paint: 'inside the makers\' house of the birds: a long pale hall of smooth bone-white stone and curved bone lattice walls O, wind-polished floor flags with fine streaks of blown sand; low carved stone screens N standing across the hall to shelter behind; at the far north end a round stone gate Q carved with one great closed eye; the entrance door q in the south wall; ochre bands and wing-like glyph lines on the walls',
  },
  'a:0,0': { name: 'The Wing Chamber', area: 'aerie', map: [
    'OOOOOOOOOOOOOOOO',
    'OO.......zzzz.OO',
    'OO.......zzzz.OO',
    'OO.......zzzz.OO',
    'OO.......zzzz.OO',
    'OO.......zzzz...',
    'OO.......zzzz...',
    'OO.......zzzz.OO',
    'OO.......zzzz.OO',
    'OO.......zzzz.OO',
    'OO.......zzzz.OO',
    'OOOOOOO..OOOOOOO'],
    paint: 'a high round chamber inside the makers\' house of the birds: bone-white lattice walls O open to the sky in places, feathers drifting on the floor; in the left half a raised round dais (the clear floor) where something precious once rested; down the right side a deep gulf z drops away through the floor to blue sky and the land far below, with a narrow ledge beyond it on the far right and an opening to the east; an opening to the south',
  },
  'a:1,0': { name: 'The Roost', area: 'aerie', map: [
    'OOOOOOOOOOOOOOOO',
    'OOOnnnnnnnnnnOOO',
    'OOn..........nOO',
    'On............nO',
    'On............nO',
    '..............nO',
    '.......ww.....nO',
    'On.....ww.....nO',
    'On............nO',
    'OOn..........nOO',
    'OOOnnnnnnnnnnOOO',
    'OOOOOOOOOOOOOOOO'],
    paint: 'the roost at the top of the makers\' house of the birds, open to the sky: a great round nest floor of woven pale reeds, bone and white feathers, its raised rim n of woven bone round the edge; in the middle a round vent w where a column of wind rises; bone lattice walls O and sky beyond; ochre bands; an opening to the west',
  },
});

// Vael's people (vnpcs: two idle frames each, from `frame`), foes, and words. Nobody in Vael says much;
// a line in brackets is a gesture, not speech, so the translator leaves it alone.
Object.assign(NPCS, {
  'v:2,1': [{ id: 'oia', sheet: 'vnpcs', frame: 0, x: 5.4, y: 7.0, name: 'Oïa' }],
  'v:1,1': [{ id: 'tam', sheet: 'vnpcs', frame: 2, x: 9.6, y: 4.6, name: 'Tam' }],
  'v:0,0': [{ id: 'senn', sheet: 'vnpcs', frame: 4, x: 4.5, y: 3.4, name: 'Senn' }],
  'v:1,0': [{ id: 'kesh', sheet: 'vnpcs', frame: 6, x: 12.6, y: 5.2, name: 'Kesh' }],
  'v:0,1': [{ id: 'lark', sheet: 'vnpcs', frame: 8, x: 10.6, y: 4.9, name: 'Lark' }],
});
Object.assign(FOES, {
  'v:1,0': [['whirl', 4, 8], ['whirl', 11, 9]],
  'v:0,0': [['mite', 3, 6], ['mite', 6, 9]],
  'v:2,1': [['whirl', 9, 9], ['mite', 13, 6]],
  'a:0,1': [['whirl', 3, 6], ['whirl', 12, 4]],
  'a:0,0': [['mite', 4, 4], ['mite', 6, 9]],
  'a:1,0': [['elder', 8, 4.6]],
});
// the stone hand's four finger-stones, left to right: their heights (0 the shortest). Ring them small to tall.
export const FINGERS = [2, 0, 3, 1];
// where rising wind carries you, once you have the wings: [to room, x, y in tiles]
export const WINDS = { 'v:2,1': ['v:2,0', 7.5, 6.6], 'v:2,0': ['v:2,1', 12.5, 5.6], 'a:1,0': ['v:0,1', 8, 5.2] };
Object.assign(TALK, {
  oia: [
    [f => f.birdCame, ['Come.', '(She stands, for the first time, and looks up.)']],
    [f => f.feathers >= 3 && !f.featherGift, ['Three.', '(She takes the three feathers and ties them into her hood, one by one.)', 'Hers.'], 'feathers'],
    [f => f.wings, ['Blow.', '(She points at the vent beside the tower, then all the way up its side, to the balcony.)']],
    [f => f.oia1, ['Her track.', '(She draws the white house to the west again, and a pair of wings beside it.)']],
    [null, ['Gone.', '(She draws a great bird in the sand, and a small figure walking away from it.)', 'Her track.', '(She points west, at a white house on the plain.)'], 'oia1'],
  ],
  tam: [
    [f => f.feather1, ['Again!', '(Tam copies the way you stand.)']],
    [null, ['(Tam copies the way you stand. He copies the way you blink.)', 'Copy?', '(He holds up a white feather, and swings an imaginary stick: one, two, three.)']],
  ],
  senn: [
    [f => f.birdCame, ['Quiet.', '(She smiles.) They stopped humming. They are listening.']],
    [f => f.feather2, ['They hum.', 'Since the night the light went over.']],
    [null, ['They hum.', 'Since the night the light went over.', '(She points across the gulf, at the island, and makes a feather of her hand.)', 'Hers.']],
  ],
  kesh: [
    [f => f.feather3, ['Rang.', 'Thank you.']],
    [null, ['Alive, once.', 'Rang, once.', '(He taps the finger-stones in front of the hand with his little mallet, one after another.)', 'Small to tall.']],
  ],
  lark: [
    [f => f.elderCalm, ['No more sand.', '(She leans her broom against the wall.) They fan it off.']],
    [f => f.elderMet, ['Afraid.', '(Lark holds out her arms and tilts, riding the wind.)', 'Together.']],
    [null, ['The Aerie.', 'Where the birds were given wings.', 'She stopped.', 'Wind, inside. Wait for it.']],
  ],
});
SIGNS.vship = [
  [f => f.birdCame, null, 'vending'],
  [null, ['The ship rests on the white sand. The trace of the singing light is strong here: it went over the tower, and on.', 'Not yet. Something here is still waiting.']],
];
