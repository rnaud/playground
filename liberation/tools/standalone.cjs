// Package the web game for file:// playback, including music and all active atlases.
const {buildSync} = require('../../native/tools/node_modules/esbuild');
const {readFileSync, readdirSync, writeFileSync} = require('node:fs');
const {resolve} = require('node:path');
const root = resolve(__dirname, '..');
const output = process.argv[2];
if (!output) throw Error('Pass the output HTML path');
const {outputFiles} = buildSync({absWorkingDir: root, entryPoints: ['js/main.js'], bundle: true, format: 'iife', write: false});
const files = {};
for (const path of readdirSync(root + '/assets', {recursive:true})) {
  const mime = {png:'image/png',json:'application/json',mp3:'audio/mpeg'}[path.split('.').pop()];
  if (!mime) continue;
  files['assets/' + path] = 'data:' + mime + ';base64,' + readFileSync(root + '/assets/' + path).toString('base64');
}
// Scope the lookup to the bundled game. Images use their embedded URL directly.
const script = `<script>
(() => {
  const media = ${JSON.stringify(files)};
  const url = path => media[path.split('?')[0]];
  const fetch = path => window.fetch(url(path));
  ${outputFiles[0].text.replace('i.src = src;', 'i.src = url(src);')}
})();
</script>`;
if (!script.includes('i.src = url(src);')) throw Error('Image loader changed');
const html = readFileSync(root + '/index.html', 'utf8')
  .replace(/<a class="back".*?<\/a>/, '')
  .replace(/<script type="module".*?<\/script>/, () => script);
writeFileSync(output, html);
