#!/usr/bin/env node
// Play the game headlessly in real Chrome (GPU, real time) and take composited screenshots.
//   node tools/drive.mjs <url> <outdir> '<steps json>' [w=1024] [h=576]
// steps: ["wait 500", "down KeyD", "up KeyD", "tap KeyJ", "hold KeyW 800", "shot name", "eval <js>", "cast start", "cast stop"]
// cast: Chrome's screencast frames between start and stop, as <outdir>/cast/NNNNN.jpg + cast/frames.txt (an ffmpeg
// concat list timed by the frames' own timestamps): ffmpeg -f concat -i <outdir>/cast/frames.txt ... out.mp4
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [url, outdir, stepsJson, W = '1024', H = '576'] = process.argv.slice(2);
mkdirSync(outdir, { recursive: true });
const steps = JSON.parse(stepsJson);
const prof = mkdtempSync(join(tmpdir(), 'bw-'));
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--use-angle=metal', '--no-first-run', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
  `--user-data-dir=${prof}`, `--remote-debugging-port=${port}`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws, id = 0; const pending = new Map(); const logs = []; const cast = { on: false, n: 0, times: [] };
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const key = (type, code) => send('Runtime.evaluate', { expression: `dispatchEvent(new KeyboardEvent('${type}', { code: '${code}', key: '${code}', bubbles: true }))` });
try {
  let target;
  for (let k = 0; k < 50 && !target; k++) { await sleep(200); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch { /* starting */ } }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise(r => { ws.onopen = r; });
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d.result); pending.delete(d.id); }
    if (d.method === 'Page.screencastFrame') {
      ws.send(JSON.stringify({ id: ++id, method: 'Page.screencastFrameAck', params: { sessionId: d.params.sessionId } }));
      if (cast.on) { writeFileSync(join(outdir, 'cast', String(cast.n++).padStart(5, '0') + '.jpg'), Buffer.from(d.params.data, 'base64')); cast.times.push(d.params.metadata.timestamp); }
    }
    if (d.method === 'Runtime.exceptionThrown') logs.push('EXC ' + JSON.stringify(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
    if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(d.params.type)) logs.push(d.params.type + ' ' + d.params.args.map(a => a.value ?? a.description).join(' '));
  };
  await send('Page.enable'); await send('Runtime.enable');
  if (url.includes('touch')) { await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); await send('Emulation.setDeviceMetricsOverride', { width: +W, height: +H, deviceScaleFactor: 2, mobile: true }); } await send('Page.navigate', { url });
  await sleep(1500);
  for (const s of steps) {
    const [cmd, a, b] = s.split(' ');
    if (cmd === 'wait') await sleep(+a);
    else if (cmd === 'down') await key('keydown', a);
    else if (cmd === 'up') await key('keyup', a);
    else if (cmd === 'tap') { await key('keydown', a); await sleep(60); await key('keyup', a); }
    else if (cmd === 'hold') { await key('keydown', a); await sleep(+b); await key('keyup', a); }
    else if (cmd === 'shot') { const c = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(outdir, a + '.png'), Buffer.from(c.data, 'base64')); console.log('shot', a); }
    else if (cmd === 'cast' && a === 'start') { mkdirSync(join(outdir, 'cast'), { recursive: true }); cast.on = true; await send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 }); }
    else if (cmd === 'cast' && a === 'stop') {
      await send('Page.stopScreencast'); cast.on = false;
      const T = cast.times, list = T.map((t, i) => `file '${String(i).padStart(5, '0')}.jpg'\nduration ${Math.max(0.001, (T[i + 1] ?? t + 1 / 60) - t).toFixed(4)}`);
      writeFileSync(join(outdir, 'cast', 'frames.txt'), list.join('\n') + `\nfile '${String(T.length - 1).padStart(5, '0')}.jpg'\n`);
      console.log('cast', T.length, 'frames over', (T[T.length - 1] - T[0]).toFixed(1), 's');
    }
    else if (cmd === 'touch') { // touch x y ms: a finger held on the page (CSS px)
      const pt = [{ x: +a, y: +b, id: 1 }], ms = +s.split(' ')[3] || 100;
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt }); await sleep(ms); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    else if (cmd === 'skip') { // Qanat: press Z until the dialogue and the scene are over
      for (let k = 0; k < (+a || 80); k++) { const r = await send('Runtime.evaluate', { expression: '!!(window.__qanat && (__qanat.dialog || __qanat.scene))', returnByValue: true }); if (!r.result?.value) break; await key('keydown', 'KeyJ'); await sleep(50); await key('keyup', 'KeyJ'); await sleep(60); }
    }
    else if (cmd === 'eval') { const r = await send('Runtime.evaluate', { expression: s.slice(5), returnByValue: true, awaitPromise: true }); console.log('eval', JSON.stringify(r.result?.value ?? r.exceptionDetails?.exception?.description)); }
  }
  const e = await send('Runtime.evaluate', { expression: `(document.getElementById('err')||{}).textContent`, returnByValue: true });
  if (e.result?.value) console.log('PAGE ERRORS:', e.result.value);
  for (const l of logs) console.log(l);
} finally { try { ws && ws.close(); } catch { /* */ } chrome.kill('SIGKILL'); await sleep(300); rmSync(prof, { recursive: true, force: true }); }
