// game/systems/combat.js — per-step combat resolution.
//  · player.attackBoxes vs enemy.hurtBoxes: each enemy is hit at most once per swing. A swing is identified
//    by box.id (if the player provides one) or by a continuous run of frames with active boxes.
//  · enemy.attackBoxes and enemy bodies (contact damage, enemy.contactDamage ?? 1, 0 disables) vs player hurtbox.
//  · juice: hit-stop (3 light / 6 finisher / 8 kill), trauma shake, sparks, sfx.
// Optional hooks: player.onHitEnemy(enemy, box, killed) (pogo / recoil), enemy.harmless, player.hurtBox.

import { overlap } from '../../engine/physics.js';

export class CombatBus {
  constructor(game) { this.game = game; this.swingKey = null; this.hitSet = new Set(); }
  reset() { this.swingKey = null; this.hitSet.clear(); }
  step(enemies) {
    const g = this.game, p = g.player; if (!p) return;
    // ---- player -> enemies
    // players with their own resolver (Wren.resolveHits, used unless game.combatBus is set) hit enemies themselves
    let boxes = [];
    if (!p.resolveHits || g.combatBus) { try { boxes = p.attackBoxes || []; } catch { boxes = []; } }
    if (!boxes.length) { this.swingKey = null; this.hitSet.clear(); }
    else {
      const key = boxes[0].id ?? boxes[0].swing ?? (this.swingKey ?? Symbol('swing'));
      if (key !== this.swingKey) { this.swingKey = key; this.hitSet.clear(); }
      for (const e of enemies) {
        if (e.dead || this.hitSet.has(e) || e.invulnerable) continue;
        const hb = e.hurtBoxes || (e.body ? [e.body] : []);
        let hit = null;
        for (const b of boxes) { for (const h of hb) if (overlap(b, h)) { hit = [b, h]; break; } if (hit) break; }
        if (!hit) continue;
        this.hitSet.add(e);
        const [b, h] = hit, fromX = p.center.x;
        const killed = !!e.hit(b.damage ?? 1, fromX, b.kind || 'slash');
        const fin = b.kind === 'finisher' || b.kind === 'heavy';
        g.hitstop(killed ? 8 : fin ? 6 : 3);
        g.shake(killed ? 0.3 : fin ? 0.25 : 0.18);
        // sparks + hit sfx are emitted by the enemy's own hit() (enemies/base.js)
        if (p.onAttackHit) p.onAttackHit(e, b, killed); else if (p.onHitEnemy) p.onHitEnemy(e, b, killed);
        if (killed && (e.isBoss || e.cfg?.boss)) g.bossDefeated(e.bossId || e.id || e.kind);
      }
    }
    // ---- enemies -> player
    if ((p.invuln || 0) > 0 || g.playerDead) return;
    const pb = p.body, hurt = p.hurtBox || { x: pb.x + 1, y: pb.y + 3, w: pb.w - 2, h: pb.h - 4 };
    for (const e of enemies) {
      if (e.dead || e.dying || e.harmless || e.display) continue;
      let dmg = 0, fromX = e.body ? e.body.x + e.body.w / 2 : p.center.x;
      for (const a of e.attackBoxes || []) if (overlap(a, hurt)) { dmg = Math.max(dmg, a.damage ?? 1); fromX = a.x + a.w / 2; }
      // body contact only for enemies that don't publish attackBoxes themselves
      const cd = e.contactDamage ?? 1;
      if (!dmg && e.attackBoxes === undefined && cd > 0 && e.body && overlap(e.body, hurt)) dmg = cd;
      if (dmg) { g.damagePlayer(dmg, fromX); break; }
    }
  }
}
