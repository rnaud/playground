'use strict';
// Open Road's shader layer. The game draws itself with Canvas 2D as before; this takes that finished picture as a
// texture and repaints it on a WebGL2 canvas laid over the top: brushed into watercolour on textured paper, with living
// water, drifting cloud shadow, mist, aurora, rainbows and the glowing magic that marks jobs and portals.
// If WebGL2 is missing or the shader will not compile, the layer hides itself and the 2D picture underneath is the game.
//
// The paper tooth, paper fibres and pigment-pooling terms are adapted from "Watercolor pigment gathering at a drying
// edge", and the raindrop rings from "Rain rings on a pond", both in gokayfem/glsl-studies (MIT). See THIRD_PARTY.md.
(() => {
const VERT = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
const FRAG = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uScene;
uniform float uRS;                      // scene pixels to the unit: everything below works in units
uniform vec2 uView;                     // how much of the scene is shown, about its middle: the scene is drawn a little bigger than the view
uniform vec2 uRes, uSize, uAnchor;      // output size, scene size, and where the camera's target sits in the scene (all px)
uniform vec3 uCam;                      // camera x, y in the world and its turn
uniform float uTime, uSQ, uNight, uRain, uRainbow, uDawn, uPaint, uWinter;
uniform int uSeason;
uniform vec2 uShift;                    // the fraction of a scene pixel the camera was rounded by: the picture is slid by it, so it scrolls evenly
uniform vec4 uMini;                     // the minimap's centre and radius in scene px: left unpainted so it stays legible
uniform vec4 uPlayer;                   // player's place in the scene, heading on screen, speed
uniform float uWading;
uniform vec4 uFx[8];                    // magic: x, y in scene px, kind, colour or phase
uniform int uFxN;
out vec4 outColor;

float sq(float x) { return x * x; }
// ---- the world's own noise, bit for bit the same as world.js, so the shader knows where the lakes are ----
float orHash(int x, int y, int s) {
  uint h = (uint(x) * 374761393u) ^ (uint(y) * 668265263u) ^ (uint(s) * 1274126177u);
  h = (h ^ (h >> 13u)) * 1274126177u;
  return float(h ^ (h >> 16u)) / 4294967296.0;
}
float orNoise(vec2 q, float size, int salt) {
  q /= size; vec2 i = floor(q), f = q - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  int ix = int(i.x), iy = int(i.y);
  float a = orHash(ix, iy, salt), b = orHash(ix + 1, iy, salt), c = orHash(ix, iy + 1, salt), d = orHash(ix + 1, iy + 1, salt);
  return a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y;
}
float orFbm(vec2 q, float size, int salt) { return orNoise(q, size, salt) * 0.65 + orNoise(q, size * 0.43, salt + 50) * 0.35; }

// ---- paper and wash (after glsl-studies print/07) ----
float hashCell(ivec2 p) {
  uint h = uint(p.x) * 2246822519u + uint(p.y) * 3266489917u + 1597334677u;
  h ^= h >> 16u; h *= 2246822519u;
  return float(h ^ (h >> 13u)) / 4294967295.0;
}
float noise2(vec2 p) {
  ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f *= f * (3.0 - 2.0 * f);
  return mix(mix(hashCell(i), hashCell(i + ivec2(1, 0)), f.x), mix(hashCell(i + ivec2(0, 1)), hashCell(i + ivec2(1)), f.x), f.y);
}
float cloud(vec2 p) {
  float n = 0.0, weight = 0.53;
  for (int i = 0; i < 4; i++) { n += weight * noise2(p); p = mat2(1.67, 1.21, -1.21, 1.67) * p + vec2(5.1, 7.6); weight *= 0.48; }
  return n;
}
mat2 rotate(float a) { return mat2(cos(a), sin(a), -sin(a), cos(a)); }
float pulpHeight(vec2 p) {                 // the tooth of the paper: soft hills, sharper pits
  vec2 warp = vec2(noise2(p * 45.0), noise2(p * 43.0 + 4.0)) * 0.007, q = rotate(0.51) * (p + warp);
  return 0.49 * cloud((p + warp) * 63.0) + 0.31 * noise2(q * vec2(148.0, 213.0)) + 0.20 * noise2(q * vec2(326.0, 558.0));
}
float strands(vec2 p) {                    // stray fibres pressed into the sheet
  vec2 q = p * 60.0; ivec2 cell = ivec2(floor(q)); float fiber = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 id = cell + ivec2(x, y);
    vec2 local = rotate(6.28 * hashCell(id + 53)) * (q - vec2(id) - vec2(hashCell(id), hashCell(id + 19)));
    local.y += 0.16 * local.x * local.x;
    float d = length(vec2(max(abs(local.x) - 0.46, 0.0), local.y));
    fiber = max(fiber, (1.0 - smoothstep(0.018, 0.083, d)) * (0.2 + 0.8 * hashCell(id + 73)));
  }
  return fiber;
}
// Brush the picture: of the four patches of paint round a point, keep the flattest (a Kuwahara filter). Where the
// patches disagree there is an edge, and that is where pigment pools.
vec3 brushed(vec2 px, out float edge) {
  vec2 inv = 1.0 / uSize; vec3 best = vec3(0.0), lo = vec3(1.0), hi = vec3(0.0); float flat_ = 1e9;
  for (int q = 0; q < 4; q++) {
    vec2 d = vec2(q == 0 || q == 2 ? -1.0 : 1.0, q < 2 ? -1.0 : 1.0); vec3 m = vec3(0.0), s = vec3(0.0);
    for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) { vec3 c = texture(uScene, (px + d * vec2(float(i), float(j)) * 1.15) * inv).rgb; m += c; s += c * c; }
    m /= 9.0; s = abs(s / 9.0 - m * m);
    float v = s.r + s.g + s.b; if (v < flat_) { flat_ = v; best = m; }
    lo = min(lo, m); hi = max(hi, m);
  }
  edge = length(hi - lo);
  return best;
}
vec3 tint(float i) {
  return i < 0.5 ? vec3(0.47, 1.0, 0.59) : i < 1.5 ? vec3(0.42, 0.72, 1.0) : i < 2.5 ? vec3(0.77, 0.55, 1.0) : i < 3.5 ? vec3(1.0, 0.81, 0.36) : i < 4.5 ? vec3(0.5, 0.95, 1.0) : vec3(1.0, 0.6, 0.85);
}
void main() {
  vec2 frag = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y), uv = frag / uRes, px = uSize * 0.5 + (uv - 0.5) * uView;
  float keep = 1.0 - step(length(px - uMini.xy), uMini.z + 2.0), edge = 0.0;   // 0 inside the minimap
  px = clamp(px + uShift * keep, vec2(0.0), uSize - 0.01);
  vec3 col;
  if (uPaint > 0.5 && keep > 0.5) col = mix(texture(uScene, px / uSize).rgb, brushed(px, edge), 0.6); else col = texelFetch(uScene, ivec2(px * uRS), 0).rgb;   // half brushed, half as drawn: steadier when everything is moving
  // which bit of the world is under this pixel
  vec2 r = vec2(px.x - uAnchor.x, (px.y - uAnchor.y) / uSQ); float cs = cos(-uCam.z), sn = sin(-uCam.z);
  vec2 w = uCam.xy + vec2(r.x * cs + r.y * sn, -r.x * sn + r.y * cs);
  float day = 1.0 - uNight * 0.75;

  // cloud shadow sliding over the land, and the sun between
  float cl = smoothstep(0.5, 0.72, cloud(w * 0.0017 + vec2(uTime * 0.012, uTime * 0.005)));
  col *= mix(vec3(1.0 + 0.05 * day), vec3(0.76, 0.74, 0.88), cl * 0.85 * keep);

  // water: slow swell, glitter, foam running up the shore, rings where rain lands, a wake behind you
  float lake = orFbm(w, 1000.0, 3), wet = smoothstep(0.2765, 0.2735, lake) * step(col.r * 1.06, col.b) * keep;
  if (wet > 0.01 && uSeason < 3) {
    float depth = clamp((0.275 - lake) / 0.07, 0.0, 1.0);
    vec2 q = w * 0.035;
    float swell = sin(q.x * 1.3 + q.y * 0.7 + uTime * 0.9 + noise2(q * 0.5) * 5.0);
    float glint = smoothstep(0.4, 0.58, noise2(w * 0.11 + vec2(uTime * 0.25, -uTime * 0.18)) * noise2(w * 0.17 - vec2(uTime * 0.2, uTime * 0.12)));
    float foam = smoothstep(0.72, 1.0, sin(lake * 520.0 + uTime * 1.5 + noise2(w * 0.03) * 4.0)) * (1.0 - smoothstep(0.0, 0.24, depth));
    float rings = 0.0;
    if (uRain > 0.02) {                    // after glsl-studies liquids/14: each cell drops a ring that spreads and fades
      vec2 p = w / 44.0;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 id = floor(p) + vec2(float(i), float(j));
        float tick = 0.8 * uTime + hashCell(ivec2(id) + 9), t = fract(tick);
        ivec2 event = ivec2(id) + ivec2(int(floor(tick)) * 13, int(floor(tick)) * 7);
        vec2 delta = p - id - 0.13 - 0.74 * vec2(hashCell(event + 1), hashCell(event + 8));
        float wave = length(delta) - 0.9 * t, packet = exp(-sq((wave + 0.05) / (0.05 + 0.05 * t)));
        rings += smoothstep(0.0, 0.09, t) * (1.0 - smoothstep(0.5, 0.97, t)) * packet * (0.5 + 0.5 * cos(60.0 * wave));
      }
      rings *= uRain * 0.55;
    }
    float wake = 0.0;
    if (uWading > 0.5) {
      vec2 d = px - uPlayer.xy, dir = vec2(cos(uPlayer.z), sin(uPlayer.z));
      float along = dot(d, dir), side = abs(d.x * dir.y - d.y * dir.x);
      wake = (exp(-sq((side + along * 0.38) / 2.2)) + 0.5 * exp(-sq(side / 3.0))) * smoothstep(2.0, -8.0, along) * exp(along / 110.0) * min(1.0, uPlayer.w / 80.0);
    }
    col += wet * day * (vec3(0.10, 0.14, 0.16) * swell * 0.38 + vec3(1.0) * (glint * 0.28 + foam * 0.5 + rings + wake * 0.7));
  }

  // weather and sky that only a shader can do
  if (uDawn > 0.01) col = mix(col, vec3(0.99, 0.93, 0.96), uDawn * 0.42 * keep * smoothstep(0.42, 0.8, cloud(w * 0.004 + vec2(uTime * 0.01, 0.0))));   // mist lying in patches at dawn and dusk
  if (uNight > 0.3) {                      // aurora over cold country, and everywhere in winter
    float am = max(uWinter, smoothstep(0.42, 0.36, orFbm(w, 2600.0, 1))) * uNight * keep;
    if (am > 0.01) {
      float ribbon = pow(max(0.0, sin(w.x * 0.011 + sin(w.y * 0.004 + uTime * 0.15) * 3.0 + uTime * 0.25)), 5.0) * (0.45 + 0.55 * noise2(w * 0.02 + uTime * 0.1));
      col += am * ribbon * 0.34 * mix(vec3(0.15, 0.95, 0.6), vec3(0.65, 0.35, 1.0), 0.5 + 0.5 * sin(w.y * 0.006 + uTime * 0.2));
    }
  }

  // magic
  for (int k = 0; k < 8; k++) {
    if (k >= uFxN) break;
    vec4 f = uFx[k]; vec2 d = px - f.xy, gp = vec2(d.x, d.y / uSQ); float rr = length(gp), ang = atan(gp.y, gp.x); int kind = int(f.z + 0.5); vec3 t = tint(f.w);
    if (kind == 1) {                       // a beacon: a column of light over a turning ring of runes
      float column = exp(-abs(d.x) / 3.5) * smoothstep(-140.0, -6.0, d.y) * step(d.y, 2.0) * (0.55 + 0.25 * sin(d.y * 0.3 + uTime * 6.0));
      float runes = exp(-sq((rr - 30.0) / 2.2)) * (0.45 + 0.55 * step(0.0, sin(ang * 8.0 + uTime * 1.5))) + exp(-sq((rr - 22.0) / 1.2)) * 0.6;
      col += t * (column * 0.9 + runes * 0.7) * keep;
    } else if (kind == 2) {                // a portal: a whirlpool of light inside a bright rim
      float spiral = sin(ang * 3.0 + log(rr + 1.0) * 5.0 - uTime * 4.0), disc = smoothstep(24.0, 19.0, rr);
      col = mix(col, mix(vec3(0.22, 0.08, 0.5), t, 0.5 + 0.5 * spiral) * (1.35 - rr / 30.0), disc * 0.92 * keep);
      col += t * exp(-sq((rr - 23.0) / 2.4)) * 0.9 * keep;
    } else if (kind == 3) {                // an aura: flames licking round the car while it boosts
      col += t * smoothstep(28.0, 9.0, rr) * smoothstep(3.0, 11.0, rr) * noise2(vec2(ang * 3.0, rr * 0.22 - uTime * 7.0)) * 0.95;
    } else if (kind == 4) {                // a burst: a ring thrown outward once (f.w is how far along it is)
      col += vec3(1.0, 0.86, 0.5) * exp(-sq((rr - f.w * 150.0) / (3.0 + f.w * 8.0))) * (1.0 - f.w) * 1.2 * keep;
    } else {                               // a blossom: a ring of petals turning slowly
      col += t * exp(-sq((rr - 21.0 - 5.0 * pow(abs(sin(ang * 3.0 + uTime)), 3.0)) / 2.4)) * 0.75 * keep;
    }
  }
  if (uRainbow > 0.01) {                   // after the rain
    float t = (length((uv - vec2(0.5, 1.3)) * vec2(uRes.x / uRes.y, 1.0)) - 0.9) / 0.075;
    if (t > 0.0 && t < 1.0) col += uRainbow * 0.3 * keep * (0.5 + 0.5 * cos(6.2832 * (t * 0.85 + vec3(0.0, 0.33, 0.67)))) * smoothstep(0.0, 0.2, t) * smoothstep(1.0, 0.8, t);
  }
  if (uDawn > 0.01) col += vec3(1.0, 0.8, 0.55) * uDawn * 0.2 * keep * pow(noise2(vec2((uv.x + uv.y * 0.6) * 9.0, uTime * 0.05)), 3.0);   // low sun slanting in

  if (uPaint > 0.5 && keep > 0.5) {        // the paper it is painted on: fixed to the ground, so it travels with the land instead of sliding over it
    vec2 pp = w / 420.0; float tooth = pulpHeight(pp), fib = strands(pp), lum = dot(col, vec3(0.3, 0.6, 0.1));
    col *= exp(-vec3(0.5, 0.56, 0.44) * smoothstep(0.06, 0.45, edge) * 0.4);                         // pigment gathers where a wash stopped
    col *= 1.0 - (1.0 - smoothstep(0.28, 0.56, tooth)) * 0.1 * (1.0 - lum);                          // and settles in the valleys of the paper
    col = mix(vec3(lum), col, 1.1) * (0.94 + 0.1 * tooth + 0.03 * fib);
  }
  outColor = vec4(col, 1.0);
}`;

const { G, hooks } = OR, cv = document.getElementById('fx'), scene = document.getElementById('scene');
let gl = null, prog = null, tex = null, U = {}, mode = 1;                // mode 0: painted, 1: effects without the brushwork (the default), 2: off
try { const m = localStorage.getItem('open-road-fx2'); if (m != null) mode = +m; } catch (e) { /* private mode */ }
function build() {
  gl = cv.getContext && cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return false;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  for (const n of ['uScene', 'uRes', 'uSize', 'uAnchor', 'uCam', 'uTime', 'uSQ', 'uNight', 'uRain', 'uRainbow', 'uDawn', 'uPaint', 'uWinter', 'uSeason', 'uMini', 'uShift', 'uView', 'uRS', 'uPlayer', 'uWading', 'uFx', 'uFxN']) U[n] = gl.getUniformLocation(prog, n);
  return true;
}
const show = () => { const on = !!gl && mode < 2; cv.style.display = on ? 'block' : 'none'; G.fxOn = on; };
try { if (!build()) gl = null; } catch (e) { console.warn('Open Road: shader layer disabled.', e.message); gl = null; }
show();
let rainbow = 0, wasRaining = 0; const fx = new Float32Array(32);
// Everything the shader marks with light: the job you are on, passengers, a boost, a landmark just found, portals.
function magic(V) {
  let n = 0; const P = G.player, add = (x, y, kind, c) => { if (n >= 8) return; const q = V.scr(x, y); if (q[0] < -160 || q[0] > V.W + 160 || q[1] < -60 || q[1] > V.H + 200) return; fx.set([q[0], q[1], kind, c], n++ * 4); };
  if (P.boosting > 0) add(P.x, P.y, 3, 4);
  const t = hooks.target && hooks.target();
  if (t) add(t[0].x, t[0].y, 1, t[1] === '#6ab8ff' ? 1 : 2); else if (G.fare) add(G.fare.x, G.fare.y, 1, 0);
  if (!G.fare && !G.racing) for (const w of G.waiting) add(w.x, w.y, 5, 3);
  for (const fn of hooks.magic) fn(add);
  return n;
}
hooks.frame.push(() => {
  if (G.view) { const V = G.view, k = innerWidth / V.vw, ky = innerHeight / V.vh; scene.style.transform = G.fxOn ? '' : `translate(${(-V.shift[0] * k).toFixed(2)}px,${(-V.shift[1] * ky).toFixed(2)}px) scale(${(V.W / V.vw + 0.003).toFixed(4)},${(V.H / V.vh + 0.003).toFixed(4)})`; }   // without the shader, the canvas crops and slides itself
  if (!G.fxOn || !G.view) return;
  const V = G.view, P = G.player, dpr = Math.min(window.devicePixelRatio || 1, 2), W = Math.min(1600, Math.round(innerWidth * dpr)), H = Math.round(W * innerHeight / innerWidth);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const raining = G.wx.kind === 'rain' ? G.wx.amount : 0;                 // a rainbow comes out as the rain eases
  if (raining < wasRaining && raining < 0.5 && V.night < 0.3) rainbow = 1; wasRaining = raining; rainbow = Math.max(0, rainbow - 0.0012);
  const clock = G.clock, dawn = Math.max(0, 1 - Math.abs(clock - 0.29) / 0.06, 1 - Math.abs(clock - 0.78) / 0.06);
  gl.viewport(0, 0, W, H); gl.useProgram(prog); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scene);
  const q = V.scr(P.x, P.y);
  gl.uniform1i(U.uScene, 0); gl.uniform2f(U.uRes, W, H); gl.uniform2f(U.uSize, V.W, V.H); gl.uniform2f(U.uAnchor, V.ax, V.ay); gl.uniform3f(U.uCam, V.cam.x, V.cam.y, V.cam.a);
  gl.uniform1f(U.uTime, G.t % 3600); gl.uniform1f(U.uSQ, OR.SQ); gl.uniform1f(U.uNight, V.night); gl.uniform1f(U.uRain, raining); gl.uniform1f(U.uRainbow, rainbow * (1 - raining)); gl.uniform1f(U.uDawn, dawn);
  gl.uniform1f(U.uPaint, mode === 0 ? 1 : 0); gl.uniform1f(U.uWinter, G.season === 3 ? 1 : 0); gl.uniform1i(U.uSeason, G.season); gl.uniform4f(U.uMini, V.mx, V.my, V.mr, 0); gl.uniform2f(U.uShift, V.shift[0], V.shift[1]); gl.uniform2f(U.uView, V.vw, V.vh); gl.uniform1f(U.uRS, scene.width / V.W);
  gl.uniform4f(U.uPlayer, q[0], q[1] - P.z * OR.LIFT, P.heading - V.cam.a, OR.speedOf(P)); gl.uniform1f(U.uWading, P.surf && P.surf.water ? 1 : 0);
  const n = magic(V); gl.uniform4fv(U.uFx, fx); gl.uniform1i(U.uFxN, n);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
});
addEventListener('keydown', e => {
  if (e.key.toLowerCase() !== 'p' || e.repeat || G.paused || !gl) return;
  mode = (mode + 1) % 3; show(); try { localStorage.setItem('open-road-fx2', mode); } catch (err) { /* fine */ }
  OR.toast(['Painted in watercolour', 'Effects on, brushwork off', 'Shader effects off'][mode], 'season');
});
OR.fx = { FRAG, VERT, ok: () => !!gl };
})();
