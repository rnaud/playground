import * as W from './shaders.js';
import { buildSpecies, buildCover, buildTextures, TEX, SPECIES } from './trees.js';
import {
  mat4Mul, lookAt, perspectiveReversed, ortho, invert, frustumPlanes, transformPoint,
  add, sub, mul, norm, cross, clamp, lerp, lerp3, smoothstep,
} from './math.js';

const qs = new URLSearchParams(location.search);
const CFG = {
  world: 6144,
  hm: 2048,
  water: 0,
  spacing: clamp(+qs.get('spacing') || 4.2, 2.5, 20),
  atlas: [1024, 2048, 4096].includes(+qs.get('atlas')) ? +qs.get('atlas') : 2048,
  frames: clamp(Math.round(+qs.get('frames') || 12), 4, 32),
  meshCap: 32768,
  shadowCap: 65536,
  shadowSize: 2048,
  shadowExtent: 180,
  grassSpacing: 0.36,
  grassRadius: 46,
  coverSpacing: 1.5,
  coverRadius: 480,     // undergrowth impostors reach this far (bushes, rocks); ferns stop sooner
  coverFar: [220, 480, 480],
  coverMeshR: 45,
  coverBand: 15,
  coverMeshCap: 16384,
  coverImpCap: 131072,
  maxDist: 3800,
  mips: 7,
};
CFG.grid = Math.floor(CFG.world / CFG.spacing);
CFG.grassN = Math.ceil((2 * CFG.grassRadius) / CFG.grassSpacing) + 2;
CFG.coverN = Math.ceil((2 * CFG.coverRadius) / CFG.coverSpacing) + 2;
CFG.grassCap = CFG.grassN * CFG.grassN;


const $ = (id) => document.getElementById(id);
const status = (t) => { $('loadingText').textContent = t; };
const fail = (t) => { $('loading').classList.add('error'); status(t); throw new Error(t); };
const tick = () => new Promise((r) => requestAnimationFrame(() => r()));

if (!navigator.gpu) fail('This demo needs WebGPU. Try a recent Chrome, Edge or Safari.');
const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
if (!adapter) fail('No WebGPU adapter is available on this device.');
const hasTS = adapter.features.has('timestamp-query');
const hasRG11 = adapter.features.has('rg11b10ufloat-renderable');
const device = await adapter.requestDevice({
  requiredFeatures: [...(hasTS ? ['timestamp-query'] : []), ...(hasRG11 ? ['rg11b10ufloat-renderable'] : [])],
  requiredLimits: {
    maxStorageBufferBindingSize: Math.min(adapter.limits.maxStorageBufferBindingSize, 512 << 20),
    maxBufferSize: Math.min(adapter.limits.maxBufferSize, 512 << 20),
  },
});
device.addEventListener('uncapturederror', (e) => console.error('WebGPU:', e.error.message));
device.lost.then((info) => { if (info.reason !== 'destroyed') fail('The GPU device was lost: ' + info.message); });

const canvas = $('gfx');
const ctx = canvas.getContext('webgpu');
const format = navigator.gpu.getPreferredCanvasFormat();
ctx.configure({ device, format, alphaMode: 'opaque' });

const U = GPUBufferUsage, T = GPUTextureUsage;
const buf = (size, usage, data) => {
  const b = device.createBuffer({ size: Math.ceil(size / 4) * 4, usage: usage | U.COPY_DST });
  if (data) device.queue.writeBuffer(b, 0, data);
  return b;
};
const shader = (code, label) => {
  const m = device.createShaderModule({ code, label });
  m.getCompilationInfo().then((info) => {
    for (const msg of info.messages) if (msg.type === 'error') console.error(label, msg.lineNum + ':' + msg.linePos, msg.message);
  });
  return m;
};

// glsl-studies texture bakes (bark, lichen, moss, flowers, seed tufts) run in workers while the terrain generates.
const studyNames = ['pineBark', 'birchBark', 'lichenRock', 'sphagnum', 'daisy', 'poppy', 'buttercup', 'seedFluff'];
const studyBakes = Promise.all(studyNames.map((n) => new Promise((res, rej) => {
  const w = new Worker(new URL('./bakeWorker.js', import.meta.url), { type: 'module' });
  w.onmessage = (e) => { res([n, e.data.data]); w.terminate(); };
  w.onerror = (e) => rej(new Error('Texture bake failed: ' + (e.message || n)));
  w.postMessage(n);
})));

// ------------------------------------------------------------------ terrain heightmap
status('Raising the land…');
await tick();
const heightTex = device.createTexture({ size: [CFG.hm, CFG.hm], format: 'rg32float', usage: T.STORAGE_BINDING | T.TEXTURE_BINDING | T.COPY_SRC });
{
  const pipe = device.createComputePipeline({ layout: 'auto', compute: { module: shader(W.heightGen(CFG), 'height'), entryPoint: 'main' } });
  const enc = device.createCommandEncoder();
  const pass = enc.beginComputePass();
  pass.setPipeline(pipe);
  pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: heightTex.createView() }] }));
  pass.dispatchWorkgroups(CFG.hm / 8, CFG.hm / 8);
  pass.end();
  device.queue.submit([enc.finish()]);
}
const heightCPU = await (async () => {
  const rb = device.createBuffer({ size: CFG.hm * CFG.hm * 8, usage: U.COPY_DST | U.MAP_READ });
  const enc = device.createCommandEncoder();
  enc.copyTextureToBuffer({ texture: heightTex }, { buffer: rb, bytesPerRow: CFG.hm * 8 }, [CFG.hm, CFG.hm]);
  device.queue.submit([enc.finish()]);
  await rb.mapAsync(GPUMapMode.READ);
  const d = new Float32Array(rb.getMappedRange().slice(0));
  rb.unmap(); rb.destroy();
  return d;
})();
let hMin = Infinity, hMax = -Infinity;
for (let i = 0; i < heightCPU.length; i += 2) { hMin = Math.min(hMin, heightCPU[i]); hMax = Math.max(hMax, heightCPU[i]); }
function groundAt(x, z, ch = 0) {
  const n = CFG.hm;
  const tx = clamp((x / CFG.world + 0.5) * (n - 1), 0, n - 1.001), tz = clamp((z / CFG.world + 0.5) * (n - 1), 0, n - 1.001);
  const ix = Math.floor(tx), iz = Math.floor(tz), fx = tx - ix, fz = tz - iz;
  const g = (a, b) => heightCPU[((iz + b) * n + ix + a) * 2 + ch];
  return lerp(lerp(g(0, 0), g(1, 0), fx), lerp(g(0, 1), g(1, 1), fx), fz);
}

// ------------------------------------------------------------------ tree placement
status('Planting a forest…');
await tick();
const cap = CFG.grid * CFG.grid;
const instanceBuf = buf(cap * 16, U.STORAGE);
const counterBuf = buf(16, U.STORAGE | U.COPY_SRC, new Uint32Array(4));
{
  const pipe = device.createComputePipeline({ layout: 'auto', compute: { module: shader(W.place(CFG), 'place'), entryPoint: 'main' } });
  const enc = device.createCommandEncoder();
  const pass = enc.beginComputePass();
  pass.setPipeline(pipe);
  pass.setBindGroup(0, device.createBindGroup({
    layout: pipe.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: heightTex.createView() }, { binding: 1, resource: { buffer: instanceBuf } }, { binding: 2, resource: { buffer: counterBuf } }],
  }));
  const wg = Math.ceil(CFG.grid / 8);
  pass.dispatchWorkgroups(wg, wg);
  pass.end();
  device.queue.submit([enc.finish()]);
}
const treeCount = await (async () => {
  const rb = device.createBuffer({ size: 16, usage: U.COPY_DST | U.MAP_READ });
  const enc = device.createCommandEncoder();
  enc.copyBufferToBuffer(counterBuf, 0, rb, 0, 16);
  device.queue.submit([enc.finish()]);
  await rb.mapAsync(GPUMapMode.READ);
  const n = new Uint32Array(rb.getMappedRange())[0];
  rb.unmap(); rb.destroy();
  return Math.min(n, cap);
})();

// ------------------------------------------------------------------ tree meshes + textures
status('Growing three kinds of tree…');
await tick();
const species = buildSpecies();
const NS = species.length;

const coverMeshes = buildCover();
const texLayers = buildTextures(Object.fromEntries(await studyBakes));
const treeTex = device.createTexture({
  size: [TEX, TEX, texLayers.length], format: 'rgba8unorm-srgb', mipLevelCount: texLayers[0].length,
  usage: T.TEXTURE_BINDING | T.COPY_DST,
});
texLayers.forEach((levels, layer) => levels.forEach((lv, mip) => {
  device.queue.writeTexture({ texture: treeTex, mipLevel: mip, origin: [0, 0, layer] }, lv.data, { bytesPerRow: lv.size * 4 }, [lv.size, lv.size]);
}));
let vTotal = 0, iTotal = 0;
for (const s of [...species, ...coverMeshes]) { s.baseVertex = vTotal; s.firstIndex = iTotal; vTotal += s.vertexCount; iTotal += s.indices.length; }
const vbo = buf(vTotal * 40, U.VERTEX), ibo = buf(iTotal * 4, U.INDEX);
for (const s of [...species, ...coverMeshes]) {
  device.queue.writeBuffer(vbo, s.baseVertex * 40, s.vertices);
  device.queue.writeBuffer(ibo, s.firstIndex * 4, s.indices);
}
const meshLayout = [{
  arrayStride: 40,
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' },
    { shaderLocation: 1, offset: 12, format: 'float32x3' },
    { shaderLocation: 2, offset: 24, format: 'float32x2' },
    { shaderLocation: 3, offset: 32, format: 'unorm8x4' },
    { shaderLocation: 4, offset: 36, format: 'unorm8x4' },
  ],
}];
const linSamp = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
const repSamp = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat', maxAnisotropy: 4 });

