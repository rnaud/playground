# R2 re-review — Animation & character art

Critic: animation / character art. Date: 2026-12-02. Compared with `reviews/R1-animation.md`.

Evidence is in `reviews/shots-anim-r2/`:
- posesheets: `ps-*.png`, `zoom-wren.png`
- harness: `lineup.png`, `bosses0/1.png`, `zoom-enemies-*.png`
- **real rooms**: `room-*.png` and `contact-rooms.png` (`&warp=3`); `fight-*.png`, `contact-fights.png` and `contact-bossfights.png` (spawned next to each boss with `&x=&y=&warp=5..11`); zooms `z-*.png`
- in-game Wren demos: `strip-wren-ingame.png`, `demo-*-*.png`

Note for the lead: `&warp=6` from the default spawn does **not** reach any boss. In every arena Wren is still at the door and the boss is off-camera (`contact-bosses.png`). To film the fights I used `&x=<near boss>&y=<floor>`.

**Verdict:** a large step up. Wren now holds as a dark cool figure in warm rooms. The combo has weight. Enemies and bosses have hard ramps and proper scale. Two things still dominate what you actually see in rooms:
- **Front fog still paints over every character.** This was R1 #2, and it is not fixed because draw order belongs to systems.
- **The new scarf is a rigid straight pole.** It points down through the floor or straight up like an antenna in about half the clips, and the same shape shows in-game.

Enemies also have no rim or outline. In the dark districts (C, E) they melt into the background.

## 1. R1 items — verification

| # | R1 item | status | evidence / remark |
|---|---|---|---|
| 1 | Cloak goes brown in lit rooms | **FIXED** | Cool dark grey in A2, D2 and C2 (`z-A2.png`, `z-D2.png`, `z-C2.png`). The scarf is the most saturated colour again. |
| 2 | Front fog / bloom washes out silhouettes | **NOT FIXED** (systems) | `z-A2.png`, `z-warden-wren.png` (A6), `strip-wren-ingame.png` run panel. The cloak turns teal-grey under a checker dither, and the new outline is fogged too. |
| 3 | Scarf tail broken | **PARTIAL, with a regression** | It is visible in idle and run now. But segment clamps of ≥35° and ≥30° turn it into a straight 13 px rod. In jump f0–f1, wallJump, land f0–f1 and hurt f1–f2 it runs **down below the feet through the floor line** like a walking stick. In fall, atkDown and wall it is a straight antenna up and back. It also does this in-game (`z-keeper.png`). (`ps-jump.png`, `ps-wall.png`, `ps-atk2.png`) |
| 4 | Combo has no weight | **FIXED** | Low wide stance, tapered white→#a8e8f0 smears, two-tone chain links (`ps-atk.png`). |
| 5 | atk3 blade goes through the floor | **FIXED / partial** | Clamped. But the ground smear on f4 (and in-game) is a 1 px **dotted checker line** that reads as a rope, not a smear (`ps-atk.png` atk3 f4, `strip-wren-ingame.png` panel 1). |
| 6 | Jump has no anticipation | **FIXED / partial** | 2-tick squat plus a stretch frame, and the hook hangs. Apex and fall still form a horizontal wedge behind her, not the reference's inverted bell. |
| 7 | Wall / wallJump | **PARTIAL** | The glove, braced boot and knee exist but don't read at 1x. wallJump f2 is still near-upright with no visible tuck ball (`ps-wall.png`). |
| 8 | Dash / turn / afterimage | **PARTIAL** | The body pitches forward, but the **hood stays vertical**. The afterimages are now dithered and render as **yellow checkerboard tiles** instead of ember flame (`strip-wren-ingame.png` panel 2). |
| 9 | Action poses read as idle | **PARTIAL** | flare (hoist and ring), hurt (white frame) and death (buckle → slump, lantern rolls) are good. hookThrow still shows no arm. kneel is only ~2 px lower. In abilityGet the relic reads but the arms don't (`ps-misc.png`). |
| 10 | Dirty pixels | **FIXED / new style issue** | Orphans are gone and the 3×4 lantern is good. New problems: (a) the full 1 px black outline on every edge breaks the ART "selective outline" rule and doesn't match the enemies; (b) the back-edge rim on alternate rows reads as a dotted stipple; (c) the hook blade now reads as a closed "O" ring, not a crescent (`zoom-wren.png`). |
| 11 | Brute is a blob | **PARTIAL** | Head, chimney, fists and legs are separated, and the grille-pulse telegraph works (`zoom-enemies-R.png`, `z-D2.png`). The torso is still an undifferentiated lump (the builder admits this). The bellows are still jagged tabs. |
| 12 | Lampmoth | **PARTIAL** | The wings never vanish now. The wing is one pale smooth oval with no ragged edge and no spots, and the abdomen is tiny. It reads as a housefly or cicada (`zoom-enemies-L.png`). |
| 13 | Husk / Drowned / Wraith off-model | **PARTIAL** | Husk: good bell helmet and porthole, but the arms still don't read at 1x. Drowned: helmet and hose are good, but the **two portholes read as frog eyes**. Wraith: long arm, but a pointed hood plus 2 white dot eyes makes it a **Wren clone**, and its dither is faint. |
| 14 | Boss rendering | **MOSTLY FIXED** | Faceted stepped shading, contained flashes, no full-body red tint. Remaining: the Choir ring telegraph is a sparse 1 px dotted arc plus loose 4 px squares (`z-choir.png`). |
| 15 | Scale unvalidated / Keeper | **FIXED / partial** | The harness uses the real Wren. Measured in rooms: Wren ≈27 px, Husk ≈34 (1.27x ✓), Brute ≈48 (1.8x ✓ by ART), Keeper ≈2x ✓, Warden ≈145 px ✓. The Keeper has a pale face and the staff lantern is above its head. Its hooded silhouette still echoes Wren. |
| – | Also noted in R1: hit-flash bloom ball, white debris squares, Sentry eye, Choir teeth | **FIXED** | Palette-swap flash, shard debris, dark eye at rest, slit masks. |
| – | Also noted in R1: soft sub-pixel upscale | **PARTIAL** (systems) | Integer-fit backbuffer is done. Character edges in rooms are still slightly soft at the camera's sub-pixel offsets. |

