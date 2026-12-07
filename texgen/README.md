# Texgen — N64 textures, characters and worlds

Procedural N64-style textures, props, articulated characters, monsters, animations and playable worlds. A self-contained Three.js workbench plus a dependency-free texture generator and batch CLI.
Textures and models are procedural; style measurements are documented in [ANALYSIS.md](ANALYSIS.md). The hero running-animation study includes retargeted original SM64 animation data (see [ANIMATION.md](ANIMATION.md)). The [Wind Waker exploration](WIND_WAKER.md) studies original GameCube assets locally and publishes original procedural textures and a browser shader approximation.

## Run

    python3 -m http.server 8765     # from the Playground root; open http://localhost:8765/texgen/

The demo opens directly in **Village Green**, ready to explore. The **Character** picker swaps between all 29 people and creatures without restarting the world or losing collectibles. **Menu** selects any of the eleven worlds, generates another seeded layout, switches camera view, or opens **Deep dive**.

**Deep dive** keeps the full workbench on the same page: pick a look (Mario 64, Mario Kart 64, Banjo-Kazooie, Ocarina of Time, GoldenEye), object and material; sliders regenerate live. Export a texture/normal PNG, model GLB, or material zip. **Back to world** resumes exploration; inspecting a different asset rebuilds scene contents on return.

On touchscreens, drag the left side to move and the right side to look. Jump, Crouch and Act support simultaneous touches; quick taps are retained until the next game frame. Menus pause play and clear held inputs. The layout follows the dynamic viewport and device safe areas, in portrait and landscape. Desktop: WASD, drag/mouse look, Space, Shift and E; Escape opens the menu.

Characters share the controller and keep their own proportions and animation vocabulary. Very small or large characters are scaled to fit; creatures without a matching action use a native fallback pose. Switching in the air retains the jump's launch speed for pose timing. Old avatar textures are disposed on replacement.

Share a world and character with `#asset=village&hero=bat`, a seeded world with `#asset=gen_meadow&wseed=27&hero=hero`, or open the workbench directly with `#asset=hero&dive&clip=run`.

The browser uses the bundled Three.js r187 files in `vendor/`; no npm install, build step, CDN or Jumpman checkout is needed. The CLI requires Node.js 22.2 or newer (`node:zlib.crc32`).

## Wind Waker exploration

