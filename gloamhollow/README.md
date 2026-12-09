# Gloamhollow

A small cinematic platformer on the pixelcore engine: a lamplighter kid crosses a canyon of stone thorns by moonlight,
kindling lanterns and lighting the beacon. Arrows / A D move, Z / Space jump, X / J spark. `?demo=1` plays itself.

## Painted art (Nano Banana 3)

The sky, the far ridge, the giant thorns, the ground, the props, the hero and the gloamlings were painted by
**Nano Banana 3** (`gemini-nano-banana-3`) and cut into pixel art. The engine still lights everything: the moon key,
the lantern pools, the spark and the haze all land on the painted pixels.

```
art/prompts/*.txt  --tools/gen.mjs-->  art/raw/*.jpg  --tools/build.sh-->  assets/*.png + *.json + palette.json
```

- `hero.txt` makes the model sheet. `hero_run8.txt`, `hero_climb.txt` and `hero_acts.txt` pass it back as a reference
  so the kid stays the same: `node tools/gen.mjs art/raw/hero_run8.jpg art/prompts/hero_run8.txt art/raw/hero.jpg --aspect 21:9`.
  The run prompt spells out all 8 leg and arm positions. With a vaguer prompt the arms froze and only the legs moved.
  The climb is a back view, and the prompt says not to draw the ladder (the game draws its own).
  The key comes from `GEMINI_API_KEY` in `~/projects/.env`.
- The rock prompts must say "no lanterns, no lights, no buildings". Without it the model hangs glowing lanterns
  everywhere, and they compete with the real ones.
- `slice.py` keys the magenta (or green, for the dark gloamling), downscales each sheet by one shared factor and
  shares one palette per sheet. Its despill only touches magenta-tinted pixels, because capping red everywhere had
  turned the crimson coat brown. `--splitwide` cuts two poses that touch.
- `palette.py` quantises all the assets to 120 colours. Those are added to the game's ramps so the final palette snap
  keeps the painted colours.
- In `art.js` the backdrops are mirror-tiled across their layers and given a lit bevel. The ground keeps its relief
  normals and is re-coloured from the swatch (crust on top, slate courses repeating down). Props are painted into the
  play layer. In `main.js` the actors are drawn from their atlases as runs of one colour through the lit batch. The
  run frame follows the distance covered, and a gloamling climbs up out of its pool, clipped at the ground.
- **Normals.** Nano Banana 3 also drew a normal map for each static painting (ground, the props sheet, and the mid
  and far layers), with the painting as reference: `art/prompts/normals.txt` → `art/raw/*_n.jpg`. `tools/align.py`
  fits each map onto its painting. It searches shift and scale against the edges (or the silhouette, for the keyed
  sheets), prints the fit, rejects a poor one, and checks that green points up on the tops of things (OpenGL
  convention; none needed flipping). The fitted maps go to the git-ignored `art/normals/`. `slice.py --normals` and
  `bg.py --normals` cut and scale them exactly like the colour art, into `assets/*_n.png`. In `art.js`, `mapNormal`
  lays them over a third of the engine's own shape normals and mirrors red on the mirror-tiled backdrop tiles. Now
  the arches light as cylinders and each stone has a lit top and a shaded seam. The model draws some maps gentle
  (ground, mean slope 0.33) and some steep (thorns and the mid paintings, 0.57), so at load each map gets its own gain
  to bring its mean slope to 0.5 (`?ngain=`). With one gain for all, the steep ones hit the tilt cap and whole arches
  turned to cyan glare under the moon and the spark. Without a drawn map, `bumpNormals` reads height from brightness.
  URL switches: `?normals=gen` (default), `?normals=lum` (brightness for everything),
  `?normals=shape` (engine shape normals only), and `?view=normal` to see the normal buffer. The moving slab stays flat-shaded.
- **Figures have normals too.** Nano Banana 3 drew a normal map for every frame of the kid and the gloamlings
  (`art/prompts/normals_figure.txt`; `align.py --key green` for the gloamling sheets). `slice.py --normals` cuts them
  with the frames. `sprites.js` brings each map to the same mean slope and splits each row into runs of one colour
  and one normal (rounded to 1/8). The engine's batch gained `rectN` (shade mode 3: the normal comes with the
  primitive), so the moon and the lanterns light the kid's head as a sphere and the coat as a barrel. `?fignormals=0`
  draws them flat.
