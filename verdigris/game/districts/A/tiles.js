// game/districts/A/tiles.js — 'A_masonry' tile style: coursed block masonry with dark mortar, a worn
// capstone course whose top edge catches warm light, moss tufts, verdigris drip stains, darker deep faces,
// dripping soffits. The painter is parameterised so E (Drowned Works) reuses it with algae + barnacles.
import { registerTileStyle } from '../../../engine/scene.js';
import { T } from '../../../engine/physics.js';
import { bricks, hash2, valueNoise, fbm, rampAt, mulc, mixc, hex, clamp } from '../../../engine/pixel.js';
import { APAL } from './palette.js';

const solidAt = (m, x, y) => { const t = m.get(x, y); return t === T.SOLID; };

export function paintMasonry(pc, m, ox, oy, st, P) {
  const S = m.size;
  const ramp = P.ramp, cap = P.cap, mortar = P.mortar;
  const seed = st.seed || 3, bh = st.bh || 6, bw = st.bw || 22, capH = st.capH || 5;
  const tx0 = Math.floor(ox / S), ty0 = Math.floor(oy / S), tx1 = Math.ceil((ox + pc.w) / S), ty1 = Math.ceil((oy + pc.h) / S);
  // pass 1: block masonry everywhere solid
  for (let ty = ty0; ty < ty1; ty++) for (let tx = tx0; tx < tx1; tx++) {
    const t = m.get(tx, ty), px = tx * S - ox, py = ty * S - oy;
    if (t !== T.SOLID) continue;
    bricks(pc, px, py, S, S, { ramp, mortar, bh, bw, ox, oy, seed, topLight: 0.22, chip: 0.35, crack: 0.2, missing: 0.015 });
    // depth below the exposed top -> darker (deep faces recede into shadow)
    let depth = 0; for (let k = 1; k < 6; k++) if (solidAt(m, tx, ty - k)) depth++; else break;
    let below = 0; for (let k = 1; k < 4; k++) if (ty + k < m.h && solidAt(m, tx, ty + k)) below++; else break;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const wx = tx * S + i, wy = ty * S + j;
      const d = (depth * S + j) / S;
      let f = 1 - clamp((d - 0.6) * 0.16, 0, 0.5);
      // large-scale value variation so walls never read flat
      f *= 0.86 + fbm(wx * 0.03, wy * 0.05, 2, seed + 4) * 0.3;
      pc.tint(px + i, py + j, f);
      // stains: verdigris / algae seeping down the face
      const sx = Math.floor(wx / 5);
      const streak = hash2(sx, Math.floor(wy / 40), seed + 31);
      if (streak < P.streakRate) {
        const k = fbm(wx * 0.4, wy * 0.07, 2, seed + 7);
        if (k > 0.52) { const c = pc.get(px + i, py + j); pc.set(px + i, py + j, mixc(c, P.stain[hash2(wx, wy, 3) < 0.5 ? 1 : 2], 0.35 + (k - 0.5)).map(Math.round), { h: 0.55 }); }
      }
    }
  }
  // barnacle clusters (E): 2px pale shells with dark mouths
  if (P.barnacles) for (let y = 0; y < pc.h; y++) for (let x = 0; x < pc.w; x++) {
    const wx = ox + x, wy = oy + y;
    if (!pc.alpha(x, y) || hash2(wx >> 3, wy >> 3, seed + 71) > P.barnacles) continue;
    if (hash2(wx, wy, seed + 72) < 0.16 && pc.alpha(x + 1, y + 1)) { pc.set(x, y, P.shell[1], { h: 0.8 }); pc.set(x + 1, y, P.shell[0], { h: 0.8 }); pc.set(x, y + 1, P.shell[0], { h: 0.7 }); pc.set(x + 1, y + 1, P.shell[2], { h: 0.5 }); }
  }
  // pass 2: edges (caps, soffits, sides)
  for (let ty = ty0; ty < ty1; ty++) for (let tx = tx0; tx < tx1; tx++) {
    const t = m.get(tx, ty), px = tx * S - ox, py = ty * S - oy;
    if (t === T.SOLID) {
      const up = ty === 0 ? true : solidAt(m, tx, ty - 1), dn = ty + 1 >= m.h ? true : solidAt(m, tx, ty + 1);
      const lf = tx === 0 || solidAt(m, tx - 1, ty), rt = tx === m.w - 1 || solidAt(m, tx + 1, ty);
      if (!up) {
        for (let i = 0; i < S; i++) {
          const wx = tx * S + i, seg = Math.floor((wx + 5) / 26), lx = (wx + 5) - seg * 26;
          // worn top: occasional 1px dips in the silhouette
          const dip = hash2(wx >> 1, ty, seed + 41) < 0.12 ? 1 : 0;
          for (let j = 0; j < capH; j++) {
            if (j < dip) { pc.erase(px + i, py + j); continue; }
            let v = 0.45 + hash2(seg, ty, seed + 9) * 0.18 + (valueNoise(wx * 0.35, j * 0.8, seed + 4) - 0.5) * 0.28;
            if (P.cobble && j > dip && j < capH - 1) { // cobbled top surface seen slightly from above
              const cr = Math.floor((j - dip - 1) / 3), cw = 5 + (cr & 1), cx2 = wx + cr * 3, ci = Math.floor(cx2 / cw), cl = cx2 - ci * cw, cj = (j - dip - 1) % 3;
              v = 0.3 + hash2(ci, cr + ty * 7, seed) * 0.35 + (cj === 0 ? 0.25 : cj === 2 ? -0.2 : 0) - (j / capH) * 0.25;
              if (cl === 0) v = 0.05; else if (cl === 1) v += 0.1;
            }
            if (j === dip) v += 0.45; else if (j === dip + 1) v += 0.18;
            if (j === capH - 1) v -= 0.5; if (j === capH - 2) v -= 0.12;
            if (lx === 0 && j > dip) v = 0.02;
            if (lx === 1 && j > dip) v += 0.12;
            if (hash2(wx, j, seed + 5) < 0.07) v -= 0.25;
            pc.set(px + i, py + j, rampAt(cap, v, px + i, py + j), { h: j <= dip + 1 ? 1 : 0.8, n: [0, j <= dip ? -0.9 : j === capH - 1 ? 0.6 : -0.25] });
          }
          // shadow under the cap course
          pc.tint(px + i, py + capH, 0.45); pc.tint(px + i, py + capH + 1, 0.7);
          // tufts / rubble on top
          const hk = hash2(wx, ty, seed + 21);
          if (hk < P.tuftRate && py > 1) {
            const hgt = 1 + Math.floor(hash2(wx, ty, 77) * P.tuftH);
            for (let k = 1; k <= hgt; k++) pc.set(px + i, py + dip - k, P.tuft[Math.min(P.tuft.length - 1, k - 1 + (hk < P.tuftRate * 0.4 ? 1 : 0))], { h: 0.9 });
          }
        }
        // hanging fringe below the cap (moss / algae)
        for (let i = 0; i < S; i++) {
          const wx = tx * S + i;
          if (hash2(wx >> 1, ty, seed + 51) < P.fringeRate) {
            const len = 1 + Math.floor(hash2(wx, ty, 9) * P.fringeLen);
            for (let k = 0; k < len; k++) pc.set(px + i, py + capH + k, P.fringe[Math.min(P.fringe.length - 1, Math.floor(k / 2))], { h: 0.7 });
          }
        }
      }
      if (!dn) for (let i = 0; i < S; i++) {
        const wx = tx * S + i;
        for (let j = S - 4; j < S; j++) pc.tint(px + i, py + j, 0.5 - (j - S + 4) * 0.08);
        // drips / roots under soffits
        if (hash2(wx, ty, seed + 61) < 0.18 && ty + 1 < m.h && py + S + 1 < pc.h) {
          const len = 1 + Math.floor(hash2(wx, ty, 13) * 4);
          for (let k = 0; k < len; k++) pc.set(px + i, py + S + k, mulc(P.fringe[0], 0.8), { h: 0.3 });
        }
      }
      if (!lf) for (let j = 0; j < S; j++) { pc.tint(px, py + j, 1.3); pc.tint(px + 1, py + j, 1.12); }
      if (!rt) for (let j = 0; j < S; j++) { pc.tint(px + S - 1, py + j, 0.45); pc.tint(px + S - 2, py + j, 0.75); }
    } else if (t === T.ONEWAY) {
      // R2-style #13: 1 px lit lip + 3 px deck + 1 px dark underside, iron bracket every 32 px, lip faintly emissive
      const lip = P.lip || cap[cap.length - 2], lipE = P.lipE ?? 0.22;
      for (let i = 0; i < S; i++) {
        const wx = tx * S + i;
        pc.set(px + i, py, lip, { h: 1, n: [0, -0.9], e: lip.map((v) => v * lipE) });
        const rows = [0.62, 0.45, 0.3];
        for (let j = 0; j < 3; j++) {
          let v = rows[j] + (valueNoise(wx * 0.4, j, seed) - 0.5) * 0.18; if ((wx % 13) === 0 && j > 0) v = 0.08;
          pc.set(px + i, py + 1 + j, rampAt(cap, v, px + i, py + 1 + j), { h: 0.85, n: [0, 0] });
        }
        pc.set(px + i, py + 4, mulc(cap[0], 0.5), { h: 0.6, n: [0, 0.7] });
        const b = wx % 32;
        if (b >= 2 && b <= 4) for (let j = 5; j < (b === 3 ? 10 : 7); j++) pc.set(px + i, py + j, P.iron[b === 2 ? 3 : 1], { h: 0.6 });
        if (hash2(wx, ty, seed + 3) < P.fringeRate) pc.set(px + i, py + 5, P.fringe[0]);
      }
    } else if (t === T.SPIKE) {
      for (let k = 0; k < S; k += 4) for (let j = 0; j < 8; j++) {
        const w = Math.floor((8 - j) / 3);
        for (let i = -w; i <= w; i++) pc.set(px + k + 2 + i, py + S - 1 - j, P.iron[i < 0 ? 6 : i === 0 ? 4 : 2], { h: 0.8 });
      }
    } else if (t === T.LADDER) {
      for (let j = 0; j < S; j++) {
        pc.set(px + 3, py + j, P.iron[3]); pc.set(px + 4, py + j, P.iron[1]); pc.set(px + 11, py + j, P.iron[3]); pc.set(px + 12, py + j, P.iron[1]);
        if (j % 5 === 2) for (let i = 5; i < 11; i++) { pc.set(px + i, py + j, P.iron[5]); pc.set(px + i, py + j + 1, P.iron[1]); }
      }
    }
  }
  fillSolids(pc, P);
}

