# Husk — walk + telegraph + lunge (faces LEFT) · 61 frames @12fps
Start = locked/husk-side-base.png. The Husk actually travels left across the frame (not treadmill).
- **Walk f001–f040**: slow heavy lurch, ~10 frames per step (≈ 0.8 s); torso hunched forward ~20°, lamp-head
  hangs in front of the shoulders; long arms swing loosely, opposite to the legs, claws near knee height;
  body bob 1 px down on each foot plant; slight forward pitch on plant. Eye steady cyan.
- **Telegraph f041–f043 (keep ≥ 0.35 s in game)**: stops, drops into a deep crouch (≈ −25% height), arms
  pulled back, **eye flares** (cyan core → near-white, halo radius ×2) on f043.
- **Lunge f044–f056**: launches forward low and long, both arms thrust straight forward with claws spread,
  head leading; eye halo streaks. Lunge distance ≈ 1.5 body lengths. Holds extended for several frames
  (recovery window for the player).
- **Recover f057–f061**: pulls arms back, rises to walk posture, eye returns to normal brightness.
- Encode: walk 4 frames @ 6 fps · crouch 2 · lunge 2 (stretch) · recover 2.
