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
- [x] R0 research · [x] R0 art bible + locked refs · [x] R0 engine core · [x] WORLD.md (34 rooms)
- [x] R1 build (systems, player, enemies, 6 district kits) · [x] R1b world compiler + 34 rooms dressed
- [x] R1 critique (reviews/R1-gameplay.md, R1-animation.md, R1-perf.md) · [x] R2 fixes (player, enemies, systems camera/perf, smog perf)
- [x] R2 atmosphere rework (steam/fog banding) · [x] R2 gameplay re-review · [x] R2 style critique · [x] R3 polish (Wren, enemies, A–F style, systems)
- [x] Release: references slimmed (gen/anim → webp, gen/locked downscaled, anim mp4s dropped), squashed onto main for GitHub Pages

## Open issues
- systems: (player R4) optional `scene.backdropLum(x, y)` -> 0..1 luminance of the backdrop behind a point. Wren already calls it if it exists (wren.js update) and switches to a 4-side outline on bright fog/sky; without it she uses the art-bible selective outline everywhere.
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

- [systems] (district-C/D) RESOLVED: C/D now use the per-layer `lit`/`rim` uniforms (C mid district `lit:0.6`, D machines `lit:0.4, rim:D_RIM`). Still open: `?bench` timings read 0.00 ms under `--virtual-time-budget`; reviews/harness/cdp.mjs is the real-time path.
- [rooms] (district-C/D) C_showcase / D_showcase are composition rooms (no doors, open side edges above the floor);
  don't link them into the world graph as-is. District kits: use `smokeLayer()` (C.js) / `blackSmoke()` (D.js) for
  animated chimney smoke, `roomSize()` for layer sizing; generic `layers(room)`/`fg(room)` scale to any room size.
- systems: (district-A/E) parallax layers unlit → A/E bg art bakes its own fog rim (`rim()` in game/districts/A/gen.js). Saw the new opt-in `lit`/`rim` layer uniforms in renderer.js; A/E layers don't use them yet (waiting for them to settle).
- systems: (district-E) no caustics/animated layers in the engine. Faked: `animLayer()` in game/districts/E/props.js (a `custom` layer that swaps frames by `renderer.time`, using `r.batch`/`r.p.fwd`/`r._fog` internals, so renaming those breaks it) for the rippling surface; `E_caustics`/`E_surface` props draw alpha-dithered emissive frames in the `front` pass. Front-pass caustics can't be masked to lit surfaces: an engine "caustic light" (animated light cookie multiplied into the light buffer) would look much better.
- systems: (district-A/E) world-pass sprites have no per-pixel alpha blending, so light shafts are ordered-dither alpha. Very low alpha reads as sparse dots, so shafts fade their COLOUR toward the fog colour and keep alpha high. Fine for now.
- rooms: (district-A/E) district env has no `water`. Rooms over water set `env.water.y` (A_showcase: 224). Use `...A_LIGHTS` / `...E_LIGHTS` for room lights, plus `backdrop:{towers,steam,holes,glowX}` (A) / `{shafts,gears,glowX}` (E) to place hero backdrop pieces in screen x at `view.cx`. `A_front(room)` adds an optional low haze `front` layer.
- systems: (district-A/E) visual props with state for systems to drive: `A_wayflame` → `prop.setLit(bool)` (warm flame + light when lit); `A_lamp` → `prop.setLit(bool)`; `A_ability_shrine` → `prop.taken = true` hides the relic (`def.relic`: dash|hook|cling|flare|updraft); `A_door_gate` → `prop.open` 0..1 lifts the bars (no collider; use room.gates).

- [player -> systems/engine audio] please add sfx `flare` (rising whoosh + bright pop), `hook` (chain throw rattle),
  `hookhit` (metal clank). Wren currently falls back to pickup / slash / hit (`game/player/fx.js` sfx()).
- [player -> systems] Wren uses `isDead` (not `dead`, so the scene does not remove her). `hurtBox` is 6x14 (narrower
  than body 8x18). With `game.combatBus` truthy, Wren skips self-resolution; the bus should then call
  `wren.onAttackHit(target, box)` for pogo/recoil/hitstop. Hooks are read from `scene.hooks || scene.def.hooks || game.hooks`
  (world px, ring centre); the Special button = hook when a ring is in range (120 px, +-50 deg cone, line of sight), else flare.
  `wren.lightScale` scales her lantern light (useful for cutscenes/dark rooms).
- [world-compiler -> systems] Levers: world rooms emit `levers:[{x,y,flag}]` (B1 x19 -> `shortcut_B1`, D7 x4 ->
  `shortcut_A6`, feet y) and the shortcut gates use `need:'flag:shortcut_B1'|'flag:shortcut_A6'`. No Lever entity exists
  yet (press up -> set flag + save), so both shortcut gates stay shut; walking D7 -> A6 lands Wren in the 1-tile pocket
  between the A6 gate and the door (she can walk back). Lever markers are also in `markers` (kind 'lever') for art.
- [world-compiler -> systems] Ability shrines in boss rooms carry `after:'flag:warden'|'flag:matron'|'flag:choir'`
  (A6/D6/B5) — systems ignores it, so shrines are visible/takeable before the boss dies. `bossTrigger:{x,y}` (the WORLD
  'B' tile) is emitted but arena door-lock is not implemented; bosses start via `opts.triggerDist` (= distance from
  boss to the B tile + 16).
- [world-compiler -> enemies] B5 Choir Engine sits on the WEST wall (console x1-5); choir.js is drawn for a right wall.
  Emitted as `{kind:'choir', x:120, y:480, opts:{wall:'west'}}` — please support a mirrored/west variant.
- [world-compiler -> district-E / dressers] E2_gear_cathedral: a big black fg silhouette block covers screen x~180-260
  near the W door (district fg layer), hides the play plane.
- [world-compiler] World rooms: `game/rooms/<X>/<id>.base.js` are GENERATED (`python3 tools/world/compile.py --check`);
  never hand-edit them. Dressers own `<id>.js` (`{...base, props, lights}`) — the compiler never overwrites those.

- [enemies -> engine] renderer: a point light whose position lands EXACTLY on a pixel centre (dist == 0 in the
  light/halo shaders) produces a NaN that bloom smears into a big black rectangle (~2x radius). Repro: Drowned porthole
  light at x=354.5 in lineup.html?only=drowned before the workaround. Enemies nudge every light by (+0.137, +0.071)
  (`Enemy.light` / `safeLight` in game/enemies/base.js); other builders' lights can hit the same thing. Suggest guarding
  `dist` with max(dist, 1e-3) / clamping pow() bases in renderer.js (LIGHT + COMPOSITE + sprite-forward shaders).
- [enemies -> systems/audio] enemies call `audio.sfx(name)` with new names and fall back to existing ones when sfx()
  returns falsy. Please make `audio.sfx` return true when it handles a name, and add: enemy_hit enemy_death clang
  boss_crack boss_shatter · husk_step husk_notice husk_telegraph husk_lunge · moth_telegraph moth_dart · sentry_telegraph
  sentry_swing · wraith_phase wraith_telegraph wraith_claw · brute_step brute_raise brute_slam brute_inhale brute_vent ·
  drowned_step drowned_gurgle drowned_grab · warden_step warden_windup warden_slam warden_sweep warden_beam
  warden_charge warden_chains warden_rumble · choir_hiss choir_jet choir_inhale choir_sing choir_rumble choir_stone ·
  matron_step matron_hook matron_chain matron_ladle matron_pour matron_roar matron_birth · keeper_staff keeper_beam
  keeper_charge keeper_swing keeper_fade keeper_call keeper_summon.
