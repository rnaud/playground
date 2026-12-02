// reviews/harness/inject.js — injected before any page script (CDP Page.addScriptToEvaluateOnNewDocument).
// Counts WebGL texture memory, shader compile/link time, and exposes window.__bench / __heapRun / __seqRun.
// Real wall-clock timing: run WITHOUT --virtual-time-budget.
(() => {
  const P = WebGL2RenderingContext.prototype;
  const S = window.__glstats = { compileMs: 0, programs: 0, firstLink: 0, lastLink: 0, liveTex: 0, texBytes: 0, created: 0, deleted: 0, peakBytes: 0 };
  const bytes = new Map(); // texture -> bytes
  let unit = 0; const boundByUnit = [];
  const BPP = { 0x8058: 4, 0x881A: 8, 0x8814: 16, 0x822F: 4, 0x8230: 8, 0x1908: 4, 0x8051: 3 };
  const wrap = (name, fn) => { const o = P[name]; P[name] = function (...a) { return fn.call(this, o, a); }; };
  const timed = (name) => wrap(name, function (o, a) { const t = performance.now(); const r = o.apply(this, a); S.compileMs += performance.now() - t; return r; });
  ['compileShader', 'getShaderParameter', 'getProgramParameter', 'getShaderInfoLog', 'getActiveUniform', 'getUniformLocation'].forEach(timed);
  wrap('linkProgram', function (o, a) { const t = performance.now(); const r = o.apply(this, a); S.compileMs += performance.now() - t; S.programs++; if (!S.firstLink) S.firstLink = t; S.lastLink = performance.now(); return r; });
  wrap('activeTexture', function (o, a) { unit = a[0] - this.TEXTURE0; return o.apply(this, a); });
  wrap('bindTexture', function (o, a) { if (a[0] === this.TEXTURE_2D) boundByUnit[unit] = a[1]; return o.apply(this, a); });
  wrap('createTexture', function (o, a) { const t = o.apply(this, a); S.created++; S.liveTex++; bytes.set(t, 0); return t; });
  wrap('deleteTexture', function (o, a) { const t = a[0]; if (bytes.has(t)) { S.texBytes -= bytes.get(t); bytes.delete(t); S.liveTex--; S.deleted++; } return o.apply(this, a); });
  wrap('texImage2D', function (o, a) {
    if (a.length >= 9 && typeof a[3] === 'number') {
      const t = boundByUnit[unit]; const b = a[3] * a[4] * (BPP[a[2]] || 4);
      if (t && bytes.has(t)) { S.texBytes += b - bytes.get(t); bytes.set(t, b); S.peakBytes = Math.max(S.peakBytes, S.texBytes); }
    }
    return o.apply(this, a);
  });
  // texSubImage2D bytes uploaded per frame (CPU->GPU traffic)
  S.subBytes = 0; S.subCalls = 0;
  wrap('texSubImage2D', function (o, a) { if (typeof a[4] === 'number' && typeof a[5] === 'number') { S.subBytes += a[4] * a[5] * 4; S.subCalls++; } return o.apply(this, a); });

  const logs = window.__logs = [];
  addEventListener('error', (e) => logs.push('error: ' + e.message));
  addEventListener('unhandledrejection', (e) => logs.push('rejection: ' + (e.reason && e.reason.message || e.reason)));

  const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
  const r2 = (v) => Math.round(v * 100) / 100;

  function frame(V, sync) { V.update(1 / 60); V.render(1); if (sync) sync(); }

  // GPU+CPU per-frame timing at given canvas sizes. Each frame = full game update(1/60) + render + 1px readPixels sync.
  window.__bench = async function ({ N = 240, sizes = [[480, 270], [2560, 1440]] } = {}) {
    const V = window.__verdigris; V.loop.stop();
    const gl = V.renderer.gl, cv = gl.canvas, px = new Uint8Array(4);
    const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const tq = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const out = { timerQuery: !!tq };
    for (const [w, h] of sizes) {
      cv.width = w; cv.height = h;
      for (let i = 0; i < 30; i++) frame(V, sync);
      const tot = [], upd = [], rnd = [];
      for (let i = 0; i < N; i++) {
        const a = performance.now(); V.update(1 / 60); const b = performance.now(); V.render(1); const c = performance.now(); sync(); const d = performance.now();
        tot.push(d - a); upd.push(b - a); rnd.push(c - b);
      }
      let gpu = null;
      if (tq) {
        const qs = [];
        for (let i = 0; i < 40; i++) {
          V.update(1 / 60);
          const q = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, q); V.render(1); gl.endQuery(tq.TIME_ELAPSED_EXT); qs.push(q);
          await new Promise((r) => setTimeout(r, 0));
        }
        const res = [];
        for (let k = 0; k < 100 && res.length < qs.length; k++) {
          await new Promise((r) => setTimeout(r, 10));
          for (const q of qs) if (!q.done && gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { q.done = 1; if (!gl.getParameter(tq.GPU_DISJOINT_EXT)) res.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); }
        }
        if (res.length) gpu = { med: r2(med(res)), p95: r2(pct(res, 0.95)), n: res.length };
      }
      const s = V.renderer.stats;
      out[`${w}x${h}`] = { total: r2(med(tot)), p95: r2(pct(tot, 0.95)), update: r2(med(upd)), renderCpu: r2(med(rnd)), gpu, scale: V.renderer.scale };
      out.draws = s.drawCalls; out.quads = s.quads; out.lights = s.lights;
    }
    const sc = V.scene;
    Object.assign(out, {
      room: V.game.roomId, loadMs: r2(sc.loadMs), atlasPages: V.renderer.atlas.pages.length, atlasUsedPx: V.renderer.atlas.used,
      chunks: sc.chunks.length, props: sc.props.length, sceneLights: sc.lights.length, entities: sc.entities.length, enemies: V.game.enemies.length,
      particles: sc.particles.list.length, layers: (sc.env.layers || []).length + (sc.env.front || []).length + (sc.env.fg || []).length,
      mapPx: `${sc.map.pw}x${sc.map.ph}`, liveTex: S.liveTex, texMB: r2(S.texBytes / 1048576), mode: V.game.mode,
      nanLights: V.renderer.lights.filter((l) => !Number.isFinite(l.x) || !Number.isFinite(l.y) || !Number.isFinite(l.radius ?? 64) || !Number.isFinite(l.intensity ?? 1)).length,
    });
    return out;
  };

  // Allocation / GC churn: run N frames, sample usedJSHeapSize; sum of positive deltas ≈ bytes allocated.
  window.__heapRun = async function ({ N = 2000, move = false } = {}) {
    const V = window.__verdigris; V.loop.stop();
    const gl = V.renderer.gl; gl.canvas.width = 480; gl.canvas.height = 270;
    const px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (let i = 0; i < 60; i++) frame(V, sync);
    if (window.gc) gc();
    const m = performance.memory; const h0 = m.usedJSHeapSize; let last = h0, alloc = 0, gcs = 0, sub0 = S.subBytes, subc0 = S.subCalls;
    const inp = V.input;
    for (let i = 0; i < N; i++) {
      if (move) { const ph = Math.floor(i / 90) % 4; inp.keys.right = ph === 0 || ph === 1; inp.keys.left = ph === 2 || ph === 3; if (i % 45 === 0) { inp.pressTime.jump = inp.time + 1 / 60; inp.keys.jump = true; } if (i % 45 === 12) inp.keys.jump = false; if (i % 30 === 5) inp.pressTime.attack = inp.time + 1 / 60; }
      frame(V, sync);
      const h = m.usedJSHeapSize; if (h >= last) alloc += h - last; else gcs++; last = h;
    }
    inp.keys = {};
    const hEnd = m.usedJSHeapSize;
    if (window.gc) gc();
    const hGc = m.usedJSHeapSize;
    return { frames: N, allocKBPerFrame: r2(alloc / N / 1024), gcDrops: gcs, heapStartMB: r2(h0 / 1048576), heapEndMB: r2(hEnd / 1048576), heapAfterGcMB: r2(hGc / 1048576), retainedKB: r2((hGc - h0) / 1024), uploadKBPerFrame: r2((S.subBytes - sub0) / N / 1024), texSubCallsPerFrame: r2((S.subCalls - subc0) / N), particles: V.scene.particles.list.length, room: V.game.roomId };
  };

  // Per-pass GPU time: a timer query around every draw call, bucketed by program name.
  window.__passes = async function ({ N = 30, w = 2560, h = 1440 } = {}) {
    const V = window.__verdigris; V.loop.stop();
    const gl = V.renderer.gl, tq = gl.getExtension('EXT_disjoint_timer_query_webgl2'); if (!tq) return null;
    gl.canvas.width = w; gl.canvas.height = h;
    const names = new Map(); for (const [k, p] of Object.entries(V.renderer.p)) names.set(p.prog, k);
    let cur = '?'; const uo = gl.useProgram.bind(gl); gl.useProgram = (p) => { cur = names.get(p) || 'custom'; uo(p); };
    const da = gl.drawArrays, dai = gl.drawArraysInstanced, qs = [];
    let fb = 'canvas'; const bfo = gl.bindFramebuffer.bind(gl); const tnames = new Map(); for (const [k, t] of Object.entries(V.renderer.t)) tnames.set(t.fbo, k);
    gl.bindFramebuffer = (tg, f) => { fb = f ? (tnames.get(f) || 'fbo') : 'canvas'; bfo(tg, f); };
    const wrapD = (f) => (...a) => { const q = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, q); f(...a); gl.endQuery(tq.TIME_ELAPSED_EXT); qs.push([cur + '>' + fb, q]); };
    gl.drawArrays = wrapD(da); gl.drawArraysInstanced = wrapD(dai);
    for (let i = 0; i < N; i++) { V.update(1 / 60); V.render(1); await new Promise((r) => setTimeout(r, 0)); }
    gl.drawArrays = da; gl.drawArraysInstanced = dai; gl.useProgram = uo; gl.bindFramebuffer = bfo;
    const acc = {}; let got = 0;
    for (let k = 0; k < 200 && got < qs.length; k++) {
      await new Promise((r) => setTimeout(r, 10));
      for (const e of qs) if (!e[2] && gl.getQueryParameter(e[1], gl.QUERY_RESULT_AVAILABLE)) { e[2] = 1; got++; acc[e[0]] = (acc[e[0]] || 0) + gl.getQueryParameter(e[1], gl.QUERY_RESULT) / 1e6; }
    }
    const res = Object.entries(acc).map(([k, v]) => [k, r2(v / N)]).sort((a, b) => b[1] - a[1]);
    return { total: r2(res.reduce((s, x) => s + x[1], 0)), passes: res };
  };

  // Load rooms in sequence; report JS heap + live GPU texture memory after each.
  window.__seqRun = async function (ids) {
    const V = window.__verdigris; V.loop.stop();
    const gl = V.renderer.gl, px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const rows = [];
    for (const id of ids) {
      V.loadRoom(id, { newPlayer: true });
      for (let i = 0; i < 20; i++) frame(V, sync);
      if (window.gc) gc();
      rows.push({ id, loadMs: r2(V.scene.loadMs), heapMB: r2(performance.memory.usedJSHeapSize / 1048576), liveTex: S.liveTex, texMB: r2(S.texBytes / 1048576), atlasPages: V.renderer.atlas.pages.length });
    }
    return rows;
  };
})();
