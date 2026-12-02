// game/enemies/index.js — enemy + boss registry (owner: enemies). See docs/CONTRACTS.md.
//   new X(gl, x, y, game, opts) — (x, y) = feet (bottom-centre); flying enemies hover there;
//   the Chain Sentry snaps to the ceiling above / wall beside (x, y).
import { Husk } from './husk.js';
import { Lampmoth } from './lampmoth.js';
import { ChainSentry } from './sentry.js';
import { FogWraith } from './wraith.js';
import { BellowsBrute } from './brute.js';
import { Drowned } from './drowned.js';
import { Warden } from './warden.js';
import { ChoirEngine } from './choir.js';
import { FoundryMatron } from './matron.js';
import { Keeper } from './keeper.js';
export const ENEMIES = { husk: Husk, lampmoth: Lampmoth, sentry: ChainSentry, wraith: FogWraith, brute: BellowsBrute, drowned: Drowned };
export const BOSSES = { warden: Warden, choir: ChoirEngine, matron: FoundryMatron, keeper: Keeper };
export function spawnEnemy(kind, gl, x, y, game, opts) { const C = ENEMIES[kind] || BOSSES[kind]; return C ? new C(gl, x, y, game, opts) : null; }
