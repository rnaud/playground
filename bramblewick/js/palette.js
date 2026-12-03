// The Bramblewick palette, sampled from the Higgsfield concept sheets (references/gen/*) and organised into
// hue-shifted ramps, dark to light. The concepts are warm and muted: an ochre-olive autumn fen, gold-olive
// willows, rust spines, dark teal water, warm brown-grey dungeon stone, and a warm purple-black outline.
// Phase 3 applies GBC/Mina graphic rules on top: the walkable ground is the lightest, quietest value; obstacles
// are mid-dark, saturated and outlined; the hero is the one saturated red and has the most contrast on screen.
export const P = {
  floor: ['#2a1e18', '#463428', '#5e4a38', '#7a644c', '#96806a'],          // dungeon flagstones (warm grey-brown, after references/gen2/dun-a)
  egg: '#f9e6c0', sod: '#4e5e1c', lawn: '#687a26', ink: '#1a1014', ink2: '#2a2418',   // lawn: clover patches; sod: meadow shade
  stone: ['#2a2c2c', '#4a4e4c', '#6e7470', '#9aa098', '#c8ccc0'],          // cool mossy grey (rocks, ruins, cliffs)
  grass: ['#222a0c', '#3a4614', '#566820', '#76882c', '#94a03a', '#b8b85a'], // olive fen ground (references/gen2/fen-a)
  olive: ['#2a300c', '#4e5a16', '#7c8a22', '#a8b030', '#ccc848', '#ece890'], // olive-gold willow curtains
  moss: ['#1e3412', '#34561c', '#56802a', '#88aa3c'],                         // moss, leafy bushes
  orange: ['#4a1a08', '#86300e', '#c0501a', '#e07a2a', '#f4a848'],            // bracken, fallen leaves, autumn crowns
  dirt: ['#4a3018', '#7a5630', '#a8804c', '#c8a266', '#e0c088'],              // worn path
  water: ['#0a1c22', '#123438', '#1c4c50', '#2c6a6a', '#5a9a90', '#a8d8c8'],  // dark teal fen water
  bark: ['#1e140e', '#3a281a', '#5a4028', '#7a5a38', '#a07c50'],              // twisted dark trunks
  brick: ['#120c0a', '#2a1c14', '#3e2a1c', '#5a3e28', '#76563a', '#967250'],  // earthen dungeon walls
  russet: ['#4a0a12', '#8e1a1c', '#d2402a', '#f47a48'],                      // Tansy's spines
  cream: ['#d8a070', '#fce4b8'],
  teal: ['#0c3a40', '#14807a', '#2ec4a8', '#a0f0d8'],
  red: ['#4a1420', '#9a2c2a', '#d44630', '#f08a62'],
  gold: ['#5e3c12', '#a36c34', '#e5ba5d', '#fbe9a0'],
  violet: ['#2a1438', '#583072', '#9060b0', '#c8a0e0'],
  root: ['#5e5040', '#9a8a70', '#cfc0a0', '#ece0c4'],                        // pale roots in the dungeon walls
  flame: ['#9a3412', '#d18533', '#ebcc81', '#fff2c4'],
};
P.leaf = P.moss;   // older name

export const ALL = [];
for (const v of Object.values(P)) for (const c of [].concat(v)) if (!ALL.includes(c)) ALL.push(c);

export function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
