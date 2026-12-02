# R1 gameplay-feel review (critic: gameplay feel)

Date 2026-12-02. Build: working tree served at http://localhost:8140/verdigris/ (main.js md5 9c443b62...).
Scope: Wren controller, combat, enemies, Warden boss, camera, transitions, death loop, and the critical path
A1 -> A6. I did not edit any game code.

## How this was measured

- Harness: `reviews/harness/feel.html` + `feel.js`. It imports the real `game/main.js`, stops the rAF loop and
  steps `__verdigris.update(1/60)` with scripted inputs. It also injects a 60x17 "Feel Lab" room (`ROOMS.feel`):
  flat floor, a 3-tile-deep 8-wide pit, a 4-wide wall shaft, a spike strip, a hook ring and an optional enemy.
  Results print into `<pre id=out>`. To read them:
  `chrome --headless=new --use-angle=metal --virtual-time-budget=20000 --dump-dom "http://localhost:8140/verdigris/reviews/harness/feel.html?room=A5_warden_vestibule&shot=1&fresh=1&test=<name>"`
  Tests: `jump run coyote buffer dash wall hook combo combodist husk iframes hurt pogo tele camera door death path warden wgeo rooms`.
  Add `&abilities=dash|cling|hook`, `&enemy=husk&ex=300&wx=400`, `&god=1`, `&mode=mash|space|idle`.
- Screenshots: `reviews/harness/shots/*.png` (made with `tools/shot.sh`, warp-scripted).
- All frame counts are at 60 Hz. "px" means world px (480x270 view, 16 px tiles).

## Measured numbers vs. research §8

