# VERDIGRIS — art bible (owner: art director)

Read with `docs/DESIGN.md`. Source of truth for look = `references/user/*.png`. Approved generated guides =
`references/locked/` (index in `references/LOCKED.md`). Generated images are GUIDES for engine builders:
everything in-game is rendered procedurally as pixels at 480x270, integer-scaled, nearest-neighbour.

## 1. Global style rules

- **Density**: every large surface carries fine detail at 1–2 px scale — vertical fluting on columns,
  stone block seams every 6–10 px, pipe bands, rivets, window grids, cable lines. Flat untextured areas
  are only allowed in fog and sky. The refs never show a plain wall.
- **Scale**: Wren is ~20–24 px tall; architecture is 10–30x that. A typical screen shows Wren at
  1/12–1/14 of screen height. Doors are 2.5–4x Wren; gates and columns 8x+.
- **Value structure (all districts)**: near-black foreground silhouette band at screen bottom (3–8% of
  height, ref1 plants / ref3 pier posts) → gameplay plane (highest contrast, warm or rim-lit) → 2–4 mid
  layers stepping toward fog colour → far layer almost fog colour, very low contrast → sky/fog backlight
  (brightest region of the screen is usually a fog/sky hole BEHIND the gameplay plane).
- **Light**: few strong sources. Cold ambient (teal/green) + warm accents (sodium windows, lantern,
  stone top-light). Emissives (lamps, eyes, windows) are 1–3 px cores of near-white tint with a 1-step
  halo; add bloom in post. Light reveals texture: stone is lit from the top-left/fog side, rim-lit when
  backlit.
