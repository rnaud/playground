// Runs one glsl-studies texture bake off the main thread.
import * as S from './studies.js';
onmessage = (e) => {
  const out = S[e.data]();
  postMessage({ name: e.data, data: out }, [out.buffer]);
};