// pass 3 (R2-style #3): ambient fill so solid masses read as dressed wall in the district wall colour instead of
// pure black (dir lights only reach ~6 px into walls). Emissive = albedo * fill (per channel), stronger deeper in.
function fillSolids(pc, P) {
  if (!P.fill) return;
  const [fr, fg, fb] = P.fill, A = pc.albedo, E = pc.emissive, deep = P.fillDeep ?? 0;
  for (let i = 0, n = pc.w * pc.h; i < n; i++) {
    if (!A[i * 4 + 3]) continue;
    const k = 1 + deep * (1 - Math.min(1, pc.height[i]));
    E[i * 3] = Math.max(E[i * 3], A[i * 4] * fr * k); E[i * 3 + 1] = Math.max(E[i * 3 + 1], A[i * 4 + 1] * fg * k); E[i * 3 + 2] = Math.max(E[i * 3 + 2], A[i * 4 + 2] * fb * k);
  }
}

export const A_TILE_PARAMS = {
  ramp: APAL.deck, cap: APAL.cap, mortar: hex('#040606'), iron: APAL.iron,
  stain: APAL.verdigris, streakRate: 0.16,
  tuft: [APAL.moss[1], APAL.moss[2], APAL.moss[3]], tuftRate: 0.06, tuftH: 2,
  fringe: [APAL.moss[1], APAL.moss[0]], fringeRate: 0.07, fringeLen: 3,
  fill: [0.6, 0.58, 0.48], lip: hex('#c08a5a'),
};
registerTileStyle('A_masonry', (pc, m, ox, oy, st) => paintMasonry(pc, m, ox, oy, st, A_TILE_PARAMS));
