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
  lays them over a third of the engine's own shape normals, with the slopes 1.6× steeper than drawn (`?ngain=`), and
  mirrors red on the mirror-tiled backdrop tiles. Now the arches light as cylinders and each stone has a lit top and a
  shaded seam. The thorns and arcs drawn on the play plane have no drawn map and fall back to `bumpNormals`, which
  reads height from brightness. URL switches: `?normals=gen` (default), `?normals=lum` (brightness for everything),
  `?normals=shape` (engine shape normals only), and `?view=normal` to see the normal buffer. Sprites, the moving
  slab included, stay flat-shaded, because the lit batch has no per-pixel normals.
- **Figures under the lanterns.** The sprites take only a quarter of the key, bounce and lamp light on top of their
  fill (`materialId({ receive: 0.25 })` in `main.js`), and the lit clamp is 0.9. At full share with the clamp at
  0.65, a lantern drove every pale px of the kid (hair, skin, scarf) into one flat peach.
- **The lantern** is the painted one from the props sheet, drawn by the swinging hanger kit (`bob.draw`). When it is
  lit, its glass colour swaps to the lamp's warm tones and glows (emissive), and the iron stays dark against it.
- **Gloamling eyes** come from the painting: `slice.py` finds the hot-pink px in each frame before the palette loses
  them and stores `ex`/`ey`.
- **Sky:** `bg.py --smooth` blurs the gradient (not the moon or cloud edges) before quantising, so the model's dither
  no longer turns into dotted bands under the palette.
- **Waiting on credits:** prompts for `thorns`, `bg_mid2`, `bg_mid3`, `gloam_rise`, `gloam_melt` and `hero_hurt` are in
  `art/prompts/`, but they have not been generated yet (the Gemini project's prepaid credits ran out). `lantern.txt`
  is there too, but the lantern from the props sheet is used instead.
- The painted albedo already holds the night, so the ambient light is near neutral and cool. Night-level fill made
  it mud.

`tools/drive.mjs <url> <outdir> '<steps>'` plays the page in headless Chrome and saves composited screenshots.
