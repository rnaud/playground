// Serve the repo on port 8766. Run with chromium or webkit; screenshots go to argv[3].
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium, webkit, devices } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const engine = process.argv[2] || 'chromium', out = process.argv[3] || '/tmp/texgen-experience';
const url = process.env.TEXGEN_URL || 'http://127.0.0.1:8766/texgen/';
await mkdir(out, { recursive: true });
const browser = await (engine === 'webkit' ? webkit : chromium).launch({ headless: true, ...(engine === 'chromium' ? { channel: 'chrome' } : {}) });
const page = await browser.newPage(devices['iPhone 13']);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const draw = () => page.evaluate(() => { const a = __texgen; a.renderer.render(a.scene, a.camera); });
const shot = async (name) => { await draw(); await page.screenshot({ path: `${out}/${engine}-${name}.png` }); };
try {
  await page.goto(url); await page.waitForFunction(() => window.__texgen);
  assert.equal(await page.evaluate(() => __texgen.state.asset), 'village');
  assert.equal(await page.locator('#workshop').isVisible(), false);
  await page.evaluate(() => { __texgen.renderer.setAnimationLoop(null); __texgen.game.coins = 7; });

  const names = await page.locator('#playerSelect option').evaluateAll((options) => options.map((o) => o.value));
  assert.equal(names.length, 37);
  for (const name of names) {
    const snapshot = () => page.evaluate(() => ({ pos: __texgen.walk.feet.toArray(), coins: __texgen.game.coins, world: __texgen.group.uuid }));
    const before = await snapshot();
    await page.locator('#playerSelect').selectOption(name);
    assert.deepEqual(await snapshot(), before, `${name}: swapping preserves the world and progress`);
    const result = await page.evaluate(() => {
      const a = __texgen, p = a.walk.P;
      a.walk.feet.set(0, 0, 20); Object.assign(p, { ground: true, fVel: 0, vy: 0, action: 'walk', pj: false, facing: Math.PI });
      a.walk.yaw = 0; a.walk.lookT = -99; a.walk.keys = new Set(['KeyW']);
      for (let i = 0; i < 65; i++) a.stepWalk(1 / 60);
      a.walk.keys.add('Space'); a.stepWalk(1 / 60); const launch = p.vy;
      for (let i = 0; i < 20; i++) a.stepWalk(1 / 60);
      const fig = [...a.avatar.userData.figs][0];
      return { launch, finite: Object.values(fig.st.M).every((m) => m.elements.every(Number.isFinite)) };
    });
    assert.ok(result.launch > 0 && result.finite, `${name}: moves and jumps with a valid pose`);
  }
  await page.evaluate(() => {
    const a = __texgen; a.choosePlayer('hero'); a.setWalk(true); a.walk.feet.set(0, 0, 20);
    a.stepWalk(1 / 60); a.walk.keys.add('Space'); for (let i = 0; i < 15; i++) a.stepWalk(1 / 60);
  });
  const airborne = () => page.evaluate(() => ({ pos: __texgen.walk.feet.toArray(), vy: __texgen.walk.P.vy, launch: __texgen.walk.launchVy }));
  const air = await airborne(); await page.locator('#playerSelect').selectOption('agent');
  assert.deepEqual(await airborne(), air);
  await page.evaluate(() => __texgen.stepWalk(1 / 60));
  assert.equal(await page.evaluate(() => [...__texgen.avatar.userData.figs][0].v0), air.launch);

  const memory = [];
  for (let i = 0; i < 8; i++) {
    await page.locator('#playerSelect').selectOption(i % 2 ? 'hero' : 'agent');
    memory.push(await page.evaluate(() => {
      const a = __texgen; a.avatar.position.set(0, 0, 20); a.camera.position.set(0, 3, 25); a.camera.lookAt(0, 1, 20);
      a.renderer.render(a.scene, a.camera); return { ...a.renderer.info.memory };
    }));
  }
  assert.deepEqual(memory[3], memory[7]); assert.deepEqual(memory[2], memory[6]);

  await page.evaluate(() => { __texgen.setWalk(true); __texgen.walk.feet.set(0, 0, 20); __texgen.stepWalk(1 / 30); });
  // A real touchscreen tap shorter than a simulation tick must still produce one jump.
  await page.locator('#tJump').tap(); await page.evaluate(() => __texgen.stepWalk(1 / 30));
  assert.ok(await page.evaluate(() => __texgen.walk.P.vy > 0));
  assert.deepEqual(await page.evaluate(() => [...__texgen.walk.keys]), []);
  await page.evaluate(() => { for (let i = 0; i < 70; i++) __texgen.stepWalk(1 / 30); });
  const pos = await page.evaluate(() => __texgen.walk.feet.toArray());
  await page.locator('#openMenu').tap(); await page.locator('#deepDive').tap();
  assert.equal(await page.locator('#workshop').isVisible(), true);
  assert.equal(await page.evaluate(() => __texgen.walk.on), false);
  await page.locator('#returnWorld').tap();
  assert.deepEqual(await page.evaluate(() => __texgen.walk.feet.toArray()), pos);

  for (const size of [{ width: 320, height: 568 }, { width: 390, height: 664 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(size);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    assert.ok(await page.evaluate(() => {
      const pad = document.querySelector('#movePad').getBoundingClientRect(), buttons = document.querySelector('#touchControls').getBoundingClientRect();
      return document.documentElement.scrollWidth === innerWidth && document.body.getBoundingClientRect().height === innerHeight && pad.right < buttons.left;
    }), 'safe layout without scrolling or overlapping controls');
    await page.locator('#openMenu').tap(); const menu = await page.locator('#gameMenu').boundingBox();
    assert.ok(menu.x >= 0 && menu.y >= 0 && menu.x + menu.width <= size.width && menu.y + menu.height <= size.height);
    await shot(`menu-${size.width}`); await page.locator('#deepDive').tap(); await shot(`dive-${size.width}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.locator('#returnWorld').tap();
  }
  await page.setViewportSize({ width: 390, height: 664 });
  if (engine === 'chromium') {
    // CDP delivers simultaneous native touches, including capture and cancel events.
    const cdp = await page.context().newCDPSession(page);
    await page.evaluate(() => { __texgen.setMenu(true); __texgen.setMenu(false); __texgen.walk.feet.set(0, 0, 20); Object.assign(__texgen.walk.P, { vy: 0, ground: true }); });
    const left = { x: 70, y: 490, id: 1 }, moved = { ...left, y: 430 }, rect = await page.locator('#tJump').boundingBox();
    const jump = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, id: 2 };
    const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await touch('touchStart', [left]); await touch('touchMove', [moved]);
    assert.ok(await page.evaluate(() => __texgen.walk.stick[1] < -0.9));
    await touch('touchStart', [moved, jump]); await page.evaluate(() => __texgen.stepWalk(1 / 30));
    assert.ok(await page.evaluate(() => __texgen.walk.P.vy > 0));
    await touch('touchCancel', []);
    assert.deepEqual(await page.evaluate(() => ({ stick: __texgen.walk.stick, keys: [...__texgen.walk.keys] })), { stick: [0, 0], keys: [] });
    await page.evaluate(() => { Object.assign(__texgen.walk.P, { vy: 0, ground: true, pj: false }); __texgen.walk.feet.y = 0; });
    await touch('touchStart', [jump]); await touch('touchCancel', []); await page.evaluate(() => __texgen.stepWalk(1 / 30));
    assert.ok(await page.evaluate(() => __texgen.walk.P.ground), 'cancel clears an unconsumed tap');
  }

  for (const world of await page.locator('#playWorld option').evaluateAll((options) => options.map((o) => o.value))) {
    await page.locator('#openMenu').tap(); await page.locator('#playWorld').selectOption(world);
    assert.equal(await page.evaluate(() => __texgen.state.asset), world);
    assert.ok(await page.evaluate(() => __texgen.walk.on));
    await page.evaluate(() => { for (let i = 0; i < 3; i++) __texgen.stepWalk(1 / 30); }); await draw();
  }
  await page.locator('#playerSelect').selectOption('bat'); assert.ok(page.url().includes('hero=bat'));
  await page.reload(); await page.waitForFunction(() => window.__texgen);
  assert.equal(await page.evaluate(() => __texgen.avatar.userData.character), 'bat');
  // Deep dive still supports inspection and exports on the same mobile page.
  await page.locator('#openMenu').tap(); await page.locator('#deepDive').tap();
  await page.locator('#asset').selectOption('hero');
  const download = page.waitForEvent('download'); await page.locator('#savePng').click();
  assert.ok((await download).suggestedFilename().endsWith('.png'));
  await page.locator('#returnWorld').click(); assert.ok(await page.evaluate(() => __texgen.walk.on));
  await shot('final'); assert.deepEqual(errors, []);
  console.log(`${engine}: 37 characters, 11 worlds, swaps, touch, responsive layouts, Deep dive and PNG export passed`);
} finally {
  await browser.close();
}
