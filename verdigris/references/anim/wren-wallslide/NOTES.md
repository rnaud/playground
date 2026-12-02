# Wren — wall slide + wall jump (wall on her RIGHT, she faces the wall) · 61 frames @12fps
Start frame = locked/wren-wall-base.png. (metrics.txt not generated: the dark wall pollutes the mask.)
- **Slide pose f001–f036**: body pressed to the wall, right hand flat on the wall at head height, right boot
  braced against the wall at ~1/3 height, left knee drawn up; head tucked, hood tip pointing up-left away
  from the wall. The clip slides only a little (camera reframes) — slide speed is a game param.
  - Secondary: scarf and cloak hem lift UP and away from the wall (air rushing up while sliding), scarf tail
    oscillating 2–3 px with ~6-frame period; small dust/spark puffs at the hand & boot contact every 4–6
    frames (2–3 px grey-white specks drifting up).
  - Body jitter: 1 px horizontal shake every ~4 frames (scraping).
- **Wall-jump kick f037–f040**: pushes off with the braced boot, body rotates away from the wall, arms out;
  then **airborne f041–f046** curled ball/tuck away from the wall (up to ~1.2 body widths away), cloak wraps
  around her, scarf trails toward the wall.
- **Re-grab f047–f049**: arm and leg stretch back to the wall, cloak flares; f049+ slide pose again.
- Encode: slide (2-frame loop + dust particles) · kick (1) · tuck (2) · reach (1). Face AWAY from the wall
  during kick/tuck (mirror sprite at f037).