// ------------------------------------------------------------------ octahedral impostor bake
status('Baking octahedral impostors…');
await tick();
const N = CFG.frames, A = CFG.atlas, TB = A * 2;
const atlasUsage = T.TEXTURE_BINDING | T.STORAGE_BINDING;
const albedoAtlas = device.createTexture({ size: [A, A, NS + 3], format: 'rgba8unorm', mipLevelCount: CFG.mips, usage: atlasUsage });
const normalAtlas = device.createTexture({ size: [A, A, NS + 3], format: 'rgba8unorm', mipLevelCount: CFG.mips, usage: atlasUsage });
{
  const tmpA = device.createTexture({ size: [TB, TB], format: 'rgba8unorm', usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING });
  const tmpN = device.createTexture({ size: [TB, TB], format: 'rgba8unorm', usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING });
  const tmpD = device.createTexture({ size: [TB, TB], format: 'depth32float', usage: T.RENDER_ATTACHMENT });
  const mod = shader(W.bakeModule(), 'bake');
  const bgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform', hasDynamicOffset: true } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: '2d-array' } },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
    ],
  });
  const pipe = device.createRenderPipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [bgl] }),
    vertex: { module: mod, entryPoint: 'vsBake', buffers: meshLayout },
    fragment: { module: mod, entryPoint: 'fsBake', targets: [{ format: 'rgba8unorm' }, { format: 'rgba8unorm' }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
  });
  const bakeList = [...species, ...coverMeshes];
  const ubo = buf(N * N * 256 * bakeList.length, U.UNIFORM);
  const bg = device.createBindGroup({
    layout: bgl,
    entries: [{ binding: 0, resource: { buffer: ubo, size: 64 } }, { binding: 1, resource: treeTex.createView() }, { binding: 2, resource: repSamp }],
  });
  const dsPipe = device.createComputePipeline({ layout: 'auto', compute: { module: shader(W.downsample, 'downsample'), entryPoint: 'main' } });
  const hemiOctDecode = (ex, ey) => {
    const px = (ex + ey) * 0.5, pz = (ex - ey) * 0.5;
    return norm([px, 1 - Math.abs(px) - Math.abs(pz), pz]);
  };
  const basis = (d) => {
    const r = Math.abs(d[1]) < 0.999 ? norm(cross([0, 1, 0], d)) : [1, 0, 0];
    return [r, cross(d, r)];
  };
  const data = new Float32Array((N * N * 256 * bakeList.length) / 4);
  bakeList.forEach((sp, s) => {
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const D = hemiOctDecode((i / (N - 1)) * 2 - 1, (j / (N - 1)) * 2 - 1);
        const [R, Uu] = basis(D);
        data.set([...R, 0, ...Uu, 0, ...D, 0, ...sp.center, sp.radius], ((s * N * N + j * N + i) * 256) / 4);
      }
  });
  device.queue.writeBuffer(ubo, 0, data);
  const fs = TB / N;
  const views = (tex, layer, mip) => tex.createView({ dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1, baseMipLevel: mip, mipLevelCount: 1 });
  bakeList.forEach((sp, s) => {
    const enc = device.createCommandEncoder();
    const pass = enc.beginRenderPass({
      colorAttachments: [
        { view: tmpA.createView(), clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'store' },
        { view: tmpN.createView(), clearValue: [0.5, 0.5, 0.5, 0.5], loadOp: 'clear', storeOp: 'store' },
      ],
      depthStencilAttachment: { view: tmpD.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
    });
    pass.setPipeline(pipe);
    pass.setVertexBuffer(0, vbo);
    pass.setIndexBuffer(ibo, 'uint32');
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        pass.setViewport(i * fs, j * fs, fs, fs, 0, 1);
        pass.setBindGroup(0, bg, [(s * N * N + j * N + i) * 256]);
        pass.drawIndexed(sp.indices.length, 1, sp.firstIndex, sp.baseVertex);
      }
    pass.end();
    const cp = enc.beginComputePass();
    cp.setPipeline(dsPipe);
    for (let m = 0; m < CFG.mips; m++) {
      const srcA = m === 0 ? tmpA.createView() : views(albedoAtlas, s, m - 1);
      const srcN = m === 0 ? tmpN.createView() : views(normalAtlas, s, m - 1);
      cp.setBindGroup(0, device.createBindGroup({
        layout: dsPipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: srcA }, { binding: 1, resource: srcN },
          { binding: 2, resource: views(albedoAtlas, s, m) }, { binding: 3, resource: views(normalAtlas, s, m) },
        ],
      }));
      const size = A >> m;
      cp.dispatchWorkgroups(Math.ceil(size / 8), Math.ceil(size / 8));
    }
    cp.end();
    device.queue.submit([enc.finish()]);
  });
  await device.queue.onSubmittedWorkDone();
  tmpA.destroy(); tmpN.destroy(); tmpD.destroy();
}

// ------------------------------------------------------------------ layouts, pipelines
status('Compiling shaders…');
await tick();
const VS = GPUShaderStage.VERTEX, FS = GPUShaderStage.FRAGMENT, CS = GPUShaderStage.COMPUTE;
const g0Layout = device.createBindGroupLayout({
  entries: [
    { binding: 0, visibility: VS | FS, buffer: { type: 'uniform' } },
    { binding: 1, visibility: VS | FS, texture: { sampleType: 'unfilterable-float' } },
    { binding: 2, visibility: FS, texture: { sampleType: 'depth' } },
    { binding: 3, visibility: FS, sampler: { type: 'comparison' } },
    { binding: 4, visibility: FS, sampler: {} },
    { binding: 5, visibility: FS, sampler: {} },
    { binding: 6, visibility: FS, texture: { sampleType: 'float' } },
    { binding: 7, visibility: FS, texture: { sampleType: 'float', viewDimension: '3d' } },
    { binding: 8, visibility: FS, texture: { sampleType: 'float' } },
  ],
});
// Tileable cloud noise, baked once: a 64^3 billow volume and a 512^2 coverage map.
const billowTex = device.createTexture({ size: [64, 64, 64], dimension: '3d', format: 'rgba8unorm', usage: T.STORAGE_BINDING | T.TEXTURE_BINDING });
const coverTex = device.createTexture({ size: [512, 512], format: 'rgba8unorm', usage: T.STORAGE_BINDING | T.TEXTURE_BINDING });
{
  const nm = shader(W.noiseBakeModule, 'noiseBake');
  const bl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: 'write-only', format: 'rgba8unorm', viewDimension: '3d' } },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: 'write-only', format: 'rgba8unorm' } },
    ],
  });
  const bg = device.createBindGroup({ layout: bl, entries: [{ binding: 0, resource: billowTex.createView() }, { binding: 1, resource: coverTex.createView() }] });
  const layout = device.createPipelineLayout({ bindGroupLayouts: [bl] });
  const p3 = device.createComputePipeline({ layout, compute: { module: nm, entryPoint: 'bake3' } });
  const p2 = device.createComputePipeline({ layout, compute: { module: nm, entryPoint: 'bake2' } });
  const enc = device.createCommandEncoder();
  const cp = enc.beginComputePass();
  cp.setBindGroup(0, bg);
  cp.setPipeline(p3); cp.dispatchWorkgroups(16, 16, 16);
  cp.setPipeline(p2); cp.dispatchWorkgroups(64, 64);
  cp.end();
  device.queue.submit([enc.finish()]);
}
const cloudTex = device.createTexture({ size: [512, 512], format: 'r16float', usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING });
const cloudLayout = device.createBindGroupLayout({
  entries: [
    { binding: 0, visibility: VS | FS, buffer: { type: 'uniform' } },
    { binding: 5, visibility: FS, sampler: {} },
    { binding: 8, visibility: FS, texture: { sampleType: 'float' } },
  ],
});
const treeLayout = device.createBindGroupLayout({
  entries: [
    { binding: 0, visibility: VS, buffer: { type: 'read-only-storage' } },
    { binding: 1, visibility: VS, buffer: { type: 'read-only-storage' } },
    { binding: 2, visibility: VS | FS, buffer: { type: 'uniform' } },
    { binding: 3, visibility: FS, texture: { viewDimension: '2d-array' } },
    { binding: 4, visibility: FS, texture: { viewDimension: '2d-array' } },
    { binding: 5, visibility: FS, texture: { viewDimension: '2d-array' } },
  ],
});
const terrainLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: VS, buffer: { type: 'read-only-storage' } }] });
const cullLayout = device.createBindGroupLayout({
  entries: [
    { binding: 0, visibility: CS, buffer: { type: 'uniform' } },
    { binding: 1, visibility: CS, buffer: { type: 'read-only-storage' } },
    { binding: 2, visibility: CS, buffer: { type: 'read-only-storage' } },
    { binding: 3, visibility: CS, buffer: { type: 'storage' } },
    { binding: 4, visibility: CS, buffer: { type: 'storage' } },
  ],
});
const PL = (...l) => device.createPipelineLayout({ bindGroupLayouts: l });

