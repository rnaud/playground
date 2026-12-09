#!/bin/zsh
# Rebuild game sprites from art/raw sheets. Run from liberation/.
set -e
uvx(){ mise x uv@0.11.20 -- uv "$@"; }
S(){ uvx run -q --with pillow --with numpy tools/slice.py "$@"; }
B(){ uvx run -q --with pillow --with numpy tools/bg.py "$@"; }
O=assets; mkdir -p $O
R=art/raw
S $R/hero_idle.jpg $O hero_idle --h 64 --ref 0 --outline --gap 2
S $R/hero_run.jpg  $O hero_run  --h 61 --ref -1 --outline --gap 2
S $R/hero_air.jpg  $O hero_air  --h 49 --ref 3 --outline --gap 2
S $R/hero_die.jpg  $O hero_die  --h 64 --ref 4 --minarea 0.005 --outline --gap 2
S $R/enemy_a.jpg   $O enemy_a   --h 58 --ref 0 --outline --gap 2
S $R/enemy_b.jpg   $O enemy_b   --h 62 --ref 0 --outline --gap 2
S $R/officer.jpg   $O officer   --h 64 --ref 0 --outline --gap 2
S $R/hostage.jpg   $O hostage   --h 56 --ref 2 --outline --gap 2
S $R/tank.jpg      $O tank      --h 140 --ref 0 --outline --gap 2
S $R/fx.jpg        $O boom      --h 72 --ref 2 --pick 0,1,2,3,4,5 --gap 2
S $R/fx.jpg        $O items     --h 24 --ref 6 --outline --pick 6,7,8,9,10,11 --gap 2
S $R/props.jpg     $O props     --h 118 --ref 3 --outline --gap 2
B $R/bg_far.jpg    $O/bg_far.png 270
B $R/bg_street.jpg $O/bg_street.png 230 --key
B $R/bg_quai.jpg   $O/bg_quai.png 230 --key
B $R/ground.jpg    $O/ground.png 140
