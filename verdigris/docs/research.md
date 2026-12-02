# VERDIGRIS: research notes (R0)

Owner: research. Practical reference for the design, engine and art agents. Numbers are concrete. Where a
value comes from a shipped game it is labelled (Celeste values come from the public `Player.cs` source;
Hollow Knight values come from community decompiles of `HeroController` and are approximate). Everything else
is a recommendation derived for our 480x270 internal resolution.
Final section, **"Recommendations for Verdigris"**, is the one to implement against.

Conventions: px = internal (480x270) pixels. f = 60 Hz simulation frame (16.67 ms). Velocities are px/s and
accelerations are px/s², unless marked px/f.

---

## 0. What the user references actually demand (read from references/user/*.png)

- **ref1 causeway**: there is one cold teal backlight behind a fog bank. The fog is a bright mint (#8fd6c8)
  where it is backlit and turns to deep teal shadow in the foreground. The stone is warm brown and lit from
  the front/top. It has 4+ depth planes: the near silhouette foliage is nearly black, then the walkway, then
  the columns, then the mid tower, then the far tower in fog. Thin chains hang vertically. Lamp posts are
  small dark silhouettes. Fog clouds are **clustered pixel blobs with stepped (posterised) shading**, not
  smooth gradients.
- **ref2 vault gate**: the whole frame is close to monochrome green. Cyan emissive slit lamps (#7ff2ff) cast
  short falloff pools on the walls. A single warm candle on the floor gives the only warm accent. Most of the
  frame sits in the dark 10-30% range. Vertical ribbing and big masonry blocks give the scale.
- **ref3 lantern city**: night. Hundreds of 1-2 px warm windows (#e8c070), and a few cyan/red ones. Smoke
  plumes rise. The bridges have catenary lamp-strings. Far towers are flattened into near-flat fog-coloured
  silhouettes. A ground fog band hugs the bottom. The character is tiny (about 1/40 of the screen height).
- **ref4 rust sunset**: a strong orange-red sky gradient, a dark blue-grey iron foreground, and **rim light
  on the pipe edges** facing the sky. Grey-purple smoke clouds have stepped shading. The water reflection
  is a horizontal smear.

Common rules: (1) few lights, strong warm/cold contrast. (2) Atmospheric perspective does most of the depth
work. (3) Shading is posterised into 3-5 steps per material. (4) Characters are small against huge
architecture. (5) Emissives (windows, lamps) are the brightest pixels and bloom slightly. (6) Dark
silhouette foreground framing. The lighting pipeline in §5 is designed around these points: stepped light
bands, rim light, fog that brightens when backlit, emissive bloom.

---

## 1. Metroidvania design

### 1.1 Reference games, the transferable lesson from each

| Game | Lesson for us |
|---|---|
| **Super Metroid** | The canonical map: 1 map cell = 1 screen (256x224). Doors are colour-coded by the ability that opens them, so the player remembers locked doors. Crateria acts as a hub. Sequence breaks (wall-jump, bomb-jump, shinespark) are tolerated because the world graph has redundancy. Item rooms are visible before they are reachable ("teasing"). |
| **Hollow Knight** | Interconnected world with a hub (Forgotten Crossroads) under a town (Dirtmouth). Many loops and **one-way shortcuts that open from the far side** (levers, breakable walls, elevators). Benches are the save points and Stag stations give fast travel. The map is bought per area from Cornifer and only updated when sitting at a bench, which turns exploration into a tension loop. On death you leave a "shade" that holds your Geo, a soft penalty with a recovery run. Pogo (down-slash bounce) doubles as both combat and traversal. |
| **Ori (BF / WotW)** | Movement is the core reward. Each ability opens new routes and also re-contextualises old rooms. Escape sequences are tightly scripted chase setpieces. Lighting and particles are layered heavily, but **readability is preserved by keeping the gameplay plane highest-contrast**. |
| **Blasphemous / The Last Faith** | Gothic pixel art at about 640x360. Heavy boss telegraphs with long wind-ups, and punishing but fair windows. Save points (prie-dieu) refill flasks and respawn enemies. Dark palettes stay readable thanks to a rim/back-light on characters. |
| **Dead Cells** | Fast combat feel: short startup, generous hit-stop and big knockback. Art comes from a 3D pipeline (low-poly models rendered tiny with no anti-aliasing, keyframed like 2D). "Runes" (abilities) unlock new biome routes. Their lighting is dynamic per biome on top of the pixel sprites. |
| **Axiom Verge** | Abilities that recontextualise the world (glitch gun, drone, address disruptor). Secrets hidden by visual corruption. Dense room-per-screen map. |
| **Hyper Light Drifter** | Renders at **480x270** (our exact resolution), integer-scaled. Shows how far strong colour design, dithered gradients and few lights can carry 480x270. Very little text. |
| **Eastward** | Custom engine with pixel art plus normal maps, real-time point lights, and depth-based fog and volumetric glows. This proves deferred lighting on pixel art looks "painterly" when the light falloff is soft but the albedo stays crisp. |
| **Sea of Stars** | Dynamic lighting (day/night, torches) on 2D pixel sprites. Lights are smooth, and shadows are cast by the sprites as projected shapes. The lesson is that lighting can be smooth while the *albedo* stays strictly pixel-art and still read as pixel art, as long as every lit result lands on the pixel grid. |
| **Children of Morta** | Hand-pixelled art with per-sprite normal maps and many coloured dynamic lights, plus bloom. Shows lit pixel art at a high light count. |
| **Owlboy** | Very dense pixel art with large-scale parallax. Uses long secondary-motion chains (capes, hair) driven procedurally. |
| **Katana Zero** | One-hit-kill combat clarity. A slash reads instantly via a big smear arc, a 3-5 frame freeze and a screen flash. Uses a chromatic/VHS post-process, but restraint keeps it legible. |

### 1.2 World layout

- **Topology: hub plus loops, not a tree.** Draw the world as a graph. Every district should have at least
  2 connections to other districts (one may be gated), and every district should contain at least 1 internal
  loop. Dead ends are allowed only when they end in a reward.
- **Ability gates.** Each new ability should open 3-6 previously seen-but-blocked spots across *at least 2
  districts*. The player should *see* the gate at least 10 minutes before getting the key. Gate visuals must
  be unique and memorable: steam vent = Dash, brass hook-ring = Hook, smooth tall shaft = Cling, fog-veil =
  Flare, high ledge with heat vent = Updraft.
- **Shortcuts.** Use one-way doors, levers, collapsing ladders and drop-down holes. A shortcut should cut the
  return trip to the last Wayflame to under 30 s. HK's rule is to open a shortcut right before a boss, or
  right after a long dangerous stretch.
- **Sequence breaks.** Allow 1-2 deliberate ones (for example a dash-jump or pogo chain reaching the Hook
  early). Design the critical path so that missing an ability never softlocks: every room exit must be
  reversible, or one-way with a known return.
- **Critical path** about 60% of rooms, optional 40% (secrets, upgrades, lore).
- **Teasing.** Show the reward across a gap, behind glass, or on the far side of a chain bridge.

### 1.3 Rooms

- One map cell = one screen. At a 16 px tile size, a screen is 30 x 16.875 tiles, so **use cells of 30x17
  tiles (480x272)**. The 2 px of extra height are absorbed by camera clamping.
- Room sizes in cells: 1x1 (save/shrine/connector), 2x1 or 3x1 (corridors), 1x2 or 1x3 (shafts), 2x2 or 3x2
  (combat halls, boss arenas). Avoid rooms larger than 4 cells in either axis, because they become hard to
  read on the map.
- Doors sit on cell edges at fixed offsets so that map exits line up: horizontal doors 3 tiles tall, vertical
  holes 3-4 tiles wide.
- For 25-35 rooms, average about 2.2 cells per room, which gives 60-80 cells total. That is roughly 2.5-4 h
  for a first playthrough at a target of about 3 min per cell including backtracking.

### 1.4 Save points (Wayflames)

- Spacing: a Wayflame every 4-6 rooms (about 3-5 minutes of play). There must be **always one within 1 room of
  every boss door**, and HK's long boss runbacks are a known complaint, so avoid them. A Wayflame heals fully,
  sets respawn, respawns normal enemies, and (optionally) offers fast travel between lit Wayflames (HK
  Stag-style; unlock in mid-game).
- On death, respawn at the last Wayflame and drop Embers at the death spot (HK shade-lite: no ghost fight,
  just a pickup). Dying again before recovering destroys them.
- Make it visually loud. A Wayflame is a large warm light source, the warmest object in a cold district.
  Lighting it should be a moment: light radius tween 0 to 140 px over 0.8 s, plus particles and a chord.

### 1.5 Map system

- Auto-map: reveal the cell outline on entry (no purchase needed). Show doors as gaps, Wayflames as a
  flame icon, the current position blinking (2 Hz), and **unexplored exits** as a small stub. Locked gates
  appear as coloured stubs once seen.
- HUD minimap: 5x3 cells around the player at 6x4 px per cell in a corner. Full map: pausable, pannable,
  with district tint.
- Store per-cell flags as `{visited, doors[4], items, wayflame}`.

### 1.6 Backtracking rewards and pacing

- Reward types: mask shards (4 shards = +1 mask, which is HK's 4-mask-shard model), Ember caches,
  lantern upgrades (bigger light radius, longer flare), lore murals, one-way shortcut unlocks.
- Rate: some reward every 2-3 cells explored. Optional rooms should never be empty.
- Teach a mechanic with the classic 4-beat (Kishōtenketsu): **introduce** it safely, **develop** it with low
  risk, **twist** it by combining with another mechanic or enemy, then **conclude** with a mastery test (often
  the boss). Introduce a new ability, enemy or mechanic every 15-25 minutes.
- Alternate tension and release: combat-heavy room, then a quiet traversal or vista room. Vista rooms (big
  parallax set pieces like ref3) are the release beats, and should also be the screenshot moments.

### 1.7 Boss design

- **Telegraphs:** wind-up 0.4-0.8 s (24-48 f). Big hits should use at least 0.6 s. Every telegraph has 3
  channels: a pose change, a light cue (the eye-lamp brightens or flashes, which is perfect for
  lamp-automatons), and a sound cue. Fast follow-ups in a combo may use 0.25 s once the opening has been
  telegraphed.
- **Punish windows:** after a big attack, 1.0-2.0 s of recovery. After a combo, about 0.8 s.
- **Phases:** change at 66% and 33% HP (or one switch at 50% for the first boss). Each phase adds 1 new move,
  or remixes old ones at 15-20% faster speed. Use a phase transition beat (roar, arena change, lights
  dimming, 1.5 s invulnerable) to give the player a breather.
- **Move selection:** weighted random, with no more than 2 repeats in a row. Distance-aware: close-range
  moves when the player is near.
- **Stagger:** after N hits within T seconds (for example 10 hits within 6 s), the boss staggers for 2 s
  (HK-style), which creates a reward rhythm.
- **HP budget:** player DPS × target duration. The first boss should take 60-90 s for a competent player,
  which is about 35-45 hits. Mid bosses about 50-65 hits. The final boss takes 80-100 hits over 3 phases.
- **Arena:** 1.5-2 cells wide, locked doors (bars drop with a clang), at least 2 vertical layers once the player
  has wall jump or double jump.
- **Contact damage** = 1 mask. Big attacks = 2 masks only in the late game.

### 1.8 Enemy archetypes (map to our roster)

| Archetype | Behaviour | Ours |
|---|---|---|
| Patroller | Walks between edges, turns at walls and ledges | Husk (base) |
| Charger/lunger | Detect, telegraph 0.35 s, dash 200 px/s, recover 0.8 s | Husk lunge |
| Flier (sine) | Seeks player or light; sine bob amplitude 6-10 px at 1-2 Hz | Lampmoth |
| Swarm | 3-8 weak units, boids-lite (separation + seek) | Lampmoth swarm |
| Turret/zone control | Fixed; periodic attack with eye-flash telegraph | Chain Sentry |
| Conditional visibility | Only hittable or visible under light | Fog Wraith (Flare / lantern gated) |
| Heavy/armoured | Super-armour; must be baited into a slam, then punished | Bellows Brute |
| Hazard-mobile | Slow, area denial | Drowned |

Rules: every attack has at least 0.3 s telegraph. Enemies flash white for 2 frames when hit and get
knocked back. Avoid offscreen damage. Normal enemies have 2-6 hits of HP.

---

## 2. Game-feel numbers

### 2.1 Celeste reference values (from source, 320x180, 8 px tiles, Madeline hitbox 8x11)

| Constant | Value | Notes |
|---|---|---|
| Gravity | 900 px/s² | ×0.5 when \|vy\| < 40 and jump held (**apex hang**) |
| MaxFall | 160 px/s | FastMaxFall 240 px/s when holding down (accel 300 px/s²) |
| MaxRun | 90 px/s | RunAccel 1000 px/s² (0.09 s to max), RunReduce 400 px/s² when over max |
| AirMult | 0.65 | Horizontal accel multiplier in air |
| JumpSpeed | 105 px/s | **plus** JumpHBoost 40 px/s horizontal in input direction |
| VarJumpTime | 0.2 s | While jump held, vy is clamped to ≤ -105 (i.e. held at full rise speed) |
| JumpGraceTime (coyote) | 0.1 s | |
| Jump input buffer | ~0.08 s | Engine `VirtualButton` buffer |
| WallJumpHSpeed | 130 px/s | Horizontal input forced away for 0.16 s |
| WallSlideStartMax | 20 px/s | Wall slide speed |
| DashSpeed / EndDashSpeed | 240 / 160 px/s | DashTime 0.15 s (36 px), cooldown 0.2 s |
| Corner correction | up to 4 px | Nudge around ceiling corners when jumping; 4-5 px for dash |

Full Celeste jump height: 21 px held + 5 px decel + 2 px apex ≈ **28 px ≈ 3.5 tiles ≈ 2.5 body heights**.
The *variable jump* is implemented as "hold the launch speed for up to 0.2 s", not as "cut velocity on
release". Both feel good. The hold model gives a flatter, floatier rise, and the cut model is snappier.

### 2.2 Hollow Knight (approx., Unity units, 1 unit = 64 px at 1080p)

Run 8.3 u/s, no accel ramp (instant start/stop, which is crisp but unforgiving). Jump speed about 16.65 u/s,
held for up to about 9 physics steps (min 4) for variable height. Max fall about 20 u/s. Dash about 20 u/s
for 0.25 s (about 5 u). Damage i-frames about 1.3 s. Nail attack is about 0.35 s duration with about 0.41 s
cooldown (about 0.25 s with Quick Slash). Recoil pushes the player about 0.1-0.15 s back on nail hits.
Character about 0.5 x 1.3 u. Full jump about 3 character heights. Hollow Knight feels heavy-fast:
high gravity, high jump speed, short airtime (about 0.6 s for a full jump).

### 2.3 Deriving our values: method

Design from **jump height h and time-to-apex t**: `g = 2h / t²`, `v0 = 2h / t`. Then add:
- **Fall gravity multiplier** 1.5-2.0 (snappier descent, which avoids "moon jump").
- **Jump cut**: on release while rising, `vy *= 0.4-0.5` (or use Celeste's hold model).
- **Apex hang**: gravity ×0.5 while |vy| < 30-45 px/s and jump held. This gives 3-5 extra frames of air
  control at the top.
- **Max fall** ≤ 0.6 × tile size per frame to avoid tunnelling. With 16 px tiles at 60 Hz, that gives
  < 576 px/s, so ~320-380 is safe.
- **Horizontal**: time-to-max 0.06-0.1 s ground. Decel stop time 0.04-0.06 s. Air accel ×0.65-0.8. Turn-around
  should use decel+accel combined (or instant reverse on the ground for snap).
- **Coyote** 6 f (100 ms), **jump buffer** 6-8 f (100-133 ms). Also buffer dash and attack inputs by about 6 f.
- **Corner correction**: on head-bump with ≤ 4 px horizontal overlap, shift sideways and keep velocity.
  On a dash that clips a ledge top by ≤ 4 px, pop up.
- **Ledge forgiveness on landing**: if the feet miss a platform edge by ≤ 2 px while falling, snap on.

Our concrete numbers are in the final section. Sanity check: max horizontal jump distance = run speed ×
airtime. That number defines how wide the "no-dash" gaps may be.

### 2.4 Dash, wall, double-jump

- **Dash**: 0.12-0.18 s, gravity off, vy = 0 (horizontal dash) and constant speed, then exit at about run speed
  (Celeste goes 240 to 160 px/s). Distance 3.5-5 tiles. One air dash per airtime, recharged on landing or on a
  wall grab (once the player has gauntlets). Freeze frames on dash start: Celeste uses about 3 f of freeze on
  dash, which sells it. The afterimage trail spawns a ghost every 2-3 f and fades over 0.2 s, tinted ember
  orange. Cooldown 0.2-0.3 s.
- **Wall slide**: cap fall at 40-70 px/s once touching the wall while holding toward it. Wall-stick 0.1 s (holding
  away does not detach immediately, which makes the wall jump easier). **Wall jump**: vx 1.1-1.3× run speed
  away, vy = 0.9-1.0 × v0, horizontal input locked or lerped for 0.12-0.18 s (Celeste uses 0.16 s). Neutral wall
  jump (no direction held) gives a smaller horizontal push so the player can climb one wall.
- **Double jump**: v0 × 0.85-0.9, resets vy (does not add). Spawn a ring particle at the feet.
- **Grapple / hook**: rope as a distance constraint (max length L, e.g. 96-128 px). Swinging is a pendulum
  integrated with verlet or angular physics. On release, keep tangential velocity × 1.0-1.1 plus a small up
  boost (60 px/s). Snap-target the nearest hook-ring within 120 px in the input direction, using a cone of
  ±50°.

### 2.5 Combat feel

- **Hitbox/hurtbox**: attacks spawn a hitbox only during *active* frames. Player hurtbox should be **smaller than the
  sprite** (about 70%), and enemy hurtboxes should be about the sprite size. Each attack instance damages a given
  target once (keep a set of hit IDs per swing).
- **Frame data (60 f)** for a 3-hit chain-blade combo:
  - Hit 1: startup 3 f, active 4 f, recovery 10 f.
  - Hit 2: startup 3 f, active 4 f, recovery 10 f.
  - Hit 3 (finisher): startup 5 f, active 5 f, recovery 16 f. Gives bigger knockback and bigger hit-stop.
  - Chain window: input during the last 8 f of recovery or in the 12 f after it. Buffered presses are accepted from the start of active frames.
  - Combo resets after 0.4 s idle.
  - Up-slash and down-slash (air). **Pogo**: on a down-slash hit, set vy = -v0 × 0.9 (HK-style bounce), which
    also refreshes the dash.
- **Hit-stop (freeze-frame)**: light hit 3-4 f (50-67 ms), finisher 6 f, kill 8 f, player hurt 10-12 f.
  Freeze both attacker and target (or the whole sim). Keep particles and the camera shake running during the
  freeze for extra punch.
- **Knockback**: enemy on light hit 120 px/s away (decays with a damping of about 0.85/f), finisher 220 px/s plus a
  small up kick 80 px/s. **Self-recoil** on hit: push the player back 60-90 px/s for 4-6 f (HK), which keeps
  spacing and feels great. Down-slash pogo replaces recoil.
- **Player hurt**: knockback vx 160 away, vy -140. Input locked 0.2 s. **I-frames 1.0 s** (blink sprite at
  15 Hz). Brief white/red full-screen flash (2 f, 30% opacity). Damage hit-stop 10 f. Heavy shake.
- **Enemy hurt**: white flash 2-3 f (shader uniform `u_flash`, mix albedo toward white). Spawn 6-10 spark
  particles in the hit direction. Spawn 1-3 ember (currency) particles on kill.

### 2.6 Juice

- **Screen shake (trauma model, Eiserloh GDC 2016)**: `trauma ∈ [0,1]`, add 0.2 (hit), 0.4 (hurt), 0.6
  (boss slam). `shake = trauma²`. Offset = maxOffset × shake × noise(t × 25 Hz), using smooth 1D noise, not
  white noise. **maxOffset 3-4 px** at 480x270. **No rotational shake**, because rotation breaks the pixel
  grid. Decay trauma 1.5/s. Apply shake *after* clamping to room bounds, and allow it to exceed the bounds.
- **Flash**: hit flash 2 f. Screen flash 1-2 f on big events. Lamp flicker as described in §5.8.
- **Particles**: 1x1 or 2x2 px squares drawn at integer positions. Use lifetime-based palette-ramp colours
  (ember: #fff3c0 to #ffb040 to #c04020 to #401010), not alpha fades (alpha fades look un-pixel-like). Use
  dithered alpha via a Bayer threshold if transparency is needed.
  - Land dust: 4-6 puffs when vy > 200.
  - Run dust: 1 puff every 8 f.
  - Wall-slide sparks.
  - Dash ember trail.
  - Ambient fog motes / embers: 40-80 per screen, parallax-weighted.
- **Squash/stretch** (procedural): on jump, stretch to 0.85x/1.15y for 4 f. On land, squash to 1.2x/0.8y for
  5 f, eased back. At 20 px this means 2-4 px of change, which is fine when drawn procedurally into the pixel
  grid.
- **Sound** accompanies every juice beat (see §7.6).

---

## 3. Camera

### 3.1 Follow model (recommended composite)

1. **Target point** = player position + lookahead + vertical bias.
2. **Horizontal lookahead**: `lookX` eases toward `facing × 40 px` (or `vx × 0.25 s`, capped at ±48 px).
   Use smoothing λ = 3/s so turning does not whip the camera.
3. **Deadzone**: horizontal ±12 px around the target. The camera doesn't move while the target stays inside
   it, which kills jitter during small adjustments.
4. **Vertical, platform-snapping** (Super Mario World / HK style): the camera's vertical target updates only
   when (a) the player lands (target = ground y), or (b) the player leaves a vertical window: moving more than
   48 px above the screen center or more than 32 px below it. While falling faster than 250 px/s, look down by
   up to 40 px (λ 6/s) so the player sees landing spots.
5. **Smoothing**: framerate-independent exponential `cam += (target - cam) × (1 - exp(-λ dt))`. Use λx = 7,
   λy = 5 (λy = 10 when falling fast).
6. **Room clamp** after smoothing: `cam.x ∈ [room.x, room.x + room.w - 480]` (same for y). If the room is
   smaller than the screen in an axis, center it.
7. **Camera zones/locks**: authored rects that override the target (boss arena = fixed camera, vista = pan
   to a point). Blend over 0.6 s.
8. **Shake offset** is added last, then the snapping step in §3.3 runs.

### 3.2 Room transitions

- **Fade (recommended):** player touches a door edge, then fade out 0.12 s to black (or to the district fog
  colour), swap room, place the player at the matching door, hard-cut the camera to clamped follow position,
  fade in 0.18 s. Preserve the player's velocity and state (mid-jump transitions upward must keep momentum
  and give a small jump boost so they can grab the ledge). HK does this.
- **Scroll (Super Metroid / Celeste style)**: slide the camera 0.35-0.45 s from the old room to the new while
  the sim pauses. Celeste's is about 0.4-0.65 s eased. This is great for adjacent single-screen rooms, but
  needs both rooms resident.
- Use a dithered (Bayer) fade rather than an alpha fade: threshold the 4x4 Bayer matrix against fade t, which
  stays pixel-art. Alternatively, an iris wipe centred on Wren's lantern is thematic.

### 3.3 Pixel-perfect camera with smooth sub-pixel motion

The problem: a camera snapped to integer low-res pixels moves in visible 1 px steps (4 px steps on a 4x
display), so slow pans judder. A non-snapped camera on a nearest-filtered low-res target shimmers and
sprites swim relative to tiles.

The standard fix (used in many pixel engines, e.g. "pixel-perfect camera with subpixel offset"):
1. Split the camera position into `ci = floor(cam)` and `cf = cam - ci`, where cf ∈ [0,1).
2. Render the world at **(480+2) x (270+2)** low-res with the camera at `ci`. All sprites, tiles and lights
   are positioned with integer math relative to ci, so world objects never move relative to each other at
   the sub-pixel level.
3. In the final upscale pass to the canvas (integer scale S), sample with offset `cf` low-res pixels, i.e.
   shift the image by `round(cf × S)` screen pixels. The world scrolls smoothly at screen-pixel granularity
   while every world pixel stays a crisp SxS block.
4. **Parallax layers** have their own fractional offsets (`cam × factor`). Render each layer snapped to its own
   integer offset into the same 482x272 buffer. Far layers will then "step" at a slower rate, which is
   acceptable and authentic (HLD and Celeste both do this). For buttery far-layer motion, render far layers
   into their own buffer and composite with their own sub-pixel offset in the upscale pass. This costs more,
   so it is optional.
5. The player sprite is drawn at `round(player.pos) - ci`. Because the camera follows smoothly, the player
   may jitter ±1 px relative to the screen. To avoid that, round the player's *render* position the same way
   as the camera, or derive cam from the rounded player position when the camera is locked to them.
6. UI is drawn in a separate pass at low res, unshifted, so it never moves.

If the canvas is not an integer multiple of 480x270, pick `S = floor(min(W/480, H/270))` and letterbox (bars
in the darkest district colour). Do not use non-integer scaling, because it creates uneven pixel sizes. At
1920x1080, S = 4. At 1440x900 (common laptop), S = 3, which gives 1440x810 with 45 px bars. Use
`devicePixelRatio` to size the canvas backing store in device pixels.

---

## 4. Pixel-art rendering in WebGL2

### 4.1 Base setup

- One low-res render target (482x272 as above) with `NEAREST` filtering and `CLAMP_TO_EDGE`. Upscale with
  a fullscreen triangle to the canvas at integer scale.
- `gl.getContext('webgl2', {antialias:false, alpha:false, premultipliedAlpha:false, preserveDrawingBuffer:false, powerPreference:'high-performance'})`.
  CSS: `image-rendering: pixelated` on the canvas as a backup.
- **All vertex positions are integers in low-res space.** Snap in the vertex shader:
  `pos = floor(worldPos - camInt + 0.5)`. Texture atlases need 1-2 px padding (extruded edges) to prevent
  bleeding.
- Batch everything: a dynamic VBO per frame of instanced quads (pos, size, uv rect, tint, flags). Expect
  2-10k quads per frame, which is trivial.
- **Never rotate or scale sprites by non-integers on the GPU.** Rotation is done in low-res space by
  re-rasterising (procedural shapes) or by a RotSprite-style precomputed set of angles (§6.2).

### 4.2 Palette quantisation and dithering

- **Per-district palette** of 16-32 colours (Endesga/AAP-style ramps: 4-6 ramps × 4-6 steps each, hue-shifted
  so shadows are cooler and more saturated and highlights warmer). Our districts per DESIGN.md: teal (A),
  green-cyan (B), night teal plus sodium (C), sunset orange plus iron (D).
- **LUT**: precompute in JS a 32³ RGB → palette lookup using nearest colour in **OKLab** (perceptual), and
  upload as a 1024x32 RGBA8 2D texture (32 slices of 32x32). In the shader, look up with NEAREST on the blue
  slice, or do manual trilinear between slices.
- **Ordered dithering**: before the LUT lookup, `c += (bayer4x4[p] - 0.5) × spread`, where spread is about
  1/(steps per channel), roughly 0.03-0.06. Use 4x4 Bayer (16 levels) for gradients and 2x2 for a harsher
  retro look. **Anchor the dither pattern to world coordinates** (`p = pixel + camInt`) for world layers, so it
  doesn't crawl when the camera moves. Each parallax layer anchors to its own scroll.
- **Partial quantisation**: `mix(original, quantized, k)` with k = 0.7-1.0. A full k = 1 is the most authentic,
  but lighting gradients band hard. A good compromise: quantise the *albedo* strictly (author it in palette
  colours), and quantise the *lit result* with dithering (k = 1 with spread tuned per district).
- District transitions: crossfade the two LUTs over 1 s when the player crosses a district boundary.

### 4.3 Parallax and atmospheric perspective

- Layers and scroll factors (x; y is about 0.5× of x for far layers):
  sky 0.0-0.02, far towers 0.08, mid towers 0.2, near architecture 0.45, **back wall** (behind gameplay) 0.75,
  **gameplay** 1.0, foreground silhouettes 1.3-1.5.
- **Atmospheric perspective per layer** (depth d ∈ [0,1], 0 = gameplay plane):
  `col = mix(col, fogColor(y), fogAmt × d^0.7)` and contrast squash `col = mix(col, avg, 0.3 × d)`. The fog
  colour is a vertical gradient: brighter near the fog band / horizon. Far layers end up as flat silhouettes
  with 2-3 tones (ref3).
- **Fog bands between layers**: insert dithered fog sheets between parallax layers (each a scrolling FBM
  noise thresholded through Bayer into 3-4 density levels). This is exactly the ref1 clustered-cloud look.
  Animate with domain-warped noise drifting at 3-8 px/s.
- Foreground silhouettes: nearly black (district shadow colour), with a 1 px rim of fog colour on the top edge
  when backlit.

### 4.4 Procedural pixel-art generation (no hand-drawn assets)

- **Ramps, not RGB math**: every material is a ramp of 4-6 palette indices. Shading computes a scalar
  (0-1) and picks a ramp index, optionally dithering between adjacent indices. This keeps everything in the
  palette.
- **Shapes**: rasterise directly into low-res via integer algorithms: Bresenham lines, midpoint circles and
  ellipses, scanline polygons. Generate tiles and props into an offscreen atlas at load (Canvas2D
  `ImageData` or a GPU pass). Keep per-tile **height** (0-1) as well as colour, so the lighting pass gets
  normals (Sobel on height, or analytic: a cylinder column normal `nx = (u-0.5)×2`).
- **Texture detail**: masonry = offset brick rows with 1 px dark mortar, per-brick ramp offset ±1 from hash
  noise, and top-left 1 px highlight plus bottom-right 1 px shadow (bevel). Metal pipes = vertical ramp
  across the width (dark, mid, light, mid, dark, dark) plus a rim pixel on the light side. Rust = noise
  threshold patches in a rust ramp. Verdigris patina = cellular noise in teal at the edges and crevices
  (AO-weighted).
- **Outlines**: 1 px darker-ramp outline on sprites (selective outlining, coloured not black) only on the
  silhouette side away from the light. Environment tiles generally have no outline. Use a cleanup pass
  for "jaggies" and orphan pixels: remove isolated single pixels with no same-colour neighbours, and enforce
  consistent line steps (1-1-2-2 not 1-3-1).
- **Noise**: value or simplex FBM (3-4 octaves) for rust, stains and clouds. Worley for patina and cobbles.
  Hash per tile index for variation. Every random element must be seeded (deterministic per room).
- **Detail density**: references show fine vertical detail. Use columns, ribs, pipes and chains every 8-24 px
  on architecture. Fill large masses with "greeble" passes: windows (1-2 px warm emissive dots), vents, rivets.

### 4.5 Keeping everything pixel-consistent (checklist)

1. All draw positions are integers in low-res space. Physics is float; rendering rounds.
2. One pixel size everywhere. Do not mix 2x-scaled sprites with 1x tiles. UI text uses the same pixel size
   (a 5x7 or 4x6 bitmap font).
3. No GPU rotation or scaling of pixel art. Re-rasterise or use precomputed angles.
4. Lights are positioned at integer pixels. Light falloff is quantised into bands (§5.6) and dithered.
5. Dither patterns are anchored to world or layer space.
6. Particles are 1-2 px squares with palette-ramp colours.
7. Post effects (bloom, fog, god rays) are computed at low res (or lower) and composited before the
   nearest upscale. Never blur at screen resolution.
8. The palette LUT is the last low-res step, so everything ends up in the palette.

---

## 5. 2D lighting and shadows

### 5.1 Options surveyed

| Technique | What it is | Verdict for 480x270 |
|---|---|---|
| **Deferred 2D with normal maps** (Sprite Lamp, Eastward, Children of Morta) | G-buffer = albedo + normal (+ height/emissive). Each light is additively accumulated as a screen-space quad with N·L and attenuation | **Yes**: cheap, flexible, looks great on pixel art |
| **Dead Cells approach** | Characters are 3D models rendered tiny without AA to sprites, plus per-frame normal output and dynamic biome lighting with toon steps | The idea transfers: generate normals procedurally alongside albedo |
| **Shadow geometry / visibility polygons** | CPU raycasts to segment endpoints build a light polygon per light | OK for few lights; CPU-heavy with many tiles; hard edges |
| **1D shadow maps** (polar transform per light) | Render occluders into a polar strip per light (e.g. 512x1), then compare distances | Fast for many lights; awkward in WebGL2 without many passes; okay |
| **SDF + raymarch** (JFA-built) | Build a distance field of occluders once per frame via Jump Flood (log2 N passes), then per light pixel raymarch toward the light with sphere tracing; soft shadows via `min(k·d/t)` | **Yes**: one JFA per frame, shared by all lights, soft shadows for free, also feeds god rays and RC |
| **Radiance cascades (2D GI)** | Hierarchical probe grid (c0: many probes × 4 rays short; each cascade: ¼ probes, 4× rays, 2-4× interval), ray-marched through the SDF, merged top-down | Feasible at 480x270 on discrete GPUs (~1-3 ms); risky on iGPU browsers. **Optional R3 polish** |
| **Light occlusion maps** (low-res occlusion buffer blurred) | Cheap AO-ish darkening near walls | Use as an ambient term only |

### 5.2 JFA distance field (details)

- **Seed**: render occluders (solid tiles, shadow-casting props, large enemies) into an occluder mask.
  For each occluder pixel, write its own coordinate. For empty pixels, write "invalid".
- **JFA passes**: step = 2^(ceil(log2(max(W,H)))-1), halving to 1. At 480 that's 256,128,...,1, so **9 passes**.
  Each pass samples 9 neighbours at ±step and keeps the closest seed. Ping-pong between 2 textures.
  Format **RG16UI** (integer coords) or RG16F. Optional JFA+1 pass (one extra step=1) to reduce errors.
- **Distance pass**: `d = length(seed - p)`, written to an **R16F** texture. A signed field (also seeding the
  inverse) is useful for interior distances, but unsigned is enough for shadows.
- **Cost**: 9 passes × 130k px × 9 taps, roughly 10M texel fetches, which is well under 0.5 ms on integrated
  GPUs. Can run at half res (240x135, 8 passes) if needed; shadows will be slightly softer.
- Only rebuild when occluders move. Tiles are static per room, so cache the static field and min() in a small
  dynamic field for moving occluders, or just rebuild every frame (cheap enough).

### 5.3 Per-light shading with SDF soft shadows

For each light (drawn as a quad covering its radius, additive blend into the light buffer):
```
toL = Lpos - p; dist = |toL|; dir = toL/dist
// march from pixel toward light (start a couple px off the surface)
t = 2.0; shadow = 1.0
for i in 0..24: s = sdf(p + dir*t); if s < 0.5 { shadow = 0; break }
                shadow = min(shadow, k * s / t); t += max(s, 1.0); if t >= dist break
atten = (1 - (dist/R)^2)^2  (smooth window)  or 1/(1 + (dist/r0)^2) windowed
N from normal buffer (xy in [-1,1], z = sqrt(1-x²-y²)); Ldir3 = normalize(vec3(toL, Lz)) with Lz ≈ 24-48 px "height"
diffuse = max(dot(N, Ldir3), 0)
light += color * intensity * atten * diffuse * shadow
```
- k = 8-16 (higher = harder shadows). For pixel-art, hard-ish shadows (k = 16) quantised read best.
- **Pixels inside occluders** (the wall faces we see in a side-view game) must still be lit. In side-view
  2D, "solid tiles" are the front faces of walls. Treat them as lit surfaces: march from the pixel but skip
  self-occlusion for the first `insetDepth` px (e.g. 6 px), so walls get lit on their edges and fade into
  darkness inward (a "light penetration" depth). This gives the ref2 look of lamp pools on walls.
- **Background layers** (back wall at 0.75 parallax and further) receive lights from the gameplay plane
  attenuated (×0.3-0.6) and **unshadowed** or with shadows offset. Far layers get none and use their baked
  fog colour.
- Cost: lights × covered pixels × steps. At R = 120 px a light covers about 45k px; × 16 average steps =
  0.7M; 32 lights about 23M SDF fetches, which is fine. Cap at **48 lights per screen**. Small lights (window
  dots) should be emissive-only (no shadow, no march) and contribute via bloom.

### 5.4 Normal maps for procedural pixel art

- Environment: derive from generated height via Sobel at generation time, store packed in RGBA8 (nx, ny,
  height, emissive). Typical: bevels on bricks (edge pixels tilt outward), cylinders on pipes and columns,
  flat on floors facing up (ny = +1 means "facing up" toward top-lights).
- Sprites: auto "pillow" normals from the alpha mask distance transform (normal = gradient of the
  distance-to-edge, so edges tilt out) plus manual hints. Rigged procedural characters compute normals per
  primitive analytically (a capsule limb gets a cylinder normal).
- Quantise normals to about 8 directions in generation. Smooth normals give a too-3D look on pixel art.
  Eastward, Sprite Lamp and similar hand-painted normals are chunky.

### 5.5 Ambient, rim and hemisphere

- `ambient = mix(groundColor, skyColor, N.y×0.5+0.5) × ambientStrength` per district (e.g. A: sky #2f6a66,
  ground #141c1e, strength 0.35. B: 0.18, very dark).
- **Rim/back light** (ref4): a directional "sky light" from behind. `rim = pow(1 - N.z, 2) × max(dot(N.xy, skyDir),0)`.
  This lights edges facing the sky/fog on dark iron. It is the cheapest way to get the ref4 pipe edges and
  the ref1 fog-side edges.
- Characters always get a faint rim (0.15) so they read against dark backgrounds (Blasphemous trick).

### 5.6 Stylising the light to stay pixel-art

- **Band quantisation**: `L = floor(L × bands + bayer(p)) / bands` with bands = 4-6. This gives stepped pools
  of light with dithered edges, matching the stepped shading in the refs.
- Light positions snapped to integer pixels. Flicker modulates intensity, not position (or position by
  whole pixels).
- Clamp albedo × light to keep emissives the brightest elements.

### 5.7 Fog, god rays, volumetrics

- **Fog density field**: 2-3 layered FBM sheets (low-res 240x135 or 120x68), scrolling, plus a vertical
  density gradient (thicker low). Composite between parallax layers, as described in §4.3.
- **Lit fog (in-scattering)**: fog brightness = density × (ambient fog colour + Σ lights reaching that
  pixel). For the **backlight** (ref1), place a big virtual light behind the fog band. Fog pixels near it go
  mint-white, and density edges facing it get bright rims (sample density gradient · lightDir).
  Phase: forward-scattering boost when the light is behind the fog relative to the viewer, i.e. backlit fog is
  2-3× brighter.
- **God rays**:
  (a) **Screen-space radial blur** (GPU Gems 3, ch.13): build an occlusion-masked brightness buffer at half
      res (light-source and sky pixels bright, occluders black), then for each pixel take 32-48 samples
      along the vector toward the light's screen position with decay 0.95-0.97, density 0.8-1.0, weight
      0.3-0.5. Add on top. Cheap, and great for one dominant backlight (sun in ref4, fog-light in ref1).
  (b) **SDF-marched light shafts**: for selected lights, march from the pixel toward the light accumulating
      `fogDensity × unshadowed` over N = 16 steps, which gives true shafts through gaps between columns.
      Cost is OK at half res.
  Quantise the result into 3 bands plus Bayer to keep it pixel-art (shafts as stepped stripes).
- **Water reflection** (ref1/ref4 water): flip the scene above the waterline, offset by a sine
  `x += round(sin(y×0.3 + t×2)×1.5)`, darken and tint 40%, and break it with horizontal 1 px highlight streaks.

### 5.8 Emissive, bloom, flicker

- Emissive flag/strength in the G-buffer (normal.a). Emissive pixels add `albedo × emissive × 2.0` and
  ignore shadowing.
- **Bloom at low res**: threshold (luma > 0.8, soft knee) at 240x135, downsample chain 120x68, 60x34, 30x17
  with a 13-tap or dual-Kawase filter, upsample and accumulate, add × 0.4-0.7. Because it is upscaled nearest
  as part of the low-res image, bloom becomes chunky pixel halos (good). Optionally quantise the bloom through
  the LUT as well. Keep bloom **subtle**, since refs show glow halos only on the brightest lamps and windows.
- **Flicker**: intensity × (1 + a × noise1D(t × f + seed)) with a = 0.08-0.15. Candles and lanterns use
  f = 6-10 Hz plus a slow 0.5 Hz breathing. Faulty lamps use random dropouts (5% chance per second of a 50-150
  ms off). Sodium windows don't flicker (a few may blink off and on over tens of seconds). Wren's lantern also
  sways: light position follows the hip with a 1-2 px lag.

### 5.9 Radiance cascades (feasibility)

Radiance cascades (Sannikov, used in Path of Exile 2) produce noise-free 2D GI. Each cascade i has probes
spaced 2^i px apart with 4^(i+1) directions over the interval [a·4^(i-1), a·4^i], merged from the coarsest
down. At 480x270 with 5-6 cascades and pre-averaged direction-first layout, memory is about 4-8 MB of RGBA16F.
Published WebGL demos run 60 fps at about 1024² on mid GPUs. At our 130k px it should be about 1-3 ms on a
discrete GPU, and 3-8 ms on Intel/Apple iGPUs. Emissive pixels (windows, lamps, lava) then light the scene
"for free", with no light list. Downsides: soft results need quantising, ringing artifacts need bilinear fix /
"spatial" tricks, and it adds complexity. **Plan: ship the deferred SDF-light pipeline. Prototype RC as an
optional "GI quality" toggle in R3 only if the base pipeline has headroom.**

### 5.10 THE recommended pipeline (480x270, 60 fps on laptops)

All low-res passes run at 482x272 ("LR"), unless marked half (241x136). Needs `EXT_color_buffer_float` (for
RGBA16F render targets, available on almost all WebGL2 devices). Fall back to RGBA8 with light scale /2 if it
is missing.

| # | Pass | Output target (format) | Notes |
|---|---|---|---|
| 1 | Sky + far parallax layers (pre-fogged, unlit) | `sceneBG` LR **RGBA8** | Flat-shaded, baked atmospheric colour, plus far fog sheets |
| 2 | G-buffer: back wall, gameplay tiles, props, entities, near FG | MRT: `albedo` LR **RGBA8** (rgb + a=coverage), `normal` LR **RGBA8** (nx, ny, layerDepth/receiveFactor, emissive) | Instanced quads, integer-snapped. Back wall writes receiveFactor 0.4 |
| 3 | Occluder mask (solid tiles + flagged sprites) | `occ` LR **R8** | Can be written as a 3rd MRT in pass 2 |
| 4 | JFA seed + 9 jump passes + distance | ping-pong **RG16UI** → `sdf` LR **R16F** | ~0.3 ms |
| 5 | Lights: one instanced quad per light, additive | `light` LR **RGBA16F** | SDF soft shadows, N·L, bands. Ambient + rim + hemisphere drawn first as a fullscreen pass |
| 6 | Composite: `albedo × light + emissive`, over `sceneBG` by coverage; mid fog sheets lit by light buffer | `hdr` LR **RGBA16F** | Fog sheets between layers are drawn here using depth ordering |
| 7 | God rays (radial blur from 1-2 key lights) + SDF shafts for flagged lights | `rays` half **RGBA16F** | 32-48 taps |
| 8 | Bloom: threshold → 3-4 level down/up chain | half → 1/16 **RGBA16F** | Dual-Kawase |
| 9 | Final LR: hdr + rays + bloom → tonemap (simple Reinhard or ACES-fit) → grade (district tint, vignette 15%) → Bayer dither → **palette LUT** | `final` LR **RGBA8** | LUT 1024x32 RGBA8, crossfade 2 LUTs |
| 10 | UI/HUD at low res | composite into `final` | Bitmap font, unlit |
| 11 | Upscale to canvas: nearest integer S + sub-pixel camera offset + letterbox | default framebuffer | One fullscreen triangle |

Budget estimate (Intel Iris Xe / M1 class): passes 1-3 about 0.5 ms, JFA 0.3 ms, lights (32) 1.0 ms,
composite + fog 0.3 ms, rays 0.4 ms, bloom 0.3 ms, final + upscale 0.3 ms. That is about **3-4 ms GPU** total,
leaving large headroom. CPU: entity update plus batch building < 2 ms.

---

## 6. Animation

### 6.1 Frame timing in pixel games

- Simulation runs at 60 Hz. Animation advances on **held frames**: 2-on to 6-on (30-10 fps). Typical choices:
  - Idle: 4-6 frames at 6-8 fps (with breathing; the lantern bobs 1 px).
  - Run: 6-8 frames at 12-14 fps (each held 4-5 sim frames).
  - Jump: rise, apex (held while |vy| < 40), fall loop of 2 frames at 10 fps, land 2 frames at 15 fps.
  - Attacks: anticipation 1-2 frames (2-3 f each, fast), **smear frame** 1 (2 f), impact/hold 1 (3-4 f, during
    hit-stop), recovery 2-3 frames (4 f each). Timing is per-frame variable, not a constant fps.
  - Dash: 1 stretched pose plus afterimages.
- Variable per-frame durations matter more than fps. Sell the impact by holding the key pose, and keep
  in-betweens quick.
- Procedural elements (scarf, cloak hem, lantern sway, particles) update every sim frame. That mix of choppy
  key animation and smooth secondary motion is what Owlboy and Dead Cells do.

### 6.2 Procedural/skeletal 2D rendered into pixels

- **Skeleton**: about 10-14 bones for Wren (pelvis, chest, head/hood, upper arm, forearm ×2, thigh, shin ×2,
  plus blade). Each key pose = bone angles plus offsets. Interpolate poses (or snap, see §6.1) and then
  **rasterise each primitive directly at low res** (capsules, polygons, filled with ramp colours, outlined).
  There is then no rotation artifact, because shapes are rasterised fresh at integer pixels.
- **Pixel cleanup on procedural output**: post-pass on the character's small offscreen buffer (e.g. 32x32):
  remove orphan pixels, fix doubled outline corners (L-shape to diagonal), enforce a 1 px outline. This is
  essential at 20 px.
- **Rotating existing sprites**: naive nearest rotation destroys lines. **RotSprite** fixes this: upscale 8× with
  Scale2x applied three times, rotate with nearest, then downsample picking the most similar pixel. Precompute
  16 or 32 angles at load for things like the chain-blade or projectiles. Alternative real-time shader:
  "cleanEdge" (Torcado) or MMPX. For Verdigris, prefer **procedural rasterisation**, and use precomputed
  RotSprite only for rigid props (blade, hook, debris).
- **Dead Cells lesson**: 3D model to tiny render without AA to sprite frames, keyframed like 2D, with
  normals produced alongside. Our procedural rig is the same idea in 2D, and it gives normal maps for free.

### 6.3 Secondary motion (verlet chains)

- **Scarf**: 6-8 points, segment length 2-3 px, anchored at the neck. Verlet: `x' = x + (x - xPrev) × damping +
  a·dt²` with damping 0.92-0.96. Forces: gravity 400 px/s², wind (district-dependent; sine gusts 20-60
  px/s²), and drag from the player velocity (the anchor moves, the chain trails). 3 constraint
  iterations per frame. Render as a 1-2 px wide polyline (thick Bresenham) in teal ramp with darker
  underside. Tip particles flutter.
- **Cloak hem**: 3-5 short chains (3-4 points each) along the hem, or a 2D cloth strip. Same solver.
- **Hanging chains** in the world: 10-30 points, segment 3-4 px, rendered as alternating 1x2 and 2x1 link
  pixels. Perturbed by the player passing (velocity impulse) and by explosions. Freeze (sleep) when kinetic
  energy is below a threshold to save CPU.
- **Lantern**: a pendulum (1 point plus distance constraint) hanging from the hip. Its angle drives the light
  position (±2 px) and a 1 px glint.
- **Hook chain** (grapple): verlet rope 12-24 points, with the end pinned to the hook ring while attached.
  Visually snap to a straight taut line when under tension.

### 6.4 Squash and stretch, anticipation

- Procedural scale is applied *before* rasterisation (scale the skeleton), so no resampling of pixels.
- Jump: 2 f crouch anticipation (only visual, the jump starts instantly, so never delay input), stretch
  on rise. Land: squash 5 f. Turn: 1 frame "skid" pose plus a dust puff when reversing above 80% speed.

### 6.5 Extracting key poses from video reference

- Generate or record a reference clip (the project has `tools/hf.mjs` for Higgsfield video). Extract frames:
  `ffmpeg -i ref.mp4 -vf "fps=12,scale=-1:240" frames/%03d.png`. Pick the **extremes** (contact, down, passing,
  up for a run, which is 4 keys per step and 8 per cycle).
- Trace each key as bone angles (manually or with a simple pose-estimation pass), normalise to the rig's
  proportions (Wren is about 2.5 heads tall stylised), and store as a pose table. Onion-skin the pose
  table against the video frames in a debug page to verify.
- Silhouette check: render each pose as a solid black 20 px figure. If the action doesn't read in silhouette,
  exaggerate it (bigger arm sweep, more lean).

---

## 7. Engine architecture

### 7.1 Loop

- **Fixed timestep 1/60 s** with accumulator: `acc += min(frameDt, 0.1)`; `while (acc >= DT) { update(DT); acc -= DT; }`.
  Cap at 5 steps per frame (avoids the spiral of death). Hit-stop = skip sim updates for N steps while still
  rendering, and updating particles and shake.
- **Interpolation**: `alpha = acc / DT`. Render positions as `lerp(prev, curr, alpha)` and then round. On
  120/144 Hz displays this removes 60 Hz judder. Store `prevPos` at the start of each update. Snap `prev =
  curr` on teleports and room transitions.
- Use `requestAnimationFrame` timestamps. On tab blur, pause (and suspend the AudioContext).

### 7.2 Entities: simple classes over ECS

ECS is overkill for about 100 live entities. Use a base `Entity {pos, prevPos, vel, hitbox, layer, update(), draw()}`
with subclasses (Player, Husk, Moth...) and a few mixins or "components as fields" (Health, Hurtbox,
LightSource, Animator). Keep a flat array per room, a tag index, and deferred add/remove at the end of the
update. Data-oriented arrays only for particles (struct-of-arrays Float32Array pool, 2-4k particles).

### 7.3 Tile collision

- **Recommended: Celeste/TowerFall "Actor/Solid" model**. Positions are integers plus a float remainder.
  `moveX(amount)`: accumulate the remainder, take `round()`, then step **1 px at a time**, checking the tile
  grid. On collision, stop and call `onCollideX`. Same for Y. This is exact, tunnelling-free and simple, and
  handles corner correction easily. It is cheap because moves are ≤ 6 px per frame.
- Swept AABB is the alternative (continuous, handles high speed), but it is more complex and gives no
  practical benefit at our speeds.
- **Per-axis order**: X then Y. Ground check = "is there a solid 1 px below?".
- **Moving platforms (Solids)**: when they move, push overlapping actors and carry "riding" actors
  (actors standing on top), Celeste-style.
- **One-way platforms**: collide only when moving down (vy ≥ 0) and the actor's bottom was at or above the
  platform top on the previous step. **Drop-through**: down + jump (or hold down 0.15 s), which ignores that
  platform for 0.2 s / until the bottom clears it. Ledges and scaffolds in the refs suggest many one-ways.
- **Slopes**: skip for v1. Architecture in the refs is rectilinear. If needed later, use only 45° and 22.5°
  slopes with "snap to ground" while walking downhill.
- **Hazards**: spikes, or fog-water with damage and respawn at the last safe ground position (HK-style
  "hazard respawn": store the last grounded position every time the player is grounded for ≥ 0.2 s away from
  hazards). Cost: 1 mask.

### 7.4 Spatial queries

- Tiles: direct grid lookup (`Uint8Array` per room, w×h).
- Entities: a uniform **spatial hash with 64 px cells** (Map from `cx + cy×K` to array), rebuilt each frame
  (cheap at about 100 entities). Use it for hitbox vs hurtbox queries and light culling.
- Lights: cull by camera rect plus radius before drawing.

### 7.5 Rooms and data

- Rooms as JSON/JS modules: `{id, district, cellX, cellY, wCells, hCells, tiles (RLE or string rows),
  entities[], lights[], doors[], cameraZones[], parallaxSet}`. Room tiles are authored as ASCII rows for
  quick iteration by agents. Generate visuals from tile codes plus district style procedurally.
- Keep the current room and its neighbours loaded. Rebuild tile atlases per district at load.

### 7.6 WebAudio

- Create one `AudioContext` and resume it on the first input. Use a master `GainNode`, then a compressor
  (`DynamicsCompressorNode`), then the destination. Separate buses for music, SFX and ambience.
- **Procedural SFX (sfxr-style)**: oscillator (square/saw/triangle) or a noise buffer (pre-generated 1 s
  white noise) → BiquadFilter → Gain with an ADSR envelope via `setValueAtTime` / `exponentialRampToValueAtTime`.
  Pitch sweeps via `frequency.exponentialRampToValueAtTime`. Randomise pitch ±4-8% and gain ±10% per play.
  Cap at about 24 voices. Recipes:
  - slash = noise burst through a bandpass sweeping 3k to 800 Hz over 80 ms, plus a short 1200 to 400 Hz
    square chirp.
  - hit = low sine thump 140 to 50 Hz over 90 ms, plus a noise click.
  - jump = square 220 to 440 Hz over 60 ms, quiet.
  - land = lowpassed noise at 300 Hz over 60 ms.
  - dash = noise through a highpass sweep plus an airy whoosh over 150 ms.
  - ember pickup = a triangle blip at a random pentatonic note.
  - lamp ignite = a filtered noise swell plus a major chord.
- **Reverb**: a `ConvolverNode` with a generated impulse response (stereo noise × exponential decay, 1.5-3 s;
  long for vaults, short for streets) as a send bus.
- **Music (procedural ambient)**: per district, a drone pad (2-3 detuned saws ±7 cents → lowpass 600-1200 Hz
  with slow LFO), a sparse melodic layer (pentatonic or modal, e.g. D Dorian for the Causeway, plucked
  triangle with a delay feedback of 0.35), and a percussive layer (filtered noise ticks) that fades in during
  combat. **Scheduling**: "A Tale of Two Clocks" lookahead scheduler, with a 25 ms `setTimeout` loop
  scheduling notes 100 ms ahead on `audioCtx.currentTime`. Crossfade district layers over 2 s.
- **Spatialisation**: simple stereo pan by screen x (`StereoPannerNode`) plus distance attenuation. Lamp hum
  (60 Hz sine plus a little noise at low gain) near lamps adds a lot to the ambience.

---

## 8. Recommendations for Verdigris (adopt these)

### 8.1 Resolution and grid
- Internal **480x270**, render target **482x272** (1 px border each side for sub-pixel scroll). Integer
  nearest upscale S = floor(min(W/480, H/270)), letterbox, sub-pixel camera offset applied in the upscale pass.
- **Tile 16 px** (collision), with art detail at 1 px. A room cell (map unit) is **30x17 tiles = 480x272**.
- Wren: visual ~20 px tall. **Hitbox 8x18** (needs 2-tile gaps, no crouch). Hurtbox 6x14 (centred, lower).

### 8.2 Movement constants (60 Hz, px, px/s, px/s²)
| Parameter | Value |
|---|---|
| Run max speed | **120** (screen width in 4 s) |
| Ground accel | **1500** (0.08 s to max) |
| Ground decel (no input) | **2400** (0.05 s stop) |
| Turn-around | decel + accel summed (3900) |
| Air accel / decel multiplier | **0.7** |
| Jump: full height / time-to-apex | **52 px (3.25 tiles) / 0.36 s** |
| Rise gravity | **800** |
| Jump launch speed | **289** |
| Fall gravity | **1280** (×1.6) |
| Apex hang | gravity ×**0.5** while \|vy\| < **40** and jump held |
| Jump cut on release (rising) | vy ×= **0.45** (min jump ≈ 15 px ≈ 1 tile) |
| Max fall / fast fall (hold down) | **330 / 420** (≤ 7 px/f, below the 16 px tile) |
| Coyote time | **6 f (100 ms)** |
| Jump buffer | **7 f (~117 ms)**; attack and dash buffer 6 f |
| Ceiling corner correction | **4 px**; dash ledge pop 4 px; landing edge forgiveness 2 px |
| Airtime full jump | about 0.64 s, so horizontal reach ≈ 77 px ≈ 4.8 tiles |
| **Ember Dash** | **400 px/s × 0.16 s = 64 px (4 tiles)**, gravity off, exit speed 120, cooldown **0.25 s**, 1 air dash per airtime, 2 f freeze at start, afterimage every 2 f, 4 f i-frames at start only |
| Wall slide max | **60**; wall-stick 0.1 s |
| Wall jump | vx **150** away, vy **270**, input lock/lerp **0.15 s**. Neutral wall jump vx 90 |
| Double jump (Updraft) | vy = **250** (set, not add) |
| Hook Chain | target within **120 px**, ±50° cone; rope max 128 px; release boost ×1.05 tangential + 60 up |
| Pogo bounce | vy = **260**, refreshes dash |

Gate metrics (level design must respect these): reliable jump-up of 3 tiles, max 3.25. Safe no-dash gap 4
tiles (reach 4.8). Dash gap 6-7 tiles. Wall-jump shafts at least 3 tiles wide. Double jump plus dash plus
wall jump opens anything. Never require frame-perfect inputs on the critical path.

### 8.3 Combat constants
- 3-hit combo, frame data as in §2.5 (3/4/10, 3/4/10, 5/5/16). Chain window: last 8 f of recovery to 12 f
  after it. Reset 0.4 s. Blade reach: 22 px forward × 16 px tall arc hitbox. Up/down slash in air. Pogo on
  down hits.
- Damage: base 1 per hit (upgradable). Enemies 2-6 HP. Bosses 35-45 / 50-65 / 80-100 hits.
- Hit-stop: **3 f light, 6 f finisher, 8 f kill, 10 f player hurt**.
- Knockback to enemy 120 (light) / 220+80 up (finisher). Self-recoil 80 px/s for 5 f.
- Player hurt: knockback (160, -140), input lock 0.2 s, **i-frames 1.0 s** (blink 15 Hz), 1 mask damage.
- Telegraphs: enemies at least 0.3 s, bosses 0.4-0.8 s, with pose plus **eye-lamp light flash** plus sound.
  Boss phases at 66/33%. Stagger after 10 hits within 6 s.
- Health 5 masks. 4 shards = +1 mask. Embers dropped on death and recoverable once.

### 8.4 Camera
- Lookahead 40 px facing (λ 3). Horizontal deadzone ±12 px. Vertical platform-snap with a window of +48 px up
  / -32 px down. Fall look-down 40 px when vy > 250. Exponential smoothing λx 7, λy 5 (10 when falling). Room
  clamp. Camera zones for bosses and vistas (blend 0.6 s).
- Shake: trauma² × **4 px max**, 25 Hz smooth noise, decay 1.5/s, no rotation.
- Room transitions: **dithered fade** out 0.12 s / in 0.18 s, keep momentum, upward exits get a boost.

### 8.5 Rendering and lighting
- Adopt the **11-pass pipeline in §5.10** exactly: RGBA8 albedo plus RGBA8 normal/emissive MRT, R8 occluder,
  JFA (RG16UI, 9 passes) to an R16F SDF, an RGBA16F light buffer with instanced light quads and SDF soft
  shadows (k = 16, 24 steps max, 6 px wall-light penetration), lit fog sheets, half-res god rays (40 taps),
  half-res dual-Kawase bloom (×0.5), then tonemap, grade, Bayer 4x4 dither and a **per-district 32³ OKLab
  palette LUT** (crossfade 1 s), then the integer upscale with sub-pixel offset.
- Light bands: **5**, Bayer-dithered. Max 48 shadowed lights per screen. Window dots are emissive-only.
- Light falloff `(1-(d/R)²)²`. Light z-height 32 px for N·L. Rim/sky light per district (strong in D and A).
- Per-district settings table (ambient sky/ground, ambient strength, rim colour and direction, fog colour,
  backlight position, LUT). Values from DESIGN.md: A ambient 0.35 with teal backlight, B 0.18 with cyan
  lamps, C 0.25 with sodium windows, D 0.45 with an orange sky rim from the upper-left.
- Parallax: 6-7 layers with factors 0.02 / 0.08 / 0.2 / 0.45 / 0.75 / 1.0 / 1.4, atmospheric
  `mix(col, fog(y), 0.85 × d^0.7)`, plus dithered fog sheets between layers 2-3 and 4-5 and a ground fog band.
- Wren's lantern: warm 2400K (#ffb36b), radius 70 px, flicker a = 0.1 at 8 Hz, pendulum-driven position.
  Flare upgrade: tween radius to 200 px over 0.25 s, hold 1.5 s.
- **Radiance cascades: no** for v1. Revisit in R3 as an optional toggle.

### 8.6 Animation
- Procedural skeleton (about 12 bones) rasterised directly at low res into a 32x32 buffer, plus a cleanup pass
  (orphans, doubled corners, 1 px coloured outline), with normals generated analytically.
- Key poses step at **variable holds**: idle 6 fps, run 8 frames at 12 fps, attacks 2-3-2-4-4 f
  holds with a smear frame. Secondary motion (scarf 7 pts, cloak hem 4×3 pts, lantern pendulum, world chains)
  integrated every sim frame with verlet (damping 0.94, 3 iterations).
- Squash/stretch via skeleton scale: land 1.2/0.8 for 5 f, jump 0.85/1.15 for 4 f.
- Rigid props (blade, hook, debris) use precomputed RotSprite at 32 angles.

### 8.7 Engine
- Fixed 60 Hz sim with accumulator (max 5 steps), interpolated and rounded rendering, hit-stop via skipped
  sim steps.
- Plain entity classes plus component fields. SoA particle pool (4k).
- Celeste-style integer Actor/Solid movement with sub-pixel remainders, per-axis, 1 px steps. One-way
  platforms with drop-through. No slopes in v1. Hazard respawn to the last safe ground.
- Spatial hash with 64 px cells for entities and lights.
- WebAudio: master compressor, music/SFX/ambience buses, generated-IR convolver sends, sfxr-style SFX recipes
  with pitch jitter, lookahead-scheduled procedural ambient music per district.

### 8.8 World
- 6 districts, about 30 rooms, about 70 cells. Hub = Causeway (A) branching to B and C, C to D, a Drowned Works
  (E) loop connecting under A/C/D, and the Spire (F) requiring Updraft plus Flare.
- Wayflame every 4-6 rooms and always within 1 room of each boss. Fast travel between Wayflames after
  Lantern District.
- Each ability opens 3-6 previously seen gates across at least 2 districts. A reward every 2-3 cells. A new
  mechanic every 15-25 min. Alternate combat rooms with vista rooms.
- Auto-map reveals on entry. HUD minimap 5x3 cells. Unexplored exits are marked.

---

## Sources

- Celeste `Player.cs` (constants): https://github.com/NoelFB/Celeste/blob/master/Source/Player/Player.cs
- Maddy Thorson, "Celeste and TowerFall Physics": https://maddythorson.medium.com/celeste-and-towerfall-physics-d24bd2ae0fc5
- Thomas Vasseur, "Art Design Deep Dive: Using a 3D pipeline for 2D animation in Dead Cells": https://www.gamedeveloper.com/production/art-design-deep-dive-using-a-3d-pipeline-for-2d-animation-in-i-dead-cells-i-
- Jason McGhee, "Building Real-Time Global Illumination" / "Radiance Cascades": https://jason.today/gi , https://jason.today/rc
- GM Shaders, Radiance Cascades parts 1-2: https://mini.gmshaders.com/p/radiance-cascades , https://mini.gmshaders.com/p/radiance-cascades2
- vgpu.sh radiance cascades example (6 cascades, RGBA16F, JFA): https://vgpu.sh/examples/radiance-cascades
- Hybrid46 RC 2D GI (60 fps at 1200x900 on GTX 1660): https://github.com/Hybrid46/RadianceCascade2DGlobalIllumination
- MΛX, "Fundamentals of Radiance Cascades": https://m4xc.dev/articles/fundamental-rc/
- GPU Gems 3 ch.13, "Volumetric Light Scattering as a Post-Process" (radial blur god rays)
- Rong & Tan, "Jump Flooding in GPU" (2006)
- Squirrel Eiserloh, "Math for Game Programmers: Juicing Your Cameras With Math", GDC 2016
- Itay Keren, "Scroll Back: The Theory and Practice of Cameras in Side-Scrollers", GDC 2015
- Chris Wilson, "A Tale of Two Clocks" (WebAudio scheduling), web.dev
- Hollow Knight values: community decompiles of `HeroController` (approximate)