const treeMod = shader(W.treeModule(CFG), 'trees');
const worldMod = shader(W.worldModule(CFG), 'world');
const cullMod = shader(W.cull, 'cull');
const SAMPLES = 4;
const DEPTH = 'depth32float';
const HDR = hasRG11 ? 'rg11b10ufloat' : 'rgba16float';
const colorT = (blend, fmt = HDR) => [{ format: fmt, ...(blend ? { blend: { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } } : {}) }];
const mainMS = { count: SAMPLES };
const a2c = { count: SAMPLES };
const depthMain = (write = true, cmp = 'greater') => ({ format: DEPTH, depthWriteEnabled: write, depthCompare: cmp });

const pipes = {
  mesh: device.createRenderPipeline({
    layout: PL(g0Layout, treeLayout),
    vertex: { module: treeMod, entryPoint: 'vsMesh', buffers: meshLayout },
    fragment: { module: treeMod, entryPoint: 'fsMesh', targets: colorT() },
    primitive: { cullMode: 'none' }, depthStencil: depthMain(), multisample: a2c,
  }),
  imp: device.createRenderPipeline({
    layout: PL(g0Layout, treeLayout),
    vertex: { module: treeMod, entryPoint: 'vsImp' },
    fragment: { module: treeMod, entryPoint: 'fsImp', targets: colorT() },
    primitive: { cullMode: 'none' }, depthStencil: depthMain(), multisample: a2c,
  }),
  meshShadow: device.createRenderPipeline({
    layout: PL(g0Layout, treeLayout),
    vertex: { module: treeMod, entryPoint: 'vsMesh', buffers: meshLayout },
    fragment: { module: treeMod, entryPoint: 'fsMeshShadow', targets: [] },
    primitive: { cullMode: 'none' }, depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less' },
  }),
  impShadow: device.createRenderPipeline({
    layout: PL(g0Layout, treeLayout),
    vertex: { module: treeMod, entryPoint: 'vsImp' },
    fragment: { module: treeMod, entryPoint: 'fsImpShadow', targets: [] },
    primitive: { cullMode: 'none' }, depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less' },
  }),
  overlay: device.createRenderPipeline({
    layout: PL(g0Layout, treeLayout),
    vertex: { module: treeMod, entryPoint: 'vsOverlay' },
    fragment: { module: treeMod, entryPoint: 'fsOverlay', targets: colorT(false, format) },
  }),
  terrain: device.createRenderPipeline({
    layout: PL(g0Layout, terrainLayout),
    vertex: { module: worldMod, entryPoint: 'vsTerrain' },
    fragment: { module: worldMod, entryPoint: 'fsTerrain', targets: colorT() },
    primitive: { cullMode: 'back', frontFace: 'ccw' }, depthStencil: depthMain(), multisample: mainMS,
  }),
  sky: device.createRenderPipeline({
    layout: PL(g0Layout),
    vertex: { module: worldMod, entryPoint: 'vsSky' },
    fragment: { module: worldMod, entryPoint: 'fsSky', targets: colorT() },
    depthStencil: depthMain(false, 'equal'), multisample: mainMS,
  }),
  water: device.createRenderPipeline({
    layout: PL(g0Layout),
    vertex: { module: worldMod, entryPoint: 'vsWater' },
    fragment: { module: worldMod, entryPoint: 'fsWater', targets: colorT(true) },
    primitive: { cullMode: 'none' }, depthStencil: depthMain(false), multisample: mainMS,
  }),
  cull: device.createComputePipeline({ layout: PL(cullLayout), compute: { module: cullMod, entryPoint: 'cullMain' } }),
  finalize: device.createComputePipeline({ layout: PL(cullLayout), compute: { module: cullMod, entryPoint: 'finalize' } }),
};

const postLayout = device.createBindGroupLayout({
  entries: [
    { binding: 0, visibility: FS, texture: { sampleType: 'float' } },
    { binding: 1, visibility: FS, texture: { sampleType: 'depth', multisampled: true } },
    { binding: 2, visibility: FS, texture: { sampleType: 'float' } },
    { binding: 3, visibility: FS, texture: { sampleType: 'float' } },
    { binding: 4, visibility: FS, texture: { sampleType: 'unfilterable-float' } },
  ],
});
const expoLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: FS, texture: { sampleType: 'float' } }] });
const expoTex = device.createTexture({ size: [1, 1], format: 'rgba16float', usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING });
{
  const enc = device.createCommandEncoder();
  enc.beginRenderPass({ colorAttachments: [{ view: expoTex.createView(), loadOp: 'clear', clearValue: [Math.log(0.16), 0, 0, 1], storeOp: 'store' }] }).end();
  device.queue.submit([enc.finish()]);
}
let expoBG;
const shaftLayout = device.createBindGroupLayout({
  entries: [{ binding: 1, visibility: FS, texture: { sampleType: 'depth', multisampled: true } }],
});
const bloomLayout = device.createBindGroupLayout({
  entries: [
    { binding: 0, visibility: FS, texture: { sampleType: 'float' } },
    { binding: 1, visibility: FS, sampler: {} },
    { binding: 2, visibility: FS, buffer: { type: 'uniform' } },
  ],
});
{
  const bm = shader(W.bloomModule, 'bloom');
  const add = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
  pipes.bloomDown = device.createRenderPipeline({
    layout: PL(bloomLayout), vertex: { module: bm, entryPoint: 'vsBloom' },
    fragment: { module: bm, entryPoint: 'fsDown', targets: [{ format: HDR }] },
  });
  pipes.bloomUp = device.createRenderPipeline({
    layout: PL(bloomLayout), vertex: { module: bm, entryPoint: 'vsBloom' },
    fragment: { module: bm, entryPoint: 'fsUp', targets: [{ format: HDR, blend: add }] },
  });
}
{
  const pm = shader(W.postModule(CFG), 'post');
  pipes.expo = device.createRenderPipeline({
    layout: PL(g0Layout, expoLayout),
    vertex: { module: pm, entryPoint: 'vsPost' },
    fragment: {
      module: pm, entryPoint: 'fsExpo',
      targets: [{ format: 'rgba16float', blend: { color: { srcFactor: 'constant', dstFactor: 'one-minus-constant' }, alpha: { srcFactor: 'one', dstFactor: 'zero' } } }],
    },
  });
  pipes.shafts = device.createRenderPipeline({
    layout: PL(g0Layout, shaftLayout),
    vertex: { module: pm, entryPoint: 'vsPost' },
    fragment: { module: pm, entryPoint: 'fsShafts', targets: [{ format: HDR }] },
  });
  pipes.post = device.createRenderPipeline({
    layout: PL(g0Layout, postLayout),
    vertex: { module: pm, entryPoint: 'vsPost' },
    fragment: { module: pm, entryPoint: 'fsPost', targets: colorT(false, format) },
  });
}

// ------------------------------------------------------------------ buffers + bind groups
const frameUBO = buf(512, U.UNIFORM), shadowUBO = buf(512, U.UNIFORM);
const shadowTex = device.createTexture({ size: [CFG.shadowSize, CFG.shadowSize], format: DEPTH, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING });
const dummyShadow = device.createTexture({ size: [1, 1], format: DEPTH, usage: T.TEXTURE_BINDING | T.RENDER_ATTACHMENT });
const cmpSamp = device.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });
const g0 = (ubo, sh) => device.createBindGroup({
  layout: g0Layout,
  entries: [
    { binding: 0, resource: { buffer: ubo } }, { binding: 1, resource: heightTex.createView() },
    { binding: 2, resource: sh.createView() }, { binding: 3, resource: cmpSamp },
    { binding: 4, resource: linSamp }, { binding: 5, resource: repSamp },
    { binding: 6, resource: cloudTex.createView() },
    { binding: 7, resource: billowTex.createView({ dimension: '3d' }) },
    { binding: 8, resource: coverTex.createView() },
  ],
});
const g0Main = g0(frameUBO, shadowTex), g0Shadow = g0(shadowUBO, dummyShadow);
const cloudBG = device.createBindGroup({
  layout: cloudLayout,
  entries: [{ binding: 0, resource: { buffer: frameUBO } }, { binding: 5, resource: repSamp }, { binding: 8, resource: coverTex.createView() }],
});
{
  const cm2 = shader(W.cloudBakeModule(CFG), 'cloudBake');
  pipes.cloudBake = device.createRenderPipeline({
    layout: PL(cloudLayout),
    vertex: { module: cm2, entryPoint: 'vsCloud' },
    fragment: { module: cm2, entryPoint: 'fsCloud', targets: [{ format: 'r16float' }] },
  });
}