## 2. Updated scores (R1 → R2)

| character | R1 | **R2** | main remaining drag |
|---|---|---|---|
| **Wren** | 4.5 | **6** | fog over her, rigid scarf pole, hood never pitches, checker FX |
| Husk | 4.5 | **5.5** | arms unreadable, low value in dark rooms |
| Lampmoth | 3.5 | **5** | fly-like single oval wing, tiny abdomen |
| Chain Sentry | 6.5 | **7** | fine |
| Fog Wraith | 4 | **5** | Wren-clone hood and eyes, faint dither |
| Bellows Brute | 3.5 | **5** | torso and bellows blob |
| Drowned | 4.5 | **5.5** | two-porthole frog face, low contrast in E2 |
| Causeway Warden | 6 | **7** | lamp head lost against the A6 rose window |
| Choir Engine | 5.5 | **6.5** | weak ring telegraph, root-like bellows |
| Foundry Matron | 5.5 | **6.5** | silhouette merges with the D6 furnace arch and dark red walls |
| The Keeper | 4.5 | **6** | hooded silhouette echoes Wren, purple on dark sphere |

## 3. Remaining defects — prioritised (top 12)

1. **Front fog still paints over characters in real rooms.** (owner: systems; impacts player + enemies)
   - Evidence: `z-A2.png`, `z-warden-wren.png`, `strip-wren-ingame.png` (run).
   - Fix: render entities (player, enemies, bosses, smears) after the `front` fog layer, or multiply front-fog alpha by `(1 − 0.75·entityMask)` in the composite. Without this, R2's outline and cloak fixes are invisible in A-district fog, which is the game's signature look.

