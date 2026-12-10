#!/bin/sh
# room.sh <id e.g. o_1_0> [wet] : paints one room over its layout guide with Nano Banana 3
cd "$(dirname "$0")/.."
id=$1; key=${2:-paint}
desc=$(node -e "const r=require('./art/guides/$id.json');console.log(r['$key']||r.paint)")
area=$(node -e "console.log(require('./art/guides/$id.json').area)")
style=style.txt; case $area in vael|aerie) style=style_vael.txt;; esac
p=$(mktemp)
cat > $p <<P
$(cat art/prompts/$style)

Paint ONE single screen of the game world, seen from straight above at a slight 3/4 angle like a classic top-down action-adventure: $desc.

The FIRST attached image is the exact layout plan of this screen: a 16 x 12 grid of tiles. Keep every shape exactly where it is in the plan and the same size: the light open areas are flat walkable ground (keep them open, calm and readable, with only small texture: ripples, pebbles, cracks, little tufts), and every coloured block is a solid obstacle painted as what the description says, filling its block. Openings at the edges of the plan stay open. The plan colours are only a code: repaint everything in the game's own palette.
The SECOND attached image is the hero sprite sheet: match its pixel size, pixel density and outline weight exactly (one hero would be about one tile wide and one and a half tiles tall). The THIRD image is the world's colour and mood reference.

No characters, no people, no creatures, no text, no letters, no labels, no user interface, no grid lines, no border or frame. The picture fills the whole canvas edge to edge.
P
ref=art/ref/desert-panels.jpg; [ "$area" = city ] && ref=art/ref/qanat-tree.jpg; [ "$area" = vael ] && ref=art/ref/vael-plain.jpg; [ "$area" = aerie ] && ref=art/ref/aerie.jpg
node tools/gen.mjs art/raw/room_${id}${2:+_$2}.png $p art/guides/$id.png art/raw/hero.png $ref --aspect 4:3; rm -f $p