const impCap = Math.ceil(treeCount / 64) * 64 || 64;
// Impostors are culled into distance bands and drawn nearest band first. Their pixels are alpha tested, so the GPU can
// only skip a hidden one if whatever hides it was drawn earlier; in arbitrary order a forest shades every layer.
// Band 0 is everything inside B_R1; each band after it reaches B_Q times further than the one before.
const NB = 16, B_R1 = 60, B_Q = Math.pow(CFG.maxDist / B_R1, 1 / (NB - 1)), B_TERRAIN = 9;
const bandEdge = (b) => (b === 0 ? 0 : b >= NB ? CFG.maxDist * 1.05 : B_R1 * B_Q ** (b - 1));
// A band can hold no more trees than fit on its ring of ground (one per grid cell, with room for slopes).
const bandStarts = (cap) => {
  const st = [0];
  for (let b = 0; b < NB; b++) {
    const ring = Math.PI * (bandEdge(b + 1) ** 2 - bandEdge(b) ** 2) / (CFG.spacing * CFG.spacing);
    st.push(st[b] + Math.min(cap, Math.ceil((ring * 1.6 + 256) / 64) * 64));
  }
  return st;
};
const SETS = [{ meshCap: CFG.meshCap, bs: bandStarts(impCap), rec: 0 }, { meshCap: CFG.shadowCap, bs: bandStarts(CFG.shadowCap), rec: 0 }];
const REC = NS + NS * NB;                                            // records per set: a mesh draw per species, then an impostor draw per species and band
const recImp = (s, b) => NS + s * NB + b;
SETS.forEach((set, i) => { set.impCap = set.bs[NB]; set.base = i ? SETS[i - 1].base + NS * (SETS[i - 1].meshCap + SETS[i - 1].impCap) : 0; set.rec = i * REC; });
const visibleBuf = buf((SETS[1].base + NS * (SETS[1].meshCap + SETS[1].impCap)) * 4, U.STORAGE);
const argsBuf = buf(REC * 2 * 20, U.STORAGE | U.INDIRECT | U.COPY_SRC);
const argsTemplate = new Uint32Array(REC * 2 * 5);
for (let set = 0; set < 2; set++)
  species.forEach((sp, s) => {
    argsTemplate.set([sp.indices.length, 0, sp.firstIndex, sp.baseVertex, 0], (set * REC + s) * 5);
    for (let b = 0; b < NB; b++) argsTemplate.set([6, 0, 0, 0, 0], (set * REC + recImp(s, b)) * 5);
  });
const argsTemplateBuf = buf(argsTemplate.byteLength, U.COPY_SRC, argsTemplate);
const cullUBOs = SETS.map(() => buf(336, U.UNIFORM));
const cullBGs = SETS.map((_, i) => device.createBindGroup({
  layout: cullLayout,
  entries: [
    { binding: 0, resource: { buffer: cullUBOs[i] } }, { binding: 1, resource: { buffer: instanceBuf } },
    { binding: 2, resource: { buffer: counterBuf } }, { binding: 3, resource: { buffer: argsBuf } },
    { binding: 4, resource: { buffer: visibleBuf } },
  ],
}));
const speciesUBOs = species.map((sp, s) => buf(48, U.UNIFORM, new Float32Array([...sp.center, sp.radius, s, N, sp.height, 0, sp.across / sp.radius, sp.half / sp.radius, 0, 0.6])));
// Undergrowth impostors (fern, bush, rock): own atlas layers and their own mesh / band / far distances.
const coverSpeciesUBOs = coverMeshes.map((m, k) => buf(48, U.UNIFORM, new Float32Array([...m.center, m.radius, NS + k, N, m.height, 0,
  CFG.coverMeshR, CFG.coverBand, CFG.coverFar[k], [0.9, 0.9, 0.0][k]])));
// One bind group per (set, species) for the meshes and one per band for the impostors, each bound to its own slice of the visible list.
const treeBGs = SETS.map((set) => species.map((sp, s) => {
  const first = set.base + s * (set.meshCap + set.impCap);
  const group = (start, size) => device.createBindGroup({
    layout: treeLayout,
    entries: [
      { binding: 0, resource: { buffer: instanceBuf } },
      { binding: 1, resource: { buffer: visibleBuf, offset: start * 4, size: size * 4 } },
      { binding: 2, resource: { buffer: speciesUBOs[s] } },
      { binding: 3, resource: albedoAtlas.createView({ dimension: '2d-array' }) },
      { binding: 4, resource: normalAtlas.createView({ dimension: '2d-array' }) },
      { binding: 5, resource: treeTex.createView({ dimension: '2d-array' }) },
    ],
  });
  return { mesh: group(first, set.meshCap), imp: set.bs.slice(0, NB).map((st, b) => group(first + set.meshCap + st, set.bs[b + 1] - st)) };
}));
const MAX_NODES = 4096;
const nodeBuf = buf(MAX_NODES * 32, U.STORAGE);
const nodeBG = device.createBindGroup({ layout: terrainLayout, entries: [{ binding: 0, resource: { buffer: nodeBuf } }] });
const patchIdx = new Uint16Array(32 * 32 * 6);
for (let z = 0, k = 0; z < 32; z++)
  for (let x = 0; x < 32; x++) {
    const a = z * 33 + x, b = a + 1, c = a + 33, d = c + 1;
    patchIdx.set([a, c, b, b, c, d], k); k += 6;
  }
const patchIBO = buf(patchIdx.byteLength, U.INDEX, patchIdx);
const statsBuf = device.createBuffer({ size: REC * 2 * 20 + 144, usage: U.COPY_DST | U.MAP_READ });
let statsBusy = false;
const tsQuery = hasTS ? device.createQuerySet({ type: 'timestamp', count: 4 }) : null;
const tsResolve = hasTS ? device.createBuffer({ size: 32, usage: U.QUERY_RESOLVE | U.COPY_SRC }) : null;
const tsRead = hasTS ? device.createBuffer({ size: 32, usage: U.COPY_DST | U.MAP_READ }) : null;
let tsBusy = false, gpuMs = 0, cullMs = 0;
// Dynamic resolution: `dyn` scales the render size so the frame rate holds 60 fps. It steers on frame intervals, not on
// GPU timestamps: a GPU that clocks itself down under a light load reports much the same time per frame at any size.
const DYN = { on: qs.get('dyn') !== '0', min: 0.5, n: 0, long: 0, sum: 0, skip: 90, calm: 0, rough: 0, probe: 4, sinceUp: 99, before: 0, futile: 0 };
let dyn = 1;
function steer(ms) {
  if (!DYN.on || ms > 250) return;                                   // a pause that long is a hidden tab, not a slow frame
  if (DYN.skip > 0) { DYN.skip--; return; }                          // frames right after a resize rebuild the targets and run long anyway
  DYN.n++; DYN.sum += ms; if (ms > 20.8) DYN.long++;
  if (DYN.n < 30) return;                                            // judge half a second at a time
  const avg = DYN.sum / DYN.n, clean = DYN.long === 0;
  DYN.rough = clean ? 0 : DYN.rough + 1;
  const hard = DYN.long >= 3 || avg > 18.3, slow = hard || DYN.rough >= 3;   // plainly slow, or a dropped frame in each of three windows running
  DYN.n = DYN.long = DYN.sum = 0; DYN.sinceUp++;
  if (DYN.before) { DYN.futile = avg > DYN.before * 0.97 ? DYN.futile + 1 : 0; DYN.before = 0; }   // did the last step down buy anything?
  if (clean) DYN.futile = 0;
  if (slow && dyn > DYN.min && DYN.futile < 2) {                     // two steps that changed nothing: the GPU is not what is holding the frame rate
    if (DYN.sinceUp < 5) DYN.probe = Math.min(120, DYN.probe * 2);    // the last step up was too much: wait longer before trying again
    dyn = Math.max(DYN.min, dyn * (hard ? 0.9 : 0.95)); DYN.before = hard ? avg : 0; DYN.calm = DYN.rough = 0; DYN.skip = 8;
  } else if (clean && dyn < 1) {
    if (++DYN.calm >= DYN.probe) { dyn = Math.min(1, dyn * 1.06); DYN.calm = 0; DYN.sinceUp = 0; DYN.skip = 8; }
  } else if (!clean) DYN.calm = 0;
}
const stats = { mesh: 0, imp: 0, shadow: 0, nodes: 0, grass: 0, cover: 0 };