- **Figures under the lanterns.** The sprites take 0.15 of the key, bounce and lamp light on top of their fill
  (`materialId({ receive: 0.15 })` in `main.js`), and `lights.normal` is 0.75, so the light they get lands on the
  side that faces it. At 0.25 a lantern a few px over the kid's head still drove every pale px (hair, skin, scarf)
  into one flat peach. Now the near side is warm and the far side keeps its white hair. `warmCap` only darkened that
  peach, so it is off.
- **The lantern** is the painted one from the props sheet, drawn by the swinging hanger kit (`bob.draw`). When it is
  lit, its glass colour swaps to the lamp's warm tones and glows (emissive), and the iron stays dark against it.
- **Gloamling eyes** come from the painting: `slice.py` finds the hot-pink px in each frame before the palette loses
  them and stores `ex`/`ey`.
- **Sky:** `bg.py --smooth` blurs the gradient (not the moon or cloud edges) before quantising, so the model's dither
  no longer turns into dotted bands under the palette. `palette.py --own bg_sky:16` gives the sky 16 palette entries
  of its own (each distinct colour counted once). In the shared cut the rock took the entries, so the halo snapped
  into wide rings and the cream moon came out blue and peach. The engine's drifting wisps are gone from the sky: the
  painting has its own clouds, and the wisps read as stray straight lines.
- **Pit edges** (`ragEdges` in `art.js`): below the crust each face takes stacked slate courses that jut out up to
  6 px or step in up to 4. Above it, the moss spills a lip over the edge and drips down the face, and a 5 px band
  sits in shade with its normals turned out. Collision is unchanged and the walking surface is never cut. Jutting
  blocks are occ 0 and stay out of ladder shafts, or the climber's spark would sit inside the rock.
- **Mist** (`art/prompts/mist.txt`, painted as white density on black; `tools/mist.py` cuts 4 banks): each bank is a
  sprite of solid tone bands with one checker band at its thin edge. A dither over the whole bank read as a screen
  door. The banks drift through the mid layer as `createPainted` kits (live/painted.js), so they are lit, hazed and
  fogged with the layer.
- **Rifts** that still hold gloamlings show a violet seam in the ground (`RIFT` in `art.js`). Its glow breathes
  while the light it casts stays at one level (`emisGI`), so the ground round it does not flicker. It brightens while
  a gloamling wells up, and it smokes now and then.
- **The standing kid's scarf end** lifts in the breeze. `drawSprite`'s `sway` moves the runs hanging off the
  figure's back (outside its body edge, below the shoulders) away from the body. It moves 0 to 2 px, as a slow wave,
  so the rows move together. The grass already sways on its springs.
- **Play-plane thorns** come from two sheets (`thorns_l`, `thorns_s`, from `thorns.txt`, with drawn normals). Each
  spike takes the small sheet when that is tall enough, else the large one, and is only ever scaled down, so it
  keeps its pixels. The two arch frames are scaled to span their gap.
- **Mid layer:** `bg_mid`, `bg_mid2` and `bg_mid3` sit side by side. Each is cut at its emptiest column near the
  edges, so the seams fall between formations and the layer no longer repeats one painting.
- **Gloamlings** rise from the rift in 6 painted frames (`gloam_rise`; frame 0 wobbles as the tell) and melt in 5
  (`gloam_melt`). **The kid** has a landing crouch after a long fall and a 5-frame fall-over death (`hero_hurt`),
  which blinks out at the end.
- Spark bolts light their surroundings more softly (0.85, the burst 1.05), so a shot no longer bleaches the thorns.
- `lantern.txt` is in the prompts, but the lantern from the props sheet is used instead.
- The painted albedo already holds the night, so the ambient light is near neutral and cool. Night-level fill made
  it mud.

`tools/drive.mjs <url> <outdir> '<steps>'` plays the page in headless Chrome and saves composited screenshots.
