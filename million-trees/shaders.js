// WGSL sources. Everything is generated on the GPU: terrain, tree placement, culling and the impostor atlases.

export const consts = (C) => /* wgsl */ `
const WORLD: f32 = ${C.world.toFixed(1)};
const HM: f32 = ${C.hm.toFixed(1)};
const WATER: f32 = ${C.water.toFixed(2)};
`;

export const noise = /* wgsl */ `
fn hashU(x: u32) -> u32 {
  let v = x * 747796405u + 2891336453u;
  let w = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u;
  return (w >> 22u) ^ w;
}
fn hash2i(c: vec2i) -> u32 { return hashU((bitcast<u32>(c.x) * 1597334677u) ^ hashU(bitcast<u32>(c.y))); }
fn grad2(c: vec2i) -> vec2f {
  let a = f32(hash2i(c)) * (6.2831853 / 4294967296.0);
  return vec2f(cos(a), sin(a));
}
fn gnoise(p: vec2f) -> f32 {
  let i = vec2i(floor(p));
  let f = p - floor(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(grad2(i), f);
  let b = dot(grad2(i + vec2i(1, 0)), f - vec2f(1.0, 0.0));
  let c = dot(grad2(i + vec2i(0, 1)), f - vec2f(0.0, 1.0));
  let d = dot(grad2(i + vec2i(1, 1)), f - vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.41;
}
fn fbm(p0: vec2f, oct: i32) -> f32 {
  var p = p0; var amp = 0.5; var sum = 0.0; var nrm = 0.0;
  for (var i = 0; i < oct; i++) {
    sum += amp * gnoise(p); nrm += amp;
    p = mat2x2f(1.6, 1.2, -1.2, 1.6) * p + vec2f(5.3, 1.7);
    amp *= 0.5;
  }
  return sum / nrm;
}
fn ridged(p0: vec2f, oct: i32) -> f32 {
  var p = p0; var amp = 0.5; var sum = 0.0; var nrm = 0.0; var prev = 1.0;
  for (var i = 0; i < oct; i++) {
    var n = 1.0 - abs(gnoise(p));
    n = n * n;
    sum += amp * n * prev; nrm += amp;
    prev = n;
    p = mat2x2f(1.6, 1.2, -1.2, 1.6) * p + vec2f(3.1, 7.7);
    amp *= 0.5;
  }
  return sum / nrm;
}
`;

const heightFns = /* wgsl */ `
fn terrainHeight(p: vec2f) -> f32 {
  let warp = vec2f(fbm(p * 0.00045 + vec2f(1.7, 9.2), 3), fbm(p * 0.00045 + vec2f(8.3, 2.8), 3));
  let q = p + warp * 380.0;
  let cont = fbm(q * 0.00032, 4);
  let mountain = smoothstep(-0.02, 0.42, cont);
  var h = 34.0 + cont * 90.0;
  let r = ridged(q * 0.0011, 5);
  h += r * r * 340.0 * mountain;
  h += fbm(q * 0.0045, 4) * (7.0 + 22.0 * mountain);
  let lake = fbm(p * 0.0007 + vec2f(40.0, 13.0), 3);
  h -= smoothstep(0.12, 0.42, lake) * 80.0 * (1.0 - mountain);
  let e = max(abs(p.x), abs(p.y)) / (WORLD * 0.5);
  h += smoothstep(0.8, 0.99, e) * (240.0 + r * 160.0);
  return h;
}
fn forestDensity(p: vec2f, h: f32, slope: f32) -> f32 {
  let n = fbm(p * 0.0013 + vec2f(31.7, 11.3), 5) * 0.5 + 0.5;
  var d = smoothstep(0.33, 0.47, n);
  let treeline = 335.0 + fbm(p * 0.003 + vec2f(3.0, 5.0), 2) * 45.0;
  d *= 1.0 - smoothstep(treeline - 50.0, treeline, h);
  d *= smoothstep(WATER + 1.5, WATER + 5.0, h);
  d *= 1.0 - smoothstep(0.65, 1.05, slope);
  return clamp(d, 0.0, 1.0);
}
`;

export const sampleHM = /* wgsl */ `
fn sampleHM(tex: texture_2d<f32>, p: vec2f) -> vec2f {
  let t = clamp((p / WORLD + 0.5) * (HM - 1.0), vec2f(0.0), vec2f(HM - 1.001));
  let i = vec2i(floor(t));
  let f = t - floor(t);
  let a = textureLoad(tex, i, 0).xy;
  let b = textureLoad(tex, i + vec2i(1, 0), 0).xy;
  let c = textureLoad(tex, i + vec2i(0, 1), 0).xy;
  let d = textureLoad(tex, i + vec2i(1, 1), 0).xy;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
`;

export const heightGen = (C) => consts(C) + noise + heightFns + /* wgsl */ `
@group(0) @binding(0) var outTex: texture_storage_2d<rg32float, write>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u32(HM) || id.y >= u32(HM)) { return; }
  let p = (vec2f(id.xy) / (HM - 1.0) - 0.5) * WORLD;
  let e = WORLD / (HM - 1.0);
  let h = terrainHeight(p);
  let hx = terrainHeight(p + vec2f(e, 0.0));
  let hz = terrainHeight(p + vec2f(0.0, e));
  let slope = length(vec2f(hx - h, hz - h)) / e;
  textureStore(outTex, id.xy, vec4f(h, forestDensity(p, h, slope), 0.0, 0.0));
}
`;

const instStruct = /* wgsl */ `
struct Inst { pos: vec3f, pk: u32 };
`;

export const place = (C) => consts(C) + noise + sampleHM + instStruct + /* wgsl */ `
const GRID: u32 = ${C.grid}u;
const SPACING: f32 = ${C.spacing.toFixed(3)};
@group(0) @binding(0) var hm: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> instances: array<Inst>;
@group(0) @binding(2) var<storage, read_write> counter: array<atomic<u32>>;
fn rnd(s: ptr<function, u32>) -> f32 { *s = hashU(*s); return f32(*s) / 4294967296.0; }
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= GRID || id.y >= GRID) { return; }
  var seed = hashU(id.x * 73856093u) ^ hashU(id.y * 19349663u + 83492791u);
  let p = (vec2f(id.xy) + 0.1 + 0.8 * vec2f(rnd(&seed), rnd(&seed))) * SPACING - WORLD * 0.5;
  let s = sampleHM(hm, p);
  if (rnd(&seed) > s.y) { return; }
  // 0 pine, 1 oak, 2 birch, 3 fir, 4 maple, 5 poplar
  let patch_ = gnoise(p * 0.0022) * 0.55 + gnoise(p * 0.009) * 0.25;
  let coniferP = smoothstep(90.0, 230.0, s.x + patch_ * 140.0);
  var species = 0u;
  if (rnd(&seed) < coniferP) {
    species = select(0u, 3u, gnoise(p * 0.003 + vec2f(4.0, 1.0)) + 0.3 * gnoise(p * 0.02) + (s.x - 210.0) / 260.0 > 0.0);
  } else {
    let m = gnoise(p * 0.0035 + vec2f(9.0, 2.0)) + 0.25 * gnoise(p * 0.02);
    let wet = 1.0 - smoothstep(4.0, 20.0, s.x);
    if (rnd(&seed) < wet * 0.65) { species = 5u; }
    else if (m > 0.22) { species = 2u; }
    else if (m + 0.35 * gnoise(p * 0.03) < -0.3 && rnd(&seed) < 0.6) { species = 4u; }
    else { species = select(1u, 5u, gnoise(p * 0.006 + vec2f(2.0, 7.0)) > 0.45); }
  }
  let scale = rnd(&seed);
  let yaw = rnd(&seed);
  let tint = clamp(0.5 + gnoise(p * 0.0045 + vec2f(3.0, 8.0)) * 0.75 + (rnd(&seed) - 0.5) * 0.35, 0.0, 1.0);
  let pk = species | (u32(yaw * 511.0) << 3u) | (u32(scale * 1023.0) << 12u) | (u32(tint * 1023.0) << 22u);
  let idx = atomicAdd(&counter[0], 1u);
  if (idx >= GRID * GRID) { return; }
  instances[idx] = Inst(vec3f(p.x, s.x - 0.2, p.y), pk);
}
`;

export const cull = instStruct + /* wgsl */ `
struct Cull {
  planes: array<vec4f, 6>,
  lodRef: vec4f,   // xyz camera, w mesh distance
  params: vec4f,   // band, max distance, first band edge, log of the band ratio
  caps: vec4u,     // mesh cap, impostor cap, list base, record base
  bounds: array<vec4f, 6>,
  bstart: array<vec4u, 5>,   // where each distance band starts inside a species' impostor region (NB + 1 entries)
};
@group(0) @binding(0) var<uniform> C: Cull;
@group(0) @binding(1) var<storage, read> instances: array<Inst>;
@group(0) @binding(2) var<storage, read> counter: array<u32>;
@group(0) @binding(3) var<storage, read_write> args: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> visible: array<u32>;

// Records per set: one mesh list per species (0..5), then NB impostor lists per species, nearest band first.
const NB: u32 = 16u;
const NREC: u32 = 102u;
var<workgroup> lcount: array<atomic<u32>, 102>;
var<workgroup> lbase: array<u32, 102>;

fn bandStart(b: u32) -> u32 { return C.bstart[b / 4u][b % 4u]; }
fn recCap(rec: u32) -> u32 {
  if (rec < 6u) { return C.caps.x; }
  let b = (rec - 6u) % NB;
  return bandStart(b + 1u) - bandStart(b);
}
fn regionStart(rec: u32) -> u32 {
  let per = C.caps.x + C.caps.y;
  if (rec < 6u) { return C.caps.z + rec * per; }
  let k = rec - 6u;
  return C.caps.z + (k / NB) * per + C.caps.x + bandStart(k % NB);
}
fn emit(rec: u32, idx: u32, v: u32) {
  if (idx < recCap(rec)) { visible[regionStart(rec) + idx] = v; }
}

@compute @workgroup_size(256)
fn cullMain(@builtin(global_invocation_id) gid: vec3u, @builtin(local_invocation_index) li: u32) {
  if (li < NREC) { atomicStore(&lcount[li], 0u); }
  workgroupBarrier();
  let i = gid.x;
  var recA = 999u; var recB = 999u; var ia = 0u; var ib = 0u;
  if (i < counter[0]) {
    let inst = instances[i];
    let sp = inst.pk & 7u;
    let sc = 0.7 + 0.6 * f32((inst.pk >> 12u) & 1023u) / 1023.0;
    let b = C.bounds[sp];
    let center = inst.pos + vec3f(0.0, b.y * sc, 0.0);
    let rad = (b.w + length(b.xz)) * sc;
    var vis = true;
    for (var k = 0; k < 6; k++) {
      if (dot(C.planes[k].xyz, center) + C.planes[k].w < -rad) { vis = false; }
    }
    let dist = distance(center, C.lodRef.xyz);
    if (dist > C.params.y) { vis = false; }
    if (vis) {
      let md = C.lodRef.w;
      if (dist < md + C.params.x) { recA = sp; ia = atomicAdd(&lcount[recA], 1u); }
      if (dist >= md) {
        let band = u32(clamp(1.0 + floor(log(max(dist, 1.0) / C.params.z) / C.params.w), 0.0, f32(NB) - 1.0));
        recB = 6u + sp * NB + band; ib = atomicAdd(&lcount[recB], 1u);
      }
    }
  }
  workgroupBarrier();
  if (li < NREC) {
    let n = atomicLoad(&lcount[li]);
    var base = 0u;
    if (n > 0u) { base = atomicAdd(&args[(C.caps.w + li) * 5u + 1u], n); }
    lbase[li] = base;
  }
  workgroupBarrier();
  if (recA != 999u) { emit(recA, lbase[recA] + ia, i); }
  if (recB != 999u) { emit(recB, lbase[recB] + ib, i); }
}

@compute @workgroup_size(128)
fn finalize(@builtin(local_invocation_index) li: u32) {
  if (li >= NREC) { return; }
  let at = (C.caps.w + li) * 5u + 1u;
  atomicStore(&args[at], min(atomicLoad(&args[at]), recCap(li)));
}
`;

const meshIn = /* wgsl */ `
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec3f,
  @location(2) uv: vec2f,
  @location(3) col: vec4f,
  @location(4) wnd: vec4f,
};
`;

// Hemi-octahedral mapping shared by the baker and the runtime.
const octa = /* wgsl */ `
fn hemiOctEncode(d: vec3f) -> vec2f {
  let p = d.xz / (abs(d.x) + abs(d.y) + abs(d.z));
  return vec2f(p.x + p.y, p.x - p.y);
}
fn hemiOctDecode(e: vec2f) -> vec3f {
  let p = vec2f(e.x + e.y, e.x - e.y) * 0.5;
  return normalize(vec3f(p.x, 1.0 - abs(p.x) - abs(p.y), p.y));
}
fn frameDir(f: vec2f, n: f32) -> vec3f { return hemiOctDecode(f / (n - 1.0) * 2.0 - 1.0); }
fn frameBasis(d: vec3f) -> mat3x3f {
  var r = vec3f(1.0, 0.0, 0.0);
  if (abs(d.y) < 0.999) { r = normalize(cross(vec3f(0.0, 1.0, 0.0), d)); }
  return mat3x3f(r, cross(d, r), d);
}
`;

