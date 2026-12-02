# Wren — jump + fall + land (faces right) · 61 frames @12fps
Physics in-game decides height; the clip gives poses. (The clip's jump is low: feet rise only ~8 px and the
head leaves the top of the frame on f019–f029.)
- f001–f004 stand. **Anticipation crouch f005–f016**: top drops 24 → 15 px (deep squat, f011–f015 hold),
  scarf top falls with the neck, cloak spreads wide (−11 … +11) like a bell on the floor. In game use 2–3
  frames of this (f007, f011) — keep it ~0.1 s.
- **Take-off f017**: body fully stretched upright (top 23, narrow −4.6 … +8.5), scarf whips down.
- **Rise f018–f022**: knees tucked up, both arms forward with hook leading, cloak lifts into a wide inverted
  bell; scarf flies up and back (tail top up to y 23–26). Feet bottom 4.8 → 8.0 px off ground at apex.
- **Apex f023–f025**: bottom 7–8, cloak spread widest (−13.4 … +15), scarf vertical-ish above the hood.
- **Fall f026–f030**: legs extend downward reaching for ground, cloak and scarf stream UP (scarf tip above
  hood, y ≈ 26), lantern rises relative to body (y 14.6) — clear "falling" read: hem points up.
- **Land f031–f046**: impact squash to top 15 px (f035–f045), cloak collapses outward over the feet,
  scarf settles over 8–10 frames; f047–f053 recover to stand.
- Encode: crouch(1–2) · takeoff(1) · rise(2) · apex(1–2) · fall(2, loop) · land squash(2) · recover(2).
