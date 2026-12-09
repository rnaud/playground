// @ts-check
// Gloamhollow — a small cinematic platformer on the pixelcore engine.
// A lamplighter kid crosses a canyon of stone thorns at night. Gloamlings climb out of the dark; a spark bolt or
// lantern light undoes them; one touch undoes you. Kindle the lanterns (they are the checkpoints), light the beacon.
//   move: arrows / A D · jump: Z / Space · spark: X / J · climb: up / down on the ladder     ?demo=1 plays itself
import {
  createApp, Z, clamp, makeStyle, font, FONT_UI, FONT_BOLD, scaleFont,
  createParticles, createTilemap, createMoverWorld, createPlatformer, createPilot, createRide, createVirtualInput, createCamera,
  createHero, createWind, createLife, bridgeLife, createCollider, defineEmitters,
  createBlades, createHanger, materialId, liveStyle, createLamp, createAmbience, createPainted, boxesOverlap,
} from './engine/pixelcore.js';
import { makeLevel, makeRoute } from './level.js';
import { drawSprite } from './sprites.js';
import { ART, MIST, mistArt, RIFT, FRAME, S, px, STACK, ENV, bake, ROCK, LICHEN, WARM, SHADE, BOLT, EYE, SKIN, COAT, LEGS, HAIR, SCARF, STAR, LAMP_COLOR, BOLT_COLOR } from './art.js';

// ---- the hero: a body plan with game states, a face and a scarf ----------------------------------------------------
let groundUnder = (/** @type {number} */ _x, /** @type {number} */ _y) => NaN;
const HERO = createHero({ H: 28, skin: SKIN, top: COAT, legs: LEGS, hair: HAIR, brow: 0x3a2a30, outline: ROCK[0], head: 0.33, z: Z.ACTOR,
  name: 'hero', face: true, cloth: { joint: 'neck', ramp: SCARF, n: 7 }, ground: (x, y) => groundUnder(x, y) });

// ---- a gloamling: painted frames (art/raw/gloam*.jpg); its body for the mover --------------------------------------
const GLOAM_FEEL = { BODY_W: 12, BODY_H: 14, RUN_MAX: 50, RUN_ACCEL: 380, RUN_DECEL: 600, JUMP_SPEED: 250 };

