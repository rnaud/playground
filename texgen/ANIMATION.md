# Animation

Most figure animations are procedural. The hero’s run now retargets the original Super Mario 64
`MARIO_ANIM_RUNNING` (`0x72`) clip; `anim.js` blends it with the procedural actions, and `app.js` places the meshes.

Pick an animation under **Animation** in the Shape panel, or press **Show all animations** for a sheet of every one.
Deep links: `#asset=woman&clip=dance` plays one, `&ct=0.4` freezes it at that second, `&sheet=3` opens the sheet.

## Original Mario 64 run on the hero

The hero has separate thigh and shin meshes and distinct hip, knee and ankle joints. Previously its knee and
ankle occupied the same point, leaving one rigid leg; that could not reproduce the source knee bends.
The other characters retain their own rigs and animation families.

`motion/sm64-run-data.js` contains the 72 source frames’ joint rotations and vertical motion, extracted from
Jumpman’s local Mario GLB by `analysis/export-sm64-run.mjs`. The animation is Nintendo’s original motion;
this is not a newly authored procedural imitation. No source model or texture is included.

`sm64-run.js` converts source bone axes into the hero’s rest frames and reconstructs the hierarchy using the
hero’s limb lengths. Quaternions interpolate between frames. Local joint rotations blend into and out of the
run, retaining limb lengths, including interrupted stop/restart transitions. The original pose has a much
larger hand arc than the previous fixed-elbow swing, so its speed-driven cadence caps at **2 cycles/s**
(4 steps/s). The gallery uses the same 2-cycle/s clock. Three frames on either side of the loop boundary are
blended to avoid exposing the source’s last-to-first wrist flick at this slower rate.

This is a fitted port, not bit-for-bit SM64 playback: proportions, cadence, loop blending and visual floor
correction differ. The source game’s procedural torso-lean callbacks are not part of the exported clip.
The controller still owns position, facing and jump height; imported run influence releases within 60 ms of
takeoff. Top-speed foot sliding remains because the hero’s very short legs cannot cover the controller’s travel
at this cadence. Other actions are still procedural.

Verification: `node --test texgen/tests/*.test.mjs`; `tests/motion-browser.mjs` captures 216 consecutive in-game
frames of running, stopping, a real jump and a reversal side flip; `tests/experience-browser.mjs webkit` checks
mobile layouts, touch jumping and all 27 playable characters. See the [motion audit](audits/hero-motion/).

## Animate from text