2. **The scarf has become a rigid straight pole, and goes through the floor.** (player)
   - Evidence: `ps-jump.png` jump f0–f1 and land f0–f1, `ps-wall.png` wallJump and hurt, `ps-atk2.png` atkDown, `z-keeper.png`.
   - Fix:
     - Drop the hard angle clamps. They produce the straight diagonals.
     - Clamp the tail **endpoint** instead: never below hip height (y ≥ hipY − 2 before the frayed tip) and never past straight up.
     - Add bend stiffness so consecutive segments differ by ≤25°, giving a curve, not a line.
     - When `vy < 0` (rising), push the tail back and up (wind term −vy·0.5) instead of letting gravity drag it below the feet. The jump reference has the scarf "flying up and back".
     - In idle, let the last 3 points curl 1 px forward.

3. **Enemies have no value separation in dark rooms.** (enemies)
   - Evidence: `z-C2.png` (Husk is dark green on dark green), `z-E2.png` (Drowned), `z-keeper.png` (purple Keeper on the dark sphere).
   - Fix: give every enemy and boss a 1 px rim on the edge facing the strongest backlight, using the room's `meta.rim` colour (or the fog colour lifted 30%). Alternatively, reuse Wren's contextual outline rule: a #060609 outline only where backdrop luminance is >0.35, and a 1 px lightened rim where it is <0.15. Keep it selective, as ART says.