**[Gullwind Coast](index.html#asset=waker_coast&style=ww&hero=mariner)** is an original coastal island with a dedicated model kit, nine drawn texture motifs, two coastal characters and a graded route from village to lookout and harbour. Enter it from the world picker or the study’s **Explore Gullwind Coast** button.

**Menu → Wind Waker · graphics study** opens controls inside Deep dive. Compare looks, adjust the two-band cel light, toggle directional cast shadows, try three palettes, or disable light to inspect the base texture. The study retains full-resolution rendering when you return to gameplay. Back to world keeps the chosen look. [Visual study](studies/wind-waker/) includes matched comparisons, measured source findings and limitations. Share `#asset=village&study` or play directly with `#asset=village&style=ww`.

    node texgen/cli.mjs --style ww --material grass,brick,woodgrain,leaves,water --out /tmp/ww-textures --sheet

## Batch, no browser

    node texgen/cli.mjs --style bk --material all --count 3 --out out/bk --sheet
    node texgen/cli.mjs --style oot --material brick,cobble --w 32 --h 64 --format i8 --out out/oot

Any generator parameter is a flag (`--scale`, `--contrast`, `--sat`, `--hue`, `--bevel`, `--grain`, `--dither`,
`--format rgba16|ci4|ci8|i4|i8|rgba32`, `--overlay moss|vines|grasstop|snowtop|grime|cracks --overlayAmount 0.5`, ...). `manifest.json` records the parameters, the wrap mode and, for grey
formats, the tint to multiply in.

## Files

- `core.js`: noise, the first 20 materials, overlays, colour ramps, N64 pixel formats.
- `materials2.js`: 37 more materials added after the inventory in [COVERAGE.md](COVERAGE.md). Add a material by adding an entry there.
- `texgen.js`: entry point (core plus all materials).
- `assets.js`: 17 props built from closed boxes, cylinders and blobs with baked vertex lighting.
- `app.js`, `index.html`: viewer (three-point filter shader, 320x240 option) and exports.
- `worlds.js`: six authored test worlds (Gullwind Coast, village, castle ruins, snow peak, lava foundry, depot) and five seeded world types assembled from the props, to judge the pieces together. Pick them under Object > Test worlds; each of a world's textures stays editable and the scene exports as one GLB.
- `cli.mjs`: batch PNG output.
- `analysis/`: the scripts behind ANALYSIS.md (need Python with numpy and Pillow).
- `vendor/`: three.js r187 (MIT).

## Surface behaviour, normal maps and walking

- **Movement, glow and shine.** Materials carry an `anim` hint (`meta.anim`, table in `materials2.js`): `scroll` and `scroll2` (texture slides, optionally with a second copy sliding another way and averaged in), `glow` (drawn at full brightness, ignoring vertex shading) and `shine` (fake camera-following reflection). These are the tricks the N64 games used for water, lava, waterfalls, lit windows and metal. The viewer plays them (Display > Animate); GLB exports carry them as `extras.n64` on each material, for the engine to apply. The exported GLB itself is static.
- **Normal maps.** Every texture also returns `normal`, built from the same height field (green up). The N64 had none, so this is an optional modern extra: preview with Display > Normal-map lighting, export with the Normal map button, `--normal` in the CLI, or the zip pack (`*_n.png`).
- **Explore on foot.** Test worlds have an Explore button: WASD or arrows, mouse look (click to capture the mouse, or drag), Shift to run, Space to jump, Esc to stop. Solid meshes block you, see-through cards (vines, bars, grass) do not, and lava sends you back to the start. Touch controls provide movement, look, jump, crouch, action and view buttons.

## Geometry study

`GEOMETRY.md` holds the measured rules for how the four games build levels and props (flat shelves and cliffs, big
polygons, stretched textures, dark tinted vertex colours, bowls with a landmark) and how the test worlds compare.
`worlds.js` builds worlds from those rules: `terraces()` takes a map of digits for shelf heights.

## Characters, sprites, backdrops, more props

- **Characters** (`characters.js`): hero, villager, knight, robot, critter, built from rigid pieces as the games do
  (measurements in `GEOMETRY.md`). The ten with a skeleton play any of 65 animations in the viewer and act in the test worlds
  ([ANIMATION.md](ANIMATION.md)). GLB export is the modelled pose: each piece is its own node named after its bone, without animation tracks.
- **Props** (`props2.js`): signpost, lamp, torch, arch, wall with doorway, wall with window, wall corner, long
  bridge, pipe, chest, floating block, market stall, gravestone, bench, sprite tree, pickup.
- **Sprites.** Parts flagged `billboard` always face the camera (sprite trees, flames, pickups); in a GLB their node
  name ends in `_billboard` for the engine to handle.
- **Blob shadows** under props and characters, and **painted backdrops** (`w.sky(spec)`, material "Sky backdrop
  with hills"). Both are viewer-only and left out of GLB exports.
- **Blended ground.** `terraces({ blend: { spec, at(x, z) } })` fades a second texture in per vertex (paths, worn
  patches). GLB export keeps only the base texture.
- **New materials:** plain cloth, skin, fur, face decal, flesh, road marking (digits, arrow, grid, stop bar by
  seed), lantern, sky backdrop, tree sprite, flame sprite, pickup gem.
- **Normal-map lighting** now regenerates textures without their painted light (`flat: true`, `--flat` in the CLI),
  so relief is lit once, and adds a highlight and, on foot, a lamp carried at the camera.
- **Explore on foot:** V switches between first person and seeing your character; on touch screens the left side
  of the view moves, the right side looks, with Jump / View / Stop buttons.

## Characters and live worlds

- `anim.js` is the skeleton, the 65 procedural animations and the solver (see [ANIMATION.md](ANIMATION.md)).
- `sprong.js` and `sprong-worker.js` turn a described action into a clip with SprongMotion-14M, in the browser (ANIMATION.md, Animate from text).
- `characters.js` builds figures with the two recipes the games use (see [CHARACTERS.md](CHARACTERS.md)): `toon` for Mario 64 style and `folk` for Ocarina style.
- **Character shape sliders:** pick a character and change height, head size, build, belly, limb lengths, hands, feet, slouch, arm pose, stance and hair; the model is rebuilt from the new measurements.
- **Swappable features:** hair style, length and colour, facial hair, eyes, mouth, nose, ears, skin tone, outfit and its colours, and a "Random character" button.
- **Monsters** (`monsters.js`): ghost, chomper, spider, bat, biting plant, stone face, caterpillar, spiked beetle, slime, ember, spitter, digger, each with its own sliders, its own animations and its own way of behaving (`ai`; `brain` in `app.js`). The burr, ghoul, skeleton fighter and ogre are in `characters.js`.
- Test worlds are about 100 player heights across. The authored middle is surrounded by generated shelves and ramps (`grow` in `terraces`).
- Worlds declare things that live: `w.gem`, `w.npc`, `w.enemy`, `w.sign`, `w.mover` (lifts and doors). `app.js` runs them.
- `player.js` is the movement: turning arc, jump chain, long jump, backflip, side flip, wall kick, ledge grab, ground slam, crawl, punch, dive and belly slide, slide kick, swimming and ladders, with the numbers of the original in its own units. Carrying and throwing is in `app.js`.
- **Cheap variety:** `vary(asset, seed)` in `characters.js` makes a new individual of any character or monster from one number (size, proportions, features, colours); `{ vary: seed }` on a placed thing and `w.crowd(...)` use it in worlds; `#asset=slime&vary=27` shows one. Creatures have sides and fight each other, townsfolk run, guards defend, and beaten creatures come back after 30 s (CHARACTERS.md, twelfth pass).
- **Lived-in worlds** ([WORLDS.md](WORLDS.md)): what Mario 64, Ocarina and Banjo actually place in a level, counted, and the kit built from it. `props3.js` adds 68 props: coins, hearts, pots, tall grass, chests, prize blocks, posts, buttons and gates, springs, poles, fires, hens, birds, butterflies, fish, and a village, castle, snow and foundry kit. Worlds place them with `w.coins`, `w.breakable`, `w.pot`, `w.chest`, `w.prize`, `w.post`, `w.button`, `w.gate`, `w.spring`, `w.pole`, `w.fire`, `w.hen`, `w.flock`, `w.smoke`, `w.drop`.
- **GoldenEye, measured** ([GOLDENEYE.md](GOLDENEYE.md)): the grey, photo-sourced, interior end of the console. Textures, all 506 models rebuilt with their joints, 170 animation clips, level and placement numbers, from a local ROM with `analysis/goldeneye.py` and `analysis/goldeneye_models.py` (nothing from the game is stored), and what the generator should take from them.
- **Built from GoldenEye's numbers**: a grey 32x32 look (`ge`), 16 plate, panel, screen and sign textures (`materials4.js`), 17 box props with a picture on them and families of them by texture swap (`props4.js`), room colour as a vertex tint, doors that slide or wait for a switch, and a fifth test world, the depot, with rooms you walk into. Second pass: a realistic 7.6-head body (soldier, technician, clerk) whose head, hat and held thing are each picked by `vary`, a near-still idle and carry-aware walk for them, people posted at desks, consoles and doors, ceilings, and prop families applied to every world's crates, barrels, pots and banners.
- Worlds also declare `w.water` (deep enough to swim), `w.ladder` and `w.carry` (crates and barrels to pick up and throw).


## Generated worlds

Choose **Generated: meadow, ruins, snow, foundry or depot** in the Object menu. Set **World number** to reproduce a world, or select **New world** for another seed. The world remains playable when the seed changes while exploring.

Deep links work under the Playground subdirectory, for example:

- `texgen/#asset=gen_meadow&wseed=27`
- `texgen/#asset=gen_depot&wseed=12`
- `texgen/#asset=guard&vary=27`

`worldgen.js` plans the terrain and landmarks, connects them with routes and ramps, checks reachability, then dresses the scene. Its indoor planner builds furnished rooms off a corridor with a switch-controlled store. See [WORLDGEN.md](WORLDGEN.md).

## Verification

From the Playground root, run `node --test texgen/tests/*.test.mjs` with Node.js 24. This exercises texture generation across the look/material catalog, PNG/CLI exports, seeded world plans and hero movement/animation at 30, 60 and 120 Hz. Browser checks should cover character animation, authored and generated worlds, walking, seed changes and PNG/GLB/zip downloads.

## Research and provenance

Ported from `jumpman/tools/texgen` at commit `19a946c0`, including the working-tree changes to `app.js`, `index.html`, `worlds.js` and the new `worldgen.js`. The Jumpman source remains intact. The full research notes, Python analysis scripts and vendored Three.js MIT licence are preserved here.

The analysis scripts are optional research tools. They accept paths to local exports or the user's own ROM and write results to a supplied work directory; they do not depend on Jumpman's code. Python scripts using image or array analysis need `numpy` and `Pillow`. The generator and viewer do not need a ROM or any extracted game assets. Keep local research inputs and extracted output outside this static-site repository, except for the explicitly ported hero running clip: `motion/sm64-run-data.js` contains Nintendo’s original SM64 running motion, retargeted by `sm64-run.js`. See [ANIMATION.md](ANIMATION.md) for provenance, adaptations and reproduction. No Nintendo model or texture is bundled.

The [hero movement audit](audits/hero-motion/) includes synchronized before/after gameplay recordings and frame sequences. To reproduce the capture, serve the repo on port 8766 and run `node texgen/tests/motion-browser.mjs /tmp/hero-frames` with Playwright and Chrome installed. `PLAYWRIGHT_MODULE` can point to an installed Playwright entry point; `TEXGEN_URL` overrides the served URL. The script sends keyboard events, steps the real controller and collision at 30 Hz, saves every frame, and asserts that the run, jump, side flip and landing occurred.

## Play and mobile regression checks

With the site served on port 8766, run `node texgen/tests/experience-browser.mjs chromium` and `node texgen/tests/experience-browser.mjs webkit`. These require Playwright, Chrome and the Playwright WebKit browser. Set `PLAYWRIGHT_MODULE` to an installed module entry point if needed, and `TEXGEN_URL` to another server. An optional second argument selects the screenshot directory.

The suite covers all 29 characters walking/jumping, midair swaps, preserved position/collectibles, stable GPU resources after repeated swaps, all eleven worlds, a fast touch tap, simultaneous movement/jump and cancellation (Chromium), same-page Deep dive, PNG export, share-link reload, and 320×568 / 390×664 / 844×390 layouts. Verified with Chrome and WebKit 26.5 using an iPhone profile on macOS; physical iPhone hardware and older iOS versions have not been tested.


### Coastal cast and emotions

Menu → **Character shapes · cast workshop** selects eight shape families, generates repeatable individuals by seed, and exposes independent body proportions. **Explore as this character** brings the generated figure into the current world. Menu → **Character emotions · close-up** previews twelve moods, face strength, gaze and body acting. The in-world Feeling control triggers gestures that nearby residents respond to. See [the cast study](CAST.md) and [visual comparison](studies/wind-waker/#cast).
