# R2 — Visual-style critique (art director)

Date 2026-12-02. Build: worktree `priceless-proskuriakova-cc2c01` (HEAD 23347ab + local). Bar = "indistinguishable in
style from `references/user/ref1..4`" (E/F judged against `references/locked/district-E/F` + the user refs they derive from).

Method: 93 composited GPU shots (`tools/shot.sh`, 1440x810 = 3x of 480x270, `warp=2`), 2–4 camera positions per
room picked automatically on standable tiles spread across each room, plus title (`?title=1&warp=8`) and HUD (`?hud=1`).
Native 480x270 frames were recovered by 3x nearest downscale. Per-district sheets (ref thumbnail + every shot) and
22 pixel-zoom crops are in `reviews/shots-style/`. Value/saturation stats measured per frame against the matching ref
(luminance percentiles, % of pixels with L<0.04 = "dark", mean HSV saturation of non-dark pixels, unique-colour count).

Files: `reviews/shots-style/<room>_<n>.png` (raw shots), `sheet_<D><1|2>.png` (side-by-side vs ref),
`zoom_*.png` (crops), `title_b.png`, `hud.png`.

## Measured summary (native frames vs ref)

| district | ref median L | rooms median L | ref dark % | rooms dark % | ref sat | rooms sat | unique colours / frame |
|---|---|---|---|---|---|---|---|
| A (ref1) | 0.176 | 0.015–0.108 | 13 | 31–70 | 0.42 | 0.49–0.55 | 1200–1950 |
| B (ref2) | 0.133 | **0.000–0.038** | 22 | **55–80** | 0.70 | 0.75–0.94 | 560–2370 |
| C (ref3) | 0.236 | 0.000–0.170 | 4 | 2–83 | 0.78 | 0.69–0.85 | 800–2290 |
| D (ref4) | 0.175 | D1 **0.29–0.38** (washed) / D3–D7 **0.006–0.05** | 4.5 | D1 1–6 / D3–D7 **46–86** | 0.37 | 0.33–0.71 | 690–2510 |
| E (guide) | 0.118 | 0.07–0.10 | 13 | 19–44 | 0.70 | **0.90–0.95** | 930–1590 |
| F (guide) | 0.375 | F2 0.35–0.39 / F1 0.12 / F4 0.03–0.06 | 3 | F2 6–9 / F4 41–56 | 0.44 | 0.44–0.55 | 940–3820 |

ART.md asks for ~24 colours on screen per district; every frame has 560–3800. There is no final palette quantisation.
Sampled colours: D1 sky dominant `#ff8585` (ref `#c8636c`/`#d96160`, horizon `#ff785b`) = too pale/pastel; B4 wall
max `#064033` (ref wall mid `#10412b`/`#184631`, pillar lit `#1c5842`); E water `#002530` (R=0, oversaturated; guide
`#06202a`/`#0a2e36`).

## Scores per district

| district | score | one-line verdict |
|---|---|---|
| A Causeway | **7/10** | Closest to its ref: warm fluted columns, round tower, banded mint fog, black fg band. Let down by black interiors (A2/A5), placeholder grate, fg seam, scaffold readability. |
| B Reliquary | **3/10** | Reads as "a dark room with lamps", not ref2. 3–7x too dark, pillars are squat drums, no monumental gate, floating junk, flat fog strip. |
| C Lantern | **6/10** | Good window density, lamp strings, waterline glow (C2/C5). Broken by modern glass skyscrapers, noisy smoke, wallpaper window grids, bloom discs, near-black C6. |
| D Rustfall | **3/10** | D1/D2 have the sunset but invert ref4's scale (sky 65 %, tiny machinery, pastel pink, pink floor). D3–D7 (5 of 7 rooms) are dark plum brick wallpaper with no sunset at all. |
| E Drowned | **5/10** | Mood is right (shafts, ruins, weeds). Pure-black slabs, oversaturated cyan, repeated identical gears, harsh caustic net. |
| F Spire | **4.5/10** | F2/F3 are the prettiest frames in the game. F1 is a flat green wallpaper shaft; F4 is maroon murk with flat cloud strips and invisible platforms and boss. |
| Title / HUD | **6/10** | Clean pixel HUD per hud-mock; room banner good. Title menu illegible over fog, camera shows room edge, generic logo font. |
| World consistency | **4/10** | A, C-exterior, F2/F3 feel like one game; B, D-interiors, F1, F4 feel like a different, unfinished one (flat walls, black voids, no parallax). |

