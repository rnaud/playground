# VERDIGRIS — design bible (v1, owner: lead)

Source of truth for look: the 4 user references in `references/user/` (ref1 causeway, ref2 vault gate,
ref3 lantern city, ref4 rust sunset). Locked generated references go in `references/locked/` with
`references/LOCKED.md` describing each. Anything new must be generated *from* locked refs.

IMPORTANT originality rule: the figure in the user refs (spiky blond hair, black outfit, giant sword) reads
as a specific existing character. Our protagonist is ORIGINAL (below). Copy the refs' art style, palette,
lighting and architecture, never that character.

## Pitch
A 2D pixel-art metroidvania in a drowned gothic-industrial city wrapped in verdigris fog. Colossal
oxidised towers, chain-hung bridges, cyan service lamps, warm sodium windows, rust sunsets above the smog.

## Story
The city of Verdigris was built around the **Heartlamp**, a furnace at the crown of the **Spire** that
burned back the fog. The Heartlamp went dark; the fog rose, the lower city drowned, and the
lamp-automatons that tended the streets turned on anyone carrying flame.
**Wren**, the last apprentice lamplighter, wakes on the Causeway with a cold lantern and a hooked
chain-blade. She climbs through the districts, relighting **Wayflames** (save points), taking back the
tools of the old Lamplighters' Guild, to rekindle the Heartlamp — and learns the Keeper snuffed it on
purpose, because the flame was burning the people who fed it.

## Protagonist — Wren (original)
Small (in-game ~20 px tall at 1x internal res), slim, deep-hooded charcoal cloak with a frayed hem that
trails in motion, long **teal scarf** (secondary motion, catches wind), copper-brass lantern on the left
hip that is a real light source (warm 2400K glow, flickers), hooked chain-blade (short curved blade on a
chain — slashes and later grapples). Face mostly shadowed by hood; two tiny pale eye glints.
Silhouette must read at 20 px: hood point, scarf tail, lantern dot of light.

## Abilities (gates)
1. Start: run, jump (variable height, coyote time, jump buffer), 3-hit chain-blade combo, lantern glow.
2. **Ember Dash** (beat Causeway Warden) — air/ground dash with afterimage trail, crosses gaps/steam.
3. **Hook Chain** (Lantern District) — grapple to brass hook-rings; swing.
4. **Cling Gauntlets** (Foundry) — wall slide / wall jump.
5. **Flare** (Rustfall) — lantern burst: lights dark rooms (dynamic light radius up), stuns moths, burns
   fog-veils that block passages.
6. **Updraft / double jump** (Vault) — rising on lantern heat.
Health: 5 masks (flames) upgradable; Embers = currency dropped by enemies.

## Districts (interconnected, each with its own lighting environment)
| # | District | Ref | Lighting | Key palette |
|---|---|---|---|---|
| A | **The Causeway** (start) | ref1 | cold teal fog backlight, warm stone foreground, lamp posts, god-rays through fog | teal #2f6a66, fog #8fd6c8, stone #9a7a52, shadow #141c1e |
| B | **Reliquary Gate / Undervault** | ref2 | dim green interior, cyan wall lamps (emissive), small warm candle; heavy darkness between lamps | #0f2a26, #2f7a66, cyan #7ff2ff |
| C | **Lantern District** | ref3 | night city, many warm sodium windows, teal smog, distant tower silhouettes, smoke plumes, bridges | #0e2420, #3aa38a, warm #e8c070 |
| D | **Rustfall Refinery** | ref4 | sunset backlight, red-orange sky, dark iron machinery, smoke columns, rim light on pipes | sky #f08060→#c04848, iron #3a3f4a, rust #8a4a2a |
| E | **The Drowned Works** (connector, under the water) | ref1/3 | submerged, caustic light shafts, bioluminescent teal | |
| F | **The Spire / Heartlamp** (end) | all | climbs from fog into sunset; final room ignites warm | |

World is one grid of rooms (each room = multiple 480x270 screens), doors between rooms, a minimap.
Target: ~25–35 rooms total, 3 bosses + final boss.

## Enemies (original)
- **Husk** — hunched lamp-automaton, rusted shell, single cyan eye lamp (light source). Patrols, lunges.
- **Lampmoth** — fluttering moth with glowing abdomen; swarms toward light; sine flight.
- **Chain Sentry** — wall/ceiling turret that swings a weighted chain; telegraphs with eye flash.
- **Fog Wraith** — semi-transparent fog figure, only fully visible in lantern light; phases.
- **Bellows Brute** — heavy furnace golem; slam + steam vent (Rustfall).
- **Drowned** — slow submerged figure (Drowned Works).
Bosses: **Causeway Warden** (giant armoured automaton with lamp-head, A), **The Choir Engine** (organ
machine in B), **Foundry Matron** (crane-limbed furnace, D), **The Keeper** (final, F).

## Visual rules (from refs)
- Low internal resolution (480x270), integer-scaled, nearest; NO smoothing. Pixel-art everything.
- Strong atmospheric depth: 4–7 parallax layers; far layers lower contrast and tinted to fog colour.
- Large architectural masses with fine vertical detail (columns, pipes, ribs), chains hanging.
- Fog: volumetric-looking bands, bright where backlit; soft dithered clouds of steam.
- Silhouetted near-foreground (dark plants/rubble at bottom of screen, ref1).
- Characters small relative to architecture (giant scale!).
- Lighting: few strong light sources; warm vs cold contrast; emissive windows/lamps with bloom.
- Limited palette per district; dithered gradients; colour quantised in post.

## Gameplay feel targets
Responsive platforming (accel ~0.08s to top speed, jump apex hang, fall gravity x1.6, coyote 100 ms,
buffer 120 ms), hit-stop on hits (60 ms), screen shake, knockback, i-frames, camera lookahead + room
bounds + smooth deadzone, room transitions with brief fade.
