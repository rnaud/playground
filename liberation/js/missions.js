import { specs, rideFloor } from './rides.js?v=17';
import { districts } from './districts.js?v=17';
// Each lists its scenery, its props, and a spawn script triggered as the camera's left edge passes `at`.
import { G, W, GROUND, rnd, propTop, topsAt } from './world.js?v=17';
import { IMG } from './assets.js?v=17';
import { makeProp } from './props.js?v=17';
import { sfx, music, voice } from './audio.js?v=17';

export const MISSIONS = [
  {
    name: 'MISSION 1', sub: 'MONTMARTRE - 19 AOUT 1944', end: 4700, final: 'boss', boss:'mill', light: 'day',
    far: 'bg_far', mid: [['bg_street', 0]], ground: 'ground2', midPar: 0.55,
    props: [
      ['lamp', 86], ['drum', 330], ['drum',392], ['column', 300], ['car', 560], ['scaffold', 820], ['awning', 936], ['cart', 1105], ['barricade', 1230], ['lamp', 1380],
      ['sand', 1560], ['drum', 1720], ['cart', 1900], ['lamp', 2120], ['car', 2360], ['drum', 2440], ['scaffold', 2700], ['column', 2640],
      ['crates', 2980], ['sand', 3200], ['lamp', 3340], ['drum', 3480], ['car', 3640], ['scaffold', 3900], ['stall', 4080], ['cart', 4250], ['lamp', 4420],
    ],
    spawns: S => {
      S(0, 'soldier', 440, { gag: 'eat' }); S(0, 'soldier', 470, { gag: 'nap' }); S(0, 'hostage', 640, { drop: 'medal' });
      S(200, 'soldier', 780, { gag: 'smoke' }); S(200, 'soldier', 820, { onTop: true }); S(220, 'soldier', 800, { enter: true, delay: 30 });
      S(415, 'hostage', 936, { drop: 'heavy', route: true }); S(450, 'officer', 1000); S(450, 'soldier', 1060, { nade: true }); S(480, 'soldier', 1120, { enter: true, delay: 40 });
      S(700, 'sidecar', 1300); S(760, 'hostage', 1290, { drop: 'shotgun' });
      S(1050, 'mg', 1572); S(1050, 'soldier', 1640, { gag: 'nap' }); S(1100, 'soldier', 1660, { enter: true, delay: 60 });
      S(1470, 'traction', 1810); S(1400, 'soldier', 1900, { gag: 'argue', partner:1 }); S(1400, 'soldier', 1960, { gag:'argue', partner:-1, nade: true });
      S(1650, 'truck', 0, { troops: 3 }); S(1700, 'hostage', 2200, { drop: 'bombs' });
      S(1950, 'soldier', 2380, { onTop: true }); S(1950, 'soldier', 2500, { gag: 'nap' }); S(2000, 'sidecar', 0);
      S(2250, 'soldier', 2700, { onTop: true, nade: true }); S(2250, 'soldier', 2690, { onTop: true, top: 'low' }); S(2300, 'officer', 2820);
      S(2350, 'hostage', 2880, { drop: 'rocket' });
      S(2650, 'mg', 3212); S(2700, 'soldier', 3000, { enter: true }); S(2700, 'soldier', 3060, { enter: true, delay: 50 });
      S(2950, 'truck', 0, { troops: 3 }); S(3100, 'hostage', 3560, { drop: 'heavy' });
      S(3300, 'soldier', 3900, { onTop: true }); S(3300, 'soldier', 3910, { onTop: true, top: 'low', nade: true }); S(3350, 'soldier', 3700, { gag: 'eat' });
      S(3600, 'officer', 4100); S(3600, 'soldier', 4150); S(3650, 'hostage', 4180, { drop: 'bombs' });
      S(4700-W,'mill',4820);
    },
  },
  {
    name: 'MISSION 2', sub: 'LE METRO - LIGNE 4', end: 3600, final: 'boss', boss: 'draisine', dark: true, light: 'metro',
    far: null, mid: [['metro_bg', 0]], ground: 'metro_ground', midPar: 0.8,
    props: [
      ['crates', 380], ['drum', 600], ['cratesOld', 820], ['sand', 1080], ['drum', 1260], ['crates', 1500], ['walk', 1620], ['barricade', 1902],
      ['drum', 2000], ['sand', 2240], ['crates', 2480], ['drum', 2700], ['cratesOld', 2900],
    ],
    spawns: S => {
      S(0, 'soldier', 420, { gag: 'nap' }); S(0, 'soldier', 520, { gag: 'eat' }); S(0, 'hostage', 680, { drop: 'bombs' });
      S(250, 'soldier', 700, { enter: true }); S(250, 'soldier', 760, { enter: true, delay: 40, nade: true }); S(300, 'soldier', 820, { onTop: true });
      S(600, 'mg', 1092); S(600, 'soldier', 1180, { gag: 'eat' }); S(650, 'hostage', 1220, { drop: 'shotgun' });
      S(900, 'officer', 1400); S(900, 'soldier', 1500, { onTop: true }); S(950, 'soldier', 1460, { enter: true, delay: 30 });
      S(1120, 'hostage', 1620, { drop: 'medal', route: true }); S(1200, 'soldier', 1670, { gag: 'nap' }); S(1200, 'soldier', 1902, { onTop: true, nade: true }); S(1250, 'hostage', 1850, { drop: 'heavy' });
      S(1500, 'soldier', 1980, { enter: true }); S(1500, 'soldier', 2030, { enter: true, delay: 40 }); S(1550, 'officer', 2100);
      S(1750, 'mg', 2252); S(1800, 'soldier', 2400, { gag: 'eat' }); S(1850, 'hostage', 2560, { drop: 'rocket' });
      S(2100, 'soldier', 2480, { onTop: true }); S(2150, 'soldier', 2600, { enter: true, nade: true }); S(2200, 'soldier', 2660, { enter: true, delay: 50 });
      S(2450, 'soldier', 2900, { onTop: true }); S(2450, 'hostage', 2980, { drop: 'bombs' });
      S(3600 - W, 'draisine', 3600 + 120);
    },
  },
  {
    name: 'MISSION 3', sub: 'LA SEINE - 25 AOUT 1944', end: 4300, final: 'boss', boss: 'tank', light: 'dusk',
    far: 'seine', mid: [], ground: 'wharf', midPar: 0,
    props: [
      ['lamp', 160], ['car', 420], ['drum', 640], ['barricade', 900], ['lamp', 1100], ['sand', 1320], ['drum', 1480], ['scaffold', 1700], ['walk', 1820],
      ['crates', 2040], ['sand', 2700], ['crates', 2900], ['lamp', 3080], ['drum', 3260], ['barricade', 3420], ['lamp', 3700], ['pier', 3880], ['pier', 3988],
    ],
    spawns: S => {
      S(0, 'soldier', 460, { gag: 'eat' }); S(0, 'soldier', 520, { gag: 'nap' }); S(50, 'hostage', 700, { drop: 'heavy' });
      S(300, 'sidecar', 0); S(350, 'soldier', 900, { onTop: true, nade: true });
      S(550, 'traction', 760); S(600, 'officer', 1050); S(600, 'soldier', 1120, { enter: true, delay: 30 });
      S(850, 'mg', 1332); S(900, 'hostage', 1420, { drop: 'bombs' }); S(950, 'soldier', 1500, { enter: true, delay: 60 });
      S(1150, 'soldier', 1700, { onTop: true }); S(1150, 'soldier', 1690, { onTop: true, top: 'low', nade: true }); S(1200, 'truck', 0, { troops: 3 });
      S(1340, 'hostage', 1820, { drop: 'medal', route: true }); S(1500, 'soldier', 2040, { onTop: true }); S(1500, 'soldier', 2090, { gag: 'eat' }); S(1550, 'hostage', 2120, { drop: 'shotgun', bridge:true });
      S(1850, 'soldier', 2320, { bridge:true }); S(1900, 'officer', 2480);
      S(2150, 'mg', 2712); S(2200, 'soldier', 2800, { enter: true, delay: 40, nade: true }); S(2250, 'hostage', 2860, { drop: 'rocket' });
      S(2500, 'soldier', 2950, { enter:true }); S(2700, 'soldier', 3200, { gag: 'nap' }); S(2750, 'soldier', 3210, { delay:120, enter:true });
      S(3000, 'soldier', 3420, { onTop: true, nade: true }); S(3000, 'officer', 3500); S(3050, 'hostage', 3560, { drop: 'medal' });
      S(4300 - W, 'tank', 4300 + 140);
    },
  },
  ...districts,
];

