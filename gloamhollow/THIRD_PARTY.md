# Notes on sources for Gloamhollow

## pixelcore

`engine/` is a copy of the pixelcore engine (v0.1.0, MIT licence) from
[xikhar/pixelcore](https://github.com/xikhar/pixelcore), scaffolded with its
`new-project` script. The game was built following that repository's skill:
the frame spec in `DECISIONS.md`, a plane stack, surfaces as shape × form ×
material, computed light, and its capture and check scripts. `main.js`,
`art.js` and `level.js` are ours.

## Inspiration

The brief was "a PS1 *Heart of Darkness* styled platformer". Only the genre and
mood were taken: a small figure in a large hostile night landscape, creatures
made of shadow, an energy shot, one-touch death with a quick retry. The hero,
the gloamlings, the thorn canyon, the lantern mechanic, the level, the name and
every pixel are original; nothing from that game (or any other) is used.

## Generated art

The painted sprites and backdrops in `art/` and `assets/` were generated with Nano Banana 3 (Google Gemini) from
the original prompts in `art/prompts/`, then sliced and palette-reduced by `tools/`.
