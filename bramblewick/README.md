# Bramblewick

A top-down action adventure in real pixel art. Tansy, a hedgehog tinker, must bring the stolen Wickstone back
from the Rootwarren to the Wick Shrine in the fen.

- Art rules: [docs/ART.md](docs/ART.md) (research, palette, Mina-style GBC+ constraints).
- Animation rules: [docs/ANIMATION.md](docs/ANIMATION.md) (12 principles, frame data).
- Concept guides from Higgsfield: `references/gen/` (guides only; every in-game pixel is authored in `js/art/`
  or drawn procedurally in `js/tiles.js`).

Controls: arrows / WASD to move, J / Z / Space to strike or use, K / X / Shift to roll, M to mute. A gamepad also works.

URL options: `?seed=N` (overworld seed), `?play` (skip the title), `?room=1,1` (start in a dungeon room),
`?god` (no damage).

Tools:
- `node tools/sheet.mjs out.png 6 [hero,foes,props]` renders every sprite to one upscaled PNG for review.
- `node tools/drive.mjs <url> <outdir> '<steps json>'` plays the game in headless Chrome and screenshots it.
- `tools/gen-concepts.sh` regenerates the Higgsfield concept sheets (key from `~/projects/.env`).
