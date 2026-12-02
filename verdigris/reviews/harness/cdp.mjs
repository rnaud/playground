// reviews/harness/cdp.mjs — tiny CDP driver for real-time (non-virtual-time) headless Chrome measurements.
// Usage: node reviews/harness/cdp.mjs <mode> [base=http://localhost:8140/verdigris/]
//   modes: rooms (per-room bench + heap), seq (10-room sequence leak test), robust (robustness probes)
import { spawn } from 'node:child_process';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const MODE = process.argv[2] || 'rooms';
const BASE = process.argv[3] || 'http://localhost:8140/verdigris/';
const PORT = 9300 + Math.floor(Math.random() * 500);
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const prof = mkdtempSync(join(tmpdir(), 'vgperf-'));
const chrome = spawn(CHROME, ['--headless=new', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-precise-memory-info',
  '--js-flags=--expose-gc', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  '--mute-audio', '--no-first-run', '--hide-scrollbars', `--user-data-dir=${prof}`, '--window-size=1280,720', `--remote-debugging-port=${PORT}`, 'about:blank'],
{ stdio: ['ignore', 'ignore', 'pipe'] });

let ws, id = 0; const pending = new Map(); const listeners = [];
async function connect() {
  for (let i = 0; i < 50; i++) {
    try { const j = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = j.find((t) => t.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); break; } } catch { /* retry */ }
    await sleep(200);
  }
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { const { res, rej } = pending.get(d.id); pending.delete(d.id); d.error ? rej(new Error(JSON.stringify(d.error))) : res(d.result); }
    else if (d.method) for (const l of listeners) l(d);
  });
}
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
async function evaluate(expr, timeout = 180000) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
let consoleBuf = [];
async function open(url, waitFor = 'window.__verdigris') {
  consoleBuf = [];
  const t0 = Date.now();
  await send('Page.navigate', { url });
  for (let i = 0; i < 300; i++) {
    await sleep(100);
    try { if (await evaluate(`!!(${waitFor})`, 2000)) break; } catch { /* navigating */ }
    if (i === 299) throw new Error('timeout waiting for ' + url);
  }
  return Date.now() - t0;
}

