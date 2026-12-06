// Run against a served checkout. PLAYWRIGHT_MODULE may name an installed Playwright entry point.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const dir = process.argv[2] || '/tmp/texgen-motion-frames';
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 960, height: 640 } });
const rows = [], errors = [];
page.on('pageerror', (e) => errors.push(e.message));
let frame = 0;
try {
  await page.goto((process.env.TEXGEN_URL || 'http://127.0.0.1:8766/texgen/') + '#asset=village&still');
  await page.waitForFunction(() => window.__texgen);
  await page.evaluate(() => { __texgen.renderer.setAnimationLoop(null); __texgen.setWalk(true); });

  async function tick(keys, frames, label, reset = false) {
    if (reset) await page.evaluate(() => {
      const a = __texgen;
      a.setWalk(false); a.setWalk(true);
      // A clear lane in the real village; preserve its geometry and collision.
      a.walk.feet.set(0, 0, 20); a.walk.focus.copy(a.walk.feet);
      document.getElementById('swatches').style.display = 'none';
      document.getElementById('hud').style.display = 'none';
      a.walk.yaw = 0; a.walk.P.facing = Math.PI; a.walk.lookT = -99;
    });
    for (const key of ['w', 's', 'Space']) {
      if (keys.includes(key)) await page.keyboard.down(key); else await page.keyboard.up(key);
    }
    for (let i = 0; i < frames; i++) {
      rows.push(await page.evaluate((label) => {
        const a = __texgen;
        a.TIME.value += 1 / 30; a.stepWalk(1 / 30);
        const f = [...a.avatar.userData.figs][0];
        a.renderer.render(a.scene, a.camera);
        return { label, pos: a.walk.feet.toArray(), clip: f.st.clip, ground: a.walk.P.ground,
          action: a.walk.P.action, vy: a.walk.P.vy, ph: f.st.ph, hand: f.st.M.handR.elements.slice(12, 15) };
      }, label));
      await page.locator('#view').screenshot({ path: `${dir}/${String(frame++).padStart(4, '0')}.png` });
    }
  }
  await tick([], 3, 'stand', true);
  await tick(['w'], 60, 'run'); await tick([], 15, 'stop');
  await tick([], 3, 'stand', true);
  await tick(['Space'], 25, 'jump'); await tick([], 15, 'land');
  await tick([], 3, 'stand', true);
  await tick(['w'], 42, 'approach'); await tick(['s'], 1, 'skid');
  await tick(['s', 'Space'], 34, 'sideflip'); await tick([], 15, 'land');

  await writeFile(`${dir}/trace.json`, JSON.stringify(rows, null, 2));
  assert.deepEqual(errors, []);
  for (const [label, clip] of [['run', 'run'], ['jump', 'jump'], ['sideflip', 'sideflip']]) {
    assert.ok(rows.some((r) => r.label === label && r.clip === clip), `missing ${clip}`);
  }
  assert.ok(rows.at(-1).ground, 'landed after the flip');
  console.log(frame, 'frames at 30 fps; run, jump, reversal side flip and landing verified');
} finally {
  await browser.close();
}
