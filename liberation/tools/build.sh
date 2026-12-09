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
S $R/enemy_b.jpg   $O enemy_b   --h 62 --ref 0 --outline --gap 2 --normals art/normals_al/raw/enemy_b.png
S $R/officer.jpg   $O officer   --h 64 --ref 0 --outline --gap 2 --normals art/normals_al/raw/officer.png
S $R/hostage.jpg   $O hostage   --h 56 --ref 2 --outline --gap 2 --normals art/normals_al/raw/hostage.png
S $R/tank.jpg      $O tank      --h 140 --ref 0 --outline --gap 2 --normals art/normals_al/raw/tank.png
S $R/fx.jpg        $O boom      --h 72 --ref 2 --pick 0,1,2,3,4,5 --gap 2
S $R/fx.jpg        $O items     --h 24 --ref 6 --outline --pick 6,7,8,9,10,11 --gap 2
S $R/props.jpg     $O props     --h 118 --ref 3 --outline --gap 2 --normals art/normals_al/raw/props.png
B $R/bg_far.jpg    $O/bg_far.png 270
B $R/bg_street.jpg $O/bg_street.png 212 --key --normals art/normals_al/raw/bg_street.png
B $R/bg_quai.jpg   $O/bg_quai.png 212 --key --normals art/normals_al/raw/bg_quai.png
B $R/ground.jpg    $O/ground.png 140
S $R/hero_run8.jpg $O hero_run8 --h 62 --ref 0 --outline --gap 2 --row --pick 0,1,2,4,5,6
S $R/enemy_run.jpg $O enemy_run --h 55 --ref 0 --outline --gap 2 --row --normals art/normals_al/raw/enemy_run.png
S $R/fx_small.jpg  $O muzzle    --h 13 --ref 1 --pick 0,1,2,3 --bands 70
S $R/fx_small.jpg  $O impact    --h 16 --ref 7 --pick 4,5,6,7,8 --bands 70
S $R/fx_small.jpg  $O dust      --h 18 --ref 11 --pick 9,10,11,12,13 --bands 70
S $R/fx_boom.jpg   $O boom2     --h 78 --ref 3 --pick 0,1,2,3,4,5,6,7 --bands 70 --cols 8,5
S $R/fx_boom.jpg   $O smoke     --h 26 --ref 10 --pick 8,9,10,11,12 --bands 70 --cols 8,5
B $R/ground2.jpg   $O/ground2.png 70 --crop 0,0.56 --normals art/normals_al/raw/ground2.png
# normal maps: node tools/normals.mjs, then tools/align_normals.py -> art/normals_al (each --normals writes <name>_n.png)
# frame-by-frame sets (tools/jobs.mjs -> art/frames/<set>/*.png)
F(){ uvx run -q --with pillow --with numpy tools/frames.py "$@"; }
F art/frames/lucien   lucien   --h 64 --outline --normals art/normals_al/frames/lucien
F art/frames/josette  josette  --h 64 --outline --normals art/normals_al/frames/josette
# held-weapon variants (tools/weapons.mjs), at exactly the heroes' scale
F art/frames/lucien_heavy lucien_heavy --h 64 --outline --scale-from assets/lucien.json --normals art/normals_al/frames/lucien_heavy
F art/frames/lucien_shotgun lucien_shotgun --h 64 --outline --scale-from assets/lucien.json --normals art/normals_al/frames/lucien_shotgun
F art/frames/lucien_rocket lucien_rocket --h 64 --outline --scale-from assets/lucien.json --normals art/normals_al/frames/lucien_rocket
F art/frames/josette_heavy josette_heavy --h 64 --outline --scale-from assets/josette.json --normals art/normals_al/frames/josette_heavy
F art/frames/josette_shotgun josette_shotgun --h 64 --outline --scale-from assets/josette.json --normals art/normals_al/frames/josette_shotgun
F art/frames/josette_rocket josette_rocket --h 64 --outline --scale-from assets/josette.json --normals art/normals_al/frames/josette_rocket
F art/frames/soldier  soldier  --h 58 --outline --normals art/normals_al/frames/soldier
F art/frames/sidecar  sidecar  --w 110 --anchor canvas --outline --normals art/normals_al/frames/sidecar
F art/frames/truck    truck    --w 170 --anchor canvas --outline --normals art/normals_al/frames/truck
F art/frames/traction traction --w 120 --anchor canvas --outline --normals art/normals_al/frames/traction
F art/frames/traction_empty traction_empty --w 120 --anchor canvas --outline --normals art/normals_al/frames/traction_empty
F art/frames/draisine draisine --w 200 --anchor canvas --outline --normals art/normals_al/frames/draisine
D=art/frames/sheets
S $D/destructibles.png $O destr --h 120 --ref 3 --outline --gap 2 --row --normals art/normals_al/frames/sheets/destructibles.png
S $D/items2.png    $O items2    --h 24 --ref 0 --outline --gap 2 --row
S $D/fire.png      $O fire      --h 26 --ref 0 --bands 40 --pick 0,1,2,3,4,5,6,7,8,9
S $D/portraits.png $O portraits --h 26 --ref 0 --outline --gap 2 --row
B $D/title.png     $O/title.png 270
B $D/metro_bg.png  $O/metro_bg.png 212 --normals art/normals_al/frames/sheets/metro_bg.png
B $D/metro_ground.png $O/metro_ground.png 70 --crop 0.28,0.95 --normals art/normals_al/frames/sheets/metro_ground.png