// how a gloamling is animated: poses are HELD for 4 ticks (15 a second, like hand-drawn frames) while it moves every tick
const POOL = 56, RISE = 40, FORM = 14, MELT = 46, HOLD_TICKS = 4, TAU = Math.PI * 2;
const S_EYE = makeStyle({ z: Z.ACTOR, occ: 0, emis: 255, emisGI: 0, outline: null, shade: 'flat' });
// the painted actors: lit like everything else through their drawn normals (sprites.js), no extra outline.
// receive 0.15: the painted figures already carry their light and shade, so the key, the bounce and the lamps only add
// that share on top of the fill. At 0.25 a lantern a few px over the kid's head still drove every pale px (hair, skin,
// scarf) past the clamp into one flat peach. The normals and lights.normal 0.75 (art.js) put what light they get on
// the side that faces it, so the hair stays white on the far side of a lamp
const ACTOR_MAT = materialId({ receive: 0.15 });
const S_SPRITE = makeStyle({ z: Z.ACTOR, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat', mat: ACTOR_MAT });
const S_GSPRITE = makeStyle({ z: Z.ACTOR + 0.004, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat', mat: ACTOR_MAT });
/** which painted frame the lamplighter shows @param {any} A anim @param {number} tick @param {number} flash @returns {[any, number]} */
// the scarf end of the standing kid in the night breeze: a slow wave runs down it, gusting; 0 at the shoulder, up to
// 1–2 px at the tip, always away from the body (a fast wave combed it into fingers) (sprites.js drawSprite sway)
let swayT = 0;
const SWAY = (/** @type {number} */ row) => {
  const gust = 0.55 + 0.45 * Math.sin(swayT * 0.6) * Math.sin(swayT * 0.23 + 1);
  return Math.round(Math.min(1, row / 8) * gust * (0.75 + 0.75 * Math.sin(swayT * 2.2 - row * 0.16)));   // a slow wave: rows move together
};
function heroFrame(A, tick, flash) {
  if (A.state === 'climb') return [ART.hero_climb, Math.floor(A.y / 5) % 4];          // back view; hand over hand as it climbs
  if (A.state === 'jump') return [ART.hero_acts, 2];
  if (A.state === 'fall') return [ART.hero_acts, 3];
  if (flash > 0) return [ART.hero_acts, 4];
  if (A.grounded && A.landTick >= 0 && A.tick - A.landTick < 6 && A.fall > 24) return [ART.hero_hurt, 0];   // a landing squash after a real drop
  if (A.state === 'run') return [ART.hero_run8, Math.floor(Math.abs(A.x) / 5) % 8];  // 8 frames; the stride follows the ground covered
  return [ART.hero_acts, tick % 300 > 270 ? 1 : 0];                                    // idle; now and then a look up
}
// the painted lantern (props sheet), hung from the swinging kit: its glass panes swap to the lamp's warm tones and glow
// when it is lit; the iron stays dark against them
const LANTERN_F = ART.lantern.frames[0], S_LANTERN = makeStyle({ z: Z.PROP - 0.02, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat' });
const S_PANE = makeStyle({ z: Z.PROP - 0.021, occ: 0, emis: 230, emisGI: null, outline: null, shade: 'flat' });
const GLASS = (() => {                                             // the commonest colour of the cage body = the glass
  const n = new Map(), r = ART.lantern.runs[0][0];
  for (let k = 0; k < r.length; k += 4) if (r[k + 1] > -LANTERN_F.ay + 6) n.set(r[k + 3], (n.get(r[k + 3]) || 0) + r[k + 2]);
  return [...n].sort((a, b) => b[1] - a[1])[0][0];
})();
/** @param {any} b @param {number} x top centre @param {number} y @param {number} ang swing @param {boolean} lit */
function drawLantern(b, x, y, ang, lit) {
  const r = ART.lantern.runs[0][0], f = LANTERN_F, ax = Math.round(x - f.w / 2) + f.ax, ay = Math.round(y) + f.ay, lean = Math.round(ang * f.h * 0.4);
  for (let k = 0; k < r.length; k += 4) {
    const dy = r[k + 1], row = dy + f.ay, sx = ax + r[k] + Math.round(lean * row / f.h), sy = ay + dy;
    if (lit && r[k + 3] === GLASS && row > 5) { b.style(S_PANE); for (let i = 0; i < r[k + 2]; i++) b.pixel(sx + i, sy, row > 7 && row < 11 ? WARM[3] : WARM[2]); }
    else { b.style(S_LANTERN); b.rect(sx, sy, r[k + 2], 1, r[k + 3]); }
  }
}
/** the lit eye, where the painting put it (slice.py finds the pink) @param {any} b @param {any} f frame @param {number} x
 * @param {number} y @param {boolean} flip @param {number} drop */
function gloamEye(b, f, x, y, flip, drop) {
  if (f.ex === undefined) return;
  const ex = flip ? f.ax - f.ex : f.ex - f.ax, ey = f.ey - f.ay + 1 + drop;
  b.style(S_EYE); b.rect(x + ex - 1, y + ey, 2, 1, EYE);
}
const S_BOLT = makeStyle({ z: Z.ACTOR - 0.01, occ: 0, emis: 255, emisGI: null, outline: null, shade: 'flat' });
const S_DECK = makeStyle({ z: Z.PROP, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat' });
const S_RUNE = makeStyle({ z: Z.PROP, occ: 0, emis: 200, emisGI: null, outline: null, shade: 'flat' });
// a live rift: a seam of violet light in the ground that breathes (its own glow swings; the light it casts stays a
// constant dim level, so the ground round it does not flicker)
const S_RIFT = liveStyle({ z: Z.SURFACE - 0.004, occ: 0, emis: 0, emisGI: 40, outline: null, shade: 'flat' });
const BIG = scaleFont(FONT_BOLD, 2);
const TEXT = 0xcfe0e0, DIM = 0x7c96a0, GOLD = 0xffd9a0;

/** @param {any} app */
function gameScene(app) {
  const W = app.width, H = app.height, seed = app.seed, demo = !!app.param('demo', false), calm = +app.param('calm', 0);   // ?calm=N: the autopilot lets a gloamling live N ticks (to watch it move)
  const L = makeLevel(), B = bake(L, seed, [W, H]);
  const map = createTilemap(L.grid), world = createMoverWorld(map);
  const hero = createPlatformer(world, L.spawn.x - 4, L.spawn.y - 16, { feel: { RUN_MAX: 100, RUN_ACCEL: 900 }, onEvent: (type, e) => { app.events.emit(type, e); sound(type, e); } });
  const deck = createRide(world, { path: L.deck.path, w: L.deck.w, h: L.deck.h, speed: 34, wait: 0.7, start: 'board', bob: { amp: 1, period: 2.8 }, dip: 2 });
  const ROUTE = makeRoute(deck);
  let pilot = createPilot(hero, ROUTE);
  const cam = createCamera({ viewW: W, viewH: H, seed });
  groundUnder = (x, y) => { const g = map.groundBelow(Math.round(x), Math.round(y) - 2); return typeof g === 'number' ? g : NaN; };

  // one life manager: one wind, particles, the kits that sway and glow
  const wind = createWind({ x: S.len(10), gust: S.len(16), seed });
  const ps = createParticles({ capacity: 512, seed });
  const emit = defineEmitters(ps, { dust: { colors: [ROCK[11], ROCK[8]] }, sparks: { colors: [WARM[4], WARM[3], WARM[1]] } });
  const POOF = ps.define({ burst: 10, angle: -90, spread: 360, speed: [14, 50], life: [0.35, 0.8], gravity: -30, drag: 3, size: [2.4, 1], colors: [SHADE[4], SHADE[2], SHADE[1]], alpha: [0.95, 0.7, 0] });
  const WISP = ps.define({ burst: 1, angle: -90, spread: 70, speed: [6, 20], life: [0.4, 0.9], gravity: -22, drag: 2, wind: 1, size: [2.2, 1], colors: [SHADE[3], SHADE[2], SHADE[1]], alpha: [0.85, 0.5, 0] });
  const ZAP = ps.define({ burst: 6, angle: -90, spread: 360, speed: [30, 110], life: [0.15, 0.4], gravity: 200, drag: 2, size: [1.4, 1], colors: [BOLT[3], BOLT[2], BOLT[1]], alpha: [1, 0.9, 0], emissive: [1, 0.4], blend: 'add' });
  const col = createCollider({ tilemap: createTilemap(L.grid, { walls: false }) });
  const life = createLife({ wind, particles: ps, events: app.events, collider: col, emit, view: [W, H], seed });
  for (const [a, b, g] of L.segs) {                                  // grass on the long runs, clear of the pit edges
    if (g < 0 || b - a < 12) continue;
    life.add(createBlades({ x: a * 8 + 10, y: g * 8, w: (b - a) * 8 - 20, colors: LICHEN.slice(2, 7), preset: 'grass', seed: seed + a }));
  }
  const lanterns = L.lanterns.map((q, i) => { const k = life.add(createHanger({ x: q.x + 9, y: q.y - 44, len: 8, preset: 'lantern',
    colors: [ROCK[2], ROCK[5], ROCK[8], WARM[2]], bob: { w: LANTERN_F.w, h: LANTERN_F.h, draw: (b, x, y, ang) => drawLantern(b, x, y, ang, k.lit) },
    light: { color: LAMP_COLOR, radius: px(130), intensity: 1.35, model: 'flame', lit: false, important: true, name: 'lantern' + i } })); return k; });
  const beacon = life.add(createLamp({ x: L.beacon.x, y: L.beacon.y - 36, color: LAMP_COLOR, intensity: 2.4, radius: px(230), model: 'flame',
    lit: false, flame: true, colors: [WARM[0], WARM[1], WARM[3], WARM[4]], important: true, name: 'beacon' }));
  const amb = life.add(createAmbience(ps, [
    ...lanterns.map((k) => ({ source: 'light', lamp: k.lamp, emit: 'motes', colors: [WARM[3], WARM[2]], rate: 3 })),
    { source: 'light', lamp: beacon, emit: 'embers', colors: [WARM[4], WARM[2], WARM[1]], rate: 9 }], { seed }));
  // (no drifting wisps over the sky: the painting has its own clouds, and the engine's thin wisps read as stray lines)
  // painted mist drifting through the mid layer at the foot of the formations (art/prompts/mist.txt): each bank moves in
  // whole px inside the baked layer, so it is lit, hazed and fogged as the layer is, and wraps round its width
  const MID = B.baked.buffers.mid, mists = MIST.frames.map((f, i) => {
    const k = life.add(createPainted({ layer: MID, name: 'mid', art: mistArt(i, STACK.planes[0].z - 0.006), plane: STACK.planes[0], x: 0, y: 0 }));
    return { k, w: f.w, x0: (i + 0.3) * (MID.w + f.w) / MIST.frames.length, y: Math.round(MID.h * (0.46 + 0.07 * (i % 3))), v: S.len(2.5 + 1.5 * (i % 2)) * (i % 2 ? -1 : 1) };
  });
  const driftMist = (/** @type {number} */ t) => {
    for (const m of mists) { const span = MID.w + m.w, x = ((m.x0 + m.v * t) % span + span) % span - m.w / 2; m.k.moveTo(Math.round(x), m.y); }
  };
  driftMist(0);
  life.add(createAmbience(ps, [{ source: 'view', emit: 'spores', colors: [LICHEN[6], BOLT[1]], rate: 5 }], { seed: seed + 3 }));
  const bridge = bridgeLife(app.events, life, {
    land: { burst: ['dust', 5, -90], disturb: [px(10), S.len(60)] }, jump: { burst: ['dust', 3, -90] },
    'lamp:lit': { burst: ['sparks', 10, -90], puff: [px(30), S.len(50), 0.4] },
  });

  // ---- game state ----------------------------------------------------------------------------------------------
  /** @type {{ ctl: any, vi: any, age: number, lope: number, leaper: boolean, hop: number, wind: number, sq: number, air: boolean, seed: number, base: number }[]} */
  const gloams = [];
  const rifts = L.rifts.map((q) => ({ ...q, left: q.n, cd: 0, tell: 0 }));
  const melts = /** @type {{ x: number, y: number, t: number, face: number, seed: number }[]} */ ([]);
  const bolts = /** @type {{ x: number, y: number, vx: number, life: number }[]} */ ([]);
  const G = { tick: 0, dead: 0, fell: 0, dx: 0, dy: 0, dface: 1, deaths: 0, banished: 0, lit: 0, cp: { x: L.spawn.x, y: L.spawn.y }, fireCd: 0, flash: 0, won: 0, moved: 0, intro: 0 };
  const focus = { x: 0, y: 0, w: 8, h: 30, vx: 0, onGround: true };
  const aim = () => { focus.x = hero.body.x; focus.y = hero.body.y - 14; focus.vx = hero.vx; focus.onGround = hero.grounded; return focus; };
  const hbox = { x: 0, y: 0, w: 0, h: 0 }, bbox = { x: 0, y: 0, w: 8, h: 4 };

  /** @param {string} type @param {any} e */
  function sound(type, e) {
    if (type === 'jump') app.audio.play('jump', e);
    else if (type === 'land') app.audio.play(e.hard ? 'land_hard' : 'land', e);
  }
  const lampLit = (/** @type {number} */ x, /** @type {number} */ y) => {
    for (let i = 0; i < lanterns.length; i++)
      if (lanterns[i].lamp.lit && Math.abs(L.lanterns[i].x - x) < px(72) && Math.abs(L.lanterns[i].y - y) < px(90)) return true;
    return beacon.lit;
  };
  /** @param {any} g @param {boolean} burnt */
  function undo(g, burnt) {
    const b = g.ctl.body;
    ps.burst(POOF, b.x + 6, b.y + 4, 5); ps.burst(burnt ? emit.sparks : ZAP, b.x + 6, b.y + 6, 6);
    melts.push({ x: g.ctl.anim.x, y: groundUnder(g.ctl.anim.x, g.ctl.anim.y - 4) || g.ctl.anim.y, t: 0, face: g.ctl.anim.facing, seed: g.seed });   // it loses its shape and runs back into the ground
    app.audio.play('hit', { x: b.x, y: b.y, gain: 0.7 });
    world.removeActor(b); gloams.splice(gloams.indexOf(g), 1); G.banished++;
  }
  function die() {
    if (G.dead || G.won) return;
    G.dead = 70; G.deaths++; bolts.length = 0;
    G.fell = hero.body.y > L.worldH ? 1 : 0; G.dx = hero.anim.x; G.dy = hero.anim.y; G.dface = hero.anim.facing;
    ps.burst(ZAP, hero.anim.x, hero.anim.y - 12, 8);
    app.audio.play('death', { x: hero.anim.x, y: hero.anim.y });
  }
  function respawn() {
    while (gloams.length) world.removeActor(/** @type {any} */ (gloams.pop()).ctl.body);
    melts.length = 0;
    for (const r of rifts) { r.cd = 0; r.tell = 0; if (!lampLit(r.x, r.y)) r.left = r.n; }
    hero.body.x = G.cp.x - 4; hero.body.y = G.cp.y - 16; hero.vx = hero.vy = 0;
    HERO.reset(G.cp.x, G.cp.y, 1); cam.snap(aim());
    if (demo) pilot = createPilot(hero, ROUTE.filter((q) => (/** @type {any} */ (q).to ?? /** @type {any} */ (q).x ?? /** @type {any} */ (q).at) > G.cp.x + 20));
  }

  /** @param {number} dt @param {any} input */
  function step(dt, input) {
    G.tick++; G.intro++;
    world.update(dt); deck.update(dt);
    if (G.dead) {
      if (G.dead === 18 && !G.fell) ps.burst(ZAP, G.dx, G.dy - 6, 10);   // the last of them goes up as motes of light
      if (--G.dead === 0) respawn();
    } else {
      // the autopilot stands its ground while something is close: it turns to face it and lets the bolts work
      let threat = 0;
      if (demo && hero.grounded) {
        for (const g of gloams) { const dx = g.ctl.anim.x - hero.anim.x; if (Math.abs(dx) < 96 && Math.abs(g.ctl.anim.y - hero.anim.y) < 30) threat = Math.sign(dx) || 1; }
        for (const r of rifts) if (r.tell > 0 && Math.abs(r.x - hero.anim.x) < 96 && Math.abs(r.y - hero.anim.y) < 30) threat = Math.sign(r.x - hero.anim.x) || 1;
      }
      if (threat) { HOLD.set('right', threat > 0 && hero.anim.facing < 0); HOLD.set('left', threat < 0 && hero.anim.facing > 0); HOLD.update(); }
      else if (demo) pilot.update(dt);
      const inp = threat ? HOLD : demo ? pilot.input : input;
      if (G.won) { IDLE.update(); hero.update(dt, IDLE); } else hero.update(dt, inp);
      const A = hero.anim;
      if (Math.abs(A.vx) > 5) G.moved++;
      HERO.update(dt, A, wind.sample);
      life.actor(aim(), hero.vx, hero.vy);
      hbox.x = hero.body.x + 1; hbox.y = hero.body.y; hbox.w = hero.body.w - 2; hbox.h = hero.body.h;
      if (hero.body.y > L.worldH + 24) die();

      // lanterns: walk under one and it catches; it is the new checkpoint and it clears the dark round it
      for (let i = 0; i < lanterns.length; i++) {
        const q = L.lanterns[i], k = lanterns[i].lamp;
        if (!k.lit && Math.abs(A.x - q.x) < 22 && Math.abs(A.y - q.y) < 40 && k.ignite()) {
          G.lit++; G.cp = { x: q.x - 12, y: q.y };
          app.audio.play('ignite', { x: q.x, y: q.y });
        }
      }
      if (!G.won && Math.abs(A.x - L.beacon.x) < 30 && Math.abs(A.y - L.beacon.y) < 40 && hero.grounded) {
        beacon.ignite(); G.won = 1; app.audio.play('ignite', { x: L.beacon.x, y: L.beacon.y }); app.audio.play('explosion', { gain: 0.4 });
        ps.burst(emit.sparks, L.beacon.x, L.beacon.y - 40, 24);
      } else if (G.won) G.won++;

      // the spark bolt
      G.fireCd -= dt; if (G.flash > 0) G.flash--;
      let fire = !demo && input && input.pressed('attack');
      if (demo) for (const g of gloams) { const dx = g.ctl.anim.x - A.x; if (g.age > calm && dx * A.facing > 0 && Math.abs(dx) < 130 && Math.abs(g.ctl.anim.y - A.y) < 22) fire = true; }
      if (fire && G.fireCd <= 0 && !G.won && A.state !== 'climb') {
        bolts.push({ x: A.x + A.facing * 12, y: A.y - 15, vx: A.facing * 300, life: 0.7 });
        G.fireCd = 0.28; G.flash = 4; app.audio.play('blip', { x: A.x, y: A.y, gain: 0.6 });
      }
    }
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i]; b.x += b.vx * dt; b.life -= dt;
      bbox.x = b.x - 4; bbox.y = b.y - 2; bbox.h = 12;
      let hit = b.life <= 0 || col.solidAt(b.x, b.y);
      for (const g of gloams) if (!hit && g.age > 26 && boxesOverlap(bbox, g.ctl.body, 1)) { undo(g, false); hit = true; }
      if (hit) { if (b.life > 0) ps.burst(ZAP, b.x, b.y, 5); bolts.splice(i, 1); }
    }

    // rifts: the dark pools on the ground ahead of the hero, wells up into a body, and the body finds its legs
    const hx = hero.anim.x;
    for (const r of rifts) {
      if (r.cd > 0) r.cd -= dt;
      if (r.tell > 0) {
        if (--r.tell === 0) {
          const leaper = (r.left + r.x) % 3 === 0, base = leaper ? 64 : 48;
          const ctl = createPlatformer(world, r.x - 6, r.y - 14, { feel: { ...GLOAM_FEEL, RUN_MAX: base } });
          gloams.push({ ctl, vi: createVirtualInput(['left', 'right', 'up', 'down', 'jump']), age: 0, lope: 0, leaper, hop: 0, wind: 0, sq: 0, air: false, seed: (r.x + r.left * 13) % 17, base });
          r.left--; r.cd = 1.7;
        }
      } else if (!G.dead && !G.won && r.left > 0 && r.cd <= 0 && gloams.length < 4 && hx > r.x - 170 && hx < r.x - 30 && !lampLit(r.x, r.y)) r.tell = POOL;
      if (r.left > 0 && r.tell === 0 && (G.tick + r.x) % 47 === 0 && !lampLit(r.x, r.y)) ps.burst(WISP, r.x + ((G.tick >> 3) % 9) - 4, r.y - 1, 1);   // it smokes
    }
    for (let i = gloams.length - 1; i >= 0; i--) {
      const g = gloams[i], a = g.ctl.anim, vi = g.vi; g.age++;
      const up = g.age > RISE + 8, dx = hx - a.x;
      let dir = G.dead || !up ? 0 : Math.sign(dx);
      // a lope, not a walk: it gathers, then surges. The surge is real speed, so the body lunges and checks as it comes
      g.lope += dt * (g.leaper ? 2.5 : 1.9);
      const surge = Math.max(0, Math.sin(g.lope * TAU));
      g.ctl.feel.RUN_MAX = g.base * (0.3 + 1.4 * surge);
      if (g.hop > 0) g.hop--;
      if (g.wind > 0) { dir = 0; g.wind--; }                           // coiled: it stops dead before it springs
      else if (g.leaper && up && a.grounded && g.hop === 0 && Math.abs(dx) < 60 && Math.abs(dx) > 22) { g.wind = 14; g.hop = 90; dir = 0; }
      const spring = g.leaper && g.wind === 0 && g.hop === 89;
      if (spring) dir = Math.sign(dx);
      vi.set('left', dir < 0); vi.set('right', dir > 0);
      const blocked = dir !== 0 && (dir > 0 ? g.ctl.body.wallR : g.ctl.body.wallL);
      if (spring) { g.ctl.feel.RUN_MAX = g.base * 2.1; g.ctl.vx = Math.sign(dx) * g.base * 2.1; }
      else if (!a.grounded && g.hop > 40) g.ctl.feel.RUN_MAX = g.base * 2.1;
      vi.set('jump', !!blocked || spring || (a.vy < 0 && vi.down('jump')));
      vi.update(); g.ctl.update(dt, vi);
      if (a.grounded && g.air) g.sq = 1;                               // it lands heavy and spreads
      g.air = !a.grounded; g.sq *= 0.86;
      if (up && g.age % 9 === 0 && Math.abs(a.vx) > 12) ps.burst(WISP, a.x - a.facing * 7, a.y - 9, 1);   // it sheds itself as it runs
      if (g.ctl.body.y > L.worldH + 24) { world.removeActor(g.ctl.body); gloams.splice(i, 1); continue; }
      if (g.age > 14 && lampLit(a.x, a.y)) { undo(g, true); continue; }
      if (!G.dead && !G.won && up && boxesOverlap(hbox, g.ctl.body, -2)) die();
    }
    for (let i = melts.length - 1; i >= 0; i--) {
      const m = melts[i]; m.t++;
      if (m.t % 5 === 0 && m.t < MELT - 8) ps.burst(WISP, m.x + ((m.t * 7 + m.seed) % 11) - 5, m.y - 10 + m.t * 0.3, 1);
      if (m.t >= MELT) melts.splice(i, 1);
    }
    if (G.won === 2) while (gloams.length) undo(gloams[0], true);

    driftMist(G.tick / 60);
    life.update(dt, cam);
    ps.update(dt, col, wind.sample);
    if (!G.dead) cam.update(dt, aim());
    if (G.won > 150 && input && (input.pressed('jump') || input.pressed('confirm'))) app.switchTo('game');
  }
  const HOLD = createVirtualInput(['left', 'right', 'up', 'down', 'jump']);
  const IDLE = createVirtualInput(['left', 'right', 'up', 'down', 'jump']);
  HERO.reset(hero.anim.x, hero.anim.y, 1);
  cam.setScene({ pxW: L.worldW, pxH: L.worldH }); cam.snap(aim());

  return {
    camera: cam,
    enter() {
      ENV.areas.length = 0;
      app.renderer?.setEnvironment(ENV);
      app.renderer?.preloadPalette('gloam');
      app.setLayers(B.baked);
      if (/** @type {any} */ (globalThis).__px) /** @type {any} */ (globalThis).__px.life = () => life.stats;
    },
    exit() { bridge.dispose(); },
    update(/** @type {number} */ dt) { step(dt, app.input); },
    render(/** @type {any} */ r) {
      const t = r.time, fx = r.fx, b = r.batch;
      life.draw(b, 0, r.camera);
      for (const q of rifts) {                                         // the seam of a rift that still holds gloamlings
        if (q.left <= 0 || lampLit(q.x, q.y)) continue;
        const k = 0.5 + 0.5 * Math.sin(t * 1.4 + q.x * 0.37), w = RIFT.seam;
        S_RIFT.emis = Math.round(60 + 120 * k + (q.tell > 0 ? 60 : 0)); b.style(S_RIFT);
        for (let i = 0; i < w.length; i += 3) b.rect(q.x + w[i], q.y + 1 + w[i + 1], w[i + 2], 1, i % 2 ? RIFT.hot : RIFT.glow);
      }
      for (const q of rifts) if (q.tell > 0) {                         // the dark gathering: the ink puddle, wobbling
        const hq = Math.floor((POOL - q.tell) / HOLD_TICKS);
        b.style(S_GSPRITE); drawSprite(b, ART.gloam_rise, 0, q.x, q.y + 1, false, { drop: hq % 2 ? 0 : 1, clip: q.y + 2 });
      }
      for (const m of melts) {                                         // undone: it recoils, sags and soaks away (5 held frames)
        const fi = Math.min(4, Math.floor(m.t / (MELT / 5))), GM = ART.gloam_melt, flip = m.face < 0;
        b.style(S_GSPRITE); drawSprite(b, GM, fi, Math.round(m.x), Math.round(m.y) + 1, flip);
        gloamEye(b, GM.frames[fi], Math.round(m.x), Math.round(m.y), flip, 0);
      }
      for (const g of gloams) {                                        // the painted beast, on held frames
        const a = g.ctl.anim, x = Math.round(a.x), y = Math.round(a.y);
        const hq = Math.floor(g.age / HOLD_TICKS) * HOLD_TICKS, face = hero.anim.x >= a.x ? 1 : -1, flip = (hq < RISE + 8 ? face : a.facing) < 0;
        if (hq < RISE + FORM) {                                        // it wells up out of its puddle: 6 painted frames
          const fi = Math.min(5, 1 + Math.floor((hq / (RISE + FORM)) * 5)), GR = ART.gloam_rise;
          b.style(S_GSPRITE); drawSprite(b, GR, fi, x, y + 1, flip); gloamEye(b, GR.frames[fi], x, y, flip, 0);
          continue;
        }
        // a lope from 4 held frames, coiled before a spring, stretched in the air
        const ph = Math.floor(g.lope * 15) / 15, moving = a.grounded && Math.abs(a.vx) > 6;
        const fi = g.wind > 0 ? 4 : !a.grounded ? 5 : moving ? Math.floor(ph * 4) % 4 : 0, GA = ART.gloam;
        b.style(S_GSPRITE); drawSprite(b, GA, fi, x, y + 1, flip, { drop: a.grounded && g.sq > 0.3 ? 1 : 0 });
        gloamEye(b, GA.frames[fi], x, y, flip, 0);
      }
      const SL = ART.slab.frames[0];                                 // the floating painted slab, its rune glowing underneath
      b.style(S_DECK); drawSprite(b, ART.slab, 0, deck.x + L.deck.w / 2 - SL.w / 2 + SL.ax, deck.y + SL.h - 1, false);
      b.style(S_RUNE); b.rect(deck.x + 4, deck.y + SL.h - 3, L.deck.w - 8, 1, BOLT[2]);
      r.addLight({ x: deck.x + L.deck.w / 2, y: deck.y + 10, color: BOLT_COLOR, intensity: 0.7, radius: px(50), kind: 'plain' });
      if (G.dead && G.fell === 0) {                                  // struck: thrown back, down, still, and gone into motes
        const t = 70 - G.dead, fi = t < 8 ? 1 : t < 16 ? 2 : t < 30 ? 3 : t < 52 ? 4 : 5;
        if (fi < 5 || t % 2 === 0) { b.style(S_SPRITE); drawSprite(b, ART.hero_hurt, fi, G.dx - G.dface * Math.min(8, t), G.dy + 1, G.dface < 0); }
      }
      if (!G.dead) {                                                 // the lamplighter carries a little light of their own
        const [HA, hi] = heroFrame(hero.anim, G.tick, G.flash);
        const rung = hero.anim.state === 'climb' ? L.ladders.find((d) => Math.abs(d.x + 4 - hero.anim.x) < 10) : null;   // on a ladder: on its centre line
        swayT = t;
        b.style(S_SPRITE); drawSprite(b, HA, hi, rung ? rung.x + 4 : hero.anim.x, hero.anim.y + 1, hero.anim.state !== 'climb' && hero.anim.facing < 0,
          HA === ART.hero_acts && hi <= 1 ? { sway: SWAY } : undefined);   // standing: the scarf end lifts in the breeze
        r.addLight({ x: hero.anim.x, y: hero.anim.y - 18, color: [0.85, 0.92, 1], intensity: 0.3, radius: px(44), kind: 'spark' });
      }
      life.draw(b, 1);
      for (const q of bolts) {                                       // a bolt is a light, not a sprite
        const d = Math.sign(q.vx), x = Math.round(q.x), y = Math.round(q.y);
        b.style(S_BOLT); b.rect(x - 3, y - 1, 6, 2, BOLT[3]); b.rect(x - d * 7 - 2, y - 1, 4, 1, BOLT[1]);
        r.addLight({ x, y, color: BOLT_COLOR, intensity: 0.85, radius: px(56), kind: 'point', gi: 0.4 });
      }
      if (G.flash > 0 && !G.dead) r.addLight({ x: hero.anim.x + hero.anim.facing * 10, y: hero.anim.y - 11, color: BOLT_COLOR, intensity: 1.05, radius: px(60), kind: 'point', gi: 0 });
      ps.drawInto(b, fx, amb.styles);
      fx.style({ blend: 'add', lit: false, z: 0.985 });                // star twinkle, in the sky layer's own px
      const sx = r.camera.x * (1 - STACK.depth.PARALLAX.SKY), sy = r.camera.y * (1 - STACK.depth.PARALLAX.SKY);
      for (let k = 0; k < B.stars.length; k += 2) if (((k * 7 + Math.floor(t * 3)) % 11) === 0) fx.rect(Math.floor(B.stars[k] + sx), Math.floor(B.stars[k + 1] + sy), 1, 1, STAR[2], 0.7);
      life.drawFx(fx); life.lights(r); life.areas(ENV);
    },
    drawUi(/** @type {any} */ ui) {
      const mid = W >> 1;
      for (let i = 0; i < lanterns.length; i++) {                      // lanterns kindled: four small panes
        const on = lanterns[i].lamp.lit; ui.rect(8 + i * 9, 8, 6, 8, on ? GOLD : 0x1a2634, 1); ui.rect(9 + i * 9, 6, 4, 2, 0x3a5060, 1);
      }
      if (G.intro < 600 && G.moved < 90) {
        const a = clamp(Math.min(G.intro / 40, (90 - G.moved) / 40), 0, 1);
        font.draw(ui, 'GLOAMHOLLOW', mid, 56, { font: BIG, color: TEXT, align: 'center', shadow: 0x05071a, alpha: a });
        if (a > 0.5) font.draw(ui, '← → MOVE · Z JUMP · X SPARK', mid, 82, { font: FONT_UI, color: DIM, align: 'center', shadow: 0x05071a });
        if (a > 0.5) font.draw(ui, 'KINDLE THE LANTERNS. LIGHT THE BEACON.', mid, 96, { font: FONT_UI, color: DIM, align: 'center', shadow: 0x05071a });
      }
      if (G.won > 90) {
        font.draw(ui, 'THE BEACON BURNS', mid, 60, { font: BIG, color: GOLD, align: 'center', shadow: 0x05071a });
        font.draw(ui, `GLOAMLINGS UNDONE ${G.banished} · FALLS ${G.deaths}`, mid, 86, { font: FONT_UI, color: TEXT, align: 'center', shadow: 0x05071a });
        if (G.won > 150) font.draw(ui, 'PRESS JUMP TO WALK IT AGAIN', mid, 100, { font: FONT_UI, color: DIM, align: 'center', shadow: 0x05071a });
      }
    },
    inspect() {
      return { x: Math.round(hero.anim.x), y: Math.round(hero.anim.y), state: hero.anim.state, dead: G.dead, deaths: G.deaths, lit: G.lit,
        banished: G.banished, gloams: gloams.length, won: G.won > 0, done: pilot.done, step: pilot.index, stuck: !!pilot.stuck,
        pilot: demo ? pilot.report() : null, life: { ...life.stats } };
    },
    boxes() { const a = hero.anim; return G.dead ? [] : [{ name: 'hero', role: 'hero', state: HERO.states.state, x: a.x - 8, y: a.y - 32, w: 16, h: 34 }]; },
  };
}

const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('view'));
const app = await createApp({
  canvas, ...FRAME, seed: 7,
  scenes: { game: gameScene }, initial: 'game',
  input: { preset: 'platformer' },
  rendererOptions: { depth: STACK.depth },
  audio: { manifest: {}, storageKey: 'gloamhollow.audio' },
});
app.start();
canvas.focus();