- [enemies -> systems] enemies call `game.hitstop(f)` (3/6/8 frames) and `game.shake(t)` themselves inside `hit()`;
  the bus should not add extra hitstop for enemy hits. Drowned's grab box carries `grab:true` (systems may lock Wren
  for ~0.4 s); contact damage is already part of every enemy's `attackBoxes`. Keeper phase 3 calls
  `game.setDarkness(true|false)` if it exists, else dims `scene.lights` + env itself and restores both on death.
- [enemies] Choir `opts:{wall:'west'}` supported (arena logic mirrored; art is symmetric) — resolves the world-compiler
  request above.

- [systems] RESOLVED from the open issues above: B_gate/A_door_gate/A_wayflame/A_ability_shrine prop linking, lit layers
  (`lit`/`rim` on sprites layers, see ENGINE.md), Lever entity, `after:` shrines, arena door-lock, renderer NaN, sfx
  names + `audio.sfx` return value, `game.setDarkness`.
- [systems -> player] `audio.sfx` now knows flare/hook/hookhit and returns true when handled; `fx.js` can drop its
  KNOWN set and use `audio.sfx(name) || audio.sfx(fallback)` (or `audio.has(name)`).
- [systems -> enemies] the boss wakes via your `triggerDist` as before; systems seals the arena from `game.bossStart`.
  Entering A6 from the D7 shortcut side wakes the Warden too (the arena then seals with the player inside).
- [systems -> dressers] A1 lamps (`A_lamp`) are not yet linked to the A2 Wayflame; give them `def.litBy:'<room>'` if
  you want systems to drive `setLit` (not implemented yet).
- [district-B/F -> systems] Gate art binding: `B_lattice_gate` / `B_archgate` props take `gate: <index into room.gates>`, find the Gate entity by `key === \`${roomId}:${i}\``, mirror `ent.open` (own lift animation) and replace `ent.draw` with a no-op (flag/seal gates only) so the district art shows instead of the generic grate. If you rename `Gate.key`/`open` or redraw gates elsewhere, keep that contract (or set `replaceArt:false` in B1). `F_heartlamp_live` (F4) reads `scene.player.game.state.flags.keeper` to ignite.

- [systems -> player] `game.hazardRespawn({damage:false})` exists (fade, input lock, safe tile). Until Wren calls
  it, main.js wraps the Wren instance (`lastSafe` getter -> systems' safe tile; `hurt(..., {hazard:true})` -> systems
  respawn). When you switch, set `wren.usesHazardRespawn = true` and drop the teleport in the hazard block.
- [systems -> player/enemies] `Scene.load` now calls `dispose()` on every old entity (not the persistent player) and
  main.js calls `player.dispose()` before replacing her (death/continue). Please implement `dispose()` (delete your
  private texture sets + afterimage sets); until then those textures still leak (atlas + chunks are fixed).
- [systems -> all] the atlas is trimmed on district change (pages 1+ freed). Don't keep a `cached()` sprite across
  room loads unless it was created at boot; call `cached(key)` again (map lookup). Renderer queue items are pooled:
  never keep the object returned/queued by `r.sprite/r.rect`. `PixelCanvas.toData()` now returns per-canvas cached
  buffers (upload before the next call).
- [systems -> district-C/D] perf review #4 (smog/plume scissor) is yours; JFA/composite/allocation items are done. DONE by district-C/D (see CHANGELOG): smog A/B ≤0.6 ms per room.

- [player -> systems] (R2) please call `game.player.dispose()` before `makePlayer` on death/continue/room reload
  (frees Wren's 3 textures + 15 afterimage textures). Wren now sets `usesHazardRespawn = true` and calls
  `game.hazardRespawn({damage:false})` herself (spikes respawn even during i-frames, damage only when not invulnerable),
  so the main.js wrapper is skipped. Wren repaints only from update() and uploads a dirty rect in draw(); nothing is
  rasterised while paused. Front fog still dithers over characters (her outline helps, but entities should draw after
  `front` fog, or clamp front-fog alpha inside the entity mask).
- [player -> enemies] (R2) Wren now calls `e.hit(dmg, fromX, kind, part)`; `part` = the overlapped hurtbox object
  (a box with `weak` truthy wins). The finisher kind is `'finisher'` (was 'heavy'). Light hits no longer recoil Wren;
  only finishers, kills and targets with `cfg.kb === 0` do.

- [enemies -> systems] (R2) Every enemy/boss now has `dispose()` (frees albedo/nrm/emi textures + upload buffers);
  please call it when a room unloads or an entity is removed. FogWraith minions spawned by the Keeper are scene entities too.
- [enemies -> player/lead] (R2) Warden HP raised 50 -> 60 because the R2 player DPS is high; feel bots: hug/mash bot
  takes 13 hits and kills at ~51 s, spacing bot ~54 s. Re-tune once player damage settles. `hit()` accepts a part as an object,
  an index or a name (`'head'`); only the Warden head carries the weak-point multiplier (x1.5, or x3 while kneeling).
- [enemies] (R2) Open gaps: the Brute's bellows torso still reads as a blob; the Matron/Choir/Keeper got the shared boss
  rules (14-hit stagger, deferred phase change, HP clamp at thresholds) but no dedicated hug-bot measurement; room-scale
  check done in harness with real Wren (Keeper ~50 px, Husk ~35, Brute ~44 vs Wren ~26) - room spawn shots (A2, F4) show no
  enemy in frame at spawn.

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
- 2026-12-02 district-A/E: District kits A "The Causeway" + E "The Drowned Works". Files: game/districts/{A,E}.js,
      game/districts/A/{palette,gen,tiles,props,view.html,view.js}.js, game/districts/E/props.js, game/rooms/{A,E}/showcase.js,
      manifest lines, docs/shots/district-{A,E}-vs-ref.png, district-{A,E}-showcase.png, district-A-pan.png.
      A: env (warm key + cold fog fill, teal sky hole, mint god rays, grade), tile style `A_masonry` (coursed blocks, worn warm
      cap edge, moss tufts, verdigris streaks, dripping soffits; ONEWAY slab-on-corbels, spikes, ladder), 7-layer parallax
      generator sized to the room (far spires, distant towers, colossal tiered towers, fog with glow, mid column stacks, mint
      steam; hero placement via `backdrop` hints) + foliage `fg`. Props: A_column (reeded shaft, layered cornices/dentils/
      frieze, panelled drums, back pier, plinth, optional balcony/capY), A_facade, A_tower, A_spire, A_midstack, A_boulders
      (mound/left/right/outcrop/cliffL), A_rubble, A_chain (verlet, 8 pre-rotated link sprites so links turn with the chain),
      A_lamp (ornate, setLit), A_arch, A_bridge_rail, A_statue, A_wayflame (cold/lit + animated flame + embers), A_ability_shrine
      (5 relics), A_door_gate (portcullis, open 0..1), A_foliage, A_pipe. E: env (light from above only, god rays from the
      surface), `E_masonry` (algae, barnacles, cobbled top), layers (far/mid sunken ruins + broken towers, animated surface
      band, dithered slanted shafts, murk fog, sunken gears) + kelp/rubble fg. Props: E_column (ashlar, weed strands), E_gear,
      E_kelp (8-frame sway), E_kelpfg, E_pipe, E_bubbles, E_bio_lamp, E_chain, E_lamp, E_ruin, E_tower, E_rubble, E_caustics,
      E_shaft, E_surface. Viewer: game/districts/A/view.html?room=<id>&cx=&cy=&t=&debug= (arrows pan). All sprites are cached
      in the atlas (1 page for A_showcase, 40 draws); only chains/particles/anim-frame picks run per frame.
      Known gaps: columns are still more regular than ref1's ornate tiered stacks; the tower's bell skirt reads a bit like a
      dome; lamps are hard to see; E capitals are plain and E midground has less weed detail than the keyframe; A_statue is
      crude. NOTE: early on I rewrote game/rooms/manifest.js while it looked empty, which may be one of the lost-entries
      incidents district-B/F reported. Sorry; after that I only appended at the end.
- 2026-12-02 player: Wren. Files: `game/player/{wren,rig,clips,fx}.js`, `test.html|js`, `posesheet.html|js`, `shots/`.
      rig.js: procedural 2-bone/FK rig painted per frame into a PixelCanvas (deep pointed hood + 2 emissive eyes,
      7-pt verlet teal scarf, 5 verlet hem strands as tapered ribbons, pendulum brass lantern + hanging hook blade,
      smear crescents, rim highlight on light-side edges + selective away-side outline). clips.js: 23 clips encoded
      from references/anim (idle, run 8f w/ bob, turn, jump/apex/fall/land, atk1-3 frame data 3/4/10,3/4/10,5/5/16,
      atkUp, atkDown/pogo, dash/dashEnd, wall, wallJump, hurt, death, hookThrow, swing, flare, kneel, abilityGet).
      wren.js: CONTRACTS API, research s8 controller (coyote, buffer, apex hang, jump cut, fast fall, corner correction,
      drop-through), dash with ember afterimages + floor flame, cling wall slide/jump, hook throw -> pendulum swing
      with pump/reel, flare (game.flareAt + stun/damage radius), updraft double jump, combo/up/down attacks with own
      hit resolution, pogo 260, recoil 80, hitstop 3/6/8, hurt knockback (160,-140) + 1 s blink i-frames, spike
      respawn to last safe ground, death clip, lantern = real flickering shadow-casting light. Harness:
      `game/player/test.html?abilities=all&demo=<run|jump|combo|dash|updraft|wall|hook|flare|pogo|hurt|death|kneel|ability|up>&at=s&shot=1`,
      `?lineup=1`; `posesheet.html?clips=&scale=&noref=1&bg=dark`. Shots: game/player/shots/posesheet-{move,action,misc}.png,
      ingame-{lineup,dash,hook,flare}.png. Known gaps: raised arm still subtle against the hood (hook/flare poses
      read via lantern + blade, not the sleeve); death pose crude; no RotSprite/orphan-pixel cleanup; afterimages
      only during dash; warm scene light tints the dark cloak tan; no landing-edge (ledge) forgiveness.
- 2026-12-02 world compiler: `tools/world/compile.py` (python, deterministic; imports rooms.py/check.py/meta.py) emits
      34 `game/rooms/<X>/<id>.base.js` (id, name, district, map, size, tiles with only `# = ^ ~ .`, legend, doors
      {side,at,to,toDoor} from check.py's door runs, spawns, start (A1), entities w/ pixel coords (sentry mount
      ceiling/wall), bosses (warden/choir/matron/keeper + triggerDist), pickups (ability/heart/lore with 10 written lore
      texts), wayflame, gates (G -> flag gates, F -> flare veils, merged into rects), hooks, levers, bossTrigger,
      markers (lamp/walllamp+wall side/lever), meta (ambient top/bottom/strength incl. per-room overrides, fog, rim, key
      lights, parallax, props prose)) + 34 thin `<id>.js` stubs (only if missing) + rewrote the 6 district manifests
      (world rooms + showcase/heart kept). Verified: compile `--check` (door symmetry, open edges, spawn on ground),
      node round-trip vs rooms.py (tiles/entities/hooks/pickups 0 mismatches), check.py clean, all 34 rooms load in
      headless Chrome with no ERR, 8 screenshots (A1 A3 B1 B5 C2 D2 E2 F4), door tests via warp: A1->B1, A1->A2,
      A4->A5, C2->C3, D7->A6, B1 hatch drop -> B2, B2 jump up -> B1 (lands standing on the hatch). Known: see Open issues
      (levers, shrine `after`, arena lock, west-wall Choir, E2 fg block).