export const bake = meshIn + /* wgsl */ `
struct BakeU { R: vec4f, U: vec4f, D: vec4f, C: vec4f };
@group(0) @binding(0) var<uniform> B: BakeU;
@group(0) @binding(1) var treeTex: texture_2d_array<f32>;
@group(0) @binding(2) var samp: sampler;
struct BOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) nrm: vec3f,
  @location(2) col: vec4f,
  @location(3) d: f32,
  @location(4) wnd: vec4f,
};
@vertex fn vsBake(v: VIn) -> BOut {
  var o: BOut;
  let P = v.pos - B.C.xyz;
  let r = B.C.w;
  o.d = dot(P, B.D.xyz) / r;
  o.pos = vec4f(dot(P, B.R.xyz) / r, dot(P, B.U.xyz) / r, 0.5 - 0.5 * o.d, 1.0);
  o.uv = v.uv; o.nrm = v.nrm; o.col = v.col; o.wnd = v.wnd;
  return o;
}
struct BTargets { @location(0) albedo: vec4f, @location(1) normal: vec4f };
@fragment fn fsBake(i: BOut) -> BTargets {
  let layer = i32(i.col.a * 255.0 + 0.5);
  let t = textureSampleBias(treeTex, samp, i.uv, layer, -1.0);
  let mossT = textureSampleBias(treeTex, samp, i.uv * 1.7, 12, -1.0);
  if (t.a < 0.5) { discard; }
  var rgb = t.rgb;
  if (layer == 11) { rgb = mix(t.rgb, mossT.rgb, smoothstep(0.15, 0.6, i.wnd.x)) * 1.15; }
  var o: BTargets;
  // Albedo stored gamma-2 encoded for 8-bit precision; premultiplied by (binary) coverage.
  o.albedo = vec4f(sqrt(clamp(rgb * i.col.rgb, vec3f(0.0), vec3f(1.0))), 1.0);
  o.normal = vec4f(normalize(i.nrm) * 0.5 + 0.5, i.d * 0.5 + 0.5);
  return o;
}
`;

// 2x2 box filter of premultiplied colour + "premultiplied" normal/depth (0.5 = empty).
export const downsample = /* wgsl */ `
@group(0) @binding(0) var srcA: texture_2d<f32>;
@group(0) @binding(1) var srcN: texture_2d<f32>;
@group(0) @binding(2) var dstA: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(3) var dstN: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let dims = textureDimensions(dstA);
  if (id.x >= dims.x || id.y >= dims.y) { return; }
  let s = vec2i(id.xy) * 2;
  var a = vec4f(0.0); var n = vec4f(0.0);
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1u);
    a += textureLoad(srcA, s + o, 0);
    n += textureLoad(srcN, s + o, 0);
  }
  textureStore(dstA, id.xy, a * 0.25);
  textureStore(dstN, id.xy, n * 0.25);
}
`;

const frame = /* wgsl */ `
struct Frame {
  viewProj: mat4x4f,
  invViewProj: mat4x4f,
  shadowMat: mat4x4f,
  camPos: vec4f,      // xyz, time
  camFwd: vec4f,
  sunDir: vec4f,
  sunColor: vec4f,
  skyZenith: vec4f,
  skyHorizon: vec4f,
  groundColor: vec4f,
  fog: vec4f,         // density, height falloff, max distance, shadows on
  lod: vec4f,         // mesh distance, band, impostor max distance
  wind: vec4f,        // dir x, dir z, strength, enabled
  view: vec4f,        // mode (0 perspective, 1 directional), dir xyz
  opts: vec4f,        // debug lod, frame blend, shadow pass, atlas species
  screen: vec4f,      // w, h, shadow extent, parallax
};
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var heightTex: texture_2d<f32>;
@group(0) @binding(2) var shadowTex: texture_depth_2d;
@group(0) @binding(3) var shadowSamp: sampler_comparison;
@group(0) @binding(4) var linSamp: sampler;
@group(0) @binding(5) var repSamp: sampler;
@group(0) @binding(6) var cloudTex: texture_2d<f32>;
@group(0) @binding(7) var billowTex: texture_3d<f32>;   // r: billow fbm, g: fine fbm (tileable 64^3)
@group(0) @binding(8) var coverTex: texture_2d<f32>;    // r: cloud coverage (tileable, 8 noise units)

// Gust-front wind, after glsl-studies common/wind.glsl: a damped spring driven by sin(phase/2)^8 gusts,
// sampled at a phase that travels across the world, so fronts sweep through the grass and trees.
fn wSpring(phase: f32, n: f32) -> f32 {
  let r = n / 3.35;
  let re = 1.0 - r * r;
  let loss = 0.48 * r;
  return (re * cos(n * phase) + loss * sin(n * phase)) / (re * re + loss * loss);
}
fn wTrait(id: u32, stream: u32) -> f32 {
  var x = id * 747796405u + stream * 2891336453u + 1u;
  x = x ^ (x >> 16u); x = x * 2246822519u; x = x ^ (x >> 13u); x = x * 3266489917u; x = x ^ (x >> 16u);
  return f32(x >> 8u) / 16777216.0;
}
// Returns bend, roll, flutter, and the gust load (for highlights).
fn windAt(anchor: vec3f, id: u32) -> vec4f {
  if (F.wind.w < 0.5) { return vec4f(0.0); }
  let period = 4.2;
  let wv = vec3f(F.wind.x, 0.0, F.wind.y) / 48.0;
  let cycles = (F.camPos.w % (3.0 * period)) / period - dot(anchor, wv);
  let env = 0.84 + 0.16 * cos(2.0943951 * cycles);
  let lag = 0.035 * (wTrait(id, 0u) - 0.5);
  let phase = 6.2831853 * fract(cycles - lag);
  let strength = clamp(F.wind.z * 0.85 * env, 0.0, 1.0);
  var gust = 0.5 - 0.5 * cos(phase); gust = gust * gust; gust = gust * gust;
  let bend = (35.0 - 56.0 * wSpring(phase, 1.0) + 28.0 * wSpring(phase, 2.0) - 8.0 * wSpring(phase, 3.0) + wSpring(phase, 4.0)) / 128.0;
  let load = strength * gust;
  let flutter = smoothstep(0.18, 0.76, load);
  let fp = 6.2831853 * wTrait(id, 1u);
  return vec4f(strength * bend * mix(0.82, 1.18, wTrait(id, 2u)),
               (0.16 * load + 0.43 * flutter * sin(8.0 * phase + fp - 0.55)) * mix(0.75, 1.25, wTrait(id, 3u)),
               flutter * sin(8.0 * phase + fp - 1.18) * mix(0.75, 1.25, wTrait(id, 3u)),
               gust);
}

fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }

// Alpha-to-coverage done by hand, so it works on HDR formats without an alpha channel.
struct CoverageOut { @location(0) color: vec4f, @builtin(sample_mask) mask: u32 };
// Mesh <-> impostor crossfade: of each pixel's 4 MSAA samples, the impostor takes round(4 * fade) (dithered)
// and the mesh takes exactly the others, so the two never overlap or leave holes.
fn lodMask(fade: f32, p: vec2f, impostor: bool) -> u32 {
  let k = u32(clamp(floor(fade * 4.0 + ign(p + vec2f(31.0, 17.0))), 0.0, 4.0));
  let m = (1u << k) - 1u;
  let r = u32(ign(p * 1.3 + vec2f(7.0, 2.0)) * 4.0) & 3u;
  var rot = ((m << r) | (m >> ((4u - r) & 3u))) & 15u;
  if (r == 0u) { rot = m; }
  return select((~rot) & 15u, rot, impostor);
}
fn withCoverage(c: vec3f, a: f32, p: vec2f) -> CoverageOut {
  let k = u32(clamp(floor(a * 4.0 + ign(p + vec2f(17.0, 5.0))), 0.0, 4.0));
  let m = (1u << k) - 1u;
  let r = u32(ign(p * 1.7 + vec2f(3.0, 11.0)) * 4.0) & 3u;
  var o: CoverageOut;
  o.color = vec4f(c, 1.0);
  o.mask = ((m << r) | (m >> ((4u - r) & 3u))) & 15u;
  if (r == 0u) { o.mask = m; }
  return o;
}

// Cloud shadows: the same noise as the cumulus layer (sky shader), sampled where the sun ray through this
// point crosses the middle of the cloud deck.
fn csHash(x: u32) -> u32 {
  let v = x * 747796405u + 2891336453u;
  let w = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u;
  return (w >> 22u) ^ w;
}
fn csGrad(c: vec2i) -> vec2f {
  let a = f32(csHash((bitcast<u32>(c.x) * 1597334677u) ^ csHash(bitcast<u32>(c.y)))) * (6.2831853 / 4294967296.0);
  return vec2f(cos(a), sin(a));
}
fn csNoise(p: vec2f) -> f32 {
  let i = vec2i(floor(p));
  let f = p - floor(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(csGrad(i), f);
  let b = dot(csGrad(i + vec2i(1, 0)), f - vec2f(1.0, 0.0));
  let c = dot(csGrad(i + vec2i(0, 1)), f - vec2f(0.0, 1.0));
  let d = dot(csGrad(i + vec2i(1, 1)), f - vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.41;
}
// Cloud shadow lookup: the deck is baked each frame into a 512x512 map covering 12 km around the camera.
const CLOUD_SPAN: f32 = 12000.0;
fn cloudShadow(wp: vec3f) -> f32 {
  let L = F.sunDir.xyz;
  let ph = wp + L * ((2100.0 - wp.y) / max(L.y, 0.08));
  return textureSampleLevel(cloudTex, linSamp, (ph.xz - F.camPos.xz) / CLOUD_SPAN + 0.5, 0.0).r;
}
fn cloudCoverage(xz: vec2f) -> f32 {
  return cloudCoverageRaw(xz) + F.view.z * 0.07;
}
fn cloudCoverageRaw(xz: vec2f) -> f32 {
  let q = (xz + vec2f(F.camPos.w * 7.0, F.camPos.w * 2.5)) * 0.00022;
  return textureSampleLevel(coverTex, repSamp, q / 8.0, 0.0).r;
}
fn cloudShadowAtDeck(xz: vec2f) -> f32 {
  let d = clamp((cloudCoverage(xz) - 0.64) * 6.0, 0.0, 1.0);
  return 1.0 - 0.55 * smoothstep(0.0, 1.0, d);
}

// Raw shadow-map visibility at a point (no offsets, single tap), for the light-shaft march.
fn shadowVis(p: vec3f) -> f32 {
  let sp = F.shadowMat * vec4f(p, 1.0);
  if (max(abs(sp.x), abs(sp.y)) >= 1.0) { return 1.0; }
  return textureSampleCompareLevel(shadowTex, shadowSamp, sp.xy * vec2f(0.5, -0.5) + 0.5, sp.z - 0.0003);
}

fn shadowAt(wp: vec3f, n: vec3f) -> f32 {
  return shadowMapAt(wp, n) * cloudShadow(wp);
}
fn shadowMapAt(wp: vec3f, n: vec3f) -> f32 {
  if (F.fog.w < 0.5) { return 1.0; }
  let sp = F.shadowMat * vec4f(wp + n * 0.2 + F.sunDir.xyz * 0.15, 1.0);
  let e = max(abs(sp.x), abs(sp.y));
  if (e >= 1.0) { return 1.0; }
  let uv = sp.xy * vec2f(0.5, -0.5) + 0.5;
  let zr = sp.z - 0.00025;
  let ts = 1.5 / ${2048}.0;
  var s = textureSampleCompareLevel(shadowTex, shadowSamp, uv + vec2f(-ts, -ts), zr);
  s += textureSampleCompareLevel(shadowTex, shadowSamp, uv + vec2f(ts, -ts), zr);
  s += textureSampleCompareLevel(shadowTex, shadowSamp, uv + vec2f(-ts, ts), zr);
  s += textureSampleCompareLevel(shadowTex, shadowSamp, uv + vec2f(ts, ts), zr);
  return mix(s * 0.25, 1.0, smoothstep(0.75, 1.0, e));
}

// F.lod.w = 1 for the painted style.
fn sat3(c: vec3f, k: f32) -> vec3f { return max(mix(vec3f(dot(c, vec3f(0.2126, 0.7152, 0.0722))), c, k), vec3f(0.0)); }

fn skyAmbient(n: vec3f) -> vec3f {
  let a = mix(F.groundColor.rgb, F.skyZenith.rgb, n.y * 0.5 + 0.5);
  return mix(a, vec3f(dot(a, vec3f(0.3, 0.5, 0.2))), 0.45);
}
// Hemispheric sky light that dims on downward faces, plus warm bounce from the ground (cool/warm split).
fn ambientLight(n: vec3f) -> vec3f {
  let bounce = F.groundColor.rgb * vec3f(1.5, 1.0, 0.45);
  return skyAmbient(n) * (0.45 + 0.55 * n.y) + bounce * (0.5 - 0.5 * n.y);
}

// Sky without clouds: square-root gradient, altitude-faded forward glow, tight halo, HDR disc.
fn skyBase(v: vec3f) -> vec3f {
  let y = clamp(v.y, 0.001, 1.0);
  let s = max(dot(v, F.sunDir.xyz), 0.0);
  var c = mix(F.skyHorizon.rgb, F.skyZenith.rgb, pow(y, 0.5));
  c += F.sunColor.rgb * (vec3f(0.24, 0.15, 0.055) * pow(s, 5.0) * (1.0 - 0.55 * y) + vec3f(0.25, 0.16, 0.065) * pow(s, 26.0));
  return c;
}

// Aerial perspective: the haze takes the colour of the sky near the horizon in the view direction,
// so ridges toward the sun glow warm and the rest go blue.
fn fogColor(v: vec3f) -> vec3f {
  let h = normalize(vec3f(v.x, 0.04, v.z));
  return mix(F.skyHorizon.rgb * vec3f(0.72, 0.8, 0.92), skyBase(h) * 0.84, 0.6);
}

fn applyFog(c: vec3f, wp: vec3f) -> vec3f {
  let d = wp - F.camPos.xyz;
  let dist = max(length(d), 0.001);
  let k = F.fog.y;
  var hf = 1.0;
  if (abs(d.y) > 0.5) { hf = (1.0 - exp(-k * d.y)) / (k * d.y); }
  let amt = 1.0 - exp(-F.fog.x * exp(-k * max(F.camPos.y, 0.0)) * max(dist - 12.0, 0.0) * hf);
  // Mist pooled in the valleys and over the lakes.
  let mist = (1.0 - exp(-dist / 1600.0)) * exp(-max(wp.y - 10.0, 0.0) / 75.0) * 0.3;
  return mix(c, fogColor(d / dist), clamp(amt + mist, 0.0, 1.0));
}

// Scene shaders write linear HDR; the post pass does exposure, tonemapping and grading.
fn tonemap(c: vec3f) -> vec3f { return max(c, vec3f(0.0)); }

fn shade(albedo: vec3f, n: vec3f, wp: vec3f, leaf: f32) -> vec3f {
  let L = F.sunDir.xyz;
  let V = normalize(F.camPos.xyz - wp);
  let ndl = dot(n, L);
  let wrapD = 0.1 + 0.9 * clamp((ndl + 0.36) / 1.36, 0.0, 1.0);
  let diff = mix(max(ndl, 0.0), wrapD, leaf);
  let sh = shadowAt(wp, n);
  let toSun = clamp(dot(-V, L), 0.0, 1.0);
  // Light through the leaves when looking toward the sun: green boosted, blue absorbed.
  let sss = albedo * vec3f(1.65, 1.35, 0.5) * pow(toSun, 2.8) * (0.35 + 0.65 * sh) * 0.5 * leaf;
  let rim = pow(1.0 - clamp(dot(V, n), 0.0, 1.0), 3.5) * toSun * toSun * 0.09 * leaf * sh;
  var c = albedo * (F.sunColor.rgb * diff * sh + ambientLight(n) * 1.35) + F.sunColor.rgb * (sss + rim);
  if (F.lod.w > 0.5) {
    // Painted: a soft two-tone step instead of a smooth falloff, warm light, cool blue shadows, and a sky rim.
    let band = smoothstep(-0.08 - 0.3 * leaf, 0.22 - 0.06 * leaf, ndl) * mix(0.32, 1.0, smoothstep(0.25, 0.75, sh));
    let albP = sat3(albedo, 1.3) * 1.12;
    let cool = ambientLight(n) * vec3f(0.78, 0.95, 1.35) * 1.65;
    let warm = F.sunColor.rgb * vec3f(1.06, 1.0, 0.85);
    let rimP = pow(1.0 - clamp(dot(V, n), 0.0, 1.0), 3.0) * (0.12 + 0.4 * toSun) * (0.35 + 0.65 * band);
    let rimCol = mix(F.skyHorizon.rgb, F.sunColor.rgb * 0.6, toSun);
    c = albP * (warm * band + cool) + F.sunColor.rgb * sss * 1.3 + rimCol * rimP * (0.25 + 0.75 * leaf) * 0.6;
  }
  return applyFog(c, wp);
}
`;

