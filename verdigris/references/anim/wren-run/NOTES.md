# Wren — run (treadmill, faces right) · 61 frames @12fps
- f001–f011 idle stand (start pose = locked/wren-side-base). f012–f016: turn to profile + push-off (lean
  grows, scarf lifts). From f017 a clean run loop.
- **Loop: f025–f032 (8 frames, f033 ≈ f025, diff 1.6/255).** Measured period 7–8 frames at 12 fps
  (≈0.62 s per stride pair). Encode as 8 frames @ 12–13 fps (or 6 frames @ 10 fps if budget).
- Key poses in the loop (game px, 24-px figure):
  - f025 contact (front foot planted ahead, back leg extended): top 23.2.
  - f026 passing-high: top 23.5 (highest).
  - f028 down/compress: top 22.8 (lowest) → **body bob = 1 px**, two bobs per loop (f024, f028, f032).
  - f029–f031 second stride (mirror legs), f030 highest.
- Torso lean forward ~15°; hood point tilts back ~20° behind vertical; arms: right arm (blade) pumps forward
  slightly, chain-blade hook trails low at the hip (appears in front on f025–f029).
- **Scarf**: streams straight back, horizontal, tail tip at x ≈ −9…−9.4 px, height y ≈ 17–18 (neck level);
  2-px vertical flutter wave travelling to the tip, phase-lagged ~2 frames behind the bob.
- **Cloak**: hem forms a horizontal jagged trailing flag back to x ≈ −10.7; 3–4 tooth hem, teeth ripple
  backward each frame.
- **Lantern**: swings fore/aft with stride, x from −0.7 (back) to +7 (forward), y 8.8–10.6; period = one
  stride pair (8 f). Light radius should follow it.
- Silhouette width during run ≈ 21 px (−10.7 … +10.4) vs 14 px standing.
