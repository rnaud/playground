# Libération — Paris 1944

An original run-and-gun arcade game: a French Resistance fighter battles from Montmartre to the Seine in August 1944. All the art was generated with **Nano Banana 3** (`gemini-nano-banana-3`) and then turned into pixel-art sprites by a small pipeline.

Controls: arrows or WASD move, `Z`/`J` fire, `X`/`K`/Space jump, `C`/`L` grenade, Up aims high, Down crouches (and fires downward in the air). Firing at a soldier who is close swings the baguette. `P` pauses and `M` mutes. Gamepads work too.

## Sprite pipeline

```
art/prompts/*.txt  --tools/gen.mjs-->  art/raw/*.jpg  --tools/build.sh (slice.py, bg.py)-->  assets/*.png + *.json
```

1. **Lock the character first.** `hero.txt` produces a 4-pose model sheet (`art/raw/hero_test.jpg`). Every later hero sheet passes that image back in as a reference (`node tools/gen.mjs out.jpg prompt.txt art/raw/hero_test.jpg`). The model has no memory between calls, so the reference is what keeps the face, colours and proportions the same.
2. **Use small sheets.** Use one row of 4 to 6 poses per call. Smaller sheets drift less than big grids.
3. **Use a flat key colour.** The prompts ask for solid `#FF00FF` with wide margins, no floor, no shadows and no text. Magenta is used because nothing in the palette is magenta. Green would fight the field-grey uniforms.
4. **Generate big, then downscale.** Sheets come back at about 3K. `slice.py` keys the magenta with a soft edge and despill, then finds each pose as a connected blob (small detached bits such as muzzle flashes and flying berets join the nearest pose). It box-downscales the whole sheet by one shared factor (so the run frames don't change size), shares one quantised palette per sheet (so colours don't flicker between frames), adds a 1px dark outline, and packs an atlas. For each frame it also stores a head-centred anchor and the foot extents.
5. **Backgrounds** are keyed (for the sky), downscaled to screen height and palette-reduced by `bg.py`. In the game, layers are mirror-tiled, so the edges always meet.
6. **Safety filter:** prompts that named the real 1944 army, or that included smoke and planes over Paris, were blocked (`IMAGE_SAFETY`). Describing them as a "fictional occupying army" with "no insignia" passed. All uniforms and vehicles are free of emblems.

7. **Grounding and motion.** The first ground was a flat wall of cobbles, so the characters looked pasted on. It's now a street seen from slightly above, with decor on the sidewalk, cover on the road, and a pixel blob shadow under everyone. The first run sheet looped only 3 distinct frames, and the gun jumped between hip and chest. The run is now 6 frames whose prompt fixes the upper body so only the legs move. The muzzle flash is drawn at a gun tip that `slice.py` measures in each frame, so you can run and shoot. Explosions (8 frames), smoke, dust and bullet impacts are authored sprite sheets, not rectangles. Effect sheets are cut with `--bands` (empty row bands, then column gaps) and `--cols` (even cells), because their faint wisps break blob detection.

To rebuild after editing prompts:

```
node tools/gen.mjs art/raw/enemy_a.jpg art/prompts/enemy_a.txt --aspect 21:9
./tools/build.sh
```

`tools/drive.mjs` plays the game in headless Chrome and takes screenshots. `window.__lib` exposes `warp(x)`, `god()` and state for tests.
