// Run-cycle rebuild and held-weapon variants for both heroes, as Nano Banana 3 edits.
//   node tools/weapons.mjs run       8-frame run cycle as edits of ONE good original frame (2 takes each) -> art/frames_run/<hero>/runN_<take>.png
//   node tools/weapons.mjs runup     run-and-aim-up frames edited from the chosen run frames -> art/frames/<hero>/runupN.png
//   node tools/weapons.mjs weapons [filter]   every gun-holding pose with the heavy MG, shotgun and bazooka -> art/frames/<hero>_<weapon>/<key>.png
//                                             (the run cycles: only the canonical frame, see weapons2)
//   node tools/weapons.mjs weapons2 [filter]  the other run / run-aim-up frames: the canonical frame's upper body on each frame's own legs
// Skips outputs that exist unless --force.
import fs from 'node:fs';
import { generate } from './nb.mjs';
const [stage, filter = ''] = process.argv.slice(2).filter(a => !a.startsWith('--'));
const force = process.argv.includes('--force');
const F = 'art/frames';
const CANON = { lucien: 'run3', josette: 'run6' }; // untouched original frames with a level gun
const LEGS = {
  run0: 'contact pose: RIGHT leg reaching forward with the heel down, LEFT leg stretched behind on its toe',
  run1: 'down pose: body at its lowest (about 2% lower than now), RIGHT knee bent under the body taking the weight, LEFT foot lifting off behind',
  run2: 'passing pose: LEFT knee swinging forward past the RIGHT leg, RIGHT leg straightening under the body',
  run3: 'up pose: body at its highest, pushing off the RIGHT toes, LEFT knee raised high in front',
  run4: 'contact pose: LEFT leg reaching forward with the heel down, RIGHT leg stretched behind on its toe',
  run5: 'down pose: body at its lowest (about 2% lower than now), LEFT knee bent under the body taking the weight, RIGHT foot lifting off behind',
  run6: 'passing pose: RIGHT knee swinging forward past the LEFT leg, LEFT leg straightening under the body',
  run7: 'up pose: body at its highest, pushing off the LEFT toes, RIGHT knee raised high in front',
};
const KEY = 'Same flat pure magenta #FF00FF background everywhere, no floor, no shadow, no text, one single pose.';
const GUNS = {
  heavy: 'a heavy machine gun: a long light machine gun with a curved magazine sticking up from the top, a long barrel ending in a conical flash hider, a carrying handle and a folded bipod under the barrel, dark steel and a wooden butt',
  shotgun: 'a pump-action shotgun: a long single steel barrel with a tube magazine under it, a wooden pump grip and a wooden stock',
  rocket: 'a bazooka: a long olive-green steel rocket-launcher tube resting on the shoulder, held with both hands by its pistol grip and front grip, the open muzzle end pointing the same way the gun pointed',
};
// every frame that holds the gun (idle breaths fall back to base; melee, throw, hurt, dead and win keep the Sten)
const HELD = ['base', 'shoot0', 'shoot1', 'shoot2', 'up0', 'up1', 'jump0', 'jump1', 'jump2', 'jumpdown', 'land', 'crouch0', 'crouch1',
  ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => 'run' + i), ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => 'runup' + i)];

const J = [];
const add = (out, prompt, refs) => J.push({ out, prompt, refs, aspect: '1:1', size: '1K' });
for (const h of ['lucien', 'josette']) {
  if (stage === 'run') for (const [k, legs] of Object.entries(LEGS)) for (const t of ['a', 'b']) add(`art/frames_run/${h}/${k}_${t}.png`, [
    'Edit the attached running sprite. Redraw the SAME character at EXACTLY the same size and position on the canvas, same art style, outline weight and colours.',
    'Keep the head, face, torso, arms, hands and the submachine gun as they are: the gun held level at chest height, the barrel a perfectly horizontal straight line pointing forward to the right, the magazine hanging straight down.',
    `Change only the legs, to this running pose: ${legs}. The hips and the belt sit naturally on top of these legs, the torso follows the stride with a small natural bob, so the body is one connected piece.`, KEY].join('\n\n'), [`${F}/${h}/${CANON[h]}.png`]);
  if (stage === 'runup') for (let i = 0; i < 8; i++) add(`${F}/${h}/runup${i}.png`, [
    'Edit the attached running sprite. Redraw the SAME character in EXACTLY the same running pose, size and position: keep the legs, feet, hips, body and head exactly as they are.',
    'Change only the arms and the gun: now holding the submachine gun pointing STRAIGHT UP at the sky with both hands, the barrel perfectly vertical above the shoulders, head tilted back a little to look up.', KEY].join('\n\n'), [`${F}/${h}/run${i}.png`]);
  const C = CANON[h].slice(3), single = HELD.filter(k => !/^run/.test(k) || k === 'run' + C || k === 'runup' + C);
  if (stage === 'weapons2') for (const w of Object.keys(GUNS)) for (const k of HELD.filter(k => /^run/.test(k) && !single.includes(k))) add(`${F}/${h}_${w}/${k}.png`, [
    'Edit the FIRST attached sprite. Redraw the SAME character at EXACTLY the same size and position, same art style, outline weight and colours.',
    'Keep the head, face, torso, arms, hands and the weapon EXACTLY as in the first image, held the same way and pointing the same direction.',
    'Change only the legs and feet: make them EXACTLY match the legs and feet of the SECOND attached image (same stride, same knee and foot positions on the same baseline). The hips and belt sit naturally on top of those legs.', KEY].join('\n\n'),
    [`${F}/${h}_${w}/${k.replace(/\d$/, '') + C}.png`, `${F}/${h}/${k}.png`]);
  if (stage === 'weapons') for (const [w, desc] of Object.entries(GUNS)) for (const k of single) add(`${F}/${h}_${w}/${k}.png`, [
    'Edit the attached sprite. Keep EVERYTHING exactly the same: same character, same pose, same legs, body, head and face, same size and position on the canvas, same art style, outline weight and colours, same magenta background.',
    `Change only the weapon: replace the submachine gun with ${desc}. Hold it in the same hands, at the same height, pointing in exactly the same direction as the submachine gun did${/^(run\d|base|shoot2|crouch0|land)$/.test(k) ? ' (forward, perfectly horizontal and level)' : ''}. Keep any muzzle flash at the new muzzle.`, KEY].join('\n\n'), [`${F}/${h}/${k}.png`]);
}
const list = J.filter(j => j.out.includes(filter) && (force || !fs.existsSync(j.out)));
console.log(`${stage}: ${list.length} jobs`);
let next = 0, ok = 0; const fails = [];
async function worker() {
  while (next < list.length) {
    const j = list[next++];
    try { await generate(j.out, j.prompt, j.refs, j); ok++; console.log('ok  ', j.out); } catch (e) { fails.push(j.out); console.log('FAIL', j.out, e.message.slice(0, 160)); }
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
console.log(`done ${ok}/${list.length}`, fails.length ? 'failed: ' + fails.join(' ') : '');
