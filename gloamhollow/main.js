// @ts-check
// Gloamhollow — a small cinematic platformer on the pixelcore engine.
// A lamplighter kid crosses a canyon of stone thorns at night. Gloamlings climb out of the dark; a spark bolt or
// lantern light undoes them; one touch undoes you. Kindle the lanterns (they are the checkpoints), light the beacon.
//   move: arrows / A D · jump: Z / Space · spark: X / J · climb: up / down on the ladder     ?demo=1 plays itself
import {
  createApp, Z, clamp, makeStyle, font, FONT_UI, FONT_BOLD, scaleFont,
  createParticles, createTilemap, createMoverWorld, createPlatformer, createPilot, createRide, createVirtualInput, createCamera,
  createHero, createPlan, GAITS, createWind, createLife, bridgeLife, createCollider, defineEmitters,
  createBlades, createHanger, createLamp, createAmbience, createCloudDrift, boxesOverlap,
} from './engine/pixelcore.js';
import { makeLevel, makeRoute } from './level.js';
import { FRAME, S, px, STACK, ENV, bake, ROCK, LICHEN, WARM, SHADE, BOLT, EYE, SKIN, COAT, LEGS, HAIR, SCARF, STAR, LAMP_COLOR, BOLT_COLOR } from './art.js';

// ---- the hero: a body plan with game states, a face and a scarf ----------------------------------------------------
let groundUnder = (/** @type {number} */ _x, /** @type {number} */ _y) => NaN;
const HERO = createHero({ H: 28, skin: SKIN, top: COAT, legs: LEGS, hair: HAIR, brow: 0x3a2a30, outline: ROCK[0], head: 0.33, z: Z.ACTOR,
  name: 'hero', face: true, cloth: { joint: 'neck', ramp: SCARF, n: 7 }, ground: (x, y) => groundUnder(x, y) });

// ---- a gloamling: a squat body that walks on its long forelimbs; dark hide, two lit eyes ------------------------------
const GLOAM = createPlan({
  outline: SHADE[0], name: 'gloamling', z: Z.ACTOR + 0.004,
  body: { ramp: SHADE, v: 13, ru: 11, rv: 8, across: 1.2, tilt: 0.3 },
  head: { ramp: SHADE, u: 10, v: 3, ru: 7, rv: 6, across: 1.2 },
  eyes: { u: 3.5, v: 1.5, spread: 4, w: 3, h: 2, color: EYE, emis: 255, emisGI: 0 },
  limbs: [
    { kind: 'leg', ramp: SHADE, at: [-6, -4, 7], len: [7, 7], bend: 1, r: [4, 3, 2], foot: [5, 2], home: 3 },
    { kind: 'leg', ramp: SHADE, at: [7, -1, 7], len: [10, 10], bend: -1, r: [3, 2, 1.6], foot: [4, 1.6], home: 3 },
  ],
  gait: { table: GAITS.walk, stance: 0.6, halfStride: 6, lift: 4, bob: 1 },
  parts: { spine: { ramp: SHADE, dim: 1 } },
  add(/** @type {any} */ fig, /** @type {any} */ J, /** @type {string} */ layer) {   // a row of thorns down its back
    if (layer !== 'back') return;
    for (let i = 0; i < 4; i++) fig.capsule(J.bodyU - 8 + i * 5, J.bodyV + 5, J.bodyU - 12 + i * 5, J.bodyV + 13 - i, 2, 0.6, fig.part.spine);
  },
});
const GLOAM_FEEL = { BODY_W: 12, BODY_H: 14, RUN_MAX: 50, RUN_ACCEL: 380, RUN_DECEL: 600, JUMP_SPEED: 250 };

const S_BOLT = makeStyle({ z: Z.ACTOR - 0.01, occ: 0, emis: 255, emisGI: null, outline: null, shade: 'flat' });
const S_DECK = makeStyle({ z: Z.PROP, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'bevel' });
const S_RUNE = makeStyle({ z: Z.PROP, occ: 0, emis: 200, emisGI: null, outline: null, shade: 'flat' });
const BIG = scaleFont(FONT_BOLD, 2);
const TEXT = 0xcfe0e0, DIM = 0x7c96a0, GOLD = 0xffd9a0;

