// Run against a local static server. See tests/README.md.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const fs = require("fs");
const path = require("path");
const os = require("os");
const artifactDir = fs.mkdtempSync(path.join(os.tmpdir(), "nedo-validation-"));
console.log("Artifacts:", artifactDir);
const assert = require("assert");
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--enable-unsafe-webgpu"],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1100 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(process.env.NEDO_URL || "http://localhost:8765/nedo-lab/");
  await page.waitForFunction(
    () => window.nedoLab && !window.nedoLab.state.busy,
  );
  await page.waitForTimeout(6000);
  console.log(
    "LAB120",
    await page.evaluate(() => ({
      state: nedoLab.state,
      metrics: [...document.querySelectorAll(".telemetry strong")].map(
        (e) => e.textContent,
      ),
    })),
  );
  await page.locator("#pause").click();
  await page.waitForTimeout(200);
  let steps = await page.evaluate(() => nedoLab.state.steps);
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => nedoLab.state.steps), steps);
  await page.locator("#step").click();
  await page.waitForFunction((n) => nedoLab.state.steps === n + 1, steps);
  console.log("PASS pause and single step");
  await page.screenshot({
    path: path.join(artifactDir, "nedo-lab-final.png"),
    fullPage: true,
  });
  await page.locator("#pause").click();
  await page.locator("#density").selectOption("2");
  await page.waitForFunction(() => !nedoLab.state.busy);
  await page.waitForTimeout(3000);
  assert(!(await page.evaluate(() => nedoLab.state.failed)));
  await page.locator("#density").selectOption("1");
  await page.waitForFunction(() => !nedoLab.state.busy);
  await page.locator("#benchmark").click();
  await page.waitForFunction(() => nedoLab.state.benchmark, null, {
    timeout: 120000,
  });
  fs.writeFileSync(
    path.join(artifactDir, "nedo-cloth120-benchmark.json"),
    JSON.stringify(await page.evaluate(() => nedoLab.state.benchmark), null, 2),
  );
  await page.locator("[data-scene=game]").click();
  await page.waitForFunction(
    () => nedoLab.state.mode === "game" && !nedoLab.state.busy,
  );
  await page.locator("#scene").click({ position: { x: 50, y: 100 } });
  async function move(axis, target, minus, plus) {
    let state = await page.evaluate(() => nedoLab.state);
    if (Math.abs(state.hand[axis] - target) < 0.015) return;
    const key = state.hand[axis] > target ? minus : plus;
    await page.keyboard.down(key);
    const start = Date.now();
    for (;;) {
      await page.waitForTimeout(60);
      state = await page.evaluate(() => nedoLab.state);
      if (
        key === plus ? state.hand[axis] >= target : state.hand[axis] <= target
      )
        break;
      if (Date.now() - start > 15000)
        throw new Error("Movement timeout " + JSON.stringify(state));
    }
    await page.keyboard.up(key);
    await page.waitForTimeout(180);
  }
  for (let i = 0; i < 3; i++) {
    const [tx, tz] = [
      [-0.48, 0.34],
      [0.47, -0.29],
      [0.42, 0.42],
    ][i];
    if (i) {
      await page.keyboard.press("Space");
      await page.waitForTimeout(300);
      console.log("GRIP", await page.evaluate(() => nedoLab.state));
      assert(await page.evaluate(() => nedoLab.state.held));
      await move(1, 0.64, "ArrowDown", "ArrowUp");
    }
    await move(0, tx + 0.03, "KeyA", "KeyD");
    await move(2, tz, "KeyW", "KeyS");
    await move(1, 0.31, "ArrowDown", "ArrowUp");
    await page.waitForTimeout(800);
    console.log("PRE RELEASE", i, await page.evaluate(() => nedoLab.state));
    await page.keyboard.press("Space");
    await page.waitForFunction((n) => nedoLab.state.score === n + 1, i, {
      timeout: 18000,
    });
    console.log("DELIVERED", i + 1, await page.evaluate(() => nedoLab.state));
  }
  await page.screenshot({
    path: path.join(artifactDir, "nedo-game-win.png"),
    fullPage: true,
  });
  await page.locator("#benchmark").click();
  await page.waitForFunction(
    () => nedoLab.state.benchmark?.scene === "game",
    null,
    { timeout: 120000 },
  );
  fs.writeFileSync(
    path.join(artifactDir, "nedo-ball120-benchmark.json"),
    JSON.stringify(await page.evaluate(() => nedoLab.state.benchmark), null, 2),
  );
  console.log("BENCH120", await page.evaluate(() => nedoLab.state.benchmark));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth === innerWidth,
    ),
  );
  await page.screenshot({
    path: path.join(artifactDir, "nedo-mobile.png"),
    fullPage: true,
  });
  console.log("PASS mobile width");
  const fallback = await browser.newPage();
  await fallback.addInitScript(() =>
    Object.defineProperty(navigator, "gpu", { get: () => undefined }),
  );
  await fallback.goto(
    process.env.NEDO_URL || "http://localhost:8765/nedo-lab/",
  );
  await fallback.waitForFunction(() => nedoLab.state.failed);
  assert(await fallback.locator("#retry").isVisible());
  console.log("PASS unsupported GPU fallback");
  console.log("ERRORS", errors);
  assert.equal(errors.length, 0);
  fs.writeFileSync(
    path.join(artifactDir, "nedo-validation.json"),
    JSON.stringify(
      {
        passed: [
          "gpu initialization",
          "pause",
          "single step",
          "resolution change",
          "three game deliveries via keyboard",
          "benchmark both scenes",
          "mobile layout",
          "no WebGPU fallback",
        ],
        errors,
      },
      null,
      2,
    ),
  );
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
