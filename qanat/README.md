# Qanat: The Tree That Drinks

A small top-down adventure (flip-screen, the classic genre) adapted from the first world of
[Hiraeth](https://hiraeth.my/): the desert, the city of Qanat round a great tree that has gone cold, the giant
lying outside the back gate, and the Givers' Hearth in the red rocks. About 15 to 25 minutes, and then a second
world: Vael, "The Waiting Bird", where the trace of the singing light takes your ship next (another 15 to 20).

Controls: arrows / WASD move, Z / J / Space talk and strike, X / K throw fluid, Enter / P / Tab the map, M mute. A gamepad works. On a touch
screen an 8-way d-pad, Z and X buttons and map and mute buttons appear: under the picture in portrait, either side of it in
landscape (`?touch` shows them anywhere).

Everyone in the desert speaks Qanati. Their lines type out in its script, and your translator turns them into English a
few letters behind; only the ship and the old recording speak your own tongue.

The quest: open the makers' chest beside Nour (the battery, empty) → the giant's mouth east of the plaza → the keepers'
pole on the mural → lever the rib out of the gutter (three heaves) → wade into the pool (the battery fills) → back to the
well → Nour's story of the spark-stone → shoot the seal of the Hearth (south-east of the ship) → roll the stone ball into
its hole → beat the Hearth Warden (stun its open lens with fluid, then strike) → set the spark-stone in the well → the
people of Qanat power your ship. Side quests: Teo's drum in the ribcage (north-west), the chest by the masked head
(south-west), Oum (by the salt pool, west of the camps) who wants an arm home to the camps; each gives a heart. Ilo
walks with you to the skull and waits at its mouth; come back out and tell her about it, and her lucky bead fills the
battery faster. Marrow the salvager stands by the procession's road east of the camps: once your battery holds fluid,
his hoverbike runs on it (Z beside it to climb on, Z or X to step off; it will not go through doors).

The map (Enter) shows the rooms you have been in, where you are, the next step of the main way, and the errands of
the people you have met.

**Vael.** A silent bone-white country of needle spires; its people speak in one or two words, and a line in brackets is a
gesture the translator leaves alone. Oïa sits at the foot of the lone tower → the bird's track west, to the Aerie →
the Hall of Winds (a gust down the hall every few seconds: keep behind a stone screen) → shoot the eye on its gate → the
makers' wings in the Wing Chamber (walk off an edge to glide across a gulf; step into rising wind to ride it) → glide to
the Roost, where the Elder is afraid of the sky. She buffets, stamps and dives; striking her only frightens her. When
she cowers, ride the wind in the nest's vent beside her, three times, then lay a hand on her: she teaches you her call
and flies → the wind beside the tower lifts you to its balcony → play her call on the flute there → the bird comes.
Side quests: Tam copies you (swing three times where he sees it), Senn's feather on the island in the gulf, and Kesh's
finger-stones in front of the stone hand (ring them small to tall); bring all three feathers to Oïa for a heart.
Finishing the desert takes you on to Vael; `?room=v:1,1` starts there.

## Art (Nano Banana 3)

Every picture in the game was painted by Nano Banana 3 (`gemini-nano-banana-3`) and cut to pixel art:

```
art/prompts/*.txt + art/ref (Hiraeth's concept art) --tools/run.sh--> art/raw/*.png --tools/slice.py--> assets/*.png + .json
world.js plans --tools/rooms.mjs + guide.py--> art/guides/*.png --tools/room.sh--> art/raw/room_*.png --tools/roomcut.py--> assets/rooms/
```

- `hero.txt` makes the hero's model sheet from Hiraeth's traveller (coral shirt, battery at the hip); every other
  sheet passes it back as the reference for pixel size and outline weight.
- Each room is painted over a coloured layout plan (`world.js` `ROOMS[].map`, `tools/guide.py`). The model keeps the
  plan roughly, not exactly, so the walkable map is traced afterwards over each finished painting (`maps.js`).
- `edit_lit.txt` and `edit_wet.txt` edit a finished room (the tree on fire, the pool filled) so the layout stays.
- Walking, the pole's wind-up, the hoverbike, a second idle for each townsperson, Ilo's walk, Marrow and the pilgrims
  are later sheets (`hero_walk`, `hero_more`, `npcs2`, `ilo_walk`, `cast2`) painted with the first ones as references.
  Squash on a hit or a landing takes whole pixel rows out of the frame (`sprSquash`); nothing is ever scaled.
- Collision is on 16 px cells (`maps16.js`), made by `tools/fine.py`: each traced 32 px tile splits in four, then the
  cells along a wall edge turn walkable where the painting there is all ground colours (or solid where none is). The
  outer ring never changes, so exits match. Hand fixes go in its `FIX` list; `--overlay <dir>` draws what changed.
- Vael's rooms use `style_vael.txt` and Hiraeth's Vael concept art (`art/ref/vael-*.jpg`, `aerie.jpg`) as references;
  its people, foes, the Elder, the bird, its props and the hero's wing poses are `vnpcs`, `vfoes`, `elder`, `bird`,
  `vprops`, `hero_wings`.
- The key comes from `GEMINI_API_KEY` in `~/projects/.env`.

URL options for testing: `?room=c:1,1` (start in a room), `?flags=battery,pole,filled` (set story flags), `?god`.
`node tools/drive.mjs <url> <outdir> '<steps>'` plays it in headless Chrome and screenshots it (`skip` presses Z
through dialogue; `touch x y ms` holds a finger on the page, with a phone viewport when the URL has `touch`).