- 2026-12-02 enemies: all 6 enemies + 4 bosses as procedural pixel rigs in game/enemies/ (base.js Painter: banded
      lambert ramps, texture, rim, emissive; Enemy base: hp, hurt/attack boxes, hit() with 2-frame white flash,
      knockback, sparks, hitstop/shake, pixel-debris death, embers; ledge/wall-aware walk AI). Husk (crouch + eye flare
      0.42 s, lunge, cyan eye light), Lampmoth (3-frame flap, orbits lantern, 0.38 s aim, dart), Chain Sentry (auto
      ceiling/wall/hang mount, verlet chain, 0.45 s flash, 200 deg swing), Fog Wraith (light-gated visibility/
      tangibility, phase/fade, claw, flare stuns), Bellows Brute (slam + steam shockwave, vent, grill lights), Drowned
      (weed verlets, reach 0.5 s + grab, porthole light). boss.js base (intro/bossStart, weighted moves, 66/33 % phase
      transitions, stagger, death -> bossDefeated, hazards/shockwaves). Warden 40 HP (slam w/ weak window, sweep, beam),
      Choir 55 HP (3 core weak points, columns/rings/stones; west-wall variant), Matron 60 HP (hook grab, ladle pour +
      slag, husk summons, door weak point), Keeper 90 HP (beams, teleport, sweep, wraith summons, phase-3 darkness).
      Registry game/enemies/index.js (ENEMIES, BOSSES, spawnEnemy). Harness: test.html (?enemy= / ?boss= arena, &force,
      &phase, &px, &wall, &autohit=1, &hb=1, &dump=1), lineup.html (3x lineup, ?bosses=1&page=0|1). Verified with
      autohit: all bosses take damage, Warden dies in <45 s, enemies die into debris. Shots: game/enemies/shots/
      (lineup, bosses-0/1, boss-{warden,choir,choir-west,matron,keeper,keeper-p3}, enemy-drowned).
      Known gaps: Brute arms read as blobs and it is ~70 px incl. chimney (ref is chunkier); Wraith arms faint; Lampmoth
      still a bit firefly-like; Keeper fog tail blocky; Choir cores only reachable from the plinth/console platforms;
      sfx names unmapped (fallbacks play); no per-enemy balance pass in real rooms yet.
- 2026-12-02 systems (R1 follow-up, WORLD.md support): game/systems/world.js (marker scan, legend sanitising, global
  door graph, boss/gate tables); main.js: graph-based transitions with global tile continuity + momentum (side,
  hatch up with one-way lip landing, hatch down onto the catch perch), open-sky top clamp, pits; boss arena seal/reopen
  (locks on every door run, boss wake or 'B' trigger), shrines with `after:` rise on victory, Lever entity
  (`room.levers`), prop linking (gate -> B_gate/A_door_gate setOpen/open, Wayflame -> A_wayflame setLit, shrine ->
  A_ability_shrine taken), fast travel from the map at a lit Wayflame once C3 is lit, `game.setDarkness`, `?lit=`
  `?flags=` params. Engine: room legend overrides the default, lit/rim parallax layers, light-shader NaN guards,
  audio.sfx returns true + ~75 new sfx (player/enemy/boss names). Smoke test (real-time CDP, all 34 WORLD rooms):
  all 72 door runs traverse in both directions (up-shafts without a lip correctly fall back without Cling; D6 floor
  stays shut until the Matron dies); every room loads + renders with no errors; A6 seals on the Warden and reopens
  on defeat; D7 lever opens the A6 shortcut gate; A2 -> C3 fast travel. Perf (real time): B_showcase 0.91 ms/frame,
  C_showcase 1.23, A1 1.18, D6 1.34. Shots: scratchpad sys/a6_lock.png, d7_lever.png, fasttravel.png.
- 2026-12-02 systems: front-fog guard. Characters (entities with a body) are tagged in the G-buffer; after the front
  fog pass they keep 75% of their pre-fog colour and get a 1 px dark outline on bright backdrops (`env.frontGuard`).
  Sub-pixel upscale audited: nearest/texelFetch only, the whole buffer shifts, no blur source. Perf after: B_showcase
  1.01 ms/frame, C_showcase 1.04. Shot: scratchpad sys/fog_in.png.
