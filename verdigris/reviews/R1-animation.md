# R1 critique — Animation & character art

Critic: animation / character art. Date: 2026-12-02. Build: worktree `priceless-proskuriakova-cc2c01` (uncommitted R1 state).
Evidence: `reviews/shots-anim/*.png` (headless GPU shots via `tools/shot.sh`, plus PIL nearest-neighbour zooms).
Compared against: `references/locked/wren-*.png`, `enemy-lineup.png`, `boss-*.png`, `references/anim/*/contact.webp` + NOTES.md, `docs/ART.md` §3–5.

**Verdict:** the rigs work technically and the timing data matches the references. They fall short as character art.
Wren's design survives on a neutral grey card (`posesheet.png`). In real rooms it does not: the cloak turns **brown** under her
own lantern, and in bright fog **front fog washes her out**. Most action clips (dash, wall, wall-jump, hook, flare, hurt,
turn, kneel) look like slightly bent idle poses. They are not the reference poses. Enemies are mostly off-model blobs. The
Brute and the Lampmoth fail the silhouette test outright. The bosses have the best scale and staging, but their rendered
lambert gradients and the self-lighting blowouts don't look like pixel art.

## 1. Scored rubric (1–10, 10 = ship quality)

| character | silhouette (dark / bright bg) | proportions vs sheet | palette | pixel cleanliness | pose fidelity | timing / spacing | secondary motion | FX / telegraph | **overall** |
|---|---|---|---|---|---|---|---|---|---|
| **Wren** | 6 / 3 | 6 | 3 (in-game) | 4 | 4 | 7 | 4 | 5 | **4.5** |
| Husk | 5 / 5 | 3 | 5 | 5 | 3 | 6 | 3 | 6 | **4.5** |
| Lampmoth | 4 / 4 | 3 | 4 | 4 | 3 | 6 | 3 | 5 | **3.5** |
| Chain Sentry | 7 / 6 | 7 | 6 | 6 | 6 | 6 | 7 | 6 | **6.5** |
| Fog Wraith | 5 / 3 | 4 | 5 | 6 | 3 | 5 | 3 | 4 | **4** |
| Bellows Brute | 4 / 4 | 4 | 4 | 4 | 3 | 5 | 4 | 3 | **3.5** |
| Drowned | 5 / 5 | 4 | 5 | 5 | 3 | 5 | 4 | 5 | **4.5** |
| Causeway Warden | 8 / 7 | 7 | 5 | 4 | 7 | 7 | 6 | 5 | **6** |
| Choir Engine | 7 / 7 | 6 | 6 | 6 | 5 | – | 4 | 4 | **5.5** |
| Foundry Matron | 8 / 7 | 7 | 6 | 5 | 6 | 6 | 5 | 4 | **5.5** |
| The Keeper | 6 / 5 | 3 | 6 | 4 | 4 | 5 | 4 | 4 | **4.5** |

### Wren per clip (posesheet 4x vs reference frame underneath)

