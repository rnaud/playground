// Condemned: the physics thread. Rapier lives here; the page sends the building, the charges and requests
// for steps, and gets back the poses of whatever moved plus what happened (blasts, breaks, hits).

import RAPIER from 'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-simd-compat@0.21.0/dist/rapier.mjs';
import { Sim } from './physics-core.js';

let sim = null;
const ready = RAPIER.init().then(() => { sim = new Sim(RAPIER); postMessage({ type: 'ready', version: RAPIER.version() }); })
  .catch((e) => postMessage({ type: 'error', message: String(e && e.message || e) }));

function frame(id, gen, last) {
  const f = sim.tick(), n = f.n, ne = f.ne;
  const idx = f.idx.slice(0, n), xf = f.xf.slice(0, n * 7), ev = f.ev.slice(0, ne * 8);
  const msg = { type: 'frame', id, gen, last: last || sim.done, step: sim.step, n, idx, xf, ne, ev, stats: { ...sim.stats }, done: sim.done };
  if (sim.done) msg.summary = sim.summary();
  postMessage(msg, [idx.buffer, xf.buffer, ev.buffer]);
}

onmessage = async (e) => {
  await ready; if (!sim) return;
  const m = e.data;
  try {
    switch (m.type) {
      case 'load': sim.load(m.data, m.props, m.terrain); postMessage({ type: 'loaded', id: m.id }); break;
      case 'reset': sim.reset(); postMessage({ type: 'loaded', id: m.id }); break;
      case 'arm': sim.arm(m.charges, m.maxSteps); break;
      case 'step': { const n = m.n || 1; for (let k = 0; k < n; k++) { frame(m.id, m.gen, k === n - 1); if (sim.done) break; } break; }
    }
  } catch (err) { postMessage({ type: 'error', message: String(err && err.stack || err) }); }
};
