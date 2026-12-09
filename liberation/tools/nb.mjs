// Nano Banana 3 client: generate(outPath, prompt, refPaths, {aspect, size}). Key from ~/projects/.env, never logged.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const env = fs.readFileSync(path.join(os.homedir(), 'projects/.env'), 'utf8');
const KEY = (env.match(/^GEMINI_API_KEY=(.*)$/m) || [])[1]?.trim().replace(/^["']|["']$/g, '');
export async function generate(out, prompt, refs = [], opt = {}) {
  const parts = refs.map(r => ({ inlineData: { mimeType: /\.jpe?g$/i.test(r) ? 'image/jpeg' : 'image/png', data: fs.readFileSync(r).toString('base64') } }));
  parts.push({ text: prompt });
  const body = { contents: [{ role: 'user', parts }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: opt.aspect || '1:1', imageSize: opt.size || '1K' } } };
  let res, j;
  for (let t = 0; t < 6; t++) {
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${opt.model || 'gemini-nano-banana-3'}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY }, body: JSON.stringify(body) });
      j = await res.json();
    } catch (e) { res = { status: 599, ok: false }; j = { error: String(e) }; }
    if (![429, 500, 503, 599].includes(res.status)) break;
    await new Promise(r => setTimeout(r, 6000 * (t + 1)));
  }
  if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(j.error || j).slice(0, 300)}`);
  const img = j.candidates?.[0]?.content?.parts?.find(p => p.inlineData);
  if (!img) throw new Error('no image: ' + (j.candidates?.[0]?.finishReason || JSON.stringify(j).slice(0, 200)));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(img.inlineData.data, 'base64'));
  return out;
}