- 2026-12-02 district-B/F (room dresser): kit polish + dressed B1-B6, F1-F4. Files: `game/districts/B.js` (bg variants
      hall/stair/ossuary/choir/cell, all mid layers `lit`; one-way = plank on grating with a lit lip + iron end brackets),
      `B/machines.js` (NEW: `B_lamp_engine` = wall machine with truss, boiler tank + gauge, spoked flywheel, piston + con-rod,
      caged cyan lamp with real light; `B_gargoyle_machine` now aliases that art; `B_censer B_shelf B_skulls B_hymnboard
      B_bellows B_plinth B_seal B_chain B_candles B_hanglamp B_arcade`; gate-bound `B_lattice_gate` / `B_archgate`),
      `B/dress.js` (NEW helpers: `lampsAt(markers)`, segmented `backwall()`, `colonnade()`, emitters), `F.js` (ENVS.interior +
      zone 'interior' layers), `F/props.js` (F_farspire rewritten: setback tiers, balconies, corner pinnacles, flying buttresses,
      scaffold poles, crocketed crown needle; F_tower `fog`), `F/extra.js` (NEW: `F_lamppost F_chain F_lantern F_slit F_innerwall
      F_arcadewall F_lectern F_brokencage F_railing F_buttress F_heartlamp_live`), `game/rooms/B/B1..B6.js`, `game/rooms/F/F1..F4.js`,
      `docs/shots/rooms-BF.png` (contact sheet, 20 in-game frames incl. F4 ignited via `&flags=keeper`). Verified all 10 rooms
      load in-game with no ERR title (warp=1, several camera positions each); B1 lattice gate shut/open via `&flags=shortcut_B1`.
      Known gaps: B rooms are still darker / less mid-tone than ref2 (meta asks for very low ambient; I compromised at 0.46-0.62);
      B backwalls repeat one block/pilaster vocabulary, ref2's ornate engraved column clutter is only partly there; B3 skull walls
      read as texture more than bones at 1x; F1 inner wall is a flat copper field (no spiral stair / lift machinery); F4 heart
      rib layers are heavy, and the big Heartlamp sits behind the Keeper (dark on dark); arena door-lock / Choir west variant are
      enemies/systems items. Heartlamp layer copies in F2/F3 are unlit (emissive slit only).
- 2026-12-02 systems: R1-gameplay camera/flow fixes. #7 velocity lookahead with lag compensation (running player at
  screen x 200 = 40 px lead, measured with reviews/harness/feel.html test=camera); #8 no lookahead until 0.25 s of
  sustained |vx|>60, idle 0 (4-frame tap: camera moves 0 px); #9 long falls frame the landing (player ~36-40% of view
  height mid-fall, was 70%); #10 `game.hazardRespawn({damage})` = fade + 0.25 s input lock + `input.releaseAll()` +
  safe tile >= 1 tile from any lip (test=death HAZARD: hp 5->4, respawn x472 vs lip 496, was 5->3 at the lip);
  #12 boss camera zone (lerp 0.35 toward the boss, both >= 48 px inside the view, 0.6 s blend); #16 no door
  cooldown and side doors keep simulating during the fade (test=door immediate return: no pinned frames).
- 2026-12-02 room dresser (A/E): A kit art reworked per the district-A-vs-ref critique. Columns are now reeded,
  with tiered moldings and a warm lit side. The tower is a darker, stepped, ornate teal tower with a keel in fog. A haze
  fog layer was added at parallax 0.26. Boulders are chunkier, with backing only near rock centres. Stone/rock ramps
  are cooler and darker, and the cold teal dir light + hemi are retuned. Side-by-side: docs/shots/district-A-vs-ref.png
  (ref1 | showcase / A1 | locked). Every room A1-A6, E1-E5 is dressed (props, lights, backdrop hints, fg, emitters).
  Contact sheet: docs/shots/rooms-AE.png. Backdrop hints in world-x: `towersW/steamW/holesW/glowW` (A),
  `shaftsW/gearsW/glowW` (E). `backdrop.noSteam` is set for interiors (A3-A6). Shared helpers live in
  game/districts/A/dress.js (lamps, wayflame, motes); they moved out of rooms/A because compile.py adds every non-base
  .js to the manifest. A_lamp `litBy` follows game.state.lit (A2 wayflame lights the A lamps); `?lamps=1` forces
  them on. New props: A_banner, A_rosewindow, E_vine, E_gauge. E2 W-door fg block fixed (fg kelp/foliage lowered).
  R1-gameplay #6: A layouts were edited in tools/world/rooms.py (A rooms only). A2 has a 4-tile broken floor over
  water. A3 E exit moved up to a ledge at row 22 (3-tile jump from the scaffold plank). A4 W door is high with a
  return ledge, and the E exit is high via a 3-step climb (40-43/10, 46-49/7, 54-58/7). A5 W door is high with
  ledges down. check.py passes. WORLD.md tile maps were NOT regenerated for these A changes (tools/world/gen_md.py).
  Gaps: A1 steam plumes are still lumpy, and A2 has one steam blob. The A4 column look repeats. Black solid
  hanging tiles in E read flat. In E4, warp at x~600 fades to black (the player takes damage at spawn; enemy
  placement, not dressing).
- 2026-12-02 player (R2): fixes from reviews/R1-animation.md, R1-gameplay.md (player items), R1-perf.md #2/#6.
      Files: game/player/{rig,clips,wren,fx,test}.js. Look:
      - Cloak no longer goes brown in lit rooms. Self-light bake: cloth albedo is capped to about 0.32 and
        cool-shifted, and the rest becomes a constant emissive floor. Scarf emissive floor 0.13. The lantern halo
        dropped 0.4 -> 0.08 (its additive in-scatter was the brown wash). Sampled A1 cloak is #151515-#302520,
        was #352515.
      - Full 1 px #060609 orthogonal outline (smears, glow and chain excluded), plus a back-edge cloak rim on
        alternate rows.
      - Scarf tail is 9 points (13 px), painted over the cloak, 2 px wide for 5 points then 1 px, with a frayed
        dark tip and a travelling ripple. Segments are clamped to >= 35 deg off vertical-up and >= 30 deg off
        vertical-down.
      - Combo: low wide stance (hip -3, feet 10 px apart, 10-14 deg lean). Smears taper 1 -> 3 -> 1 px, are
        thick along the ellipse normal, and go white frame -> #a8e8f0 frame -> clear. Chain is two-tone 2 px
        links with sag. Blade is a ~3x4 crescent.
      - atk3: the blade is clamped above the floor, plus a 30 px ground smear over 3 stages and a ~19 px crouch.
      - Jump has a 2-tick squat and a stretch frame. The hook hangs on its pendulum. The hem bell is wider (the
        body reaches 2/3 down the strands, the last segment forms the teeth), with less vertical drag.
      - Wall: IK glove (2x2) on the wall at head height, boot braced at 1/3 height, knee up, 1 px jitter every
        4 ticks, specks at hand and boot. Wall jump: kick with arms out, then a tuck ball.
      - Dash pitched 34 deg with a straight back leg. dashEnd braces with sparks. Turn is a skid with a back-lean
        and dust.
      - Poses that now break the silhouette: hookThrow (wind-up, then arm at the ring), flare (lantern hoisted
        above the hood on a straight arm, plus a radius-10 ring flash), hurt (white frame, then arms flung back),
        kneel (one knee down), abilityGet (both arms up, relic above), death (buckle -> knees -> slump, lantern
        rolls back and dims).
      - Pixel cleanup: 8-neighbour orphan removal, 3x4 brass lantern with a lit 1x2 core.
      - Ember afterimages are now dithered (50/33/16 %) instead of alpha (the G-buffer has no translucency).
      - i-frame blink is a full-opacity pale flash, not a dither square.
      Gameplay (measured with reviews/harness/feel.html):
      - Chain input is accepted only after the active frames +4 and fires at the end of recovery, with 12 f after
        the finisher. Mash = atk1 0 / atk2 17 / atk3 34 / atk1 73, about 2.5 hits/s.
      - 4 px lunge on hits 2/3.
      - Hurt knockback 29 px (was 5).
      - Coyote is 6 airborne frames, buffer 8 f. A buffered tap gives a full jump (was a 13 px hop).
      - Jump out of a dash. Ground swings keep 70 % run speed (84 px/s).
      - Landing-edge nudge (<= 3 px, real falls only).
      - Hook range 136 px from the chest (ground reach 129 px now hooks).
      - lastSafe needs solid ground one tile beyond both feet.
      Perf:
      - Repaint only from update() when a signature changes (pose frame, facing, strand pixels, pendulums,
        12 fps flicker).
      - Dirty-rect upload through preallocated buffers. No per-pixel allocations in the painter.
      - `Wren.dispose()` frees her textures and the afterimage textures.
      Shots in game/player/shots/r2/:
      - before-/after- A1, A1fog, C1, B1, posesheet
      - after-lineup, after-dash, after-wall, after-walljump, after-hook, after-flare, after-posesheet-dark
      The posesheet-*.png and ingame-lineup.png shots were refreshed.
      Known gaps:
      - Run legs still read short under the cloak.
      - The scarf can still look straight in single frames; the ripple only shows in motion.
      - The hand on the wall is small at 1x.
      - The combo vs Husk still whiffs atk3 when the Husk lunges through her (enemy-side spacing).
      - Front fog dither over characters is systems' draw order.