- **Fog**: banded, puffy clouds built from 3–4 flat value steps with ordered dithering between steps
  (ref1 bottom right). Brightest fog core is near-white mint (#c3fddc). Fog sits in front of far layers
  and behind/at the floor plane.
- **Outlines**: no black outline on environment; characters/enemies get a 1 px darkest-palette outline
  only on the side away from the light (selective outline).
- **Dithering**: 2x2 Bayer / checker only, used in fog edges, sky gradients and light falloff. Never
  noise.
- **Palette**: quantise each district to its palette (below) + Wren's palette + shared emissives. Max
  ~24 colours on screen per district.

## 2. District palettes (sampled from user refs, 5x5 averaged) and lighting

Order = darkest → brightest. Builders: use these hex values literally.

### A. The Causeway (ref1)
| role | hex |
|---|---|
| void / fg silhouette | #00080a #010a0c |
| deep shadow | #071716 #131b18 |
| stone shadow | #16221c #20261a |
| stone mid (olive-brown) | #272b21 #34372d |
| stone lit (warm) | #6e5238 #a97352 (top-lights #c08a5a) |
| far towers | #192f31 #193535 #1d383a |
| fog mid | #214447 #284b51 #425956 |
| sky hole | #285659 |
| fog bright / core | #89a692 #c3fddc |
| water | #12352d (reflections #214447) |
Lighting: cold teal backlight from a fog hole at screen centre-right; warm low sun-ish top light on
near stone (big rock outcrops are the warmest thing on screen). God-rays: very faint, 1 step lighter than
fog, diagonal from top. Lamp posts are dark iron, UNLIT here (cold lantern = story).

### B. Reliquary Gate / Undervault (ref2)
| role | hex |
|---|---|
| void | #000000 #020602 |
| darkest green | #03160a #081d10 |
| wall shadow | #0a2a18 #0d301e #113120 |
| wall mid | #10412b #184631 |
| wall lit / pillar | #1c5842 #1d5c47 |
| lit edges | #3b8972 |
| lamp halo | #27a9a1 #59bbb2 |
| lamp core | #62fefa (core white-cyan #d8fffb) |
| candle / warm accent | #ba6955 (core #ffb070) |
Lighting: no sky. Only cyan wall lamps (vertical tube lamps 3x10 px, small sconces 6x2 px) each with an
elliptical pool of light on the wall; between lamps falls to pure black. One warm candle as a lone
warm accent. Bottom 10% of screen = black under-floor void.

### C. Lantern District (ref3)
| role | hex |
|---|---|
| near silhouette | #011109 #031c16 |
| deep | #001c12 #022a1c |
| buildings near | #043b29 #093e2d #0a412f |
| buildings mid | #0e4333 #0e4e3e #125545 |
| sky / smog | #0d4a3f #1a5b4b #1d6b5a |
| smoke | #1f6f61 #2e7a68 |
| fog | #449d88 #62d5c0 #70dac6 |
| windows warm | #726f40 #e8c070 (core #fff0b0) |
| windows green | #78b277 #408458 |
| tiny red beacons | #e05040 |
Lighting: night; ambient teal smog brightens toward the BOTTOM (fog at waterline glows). Hundreds of
1–2 px windows; big arched windows glow green-yellow. Smoke plumes from chimneys drift right.

### D. Rustfall Refinery (ref4)
| role | hex |
|---|---|
| iron black | #060a09 #0d1314 #101819 |
| iron shadow | #161a1f #181d21 #20232b |
| iron mid | #272f38 #2e3844 #3d3f54 |
| iron lit (violet-grey) | #403e4e #5a5468 |
| rust | #693b49 #8a4a2a #aa534e |
| smoke | #745364 #7c586c |
| far city | #b35a64 #b75b67 |
| sky | #c8636c #d96160 #ed7672 #ff785b |
| horizon glow | #ffb08a |
| floor stone | #28312e |
| water | #3b2c40 (reflect #b35a64) |
Lighting: hot sunset BACKLIGHT; machinery is near-silhouette with warm orange-pink rim light on
right-facing edges and pipe tops. Black smoke columns. Small red status lamps (#ff4030).

### E. The Drowned Works (derived ref1+ref3)
void #020c10 · deep #06202a #0a2e36 · stone #14383c #1e4a4a · caustic light #3fa89a #7fe8d0 ·
biolum #9ffff0 · silt #2a3a30 · rust accents #5a3a2a.
Lighting: light from ABOVE only — animated caustic bands (sine-warped stripes) on surfaces, slanted
shafts fading downward; bioluminescent teal specks; strong vertical gradient dark at the bottom.

### F. The Spire / Heartlamp (derived ref4+ref1+ref3)
lower: Causeway fog palette; upper: verdigris copper #2f6a5a #4f9a80 #8fd6b8 · oxidised highlights
#bfeed8 · stone #6e5238 · sunset sky #ed7672 #ff785b #ffb08a · Heartlamp cold iron #20232b; when lit
#ffd070 #fff4c0. Lighting: vertical journey — fog-teal at the base transitioning to sunset rim light
near the crown; final room ignites full warm.

## 3. Wren (protagonist) — see locked sheets
Palette: cloak #141418 #1e1f24 #2c2d34 (rim #4a4c58) · scarf #1c5a50 #2f8a78 #4fb8a0 · leggings
#1a1c22 · boots #3a2a20 #5a4030 · brass #6a4a20 #b8803a #e0b060 · glow #ff9030 #ffb050 #fff0c0 · blade
#6a7070 #a8b0b0 #e8f0f0 · eyes #fff0c8.
Silhouette rules at 20–24 px: (1) hood is a tall point tilted back, 5–7 px above the head line;
(2) scarf tail 6–12 px streaming behind, always the most saturated colour on her; (3) lantern = 2x3 px
warm dot on the hip with a radial light; (4) cloak hem is jagged (3–4 tooth pattern), lags 1–2 frames
behind body; (5) legs dark and thin; (6) blade on chain reads as a light-grey hook arc.
Never: visible hair, large weapon, armour, bright face.

## 4. Enemies (silhouette-first; all have one readable emissive)
| enemy | size (px) | silhouette | palette / emissive | behaviour read |
|---|---|---|---|---|
| Husk | 22x18 | hunched bell-shaped rusted lamp-automaton, short legs, long forearms, lamp-head with a single eye | rusted iron #3a3f4a/#8a4a2a, eye cyan #7ff2ff | eye brightens + body crouches 3 frames before lunge |
| Lampmoth | 12x10 | moth with wide ragged wings, fat glowing abdomen | wings #2a3a38 dusty, abdomen #ffd070 warm | sine flight, wings 4-frame flap, drawn to Wren's lantern |
| Chain Sentry | 16x16 body + chain | wall/ceiling-mounted iron cage turret with a weighted spiked ball on chain | iron #20232b, eye #ff5040 (flash white before swing) | eye flash = telegraph, chain arcs 180 deg |
| Fog Wraith | 18x28 | tall tattered fog figure, no legs, long arms, hollow face | fog palette at 50% dither, eyes #c3fddc; solid only in lantern light | phases in/out with dither fade |
| Bellows Brute | 40x36 | squat furnace golem, huge bellows back, chimney head, ham fists | iron #272f38 + rust, furnace mouth #ff7030 | slam (raise 6f, hit), steam vent cloud |
| Drowned | 18x26 | slumped figure in a diving helmet, trailing weeds, slow | #14383c #1e4a4a, helmet porthole #9ffff0 | slow walk, grab |

## 5. Bosses
- **Causeway Warden** (A, ~110x140 px): colossal armoured automaton, gothic cathedral-like torso, a caged
  lamp for a head (cyan), one arm a huge bell-hammer, chains hanging from shoulders. Attacks: hammer
  slam (shockwave), chain sweep, lamp beam. Weak point: lamp head glows red when exposed.
- **Choir Engine** (B, fills the room): a pipe-organ machine built into the vault wall, organ pipes as
  turrets, bellows lungs, singing stone faces; cyan emissive keys. Attacks: sound-wave rings, pipe steam
  jets, falling stones.
- **Foundry Matron** (D, ~160x120): crane-limbed furnace on legs; long gantry arms with hooks/ladles of
  molten slag; belly furnace glow orange. Attacks: ladle pours, hook swipes, slag pools.
- **The Keeper** (F, ~40x60 human-scale but with a huge shadow): tall robed lamplighter elder with a cage
  lantern staff and a corona of hanging lanterns; cloak becomes fog. Phase 2: merges with the cold
  Heartlamp.

## 6. Props / tileset list
Iron lamp post (unlit/lit), cyan wall tube lamp, sconce, hanging chain (links 2x3 px), hook-ring
(grapple), pipes (straight, elbow, valve, gauge), grates, ladders, stone floor tiles (bridge cap with
3 px lighter top edge), column (fluted shaft, capital, base), arched doorway, iron gate with lattice,
crates, barrels, rubble, foreground plants, **Wayflame** save shrine (brass brazier on a small
gothic altar, cold = grey-teal, lit = warm flame + light radius), ability shrines (stone niche with a
floating relic + rune glow), breakable fog-veil, boss door (big round iron door, cog lock), elevator
cage, signs/banners, steam vents, water surface (2-row shimmer).

## 7. HUD
Top-left: 5 small flame icons (health; lit #ffb050/#fff0c0, empty grey #3a3f4a outline), under them an
ember icon + count in a 5x7 pixel font (#e8c070). Top-right: minimap frame (brass #b8803a 1 px border,
dark translucent #0a1414 fill, rooms as teal #2f8a78 rects, current room bright #c3fddc, Wren = warm dot).
HUD never exceeds ~10% of the screen; no gradients, pure pixel.

## 8. Locked refs & animation
Every approved image is listed with builder rules in `references/LOCKED.md`. Animation pose/timing
references (frames, contact sheets, measured metrics, NOTES) are in `references/anim/` — run, idle, jump,
3-hit attack, dash, wall slide for Wren; Husk walk+lunge; Lampmoth flutter; Warden slam.
