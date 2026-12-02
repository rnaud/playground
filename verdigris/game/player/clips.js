// game/player/clips.js — Wren's animation clips, encoded from references/anim/wren-*/ (frames +
// NOTES.md + metrics.txt). Pose stepping: each frame is held for `d` sim ticks (60 Hz); 5 ticks ≈ 12 fps.
// Frame fields = pose params (see rig.js DEFAULT_POSE) + optional `ev` (event name) and `hit`
// (attack box in local facing-right coords: [x0, y0, x1, y1] relative to the feet, y down).
// `vel` / `air` are only hints for the pose sheet's secondary-motion settle.

const STAND = { hip: 8, lean: 3, fF: [1.4, 0], fB: [-1.6, 0], fa: 12, ff: 22, curl: true };
const S = (o) => ({ ...STAND, ...o });
const mirrorRun = (f) => ({ ...f, lt: f.bt, ls: f.bs, bt: f.lt, bs: f.ls });

// ---- run: 8-frame stride (loop f025–f032), lean ~15°, hood tilted back, 1 px bob twice per cycle
const RUN_BASE = { hip: 8.6, lean: 15, head: 12, plant: true, fa: 40, ff: 50, flare: 0.35, hemBack: 28, hemLen: 0.62, hemFront: 0.55, scarfUp: 30 };   // shorter hem so the stride reads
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
  // ---- turn / skid: 15 deg back-lean brace with the front boot dug in, then pivot (dust from the controller)
  turn: { loop: false, vel: [-60, 0], frames: [
    { d: 4, hip: 6, lean: -18, head: -6, fF: [5, 0], fB: [-3, 0], fa: 70, ff: 20, flare: 0.6, hemBack: -40, scarfUp: -20, lan: -45, ev: 'skid' },
    { d: 4, hip: 6.8, lean: 4, head: -4, fF: [3.4, 0], fB: [-3.4, 0], fa: 35, ff: 30, flare: 0.5, lan: 20 },
  ] },
  // ---- jump (wren-jump f015–f030): squat anticipation -> stretch -> tucked rise; hook hangs on its pendulum
  jump: { loop: false, air: true, vel: [40, -260], frames: [
    { d: 2, hip: 4.6, lean: 12, head: 6, fF: [3.2, 0], fB: [-3.2, 0], fa: 35, ff: 35, sx: 1.12, sy: 0.88, flare: 0.95, lan: 25 },      // squat
    { d: 3, hip: 9, lean: 4, head: -4, lt: 4, ls: 6, bt: -10, bs: 14, fa: 25, ff: 20, sx: 0.88, sy: 1.12, flare: 0.15, scarfUp: -10 },  // stretch
    { d: 5, hip: 8, lean: 8, head: -6, lt: 55, ls: 105, bt: 25, bs: 110, fa: 55, ff: 50, flare: 0.8, lan: -30 },                        // rise: knees tucked
    { d: 600, hip: 8, lean: 8, head: -6, lt: 60, ls: 115, bt: 30, bs: 115, fa: 60, ff: 50, flare: 0.9, lan: -35 },
  ] },
  apex: { loop: true, air: true, vel: [40, 0], frames: [
    { d: 6, hip: 8, lean: 6, head: -4, lt: 62, ls: 120, bt: 32, bs: 118, fa: 75, ff: 40, flare: 1.0, lan: -45, lanY: -1 },             // bell: hem spread wide
    { d: 6, hip: 8, lean: 6, head: -4, lt: 60, ls: 116, bt: 30, bs: 114, fa: 72, ff: 44, flare: 1.0, lan: -40, lanY: -1 },
  ] },
  fall: { loop: true, air: true, vel: [40, 300], frames: [
    { d: 6, hip: 8, lean: 8, head: -2, lt: 14, ls: 22, bt: -16, bs: 38, fa: 95, ff: 30, flare: 0.9, lan: -60, lanY: -2 },
    { d: 6, hip: 8, lean: 8, head: -2, lt: 18, ls: 18, bt: -12, bs: 44, fa: 100, ff: 26, flare: 0.95, lan: -64, lanY: -2 },
  ] },
  land: { loop: false, frames: [
    { d: 3, hip: 3.6, lean: 30, head: 8, fF: [3.8, 0], fB: [-3.4, 0], fa: 60, ff: 30, sx: 1.2, sy: 0.8, flare: 1.0, lan: 30, ev: 'land' },
    { d: 3, hip: 4.4, lean: 24, head: 6, fF: [3.6, 0], fB: [-3.2, 0], fa: 50, ff: 30, sx: 1.1, sy: 0.9, flare: 0.9, lan: 20 },
    { d: 4, hip: 7, lean: 8, fF: [2, 0], fB: [-2.2, 0], fa: 25, ff: 25, flare: 0.4 },
  ] },
  // ---- 3-hit chain-blade combo (wren-attack). Frame data (60 Hz): 3/4/10, 3/4/10, 5/5/16.
  // Low wide stance (hip -3, feet 10 px apart, torso 10-14 deg forward); smears: white frame, cyan frame, clear.
  atk1: { loop: false, frames: [
    { d: 3, hip: 5.4, lean: -2, head: -2, fF: [5, 0], fB: [-5, 0], blade: [168, 7], flare: 0.5, ev: 'swing' },             // wind-up: blade pulled behind
    { d: 2, hip: 5, lean: 12, head: 10, fF: [5.5, 0], fB: [-5, 0], blade: [-2, 22], smear: [150, -2, 21, 3, 0.18, 0], flare: 0.8, hemBack: 40, reach: true, hit: [5, -19, 27, -5] },
    { d: 2, hip: 5, lean: 12, head: 10, fF: [5.5, 0], fB: [-5, 0], blade: [0, 24], smear: [70, 0, 23, 3, 0.2, 1], flare: 0.8, hemBack: 40, reach: true, hit: [5, -19, 27, -5] },
    { d: 5, hip: 5, lean: 10, head: 8, fF: [5.5, 0], fB: [-5, 0], blade: [6, 22], flare: 0.6, hemBack: 30, reach: true },
    { d: 5, hip: 5.8, lean: 6, fF: [5, 0], fB: [-5, 0], blade: [40, 9], flare: 0.4 },
  ] },
  atk2: { loop: false, frames: [
    { d: 3, hip: 5.2, lean: 18, head: 8, fF: [5.5, 0], fB: [-5, 0], blade: [62, 10], flare: 0.5, ev: 'swing' },             // low front, torso twisted
    { d: 2, hip: 5.6, lean: 6, head: -6, fF: [5.5, 0], fB: [-5, 0], blade: [-48, 19], smear: [62, -48, 19, 3, 1, 0], flare: 0.7, reach: true, hit: [3, -30, 23, -3] },
    { d: 2, hip: 6, lean: 0, head: -10, fF: [5, 0], fB: [-5, 0], blade: [-96, 16], smear: [10, -96, 18, 3, 1, 1], flare: 0.7, reach: true, hit: [-2, -34, 20, -10] },
    { d: 5, hip: 6, lean: -4, head: -8, fF: [5, 0], fB: [-5, 0], blade: [-132, 12], flare: 0.6, reach: true },               // hook overhead
    { d: 5, hip: 5.8, lean: 4, fF: [5, 0], fB: [-5, 0], blade: [-172, 9], flare: 0.4 },                                     // swung behind
  ] },
  atk3: { loop: false, frames: [
    { d: 3, hip: 7, lean: -6, head: -10, fF: [3.5, 0], fB: [-4, 0], blade: [-120, 13], smear: [-20, -120, 13, 2, 0.55, 1], flare: 0.6, reach: true, ev: 'swing' },   // arm raised, whirl
    { d: 2, hip: 7, lean: -8, head: -10, fF: [3.5, 0], fB: [-4, 0], blade: [-205, 16], smear: [-110, -205, 15, 2, 0.5, 1], flare: 0.7, reach: true },
    { d: 3, hip: 4.4, lean: 20, head: 6, fF: [6.5, 0], fB: [-6, 0], blade: [16, 24], smear: [-150, 16, 23, 3, 0.72, 0], gsmear: [3, 30, 0], flare: 1.0, hemBack: 30, reach: true, hit: [-8, -30, 30, 1], ev: 'heavy' },
    { d: 2, hip: 3.8, lean: 24, head: 8, fF: [6.5, 0], fB: [-6, 0], blade: [30, 20], gsmear: [3, 30, 1], flare: 1.0, hemBack: 30, reach: true, hit: [2, -16, 30, 2] },
    { d: 6, hip: 3.6, lean: 26, head: 8, fF: [6.5, 0], fB: [-6, 0], blade: [60, 13], gsmear: [6, 30, 2], flare: 0.8 },        // low crouched follow-through (top ~19 px)
    { d: 5, hip: 5, lean: 16, fF: [5, 0], fB: [-5, 0], blade: [70, 9], flare: 0.5 },
    { d: 5, hip: 7, lean: 6, fF: [2.5, 0], fB: [-3, 0], flare: 0.3 },
  ] },
  // ---- up-attack (3/4/10): looks up, blade arcs overhead front -> back
  atkUp: { loop: false, frames: [
    { d: 3, hip: 7, lean: 6, head: -10, fF: [3, 0], fB: [-3.5, 0], blade: [24, 8], flare: 0.4, ev: 'swing' },
    { d: 2, hip: 7.6, lean: -4, head: -24, fF: [3, 0], fB: [-3.5, 0], blade: [-62, 17], smear: [14, -62, 17, 3, 1, 0], flare: 0.6, reach: true, hit: [-10, -36, 14, -12] },
    { d: 2, hip: 7.6, lean: -6, head: -26, fF: [3, 0], fB: [-3.5, 0], blade: [-122, 17], smear: [-40, -138, 17, 3, 1, 1], flare: 0.6, reach: true, hit: [-14, -36, 10, -12] },
    { d: 5, hip: 7.6, lean: -6, head: -20, fF: [3, 0], fB: [-3.5, 0], blade: [-150, 12], flare: 0.5, reach: true },
    { d: 5, hip: 7.4, lean: 2, head: -6, fF: [2, 0], fB: [-2.5, 0], flare: 0.3 },
  ] },
  // ---- down-attack in air (pogo): legs tucked, blade arcs underneath
  atkDown: { loop: false, air: true, vel: [0, 120], frames: [
    { d: 3, hip: 8, lean: 10, head: 6, lt: 55, ls: 110, bt: 30, bs: 110, blade: [-60, 8], flare: 0.6, scarfUp: 60, ev: 'swing' },
    { d: 2, hip: 8, lean: 18, head: 14, lt: 50, ls: 100, bt: 25, bs: 100, blade: [62, 17], smear: [-12, 72, 17, 3, 1, 0], flare: 0.8, scarfUp: 60, reach: true, hit: [-9, -6, 11, 21] },
    { d: 2, hip: 8, lean: 20, head: 14, lt: 50, ls: 100, bt: 25, bs: 100, blade: [138, 16], smear: [40, 150, 17, 3, 1, 1], flare: 0.8, scarfUp: 60, reach: true, hit: [-11, -6, 9, 21] },
    { d: 5, hip: 8, lean: 14, head: 8, lt: 50, ls: 100, bt: 25, bs: 100, blade: [150, 12], flare: 0.7, scarfUp: 60 },
    { d: 5, hip: 8, lean: 6, lt: 30, ls: 60, bt: 0, bs: 60, flare: 0.6 },
  ] },
  // ---- ember dash (wren-dash f018–f028): whole body pitched ~34 deg, back leg straight behind, cloth flat back
  dash: { loop: true, air: true, vel: [400, 0], frames: [
    { d: 3, hip: 6, lean: 32, head: 14, lt: 62, ls: 70, bt: -62, bs: 0, fa: 105, ff: 0, flare: 0.25, hemBack: 78, scarfUp: 70, lan: -75 },
    { d: 3, hip: 6, lean: 32, head: 14, lt: 60, ls: 74, bt: -64, bs: 0, fa: 100, ff: 4, flare: 0.3, hemBack: 74, scarfUp: 66, lan: -70 },
  ] },
  dashEnd: { loop: false, vel: [120, 0], frames: [
    { d: 5, hip: 5.6, lean: -14, head: -4, fF: [6.5, 0], fB: [-4, 0], fa: 70, ff: 20, flare: 0.6, hemBack: -20, lan: 40, ev: 'brace' },  // front foot braces (sparks)
    { d: 5, hip: 4.6, lean: 18, head: 4, fF: [4, 0], fB: [-3.6, 0], fa: 45, ff: 30, flare: 0.6, lan: 10 },                               // crouched brake (top ~19)
  ] },
  // ---- wall slide (wall on the facing side): glove flat on the wall at head height, front boot braced at
  // 1/3 height, back knee drawn up, hood tip away from the wall, hem + scarf lifted up and away.
  wall: { loop: true, air: true, vel: [0, 60], wall: true, frames: [
    { d: 8, x: -0.5, hip: 9.5, lean: 6, head: -24, fF: [4.2, -6], fB: [0.6, -4.6], handAt: [4.8, -18.5], glove2: true, glove3: true, flare: 0.55, hemBack: 60, scarfUp: 45, lan: -20 },
    { d: 8, x: -0.5, hip: 9.5, lean: 6, head: -24, fF: [4.2, -6.5], fB: [0.4, -4.2], handAt: [4.8, -19], glove2: true, glove3: true, flare: 0.6, hemBack: 66, scarfUp: 52, lan: -24 },
  ] },
  // wall jump: sprite already mirrored away from the wall (controller flips facing). Kick with arms out,
  // then a ~14x14 tuck ball with the cloak wrapped round it.
  wallJump: { loop: false, air: true, vel: [150, -270], frames: [
    { d: 4, hip: 8, lean: 18, head: -6, lt: 30, ls: 40, bt: -55, bs: 0, fa: 95, ff: 0, ba: -95, bf: 0, reach: true, flare: 0.8, hemBack: 30 },   // kick off
    { d: 5, y: -2, hip: 6, lean: 40, head: 20, lt: 110, ls: 160, bt: 95, bs: 160, fa: 60, ff: 110, flare: 0.05, hemLen: 0.55, hemBack: -60, lan: -10 },   // tuck ball <= 14x14              // tuck ball
    { d: 600, y: -2, hip: 6, lean: 36, head: 18, lt: 105, ls: 158, bt: 90, bs: 158, fa: 62, ff: 105, flare: 0.08, hemLen: 0.6, hemBack: -50, lan: -10 },
  ] },
  // ---- hurt: 1 white frame with the hood snapped back + squash, then knockback with arms flung back
  hurt: { loop: false, air: true, vel: [-160, -140], frames: [
    { d: 2, hip: 7.6, lean: -20, head: -24, lt: 20, ls: 30, bt: -24, bs: 40, fa: -50, ff: -10, ba: -70, bf: 0, sx: 1.06, sy: 0.94, flare: 0.8, white: true },
    { d: 4, hip: 8, lean: -26, head: -18, lt: 26, ls: 30, bt: -30, bs: 40, fa: -60, ff: -20, ba: -85, bf: -10, flare: 0.9, lan: 60 },
    { d: 600, hip: 8, lean: -16, head: -10, lt: 20, ls: 40, bt: -20, bs: 50, fa: -30, ff: 10, ba: -50, bf: 10, flare: 0.7, lan: 40 },
  ] },
  // ---- death: buckle (top ~18) -> knees (top ~14) -> slump forward; lantern rolls 3 px away and dims
  death: { loop: false, frames: [
    { d: 10, hip: 5, lean: 12, head: 16, fF: [3.4, 0], fB: [-3, 0], fa: 20, ff: 20, flare: 0.6 },
    { d: 12, hip: 4, lean: 40, head: 20, lt: 30, ls: 120, bt: 5, bs: 100, plant: true, fa: 10, ff: 10, flare: 0.5, lanGround: -5 },
    { d: 16, hip: 3.4, lean: 70, head: 16, lt: 40, ls: 130, bt: 10, bs: 110, plant: true, fa: 20, ff: 10, flare: 0.4, lanGround: -7 },
    { d: 600, hip: 3, lean: 80, head: 10, lt: 45, ls: 135, bt: 12, bs: 112, plant: true, fa: 30, ff: 0, flare: 0.4, eyes: 0, lanGround: -8 },
  ] },
  // ---- hook chain: wind-up (arm back), then the arm extends at the ring (controller aims `fa`); swing
  hookThrow: { loop: false, air: true, vel: [60, -60], frames: [
    { d: 3, hip: 8, lean: -6, head: -8, lt: 20, ls: 30, bt: -14, bs: 40, fa: -150, ff: 20, flare: 0.6, windup: true, reach: true },   // arm cocked behind the hood
    { d: 600, hip: 8, lean: 8, head: -14, lt: 14, ls: 24, bt: -12, bs: 36, fa: 135, ff: 0, flare: 0.7, reach: true },
  ] },
  swing: { loop: true, air: true, vel: [150, 0], frames: [
    { d: 8, hip: 8, lean: 0, head: -10, lt: 30, ls: 50, bt: -8, bs: 30, fa: 145, ff: 0, flare: 0.6, reach: true },
    { d: 8, hip: 8, lean: 0, head: -10, lt: 34, ls: 56, bt: -4, bs: 36, fa: 145, ff: 0, flare: 0.65, reach: true },
  ] },
  // ---- flare: lantern hoisted above the hood on a straight arm, ring flash, lower
  flare: { loop: false, frames: [
    { d: 6, hip: 7, lean: 6, head: -6, fF: [3, 0], fB: [-3.5, 0], fa: 110, ff: 20, lanHand: true, bladeTuck: true, reach: true, flare: 0.5 },
    { d: 2, hip: 8.4, lean: -8, head: -16, fF: [2.5, 0], fB: [-3, 0], fa: 168, ff: 0, lanUp: true, bladeTuck: true, reach: true, flare: 1.0, ring: 10, ev: 'flare' },
    { d: 22, hip: 8.4, lean: -8, head: -16, fF: [2.5, 0], fB: [-3, 0], fa: 168, ff: 0, lanUp: true, bladeTuck: true, reach: true, flare: 0.9 },
    { d: 8, hip: 7.6, lean: 2, head: -4, fF: [2, 0], fB: [-2.5, 0], fa: 60, ff: 30, flare: 0.4 },
  ] },
  // ---- interact / kneel at a Wayflame: one knee down (top ~16), head bowed
  kneel: { loop: false, frames: [
    { d: 6, hip: 6, lean: 12, head: 10, fF: [3.5, 0], fB: [-3, 0], fa: 40, ff: 30, flare: 0.5 },
    { d: 600, hip: 3.2, lean: 24, head: 34, fF: [3.8, 0], bt: 40, bs: 130, fa: 70, ff: 30, flare: 0.8, lanGround: 6 },   // one knee down, top <= 17, lantern set down
  ] },
  // ---- ability get: crouch, then rise with BOTH arms up, relic floating above, cloak flared, float 2 px
  abilityGet: { loop: false, frames: [
    { d: 10, hip: 6, lean: 16, head: 20, fF: [3, 0], fB: [-3, 0], fa: 30, ff: 30, flare: 0.5 },
    { d: 8, y: -1, hip: 8.6, lean: -4, head: -12, fF: [2, 0], fB: [-2, 0], fa: 160, ff: 0, ba: 200, bf: 0, sx: 0.92, sy: 1.08, flare: 0.8, bladeTuck: true, reach: true, glove2: true, relic: true, relicY: 2 },   // stretch
    { d: 600, y: -2, hip: 8.6, lean: -4, head: -10, fF: [1.5, 0], fB: [-1.5, 0], fa: 158, ff: 4, ba: 202, bf: -4, flare: 1.0, bladeTuck: true, reach: true, glove2: true, relic: true },   // arms in a V above the hood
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
