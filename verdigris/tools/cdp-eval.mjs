// tools/cdp-eval.mjs — real-time (no virtual time) headless Chrome run: loads a URL, waits, prints an expression.
// Use for perf numbers (?bench=N), where --virtual-time-budget freezes performance.now().
//   SHOT=out.png [SHOT_WAIT=300] also saves a composited screenshot after the expression.
//   node tools/cdp-eval.mjs "http://localhost:8140/verdigris/?room=B_showcase&bench=300" [waitMs=8000] [expr=document.title] [w=1440] [h=810]
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [url, wait = '8000', expr = 'document.title', W = '1440', H = '810'] = process.argv.slice(2);
const prof = mkdtempSync(join(tmpdir(), 'cdp-'));
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--use-angle=metal', '--no-first-run', '--mute-audio',
  `--user-data-dir=${prof}`, `--remote-debugging-port=${port}`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const pending = new Map();
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
try {
  let target;
  for (let k = 0; k < 50 && !target; k++) { await sleep(200); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch { /* starting */ } }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d.result); pending.delete(d.id); } };
  await send('Page.enable'); await send('Page.navigate', { url });
  await sleep(+wait);
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  console.log(r && r.result ? r.result.value : JSON.stringify(r));
  if (process.env.SHOT) { await sleep(+(process.env.SHOT_WAIT || 300)); const c = await send('Page.captureScreenshot', { format: 'png' }); (await import('node:fs')).writeFileSync(process.env.SHOT, Buffer.from(c.data, 'base64')); }
} finally { try { ws && ws.close(); } catch { /* */ } chrome.kill('SIGKILL'); await sleep(300); rmSync(prof, { recursive: true, force: true }); }