Under **Animation**, *Animate from text* turns a described action ("waves with the right hand", "sits down", "jumps up
high") into one more clip in the list, for every person. It runs in the browser: [SprongMotion-14M](https://huggingface.co/SegerEnd/SprongMotion-14M)
by Seger Endendijk (Apache-2.0) in its WebAssembly runtime, in a worker (`sprong-worker.js`). The 128 KB runtime is
vendored in `vendor/sprongmotion/`; the 33 MB model is fetched from Hugging Face on first use, checked against its
published SHA-256 and kept in the browser's cache. A 4 s clip takes about half a second.
Deep link: `#asset=woman&motion=waves+with+the+right+hand` (`&take=3`, `&seconds=4`, `&travel`, `&loop`).

The model gives 22 joint positions at 20 fps on its own skeleton. `sprong.js` does not play that skeleton. Each frame
is read as a pose in the terms above (hips and chest turned, hands in arm lengths from the shoulder, feet in leg lengths
from where they stand, toe pitch, knee and elbow directions), and the usual solver fits it to the figure. So the same
clip works on the agent, the ogre and the round hero, hands stay out of bellies, skirts drape and soles stay on the floor.

- "Standing" is the model's own stance at ease, measured from its output (`STAND`), not its zero pose, whose head and
  toe bones point forward. A figure in that stance stands as it was built.
- The model's left is the figure's +x side (`R` in `anim.js`): both face +z.
- Height off the ground is scaled by body height, not leg length, or a short-legged toon would hop a few centimetres.
  A frame is airborne only once a toe pointed straight down would clear the floor.
- **Cover ground** moves the figure as the motion travels (the pose key `x` was added for this); the viewer's shadow
  and camera follow. Off, it stays over the spot but still turns. **Seamless loop** asks the model for a cycle.

- Recorded arms hang close to the body, where the solver's hand-written-clip rules misfire: stepping the whole arm
  clear of the trunk made the hands jump as they swung past the hip. These clips set `soft`: only the hand is pushed out
  of the body, a push fades towards the middle of what is in the way, and, played live, the solver's own corrections
  (the push, the lift that rests the figure on the floor) are eased over a few frames. The floor always holds (`gr` 1).

What it does not do: the head only nods and tilts (one head joint gives no turn of the face), fingers do not move,
creatures are left out, and on a very round toon a hand raised beside the head is pushed forward of it. The model
itself misses sometimes: try another take or other words, one action per prompt.

Checks: `tests/sprong.test.mjs` (a synthetic skeleton through the retargeter and solver); in the console,
`__texgen.strip([clip names], 8)` draws film strips of clips from a fixed camera and `__sprong.last` holds the last
motion. Measured on 14 generated clips across the 24 people: no sole under the floor, and planted feet slide about
0.1 to 0.2 % of body height a frame while walking. Played live at 60 fps, 7 clips (walk, run, dance, clap,
sit, lie, jump) on the 24 people: no joint jumps more than 3 % of body height in a frame, except the sprout's one-piece
stub legs in a run and one frame each in three other pairings.

## What the games have, and what we had

Counted from the models' own animation lists (the models themselves are not in this repository):

| | Clips | Families |
|---|---|---|
| Mario | 209 | idle and fidgets, walk, run, tiptoe, turn and skid, single/double/triple jump, backflip, side flip, long jump, dive and slide, punches and kick, ground pound, landings, ledge hang and climb, wall kick, crawl, swim, fly, carry and throw, hurt and die |
| Ocarina townsfolk (32 figures) | 1 each | a standing idle (talking and gestures are played by the game on top) |
| Ocarina enemies (39 figures) | 100 | idle, walk, run, jump, land, attack (slash, bite, grab, shoot, throw), block, hit, damaged, death, burrow |

We had one walk swing for every figure. The gap was everything else.

## How it works

After a study of procedural motion (a gait clock, foot placement, two-bone IK, springs, squash and stretch):

- **Skeleton.** root, hips, chest, head, upper arm / forearm / hand / held thing, thigh / shin / foot, plus a skirt and
  a tail (the hero's scarf). The builder reports the joints (`parts.rig`); every piece names its bone. Rings shared
  across a joint are weighted between the two bones, so elbows, knees, waist and neck bend without opening.
- **A clip is a function of time** that fills a pose: where each hand and foot should be, how hips, chest and head
  turn, squash, and flags (on the ground or in the air, held things aimed or put away). Hands are given in arm
  lengths and feet in leg lengths, so one clip fits a lanky guard and a round sprout.
- **The solver** places hips, chest and head, then each leg and arm by two-bone IK. Feet do not cross, soles stay on
  the floor, hands and forearms are pushed out of the trunk, head, legs and skirt, a one-piece toon leg only lifts as
  far as the belly allows, and a figure lying, sitting or rolling rests on its real lowest point.
- **Gait.** Walks and runs come from a gait clock driven by ground speed: a foot stands for part of the cycle and moves
  back, then swings forward on an arc. Cadence is capped, so stylized foot sliding remains at high speeds. Toons
  cap at 2.2 cycles/second and use a larger run stride with stable bent-elbow shoulder swings.
- **Skirts** hang: each ring is pushed out by the leg above it, cloth is only so long, and the hem lies on the floor.
  In a long skirt a figure kneels to sit.
- **Overlap.** Hands, head, chest twist and squash follow through springs; clips cross-fade over 0.16 s (0.06 s on in-game takeoff); the head
  and chest turn to look at a point (the player, in the worlds).
- **Held things** stay upright in a hand that carries them, and that hand gestures less; a one-handed gesture is
  mirrored to the free hand.

## The clips (65, plus any you describe)

- **Moving:** idle, walk, run, tiptoe, walk backwards, sidestep, lurch, chase, push, carry overhead, hold overhead, turn on the spot, yawn, stretch, crouch, crawl, skid.
- **Jumping:** jump, double jump, triple jump, backflip, side flip, long jump, fall, land, ground pound, wall kick, ledge hang, climb up, dive, belly slide, slide kick.
- **Fighting:** punch, kick, slash, overhead chop, thrust, block, roll, throw, pick up, hurt, fall down.
- **People:** talk, wave, nod, shake head, bow, cheer, hold up a find, point, think, clap, laugh, look around, cower, stamp, shiver, dance, play a flute, sit, sleep.
- **Swimming, climbing:** tread water, swim, climb a ladder.

In the worlds the avatar picks its clip from the movement state (run, the three jumps, backflip, side flip, long
jump, ground pound, wall kick, ledge and climb, land, skid, crouch, hurt, and the moves listed under "Moves the
player has"). Townsfolk idle, talk and look at you; ghouls lurch, chase and slash; the skeleton blocks and slashes;
the ogre chops.

## Moves the player has

`player.js` is the movement; `stepWalk` in `app.js` picks the clip that goes with what it is doing.

| Move | How | Clip |
|---|---|---|
| Crawl | crouch and push the stick | `crawl` |
| Punch | action button, standing or walking | `punch` |
| Dive | action button at a run, or in the air | `dive`, then `slide` on the belly until it wears off; jump rolls out of it |
| Slide kick | crouch and action at a run | `slidekick` |
| Pick up, carry, throw | action button in front of a crate or barrel; again to throw | `pickup`, `hold`, `carry`, `throw` |
| Swim | walk or fall into deep water (village pond, castle moat) | `tread` when still, `swim` when moving; jump leaps out |
| Ladder | walk into one (village, castle, snow) | `ladder`, timed by how far you have climbed; jump kicks off |
| Turn on the spot | reverse the stick from rest | `turn` |
| Left alone | six seconds without input | `search`, `yawn`, `stretch` in turn, and after 36 seconds `sit` |

A punch, a dive or a slide kick beats an enemy as landing on it does, with the same rules: armour stops it, spikes
hurt you. A thrown crate strikes whatever it hits. While carrying you walk slower and only jump plainly; being hurt
knocks the crate out of your hands.

Mouths move in talk: the mouth is its own texture on the face, and an open drawing of it is swapped in and out
while its owner plays `talk`, `laugh`, `cheer`, `yawn`, `scared` or `angry`, as the eyelids are swapped to blink.

## Creatures

A monster is a few rigid pieces, so it gets a simpler rig than a person: a small tree of joints, no solver. A build
returns `parts.rig = { H, nodes, clips, loose }`. `nodes` maps a joint's name to `[parent, x, y, z]`; each piece names
its joint in `bone`. A clip is `{ label, dur, move, fn(n, t, c) }`: `n('jaw')` is that joint's pose (`x y z` in body
heights, `rx ry rz`, `s sx sy sz`), `t` is seconds, `c.ph` is distance travelled in body heights (for steps), and
`c.inp` is what the world passes in (a spitter's shot position). `move: 1` makes the clip run on distance, not time.
The same viewer, contact sheet, deep links and checks work for them (`makeBeast`, `updateBeast` in `anim.js`).

Every monster has the clips its behaviour needs and no others: a wait, a way of moving, what it does to you, being
hit, and its own end (the burr is flattened, the slime becomes a puddle, the caterpillar goes segment by segment,
the plant wilts, the beetle spins on its back). Things that hide shrink into the ground; they are not moved under it.

How each one behaves is `brain` in `app.js`, one case per `ai`: walker, stalker, shell, charger, hopper, swooper,
biter, dropper, fader, shooter, burrower, leaper, fighter, brute. A behaviour is a few named states with timers. Each
frame it returns a speed, a way to face, a clip, and how the enemy can be touched: `hot` (it hurts), `armour`
(landing on it does nothing), `spiky` (landing on it hurts), `gone` (not there), `strike` (the reach of a blow this
frame). Enemies have hit points (`hp`), and beaten ones play their `die` clip before they vanish.

## Checking

- `__texgen.collide(name)` in the console: for every clip at six moments, how deep any piece sits inside another
  beyond the modelled overlap, how many edges of an open piece cut another, and how far anything is under the floor.
- `__texgen.audit(name, tweaks, clips)` with `#audit`: inside faces showing, from 24 directions.
- `__texgen.sheet(which, yaw)`: the contact sheet.

## Not done

- Still missing against Mario's list: flying, tree climbing (poles can be climbed, see WORLDS.md), swimming under water (you float; there is no
  diving down), hanging from a ceiling, separate start and stop steps.
- Enemies do not use the new moves, and nobody but the player swims, climbs or carries.
- Creatures fight each other and townsfolk run away (see CHARACTERS.md, twelfth pass), but nobody dodges, calls for
  help or fights in a group.
- Fingers do not move: a hand is open, curled or a fist as built. The ghoul's and skeleton's fanged mouths have no
  open drawing, so they do not move.
- An elder's staff aimed in a thrust still touches the robe; long hair and a scarf can touch a head tipped far
  back; a short tabard splays stiffly in a deep crouch.
- Seen from under the floor, a knee folded right up in a roll shows a sliver of the inside of the leg.
- The foundry has no ladder.

## Hero motion audit

See [the recorded comparison](audits/hero-motion/) for consecutive frames, full-speed/slow playback and measurements.
Ground contact is discrete across clip transitions. One-piece leg reach may correct grounded poses, but never
adds height in flight. The side flip turns the body sideways during its roll so rotation follows local +Z travel,
then restores its forward orientation before landing. The controller continues to own world position and facing.


## Coastal acting

`emotions.js` owns the per-actor expression and social state. `anim.js` adds eleven `emote_*` clips plus `greet`, `listen` and `converse`; gestures have arrival, hold and release phases rather than rapid looping arm swings. Faces ease between analytic eye/mouth profiles, with independent blinks and phrase-based speech. `stepWalk` gives movement, jumping and gameplay actions priority over voluntary gestures. The eight families in `proportions.js` share this rig with real knees and elbows. See [CAST.md](CAST.md) for controls, state preservation and validation.