const trees = /* wgsl */ `
struct Species { center: vec4f, info: vec4f, lod: vec4f };  // center + radius; layer, frames, height; mesh dist, band, max dist, leaf (trees: width and half height over radius, 0, leaf)
@group(1) @binding(0) var<storage, read> instances: array<Inst>;
@group(1) @binding(1) var<storage, read> visible: array<u32>;
@group(1) @binding(2) var<uniform> SP: Species;
@group(1) @binding(3) var albedoAtlas: texture_2d_array<f32>;
@group(1) @binding(4) var normalAtlas: texture_2d_array<f32>;
@group(1) @binding(5) var treeTex: texture_2d_array<f32>;

fn unpackInst(pk: u32) -> vec4f {
  return vec4f(
    f32(pk & 7u),
    f32((pk >> 3u) & 511u) / 511.0 * 6.2831853,
    0.7 + 0.6 * f32((pk >> 12u) & 1023u) / 1023.0,
    f32(pk >> 22u) / 1023.0);
}
fn rotY(v: vec3f, c: f32, s: f32) -> vec3f { return vec3f(c * v.x + s * v.z, v.y, -s * v.x + c * v.z); }
fn rotYInv(v: vec3f, c: f32, s: f32) -> vec3f { return vec3f(c * v.x - s * v.z, v.y, s * v.x + c * v.z); }
fn tintColor(t: f32) -> vec3f { return mix(vec3f(0.8, 1.0, 0.78), vec3f(1.15, 0.97, 0.72), t); }

fn trunkSway(base: vec3f, phase: f32) -> vec3f {
  let w = windAt(base, u32(phase * 65535.0));
  let wd = vec3f(F.wind.x, 0.0, F.wind.y);
  return wd * w.x * 1.5 + vec3f(-wd.z, 0.0, wd.x) * w.y * 0.25;
}

fn lodFade(dist: f32) -> f32 {
  if (SP.lod.z > 0.0) {
    let f = clamp((dist - SP.lod.x) / SP.lod.y, 0.0, 1.0);
    return f * (1.0 - smoothstep(SP.lod.z * 0.8, SP.lod.z, dist));
  }
  let f = clamp((dist - F.lod.x) / F.lod.y, 0.0, 1.0);
  return f * (1.0 - smoothstep(F.lod.z * 0.9, F.lod.z, dist));
}

// ------------------------------------------------------------ full meshes
struct MOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) nrm: vec3f,
  @location(2) col: vec3f,
  @location(3) wpos: vec3f,
  @location(4) @interpolate(flat) misc: vec4f,  // fade, tint, leaf, layer
};
@vertex fn vsMesh(v: VIn, @builtin(instance_index) ii: u32) -> MOut {
  let inst = instances[visible[ii]];
  let u = unpackInst(inst.pk);
  let c = cos(u.y); let s = sin(u.y);
  var wp = inst.pos + rotY(v.pos, c, s) * u.z;
  let t = F.camPos.w;
  wp += trunkSway(inst.pos, u.w) * v.wnd.x;
  if (F.wind.w > 0.5) {
    let ph = v.wnd.z * 6.2831 + u.w * 3.0;
    let g = F.wind.z;
    wp += vec3f(sin(t * 2.3 + ph), sin(t * 1.9 + ph * 1.3) * 0.4, cos(t * 2.1 + ph)) * v.wnd.y * 0.12 * g;
    wp += vec3f(sin(t * 7.0 + ph * 5.0 + v.pos.y), cos(t * 6.3 + ph * 3.0 + v.pos.x), sin(t * 6.7 + ph * 2.0)) * v.wnd.w * 0.035 * g;
  }
  let centerW = inst.pos + vec3f(0.0, SP.center.y * u.z, 0.0);
  var o: MOut;
  o.pos = F.viewProj * vec4f(wp, 1.0);
  o.uv = v.uv;
  o.nrm = rotY(v.nrm, c, s);
  o.col = v.col.rgb;
  o.wpos = wp;
  o.misc = vec4f(lodFade(distance(centerW, F.camPos.xyz)), u.w, v.wnd.w, v.col.a * 255.0);
  return o;
}
@fragment fn fsMesh(i: MOut) -> CoverageOut {
  let tex = textureSample(treeTex, repSamp, i.uv, i32(i.misc.w + 0.5));
  let fw = fwidth(tex.a);
  let lm = lodMask(i.misc.x, i.pos.xy, false);
  if (lm == 0u) { discard; }
  let a = clamp((tex.a - 0.5) / max(fw, 0.0001) + 0.5, 0.0, 1.0);
  if (a < 0.02) { discard; }
  var alb = tex.rgb * i.col * tintColor(i.misc.y);
  if (F.opts.x > 0.5) { alb = vec3f(0.95, 0.35, 0.2) * (0.3 + 0.7 * i.col.r); }
  let c = shade(alb, normalize(i.nrm), i.wpos, i.misc.z);
  var out = withCoverage(tonemap(c), a, i.pos.xy);
  out.mask = out.mask & lm;
  return out;
}
@fragment fn fsMeshShadow(i: MOut) {
  let tex = textureSampleLevel(treeTex, repSamp, i.uv, i32(i.misc.w + 0.5), 2.0);
  // Shadow casters crossfade in the same band as the visible trees (dithered in the shadow map; PCF blurs it).
  if (tex.a < 0.5 || ign(i.pos.xy) < i.misc.x) { discard; }
}

// ------------------------------------------------------------ octahedral impostors
struct IOut {
  @builtin(position) pos: vec4f,
  @location(0) uv0: vec4f,   // frame-local uv, parallax direction
  @location(1) uv1: vec4f,
  @location(2) uv2: vec4f,
  @location(3) @interpolate(flat) w: vec4f,     // frame weights, parallax amount
  @location(4) @interpolate(flat) fr: vec3u,
  @location(5) wpos: vec3f,
  @location(6) @interpolate(flat) misc: vec4f,  // fade, cos, sin, tint
  @location(7) @interpolate(flat) vdir: vec4f,  // view vector (world), world radius
};

fn frameUV(fc: vec2f, Po: vec3f, Vo: vec3f, R: f32, n: f32) -> vec4f {
  let D = frameDir(fc, n);
  let b = frameBasis(D);
  let dv = max(dot(Vo, D), 0.2);
  // Project the billboard vertex along the view ray onto this frame's plane.
  let X = Po - Vo * (dot(Po, D) / dv);
  let uv = vec2f(dot(X, b[0]), -dot(X, b[1])) / (2.0 * R) + 0.5;
  let off = vec2f(dot(Vo, b[0]), -dot(Vo, b[1])) / dv;
  return vec4f(uv, off);
}
fn packFr(f: vec2f) -> u32 { return u32(f.x) | (u32(f.y) << 16u); }
fn unpackFr(p: u32) -> vec2f { return vec2f(f32(p & 0xffffu), f32(p >> 16u)); }

@vertex fn vsImp(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> IOut {
  let inst = instances[visible[ii]];
  let u = unpackInst(inst.pk);
  let c = cos(u.y); let s = sin(u.y); let sc = u.z;
  let R = SP.center.w;
  let n = SP.info.y;
  let centerW = inst.pos + rotY(SP.center.xyz, c, s) * sc;
  var Vw = F.view.yzw;
  if (F.view.x < 0.5) { Vw = normalize(F.camPos.xyz - centerW); }
  var Vo = rotYInv(Vw, c, s);
  Vo = normalize(vec3f(Vo.x, max(Vo.y, 0.0), Vo.z) + vec3f(0.0, 1e-4, 0.0));

  var quad = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0));
  let q = quad[vi];
  let bb = frameBasis(Vo);
  // A tree is closer to a cylinder than a ball, so its quad is cut down to the cylinder's outline from this side
  // (with room for the neighbouring frames it blends in). A tall narrow tree would otherwise fill a third of its quad.
  var ext = vec2f(R);
  if (SP.lod.z <= 0.0 && SP.lod.x > 0.0) {
    let flat = sqrt(max(1.0 - Vo.y * Vo.y, 0.0));
    ext = min(ext, vec2f(SP.lod.x, SP.lod.y * flat + SP.lod.x * Vo.y) * R * 1.12 + 0.2);
  }
  let Po = bb[0] * q.x * ext.x + bb[1] * q.y * ext.y;

  // Which three frames surround this view direction, and their barycentric weights.
  let g = (hemiOctEncode(Vo) * 0.5 + 0.5) * (n - 1.0);
  let base = min(floor(g), vec2f(n - 2.0));
  let f = g - base;
  var f1 = vec2f(0.0, 1.0);
  var w = vec3f(1.0 - f.y, f.y - f.x, f.x);
  if (f.x > f.y) { f1 = vec2f(1.0, 0.0); w = vec3f(1.0 - f.x, f.x - f.y, f.y); }
  var fa = base; var fb = base + f1; var fc = base + vec2f(1.0);
  if (F.opts.y < 0.5) {
    var best = fa;
    if (w.y > w.x && w.y >= w.z) { best = fb; }
    if (w.z > w.x && w.z > w.y) { best = fc; }
    fa = best; fb = best; fc = best; w = vec3f(1.0, 0.0, 0.0);
  }
  // A tree only a few dozen pixels tall cannot show the difference between three blended frames and its one nearest
  // frame, so the weights sharpen onto that frame with distance. A one-frame impostor costs two lookups, not nine.
  let dist = distance(centerW, F.camPos.xyz);
  var near = 1.0;
  if (F.view.x < 0.5) { near = smoothstep(22.0, 48.0, R * sc / max(dist, 1.0) * F.screen.y * 0.9); }
  if (near < 1.0 && w.x < 1.0) {
    var one = vec3f(1.0, 0.0, 0.0);
    if (w.y > w.x && w.y >= w.z) { one = vec3f(0.0, 1.0, 0.0); }
    if (w.z > w.x && w.z > w.y) { one = vec3f(0.0, 0.0, 1.0); }
    w = mix(one, w, near);
    if (near <= 0.0) {
      if (one.y > 0.5) { fa = fb; } else if (one.z > 0.5) { fa = fc; }
      fb = fa; fc = fa; w = vec3f(1.0, 0.0, 0.0);
    }
  }

  var o: IOut;
  o.uv0 = frameUV(fa, Po, Vo, R, n);
  o.uv1 = frameUV(fb, Po, Vo, R, n);
  o.uv2 = frameUV(fc, Po, Vo, R, n);
  o.w = vec4f(w, near);
  o.fr = vec3u(packFr(fa), packFr(fb), packFr(fc));
  let local = rotY(SP.center.xyz + Po, c, s) * sc;
  let hgt = clamp(local.y / (SP.info.z * sc), 0.0, 1.0);
  let wp = inst.pos + local + trunkSway(inst.pos, u.w) * hgt * hgt;
  o.wpos = wp;
  o.pos = F.viewProj * vec4f(wp, 1.0);
  o.misc = vec4f(lodFade(dist), c, s, u.w);
  o.vdir = vec4f(Vw, R * sc);
  return o;
}

@fragment fn fsImp(i: IOut) -> CoverageOut {
  let layer = i32(SP.info.x + 0.5);
  let n = SP.info.y;
  let par = F.screen.w;
  let fa = unpackFr(i.fr.x); let fb = unpackFr(i.fr.y); let fc = unpackFr(i.fr.z);
  let ua = clamp(i.uv0.xy, vec2f(0.0), vec2f(1.0));
  let ub = clamp(i.uv1.xy, vec2f(0.0), vec2f(1.0));
  let uc = clamp(i.uv2.xy, vec2f(0.0), vec2f(1.0));
  // Every lookup names its mip level, taken once from the screen footprint of a frame, so lookups can sit inside
  // branches: one-frame impostors skip two frames, and pixels that end up transparent skip the normals.
  let texel = f32(textureDimensions(albedoAtlas).x) / n;
  let dx = dpdx(i.uv0.xy) * texel; let dy = dpdy(i.uv0.xy) * texel;
  let lod = max(0.5 * log2(max(max(dot(dx, dx), dot(dy, dy)), 1e-8)), 0.0);
  let w = i.w.xyz;
  let blend = w.x < 0.999;
  let pk = par * i.w.w;
  // Depth-based parallax: shift each frame's lookup to where the view ray actually hits the baked surface.
  var pa = (fa + ua) / n; var pb = (fb + ub) / n; var pc = (fc + uc) / n;
  if (pk > 0.0) {
    let da = textureSampleLevel(normalAtlas, linSamp, pa, layer, lod).w;
    pa = (fa + clamp(ua + i.uv0.zw * (da - 0.5) * pk, vec2f(0.0), vec2f(1.0))) / n;
    if (blend) {
      let db = textureSampleLevel(normalAtlas, linSamp, pb, layer, lod).w;
      let dc = textureSampleLevel(normalAtlas, linSamp, pc, layer, lod).w;
      pb = (fb + clamp(ub + i.uv1.zw * (db - 0.5) * pk, vec2f(0.0), vec2f(1.0))) / n;
      pc = (fc + clamp(uc + i.uv2.zw * (dc - 0.5) * pk, vec2f(0.0), vec2f(1.0))) / n;
    }
  }
  var alb4 = textureSampleLevel(albedoAtlas, linSamp, pa, layer, lod);
  if (blend) {
    alb4 = alb4 * w.x + textureSampleLevel(albedoAtlas, linSamp, pb, layer, lod) * w.y
                      + textureSampleLevel(albedoAtlas, linSamp, pc, layer, lod) * w.z;
  }
  let fw = fwidth(alb4.a);
  let lm = lodMask(i.misc.x, i.pos.xy, true);
  if (lm == 0u) { discard; }
  let a = clamp((alb4.a - 0.5) / max(fw, 0.0001) + 0.5, 0.0, 1.0);
  if (a < 0.02) { discard; }
  var nrm4 = textureSampleLevel(normalAtlas, linSamp, pa, layer, lod);
  if (blend) {
    nrm4 = nrm4 * w.x + textureSampleLevel(normalAtlas, linSamp, pb, layer, lod) * w.y
                      + textureSampleLevel(normalAtlas, linSamp, pc, layer, lod) * w.z;
  }
  let g = alb4.rgb / max(alb4.a, 0.002);
  var alb = g * g * tintColor(i.misc.w);
  if (F.opts.x > 0.5) { alb = (w * 0.75 + 0.08) * (0.4 + 0.6 * sqrt(dot(g, vec3f(0.33)))) ; }
  if (F.view.w > 0.5 && SP.lod.z > 0.0) {   // pop-in test: undergrowth impostors in magenta too
    var dbg = withCoverage(vec3f(40.0, 0.0, 40.0), a, i.pos.xy); dbg.mask = dbg.mask & lm; return dbg;
  }
  let no = (nrm4.xyz - 0.5) * 2.0;
  let nw = normalize(rotY(no, i.misc.y, i.misc.z) + vec3f(0.0, 0.001, 0.0));
  let dep = (nrm4.w - 0.5) * 2.0 / max(alb4.a, 0.05);
  let wp = i.wpos + i.vdir.xyz * dep * i.vdir.w;
  let col = shade(alb, nw, wp, SP.lod.w);
  var out = withCoverage(tonemap(col), a, i.pos.xy);
  out.mask = out.mask & lm;
  return out;
}

@fragment fn fsImpShadow(i: IOut) {
  let layer = i32(SP.info.x + 0.5);
  let n = SP.info.y;
  var a = textureSampleLevel(albedoAtlas, linSamp, (unpackFr(i.fr.x) + clamp(i.uv0.xy, vec2f(0.0), vec2f(1.0))) / n, layer, 1.0).a;
  if (i.w.x < 0.999) {
    a = a * i.w.x
      + textureSampleLevel(albedoAtlas, linSamp, (unpackFr(i.fr.y) + clamp(i.uv1.xy, vec2f(0.0), vec2f(1.0))) / n, layer, 1.0).a * i.w.y
      + textureSampleLevel(albedoAtlas, linSamp, (unpackFr(i.fr.z) + clamp(i.uv2.xy, vec2f(0.0), vec2f(1.0))) / n, layer, 1.0).a * i.w.z;
  }
  if (a < 0.5 || ign(i.pos.xy) >= i.misc.x) { discard; }
}

// ------------------------------------------------------------ atlas viewer
struct OOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vsOverlay(@builtin(vertex_index) vi: u32) -> OOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: OOut;
  o.pos = vec4f(p[vi], 0.0, 1.0);
  o.uv = vec2f((p[vi].x * 0.5 + 0.5) * 2.0, 0.5 - p[vi].y * 0.5);
  return o;
}
@fragment fn fsOverlay(i: OOut) -> @location(0) vec4f {
  let layer = i32(SP.info.x + 0.5);
  let n = SP.info.y;
  let side = floor(i.uv.x);
  let uv = vec2f(fract(i.uv.x), i.uv.y);
  let a = textureSampleLevel(albedoAtlas, linSamp, uv, layer, 0.0);
  let nm = textureSampleLevel(normalAtlas, linSamp, uv, layer, 0.0);
  let px = uv * F.screen.y * 0.0;
  let chk = select(0.10, 0.14, (u32(uv.x * n * 4.0) + u32(uv.y * n * 4.0)) % 2u == 0u);
  var col = vec3f(0.0);
  if (side < 0.5) { col = a.rgb + vec3f(chk) * (1.0 - a.a); }
  else { col = nm.rgb; }
  // Frame grid, plus the three frames the camera's view direction would blend right now.
  let g = uv * n;
  let cell = floor(g);
  let edge = min(min(fract(g.x), 1.0 - fract(g.x)), min(fract(g.y), 1.0 - fract(g.y)));
  let ew = fwidth(g.x) * 1.2;
  col = mix(col, vec3f(0.35), select(0.0, 0.6, edge < ew));
  let Vo = normalize(vec3f(-F.camFwd.x, max(-F.camFwd.y, 0.0), -F.camFwd.z) + vec3f(0.0, 1e-4, 0.0));
  let gg = (hemiOctEncode(Vo) * 0.5 + 0.5) * (n - 1.0);
  let base = min(floor(gg), vec2f(n - 2.0));
  let f = gg - base;
  var f1 = vec2f(0.0, 1.0);
  var w = vec3f(1.0 - f.y, f.y - f.x, f.x);
  if (f.x > f.y) { f1 = vec2f(1.0, 0.0); w = vec3f(1.0 - f.x, f.x - f.y, f.y); }
  var hw = 0.0;
  if (all(cell == base)) { hw = w.x; }
  if (all(cell == base + f1)) { hw = w.y; }
  if (all(cell == base + vec2f(1.0))) { hw = w.z; }
  if (hw > 0.0 && edge < ew * 2.5) { col = mix(col, vec3f(1.0, 0.85, 0.2), 0.35 + 0.65 * hw); }
  return vec4f(col, 1.0);
}
`;