export function buildMission(i) {
  const m = MISSIONS[i];
  G.mission = m; G.mi = i;
  G.props = m.props.map(([n, x]) => makeProp(n, x));
  const s = []; m.spawns((at, type, x, o = {}) => s.push({ at, type, x, ...o }));
  const fleet=[[[2580,'tram']],[[195,'moto']],[[1940,'launch']],[[880,'wing']],[[210,'blind']],[[280,'moto']],[[1422,'wing']]];
  for(const [x,model] of fleet[i])s.push({at:Math.max(0,x-459),type:'traction',x,model});
  G.spawns = s.sort((a, b) => a.at - b.at);
}

export function spawn(s) {
  const cam = G.cam;
  const span=s.bridge ? G.stage.spans.find(b=>s.x>b.x0 && s.x<b.x1 && !b.drop && !b.gone) : null;
  if (s.type === 'hostage') { G.ents.push({ k: 'hostage', x: s.x, y: span?.top ?? propTop(s.x,-Infinity,true), t: 0, st: 'tied', drop: s.drop, route: s.route }); return; }
  if (s.type === 'traction') { G.ents.push({ k: 'traction', x: s.x, y: rideFloor(s.model), model:s.model, hp: specs[s.model]?.hp||10, max: specs[s.model]?.hp||10, t: 0 }); return; }
  if (s.lock) G.lockX = cam.x;
  if (s.type === 'sidecar') { G.ents.push({ k: 'sidecar', x: cam.x + W + 70, y: GROUND + 2, hp: 12, t: 0, cd: 70, delay: s.delay || 0 }); sfx.engine(); return; }
  if (s.type === 'truck') { G.ents.push({ k: 'truck', x: cam.x + W + 100, y: GROUND + 2, hp: 30, t: 0, st: 'enter', troops: s.troops || 3, dropped: 0, stopX: cam.x + W - 110 }); return; }
  if (s.type==='mill' || s.type === 'walker' || s.type === 'tank' || s.type === 'draisine') {
    const b = s.type==='mill'?{k:'mill',x:s.x,y:GROUND,hp:105,max:105}:s.type === 'walker' ? { k:'walker', x:s.x, y:GROUND, hp:235, max:235, phase:0 } : s.type === 'tank'
      ? { k: 'tank', x: s.x, y: GROUND + 2, hp: 320, max: 320 }
      : { k: 'draisine', x: s.x, y: GROUND + 2, hp: G.mi === 1 ? 190 : 230, max: G.mi === 1 ? 190 : 230 };
    Object.assign(b, { t: 0, st: 'enter', cd: 90, flash: 0, anim: 0 });
    G.lockX = cam.x; G.boss = b; G.ents.push(b); sfx.alarm(); music('boss'); voice('danger');
    G.banner = { text: 'DANGER!', sub: s.type==='mill'?'LE MOULIN FOU':s.type === 'walker' ? 'LE LEVIATHAN' : s.type === 'tank' ? 'CHAR LOURD' : G.mi===4 ? 'LA LOCOMOTIVE' : 'DRAISINE BLINDEE', t: 0, warn: true };
    return;
  }
  const e = { gait:Math.abs(Math.floor(s.x/31))%3, k: s.type, x: s.x, y: GROUND, vx: 0, vy: 0, t: 0, st: 'idle', hp: 1, face: -1, cd: rnd(30, 90), flash: 0, delay: s.delay || 0, anim: rnd(0, 60) | 0, nade: !!s.nade };
  if (s.parachute) {
    Object.assign(e,{st:'drop',y:-30, drift:s.drift || 0, landing:s.x});
    if(s.lock) { sfx.alarm(); G.banner={text:'PARACHUTISTES !',t:0,small:true}; }
  }
  if (s.gag) { e.st = 'gag'; e.partner = s.partner; e.gag = s.gag; }
  if (s.enter) { e.x = cam.x + W + 20 + (s.x - cam.x - W) * 0.2; e.st = 'advance'; e.targetX = s.x; }
  if(span){e.perch=true;e.y=span.top}
  if (s.onTop) { const tops = G.props.filter(p=>!p.transient).flatMap(p=>topsAt(p,s.x)).sort((a, b) => a - b); e.y = (s.top === 'low' ? tops[1] : tops[0]) ?? GROUND; e.perch = e.y < GROUND; }
  // Lookouts are already watching the approach. Keep the full aim tell.
  if (e.perch) e.cd=rnd(20,42);
  if (s.type === 'officer') e.hp = 3;
  if (s.type === 'mg') { e.hp = 14; e.y = GROUND - 4; e.cd = 60; }
  G.ents.push(e);
}

