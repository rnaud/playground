// game/player/posesheet.js — renders every Wren clip frame (secondary motion settled by simulating
// the clip) at 4x on a plain 2D canvas, with the matching reference video frame underneath.
// ?clips=run,idle  ?scale=4  ?bg=dark  ?noref=1
import { PixelCanvas } from '../../engine/pixel.js';
import { solvePose, WrenSecondary, paintWren, makeMatBuffer } from './rig.js';
import { CLIPS, clipFrame } from './clips.js';

const Q = new URLSearchParams(location.search);
const SC = +(Q.get('scale') || 4);
const CW = 60, CH = 50, OX = 30, OY = 40;          // cell (game px) and feet position in the cell
const BG = Q.get('bg') === 'dark' ? '#0c1012' : '#6a737d';
const REF = {
  idle: ['wren-idle', [1, 7, 13, 19]], run: ['wren-run', [25, 26, 27, 28, 29, 30, 31, 32]], turn: ['wren-dash', [30, 34]],
  jump: ['wren-jump', [17, 19, 21]], apex: ['wren-jump', [23, 25]], fall: ['wren-jump', [27, 29]], land: ['wren-jump', [35, 41, 48]],
  atk1: ['wren-attack', [9, 11, 12, 14, 15]], atk2: ['wren-attack', [16, 17, 19, 21, 23]], atk3: ['wren-attack', [30, 36, 41, 43, 45, 47, 49]],
  dash: ['wren-dash', [20, 24]], dashEnd: ['wren-dash', [30, 37]], wall: ['wren-wallslide', [5, 9]], wallJump: ['wren-wallslide', [38, 42, 44]],
};
const want = Q.get('clips') ? Q.get('clips').split(',') : Object.keys(CLIPS);

function renderFrame(clip, index) {
  const sec = new WrenSecondary(); sec.t = 0.7;
  const F = 1, dt = 1 / 60, vel = clip.vel || [0, 0], wind = [-14 * 6, -2 * 6];
  let start = 0; for (let i = 0; i < index; i++) start += Math.min(clip.frames[i].d, 60);
  const shown = { ...clip, frames: clip.frames.map((f) => ({ ...f, d: Math.min(f.d, 60) })) };
  const pre = clip.loop ? 120 : 60;
  let bx = 0, by = 0, J = null;
  for (let t = -pre; t <= start + 2; t++) {
    const fr = t < 0 ? (clip.loop ? clipFrame(shown, t + pre * 10).frame : shown.frames[0]) : clipFrame(shown, t).frame;
    J = solvePose(fr);
    bx += vel[0] * dt; by += vel[1] * dt;
    const W = (q) => [bx + q[0] * F, by + q[1]];
    sec.update(dt, J, W, F, wind, Math.hypot(vel[0], vel[1]), vel);
  }
  J = solvePose(shown.frames[index]);
  const pc = new PixelCanvas(CW, CH), mat = makeMatBuffer(pc);
  paintWren(pc, mat, J, sec, { ox: OX, oy: OY, wox: bx - OX, woy: by - OY, facing: F, rimSide: -1, t: 0.4 });
  return pc;
}

function toCanvas(pc) {
  const c = document.createElement('canvas'); c.width = pc.w * SC; c.height = pc.h * SC;
  const g = c.getContext('2d'); g.fillStyle = BG; g.fillRect(0, 0, c.width, c.height);
  // ground line
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, (OY + 1) * SC, c.width, SC);
  for (let y = 0; y < pc.h; y++) for (let x = 0; x < pc.w; x++) {
    const i = (y * pc.w + x) * 4; if (!pc.albedo[i + 3]) continue;
    const e = pc.emissive, j = (y * pc.w + x) * 3;
    const r = Math.min(255, pc.albedo[i] + e[j] * 0.25), gg = Math.min(255, pc.albedo[i + 1] + e[j + 1] * 0.25), b = Math.min(255, pc.albedo[i + 2] + e[j + 2] * 0.25);
    g.fillStyle = `rgb(${r | 0},${gg | 0},${b | 0})`; g.fillRect(x * SC, y * SC, SC, SC);
  }
  return c;
}

const root = document.getElementById('sheet');
let pending = 0;
for (const name of want) {
  const clip = CLIPS[name]; if (!clip) continue;
  const row = document.createElement('div'); row.className = 'row';
  const lab = document.createElement('div'); lab.className = 'lab'; lab.textContent = name; row.appendChild(lab);
  const cells = document.createElement('div'); cells.className = 'cells'; row.appendChild(cells);
  clip.frames.forEach((f, i) => {
    const cell = document.createElement('div'); cell.className = 'cell';
    cell.appendChild(toCanvas(renderFrame(clip, i)));
    const cap = document.createElement('div'); cap.className = 'cap'; cap.textContent = `${i} · ${f.d >= 600 ? 'hold' : f.d + 'f'}${f.hit ? ' · HIT' : ''}${f.ev ? ' · ' + f.ev : ''}`;
    cell.appendChild(cap);
    const ref = REF[name];
    if (ref && ref[1][i] && !Q.get('noref')) {
      const img = new Image(); pending++;
      img.onload = img.onerror = () => { pending--; if (!pending) document.title = 'posesheet ready'; };
      img.src = `../../references/anim/${ref[0]}/f${String(ref[1][i]).padStart(3, '0')}.webp`;
      img.className = 'ref'; cell.appendChild(img);
    }
    cells.appendChild(cell);
  });
  root.appendChild(row);
}
if (!pending) document.title = 'posesheet ready';
