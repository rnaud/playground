// A small proportional pixel font (caps 7 px, x-height 5, descenders 2), drawn as string art. '#' = ink.
const A = {
  A: '.##./#..#/#..#/####/#..#/#..#/#..#', B: '###./#..#/#..#/###./#..#/#..#/###.', C: '.###/#.../#.../#.../#.../#.../.###',
  D: '###./#..#/#..#/#..#/#..#/#..#/###.', E: '####/#.../#.../###./#.../#.../####', F: '####/#.../#.../###./#.../#.../#...',
  G: '.###/#.../#.../#.##/#..#/#..#/.###', H: '#..#/#..#/#..#/####/#..#/#..#/#..#', I: '###/.#./.#./.#./.#./.#./###',
  J: '..##/...#/...#/...#/...#/#..#/.##.', K: '#..#/#.#./##../#.../##../#.#./#..#', L: '#.../#.../#.../#.../#.../#.../####',
  M: '#...#/##.##/#.#.#/#.#.#/#...#/#...#/#...#', N: '#..#/##.#/##.#/#.##/#.##/#..#/#..#', O: '.##./#..#/#..#/#..#/#..#/#..#/.##.',
  P: '###./#..#/#..#/###./#.../#.../#...', Q: '.##./#..#/#..#/#..#/#..#/#.#./.#.#', R: '###./#..#/#..#/###./#.#./#..#/#..#',
  S: '.###/#.../#.../.##./...#/...#/###.', T: '#####/..#../..#../..#../..#../..#../..#..', U: '#..#/#..#/#..#/#..#/#..#/#..#/.##.',
  V: '#...#/#...#/#...#/.#.#./.#.#./..#../..#..', W: '#...#/#...#/#...#/#.#.#/#.#.#/##.##/#...#', X: '#...#/#...#/.#.#./..#../.#.#./#...#/#...#',
  Y: '#...#/#...#/.#.#./..#../..#../..#../..#..', Z: '####/...#/..#./.#../#.../#.../####',
  a: '..../..../.##./...#/.###/#..#/.###', b: '#.../#.../###./#..#/#..#/#..#/###.', c: '..../..../.##./#.../#.../#.../.##.',
  d: '...#/...#/.###/#..#/#..#/#..#/.###', e: '..../..../.##./#..#/####/#.../.##.', f: '.##/#../#../##./#../#../#..',
  g: '..../..../.###/#..#/#..#/.###/...#/.##.', h: '#.../#.../###./#..#/#..#/#..#/#..#', i: '#/./#/#/#/#/#',
  j: '.#/../.#/.#/.#/.#/.#/#.', k: '#.../#.../#..#/#.#./##../#.#./#..#', l: '#./#./#./#./#./#./.#',
  m: '...../...../####./#.#.#/#.#.#/#.#.#/#.#.#', n: '..../..../###./#..#/#..#/#..#/#..#', o: '..../..../.##./#..#/#..#/#..#/.##.',
  p: '..../..../###./#..#/#..#/###./#.../#...', q: '..../..../.###/#..#/#..#/.###/...#/...#', r: '.../.../#.#/##./#../#../#..',
  s: '..../..../.###/#.../.##./...#/###.', t: '#../#../##./#../#../#../.##', u: '..../..../#..#/#..#/#..#/#..#/.###',
  v: '...../...../#...#/#...#/.#.#./.#.#./..#..', w: '...../...../#...#/#.#.#/#.#.#/#.#.#/.#.#.', x: '..../..../#..#/#..#/.##./#..#/#..#',
  y: '..../..../#..#/#..#/#..#/.###/...#/.##.', z: '..../..../####/..#./.#../#.../####',
  0: '.##./#..#/#.##/##.#/#..#/#..#/.##.', 1: '.#./##./.#./.#./.#./.#./###', 2: '.##./#..#/...#/..#./.#../#.../####',
  3: '###./...#/...#/.##./...#/...#/###.', 4: '..#./.##./#.#./#.#./####/..#./..#.', 5: '####/#.../###./...#/...#/#..#/.##.',
  6: '.##./#.../#.../###./#..#/#..#/.##.', 7: '####/...#/..#./..#./.#../.#../.#..', 8: '.##./#..#/#..#/.##./#..#/#..#/.##.',
  9: '.##./#..#/#..#/.###/...#/...#/.##.',
  '.': './././././#', ',': '../../../../../.#/.#/#.', ':': './#/./././#/.', ';': '../.#/../../../.#/.#/#.', '!': '#/#/#/#/#/./#',
  '?': '.##./#..#/...#/..#./.#../..../.#..', "'": '#/#', '"': '#.#/#.#', '-': '.../.../.../###', '+': '.../.#./###/.#.',
  '/': '...#/...#/..#./.#../#.../#...', '(': '.#/#./#./#./#./#./.#', ')': '#./.#/.#/.#/.#/.#/#.', '*': '.../#.#/.#./#.#',
  'ï': '#.#/.../.#./.#./.#./.#./.#.', '♥': '...../##.##/#####/#####/.###./..#..', '—': '...../...../...../#####',
};
const G = {};
for (const [k, v] of Object.entries(A)) { const rows = v.split('/'); G[k] = { w: rows[0].length, rows }; }
G['’'] = G["'"]; G['“'] = G['"']; G['”'] = G['"']; G['…'] = { w: 5, rows: ['.', '.', '.', '.', '.', '.', '#.#.#'] };

