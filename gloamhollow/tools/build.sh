#!/bin/zsh
# Rebuild Gloamhollow's sprites and backdrops from art/raw sheets. Run from gloamhollow/.
set -e
uvx(){ mise x uv@0.11.20 -- uv "$@"; }
S(){ uvx run -q --with pillow --with numpy tools/slice.py "$@"; }
B(){ uvx run -q --with pillow --with numpy tools/bg.py "$@"; }
O=assets; R=art/raw; mkdir -p $O
S $R/hero_acts.jpg $O hero_acts --h 34 --ref 0 --outline --gap 0 --row --splitwide --colors 64 --sat 1.2
S $R/hero_run8.jpg $O hero_run8 --h 34 --ref 2 --outline --gap 0 --row --splitwide --colors 64 --sat 1.2
S $R/hero_climb.jpg $O hero_climb --h 35 --ref 1 --outline --gap 0 --row --splitwide --colors 64 --sat 1.2
S $R/gloam.jpg     $O gloam     --h 20 --ref 0 --outline --gap 2 --row --key green --colors 24 --minarea 0.004
S $R/props.jpg     $O post      --h 50 --ref 0 --outline --gap 2 --row --colors 24 --pick 0
S $R/props.jpg     $O plinth    --h 40 --ref 2 --outline --gap 2 --row --colors 32 --pick 2
S $R/props.jpg     $O wall      --h 54 --ref 3 --outline --gap 2 --row --colors 32 --pick 3
S $R/props.jpg     $O slab      --h 11 --ref 4 --outline --gap 2 --row --colors 24 --pick 4
B $R/bg_sky.jpg    $O/bg_sky.png 301 --colors 48
B $R/bg_far.jpg    $O/bg_far.png 301 --key --colors 32
B $R/bg_mid.jpg    $O/bg_mid.png 300 --key --colors 40
B $R/ground.jpg    $O/ground.png 84 --colors 32
uvx run -q --with pillow --with numpy tools/palette.py $O 120
