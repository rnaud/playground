// game/player/clips.js — Wren's animation clips, encoded from references/anim/wren-*/ (frames +
// NOTES.md + metrics.txt). Pose stepping: each frame is held for `d` sim ticks (60 Hz); 5 ticks ≈ 12 fps.
// Frame fields = pose params (see rig.js DEFAULT_POSE) + optional `ev` (event name) and `hit`
// (attack box in local facing-right coords: [x0, y0, x1, y1] relative to the feet, y down).
// `vel` / `air` are only hints for the pose sheet's secondary-motion settle.

const STAND = { hip: 8, lean: 3, fF: [1.4, 0], fB: [-1.6, 0], fa: 12, ff: 22 };
const S = (o) => ({ ...STAND, ...o });
const mirrorRun = (f) => ({ ...f, lt: f.bt, ls: f.bs, bt: f.lt, bs: f.ls });

// ---- run: 8-frame stride (loop f025–f032), lean ~15°, hood tilted back, 1 px bob twice per cycle
const RUN_BASE = { hip: 8, lean: 15, head: -14, plant: true, fa: 40, ff: 50, flare: 0.35, scarfUp: 30 };
const R1 = { ...RUN_BASE, lt: 48, ls: 26, bt: -36, bs: 58, lan: 35, ev: 'step' };          // contact
const R2 = { ...RUN_BASE, lt: 24, ls: 38, bt: -18, bs: 104, lan: 50, y: -1 };               // passing high (airborne)
const R3 = { ...RUN_BASE, lt: 0, ls: 52, bt: 12, bs: 96, lan: 20 };                         // pass
const R4 = { ...RUN_BASE, hip: 7.4, lt: -26, ls: 30, bt: 34, bs: 70, lan: -15, y: 0 };       // down / compress
const R5 = { ...mirrorRun(R1), lan: -20, fa: 20, ev: 'step' };
const R6 = { ...mirrorRun(R2), lan: -30, fa: 25 };
const R7 = { ...mirrorRun(R3), lan: 0, fa: 35 };
const R8 = { ...mirrorRun(R4), lan: 25, fa: 45 };

