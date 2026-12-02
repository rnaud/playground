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

export function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY); if (!raw) return null;
    const o = JSON.parse(raw), st = newState();
    Object.assign(st, o);
    st.abilities = { ...newState().abilities, ...(o.abilities || {}) };
    st.visited = new Set(o.visited || []); st.collected = new Set(o.collected || []); st.lit = new Set(o.lit || []);
    st.flags = o.flags || {};
    return st;
  } catch (e) { console.warn('bad save', e); return null; }
}

export function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ } }
