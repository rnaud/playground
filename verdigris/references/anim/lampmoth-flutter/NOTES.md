# Lampmoth — flutter + dart (faces LEFT) · 61 frames @12fps
Start = locked/lampmoth-side-base.png.
- **Wing flap: 3-frame cycle at 12 fps (~4 Hz)** measured (frame diff minimum every 3 frames). Poses: wings
  up (fully raised, tips above the head) → mid (horizontal, wing seen thin/edge-on) → down (wings below the
  body, tips at abdomen height). In-game: 3 frames @ 12–15 fps.
- **Body bob**: sine, amplitude ≈ 1.5 body-heights/10 (≈ 1–2 px at 12 px size), period ≈ 1 s, independent
  of the flap. Abdomen glow pulses brighter on the down-stroke (±20% brightness), slow extra pulse ~0.7 s.
- Antennae twitch 1 px every few frames.
- **Dart f044–f052**: body tilts nose-down ~25°, wings swept back, quick lunge forward ~1 body length, then
  returns tail-first with wings flared (f053–f061).
- Light: abdomen is a real point light (warm #ffd070, small radius ~16 px).