| clip | grade | notes (evidence) |
|---|---|---|
| idle | C | Breath and hold timing are right: 4×30 ticks = 2 s, matching NOTES. **No scarf tail is visible.** It is drawn behind the cloak and hangs down inside it. Hem teeth are 1 px spikes, not 3–4 teeth. (`posesheet.png`, `zoom-wren.png` #1) |
| run | C+ | 8 frames at 5 ticks = 12 fps, with step tags: good. The cloak flag is a speckle of orphan pixels. The scarf is a 1 px staircase. The back leg is a detached brown block (f1). Lean is about 5°; the reference is 15°. (`zoom-wren.png` #2–3) |
| turn | D | Two near-identical upright frames. The reference is a skid with a 15° back-lean and sparks. (`ps-wall.png`) |
| jump / apex / fall | D+ | **No anticipation crouch frame.** The hook arm is held rigid and horizontal like a spear for the whole airtime. The cloak never forms the inverted bell. In fall the scarf is a vertical 2 px "antenna" above the hood. (`ps-jump.png`, `zoom-wren.png` #4) |
| land | B- | The 3-tick squash reads well. Recovery to full height in about 7 ticks is OK. The cloak doesn't collapse over the feet. |
| atk1 | C- | Upright, feet together. The reference has a low wide stance: top 20–21 px, feet 10 px apart. The smear is a 1 px hairline. The chain renders as a dotted checker rod, so it reads as a spear. (`ps-atk.png` row 1) |
| atk2 | B- | The crescent smear reads. There is no torso twist, and the stance is still upright. |
| atk3 | C | The whirl arc (f2) is good. **On f3–f4 the blade and chain go through the floor line.** The reference's ground-level smear ring is missing. The follow-through crouch is not low enough: the reference top is 18.8 px. (`ps-atk.png` row 3) |
| atkUp / atkDown | B- / C | Smears are clean. In atkDown the scarf is a vertical rod. |
| dash / dashEnd | D | No 35° forward lean, and the body stays upright. The stride is a horizontal boot block. dashEnd has no braking crouch. No afterimage was visible in-game at `demo=dash&at=0.3` (`demo-dash.png`). (`ps-atk2.png`) |
| wall / wallJump | D- | No hand on the wall, no raised knee, and the scarf is a vertical stub like a horn. wallJump has no tuck ball and no mirror away from the wall. f2 is an idle pose in mid-air. (`ps-wall.png`) |
| hurt | D | Barely leans back. No flash frame and no head snap. |
| death | D | A crude horizontal tangle (the builder admits this). |
| hookThrow / swing / flare / kneel / abilityGet | D | All read as idle with ±1 px changes. The arm never leaves the hood mass. (`ps-misc.png`) |

## 2. Prioritised defect list (top 15)

Owner role is either `player` or `enemies`. Items with an engine root cause carry an "engine FYI".

1. **Wren's cloak renders warm brown in every lit room, and the scarf goes olive.** (player, engine FYI)
   - Evidence: `zoom-A1-wren.png`, `demo-lineup.png`, `zoom-lineup-L.png`. Sampled cloak pixels in A1 are #25150b, #30200f and #352515. The spec is #141418 / #1e1f24 / #2c2d34. On warm stone she disappears (`strip-wren-ingame.png` panel 4).
   - Fix: exclude Wren's own lantern light from her albedo, using a self-light mask or `lightMask` on M.CLOAK/HOOD/SCARF. Cap the diffuse response on CLOAK/HOOD to about 0.35 so they stay near-black with only a cool rim (#4a4c58). Give M.SCARF a 0.15 emissive floor so #2f8a78 stays her most saturated colour (ART §3 rule 2).

2. **In bright fog, front fog and bloom wipe out character silhouettes.** (player + enemies, engine FYI)
   - Evidence: `demo-run.png`, `strip-wren-ingame.png` panel 1, `zoom-lineup-R.png` (Wrens at x≈800–1000 turn pale grey-teal under a dither checker), `demo-hook.png` (Wren swallowed by the cloud).
   - Fix: draw entities after the `front` fog layer, or clamp front-fog alpha to ≤25% inside the entity mask. Add a contextual 1 px #060609 full outline that switches on when backdrop luminance is >0.45 at the sprite. This is the standard way to keep the user-ref "dark figure against glowing fog" read.

3. **Scarf tail is broken in nearly every clip.** (player)
   - Evidence: `zoom-wren.png`, `ps-jump.png` fall, `ps-atk2.png` atkDown, `ps-wall.png`.
   - What's wrong: in idle/stand it is invisible, because `paintWren` step 1 draws it behind the cloak and the tail hangs inside the cloak's outline. In run it is a 1 px staircase with gaps. In fall, atkDown and wall it is a straight vertical 2 px rod above the hood.
   - Fix:
     - Paint tail segments that fall outside the cloak mask after the cloak.
     - Make the strand 9×1.6 px instead of 7×1.6, so the tail is at least 12 px long.
     - Draw it 2 px wide for the first 5 points and 1 px for the last 3, with a frayed 2-pixel tip in #1c5a50.
     - Clamp the tail direction to at least 35° away from straight up, so it streams back and up instead of standing up.
     - In idle, bias the rest angle so the tip sits at x −5…−7 and y ≈ 8 (wren-idle NOTES).

4. **Combo attacks lack weight: upright stance, hairline smears, and a chain that reads as a spear.** (player)
   - Evidence: `ps-atk.png`.
   - Fix:
     - atk1 f1–f2: drop the hip 3 px, spread the feet to 10 px, and lean the torso 10° forward.
     - Smear: 3 px thick at mid-arc, tapering to 1 px at both ends. Draw one frame in #ffffff, one in #a8e8f0, then clear (per NOTES).
     - atk2: twist the torso, so the hood turns 1 px back on f0.
     - Chain: alternate #6a7070/#a8b0b0 two-pixel links with a 1 px sag instead of the white/grey checker dots.
     - Blade tip: a 3×4 crescent in #e8f0f0/#a8b0b0, not a blob.

5. **atk3 blade and chain go below the floor (f3 and f4), and the finisher has no ground smear.** (player)
   - Evidence: `ps-atk.png` row 3, cells 3–4.
   - Fix: clamp the blade and chain to y ≤ footY − 1. Replace the vertical drop with the reference's low sweep: a horizontal ground-level smear ellipse about 30×4 px in front, plus a fading floor ring over 3 frames. Hold the follow-through crouch at top 19 px for the full 6 ticks.

6. **Jump has no anticipation, a rigid hook arm, and no cloak bell.** (player)
   - Evidence: `ps-jump.png`.
   - Fix:
     - Insert a 2–3 tick squat before takeoff: top 18 px, cloak spread −8…+8. Then 1 stretch frame: top 25 px, 12 px wide.
     - Let the hook arm hang and run the blade on its pendulum during jump, apex and fall. Today it points straight forward for about 0.6 s.
     - Apex: spread the hem to −13…+15 px with the teeth pointing down and out.
     - Fall: the hem points up and the lantern rises 2 px relative to the hip (NOTES f026–030).

7. **Wall slide and wall jump are off-reference and unreadable.** (player)
   - Evidence: `ps-wall.png` against the reference row underneath.
   - Fix:
     - Slide: the near hand is a 2×2 glove on the wall at head height. Brace the front boot on the wall at 1/3 height and draw the back knee up 4 px. Lift the hem and scarf up and away from the wall. Add 1 px of horizontal jitter every 4 ticks, and 2–3 grey specks at the hand and boot every 5 ticks.
     - wallJump: f0 kick with arms out; f1–f2 a tuck ball of about 14×14 with the cloak wrapped round it. Mirror the sprite away from the wall from f0.

8. **Dash, dashEnd and turn have no lean or skid, and the ember trail isn't visible in-game.** (player)
   - Evidence: `ps-atk2.png`, `ps-wall.png` turn, `demo-dash.png`.
   - Fix:
     - Dash: rotate the torso and hood 30–35° forward. Lower the top to 19 px. Long stride, with the back leg straight behind as a 1 px-wide diagonal, not a boot block. Scarf and hem dead horizontal back to −12 px.
     - dashEnd: front-foot brace with a 3–5 px spark spray, then a crouch at top 19 px.
     - Turn: a 15° back-lean skid frame plus 3 dust pixels.
     - Check that the ember afterimages (50/33/16%) and the floor flame actually render in rooms. None appeared at `demo=dash&at=0.3`.

9. **Action and reaction poses read as idle: hookThrow, swing, flare, hurt, kneel, abilityGet, death.** (player)
   - Evidence: `ps-misc.png`, `ps-wall.png` hurt and death.
   - Fix: the throwing arm must break the hood outline.
     - hookThrow: 2-tick wind-up with the arm back, then the arm extended 45° up and forward with a 1 px chain line drawn to the ring.
     - flare: lantern raised above the hood tip on a straight arm, with 1 frame of #fff0c0 ring flash (radius 10).
     - hurt: 1 frame white silhouette, hood snapped back 2 px, body squashed 1 px, then the knockback pose with the arms flung back.
     - kneel: one knee at the ground, top 16 px, head bowed 1 px.
     - abilityGet: both arms up with the relic above.
     - death: buckle (top 18) → knees (top 14) → slump forward with the lantern rolling 3 px away and dimming. No tangle.

10. **Wren's pixels are dirty: orphan outline pixels, 1 px hem spikes, and a jaggy hood.** (player)
    - Evidence: `zoom-wren.png` (single black outline pixels floating at the hem tips and back edge, speckled cloak flag in run), `ps-dark-idle-row.png`.
    - Fix: add a post-pass on the PixelCanvas.
      - Delete M.OUT pixels with fewer than 2 orthogonal body neighbours.
      - Delete single body pixels that have no orthogonal body neighbour.
      - Give hem teeth a 2 px base and limit them to 3–4 per side (ART rule 4).
      - Snap the hood's diagonal edges to consistent 1:1 or 2:1 steps with no 1-2-1-3 runs.
      - Lantern: a 3×4 block, with a #b8803a cap row, #6a4a20 side frame pixels, a 1×2 #fff0c0/#ff9030 core, and a 1 px chain to the belt. Today it reads as a solid orange 2×5 bar (`zoom-wren.png`).

11. **Bellows Brute reads as a rounded rock pile, and its raise telegraph blows out into an orange-white blob.** (enemies)
    - Evidence: `zoom-enemies-R.png`, `strip-brute.png` panels 2–3.
    - Fix:
      - Separate the masses with 1 px #0e1216 gaps: chimney head, barrel torso with grille, 2 ham fists of about 9×8 px hanging below the hips, and legs 6 px wide.
      - Replace the random orange rust noise with rust confined to plate edges and rivet rows (#8a4a2a, 1–2 px).
      - Bellows: a pleated back with 3–4 horizontal folds, not orange tabs.
      - Telegraph: fists above the head for 6 frames (ART). Pulse the grille emissive instead of raising the point-light intensity. Exclude the Brute's own grille light from its albedo, or cap it at 0.4, so the form survives.
      - Slam steam: a dithered fog crescent like the Warden's, not loose 3 px white squares.

12. **Lampmoth: wings vanish on the edge-on frame, and the body is a 16 px diagonal "corn cob".** (enemies)
    - Evidence: `zoom-enemies-L.png`, `strip-lampmoth.png` panel 6.
    - Fix:
      - Keep to 12×10. Abdomen 5×3, horizontal, #ffd070 with #b07a30 segment stripes, never rotated off the 0/45° grid.
      - Wings #2a3a38 with a 1 px #4a5a54 leading edge and 2 dark #18221f spots.
      - The mid-stroke frame shows the wings as a 1 px line spanning ±7 px rather than nothing.
      - 3 flap frames at 12 fps (NOTES). Antennae as 2 px forked feathers.
      - Exclude its own light from the wings so they don't go pale olive.

13. **Husk, Drowned and Wraith are off-model.** (enemies)
    - Evidence: `zoom-enemies-L.png`, `zoom-enemies-R.png`, `strip-sentry-wraith-drowned.png`.
    - Husk is a dark lump with a cone and no readable claw arms or legs.
    - Drowned reads as a turtle with a face: two "eyes" plus a shell pack.
    - Wraith is an opaque teal squid with no long arms and no 50% dither.
    - Fix:
      - Husk: forearms 2 px thick reaching knee height, with 3-pixel claws in #8a4a2a. Legs 2 px. One round 4×4 porthole ring with a 2×2 #7ff2ff core. Head hangs ahead of the shoulders, with the torso pitched 20° forward (NOTES). Telegraph crouch at −25% height for at least 0.35 s.
      - Drowned: one 5×5 brass ring porthole (#8a6a3a ring, #9ffff0 core, cross bars), a helmet dome 9 px wide, a coat with 3–4 dangling 1 px weed strands that swing, and arms reaching forward.
      - Wraith: 18×28, with a body checker-dithered at 50% outside lantern light. Two long arms at 2 px tapering to 1 px, with 3-pixel claws. A dissolving tail of 3 tapering tongues instead of 6 tentacles. Eyes #c3fddc.

14. **Boss rendering: lambert gradients, self-light blowouts, weak floor telegraphs.** (enemies)
    - Evidence: `strip-warden-slam.png`, `bosses0.png`, `boss-matron-pour.png`.
    - Warden: smooth gradients on the limbs and torso look like a low-poly render. The impact flare whites out the whole torso (panel 5). The red weak-point light tints the **entire** boss red (panel 6), so the "hit the head" cue is lost. No floor shockwave crescents are visible.
    - Matron: the slag pour is a 1 px straight laser line, and the smoke is 4 px black squares.
    - Fix:
      - Quantise boss Painter ramps to at most 4 hard bands per material, with no per-pixel gradient.
      - Clamp lamp-flare bloom to the cage.
      - Red weak-point light: radius ≤24 px, intensity ≤0.4. Make the cage emissive carry the red.
      - Warden slam: a 2-frame drop with a 4 px smear on the bell arc. Two dithered fog crescents travelling ±160 px/s along the floor (NOTES).
      - Matron pour: a 3–5 px wobbling stream (#ffd070 core, #ff7030 edges, 1 px sine wobble) with drip pixels and a splash crown.
      - Smoke: dithered puffs, not squares.

15. **Character scale is unvalidated, and the Keeper is mis-scaled and reads as a giant Wren.** (enemies + player)
    - Evidence: `lineup.png`, `boss-keeper-sweep.png`, `strip-*.png`. Both `lineup.html` and `test.html` use a placeholder brown stick player of about 22 px. **The real Wren rig never appears next to an enemy**, so nobody has checked the Husk ≈1.3x, Brute ≈2.5x and Drowned ≈1.1x ratios.
    - Keeper: about 87 px including lanterns, which is ≈3.5x Wren. The spec is about 60 px / ≈2x. With hood, cloak and cage lantern it shares Wren's silhouette, and its fog tail is a hard checker rectangle.
    - Fix:
      - Have `lineup.html` and the enemy harness import `paintWren` (or the Wren entity) as the scale bar.
      - Keeper: scale down to ≈56–60 px. Give it a gaunt bearded profile (a beard wedge out of the hood at 3–4 px), a tall staff above the head, and a stooped posture so it doesn't mirror Wren. Replace the rectangular dither tail with 3–4 tapering fog tongues whose dither density falls off over 10 px.

### Also noted (below the cut)
- Pixel crispness in-game is soft because of the sub-pixel camera upscale. Character edges blur by about half a pixel (`zoom-lineup-L.png`), against the user refs' crisp clusters. Snap entity draw positions to whole pixels, or apply the sub-pixel offset only to background layers. (engine, player)
- Hit-flash bloom: Husk death/hit produces a white bloom ball about 30 px wide that hides both actors (`strip-husk.png` panel 6). Clamp the flash colour below the bloom threshold, or flash at #e8f0f0 with no emissive. (enemies)
- Death debris uses uniform 3 px white squares (`strip-brute.png`, `strip-warden-slam.png` panel 5). Use 1–2 px chunks in the enemy's own palette with a rotation-free 3-frame fade. (enemies)
- Sentry is the best enemy, but its eye is a white square at rest in the lineup. ART says #ff5040 red at rest and white only during the telegraph flash. (enemies)
- Choir faces read as cartoon "grinning heads" with teeth. The reference has stone faces with cyan mouths. Cut the teeth rows down to one cyan slit. The bellows columns read as brown tree roots, so add ribbed folds. (enemies)
- On a dark background Wren survives only through the hood rim. Add a rim on the cloak's back edge too, in #4a4c58, at 1 px spacing on alternate rows (`ps-dark-idle-row.png`). (player)

## 3. What's good (keep)
- Clip timing data matches the reference NOTES: idle 2 s breath, run 12 fps with 2 bobs per loop, attack frame data 3/4/10, and land squash.
- Warden slam staging: a clear wind-up, overhead hold and planted window. Boss scale is right (Warden ≈145 px ≈ 54% of the screen; Matron ≈140 px).
- Sentry chain verlet and ball read well. Lamp-head halos and emissive eyes give each enemy one strong emissive, per ART.
- The atk2, atkUp and atkDown crescent smears are clean, readable shapes.
