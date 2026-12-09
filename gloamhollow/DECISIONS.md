# Decisions — Gloamhollow

- **Deliverable:** game (small side-view cinematic platformer, one level, about 90 s of play), files: `index.html`,
  `main.js`, `level.js`, `art.js`, `engine/`.
- **Budget:** 90 min; first playable by ~40 %.
- **Frame:** 400×300 (4:3, the PS1-era shape). The hero is 28 px (a face reads from 26 px), 9 % of the short side.
  Whole-number output scale. Scrolling follow camera over a 2400×304 level.
- **Input:** words only: "a PS1 *Heart of Darkness* styled platformer". Authority for the genre and mood only: a
  small kid in a huge hostile night landscape, creatures made of shadow, an energy shot, sudden death and instant
  retry, painterly layered backdrops. Subject (ours): a lamplighter kid crosses a canyon of giant stone thorns under
  a moon, kindling lanterns that burn the dark away, to light the beacon at the far end.
- **Planes:** sky (unlit: banded night gradient, stars, a moon; lightest light = moon) · far (thorn-spire ridge,
  values lifted by haze, 2–3 tones) · mid (giant leaning thorns, haze share ~0.3) · play (ground in section, back
  thorns and lantern posts; holds the darkest dark) · fore (framing ink thorns, bottom 15 % only).
- **Shapes:** ground profile from the collision grid (pits, steps, a plateau); thorns = tapered profiles that lean
  (recur → one function varied in height, width, lean); lantern crook posts ×4; beacon plinth + bowl; ledge slabs.
- **Forms:** ground = relief + an up-facing crust plane; thorns = cones (round); slabs and plinth = bevel; far ridge
  = relief.
- **Materials:** slate rock (teal-indigo ramp, grain cells 24×6 at 640 wide, streaks along thorns); lichen crust on
  the ground top (green-teal ramp); iron posts; lantern glass (warm, emissive); gloamling hide (violet ink, eyes
  emissive magenta).
- **Light:** key = moon, azimuth 120°, elevation 55°, cool blue-white, from the upper left. Fill low (night). Lamps:
  four hanging lanterns (warm, lit by the player, pools on ground and back thorns), the beacon (large warm), the
  spark bolt (cyan, small, travels). Haze per plane in teal. Bloom on emitters only.
- **Motion:** sky: star twinkle · far: cloud wisps drift · mid: none baked (parallax) · play: grass blades in one
  wind, lantern swing, motes in lamplight, gloamlings, bolts, hero with scarf · fore: parallax 1.1.
- **Palette:** ROCK 20, LICHEN 8, WARM 5, SKY 9, MOON 6, STAR 3, SHADE 6, BOLT 4, hero skin/coat/legs/hair, rock ×
  lamp mixed ramps (2×8). Accents: warm (lanterns), cyan (bolt), magenta (eyes): each small and emissive.
- **Sound:** synth placeholders (jump, land, step, whoosh for the bolt, hit, ignite, death).
- **Anchor:** none (words only); style property wanted: one pool in darkness (`dark-cave-single-warm-light`).
- **Regions to check:** sky (bands + moon, calm) · far ridge (reads as spires) · ground (rock with a lichen top,
  lit top / shaded body) · lantern pool (no rings) · hero (reads off the background, face) · gloamling (dark body,
  two eyes).
- **Out of scope:** no characters, creatures, levels, names, art or music from *Heart of Darkness* or any other
  game; one level only; no boss.
- **2026-12-09, painted art:** the backdrops, ground, props, hero and gloamlings are now Nano Banana 3 paintings cut
  into pixel atlases (see README). The engine's light, haze and palette snap still run over them. The ambient is
  raised to near neutral because the albedo carries the night itself. The hero is drawn about 34 px tall, the
  gloamlings about 20 px.
