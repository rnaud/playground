# Verdigris R2 gameplay-feel review

Critic: gameplay feel. Scope: re-verify the R1 list and extend coverage to C1-C4, D3, the D6/B5/F4 bosses, the death/respawn/Wayflame loop and fast travel. I did not edit any game code. Everything here was measured with the critic harness `reviews/harness/feel.html` (`feel.js`), run in headless Chrome at a fixed 60 Hz `update(DT)`. The bots use the real `input` object.

## Method / repro

All URLs are `reviews/harness/feel.html?test=...`:

| Test | What it does |
|---|---|
| `jump`, `run`, `coyote`, `buffer`, `dash`, `wall`, `hook`, `combo`, `combodist`, `iframes`, `hurt`, `pogo`, `door`, `death` | R1 micro-tests, unchanged |
| `camera2` | Lookahead, whip, fall framing |
| `bosscam` | Boss focus framing while walking to the A6 wall |
| `nudge` | Ledge nudge success rate over 36 approach heights |
| `jdbg` | Min-hop curve |
| `apath&god=0|1` | A1 to A6 route bot |
| `cpath&god=0` | C1 to C5 route bot (dash only) |
| `d3&god=0|1` | D3 cling shaft |
| `warden&mode=mash|space|idle`, `wweak` | Warden fight and head-overlap measurement |
| `boss&arena=D6|B5|F4&mode=mash|space|idle&abilities=all&god=0` | Matron, Choir and Keeper fights |
| `loop` | Rest A5, die in A6, respawn, recover embers |
| `travel&n=1` | Fast travel C3 to A2 |

Bot fix since R1: hold/release now tracks the previous frame, so a held key is not re-pressed every frame. Some R1 "double updraft" observations were bot artifacts, and they are excluded here.

Screenshots are in `reviews/harness/shots/r2/`:
- `a6-bosscam-offscreen.png`: Wren is not visible and the Warden is cut at the right edge.
- `a4-sentry-climb.png`
- `f4-keeper.png`

## 1. R1 verification

| # | R1 item | Status | R2 numbers |
|---|---|---|---|
| 1 | Warden hug = free kill | FIXED | Mash bot takes 13-15 hits, kill in 40-46 s (Warden now 60 HP, has a stomp). Spacing bot: 1 hit, 52 s. Idle: first beam at 2.2 s, then a hit about every 3 s. |
| 2 | Low DPS / slow chain | FIXED | Mash swings start at f0/17/34/73, about 2.5 hits/s. |
| 3 | Combo hit 3 whiffs | FIXED | 3/3 hits land, Husk dies in 45 f, gap stays at 20 px or less. |
| 4 | Warden weak point unreachable | FIXED (marginal) | In the slam window the head drops to y 88-128. The floor up-slash top is y 121, so the overlap is only 7 px. See N7. |
| 5 | Hurt knockback weak | FIXED | 29 px of knockback, control back at 24 f. |
| 6 | A path trivial / broken | FIXED, now hard | God bot reaches A6 in 36-40 s. The 5-HP bot dies in A4 (see N4). |
| 7 | No camera lookahead | FIXED | Wren sits at screen x 199 running right and x 281 running left (center 240). |
| 8 | Camera whip on turn | FIXED | A 4 f tap moves the camera 0.9 px. Turn-attack spam drifts 12 px. |
| 9 | Fall framing | FIXED | A3 drop: Wren's max screen y is 152/270. |
| 10 | Hazard respawn harsh | FIXED | Fade, then respawn at x472 (24 px from the 496 lip), hp -1, 0.25 s input lock. |
| 11 | Finisher no weight | FIXED | Knockback 220. |
| 12 | Boss camera does not frame boss | FIXED in the common case, NEW P0 regression | Fine at mid-range. At more than 384 px separation both subjects go off-screen (N1). |
| 13 | Running attack stops you dead | FIXED | 84 px/s carry. |
| 14 | Phase-1 dead air | FIXED | No idle gap over 1.5 s observed. |
| 15 | Phase change mid-attack | FIXED | Deferred to recover/idle. |
| 16 | Door re-trigger / pinning | FIXED | 0 pinned frames over 40 crossings. |
| 17 | Dash-jump eaten | FIXED | Jump fires at +0 f out of a dash. |
| 18 | Buffered tap = short hop | FIXED | Buffered tap gives a full jump. Side effects in N5. |
| 19 | Coyote too short | FIXED | 6 f. |
| 20 | Ledge catch / nudge missing | PARTIAL | The nudge exists, but succeeds in only 4/36 approaches (N6). |
| 21 | Hook range too short | FIXED | 129 px hooks (range 136). |
| 22 | Blink during i-frames unreadable | Claimed fixed (pale flash), not re-measured | - |
| 23 | Spikes during i-frames | PARTIAL / by design | Respawn happens, no damage (N11). |

