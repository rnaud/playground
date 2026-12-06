import { CHARACTERS } from './characters.js';
import { MONSTERS } from './monsters.js';

export const PLAYABLE = { ...CHARACTERS, ...MONSTERS };
export const playLabel = (asset) => asset.label.replace(/^Generated: /, '').split(' (')[0];
// Preserve proportions while fitting oversized/tiny characters to the shared controller.
export const playerScale = (height) => Math.max(0.8, Math.min(1.5, height)) / height;
// Creature gaits were authored for slow NPCs. Keep their feet readable at player speed.
export function playerAnimationSpeed(rig, speed, scale) {
  const local = speed / scale, cap = rig.H * 1.25;
  return rig.beast ? cap * Math.tanh(local / cap) : local;
}

/** Creatures keep their own animation vocabulary; never feed a humanoid pose into a beast rig. */
export function playerClip(rig, requested, moving = false) {
  const clips = rig.clips;
  if (clips[requested]) return requested;
  const choices = requested === 'hurt' ? ['hit', 'idle']
    : ['punch', 'dive', 'slidekick'].includes(requested) ? ['attack', 'bite', 'lunge', 'move', 'idle']
    : ['jump', 'double', 'triple', 'backflip', 'sideflip', 'wallkick', 'long', 'fall', 'pound'].includes(requested) ? ['jump', 'leap', 'move', 'idle']
    : moving ? ['move', 'walk', 'idle'] : ['idle', 'rest'];
  return choices.find((key) => clips[key]) || Object.keys(clips)[0];
}
