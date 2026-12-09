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
- **Normals.** `bumpNormals` in `art.js` reads each painting's luminance as height (blurred 3×3) and adds its slope to
  the normal already there: the ground keeps a third of its procedural relief, props and backdrops keep their
  silhouette bevel. That way the moon and the lantern pools pick out each stone, course and thorn. `?bump=0` turns it
  off for an A/B, and `?view=normal` shows the normal buffer. The sprites stay flat-shaded, because the lit batch has
  no per-pixel normals and the painting already holds their form.
- The painted albedo already holds the night, so the ambient light is near neutral and cool. Night-level fill made
  it mud.

`tools/drive.mjs <url> <outdir> '<steps>'` plays the page in headless Chrome and saves composited screenshots.
