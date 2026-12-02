// actors.js — moving things, sculpted in their own local space. Each rig part is one
// object id; the renderer moves its splats with a per-object 3x4 matrix every frame.
import { MODE, FLAG } from './splat.js?v=1';
import { PAL, tf, mixc, hex } from './shapes.js?v=1';

const DYN = MODE.SHADE | MODE.DYN;

export function buildActors(F) {
  let next = 1;
  const part = (o) => { const id = next++; F.style({ mode: DYN, ...o, obj: id }); return id; };
  const T0 = tf();

  // ------------------------------------------------------------ the wanderer
  const player = {};
  player.shadow = part({ mode: 0, flags: FLAG.NOID, a: 0.35, color: PAL.violet });
  for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2, r = i % 2 ? 0.32 : 0.15; F.dot(Math.cos(a) * r, 0.03, Math.sin(a) * r, 0.2, PAL.violet, 0.3); }
  player.body = part({
    sp: 0.055, cfn: (w, n, l) => {
      const y = l[1];
      if (y < 0.56) return PAL.coral;                                  // hem band
      if (Math.abs(l[0]) < 0.05 && l[2] > 0) return PAL.plum;          // front seam
      return y > 1.3 ? PAL.bone : PAL.cream;
    },
  });
  F.lathe(T0, [[0.45, 0.42], [0.6, 0.4], [1.0, 0.31], [1.35, 0.24], [1.45, 0.18], [1.5, 0]]);
  F.style({ mode: DYN, obj: player.body, sp: 0.05, color: PAL.ochre });           // pack
  F.ellipsoid(tf({ y: 1.12, z: -0.27 }), 0.22, 0.26, 0.13);
  F.style({ mode: DYN, obj: player.body, sp: 0.045, color: hex(0xf0c9a6) });     // face
  F.ellipsoid(tf({ y: 1.66, z: 0.02 }), 0.15, 0.17, 0.15);
  F.style({ mode: DYN, obj: player.body, sp: 0.045, cfn: (w, n, l) => (l[2] > 0.08 && l[1] < 1.78 && l[1] > 1.6 ? PAL.plum : l[1] > 1.86 ? PAL.turq : PAL.aqua) });
  F.ellipsoid(tf({ y: 1.74 }), 0.22, 0.2, 0.22, { cut: -0.05 });               // round helmet
  F.style({ mode: DYN, obj: player.body, sp: 0.045, color: PAL.aqua });
  F.lathe(tf({ y: 1.72 }), [[0, 0.33], [0.03, 0.33], [0.04, 0]]);               // brim
  F.style({ mode: DYN, obj: player.body, sp: 0.03, color: PAL.plum });
  F.tube(tf({ y: 1.9 }), [[0, 0, 0], [0.05, 0.3, -0.05]], [0.018, 0.012]);
  F.style({ mode: DYN, obj: player.body, sp: 0.03, color: PAL.coral });
  F.ellipsoid(tf({ x: 0.05, y: 2.22, z: -0.05 }), 0.05, 0.05, 0.05);
  F.style({ mode: DYN, obj: player.body, sp: 0.035, color: PAL.plum });          // staff
  F.tube(tf({ x: 0.36, z: 0.12 }), [[0, 0.02, 0], [0, 1.9, 0]], [0.03, 0.03]);
  F.style({ mode: DYN, obj: player.body, sp: 0.035, color: PAL.lemon });
  { const pts = []; for (let i = 0; i <= 16; i++) { const a = (i / 16) * Math.PI * 2; pts.push([Math.cos(a) * 0.14, 2.05 + Math.sin(a) * 0.14, 0]); } F.tube(tf({ x: 0.36, z: 0.12 }), pts, pts.map(() => 0.025)); }
  player.legL = part({ sp: 0.04, color: PAL.plum });
  F.tube(T0, [[0, 0, 0], [0, -0.55, 0]], [0.065, 0.055]);
  F.style({ mode: DYN, obj: player.legL, sp: 0.04, color: PAL.rust }); F.ellipsoid(tf({ y: -0.57, z: 0.05 }), 0.08, 0.06, 0.12);
  player.legR = part({ sp: 0.04, color: PAL.plum });
  F.tube(T0, [[0, 0, 0], [0, -0.55, 0]], [0.065, 0.055]);
  F.style({ mode: DYN, obj: player.legR, sp: 0.04, color: PAL.rust }); F.ellipsoid(tf({ y: -0.57, z: 0.05 }), 0.08, 0.06, 0.12);
  player.scarf = part({ sp: 0.04, color: PAL.coral });
  { const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push([Math.sin(t * 5) * 0.05, -t * 0.3, -0.05 - t * 0.85]); } F.tube(T0, pts, pts.map((_, i) => 0.08 - i * 0.005)); }
  F.lathe(tf({ y: -0.06 }), [[0, 0.2], [0.12, 0.19], [0.13, 0]]);

  // ------------------------------------------------------------ villagers (each a single object)
  const robed = (o) => {
    const id = part({ sp: 0.055, cfn: (w, n, l) => (l[1] < 0.18 ? o.trim : Math.abs(l[1] - 0.95) < 0.05 ? o.trim : o.robe) });
    const s = o.s || 1;
    F.lathe(tf({ s }), [[0, 0.48], [0.4, 0.4], [1.0, 0.27], [1.3, 0.2], [1.38, 0]]);
    F.style({ mode: DYN, obj: id, sp: 0.045, color: o.skin || hex(0xe9b993) });
    F.ellipsoid(tf({ y: 1.52 * s }), 0.15 * s, 0.17 * s, 0.15 * s);
    F.style({ mode: DYN, obj: id, sp: 0.045, color: o.hatC });
    if (o.hat === 'cone') { F.lathe(tf({ y: 1.58 * s, s }), [[0, 0.5], [0.05, 0.5], [0.07, 0.17], [0.85, 0.03], [0.88, 0]]); }
    if (o.hat === 'disc') { F.lathe(tf({ y: 1.62 * s, s }), [[0, 0.45], [0.04, 0.45], [0.05, 0.16], [0.3, 0.16], [0.32, 0]]); }
    if (o.hat === 'dome') { F.ellipsoid(tf({ y: 1.62 * s }), 0.24 * s, 0.22 * s, 0.24 * s, { cut: -0.02 }); }
    if (o.hat === 'halo') {
      F.style({ mode: DYN, obj: id, sp: 0.04, color: o.hatC, flags: FLAG.EMIS });
      const pts = []; for (let i = 0; i <= 20; i++) { const a = (i / 20) * Math.PI * 2; pts.push([Math.cos(a) * 0.34, 0, Math.sin(a) * 0.34]); }
      F.tube(tf({ y: 1.92 * s }), pts, pts.map(() => 0.03));
      F.style({ mode: DYN, obj: id, sp: 0.045, color: PAL.violet }); F.ellipsoid(tf({ y: 1.65 * s }), 0.17, 0.12, 0.17, { cut: 0 });
    }
    if (o.goggles) { F.style({ mode: DYN, obj: id, sp: 0.03, color: PAL.turq }); for (const sx of [-0.06, 0.06]) F.ellipsoid(tf({ x: sx, y: 1.56 * s, z: 0.13 * s }), 0.045, 0.045, 0.03); }
    if (o.pack) { F.style({ mode: DYN, obj: id, sp: 0.05, color: o.pack }); F.ellipsoid(tf({ y: 1.0, z: -0.3 }), 0.3, 0.38, 0.2); F.ellipsoid(tf({ y: 1.5, z: -0.33 }), 0.14, 0.14, 0.14); }
    return id;
  };
  const npcs = {
    ilo: { name: 'Ilo, keeper of the Lantern', id: robed({ robe: PAL.lilac, trim: PAL.plum, hat: 'cone', hatC: PAL.cream }) },
    sarrow: { name: 'Sarrow, map-seller', id: robed({ robe: PAL.ochre, trim: PAL.rust, hat: 'disc', hatC: PAL.terracotta, goggles: 1, pack: PAL.cream }) },
    vael: { name: 'Vael, who listens to glass', id: robed({ robe: PAL.mint, trim: PAL.teal, hat: 'halo', hatC: PAL.lemon }) },
    pim: { name: 'Pim', id: robed({ robe: PAL.coral, trim: PAL.lemon, hat: 'dome', hatC: PAL.turq, s: 0.68 }) },
  };

  // ------------------------------------------------------------ stilt-walkers: gentle long-legged grazers
  const beasts = [];
  for (let k = 0; k < 3; k++) {
    const b = { legs: [] };
    const band = [PAL.coral, PAL.violet, PAL.teal][k];
    b.body = part({ sp: 0.09, cfn: (w, n, l) => (Math.abs(Math.sin(l[2] * 4.2)) < 0.28 ? band : n[1] > 0.2 ? PAL.cream : PAL.pink) });
    F.ellipsoid(tf({ y: 3.25 }), 0.85, 0.7, 1.35);
    F.style({ mode: DYN, obj: b.body, sp: 0.07, color: PAL.pink });
    const neck = []; for (let i = 0; i <= 8; i++) { const t = i / 8; neck.push([0, 3.4 + t * 1.7 - t * t * 0.3, 1.0 + t * 1.0 + t * t * 0.4]); }
    F.tube(T0, neck, neck.map((_, i) => 0.28 - i * 0.02));
    F.style({ mode: DYN, obj: b.body, sp: 0.06, color: PAL.cream });
    F.ellipsoid(tf({ y: 4.95, z: 2.55, tx: 0.5 }), 0.24, 0.22, 0.45);
    F.style({ mode: DYN, obj: b.body, sp: 0.04, color: PAL.ink });
    for (const s of [-1, 1]) F.ellipsoid(tf({ x: s * 0.17, y: 5.05, z: 2.58 }), 0.05, 0.05, 0.05);
    F.style({ mode: DYN, obj: b.body, sp: 0.05, color: band });
    for (const s of [-1, 1]) F.tube(T0, [[s * 0.1, 5.1, 2.4], [s * 0.3, 5.6, 2.2]], [0.04, 0.02]);
    F.tube(T0, [[0, 3.3, -1.3], [0, 3.0, -1.9], [0, 2.6, -2.1]], [0.12, 0.06, 0.02]);
    for (const [hx, hz] of [[-0.45, 0.75], [0.45, 0.75], [-0.45, -0.75], [0.45, -0.75]]) {
      const id = part({ sp: 0.045, color: PAL.plum });
      F.tube(T0, [[0, 0, 0], [0, -1.6, 0.1], [0, -3.0, 0]], [0.09, 0.06, 0.045]);
      F.style({ mode: DYN, obj: id, sp: 0.04, color: PAL.ink }); F.ellipsoid(tf({ y: -3.0 }), 0.1, 0.06, 0.12);
      b.legs.push({ id, hx, hz });
    }
    b.shadow = part({ mode: 0, flags: FLAG.NOID, color: PAL.violet });
    for (let i = 0; i < 30; i++) { const a = (i / 30) * Math.PI * 2, r = (i % 3) * 0.45; F.dot(Math.cos(a) * r * 0.8, 0.03, Math.sin(a) * r * 1.1, 0.45, PAL.violet, 0.16); }
    beasts.push(b);
  }

  // ------------------------------------------------------------ sky-rays: drifting high above
  const rays = [];
  for (let k = 0; k < 3; k++) {
    const r = {};
    const top = [PAL.lilac, PAL.turq, PAL.rose][k];
    r.body = part({ sp: 0.12, cfn: (w, n) => (n[1] > 0 ? top : PAL.cream) });
    F.ellipsoid(T0, 0.8, 0.32, 1.5);
    F.style({ mode: DYN, obj: r.body, sp: 0.08, color: PAL.plum });
    const tail = []; for (let i = 0; i <= 10; i++) { const t = i / 10; tail.push([Math.sin(t * 4) * 0.3, Math.sin(t * 3) * 0.2, -1.4 - t * 4.2]); }
    F.tube(T0, tail, tail.map((_, i) => 0.1 - i * 0.008));
    for (const s of [-1, 1]) {
      const id = part({ sp: 0.12, cfn: (w, n, l) => (n[1] > 0 ? (Math.hypot(l[0] - s * 1.6, l[2]) < 0.35 ? PAL.cream : top) : PAL.paper) });
      F.ellipsoid(tf({ x: s * 1.8 }), 1.9, 0.12, 1.05);
      r[s < 0 ? 'wingL' : 'wingR'] = id;
    }
    rays.push(r);
  }

  // ------------------------------------------------------------ sun-shards
  const shards = [];
  for (let k = 0; k < 3; k++) {
    const id = part({ sp: 0.045, cfn: (w, n) => (n[1] > 0 ? PAL.lemon : hex(0xffb35a)), flags: FLAG.EMIS, mode: 0 });
    F.lathe(T0, [[-0.42, 0], [0, 0.22], [0.42, 0]], { sides: 4 });
    F.style({ mode: 0, obj: id, flags: FLAG.EMIS | FLAG.NOID });
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; F.dot(Math.cos(a) * 0.12, Math.sin(a * 2) * 0.1, Math.sin(a) * 0.12, 0.28, PAL.lemon, 0.09); }
    shards.push(id);
  }
  return { player, npcs, beasts, rays, shards, count: next };
}
