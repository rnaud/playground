# R1 module contracts & file ownership (lead)

Several builders work in this checkout AT THE SAME TIME. Only edit files you own. If you need a change
in a file you don't own, write the request in `STATUS.md` → "Open issues" (prefix with the owner role)
and work around it (e.g., a local shim) — never edit the other file. Never git commit/stash/reset/checkout;
the lead commits. Engine bugs: fix in `engine/` only if you are the `systems` builder, or note them.

## Ownership
| Role | Owns |
|---|---|
| systems | `game/main.js`, `game/systems/**` (game state, room transitions/doors, save/Wayflame, ability state, pickups, HUD, map, title/pause/death screens, persistence, combat bus), `index.html`, `engine/**` fixes |
| player | `game/player/**` (Wren rig, clips, controller, combat, abilities, VFX) |
| enemies | `game/enemies/**` (all enemies + bosses, `game/enemies/index.js` registry) |
| district-<X> | `game/districts/<X>.js` (+ `game/districts/<X>/**`), `game/rooms/<X>/**` |
| rooms | `game/rooms/**` once district kits exist (R1b) |
Shared, lead-owned: `game/districts/index.js`, `game/rooms/index.js`, `docs/CONTRACTS.md`.
Shared append-only: `game/rooms/manifest.js` (add one line per room you create; never reorder/remove),
`STATUS.md` (append to CHANGELOG / Open issues).

## Contracts
### District kit — `game/districts/<X>.js`
```js
import { registerProp, registerTileStyle } from '../../engine/scene.js';
export const district = {
  id: 'A',                     // A..F
  name: 'The Causeway',
  env: { /* full Scene env preset: ambient, sky, fogColor, water, godrays, bloom, grade, post, halo */ },
  tileStyle: { kind: '<registered tile style name>', /* params */ },
  layers: (room) => [ /* parallax layer defs for a room of this district (room.tiles size known) */ ],
  fg: (room) => [ /* foreground silhouettes */ ],
  music: 'A',                  // key passed to audio.ambient()
};
// + registerProp('<X>_<name>', factory) for every prop of the district (prefix props with the district
//   letter, e.g. 'A_lamp', 'B_walllamp', 'C_window', 'D_pipe'); registerTileStyle('<X>_masonry', fn).
```
A room uses a district by `district: 'A'`; `game/rooms/index.js` merges `district.env/layers/fg/tileStyle`
under the room's own overrides via `withDistrict(room)`.

Each district builder also makes a showcase room `game/rooms/<X>/showcase.js` (id `<X>_showcase`)
that recreates the district's locked keyframe as closely as possible for screenshot comparison.

### Player — `game/player/wren.js`
```js
export class Wren {
  constructor(gl, x, y, game)          // game = systems object (see below)
  body                                 // physics body from engine/physics makeBody (8x18 hitbox)
  center {x,y}  facing (+1/-1)  hp, maxHp  invuln (s)
  update(dt, scene)                    // reads game.input, plays game.audio
  draw(alpha, scene)                   // draws rig + chains + lantern light into scene/renderer
  hurt(amount, fromX)                  // knockback, i-frames, hit-stop request via game.hitstop(frames)
  get attackBoxes()                    // array of {x,y,w,h,damage,kind} active this frame
  abilities                            // reference to game.state.abilities {dash,hook,cling,flare,updraft}
}
```
### Enemies — `game/enemies/index.js`
```js
export const ENEMIES = { husk, lampmoth, sentry, wraith, brute, drowned };     // constructors
export const BOSSES  = { warden, choir, matron, keeper };
// each: new X(gl, x, y, game, opts)  with body, hp, update(dt, scene), draw(alpha, scene),
// hurtBoxes (array), attackBoxes (array of {x,y,w,h,damage}), hit(damage, fromX, kind) -> bool killed,
// dead flag, onDeath drops embers via game.spawnEmbers(x,y,n). Bosses: game.bossStart(boss), game.bossDefeated(id).
```
### Systems `game` object (built in main.js; passed to player/enemies)
`{ gl, renderer, scene, input, audio, camera, state, hitstop(frames), shake(trauma), spawnEmbers(x,y,n),
   particles (= scene.particles), player, bossStart(b), bossDefeated(id), grantAbility(name), flash(color,t) }`
`state` = `{ abilities:{dash,hook,cling,flare,updraft}, hp, maxHp, embers, heartShards, visited:Set,
   flags:{...}, wayflame:{room,x,y} }` saved to localStorage `verdigris.save`.

### Rooms — `game/rooms/<X>/<id>.js`, registered in `game/rooms/index.js` (`ROOMS` map)
Room data per `docs/ENGINE.md`, plus `district`, `doors:[{side:'L'|'R'|'U'|'D', at:<tile>, to:'<roomId>', toDoor:<index>}]`,
`entities:[{kind:'husk'|..., x, y, opts}]`, `pickups:[{kind:'ability'|'heart'|'lore'|'embers', id, x, y}]`,
`wayflame:{x,y}`, `gates:[{x,y,w,h, need:'dash'|'hook'|'cling'|'flare'|'updraft'|'flag:<f>'}]`, `hooks:[{x,y}]`.
NOTE: engine DEFAULT_LEGEND maps 'H' to LADDER — WORLD.md uses 'H' for hook rings, so room files must pass
their own `legend` (or convert markers into `hooks:` entries).
