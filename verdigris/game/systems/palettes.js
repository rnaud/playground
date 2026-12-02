// game/systems/palettes.js — per-district output palettes for the optional final palette pass
// (renderer.setPalette). Hexes come literally from docs/ART.md §2 (district) + §3 (Wren) + shared emissives.
// strength: default blend toward the snapped colour (0 = pass off). Tuned by on/off screenshot comparison;
// see STATUS.md CHANGELOG for the verdict per district. Override at runtime: ?pal=0|1|0.5 or game.setPalette().

const WREN = ['#141418', '#1e1f24', '#2c2d34', '#1c5a50', '#2f8a78', '#4fb8a0', '#3a2a20', '#5a4030', '#b8803a', '#e0b060']; // blade greys left out: they captured fog
const GLOW = ['#ff9030', '#ffb050', '#fff0c0', '#ffd070', '#fff4c0', '#e05040'];

export const PALETTES = {
  A: { strength: 0, colors: ['#00080a', '#071716', '#131b18', '#16221c', '#20261a', '#272b21', '#34372d', '#6e5238', '#a97352', '#c08a5a',
    '#192f31', '#1d383a', '#214447', '#284b51', '#425956', '#285659', '#89a692', '#c3fddc', '#12352d'] },
  B: { strength: 0, colors: ['#000000', '#03160a', '#081d10', '#0a2a18', '#0d301e', '#10412b', '#184631', '#1c5842', '#3b8972',
    '#27a9a1', '#59bbb2', '#62fefa', '#d8fffb', '#ba6955', '#ffb070'] },
  C: { strength: 0, colors: ['#011109', '#031c16', '#001c12', '#022a1c', '#043b29', '#0a412f', '#0e4333', '#0e4e3e', '#125545', '#0d4a3f',
    '#1a5b4b', '#1d6b5a', '#1f6f61', '#2e7a68', '#449d88', '#62d5c0', '#70dac6', '#726f40', '#e8c070', '#fff0b0', '#78b277', '#408458'] },
  D: { strength: 0, colors: ['#060a09', '#0d1314', '#101819', '#161a1f', '#20232b', '#272f38', '#2e3844', '#3d3f54', '#403e4e', '#5a5468',
    '#693b49', '#8a4a2a', '#aa534e', '#745364', '#7c586c', '#b35a64', '#c8636c', '#d96160', '#ed7672', '#ff785b', '#ffb08a', '#28312e', '#3b2c40', '#ff4030'] },
  E: { strength: 0, colors: ['#020c10', '#06202a', '#0a2e36', '#14383c', '#1e4a4a', '#3fa89a', '#7fe8d0', '#9ffff0', '#2a3a30', '#5a3a2a', '#12352d', '#214447'] },
  F: { strength: 0, colors: ['#00080a', '#131b18', '#20261a', '#214447', '#284b51', '#425956', '#89a692', '#2f6a5a', '#4f9a80', '#8fd6b8', '#bfeed8',
    '#6e5238', '#ed7672', '#ff785b', '#ffb08a', '#20232b', '#5a5468', '#c8636c'] },
};

// colours actually uploaded for a district: district + Wren + shared glow (deduplicated)
export function paletteFor(district) {
  const P = PALETTES[district]; if (!P) return null;
  return { colors: [...new Set([...P.colors, ...WREN, ...GLOW])], strength: P.strength };
}