await connect();
await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: readFileSync(join(HERE, 'inject.js'), 'utf8') });
listeners.push((d) => {
  if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning' || d.params.type === 'assert'))
    consoleBuf.push(`${d.params.type}: ${d.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300)}`);
  if (d.method === 'Runtime.exceptionThrown') consoleBuf.push('exception: ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 300));
  if (d.method === 'Log.entryAdded' && (d.params.entry.level === 'error' || d.params.entry.level === 'warning')) consoleBuf.push(`log-${d.params.entry.level}: ${d.params.entry.text.slice(0, 300)}`);
});

const out = { mode: MODE, at: new Date().toISOString() };
try {
  if (MODE === 'rooms') {
    await open(BASE + 'index.html?room=testroom&shot=1&hud=1&fresh=1');
    const ids = await evaluate('Object.keys(window.__verdigris.ROOMS)');
    out.gpu = await evaluate(`(() => { const gl = window.__verdigris.renderer.gl, e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); })()`);
    out.rooms = [];
    const only = process.env.ROOMS ? process.env.ROOMS.split(',') : null;
    for (const rid of ids) {
      if (only && !only.includes(rid)) continue;
      const navMs = await open(BASE + `index.html?room=${rid}&shot=1&hud=1&fresh=1`);
      await sleep(300);
      const boot = await evaluate(`({ shaderMs: Math.round(__glstats.compileMs), programs: __glstats.programs, bootMs: Math.round(performance.now()), texMBBoot: Math.round(__glstats.texBytes/1048576*10)/10 })`);
      const b = await evaluate('window.__bench({ N: 200 })');
      const passes = process.env.PASSES ? await evaluate('window.__passes({})') : null;
      await send('HeapProfiler.enable');
      await send('HeapProfiler.collectGarbage');
      await send('HeapProfiler.startSampling', { samplingInterval: 2048, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
      const h = await evaluate(`window.__heapRun({ N: ${+process.env.HEAPN || 2000}, move: true })`);
      const prof = (await send('HeapProfiler.stopSampling')).profile;
      // total sampled bytes + top allocating functions (self size)
      const self = new Map(); let totalB = 0;
      const sizeOf = new Map(); for (const s of prof.samples) { totalB += s.size; sizeOf.set(s.nodeId, (sizeOf.get(s.nodeId) || 0) + s.size); }
      const walk = (n) => { const b = sizeOf.get(n.id) || 0; if (b) { const f = n.callFrame; const k = `${f.functionName || '(anon)'} ${f.url.split('/').slice(-2).join('/')}:${f.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + b); } (n.children || []).forEach(walk); };
      walk(prof.head);
      h.sampledAllocKBPerFrame = Math.round(totalB / h.frames / 1024 * 10) / 10;
      h.topAlloc = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${Math.round(v / h.frames / 1024 * 10) / 10}KB/f ${k}`);
      if (passes) h.passes = passes;
      const gcMem = await send('Runtime.getHeapUsage'); h.cdpHeapUsedMB = Math.round(gcMem.usedSize / 1048576 * 10) / 10;
      const title = await evaluate('document.title');
      const errs = [...new Set(consoleBuf)];
      out.rooms.push({ id: rid, navMs, ...boot, ...b, heap: h, title: title.startsWith('ERR') ? title : '', console: errs });
      process.stderr.write(`${rid}: 480p ${b['480x270'].total}ms 1440p ${b['2560x1440'].total}ms gpu1440 ${b['2560x1440'].gpu?.med} load ${b.loadMs} alloc ${h.sampledAllocKBPerFrame}KB/f errs ${errs.length}\n`);
    }
  } else if (MODE === 'seq') {
    await open(BASE + 'index.html?room=A1_causeway_bridge&shot=1&hud=1&fresh=1');
    const ids = await evaluate('Object.keys(window.__verdigris.ROOMS).filter((k) => /^[A-F]\\d/.test(k))');
    const seq = (process.env.SEQ ? process.env.SEQ.split(',') : ids.slice(0, 10));
    out.seq = await evaluate(`window.__seqRun(${JSON.stringify(seq)})`);
    out.seq2 = await evaluate(`window.__seqRun(${JSON.stringify(seq)})`); // same rooms again: cache hit? leak?
    out.seqAll = await evaluate(`window.__seqRun(${JSON.stringify(ids)})`);
    out.console = [...new Set(consoleBuf)];
  } else if (MODE === 'focus') {
    await open(BASE + 'index.html?room=A1_causeway_bridge&hud=1&fresh=1');
    out.focus = await evaluate(`(async () => { const V = __verdigris, L = V.loop, w = (ms) => new Promise(r => setTimeout(r, ms)); await w(300);
      const r = {}; dispatchEvent(new Event('blur')); await w(300); r.pausedAfterBlur = L.paused; const f0 = L.frame, t0 = V.scene.t; await w(500); r.framesRenderedWhilePaused = L.frame - f0; r.simAdvanced = +(V.scene.t - t0).toFixed(3);
      dispatchEvent(new Event('focus')); await w(200); r.pausedAfterFocus = L.paused;
      // heavy frame gap: simulate a 3 s stall (tab switch) -> fdt clamp 0.25 + maxSteps 5
      const t1 = V.scene.t; const s = performance.now(); while (performance.now() - s < 1000) {} await w(100); r.simAfter1sStall = +(V.scene.t - t1).toFixed(3);
      return r; })()`);
    out.console = [...new Set(consoleBuf)];
  } else if (MODE === 'robust') {
    const R = out.robust = {};
    const base = BASE + 'index.html?room=A1_causeway_bridge&shot=1&hud=1&fresh=1';
    await open(base);
    const px = `(() => { const V = __verdigris, gl = V.renderer.gl, c = gl.canvas; V.update(1/60); V.render(1); const d = new Uint8Array(c.width*c.height*4); gl.readPixels(0,0,c.width,c.height,gl.RGBA,gl.UNSIGNED_BYTE,d); let blk=0, n=c.width*c.height; for (let i=0;i<d.length;i+=4) if (d[i]+d[i+1]+d[i+2] < 3) blk++; return { w: c.width, h: c.height, scale: V.renderer.scale, blackFrac: Math.round(blk/n*1000)/1000 }; })()`;
    // canvas sizes (odd / tiny / wide / zero)
    R.sizes = {};
    await evaluate('__verdigris.loop.stop()');
    for (const [w, h] of [[480, 270], [479, 269], [481, 271], [1366, 768], [3840, 400], [400, 1200], [1, 1], [0, 0], [7680, 4320]]) {
      consoleBuf = [];
      try { R.sizes[`${w}x${h}`] = await evaluate(`(() => { const c = __verdigris.renderer.gl.canvas; c.width=${w}; c.height=${h}; return ${px}; })()`); }
      catch (e) { R.sizes[`${w}x${h}`] = { error: String(e.message).slice(0, 200) }; }
      R.sizes[`${w}x${h}`].console = [...new Set(consoleBuf)];
    }
    // DPR emulation via window resize handler
    R.dpr = {};
    for (const [cw, ch, dpr] of [[1280, 720, 1], [1280, 720, 2], [2560, 1440, 1], [2560, 1440, 2], [1440, 900, 2], [1001, 563, 1.5]]) {
      await send('Emulation.setDeviceMetricsOverride', { width: cw, height: ch, deviceScaleFactor: dpr, mobile: false });
      await open(base);
      await sleep(200);
      const b = await evaluate(`(async () => { const V = __verdigris, c = V.renderer.gl.canvas; const W = c.width, H = c.height; const r = await __bench({ N: 120, sizes: [[W, H]] }); return { canvas: W+'x'+H, scale: V.renderer.scale, ...r[W+'x'+H] }; })()`);
      R.dpr[`${cw}x${ch}@${dpr}`] = b;
    }
    await send('Emulation.clearDeviceMetricsOverride');
    // NaN light probe: light exactly on a pixel centre with z = 0, and a radius-0 light
    await open(base);
    R.nan = await evaluate(`(() => { const V = __verdigris, r = V.renderer, gl = r.gl, c = gl.canvas; V.loop.stop(); c.width = 480; c.height = 270;
      const count = () => { const d = new Uint8Array(c.width*c.height*4); gl.readPixels(0,0,c.width,c.height,gl.RGBA,gl.UNSIGNED_BYTE,d); let blk=0; for (let i=0;i<d.length;i+=4) if (d[i]+d[i+1]+d[i+2] < 3) blk++; return blk; };
      const run = (extra) => { r.begin(V.camera.view, V.scene.t); V.scene.draw(1); if (extra) r.light(extra); r.render(); return count(); };
      const base = run(null);
      const cx = Math.floor(V.camera.view.x) + 200 - r.fx + 0.5 - 1 + 1, cy = Math.floor(V.camera.view.y) + 140 - r.fy + 0.5;
      const res = { baseBlack: base };
      // lights at exact pixel centres (in light-pass coords): x = l.x - cam.x + fx + 1 must be k + 0.5
      const pxc = (sx, sy) => ({ x: sx + 0.5 - 1 - r.fx + r.cam.x, y: sy + 0.5 - 1 - r.fy + r.cam.y });
      const p = pxc(240, 135);
      res.z0Centre = run({ ...p, color: [1,0.8,0.5], radius: 60, intensity: 1, z: 0, halo: 0.6 });
      res.z32Centre = run({ ...p, color: [1,0.8,0.5], radius: 60, intensity: 1, z: 32, halo: 0.6 });
      res.radius0 = run({ ...p, color: [1,0.8,0.5], radius: 0, intensity: 1, z: 20 });
      res.nanPos = run({ x: NaN, y: 100, color: [1,1,1], radius: 60, intensity: 1 });
      res.spotZeroDir = run({ ...p, type: 'spot', dir: [0, 0], color: [1,1,1], radius: 60, intensity: 1 });
      res.dirZeroDir = run({ type: 'dir', dir: [0, 0], color: [1,1,1], intensity: 1, z: 0 });
      res.after = run(null);
      return res; })()`);
    // tab focus / visibility
    R.focus = await evaluate(`(async () => { const V = __verdigris, L = V.loop; L.start(); await new Promise(r => setTimeout(r, 300)); const f0 = L.frame;
      dispatchEvent(new Event('blur')); await new Promise(r => setTimeout(r, 300)); const pausedAfterBlur = L.paused, t0 = V.scene.t; await new Promise(r => setTimeout(r, 300)); const simAdvancedWhileBlurred = V.scene.t - t0; const framesWhileBlurred = L.frame - f0;
      dispatchEvent(new Event('focus')); await new Promise(r => setTimeout(r, 300));
      return { pausedAfterBlur, simAdvancedWhileBlurred, rafKeptRendering: framesWhileBlurred > 0, pausedAfterFocus: L.paused, ctxAudio: V.audio.ctx ? V.audio.ctx.state : 'none' }; })()`);
    // gamepad absence / getGamepads throwing
    R.gamepad = await evaluate(`(() => { const V = __verdigris; const g = navigator.getGamepads; try { navigator.getGamepads = () => [null, null]; V.update(1/60); navigator.getGamepads = undefined; V.update(1/60);
      navigator.getGamepads = () => [{ buttons: [{pressed:true}], axes: [NaN, undefined] }]; V.update(1/60); return 'ok'; } catch (e) { return 'throws: ' + e.message; } finally { navigator.getGamepads = g; } })()`);
    // context loss
    consoleBuf = [];
    R.ctxLoss = await evaluate(`(async () => { const V = __verdigris, gl = V.renderer.gl, ext = gl.getExtension('WEBGL_lose_context'); V.loop.start(); const lost = []; gl.canvas.addEventListener('webglcontextlost', (e) => lost.push('lost:prevented=' + e.defaultPrevented)); gl.canvas.addEventListener('webglcontextrestored', () => lost.push('restored'));
      ext.loseContext(); await new Promise(r => setTimeout(r, 400)); const f1 = V.loop.frame; ext.restoreContext(); await new Promise(r => setTimeout(r, 800));
      const c = gl.canvas; c.width = 480; c.height = 270; V.loop.stop(); V.update(1/60); V.render(1); const d = new Uint8Array(4*480*270); gl.readPixels(0,0,480,270,gl.RGBA,gl.UNSIGNED_BYTE,d); let nz = 0; for (let i=0;i<d.length;i+=4) if (d[i]+d[i+1]+d[i+2] > 6) nz++;
      return { events: lost, isLost: gl.isContextLost(), loopFramesDuringLoss: f1, nonBlackPixelsAfterRestore: nz, title: document.title.slice(0, 160) }; })()`);
    R.ctxLoss.console = [...new Set(consoleBuf)].slice(0, 8);
    // corrupt saves (title -> Continue)
    R.saves = {};
    const cases = { badJson: '{bad', nullJson: 'null', visitedNum: '{"visited":5}', hpString: '{"hp":"abc","maxHp":"x"}', hugeMaxHp: '{"hp":1000000,"maxHp":1000000}', badRoom: '{"wayflame":{"room":"nope","x":"a","y":null}}', lostEmbersNaN: '{"lostEmbers":{"room":"A1_causeway_bridge","x":"q","y":null,"n":5},"wayflame":{"room":"A1_causeway_bridge","x":null,"y":null}}', abilitiesStr: '{"abilities":"all"}', flagsArr: '{"flags":[1,2],"collected":"abc"}' };
    for (const [k, v] of Object.entries(cases)) {
      await open(BASE + 'index.html?shot=1&hud=1&title=1');
      consoleBuf = [];
      R.saves[k] = await evaluate(`(async () => { localStorage.setItem('verdigris.save', ${JSON.stringify(v)}); const V = __verdigris, st = await import('./game/systems/state.js'); let loaded; try { loaded = st.loadState(); } catch (e) { return 'loadState throws ' + e.message; }
        const before = document.title; let res;
        try { V.loop.stop(); const t0 = performance.now();
          // drive the real title menu: Continue is the default selection when a save exists
          const scr = V.game; V.input.keys.confirm = true; V.input.pressTime.confirm = V.input.time + 1/60; V.update(1/60); V.input.keys.confirm = false;
          for (let i = 0; i < 150; i++) { V.update(1/60); V.render(1); }
          const p = V.game.player; res = { mode: V.game.mode, room: V.game.roomId, hp: V.game.state.hp, maxHp: V.game.state.maxHp, pos: p ? p.body.x + ',' + p.body.y : null, ms: Math.round(performance.now() - t0), loadedNull: loaded === null, title: document.title !== before ? document.title.slice(0, 140) : '' };
        } catch (e) { res = 'throws: ' + e.message; }
        return res; })()`, 60000).catch((e) => 'eval failed: ' + e.message.slice(0, 200));
      if (typeof R.saves[k] === 'object') R.saves[k].console = [...new Set(consoleBuf)].slice(0, 5);
    }
  }
} catch (e) { out.error = String(e.stack || e); }
writeFileSync(join(HERE, `out-${MODE}.json`), JSON.stringify(out, null, 1));
process.stderr.write(`wrote out-${MODE}.json\n`);
ws.close(); chrome.kill(); process.exit(0);