## Per-room notes

### A Causeway (ref1) — `sheet_A1.png`, `sheet_A2.png`
- **A1_causeway_bridge** (`A1_causeway_bridge_0..2`): best room in the game. Columns, outcrops, fog, round tower all match.
  Defects: hard rectangular dark fg block from world x~303 covering the bridge face and water (`zoom_A1_fgseam.png`,
  also visible in `hud.png`/`title_b.png`). Left edge column is a flat dark brick wall. Fog cloud at left of shot 1 is
  cut by the screen edge with a hard vertical boundary.
- **A2_lamplighters_rest** (`A2_lamplighters_rest_0`): top ~35 % is near-black brick ceiling; background seen through
  hard rectangular cut-outs with straight edges on both sides. 49 % dark pixels. The Wayflame/fog composition at the
  centre is good.
- **A3_spire_footing** (`A3_spire_footing_0..3`): good depth (3 tower layers, fog). Pit grate is a flat cyan
  checker rectangle that looks like a placeholder (`zoom_A3_grate.png`). Scaffold ladders are a regular brown line grid
  (programmer art) and the thin plank platforms have no lit edge. Shot 2: the giant column is an unlit flat fluted
  slab, so 49 % of the frame is dark.
- **A4_chain_gallery**: solid. Banners, sentry, chains good. Plank platforms float with no supports.
- **A5_warden_vestibule** (`A5_warden_vestibule_0`): 70 % dark pixels, mean `#0c110e`. Upper wall is a black brick
  field with faint lines, which breaks the "refs never show a plain wall" rule. Only the fog slot by the shrine reads.
- **A6_warden_arena**: the rose window and Warden scale are great. The Warden limbs are lumpy brown blobs with little
  surface detail next to the tracery torso. The fg band again has a hard-edged block.

### B Reliquary / Undervault (ref2) — `sheet_B1.png`, `sheet_B2.png`
- **B1_reliquary_gate** (`B1_reliquary_gate_0..2`): no central arched lattice gate at ref scale. The "pillars" are
  short banded drums (oil-tank look) rather than ref2's full-height columns. The floor has no `#3b8972` lit lip. A
  floating collage of gears, a gauge and loose squares hangs on the wall with no support (`zoom_B1_machine.png`). The
  golem is faceted flat polygons (`zoom_B1_golem.png`). A flat cut-out "fog strip" runs along the floor.
- **B2_vault_stair**: 75–80 % black. Thin-line ledges, floating teal 3–4 px squares in the top right. Unreadable
  composition.
- **B3_ossuary_halls** (`B3_ossuary_halls_0b.png`): top 15 % is a black void; bone walls are nice but almost black; the
  Husk at left is invisible against the wall. `_0.png` shows the death overlay as a full-screen red checkerboard.
- **B4_choir_vestibule**: nearest to ref2 (arch window, lamps, candles), but pillars are half height, the arch is
  small, and a translucent rectangle overlays the right half of the gate.
- **B5_choir_engine**: the boss organ reads well. The rest of the 2x2 room is a black field of identical thin pipes.
  Steam particles show as solid 4–6 px cyan rectangles (`zoom_B5_squares.png`).
- **B6_relic_cell**: 80 % dark. The shelves are a good idea but sit unlit on a black wall.

### C Lantern District (ref3) — `sheet_C1.png`, `sheet_C2.png`
- **C1_smog_stairs**: dense windows, lamp strings, washing lines. Play-plane building walls are a regular grid of
  identical warm window pairs. Ledges are dark lines on dark walls, so platforms are unreadable.
- **C2_lantern_rooftops**: shot 1 nails ref3 (waterline glow, viaduct, layered tenements). The far layer is modern
  flat-top glass-grid skyscrapers with antennae (`zoom_C2_skyline.png`). A lighter rectangular far-layer clip shows in
  the sky. Shot 2: a big flat wall block on the right.
- **C3_lantern_market**: nice arcade and stalls, but large stepped bloom discs around every lamp and window
  (`zoom_C3_market.png`). The solid band below the floor is a window grid again.
- **C4_belfry_shrine**: shot 1 is good (arched windows, bell). Shot 0 is the death overlay (spawned on a moth).
- **C5_bridge_of_strings**: the strongest C room. Smoke plumes are mottled cellular noise with no puff shapes and no
  lit side (`zoom_C5_smoke.png`). The coil-spring railings at the bottom read oddly.