export const treeModule = (C) => consts(C) + instStruct + meshIn + octa + frame + trees;
export const bakeModule = () => bake;

export const worldModule = (C) => consts(C) + noise + sampleHM + frame + /* wgsl */ `
fn hAt(p: vec2f) -> vec2f { return sampleHM(heightTex, p); }

struct Node { a: vec4f, b: vec4f };  // origin x, origin z, size, morph start | morph end
@group(1) @binding(0) var<storage, read> nodes: array<Node>;

struct TOut { @builtin(position) pos: vec4f, @location(0) wpos: vec3f };
@vertex fn vsTerrain(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> TOut {
  let nd = nodes[ii];
  let g = vec2f(f32(vi % 33u), f32(vi / 33u));
  let stp = nd.a.z / 32.0;
  var p = nd.a.xy + g * stp;
  let d = distance(p, F.camPos.xz);
  let m = clamp((d - nd.a.w) / (nd.b.x - nd.a.w), 0.0, 1.0);
  p = nd.a.xy + (g - fract(g * 0.5) * 2.0 * m) * stp;
  var o: TOut;
  o.wpos = vec3f(p.x, hAt(p).x, p.y);
  o.pos = F.viewProj * vec4f(o.wpos, 1.0);
  return o;
}
@fragment fn fsTerrain(i: TOut) -> @location(0) vec4f {
  let p = i.wpos.xz;
  let e = WORLD / (HM - 1.0);
  let hl = hAt(p - vec2f(e, 0.0)).x; let hr = hAt(p + vec2f(e, 0.0)).x;
  let hd = hAt(p - vec2f(0.0, e)).x; let hu = hAt(p + vec2f(0.0, e)).x;
  let n = normalize(vec3f(hl - hr, 2.0 * e, hd - hu));
  let s = hAt(p);
  let h = i.wpos.y;
  let dens = s.y;
  let n1 = gnoise(p * 0.013) * 0.6 + gnoise(p * 0.05) * 0.3 + gnoise(p * 0.23) * 0.15;
  let n2 = gnoise(p * 0.9) * 0.5 + gnoise(p * 2.7) * 0.25;
  let grass = mix(vec3f(0.025, 0.065, 0.012), vec3f(0.07, 0.14, 0.026), clamp(n1 * 0.7 + 0.5 + n2 * 0.3, 0.0, 1.0));
  let litter = mix(vec3f(0.085, 0.06, 0.03), vec3f(0.15, 0.1, 0.045), clamp(n1 + 0.5 + n2, 0.0, 1.0));
  var col = mix(grass, litter, smoothstep(0.15, 0.7, dens));
  // Moss on flat, sheltered forest floor.
  let moss = smoothstep(0.1, 0.6, n2 + 0.3 * n1) * smoothstep(0.75, 0.92, n.y) * smoothstep(0.3, 0.8, dens);
  col = mix(col, vec3f(0.045, 0.075, 0.02), moss * 0.7);
  let rock = smoothstep(0.8, 0.66, n.y + n1 * 0.04);
  col = mix(col, vec3f(0.15, 0.135, 0.12) * (0.8 + 0.5 * n1 + 0.3 * n2), rock);
  // Snow line drops on the shaded (north-facing, +z) slopes and needs ledges to settle on.
  let snowLine = 385.0 + n1 * 35.0 - 60.0 * smoothstep(0.3, 0.7, n.z);
  col = mix(col, vec3f(0.85, 0.88, 0.93), smoothstep(snowLine - 20.0, snowLine + 35.0, h) * smoothstep(0.42, 0.74, n.y + 0.1 * n1));
  col = mix(vec3f(0.2, 0.18, 0.13), col, smoothstep(WATER + 0.3, WATER + 1.6, h));
  col = mix(col, col * 0.45, smoothstep(WATER, WATER - 4.0, h));
  // Wet ground along the shore.
  let damp = max(1.0 - smoothstep(0.0, 1.6, h - WATER), F.view.z * 0.55);
  col *= mix(1.0, 0.55, damp);
  let dxz = distance(p, F.camPos.xz);
  // Far away, paint the forest floor with canopy colour so gaps between impostors read as forest.
  let tap = mix(vec3f(0.028, 0.055, 0.018), vec3f(0.06, 0.075, 0.028), clamp(n1 + 0.5, 0.0, 1.0));
  col = mix(col, tap, dens * smoothstep(450.0, 1100.0, dxz) * 0.85);
  // Beyond the shadow map, darken forest floor by canopy density so distant forests keep their weight.
  var occl = 1.0 - 0.65 * dens;
  if (F.fog.w > 0.5) { occl = mix(1.0, occl, smoothstep(F.screen.z * 0.7, F.screen.z, dxz)); }
  let L = F.sunDir.xyz;
  let V = normalize(F.camPos.xyz - i.wpos);
  let sh = shadowAt(i.wpos, n);
  let sheen = pow(max(dot(n, normalize(L + V)), 0.0), 36.0) * damp * 0.45;
  var c = col * (F.sunColor.rgb * max(dot(n, L), 0.0) * sh * occl + ambientLight(n) * 1.25 * (1.0 - 0.35 * dens))
        + F.sunColor.rgb * sheen * sh;
  if (F.lod.w > 0.5) {
    let band = smoothstep(-0.02, 0.25, dot(n, L)) * mix(0.32, 1.0, smoothstep(0.25, 0.75, sh)) * occl;
    let colP = sat3(col, 1.3) * 1.2 * vec3f(0.86, 1.0, 0.92);
    c = colP * (F.sunColor.rgb * vec3f(1.06, 1.0, 0.85) * band + ambientLight(n) * vec3f(0.78, 0.95, 1.35) * 1.7 * (1.0 - 0.15 * dens))
      + F.sunColor.rgb * sheen * sh;
  }
  if (F.opts.x > 0.5) { c *= 0.6; }
  c = applyFog(c, i.wpos);
  return vec4f(tonemap(c), 1.0);
}

fn skyColor(v: vec3f) -> vec3f {
  var c = skyBase(v);
  let sd = max(dot(v, F.sunDir.xyz), 0.0);
  c += F.sunColor.rgb * smoothstep(0.9996, 0.99995, sd) * 12.0;
  if (v.y > 0.01) {
    // Plane clouds, stretched along the wind, with a second sample toward the sun for lit edges and grey bellies.
    let t = 1800.0 / (v.y + 0.065);
    let q = mat2x2f(0.8, 0.6, -0.6, 0.8) * ((F.camPos.xz + v.xz * t) * 0.00025) * vec2f(0.68, 1.38) + vec2f(F.camPos.w * 0.004, 0.0);
    let cloud = fbm(q, 5);
    let cLit = fbm(q + normalize(F.sunDir.xz + vec2f(1e-4)) * 0.12, 4);
    var vapor = smoothstep(0.14, 0.5, cloud) * smoothstep(0.01, 0.16, v.y);
    var lit = clamp(0.45 + 3.0 * (cloud - cLit) + 0.4 * sd * sd, 0.0, 1.0);
    if (F.lod.w > 0.5) {
      vapor = smoothstep(0.16, 0.33, cloud) * smoothstep(0.01, 0.16, v.y);
      lit = mix(0.3, 1.0, smoothstep(0.3, 0.6, lit));
    }
    let belly = F.skyZenith.rgb * 0.95 + F.sunColor.rgb * 0.1 + F.groundColor.rgb * 0.15;
    let top = F.sunColor.rgb * 0.55 + F.skyZenith.rgb * 0.3;
    c = mix(c, mix(belly, top, lit), vapor * 0.9);
  }
  return mix(c, F.groundColor.rgb * 0.8 + F.skyHorizon.rgb * 0.2, smoothstep(0.0, -0.15, v.y));
}

struct SOut { @builtin(position) pos: vec4f, @location(0) ndc: vec2f };
@vertex fn vsSky(@builtin(vertex_index) vi: u32) -> SOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: SOut;
  o.pos = vec4f(p[vi], 0.0, 1.0);
  o.ndc = p[vi];
  return o;
}
// Cumulus: a slab between 1500 and 2900 m. Flat bases, domed tops (the coverage threshold rises with height),
// eroded by finer noise.
const CB: f32 = 1500.0;
const CT: f32 = 2900.0;
fn cloudShape(p: vec3f, detail: bool) -> f32 {
  let h = (p.y - CB) / (CT - CB);
  if (h < 0.0 || h > 1.0) { return 0.0; }
  var d = cloudCoverage(p.xz) - 0.63 - 0.3 * h * h - 0.2 * (1.0 - smoothstep(0.0, 0.06, h));
  if (d > -0.3) {
    // Cauliflower lobes: billowed 3D noise pushes the surface in and out, finer noise erodes the edges.
    let drift = vec3f(F.camPos.w * 9.0, F.camPos.w * 1.5, F.camPos.w * 3.0);
    let uvw = (p + drift) / 1300.0;
    let lobes = textureSampleLevel(billowTex, repSamp, uvw, 0.0).r;
    d += (lobes - 0.55) * 0.5 * (0.6 + 0.4 * h);
    if (detail) { d -= (1.0 - textureSampleLevel(billowTex, repSamp, uvw * 3.7, 0.0).g) * 0.1 * (1.0 - 0.6 * h); }
  }
  return clamp(d * 5.0, 0.0, 1.0);
}
fn hg(c: f32, g: f32) -> f32 { return (1.0 - g * g) / (12.566 * pow(max(1.0 + g * g - 2.0 * g * c, 1e-3), 1.5)); }

fn cumulus(v: vec3f, bg: vec3f, px: vec2f) -> vec3f {
  if (v.y < 0.015) { return bg; }
  let o = F.camPos.xyz;
  let t0 = max((CB - o.y) / v.y, 0.0);
  let t1 = min((CT - o.y) / v.y, t0 + 3200.0);
  if (t0 > 60000.0) { return bg; }
  let n = 26;
  let dt = (t1 - t0) / f32(n);
  var t = t0 + dt * ign(px);
  let L = F.sunDir.xyz;
  let mu = dot(v, L);
  // Strong forward lobe (g .64, backlit cumulus), a weak back lobe, and a broad low-g lobe for light that has
  // scattered more than once and reaches the shaded side (second-scatter cloud).
  let phase1 = mix(hg(mu, 0.64), hg(mu, -0.2), 0.25) * 12.566;
  let phase2 = hg(mu, 0.12) * 12.566;
  var T = 1.0;
  var acc = vec3f(0.0);
  for (var k = 0; k < n; k++) {
    let p = o + v * t;
    let d = cloudShape(p, true);
    if (d > 0.002) {
      let sigma = d * 0.022;
      // Three shadow taps toward the sun (optical depth), Beer for single scattering, a softer falloff for the
      // multiply-scattered part, and the "powder" darkening of thin edges facing away from the sun.
      let ls = cloudShape(p + L * 120.0, false) * 0.6 + cloudShape(p + L * 320.0, false) + cloudShape(p + L * 700.0, false) * 1.3;
      let single = exp(-ls * 2.4);
      let multi = exp(-ls * 0.55) * 0.3;
      let powder = 1.0 - exp(-d * 5.0);
      let hgt = (p.y - CB) / (CT - CB);
      // Sky light, dimmer low in the cloud where more cloud sits above (skyLow -> skyHigh).
      let amb = mix(F.skyZenith.rgb * 0.55 + F.groundColor.rgb * 0.45, F.skyZenith.rgb * 1.15 + vec3f(0.2), hgt) * (0.55 + 0.45 * hgt);
      let sc = (F.sunColor.rgb * (single * phase1 + multi * phase2) * mix(0.5, 1.0, powder) * 1.2 + amb) * vec3f(0.99, 0.98, 0.96);
      let ext = exp(-sigma * dt);
      acc += T * sc * (1.0 - ext);
      T *= ext;
      if (T < 0.03) { break; }
    }
    t += dt;
  }
  // Far clouds sink into the horizon haze.
  let fade = exp(-t0 / 38000.0);
  return mix(bg, bg * T + acc, fade);
}

@fragment fn fsSky(i: SOut) -> @location(0) vec4f {
  let w = F.invViewProj * vec4f(i.ndc, 0.5, 1.0);
  let v = normalize(w.xyz / w.w - F.camPos.xyz);
  var bg = skyBase(v);
  bg += F.sunColor.rgb * smoothstep(0.9996, 0.99995, max(dot(v, F.sunDir.xyz), 0.0)) * 12.0;
  bg = mix(bg, F.groundColor.rgb * 0.8 + F.skyHorizon.rgb * 0.2, smoothstep(0.0, -0.15, v.y));
  let L = F.sunDir.xyz;
  if (v.y > 0.02) {
    // Cirrus: thin streaks on a high deck, patchy.
    let tc = (8500.0 - F.camPos.y) / v.y;
    let cp = F.camPos.xz + v.xz * tc + vec2f(F.camPos.w * 14.0, F.camPos.w * 4.0);
    let streak = textureSampleLevel(billowTex, repSamp, vec3f(cp.x * 0.000035, cp.y * 0.00016, 0.61), 0.0).r;
    let patchy = textureSampleLevel(coverTex, repSamp, cp * 0.000021 + vec2f(0.37, 0.71), 0.0).r;
    let cirrus = smoothstep(0.55, 0.85, streak) * smoothstep(0.45, 0.7, patchy) * smoothstep(0.03, 0.25, v.y) * 0.8;
    // 22 degree halo (cirrus ice halo study): minimum deviation of a 60 degree ice prism per channel, a sharp
    // inner edge, a long outer tail, reddish inside.
    let ths = degrees(acos(clamp(dot(v, L), -1.0, 1.0)));
    let x = vec3f(ths) - vec3f(21.6, 21.9, 22.4);
    let halo = select(vec3f(0.0), exp(-x / 2.5) * (1.0 - exp(-x / 0.35)), x > vec3f(0.0));
    bg = mix(bg, F.skyZenith.rgb * 0.9 + F.sunColor.rgb * 0.35, cirrus * 0.5);
    bg += cirrus * halo * vec3f(0.33, 0.3, 0.27) * F.sunColor.rgb * 1.6;
  }
  if (F.view.z > 0.01 && v.y > -0.02) {
    // Rainbow (fogbow-to-rainbow study, large drops): primary bow ~41 degrees from the antisolar point, red
    // outermost, brighter inside the bow, Alexander's dark band outside, two faint supernumeraries.
    let th = degrees(acos(clamp(dot(v, -L), -1.0, 1.0)));
    var c = vec3f(0.058, 0.063, 0.065) * exp(-pow((vec3f(th) - vec3f(41.1, 40.8, 40.3)) / vec3f(0.9, 0.85, 0.8), vec3f(2.0)));
    c += 0.012 * smoothstep(44.0, 40.0, th) * smoothstep(26.0, 30.0, th);
    c += 0.01 * exp(-pow((th - 38.8) / 0.5, 2.0)) + 0.006 * exp(-pow((th - 37.0) / 0.5, 2.0));
    // Secondary bow at ~51 degrees, colours reversed, ~0.43x.
    c += 0.43 * vec3f(0.058, 0.063, 0.065) * exp(-pow((vec3f(th) - vec3f(50.4, 51.0, 51.6)) / vec3f(1.1), vec3f(2.0)));
    bg += 4.3 * c * F.sunColor.rgb * F.view.z * 0.55 * smoothstep(-0.02, 0.06, v.y);
  }
  return vec4f(tonemap(cumulus(v, bg, i.pos.xy)), 1.0);
}

struct WOut { @builtin(position) pos: vec4f, @location(0) wpos: vec3f };
@vertex fn vsWater(@builtin(vertex_index) vi: u32) -> WOut {
  var q = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(-1.0, 1.0), vec2f(1.0, 1.0), vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(1.0, -1.0));
  let p = F.camPos.xz + q[vi] * F.lod.z;
  var o: WOut;
  o.wpos = vec3f(p.x, WATER, p.y);
  o.pos = F.viewProj * vec4f(o.wpos, 1.0);
  return o;
}
// Rain rings (liquids/14_rain_rings_on_a_pond): expanding dispersive wave packets from random drops on a
// jittered grid, plus the splash crown; faded with the pixel footprint so it doesn't shimmer in the distance.
fn rh(c: vec2f, k: f32) -> f32 { return f32(hashU(hash2i(vec2i(c)) ^ u32(k * 977.0))) / 4294967296.0; }
fn rainSlope(p: vec2f, time: f32, footprint: f32) -> vec2f {
  var slope = vec2f(0.0);
  let base = floor(p);
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let id = base + vec2f(f32(i), f32(j));
      let tick = 0.39 * time * 2.2 + rh(id, 9.7);
      let ev = id + floor(tick) * 13.37;
      let tt = fract(tick);
      let delta = p - id - 0.13 - 0.74 * vec2f(rh(ev, 1.1), rh(ev, 7.8));
      let r = length(delta);
      let wave = r - 1.26 * tt;
      let packet = exp(-pow((wave + 0.086) / (0.08 + 0.07 * tt), 2.0));
      let phase = (59.0 + 12.0 * rh(ev, 3.3)) * wave + 24.0 * wave * wave;
      let life = smoothstep(0.0, 0.09, tt) * (1.0 - smoothstep(0.51, 0.97, tt));
      slope += delta / max(r, 0.001) * (0.15 * life * packet * cos(phase)
             + 0.33 * exp(-pow((r - 0.062 * tt / 0.13) / 0.035, 2.0)) * exp(-21.0 * tt));
    }
  }
  return slope * exp(-pow(footprint * 36.0, 2.0));
}

@fragment fn fsWater(i: WOut) -> @location(0) vec4f {
  let depth = WATER - hAt(i.wpos.xz).x;
  let t = F.camPos.w;
  let p = i.wpos.xz;
  let wa = 1.0 - smoothstep(60.0, 900.0, distance(F.camPos.xyz, i.wpos)) * 0.85;
  var n = normalize(vec3f(wa * (
    0.05 * sin(p.x * 0.21 + t * 1.3) + 0.03 * sin(p.y * 0.37 - t * 1.7 + p.x * 0.11) + 0.02 * sin(p.x * 1.3 + p.y * 0.9 + t * 3.0)),
    1.0,
    wa * (0.05 * cos(p.y * 0.23 + t * 1.1) + 0.03 * sin(p.x * 0.31 + t * 1.9 - p.y * 0.17) + 0.02 * cos(p.y * 1.1 - p.x * 0.7 + t * 2.6))));
  if (F.view.z > 0.01) {
    let fp = length(fwidth(p));
    let rs = rainSlope(p / 0.9, t, fp / 0.9) + rainSlope(p / 1.4 + vec2f(17.3, 4.1), t + 0.37, fp / 1.4) * 0.7;
    n = normalize(mix(n, vec3f(0.0, 1.0, 0.0), F.view.z * 0.6) + vec3f(-rs.x, 0.0, -rs.y) * F.view.z * 1.6);
  }
  let V = normalize(F.camPos.xyz - i.wpos);
  let dist = distance(F.camPos.xyz, i.wpos);
  let fres = 0.033 + 0.87 * pow(1.0 - max(dot(n, V), 0.0), 4.0);
  let sh = shadowAt(i.wpos, vec3f(0.0, 1.0, 0.0));
  let r = reflect(-V, n);
  let refl = skyColor(vec3f(r.x, abs(r.y), r.z));
  let light = ambientLight(vec3f(0.0, 1.0, 0.0)) + F.sunColor.rgb * max(F.sunDir.y, 0.0) * sh;
  // Light travels down to the bed and back, losing red first; shallows show the sand.
  let path = max(depth, 0.0) / max(0.62, -refract(-V, n, 0.75).y);
  var bed = vec3f(0.2, 0.17, 0.11) * (0.93 + 0.15 * exp(-pow(sin(p.y * 1.9 + n.z * 22.0 + p.x * 0.5) / 0.2, 2.0)));
  let ext = exp(-path * vec3f(0.42, 0.13, 0.1));
  let deep = vec3f(0.012, 0.05, 0.065);
  var body = (bed * ext + deep * (1.0 - ext)) * light;
  // Two-scale foam along the shoreline.
  let clusters = fbm(p * 0.35 + vec2f(0.057, -0.068) * t, 3);
  let bubbles = fbm(p * 2.1 + 1.9 * clusters + vec2f(0.038, -0.047) * t, 3);
  let mask = exp(-max(depth, 0.0) / 0.45) * (0.75 + 0.25 * sin(t * 0.9 + dot(p, vec2f(0.05, 0.03))));
  let foam = smoothstep(0.18, 0.78, mask * 0.89 + 0.55 * clusters + 0.44 * bubbles - 0.4) * (1.0 - smoothstep(150.0, 400.0, dist));
  var c = mix(body, refl, clamp(fres * 1.25, 0.0, 0.93));
  c += F.sunColor.rgb * pow(max(dot(r, F.sunDir.xyz), 0.0), 180.0) * 2.5 * exp(-0.0012 * dist) * sh;
  c = mix(c, vec3f(0.72, 0.76, 0.72) * light, foam);
  c = applyFog(c, i.wpos);
  let alpha = clamp(depth / 0.25, 0.0, 1.0);
  return vec4f(tonemap(c), alpha);
}
`;

