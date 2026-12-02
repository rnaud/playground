// engine/loop.js — fixed 60 Hz simulation with accumulator (max 5 steps/frame),
// render interpolation alpha, pause on blur/hidden, and perf stats.
//   const loop = new Loop({ update(dt), render(alpha, frameDt), hz: 60 }); loop.start();
//   loop.stats -> { fps, frameMs (avg cpu ms per frame), updateMs, renderMs, steps }

export class Loop {
  constructor({ update, render, hz = 60, maxSteps = 5, pauseOnBlur = true }) {
    this.update = update; this.render = render; this.dt = 1 / hz; this.maxSteps = maxSteps;
    this.acc = 0; this.last = 0; this.running = false; this.paused = false; this.time = 0; this.frame = 0;
    this.stats = { fps: 0, frameMs: 0, updateMs: 0, renderMs: 0, steps: 0 };
    this._fpsN = 0; this._fpsT = 0; this._cpu = 0; this._u = 0; this._r = 0;
    if (pauseOnBlur) {
      document.addEventListener('visibilitychange', () => { this.paused = document.hidden; this.last = performance.now(); });
      window.addEventListener('blur', () => { if (!this.noBlurPause) this.paused = true; });
      window.addEventListener('focus', () => { this.paused = false; this.last = performance.now(); });
    }
    this._tick = this._tick.bind(this);
  }
  start() { this.running = true; this.last = performance.now(); requestAnimationFrame(this._tick); }
  stop() { this.running = false; }
  _tick(now) {
    if (!this.running) return;
    requestAnimationFrame(this._tick);
    let fdt = Math.min(0.25, (now - this.last) / 1000); this.last = now;
    const t0 = performance.now();
    let steps = 0;
    if (!this.paused) {
      this.acc += fdt;
      while (this.acc >= this.dt && steps < this.maxSteps) { this.update(this.dt); this.time += this.dt; this.acc -= this.dt; steps++; }
      if (steps >= this.maxSteps) this.acc = 0;
    }
    const t1 = performance.now();
    // paused (blur/hidden/context lost): render one static frame, then stop drawing until resumed or loop.dirty
    if (this.paused && (this._pausedDrawn || this.contextLost) && !this.dirty) return;
    this._pausedDrawn = this.paused; this.dirty = false;
    this.render(this.paused ? 1 : this.acc / this.dt, fdt);
    const t2 = performance.now();
    this.frame++;
    this._cpu += t2 - t0; this._u += t1 - t0; this._r += t2 - t1; this._fpsN++; this._fpsT += fdt;
    if (this._fpsT >= 0.5) {
      this.stats = { fps: this._fpsN / this._fpsT, frameMs: this._cpu / this._fpsN, updateMs: this._u / this._fpsN, renderMs: this._r / this._fpsN, steps };
      this._fpsN = 0; this._fpsT = 0; this._cpu = 0; this._u = 0; this._r = 0;
    }
  }
}