// ------------------------------------------------------------------ grass + undergrowth
const coverArgs = buf(144, U.STORAGE | U.INDIRECT | U.COPY_SRC);
const coverTemplate = new Uint32Array(36);
coverTemplate.set([15 * 5, 0, 0, 0, 0], 0);
coverMeshes.forEach((m, k) => coverTemplate.set([m.indices.length, 0, m.firstIndex, m.baseVertex, 0], 5 + k * 5));
for (let k = 0; k < 3; k++) coverTemplate.set([6, 0, 0, 0, 0], 20 + k * 5);
const coverTemplateBuf = buf(144, U.COPY_SRC, coverTemplate);
const coverUBO = buf(176, U.UNIFORM);
const grassBuf = buf(CFG.grassCap * 16, U.STORAGE), coverBuf = buf((CFG.coverMeshCap + CFG.coverImpCap) * 3 * 16, U.STORAGE);
const identityBuf = buf(CFG.coverImpCap * 4, U.STORAGE, Uint32Array.from({ length: CFG.coverImpCap }, (_, i) => i));
const coverCLayout = device.createBindGroupLayout({
  entries: [
    { binding: 0, visibility: CS, buffer: { type: 'uniform' } },
    { binding: 1, visibility: CS, texture: { sampleType: 'unfilterable-float' } },
    { binding: 2, visibility: CS, buffer: { type: 'storage' } },
    { binding: 3, visibility: CS, buffer: { type: 'storage' } },
    { binding: 4, visibility: CS, buffer: { type: 'storage' } },
  ],
});
const coverCBG = device.createBindGroup({
  layout: coverCLayout,
  entries: [
    { binding: 0, resource: { buffer: coverUBO } }, { binding: 1, resource: heightTex.createView() },
    { binding: 2, resource: { buffer: coverArgs } }, { binding: 3, resource: { buffer: grassBuf } }, { binding: 4, resource: { buffer: coverBuf } },
  ],
});
const coverLayout = device.createBindGroupLayout({
  entries: [
    { binding: 0, visibility: VS, buffer: { type: 'read-only-storage' } },
    { binding: 1, visibility: FS, texture: { viewDimension: '2d-array' } },
  ],
});
const coverBG = (buffer, offset, size) => device.createBindGroup({
  layout: coverLayout,
  entries: [{ binding: 0, resource: { buffer, offset, size } }, { binding: 1, resource: treeTex.createView({ dimension: '2d-array' }) }],
});
const coverBGs = {
  grass: coverBG(grassBuf, 0, CFG.grassCap * 16),
  fern: coverBG(coverBuf, 0, CFG.coverMeshCap * 16),
  bush: coverBG(coverBuf, CFG.coverMeshCap * 16, CFG.coverMeshCap * 16),
  rock: coverBG(coverBuf, CFG.coverMeshCap * 32, CFG.coverMeshCap * 16),
};
const coverImpBGs = coverMeshes.map((m, k) => device.createBindGroup({
  layout: treeLayout,
  entries: [
    { binding: 0, resource: { buffer: coverBuf, offset: (3 * CFG.coverMeshCap + k * CFG.coverImpCap) * 16, size: CFG.coverImpCap * 16 } },
    { binding: 1, resource: { buffer: identityBuf } },
    { binding: 2, resource: { buffer: coverSpeciesUBOs[k] } },
    { binding: 3, resource: albedoAtlas.createView({ dimension: '2d-array' }) },
    { binding: 4, resource: normalAtlas.createView({ dimension: '2d-array' }) },
    { binding: 5, resource: treeTex.createView({ dimension: '2d-array' }) },
  ],
}));
{
  const cc = shader(W.coverCompute(CFG), 'coverCompute'), cm = shader(W.coverModule(CFG), 'cover');
  pipes.grassC = device.createComputePipeline({ layout: PL(coverCLayout), compute: { module: cc, entryPoint: 'grassMain' } });
  pipes.coverC = device.createComputePipeline({ layout: PL(coverCLayout), compute: { module: cc, entryPoint: 'coverMain' } });
  pipes.coverFin = device.createComputePipeline({ layout: PL(coverCLayout), compute: { module: cc, entryPoint: 'finalize' } });
  pipes.grass = device.createRenderPipeline({
    layout: PL(g0Layout, coverLayout),
    vertex: { module: cm, entryPoint: 'vsGrass' },
    fragment: { module: cm, entryPoint: 'fsGrass', targets: colorT() },
    primitive: { cullMode: 'none' }, depthStencil: depthMain(), multisample: mainMS,
  });
  const shadowDepth = { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 2.5 };
  pipes.grassShadow = device.createRenderPipeline({
    layout: PL(g0Layout, coverLayout),
    vertex: { module: cm, entryPoint: 'vsGrass' },
    primitive: { cullMode: 'none' }, depthStencil: shadowDepth,
  });
  pipes.coverShadow = device.createRenderPipeline({
    layout: PL(g0Layout, coverLayout),
    vertex: { module: cm, entryPoint: 'vsCover', buffers: meshLayout },
    fragment: { module: cm, entryPoint: 'fsCoverShadow', targets: [] },
    primitive: { cullMode: 'none' }, depthStencil: shadowDepth,
  });
  pipes.fluff = device.createRenderPipeline({
    layout: PL(g0Layout, coverLayout),
    vertex: { module: cm, entryPoint: 'vsFluff' },
    fragment: {
      module: cm, entryPoint: 'fsFluff',
      targets: [{ format: HDR, blend: { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } }],
    },
    primitive: { cullMode: 'none' }, depthStencil: depthMain(false), multisample: mainMS,
  });
  pipes.cover = device.createRenderPipeline({
    layout: PL(g0Layout, coverLayout),
    vertex: { module: cm, entryPoint: 'vsCover', buffers: meshLayout },
    fragment: { module: cm, entryPoint: 'fsCover', targets: colorT() },
    primitive: { cullMode: 'none' }, depthStencil: depthMain(), multisample: a2c,
  });
}
const covData = new Float32Array(44);
function writeCover(planes) {
  planes.forEach((p, k) => covData.set(p, k * 4));
  covData.set([...cam.pos, 0], 24);
  covData.set([CFG.grassSpacing, CFG.grassN, CFG.coverSpacing, CFG.coverN], 28);
  covData.set([CFG.grassRadius, CFG.coverRadius, CFG.grassCap, 0], 32);
  covData.set([CFG.coverMeshR, CFG.coverBand, CFG.coverMeshCap, CFG.coverImpCap], 36);
  covData.set([...CFG.coverFar, 0], 40);
  device.queue.writeBuffer(coverUBO, 0, covData);
}

// ------------------------------------------------------------------ CDLOD terrain selection
const LEAF = CFG.world / 128, K = 3;
function selectNodes(cam, planes) {
  const out = [];
  const visible = (x, z, s) => {
    for (const p of planes) {
      const px = p[0] > 0 ? x + s : x, py = p[1] > 0 ? hMax : hMin, pz = p[2] > 0 ? z + s : z;
      if (p[0] * px + p[1] * py + p[2] * pz + p[3] < 0) return false;
    }
    return true;
  };
  const rec = (x, z, s) => {
    if (!visible(x, z, s) || out.length >= MAX_NODES * 8) return;
    const dx = Math.max(x - cam[0], 0, cam[0] - (x + s)), dz = Math.max(z - cam[2], 0, cam[2] - (z + s));
    const d = Math.hypot(dx, dz);
    if (s > LEAF + 1e-3 && d < K * s) {
      const h = s / 2;
      rec(x, z, h); rec(x + h, z, h); rec(x, z + h, h); rec(x + h, z + h, h);
    } else out.push(x, z, s, 1.6 * K * s, 2 * K * s, 0, 0, 0);
  };
  const W0 = -CFG.world / 2;
  rec(W0, W0, CFG.world);
  return new Float32Array(out.slice(0, MAX_NODES * 8));
}