// ------------------------------------------------------------ grass + undergrowth, placed around the camera every frame
export const coverCompute = (C) => consts(C) + noise + sampleHM + /* wgsl */ `
struct CoverU {
  planes: array<vec4f, 6>,
  cam: vec4f,
  grid: vec4f,     // grass spacing, grass N, cover spacing, cover N
  radius: vec4f,   // grass radius, cover far radius, grass cap, -
  lod: vec4f,      // cover mesh distance, band, mesh cap, impostor cap
  far: vec4f,      // far distance per kind (fern, bush, rock)
};
@group(0) @binding(0) var<uniform> C: CoverU;
@group(0) @binding(1) var hm: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> args: array<atomic<u32>>;
@group(0) @binding(3) var<storage, read_write> grass: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> cover: array<vec4f>;

fn inFrustum(p: vec3f, r: f32) -> bool {
  for (var k = 0; k < 6; k++) { if (dot(C.planes[k].xyz, p) + C.planes[k].w < -r) { return false; } }
  return true;
}
fn u01(h: u32) -> f32 { return f32(h) / 4294967296.0; }
// Distance thinning shared by the placement pass and the draw: each item has a stable random threshold, and the
// draw shrinks it to nothing as it approaches that threshold, so nothing ever disappears in one frame.
fn thinU(seed: u32) -> f32 { return f32(hashU(seed ^ 0xa511e9b3u)) / 4294967296.0; }
fn keepGrass(d: f32, R: f32) -> f32 { return 1.0 - smoothstep(R * 0.3, R, d) * 0.7; }
fn keepCover(d: f32, R: f32) -> f32 { return 1.0 - smoothstep(R * 0.3, R, d) * 0.65; }

fn slopeAt(p: vec2f, h: f32) -> f32 {
  let e = 3.0;
  return length(vec2f(sampleHM(hm, p + vec2f(e, 0.0)).x - h, sampleHM(hm, p + vec2f(0.0, e)).x - h)) / e;
}
fn cellPos(id: vec2u, n: f32, sp: f32, h: ptr<function, u32>) -> vec2f {
  let c = vec2i(floor(C.cam.xz / sp)) - vec2i(i32(n * 0.5)) + vec2i(id);
  *h = hash2i(c + vec2i(7919, 104729));
  let j = vec2f(u01(*h), u01(hashU(*h)));
  *h = hashU(*h ^ 0x5bd1e995u);
  return (vec2f(c) + j) * sp;
}

@compute @workgroup_size(8, 8)
fn grassMain(@builtin(global_invocation_id) id: vec3u) {
  let n = C.grid.y;
  if (f32(id.x) >= n || f32(id.y) >= n) { return; }
  var h = 0u;
  let p = cellPos(id.xy, n, C.grid.x, &h);
  let seed = hashU(hashU(h) ^ 0x68e31da4u);
  let d = distance(p, C.cam.xz);
  let R = C.radius.x;
  if (d > R || thinU(seed) > keepGrass(d, R)) { return; }
  let s = sampleHM(hm, p);
  if (s.x < WATER + 0.7 || s.x > 380.0) { return; }
  let amt = (1.0 - smoothstep(0.25, 0.85, s.y) * 0.85) * (1.0 - smoothstep(0.45, 0.7, slopeAt(p, s.x)));
  h = hashU(h);
  if (u01(h) > amt) { return; }
  let pos = vec3f(p.x, s.x, p.y);
  if (!inFrustum(pos + vec3f(0.0, 0.4, 0.0), 1.6)) { return; }
  let i = atomicAdd(&args[1], 1u);
  if (i < u32(C.radius.z)) { grass[i] = vec4f(pos, bitcast<f32>(seed)); }
}

@compute @workgroup_size(8, 8)
fn coverMain(@builtin(global_invocation_id) id: vec3u) {
  let n = C.grid.w;
  if (f32(id.x) >= n || f32(id.y) >= n) { return; }
  var h = 0u;
  let p = cellPos(id.xy, n, C.grid.z, &h);
  let d = distance(p, C.cam.xz);
  let R = C.radius.y;
  let seed = hashU(hashU(h) ^ 0x1b873593u);
  if (d > R) { return; }
  let s = sampleHM(hm, p);
  if (s.x < WATER + 1.0 || s.x > 370.0 || slopeAt(p, s.x) > 0.75) { return; }
  let fernP = smoothstep(0.3, 0.8, s.y) * 0.8;
  let bushP = smoothstep(0.05, 0.35, s.y) * (1.0 - smoothstep(0.55, 0.9, s.y)) * 0.45 + 0.022;
  h = hashU(h);
  let r = u01(h);
  let rockP = 0.016 + 0.04 * smoothstep(0.15, 0.5, slopeAt(p, s.x));
  var kind = 3u;
  if (r < fernP) { kind = 0u; } else if (r < fernP + bushP) { kind = 1u; } else if (r < fernP + bushP + rockP) { kind = 2u; }
  if (kind == 3u) { return; }
  let pos = vec3f(p.x, s.x - 0.05, p.y);
  // Generous sphere: the largest bushes and boulders reach ~2.3 m from their base.
  if (!inFrustum(pos + vec3f(0.0, 1.0, 0.0), 3.6)) { return; }
  // Like the trees: a full mesh near the camera, an octahedral impostor beyond, both drawn across the band.
  let dist = distance(pos + vec3f(0.0, 0.5, 0.0), C.cam.xyz);
  var far = C.far.x; if (kind == 1u) { far = C.far.y; } if (kind == 2u) { far = C.far.z; }
  if (dist > far) { return; }
  let mcap = u32(C.lod.z); let icap = u32(C.lod.w);
  let item = vec4f(pos, bitcast<f32>(seed));
  if (dist < C.lod.x + C.lod.y) {
    let i = atomicAdd(&args[6u + kind * 5u], 1u);
    if (i < mcap) { cover[kind * mcap + i] = item; }
  }
  if (dist >= C.lod.x) {
    let i = atomicAdd(&args[21u + kind * 5u], 1u);
    if (i < icap) { cover[3u * mcap + kind * icap + i] = item; }
  }
}

@compute @workgroup_size(1)
fn finalize() {
  atomicStore(&args[1], min(atomicLoad(&args[1]), u32(C.radius.z)));
  for (var k = 0u; k < 3u; k++) {
    atomicStore(&args[6u + k * 5u], min(atomicLoad(&args[6u + k * 5u]), u32(C.lod.z)));
    atomicStore(&args[21u + k * 5u], min(atomicLoad(&args[21u + k * 5u]), u32(C.lod.w)));
  }
}
`;

