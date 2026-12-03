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

## Graphic rules (from Zelda GBC and Mina, phase 3)

1. **Value hierarchy.** Walkable ground is the lightest, quietest value on screen. Obstacles are mid-dark and
   outlined. The hero has the most contrast on screen. Never let the three share a value band.
2. **Saturated, contrasting hues.** Golden meadow against green foliage, blue water, and Tansy as the one
   saturated red (Mina's trick: the player is the only red thing).
3. **Flat shading: 3 colours plus black per object** (light, base, shade). No 5-step gradients.
4. **Black linework inside forms.** Trees are outlined clumps, bricks have black mortar, flagstones have
   black seams.
5. **Quiet negative space.** Two tufts per grass tile on a lattice, no decals or flecks. Detail goes to
   things you interact with.
6. **Solid shadows.** A flat dark blob under characters, never a dither.
7. **Framed HUD.** B/A item slots, counters with dim leading zeros, hearts on the right.
8. **Everything sits on the 16 px tile grid.** Every prop is a whole number of tiles and is anchored to a
   tile corner: trees are 2x2 solid blocks in tidy forest walls, reeds fill one tile, the shrine and cave are 3x2,
   the statue and pillars 1x2, the mushroom ring is a ring of mushroom tiles, and dungeon flagstones are 2x2 with
   seams on tile edges. Path edges fray inside the path tile; a grass tile is always pure grass. Only characters,
   pickups and effects move freely.
9. **The hero is 4 colours plus black and the only red thing.** Tansy is spine shade, spine light, face cream and
   scarf teal. Enemies get their own hues (blue toadstools, a violet Matriarch), pots are clay brown, autumn trees
   amber. Hearts stay red, since they're UI.
10. **Paths are flat.** Plain light earth with a grass lip; no cobbles or gravel competing with the hero.
11. **No lone pixels.** Every detail is a deliberate cluster; path edges are cleaned of isolated pixels.
12. **Ground zones.** Plain walking ground, lawn (a regular tuft lattice) in noise-shaped areas, and flower beds
    placed by design (they sway in a slow 2-frame loop).
13. **Composed flip-screens.** The fen is 4x6 screens of 16x8 tiles; the camera slides a whole screen at a time.
    Each screen has framed corners, landmarks sit mid-screen, and screens without one get a symmetric focal
    piece (a row of stumps, rocks around a flower bed, bushes flanking a bed, or a pair of trees). Bushes line
    paths in runs, reeds line water, and reed or bracken beds come in patches of one kind.
14. **3/4 depth.** Bushes, rocks, pots and stumps have a dark bottom band so they sit on the ground.
15. **Forests are one canopy.** Trees sit on one 2-tile grid; a tree with another directly south hides its trunk
    under a full crown, and the seams between touching crowns are filled with the canopy's darkest colour,
    so only the bottom row of a forest shows trunks.
16. **One tree type per screen.** About a third of the screens are autumn; seasons never mix inside a screen.
17. **Paths lead somewhere.** Every path starts or ends at a door (Tansy's burrow, the shrine forecourt, the
    cave) or crosses a screen exit; A* pays for turns, so paths run straight with square corners.
18. **Screens are rooms.** A row of 2x2 trees straddles every seam between screens, so each screen is framed
    on all sides. Exits are where a path crosses, plus 2-tile gaps placed so every screen is reachable (a
    random spanning tree over the screens, plus a few loops). A check opens walls if a chest is walled in.
19. **Cliffs are stacked rock.** Strata of offset blocks with rounded shoulders, lighter on the upper tile,
    a grass overhang on top, a contact shadow at the foot, outlined caps on open ends; mid-dark, never white.
20. **Water has shores.** A north bank shows its earth face and a dark shadow line; the other shores are a solid
    light shallow band; outer corners are rounded. Ponds under 8 tiles are filled in.
21. **Quiet dungeon floor, thick walls.** One repeated floor tile (flat fill, bevel, a centre stud). Side walls
    show a flat top and an inner brick face (lit on the west wall, shaded on the east); the south wall shows
    its top with a lit lip. No moss, specks or roots over the walls.
22. **The camera never sways.** It is locked to the screen; transitions scroll at a constant 4 px per frame
    (64 frames across, 32 down) with no easing, while the hero walks one tile in at an even pace. Screen
    quakes are a fixed vertical 1-2 px wobble, used only for heavy impacts (the boss landing or dying, a
    smashed boulder); ordinary hits use hit-stop alone. The title shows a still screen.

## Soul pass (overrides rules 1, 5, 9, 10, 15 where they conflict)

The rules above made the game clean but lifeless ("0 soul"). A second round of Higgsfield explorations
(`references/gen2/`: fen-a, fen-b, fen-c, dun-a) set the mood back to the original concept, and these win:

- **Textured olive ground.** Every world tile is unique: tufts in two greens with lit tips, dark clumps, clover,
  wildflowers and fallen leaves, all as clusters stamped from world hashes. Ground is mid olive; the hero pops
  by outline, cream face and teal scarf, not by sitting on the lightest value.
- **Worn paths.** Tan earth with a dark grass lip, packed light patches, pebbles, fallen leaves, and grass blades
  leaning in from the edge.
- **Characterful trees.** Weeping willows: a twisted dark trunk with roots and moss under an olive-gold dome
  that falls as a curtain of strands; autumn trees in rust and amber with a clumpy hem. 32x48: the crown
  overhangs the row above, so a tree to the south hides its neighbour's trunk and Tansy walks behind crowns.
  Six willow and four autumn variants (three shapes, mirrored).
- **Fen flora.** Cattails with fat brown heads and arching blades, lacy rust bracken, lily pads in flower.
- **Life.** Leaves fall from crowns and settle; dragonflies dart and hover over water; butterflies flutter over
  flower beds; fireflies blink around the shrine; a frog croaks on a lily pad; rings spread from posts.
- **Places with a story.** Tansy's burrow is a hollow stump with a round door, a lantern and mushrooms.
- **Gothic dungeon.** Checkerboard flagstones with cracks and pebbles, earthen walls, pale roots growing through
  the walls, warm light pools under lit candles.
- Red stays mostly Tansy's, but rust bracken and fallen leaves are allowed: they are the fen's autumn.

## Palette (84 colours, ramps dark to light)

Defined in `js/palette.js`; this table is the reference. Phase 3 follows the GBC / Mina graphic rules below.

| ramp | colours |
|---|---|
| ink (outline, HUD) | `#1a1014` `#33242a` |
| eggshell | `#f9e6c0` |
| stone (cobbles, cliffs, ruins) | `#2c2830` `#5c5864` `#8e8a96` `#c4c0c4` `#eeeae2` |
| grass (ochre-olive ground) | `#3a3612` `#5e7020` `#8ea42c` `#d8c868` `#ecdc8c` `#f8f0bc` |
| olive (willows, beetle) | `#16260c` `#245218` `#3e8020` `#68ac2c` `#9cd040` `#d8f080` |
| moss (bushes, tufts) | `#14321a` `#225c24` `#3a8c2c` `#6cbc40` |
| orange (autumn shrubs, bracken) | `#4a2808` `#7a4210` `#c07818` `#e8a838` `#f8d068` |
| dirt (path bed, dungeon floor) | `#4a2c18` `#8a5c34` `#bc8c58` `#dcb07c` `#f0d4a4` |
| water | `#081638` `#0e3470` `#1a5cae` `#3890d8` `#78c4f0` `#d0f0ff` |
| bark | `#2a140a` `#5a2e14` `#8a4c22` `#b87438` `#e0a058` |
| brick (dungeon walls, void) | `#0a0809` `#1e1a18` `#2e2924` `#3e372f` `#56493a` `#76644c` |
| russet (Tansy's spines) | `#4a0a12` `#8e1a1c` `#d2402a` `#f47a48` |
| cream | `#d8a070` `#fce4b8` |
| teal (scarf, slash, UI) | `#0c3a40` `#14807a` `#2ec4a8` `#a0f0d8` |
| red (hearts, caps) | `#4a1420` `#9a2c2a` `#d44630` `#f08a62` |
| gold (seeds, keys, reeds) | `#5e3c12` `#a36c34` `#e5ba5d` `#fbe9a0` |
| violet (magic, boss key) | `#2a1438` `#583072` `#9060b0` `#c8a0e0` |
| flame (candles, embers) | `#9a3412` `#d18533` `#ebcc81` `#fff2c4` |

## GBC rollout (Link's Awakening DX construction)

This supersedes the soul pass for the overworld, the HUD and the dungeon. The approved reference is references/mock/gbc-a.png, and the tile set is js/art/gbc.js.

- Ground classes (`A.ground` in world.js):
  - 0 is sand: paths, dirt, and the quiet meadow.
  - 1 is a grass patch, laid where the meadow noise is above 0.42. Plateau tops are grass too.
  - 2 is grass with flowers, used for the flower beds.
  - Patches smaller than 4 tiles are dropped, and sand holes smaller than 3 tiles are filled.
- Grass patch edges use an 8 px scallop drawn inside the tile, and inner corners are rounded. Grass treats water and cliffs as its own kind, so no sand seam shows along a bank.
- Water uses regular wave strokes on 4 frames, with a dark bank line on its land sides. Cliffs are drawn as bands separated by black lines.
- Objects come from gbc.js and each sits on whole tiles:
  - 2x2 trees with a root skirt; an autumn screen uses the same tree in fall colours.
  - round bushes, rocks, stumps, signs, fences, cattails and lily pads
  - the 3x2 thatch burrow
- The HUD is a cream bar with B[ ] and A[ ] brackets in ink, a seed counter and hearts.
- The dungeon floor is one regular peach stud tile with no noise, and the walls are red brick (P.floor and P.brick).
- Four screens are built by hand, as LA's are: Tansy's burrow (1,4), the Wick Shrine (1,3), the secret grove (0,2) and the Rootwarren mouth (3,0).
  - Each one is a pair of 16x8 layers (terrain and props) in `HAND` in world.js, applied after generation. They apply to the default world (seed 7) only.
  - Edge rows and columns stay `?`, so seam walls and exits are untouched.
  - Story props stay where the generator puts them, and each screen is composed around them.
  - Check reachability after editing a screen: every chest and door must be reachable, and the grove chest only through the cracked stone.
- Cliffs are ribbed rock: a lit lip on the top tile, then 4 px vertical ribs offset every 8 rows.