// ------------------------------------------------------------------ render targets
let msColor, msDepth, hdrTex, shaftTex, shaftBG, postBG, bloomTex, bloomPasses = [], width = 0, height = 0;
const opts = {
  scale: clamp(+qs.get('scale') || Math.min(devicePixelRatio, 1.5), 0.5, 2),
  debugLod: false, blend: true, parallax: true, shadows: true, atlas: false, wind: true, freeze: false,
  meshDist: 70, band: 24, time: 0.36, atlasSpecies: 0, cover: true, style: qs.get('style') === '1', shafts: true, shaftGain: 1, rain: qs.get('rain') === '1', rainAmt: 0,
};
function resize() {
  const k = opts.scale * dyn, w = Math.max(1, Math.floor(canvas.clientWidth * k)), h = Math.max(1, Math.floor(canvas.clientHeight * k));
  if (w === width && h === height) return;
  width = w; height = h;
  canvas.width = w; canvas.height = h;
  msColor?.destroy(); msDepth?.destroy(); hdrTex?.destroy(); bloomTex?.destroy(); shaftTex?.destroy();
  msColor = device.createTexture({ size: [w, h], format: HDR, sampleCount: SAMPLES, usage: T.RENDER_ATTACHMENT });
  msDepth = device.createTexture({ size: [w, h], format: DEPTH, sampleCount: SAMPLES, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING });
  hdrTex = device.createTexture({ size: [w, h], format: HDR, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING });
  shaftTex = device.createTexture({ size: [Math.max(1, w >> 1), Math.max(1, h >> 1)], format: HDR, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING });
  shaftBG = device.createBindGroup({ layout: shaftLayout, entries: [{ binding: 1, resource: msDepth.createView() }] });
  // Bloom chain: progressively halved mips, downsampled with a threshold, then summed back up.
  const bw = Math.max(1, w >> 1), bh = Math.max(1, h >> 1);
  const levels = Math.max(1, Math.min(6, Math.floor(Math.log2(Math.min(bw, bh))) - 2));
  bloomTex = device.createTexture({ size: [bw, bh], format: HDR, mipLevelCount: levels, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING });
  const mip = (m) => bloomTex.createView({ baseMipLevel: m, mipLevelCount: 1 });
  const pass = (srcView, sw, sh, dst, flag, weight, pipe, load) => ({
    pipe, dst, load,
    bg: device.createBindGroup({
      layout: bloomLayout,
      entries: [
        { binding: 0, resource: srcView }, { binding: 1, resource: linSamp },
        { binding: 2, resource: { buffer: buf(16, U.UNIFORM, new Float32Array([1 / sw, 1 / sh, flag, weight])) } },
      ],
    }),
  });
  bloomPasses = [];
  for (let m = 0; m < levels; m++) {
    const sw = m === 0 ? w : Math.max(1, bw >> (m - 1)), sh = m === 0 ? h : Math.max(1, bh >> (m - 1));
    bloomPasses.push(pass(m === 0 ? hdrTex.createView() : mip(m - 1), sw, sh, mip(m), m === 0 ? 1 : 0, 1, pipes.bloomDown, false));
  }
  for (let m = levels - 2; m >= 0; m--) {
    bloomPasses.push(pass(mip(m + 1), Math.max(1, bw >> (m + 1)), Math.max(1, bh >> (m + 1)), mip(m), 0, 1, pipes.bloomUp, true));
  }
  postBG = device.createBindGroup({
    layout: postLayout,
    entries: [
      { binding: 0, resource: hdrTex.createView() }, { binding: 1, resource: msDepth.createView() },
      { binding: 2, resource: mip(0) }, { binding: 3, resource: shaftTex.createView() },
      { binding: 4, resource: expoTex.createView() },
    ],
  });
  expoBG = device.createBindGroup({ layout: expoLayout, entries: [{ binding: 0, resource: hdrTex.createView() }] });
}

// ------------------------------------------------------------------ camera
const cam = { pos: [0, 0, 0], yaw: 0, pitch: -0.12, mode: 'tour', speed: 40, s: 0.4 };
const keys = new Set();
const tourPoint = (s) => [2300 * Math.sin(s * 0.9) * Math.cos(s * 0.31), 2200 * Math.sin(s * 0.53 + 0.7)];
{
  const [x, z] = tourPoint(cam.s);
  cam.pos = [x, groundAt(x, z) + 45, z];
}
function setMode(m) {
  cam.mode = m;
  for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === m));
  if (m === 'walk') cam.pitch = Math.max(cam.pitch, -0.3);
}
function updateCamera(dt) {
  const fwd = [Math.cos(cam.pitch) * Math.sin(cam.yaw), Math.sin(cam.pitch), -Math.cos(cam.pitch) * Math.cos(cam.yaw)];
  if (cam.mode === 'tour') {
    const step = 0.0004;
    const [ax, az] = tourPoint(cam.s), [bx, bz] = tourPoint(cam.s + step);
    const speed = 38;
    cam.s += (speed * dt) / (Math.hypot(bx - ax, bz - az) / step);
    const [x, z] = tourPoint(cam.s);
    let ground = 0;
    for (let k = 0; k < 6; k++) {
      const [lx, lz] = tourPoint(cam.s + k * 0.006);
      ground = Math.max(ground, groundAt(lx, lz), CFG.water);
    }
    const y = lerp(cam.pos[1], ground + 38, Math.min(1, dt * 0.7));
    cam.pos = [x, Math.max(y, groundAt(x, z) + 12), z];
    const [tx, tz] = tourPoint(cam.s + 0.03);
    const ty = Math.max(groundAt(tx, tz), CFG.water) + 10;
    const d = sub([tx, ty, tz], cam.pos);
    const yaw = Math.atan2(d[0], -d[2]), pitch = Math.atan2(d[1], Math.hypot(d[0], d[2]));
    let dy = yaw - cam.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    cam.yaw += dy * Math.min(1, dt * 0.9);
    cam.pitch = lerp(cam.pitch, clamp(pitch, -0.5, 0.1), Math.min(1, dt * 0.9));
    return;
  }
  const walk = cam.mode === 'walk';
  const fast = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const sp = (walk ? 6 : cam.speed) * (fast ? 5 : 1) * dt;
  const flat = [Math.sin(cam.yaw), 0, -Math.cos(cam.yaw)];
  const right = [Math.cos(cam.yaw), 0, Math.sin(cam.yaw)];
  const dir = walk ? flat : fwd;
  let mv = [0, 0, 0];
  if (keys.has('KeyW') || keys.has('ArrowUp')) mv = add(mv, dir);
  if (keys.has('KeyS') || keys.has('ArrowDown')) mv = sub(mv, dir);
  if (keys.has('KeyD') || keys.has('ArrowRight')) mv = add(mv, right);
  if (keys.has('KeyA') || keys.has('ArrowLeft')) mv = sub(mv, right);
  if (!walk && keys.has('KeyE')) mv = add(mv, [0, 1, 0]);
  if (!walk && keys.has('KeyQ')) mv = sub(mv, [0, 1, 0]);
  cam.pos = add(cam.pos, mul(mv, sp));
  const lim = CFG.world * 0.48;
  cam.pos[0] = clamp(cam.pos[0], -lim, lim); cam.pos[2] = clamp(cam.pos[2], -lim, lim);
  const g = Math.max(groundAt(cam.pos[0], cam.pos[2]), walk ? -1e9 : CFG.water);
  cam.pos[1] = walk ? g + 1.75 : Math.max(cam.pos[1], g + 2);
}

// ------------------------------------------------------------------ sky / sun
function skyState(t, style) {
  const el = -0.05 + Math.sin(t * Math.PI) * 1.05;
  const az = lerp(1.9, 4.4, t);
  const sunDir = norm([Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)]);
  const k = smoothstep(-0.02, 0.4, Math.sin(el));
  const night = smoothstep(0.05, -0.08, Math.sin(el));
  const sunColor = mul(lerp3([1.0, 0.42, 0.16], [1.0, 0.93, 0.84], k), lerp(1.3, 2.5, k) * (1 - night * 0.9));
  const zenith = mul(lerp3([0.16, 0.2, 0.36], [0.16, 0.34, 0.72], k), 1 - night * 0.8);
  const horizon = mul(lerp3([0.9, 0.55, 0.38], [0.62, 0.72, 0.86], k), 1 - night * 0.8);
  let ground = mul(lerp3([0.1, 0.08, 0.06], [0.14, 0.15, 0.09], k), 1 - night * 0.8);
  {
    // Deep, clean blue overhead, bright haze at the horizon, a greener bounce.
    const z2 = mul(lerp3([0.2, 0.2, 0.42], [0.08, 0.3, 0.9], k), 1 - night * 0.8);
    const h2 = mul(lerp3([1.0, 0.6, 0.4], [0.58, 0.8, 0.98], k), 1 - night * 0.8);
    zenith.splice(0, 3, ...z2); horizon.splice(0, 3, ...h2);
    ground = mul(lerp3([0.12, 0.09, 0.07], [0.13, 0.17, 0.08], k), 1 - night * 0.8);
  }
  return { sunDir: [sunDir[0], Math.max(sunDir[1], 0.03), sunDir[2]], sunColor, zenith, horizon, ground };
}

// ------------------------------------------------------------------ frame
const fdata = new Float32Array(128);
function writeFrame(ubo, { viewProj, invVP, shadowMat, fwd, sky, time, shadowPass }) {
  fdata.fill(0);
  fdata.set(viewProj, 0);
  fdata.set(invVP, 16);
  fdata.set(shadowMat, 32);
  fdata.set([...cam.pos, time], 48);
  fdata.set([...fwd, 0], 52);
  fdata.set([...norm(sky.sunDir), 0], 56);
  fdata.set([...sky.sunColor, 1], 60);
  fdata.set([...sky.zenith, 1], 64);
  fdata.set([...sky.horizon, 1], 68);
  fdata.set([...sky.ground, 1], 72);
  fdata.set([opts.style ? 0.00033 : 0.00026, 0.0032, CFG.maxDist, opts.shadows ? 1 : 0], 76);
  fdata.set([opts.meshDist, opts.band, CFG.maxDist, opts.style ? 1 : 0], 80);
  fdata.set([0.8, 0.6, 1.0, opts.wind ? 1 : 0], 84);
  fdata.set(shadowPass ? [1, ...norm(sky.sunDir)] : [0, opts.shafts ? opts.shaftGain : 0, opts.rainAmt, opts.coverDebug ? 1 : 0], 88);
  fdata.set([opts.debugLod ? 1 : 0, opts.blend ? 1 : 0, shadowPass ? 1 : 0, opts.atlasSpecies], 92);
  fdata.set([width, height, CFG.shadowExtent, opts.parallax ? 1 : 0], 96);
  device.queue.writeBuffer(ubo, 0, fdata);
}
const cdata = new ArrayBuffer(336);
function writeCull(i, planes, maxDist, band) {
  const f = new Float32Array(cdata), u = new Uint32Array(cdata);
  planes.forEach((p, k) => f.set(p, k * 4));
  f.set([...cam.pos, opts.meshDist], 24);
  f.set([band, maxDist, B_R1, Math.log(B_Q)], 28);
  u.set([SETS[i].meshCap, SETS[i].impCap, SETS[i].base, SETS[i].rec], 32);
  species.forEach((sp, s) => f.set([...sp.center, sp.radius], 36 + s * 4));
  u.set(SETS[i].bs, 60);
  device.queue.writeBuffer(cullUBOs[i], 0, cdata);
}

