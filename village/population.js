// The island's people at three levels of detail, so hundreds of them cost about what the seven did.
//   dormant  nobody looking: nothing is done for them at all. Where they are is worked out only when asked (people.js
//            whereAt: a pure function of the hour, their day and the island's walk graph), so coming back to a street
//            finds everyone where their day has them.
//   crowd    in sight but not near: drawn by crowd.js, one instanced draw per body family (about nine draws for everyone),
//            from baked motions, feet on the plan's height grid. No raycasts, no shadows but a soft blob.
//   full     the nearest few (at most GEN_FULL, nearest first) become real texgen figures with faces, voices and a script
//            (life.js gives them one). The hand-over is a short ordered-dither cross-fade between the crowd copy and the
//            figure, with a gap between the distance one comes in at and the one it goes at, so nobody flickers.
// Who is where is looked at in turns: an eighth of the island each frame (where they are, how far, whether on screen).
// Only the crowd and full levels are moved every frame.
import * as THREE from 'three';
import { makePopulation, whereAt, festivalSlots } from './people.js';

export const TIER = { FULL_IN: 24, FULL_OUT: 32, CROWD_FAR: 160, GEN_FULL: 9, FADE: 0.4, SLICES: 8, SPAWN_GAP: 4 };
const CLIP_OF = { walk: 'walk', work: 'work', talk: 'talk', cheer: 'cheer', play: 'cheer', stand: 'stand' };

/** opts: T (window.__texgen), plan, core (VILLAGERS), clock, crowd (crowd.js), festival() → { key, place, centre, hour, until } or null,
 *  onFull(p, actor) when someone becomes a full figure (give them a script), onGone(p) when they stop being one, held(p): whether someone must stay as they are (talking). */