Unchanged baselines:

| Area | Measurement |
|---|---|
| Jump | 51 px high; apex at 23 f; 43 f total airtime |
| Run | 5 f to top speed, 3 f to stop |
| Dash | 67 px |
| Wall | 60 px/s slide; same-wall climb 174 px |
| Input | 8 f jump buffer |
| Damage | 1.2 s i-frames |
| Other | Pogo OK; door freeze 6 f; death to control 2.6 s |

## 2. New coverage

| Run | Result |
|---|---|
| C1 to C5, dash only, 5 HP | C1 10.4 s, C2 8.2 s (1 husk lunge hit), C3 4.1 s, C4 11 s (1 lampmoth dart). Hook obtained at C4. Total about 34 s, 2 hits. Good difficulty step. |
| D3 cling shaft | God run 13.3 s. Normal run 14 s with 1 hit (a Brute standing in the landing zone). Cling obtained, D4 exit reached, no softlock. |
| Death loop | Rest at A5, then idle death in A6 at 25.8 s. 77 embers dropped at A6 x223. Control back at A5 after 2.6 s. Runback recovers all 77 in 4 s. Works. |
| Fast travel | C3 to A2 in 1.3 s, arriving at the Wayflame. List order and wrap are correct. |
| D6 Matron (60 HP) | Mash: 37 s kill, 24 hits taken. Hugging is punished, which is good. Spacing bot gets grabbed from 90 px (grab range 125 px, tracking). Possibly harsh, needs a human check (N9). |
| B5 Choir (55 HP) | Mash: 33-34 s kill, only 4 hits taken. Too easy to face-tank (N3). Spacing bot: 92-137 s, 13 hits. |
| F4 Keeper, final boss (90 HP) | Mash/hug: 56-61 s kill, only 2-3 hits. Spacing bot: 176 s, 25 beam hits. Inverted: hugging is the safe strategy (N2). |
| Defeat flags / arenas | All set correctly. Arena doors open on defeat. |

## 3. New / remaining defects (prioritised)

### N1. P0: boss camera pushes the player off-screen (systems, `engine/camera.js` focus block, about lines 47-54)

Repro and evidence:
- `bosscam`: walk left from the Warden to the A6 left wall.
- At more than 384 px separation, Wren is at screen x -63 and the Warden at x 543. Both are off-screen (`shots/r2/a6-bosscam-offscreen.png`).

Cause: when `lo > hi` (both subjects cannot fit), the code falls back to `(tg.x + tg.focusX)/2 - w/2`, which centres empty space.

Fix: the player must always win.
```js
if (lo <= hi) bx = clamp(bx, lo, hi);
else bx = clamp(bx, tg.x + o.focusMargin - this.w, tg.x - o.focusMargin); // keep Wren on-screen, lean toward boss
```
Also, in `main.js` camTarget, fade `bossFocusK` to 0 as `|dx|` goes from 300 to 400 px.

### N2. P0: Keeper (final boss) is cheesed by hugging (enemies, `game/enemies/keeper.js`)

Evidence: the hugging bot takes 2-3 hits per 60 s kill, while a spacing player takes 25. The beam requires `adx > 40`, and the sweep and teleport miss a player standing inside the body.

Fix:
1. Add a close-range answer (a ground pulse or shove) when `adx < 48` for more than 1.2 s.
2. Make the sweep hitbox reach the floor under the Keeper.
3. After a teleport, re-target to the player's current x instead of the old one.

Target: the hug bot takes 10 or more hits.

### N3. P1: Choir is face-tankable (enemies, `game/enemies/choir*.js`)

Evidence: mash bot takes 4 hits in 34 s, the lowest of all bosses. The Warden mash bot takes 13-15 hits.

Fix:
- Add a contact pulse or a phase-2 ring that covers its own body.
- Or raise HP to about 70 so the punishment window gets more cycles.

### N4. P1: A4 difficulty spike on the critical path (rooms, A4 layout)

