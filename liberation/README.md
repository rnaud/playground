# Libération — Paris 1944

Lucien and Josette fight across Paris in August 1944 in seven original run-and-gun missions. Start in Montmartre, cross the Métro and the Seine, jump across the rooftops of Belleville, ride a train through the rail yard and explore the underground vaults. Two lifts lead to the last stand high above Paris. The campaign uses Nano Banana 3 pixel art.

Controls:
- **Player 1:** arrows to move, `Z`/`J` fire, `X`/`K`/Space jump, `C`/`L` Molotov.
- **Player 2:** press `2` to join, then WASD to move, `F` fire, `G` jump, `H` Molotov.
- **Both players** can aim up, crouch with Down, or fire down while airborne. Crouch under high shots. A round that crosses your head still hits you. Firing next to a soldier swings the baguette.
- **Drop or exit** with Down + Jump, E for player 1, R for player 2, or the left shoulder on a web gamepad. Touch shows DROP or EXIT when available. Dropping skips one surface and lands on the next. Down + Jump on the street still jumps.
- **Pickups:** crates give the heavy MG (H), shotgun (S), bazooka (R) and more Molotovs (M).
- **Other:** `P` pauses and `M` mutes. Two gamepads work, and touch devices get on-screen controls.

## Modes and vehicles

Use Up and Down at the title to select Campaign, Arcade, Boss Rush or Gallery. Enter starts solo and 2 starts local co-op. Left and Right open the illustrated campaign map or browse the gallery. Press Fire to return from the gallery.

- Campaign allows continues and mission select. Local co-op tracks each player's rescues and knockouts. Saving everyone and finding the card change the crowd and the ending.
- Arcade starts from Montmartre on one credit. Consecutive infantry knockouts less than two seconds apart build a multiplier up to five.
- Boss Rush is a single credit against the sweeper, armoured railcar, tank, locomotive and steam walker. Each fight starts with fresh supplies. The two challenge modes keep separate team records.
- Press C and H on the title to cycle the first and second fighters. Two different postcards unlock Marcel's high jump. Four unlock Camille's fast run.
- Land on a vehicle or press Down beside it. Hold Up and fire straight up. Add Left or Right to fire diagonally. Mounted shots hitting the upper part of a boss deal four times the damage of a low hit. Back off when a boss signals a charge. Heavy impacts take at least a third of a vehicle’s health. The sidecar accelerates quickly, the armoured half-track takes more hits, the tram brakes with Left, the launch coasts and the plane climbs with Jump. Up also lifts the plane while you are not firing. Drive all six, including the original Traction, to fill the gallery.

## The postcard album

Find the blue door in each district. Stand at street level on foot and hold Up without firing. Both players enter the hideout together. Jump onto the central platform and take the postcard. Walk off either side to resume the street encounter. You can retry if you leave empty-handed. Each mission awards the finder 2,000 points and each active player two extra throws once per visit to the district.

Completing a mission unlocks the next one. Use left and right on the title screen to replay any unlocked mission. The local save remembers your highest score, postcard collection and best rank in each district. It accepts legacy numeric high scores. Rank B requires at least half the rescues. Rank A requires all rescues, or half plus the postcard. For S, rescue everyone and collect the card without using a continue.

## Edition artwork and checks

### Scene and character checks

Run `node tools/check-grounding.mjs` after installing the native tools dependencies. It renders the shipped sprites on a headless canvas and checks the contact points of moving platforms, actors, crates, the launch and the victory crowd. It also checks the sizes of the soldier's fall poses and distinguishes round aerial bursts from ground plumes. The mobile workflow runs it on pushes to main. See AGENTS.md for the visual checks.

Run `node tools/grounding.mjs` from this directory to repack cached art under `art/raw/grounding/`. The flags `--generate` and `--normals` request missing Nano Banana 3 images and normal maps respectively and can incur charges. Fall registration lives in `tools/pack-edition.mjs`. Recheck the helmet measurements whenever the source drawings change.

The alternate heroes each have 48 poses. The base 6×6 sheet holds 36. Run `node tools/complete-poses.mjs --generate` after the edition packer to request the remaining 12 poses per hero and a shared normal map. This can incur charges. A full cache repacks offline with the edition packer. The grounding test checks the actual sheet keys for every alternate loadout to catch accidental fallback frames.

Run `node tools/check-motion.mjs` to exercise the movement cycles, rooms, saves, vehicles, lift and boss order without a browser. To repack the new artwork, run `node tools/edition.mjs --generate` and then `node tools/pack-edition.mjs --normals` from this directory. These options make paid Nano Banana 3 requests for missing source art. The raw cache stays under the ignored `art/raw/edition` directory. The packer uses the project's native tools dependencies and can rebuild from a full cache without the network. The game loads only the committed packed artwork.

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

8. **Frame-by-frame animation.** Sheets drift: a pose in a sheet of six never quite matches its neighbours. So each character is now locked as one `base.png` on magenta, and every frame is a separate Nano Banana *edit* of that base ("same character, same colours, now the left foot forward…"). This gives 42 frames for each hero, 11 for the soldier and 4 for each vehicle. `tools/jobs.mjs` lists every edit, and `tools/batch.mjs <stage>` runs them 6 at a time, skipping frames that already exist. `tools/frames.py` downscales a whole folder by one shared factor taken from the base, quantises it to one shared palette (so colours never flicker between frames), anchors it on the head centre and the feet, measures the gun tip for forward, up and down shots, and packs an atlas keyed by frame name. The original full-body run and upward-aim frames are still available. See the motion update below for the current movement layers.

