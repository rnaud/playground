# Bramblewick: art bible

A top-down action adventure in real pixel art. The look follows the rules Yacht Club set for Mina the
Hollower (a "next-gen Game Boy Color" game), adapted to an original world: Tansy, a hedgehog tinker, in an
autumn fen full of candles, reeds and root-choked ruins.

Generated images in `references/gen/` are **guides only**. Nothing generated ships. Every sprite is authored
pixel by pixel in `js/art/*.js` as character grids on the palette below. Tiles and props are drawn
procedurally, but only with pixel-art moves (clusters, stamps, hard bands). Never noise.

## Research summary

Sources: [Yacht Club, "The Art of the Game"](https://www.yachtclubgames.com/blog/the-art-of-the-game/),
[Lospec Mina palette](https://lospec.com/palette-list/mina-the-hollower),
[SLYNYRD Pixelblog 22: top-down sprites](https://www.slynyrd.com/blog/2019/10/21/pixelblog-22-top-down-character-sprites),
[Pedro Medeiros: shading](https://saint11.art/pixel_art_articles/article4/),
[Medeiros: anti-alias and banding](https://medium.com/pixel-grimoire/how-to-start-making-pixel-art-4-ff4bfcd2d085),
[Medeiros: colour theory](https://medium.com/pixel-grimoire/how-to-start-making-pixel-art-6-a74f562a4056),
[Nick Wozniak interview (Temple of Geek)](https://templeofgeek.com/mina-the-hollower-interview-nick-wozniak-on-pixel-art-and-game-design/).

What Mina does:
- **256x144** at 60 fps (Game Boy was 160x144). Widescreen and integer-scalable to 1080p (x7.5, so we
  letterbox to x7) and 4K (x15).
- **4 colours per 8x8 tile, counting black and transparency**, so a sprite region gets about 2 colours plus
  outline. A sprite may get more colours when it is split along the 8x8 grid (a helmet, a weapon).
- A custom **64-colour palette** of "like-colours combined into distinct gradients", i.e. ramps.
- **Eggshell** highlight instead of pure white or GB yellow; highlights vary per sprite.
- **Black HUD**.
- **Earthy, desaturated tiles; saturated sprites and interactables**, so the things you act on pop.
- Tiles get cracks, weathering and one-off edge pieces (foam between deep and shallow water) instead of a
  single repeated pattern.
- Bent rules, on purpose: 60 fps, parallax, per-row scanline effects, a little programmatic scale/rotate.
- Many directional animations; emotion through small, well-framed movement.

General pixel-art craft:
- **Hue-shift ramps**: darker steps move toward blue/purple and lose a little saturation, lighter steps
  move toward yellow. Never darken by mixing with black (mud).
- **Light from the top-left, consistently.** Shade the side facing away; no pillow shading (lit centre,
  dark rim all around).
- **Sharp transitions, no banding**: neighbouring ramp bands must not run parallel at the same width;
  stagger their edges.
- **Clean lines**: jaggies are fine when they are regular (1-1-1, 2-2-2, 1-2-1-2). Avoid lone orphan pixels
  and L-shaped doubles on outlines.
- **Clusters over noise**: texture is a few deliberate shapes (tufts, pebbles, cracks), never random
  per-pixel speckle.
- **Selective outline**: a near-black outline, which may be broken or lighter on the lit side.
- Top-down character: **4 directions** (side mirrored), head 1/3 to 1/2 of the body, 4-frame walk.
  8-way movement with 4-way art is fine (A Link to the Past does it).

## Rules for Bramblewick

| rule | value |
|---|---|
| internal resolution | 256x144, integer scale only, black letterbox |
| map tile | 16x16 (built from 8x8 colour cells) |
| HUD | black bar, 12 px, top of screen |
| hero | 16x16 frame, ~14 px tall body, 4 directions (left = mirrored right) |
| colours per sprite region | ramp of 3 + outline `k`; extra colours only for grid-split parts (scarf, needle) |
| outline | `#1a1014` on characters and props; none on ground tiles |
| highlight | eggshell `#f9e6c0`, never `#ffffff` |
| shadows | 1-colour drop shadow ellipse `#1a1014` at 50% dither (checkerboard), never alpha |
| dither | 2x2 checker / Bayer only (darkness falloff in dungeons, shadow ellipses) |
| motion | positions are floats, drawing is always on whole pixels; camera on whole pixels |
| tiles | desaturated ramps: `grass`, `dirt`, `stone`, `water`, `brick` |
| sprites | saturated ramps: `russet`, `teal`, `red`, `gold`, `violet`, `flame` |

## Palette (77 colours, ramps dark to light)

Defined in `js/palette.js`; this table is the reference. Phase 2 resampled every ramp from the Higgsfield
concepts (k-means over references/gen/*): a warm, muted autumn fen with value steps pushed apart for GB contrast.

| ramp | colours |
|---|---|
| ink (outline, HUD) | `#1a1014` `#33242a` |
| eggshell | `#f9e6c0` |
| stone (cobbles, cliffs, ruins) | `#3a3230` `#5e5448` `#877a64` `#b0a184` `#d6c8a6` |
| grass (ochre-olive ground) | `#33281a` `#574524` `#76622e` `#8f7a3c` `#ae954e` `#d0b86a` |
| olive (willows, beetle) | `#2e2a14` `#4e4a20` `#706c2a` `#949034` `#bab448` `#ddd672` |
| moss (bushes, tufts) | `#26361c` `#3f5428` `#627834` `#8ca048` |
| orange (autumn shrubs, bracken) | `#4e2412` `#84401e` `#b8622a` `#de8c3c` `#f4b85c` |
| dirt (path bed, dungeon floor) | `#2a1c14` `#47331f` `#645039` `#7f6644` `#a08a62` |
| water | `#0e1a22` `#163040` `#1e3a45` `#2f5a62` `#5d8f8a` `#a7cdbf` |
| bark | `#24160e` `#3f2a18` `#5e4026` `#7f5a36` `#a07a4c` |
| brick (dungeon walls, void) | `#0a0809` `#1e1a18` `#2e2924` `#3e372f` `#56493a` `#76644c` |
| russet (Tansy's spines) | `#3e1414` `#772822` `#a74931` `#cc6e44` |
| cream | `#c9a27a` `#f4d7b1` |
| teal (scarf, slash, UI) | `#1f3c3e` `#407371` `#5f9a92` `#9fcfbf` |
| red (hearts, caps) | `#4a1420` `#9a2c2a` `#d44630` `#f08a62` |
| gold (seeds, keys, reeds) | `#5e3c12` `#a36c34` `#e5ba5d` `#fbe9a0` |
| violet (magic, boss key) | `#2a1438` `#583072` `#9060b0` `#c8a0e0` |
| flame (candles, embers) | `#9a3412` `#d18533` `#ebcc81` `#fff2c4` |