- 2026-12-02 systems: R1-perf fixes. #1 `trimAtlas()` on district change (34-room sequence: live textures 54-108,
  never growing; atlas <= 3 pages / 161 MB, was 1368 textures / 6 pages / 332 MB); #2 Scene.load disposes old
  entities/props, main disposes the old player (needs player/enemy `dispose()`); #3 JFA from step 64 and skipped with
  no shadow lights, composite fbm only inside halos, CPU NaN-light rejection; #5 allocation-free outline/polygon/
  toData; #7 pooled renderer items, cached colours, scene light/option reuse, in-place compaction, particle recycling;
  #8 context loss/restore (robust probe: restored, 107k non-black px); #9 save validation (hp string -> 5, maxHp 1e6
  -> 12, bad fields dropped); #10 one static frame while paused, allocation-free Input.update; #11 integer-fit
  backbuffer (2560x1440@1 -> 2400x1350) + `?fill=1` sharp-bilinear; favicon. Not done: per-layer parallax baking
  (memory cost ~6-8 MB per wide layer x up to 12 layers would eat the atlas savings; needs a design call). GPU timer
  numbers on this shared machine are too noisy to confirm the 4 ms p95 target (same room varies 1.6-5.4 ms between
  runs); re-measure on an idle machine. Note: re-running the harness overwrote reviews/harness/out-{seq,rooms,robust}.json.
