# Libération — Paris 1944

An original run-and-gun arcade game: two Resistance fighters, Lucien and Josette, fight across Paris in August 1944 in three missions. **Montmartre** has sleeping and eating sentries, scaffolding snipers, cars and fuel drums that explode, sidecars, and trucks full of troops. **Le Métro** ends with an armoured rail car. **La Seine** ends with a heavy tank. All the art was generated with **Nano Banana 3** (`gemini-nano-banana-3`) and then turned into pixel-art sprites by a small pipeline.

Controls:
- **Player 1:** arrows to move, `Z`/`J` fire, `X`/`K`/Space jump, `C`/`L` Molotov.
- **Player 2:** press `2` to join, then WASD to move, `F` fire, `G` jump, `H` Molotov.
- **Both players:** Up aims high. Down crouches, and fires downward in the air. Firing at a soldier who is close swings the baguette. Jump onto the Traction car to drive it: it has a mounted gun, and it runs soldiers over. Down+Jump gets out.
- **Pickups:** crates give the heavy MG (H), shotgun (S), bazooka (R) and more Molotovs (M).
- **Other:** `P` pauses and `M` mutes. Two gamepads work, and touch devices get on-screen controls.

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

8. **Frame-by-frame animation.** Sheets drift: a pose in a sheet of six never quite matches its neighbours. So each character is now locked as one `base.png` on magenta, and every frame is a separate Nano Banana *edit* of that base ("same character, same colours, now the left foot forward…"). This gives 42 frames for each hero, 11 for the soldier and 4 for each vehicle. `tools/jobs.mjs` lists every edit, and `tools/batch.mjs <stage>` runs them 6 at a time, skipping frames that already exist. `tools/frames.py` downscales a whole folder by one shared factor taken from the base, quantises it to one shared palette (so colours never flicker between frames), anchors it on the head centre and the feet, measures the gun tip for forward, up and down shots, and packs an atlas keyed by frame name. Running while aiming up uses full-body frames (`runup0-7`) edited from the run frames, not a separate torso layered over the legs. One whole-body frame per state keeps the outline, the shading and the hand on the gun consistent. A split body would need a second rig and seam fixes for every pose.

9. **Sound.** Music is from **Lyria 3.5**: a title theme, one track per mission, a boss track, a victory piece, and short stingers for mission complete and game over. `tools/sound.mjs` calls the API and `tools/sounds.sh` lists every prompt. Asking for "acoustic orchestral instruments only, no synthesizers" mattered: without it, the Métro track came back as synthwave. The French voice callouts are from **Gemini 3.1 Flash TTS**: the announcer, hostages saying *merci*, both heroes, grunts and screams. Use the form `Direction: line`. Gemini 3.8 TTS reads the direction out loud. `tools/audio.sh` trims silence, matches loudness and writes MP3s to `assets/audio`. `tools/listen.mjs` asks a Gemini model what it hears in each file. It caught a broken fade filter that had silenced every voice, and a music track in the wrong style. In the game, `js/audio.js` crossfades the loops, ducks the music under callouts, and keeps the weapons and explosions synthesised, with a bigger room reverb in the Métro.
10. **Fair enemy fire.** Ground shots, machine-gun nests, sidecars and boss guns fly flat at chest height, so crouching ducks under them and jumping clears them. Machine-gun rounds rise from the real muzzle into that lane. Snipers on scaffolding aim down at you, and every gun glints before it fires. Only 3 to 7 enemy bullets can be in the air at once (more in later missions and in co-op). Soldiers can't open fire within 24 frames of each other, only one grenade is in the air at a time, and grenades fizz for half a second before going off. You get an extra life at 20 000 points, then every 60 000. `tools/bot.js` is a test bot that runs, shoots, ducks and backs off. `window.__lib.speed` fast-forwards the game. The bot clears all three missions alone and in co-op.

11. **Lighting with normal maps.** Every character frame, vehicle, sheet and background has a normal map painted by **Nano Banana 3**: `tools/normals.mjs` asks it to turn each source image into a tangent-space normal map at the same framing (121 images). `tools/align_normals.py` registers each one onto its source by matching the sprite's shape (overlap 0.90 to 0.99, with shifts of a few pixels at most) and flips any channel that points the wrong way: Nano Banana sometimes mirrors red. The truck's base frame came back that way. It then blends in a little silhouette rounding at the edges and flattens everything outside the sprite. `frames.py`, `slice.py` and `bg.py` take `--normals` and cut the normal maps exactly like the colour art, into `<name>_n.png` with the same layout. In the game, the world is drawn into two offscreen canvases at once (`js/lighting.js`, class `Dual`): colour, and the same draws with each sprite swapped for its normal map. Mirrored sprites use a copy with red inverted. Fire, explosions, muzzle flashes, tracers, glints and the far sky write a zero normal, so they glow instead of being lit. A WebGL shader then lights each pixel with an ambient, a sun and up to 32 point lights, in stepped bands like painted shading:
   - **Montmartre** in an afternoon sun from the upper left.
   - **The Métro**, dark and cold, lit by the ceiling lamps painted in the wall. They follow the wall's parallax.
   - **The Seine** at dusk, with a low gold sun from the right and the street lamps lit.
   Muzzle flashes, explosions, burning petrol, rockets and tracers light everything around them. The HUD sits on an unlit layer on top. `?light=0` turns the lighting off.

12. **One body through the run, and the weapon in your hands.** The first run cycle had frames that tipped the gun down or hunched the body, and patching single frames left the hips sliding under a rigid torso. Now each hero's 8 run frames are edits of ONE good original frame (Lucien's `run3`, Josette's `run6`), changing only the legs. The head, torso and gun stay put while the legs run, as in classic arcade sprites. Each run-and-aim-up frame is the same aim-up upper body on that run frame's legs (two-image edits: upper body from the first, legs from the second). The heavy machine gun, shotgun and bazooka each have their own set of the 29 gun-holding poses (`tools/weapons.mjs`), built at exactly the hero's scale (`frames.py --scale-from`). `sheetFor()` in `player.js` draws, and fires from, the weapon you're holding.

To rebuild after editing prompts:

```
node tools/gen.mjs art/raw/enemy_a.jpg art/prompts/enemy_a.txt --aspect 21:9
./tools/build.sh
```

```
node tools/batch.mjs base && node tools/batch.mjs frames && node tools/batch.mjs derived   # frame-by-frame art (art/frames, not committed)
node tools/weapons.mjs run && node tools/weapons.mjs runup && node tools/weapons.mjs weapons && node tools/weapons.mjs weapons2   # run cycle + held weapons
node tools/normals.mjs && uv run --with pillow --with numpy tools/align_normals.py         # normal maps (art/normals, not committed)
./tools/build.sh
```

The code is split into modules in `js/`:
- `world` holds the shared state.
- `assets` loads the atlases. `input` reads the keyboard, gamepads and touch.
- `player`, `enemies`, `combat`, `props` and `fx` are the game logic.
- `missions` holds the scenery, props and spawn scripts. `hud` draws the HUD and screens. `lighting` lights the scene in WebGL. `main` runs the loop and the camera.

`tools/drive.mjs` plays the game in headless Chrome and takes screenshots. For tests, `window.__lib` exposes `start(twoPlayers)`, `mission(i)`, `warp(x)`, `god()`, `speed`, `audio()`, `record(ms)` (records the final mix), `lit`, `lights()` (lights this frame), `scene` (force `'unlit'`, `'day'`, `'metro'` or `'dusk'`) and the game state. Raw generated audio goes in `art/audio`, which is not committed.