export const coverModule = (C) => consts(C) + sampleHM + frame + meshIn + /* wgsl */ `
const GRASS_R: f32 = ${C.grassRadius.toFixed(1)};
const COVER_R: f32 = ${C.coverRadius.toFixed(1)};
const COVER_MESH: f32 = ${C.coverMeshR.toFixed(1)};
const COVER_BAND: f32 = ${C.coverBand.toFixed(1)};
@group(1) @binding(0) var<storage, read> list: array<vec4f>;
@group(1) @binding(1) var treeTex: texture_2d_array<f32>;

fn hashU(x: u32) -> u32 {
  let v = x * 747796405u + 2891336453u;
  let w = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u;
  return (w >> 22u) ^ w;
}
// Distance thinning shared by the placement pass and the draw: each item has a stable random threshold, and the
// draw shrinks it to nothing as it approaches that threshold, so nothing ever disappears in one frame.
fn thinU(seed: u32) -> f32 { return f32(hashU(seed ^ 0xa511e9b3u)) / 4294967296.0; }
fn keepGrass(d: f32, R: f32) -> f32 { return 1.0 - smoothstep(R * 0.3, R, d) * 0.7; }
fn keepCover(d: f32, R: f32) -> f32 { return 1.0 - smoothstep(R * 0.3, R, d) * 0.65; }
fn windVec(base: vec3f, id: u32, k: f32) -> vec4f {
  let w = windAt(base, id);
  let wd = vec3f(F.wind.x, 0.0, F.wind.y);
  return vec4f((wd * w.x * 1.6 + vec3f(-wd.z, 0.0, wd.x) * w.z * 0.35) * k, w.w);
}

struct GOut {
  @builtin(position) pos: vec4f,
  @location(0) wpos: vec3f,
  @location(1) nrm: vec3f,
  @location(2) col: vec3f,
  @location(3) uv: vec2f,
  @location(4) @interpolate(flat) flowerLayer: f32,   // 0 for grass, else a flower texture layer
  @location(5) t: f32,                                // height along the blade
};
const BLADE_VERTS: u32 = 15u;
@vertex fn vsGrass(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> GOut {
  let g = list[ii];
  var tbl = array<vec2f, 15>(
    vec2f(0.0, -1.0), vec2f(0.0, 1.0), vec2f(1.0, 1.0), vec2f(0.0, -1.0), vec2f(1.0, 1.0), vec2f(1.0, -1.0),
    vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(2.0, 1.0), vec2f(1.0, -1.0), vec2f(2.0, 1.0), vec2f(2.0, -1.0),
    vec2f(2.0, -1.0), vec2f(2.0, 1.0), vec2f(3.0, 0.0));
  let e = tbl[vi % BLADE_VERTS];
  let h = hashU(bitcast<u32>(g.w) + (vi / BLADE_VERTS) * 2654435761u);
  let h2 = hashU(h);
  let r0 = f32(h & 0xffffu) / 65535.0; let r1 = f32(h >> 16u) / 65535.0;
  let r2 = f32(h2 & 0xffffu) / 65535.0; let r3 = f32(h2 >> 16u) / 65535.0;
  let ang = r0 * 6.2831853;
  let off = vec2f(cos(r1 * 6.2831853), sin(r1 * 6.2831853)) * sqrt(r2) * 0.24;
  let base = g.xyz + vec3f(off.x, 0.0, off.y);
  let d = distance(base, F.camPos.xyz);
  let dc = distance(g.xz, F.camPos.xz);
  let fade = (1.0 - smoothstep(GRASS_R * 0.6, GRASS_R, d)) * smoothstep(0.0, 0.25, keepGrass(dc, GRASS_R) - thinU(bitcast<u32>(g.w)));
  // Fewer blades per clump with distance; each extra blade shrinks away continuously.
  let keep = clamp(mix(5.0, 2.0, smoothstep(12.0, 28.0, d)) - f32(vi / BLADE_VERTS), 0.0, 1.0);
  let ht = (0.25 + 0.5 * r3 * r3 + 0.15 * r2) * fade * keep;
  let t = e.x / 3.0;
  let facing = vec3f(cos(ang), 0.0, sin(ang));
  let side = vec3f(-sin(ang), 0.0, cos(ang));
  let bend = facing * (0.25 + 0.45 * r2);
  let w4 = windVec(g.xyz, bitcast<u32>(g.w) + (vi / BLADE_VERTS), 0.75);
  let gust = smoothstep(0.35, 1.0, w4.w) * F.wind.w;
  let wv = w4.xyz;
  let wp = base + side * (e.y * 0.028 * (1.0 - t) * keep * select(1.0, 2.6, F.opts.z > 0.5)) + vec3f(0.0, ht * t, 0.0) + (bend + wv) * ht * t * t;
  var o: GOut;
  o.wpos = wp;
  o.pos = F.viewProj * vec4f(wp, 1.0);
  o.nrm = normalize(vec3f(0.0, 1.0, 0.0) + facing * select(-0.7, 0.7, r0 > 0.5) + side * e.y * 0.2);
  let tip = mix(vec3f(0.03, 0.1, 0.014), vec3f(0.1, 0.2, 0.03), r3 * 0.6 + r1 * 0.4);
  o.col = mix(vec3f(0.012, 0.04, 0.008), tip, t * 0.85 + 0.15) * (1.0 + gust * 0.55 * t) * mix(vec3f(1.0), vec3f(0.82, 1.0, 1.05), F.lod.w);
  // Lighter tips (grass-blade study).
  o.col = mix(o.col, vec3f(0.19, 0.35, 0.08) * 0.55, smoothstep(0.6, 1.0, t) * 0.5);
  o.uv = vec2f(0.0);
  o.flowerLayer = 0.0;
  o.t = t;
  // About one clump in fourteen carries a flower on its first blade.
  let fh = hashU(bitcast<u32>(g.w) ^ 0x9e3779b9u);
  if (vi / BLADE_VERTS == 0u && (fh & 255u) < 22u && fade > 0.01) {
    // Flower: a thin stem, then a textured head (daisy, poppy or buttercup baked from the petal and floret
    // studies) on a quad that faces the camera, tipped back a little so it reads as a flower seen from above.
    let k = vi % BLADE_VERTS;
    let pick = f32((fh >> 8u) & 255u) / 255.0;
    let layer = select(select(15.0, 13.0, pick < 0.75), 14.0, pick < 0.42);
    let hf = ht * 1.1 + 0.08;
    let top = base + vec3f(0.0, hf, 0.0) + wv * 0.5 * hf;
    let toCam = normalize(F.camPos.xyz - top);
    let right = normalize(cross(vec3f(0.0, 1.0, 0.0), toCam + vec3f(1e-4, 0.0, 0.0)));
    let up = normalize(mix(cross(toCam, right), vec3f(0.0, 1.0, 0.0) - toCam * 0.4, 0.3));
    let size = (0.07 + 0.05 * f32((fh >> 16u) & 255u) / 255.0) * select(1.0, 0.75, layer > 14.5);
    var fp = base;
    if (k < 6u) {
      fp = base + vec3f(0.0, hf * e.x, 0.0) + side * e.y * 0.006 + wv * 0.5 * hf * e.x;
      o.col = vec3f(0.03, 0.08, 0.015);
    } else if (k < 12u) {
      fp = top + up * size * (e.x - 1.0) + right * e.y * size * 0.5 + up * size * 0.05;
      o.uv = vec2f(e.y * 0.5 + 0.5, 2.0 - e.x);
      o.flowerLayer = layer;
      o.col = vec3f(1.0);
      o.nrm = normalize(toCam + vec3f(0.0, 0.6, 0.0));
    } else {
      fp = top;
    }
    o.wpos = fp;
    o.pos = F.viewProj * vec4f(fp, 1.0);
  }
  return o;
}
@fragment fn fsGrass(i: GOut) -> CoverageOut {
  let tex = textureSample(treeTex, repSamp, i.uv, i32(max(i.flowerLayer, 13.0) + 0.5));
  let fw = fwidth(tex.a);
  let isFlower = i.flowerLayer > 0.5;
  var albedo = i.col;
  var a = 1.0;
  if (isFlower) {
    albedo = tex.rgb * tex.rgb;   // sRGB-ish texture stored for display; square to linear-ish
    a = clamp((tex.a - 0.5) / max(fw, 0.0001) + 0.5, 0.0, 1.0);
    if (a < 0.02) { discard; }
  }
  let n = normalize(i.nrm);
  var c = shade(albedo, n, i.wpos, 0.85);
  // Grass-blade study: light through the blade (sigma 15, 6.5, 42 over a blade that thins toward the tip),
  // and a waxy sheen (F0 .038).
  let L = F.sunDir.xyz;
  let V = normalize(F.camPos.xyz - i.wpos);
  let sh = shadowAt(i.wpos, n);
  let thick = mix(0.0136, 0.0052, i.t) * 60.0;
  let trans = exp(-vec3f(15.0, 6.5, 42.0) * thick * 0.1);
  let back = pow(clamp(dot(-V, L), 0.0, 1.0), 3.0);
  let wrapB = max(dot(-n, L), 0.0) * 0.72 + 0.2 * back;
  let petalGlow = select(1.0, 0.6, isFlower);
  c += albedo * trans * F.sunColor.rgb * wrapB * (0.35 + 0.65 * sh) * 1.2 * petalGlow * (0.4 + 0.6 * i.t);
  let hv = normalize(L + V);
  let fres = 0.038 + 0.962 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
  c += F.sunColor.rgb * pow(max(dot(n, hv), 0.0), 48.0) * fres * 0.9 * sh * select(1.0, 0.3, isFlower);
  return withCoverage(tonemap(c), a, i.pos.xy);
}

struct COut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) nrm: vec3f,
  @location(2) col: vec3f,
  @location(3) wpos: vec3f,
  @location(4) @interpolate(flat) layer: f32,
  @location(5) moss: f32,
  @location(6) @interpolate(flat) fade: f32,
};
@vertex fn vsCover(v: VIn, @builtin(instance_index) ii: u32) -> COut {
  let g = list[ii];
  let h = bitcast<u32>(g.w);
  // Same yaw / scale / tint decoding as the impostors (unpackInst), so mesh and impostor line up.
  let yaw = f32((h >> 3u) & 511u) / 511.0 * 6.2831853;
  let sc = 0.7 + 0.6 * f32((h >> 12u) & 1023u) / 1023.0;
  let c = cos(yaw); let s = sin(yaw);
  let lp = vec3f(c * v.pos.x + s * v.pos.z, v.pos.y, -s * v.pos.x + c * v.pos.z) * sc;
  let t = F.camPos.w;
  let ph = v.wnd.z * 6.2831 + f32(h >> 20u) * 0.001;
  let still = select(1.0, 0.0, v.col.a * 255.0 > 9.5);
  var wp = g.xyz + lp + windVec(g.xyz, h, 0.3).xyz * (v.wnd.y + 0.3 * v.pos.y) * still;
  wp += vec3f(sin(t * 5.0 + ph), cos(t * 4.3 + ph * 2.0), sin(t * 4.7 + ph * 3.0)) * v.wnd.w * 0.02 * F.wind.z * F.wind.w;
  var o: COut;
  o.pos = F.viewProj * vec4f(wp, 1.0);
  o.uv = v.uv;
  o.nrm = vec3f(c * v.nrm.x + s * v.nrm.z, v.nrm.y, -s * v.nrm.x + c * v.nrm.z);
  o.col = v.col.rgb * mix(vec3f(0.8, 1.0, 0.78), vec3f(1.15, 0.97, 0.72), f32(h >> 22u) / 1023.0);
  o.wpos = wp;
  o.layer = v.col.a * 255.0;
  o.moss = select(0.0, v.wnd.x, o.layer > 10.5);
  o.fade = clamp((distance(g.xyz + vec3f(0.0, 0.5, 0.0), F.camPos.xyz) - COVER_MESH) / COVER_BAND, 0.0, 1.0);
  return o;
}
@fragment fn fsCoverShadow(i: COut) {
  let a = textureSampleLevel(treeTex, repSamp, i.uv, i32(i.layer + 0.5), 1.0).a;
  if (a < 0.5 || ign(i.pos.xy) < i.fade) { discard; }
}
@fragment fn fsCover(i: COut) -> CoverageOut {
  var tex = textureSample(treeTex, repSamp, i.uv, i32(i.layer + 0.5));
  let fw = fwidth(tex.a);
  let a = clamp((tex.a - 0.5) / max(fw, 0.0001) + 0.5, 0.0, 1.0);
  let lm = lodMask(i.fade, i.pos.xy, false);
  if (a < 0.02 || lm == 0u) { discard; }
  // Boulders: lichen-crusted stone (wear study) blended into a sphagnum carpet (moss study) on the upper faces.
  let mossTex = textureSample(treeTex, repSamp, i.uv * 1.7, 12);
  let isRock = i.layer > 10.5;
  let rockish = select(0.9, 0.0, isRock);
  var albedo = tex.rgb;
  if (isRock) { albedo = mix(tex.rgb, mossTex.rgb, smoothstep(0.15, 0.6, i.moss)) * 1.15; }
  var c = shade(albedo * i.col, normalize(i.nrm), i.wpos, rockish);
  if (F.view.w > 0.5) { var dbg = withCoverage(vec3f(40.0, 0.0, 40.0), a, i.pos.xy); dbg.mask = dbg.mask & lm; return dbg; }   // pop-in test
  if (isRock) {
    // Moss glows a little against the sun (sssTint .58,.82,.18 from the moss study).
    let back = pow(clamp(dot(normalize(i.wpos - F.camPos.xyz), F.sunDir.xyz), 0.0, 1.0), 3.0);
    c += vec3f(0.58, 0.82, 0.18) * 0.25 * back * smoothstep(0.15, 0.6, i.moss) * F.sunColor.rgb * mossTex.g;
  }
  var out = withCoverage(tonemap(c), a, i.pos.xy);
  out.mask = out.mask & lm;
  return out;
}

// ------------------------------------------------------------ drifting seed tufts (milkweed study)
struct FOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) wpos: vec3f,
  @location(2) @interpolate(flat) fade: f32,
};
const FLUFF_BOX: f32 = 44.0;
@vertex fn vsFluff(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> FOut {
  var quad = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0));
  let h1 = hashU(ii * 2654435761u + 17u); let h2 = hashU(h1); let h3 = hashU(h2);
  let r = vec3f(f32(h1 & 0xffffu), f32(h2 & 0xffffu), f32(h3 & 0xffffu)) / 65535.0;
  let t = F.camPos.w;
  let wd = vec3f(F.wind.x, 0.0, F.wind.y);
  // Slow drift with the wind plus a lazy wobble; positions wrap in a box around the camera.
  var p = r * FLUFF_BOX + wd * t * (0.6 + 0.8 * r.y) * (0.3 + F.wind.z)
        + vec3f(sin(t * 0.37 + r.x * 40.0), 0.0, cos(t * 0.29 + r.z * 40.0)) * 1.6;
  let rel = (fract((p.xz - F.camPos.xz) / FLUFF_BOX + 0.5) - 0.5) * FLUFF_BOX;
  let xz = F.camPos.xz + rel;
  let ground = sampleHM(heightTex, xz).x;
  let y = ground + 0.4 + 5.5 * r.y * r.y + sin(t * 0.8 + r.x * 30.0) * 0.35;
  let c = vec3f(xz.x, y, xz.y);
  let toCam = normalize(F.camPos.xyz - c);
  let right = normalize(cross(vec3f(0.0, 1.0, 0.0), toCam + vec3f(1e-4, 0.0, 0.0)));
  let up = cross(toCam, right);
  let q = quad[vi];
  let spin = t * (0.3 + r.z) + r.x * 6.28;
  let qr = vec2f(q.x * cos(spin) - q.y * sin(spin), q.x * sin(spin) + q.y * cos(spin));
  let size = 0.035 + 0.025 * r.z;
  let wp = c + (right * qr.x + up * qr.y) * size;
  let dist = distance(c, F.camPos.xyz);
  var o: FOut;
  o.pos = F.viewProj * vec4f(wp, 1.0);
  o.uv = q * 0.5 + 0.5;
  o.wpos = c;
  o.fade = (1.0 - smoothstep(FLUFF_BOX * 0.3, FLUFF_BOX * 0.5, dist)) * smoothstep(0.4, 1.2, dist) * F.wind.w;
  return o;
}
@fragment fn fsFluff(i: FOut) -> @location(0) vec4f {
  let tex = textureSample(treeTex, linSamp, i.uv, 16);
  let L = F.sunDir.xyz;
  let V = normalize(F.camPos.xyz - i.wpos);
  let sh = shadowAt(i.wpos, vec3f(0.0, 1.0, 0.0));
  // Fibres: a little diffuse, a strong forward-scatter (TT) glow when backlit, so tufts sparkle in the shafts.
  let fwd = pow(max(dot(-V, L), 0.0), 6.0);
  let tint = tex.rgb * tex.rgb;
  let col = tint * (ambientLight(vec3f(0.0, 1.0, 0.0)) * 0.5 + F.sunColor.rgb * sh * (0.25 + 1.4 * fwd));
  let a = tex.a * i.fade;
  return vec4f(applyFog(col, i.wpos) * a, a);
}
`;