let last = performance.now(), fpsAcc = 0, fpsN = 0, fps = 0, elapsed = 0, frameNo = 0;
function render(now) {
  const dt = Math.min(0.1, (now - last) / 1000), last0 = last;
  last = now;
  if (!opts.pause) elapsed += dt;
  opts.rainAmt = lerp(opts.rainAmt, opts.rain ? 1 : 0, Math.min(1, dt * 0.6));
  fpsAcc += dt; fpsN++;
  steer(now - last0);
  if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  resize();
  updateCamera(dt);

  const fwd = [Math.cos(cam.pitch) * Math.sin(cam.yaw), Math.sin(cam.pitch), -Math.cos(cam.pitch) * Math.cos(cam.yaw)];
  const view = lookAt(cam.pos, add(cam.pos, fwd), [0, 1, 0]);
  const proj = perspectiveReversed((58 * Math.PI) / 180, width / height, 0.3);
  const viewProj = mat4Mul(proj, view);
  const invVP = invert(viewProj);
  const sky = skyState(opts.time, opts.style);

  // Directional shadow map around the camera, snapped to texels to avoid shimmering.
  const L = norm(sky.sunDir);
  const up = Math.abs(L[1]) > 0.98 ? [0, 0, 1] : [0, 1, 0];
  const lrot = lookAt([0, 0, 0], mul(L, -1), up);
  const centre = add(cam.pos, mul([fwd[0], 0, fwd[2]], CFG.shadowExtent * 0.45));
  const c = transformPoint(lrot, centre);
  const E = CFG.shadowExtent, texel = (2 * E) / CFG.shadowSize;
  c[0] = Math.round(c[0] / texel) * texel; c[1] = Math.round(c[1] / texel) * texel;
  const shadowMat = mat4Mul(ortho(c[0] - E, c[0] + E, c[1] - E, c[1] + E, -c[2] - 1200, -c[2] + 1200), lrot);

  writeFrame(frameUBO, { viewProj, invVP, shadowMat, fwd, sky, time: elapsed, shadowPass: false });
  writeFrame(shadowUBO, { viewProj: shadowMat, invVP, shadowMat, fwd, sky, time: elapsed, shadowPass: true });

  const planes = frustumPlanes(viewProj, true);
  const enc = device.createCommandEncoder();
  if (!opts.freeze) {
    writeCull(0, planes, CFG.maxDist, opts.band);
    writeCull(1, frustumPlanes(shadowMat, false), E * 2.2, opts.band);
    enc.copyBufferToBuffer(argsTemplateBuf, 0, argsBuf, 0, argsTemplate.byteLength);
    enc.copyBufferToBuffer(coverTemplateBuf, 0, coverArgs, 0, 144);
    const cp = enc.beginComputePass(hasTS ? { timestampWrites: { querySet: tsQuery, beginningOfPassWriteIndex: 2, endOfPassWriteIndex: 3 } } : {});
    cp.setPipeline(pipes.cull);
    const groups = Math.ceil(treeCount / 256);
    for (let i = 0; i < 2; i++) { cp.setBindGroup(0, cullBGs[i]); cp.dispatchWorkgroups(groups); }
    cp.setPipeline(pipes.finalize);
    for (let i = 0; i < 2; i++) { cp.setBindGroup(0, cullBGs[i]); cp.dispatchWorkgroups(1); }
    if (opts.cover) {
      writeCover(planes);
      cp.setBindGroup(0, coverCBG);
      cp.setPipeline(pipes.grassC); cp.dispatchWorkgroups(Math.ceil(CFG.grassN / 8), Math.ceil(CFG.grassN / 8));
      cp.setPipeline(pipes.coverC); cp.dispatchWorkgroups(Math.ceil(CFG.coverN / 8), Math.ceil(CFG.coverN / 8));
      cp.setPipeline(pipes.coverFin); cp.dispatchWorkgroups(1);
    }
    cp.end();
    const nodes = selectNodes(cam.pos, planes.slice(0, 5));
    device.queue.writeBuffer(nodeBuf, 0, nodes);
    stats.nodes = nodes.length / 8;
  }

  const drawMeshes = (pass, set, pipe) => {
    pass.setPipeline(pipe);
    pass.setVertexBuffer(0, vbo);
    pass.setIndexBuffer(ibo, 'uint32');
    for (let s = 0; s < NS; s++) {
      pass.setBindGroup(1, treeBGs[set][s].mesh);
      pass.drawIndexedIndirect(argsBuf, (set * REC + s) * 20);
    }
  };
  const drawImpostors = (pass, set, pipe, from, to) => {             // bands from..to-1, nearest first
    pass.setPipeline(pipe);
    for (let b = from; b < to; b++)
      for (let s = 0; s < NS; s++) {
        pass.setBindGroup(1, treeBGs[set][s].imp[b]);
        pass.drawIndirect(argsBuf, (set * REC + recImp(s, b)) * 20);
      }
  };

  {
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: cloudTex.createView(), loadOp: 'clear', clearValue: [1, 0, 0, 1], storeOp: 'store' }] });
    pass.setPipeline(pipes.cloudBake);
    pass.setBindGroup(0, cloudBG);
    pass.draw(3);
    pass.end();
  }
  {
    const pass = enc.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: { view: shadowTex.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
      ...(hasTS ? { timestampWrites: { querySet: tsQuery, beginningOfPassWriteIndex: 0 } } : {}),
    });
    if (opts.shadows) {
      pass.setBindGroup(0, g0Shadow);
      drawMeshes(pass, 1, pipes.meshShadow);
      drawImpostors(pass, 1, pipes.impShadow, 0, NB);
      if (opts.cover) {
        // Grass, ferns, bushes and rocks cast shadows too (blades are widened in this pass so the map catches them).
        pass.setPipeline(pipes.coverShadow);
        pass.setVertexBuffer(0, vbo);
        pass.setIndexBuffer(ibo, 'uint32');
        pass.setBindGroup(1, coverBGs.fern); pass.drawIndexedIndirect(coverArgs, 20);
        pass.setBindGroup(1, coverBGs.bush); pass.drawIndexedIndirect(coverArgs, 40);
        pass.setBindGroup(1, coverBGs.rock); pass.drawIndexedIndirect(coverArgs, 60);
        pass.setPipeline(pipes.impShadow);
        for (let k = 0; k < 3; k++) { pass.setBindGroup(1, coverImpBGs[k]); pass.drawIndirect(coverArgs, (4 + k) * 20); }
        pass.setPipeline(pipes.grassShadow);
        pass.setBindGroup(1, coverBGs.grass); pass.drawIndirect(coverArgs, 0);
      }
    }
    pass.end();
  }
  {
    const pass = enc.beginRenderPass({
      colorAttachments: [{ view: msColor.createView(), resolveTarget: hdrTex.createView(), clearValue: [0, 0, 0, 1], loadOp: 'clear', storeOp: 'discard' }],
      depthStencilAttachment: { view: msDepth.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
    });
    pass.setBindGroup(0, g0Main);
    drawMeshes(pass, 0, pipes.mesh);
    if (opts.cover) {
      pass.setPipeline(pipes.cover);
      pass.setVertexBuffer(0, vbo);
      pass.setIndexBuffer(ibo, 'uint32');
      pass.setBindGroup(1, coverBGs.fern); pass.drawIndexedIndirect(coverArgs, 20);
      pass.setBindGroup(1, coverBGs.bush); pass.drawIndexedIndirect(coverArgs, 40);
      pass.setBindGroup(1, coverBGs.rock); pass.drawIndexedIndirect(coverArgs, 60);
      pass.setPipeline(pipes.imp);
      for (let k = 0; k < 3; k++) { pass.setBindGroup(1, coverImpBGs[k]); pass.drawIndirect(coverArgs, (4 + k) * 20); }
      pass.setPipeline(pipes.grass);
      pass.setBindGroup(1, coverBGs.grass); pass.drawIndirect(coverArgs, 0);
    }
    // Near bands, then the ground, then the far bands: nearby crowns hide the ground and the ground hides the forest behind the hills.
    drawImpostors(pass, 0, pipes.imp, 0, B_TERRAIN);
    pass.setPipeline(pipes.terrain);
    pass.setBindGroup(1, nodeBG);
    pass.setIndexBuffer(patchIBO, 'uint16');
    pass.drawIndexed(patchIdx.length, stats.nodes);
    drawImpostors(pass, 0, pipes.imp, B_TERRAIN, NB);
    pass.setPipeline(pipes.sky);
    pass.draw(3);
    pass.setPipeline(pipes.water);
    pass.draw(6);
    if (opts.cover) {
      pass.setPipeline(pipes.fluff);
      pass.setBindGroup(1, coverBGs.grass);
      pass.draw(6, 1800);
    }
    pass.end();
  }
  {
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: shaftTex.createView(), loadOp: 'clear', clearValue: [0, 0, 0, 1], storeOp: 'store' }] });
    pass.setPipeline(pipes.shafts);
    pass.setBindGroup(0, g0Main);
    pass.setBindGroup(1, shaftBG);
    pass.draw(3);
    pass.end();
  }
  {
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: expoTex.createView(), loadOp: 'load', storeOp: 'store' }] });
    pass.setPipeline(pipes.expo);
    pass.setBindGroup(0, g0Main);
    pass.setBindGroup(1, expoBG);
    pass.setBlendConstant([Math.min(1, dt * 2.5), 0, 0, 0].map((v, i) => (i === 0 ? v : Math.min(1, dt * 2.5))));
    pass.draw(3);
    pass.end();
  }
  for (const b of bloomPasses) {
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: b.dst, loadOp: b.load ? 'load' : 'clear', clearValue: [0, 0, 0, 1], storeOp: 'store' }] });
    pass.setPipeline(b.pipe);
    pass.setBindGroup(0, b.bg);
    pass.draw(3);
    pass.end();
  }
  {
    const pass = enc.beginRenderPass({
      colorAttachments: [{ view: ctx.getCurrentTexture().createView(), clearValue: [0, 0, 0, 1], loadOp: 'clear', storeOp: 'store' }],
      ...(hasTS ? { timestampWrites: { querySet: tsQuery, endOfPassWriteIndex: 1 } } : {}),   // the GPU timer runs from the shadow pass to the end of post
    });
    pass.setBindGroup(0, g0Main);
    pass.setPipeline(pipes.post);
    pass.setBindGroup(1, postBG);
    pass.draw(3);
    if (opts.atlas) {
      const size = Math.min(Math.floor(height * 0.42), Math.floor(width * 0.3));
      pass.setPipeline(pipes.overlay);
      pass.setBindGroup(1, treeBGs[0][opts.atlasSpecies].imp[0]);
      pass.setViewport(width - size * 2 - 16 * opts.scale * dyn, height - size - 16 * opts.scale * dyn, size * 2, size, 0, 1);
      pass.draw(3);
    }
    pass.end();
  }
  const readStats = !statsBusy && frameNo % 15 === 0;
  if (readStats) { enc.copyBufferToBuffer(argsBuf, 0, statsBuf, 0, REC * 2 * 20); enc.copyBufferToBuffer(coverArgs, 0, statsBuf, REC * 2 * 20, 144); }
  const readTS = hasTS && !tsBusy && !opts.freeze && frameNo % 10 === 0;
  if (readTS) { enc.resolveQuerySet(tsQuery, 0, 4, tsResolve, 0); enc.copyBufferToBuffer(tsResolve, 0, tsRead, 0, 32); }
  device.queue.submit([enc.finish()]);
  if (readTS) {
    tsBusy = true;
    tsRead.mapAsync(GPUMapMode.READ).then(() => {
      const t = new BigUint64Array(tsRead.getMappedRange());
      const g = Number(t[1] - t[0]) / 1e6, c = Number(t[3] - t[2]) / 1e6;
      if (g > 0 && g < 1000) gpuMs = lerp(gpuMs || g, g, 0.3);
      if (c > 0 && c < 1000) cullMs = lerp(cullMs || c, c, 0.3);
      tsRead.unmap();
      tsBusy = false;
    });
  }
  if (readStats) {
    statsBusy = true;
    statsBuf.mapAsync(GPUMapMode.READ).then(() => {
      const a = new Uint32Array(statsBuf.getMappedRange());
      stats.mesh = stats.imp = stats.shadow = 0;
      for (let s = 0; s < NS; s++) {
        stats.mesh += a[s * 5 + 1];
        stats.shadow += a[(REC + s) * 5 + 1];
        for (let b = 0; b < NB; b++) { stats.imp += a[recImp(s, b) * 5 + 1]; stats.shadow += a[(REC + recImp(s, b)) * 5 + 1]; }
      }
      const c = REC * 2 * 5;
      stats.grass = a[c + 1] * 5;
      stats.cover = a[c + 6] + a[c + 11] + a[c + 16] + a[c + 21] + a[c + 26] + a[c + 31];
      statsBuf.unmap();
      statsBusy = false;
    });
  }
  frameNo++;
  if (frameNo % 10 === 0) updateHud();
  requestAnimationFrame(render);
}

