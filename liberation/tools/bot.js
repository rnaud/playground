// Test bot for balance runs: runs right and shoots, ducks flat shots, jumps or backs off from arcing ones, hops obstacles.
// Load in the page with: import('/liberation/tools/bot.js').then(m => m.start(skill))   (skill 0..1 = reaction chance per frame)
export function start(skill = 0.85, players = [0]) {
  const L = window.__lib, G = L.G, mem = {};
  G.dbg = { shots: {}, hits: {}, log: [], peak: 0, frames: 0 };
  window.__bot = (i, s) => {
    if (!players.includes(i) || L.mode !== 'game') return;
    const p = G.players[i]; if (!p || p.out) { s.start = (G.frame % 30) < 2; return; }
    const m = mem[i] ||= { lastX: 0, stuck: 0, react: 0, duck: 0, back: 0 };
    s.fire = (G.frame + i * 3) % 6 < 3; s.right = true;
    // turn to face a foe behind you (a quick tap back), as a player would
    const foes = G.ents.filter(e => window.__isFoe?.(e) ?? (e.hp > 0 && !e.dying && ['soldier', 'officer', 'sidecar', 'truck', 'mg'].includes(e.k)));
    // Avoid turning forever toward a soldier below a platform or behind the camera.
    const behind = foes.find(e => e.x < p.x - 20 && e.x > G.cam.x && Math.abs(e.y-p.y)<30 && !e.perch), ahead = foes.find(e => e.x > p.x);
    if (behind && !ahead) { s.right = false; s.left = p.face > 0; }
    if (G.state !== 'play') { s.right = false; return; }
    G.dbg.frames++; G.dbg.peak = Math.max(G.dbg.peak, G.bullets.filter(b => !b.mine && !b.shell).length);
    if (Math.random() < skill) m.react = 1; else m.react = 0;
    // Board at street level instead of waiting to land on a moving seat.
    if(!p.veh && p.ground && G.ents.some(e=>e.k==='traction' && !e.dead && !e.rider && Math.abs(e.x-p.x)<20))s.down=true;
    // Look up at the upper route. Get a run-up for a jump shot if needed.
    const perch=foes.find(e=>e.perch && !e.delay && !e.dead && !e.passive && e.x>G.cam.x && (G.lockX!=null || e.x>p.x) && e.y<p.y-30 && Math.abs(e.x-p.x)<(G.lockX!=null?480:160));
    if(perch){
      const dx=perch.x-p.x;
      s.left=dx<-10;s.right=dx>10;
      s.up=!!p.veh || Math.abs(dx)<12;
      if (p.veh && G.lockX==null){s.left=false;s.right=true}
      if (p.veh && G.lockX!=null && Math.abs(dx)<85 && p.bombs && G.frame%90===0)s.bomb=true;
      if(!p.veh && p.ground && !s.up && !m.jump && Math.abs(dx)<88)m.jump=21;
    }
    if(m.jump>0){m.jump--;s.jump=true}
    // threats
    for (const b of G.bullets) {
      if (b.mine) continue;
      const dx = b.x - p.x, toward = Math.sign(b.vx) === -Math.sign(dx) || !b.vx;
      if (b.shell) { // predict landing x
        const t = (-b.vy + Math.sqrt(b.vy * b.vy + 2 * 0.3 * Math.max(0, 236 - b.y))) / 0.3, lx = b.x + b.vx * t;
        if (Math.abs(lx - p.x) < 46 && m.react) m.back = 30;
        continue;
      }
      if (!toward || Math.abs(dx) > 80) continue;
      if (Math.abs(b.vy) < 0.05 && Math.abs(b.y - (p.y-58)) < 4) { if (m.react) m.duck = 14; }
      else if (Math.abs(dx) < 60 && m.react) { if (p.ground) s.jump = true; }
    }
    for (const e of G.ents) if (e.k === 'grenade' && Math.abs(e.x - p.x) < 50 && m.react) m.back = 24;
    if (m.back > 0) { m.back--; s.right = false; s.left = true; }
    if (m.duck > 0) { m.duck--; s.down = true; s.right = false; s.left = false; s.jump = false; }
    const boss=G.boss;
    if(boss && !boss.dying && p.veh && !perch){
      const gap=boss.x-p.x-(boss.k==='tank'?0:96);
      const retreat=boss.st==='rush'||boss.st==='bell'||boss.push>0;
      s.left=retreat && gap<164;
      s.right=!s.left && gap>80;
      if(!retreat && gap<85 && p.ground && !s.down)s.jump=true;
    }
    // hop when stuck against something
    if (Math.abs(p.x - m.lastX) < 0.2 && s.right && !s.down) { if (++m.stuck > 20 && p.ground) { s.jump = true; m.stuck = 0; } } else m.stuck = 0;
    m.lastX = p.x;
    if (p.bombs > 0 && G.frame % 90 === i * 45 && G.ents.some(e => (e.k === 'mg' || e.k === 'truck' || e.k === 'sidecar' || e.k === 'tank' || e.k === 'draisine') && !e.dying && Math.abs(e.x - p.x) < 200)) s.bomb = true;
  };
}
export const report = () => JSON.stringify(window.__lib.G.dbg);
