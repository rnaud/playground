// The Bramblewick palette: 60 colours in hue-shifted ramps, dark to light (see docs/ART.md).
// Shadows lean blue/purple, lights lean yellow. Tiles use the earthy ramps, sprites the saturated ones.
export const P = {
  ink: '#120d1a', ink2: '#2a2238',
  stone: ['#3c364c', '#5e5870', '#8a8498', '#b8b2c0'],
  egg: '#f2e6c4',
  grass: ['#1d2b26', '#2d4532', '#466236', '#6a8040', '#93a052', '#bcc070'],
  moss: ['#152428', '#223c3a'],
  dirt: ['#3a2826', '#5a4030', '#82623c', '#ac8c58', '#d2b882'],
  water: ['#121c38', '#1c3858', '#2a5e7c', '#46909c', '#86c8bc'],
  bark: ['#2a1a20', '#48302a', '#6e4a34', '#94704a'],
  brick: ['#17131f', '#262236', '#3a3650', '#56526c', '#7a7690'],
  russet: ['#5e2420', '#9c4a2a', '#d0844a', '#f0b878'],
  cream: ['#c89870', '#f0d4a4'],
  teal: ['#0e4248', '#1a7c74', '#3ec0a0', '#9ef0c8'],
  red: ['#40102a', '#901c38', '#d8404a', '#ff8c78'],
  gold: ['#5e3c12', '#b8841e', '#f0cc48', '#fff0a0'],
  violet: ['#24123c', '#542a78', '#9058c0', '#cca0f0'],
  flame: ['#a83c18', '#ec7c20', '#ffc450', '#fff2b0'],
  leaf: ['#1e4c2c', '#2f7a34', '#5aa838', '#a0d050'],
};

// Every colour once, for checks and the palette strip on the title screen.
export const ALL = [];
for (const v of Object.values(P)) for (const c of [].concat(v)) ALL.push(c);

export function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
