#!/bin/zsh
# Rebuild Gloamhollow's sprites and backdrops from art/raw sheets. Run from gloamhollow/.
set -e
uvx(){ mise x uv@0.11.20 -- uv "$@"; }
S(){ uvx run -q --with pillow --with numpy tools/slice.py "$@"; }
B(){ uvx run -q --with pillow --with numpy tools/bg.py "$@"; }
O=assets; R=art/raw; N=art/normals; mkdir -p $O $N
A(){ uvx run -q --with pillow --with numpy tools/align.py "$@"; }
# generated normal maps (art/prompts/normals.txt), fitted onto their paintings
A $R/props.jpg  $R/props_n.jpg  $N/props.png --key
A $R/bg_mid.jpg $R/bg_mid_n.jpg $N/bg_mid.png --key
A $R/bg_far.jpg $R/bg_far_n.jpg $N/bg_far.png --key
A $R/ground.jpg $R/ground_n.jpg $N/ground.png --min 0.2
A $R/thorns.jpg $R/thorns_n.jpg $N/thorns.png --key
A $R/bg_mid2.jpg $R/bg_mid2_n.jpg $N/bg_mid2.png --key
A $R/bg_mid3.jpg $R/bg_mid3_n.jpg $N/bg_mid3.png --key
# the figures (art/prompts/normals_figure.txt): every frame of the kid and the gloamlings
for f in hero_run8 hero_climb hero_acts hero_hurt; do A $R/$f.jpg $R/${f}_n.jpg $N/$f.png --key; done
for f in gloam gloam_rise gloam_melt; do A $R/$f.jpg $R/${f}_n.jpg $N/$f.png --key green; done
S $R/hero_acts.jpg $O hero_acts --normals $N/hero_acts.png --h 34 --ref 0 --outline --gap 0 --row --splitwide --colors 64 --sat 1.2
S $R/hero_run8.jpg $O hero_run8 --normals $N/hero_run8.png --h 34 --ref 2 --outline --gap 0 --row --splitwide --colors 64 --sat 1.2
S $R/hero_climb.jpg $O hero_climb --normals $N/hero_climb.png --h 35 --ref 1 --outline --gap 0 --row --splitwide --colors 64 --sat 1.2
S $R/gloam_rise.jpg $O gloam_rise --normals $N/gloam_rise.png --h 20 --ref 5 --outline --gap 1 --row --splitwide --key green --colors 24 --minarea 0.002
S $R/gloam_melt.jpg $O gloam_melt --normals $N/gloam_melt.png --h 20 --ref 1 --outline --gap 1 --row --splitwide --key green --colors 24 --minarea 0.002
S $R/hero_hurt.jpg $O hero_hurt --normals $N/hero_hurt.png --h 34 --ref 1 --outline --gap 0 --row --splitwide --colors 64 --sat 1.2 --anchor bottom
S $R/gloam.jpg     $O gloam --normals $N/gloam.png     --h 20 --ref 0 --outline --gap 2 --row --key green --colors 24 --minarea 0.004
S $R/props.jpg     $O post --normals $N/props.png      --h 50 --ref 0 --outline --gap 2 --row --colors 24 --pick 0
S $R/props.jpg     $O plinth --normals $N/props.png    --h 40 --ref 2 --outline --gap 2 --row --colors 32 --pick 2
S $R/props.jpg     $O wall --normals $N/props.png      --h 54 --ref 3 --outline --gap 2 --row --colors 32 --pick 3
S $R/props.jpg     $O lantern   --h 13 --ref 1 --outline --gap 2 --row --colors 16 --pick 1
S $R/props.jpg     $O slab      --h 11 --ref 4 --outline --gap 2 --row --colors 24 --pick 4
B $R/bg_sky.jpg    $O/bg_sky.png 301 --colors 96 --smooth 2
B $R/bg_far.jpg    $O/bg_far.png 301 --key --colors 32 --normals $N/bg_far.png
B $R/bg_mid.jpg    $O/bg_mid.png 300 --key --colors 40 --normals $N/bg_mid.png
S $R/thorns.jpg    $O thorns_l --normals $N/thorns.png --h 136 --ref 4 --outline --gap 2 --row --colors 40
S $R/thorns.jpg    $O thorns_s --normals $N/thorns.png --h 68 --ref 4 --outline --gap 2 --row --colors 32
B $R/bg_mid2.jpg   $O/bg_mid2.png 300 --key --colors 40 --normals $N/bg_mid2.png
B $R/bg_mid3.jpg   $O/bg_mid3.png 300 --key --colors 40 --normals $N/bg_mid3.png
B $R/ground.jpg    $O/ground.png 84 --colors 32 --normals $N/ground.png
uvx run -q --with pillow --with numpy tools/palette.py $O 120 --own bg_sky:16  # (palette.py skips the *_n.png maps)
uvx run -q --with pillow --with numpy tools/mist.py $R/mist.jpg $O 260   # the drifting mist banks (density)
