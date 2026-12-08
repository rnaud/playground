// Topple: the physics thread. Rapier (the one thing loaded from a CDN besides three.js) lives here; the
// page sends builds and pushes, asks for steps, and gets back the transforms of whatever moved.

import RAPIER from 'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-simd-compat@0.21.0/dist/rapier.mjs';
import { Sim } from './physics-core.js';

let sim = null;
const ready = RAPIER.init().then(() => { sim = new Sim(RAPIER); postMessage({ type: 'ready', version: RAPIER.version() }); })
  .catch((e) => postMessage({ type: 'error', message: String(e && e.message || e) }));

function frame(id) {
  const f = sim.tick(), n = f.n, ne = f.ne;
  const idx = f.idx.slice(0, n), xf = f.xf.slice(0, n * 7), ev = f.ev.slice(0, ne * 8);
  postMessage({ type: 'frame', id, step: sim.step, n, idx, xf, ne, ev, stats: { ...sim.stats } }, [idx.buffer, xf.buffer, ev.buffer]);
}

onmessage = async (e) => {
  await ready; if (!sim) return;
  const m = e.data;
  try {
    switch (m.type) {
      case 'clear': sim.clear(); break;
      case 'add':
        sim.add(m.first, m.count, m.data, m.items);
        if (m.activate) for (const it of m.items) { const item = sim.items.get(it.id); sim.loadItem(item); for (let i = item.first; i < item.first + item.count; i++) { const en = sim.entOf[i]; if (en) en.pushed = true; } }
        break;
      case 'remove': sim.removeItem(m.id); break;
      case 'truncate': sim.truncate(m.n); break;
      case 'restore': sim.restore(); break;
      case 'go': sim.go(m.pushes); break;
      case 'push': sim.push(m.i, m.dv, m.at); break;
      case 'params': Object.assign(sim.params, m.params); break;
      case 'step': for (let k = 0; k < (m.n || 1); k++) frame(m.id); break;
      case 'settle': {                                         // everything in the world, nothing allowed to sleep: the stacking test
        sim.loadAll();
        let ms = 0, peak = 0;
        const skip = m.skip || 0;                              // the first steps after thousands of bodies arrive at once are not typical
        for (let s = 0; s < m.steps + skip; s++) { sim.tick(); if (s >= skip) ms += sim.stats.ms; peak = Math.max(peak, sim.stats.awake); }
        postMessage({ type: 'settled', id: m.id, drift: sim.drift(m.first, m.count), ms: ms / m.steps, awake: sim.stats.awake, peak });
        break;
      }
    }
  } catch (err) { postMessage({ type: 'error', message: String(err && err.stack || err) }); }
};
