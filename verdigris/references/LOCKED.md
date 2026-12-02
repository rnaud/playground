# Locked references (art director, R0)

Generated GUIDES. Never ship these as sprites/textures; build everything procedurally at 480x270 in the
palettes of `docs/ART.md`. When an image and `docs/ART.md` disagree, ART.md wins (sizes, palettes);
when anything disagrees with `references/user/`, the user refs win. Rejected/alternate candidates are in
`references/gen/`. Public URL prefix:
`https://raw.githubusercontent.com/rnaud/playground/claude/interesting-leakey-567cc2/verdigris/references/locked/`

General caveat for all keyframes: the generator draws Wren 1/6–1/8 of screen height; the GAME scale is
~1/11 (24 px of 270). Use `district-A-causeway-scale.png` for correct scale feel.

## Wren (protagonist)
| file | defines | rules for builders |
|---|---|---|
| wren-model-sheet.png | **canonical design**: front, 3/4, side, back + details (hood face, lantern, hook blade, hem, scarf end) | Hood = tall point tilted back; face = black void with 2 pale eye dots; scarf teal wraps neck once, one long tail; cloak to knees with 6–8 jagged teeth; brown boots; brass hexagonal lantern on LEFT hip on a short chain; crescent hook blade on a chain held low in the right hand. No hair, no face, no armour. |
| wren-side-base.jpg | side-view stance, start frame of all Wren anim clips | Standing silhouette proportions: hood 1/3 of height, cloak body 1/2, legs/boots 1/6. 24 px tall in game, ~14 px wide. |
| wren-action-poses.png | idle / run / jump / slash in a row (first candidate, qwen) | Read for cloak behaviour: hem shreds into horizontal streamers when moving; scarf always streams back. Ignore the 2nd lantern in the run pose. |
| wren-pose-sheet.png | 16 poses: 8-frame run, idle, jump, fall, slash x3, dash, wall-slide, crouch | Pose targets for the 24-px sprite. Wall-slide = back to wall, one hand up. |
| wren-wall-base.png | wall-cling start frame | Hand + boot on wall, cloak/scarf lifted by updraft. |

## Districts (keyframes = mood, composition, palette, layer structure)
| file | district | rules |
|---|---|---|
| district-A-causeway.png | A Causeway | Warm lit stone columns L/R framing a cold teal fog hole; colossal round tower silhouette behind; bright mint fog billows from below right; ornate iron lamp posts; chains hanging; bridge floor = dark stone band with 1-px warm top edge; water + black foliage silhouettes below. |
| district-A-causeway-scale.png | A (alt) | Same scene with correct Wren scale and lit lamp posts (lamps can be lit after the Wayflame is relit). |
| district-B-reliquary.png | B Reliquary Gate | Arched lattice gate centre, green stone pillars, cyan tube lamps with soft halos, dormant stone golem by the wall (set dressing / Choir Engine foreshadow), ladder grate, one warm candle on the floor; bottom 10% black. |
| district-C-lantern.png | C Lantern District | Layered gothic tenements full of warm windows, big green arched windows, rope bridges with lamp strings, chimneys smoking; fog bank at waterline glowing brightest; dark pier floor with posts. |
| district-D-rustfall.png | D Rustfall | Domed boilers with red status lamps, huge pipe elbows, gantry with chains, black smoke columns, sunset sky; violet-grey haze at floor; stone quay over reflective water. |
| district-D-rustfall-alt.png | D (alt) | Closer to user ref4: overhead gantry with dangling chains, stone tower with arched door right, sunset pink haze. Use for room-entrance compositions. |
| district-E-drowned.png | E Drowned Works | Caustic light from a rippling surface at top, slanted shafts, sunken gears, columns with weeds, teal particles, silt floor. |
| district-F-spire.png | F Spire | Bridge above a sea of teal cloud, rusted spires, the Heartlamp = huge dark iron sphere-cage on a buttressed tower with a single glowing slit; sunset sky. (Tower reads rust-iron; push oxidised verdigris highlights per ART.md.) |

## Enemies
| file | defines | rules |
|---|---|---|
| enemy-lineup.png | relative scale + silhouettes of all 6 enemies next to Wren | Canonical scale: Husk ≈ Wren height+1/4, moth ≈ 1/2, sentry block ≈ Wren, wraith ≈ 1.2x, Brute ≈ 1.2–1.5x (ART.md sizes win), Drowned ≈ 1.1x. |
| enemy-husk.png / husk-side-base.png | Husk design | Bell/helmet-shaped rusted head with a round caged porthole and ONE cyan eye; hunched; long claw arms; telegraph = crouch + eye flare. |
| enemy-lampmoth.png / lampmoth-side-base.png | Lampmoth | Grey-teal ragged wings with darker spots, fat amber glowing abdomen, feathery antennae. IGNORE the hand-held lantern in enemy-lampmoth.png (use lineup/side-base). |
| enemy-chainsentry.png | Chain Sentry | Iron cage on a stone corbel, red eye → white flash telegraph, spiked ball on chain; 4 states rest/flash/mid-swing/full swing. |
| enemy-fogwraith.png | Fog Wraith | Mint fog figure, hood shape, long clawed arms, dissolving tail; solid where lantern light hits (warm glow on it). Ignore the text labels. |
| enemy-bellowsbrute.png | Bellows Brute | Squat riveted golem, folded bellows on back, chimney head smoking, orange chest grille; slam with steam burst. |
| enemy-drowned.png | Drowned | Brass diving helmet with teal porthole, weed-draped coat, chains, reaching arms. |

## Bosses
| file | rules |
|---|---|
| boss-warden.png | Causeway Warden: cathedral-tracery torso, caged cyan lamp head (weak point), bronze bell-hammer right arm, chains from shoulders, fog at feet. ~3/4 screen height. |
| boss-choir-engine.png | Choir Engine: organ pipes + coiled bellows columns in the vault arch, row of stone faces with cyan mouths (the big centre face is the core), cyan keyboard; steam from pipes. |
| boss-foundry-matron.png | Foundry Matron: riveted furnace sphere on iron legs, glowing belly door, two crane arms (hook + slag ladle pouring molten metal), flames from the top. |
| boss-keeper.png | The Keeper: gaunt bearded elder in tattered robes, cage-lantern staff with pale cyan flame, floating lanterns around the Heartlamp behind; robes dissolve into fog. Make the fight sprite human-scale (~2x Wren) with this image as the looming phase-2 projection. |

## Props / tiles / HUD
| file | rules |
|---|---|
| props-sheet.png | Lamp posts (unlit/lit), cyan tube lamps, chains, hook-ring, pipes/valve/gauge, grates, ladder, crates/barrels, rubble, ferns, round cog-lock boss door, cage door, steam vent, broken column. |
| props-wayflame-shrines.png | Wayflame: gothic stone altar niche with a brass bowl; cold = empty grey, lit = warm flame + warm light on the stone. Ability shrines: stone niches with floating relic + coloured glow (feather=dash orange, hook=grapple cyan, gauntlets=cling teal, lantern=flare white-gold). |
| tileset-causeway.png | Causeway tiles: warm stone with lit top edge, block seams, fluted columns, arches, rubble, railing, chain links. Too flat vs. user refs — add 1–2 px detail noise and darker seams when building. |
| tileset-vault.png | Vault tiles: green stone, lit floor edge, pillars, grating, ladders, cyan lamps, lattice gate, riveted plates, pipes. Same density caveat. |
| hud-mock.png | HUD layout: 5 flame icons top-left (lit orange / empty outline), ember icon + number under them, minimap top-right with brass frame + teal rooms + bright current room. Small, crisp. |

## Animation references
See `references/anim/README.md`. Sets (all 61 frames @ 12 fps, 5 s, Seedance 2.0 i2v 480p):
wren-run, wren-idle, wren-jump, wren-attack, wren-dash, wren-wallslide, husk-walk, lampmoth-flutter,
warden-attack. Each has NOTES.md (key poses, timing, secondary motion) and contact.webp.