export const postModule = (C) => consts(C) + frame + /* wgsl */ `
@group(1) @binding(0) var hdrTex: texture_2d<f32>;
@group(1) @binding(1) var depthTex: texture_depth_multisampled_2d;
@group(1) @binding(2) var bloomTex: texture_2d<f32>;
@group(1) @binding(3) var shaftTex: texture_2d<f32>;
@group(1) @binding(4) var expoTex: texture_2d<f32>;
struct POut { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vsPost(@builtin(vertex_index) vi: u32) -> POut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: POut;
  o.pos = vec4f(p[vi], 0.0, 1.0);
  o.uv = vec2f(p[vi].x * 0.5 + 0.5, 0.5 - p[vi].y * 0.5);
  return o;
}
// Light shafts, at half resolution: march the view ray through the first 200 m, testing the sun's shadow map,
// so air in sunlight scatters toward the camera and gaps in the canopy turn into beams.
fn hgPhase(c: f32, g: f32) -> f32 { return (1.0 - g * g) / (12.566 * pow(max(1.0 + g * g - 2.0 * g * c, 1e-3), 1.5)); }
@fragment fn fsShafts(i: POut) -> @location(0) vec4f {
  if (F.fog.w < 0.5) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let hi = vec2i(textureDimensions(depthTex)) - 1;
  let d = textureLoad(depthTex, min(vec2i(i.pos.xy * 2.0), hi), 0);
  let w = F.invViewProj * vec4f(i.uv.x * 2.0 - 1.0, 1.0 - i.uv.y * 2.0, max(d, 1e-5), 1.0);
  let ro = F.camPos.xyz;
  var rd = w.xyz / w.w - ro;
  let dist = min(length(rd), 140.0);
  rd = normalize(rd);
  let n = 20;
  let dt = dist / f32(n);
  var t = dt * ign(i.pos.xy);
  var lit = 0.0; var total = 0.0;
  for (var k = 0; k < n; k++) {
    let p = ro + rd * t;
    let dens = exp(-max(p.y - ro.y + 8.0, 0.0) / 90.0) * dt;
    lit += shadowVis(p) * dens;
    total += dens;
    t += dt;
  }
  let mu = dot(rd, F.sunDir.xyz);
  let phase = min(mix(1.0, hgPhase(mu, 0.7) * 12.566, 0.6), 5.0);
  return vec4f(F.sunColor.rgb * lit * 0.00036 * phase * cloudShadow(ro), 1.0);
}

// Average log luminance of the frame on a 16x16 grid, blended into a 1x1 target over time.
@fragment fn fsExpo(i: POut) -> @location(0) vec4f {
  let dims = vec2f(textureDimensions(hdrTex));
  var s = 0.0;
  for (var y = 0; y < 16; y++) {
    for (var x = 0; x < 16; x++) {
      let c = textureLoad(hdrTex, vec2i((vec2f(f32(x), f32(y)) + 0.5) / 16.0 * dims), 0).rgb;
      s += log(max(dot(c, vec3f(0.2126, 0.7152, 0.0722)), 1e-4));
    }
  }
  return vec4f(s / 256.0, 0.0, 0.0, 1.0);
}

// Stephen Hill's fitted ACES (RRT + ODT), which desaturates bright sky and sun more gracefully.
fn aces(c: vec3f) -> vec3f {
  let m1 = mat3x3f(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  let m2 = mat3x3f(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  let v = m1 * c;
  let a = v * (v + 0.0245786) - 0.000090537;
  let b = v * (0.983729 * v + 0.432951) + 0.238081;
  return clamp(m2 * (a / b), vec3f(0.0), vec3f(1.0));
}
// Kuwahara filter: average the calmest of four quadrants around the pixel. Flattens texture into brush strokes
// while keeping edges.
fn kuwahara(p: vec2i) -> vec3f {
  let hi = vec2i(textureDimensions(hdrTex)) - 1;
  var best = vec3f(0.0);
  var bestVar = 1e9;
  for (var q = 0; q < 4; q++) {
    let o = vec2i(select(-3, 0, (q & 1) == 1), select(-3, 0, (q & 2) == 2));
    var sum = vec3f(0.0); var sumL = 0.0; var sumL2 = 0.0;
    for (var k = 0; k < 16; k++) {
      let c = textureLoad(hdrTex, clamp(p + o + vec2i(k & 3, k >> 2u), vec2i(0), hi), 0).rgb;
      let l = dot(c / (1.0 + c), vec3f(0.3, 0.55, 0.15));
      sum += c; sumL += l; sumL2 += l * l;
    }
    let m = sumL / 16.0;
    let v = sumL2 / 16.0 - m * m;
    if (v < bestVar) { bestVar = v; best = sum / 16.0; }
  }
  return best;
}
fn linDepth(p: vec2i) -> f32 {
  let d = textureLoad(depthTex, p, 0);
  return select(1e6, 0.3 / d, d > 1e-7);
}
fn hash2(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }

@fragment fn fsPost(i: POut) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy);
  var src = textureLoad(hdrTex, px, 0).rgb;
  let painted = F.lod.w > 0.5;
  if (painted) {
    src = kuwahara(px);
    // Soft ink where depth jumps (tree silhouettes against what is behind them), fading out with distance.
    let hi = vec2i(textureDimensions(hdrTex)) - 1;
    let z = linDepth(px);
    var e = 0.0;
    e += abs(linDepth(clamp(px + vec2i(2, 0), vec2i(0), hi)) - z);
    e += abs(linDepth(clamp(px - vec2i(2, 0), vec2i(0), hi)) - z);
    e += abs(linDepth(clamp(px + vec2i(0, 2), vec2i(0), hi)) - z);
    e += abs(linDepth(clamp(px - vec2i(0, 2), vec2i(0), hi)) - z);
    let edge = smoothstep(0.25, 0.9, e / max(z, 0.3)) * (1.0 - smoothstep(150.0, 900.0, z));
    src *= 1.0 - 0.3 * edge;
  }
  // Light shafts, softened a little on the way up from half resolution.
  let st = 1.0 / vec2f(textureDimensions(shaftTex));
  src += (textureSampleLevel(shaftTex, linSamp, i.uv + st * vec2f(-0.7, -0.7), 0.0).rgb
        + textureSampleLevel(shaftTex, linSamp, i.uv + st * vec2f(0.7, -0.7), 0.0).rgb
        + textureSampleLevel(shaftTex, linSamp, i.uv + st * vec2f(-0.7, 0.7), 0.0).rgb
        + textureSampleLevel(shaftTex, linSamp, i.uv + st * vec2f(0.7, 0.7), 0.0).rgb) * 0.25 * F.view.y;
  // Bloom: the sun, sky and backlit leaves bleed soft light into their surroundings.
  src += textureSampleLevel(bloomTex, linSamp, i.uv, 0.0).rgb * 0.12;
  // Eye adaptation, partial so dark woods stay a little darker than open meadows.
  let avgL = exp(textureLoad(expoTex, vec2i(0, 0), 0).r);
  let adapt = clamp(pow(0.16 / max(avgL, 1e-4), 0.65), 0.8, 3.2);
  let raw = max(src, vec3f(0.0)) * 1.32 * adapt;
  let c = max(mix(vec3f(dot(raw, vec3f(0.2126, 0.7152, 0.0722))), raw, 1.24), vec3f(0.0));
  var o = pow(aces(c), vec3f(1.0 / 2.2));
  // Gentle S-curve for punch, warm highlights, slightly cool shadows.
  o = mix(o, o * o * (3.0 - 2.0 * o), 0.28);
  let lum = dot(o, vec3f(0.3, 0.55, 0.15));
  o *= mix(vec3f(0.97, 0.99, 1.04), vec3f(1.04, 1.0, 0.93), smoothstep(0.2, 0.8, lum));
  let q = i.uv - 0.5;
  o *= 1.0 - 0.22 * dot(q, q) * 1.6;
  if (painted) {
    // Canvas: a faint weave and paper grain.
    let f = i.pos.xy;
    let weave = sin(f.x * 1.9) * sin(f.y * 1.9) * 0.012;
    let grain = (hash2(floor(f / 2.0)) - 0.5) * 0.03 + (hash2(floor(f / 9.0) + 7.0) - 0.5) * 0.025;
    o *= 1.0 + weave + grain;
    o = mix(o, o * vec3f(1.03, 1.0, 0.94), 0.5);
  }
  return vec4f(o, 1.0);
}
`;