- 2026-12-02 enemies (R2): pixel-art rework of all 10 enemies/bosses vs references/locked: hard 3-5 shade ramps,
  2x2 clusters, faceted normals, selective outlines, sep lines, no gradients; emissive only on lamps/eyes/cores; hit
  flash = 2-shade palette swap; 1-2 px material-colour shard debris. Husk bell helmet + porthole + 3-claw arms;
  Lampmoth furry broad-winged moth (wings never vanish, 5x3 striped abdomen glow); Sentry eye dark at rest; Wraith long
  arms, dithered translucency, 3-tongue tail; Brute split head/torso/fists/legs, grille-pulse telegraph, fog-crescent
  shockwaves; Drowned diving suit (portholes, hose, weighted boots); Warden stepped shading, contained flashes,
  crescents; Matron thick dripping slag stream + splash; Keeper rescaled to ~50 px (2x Wren) with staff-lantern above
  the head and tapering dithered fog tongues; Choir stone masks with slit eyes/mouth and ribbed bellows pleats.
  Gameplay (R1-gameplay #1-4, #11, #14, #15): Warden floor sweep, anti-hug stomp, full-width contact box, head-only weak point,
  head lowered in kneel window, 14-hits/5 s stagger, 60 px/s light knockback, heavy==finisher, phase-1 lantern beam
  at range, phase change deferred to idle/recover + HP clamp at thresholds (all bosses). Perf (R1-perf #2, #5, #6): dispose(),
  repaint only on anim-frame change (alwaysRaster dropped; dirty capped at 24 fps), dirty-rect uploads, no per-pixel
  allocations. Harness uses the real Wren. Shots: before game/enemies/shots/r1/, after game/enemies/shots/
  (lineup.png, bosses-0.png, bosses-1.png, room-A2.png, room-F4_keeper_arena.png).
- 2026-12-02 district-C/D (R2 dressing + perf): all of C1-C6 and D1-D7 are dressed. Room files: `game/rooms/{C,D}/*.js` (never the .base.js files).
  New dress modules: `game/districts/C/dress.js` (C_walllamp, C_streetlamp markers, C_laundry, C_fire_escape, C_stall, C_hang_lantern,
  C_sign, C_bell, C_timber, C_rope_remnant, C_attic, C_backwall with 'open' windows, C_arcade, C_gutter, C_chimney_breast, ...) and
  `game/districts/D/dress.js` (D_lamppost, D_walllamp, D_chain, D_ladle, D_slag (emissive + lights), D_crane, D_sluice_wheel, D_bucket,
  D_shaft (sunset bars; slope<0 slants left), D_furnace_wall (heat/runnels/mouthW/mouthH), D_pipe_rack, D_backwall (iron/stone, slits,
  transparent arched windows)). The helpers `cMarkers(base)` and `dMarkers(base)` turn WORLD markers into lamps and add C_hook_ring art
  at hooks. `layersC/fgC` and `layersD/fgD` take options (bridge/mid/near/near2/plumes/sy/seed and stacks/machines/sy/seed).
  Kits: the C facade tile style is ornate (balconies, pipes, signs, lit window clusters; `facade:false` turns it off). C_building
  has an ornate pass (pinnacles, rose window, pipe runs, neon, cables). D_iron stone has a varied ashlar with cornices, rust and pipes.
  D props use `denseGreeble` (pipe bundles, valves, catwalks, ladders, rivets, red lamps). Smog: `game/districts/C/smog.js`
  `smogBank()`/`plume()` are soft alpha custom layers that glow from below. They replace the fog/steam layers in C and D.
  Perf (R1-perf #4): each bank or plume is scissored to its bbox and returns early when offscreen. Noise is cheaper (no worley,
  2-3 octaves), and the deep part of a bank skips noise entirely. Measured A/B (whole-frame GPU timer, smog on vs off, 2560x1440):
  C5 0.58-0.6 ms, C1 0.38, C2/C3/C4/D2/D4 ≤0.2, D1 0.2, D6 ~0. Before, the reviews showed D6 smog at 4.38 ms. The A/B script is
  scratch, not committed; the per-pass `custom>hdrA` number in `cdp.mjs rooms` is too noisy under load to judge.
  Contact sheet: docs/shots/rooms-CD.png. Known gaps: D7 mid section is sparse; D6 boss-arena slag pours were dropped
  (they read as hazards); C/D far skylines repeat on very wide rooms. Systems' `enemies/index.js` had a syntax error
  mid-session (not ours; boss and enemies missing in some shots).
- 2026-12-02 lead: commits b453d91..3ebf564 checkpoint R0-R2. rooms/index.js: per-district manifests, memoised withDistrict, district import errors logged.
- 2026-12-02 atmosphere specialist: fog/steam/smoke rework to match ref1/ref3/ref4. engine/renderer.js: new ATMOS_GLSL
  (union-of-circles lobes, domain-warped billow, sphere-puff clouds with backlit rim crescents, fwidth-limited clustered
  band dither), FOG_FS (modes band/ground/top/bank, flat alpha bands + colour ramp to a bright core, wavy crest),
  STEAM_FS (5 flat tone bands, translucent outer bands, core toward src, `mode:'smoke'`), new PLUME_FS + `kind:'plume'`
  / `kind:'bank'`; layer-anchored patterns + pixel-quantised drift (no shimmer); post/sky/halo quantise with ~1 px
  dither seams, bloom + god rays posterised by intensity, god-ray jitter removed; optional GPU timing (`atmosTiming`).
  engine/gl.js: `qbandp/qbandp3/qbandv`. game/districts/C/smog.js: 2-line delegation (smogBank/plume return engine
  kinds; `legacy:true` keeps the old shaders) — C/D room files untouched. Old `steps: 48` fog now renders 5 bands.
  Perf: atmosphere <= 0.65 ms/frame in all measured rooms (docs/ENGINE.md). Shots: docs/shots/atmos-before-after.png.
  Known: E-district light-shaft sprites and some D cloud sprites still use baked alpha dither (district art, not engine);
  per-pass GPU timer queries are inflated under ANGLE Metal.

- 2026-12-02 district-C/D (R3, reviews/R2-gameplay.md #10): moved the D3 Brute off the drop-hole landing. In `tools/world/rooms.py`
  (D3 line only) its marker went from tile (25,46) to (18,46): 7 tiles west of the hole edge (x23-28) and 13 from the cling
  shrine (5,46). Recompiled with `compile.py --check`: verify OK, and only D3_foundry_shaft.base.js changed. D6 has a new
  `D_pour` prop (D/dress.js): distant slag pours, a crucible lip with a thin dim stream falling to a splash glow. They are
  fogged and placed between the furnace mouths, behind the arena (z -44). D7's middle section now has a sluice manifold
  (big wheel, vertical pipe runs, tank, chains, red lamp box, valve). All of it is vertical so nothing reads as a ledge.
- 2026-12-02 systems (R3, R2-gameplay N1/N8/N11): boss camera never loses the player (player-first clamp when both
  can't fit + final clamp keeping her >= 48 px inside the view; boss framing fades out between 300 and 400 px
  separation). feel.html test=bosscam: Wren stays on screen down to the A6 wall (x 20 at the room edge, was -63).
  `?god=1` blocks all hazard damage (test=death god=1: hp 5 -> 5). Hazard respawns without hp loss (spikes in
  i-frames, god) play the hurt flash + sfx. Player/enemy `dispose()` are called (Scene.load for room entities,
  main.js before replacing the player).
- 2026-12-02 player (R3): reviews/R2-gameplay.md N5/N6 plus R2 animation gaps. Files: game/player/{wren,rig,clips}.js.
      - N5 min jump:
        - A fresh press (this frame) is a variable jump, cuttable after 2 f even when pressed and released inside
          one frame.
        - A buffered press still held is cuttable after 4 f. A buffered press already released before take-off
          is a full jump.
        - K.cut 0.45 -> 0.38.
        - feel `jump`: hold 1-2 f = 14 px (was 23; a one-frame tap was 50), 4 f = 21, 10 f = 38, full = 51.
          `buffer` 8 f and `coyote` 6 f unchanged.
      - N6 ledge nudge:
        - Now tested BEFORE moveBody: if this step's fall crosses a ledge top missed by <= 3 px, she shifts up to
          4 px so a boot lands on the lip. Never against vx, falls > 10 f only.
        - Plus a wall-hug pop-up: bottom <= 3 px under the top of the wall she touches.
        - feel `nudge`: 36/36 (was 4/36).
      - Run: shorter hem (new `hemLen` pose param 0.62, hemBack 28, hip 8.6), so the stride and boots read under
        the cloak.
      - Scarf ripple is stronger and longer-wavelength, so single frames show an S-wave instead of a rod.
      Shots: game/player/shots/r3/posesheet-run.png, ingame-lineup.png.
- 2026-12-02 room dresser (A/E), R3 from reviews/R2-gameplay.md. #4 A4 spike: the counterweight + Chain Sentry moved
  from col 50 (over the forced climb) to col 27. It is 10 tiles off the climb and now guards the optional L1->M dash
  gap. The A4 climb is now three 2-tile plank steps (37-40/11, 42-45/9, 48-50/7) plus a 3-tile level gap to the E
  ledge. The third step stays 4 tiles from M, so C1 keeps its Ember Dash gate (gen_md: C1 = S1, A1-A6 = S0, 7/34 at
  S0). The A3 scaffold stair is now 2-tile rises (rows 28..12, alternating cols 33-37 / 28-32). The E ledge is 2 up +
  3 across from the row-24 plank. The A3 lampmoth moved to (39,17) off the planks. A3/A4 are redressed (scaffold
  posts, counterweight chains). #12 docs/WORLD.md regenerated with tools/world/gen_md.py: the file is fully generated
  (same 1800 lines, only data changed), so nothing hand-written was clobbered. The reviews/harness/feel.js ROUTES for
  A3/A4 were updated to the new layout (critic-owned file, route data only). The A4 final waypoint is now `exit:'R'`
  because level `jd` waypoints never jump. apath: god bot reaches A6 in 40 s at 5/5. The 5-HP bot reaches A6 at 2/5,
  0 deaths, with no sentry hits (3 husk hits in A1/A3/A4). compile verify OK, check.py exit 0.
- 2026-12-02 enemies (R3, R2-gameplay #2/#3/#7/#9): Keeper anti-hug `pulse` (after 0.6 s within 56 px: 0.5 s
  telegraph with robe gather + eye/lantern flicker -> fog burst box around the body + 2 floor rings), sweep now also
  covers the floor under the body, teleport destination picked late (player's current x) and re-faces/aims on re-form.
  Choir HP 55 -> 72 + anti-hug `vent` (after 0.5 s within 78 px of centre: 0.8 s plinth-grille telegraph -> 0.5 s steam
  blast over the machine front, floor to core shelf). Warden kneel drop 10 -> 17 px (weak head box 95-135; up-slash
  overlap 7 -> 14 px). Matron grab: adx < 100, target x + facing locked at telegraph start (clamped to +-100 px); contact
  limited to the boiler (leg gap walkable) and off in recover/stagger/door-open; slag pool 3.2 -> 2.0 s (last 0.6 s
  crusted/safe), dimmer light. Feel bots (feel.html?test=boss&arena=..., hits taken mash / space): Keeper 15-18 / 24-25
  (space bot never jumps beams; 180 s cap, 10 HP left); Choir 8-10 / 23-33 (space bot lingers in the vent zone after
  recover); Matron 14-17 / 21 (space now kills, 164 s; was 0 damage dealt); Warden A5 test 13 / 2. Known: the generic
  boss bot in A6 pins the spacing bot in the corner under the Warden's full-width contact box (99 hits) - bot artefact,
  the dedicated test=warden space run is fair. Brute torso blob not addressed this round.
- 2026-12-02 enemies (R3, R2-animation #3/#9-#12): contextual 1 px rim on every enemy/boss (top + back silhouette
  edge, room ambient-sky colour lifted ~30%, faint emissive so it reads in dark rooms; `this.rim = false` opts out,
  `rimK` scales). Wraith: rounded fog head with 3 upward flame-wisps, slanted 2x1 mint slit eyes, longer arms (hands to
  the hem). Keeper: blunt rounded cowl, pale 5 px beard wedge, robe lifted one value (#3a3450 -> #4a4462 ramp).
  Brute: 2 riveted torso bands (#3a4450 / #141a20, rivets, rust only at band ends) + 4 accordion back pleats (2 px
  light / 1 px crease) that open 1 px with inhale/vent. Lampmoth abdomen 6x3 protruding behind the wings. Drowned:
  single 4x4 front porthole + cross bar, side port a dull brass ring (no glow). Husk: front arm lighter rust ramp
  (#8a4a2a), 2 px forearm, bright claw tips, sep gap kept. Choir rings: solid 2 px arc + 1 px #a8f0e8 leading edge +
  dithered trailing band; faces' mouths glow up during the 0.6 s ring telegraph. Warden weak window: lamp turns warm
  white then pulsing red (never cyan) so it separates from A6's cyan window. Shots: game/enemies/shots/lineup-r3.png,
  bosses-0-r3.png, bosses-1-r3.png.
- 2026-12-02 player (R4): reviews/R2-animation.md player items #2 #4-#8 + R2-style #14. Files: game/player/{rig,clips,fx,wren}.js.
  #2 scarf: angle clamps removed; the sim now has a final inextensible pass, a 25 deg inter-segment bend limit (rest of
      the tail carried along), rise/fall airflow (back+up while rising, streams back while falling) and endpoint
      limits that rotate the whole curve: tip never below hip+2, never within ~48 deg of vertical or forward. No pole
      through the floor (jump/land/hurt), no antenna (fall/wall), no forward flip in atk3.
  #4 dash afterimages: solid ember ghosts (#ff7030/#ffb050/#fff0c0) that erode 0->1->2 px with age plus flame tongues
      off the feet; no checker. atk3 ground smear solid and tapered (2 px -> 1 px, white -> cyan -> gone).
  #5 hood tilts with the torso (run ~13 deg, dash ~30 deg); front hem 0.55 in run so 4-5 px of leg shows.
  #6 hookThrow arm outside the cloak (reach arms, 45 deg) with the chain to the ring; kneel one knee down (<=17 px);
      abilityGet both arms raised in a V with the relic above.
  #7 wall: 2x3 glove+sleeve reaching the wall; wallJump tuck ball <=14x14 flipped away; FX.dust on the kick.
  #8 outline only on the side away from light (+top), continuous rim (stipple removed), open-crescent hook blade.
  Style #14: lit rim #4a4c58 -> #6a6e7c (hi #848898). Rim pixels bypass the self-light bake so they read ~#6a6a70 on
      screen even in B1. Lantern adds a shadowless warm #ff9030 floor pool at the feet (radius 30, fades in the air).
  Shots: game/player/shots/r4/{posesheet,lineup,demo-dash,demo-wall,demo-hook,ingame-A1,ingame-B1,ingame-E1}.png.
- 2026-12-02 room dresser (A/E), R3 art round from reviews/R2-style.md. #3: the shared masonry painter
  (game/districts/A/tiles.js, also used by E) adds an ambient emissive fill on solids. The fill is albedo x the
  district wall tint (A `fill [0.6,0.58,0.48]`, E `[0.55,0.72,0.7]` + `fillDeep`), so ceilings, slabs, E5's centre block and
  under-floor masses read as dressed stone instead of black. Dark (L<0.04) per frame: A 19-33%, E 14-28% (was A
  33-64%, E 18-44%). #11: the A1 fg seam was A_foliage blobs clipped by the sprite canvas (flat top + vertical edge).
  genFoliage now insets blobs and tapers the ends, and A fg is kept below the bridge face. #12: A2/A5 upper walls
  are open arcades (new `A_arch lit:1`: warm stone ramp + 1 px teal rim) onto the fog hole, with chains and banners.
  The A5 façades were removed. #13: one-way platforms are now a 1 px lit lip (A #c08a5a, E #7fe8d0, faintly emissive),
  a 3 px deck, a 1 px dark underside and an iron bracket every 32 px. #15: E_gear is 6-12 chunky teeth, 4/5/6/8 spokes and a
  random tooth phase. Radii are 24/40/64, at most ~2 per screen, half-buried at floor level. Room gear lists were
  rebalanced (E1/E2/E3/E4/E5). The caustic surface/net uses #3fa89a lines, #7fe8d0 only near junctions, no white,
  dimmer alpha, and stays animated. #16: E palette has its red channel back (sky #184448/#0a2e36/#020c10, fog
  #10363a/#06161a, far ramp, layer fogs). Grade saturation is 0.74, giving mean sat 0.68-0.72 (was 0.73-0.88). Barnacles
  were halved. A6: the rose window has amber glass (`glass:'amber'`), is raised, and its light is warm, so cyan stays the
  Warden's weak-point lamp. Before/after: docs/shots/R3-style-AE-before-after.png. Contact sheet:
  docs/shots/rooms-AE.png. A comparison: docs/shots/district-A-vs-ref.png. Not done (other owners): the A3 "grate" is
  the systems fog-veil gate render (#29). Warden limbs (#30) are enemies. Steam squares (#4) are systems particles.
  A5 is still 33% dark (floor mass + fg band). E5 is 28%.
- 2026-12-02 district-B/F (R3 art, reviews/R2-style.md): **B #2/#3**: BPAL stone/wall/iron re-based on ref2 mid-greens
  (#184631/#1c5842/#3b8972). District ambient 0.95 sky (deep 0.82, choir 0.9) with lifted green fog. The per-room ambient
  overrides and front fog strips are gone (rooms use ENVS.gate|deep|choir). B_vaultstone fades to black only under open
  space; solid masses keep >= 0.62 texture, and floors get a 4-row lit lip (#3b8972 > #1c5842 > #10412b > #0a2a18).
  New full-height `B_pillar` (faceted #184631/#1c5842 faces, #3b8972 edges, staggered courses, engraved panels, iron
  bands, 3-step corbel capital) via `colonnade()` from floor to ceiling. B1 gate is `B_archgate` h 142 (> half screen),
  gate-bound. One-way: plank on grating with a lit lip. Dark% (L<0.04) per B frame is now 8-29% at median L 0.06-0.11
  (was 55-81%; ref2 is 22.8% / 0.132). **F #7**: genSkyline is gothic gables, needle cones with red beacons, belfries,
  keeps and chimneys (no glass towers). genFarSpire is tiered. **F #8**: sky clouds are banded 3-step lens strips with
  constant seeds (no seams). The cloud sea has bigger puffs and a 1 px warm under-rim (#ffb08a). **F #13**: one-way decks
  are 6 rows with an emissive #8fd6b8 lip and brackets every 32 px. The per-pixel rust speckle became soft streaks.
  **F1** rebuilt: banded sky panel, stacked pointed-arch arcade wall, buttress layers, stair flights, winch + chains + cage
  lift machinery, ribs, slit windows, lanterns (new F/extra.js: F_skypanel, F_stair, F_winch, F_arcadewall, ...).
  **F4**: one rib layer dropped, the rest warm-tinted with rim. Sunset-banded sky, lighter fog (#693b49/#c8636c), and a
  warm backlight behind a lit F_heartlamp_live (flag-aware, `?lit=1`), so the Keeper reads against a light backdrop.
  F dark%: F1 17-22%, F2 6-10%, F4 12-28% (was 48-60%). Sheets: docs/shots/rooms-BF.png and
  docs/shots/rooms-BF-vs-ref.png (ref2 | B1 | B4 / locked F | F2 | F1). Remaining: B pillars are square piers, not round
  banded columns, and there are no explicit floor light pools under lamps yet. F4 ribs are plain tubes. Other owners:
  bloom octagons and steam squares (#4/#6) belong to systems; the Keeper rim (#14) belongs to enemies.
- 2026-12-02 district-C/D (R3 art round, reviews/R2-style.md items #1 #3 #7 #8 #9 #10 #13 #19 #20 #23 #28):
  D interiors (D3-D7) get the sunset back. Back walls have tall arched windows onto `layersD`, the D_backwall plates are
  now iron #272f38/#2e3844/#3d3f54, and rust is sparse long drips (the regular red dash is gone, in tiles too). D_shaft
  is now solid banded bars (#ffb08a core, #7c586c fringe, 3 length steps, checker only on band edges). Boilers, stacks and
  tanks stand against the lower walls. A new `D_haze` floor strip (#745364 -> #7c586c) sits behind actors. `doorPlugs(base)`
  puts iron behind side doors, so there are no flat pink door rectangles (D3). The furnace wall is lifted firebrick.
  Furnace mouths and the D_furnace_door glow are 3 flat bands (#ff7030/#ffb050/#fff0c0, bars #3a2a20). Interior ambient is
  `AMB_D_IN`, and D6 ambient goes 0.35 -> 0.9 (art review over the meta value). D1/D2: colossal near-silhouette masses
  (150-260 px boilers/stacks, darkened, rim + red lamps). The ENV_D sky is now #c8636c -> #ff785b, banded (steps 18), with
  a small #ffb08a sun glow. Quay stone is #28312e with a #3d3f54 lip. fgD is now irregular chains only (the repeated black
  L-pipe stamp is gone), and an iron plug sits behind the D1 hatch pit. Smoke: D blackSmoke #0d1314/#20232b with a
  #745364 underside. C plumes are #1f6f61/#2e7a68/#449d88, lit from below and drifting right (engine banded plume).
  C: far `C_tower` is rewritten as gothic stages with gable/spire/crenel/belfry caps, chimneys, 1 px #726f40/#e8c070
  windows and a #e05040 beacon. The far tower layer overscans the room width (#28). Facade bays mix small, dot-pair,
  tall arched green (#78b277) and unlit #726f40 windows, with less window bloom. C_brick and CP.wall ramps are lifted
  toward #0e4e3e, and the deep-tile darkening is capped, so there are no black masses. C3/C4/C6 ambient is raised, and
  C6 has a lined chimney shaft. One-way platforms (C and D tile styles): 3 px deck, 1 px lit lip (C #e8c070 / D #ffb08a),
  dark underside, strut bracket every 32 px.
  Measured (native 480x270, L<0.04 = dark): ref3 C 0.1%/median L 0.226, ref4 D 4.7%/0.196. Rooms: C1 8-9%/0.10,
  C2 5-12%/0.13-0.15, C3 11%/0.13, C4 12-14%/0.08, C5 4%/0.17, C6 17%/0.10. D1 6-11%/0.27-0.29, D2 11-14%/0.09-0.12,
  D3 2-3%/0.09-0.10, D4 3%/0.10, D5 5%/0.09, D6 10-13%/0.08, D7 4-6%/0.08-0.09. Before: D3-D7 were 46-86% dark, C6 83%.
  Sheets: docs/shots/district-D-rooms-vs-ref.png, district-C-rooms-vs-ref.png, rooms-CD.png. Remaining gaps: D interior
  median L is ~0.09 vs 0.196 (dark share is in range). C ref3 has ~0% dark vs our 4-17%. ART.md's ~24-colour cap is not
  enforced (no palette quantise; systems). Steam squares (#4) and the death checker (#24) belong to systems.

- 2026-12-02 systems — R2 front fog over characters + R2-style systems items + backdropLum + ?boss=1.
  **Front fog / wash over characters (R2-animation #1)**: measured in A2. Forcing front-fog keep to 100% barely
  changed Wren; the remaining grey checker was the **bloom + god-ray wash** added in post. Fixes:
  - Entity pixels (G-buffer tag) now get 15% of the bloom/god-ray wash (`env.frontGuard.haze`).
  - The front-fog guard keeps 90% (fog <= 10%).
  - Wren and enemies read as dark figures on A2 steam, C1 smog and the A6 Warden fight.
  Shots in reviews/shots-sys-r3/: fog-A2-before/after (4x crop), fog-C1-before/after, boss1-*.png.
  **?boss=1**: put Wren on the room's boss trigger, seal the arena and wake the boss. Verified A6/B5/D6/F4 (all wake,
  camera frames both).
  **Style #4 steam**: round dithered puffs (radius <= 4, 2 value steps + 50% rim, shrink on fade) tinted per district
  (D plum #745364/#7c586c, A #89a692/#c3fddc, etc.). No more mint squares (steam-D1/D2-after).
  **#6 bloom**: half-res single blur (<= ~6 px halo), 3 steps, threshold floor 0.72. The wide pyramid is opt-in
  (`bloom.wide`). bloom-C3/C6/D5/B4-before/after; the "before" shots come from the pre-R3 tree dfb4a0c, so dressing differs too.
  **#3 deep masses**: banded emissive floor on solid tiles from the district deep colour (`tileStyle.deep`).
  Near-black share (L<0.04, same frame with deep:false vs on):
  | room | deep:false | deep on |
  |---|---|---|
  | C6 | 78% | 12% |
  | B3 | 23% | 9% |
  | B1 | 22% | 10% |
  | E2 | 22% | 16% |
  | E1 | 22% | 16% |
  | A2 | 32% | 22% |
  | A5 | 38% | 28% |
  | E5 | 29% | 27% |
  The rest (A2/A5 wall layers, E5 pillars/pipes, water) is prop/layer art: district dressers. deep-*-before/after.
  **#24 hurt/death**: red flashes are a 3-band edge vignette + desaturation. Dying pulses it. Fades are flat 6-step
  blends, with no full-screen checker.
  **#25 title**: banded #0a1414 panel behind the menu, 1 px #00080a outlined glyphs, brass underline, #c3fddc
  subtitle. Camera pans inside the room (title-before/after).
  **#5 palette**: optional final palette-snap pass (ART.md district hexes + Wren + glow, 2x2 ordered dither at
  boundaries), `?pal=0|1|0.x`. Compared on/off in A1/B1/C2/D2 (palette-*-on/off):
  - A1: fog cores pick up cream glow speckles.
  - D2: duller.
  - C2: about even.
  - B1: slightly closer to ref2 but not clearly.
  Verdict: **default strength 0 in every district** (kept per-district in game/systems/palettes.js).
  **backdropLum**: `scene.backdropLum(x,y)`, a 1/8-res luma of the final frame refreshed every 4th frame. Async PBO +
  fence readback, no stalls. Wren's outline switch works: A2 in front of steam 0.39 (bright), elsewhere 0.15-0.32.
  Regression: t7 all 45 rooms load, no errors, gl.getError 0. C3 bench 0.88 ms/frame CPU.
  Notes for others:
  - [district-A/E] remaining near-black is in wall layers/props, not tiles.
  - [districts] big emitters should add lights rather than rely on bloom.

### 2026-12-02 · lead · R3 verification + release
- Composited shots (title, A1, C2) render correctly: title menu over the causeway, district cards, HUD, fog behind Wren.
- References slimmed ~350 MB → ~52 MB: references/gen + anim converted to webp (posesheet.js and docs links updated),
  gen ≤1024 px, locked/docs shots ≤1280 px, anim/_raw mp4s removed (still in branch history).
- Shipped to main as one squashed commit so main doesn't carry the full-size image history.
- Known gaps carried forward: D interiors darker than ref4 (median luma ~0.09 vs 0.20), D light shafts too white and
  repetitive, D1 floor flat; B pillars square; A5/E5 28–33% near-black; palette snap off by default; Brute torso
  blobby; Choir hug-bot still 8–10 hits; no surface caustics; static parallax not baked; ≤4 ms p95 perf unconfirmed.
