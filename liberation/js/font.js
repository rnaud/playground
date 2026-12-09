// 5x7 bitmap font, drawn with a 1px dark drop outline so it reads over any background.
const G = {
  A: '0E11111F111111', B: '1E11111E11111E', C: '0E11101010110E', D: '1E11111111111E', E: '1F10101E10101F',
  F: '1F10101E101010', G: '0E11101711110F', H: '1111111F111111', I: '0E04040404040E', J: '0702020202120C',
  K: '11121418141211', L: '1010101010101F', M: '111B1515111111', N: '11111915131111', O: '0E11111111110E',
  P: '1E11111E101010', Q: '0E11111115120D', R: '1E11111E141211', S: '0F10100E01011E', T: '1F040404040404',
  U: '1111111111110E', V: '1111111111 0A04'.replace(' ', ''), W: '1111111515150A', X: '11110A040A1111', Y: '11110A04040404',
  Z: '1F01020408101F', 0: '0E111315191 10E'.replace(' ', ''), 1: '040C040404040E', 2: '0E11010204081F', 3: '1F02040201110E',
  4: '02060A121F0202', 5: '1F101E0101110E', 6: '0608101E11110E', 7: '1F010204080808', 8: '0E11110E11110E',
  9: '0E11110F01020C', '!': '04040404040004', '.': '00000000000C0C', ',': '000000000C0408', '-': '0000001F000000',
  ':': '000C0C000C0C00', "'": '04040800000000', '?': '0E110102040004', '/': '01010204081010', '*': '00110A040A1100',
  'É': '02041F101E101F', '+': '0004041F040400', ' ': '00000000000000', '♥': '000A1F1F0E0400',
};
const rows = {};
for (const [k, v] of Object.entries(G)) rows[k] = Array.from({ length: 7 }, (_, i) => parseInt(v.substr(i * 2, 2), 16));

export function textWidth(s, sc = 1) { return s.length * 6 * sc - sc; }

export function drawText(ctx, s, x, y, col = '#fff', sc = 1, shadow = '#1a1020') {
  s = String(s).toUpperCase();
  const pass = (c, ox, oy) => {
    ctx.fillStyle = c;
    for (let i = 0; i < s.length; i++) {
      const g = rows[s[i]] || rows['?'];
      for (let r = 0; r < 7; r++) for (let b = 0; b < 5; b++)
        if (g[r] & (16 >> b)) ctx.fillRect(x + (i * 6 + b) * sc + ox, y + r * sc + oy, sc, sc);
    }
  };
  if (shadow) { pass(shadow, sc, sc); pass(shadow, -sc > -1 ? 0 : 0, sc); pass(shadow, sc, 0); }
  pass(col, 0, 0);
}

export function drawTextC(ctx, s, cx, y, col, sc = 1, shadow) { drawText(ctx, s, Math.round(cx - textWidth(String(s), sc) / 2), y, col, sc, shadow); }