- **C6_chimney_cache**: 83 % black, with a flat dark-green shaft rectangle under the vent. Bloom is drawn as stepped
  octagon rings (`zoom_C6_bloom.png`).

### D Rustfall (ref4) — `sheet_D1.png`, `sheet_D2.png`
- **D1_quay_gate** (`D1_quay_gate_0..2`): the sky is pastel `#ff8585` with smooth radial rings, and it fills ~65 % of
  the frame. Machinery is low and small, with none of ref4's colossal near-black mass and rim light. The floor is
  washed pink-grey brick with an identical black L-pipe stamp repeated (`zoom_D1_floor.png`). A translucent grey
  machinery panel covers the pit. Cyan steam squares float in the sky (`zoom_D1_squares.png`). The tower with the
  arched door (shot 2) is the right idea.
- **D2_boiler_yard**: better silhouettes (domed boilers, pipe elbows), but the boilers are flat navy with sparse
  texture, the floor band is flat, and cyan squares come from the Brute steam (`zoom_D2_squares.png`).
- **D3_foundry_shaft**: dark plum brick with a red vertical dash repeated every few tiles. Light shafts are
  screen-door 1 px dot lattices (`zoom_D3_shaft.png`). There is a flat pink rectangle at the left door
  (`zoom_D3_pink.png`). The sunset windows in shot 2 are the only ref4 cue.
- **D4_slag_gantries**: the same brick wallpaper over 2x2 screens. The slag is a noisy orange band. Platforms barely
  read.
- **D5_matron_vestibule**: 79 % dark. Two furnace mouths with smooth gradient interiors and huge stepped halos
  (`zoom_D5_bloom.png`).
- **D6_foundry_matron**: the Matron silhouette is good, but the arena is a black-maroon void with 1 px rails.
- **D7_sluice_stairs**: dark brick, dot-lattice shafts, lone props.

### E Drowned Works (guide district-E) — `sheet_E1.png`, `sheet_E2.png`
- **E1_sluice_caisson / E2_gear_cathedral / E4_drowned_aqueduct**: good underwater mood (shafts, ruined skyline,
  weeds). Pure black untextured slabs hang from the ceiling (`zoom_E2_black.png`, E1_2, E2_1). The bottom ~25 % of
  every frame is black. The same gear prop appears 2–4x per screen at the same scale. There are no caustic bands on
  surfaces.
- **E3_caustic_rest**: the caustic surface band is a regular bright Voronoi net that looks like cracked ice
  (`zoom_E3_caustic.png`), with black hanging pillars beside it.
- **E5_pump_hall**: a big black block mid-screen and two identical gears.

### F Spire (guide district-F) — `sheet_F1.png`, `sheet_F2.png`
- **F1_spire_lift**: a 3-screen shaft of flat green brick wallpaper with random orange speckle noise. No parallax, no
  sky, so the "climb from fog to sunset" never happens.
- **F2_buttress_bridge**: beautiful spires and Heartlamp sphere, with the teal cloud sea vs the sunset. The cloud sea
  is oversaturated `#5ea89c` with no warm rim from the sun (`zoom_F2_cloudsea.png`). The sky cloud strip ends in a hard
  vertical cut (`zoom_F2_clouds.png`). The far city is pink modern skyscrapers.
- **F3_crown_rest**: lovely arch framing. The ceiling/floor brick bands are heavy but acceptable.
- **F4_keeper_arena**: maroon murk (41–56 % dark). Clouds are flat noisy strips. Platforms are 1 px rails. The Keeper
  is nearly invisible (`zoom_F4_keeper.png`).

### Title / HUD
- `title_b.png`: the logo is a chunky generic block font with a patina texture. CONTINUE / NEW GAME / CONTROLS sit
  directly on bright fog and the rock with no outline, so they are hard to read. The camera shows the room's right
  boundary (floor ends, void). The fg seam shows at x~780. Mid-reveal (`title.png`), the subtitle is near-black and
  partly hidden behind world props.
- `hud.png`: matches hud-mock (flames, ember count, brass-framed minimap). The room banner is crisp. The minimap is a
  single sliver at room scale; acceptable.

## Prioritised defects