// scenery: every other tile is mirrored so neighbouring edges always match
function mirrorTile(ctx, img, sx, y, k) {
  if (k % 2 === 0) { ctx.drawImage(img, sx, y); return; }
  ctx.save(); ctx.translate(sx + img.width, y); ctx.scale(-1, 1); ctx.drawImage(img, 0, 0); ctx.restore();
}
function tileLayer(ctx, img, par, y) {
  const ox = G.cam.x * par, w = img.width;
  for (let k = Math.floor(ox / w); k * w < ox + W; k++) mirrorTile(ctx, img, Math.round(k * w - ox), y, k);
}
export function drawBackground(m = G.mission, camX = G.cam.x) {
  const ctx = G.ctx, H = 270, cx = G.cam.x; G.cam.x = camX;
  ctx.fillStyle = m.dark ? '#120e12' : '#2a1a30'; ctx.fillRect(0, 0, W, H);
  if(m.far==='seine'){
    const dx=Math.round((IMG.seine.width-W)*camX/(m.end-W));
    ctx.drawImage(IMG.seine,dx,0,W,217,0,0,W,217);
    tileLayer(ctx,IMG.wharf,1,213-G.cam.y);
    G.cam.x=cx; return;
  }
  if (m.far) tileLayer(ctx, IMG[m.far], 0.12, -6);
  for (const [name] of m.mid) { const img = IMG[name]; tileLayer(ctx, img, m.midPar, H - 70 + 8 - img.height); }
  if(G.stage?.summit || G.stage?.liftsUp){
    const dy=-G.cam.y;
    ctx.drawImage(G.stage.summit?IMG.summit:IMG.shaft,0,dy);
    G.cam.x=cx;return;
  }
  if (m.panorama) {
    const img = IMG[m.panorama];
    // Let the tower settle at center for the finale. Keep the floor locked to play speed.
    const dx = Math.round((img.width-W) * (m.panorama === 'tour' ? .5 : 1) * camX / (m.end-W));
    ctx.drawImage(img, dx,0,W,210,0,0,W,210);
    for (let x = -Math.round(camX % img.width); x < W; x += img.width)
      ctx.drawImage(img,0,210,img.width,60,x,210,img.width,60);
    G.cam.x = cx; return;
  }
  const g = IMG[m.ground]; tileLayer(ctx, g, 1, H - g.height);
  if (m.dark) { // tunnel gloom at the top of the screen
    const gr = ctx.createLinearGradient(0, 0, 0, 60); gr.addColorStop(0, 'rgba(10,6,10,0.85)'); gr.addColorStop(1, 'rgba(10,6,10,0)'); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, 60);
  }
  G.cam.x = cx;
}
