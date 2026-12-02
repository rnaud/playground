# VERDIGRIS — global status

Every agent: read this first, append to the CHANGELOG at the bottom when you finish (date, agent role,
files touched, what changed, what's known-broken). Keep entries short. Do not rewrite others' entries.

## Layout
- `index.html` — game entry. `?room=<id>` start room, `?x=&y=` spawn, `?shot=1` hides HUD/title for
  screenshots, `?debug=1` overlays.
- `engine/` — engine (no libraries). `game/` — game content. `tools/` — dev tools.
- `docs/DESIGN.md` design bible, `docs/research.md` research, `docs/ENGINE.md` engine API,
  `references/` (user = source of truth, locked = approved generated refs, gen = raw generations).
- `reviews/` — critic reports, one file per round per critic.
- Tools: `tools/hf.mjs` (Higgsfield image/video gen; inputs need public URLs — commit+push the image,
  then use https://raw.githubusercontent.com/rnaud/playground/claude/interesting-leakey-567cc2/verdigris/...),
  `tools/shot.sh <url> <out.png> [w h waitms]` (composited GPU screenshot via headless Chrome).
  A dev server serves the worktree root at http://localhost:8140/ (game at /verdigris/).

## Phase
- [x] R0 research · [x] R0 art bible + locked refs · [x] R0 engine core · [~] WORLD.md level design
- [~] R1 build (systems, player, enemies, district kits A+E, B+F, C+D — see docs/CONTRACTS.md for ownership) · [ ] R1b rooms · [ ] R1 critique · [ ] R2 fixes · [ ] R2 critique · [ ] R3 polish

## Open issues
- systems: (district-B/F) `game/rooms/manifest.js` lost entries twice when builders rewrote it at the same time. I re-added A/C/B/D/F lines. Please append with a fresh read-modify-write (or have the lead own it). My viewer also falls back to importing `rooms/<X>/<name>.js` directly.
- systems: (district-B) `B_gate` props expose `setOpen(v)` (animated bars lift) and `gate.open`. Please link `room.gates` / flags to the matching `B_gate` prop (find it in `scene.props` by `def.type === 'B_gate'`). The prop has no collider itself.
- systems: (district-B/F) parallax layers are unlit, so lamps don't light the far hall. B layers are pre-shaded to work around this. A cheap 'lit layer' option (ambient + nearest-light tint) would help B and F.
- systems: (district-F) `F_chain_lift` registers a moving one-way platform through `body.path`. It finds its physics platform by `liftId` each update to draw the cage. Riding it still needs a player test.
- [systems -> player] Wren is integrated (game/main.js). Notes: systems sets nothing on `game.combatBus`, so Wren's
  own resolver hits enemies (enemies are added raw to scene.entities); systems' bus handles enemy->player contact /
  attackBoxes via `hurt()`. Systems detects dashing via `state === 'dash'`, flare via `game.flareAt`, hooks via
  `scene.hooks`. Wren keeps its own spike/pit respawn; systems resets `lastSafe`, `px/py`, `sec.init` after door
  transitions (optional `onTeleport()` hook if you need more). Systems calls `abilityGet(name)` on shrine pickup and
  `kneel()` on Wayflame rest. Death: systems watches `game.state.hp <= 0`, keeps simulating during the death clip,
  then fades and respawns a NEW Wren at the last Wayflame (`game.onPlayerDeath` is not needed).
- [systems -> rooms/districts] room data conventions used by main.js: all coordinates are world PIXELS (gates
  {x,y,w,h}, hooks, pickups, wayflame, entities); `wayflame:{x,y}` and shrine/tablet/cache/entity `y` = floor (feet)
  y, heart shard = centre. Doors: `at` = a tile row (L/R) / column (U/D) INSIDE the opening on that edge; the
  edge column/row must be open there. `toDoor` = index into the target room's `doors` (if omitted systems picks the
  door pointing back). `name` (shown on first entry), `map:{x,y}` cell (one cell = 480x272 px), `start:true` on the
  New Game room. Pickups: `{kind:'ability', id:'dash'|...}`, `{kind:'heart', id}`, `{kind:'lore', id, title?, text}`,
  `{kind:'embers', id, n}`. Gates `need`: 'dash' steam vent · 'flare' fog veil · 'hook'|'cling'|'updraft' rune grate ·
  'flag:<f>' portcullis (bosses set flags `<bossKind>` and `boss:<bossKind>` on defeat).
- [systems] Engine change: TileMap.get() now extends the edge column for out-of-bounds x (was SOLID) so bodies can walk
  through door openings; rooms must keep solid edge columns where there is no door.

- [systems] (district-C/D) Parallax `sprites` layers are unlit, so district bg props bake their own light; a cheap
  per-layer `light`/`rim` tint uniform would let D's sunset rim react to time of day. Faked meanwhile with baked
  rim + emissive (`rimify()` in game/districts/D/props.js). Also: `?bench` timings read 0.00 ms under
  `--virtual-time-budget` (performance.now is virtual) — need a real-time bench path for headless perf numbers.
- [rooms] (district-C/D) C_showcase / D_showcase are composition rooms (no doors, open side edges above the floor);
  don't link them into the world graph as-is. District kits: use `smokeLayer()` (C.js) / `blackSmoke()` (D.js) for
  animated chimney smoke, `roomSize()` for layer sizing; generic `layers(room)`/`fg(room)` scale to any room size.

## CHANGELOG
- 2026-12-02 lead: created project skeleton, DESIGN.md, tools/hf.mjs, tools/shot.sh, user refs.
- 2026-12-02 research: wrote docs/research.md (metroidvania design, game-feel numbers, camera, pixel rendering, SDF/JFA deferred lighting pipeline, animation, engine; final 'Recommendations for Verdigris' section with exact constants). No code touched.
- 2026-12-02 art director: docs/ART.md (art bible: global style rules, per-district palettes sampled from
      user refs, lighting, Wren palette + silhouette rules, enemy/boss/prop/HUD specs). references/locked/
      (31 images: Wren model sheet + pose sheets + anim bases, 6 district keyframes + 2 alts, 6 enemies +
      lineup, 4 bosses, props, wayflame/ability shrines, 2 tilesets, HUD mock), references/LOCKED.md (rules
      per image), references/gen/ (all raw candidates), references/anim/ (9 sets x 61 frames @12fps with
      contact sheets, metrics.txt, NOTES.md). Known: generated keyframes draw Wren ~2x too large vs the
      24-px game scale; tilesets flatter than refs; jump clip is low (poses only). Tools: grok-imagine-image-2.0
      was the best image model (fast, faithful); qwen edit good for scale/ref4 fidelity; z-image failed.
- 2026-12-02 engine builder: R0 engine core + vertical-slice test room. Files: `engine/{gl,pixel,renderer,
      physics,anim,particles,camera,input,audio,loop,scene}.js`, `game/{main,props,testroom,placeholder-player}.js`,
      `index.html`, `docs/ENGINE.md` (API, room format, pipeline), `docs/shots/engine-*.png`.
      Renderer: 480x270 view in 482x272 buffers + sub-pixel upscale; MRT G-buffer, JFA SDF soft shadows,
      ≤64 lights (UBO), hemi ambient, halos, fog sheets, steam volumes, water reflections, god rays, bloom,
      grade + banded Bayer quantise; `?debug=albedo|normal|light|sdf|occ|emissive|fog|bg`, `?bench=N`,
      `?autoplay=1`. Test room matches ref1 composition (causeway, tower in fog, columns, boulders, chains,
      lamp, steam, foliage). ~0.7 ms/frame on M-series (headless bench). Research §8 constants adopted.
      Known: no OKLab palette LUT yet; bg layers unlit; doors/room transitions are data only;
      `game/placeholder-player.js` is a stand-in to be replaced by the real Wren module.
- 2026-12-02 lead: committed R0 (b453d91). Wrote docs/CONTRACTS.md (ownership + interfaces), game/districts/index.js, game/rooms/{index,manifest}.js. Launched 6 R1 builders.
- 2026-12-02 systems: real game layer. Files: `game/main.js` (rewritten), `game/systems/{state,font,hud,map,screens,
      entities,combat,fallback}.js`, `game/systems/test/rooms.js` (sys_a/sys_b/sys_c test rooms), `engine/renderer.js`
      (UI overlay target `uiSprite/uiRect` composited unscaled-by-camera after post; post uniforms `fade` (Bayer
      dithered fade), `flash`, `dim`), `engine/physics.js` (TileMap out-of-bounds x extends the edge column so door
      openings are walkable), `engine/scene.js` (frees previous room's tile textures on load), `engine/particles.js`
      (accepts [r,g,b] float colours — fixed B_showcase crash). Features: rooms from rooms/index.js + withDistrict,
      Wren / enemies via dynamic import with fallbacks (FallbackPlayer, DummyEnemy), doors L/R/U/D with momentum +
      0.12/0.18 s dithered fade + camera snap (upward entries get a jump boost), combat bus (enemy->player, fallback
      player->enemy once per swing), hit-stop, shake, flash, magnetised embers (banked on room exit), death -> lost
      embers + 'THE FLAME GUTTERS' + respawn at last Wayflame, Wayflame light/rest (heal, save, 140 px warm light),
      ability shrines + cinematic (freeze, bloom, banner), Ember Heart shards (4 = +1 flame), lore tablets (typewriter
      text box), ember caches, gates (dash steam vent / flare fog veil / rune grate / flag portcullis), hook rings,
      localStorage `verdigris.save`, pixel HUD (5x7 font, flame icons, ember counter, minimap, boss bar, banners,
      prompts), map screen (M), title (VERDIGRIS lettering over slow pan; Continue/New/Controls), pause (Esc: resume /
      map / controls / quit). URL: ?abilities=all|a,b ?god=1 ?hp= ?embers= ?fresh=1 ?title=1 ?map=1 ?pause=1 ?hud=1
      ?warp=T&script=action@t0-t1,... (synchronous sim for headless tests — headless Chrome barely ticks rAF, so
      screenshots without warp show ~frame 1) ?probe=1. Known: no WORLD.md rooms yet (start room = room with
      `start:true`, else A_causeway, else testroom); gate/pickup art is simple; minimap is 5x3-ish cells, map has no
      Wayflame fast travel; title uses the start room; audio has no dedicated wayflame/ability stingers.
- 2026-12-02 district-C/D: District kits C (Lantern District) + D (Rustfall Refinery). Files: `game/districts/{C,D}.js`,
      `game/districts/C/{props,util,view}.js`, `C/view.html`, `game/districts/D/{props.js,view.html}`,
      `game/rooms/{C,D}/showcase.js` (+2 manifest lines), `docs/shots/district-{C,D}-vs-ref.png`.
      C: env (teal smog glowing from below, bloom on emissive windows), tile styles `C_brick` (soot-green brick, riveted
      iron caps, lit tenement windows in deep walls) / `C_rooftile`, props `C_building C_cluster C_scaffold C_tower
      C_bridge C_stringlights C_streetlamp C_window_lit C_hook_ring C_chimney C_chimney_smoke C_pier C_railing`,
      `layers(room)` 7 city depths + smoke + fog, `fg(room)` pier silhouettes. D: env (sunset sky + sun glow, violet
      ambient, warm dir rim lights), tile style `D_iron` (riveted plates, rust streaks, sunset lip; `stone`/`stoneRow`
      -> quay stone), props `D_boiler D_stack D_pipe D_gantry D_valve_wheel D_furnace_door D_fortress_wall D_lamp_box
      D_tank D_machine D_refinery D_cloud D_sun`, `layers(room)` clouds/refinery haze/stacks/boilers/black smoke.
      Viewer: `game/districts/C/view.html?room=<id>&cx=&cy=&shot=1&generic=1` (generic = preview district layers).
      Known: C near facades still read blockier than ref3's ornate clutter; D machinery less dense than ref4 and the
      stone wall is flatter; steam smog has dithered "bubble" edges; no real-time perf numbers (see Open issues;
      ~40-50 draw calls, all sprites atlas-cached, 1 atlas page).
- 2026-12-02 district-B/F: B kit `game/districts/B.js` (+ `B/props.js`, `B/util.js`, viewer `B/view.html|js`). It has ENVS gate/deep/choir and the `B_vaultstone` tile style (carved green blocks, engraved inset lines, riveted iron bands, lit cap, fades into a black void with distance from open space, plus grating one-ways, ladders and spikes). `layers(room)` is sized to the room: far hall colonnade with lit slats, vault arches, machinery silhouettes and green fog. `fg(room)` adds dark pipes. Props: B_column, B_pedestal, B_backwall, B_gate (openable), B_walllamp (tube/sconce, real light + tight halo light), B_ladder, B_grille, B_gargoyle_machine, B_relic (machine relic / `golem:true`), B_candle, B_pipes, B_organ_pipes (`lit`), B_machinetower, B_hall, B_vault, B_machinesil. F kit `game/districts/F.js` (+ `F/props.js`). It has ENVS lower/upper/heartDark/heartLit, rooms pick a `zone`, and the `F_spire` tile style (rusty small bricks, warm sunset cap, `copper:true` verdigris cap). Layers per zone: upper = sunset cloud deck, skyline, needle spires, puffy teal cloud sea; lower = teal fog city and ribs; heart = iron ribs. Props: F_heartlamp (dark/lit), F_tower, F_farspire, F_skyline, F_cloudsea, F_skyclouds, F_bridgearches, F_spire_rib, F_brazier, F_bell, F_chain_lift. Rooms: `rooms/B/showcase.js` (B_showcase), `rooms/F/showcase.js` (F_showcase), `rooms/F/heart.js` (F_heart, lit Heartlamp). Shots: docs/shots/district-B-vs-ref.png (ours / ref2 / locked), district-F-vs-ref.png, district-F-heart-lit.png. View with `game/districts/B/view.html?room=<id>&cx=&cy=` (arrows pan, ` cycles debug views). Known: the B gargoyles still read a bit like creature heads; F far spires are simpler than the locked ref; no Wren in the shots (viewer has no player).

- 2026-12-02 level designer: docs/WORLD.md (34 rooms / 80 cells on a 22x8 cell grid; world map, connections,
      critical path Dash->Hook->Cling->Flare->Updraft, 3 loops + 5 shortcuts, 8 Wayflames, 8 shards, 10 lore;
      per-room lighting/parallax/props + exact ASCII tile layouts). Layouts generated + machine-checked (widths,
      door alignment, per-stage reachability, no softlocks). Known: engine DEFAULT_LEGEND maps 'B' solid and
      'H' ladder — world rooms need a legend where only # = ^ ~ G F collide; '*' '?' '!' are legend extensions.