4. **Dithered FX read as checkerboards.** (player)
   - Evidence: `strip-wren-ingame.png` panels 1–2.
   - Dash afterimages are yellow 50% checker tiles. The atk3 ground smear is a 1 px dotted line.
   - Fix: draw afterimages as **solid** silhouettes in the ember palette (#ff7030 / #ffb050 / #fff0c0), with fade expressed by shrinking and eroding the silhouette 1 px per ghost plus 2–3 flame tongues at the feet, not by dithering. Draw the ground smear as a solid 2 px line tapering to 1 px, white then #a8e8f0 then clear, like the other smears.

5. **The hood never pitches with the body, and run legs are hidden.** (player)
   - Evidence: `ps-move.png` run, `ps-atk2.png` dash, `zoom-wren.png`.
   - The hood stays bolt-upright while the cloak flags horizontally, so run and dash read as a gliding wedge. 1–2 px of boot peeks out (the builder admits short legs).
   - Fix: rotate the hood with the torso (run 12–15°, dash 30°, atk1 10°) about the neck pivot, with the tip trailing.
   - Run: shorten the front hem by 2 px so that on contact and passing frames the front leg shows 4–5 px of dark #1a1c22 leg plus the boot. Give the back leg a 1 px-wide diagonal, not a boot block.

6. **hookThrow, kneel and abilityGet still read as idle.** (player)
   - Evidence: `ps-misc.png`.
   - Fix:
     - hookThrow: the throwing arm must be a 2 px-wide sleeve clearly outside the cloak outline, at 45° up-forward, with the chain drawn to the ring. Give it 1 wind-up frame with the arm cocked behind the hood.
     - kneel: one knee on the ground, top ≤17 px, hood bowed 1 px forward, lantern set down beside her.
     - abilityGet: both sleeves raised in a V above the hood with the hands at the relic, and a 1-frame body stretch.

7. **Wall slide and wall jump still don't read at 1x.** (player)
   - Evidence: `ps-wall.png`.
   - Fix:
     - Make the wall glove 2×3 with a 1 px sleeve, so it reaches the wall plane every frame. The hood faces the wall.
     - wallJump f1–f2: a true tuck. The silhouette is a ≤14×14 ball, knees at the chest, the cloak wrapped round it, and the sprite mirrored away from the wall.
     - Add a 2–3 px dust puff at the kick foot on f0.

8. **Outline style: the full black outline clashes with the selective rule; the rim is a dotted stipple; the hook reads as a ring.** (player)
   - Evidence: `zoom-wren.png`.
   - Fix:
     - Outline only the edges away from the light, plus the contextual bright-backdrop case from item 1, so Wren matches the enemies.
     - Make the back rim a continuous 1 px run of #4a4c58 on the cloak edge facing the light, not alternate rows.
     - Make the hook an open 3×4 crescent with the gap toward the chain (#e8f0f0 edge, #a8b0b0 body), never a closed loop.

9. **Wren, Wraith and Keeper share one silhouette: pointed hood plus two dot eyes.** (enemies)
   - Evidence: `zoom-enemies-L.png`, `z-keeper.png`, `bosses1.png`.
   - Fix:
     - Wraith (per `enemy-fogwraith.png` and the lineup): a rounded, flame-wisp head with 3 upward wisps instead of a pointed hood. Eyes as 2×1 slanted #c3fddc slits. Body clearly 50% Bayer-dithered outside lantern light. Arms longer than the body, with 3-pixel claws.
     - Keeper: a blunt round hood, a 4–5 px pale beard wedge, a stoop, and the staff taller than the head. Lift the robe one value step (#3a3450 → #4a4462) and give it a cool rim so it separates from the F4 sphere.

10. **The Brute's torso and bellows are still a lump.** (enemies)
    - Evidence: `zoom-enemies-R.png`, `z-D2.png`.
    - Fix:
      - Barrel torso with 2 horizontal riveted bands (#3a4450 highlight row and #141a20 seam row) and a 1 px dark gap from the arms.
      - Bellows on the back: 4 accordion pleats, each a 2 px light row over a 1 px dark row, that compress and expand 1 px with the vent cycle.
      - Rust only along band edges.

11. **Lampmoth, Drowned and Husk have detail issues.** (enemies)
    - Evidence: `zoom-enemies-L.png`, `zoom-enemies-R.png`, `z-C2.png`, `z-E2.png`.
    - Fix:
      - Lampmoth: two overlapping wings (fore and hind) with a ragged trailing edge (2–3 notches), 2 dark spots and a 1 px light leading edge. A fat abdomen of 5×3 to 6×3 that protrudes past the wings (#ffd070 with #b07a30 stripes). Feathered antennae.
      - Drowned: one front porthole of 4×4 with a cross bar (#9ffff0). Show the side porthole as a dark brass ring with no glow, so it isn't a second eye.
      - Husk: forearms 2 px thick in a lighter rust (#8a4a2a) hanging to knee height, separated from the torso by a 1 px dark gap, with claws as 3 bright pixels.

12. **Boss staging against room art, and the Choir telegraph.** (enemies + district builders)
    - Evidence: `contact-bossfights.png`, `z-choir.png`.
    - A6: the Warden's cyan lamp head (the weak point) sits right in front of the bright cyan rose window, so the weak-point read is lost.
    - D6: the Matron's lower body sits in front of the glowing furnace arch, so the arch's bars read as a grinning mouth on the boss, and its dark brown merges with the dark red walls.
    - B5: the ring attack is a sparse 1 px dotted arc.
    - Fix:
      - A6: move the rose window off the Warden's head line (or dim it to the fog value while the boss is alive).
      - D6: shift the Matron's spawn x so the furnace arch is not behind it, and give it the rim from item 3.
      - Choir rings: a solid 2 px arc with a 1 px #a8f0e8 leading edge and a dithered trailing band, expanding at a constant rate. Give the mouth a 0.4 s glow-up as the telegraph before each ring.

### Minor / lower priority
- Foreground rubble props in the A test room hide Wren during the wall and hurt demos (`strip-wren-ingame.png` panels 4 and 8). This is level dressing.
- Apex and fall cloak: aim for the reference's inverted bell, with the hem teeth spread −13…+15 px around the body, not a single back flag.
- Warden limbs are still tube-like. Add 1 px plate seams every 6–8 px on the forearms and shins.