export function makeTiers({ T, plan, core, clock, crowd, festival = () => null, onFull = () => {}, onGone = () => {}, held = () => false }) {
  const pop = makePopulation(plan, { core }), people = pop.people, frustum = new THREE.Frustum(), M = new THREE.Matrix4(), S = new THREE.Sphere(new THREE.Vector3(), 1.2);
  const full = new Set(), stats = { dormant: people.length, crowd: 0, full: 0, fading: 0, spawned: 0, removed: 0, ms: 0, msAvg: 0, spawnMs: 0, inside: 0 };
  let cursor = 0, gap = 0, fest = null, festKey = '', frames = 0;
  for (const p of people) { p.tier = 'dormant'; p.want = 'dormant'; p.dist = 1e9; p.fade = 0; p.phase = (p.idx * 0.613) % 7; }
  const mul = new Map(); const mulOf = (p) => { let m = mul.get(p.id); if (!m) { m = crowd.mulFor(p.look.family, p.look.k); mul.set(p.id, m); } return m; };
  /** The evening's gathering, with a place for each of them round it, worked out once per evening. */
  function festNow() {
    const f = festival(); if (!f) { fest = null; festKey = ''; return null; }
    if (f.key !== festKey) { festKey = f.key; fest = { ...f, slots: festivalSlots(pop, f.centre, people.map((p) => p.id)) }; }
    return fest;
  }
  const at = (p) => (held(p) && p.actor ? { x: p.actor.x, y: p.actor.y, z: p.actor.z, yaw: p.actor.yaw, mode: 'talk' } : whereAt(pop, p, clock.day, clock.hour, fest));
  /** Look at one person: where they are, how far from you, whether on screen, and so which level they should be at. */
  function classify(p, eye) {
    const w = (p.w = at(p)), d = Math.hypot(w.x - eye.x, w.z - eye.z, (w.y - eye.y) * 0.5); p.dist = d;
    if (held(p)) { p.want = 'full'; return; }
    if (w.mode === 'inside') { p.want = 'dormant'; return; }
    S.center.set(w.x, w.y + 0.9, w.z); const seen = frustum.intersectsSphere(S);
    p.want = d < (p.tier === 'full' ? TIER.FULL_OUT : TIER.FULL_IN) ? 'full' : d < TIER.CROWD_FAR && seen ? 'crowd' : 'dormant';
  }
  /** Become a full figure: a real texgen figure in the crowd copy's place, fading in. */
  function promote(p) {
    const w = p.w, t0 = performance.now(), a = T.spawnActor(p.look.family, w.x, w.y, w.z, w.yaw || 0, { personName: p.name, s: p.look.scale, seed: 1 + (p.idx % 5), kind: 'npc', roam: 0 }, p.look.k);
    stats.spawnMs = Math.round(performance.now() - t0); stats.spawned++;
    a.fadeMats = a.materials.filter((m) => m.uniforms?.fade); p.actor = a; p.tier = 'full'; p.fade = 0; p.fading = 1; setFade(p); full.add(p); onFull(p, a);
  }
  function setFade(p) { const f = p.fade; for (const m of p.actor?.fadeMats || []) m.uniforms.fade.value = f; }
  function drop(p) { full.delete(p); onGone(p); if (p.actor) { T.removeActor(p.actor); stats.removed++; } p.actor = null; p.tier = p.want === 'crowd' ? 'crowd' : 'dormant'; p.fade = 0; p.fading = 0; }

  /** One frame. eye: where you are (your feet when walking, else the camera). */
  function update(dt) {
    const t0 = performance.now(), cam = T.camera, eye = T.walk.on ? T.walk.feet : cam.position; frames++;
    cam.updateMatrixWorld(); M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); frustum.setFromProjectionMatrix(M);
    festNow(); crowd.attach();
    // an eighth of the island a frame; everyone already drawn or near, every frame
    const n = people.length, slice = Math.ceil(n / TIER.SLICES);
    for (let k = 0; k < slice; k++) { const p = people[cursor]; cursor = (cursor + 1) % n; if (p.tier === 'dormant') classify(p, eye); }
    for (const p of people) if (p.tier !== 'dormant' || p.want !== 'dormant') classify(p, eye);
    // the nearest few become full figures, one new one every few frames; the rest stay in the crowd
    const want = people.filter((p) => p.want === 'full').sort((a, b) => (held(b) - held(a)) || a.dist - b.dist), keep = new Set(want.slice(0, TIER.GEN_FULL));
    for (const p of full) if (!keep.has(p) && p.fading >= 0) p.fading = -1; // fade out, then go
    gap = Math.max(0, gap - 1);
    for (const p of keep) { if (p.tier === 'full') { if (p.fading < 0) p.fading = 1; continue; } if (!gap) { promote(p); gap = TIER.SPAWN_GAP; } }
    // fading
    const step = dt / TIER.FADE; let fading = 0;
    for (const p of [...full]) { if (p.fading) { p.fade = Math.max(0, Math.min(1, p.fade + p.fading * step)); setFade(p); fading++; if (p.fade >= 1) p.fading = 0; else if (p.fade <= 0 && p.fading < 0) drop(p); } }
    // the crowd: everyone in sight who is not a full figure, and the crowd copy of anyone fading
    crowd.begin(); let nc = 0, ni = 0; const now = performance.now() / 1000;
    for (const p of people) {
      if (p.tier !== 'full') p.tier = p.want === 'full' ? 'crowd' : p.want; // waiting their turn to be a full figure: in the crowd meanwhile
      if (p.w?.mode === 'inside') ni++;
      const show = p.tier === 'crowd' || (p.tier === 'full' && p.fade < 1); if (!show || p.w.mode === 'inside') continue;
      if (p.tier === 'full' && p.actor) { const a = p.actor; p.w = { ...p.w, x: a.x, y: a.y, z: a.z, yaw: a.yaw }; } // the copy stands exactly where the figure does
      const w = p.w; crowd.add({ family: p.look.family, x: w.x, y: w.y, z: w.z, yaw: w.yaw || 0, scale: p.look.scale, clip: CLIP_OF[w.mode] || 'stand', t: now * (w.mode === 'walk' ? p.pace : 1) + p.phase, fade: p.tier === 'full' ? 1 - p.fade : 1, mul: mulOf(p) }); nc++;
    }
    crowd.end();
    stats.full = full.size; stats.crowd = nc - fading; stats.fading = fading; stats.dormant = people.length - stats.full - stats.crowd; stats.inside = ni;
    stats.ms = +(performance.now() - t0).toFixed(2); stats.msAvg = +(stats.msAvg * 0.95 + stats.ms * 0.05).toFixed(2);
  }
  /** Everyone back to dormant (the island is rebuilt or left): full figures removed at once. */
  function reset() { for (const p of [...full]) { p.want = 'dormant'; drop(p); } for (const p of people) { p.tier = 'dormant'; p.want = 'dormant'; p.detour = null; } crowd.begin(); crowd.end(); }
  return { pop, people, update, reset, full, stats, festNow, get fest() { return fest; }, classify };
}
