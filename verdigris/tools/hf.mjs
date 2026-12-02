#!/usr/bin/env node
// Higgsfield API helper. Key read from ~/projects/.env (HIGGSFIELD_API_KEY=id:secret); never printed.
// Usage: node hf.mjs <endpoint> '<json body>' <outfile> [--no-wait]
//        node hf.mjs status <request_id> <outfile>
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const env = fs.readFileSync(path.join(os.homedir(), 'projects/.env'), 'utf8');
const KEY = (env.match(/^HIGGSFIELD_API_KEY=(.*)$/m) || [])[1]?.trim().replace(/^["']|["']$/g, '');
if (!KEY) { console.error('no key'); process.exit(1); }
const H = { Authorization: `Key ${KEY}`, 'Content-Type': 'application/json' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function poll(id, out) {
  const url = `https://api.higgsfield.ai/requests/${id}/status`;
  for (let i = 0; i < 400; i++) {
    const r = await fetch(url, { headers: H }); const j = await r.json();
    if (['completed', 'failed', 'nsfw', 'canceled'].includes(j.status)) {
      if (j.status !== 'completed') { console.error('FAILED', JSON.stringify(j)); process.exit(2); }
      const urls = [...(j.images || []).map(x => x.url), j.video?.url].filter(Boolean);
      for (let k = 0; k < urls.length; k++) {
        const ext = path.extname(new URL(urls[k]).pathname) || '.bin';
        const base = out.replace(/\.[a-z0-9]+$/i, '');
        const f = urls.length > 1 ? `${base}-${k}${ext}` : `${base}${ext}`;
        fs.writeFileSync(f, Buffer.from(await (await fetch(urls[k])).arrayBuffer()));
        console.log('saved', f);
      }
      return;
    }
    await sleep(4000);
  }
  console.error('timeout', id); process.exit(3);
}
const [a, b, c, flag] = process.argv.slice(2);
if (a === 'status') { await poll(b, c); }
else {
  const r = await fetch(`https://api.higgsfield.ai/${a}`, { method: 'POST', headers: H, body: b });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = null; }
  if (!r.ok || !j?.request_id) { console.error('HTTP', r.status, t.slice(0, 2000)); process.exit(1); }
  console.log('request', j.request_id);
  if (flag !== '--no-wait') await poll(j.request_id, c);
}
