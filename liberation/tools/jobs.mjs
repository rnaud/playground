// Art job list for frame-by-frame generation. node tools/batch.mjs <stage> [filter]
// Stage "base": one locked base pose per character + standalone sheets.
// Stage "frames": every animation frame is an edit of that character's base image (keeps scale, face, palette).
// Stage "derived": frames derived from other frames (run+aim-up from each run frame, vehicle variants).
const F = 'art/frames';

const STYLE = 'Original 2D side-scrolling run-and-gun arcade game sprite, 1990s Neo Geo arcade pixel-art look: bold dark outlines, chunky readable shapes, rich cel shading with 3-4 tones per material, slightly chibi proportions (big head ~1/3 of body height, oversized hands and boots), comedic and energetic, exaggerated poses.';
const KEY = 'Background: solid flat pure magenta #FF00FF everywhere, no gradient, no floor, no cast shadow, no text, no labels, no frame, no border.';
const SINGLE = 'Exactly ONE pose, centred, full body visible with generous margin, the character about 60% of the image height, feet resting on an invisible baseline at about 82% of the image height.';
const NOMARK = 'Plain clothing and vehicles with no insignia, no badges, no emblems, no symbols, no numbers, no text.';

export const CHARS = {
  lucien: {
    desc: 'a young French Resistance fighter, Paris 1944: black beret, brown leather jacket, white rolled shirt sleeves, big red neckerchief, blue-white-red armband on the left arm, dark grey trousers, scuffed brown boots, khaki satchel across the chest, holding a Sten-style submachine gun, stubble, determined grin',
    ref: 'art/raw/hero_test.jpg',
  },
  josette: {
    desc: 'a young French Resistance fighter woman, Paris 1944: short dark bob hair under a dark red beret, red lipstick, freckles, belted beige trench coat with rolled sleeves, blue-white-red armband on the left arm, dark trousers tucked into lace-up boots, khaki satchel across the chest, holding a Sten-style submachine gun, fierce smile',
    ref: 'art/raw/hero_test.jpg', refNote: 'Match the art style, line weight, proportions and scale of the attached character sheet exactly, but draw this different character.',
  },
};

// [name, change from the base pose]
const HERO_POSES = [
  ['idle1', 'he breathes in: chest and shoulders raised by one or two pixels, otherwise identical'],
  ['idle2', 'he breathes out: shoulders dropped slightly and knees bent a tiny bit, otherwise identical'],
  ['shoot0', 'firing the gun forward horizontally: arms pushed back by recoil, gritted teeth, a bright yellow-white muzzle flash at the tip of the gun, a brass casing flying out'],
  ['shoot1', 'firing: the gun kicked up a little, eyes squinting, a smaller muzzle flash at the tip'],
  ['shoot2', 'recovering after firing: gun coming back level, no muzzle flash'],
  ['up0', 'aiming the gun straight up at the sky with both hands, head tilted back looking up, legs as in the base pose'],
  ['up1', 'firing the gun straight up at the sky: muzzle flash at the top end of the gun, recoil pushing the arms down, gritted teeth, legs as in the base pose'],
  ['run0', 'running: contact pose, right leg reaching forward heel down, left leg behind on its toe; the gun held level at chest height pointing forward, torso leaning forward a little'],
  ['run1', 'running: down pose, body at its lowest, right knee bent under the body taking the weight, left foot lifting behind; gun level at chest height, torso leaning forward'],
  ['run2', 'running: passing pose, left knee swinging forward past the right leg, right leg straightening; gun level at chest height, torso leaning forward'],
  ['run3', 'running: up pose, body at its highest, pushing off the right toes, left knee high in front; gun level at chest height, torso leaning forward'],
  ['run4', 'running: contact pose, LEFT leg reaching forward heel down, right leg behind on its toe; gun level at chest height, torso leaning forward'],
  ['run5', 'running: down pose, body lowest, LEFT knee bent under the body, right foot lifting behind; gun level at chest height, torso leaning forward'],
  ['run6', 'running: passing pose, RIGHT knee swinging forward past the left leg; gun level at chest height, torso leaning forward'],
  ['run7', 'running: up pose, body highest, pushing off the LEFT toes, right knee high in front; gun level at chest height, torso leaning forward'],
  ['jump0', 'jumping upward: knees tucked high, gun held across the chest, neckerchief trailing down'],
  ['jump1', 'at the top of a running jump: curled into a tight somersault ball, hugging the gun'],
  ['jump2', 'falling: legs extended down, one knee bent, arms raised a little for balance, gun in hands'],
  ['jumpdown', 'in mid-air with knees tucked, pointing the gun straight down beneath him and firing, a muzzle flash below the gun'],
  ['land', 'landing: knees deeply bent absorbing the impact, body squashed low, gun held forward'],
  ['crouch0', 'crouching low on one knee, aiming the gun forward horizontally'],
  ['crouch1', 'crouching low on one knee firing the gun forward: recoil, a bright muzzle flash at the tip'],
  ['throw0', 'winding up to throw: right arm pulled far back holding a glass bottle with a burning rag in its neck (a Molotov cocktail), the gun lowered in his left hand'],
  ['throw1', 'throwing: the right arm whipping forward over his head releasing the burning bottle, body leaning forward'],
  ['throw2', 'follow-through after a throw: right arm extended forward and down, body leaning forward, empty hand'],
  ['melee0', 'raising a long French baguette high behind his head with both hands like a club, the gun slung on his back'],
  ['melee1', 'swinging the long baguette forward horizontally in a wide arc, with white swoosh motion lines, the gun slung on his back'],
  ['melee2', 'the baguette at the end of its swing far in front of him, body twisted in follow-through, the gun slung on his back'],
  ['hurt0', 'hit: knocked backward, eyes squeezed shut, mouth open, beret popping off the head, arms flung forward, comical'],
  ['hurt1', 'tumbling backward through the air, body almost horizontal, arms and legs flailing, comical'],
  ['dead0', 'lying flat on his back on the ground, dazed, little cartoon stars over the head, gun lying beside him'],
  ['win0', 'victory: raising one fist high in the air, shouting with joy, beret held in the other hand'],
  ['win1', 'victory: hopping with both fists in the air, huge grin, beret in one hand'],
];

