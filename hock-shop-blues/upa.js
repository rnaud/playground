'use strict';
// UPA / "Rooty Toot Toot" (1951, John Hubley & Paul Julian) rendering engine.
// Combines steady hand-inked architectural pen lines, Paul Julian's chemically pitted
// gelatin-roller textures, dry-brush gouache woodwork, dark indigo/plum silhouette
// foreground staging, and crisp color-keyed / lineless Technicolor cel characters.

window.UPA = (() => {
  const W = 960, H = 540;

  // Palette sampled directly from the 1951 UPA "Rooty Toot Toot" reference frame
  const PAL = {
    // Luminous peach-apricot ballroom washes
    creamCore: '#fcead7',
    peachMid: '#f7cbb0',
    salmonEdge: '#efa88e',
    blushWall: '#f7d6c2',

    // Paul Julian gelatin-roller & dry-brush pigments
    rollerRose: '#c86f60',
    rollerOchre: '#bf7c52',
    rollerTeal: '#5e9688',
    rollerAmber: '#b56e3f',
    rollerPlum: '#6e4058',
    railingWine: '#6b2a2b',
    railingDark: '#471b20',

    // Architectural & cel ink colors (color-keyed, never chunky cartoon black!)
    inkArch: '#4a2125',      // warm plum-umber pen line for windows/wainscoting/crowd
    inkFine: '#26171d',      // razor-thin dark ink for skin contours & hair
    inkBlue: '#1c6ab8',      // cobalt ink for electric sky-blue suit folds & outline
    inkRed: '#b52822',       // deep crimson interior accent (skirts/hats stay lineless!)
    inkGold: '#8f5a18',      // burnt ochre ink for gold/mustard suits
    inkTeal: '#256660',      // deep teal ink
    inkGreen: '#2c5c3e',     // deep emerald ink
    inkPlum: '#4a233d',      // deep plum ink
    inkNavy: '#192240',      // deep navy ink

    // Foreground silhouettes (deep indigo, Prussian blue, charcoal-plum — NEVER muddy brown!)
    fgIndigo: '#1f335c',     // bottom-center chair silhouette
    fgIndigoHi: '#2f4573',
    fgPlum: '#4f3054',       // right carved podium base
    fgPlumLight: '#734263',  // dry-brush highlight on podium
    fgPlumDark: '#2d1c36',   // left chair silhouette & carved molding
    fgShadow: 'rgba(34, 38, 72, 0.34)',

    // Pure Technicolor cel gouache colors (characters)
    celBlue: '#5bc4f8',      // Honest John electric powder/cerulean blue suit
    celRed: '#f2433a',       // Nelly Bly blazing vermilion-coral dress & hat
    celRedHead: '#df453b',   // Honest John iconic vermilion caricature face & splayed hand
    celSkin: '#f9d7b9',      // luminous warm cream-peach skin
    celSkinWarm: '#d9986c',
    celSkinDeep: '#7c4534',
    celMustard: '#ebb144',
    celTeal: '#4aa39a',
    celGreen: '#5d9e6b',
    celLilac: '#a892cc',
    celPlum: '#8e4564',
    celWhite: '#fbf2e4',
    celCream: '#faf0df',
    celGold: '#f0bc42',
    celNavy: '#293b6b',
    celBlack: '#1c1521',
    celHair: '#1c141d',
    celOlive: '#9aa052',
    celCoral: '#ee5844',
    celPink: '#f49c96',
  };

  const FONT = '"Futura","Futura PT","Century Gothic","Avenir Next","Trebuchet MS",sans-serif';

  // Deterministic PRNG (Mulberry32)
  function mulberry(seed) {
    let a = seed | 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Deterministic steady hash (no jitter/boil on painted boards!)
  function h2(x, y, seed = 0) {
    const s = Math.sin(x * 12.9898 + y * 78.233 + seed * 37.719) * 43758.5453;
    return s - Math.floor(s);
  }

  function jitterPt(x, y, amp, seed = 0) {
    if (!amp) return [x, y];
    return [
      x + (h2(x, y, seed) - 0.5) * 2 * amp,
      y + (h2(y + 11.3, x + 5.7, seed + 3) - 0.5) * 2 * amp,
    ];
  }

  // ---------- Paul Julian Pitted Gelatin-Roller Texture Generator ----------
  // Synthesizes a tileable 960x540 pitted, reticulated, porous gelatin brayer
  // alpha mask (white = paint transfer, transparent = bare board).
  // Can be tinted into any pigment color and stamped onto backgrounds in painterly zones.
  function buildRollerMask(seed = 1951) {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const p = c.getContext('2d');
    const r = mulberry(seed);

    // 1) Broad irregular roller bands (slight vertical/diagonal brayer pull)
    for (let i = 0; i < 42; i++) {
      const x = r() * W;
      const y = r() * H;
      const w = 18 + r() * 75;
      const h = 60 + r() * 220;
      p.save();
      p.translate(x, y);
      p.rotate((r() - 0.5) * 0.14);
      const gr = p.createRadialGradient(0, 0, 2, 0, 0, Math.max(w, h) * 0.6);
      gr.addColorStop(0, `rgba(255,255,255,${0.18 + r() * 0.28})`);
      gr.addColorStop(0.65, `rgba(255,255,255,${0.08 + r() * 0.14})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      p.fillStyle = gr;
      p.beginPath();
      p.ellipse(0, 0, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
      p.fill();
      p.restore();
    }

    // 2) Clustered organic ink/gouache blotches (wrap horizontally for seamless tiling)
    const drawWrap = (fn) => { fn(0); fn(-W); fn(W); };
    for (let i = 0; i < 520; i++) {
      const x = r() * W, y = r() * H;
      const rx = 4 + r() * 24, ry = 3 + r() * 19;
      const ang = r() * Math.PI;
      const a = 0.18 + r() * 0.36;
      p.fillStyle = `rgba(255,255,255,${a})`;
      drawWrap((ox) => {
        if (x + ox < -40 || x + ox > W + 40) return;
        p.beginPath();
        p.ellipse(x + ox, y, rx, ry, ang, 0, Math.PI * 2);
        p.fill();
      });
    }

    // 3) Chemically corroded "pits" carved OUT of the blotches — this creates
    // the exact reticulated / lacey / sponge-like honeycomb pattern in Rooty Toot Toot!
    p.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 1900; i++) {
      const x = r() * W, y = r() * H;
      const rad = 1.4 + Math.pow(r(), 1.8) * 14;
      const stretch = 0.65 + r() * 0.85;
      const ang = r() * Math.PI;
      p.fillStyle = `rgba(0,0,0,${0.55 + r() * 0.45})`;
      drawWrap((ox) => {
        if (x + ox < -30 || x + ox > W + 30) return;
        p.beginPath();
        p.ellipse(x + ox, y, rad, rad * stretch, ang, 0, Math.PI * 2);
        p.fill();
      });
    }

    // 4) Fine dry-brayer micro-stipple & pitted ring edges back on top
    p.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 2400; i++) {
      const x = r() * W, y = r() * H;
      const s = 0.8 + r() * 2.6;
      p.fillStyle = `rgba(255,255,255,${0.18 + r() * 0.45})`;
      p.fillRect(x, y, s, s * (0.7 + r() * 0.9));
    }
    // Delicate cellular ring fragments (paint pooling on pit rims)
    for (let i = 0; i < 260; i++) {
      const x = r() * W, y = r() * H;
      const rad = 3 + r() * 11;
      p.strokeStyle = `rgba(255,255,255,${0.22 + r() * 0.3})`;
      p.lineWidth = 0.8 + r() * 1.4;
      p.beginPath();
      const a0 = r() * Math.PI * 2;
      p.arc(x, y, rad, a0, a0 + 1.4 + r() * 3.8);
      p.stroke();
    }

    return c;
  }

  const rollerMaskA = buildRollerMask(1951);
  const rollerMaskB = buildRollerMask(1934);
  const rollerCache = new Map();

  function getTintedRoller(color, variant = 0) {
    const key = color + '_' + variant;
    if (rollerCache.has(key)) return rollerCache.get(key);
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const p = c.getContext('2d');
    p.drawImage(variant ? rollerMaskB : rollerMaskA, 0, 0);
    p.globalCompositeOperation = 'source-in';
    p.fillStyle = color;
    p.fillRect(0, 0, W, H);
    p.globalCompositeOperation = 'source-over';
    rollerCache.set(key, c);
    return c;
  }

  // Reusable offscreen buffer for soft-feathered gelatin-roller stamping (zero hard edges!)
  const featherBuf = document.createElement('canvas');
  featherBuf.width = W; featherBuf.height = H;
  const fgCtx = featherBuf.getContext('2d');

  // Stamp Paul Julian's gelatin-roller paint texture across a horizontal band with a
  // soft feathered bottom edge (no hard horizontal cutoff line!).
  function stampRollerZone(g, x, y, w, h, color, alpha = 0.34, cam = 0, variant = 0, feather = 78) {
    const tex = getTintedRoller(color, variant);
    fgCtx.clearRect(0, 0, W, H);
    fgCtx.globalCompositeOperation = 'source-over';
    fgCtx.globalAlpha = 1;
    const ox = ((cam % W) + W) % W;
    fgCtx.drawImage(tex, -ox, 0);
    fgCtx.drawImage(tex, W - ox, 0);

    // Mask to [x, y, w, h] with a smooth vertical fade at the bottom (and top if y > 0)
    fgCtx.globalCompositeOperation = 'destination-in';
    const grad = fgCtx.createLinearGradient(0, y, 0, y + h);
    if (y > 2) {
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(Math.min(0.25, feather / Math.max(1, h)), 'rgba(0,0,0,1)');
    } else {
      grad.addColorStop(0, 'rgba(0,0,0,1)');
    }
    grad.addColorStop(Math.max(0.45, 1 - feather / Math.max(1, h)), 'rgba(0,0,0,1)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    fgCtx.fillStyle = grad;
    fgCtx.fillRect(x, y, w, h);

    g.save();
    g.globalAlpha = alpha;
    g.drawImage(featherBuf, 0, 0);
    g.restore();
  }

  // Soft radial-feathered blotch of gelatin-roller texture (zero hard oval cutoff!)
  function stampRollerPatch(g, cx, cy, rx, ry, color, alpha = 0.36, variant = 0, ox = 0, oy = 0) {
    const tex = getTintedRoller(color, variant);
    fgCtx.clearRect(0, 0, W, H);
    fgCtx.globalCompositeOperation = 'source-over';
    fgCtx.globalAlpha = 1;
    const tx = ((ox % W) + W) % W;
    const ty = ((oy % H) + H) % H;
    fgCtx.drawImage(tex, -tx, -ty);
    fgCtx.drawImage(tex, W - tx, -ty);
    fgCtx.drawImage(tex, -tx, H - ty);
    fgCtx.drawImage(tex, W - tx, H - ty);

    // Feathered elliptical alpha mask via scaled radial gradient
    fgCtx.save();
    fgCtx.globalCompositeOperation = 'destination-in';
    fgCtx.translate(cx, cy);
    fgCtx.scale(rx, ry);
    const rg = fgCtx.createRadialGradient(0, 0, 0.15, 0, 0, 1);
    rg.addColorStop(0, 'rgba(0,0,0,1)');
    rg.addColorStop(0.58, 'rgba(0,0,0,0.72)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    fgCtx.fillStyle = rg;
    fgCtx.fillRect(-1.2, -1.2, 2.4, 2.4);
    fgCtx.restore();

    g.save();
    g.globalAlpha = alpha;
    g.drawImage(featherBuf, 0, 0);
    g.restore();
  }

  // Ultra-subtle 35mm Technicolor film grain & soft illustration-board tooth
  // (Applied very gently so pure cel blue & vermilion stay electric and clean!)
  const filmGrain = (() => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const p = c.getContext('2d');
    const r = mulberry(51);
    for (let i = 0; i < 4200; i++) {
      const v = r() > 0.5 ? 255 : 40;
      p.fillStyle = `rgba(${v},${v * 0.85 | 0},${v * 0.78 | 0},${0.025 + r() * 0.045})`;
      p.fillRect(r() * 256, r() * 256, 1.3, 1.3);
    }
    return c;
  })();

  function filmPass(g, time) {
    g.save();
    // Gentle warm Technicolor print micro-grain (changes subtly at 12fps)
    const f = Math.floor(time * 12);
    const ox = -((f * 73) % 128);
    const oy = -((f * 41) % 128);
    g.globalAlpha = 0.55;
    for (let x = ox; x < W; x += 256) {
      for (let y = oy; y < H; y += 256) {
        g.drawImage(filmGrain, x, y);
      }
    }
    // Very faint warm edge falloff (keeps center luminous, never muddy!)
    const vig = g.createRadialGradient(W * 0.5, H * 0.48, H * 0.44, W * 0.5, H * 0.5, W * 0.72);
    vig.addColorStop(0, 'rgba(255,245,235,0)');
    vig.addColorStop(1, 'rgba(65,25,35,0.14)');
    g.globalAlpha = 1;
    g.fillStyle = vig;
    g.fillRect(0, 0, W, H);
    g.restore();
  }

  // ---------- Steady Hand-Inked Pen & Gouache Primitives ----------
  function tracePath(g, pts, closed = true, smooth = false, amp = 0.7, seed = 0) {
    g.beginPath();
    const n = pts.length;
    if (!n) return;
    if (smooth) {
      const p = pts.map((q, i) => jitterPt(q[0], q[1], amp, seed + i * 0.37));
      if (closed) {
        g.moveTo((p[n - 1][0] + p[0][0]) / 2, (p[n - 1][1] + p[0][1]) / 2);
        for (let i = 0; i < n; i++) {
          const a = p[i], b = p[(i + 1) % n];
          g.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        }
        g.closePath();
      } else {
        g.moveTo(p[0][0], p[0][1]);
        for (let i = 1; i < n - 1; i++) {
          const a = p[i], b = p[i + 1];
          g.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        }
        g.lineTo(p[n - 1][0], p[n - 1][1]);
      }
      return;
    }
    const segs = closed ? n : n - 1;
    const s = jitterPt(pts[0][0], pts[0][1], amp, seed);
    g.moveTo(s[0], s[1]);
    for (let i = 0; i < segs; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const k = Math.max(1, Math.round(dist / 36));
      for (let j = 1; j <= k; j++) {
        const t = j / k;
        const q = jitterPt(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, amp, seed + i * 3 + j);
        g.lineTo(q[0], q[1]);
      }
    }
    if (closed) g.closePath();
  }

  // Crisp UPA gouache fill + optional color-keyed ink outline (zero sloppy offset!)
  function shape(g, pts, fill, o = {}) {
    const amp = o.amp ?? 0.65;
    const smooth = !!o.smooth;
    const seed = o.seed ?? 0;
    tracePath(g, pts, true, smooth, amp, seed);
    if (fill) {
      g.save();
      g.globalAlpha = o.alpha ?? 1;
      g.fillStyle = fill;
      g.fill();
      g.restore();
    }
    if (o.stroke) {
      g.save();
      g.globalAlpha = o.strokeAlpha ?? 1;
      g.strokeStyle = o.stroke;
      g.lineWidth = o.lw ?? 1.5;
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.stroke();
      g.restore();
    }
  }

  function ellPts(cx, cy, rx, ry, n = 14) {
    const p = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      p.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
    }
    return p;
  }

  function rectPts(x, y, w, h) {
    return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  }

  // Architectural fine pen line (steady, subtle hand-drawn feel)
  function inkLine(g, x1, y1, x2, y2, lw = 1.4, col = PAL.inkArch, amp = 0.55) {
    tracePath(g, [[x1, y1], [x2, y2]], false, false, amp, (x1 + y1) * 0.01);
    g.strokeStyle = col;
    g.lineWidth = lw;
    g.lineCap = 'round';
    g.stroke();
  }

  function inkCurve(g, pts, lw = 1.4, col = PAL.inkArch, amp = 0.45) {
    tracePath(g, pts, false, true, amp, (pts[0][0] + pts[0][1]) * 0.01);
    g.strokeStyle = col;
    g.lineWidth = lw;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.stroke();
  }

  // Dry-brush gouache polygon (painterly opaque gouache with organic mottled brushwork!)
  function dryBrushPoly(g, pts, baseCol, hiCol, darkCol, seed = 1, vertical = false) {
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (const [x, y] of pts) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    g.save();
    tracePath(g, pts, true, false, 0.7, seed);
    g.fillStyle = baseCol;
    g.fill();
    g.clip();

    // Soft painterly gouache clouds & mottled brush washes (matches the reference podium!)
    const r = mulberry((seed * 997) | 0);
    const w = Math.max(10, maxX - minX), h = Math.max(10, maxY - minY);
    for (let i = 0; i < 14; i++) {
      const cx = minX + r() * w, cy = minY + r() * h;
      const rad = Math.max(14, Math.min(w, h) * (0.28 + r() * 0.45));
      const gr = g.createRadialGradient(cx, cy, 2, cx, cy, rad);
      gr.addColorStop(0, r() > 0.45 ? hiCol : darkCol);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = 0.24 + r() * 0.22;
      g.fillStyle = gr;
      g.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    }

    // Subtle organic bristle strokes (soft, never harsh vertical bars)
    const span = vertical ? w : h;
    const count = Math.max(6, Math.min(26, Math.round(span / 8)));
    for (let i = 0; i < count; i++) {
      const t = i / count;
      g.strokeStyle = r() > 0.45 ? hiCol : darkCol;
      g.globalAlpha = 0.08 + r() * 0.14;
      g.lineWidth = 2.0 + r() * 5.0;
      g.beginPath();
      if (vertical) {
        const x = minX + t * w + (r() - 0.5) * 6;
        const y0 = minY + r() * h * 0.35;
        const y1 = maxY - r() * h * 0.25;
        g.moveTo(x, y0);
        g.lineTo(x + (r() - 0.5) * 9, y1);
      } else {
        const y = minY + t * h + (r() - 0.5) * 4;
        const x0 = minX + r() * w * 0.25;
        const x1 = maxX - r() * w * 0.2;
        g.moveTo(x0, y);
        g.lineTo(x1, y + (r() - 0.5) * 6);
      }
      g.stroke();
    }

    // Subtle gelatin-roller mottling inside the wood/gouache surface
    const tex = getTintedRoller(hiCol, seed & 1);
    g.globalAlpha = 0.28;
    g.drawImage(tex, 0, 0);
    g.restore();
  }

  // Dry-brush feathery post (like the courtroom railing posts that fade at their base!)
  function dryBrushPost(g, x, yTop, h, w, col = PAL.railingWine, seed = 1) {
    const r = mulberry((seed * 733) | 0);
    g.save();
    const grad = g.createLinearGradient(x, yTop, x, yTop + h);
    grad.addColorStop(0, col);
    grad.addColorStop(0.75, col);
    grad.addColorStop(1, 'rgba(107,42,43,0.18)');
    g.fillStyle = grad;
    tracePath(g, [
      [x - w * 0.5, yTop],
      [x + w * 0.5, yTop],
      [x + w * 0.42 + (r() - 0.5) * 2, yTop + h],
      [x - w * 0.45 + (r() - 0.5) * 2, yTop + h - 3],
    ], true, false, 0.5, seed);
    g.fill();
    // Bristle streaks down the post
    g.strokeStyle = PAL.railingDark;
    g.globalAlpha = 0.35;
    for (let i = 0; i < 3; i++) {
      g.lineWidth = 1.2 + r() * 1.4;
      const sx = x - w * 0.35 + i * w * 0.35;
      g.beginPath();
      g.moveTo(sx, yTop + r() * 8);
      g.lineTo(sx + (r() - 0.5) * 2, yTop + h * (0.7 + r() * 0.3));
      g.stroke();
    }
    g.restore();
  }

  // ---------- UPA Mid-Century Furniture & Architectural Props ----------
  // Arched dark charcoal-plum silhouette chair (left side of reference frame — pure lineless gouache!)
  function upaChairLeft(g, x, y, sc = 1, col = PAL.fgPlumDark, shadow = true) {
    g.save();
    g.translate(x, y);
    g.scale(sc, sc);
    if (shadow) {
      g.fillStyle = PAL.fgShadow;
      tracePath(g, [[-34, 3], [22, 3], [36, -6], [-18, -6]], true, false, 0.4, x);
      g.fill();
    }
    g.fillStyle = col;
    // Arched rounded solid back
    tracePath(g, [
      [-26, -42], [-28, -94], [-22, -114], [-6, -120],
      [8, -112], [12, -92], [12, -46],
    ], true, true, 0.4, x);
    g.fill();
    // Slanted seat slab
    tracePath(g, [[-26, -48], [28, -44], [30, -35], [-26, -38]], true, false, 0.4, x + 1);
    g.fill();
    // Four tapered legs (slight UPA perspective)
    for (const [lx, topW, botX, len] of [
      [-22, 6, -24, 38],
      [-8, 5, -10, 34],
      [8, 5, 9, 34],
      [23, 6, 25, 39],
    ]) {
      tracePath(g, [[lx - topW / 2, -40], [lx + topW / 2, -40], [botX + 2, len - 40], [botX - 2, len - 40]], true, false, 0.3, lx);
      g.fill();
    }
    g.restore();
  }

  // Foreground Prussian-blue chair back silhouette + long angled cast shadow (bottom-center of reference!)
  function upaFgChair(g, x, y, sc = 1, col = PAL.fgIndigo) {
    g.save();
    g.translate(x, y);
    g.scale(sc, sc);
    // Long dramatic angled slate-indigo cast shadow stretching far left (exact reference!)
    g.fillStyle = 'rgba(32, 36, 68, 0.36)';
    tracePath(g, [[-175, 2], [95, -6], [110, 26], [-210, 32]], true, false, 0.5, x);
    g.fill();
    // Sharp angular tilted chair back silhouette in Prussian indigo
    g.fillStyle = col;
    tracePath(g, [
      [-82, 48], [-94, -26], [-84, -29], [-62, -22],
      [82, -36], [92, -32], [78, 48],
    ], true, false, 0.4, x + 2);
    g.fill();
    // Negative-space slat cutouts showing the warm floor
    g.fillStyle = '#f2b89d';
    g.globalAlpha = 0.88;
    tracePath(g, [[-58, 2], [-54, 38], [-32, 38], [-36, 0]], true, false, 0.25, 1);
    g.fill();
    tracePath(g, [[-12, -2], [-10, 38], [14, 38], [12, -4]], true, false, 0.25, 2);
    g.fill();
    tracePath(g, [[34, -6], [32, 38], [56, 38], [58, -8]], true, false, 0.25, 3);
    g.fill();
    g.restore();
  }

  // Foreground carved plum-burgundy wooden podium / jury box (bottom-right of reference!)
  function upaFgPodium(g, x, y, w = 135, h = 230, lean = -0.09) {
    g.save();
    g.translate(x, y);
    const dx = Math.sin(lean) * h;
    const pts = [
      [0, -h],
      [w, -h + 18],
      [w - dx * 0.4, 20],
      [-dx, 20],
    ];
    dryBrushPoly(g, pts, PAL.fgPlum, PAL.fgPlumLight, PAL.fgPlumDark, 42, true);

    // Top cornice & scalloped/dentil carved molding (just like the reference!)
    inkLine(g, -4, -h + 2, w + 4, -h + 20, 2.2, PAL.fgPlumDark, 0.5);
    inkLine(g, -2, -h + 14, w + 2, -h + 32, 1.6, PAL.fgPlumDark, 0.4);
    // Dentil / U-scallop carvings under cornice
    g.strokeStyle = PAL.fgPlumDark;
    g.lineWidth = 1.6;
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const t = (i + 0.3) / 6;
      const sx = t * (w - 10);
      const sy = -h + 16 + t * 18;
      g.moveTo(sx, sy);
      g.lineTo(sx, sy + 12);
      g.quadraticCurveTo(sx + 6, sy + 18, sx + 12, sy + 12);
      g.lineTo(sx + 12, sy + 2);
    }
    g.stroke();

    // Recessed vertical panel lines
    inkLine(g, 18, -h + 44, 18 - dx * 0.75, -14, 1.5, PAL.fgPlumDark, 0.5);
    inkLine(g, 18, -h + 44, w - 18, -h + 58, 1.5, PAL.fgPlumDark, 0.5);
    inkLine(g, w - 18, -h + 58, w - 18 - dx * 0.55, -6, 1.5, PAL.fgPlumDark, 0.5);
    g.restore();
  }

  // ---------- Picasso / Klee / Steinberg Modernist Crowd (Back Balcony Spectators) ----------
  // Each spectator has a unique geometric head shape, expressive quirky features,
  // and loose sketchy calligraphic pen-line shoulders/torso (no solid body fill!).
  const CROWD_HEADS = ['square', 'circle', 'pear', 'oval', 'cup', 'wedge', 'tall'];
  const CROWD_COLS = [
    '#f2d8c5', // warm cream
    '#5e3038', // deep wine-plum
    '#824a46', // dusty terracotta
    '#44242a', // dark umber-plum
    '#e8bfa6', // soft peach
    '#6d3d4a', // muted plum
    '#d9a188', // warm blush
  ];

  function buildCrowd(count = 26, xStart = 28, xSpan = 860, seed = 1951) {
    const r = mulberry(seed);
    const out = [];
    for (let i = 0; i < count; i++) {
      const row = i % 3;
      const baseX = xStart + (i / count) * xSpan + (r() - 0.5) * 20;
      const baseY = 124 + row * 22 + (r() - 0.5) * 10;
      out.push({
        x: baseX,
        y: baseY,
        row,
        shape: CROWD_HEADS[Math.floor(r() * CROWD_HEADS.length)],
        col: CROWD_COLS[Math.floor(r() * CROWD_COLS.length)],
        rx: 12 + r() * 6,
        ry: 12 + r() * 6,
        lean: (r() - 0.5) * 0.14,
        hair: Math.floor(r() * 4),
        glasses: r() < 0.14,
        noseType: Math.floor(r() * 3),
        smile: r() < 0.72,
        seed: i * 17 + 3,
      });
    }
    out.sort((a, b) => a.row - b.row);
    return out;
  }

  function drawSpectator(g, s, railY, beat = 0, cheer = false) {
    const bob = Math.sin(beat + s.seed * 0.37) * (cheer ? 5.5 : 1.2);
    const x = s.x;
    const y = s.y + bob;
    const darkFace = s.col === '#5e3038' || s.col === '#44242a' || s.col === '#6d3d4a' || s.col === '#824a46';
    const featCol = darkFace ? '#f5dcc7' : PAL.inkArch;

    // 1) Sketchy calligraphic pen-line body (NO solid fill, pure Steinberg/Picasso line!)
    const sw = 13 + (s.seed % 9);
    const neckY = y + s.ry * 0.85;
    inkLine(g, x - 3, neckY, x - sw, railY + 2, 1.3, PAL.inkArch, 0.55);
    inkLine(g, x + 3, neckY, x + sw * 0.95, railY + 2, 1.3, PAL.inkArch, 0.55);
    if (s.seed % 2 === 0) {
      inkLine(g, x, neckY + 4, x + (s.lean * 20), railY - 4, 1.0, PAL.inkArch, 0.4);
    } else {
      inkCurve(g, [[x - 8, neckY + 8], [x, neckY + 18], [x + 8, neckY + 8]], 1.05, PAL.inkArch, 0.3);
    }
    if (cheer && s.seed % 3 === 0) {
      const raise = Math.abs(Math.sin(beat * 1.5 + s.seed)) * 12;
      inkLine(g, x - sw * 0.6, neckY + 20, x - sw - 8, y - 10 - raise, 1.4, PAL.inkArch, 0.5);
    }

    // 2) Geometric modernist head with flat gouache fill + fine architectural ink contour
    g.save();
    g.translate(x, y);
    g.rotate(s.lean);
    let pts;
    const rx = s.rx, ry = s.ry;
    switch (s.shape) {
      case 'square':
        pts = [[-rx * 0.92, -ry * 0.85], [rx * 0.92, -ry * 0.9], [rx * 0.88, ry * 0.92], [-rx * 0.9, ry * 0.88]];
        shape(g, pts, s.col, { stroke: PAL.inkArch, lw: 1.35, amp: 0.45, seed: s.seed });
        break;
      case 'pear':
        pts = [[-rx * 0.65, -ry], [rx * 0.65, -ry], [rx * 1.08, ry * 0.3], [rx * 0.7, ry], [-rx * 0.7, ry], [-rx * 1.05, ry * 0.3]];
        shape(g, pts, s.col, { smooth: true, stroke: PAL.inkArch, lw: 1.35, amp: 0.4, seed: s.seed });
        break;
      case 'cup':
        pts = [[-rx * 1.02, -ry * 0.78], [rx * 1.02, -ry * 0.78], [rx * 0.72, ry], [-rx * 0.72, ry]];
        shape(g, pts, s.col, { stroke: PAL.inkArch, lw: 1.35, amp: 0.45, seed: s.seed });
        break;
      case 'wedge':
        pts = [[-rx * 0.55, -ry * 1.05], [rx * 0.82, -ry * 0.88], [rx * 1.0, ry * 0.88], [-rx * 0.88, ry * 0.84]];
        shape(g, pts, s.col, { stroke: PAL.inkArch, lw: 1.35, amp: 0.45, seed: s.seed });
        break;
      case 'tall':
        pts = ellPts(0, 0, rx * 0.8, ry * 1.12, 10);
        shape(g, pts, s.col, { smooth: true, stroke: PAL.inkArch, lw: 1.35, amp: 0.4, seed: s.seed });
        break;
      default:
        pts = ellPts(0, 0, rx, ry, 10);
        shape(g, pts, s.col, { smooth: true, stroke: PAL.inkArch, lw: 1.35, amp: 0.4, seed: s.seed });
        break;
    }

    // Authentic Picasso/Steinberg modernist hair (wavy swoops, bobs, caps — zero antennae!)
    if (s.hair === 1) {
      inkCurve(g, [[-rx * 0.92, -ry * 0.5], [0, -ry * 1.18], [rx * 0.92, -ry * 0.45]], 2.1, PAL.inkArch, 0.25);
    } else if (s.hair === 2) {
      shape(g, [[-rx, -ry * 0.65], [0, -ry * 1.12], [rx, -ry * 0.55], [rx * 0.68, -ry * 0.24], [-rx * 0.75, -ry * 0.28]], PAL.inkArch, { amp: 0.25 });
    } else if (s.hair === 3) {
      // Swept side bob curl
      shape(g, [[-rx * 0.95, -ry * 0.4], [-rx * 1.15, ry * 0.3], [-rx * 0.75, ry * 0.4], [-rx * 0.7, -ry * 0.65], [rx * 0.85, -ry * 0.7], [rx * 1.1, ry * 0.2], [rx * 0.82, ry * 0.3], [rx * 0.75, -ry * 0.35]], PAL.inkArch, { smooth: true, amp: 0.2 });
    }

    // Modernist T-nose / Picasso eyes & mouth
    g.strokeStyle = featCol;
    g.fillStyle = featCol;
    g.lineWidth = 1.2;
    g.lineCap = 'round';
    if (s.glasses) {
      g.beginPath();
      g.arc(-rx * 0.32, -2, 3.2, 0, Math.PI * 2);
      g.arc(rx * 0.32, -2, 3.2, 0, Math.PI * 2);
      g.stroke();
      g.beginPath(); g.moveTo(-1, -2); g.lineTo(1, -2); g.stroke();
    } else {
      g.beginPath();
      g.arc(-rx * 0.32, -2.5, 1.5, 0, Math.PI * 2);
      g.arc(rx * 0.32, -2.5, 1.5, 0, Math.PI * 2);
      g.fill();
    }
    g.beginPath();
    if (s.noseType === 0) {
      g.moveTo(0, -ry * 0.42); g.lineTo(0, ry * 0.22); g.lineTo(3.2, ry * 0.18);
    } else if (s.noseType === 1) {
      g.moveTo(-rx * 0.42, -ry * 0.4); g.lineTo(rx * 0.42, -ry * 0.4);
      g.moveTo(0, -ry * 0.4); g.lineTo(0, ry * 0.24);
    } else {
      g.moveTo(1, -3); g.lineTo(3, 2.2); g.lineTo(-1, 2.8);
    }
    g.stroke();
    g.beginPath();
    if (s.smile) {
      g.arc(0, ry * 0.35, 3.6, 0.15, Math.PI - 0.15);
    } else {
      g.moveTo(-3.5, ry * 0.45); g.lineTo(3.5, ry * 0.42);
    }
    g.stroke();
    g.restore();
  }

  // ---------- Expressive UPA Character Renderer ----------
  // Designed directly from the 1951 "Rooty Toot Toot" cels:
  // - Continuous swooping body-into-legs (Honest John) with cobalt/color-keyed ink!
  // - Pure lineless blazing gouache dress & wide hat (Nelly Bly) with sleek dark-inked limbs!
  // - Splayed 5-finger expressive hands!
  // - Animated crisply on twos (12fps) with real weight, lean, and jazz bounce!

  function drawSplayedHand(g, x, y, ang, col, strokeCol, fingers = 5, sc = 1) {
    g.save();
    g.translate(x, y);
    g.rotate(ang);
    g.scale(sc, sc);
    // Palm oval
    g.fillStyle = col;
    g.beginPath();
    g.ellipse(0, 0, 6, 5.2, 0, 0, Math.PI * 2);
    g.fill();
    // Splayed expressive fingers (iconic Honest John hand across his belly!)
    g.strokeStyle = col;
    g.lineCap = 'round';
    const spread = fingers === 5 ? [-0.95, -0.45, -0.02, 0.38, 0.82] : [-0.5, 0, 0.45];
    const lens = fingers === 5 ? [11, 15, 16, 14, 10] : [11, 13, 11];
    spread.forEach((a, i) => {
      g.lineWidth = 2.6;
      g.beginPath();
      g.moveTo(Math.cos(a) * 3, Math.sin(a) * 3);
      g.lineTo(Math.cos(a) * lens[i], Math.sin(a) * lens[i]);
      g.stroke();
      if (strokeCol) {
        g.strokeStyle = strokeCol;
        g.lineWidth = 0.8;
        g.beginPath();
        g.moveTo(Math.cos(a) * 5, Math.sin(a) * 5);
        g.lineTo(Math.cos(a) * lens[i], Math.sin(a) * lens[i]);
        g.stroke();
        g.strokeStyle = col;
      }
    });
    g.restore();
  }

  function drawTrumpet(g, x, y, ang, sc = 1) {
    g.save();
    g.translate(x, y);
    g.rotate(ang);
    g.scale(sc, sc);
    // Main tubing in crisp gleaming gold gouache + burnt-ochre color-keyed ink
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = PAL.inkGold;
    g.lineWidth = 5.4;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(48, 0); g.stroke();
    g.strokeStyle = PAL.celGold;
    g.lineWidth = 3.2;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(48, 0); g.stroke();
    // Slide loop
    shape(g, [[14, 1], [35, 1], [35, 7], [14, 7]], PAL.celGold, { stroke: PAL.inkGold, lw: 1.2, amp: 0.2 });
    // Valves
    for (const vx of [18, 24, 30]) {
      inkLine(g, vx, -1, vx, -9, 2.0, PAL.inkGold, 0.15);
      g.fillStyle = PAL.celCream;
      g.beginPath(); g.arc(vx, -10, 1.8, 0, Math.PI * 2); g.fill();
    }
    // Crisp flared mid-century trumpet bell
    shape(g, [[44, -2.5], [63, -13], [65, 13], [44, 2.5]], PAL.celGold, { stroke: PAL.inkGold, lw: 1.4, amp: 0.25 });
    // Bright highlight glint on bell
    inkLine(g, 48, -3, 60, -9, 1.3, PAL.celCream, 0.1);
    g.restore();
  }

  function drawHat(g, s, hx, hy) {
    switch (s.hat) {
      case 'wide': {
        // Nelly Bly's iconic sweeping lineless vermilion picture hat!
        g.save();
        g.translate(hx + 2, hy - 13);
        g.rotate(-0.14);
        // Sweeping asymmetric brim (ZERO black outline!)
        shape(g, [
          [-38, 12], [-24, -2], [0, -7], [28, -5], [44, -10],
          [46, -2], [32, 5], [6, 3], [-18, 9], [-36, 17],
        ], s.hatC || PAL.celRed, { smooth: true, amp: 0.25 });
        // Crown dome (lineless!)
        shape(g, ellPts(2, -7, 13, 9, 12), s.hatC || PAL.celRed, { smooth: true, amp: 0.2 });
        // Crisp dark hatband accent
        inkCurve(g, [[-11, -3], [2, -5], [14, -2]], 2.0, PAL.celHair, 0.2);
        g.restore();
        break;
      }
      case 'porkpie': {
        // Sleek small mid-century porkpie perched jauntily on Mo's crown
        g.save();
        g.translate(hx - 2, hy - 14);
        g.rotate(-0.16);
        shape(g, [[-13, 2], [-10, -10], [11, -10], [14, 2]], s.hatC, { stroke: s.hatInk || PAL.inkArch, lw: 1.2, amp: 0.25 });
        shape(g, ellPts(1, 2, 20, 3.4, 12), s.hatC, { smooth: true, stroke: s.hatInk || PAL.inkArch, lw: 1.2, amp: 0.2 });
        inkLine(g, -11, -2, 12, -2, 2.2, s.hatBand || PAL.celRed, 0.15);
        g.restore();
        break;
      }
      case 'fedora': {
        g.save();
        g.translate(hx, hy - 14);
        g.rotate(-0.08);
        shape(g, [[-13, 2], [-11, -15], [1, -11], [12, -16], [14, 2]], s.hatC, { stroke: s.hatInk || PAL.inkFine, lw: 1.3, amp: 0.3 });
        shape(g, [[-24, 3], [0, -1], [25, 2], [18, 6], [-20, 6]], s.hatC, { smooth: true, stroke: s.hatInk || PAL.inkFine, lw: 1.2, amp: 0.2 });
        inkLine(g, -12, -2, 13, -2, 2.4, s.hatBand || PAL.celRed, 0.15);
        g.restore();
        break;
      }
      case 'cap': {
        g.save();
        g.translate(hx - 1, hy - 12);
        shape(g, [[-16, 4], [-14, -9], [4, -12], [18, -5], [14, 4]], s.hatC, { smooth: true, stroke: s.hatInk || PAL.inkArch, lw: 1.2, amp: 0.25 });
        shape(g, [[8, -1], [26, 2], [10, 6]], s.hatC, { stroke: s.hatInk || PAL.inkArch, lw: 1.1, amp: 0.2 });
        g.restore();
        break;
      }
      case 'chef': {
        shape(g, [
          [hx - 14, hy - 12], [hx - 18, hy - 28], [hx - 8, hy - 42],
          [hx + 8, hy - 42], [hx + 18, hy - 28], [hx + 14, hy - 12],
        ], PAL.celWhite, { smooth: true, stroke: PAL.inkArch, lw: 1.3, amp: 0.3 });
        inkLine(g, hx - 12, hy - 14, hx + 12, hy - 14, 1.5, PAL.inkArch, 0.2);
        break;
      }
      case 'scarf': {
        shape(g, [
          [hx - 18, hy + 12], [hx - 17, hy - 10], [hx - 2, hy - 20],
          [hx + 13, hy - 12], [hx + 10, hy - 5], [hx - 4, hy - 6], [hx - 8, hy + 16],
        ], s.hatC, { smooth: true, stroke: PAL.inkGold, lw: 1.2, amp: 0.25 });
        break;
      }
      case 'visor': {
        shape(g, ellPts(hx - 1, hy - 13, 12, 4, 10), PAL.celHair, { smooth: true });
        shape(g, [[hx - 6, hy - 14], [hx + 27, hy - 10], [hx + 13, hy - 4], [hx - 8, hy - 8]], s.hatC, { alpha: 0.85, stroke: PAL.inkGreen, lw: 1.1, amp: 0.2 });
        break;
      }
      case 'bald': {
        if (s.hair) {
          shape(g, ellPts(hx - 12, hy - 2, 5, 8, 8), s.hair, { smooth: true, stroke: PAL.inkArch, lw: 1.1, amp: 0.2 });
        }
        break;
      }
    }
  }

  // ---- Archetype 1: HONEST JOHN Swooping Suit (Mo, Rudy, Feld, Pair2A) ----
  // ONE SINGLE CONTINUOUS UNBROKEN SCULPTED SUIT SILHOUETTE from collar -> sweeping belly ->
  // bent jaunty trouser knees -> tiny sharp pointed indigo shoes (EXACT Rooty Toot Toot match!).
  function drawHonest(g, s, T, pose, moving, tempo) {
    const ph = T * Math.PI * 2 * 1.85;
    const dph = T * Math.PI * 2 * (tempo / 60) * 0.5;
    const dance = pose === 'dance';
    const play = pose === 'play';
    const talk = pose === 'talk';
    const bob = moving ? -Math.abs(Math.sin(ph)) * 5 : dance ? -Math.abs(Math.sin(dph)) * 8 : play ? Math.sin(T * 5.5) * 2.5 : Math.sin(T * 2.8) * 1.1;
    const lean = moving ? 0.04 : dance ? 0.07 + Math.sin(dph) * 0.04 : play ? -0.05 : 0.02;

    const suitC = s.coat;
    const inkC = s.coatInk || PAL.inkBlue;

    // Expressive bent-knee jaunty stance (EXACT Honest John dance/walk legs!)
    const sw = moving ? Math.sin(ph) * 18 : dance ? Math.sin(dph) * 9 : 0;
    const lLift = moving ? Math.max(0, Math.cos(ph)) * 10 : dance ? Math.max(0, Math.sin(dph)) * 12 + 5 : 0;
    const rLift = moving ? Math.max(0, Math.cos(ph + Math.PI)) * 10 : dance ? Math.max(0, -Math.sin(dph)) * 8 : 0;

    // Back leg (left/trailing bent knee!) & Front leg (right/leading bent knee!)
    const lKneeX = -16 + sw * 0.4, lKneeY = -30 - lLift * 0.45;
    const lFootX = -10 + sw * 0.85, lFootY = -5 - lLift;
    const rKneeX = 24 - sw * 0.4, rKneeY = -32 - rLift * 0.45;
    const rFootX = 16 - sw * 0.85, rFootY = -3 - rLift;

    g.save();
    g.translate(0, bob);
    g.rotate(lean);

    // 1) Back arm reaching smoothly to partner when dancing (seamless suit color + cobalt ink!)
    if (dance) {
      const bx = 70, by = -105 + Math.sin(dph) * 4;
      g.save();
      g.beginPath();
      g.moveTo(8, -132);
      g.quadraticCurveTo(36, -120, bx, by - 4);
      g.lineTo(bx, by + 4);
      g.quadraticCurveTo(34, -108, 6, -114);
      g.closePath();
      g.fillStyle = suitC; g.fill();
      g.strokeStyle = inkC; g.lineWidth = 1.35; g.stroke();
      g.restore();
    }

    // 2) Tiny sharp dark-indigo pointed shoes (drawn just under the tapered cuffs!)
    for (const [fx, fy, ang] of [[lFootX, lFootY, 0.35], [rFootX, rFootY, 0.15]]) {
      g.save();
      g.translate(fx, fy);
      g.rotate(ang);
      shape(g, [[-3, -2], [6, -1], [10, 4], [1, 6], [-4, 2]], PAL.fgIndigo, { smooth: true, amp: 0.15 });
      g.restore();
    }

    // 3) ONE SINGLE CONTINUOUS SCULPTED SUIT SILHOUETTE (torso + sweeping belly + BOTH bent legs!)
    g.save();
    g.beginPath();
    // Start at back collar -> sweeping rounded back -> hip -> back bent knee -> back ankle
    g.moveTo(-13, -136);
    g.bezierCurveTo(-30, -120, -34, -82, -18, -56);
    g.quadraticCurveTo(-2, -46, lKneeX - 6, lKneeY - 4);
    g.quadraticCurveTo(lKneeX - 10, lKneeY + 4, lFootX - 2, lFootY);
    g.lineTo(lFootX + 4, lFootY - 1);
    g.quadraticCurveTo(lKneeX + 4, lKneeY + 4, lKneeX + 7, lKneeY - 4);
    // Smooth inner crotch arch -> front bent knee -> front ankle
    g.quadraticCurveTo(4, -44, rKneeX - 5, rKneeY + 4);
    g.quadraticCurveTo(rKneeX - 2, rKneeY + 6, rFootX - 3, rFootY);
    g.lineTo(rFootX + 3, rFootY - 1);
    g.quadraticCurveTo(rKneeX + 8, rKneeY + 2, rKneeX + 6, rKneeY - 8);
    // Sweeping front hip -> big iconic Honest John curved belly -> chest -> front collar
    g.bezierCurveTo(28, -56, 40, -76, 36, -102);
    g.bezierCurveTo(32, -122, 18, -136, 7, -138);
    g.closePath();

    g.fillStyle = suitC;
    g.fill();
    g.strokeStyle = inkC;
    g.lineWidth = 1.45;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.stroke();
    g.restore();

    // 4) Delicate color-keyed interior suit tailoring (lapels, tiny bow tie, curved coat hem!)
    inkCurve(g, [[-2, -135], [14, -116], [19, -92], [11, -66]], 1.35, inkC, 0.15);
    inkCurve(g, [[8, -135], [16, -118], [10, -106]], 1.25, inkC, 0.15);
    // Sweeping coat hem curve across hip
    inkCurve(g, [[-18, -80], [0, -64], [19, -68], [32, -82]], 1.25, inkC, 0.15);
    // Tiny double-loop bow tie at collar in cobalt/color-keyed ink!
    inkCurve(g, [[1, -137], [-6, -133], [-4, -128], [2, -135], [9, -131], [7, -136], [1, -137]], 1.25, inkC, 0.1);

    // 5) Iconic tapered conical vermilion-red head & neck (EXACT Honest John profile!)
    const hx = 3, hy = -156;
    g.save();
    g.beginPath();
    g.moveTo(hx - 15, hy + 20);
    g.quadraticCurveTo(hx - 13, hy - 4, hx - 7, hy - 18);
    g.quadraticCurveTo(hx + 2, hy - 22, hx + 10, hy - 14);
    g.quadraticCurveTo(hx + 13, hy + 2, hx + 14, hy + 18);
    g.quadraticCurveTo(hx, hy + 23, hx - 15, hy + 20);
    g.closePath();
    g.fillStyle = s.skin;
    g.fill();
    if (s.skinInk) { g.strokeStyle = s.skinInk; g.lineWidth = 1.1; g.stroke(); }
    g.restore();

    // Sharp needle nose jutting right (lineless vermilion!)
    if (s.nose === 'long') {
      shape(g, [[hx + 7, hy - 13], [hx + 32, hy - 6], [hx + 10, hy - 3]], s.skin, { amp: 0.15 });
    } else if (s.nose === 'hook') {
      shape(g, [[hx + 7, hy - 12], [hx + 23, hy - 5], [hx + 17, hy + 2], [hx + 9, hy]], s.skin, { amp: 0.15 });
    } else {
      shape(g, ellPts(hx + 13, hy - 5, 6.2, 4.8, 10), s.skin, { smooth: true, amp: 0.15 });
    }

    // Tight little black hair curls hugging the back of the head (not floating!)
    if (s.hair !== false) {
      const hcol = s.hair || PAL.celHair;
      inkCurve(g, [[hx - 9, hy - 13], [hx - 15, hy - 8], [hx - 11, hy - 2], [hx - 16, hy + 3]], 1.8, hcol, 0.15);
      inkCurve(g, [[hx - 5, hy - 17], [hx - 11, hy - 16]], 1.5, hcol, 0.15);
    }

    // Expressive dark eye, brow & wry curved grin
    const featCol = PAL.inkFine;
    g.strokeStyle = featCol; g.fillStyle = featCol; g.lineWidth = 1.4; g.lineCap = 'round';
    inkCurve(g, [[hx + 1, hy - 14], [hx + 6, hy - 16], [hx + 10, hy - 13]], 1.3, featCol, 0.08);
    if (s.eyes === 'dot') {
      g.beginPath(); g.arc(hx + 6, hy - 9, 1.8, 0, Math.PI * 2); g.fill();
    } else {
      g.beginPath(); g.arc(hx + 6, hy - 9, 2.8, 0.15, Math.PI * 0.9); g.stroke();
    }
    if (s.glasses) {
      g.beginPath(); g.arc(hx + 6, hy - 9, 5.4, 0, Math.PI * 2); g.stroke();
      inkLine(g, hx, hy - 9, hx - 10, hy - 11, 1.2, featCol, 0.08);
    }
    inkCurve(g, [[hx + 3, hy + 2], [hx + 8, hy + 5], [hx + 13, hy + 1]], 1.4, featCol, 0.08);

    drawHat(g, s, hx, hy);

    // 6) Front sleeve curving organically across his chest/belly -> SPLAYED 5-FINGER RED HAND!
    const drawFrontArm = (ex, ey, cx, cy, splayed = true) => {
      g.save();
      g.beginPath();
      g.moveTo(-14, -124);
      g.quadraticCurveTo(ex - 8, ey + 6, cx - 2, cy + 5);
      g.lineTo(cx, cy - 4);
      g.quadraticCurveTo(ex + 2, ey - 4, -2, -118);
      g.fillStyle = suitC; g.fill();
      g.strokeStyle = inkC; g.lineWidth = 1.35; g.stroke();
      g.restore();
      drawSplayedHand(g, cx + 4, cy + 1, 0.18, s.hand || s.skin, s.handInk || null, splayed ? 5 : 3, splayed ? 1.02 : 0.74);
    };

    if (play) {
      drawFrontArm(14, -124, 30, -142, false);
      drawTrumpet(g, hx + 11, hy + 5, -0.14 + Math.sin(T * 5) * 0.05, 1.0);
    } else if (talk) {
      drawFrontArm(12, -104, 34, -110 + Math.sin(T * 6) * 10, true);
    } else if (moving) {
      drawFrontArm(-6 + sw * 0.35, -96, 12 + sw * 0.6, -84, true);
    } else {
      // Iconic splayed 5-finger vermilion hand pressed across his sweeping powder-blue belly!
      drawFrontArm(-12, -92, 16, -86, true);
    }

    g.restore();
  }

  // ---- Archetype 2: NELLY BLY Sleek Mod Dress (Dot, Pair2B) ----
  // Crisp flared lineless vermilion A-line dress + sweeping lineless wide hat + razor-sleek legs!
  function drawNelly(g, s, T, pose, moving, tempo) {
    const ph = T * Math.PI * 2 * 1.85;
    const dph = T * Math.PI * 2 * (tempo / 60) * 0.5;
    const dance = pose === 'dance';
    const bob = moving ? -Math.abs(Math.sin(ph)) * 4 : dance ? -Math.abs(Math.sin(dph)) * 7 : Math.sin(T * 2.8) * 1.1;
    const sway = dance ? Math.sin(dph) * 0.05 : 0;

    const skirtC = s.coat || PAL.celRed;
    const skinC = s.skin || PAL.celSkin;
    const hairC = s.hair || PAL.celHair;

    g.save();
    g.translate(0, bob);
    g.rotate(sway);

    // 1) Crisp, straight-tapered Grim Natwick legs (razor-thin dark ink) + elongated flat black slippers!
    const drawSleekLeg = (hx, hy, fx, fy, toeDir = 1, toeAng = 0) => {
      const dx = fx - hx, dy = fy - hy;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      g.save();
      g.beginPath();
      g.moveTo(hx + nx * 3.4, hy + ny * 3.4);
      g.lineTo(fx + nx * 1.9, fy + ny * 1.9);
      g.lineTo(fx - nx * 1.9, fy - ny * 1.9);
      g.lineTo(hx - nx * 3.4, hy - ny * 3.4);
      g.closePath();
      g.fillStyle = skinC; g.fill();
      g.strokeStyle = PAL.inkFine; g.lineWidth = 1.25; g.stroke();
      g.restore();

      // Elongated flat black UPA dance slipper
      g.save();
      g.translate(fx, fy - 1);
      g.rotate(toeAng);
      shape(g, [
        [-4 * toeDir, -2.8], [18 * toeDir, -1.2], [19 * toeDir, 2.5], [-5 * toeDir, 2.5],
      ], PAL.celHair, { amp: 0.12 });
      g.restore();
    };

    if (dance) {
      const kick = Math.sin(dph);
      // Standing leg angled gracefully to flat slipper pointing left
      drawSleekLeg(-6, -32, -10 + kick * 4, -2, -1, 0);
      // Crisp straight diagonal kicked-back leg on pointed toe (EXACT Nelly Bly silhouette!)
      drawSleekLeg(12, -34, 34 - kick * 4, -8, 1, 0.46);
    } else {
      drawSleekLeg(-6, -32, -8, -2, 1, 0);
      drawSleekLeg(7, -32, 9, -2, 1, 0);
    }

    // 2) Sweeping sleek black hair hanging gracefully behind neck
    shape(g, [
      [-11, -148], [7, -152], [11, -130], [18, -106],
      [7, -100], [-6, -116], [-15, -126],
    ], hairC, { smooth: true, amp: 0.2 });

    // 3) Snug bodice + CRISP RAZOR-SHARP LINELESS A-LINE SKIRT (ZERO BLACK OUTLINE!)
    shape(g, [[-9, -116], [8, -116], [10, -96], [-10, -96]], s.top || skirtC, { amp: 0.15 });

    const flare = dance ? Math.sin(dph) * 3 : 0;
    g.save();
    g.beginPath();
    g.moveTo(-10, -98);
    g.lineTo(10, -98);
    // Crisp smooth flared A-line sides meeting SHARP bottom corners (exact Nelly Bly dress!)
    g.quadraticCurveTo(22 + flare * 0.5, -66, 38 + flare, -31);
    g.quadraticCurveTo(2, -25, -36 + flare * 0.4, -33);
    g.quadraticCurveTo(-22, -66, -10, -98);
    g.closePath();
    g.fillStyle = skirtC;
    g.fill();
    g.restore();

    // Crisp dark waist sash
    shape(g, [[-11, -100], [11, -100], [12, -94], [-12, -94]], PAL.celHair, { amp: 0.1 });

    // 4) Delicate oval cream-peach head with razor-thin ink contour + closed smiling eyes
    const hx = 1, hy = -134;
    shape(g, [
      [hx - 11, hy - 10], [hx + 1, hy - 14], [hx + 12, hy - 8],
      [hx + 12, hy + 5], [hx + 3, hy + 14], [hx - 8, hy + 11], [hx - 12, hy + 1],
    ], skinC, { smooth: true, stroke: PAL.inkFine, lw: 1.25, amp: 0.18 });
    shape(g, [
      [hx - 12, hy - 8], [hx - 2, hy - 16], [hx + 11, hy - 11],
      [hx + 6, hy - 8], [hx - 4, hy - 10],
    ], hairC, { smooth: true, amp: 0.15 });
    g.strokeStyle = PAL.inkFine; g.lineWidth = 1.4; g.lineCap = 'round';
    g.beginPath(); g.arc(hx - 2, hy - 2, 3.2, 0.15, Math.PI * 0.85); g.stroke();
    g.beginPath(); g.arc(hx + 6, hy - 2.5, 3.0, 0.15, Math.PI * 0.85); g.stroke();
    inkCurve(g, [[hx - 2, hy + 6], [hx + 3, hy + 8], [hx + 7, hy + 5.5]], 1.35, PAL.inkFine, 0.08);
    g.fillStyle = 'rgba(242, 67, 58, 0.2)';
    g.beginPath(); g.arc(hx - 4, hy + 3, 3.4, 0, Math.PI * 2); g.fill();

    drawHat(g, s, hx, hy);

    // 5) Slender curved cream-peach arms (razor-thin dark ink!) folded gracefully at chest
    const drawSlenderArm = (sx, sy, ex, ey, hx2, hy2) => {
      g.save();
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.strokeStyle = PAL.inkFine; g.lineWidth = 5.8;
      g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(ex, ey, hx2, hy2); g.stroke();
      g.strokeStyle = skinC; g.lineWidth = 3.5;
      g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(ex, ey, hx2, hy2); g.stroke();
      g.restore();
    };
    if (dance) {
      drawSlenderArm(-6, -110, -26, -104, -14, -116);
      drawSlenderArm(8, -108, 22, -88, 4, -104);
      shape(g, ellPts(0, -105, 5, 3.2, 8), skirtC, { smooth: true, amp: 0.12 });
    } else if (pose === 'talk') {
      drawSlenderArm(6, -108, 22, -96, 30, -112 + Math.sin(T * 6) * 7);
    } else {
      drawSlenderArm(-6, -108, -14, -90, -4, -84);
      drawSlenderArm(7, -108, 16, -90, 8, -84);
    }

    g.restore();
  }

  // ---- Archetype 3: SLICK SHARP WEDGE (Slick Eddie, Lucky Lou) ----
  function drawSlick(g, s, T, pose, moving) {
    const ph = T * Math.PI * 2 * 1.8;
    const bob = moving ? -Math.abs(Math.sin(ph)) * 4 : Math.sin(T * 2.6) * 1.2;
    const suitC = s.coat;
    const inkC = s.coatInk || PAL.inkGreen;

    g.save();
    g.translate(0, bob);

    // Tall razor-sharp tapered legs
    for (const i of [0, 1]) {
      const hx = i ? 7 : -6;
      const fx = i ? 10 : -8;
      shape(g, [[hx - 5, -76], [hx + 5, -76], [fx + 3, -3], [fx - 3, -3]], s.pants || suitC, { stroke: inkC, lw: 1.3, amp: 0.25 });
      shape(g, [[fx - 4, -5], [fx + 14, 0], [fx - 4, 2]], PAL.celHair, { amp: 0.15 });
    }

    // Broad-shouldered sharp mid-century inverted wedge jacket
    shape(g, [
      [-18, -154], [19, -152], [14, -74], [-13, -76],
    ], suitC, { stroke: inkC, lw: 1.5, amp: 0.35 });

    // Sharp pinstripes & notched lapel in color-keyed ink
    if (s.stripes) {
      for (const sx of [-10, -2, 6, 12]) {
        inkLine(g, sx, -150, sx * 0.72, -78, 1.0, inkC, 0.2);
      }
    }
    inkCurve(g, [[0, -152], [8, -128], [4, -106]], 1.4, inkC, 0.2);
    // Crisp triangular tie in vermilion or gold
    shape(g, [[2, -150], [6, -150], [8, -124], [4, -118], [0, -124]], s.tie || PAL.celRed, { amp: 0.15 });

    // Angular hawk-nosed head
    const hx = 3, hy = -170;
    shape(g, [
      [hx - 10, hy - 14], [hx + 10, hy - 12], [hx + 12, hy + 12],
      [hx - 2, hy + 16], [hx - 12, hy + 8],
    ], s.skin, { stroke: PAL.inkFine, lw: 1.25, amp: 0.25 });
    if (s.nose === 'hook') {
      shape(g, [[hx + 9, hy - 8], [hx + 25, hy - 1], [hx + 19, hy + 7], [hx + 9, hy + 4]], s.skin, { stroke: PAL.inkFine, lw: 1.2, amp: 0.2 });
    } else {
      shape(g, [[hx + 9, hy - 6], [hx + 30, hy + 1], [hx + 9, hy + 5]], s.skin, { stroke: PAL.inkFine, lw: 1.2, amp: 0.2 });
    }
    // Cool half-lidded eye
    inkLine(g, hx + 1, hy - 7, hx + 10, hy - 6, 1.6, PAL.inkFine, 0.1);
    g.fillStyle = PAL.inkFine;
    g.beginPath(); g.arc(hx + 6, hy - 4, 1.7, 0, Math.PI * 2); g.fill();
    inkCurve(g, [[hx + 3, hy + 7], [hx + 10, hy + 6]], 1.3, PAL.inkFine, 0.1);
    if (s.prop === 'toothpick') inkLine(g, hx + 10, hy + 6, hx + 25, hy + 2, 1.6, PAL.celMustard, 0.1);

    drawHat(g, s, hx, hy);

    // Expressive angular arm
    const gy = pose === 'talk' ? -120 + Math.sin(T * 6) * 10 : -92;
    const gx = pose === 'talk' ? 34 : 18;
    shape(g, [[4, -142], [14, -140], [gx + 3, gy], [gx - 3, gy + 5], [2, -124]], suitC, { stroke: inkC, lw: 1.3, amp: 0.25 });
    drawSplayedHand(g, gx + 2, gy + 2, 0.1, s.skin, PAL.inkFine, 3, 0.72);

    if (s.prop === 'cards' && pose !== 'talk') {
      for (let k = 0; k < 4; k++) {
        g.save();
        g.translate(gx + 10, gy - 4);
        g.rotate(-0.45 + k * 0.28);
        shape(g, rectPts(-5, -18, 10, 15), k % 2 ? PAL.celWhite : PAL.celCream, { stroke: PAL.inkArch, lw: 1.1, amp: 0.15 });
        g.restore();
      }
    }

    g.restore();
  }

  // ---- Archetype 4: PLUMP EXPRESSIVE UPA SILHOUETTE (Gus, Mrs. Kowalski, Big Augie) ----
  function drawPlump(g, s, T, pose, moving, tempo) {
    const bob = pose === 'play' ? Math.sin(T * 5) * 3 : Math.sin(T * 2.8) * 1.4;
    const suitC = s.coat;
    const inkC = s.coatInk || PAL.inkArch;

    g.save();
    g.translate(0, bob);

    // Brisk little tapered legs
    for (const [hx, fx] of [[-10, -12], [10, 14]]) {
      shape(g, [[hx - 5, -42], [hx + 5, -42], [fx + 3, -3], [fx - 3, -3]], s.legs || PAL.fgIndigo, { stroke: PAL.inkFine, lw: 1.2, amp: 0.2 });
      shape(g, [[fx - 4, -5], [fx + 12, 0], [fx - 4, 2]], PAL.celHair, { amp: 0.15 });
    }

    // Sweeping asymmetric UPA bell/barrel torso (flat cel gouache + color-keyed ink!)
    shape(g, [
      [-14, -132], [12, -132], [32, -104], [38, -66], [22, -38],
      [-24, -38], [-34, -72], [-26, -110],
    ], suitC, { smooth: true, stroke: inkC, lw: 1.5, amp: 0.3 });

    if (s.apron) {
      shape(g, [
        [-4, -106], [28, -102], [32, -46], [-4, -40],
      ], s.apron, { smooth: true, stroke: PAL.inkArch, lw: 1.2, amp: 0.25 });
      inkLine(g, -22, -102, 26, -100, 1.3, PAL.inkArch, 0.2);
    }

    // Head
    const hx = 4, hy = -146;
    shape(g, ellPts(hx, hy, 15, 16, 12), s.skin, { smooth: true, stroke: s.skinInk || PAL.inkFine, lw: 1.25, amp: 0.25 });
    shape(g, ellPts(hx + 14, hy + 1, 6, 5, 10), s.skin, { smooth: true, stroke: s.skinInk || PAL.inkFine, lw: 1.1, amp: 0.2 });
    g.strokeStyle = PAL.inkFine; g.fillStyle = PAL.inkFine; g.lineWidth = 1.4; g.lineCap = 'round';
    if (s.eyes === 'closed') {
      g.beginPath(); g.arc(hx + 6, hy - 5, 3.4, 0.15, Math.PI * 0.85); g.stroke();
    } else {
      g.beginPath(); g.arc(hx + 6, hy - 4, 1.9, 0, Math.PI * 2); g.fill();
    }
    inkCurve(g, [[hx + 3, hy + 6], [hx + 9, hy + 9], [hx + 14, hy + 5]], 1.4, PAL.inkFine, 0.1);
    if (s.cheek) {
      g.fillStyle = 'rgba(242, 67, 58, 0.28)';
      g.beginPath(); g.arc(hx + 1, hy + 3, 4.5, 0, Math.PI * 2); g.fill();
    }

    drawHat(g, s, hx, hy);

    // Arm & props
    const play = pose === 'play';
    const clap = pose === 'clap';
    const ax = play ? 32 : clap ? 28 + Math.abs(Math.sin(T * 10)) * 7 : pose === 'talk' ? 36 : 20;
    const ay = play ? -136 : clap ? -102 : pose === 'talk' ? -106 + Math.sin(T * 6) * 9 : -84;
    shape(g, [[0, -118], [12, -114], [ax + 2, ay - 2], [ax - 3, ay + 4], [-2, -104]], suitC, { smooth: true, stroke: inkC, lw: 1.3, amp: 0.25 });
    drawSplayedHand(g, ax + 2, ay, 0.1, s.hand || s.skin, null, 4, 0.85);

    if (play || (s.prop === 'trumpet' && pose !== 'talk' && !clap)) {
      drawTrumpet(g, hx + 11, hy + 6, play ? -0.16 + Math.sin(T * 4.5) * 0.05 : 0.75, play ? 1.0 : 0.85);
    }

    g.restore();
  }

  // ---- Archetype 5: COMPACT GRAPHIC WEDGE (Sal the Newsie, Mr. Pinkus) ----
  function drawCompact(g, s, T, pose) {
    const bob = Math.sin(T * 3) * 1.2;
    const suitC = s.coat;
    const inkC = s.coatInk || PAL.inkArch;

    g.save();
    g.translate(0, bob);

    for (const [hx, fx] of [[-7, -9], [7, 10]]) {
      shape(g, [[hx - 4, -50], [hx + 4, -50], [fx + 3, -3], [fx - 3, -3]], s.pants || PAL.fgPlumDark, { stroke: PAL.inkFine, lw: 1.2, amp: 0.2 });
      shape(g, [[fx - 3, -5], [fx + 11, 0], [fx - 3, 2]], PAL.celHair, { amp: 0.15 });
    }

    // Crisp trapezoidal coat
    shape(g, [[-14, -124], [14, -124], [24, -50], [-22, -50]], suitC, { smooth: true, stroke: inkC, lw: 1.4, amp: 0.3 });
    inkCurve(g, [[0, -122], [8, -94], [6, -64]], 1.2, inkC, 0.2);

    const hx = 3, hy = -140;
    shape(g, ellPts(hx, hy, 13, 14, 12), s.skin, { smooth: true, stroke: PAL.inkFine, lw: 1.25, amp: 0.2 });
    if (s.nose === 'hook') {
      shape(g, [[hx + 9, hy - 6], [hx + 23, hy + 1], [hx + 16, hy + 7], [hx + 9, hy + 4]], s.skin, { stroke: PAL.inkFine, lw: 1.1, amp: 0.15 });
    } else {
      shape(g, ellPts(hx + 12, hy, 3.8, 3.2, 8), s.skin, { smooth: true, stroke: PAL.inkFine, lw: 1.1, amp: 0.15 });
    }
    g.fillStyle = PAL.inkFine; g.strokeStyle = PAL.inkFine; g.lineWidth = 1.3;
    g.beginPath(); g.arc(hx + 6, hy - 4, 1.8, 0, Math.PI * 2); g.fill();
    if (s.glasses) {
      g.beginPath(); g.arc(hx + 6, hy - 4, 5.2, 0, Math.PI * 2); g.stroke();
      inkLine(g, hx, hy - 4, hx - 10, hy - 6, 1.1, PAL.inkFine);
    }
    inkCurve(g, [[hx + 4, hy + 6], [hx + 10, hy + 6]], 1.3, PAL.inkFine, 0.1);
    drawHat(g, s, hx, hy);

    // Arm & paper props
    const ax = pose === 'talk' ? 30 : 22;
    const ay = pose === 'talk' ? -102 + Math.sin(T * 6) * 8 : -86;
    shape(g, [[-2, -114], [10, -110], [ax, ay], [ax - 4, ay + 5], [-4, -100]], suitC, { stroke: inkC, lw: 1.2, amp: 0.2 });
    drawSplayedHand(g, ax + 2, ay + 2, 0.1, s.skin, PAL.inkFine, 3, 0.7);

    if (s.prop === 'papers' && pose !== 'talk') {
      shape(g, rectPts(6, -108, 28, 32), PAL.celCream, { stroke: PAL.inkArch, lw: 1.3, amp: 0.3 });
      inkLine(g, 10, -98, 30, -98, 1.1, PAL.inkArch);
      inkLine(g, 10, -91, 26, -91, 1.1, PAL.inkArch);
      inkLine(g, 10, -84, 29, -84, 1.1, PAL.inkArch);
    }
    if (s.prop === 'paper') {
      shape(g, [[12, -148], [48, -143], [44, -96], [10, -101]], PAL.celCream, { stroke: PAL.inkArch, lw: 1.3, amp: 0.3 });
      for (let k = 0; k < 4; k++) inkLine(g, 16, -138 + k * 9, 41, -134 + k * 9, 1.0, PAL.inkArch);
    }

    g.restore();
  }

  // Main character entry point (animated crisply on twos at 12fps!)
  function drawPerson(g, s, x, y, dir, time, pose = 'idle', moving = false, tempo = 120) {
    const T = Math.floor(time * 12) / 12; // authentic UPA animation "on twos"
    g.save();
    g.translate(x, y);
    // Subtle translucent plum-indigo floor shadow (matches reference!)
    g.fillStyle = 'rgba(42, 30, 56, 0.16)';
    g.beginPath();
    g.ellipse(0, 3, 34 * (s.sc || 1), 5.5 * (s.sc || 1), 0, 0, Math.PI * 2);
    g.fill();

    g.scale(dir * (s.sc || 1), s.sc || 1);
    switch (s.arch) {
      case 'honest': drawHonest(g, s, T, pose, moving, tempo); break;
      case 'nelly':  drawNelly(g, s, T, pose, moving, tempo); break;
      case 'slick':  drawSlick(g, s, T, pose, moving); break;
      case 'plump':  drawPlump(g, s, T, pose, moving, tempo); break;
      default:       drawCompact(g, s, T, pose); break;
    }
    g.restore();
  }

  // ---------- UPA Mid-Century Typography & UI Cards ----------
  function txt(g, s, x, y, size, col = PAL.inkFine, align = 'left', weight = 700, spacing = 0) {
    g.save();
    g.font = `${weight} ${size}px ${FONT}`;
    g.textAlign = align;
    g.textBaseline = 'alphabetic';
    if ('letterSpacing' in g) g.letterSpacing = spacing + 'px';
    g.fillStyle = col;
    g.fillText(s, x, y);
    g.restore();
  }

  function titleLetter(g, s, x, y, size, col, shadow, align = 'center', spacing = 2) {
    g.save();
    g.font = `800 ${size}px ${FONT}`;
    g.textAlign = align;
    g.textBaseline = 'alphabetic';
    if ('letterSpacing' in g) g.letterSpacing = spacing + 'px';
    if (shadow) {
      g.fillStyle = shadow;
      g.fillText(s, x + size * 0.055, y + size * 0.05);
    }
    g.fillStyle = col;
    g.fillText(s, x, y);
    g.restore();
  }

  // Sleek 1951 UPA Graphic Card (crisp cream gouache, fine hairline border, flat indigo shadow)
  function uiCard(g, x, y, w, h, fill = PAL.celCream, accent = null, tilt = 0) {
    g.save();
    g.translate(x + w / 2, y + h / 2);
    if (tilt) g.rotate(tilt);
    const hw = w / 2, hh = h / 2;
    // Crisp flat offset shadow in translucent indigo
    g.fillStyle = 'rgba(31, 45, 84, 0.28)';
    g.fillRect(-hw + 5, -hh + 5, w, h);
    // Clean gouache card
    g.fillStyle = fill;
    g.fillRect(-hw, -hh, w, h);
    if (accent) {
      g.fillStyle = accent;
      g.fillRect(-hw, -hh, 7, h);
    }
    // Razor-thin plum-ink hairline border
    g.strokeStyle = PAL.inkArch;
    g.lineWidth = 1.4;
    g.strokeRect(-hw, -hh, w, h);
    g.restore();
  }

  return {
    W, H, PAL, FONT,
    mulberry, h2, tracePath, shape, ellPts, rectPts,
    inkLine, inkCurve,
    stampRollerZone, stampRollerPatch, getTintedRoller, filmPass,
    dryBrushPoly, dryBrushPost,
    upaChairLeft, upaFgChair, upaFgPodium,
    buildCrowd, drawSpectator,
    drawPerson, drawTrumpet, drawSplayedHand,
    txt, titleLetter, uiCard,
  };
})();