| # | defect | evidence | owner | exact fix |
|---|---|---|---|---|
| 1 | **D interiors lose ref4 entirely.** D3–D7 are near-black plum brick (dark 46–86 % vs ref 4.5 %, median L 0.006–0.05 vs 0.175) with a red vertical dash repeated every few tiles. No sunset, no machinery, no parallax. | `D3_foundry_shaft_0..2`, `D4_slag_gantries_0..3`, `D5_*`, `D6_*`, `D7_*`, `sheet_D2.png` | district-D | Every D interior gets a sunset key: tall high windows or skylights with sky panes `#ed7672`→`#ff785b` and slanted `#ffb08a` bars, as in WORLD.md D4/D7. Wall albedo → iron `#272f38/#2e3844/#3d3f54` with rust `#693b49/#8a4a2a` streaks at irregular spacing. Delete the regular red dash motif. Add a back parallax layer of machinery silhouettes (boilers, pipes, gantries) rimmed `#ffb08a` on right/top edges. Add floor haze `#745364→#7c586c`. Target: dark pixels ≤ 20 %, median L ≥ 0.12. |
| 2 | **B is 3–7x too dark and lacks ref2's architecture.** Dark 55–80 % vs 22 %. Pillars are squat drums. No monumental gate. No floor lip. | `B1_reliquary_gate_0..2`, `B2_*`, `B4_*`, `B6_*`, `sheet_B1.png` | district-B | Raise B ambient to ~0.30 (top `#0d301e`). Pillars run full room height, 48–64 px wide: face `#184631`, lit side `#1c5842`, edge `#3b8972`, block seams every 8–10 px. B1: a central arched lattice gate ≥ 50 % of screen height and ≥ 3x Wren wide. Floor top lip 1 px `#3b8972` over `#10412b`. Elliptical light pools `#27a9a1→#10412b` under each lamp. Keep the bottom 10 % black only. |
| 3 | **Large pure-black untextured solid masses** (E ceiling slabs and bottom 25 %, E5 centre block, A2 ceiling, A5 upper wall, B top band, C6). They read as holes or debug. | `zoom_E2_black.png`, `E1_sluice_caisson_2`, `E3_caustic_rest_1`, `E5_pump_hall_0`, `A5_warden_vestibule_0`, `A2_lamplighters_rest_0`, `C6_chimney_cache_0` | systems (solid-tile shading) + each dresser | Solid tiles always get a dressed face: block seams every 8 px, 1 px lit top edge in the district lit colour, a 1 px rim on exposed sides, and ambient albedo in the district wall palette (E `#14383c/#1e4a4a`, A `#20261a/#272b21`, B `#0a2a18/#10412b`). Rule: `#000`-ish (L<0.04) ≤ 15 % of any frame outside B's under-floor band. |
| 4 | **Steam particles are hard solid squares up to 9 px in mint `#a8e0d4` in every district.** Cyan squares float in the D sunset sky and appear as B5 rectangles. Mixed pixel scale. | `zoom_D1_squares.png`, `zoom_D2_squares.png`, `zoom_B5_squares.png` | systems (`engine/particles.js` `steam` preset) | Draw steam as round puffs (circle mask, radius ≤ 4) with 2–3 flat value steps and 2x2 Bayer only on the rim. Take colour from the room's district: D `#745364/#7c586c`, B `#3b8972/#59bbb2`, C `#2e7a68/#62d5c0`, A `#89a692/#c3fddc`, E `#3fa89a/#7fe8d0`. Never solid quads above 2 px. |
| 5 | **No palette quantisation.** 560–3800 unique colours per frame (ART: ~24 per district). Smooth gradients in furnace mouths, the D1 radial sky and bloom. | stats table; `zoom_D5_bloom.png`, `D1_quay_gate_1` | systems (renderer post) | Add a final per-district palette LUT pass: nearest colour in the ART.md district palette + Wren palette + shared emissives, with 2x2 ordered dither between the two nearest entries. Furnace interiors and sky become 3–5 banded steps. |
| 6 | **Bloom halos are oversized, stepped octagon discs** that wash whole walls (C3/C6 windows and lamps, D5/D6 furnaces, B tube lamps). | `zoom_C6_bloom.png`, `zoom_C3_market.png`, `zoom_D5_bloom.png`, `B4_choir_vestibule_0` | systems (bloom) | Small emissives: core 1–3 px + 1-step halo, bloom radius ≤ 6 native px, 2 quantised steps max, higher threshold. Large emitters (furnace, fog hole) light the scene through the light pass, not bloom. Cap total bloom area at ~5 % of the frame. |
| 7 | **Modern glass-grid skyscrapers** (flat tops, antennae, curtain-wall grids) in the far layers of C1/C2/C3/C5 and as F2's pink far city. Anachronistic vs ref3's gothic skyline. | `zoom_C2_skyline.png`, `C5_bridge_of_strings_0`, `F2_buttress_bridge_0` | district-C, district-F | Replace with gothic silhouettes: pitched and conical roofs, belfries, crenellations, chimney stacks with plumes, 1 px window dots `#726f40/#e8c070`, red beacons `#e05040` on spires. C values `#0e4e3e/#125545` fading to smog `#1d6b5a`. F far city `#b35a64/#b75b67` with spires, not boxes. |
| 8 | **Smoke and clouds are mottled cellular noise** (C plumes, D black smoke, F4 cloud strips, F2 sky clouds): no puff shapes, no lit side. Breaks "dithering: never noise". | `zoom_C5_smoke.png`, `zoom_F2_clouds.png`, `F4_keeper_arena_0`, `D1_quay_gate_0` | district-C, district-D, district-F | Build plumes from overlapping circles with 3 flat steps, lit from below/fog side (C `#1f6f61` / `#2e7a68` / `#449d88`; D `#0d1314` / `#20232b` / `#745364` underside; F4 `#693b49` / `#c8636c` / `#ffb08a` undersides). 2x2 Bayer only on the boundaries between steps. Drift plumes right (ref3). |
| 9 | **D1/D2 invert ref4's scale and values.** Sky ~65 % of frame, pale `#ff8585`. Machinery small and low. Washed pink-grey floor. Median L 0.29–0.38 vs 0.175. | `D1_quay_gate_0..2`, `D2_boiler_yard_0..2`, `sheet_D1.png` | district-D | Each screen gets at least one colossal foreground mass (boiler/tower 150–250 px tall or overhead gantry with chains, ref4 L/top-right) in `#0d1314/#161a1f/#20232b`, rim `#ffb08a` on right/top edges, red status lamps `#ff4030`. Sky → `#c8636c` top, `#d96160/#ed7672` mid, `#ff785b` horizon, `#ffb08a` glow only near the sun, as 4–5 bands. Floor stone → `#28312e` body, `#3d3f54` top lip. Water `#3b2c40` with `#b35a64` reflections. |
| 10 | **D1 floor: identical flat black L-pipe stamp** repeated about every 500 px. A translucent grey panel covers the pit. | `zoom_D1_floor.png`, `D1_quay_gate_0..2` | district-D | Delete the stamp, or use 3+ variants shaded in the iron palette with rim. The pit becomes a dark gap with a 1 px lit lip and visible water; remove the translucent overlay. |
| 11 | **A1 foreground silhouette ends in a hard rectangle** (vertical seam at world x~303) that covers the bridge face and water. Visible in title and HUD shots too. | `zoom_A1_fgseam.png`, `hud.png`, `title_b.png` | district-A | Give the fg layer an organic top contour of plants/rubble (ref1) and taper its ends. Keep it below the bridge face (never above the water line), so the bridge masonry stays visible across the whole room. |
| 12 | **A2/A5 interiors: black brick upper walls** (A5 70 % dark, mean `#0c110e`) and hard rectangular windows to the background. | `A5_warden_vestibule_0`, `A2_lamplighters_rest_0` | district-A | Carve the upper wall into arches (not rectangles) that open onto the fog-hole backlight. Stone around the openings lit `#6e5238/#a97352` with `#c08a5a` tops and a 1 px teal rim. Hang chains and banners in the openings. Target dark ≤ 30 %. |
| 13 | **Platform readability.** Plank and one-way platforms (A3 scaffolds, A4, C1 ledges, D4, F4 1 px rails, B2) have no lit top and vanish on dark walls. | `A3_spire_footing_1`, `C1_smog_stairs_0`, `D4_slag_gantries_2`, `F4_keeper_arena_0..3`, `B2_vault_stair_0` | district dressers (+ systems one-way tile render) | One-way platforms: 3 px deck, 1 px lit top (A `#c08a5a`, B `#3b8972`, C `#e8c070`, D `#ffb08a`, E `#7fe8d0`, F `#8fd6b8`), 1 px dark underside, a bracket or chain every 32 px. F4 rails become a deck, not a line. |
| 14 | **Character readability on dark/teal grounds.** Wren's charcoal cloak and teal scarf disappear in B and E. The Husk is invisible in B3. The Keeper is invisible in F4. | `zoom_B1_golem.png` (Wren), `B3_ossuary_halls_0b.png`, `zoom_F4_keeper.png` | player, enemies (+ systems light) | Wren: lit-side rim `#4a4c58` → `#6a6e7c`, and the lantern always casts a warm `#ff9030` floor pool of radius ≥ 24 px. Husk/Keeper: a 1 px rim in the district rim colour (B `#3b8972`, F `#ffb08a`) on the side toward the nearest light. The Keeper's staff light `#62fefa` is radius 40 and always on. |
| 15 | **E: the same gear prop repeated 2–4x per screen** at identical scale and angle. The caustic surface is a harsh bright Voronoi net. No caustics on surfaces. | `E1_sluice_caisson_1`, `E2_gear_cathedral_2`, `E5_pump_hall_0`, `zoom_E3_caustic.png` | district-E (+ systems caustic cookie) | Gears in 3 radii (24/40/64), 6–12 teeth, ±15° rotation, half-buried or occluded, at most 2 per screen. Caustic net lines `#3fa89a` on `#0a2e36`, with `#7fe8d0` only at intersections and no white; animate it. Engine: multiply a caustic cookie into the light buffer on lit floors and columns. |
| 16 | **E is oversaturated** (0.90–0.95 vs 0.70). Water is pure `#002530` (R=0). | stats; `E2_gear_cathedral_0` | district-E | Shift to the ART palette with a red channel: void `#020c10`, deep `#06202a/#0a2e36`, stone `#14383c/#1e4a4a`. Add silt `#2a3a30` on floors and rust `#5a3a2a` on gears and pipes to break the monochrome. |
| 17 | **F1 spire lift is flat green wallpaper** with random orange speckle noise. No parallax, no vertical colour journey. | `F1_spire_lift_0..2` | district-F | Open one side to sky across the 3 screens: Causeway fog teal `#284b51/#425956` at the bottom → copper `#2f6a5a/#4f9a80` mid → sunset `#ed7672/#ff785b` at the top. Buttress silhouettes in 2 parallax layers. Delete the speckle noise. Wall seams every 8 px with a verdigris highlight `#8fd6b8` on top-lit ledges. |
| 18 | **F4 keeper arena is maroon murk** (41–56 % dark): flat strip clouds, invisible platforms, invisible boss. | `F4_keeper_arena_0..3` | district-F, enemies | Sky in 4–5 sunset bands `#c8636c→#ff785b` with banded clouds (see #8). Spire columns rim-lit `#ffb08a` on the sun side. Heartlamp cold iron `#20232b` with plate highlights `#5a5468` and a slit core `#ffd070`. Decks per #13. Keeper rim per #14. |
| 19 | **D/C bloom-heavy furnaces and windows use smooth gradients** inside the emitter. | `zoom_D5_bloom.png`, `D6_foundry_matron_0` | district-D | Furnace mouth: 3 flat bands `#ff7030` / `#ffb050` / `#fff0c0` plus grate bars `#3a2a20`; no gradient. |
| 20 | **Light shafts in D are sparse 1 px dot lattices** (screen-door), not light. | `zoom_D3_shaft.png`, `D7_sluice_stairs_0` | district-D (shaft prop) | 2–3 flat bands (`#ffb08a` → `#7c586c` → wall), 50 % checker only on band edges, colour fading toward fog. Same approach as A's god rays. |
| 21 | **B1 floating machine collage** (gears, gauge, loose squares) and B2 floating squares hang on the wall with no support. | `zoom_B1_machine.png`, `B2_vault_stair_0` | district-B | Mount on a pipe run with brackets and a valve wheel, or delete. Remove orphan squares. |
| 22 | **B floor "fog strip"** is a flat cut-out band of mid-teal shapes repeated across B rooms, with no value steps. | `B3_ossuary_halls_0b.png`, `B1_reliquary_gate_0` | district-B | Replace with 3-step low fog `#0d301e / #113120 / #184631` with 2x2 Bayer edges and a puffy top contour, fading out ≥ 8 px above the floor. Or delete. |
| 23 | **C play-plane walls are window wallpaper:** a regular grid of identical warm 2x4 pairs, each with a bloom disc. | `C1_smog_stairs_0`, `C2_lantern_rooftops_0`, `C3_lantern_market_0` | district-C | Irregular clusters of mixed window types (1 px dots, pairs, tall arched green `#78b277/#408458`) with 30–40 % unlit `#726f40`. Add balconies, pipes, signage and drainpipes at 1–2 px. No two adjacent bays identical. |
| 24 | **Death/hurt overlay is a full-screen 1 px checkerboard of `#ff5a3a`** that hides the whole scene. | `B3_ossuary_halls_0.png`, `C4_belfry_shrine_0.png` | systems | Edge vignette in 3 banded steps (`#3a0a08` 50 % → 25 % → 0) inward ~20 % of the frame, plus desaturation, with no full-screen checker. |
| 25 | **Title: menu illegible, camera shows room edge, generic logo.** | `title_b.png`, `title.png` | systems | 1 px `#00080a` outline on menu glyphs plus a banded dark panel `#0a1414` behind the menu. Clamp the title camera inside room bounds (pan between x 200–900 of A1). Logo: serifed or blackletter-ish caps, verdigris `#2f6a5a/#4f9a80` body with `#bfeed8` top-left highlights and a brass `#b8803a` underline. Subtitle `#c3fddc`. |
| 26 | **D3 left door shows a flat pink rectangle** (`#d87070`) with hard edges. | `zoom_D3_pink.png` | district-D | Dress the door: iron jambs `#20232b`, lintel, rim `#ffb08a`; through it, show banded sky plus a silhouette rather than a flat fill. |
| 27 | **F2 cloud sea is oversaturated with no sun rim; the sky cloud strip has a hard vertical cut.** | `zoom_F2_cloudsea.png`, `zoom_F2_clouds.png` | district-F | Cloud body `#2f6a5a/#4f9a80`, highlight `#8fd6b8`, plus a 1 px `#ffb08a` rim on cloud tops facing the sun. Make the sky cloud strip tile seamlessly across the full room width. |
| 28 | **C sky shows a lighter rectangular far-layer clip.** | `zoom_C2_skyline.png`, `C2_lantern_rooftops_1` | district-C | Extend the layer to full room width with parallax overscan, or feather its edge with a 2-step dither. |
| 29 | **A3 pit grate is a flat cyan checker rectangle** that looks like a placeholder. | `zoom_A3_grate.png` | district-A | Iron bars `#131b18` with `#34372d` tops every 3 px over a dark pit, with mint fog `#425956` seeping up in 2 steps. |
| 30 | **Warden limbs are lumpy blobs** with little detail next to the tracery torso. | `A6_warden_arena_1` | enemies | Plate seams and rivets at 1–2 px, bronze highlights `#c08a5a` on the top-left of each plate, chain links 2x3 px. |

## Top-15 summary (for the lead)
1. D3–D7 have no sunset/machinery: re-dress as sunset-lit iron interiors (district-D).
2. B is 3–7x too dark with squat drums: brighten and build ref2's full-height pillars and gate (district-B).
3. Pure-black untextured solid masses across E/A/B/C: dress solid faces, cap black at 15 % (systems + dressers).
4. Steam particles are hard mint squares everywhere: round dithered puffs tinted per district (systems, particles.js).
5. No palette quantisation (560–3800 colours/frame): per-district LUT post pass (systems).
6. Oversized octagon bloom discs: small 2-step bloom, big emitters through the light pass (systems).
7. Modern skyscrapers in C/F far layers: gothic skylines (district-C/F).
8. Smoke and clouds are cellular noise: 3-step puff shapes lit from the fog side (C/D/F).
9. D1/D2 inverted scale, pastel sky, pink floor: colossal fg machinery, ref4 sky bands, `#28312e` floor (district-D).
10. D1 repeated black L-pipe stamp and translucent pit panel (district-D).
11. A1 fg silhouette hard-edged block over the bridge (district-A).
12. A2/A5 black upper walls: carve lit arches to the fog hole (district-A).
13. Platforms lack lit tops (A3/C1/D4/F4/B2): 3 px decks with district-coloured lips (dressers).
14. Wren, Husk and Keeper vanish on dark/teal grounds: stronger rim and lantern pool (player/enemies).
15. E repeated identical gears, harsh caustic net, oversaturated cyan (district-E).