export const bloomModule = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> P: vec4f;   // source texel size, threshold pass, weight
struct BO { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vsBloom(@builtin(vertex_index) vi: u32) -> BO {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: BO;
  o.pos = vec4f(p[vi], 0.0, 1.0);
  o.uv = vec2f(p[vi].x * 0.5 + 0.5, 0.5 - p[vi].y * 0.5);
  return o;
}
fn tap(uv: vec2f) -> vec3f { return textureSampleLevel(src, samp, uv, 0.0).rgb; }
@fragment fn fsDown(i: BO) -> @location(0) vec4f {
  let t = P.xy;
  var c = tap(i.uv) * 0.5 + (tap(i.uv - t) + tap(i.uv + vec2f(t.x, -t.y)) + tap(i.uv + vec2f(-t.x, t.y)) + tap(i.uv + t)) * 0.125;
  if (P.z > 0.5) {
    let l = max(c.r, max(c.g, c.b));
    c = min(c * max(l - 0.75, 0.0) / max(l, 1e-4), vec3f(30.0));
  }
  return vec4f(c, 1.0);
}
@fragment fn fsUp(i: BO) -> @location(0) vec4f {
  let t = P.xy;
  var c = tap(i.uv) * 4.0;
  c += (tap(i.uv + vec2f(t.x, 0.0)) + tap(i.uv - vec2f(t.x, 0.0)) + tap(i.uv + vec2f(0.0, t.y)) + tap(i.uv - vec2f(0.0, t.y))) * 2.0;
  c += tap(i.uv + t) + tap(i.uv - t) + tap(i.uv + vec2f(t.x, -t.y)) + tap(i.uv + vec2f(-t.x, t.y));
  return vec4f(c / 16.0 * P.w, 1.0);
}
`;

export const cloudBakeModule = (C) => consts(C) + frame + /* wgsl */ `
struct CO { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vsCloud(@builtin(vertex_index) vi: u32) -> CO {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: CO;
  o.pos = vec4f(p[vi], 0.0, 1.0);
  o.uv = vec2f(p[vi].x * 0.5 + 0.5, 0.5 - p[vi].y * 0.5);
  return o;
}
@fragment fn fsCloud(i: CO) -> @location(0) vec4f {
  return vec4f(cloudShadowAtDeck(F.camPos.xz + (i.uv - 0.5) * CLOUD_SPAN), 0.0, 0.0, 1.0);
}
`;

// Tileable noise for the clouds, baked once: periodic gradient noise (wrap every P cells).
export const noiseBakeModule = noise + /* wgsl */ `
fn pg3(c: vec3i, P: i32) -> vec3f {
  let w = ((c % P) + P) % P;
  let h = hashU((bitcast<u32>(w.x) * 73856093u) ^ hashU((bitcast<u32>(w.y) * 19349663u) ^ hashU(bitcast<u32>(w.z) * 83492791u)));
  let h2 = hashU(h);
  let z = f32(h & 0xffffu) / 65535.0 * 2.0 - 1.0;
  let a = f32(h2 & 0xffffu) / 65535.0 * 6.2831853;
  let r = sqrt(max(1.0 - z * z, 0.0));
  return vec3f(r * cos(a), r * sin(a), z);
}
fn pn3(p: vec3f, P: i32) -> f32 {
  let i = vec3i(floor(p));
  let f = p - floor(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var v: array<f32, 8>;
  for (var k = 0; k < 8; k++) {
    let o = vec3i(k & 1, (k >> 1u) & 1, (k >> 2u) & 1);
    v[k] = dot(pg3(i + o, P), f - vec3f(o));
  }
  let x0 = mix(mix(v[0], v[1], u.x), mix(v[2], v[3], u.x), u.y);
  let x1 = mix(mix(v[4], v[5], u.x), mix(v[6], v[7], u.x), u.y);
  return mix(x0, x1, u.z) * 1.2;
}
fn pg2(c: vec2i, P: i32) -> vec2f {
  let w = ((c % P) + P) % P;
  let a = f32(hashU((bitcast<u32>(w.x) * 1597334677u) ^ hashU(bitcast<u32>(w.y) + 7u))) * (6.2831853 / 4294967296.0);
  return vec2f(cos(a), sin(a));
}
fn pn2(p: vec2f, P: i32) -> f32 {
  let i = vec2i(floor(p));
  let f = p - floor(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(pg2(i, P), f);
  let b = dot(pg2(i + vec2i(1, 0), P), f - vec2f(1.0, 0.0));
  let c = dot(pg2(i + vec2i(0, 1), P), f - vec2f(0.0, 1.0));
  let d = dot(pg2(i + vec2i(1, 1), P), f - vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.41;
}
@group(0) @binding(0) var out3: texture_storage_3d<rgba8unorm, write>;
@group(0) @binding(1) var out2: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4)
fn bake3(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= vec3u(64u))) { return; }
  let p = (vec3f(id) + 0.5) / 64.0;
  var b = 0.0; var amp = 0.5; var tot = 0.0;
  for (var o = 0; o < 4; o++) {
    let P = 4 << u32(o);
    b += amp * (1.0 - abs(pn3(p * f32(P), P))); tot += amp; amp *= 0.5;
  }
  let fine = pn3(p * 16.0, 16) * 0.6 + pn3(p * 32.0, 32) * 0.4;
  textureStore(out3, id, vec4f(clamp(b / tot, 0.0, 1.0), fine * 0.5 + 0.5, 0.0, 1.0));
}
@compute @workgroup_size(8, 8)
fn bake2(@builtin(global_invocation_id) gid: vec3u) {
  let id = gid.xy;
  if (any(id >= vec2u(512u))) { return; }
  let p = (vec2f(id) + 0.5) / 512.0 * 8.0;
  var s = 0.0; var amp = 0.5; var tot = 0.0;
  for (var o = 0; o < 5; o++) {
    let P = 8 << u32(o);
    s += amp * pn2(p * f32(1 << u32(o)) + vec2f(f32(o) * 3.0), P); tot += amp; amp *= 0.5;
  }
  let v = s / tot * 0.5 + 0.5 + 0.18 * pn2(p * 0.25, 2);
  textureStore(out2, id, vec4f(clamp(v, 0.0, 1.0), 0.0, 0.0, 1.0));
}
`;