9. **Sound.** Music is from **Lyria 3.5**: a title theme, one track per mission, a boss track, a victory piece, and short stingers for mission complete and game over. `tools/sound.mjs` calls the API and `tools/sounds.sh` lists every prompt. Asking for "acoustic orchestral instruments only, no synthesizers" mattered: without it, the Métro track came back as synthwave. The French voice callouts are from **Gemini 3.1 Flash TTS**: the announcer, hostages saying *merci*, both heroes, grunts and screams. Use the form `Direction: line`. Gemini 3.8 TTS reads the direction out loud. `tools/audio.sh` trims silence, matches loudness and writes MP3s to `assets/audio`. `tools/listen.mjs` asks a Gemini model what it hears in each file. It caught a broken fade filter that had silenced every voice, and a music track in the wrong style. In the game, `js/audio.js` crossfades the loops, ducks the music under callouts, and keeps the weapons and explosions synthesised, with a bigger room reverb in the Métro.
10. **Fair enemy fire.** Ground shots, machine-gun nests, sidecars and boss guns fly flat at chest height, so crouching ducks under them and jumping clears them. Machine-gun rounds rise from the real muzzle into that lane. Snipers on scaffolding aim down at you, and every gun glints before it fires. Only 3 to 7 enemy bullets can be in the air at once (more in later missions and in co-op). Soldiers can't open fire within 24 frames of each other, only one grenade is in the air at a time, and grenades fizz for half a second before going off. You get an extra life at 20 000 points, then every 60 000. `tools/bot.js` is a test bot that runs, shoots, ducks and backs off. `window.__lib.speed` fast-forwards the game. The bot can play through all seven missions alone and in co-op with continues.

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

## Movement and campaign (v14)

The simulation runs at 60 Hz. Each hero has 16 full-body run poses, 16 running fire poses, eight turns, eight braking poses and eight frames of an idle gesture. The animation follows distance traveled. Lucien and Josette have full-body runs and jumps for each loadout. Marcel and Camille combine separate upper and lower poses for special pickups. The final scene above the city follows two lift stages. Vertical velocity selects nine airborne poses. See `js/motion.js` for player and enemy animation.

- On Montmartre, jump to the striped awning and look for the extra civilian. The market carts roll when struck.
- In the Métro, listen for the two bells. Jump from a crate to catch the train roof. The rail car repeats that rhythm before a rush.
- Along the Seine, watch the barge, try the upper route and watch the piers fall away during the last encounter.
- In Belleville, watch for moving platforms and parachutes. The yard brings a steam locomotive. In the vaults, watch the pontoons. On the Champ de Mars, the walker takes double damage when it stops to vent.
- Each mission has a high rescue that extends a path. The tally shows the rescue total. Press fire to skip counting, then again for the next mission.
- Use `?calm` to suppress camera shake and screen flashes. The web build also honors the system reduced motion setting.

The game ships with the packed sprites. Run these commands from the repository root to test and package it offline.

```sh
(cd native/tools && npm ci)
node liberation/tools/check-motion.mjs
node liberation/tools/check-grounding.mjs
node liberation/tools/standalone.cjs /tmp/Liberation.html
```

The motion check runs without a browser on Node 22+. It covers the four characters, stride, crouching, jumps with and without fire, ledge grace, queued landings, sentry reactions, moving roofs, the pier transitions, all seven shortcut crossings, postcard collection, co-op rewards, save migration and ranking. The native adapter uses the same motion, stage and sprite modules.

### Redrawing the motion and scenery sheets

Use **Nano Banana 3** (`gemini-nano-banana-3`) for new pixel art. The files under `art/guides` are pose and layout references only. The model supplies all sprite colors. The packer removes magenta, scales the artwork to the game grid and registers the two generated normal maps. The tiny ribbons use flat lighting. The game never loads the guides or the API key.

From `liberation/`, with the native tooling dependencies installed, these commands generate any missing art and pack it. Both flags enable paid Gemini calls with `GEMINI_API_KEY` from `~/projects/.env`. A fresh run requests 13 color images and two normal maps.

```sh
node tools/redraw.mjs --generate
node tools/pack-redraw.mjs --normals
```

Raw results stay in the ignored `art/raw/redraw/` directory. For an offline repack with the complete cache, omit both flags. To change a pose sheet, move its cached image and the corresponding atlas normal map out of that directory first. Review the regenerated frames in motion, especially the belt seam, boots and landing height.

### Campaign art

The four additional districts are defined in `js/districts.js`. Street activity and damage live in `js/streetlife.js`. The album, room and scoring rules live in `js/album.js`.

From `liberation/`, run `node tools/campaign.mjs --generate` and then `node tools/pack-campaign.mjs --normals` to request missing campaign art from Nano Banana 3. A fresh cache uses 22 image requests and three normal maps. Both flags can incur charges. The animation guide images use the current hero and motion atlases. The second script keys and packs the results into the cast, city and encore sheets and the five scene images. Raw inputs stay in `art/raw/campaign/`. The cached images can be repacked offline without the flags. Recheck cell boundaries after regenerating any sheet.
