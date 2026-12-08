// Mycelia: one of these per sculpture, so the six are meshed side by side while the title is up.
import { build, transferables } from './mesher.js';
self.onmessage = (e) => {
  const m = build(e.data.id, e.data.opt);
  self.postMessage(m, transferables(m));
};
