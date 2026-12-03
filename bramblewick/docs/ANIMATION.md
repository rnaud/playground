# Bramblewick: animation rules

Follows Disney's 12 principles as collected in
[dylantarre/animation-principles](https://github.com/dylantarre/animation-principles) (game-development and
game-designer skills), adapted to pixel art: **nothing is ever scaled, rotated or blended**. Every deformation
is an authored frame or a whole-pixel row/column edit (`squash()` in `js/art/hero.js`), so every frame stays
on the pixel grid and on the palette.

| principle | where it lives |
|---|---|
| Squash & stretch | `squash(b, n)` drops n rows and widens by n columns (stretch: the inverse), keeping volume. Tansy: curl into the roll, wind-up, breath. Toadstool: crouch / air / land. Matriarch: crouch / air / land. Pickups squash on their bounce. |
| Anticipation | Every attack has a tell: Tansy's wind-up (4 f, needle drawn back), toadstool crouch (16 f), moth hover-flash (22 f), wisp flame flare (26 f), beetle horn-lower (22 f), Matriarch crouch (28 f, 20 f enraged). Tells shiver 1 px. |
| Staging | Saturated sprites over desaturated ground (ART.md). Black HUD. The camera is locked to the screen (ART.md rule 22). A teal outline shows Tansy through tree crowns. Dark rooms keep doors faintly lit. |
| Straight ahead / pose to pose | Keyframed poses for characters; procedural follow-up (scarf chain, particles, reed sway). |
| Follow through / overlap | Tansy's scarf is a 4-point lagging chain. The needle overshoots and settles, and its smear lingers 3 frames into recovery as it dithers out. Reeds sway faster when brushed. |
| Slow in / slow out | Hero acceleration and deceleration easing, eased roll stop, knockback decay. The camera is the exception: screen scrolls are linear, as in Zelda. |
| Arcs | Toadstool and Matriarch hops are parabolas. Drops pop out on arcs and bounce. Knockback lifts Tansy on a small arc. The needle sweeps 135 degrees. |
| Secondary action | Hit-stop, a vertical quake on heavy impacts only, dust, sparks, puffs, and sound on the contact frame. |
| Timing | 60 fps frame data: strike 4 wind-up / 6 active / 9 recovery. Roll 3 / 17 / 7, invulnerable while rolling. Hit-stop 3 f on hit, 5-8 f on kills and big impacts. |
| Exaggeration | Chibi proportions (head = 75% of Tansy), big eyes on every creature, hard knockback, a wide smear. |
| Solid drawing | 4 directions authored from one design, hitboxes sized to the visible feet and bodies, consistent top-left light. |
| Appeal | Idle breathing and blinking, blush, a scarf that swings, a cheerful hop-and-squash enemy cast. |
