// Contact sheets for tuning: open the page with ?debug, then in the console e.g.
//   sheetRun({ mx: 1, warm: 120, every: 3 })                       a walk cycle from the side
//   sheetRun({ warm: 60, every: 5, before: (k) => k.jump() })      a jump
// The simulation is stepped at a fixed 1/60 s and every `every`-th frame is drawn into a grid.
window.sheetRun = (opts = {}) => {
  const { camera, renderer, scene, ui } = window.keeperView, k = window.keeper;
  ui.paused = true; ui.auto = false;
  camera.clearViewOffset(); camera.updateProjectionMatrix();
  let sheet = document.getElementById('sheet');
  if (!sheet) {
    sheet = Object.assign(document.createElement('canvas'), { id: 'sheet', width: 1600, height: 1200 });
    sheet.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:99;background:#fbf3e0;object-fit:contain';
    document.body.append(sheet);
  }
  const g = sheet.getContext('2d');
  g.clearRect(0, 0, 1600, 1200);
  const inp = { move: { x: opts.mx || 0, y: opts.mz || 0 }, run: !!opts.run, look: opts.look || null };
  const cols = opts.cols || 4, rows = opts.rows || 3, tw = 1600 / cols, th = 1200 / rows;
  for (const key in opts.P || {}) k.P[key] = opts.P[key];
  for (let i = 0; i < (opts.warm || 0); i++) k.update(1 / 60, inp);
  if (opts.before) opts.before(k);
  const cv = renderer.domElement, side = Math.min(cv.width, cv.height), sw = Math.min(cv.width, side * (tw / th));
  for (let f = 0, tile = 0; tile < cols * rows; f++) {
    if (opts.each) opts.each(k, f, inp);
    k.update(1 / 60, inp);
    if (f % (opts.every || 3)) continue;
    const d = opts.dist || 2.6;
    const [vx, vz] = opts.view ? opts.view(tile) : [opts.cx || 0, opts.cz ?? 1];
    camera.position.set(k.pos.x + vx * d, opts.cy || 0.55, k.pos.z + vz * d);
    camera.lookAt(k.pos.x, opts.ty || 0.55, k.pos.z);
    renderer.render(scene, camera);
    const x = (tile % cols) * tw, y = Math.floor(tile / cols) * th;
    g.drawImage(cv, (cv.width - sw) / 2, (cv.height - side) / 2, sw, side, x, y, tw, th);
    g.fillStyle = '#000'; g.font = '22px sans-serif';
    g.fillText(`${tile} ${k.debug.state} ph${k.debug.phase.toFixed(2)} sq${k.debug.sq.toFixed(2)}`, x + 10, y + 26);
    tile++;
  }
  return k.debug;
};

// Front / side / back of the idle pose, to hold against model/concept.jpg.
window.sheetTurn = (opts = {}) => {
  window.sheetRun({ warm: opts.warm ?? 200, cols: 1, rows: 1 });
  const h = window.keeper.yaw, f = [Math.sin(h), Math.cos(h)];
  return window.sheetRun({ warm: 1, every: 1, cols: 3, rows: 1, dist: opts.dist || 3.1, cy: 0.5, ty: 0.5,
    view: (i) => [[f[0], f[1]], [-f[1], f[0]], [-f[0], -f[1]]][i] });
};