/** @param {any} app */
function gameScene(app) {
  const W = app.width, H = app.height, seed = app.seed, demo = !!app.param('demo', false);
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
  const ZAP = ps.define({ burst: 6, angle: -90, spread: 360, speed: [30, 110], life: [0.15, 0.4], gravity: 200, drag: 2, size: [1.4, 1], colors: [BOLT[3], BOLT[2], BOLT[1]], alpha: [1, 0.9, 0], emissive: [1, 0.4], blend: 'add' });
  const col = createCollider({ tilemap: createTilemap(L.grid, { walls: false }) });
  const life = createLife({ wind, particles: ps, events: app.events, collider: col, emit, view: [W, H], seed });
  for (const [a, b, g] of L.segs) {                                  // grass on the long runs, clear of the pit edges
    if (g < 0 || b - a < 12) continue;
    life.add(createBlades({ x: a * 8 + 10, y: g * 8, w: (b - a) * 8 - 20, colors: LICHEN.slice(2, 7), preset: 'grass', seed: seed + a }));
  }
  const lanterns = L.lanterns.map((q, i) => life.add(createHanger({ x: q.x + 9, y: q.y - 44, len: 8, preset: 'lantern',
    colors: [ROCK[2], ROCK[5], ROCK[8], WARM[2]],
    light: { color: LAMP_COLOR, radius: px(130), intensity: 1.35, model: 'flame', lit: false, important: true, name: 'lantern' + i } })));
  const beacon = life.add(createLamp({ x: L.beacon.x, y: L.beacon.y - 36, color: LAMP_COLOR, intensity: 2.4, radius: px(230), model: 'flame',
    lit: false, flame: true, colors: [WARM[0], WARM[1], WARM[3], WARM[4]], important: true, name: 'beacon' }));
  const amb = life.add(createAmbience(ps, [
    ...lanterns.map((k) => ({ source: 'light', lamp: k.lamp, emit: 'motes', colors: [WARM[3], WARM[2]], rate: 3 })),
    { source: 'light', lamp: beacon, emit: 'embers', colors: [WARM[4], WARM[2], WARM[1]], rate: 9 }], { seed }));
  life.add(createCloudDrift({ x: 0, y: Math.round(H * 0.1), w: W * 2, h: Math.round(H * 0.3), count: 10, speed: S.len(5), kind: 'wisp', size: [px(40), px(90)],
    colors: [ROCK[4], ROCK[5], ROCK[6]], plane: STACK.planes[1], seed }));
  life.add(createCloudDrift({ x: 0, y: Math.round(H * 0.42), w: W * 3, h: Math.round(H * 0.4), count: 14, speed: -S.len(7), kind: 'wisp', size: [px(50), px(120)],
    colors: [ROCK[5], ROCK[6], ROCK[7]], plane: STACK.planes[0], seed: seed + 2 }));
  life.add(createAmbience(ps, [{ source: 'view', emit: 'spores', colors: [LICHEN[6], BOLT[1]], rate: 5 }], { seed: seed + 3 }));
  const bridge = bridgeLife(app.events, life, {
    land: { burst: ['dust', 5, -90], disturb: [px(10), S.len(60)] }, jump: { burst: ['dust', 3, -90] },
    'lamp:lit': { burst: ['sparks', 10, -90], puff: [px(30), S.len(50), 0.4] },
  });

  // ---- game state ----------------------------------------------------------------------------------------------
  /** @type {{ ctl: any, vi: any, age: number, phase: number, leaper: boolean, hop: number }[]} */
  const gloams = [];
  const rifts = L.rifts.map((q) => ({ ...q, left: q.n, cd: 0, tell: 0 }));
  const bolts = /** @type {{ x: number, y: number, vx: number, life: number }[]} */ ([]);
  const G = { tick: 0, dead: 0, deaths: 0, banished: 0, lit: 0, cp: { x: L.spawn.x, y: L.spawn.y }, fireCd: 0, flash: 0, won: 0, moved: 0, intro: 0 };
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
    ps.burst(POOF, b.x + 5, b.y + 5, 12); ps.burst(burnt ? emit.sparks : ZAP, b.x + 5, b.y + 5, 6);
    app.audio.play('hit', { x: b.x, y: b.y, gain: 0.7 });
    world.removeActor(b); gloams.splice(gloams.indexOf(g), 1); G.banished++;
  }
  function die() {
    if (G.dead || G.won) return;
    G.dead = 70; G.deaths++; bolts.length = 0;
    ps.burst(POOF, hero.anim.x, hero.anim.y - 12, 16); ps.burst(ZAP, hero.anim.x, hero.anim.y - 12, 8);
    app.audio.play('death', { x: hero.anim.x, y: hero.anim.y });
  }
  function respawn() {
    while (gloams.length) world.removeActor(/** @type {any} */ (gloams.pop()).ctl.body);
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
      if (demo) for (const g of gloams) { const dx = g.ctl.anim.x - A.x; if (dx * A.facing > 0 && Math.abs(dx) < 130 && Math.abs(g.ctl.anim.y - A.y) < 22) fire = true; }
      if (fire && G.fireCd <= 0 && !G.won && A.state !== 'climb') {
        bolts.push({ x: A.x + A.facing * 9, y: A.y - 11, vx: A.facing * 300, life: 0.7 });
        G.fireCd = 0.28; G.flash = 4; app.audio.play('blip', { x: A.x, y: A.y, gain: 0.6 });
      }
    }
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i]; b.x += b.vx * dt; b.life -= dt;
      bbox.x = b.x - 4; bbox.y = b.y - 2; bbox.h = 12;
      let hit = b.life <= 0 || col.solidAt(b.x, b.y);
      for (const g of gloams) if (!hit && g.age > 20 && boxesOverlap(bbox, g.ctl.body, 1)) { undo(g, false); hit = true; }
      if (hit) { if (b.life > 0) ps.burst(ZAP, b.x, b.y, 5); bolts.splice(i, 1); }
    }

    // rifts: two eyes open in the dark ahead of the hero, then a gloamling climbs out
    const hx = hero.anim.x;
    for (const r of rifts) {
      if (r.cd > 0) r.cd -= dt;
      if (r.tell > 0) {
        if (--r.tell === 0) {
          const leaper = (r.left + r.x) % 3 === 0;
          const ctl = createPlatformer(world, r.x - 6, r.y - 14, { feel: { ...GLOAM_FEEL, RUN_MAX: leaper ? 68 : 50 } });
          gloams.push({ ctl, vi: createVirtualInput(['left', 'right', 'up', 'down', 'jump']), age: 0, phase: 0, leaper, hop: 0 });
          r.left--; r.cd = 1.5;
        }
      } else if (!G.dead && !G.won && r.left > 0 && r.cd <= 0 && gloams.length < 4 && hx > r.x - 170 && hx < r.x - 30 && !lampLit(r.x, r.y)) r.tell = 40;
    }
    for (let i = gloams.length - 1; i >= 0; i--) {
      const g = gloams[i], a = g.ctl.anim, vi = g.vi; g.age++;
      const dx = hx - a.x, dir = G.dead || g.age < 30 ? 0 : Math.sign(dx);
      vi.set('left', dir < 0); vi.set('right', dir > 0);
      const blocked = dir !== 0 && (dir > 0 ? g.ctl.body.wallR : g.ctl.body.wallL);
      if (g.hop > 0) g.hop--;
      const leap = g.leaper && a.grounded && g.hop === 0 && Math.abs(dx) < 56 && Math.abs(dx) > 20;
      if (leap) g.hop = 70;
      vi.set('jump', !!blocked || leap || (a.vy < 0 && vi.down('jump')));
      vi.update(); g.ctl.update(dt, vi);
      if (a.grounded) g.phase = (g.phase + Math.abs(a.vx) * dt / 24) % 1;
      if (g.ctl.body.y > L.worldH + 24) { world.removeActor(g.ctl.body); gloams.splice(i, 1); continue; }
      if (g.age > 30 && lampLit(a.x, a.y)) { undo(g, true); continue; }
      if (!G.dead && !G.won && g.age > 30 && boxesOverlap(hbox, g.ctl.body, -2)) die();
    }
    if (G.won === 2) while (gloams.length) undo(gloams[0], true);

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
      for (const g of gloams) {                                      // one rig, posed per creature
        const a = g.ctl.anim, p = GLOAM.pose, rise = clamp(g.age / 30, 0, 1);
        p.mode = a.grounded && Math.abs(a.vx) > 4 ? 'walk' : 'stand'; p.stride = g.phase; p.turn = a.facing;
        p.crouch = a.grounded ? 1 - rise : 0.4; p.sy = 0.3 + 0.7 * rise; p.breath = Math.sin(t * 5 + g.age) * 0.5;
        GLOAM.build(); GLOAM.draw(r, Math.round(a.x), Math.round(a.y));
      }
      b.style(S_DECK); b.rect(deck.x, deck.y, L.deck.w, L.deck.h, ROCK[10]); b.rect(deck.x + 2, deck.y + L.deck.h, L.deck.w - 4, 2, ROCK[6]);
      b.style(S_RUNE); b.rect(deck.x + 6, deck.y + L.deck.h + 2, L.deck.w - 12, 1, BOLT[1]);
      r.addLight({ x: deck.x + L.deck.w / 2, y: deck.y + 10, color: BOLT_COLOR, intensity: 0.7, radius: px(50), kind: 'plain' });
      if (!G.dead) {                                                 // the lamplighter carries a little light of their own
        HERO.draw(r);
        r.addLight({ x: hero.anim.x, y: hero.anim.y - 18, color: [0.85, 0.92, 1], intensity: 0.3, radius: px(44), kind: 'spark' });
      }
      life.draw(b, 1);
      for (const q of bolts) {                                       // a bolt is a light, not a sprite
        const d = Math.sign(q.vx), x = Math.round(q.x), y = Math.round(q.y);
        b.style(S_BOLT); b.rect(x - 3, y - 1, 6, 2, BOLT[3]); b.rect(x - d * 7 - 2, y - 1, 4, 1, BOLT[1]);
        r.addLight({ x, y, color: BOLT_COLOR, intensity: 1.3, radius: px(56), kind: 'point', gi: 0.5 });
      }
      if (G.flash > 0 && !G.dead) r.addLight({ x: hero.anim.x + hero.anim.facing * 10, y: hero.anim.y - 11, color: BOLT_COLOR, intensity: 1.6, radius: px(60), kind: 'point', gi: 0 });
      ps.drawInto(b, fx, amb.styles);
      fx.style({ blend: 'alpha', lit: false, z: 0 });
      for (const q of rifts) if (q.tell > 0 && (q.tell > 26 || q.tell % 6 < 4)) {   // the tell: eyes in the dark
        fx.rect(q.x - 3, q.y - 7, 2, 2, EYE, 1); fx.rect(q.x + 2, q.y - 7, 2, 2, EYE, 1);
      }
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
