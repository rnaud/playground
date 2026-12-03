// The Bramblewick palette, sampled from the Higgsfield concept sheets (references/gen/*) and organised into
// hue-shifted ramps, dark to light. The concepts are warm and muted: an ochre-olive autumn fen, gold-olive
// willows, rust spines, dark teal water, warm brown-grey dungeon stone, and a warm purple-black outline.
// Values are pushed a little further apart than the concepts so screens read at Game Boy contrast.
export const P = {
  ink: '#1a1014', ink2: '#33242a',
  egg: '#f9e6c0',
  stone: ['#3a3230', '#5e5448', '#877a64', '#b0a184', '#d6c8a6'],          // warm grey (path cobbles, ruins, cliffs)
  grass: ['#33281a', '#574524', '#76622e', '#8f7a3c', '#ae954e', '#d0b86a'], // ochre-olive ground
  olive: ['#2e2a14', '#4e4a20', '#706c2a', '#949034', '#bab448', '#ddd672'], // willow foliage, beetle armour
  moss: ['#26361c', '#3f5428', '#627834', '#8ca048'],                         // moss, leafy bushes
  orange: ['#4e2412', '#84401e', '#b8622a', '#de8c3c', '#f4b85c'],            // autumn shrubs and crowns
  dirt: ['#2a1c14', '#47331f', '#645039', '#7f6644', '#a08a62'],              // path bed, dungeon floor
  water: ['#0e1a22', '#163040', '#1e3a45', '#2f5a62', '#5d8f8a', '#a7cdbf'],
  bark: ['#24160e', '#3f2a18', '#5e4026', '#7f5a36', '#a07a4c'],
  brick: ['#0a0809', '#1e1a18', '#2e2924', '#3e372f', '#56493a', '#76644c'],  // dungeon walls / void border
  russet: ['#3e1414', '#772822', '#a74931', '#cc6e44'],                      // Tansy's spines
  cream: ['#c9a27a', '#f4d7b1'],
  teal: ['#1f3c3e', '#407371', '#5f9a92', '#9fcfbf'],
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