// ------------------------------------------------------------------ HUD + input
const fmt = (n) => n.toLocaleString('en-US');
function updateHud() {
  $('fps').textContent = fps.toFixed(0);
  $('ms').textContent = fps ? (1000 / fps).toFixed(1) : '–';
  if (hasTS) $('gpu').textContent = `${gpuMs.toFixed(2)} ms draw · ${cullMs.toFixed(2)} ms cull`;
  $('sMesh').textContent = fmt(stats.mesh);
  $('sImp').textContent = fmt(stats.imp);
  $('sShadow').textContent = fmt(stats.shadow);
  $('sNodes').textContent = fmt(stats.nodes);
  $('sGrass').textContent = fmt(stats.grass);
  $('sCover').textContent = fmt(stats.cover);
  $('sRes').textContent = `${width}×${height}` + (dyn < 0.995 ? ` · ${Math.round(dyn * 100)}%` : '');
  $('alt').textContent = Math.round(cam.pos[1] - groundAt(cam.pos[0], cam.pos[2])) + ' m';
}
$('sTrees').textContent = fmt(treeCount);
$('sAtlas').textContent = `${N}×${N} views · ${A}² ×${NS}`;
$('views').textContent = N * N;
if (!hasTS) $('gpuRow').hidden = $('gpu').hidden = true;

const toggles = { rain: 'tRain', shafts: 'tShafts', style: 'tStyle', cover: 'tCover', debugLod: 'tLod', blend: 'tBlend', parallax: 'tParallax', shadows: 'tShadows', atlas: 'tAtlas', wind: 'tWind', freeze: 'tFreeze' };
for (const [k, id] of Object.entries(toggles)) {
  const el = $(id);
  el.checked = opts[k];
  el.addEventListener('change', () => { opts[k] = el.checked; });
}
const keyToggles = { KeyR: 'rain', Digit8: 'shafts', KeyP: 'style', Digit7: 'cover', Digit1: 'debugLod', Digit2: 'blend', Digit3: 'parallax', Digit4: 'shadows', Digit5: 'atlas', Digit6: 'wind', KeyF: 'freeze' };
$('time').value = opts.time;
$('time').addEventListener('input', (e) => { opts.time = +e.target.value; });
$('meshDist').value = opts.meshDist;
$('meshDistOut').textContent = opts.meshDist + ' m';
$('meshDist').addEventListener('input', (e) => { opts.meshDist = +e.target.value; $('meshDistOut').textContent = opts.meshDist + ' m'; });
$('atlasSpecies').addEventListener('change', (e) => { opts.atlasSpecies = +e.target.value; });
SPECIES.forEach((n, i) => { const o = document.createElement('option'); o.value = i; o.textContent = n; $('atlasSpecies').append(o); });
for (const b of document.querySelectorAll('[data-mode]')) b.addEventListener('click', () => setMode(b.dataset.mode));
$('hideHud').addEventListener('click', () => document.body.classList.toggle('hud-hidden'));

addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' && e.target.type === 'range') return;
  keys.add(e.code);
  if (keyToggles[e.code]) { const k = keyToggles[e.code]; opts[k] = !opts[k]; $(toggles[k]).checked = opts[k]; }
  if (e.code === 'KeyT') setMode('tour');
  if (e.code === 'KeyG') setMode(cam.mode === 'walk' ? 'fly' : 'walk');
  if (e.code === 'KeyH') document.body.classList.toggle('hud-hidden');
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
    if (cam.mode === 'tour') setMode('fly');
    e.preventDefault();
  }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
let dragging = false;
canvas.addEventListener('pointerdown', (e) => { dragging = true; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointerup', (e) => { dragging = false; canvas.releasePointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  if (cam.mode === 'tour') setMode('fly');
  cam.yaw += e.movementX * 0.0035;
  cam.pitch = clamp(cam.pitch - e.movementY * 0.0035, -1.45, 1.45);
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  cam.speed = clamp(cam.speed * (e.deltaY > 0 ? 0.85 : 1.18), 4, 600);
  $('speed').textContent = Math.round(cam.speed) + ' m/s';
}, { passive: false });

setMode('tour');
window.__demo = { cam, opts, setMode, groundAt, gpu: () => [gpuMs, cullMs], res: () => [width, height, dyn], DYN };
$('loading').remove();
requestAnimationFrame(render);
