#!/bin/bash
# Concept sheets for Bramblewick on Higgsfield (GPT Image 2.5 Sunburst). Guides only: in-game sprites are
# authored pixel by pixel in js/art/*.js on the palette in docs/ART.md.
cd "$(dirname "$0")/.."
STYLE="Original game concept art. Pixel art in the spirit of a modern Game Boy Color+ action adventure: 3/4 top-down view, crisp hard pixels with no anti-aliasing, no gradients, no blur, 8x8 tile grid, every sprite limited to 3 colours plus a near-black outline, a cream eggshell highlight instead of white, earthy desaturated ground tiles with saturated characters that pop. No text, no logos, no watermark, no UI."
gen() { # name aspect prompt
  node tools/hf.mjs marketing-studio/image/sunburst "$(node -e 'console.log(JSON.stringify({prompt:process.argv[1],resolution:"2k",aspect_ratio:process.argv[2],quality:"high",enhance_prompt:false}))' "$3 $STYLE" "$2")" "references/gen/$1.png" &
}
#gen hero-sheet 16:9 "Character model sheet of Tansy, a small young hedgehog tinker hero: round body, warm russet-brown spines with cream tips, cream face and belly, big dark eyes, a short teal scarf, a leather satchel strap, holding a long sewing-needle sword. Show exactly four views in one row on a flat magenta background: facing down toward the viewer, facing right in profile, facing up away from the viewer, and curled into a spiky rolling ball. Each view about 16 pixels wide and 24 pixels tall, scaled up big with hard square pixels."
#gen overworld 16:9 "One single game screen, 256x144 pixels scaled up: a mossy fen meadow in late autumn, tall reeds, crooked willow trees with round crowns casting soft hard-edged shadows, a stone path, a small pond with lily pads, mushroom rings, a ruined candle shrine, a tiny hedgehog hero in a teal scarf near the centre. Seen from a 3/4 top-down angle like a classic overworld."
gen dungeon 16:9 "One single game screen, 256x144 pixels scaled up: inside a root-choked underground dungeon room, dark brick walls with tree roots, a black floor border, flickering wax candles on iron stands, a cracked boulder, spike floor tiles, a locked door at the top, a treasure chest, a tiny hedgehog hero in a teal scarf. Seen from a 3/4 top-down angle."
gen enemies 16:9 "Enemy lineup sheet on a flat magenta background, five original small monsters in a row facing the viewer, 3/4 top-down: a hopping toadstool mushroom with angry eyes, a wax candle ghost with a flame head, a beetle knight with a shell shield, a fat bog slug leaving slime, a moth bat with dusty wings. Each about 16 to 24 pixels tall, scaled up with hard square pixels."
wait