const ENEMY_BASE = 'art/frames/soldier/base.png'; // cut from the original enemy sheet (tools/cutbase.py)
const ENEMY_POSES = [
  ['eat0', 'off guard: standing relaxed holding a big sandwich up to his mouth with both hands, rifle slung on his shoulder, eyes closed with pleasure'],
  ['eat1', 'off guard: chewing a big bite with cheeks bulging, sandwich in one hand, rifle slung on his shoulder'],
  ['nap0', 'off guard: dozing standing up, leaning on his rifle, head drooping, mouth open, a snot bubble from his nose'],
  ['nap1', 'off guard: dozing standing up leaning on his rifle, head drooped lower, the snot bubble bigger'],
  ['alert', 'startled: jumping up in surprise, helmet popping up off his head, eyes huge, arms flailing'],
  ['aim0', 'raising the rifle to his shoulder, aiming horizontally forward'],
  ['aim1', 'firing the rifle forward horizontally: muzzle flash at the tip, recoil jerking his shoulder back'],
  ['aim2', 'working the rifle bolt after firing, rifle still at the shoulder'],
  ['burnt0', 'cartoon gag after an explosion: his whole body and uniform scorched charcoal black, smoking, only the white eyes blinking, hair frizzled up, helmet tilted'],
  ['burnt1', 'cartoon gag: the charcoal-black scorched soldier collapsing into a small pile of black ash with his helmet on top'],
];

const VEH = 'A comedic 1990s Neo Geo arcade pixel-art vehicle sprite, strict side view, bold dark outlines, cel shading, chunky toy-like proportions, worn and dented.';