Evidence: the 5-HP non-god bot dies in A4. The hits are:
- the husk crouch/lunge;
- the Sentry swing at (810,104) during the forced 3-tile climb that passes under it (`shots/r2/a4-sentry-climb.png`);
- a second husk lunge.

The A3 3-tile climbs also have only a 3 px margin while lampmoths harass.

Fix (any one):
- Move the Sentry 4 or more tiles off the climb column.
- Or add a 1-tile step to the climb so it is 2+2.
- Or put a Wayflame at the A4 entry. The A5 Wayflame is too far back for a first-zone spike.

### N5. P1: minimum hop too high; press-and-release inside one frame gives a full jump (player, `game/player/wren.js` doJump/minJumpT)

Evidence:
- Holding jump for 1-4 f gives 23 px. It was 13 px in R1; the spec is about 15 px.
- A press+release within one frame gives 50 px, because `jumpHeld = inp.down('jump')` reads after the buffer.

Fix:
- Apply `minJumpT` only to buffered jumps (and keep the buffered = full rule).
- For a fresh grounded press, cut the jump on release with `minJumpT = 2/60`.
- Set jumpHeld from "key still held OR pressed this frame and buffered", never from a buffer that was released before landing.

### N6. P1: ledge nudge almost never fires (player, `wren.js` about line 260)

Evidence: `nudge` gives 4/36 successes on approaches that end 1-3 px under a ledge top.

Cause: the check runs after `moveBody`, when Wren has already fallen past the lip.

Fix: test before moving:
```js
if (vy > -40 && touchingWall && !blocked(x + dir, y - ledgeNudge)) y -= ledgeNudge + overlap;
```
Or check `blocked` at `y - vy*dt` (the pre-move position).

### N7. P2: Warden head weak-point overlap is 7 px (enemies, `game/enemies/warden.js`)

Evidence: in the slam window the head is at y 88-128, and the grounded up-slash reaches y 121.

Fix: lower the head part in the slam window by 6-8 px, or grow the up-slash hitbox by 6 px.

### N8. P2: `god=1` does not block hazard damage (systems, `main.js` hazardRespawn)

Evidence: in god mode, hazards still deal damage and can kill.

Fix: skip the damage when `game.god`. This is test-tooling only, but it currently breaks the god-mode route bots.

### N9. P2: Matron grab reach 125 px with tracking (enemies, `game/enemies/matron.js`)

Evidence: the spacing bot is grabbed from 90 px. The 0.6 s telegraph is fair, but the reach is about twice the Matron's body.

Fix: reduce `adx` to 100 or less, or lock the facing and target x at telegraph start. Needs a human playtest.

### N10. P3: Brute placed in the D3 landing zone (rooms, D3)

Evidence: 1 hit taken right after the cling pickup.

Fix: move the Brute 6 or more tiles from the shrine, so the player gets a beat to try cling.

### N11. P3: spikes during i-frames deal no damage (player/systems)

This is a design call. If you keep it, add a hurt flash on the respawn so it does not read as a bug.

### N12. P3 doc: WORLD.md tile maps not regenerated for the A3/A4 changes (rooms)

Regenerate the maps from the room data.

## 4. Updated rubric (1-10)

| Area | R1 | R2 | Note |
|---|---|---|---|
| Ground movement / jump | 6 | 8 | Coyote, buffer and dash-jump are all good. Min hop too high (N5). |
| Dash | 7 | 8 | |
| Wall / cling | 6 | 7 | Nudge rarely works (N6). |
| Hook | 5 | 7 | Range fixed. C4 flow fine. |
| Combat core | 5 | 7 | DPS, combo and knockback all fixed. |
| Hurt / hazards | 5 | 8 | |
| Regular enemies | 6 | 7 | |
| Warden | 3 | 7 | Real fight now. Head overlap tight. |
| Matron / Choir / Keeper | - | 5 | Keeper hug cheese, Choir too easy. |
| Camera | 4 | 5 | Excellent in rooms. Boss fallback bug (P0). |
| Transitions | 7 | 9 | |
| Death / Wayflame loop | 7 | 8 | |
| Fast travel | - | 8 | |
| Level flow A | 4 | 6 | Spike in A4. |
| Level flow C | - | 7 | |
| Level flow D3 | - | 7 | |
| **Overall** | **5.5** | **7.0** | Fixing N1, N2 and N5 would put it at about 7.5. |
