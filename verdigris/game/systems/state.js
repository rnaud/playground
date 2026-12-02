// game/systems/state.js — persistent game state (localStorage 'verdigris.save').
// state = { abilities:{dash,hook,cling,flare,updraft}, hp, maxHp, embers, heartShards, visited:Set,
//           flags:{...}, wayflame:{room,x,y}, collected:Set ('room:pickupIndex'), lit:Set (room ids of lit
//           Wayflames), seen:{roomId:{doors:[...]}} , lostEmbers:{room,x,y,n}|null, playTime }

export const SAVE_KEY = 'verdigris.save';
export const ABILITIES = ['dash', 'hook', 'cling', 'flare', 'updraft'];
export const ABILITY_INFO = {
  dash: { name: 'EMBER DASH', hint: 'PRESS C / L TO DASH' },
  hook: { name: 'HOOK CHAIN', hint: 'PRESS SHIFT NEAR A HOOK RING' },
  cling: { name: 'CLING GAUNTLETS', hint: 'JUMP OFF WALLS' },
  flare: { name: 'FLARE', hint: 'HOLD SHIFT TO FLARE THE LANTERN' },
  updraft: { name: 'UPDRAFT', hint: 'JUMP AGAIN IN THE AIR' },
};

export function newState(startRoom = null) {
  return {
    abilities: { dash: false, hook: false, cling: false, flare: false, updraft: false },
    hp: 5, maxHp: 5, embers: 0, heartShards: 0,
    visited: new Set(), flags: {}, wayflame: startRoom ? { room: startRoom, x: null, y: null } : null,
    collected: new Set(), lit: new Set(), lostEmbers: null, playTime: 0,
  };
}

export function hasSave() {
  try { return !!localStorage.getItem(SAVE_KEY); } catch { return false; }
}

export function saveState(st) {
  const o = { ...st, visited: [...st.visited], collected: [...st.collected], lit: [...st.lit], v: 1 };
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(o)); return true; } catch { return false; }
}

// Every field is validated/clamped: a hand-edited or corrupt save can't freeze the HUD (maxHp 1e6) or make the
// player immortal (hp:'abc').
const int = (v, lo, hi, d) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const plain = (v) => v && typeof v === 'object' && !Array.isArray(v);
const strs = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 10000) : []);
export const MAX_HP_CAP = 12;
export function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY); if (!raw) return null;
    const o = JSON.parse(raw); if (!plain(o)) return null;
    const st = newState();
    for (const a of ABILITIES) st.abilities[a] = !!(plain(o.abilities) && o.abilities[a] === true);
    st.maxHp = int(o.maxHp, 1, MAX_HP_CAP, 5);
    st.hp = int(o.hp, 1, st.maxHp, st.maxHp);
    st.embers = int(o.embers, 0, 1e7, 0);
    st.heartShards = int(o.heartShards, 0, 3, 0);
    st.playTime = num(o.playTime) !== null && o.playTime >= 0 ? o.playTime : 0;
    st.visited = new Set(strs(o.visited)); st.collected = new Set(strs(o.collected)); st.lit = new Set(strs(o.lit));
    st.flags = {};
    if (plain(o.flags)) for (const k of Object.keys(o.flags).slice(0, 10000)) if (o.flags[k] === true) st.flags[k] = true;
    st.wayflame = plain(o.wayflame) && typeof o.wayflame.room === 'string' ? { room: o.wayflame.room, x: num(o.wayflame.x), y: num(o.wayflame.y) } : null;
    const L = o.lostEmbers;
    st.lostEmbers = plain(L) && typeof L.room === 'string' && num(L.x) !== null && num(L.y) !== null && num(L.n) !== null ? { room: L.room, x: L.x, y: L.y, n: int(L.n, 0, 1e7, 0) } : null;
    return st;
  } catch (e) { console.warn('bad save', e); return null; }
}

export function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ } }
