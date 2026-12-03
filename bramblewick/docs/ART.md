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
| outline | `#120d1a` on characters and props; none on ground tiles |
| highlight | eggshell `#f2e6c4`, never `#ffffff` |
| shadows | 1-colour drop shadow ellipse `#120d1a` at 50% dither (checkerboard), never alpha |
| dither | 2x2 checker / Bayer only (darkness falloff in dungeons, shadow ellipses) |
| motion | positions are floats, drawing is always on whole pixels; camera on whole pixels |
| tiles | desaturated ramps: `grass`, `dirt`, `stone`, `water`, `brick` |
| sprites | saturated ramps: `russet`, `teal`, `red`, `gold`, `violet`, `flame` |

## Palette (60 colours, ramps dark to light)

Defined in `js/palette.js`; this table is the reference.

| ramp | colours |
|---|---|
| ink (outline, HUD) | `#120d1a` `#2a2238` |
| stone | `#3c364c` `#5e5870` `#8a8498` `#b8b2c0` |
| eggshell | `#f2e6c4` |
| grass (tiles) | `#1d2b26` `#2d4532` `#466236` `#6a8040` `#93a052` `#bcc070` |
| moss (deep) | `#152428` `#223c3a` |
| dirt (tiles) | `#3a2826` `#5a4030` `#82623c` `#ac8c58` `#d2b882` |
| water | `#121c38` `#1c3858` `#2a5e7c` `#46909c` `#86c8bc` |
| bark | `#2a1a20` `#48302a` `#6e4a34` `#94704a` |
| brick (dungeon) | `#17131f` `#262236` `#3a3650` `#56526c` `#7a7690` |
| russet (Tansy) | `#5e2420` `#9c4a2a` `#d0844a` `#f0b878` |
| cream | `#c89870` `#f0d4a4` |
| teal (scarf, UI) | `#0e4248` `#1a7c74` `#3ec0a0` `#9ef0c8` |
| red (hearts, caps) | `#40102a` `#901c38` `#d8404a` `#ff8c78` |
| gold (seeds, keys) | `#5e3c12` `#b8841e` `#f0cc48` `#fff0a0` |
| violet (magic, wisps) | `#24123c` `#542a78` `#9058c0` `#cca0f0` |
| flame (candles) | `#a83c18` `#ec7c20` `#ffc450` `#fff2b0` |
| leaf (saturated foliage accents) | `#1e4c2c` `#2f7a34` `#5aa838` `#a0d050` |
