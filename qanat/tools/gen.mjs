// Nano Banana 3 image generator: node tools/gen.mjs <out.png> <prompt-file> [ref.png ...] [--aspect 16:9] [--size 2K]
// Key comes from ~/projects/.env (GEMINI_API_KEY); never logged.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const env = fs.readFileSync(path.join(os.homedir(), 'projects/.env'), 'utf8');
const KEY = (env.match(/^GEMINI_API_KEY=(.*)$/m) || [])[1]?.trim().replace(/^["']|["']$/g, '');
const args = process.argv.slice(2); const opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) { opt[args[i].slice(2)] = args[i + 1]; args.splice(i, 2); i--; }
const [out, promptFile, ...refs] = args;
const model = opt.model || 'gemini-nano-banana-3';
const parts = refs.map(r => ({ inlineData: { mimeType: /\.jpe?g$/i.test(r) ? 'image/jpeg' : 'image/png', data: fs.readFileSync(r).toString('base64') } }));
parts.push({ text: fs.readFileSync(promptFile, 'utf8') });
const body = { contents: [{ role: 'user', parts }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: opt.aspect || '1:1', imageSize: opt.size || '2K' } } };
let res, j;
for (let t = 0; t < 5; t++) {
res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY }, body: JSON.stringify(body) });
j = await res.json();
if (res.status !== 503 && res.status !== 429) break;
await new Promise(r => setTimeout(r, 8000 * (t + 1)));
}
if (!res.ok) { console.error(res.status, JSON.stringify(j.error || j).slice(0, 600)); process.exit(1); }
const img = j.candidates?.[0]?.content?.parts?.find(p => p.inlineData);
if (!img) { console.error('no image', JSON.stringify(j).slice(0, 600)); process.exit(1); }
fs.writeFileSync(out, Buffer.from(img.inlineData.data, 'base64'));
console.log('wrote', out, img.inlineData.mimeType);
