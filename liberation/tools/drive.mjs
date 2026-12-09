#!/usr/bin/env node
// Play the game headlessly in real Chrome (GPU, real time) and take composited screenshots.
//   node tools/drive.mjs <url> <outdir> '<steps json>' [w=1024] [h=576]
// steps: ["wait 500", "down KeyD", "up KeyD", "tap KeyJ", "hold KeyW 800", "shot name", "eval <js>"]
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
let ws, id = 0; const pending = new Map(); const logs = [];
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
    if (d.method === 'Runtime.exceptionThrown') logs.push('EXC ' + JSON.stringify(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
    if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(d.params.type)) logs.push(d.params.type + ' ' + d.params.args.map(a => a.value ?? a.description).join(' '));
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Page.navigate', { url });
  await sleep(1500);
  for (const s of steps) {
    const [cmd, a, b] = s.split(' ');
    if (cmd === 'wait') await sleep(+a);
    else if (cmd === 'down') await key('keydown', a);
    else if (cmd === 'up') await key('keyup', a);
    else if (cmd === 'tap') { await key('keydown', a); await sleep(60); await key('keyup', a); }
    else if (cmd === 'hold') { await key('keydown', a); await sleep(+b); await key('keyup', a); }
    else if (cmd === 'shot') { const c = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(outdir, a + '.png'), Buffer.from(c.data, 'base64')); console.log('shot', a); }
    else if (cmd === 'save') { const r = await send('Runtime.evaluate', { expression: s.slice(5 + a.length + 1), awaitPromise: true, returnByValue: true }); const v = r.result?.value || ''; writeFileSync(join(outdir, a), Buffer.from(v.split(',')[1] || '', 'base64')); console.log('saved', a, v.length); }
    else if (cmd === 'eval') { const r = await send('Runtime.evaluate', { expression: s.slice(5), returnByValue: true }); console.log('eval', JSON.stringify(r.result?.value ?? r.exceptionDetails?.exception?.description)); }
  }
  const e = await send('Runtime.evaluate', { expression: `(document.getElementById('err')||{}).textContent`, returnByValue: true });
  if (e.result?.value) console.log('PAGE ERRORS:', e.result.value);
  for (const l of logs) console.log(l);
} finally { try { ws && ws.close(); } catch { /* */ } chrome.kill('SIGKILL'); await sleep(300); rmSync(prof, { recursive: true, force: true }); }
