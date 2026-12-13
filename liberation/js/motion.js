// The upper and lower sheets meet at the belt. Frame offsets affect paint only.
import { S, spr } from './assets.js?v=11';
import { G } from './world.js?v=11';

export function body(sheet, key, legs, x, y, flip, hip, cut, opt = {}) {
  const dy = S.motion.f[legs].dy;
  spr('motion', legs, x + (flip ? -hip : hip), y, flip, opt);
  spr(sheet, key, x, y + dy + (opt.lift || 0), flip, { ...opt, crop: cut });
}

export function stepPose(p) {
  if (p.dead || p.veh || G.state !== 'play' || p.meleeT || p.throwT || p.downShot > 0) return null;
  if (!p.ground) return 'air' + Math.max(0, Math.min(8, Math.floor((p.vy + 6.75) / 1.5)));
  if (p.crouch) return 'low' + (Math.floor((p.lowDistance + 1e-6) / 4) % 8);
  if (p.land > 2) return 'land';
  if (p.land || p.turn) return 'plant';
  if (p.brake) return 'brake';
  if (p.moving) return 'run' + (Math.floor((p.distance + 1e-6) / 3.4) % 16);
  return null;
}

export function offset(p, legs) {
  return legs ? S.motion.f[p.ch + legs].dy + (p.crouch ? 11 : 0) : 0;
}

export function paintHero(p, sheet, key, legs) {
  const flip = p.face < 0;
  const opts = { white: p.inv > 0 ? 0.23 + Math.sin(p.inv * 0.24) * 0.15 : 0 };
  if (legs) {
    // The loose end of each armband follows the stride a little late.
    if (!p.crouch && !p.up && (p.moving || !p.ground)) {
      const c = G.ctx;
      const phase = (p.anim + p.id * 7) * .32;
      c.save();
      c.translate(Math.round(p.x - G.cam.x) + (flip ? 10 : -10), Math.round(p.y - G.cam.y) - 41 + offset(p, legs));
      if (flip) c.scale(-1, 1);
      c.rotate(.15 * Math.sin(phase) + p.vy * .026);
      spr('motion', p.ch === 'lucien' ? 'blue' : 'red', G.cam.x, G.cam.y, false, opts);
      c.restore();
    }
    const up = key.startsWith('up');
    const hip = p.crouch ? -2 : up ? -4 : -3;
    body(sheet, key, p.ch + legs, p.x, p.y, flip, hip, p.crouch ? 24 : 26, { ...opts, lift: p.crouch ? 11 : 0 });
  } else {
    const breath = !p.dead && !p.shootT && !p.throwT && !p.meleeT && G.state === 'play' && p.ground;
    if (breath && p.weapon !== 'smg') {
      // Keep the boots fixed while the shoulders rise on the inhale.
      const inhale = (p.anim + 17 * p.id) % 72 < 30;
      spr(sheet, key, p.x, p.y, flip, { ...opts, trim: S[sheet].f[key].h - 25 });
      spr(sheet, key, p.x, p.y - (inhale ? 1 : 0), flip, { ...opts, crop: inhale ? 24 : 25 });
    } else spr(sheet, key, p.x, p.y, flip, opts);
  }
}

// The soldier art faces left, while the new leg sheet faces right.
export function march(e, panic, white) {
  const left = (panic ? e.pdir : e.runFace || e.face) < 0;
  const frame = Math.floor((e.stride || 0) / (panic ? 2.7 : 3)) % 16;
  const legs = 'soldierrun' + frame;
  const dy = S.motion.f[legs].dy;
  spr('motion', legs, e.x + (left ? 4 : -4), e.y, left, { white });
  if (panic) {
    spr('enemy_b', 3, e.x, e.y + dy - 1, left, { crop: 22, trim: 14, white });
  } else {
    spr('soldier', 'aim0', e.x, e.y + dy, !left, { crop: 23, white });
  }
}

// Rotate the throwing sleeve around the shoulder. The prop leaves the hand at tick 22.
export function windup(e, white) {
  const ctx = G.ctx, sh = S.enemy_b, f = sh.f[0], t = e.t;
  const turn = t < 12 ? .52 * (1 - t / 12) : t < 18 ? -.24 * (t - 12) / 6 :
    t < 25 ? -.24 + (t - 18) * .46 : 2.98 - (t - 25) * .035;
  const lean = Math.round(t < 17 ? -2 * t / 17 : t < 24 ? -2 + (t - 17) * .7 : 3 * (41 - t) / 17);
  ctx.save(); ctx.translate(Math.round(e.x - G.cam.x), Math.round(e.y - G.cam.y));
  ctx.scale(e.face, 1);
  ctx.translate(-8, 0);
  const blit = (x,y,w,h,a,b) => {
    ctx.drawImage(sh.img, f.x+x,f.y+y,w,h,a,b,w,h);
    if (white) { ctx.globalAlpha = .6; ctx.drawImage(sh.white,f.x+x,f.y+y,w,h,a,b,w,h); ctx.globalAlpha = 1; }
  };
  blit(0,34,f.w,30,-26,-30);
  ctx.translate(lean,0);
  blit(20,0,f.w-20,34,-6,-64);
  ctx.translate(-5,-37); ctx.rotate(turn);
  blit(0,t < 22 ? 0 : 14,20,t < 22 ? 34 : 20,-21,t < 22 ? -27 : -13);
  ctx.restore();
}
