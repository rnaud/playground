# Qanat: The Tree That Drinks

A small top-down adventure (flip-screen, the classic genre) adapted from the first world of
[Hiraeth](https://hiraeth.my/): the desert, the city of Qanat round a great tree that has gone cold, the giant
lying outside the back gate, and the Givers' Hearth in the red rocks. About 15 to 25 minutes.

Controls: arrows / WASD move, Z / J / Space talk and strike, X / K throw fluid, M mute. A gamepad works; on touch
the left half is a stick and the right half holds X (inner) and Z (outer).

The quest: open the makers' chest beside Nour (the battery, empty) → the giant's mouth east of the plaza → the keepers'
pole on the mural → lever the rib out of the gutter (three heaves) → wade into the pool (the battery fills) → back to the
well → Nour's story of the spark-stone → shoot the seal of the Hearth (south-east of the ship) → roll the stone ball into
its hole → beat the Hearth Warden (stun its open lens with fluid, then strike) → set the spark-stone in the well → the
people of Qanat power your ship. Side quests: Teo's drum in the ribcage (north-west), the chest by the masked head
(south-west); each gives a heart.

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
- The key comes from `GEMINI_API_KEY` in `~/projects/.env`.

URL options for testing: `?room=c:1,1` (start in a room), `?flags=battery,pole,filled` (set story flags), `?god`.
`node tools/drive.mjs <url> <outdir> '<steps>'` plays it in headless Chrome and screenshots it.