// Qanati: a joined script drawn procedurally, one glyph per letter, the same width as the letter it will become,
// so the line does not move when the translator catches up. A baseline joins every glyph to the next.
const SG = new Map();
function scriptGlyph(c, style) {
  if (style === 'vael') return vaelGlyph(c);
  const g = G[c] || G['?'], w = g.w + 1, key = c;
  if (SG.has(key)) return SG.get(key);
  let h = (c.charCodeAt(0) * 2654435761) >>> 0; const rnd = n => { h = (h * 1103515245 + 12345) >>> 0; return (h >>> 16) % n; };
  const R = Array.from({ length: 9 }, () => Array(w).fill('.')); const set = (x, y) => { if (x >= 0 && x < w && y >= 0 && y < 9) R[y][x] = '#'; };
  for (let x = 0; x < w; x++) set(x, 5);                                  // the joining line
  const kind = rnd(6), cx = Math.min(w - 2, rnd(Math.max(1, w - 1)));
  if (kind === 0) for (let y = 1; y < 5; y++) set(cx, y);                 // a tall stroke
  if (kind === 1) { set(cx, 4); set(cx + 1, 4); set(cx, 3); set(cx + 1, 3); } // a small loop
  if (kind === 2) { set(cx, 3); set(cx + 1, 2); }                         // a rising hook
  if (kind === 3) { set(cx, 6); set(cx, 7); set(cx + 1, 7); }             // a tail below
  if (kind === 4) { for (let y = 2; y < 5; y++) set(cx, y); set(cx + 1, 2); }
  if (rnd(3) === 0) set(Math.min(w - 2, rnd(w)), kind === 3 ? 3 : 7);      // a dot
  const out = { w, rows: R.map(r => r.join('')), adv: w };
  SG.set(key, out); return out;
}

// Vael's script: no joining line, just tall thin marks like a bird's tracks in sand, with a dot or a fork
const VG = new Map();
function vaelGlyph(c) {
  if (VG.has(c)) return VG.get(c);
  const g = G[c] || G['?'], w = g.w + 1;
  let h = (c.charCodeAt(0) * 2246822519 + 7) >>> 0; const rnd = n => { h = (h * 1664525 + 1013904223) >>> 0; return (h >>> 16) % n; };
  const R = Array.from({ length: 9 }, () => Array(w).fill('.')); const set = (x, y) => { if (x >= 0 && x < w - 1 && y >= 0 && y < 9) R[y][x] = '#'; };
  const cx = Math.min(w - 2, 1 + rnd(Math.max(1, w - 2))), top = 1 + rnd(3);
  for (let y = top; y < 7; y++) set(cx, y);                                // the stem
  const kind = rnd(5);
  if (kind === 0) { set(cx - 1, top + 1); set(cx + 1, top + 1); }          // a fork at the top, like a track
  if (kind === 1) { set(cx - 1, 6); set(cx + 1, 6); }                      // toes at the foot
  if (kind === 2) set(cx + 1, top);                                          // a flick
  if (kind === 3) { set(cx - 1, 3); set(cx - 1, 4); }                        // a second short stroke
  if (rnd(2)) set(cx, 8);                                                    // a dot below
  const out = { w, rows: R.map(r => r.join('')), adv: w };
  VG.set(c, out); return out;
}

export function charW(c) { return c === ' ' ? 3 : (G[c] || G['?']).w + 1; }
export function textW(s, sc = 1) { let w = 0; for (const c of s) w += charW(c); return (w - 1) * sc; }

// script: { from, col } draws the characters from index `from` on in the Qanati script, in their own colour
export function drawText(ctx, s, x, y, col = '#fff', sc = 2, shadow = null, script = null) {
  const pass = (c, ox, oy, isShadow) => {
    let cx = x, i = 0;
    for (const ch of s) {
      if (ch === ' ') { cx += 3 * sc; i++; continue; }
      const scr = script && i >= script.from, g = scr ? scriptGlyph(ch, script.style) : G[ch] || G['?'];
      ctx.fillStyle = isShadow ? c : scr ? script.col : c;
      for (let r = 0; r < g.rows.length; r++) for (let b = 0; b < g.w; b++)
        if (g.rows[r][b] === '#') ctx.fillRect(cx + b * sc + ox, y + r * sc + oy, sc, sc);
      cx += (scr ? g.adv : g.w + 1) * sc; i++;
    }
  };
  if (shadow) pass(shadow, sc / 2 | 0 || 1, sc / 2 | 0 || 1, true);
  pass(col, 0, 0, false);
}
export function drawTextC(ctx, s, cx, y, col, sc = 2, shadow) { drawText(ctx, s, Math.round(cx - textW(s, sc) / 2), y, col, sc, shadow); }

export function wrap(s, maxW, sc = 2) {
  const out = []; let line = '';
  for (const word of s.split(' ')) {
    const t = line ? line + ' ' + word : word;
    if (textW(t, sc) > maxW && line) { out.push(line); line = word; } else line = t;
  }
  if (line) out.push(line);
  return out;
}