| Metric | Measured | Spec (research §8) | Verdict |
|---|---|---|---|
| Full jump height / apex / airtime | **51 px / 23 f (0.38 s) / 43 f (0.72 s)** | 52 px / 0.36 s / ~0.64 s | OK |
| Variable jump (hold 1,2,4,8,12,20 f) | 13, 17, 23, 34, 42, 50 px | min ~15 px | OK, a good wide range |
| Running jump reach | 86 px (5.4 tiles) | ~77 px | OK (generous) |
| Ground accel 0->120 / stop / slide | 5 f / 3 f / 2 px | 0.08 s / 0.05 s | OK, crisp |
| Turn-around +120 -> -120 | 7 f | | OK |
| Air accel 0->120 | 7 f | x0.7 | OK |
| Coyote | jump works when tapped 0-4 f after the first airborne frame, fails at 5 f | 6 f | Slightly short (off-by-one, see #19) |
| Jump buffer | 8 f before landing (held through landing) | 7 f | OK |
| Buffered tap (released before landing) | jumps, but only a **13 px hop** | | Feels like an eaten jump (#18) |
| Holding jump through landing | no auto-rejump | | OK |
| Ember Dash | 11 f moving + 2 f freeze, **67 px**, exit 120, dy 1 px in air, 1 air dash, cancels atk1 at 4 f | 64 px, 2 f freeze | OK |
| Wall slide / wall jump | slide 60 px/s; wall jump vx 150 / vy 270, lock 9 f; **same-wall climb gains ~38 px per jump** | 60; 150/270/0.15 s | OK. The same-wall climb is generous |
| Hook | throw attaches in 7 f at ~108 px; swing pump to 272 px/s, 160 px arc; release carries 115 px/s | 120 px, ±50° | OK |
| Combo cadence (mash) | atk1@0 atk2@10 atk3@20 atk1@39; 4 dmg per 39 f ≈ **6.1 dmg/s** | HK ≈ 2.4 hits/s | Far too high (#2) |
| Combo vs a real Husk | hit 1 lands, **atk2 + atk3 whiff** (gap 16 -> 32 px after hit 1) | 3-hit chain | Broken (#3) |
| Attack while running | vx 120 -> 42 within 4 f, stays at 42 | | Sluggish (#13) |
| Hurt knockback | **dx 5 px, dy 11 px**; control back at 22 f | (160,-140) ≈ 30 px | Broken (#5) |
| I-frames | damage at 0, 1.2, 2.4, 3.5 s while overlapping a Husk | 1.0 s + 10 f stop | OK |
| Pogo on spikes | vy -247, no damage, dash refreshed | 260 | OK |
| Telegraphs | Husk crouch 0.42 s, Lampmoth aim 0.38 s, Sentry flash 0.45 s; Warden slam 1.10 s, sweep 0.55 s, beam 0.60 s | ≥0.3 s / bosses 0.4-0.8 s | OK |
| Door transition | sim frozen **6 f**, fade out 0.1 s / in 0.17 s, vx 120 and airborne vy kept | 0.12/0.18 | Excellent |
| Death -> control | **2.6 s**; lost embers dropped at last safe spot; respawn at lit Wayflame | | OK |
| Camera, running | player sits at screen x **228/480**, so only **12 px** of effective lookahead | 40 px | Weak (#7) |
| Camera, 4-frame tap after facing left | camera pans **31.7 px** | no whip | Bad (#8) |
| Camera, A3 fall 368 px | player reaches screen y 190/270 (70 % down) | look-down 40 px | Weak (#9) |
| Critical path A1->A6 | hold-right + jump bot: **41 s, 2 hits taken, 0 deaths, never stuck** | | No challenge (#6) |
| Warden, hug + mash bot | **killed in 16 s of fight, 0 damage taken** (2 runs: 15.8 s, 16.2 s) | 60-90 s | Broken (#1) |
| Warden, "correct" spacing bot (keeps 70 px, punishes only openings) | killed in 33 s, **10 hits taken** | | Inverted risk (#1) |

## Scored rubric (1-10; 10 = Celeste / Hollow Knight / Ori level)

| Area | Score | Why |
|---|---|---|
| Core movement (run / jump / air) | **8** | The numbers match research almost exactly. Variable jump is excellent and coyote/buffer exist and work. Missing: landing-edge forgiveness, and buffered taps give a mini-hop. |
| Ember Dash | **7** | Right distance, freeze and cancel. You can't jump out of a dash. Afterimages work. |
| Cling / wall jump | **7** | Correct numbers and stick. The same-wall climb is very generous (38 px per kick). |
| Hook / swing | **6** | Attach and pump feel fine. The reach budget (120 px from centre-4) contradicts WORLD.md's "7 tiles horizontal AND 8 rows up". The C5 first ring is 132 px from its ledge, so you must jump before hooking. |
| Player combat | **4** | Startup/active/recovery data are correct, but knockback + recoil push targets out of reach, so the 3-hit combo whiffs. Mash DPS is 2.5x HK. The finisher has no extra knockback (kind mismatch). Running swings are planted. |
| Getting hurt / hazards | **4** | I-frames are fine. Knockback is cancelled by decel (5 px). Hazard respawn puts you back on the pit lip with no fade. Systems' fade respawn is dead code for spikes and water. |
| Regular enemies | **7** | Clear telegraphs and recovery windows, and 2-frame flash + sparks. Contact damage is always on, which is fair (same as HK). |
| Warden boss | **3** | Gorgeous, and the telegraph timing is good, but you can stand at its feet and mash it to death in 16 s untouched. The weak-point multiplier is dead code, the "sweep" goes overhead, phase 1 has dead air, and there is no boss camera. |
| Camera | **6** | Snap on doors and room clamp are right, and the vertical platform snap works. Lookahead is eaten by the deadzone and smoothing lag, facing flips whip the camera, fall look-down is weak, and there are no camera zones. |
| Room transitions | **8** | A 6-frame freeze with momentum kept is HK quality. A 0.25 s door cooldown pins you against an invisible edge when you turn back. |
| Death / respawn loop | **7** | 2.6 s with lost-ember recovery. The A5 -> A6 runback is ~4 s (good). |
| Level flow A1 -> A6 | **4** | A trivial bot clears it. A3 (2x2) and A4 are crossed along their floors, and the scaffolds and ledges are optional. Pace is 5 rooms of walking right. |
| **Overall** | **5.5** | Strong controller foundation. Combat feel and the first boss need a real balance and geometry pass before R2. |

---

## Prioritised defects

Each item lists evidence, owner (docs/CONTRACTS.md role) and an exact fix.

### P0: breaks the game's core loop

**1. Warden can be killed in 16 s with zero risk by hugging its feet, while correct spacing gets you hit 10 times.**
- Evidence: `feel.html?...&test=warden&mode=mash` gives `DEAD@18.2` (fight 1.6 -> 18.2 s), `WREN dmg taken 0`. A second run gave 18.5 s and 0 damage. `&mode=space` (stays 70 px out, attacks only in recover/weak) gives a 33 s kill with 10 hits taken (sweep x4, slam x5, beam x1). `&mode=idle` takes a hit every ~3.4 s.
- Causes, all in `game/enemies/warden.js`:
  (a) The `sweep` arc is `swing(POSES.low, POSES.sweepEnd, f, 1)`. `dir=1` with a1 < a0 adds 2π, so the hammer travels **up and over the head** (146° -> 403°) instead of low across the floor. Nothing hits a player standing at the Warden's feet.
  (b) `slam` plants at `POSES.plant` = 80 px forward, so the hammer box spans 60-100 px from the centre, which is 30-70 px past the body edge.
  (c) The contact box is only the middle 40 px of the 60 px body (`b.x+10 .. b.w-20`, lower half), so the feet zone is safe.
  (d) `damageMult` doubles damage on the **whole body** for 1.3 s after every slam.
- Owner: **enemies**.
- Fix:
  - Make the sweep go through the floor arc: `swing(POSES.low, POSES.sweepEnd, f, -1)`, and keep the hammer box low (`by-10 .. by+10`).
  - Add an anti-hug move with weight 3 when `P.adx < 50`: a "stomp" with a 0.45 s telegraph that spawns 2 short shockwaves (life 0.4 s) from the feet.
  - Widen the contact box to the full body width below the waist.
  - Apply `weakOpen` x2 **only** to the head box (see #4), not to the body.
  - Raise HP so a skilled player needs 50-60 s, or 40 HP if #2 lands.

**2. Mash DPS is ~6 dmg/s (2.5x Hollow Knight), and the stagger rule (10 hits / 6 s) triggers every ~2 s.**
- Evidence: `test=combo`: mashing every 3 f gives swing starts `0:atk1 10:atk2 20:atk3 39:atk1 49:atk2 59:atk3`, which is 4 dmg per 39 f. The chain opens 8 f before the end of every clip (`a.chainOpen = ticks >= total - 8`), so 10 of atk1's 17 frames are skipped. The Warden goes 40 -> 25 HP between 5.0 s and 6.7 s in the mash log.
- Owner: **player** (cadence) + **enemies** (stagger threshold).
- Fix:
  - In `updateAttack`, open the chain window only after the active frames plus 4 f of recovery: `a.chainOpen = ticks >= activeEnd + 4`, i.e. atk1/atk2 at tick 11 and atk3 at tick 14.
  - Add a 6 f lockout after atk3 before atk1 can restart.
  - Target ~3.2 swings/s (HK quick-slash ~4).
  - In `boss.js`, raise the stagger rule to `hitTimes.length >= 14` within 5 s, and don't stagger during `recover` (it already is a punish window).

**3. The 3-hit combo whiffs on normal enemies: knockback + recoil push the target out of blade reach after hit 1.**
- Evidence: `test=combodist&enemy=husk&ex=300&god=1` gives `0:atk1:gap16 3:HIT->2:gap18 13:atk2:gap32 23:atk3:gap32 42:atk1:gap32 52:atk2:gap18 55:HIT->1`. atk2 reaches 23 px from the feet centre (19 px from the body edge) and atk3 reaches 29 px (25 px from the edge). The enemy is at 32 px. `test=husk`: killing one 3-HP Husk takes 98 f with only 2 connecting hits.
- Owner: **enemies** (`base.js` knockback) + **player** (recoil).
- Fix:
  - `Enemy.hit`: light knockback 120 -> **60 px/s** with `kbT` 0.08 s; keep 220 + 80 up for the finisher.
  - Wren: apply `recoil` only on the finisher, on kills, or when the target has `cfg.kb === 0` (bosses/armoured); otherwise use a 1-frame 30 px/s nudge.
  - Give atk2/atk3 a 4 px forward step on their first active frame (`frame.step: 4` -> `ph.moveX(b, 4*F)`).

**4. The Warden's head weak point (x3) is dead code and can't be reached from the floor.**
- Evidence: `test=wgeo` prints `damageMult(slash, undefined) during weak 2`, and `with weak box 3`. Wren calls `e.hit(box.damage, this.feet.x, box.kind)` without the 4th `box` argument (`wren.js` resolveHits), and Boss/Enemy never pass the overlapped hurtbox. Geometry: head box y 70-100; Wren's full jump + up-slash tops out at y=120 from the floor (feet 208 -> apex 156 -> slash -36). It is only reachable from the y=160 perches, and only when the Warden happens to stand under one.
- Owner: **player** (pass the hurtbox) + **enemies** (geometry).
- Fix:
  - In `Wren.resolveHits`, find the overlapped hurtbox `r` and call `e.hit(box.damage, this.feet.x, box.kind, r)`. Make `Warden.damageMult` read `box.weak` from that hurtbox.
  - In `slam`'s weak window, set `this.kneel = 1` (head drops 10 px). Also lower the head box during the weak window to `hy-6 .. hy+24` (reachable at y≈112 with a jump + up-slash), or make the planted hammer a 2-tile standable platform for 1.3 s (classic HK "climb the arm").

**5. Hurt knockback is cancelled by deceleration: 5 px instead of ~30 px.**
- Evidence: `test=hurt` gives per-frame (dx, dy) `... -2,2 -4,4 -5,6 -5,7 ... -5,11 ... -5,0`. `hurt()` sets `vx = ±160`, but `updateNormal` runs with `ax = 0` while `hurtT > 0`, which applies `K.decel*K.air` = 1680 px/s² and zeroes vx in ~6 f.
- Owner: **player**.
- Fix: in `updateNormal`, skip the horizontal accel/decel branch while `this.hurtT > 0` (like `recoilT`): `if (this.hurtT > 0) { /* keep knockback vx */ } else if (this.recoilT > 0) ...`. Optionally apply 0.92/f drag so the knockback ends at ~30-35 px.

### P1: significantly worse than reference games

**6. The critical path A1 -> A6 needs no skill: a hold-right bot reaches the boss in 41 s.**
- Evidence: `test=path` gives `A1 13.4s hpLost=1 | A2 4.1s | A3 11s hpLost=1 | A4 10.1s | A5 4.1s | end A6 t=41 hp=3 deaths=0`. The bot only holds right, jumps at walls/gaps and swings at enemies within 34 px.
- Cause: A3 (2x2) enters at W rows 27-29 and exits at E rows 27-29 on the same floor row 30. A4 enters and exits on floor row 13. The only platforming on the path is the A1 3-tile span and the outcrop steps.
- Owner: **rooms** (tools/world/rooms.py layouts; WORLD.md).
- Fix:
  - A3: move the E exit to the right-hand scaffold top (e.g. E door rows 12-14 with a one-way perch at x55-58 y15), so the player climbs the 5 one-way planks past the 2 Lampmoths.
  - A4: put the E door at rows 4-6 behind the P0 -> P1 -> L1 climb (shard ledge on the way, Sentry sweeping the climb).
  - A1: add one 4-tile gap over water before the Husk.
  - Target 60-90 s with 1-3 hits taken for an average player.

**7. Lookahead is mostly eaten by the deadzone and smoothing lag: 12 px effective instead of 40.**
- Evidence: `test=camera` gives player screen x while running right `100,118,...,217,225,228,228,...`, settling at 228 of 480 (12 px behind centre). `engine/camera.js` puts the deadzone around `tx + w/2 - look` (40 - 12 = 28 px) and λx=7 adds a 120/7 ≈ 17 px lag.
- Owner: **systems** (engine/camera.js).
- Fix:
  - Drive lookahead from velocity: `want = clamp(vx * 0.35, -56, 56)` (λ 3).
  - Apply the deadzone to the raw player x, then add `look` to the target: `tx = deadzoned(px) - w/2 + look`.
  - Compensate the lag by adding `vx / lambdaX` to the target. Expected steady-state player screen x ≈ 184-196 when running.

**8. Facing-based lookahead whips the camera 32 px on a 4-frame tap.**
- Evidence: `test=camera` prints `CAM 4f tap: ... cam moved 31.7`. Idle lookahead is `facing * 20`, so every facing flip moves the target 40 px, even when Wren barely moves (attack turnarounds in combat do this constantly).
- Owner: **systems**.
- Fix: idle lookahead 0 (not ±20). Only re-aim lookahead after |vx| > 60 for ≥ 0.25 s (HK behaviour).

**9. Fall look-down is too weak: falling players see ~80 px below them.**
- Evidence: `test=camera` A3 drop from y=112 to the floor at 480 gives screen y `103,...,105,119,146,173,184,188,189,190` (view 270). At 330 px/s that is ~0.24 s of warning before landing on whatever is below.
- Owner: **systems**.
- Fix: when `vy > 200`, set `ty = player.y - 0.40*h + 72` and use λy 10. Keep the 0.62 anchor only for grounded framing. Expect the player at ≤ 45 % screen height during long falls.

**10. Hazard respawn puts Wren back on the exact pit lip, with no fade or input lock; systems' fade respawn is dead code for spikes/water.**
- Evidence: `test=death` HAZARD gives `518,222 -> 488,190` (pit spans x 496-543; respawn x=488, 0 px from the edge, fade 0). Holding right drops her straight back in: hp 5 -> 3 within 2 s. Screenshot `reviews/harness/shots/a1-hazard-respawn.png`. `Wren.update` handles `hazardAt` before `main.js checkHazards`, so `hazardRespawn()` (fade 0.12/0.08/0.18) only runs for bottomless pits.
- Owner: **player** (Wren `lastSafe`) + **systems** (single owner of hazard respawn).
- Fix:
  - Wren: when `game.hazardRespawn` exists, call it instead of teleporting (or remove Wren's hazard block).
  - Systems: record `lastSafe` only when the tiles at `x-16` and `x+w+16` under the feet are solid too (≥ 1 tile from any drop or hazard), and keep the fade.
  - Add 0.25 s input lock + `releaseAll` of held directions after respawn (HK).

**11. Finisher knockback never fires: Wren's atk3 emits kind `'heavy'` but `Enemy.hit` checks `'finisher'`.**
- Evidence: `wren.js startAttack`: `if (this.comboStep === 2) { kind = 'heavy' ...}`. `base.js hit()`: `kind === 'finisher' ? 220 : 120`, and `hitstop(kind === 'finisher' ? 6 : 3)`. The third hit feels like the first on every enemy (Wren's own 6 f hitstop is the only difference).
- Owner: **enemies** (accept both) or **player** (rename).
- Fix: in `Enemy.hit`, use `const fin = kind === 'finisher' || kind === 'heavy';` for the knockback, up-kick and hitstop.

**12. No boss camera: the arena is 2 screens wide and the Warden's beam telegraph can be off-screen.**
- Evidence: A6 is 960 px wide. The camera follows Wren with facing lookahead, and the beam reaches 300 px (`far = clamp(|P.x-cx|+60, 90, 300)`). With Wren at screen x≈228 facing away, a Warden 250 px behind is off-screen during the 0.6 s lamp-flicker telegraph. Research §3.1 item 7 requires camera zones for arenas.
- Owner: **systems**.
- Fix: when `game.boss` is active, set the camera target x to `lerp(player.x, boss.cx, 0.35)`, clamped so both stay ≥ 48 px inside the view, with a 0.6 s blend in and out.

**13. Attacking on the ground plants Wren at 42 px/s, which kills momentum.**
- Evidence: `test=combo` RUN+ATTACK vx `120,95,70,45,42,42,...` (`target *= 0.35` while `atk && ground`). Husks chase at 38 px/s, so you can barely press an advantage.
- Owner: **player**.
- Fix: keep `target = ax * K.run * 0.85` during swings when input is held (HK keeps full speed). Plant only during the atk3 active frames.

### P2: polish and correctness

**14. The Warden has dead air in phase 1 when the player stays > 170 px away.**
- Evidence: `&mode=idle`: intro ends at 1.6 s and the first slam comes at 9.1 s (7.5 s of walking at 22 px/s; `slam.when adx < 170`, and `beam` is phase 2 only).
- Owner: **enemies**.
- Fix: walk speed 22 -> 40 px/s when `adx > 170`, or allow `beam` in phase 1 at weight 1 when `adx > 170`.

**15. The phase transition cancels a move already in progress and can chain straight into the next phase.**
- Evidence: mash log `6.7:idle 6.7:sweep 6.7:transition` and `11.5:slam 11.6:transition`. In both mash runs, phase 2 (from 6.7 s) ended before its new move (`beam`) was ever used, and phase 3 lasted ~5-7 s.
- Owner: **enemies**.
- Fix: clamp damage so HP can't drop below the next threshold during a transition or the 1.5 s after it (`hp = max(hp, nextThreshold)` while `invuln`). The `slam2` follow-up and `beam` then always get shown.

**16. The 0.25 s door cooldown pins Wren against an invisible edge when she turns straight back.**
- Evidence: `test=door` immediate return shows `A2:-6` repeated for 7 f before switching back to A1.
- Owner: **systems**.
- Fix: ignore the cooldown when the exit side is opposite to the entry side, or cut it to 0.1 s.

**17. Can't jump out of a dash.**
- Evidence: `updateDash` never polls jump, and a press older than 8 f is lost when the 11 f dash ends. WORLD.md step S1 relies on "one dash-jump (K7 -> K8)" in C1.
- Owner: **player**.
- Fix: in `updateDash`, if `coyote > 0 && inp.pressed('jump', K.buffer)`, end the dash with `vx = dashDir*K.dashExit*1.2` and `doJump`.

**18. A buffered jump tapped before landing fires as a 13 px hop.**
- Evidence: `test=bufdbg`: pressed at f18, released f19, landed f22. The jump fires at f23 with `vy -116.7` (already cut, because `jumpHeld && !down('jump')`).
- Owner: **player**.
- Fix: guarantee a 4-frame minimum before a jump can be cut. Store `this.jumpT = 0` in `doJump` and only cut when `this.jumpT > 4/60` (Celeste-style `varJumpTimer`).

**19. Coyote is 5 frames, not 6 (off-by-one).**
- Evidence: `test=coyote` gives `0f..4f:JUMP 5f:no`. `coyote` is decremented at the top of `update()` before the jump check.
- Owner: **player**.
- Fix: decrement `coyote` after the jump check, or set `K.coyote = 7/60`.

**20. There is no landing-edge forgiveness (research §2.3, 2 px).** STATUS already lists this as known.
- Owner: **player**.
- Fix: in `moveAndCollide`, when falling and `blocked(b, b.x ± d, b.y + 1)` is false but would land within d ≤ 2 px horizontally, nudge x.

**21. The hook reach budget contradicts WORLD.md.**
- Evidence: `test=hook` from the ground at 123 px vertical: `none` at every horizontal distance (40-150 px). WORLD §0 says rings work "within 7 tiles horizontally and up to 8 rows above the feet", but √(112² + 107²) = 155 > 120. C5's first ring (20,6) is 132 px from its ledge (14,12) and only reachable after a jump (apex distance 104 px). That's fine for experts but undocumented.
- Owner: **rooms** (WORLD metric) / **player** (range).
- Fix: either `hookRange 136` measured from the feet-to-head midpoint, or move C5 rings (20,6)/(65,6) one row down. Update WORLD §0 to "≤ 120 px from Wren's chest".

**22. The i-frame blink renders Wren as a dithered dark square inside steam, so you lose her silhouette for frames at a time.**
- Evidence: `reviews/harness/shots/a6-warden.png`: Wren at screen ~(600,560) is a checker block inside the mint steam cloud (`tint [1,1,1,0.35]` goes through ordered alpha).
- Owner: **player**.
- Fix: blink by alternating full opacity with a white-flash frame (emissive 3, albedo white) at 15 Hz instead of 35 % alpha.

**23. Lost spike damage under i-frames.**
- Evidence: `wren.js`: `this.hurt(1, null, { hazard: true, force: hz === 'pit' || hz === 'water' })`. A spike touch during i-frames teleports Wren to `lastSafe` without damage. That is an exploit if she gets hit then dives through a spike corridor.
- Owner: **player**.
- Fix: `force: true` for all hazards (HK always charges hazard damage).

---

## Critical path notes (A1 -> A6)

- A1: the first screen reads well (`shots/a1-start.png`) and the Husk is placed on the far side of the span as WORLD says. The 3-tile span can be walked into accidentally, and #10 then traps you in a 2-hit loop.
- A2: safe room. The Wayflame lights on up (`test=death` shows `lit ["A2_lamplighters_rest"]`).
- A3 (`shots/a3-floor.png`): beautiful vista, but the critical path is the floor. The 5 one-way planks and both Lampmoths are skippable, and the plinth, mural and veils are teases only. See #6.
- A4 (`shots/a4-sentry.png`): the Sentry hangs at (808,118) above the floor lane and the Husks are on the floor. A warp walk (no attacks) lost 2 HP to Husk contact, which is fair. The counterweight renders as a flat black block (art, not gameplay).
- A5: Wayflame 4 s from the arena, so the runback is good.
- A6 (`shots/a6-warden-t5.png`, `-t7.png`): the arena locks correctly and the boss bar and readability are good. Lamp colour changes (cyan -> red in the weak window) read well. The balance and geometry are broken (#1, #2, #4, #14, #15). There are no soft-locks: the E gate is a shortcut, and after the win you walk back west as WORLD intends.
- Soft-locks found: none on A1-A6. Gaps and ledges match WORLD metrics: 3-tile span, outcrop steps of 2 and 1 tiles, and the 3-tile ledge is reachable with a 3 px apex margin (jump height 51 px vs 48 px).

## Files

- Harness: `reviews/harness/feel.html`, `reviews/harness/feel.js`
- Screenshots: `reviews/harness/shots/a1-start.png`, `a1-hazard-respawn.png`, `a3-floor.png`, `a4-sentry.png`, `a6-warden.png`, `a6-warden-t5.png`, `a6-warden-t7.png`
