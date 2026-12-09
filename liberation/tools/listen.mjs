#!/usr/bin/env node
// QA for generated audio: ask a Gemini model what it hears. node tools/listen.mjs "<question>" file...
import { readFileSync } from 'node:fs';
const [q, ...files] = process.argv.slice(2), key = process.env.GEMINI_API_KEY;
const mt = f => f.endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav';
await Promise.all(files.map(async f => {
  for (let k = 0; k < 4; k++) {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ parts: [{ inlineData: { mimeType: mt(f), data: readFileSync(f).toString('base64') } }, { text: q }] }] }) });
    const j = await r.json(); if (r.status === 429 || r.status >= 500) { await new Promise(s => setTimeout(s, 5000 * (k + 1))); continue; }
    console.log(f.split('/').pop(), '=>', (j.candidates?.[0]?.content?.parts?.map(p => p.text).join(' ') || JSON.stringify(j.error)).replace(/\s+/g, ' ').trim()); return;
  }
}));
