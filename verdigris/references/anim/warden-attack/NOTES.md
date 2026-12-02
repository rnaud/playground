# Causeway Warden — bell-hammer slam · 61 frames @12fps
Start = locked/boss-warden.png (in-scene; Wren tiny at left for scale).
- **Wind-up f001–f013**: bell-hammer arm swings back then up and over the shoulder; chains on the shoulders
  swing with ~0.5 frame lag; torso leans back ~5°.
- **Hold overhead f014–f027 (~1.1 s — the telegraph; keep ≥ 0.6 s in game)**: hammer raised high, slight
  tremble; lamp head steady cyan.
- **Slam f028–f029**: 2-frame drop, hammer hits the bridge in front of the boss (≈ 1/3 screen to the left of
  its centre).
- **Impact f030–f040**: dust/fog ring bursts outward along the floor both directions (shockwave → player
  must jump), screen shake; **lamp head flares** bright white-cyan f033–f046 (weak-point window: head is
  exposed while the hammer is planted).
- **Recover f047–f061**: dust settles, hammer dragged back and lifted slowly.
- Encode: arm as rotating segment: rest 0° → back −30° → overhead −160° (hold) → slam +20° (2 frames) →
  planted (hold 1.2 s) → return. Shockwave = 2 dithered fog crescents travelling ±160 px/s along the floor.
