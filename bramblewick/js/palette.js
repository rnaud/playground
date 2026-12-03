// The Bramblewick palette, sampled from the Higgsfield concept sheets (references/gen/*) and organised into
// hue-shifted ramps, dark to light. The concepts are warm and muted: an ochre-olive autumn fen, gold-olive
// willows, rust spines, dark teal water, warm brown-grey dungeon stone, and a warm purple-black outline.
// Phase 3 applies GBC/Mina graphic rules on top: the walkable ground is the lightest, quietest value; obstacles
// are mid-dark, saturated and outlined; the hero is the one saturated red and has the most contrast on screen.
export const P = {
  floor: ['#2a1c14', '#47331f', '#645039', '#7f6644', '#a08a62'],          // dungeon floor (the dungeon stays dark)
  ink: '#1a1014', ink2: '#33242a',
  egg: '#f9e6c0', sod: '#b4a248', lawn: '#c0c254',   // lawn: the base of grass-zone tiles   // sod: the one shade of the meadow (tree shadows)
  stone: ['#2c2830', '#5c5864', '#8e8a96', '#c4c0c4', '#eeeae2'],          // warm grey (path cobbles, ruins, cliffs)
  grass: ['#3a3612', '#5e7020', '#8ea42c', '#d8c868', '#ecdc8c', '#f8f0bc'], // ochre-olive ground
  olive: ['#16260c', '#245218', '#3e8020', '#68ac2c', '#9cd040', '#d8f080'], // willow foliage, beetle armour
  moss: ['#14321a', '#225c24', '#3a8c2c', '#6cbc40'],                         // moss, leafy bushes
  orange: ['#4a2808', '#7a4210', '#c07818', '#e8a838', '#f8d068'],            // autumn shrubs and crowns
  dirt: ['#4a2c18', '#8a5c34', '#bc8c58', '#dcb07c', '#f0d4a4'],              // path bed, dungeon floor
  water: ['#081638', '#0e3470', '#1a5cae', '#3890d8', '#78c4f0', '#d0f0ff'],
  bark: ['#2a140a', '#5a2e14', '#8a4c22', '#b87438', '#e0a058'],
  brick: ['#0a0809', '#1e1a18', '#2e2924', '#3e372f', '#56493a', '#76644c'],  // dungeon walls / void border
  russet: ['#4a0a12', '#8e1a1c', '#d2402a', '#f47a48'],                      // Tansy's spines
  cream: ['#d8a070', '#fce4b8'],
  teal: ['#0c3a40', '#14807a', '#2ec4a8', '#a0f0d8'],
  red: ['#4a1420', '#9a2c2a', '#d44630', '#f08a62'],
  gold: ['#5e3c12', '#a36c34', '#e5ba5d', '#fbe9a0'],
  violet: ['#2a1438', '#583072', '#9060b0', '#c8a0e0'],
  flame: ['#9a3412', '#d18533', '#ebcc81', '#fff2c4'],
};
P.leaf = P.moss;   // older name

export const ALL = [];
for (const v of Object.values(P)) for (const c of [].concat(v)) if (!ALL.includes(c)) ALL.push(c);

export function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