export const CLIPS = {
  // ---- idle: 24-frame breath cycle (2 s), hood drops 1 px for ~6 frames; scarf/hem sway is simulated
  idle: { loop: true, frames: [
    { d: 30, ...S({}) },
    { d: 30, ...S({ lean: 4, head: 1 }) },
    { d: 30, ...S({ hip: 7, lean: 5, head: 2, ff: 26 }) },
    { d: 30, ...S({ lean: 4, head: -1 }) },
  ] },
  run: { loop: true, vel: [120, 0], frames: [R1, R2, R3, R4, R5, R6, R7, R8].map((f) => ({ d: 5, ...f })) },
  // ---- turn / skid: body leans into the new direction, feet braced behind (dust spawned by controller)
  turn: { loop: false, vel: [-60, 0], frames: [
    { d: 4, hip: 7, lean: -14, head: -6, fF: [4.5, 0], fB: [-2.5, 0], fa: 60, ff: 30, flare: 0.5, hemBack: -30, lan: -40 },
    { d: 4, hip: 7, lean: 6, head: -4, fF: [3, 0], fB: [-3, 0], fa: 30, ff: 30, flare: 0.4, lan: 20 },
  ] },
  // ---- jump (wren-jump f017–f030)
  jump: { loop: false, air: true, vel: [40, -260], frames: [
    { d: 4, hip: 8.6, lean: 4, head: -4, lt: 4, ls: 6, bt: -10, bs: 14, fa: 70, ff: 30, sx: 0.85, sy: 1.15, flare: 0.1 },  // take-off stretch
    { d: 5, hip: 8, lean: 8, head: -6, lt: 55, ls: 105, bt: 25, bs: 110, blade: [-6, 11], flare: 0.75, lan: -30 },           // rise: knees tucked, hook leads
    { d: 600, hip: 8, lean: 8, head: -6, lt: 60, ls: 115, bt: 30, bs: 115, blade: [-10, 12], flare: 0.85, lan: -35 },
  ] },
  apex: { loop: true, air: true, vel: [40, 0], frames: [
    { d: 6, hip: 8, lean: 6, head: -4, lt: 62, ls: 120, bt: 32, bs: 118, blade: [-14, 12], flare: 1.0, lan: -45 },
    { d: 6, hip: 8, lean: 6, head: -4, lt: 60, ls: 116, bt: 30, bs: 114, blade: [-12, 12], flare: 0.95, lan: -40 },
  ] },
  fall: { loop: true, air: true, vel: [40, 300], frames: [
    { d: 6, hip: 8, lean: 8, head: -2, lt: 14, ls: 22, bt: -16, bs: 38, blade: [-30, 11], flare: 0.8, lan: -60 },
    { d: 6, hip: 8, lean: 8, head: -2, lt: 18, ls: 18, bt: -12, bs: 44, blade: [-34, 11], flare: 0.85, lan: -64 },
  ] },
  land: { loop: false, frames: [
    { d: 3, hip: 3.6, lean: 30, head: 8, fF: [3.8, 0], fB: [-3.4, 0], fa: 60, ff: 30, sx: 1.2, sy: 0.8, flare: 1.0, lan: 30, ev: 'land' },
    { d: 3, hip: 4.4, lean: 24, head: 6, fF: [3.6, 0], fB: [-3.2, 0], fa: 50, ff: 30, sx: 1.1, sy: 0.9, flare: 0.9, lan: 20 },
    { d: 4, hip: 7, lean: 8, fF: [2, 0], fB: [-2.2, 0], fa: 25, ff: 25, flare: 0.4 },
  ] },
  // ---- 3-hit chain-blade combo (wren-attack). Frame data (60 Hz): 3/4/10, 3/4/10, 5/5/16.
  atk1: { loop: false, frames: [
    { d: 3, hip: 6.2, lean: -6, head: -2, fF: [4.5, 0], fB: [-5, 0], blade: [168, 6], flare: 0.5, ev: 'swing' },             // wind-up: blade pulled behind
    { d: 2, hip: 6, lean: 14, head: 2, fF: [5, 0], fB: [-5.5, 0], blade: [-2, 22], smear: [150, -2, 21, 4, 0.18], flare: 0.8, hemBack: 40, hit: [5, -19, 27, -5] },
    { d: 2, hip: 6, lean: 14, head: 2, fF: [5, 0], fB: [-5.5, 0], blade: [0, 24], smear: [60, 0, 23, 2, 0.2], flare: 0.8, hemBack: 40, hit: [5, -19, 27, -5] },
    { d: 5, hip: 6, lean: 12, fF: [5, 0], fB: [-5.5, 0], blade: [6, 22], flare: 0.6, hemBack: 30 },
    { d: 5, hip: 6.6, lean: 8, fF: [4.5, 0], fB: [-5, 0], blade: [40, 9], flare: 0.4 },
  ] },
  atk2: { loop: false, frames: [
    { d: 3, hip: 6, lean: 16, head: 4, fF: [5, 0], fB: [-5, 0], blade: [62, 10], flare: 0.5, ev: 'swing' },                // low front
    { d: 2, hip: 6.6, lean: 6, head: -6, fF: [5, 0], fB: [-5, 0], blade: [-48, 19], smear: [62, -48, 19, 4, 1], flare: 0.7, hit: [3, -30, 23, -3] },
    { d: 2, hip: 7, lean: 0, head: -10, fF: [4.5, 0], fB: [-5, 0], blade: [-96, 16], smear: [0, -96, 18, 2, 1], flare: 0.7, hit: [-2, -34, 20, -10] },
    { d: 5, hip: 7, lean: -4, head: -8, fF: [4.5, 0], fB: [-5, 0], blade: [-132, 12], flare: 0.6 },                          // hook overhead
    { d: 5, hip: 6.6, lean: 4, fF: [4.5, 0], fB: [-5, 0], blade: [-172, 9], flare: 0.4 },                                   // swung behind
  ] },
  atk3: { loop: false, frames: [
    { d: 3, hip: 7.2, lean: -6, head: -10, fF: [3.5, 0], fB: [-4, 0], blade: [-120, 13], smear: [-20, -120, 13, 2, 0.55], flare: 0.6, ev: 'swing' },   // arm raised, whirl
    { d: 2, hip: 7.2, lean: -8, head: -10, fF: [3.5, 0], fB: [-4, 0], blade: [-205, 16], smear: [-110, -205, 15, 2, 0.5], flare: 0.7 },
    { d: 3, hip: 5, lean: 18, head: 6, fF: [6, 0], fB: [-6, 0], blade: [38, 25], smear: [-150, 38, 23, 5, 0.72], flare: 1.0, hemBack: 30, hit: [-8, -30, 29, 1], ev: 'heavy' },
    { d: 2, hip: 4.4, lean: 24, head: 8, fF: [6, 0], fB: [-6, 0], blade: [64, 21], smear: [-10, 64, 22, 3, 0.72], flare: 1.0, hemBack: 30, hit: [2, -16, 29, 2] },
    { d: 6, hip: 4.4, lean: 26, head: 8, fF: [6, 0], fB: [-6, 0], blade: [90, 14], flare: 0.8 },                            // low crouched follow-through
    { d: 5, hip: 5.4, lean: 16, fF: [5, 0], fB: [-5, 0], blade: [70, 9], flare: 0.5 },
    { d: 5, hip: 7, lean: 6, fF: [2.5, 0], fB: [-3, 0], flare: 0.3 },
  ] },
  // ---- up-attack (3/4/10): looks up, blade arcs overhead front -> back
  atkUp: { loop: false, frames: [
    { d: 3, hip: 7, lean: 6, head: -10, fF: [2.5, 0], fB: [-3, 0], blade: [24, 8], flare: 0.4, ev: 'swing' },
    { d: 2, hip: 8, lean: -4, head: -24, fF: [2.5, 0], fB: [-3, 0], blade: [-62, 17], smear: [14, -62, 17, 4, 1], flare: 0.6, hit: [-10, -36, 14, -12] },
    { d: 2, hip: 8, lean: -6, head: -26, fF: [2.5, 0], fB: [-3, 0], blade: [-122, 17], smear: [-40, -138, 17, 2, 1], flare: 0.6, hit: [-14, -36, 10, -12] },
    { d: 5, hip: 8, lean: -6, head: -20, fF: [2.5, 0], fB: [-3, 0], blade: [-150, 12], flare: 0.5 },
    { d: 5, hip: 7.6, lean: 2, head: -6, fF: [2, 0], fB: [-2.5, 0], flare: 0.3 },
  ] },
  // ---- down-attack in air (pogo): legs tucked, blade arcs underneath
  atkDown: { loop: false, air: true, vel: [0, 120], frames: [
    { d: 3, hip: 8, lean: 10, head: 6, lt: 55, ls: 110, bt: 30, bs: 110, blade: [-60, 8], flare: 0.6, ev: 'swing' },
    { d: 2, hip: 8, lean: 18, head: 14, lt: 50, ls: 100, bt: 25, bs: 100, blade: [62, 17], smear: [-12, 72, 17, 4, 1], flare: 0.8, hit: [-9, -6, 11, 21] },
    { d: 2, hip: 8, lean: 20, head: 14, lt: 50, ls: 100, bt: 25, bs: 100, blade: [138, 16], smear: [40, 150, 17, 2, 1], flare: 0.8, hit: [-11, -6, 9, 21] },
    { d: 5, hip: 8, lean: 14, head: 8, lt: 50, ls: 100, bt: 25, bs: 100, blade: [150, 12], flare: 0.7 },
    { d: 5, hip: 8, lean: 6, lt: 30, ls: 60, bt: 0, bs: 60, flare: 0.6 },
  ] },
  // ---- ember dash (wren-dash f018–f028): 1 held pose + 2-frame cloak flutter, then skid + brake
  dash: { loop: true, air: true, vel: [400, 0], frames: [
    { d: 3, hip: 6.6, lean: 36, head: -6, lt: 62, ls: 70, bt: -58, bs: 6, fa: 100, ff: 0, flare: 0.3, hemBack: 70, scarfUp: 50, lan: -70 },
    { d: 3, hip: 6.6, lean: 36, head: -6, lt: 60, ls: 74, bt: -60, bs: 4, fa: 96, ff: 2, flare: 0.36, hemBack: 66, scarfUp: 46, lan: -66 },
  ] },
  dashEnd: { loop: false, vel: [120, 0], frames: [
    { d: 5, hip: 6, lean: -10, head: -4, fF: [6, 0], fB: [-4, 0], fa: 70, ff: 20, flare: 0.5, hemBack: -20, lan: 40 },     // front foot braces
    { d: 5, hip: 6, lean: 16, head: 4, fF: [4, 0], fB: [-3.4, 0], fa: 45, ff: 30, flare: 0.5, lan: 10 },                   // crouched brake
  ] },
  // ---- wall slide (wall on the facing side; back to camera-side): hand up on the wall, boot braced
  wall: { loop: true, air: true, vel: [0, 60], wall: true, frames: [
    { d: 8, x: 0, hip: 9, lean: 8, head: -22, fF: [3.6, -5], fB: [0.2, -3.2], fa: 142, ff: 14, flare: 0.5, hemBack: 50, scarfUp: 120, lan: -20 },
    { d: 8, x: -0.6, hip: 9, lean: 7, head: -22, fF: [3.6, -5.5], fB: [0, -3.0], fa: 146, ff: 10, flare: 0.55, hemBack: 56, scarfUp: 130, lan: -24 },
  ] },
  wallJump: { loop: false, air: true, vel: [150, -270], frames: [
    { d: 4, hip: 8, lean: 14, head: -8, lt: -42, ls: 10, bt: -20, bs: 40, fa: 120, ff: 10, ba: 140, bf: 0, flare: 0.7 },      // kick off
    { d: 5, hip: 8, lean: 26, head: 6, lt: 75, ls: 135, bt: 62, bs: 135, fa: 60, ff: 70, flare: 0.25, lan: -20 },           // tuck
    { d: 600, hip: 8, lean: 24, head: 6, lt: 72, ls: 130, bt: 58, bs: 130, fa: 62, ff: 66, flare: 0.3, lan: -20 },
  ] },
  // ---- hurt / death
  hurt: { loop: false, air: true, vel: [-160, -140], frames: [
    { d: 5, hip: 8, lean: -24, head: -16, lt: 26, ls: 30, bt: -30, bs: 40, fa: 132, ff: 20, ba: 150, bf: 10, flare: 0.8, eyes: 1, lan: 60 },
    { d: 600, hip: 8, lean: -14, head: -8, lt: 20, ls: 40, bt: -20, bs: 50, fa: 110, ff: 30, ba: 120, bf: 20, flare: 0.6, lan: 40 },
  ] },
  death: { loop: false, frames: [
    { d: 10, hip: 4, lean: 14, head: 14, fF: [4, 0], fB: [-3.2, 0], fa: 40, ff: 30, flare: 0.7 },               // knees buckle
    { d: 12, hip: 3, lean: 46, head: 24, fF: [3, 0], fB: [-4, 0], fa: 70, ff: 20, flare: 0.8 },                 // slump
    { d: 16, hip: 2.4, lean: 78, head: 14, fF: [2, 0], fB: [-5, 0], fa: 90, ff: 10, flare: 0.9, lan: 50 },     // collapse
    { d: 600, hip: 2.2, lean: 82, head: 14, fF: [2, 0], fB: [-5, 0], fa: 92, ff: 8, flare: 0.9, eyes: 0, lan: 50 },
  ] },
  // ---- hook chain: throw (arm aimed at the ring — controller sets `aimDeg`), then swing
  hookThrow: { loop: false, air: true, vel: [60, -60], frames: [
    { d: 4, hip: 8, lean: 6, head: -10, lt: 20, ls: 30, bt: -14, bs: 40, fa: 128, ff: 0, flare: 0.6 },
    { d: 600, hip: 8, lean: 4, head: -14, lt: 14, ls: 24, bt: -12, bs: 36, fa: 128, ff: 0, flare: 0.6 },
  ] },
  swing: { loop: true, air: true, vel: [150, 0], frames: [
    { d: 8, hip: 8, lean: 0, head: -10, lt: 18, ls: 22, bt: -8, bs: 30, fa: 145, ff: 0, flare: 0.6 },
    { d: 8, hip: 8, lean: 0, head: -10, lt: 22, ls: 28, bt: -4, bs: 36, fa: 145, ff: 0, flare: 0.65 },
  ] },
  // ---- flare: lantern lifted high, burst, lower
  flare: { loop: false, frames: [
    { d: 6, hip: 7.4, lean: -4, head: -10, fF: [2.5, 0], fB: [-3, 0], fa: 100, ff: 20, lanHand: true, bladeTuck: true, flare: 0.5 },
    { d: 6, hip: 8.2, lean: -12, head: -20, fF: [2.5, 0], fB: [-3, 0], fa: 126, ff: 0, lanHand: true, bladeTuck: true, flare: 1.0, ev: 'flare' },
    { d: 18, hip: 8.2, lean: -12, head: -20, fF: [2.5, 0], fB: [-3, 0], fa: 126, ff: 0, lanHand: true, bladeTuck: true, flare: 0.9 },
    { d: 8, hip: 7.6, lean: 2, head: -4, fF: [2, 0], fB: [-2.5, 0], fa: 60, ff: 30, flare: 0.4 },
  ] },
  // ---- interact / kneel at a Wayflame (hold last frame while kneeling)
  kneel: { loop: false, frames: [
    { d: 6, hip: 6, lean: 12, head: 10, fF: [3.5, 0], fB: [-3, 0], fa: 40, ff: 30, flare: 0.5 },
    { d: 600, hip: 4.2, lean: 10, head: 26, fF: [4, 0], fB: [-3.4, 0], fa: 72, ff: 22, flare: 0.7, lan: 10 },
  ] },
  // ---- ability get: crouch, then rise with arms raised, cloak flared, floating 2 px
  abilityGet: { loop: false, frames: [
    { d: 10, hip: 6, lean: 16, head: 20, fF: [3, 0], fB: [-3, 0], fa: 30, ff: 30, flare: 0.5 },
    { d: 8, y: -1, hip: 8.4, lean: -4, head: -16, fF: [2, 0], fB: [-2, 0], fa: 128, ff: 10, ba: 205, bf: 0, flare: 0.8, bladeTuck: true },
    { d: 600, y: -2, hip: 8.6, lean: -10, head: -26, fF: [1.5, 0], fB: [-1.5, 0], fa: 132, ff: 20, ba: 215, bf: 0, flare: 1.0, bladeTuck: true },
  ] },
};

// Frame lookup by elapsed ticks. Returns { frame, index, done }.
export function clipFrame(clip, ticks) {
  const fr = clip.frames;
  let total = 0; for (const f of fr) total += f.d;
  let t = ticks;
  if (clip.loop) t = ((t % total) + total) % total;
  let acc = 0;
  for (let i = 0; i < fr.length; i++) { acc += fr[i].d; if (t < acc) return { frame: fr[i], index: i, done: false }; }
  return { frame: fr[fr.length - 1], index: fr.length - 1, done: true };
}
export function clipLength(clip) { return clip.frames.reduce((a, f) => a + f.d, 0); }