export function jobs(stage) {
  const J = [];
  const add = (out, prompt, refs = [], aspect = '1:1', size = '1K') => J.push({ out, prompt, refs, aspect, size });
  if (stage === 'base') {
    for (const [id, c] of Object.entries(CHARS)) {
      add(`${F}/${id}/base.png`, [STYLE, c.refNote || 'Use the attached sheet as the exact character model: same face, colours, proportions.', `The character: ${c.desc}.`,
        'Base pose: standing in a ready stance facing right, the gun held in both hands at hip level pointing forward horizontally, feet shoulder-width apart.', SINGLE, KEY].join('\n\n'), [c.ref]);
    }
    add(`${F}/sidecar/base.png`, [VEH, 'An enemy motorcycle with a sidecar, facing LEFT, ridden by a goggled rider in a grey-green uniform and round steel helmet, with a second soldier in the sidecar behind a mounted machine gun. ' + NOMARK, 'Exactly one vehicle, centred, about 70% of the image width, wheels on an invisible baseline at about 80% of the image height.', KEY].join('\n\n'), [], '16:9');
    add(`${F}/truck/base.png`, [VEH, 'An enemy 1940s canvas-covered military cargo truck in grey-green camouflage, facing LEFT, big rounded fenders, open rear with a canvas cover, a helmeted driver visible in the cab. ' + NOMARK, 'Exactly one vehicle, centred, about 85% of the image width, wheels on an invisible baseline at about 80% of the image height.', KEY].join('\n\n'), [], '16:9');
    add(`${F}/traction/base.png`, [VEH, 'A commandeered black 1930s French front-wheel-drive saloon car (long bonnet, big swept fenders, running boards), facing RIGHT, with two striped mattresses tied on its roof as armour and a few bullet holes. The attached Resistance fighter (black beret, red neckerchief) is driving, leaning out of the driver window aiming his submachine gun forward. ' + NOMARK, 'Exactly one vehicle, centred, about 80% of the image width, wheels on an invisible baseline at about 80% of the image height.', KEY].join('\n\n'), ['art/raw/hero_test.jpg'], '16:9');
    add(`${F}/draisine/base.png`, [VEH, 'An original enemy armoured rail car for a subway tunnel boss fight, facing LEFT: a squat riveted steel box on railway wheels, a small turret with a stubby cannon on top, a machine gun port in the front, a searchlight, grey-green paint with rust. ' + NOMARK, 'Exactly one vehicle, centred, about 80% of the image width, wheels on an invisible baseline at about 80% of the image height.', KEY].join('\n\n'), [], '16:9');
    add(`${F}/sheets/destructibles.png`, [STYLE.replace('sprite', 'prop sprites'), 'A row of separate side-view props at the same scale with big gaps between them: 1) a parked shiny black 1930s French saloon car, intact, facing right, 2) a red fuel drum barrel with a hazard stripe (no text), 3) the same red fuel drum dented and leaking, 4) a two-storey wooden painters\' scaffolding tower with two plank platforms and a ladder, 5) a stack of three wooden crates, 6) a wooden market cart full of cabbages.', KEY].join('\n\n'), [], '21:9', '2K');
    add(`${F}/sheets/items2.png`, [STYLE.replace('sprite', 'item sprites'), 'A row of separate small side-view items with big gaps between them, same scale: 1) a wooden supply crate with a big white letter S painted on it, 2) a wooden supply crate with a big white letter R painted on it, 3) a wooden supply crate with a big white letter M painted on it, 4) a glass bottle with a burning rag stuffed in the neck, 5) an olive anti-tank rocket projectile with fins, side view pointing right, 6) a pile of brass shotgun shells.', KEY].join('\n\n'), [], '21:9', '2K');
    add(`${F}/sheets/fire.png`, [STYLE.replace('sprite', 'effect sprites'), 'One row of 6 frames of a looping patch of burning fire on the ground (like spilled burning petrol), flat bottom, dancing orange-yellow flames with a few red tips, each frame different. Second row: 4 frames of a single tall flame licking upward (to put on a burning character).', KEY].join('\n\n'), [], '16:9', '2K');
    add(`${F}/sheets/portraits.png`, ['1990s Neo Geo arcade HUD portraits, pixel art, bold outlines, rich shading.', 'Two square head-and-shoulders portraits side by side with a gap, both facing right, each on its own: LEFT: a young French Resistance man with black beret, stubble, red neckerchief, determined grin. RIGHT: a young French Resistance woman with short dark bob hair under a dark red beret, red lipstick, freckles, beige trench coat collar, fierce smile.', KEY].join('\n\n'), ['art/raw/hero_test.jpg'], '16:9');
    add(`${F}/sheets/title.png`, ['A dramatic 1990s arcade game title screen illustration, Neo Geo pixel-art style, hand-painted pixels, rich colours.', 'Paris at dusk in August 1944: a young Resistance fighter man in a black beret and red neckerchief and a young Resistance woman in a red beret and trench coat stand heroically on a barricade of cobblestones, furniture and an overturned cart, holding submachine guns, a huge blue-white-red French flag waving behind them, the Eiffel Tower and Paris rooftops in an orange-purple sunset sky, smoke and sparks. Leave the upper third of the image as open sky for a logo.', 'No text, no letters, no logo, no insignia.'].join('\n\n'), ['art/raw/hero_test.jpg'], '16:9', '2K');
    add(`${F}/sheets/metro_bg.png`, ['Background art for an original 2D side-scrolling arcade game, 1990s Neo Geo pixel-art look: detailed hand-painted pixels, dark outlines, strictly flat side view.', 'Inside a Paris Metro station in 1944, seen from the track side: a long curved vault of white bevelled tiles, ochre tile bands, old blank advertising frames (no text), round hanging lamps glowing yellow, a long bench, a few sandbags and crates stacked by enemy troops, dim moody lighting, dust in the air. The scene fills the whole image; the bottom 20% is the near edge of the platform. Left and right edges must tile seamlessly.', 'No text, no letters, no signs with words, no insignia.'].join('\n\n'), [], '21:9', '2K');
    add(`${F}/sheets/metro_ground.png`, ['Pixel art texture for a 1990s arcade side-scrolling game, slightly elevated side-on view.', 'A seamless horizontally tileable strip of a subway track bed seen from slightly above: at the top a stone platform edge with a yellow-painted lip, then the track bed receding: dark gravel ballast, wooden sleepers and two steel rails running horizontally across the image, puddles, rubbish. Fills the whole image edge to edge. No text.'].join('\n\n'), [], '21:9', '2K');
  }
  if (stage === 'frames') {
    for (const [id, c] of Object.entries(CHARS)) for (const [name, change] of HERO_POSES) {
      add(`${F}/${id}/${name}.png`, [`Edit the attached sprite of ${c.desc.split(':')[0]}. Redraw the SAME character at EXACTLY the same size and in the same place on the canvas, same art style, same outline weight, same colours, facing right, on the same flat magenta #FF00FF background, one single pose.`,
        `Change only this: ${change}.`, 'Keep the face, clothes, proportions and the gun identical to the attached sprite. ' + KEY].join('\n\n'), [`${F}/${id}/base.png`]);
    }
    for (const [name, change] of ENEMY_POSES)
      add(`${F}/soldier/${name}.png`, ['Edit the attached sprite of a comedic grey-green uniformed soldier (round helmet, big nose). Redraw the SAME soldier at EXACTLY the same size and in the same place on the canvas, same art style, same colours, facing LEFT, on the same flat magenta #FF00FF background, one single pose.',
        `Change only this: ${change}.`, NOMARK + ' ' + KEY].join('\n\n'), [ENEMY_BASE]);
    const V = (id, name, change) => add(`${F}/${id}/${name}.png`, [`Edit the attached vehicle sprite. Redraw the SAME vehicle at EXACTLY the same size and position, same art style and colours, on the same flat magenta #FF00FF background.`, `Change only this: ${change}.`, NOMARK + ' ' + KEY].join('\n\n'), [`${F}/${id}/base.png`], '16:9');
    V('sidecar', 'drive1', 'the whole bike bounced up by a couple of pixels, the front wheel turned slightly, exhaust puff behind');
    V('sidecar', 'fire', 'the sidecar gunner firing the machine gun forward (to the left) with a bright muzzle flash, gritted teeth');
    V('sidecar', 'wreck', 'the motorcycle and sidecar blown up: blackened, smoking, bent, one wheel missing, lying on its side, nobody on it');
    V('truck', 'drive1', 'the truck body bounced up by a couple of pixels on its suspension, exhaust puff behind');
    V('truck', 'wreck', 'the truck destroyed: burnt black, canvas cover burnt away to bare hoops, smoking, flat tyres, broken windows, nobody in it');
    V('traction', 'drive1', 'the car body bounced up by a couple of pixels on its suspension, exhaust puff behind');
    V('traction', 'fire', 'the driver firing his submachine gun forward out of the window with a bright muzzle flash');
    V('traction', 'hurt', 'the car battered: dented, smoking from the bonnet, one mattress torn, cracked windows; the driver still at the wheel gritting his teeth');
    V('draisine', 'fire', 'the turret cannon firing forward (to the left) with a big blast and recoil');
    V('draisine', 'hurt', 'the rail car badly damaged: dented armour plates hanging off, glowing holes, smoking, sparks');
    V('draisine', 'wreck', 'the rail car destroyed: burnt black, turret blown off and lying on top, smoking, nobody in it');
  }
  if (stage === 'empty') { // the Traction with nobody in it, so the game can seat Lucien or Josette in the window
    for (const name of ['base', 'drive1', 'hurt'])
      add(`${F}/traction_empty/${name}.png`, ['Edit the attached vehicle sprite. Redraw the SAME car at EXACTLY the same size and position, same art style, same colours, same mattresses, on the same flat magenta #FF00FF background.',
        'Change only this: remove the driver completely. The car is empty: through the side windows you see only the dark grey interior and the back of an empty seat. No person, no arms, no gun.', NOMARK + ' ' + KEY].join('\n\n'), [`${F}/traction/${name}.png`], '16:9');
  }
  if (stage === 'derived') {
    for (const id of Object.keys(CHARS)) for (let i = 0; i < 8; i++)
      add(`${F}/${id}/runup${i}.png`, ['Edit the attached running sprite. Redraw the SAME character in EXACTLY the same running pose, size and position on the same flat magenta #FF00FF background: keep the legs, feet, body and head exactly as they are.',
        'Change only the arms and gun: now both hands hold the submachine gun pointing straight up at the sky, firing, with a small muzzle flash at the top of the gun.', KEY].join('\n\n'), [`${F}/${id}/run${i}.png`]);
  }
  return J;
}
