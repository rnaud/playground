// Run art jobs with limited concurrency, skipping outputs that already exist. node tools/batch.mjs <stage> [substring filter] [--force]
import fs from 'node:fs';
import { jobs } from './jobs.mjs';
import { generate } from './nb.mjs';
const [stage, filter = ''] = process.argv.slice(2).filter(a => !a.startsWith('--'));
const force = process.argv.includes('--force');
const list = jobs(stage).filter(j => j.out.includes(filter) && (force || !fs.existsSync(j.out)));
console.log(`${stage}: ${list.length} jobs`);
let next = 0, ok = 0; const fails = [];
async function worker() {
  while (next < list.length) {
    const j = list[next++];
    try { await generate(j.out, j.prompt, j.refs, j); ok++; console.log('ok  ', j.out); }
    catch (e) { fails.push(j.out); console.log('FAIL', j.out, e.message.slice(0, 160)); }
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
console.log(`done ${ok}/${list.length}`, fails.length ? 'failed: ' + fails.join(' ') : '');
