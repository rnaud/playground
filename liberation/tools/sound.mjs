#!/usr/bin/env node
// Generate music (Lyria) or speech (Gemini TTS) and save the audio parts.
//   node tools/sound.mjs music <out-base> "<prompt>" [model]
//   node tools/sound.mjs voice <out-base> "<text>" [voiceName] [model]
// Needs GEMINI_API_KEY in the environment (never logged). Writes <out-base>.<ext> from the returned mime type.
import { writeFileSync } from 'node:fs';
const [kind, out, text, a, b] = process.argv.slice(2);
const key = process.env.GEMINI_API_KEY; if (!key) { console.error('GEMINI_API_KEY missing'); process.exit(1); }
let model, body;
if (kind === 'music') {
  model = a || 'lyria-3.5';
  body = { contents: [{ role: 'user', parts: [{ text }] }], generationConfig: { responseModalities: ['AUDIO', 'TEXT'] } };
} else {
  model = b || 'gemini-3.1-flash-tts-preview'; // 3.8 reads stage directions aloud; 3.1 treats 'Direction: text' as direction
  body = { contents: [{ role: 'user', parts: [{ text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: a || 'Charon' } } } } };
}
for (let attempt = 0; attempt < 4; attempt++) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) { console.error(r.status, JSON.stringify(j.error || j).slice(0, 400)); if ([429, 500, 503].includes(r.status)) { await new Promise(s => setTimeout(s, 4000 * (attempt + 1))); continue; } process.exit(1); }
  const parts = j.candidates?.[0]?.content?.parts || [];
  let n = 0;
  for (const p of parts) {
    if (p.text) console.log('text:', p.text.slice(0, 300));
    const d = p.inlineData; if (!d) continue;
    const mt = (d.mimeType || '').toLowerCase();
    const ext = mt.includes('mpeg') || mt.includes('mp3') ? 'mp3' : mt.includes('wav') ? 'wav' : mt.includes('ogg') ? 'ogg' : mt.includes('l16') || mt.includes('pcm') ? 'pcm' : 'bin';
    const f = `${out}${n ? '_' + n : ''}.${ext}`; writeFileSync(f, Buffer.from(d.data, 'base64')); console.log('wrote', f, mt); n++;
  }
  if (!n) { console.error('no audio', JSON.stringify(j).slice(0, 400)); process.exit(1); }
  process.exit(0);
}
process.exit(1);
