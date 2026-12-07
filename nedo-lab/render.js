// Playground renderer: reads NeDO's GPU position buffer directly (no mesh readback).
export const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
};
function cameraMatrix(eye, target, aspect) {
  const z = norm(sub(eye, target)),
    x = norm(cross([0, 1, 0], z)),
    y = cross(z, x);
  const v = [
    x[0],
    y[0],
    z[0],
    0,
    x[1],
    y[1],
    z[1],
    0,
    x[2],
    y[2],
    z[2],
    0,
    -dot(x, eye),
    -dot(y, eye),
    -dot(z, eye),
    1,
  ];
  const f = 1 / Math.tan(0.65 / 2),
    near = 0.03,
    far = 30;
  const p = [
      f / aspect,
      0,
      0,
      0,
      0,
      f,
      0,
      0,
      0,
      0,
      far / (near - far),
      -1,
      0,
      0,
      (near * far) / (near - far),
      0,
    ],
    m = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      for (let k = 0; k < 4; k++) m[c * 4 + r] += p[k * 4 + r] * v[c * 4 + k];
  return m;
}
const shader = `
struct Camera { vp: mat4x4<f32>, eye: vec4<f32> }
@group(0) @binding(0) var<uniform> camera: Camera;
@group(1) @binding(0) var<storage,read> positions: array<f32>;
@group(1) @binding(1) var<storage,read> indices: array<u32>;
@group(1) @binding(2) var<storage,read> colors: array<vec4<f32>>;
struct Out { @builtin(position) clip: vec4<f32>, @location(0) world: vec3<f32>, @location(1) normal: vec3<f32>, @location(2) color: vec4<f32> }
fn point(i:u32)->vec3<f32>{let o=i*3u;return vec3(positions[o],positions[o+1u],positions[o+2u]);}
@vertex fn vs(@builtin(vertex_index) id:u32)->Out {
 let i=indices[id];let p=point(i);let base=id/3u*3u;
 let a=point(indices[base]);let b=point(indices[base+1u]);let c=point(indices[base+2u]);
 var o:Out;o.clip=camera.vp*vec4(p,1.0);o.world=p;o.normal=normalize(cross(b-a,c-a)+vec3(0.0000001));o.color=colors[i];return o;
}
@fragment fn fs(i:Out,@builtin(front_facing) front:bool)->@location(0) vec4<f32>{
 let n=select(-i.normal,i.normal,front);let light=normalize(vec3(-0.5,1.5,1.0));
 let diffuse=max(0.0,dot(n,light));let view=normalize(camera.eye.xyz-i.world);
 let spec=pow(max(0.0,dot(n,normalize(light+view))),38.0)*0.16;
 let rim=pow(1.0-max(0.0,dot(n,view)),3.0)*0.10;
 let lit=i.color.rgb*(0.60+0.40*diffuse)+vec3(spec+rim);
 return vec4(mix(lit,i.color.rgb,i.color.a),1.0);
}`;
export class Geometry {
  constructor() {
    this.p = [];
    this.c = [];
  }
  tri(a, b, c, color) {
    for (const p of [a, b, c]) {
      this.p.push(...p);
      this.c.push(color[0], color[1], color[2], color[3] ?? 0);
    }
  }
  box(p, s, color) {
    const v = [];
    for (let z of [-1, 1])
      for (let y of [-1, 1])
        for (let x of [-1, 1])
          v.push([
            p[0] + (x * s[0]) / 2,
            p[1] + (y * s[1]) / 2,
            p[2] + (z * s[2]) / 2,
          ]);
    for (const [a, b, c, d] of [
      [0, 2, 3, 1],
      [4, 5, 7, 6],
      [0, 1, 5, 4],
      [2, 6, 7, 3],
      [0, 4, 6, 2],
      [1, 3, 7, 5],
    ]) {
      this.tri(v[a], v[b], v[c], color);
      this.tri(v[a], v[c], v[d], color);
    }
  }
  sphere(p, s, color, segments = 12, rings = 8) {
    const at = (u, v) => [
      p[0] + s[0] * Math.sin(v) * Math.cos(u),
      p[1] + s[1] * Math.cos(v),
      p[2] + s[2] * Math.sin(v) * Math.sin(u),
    ];
    for (let j = 0; j < rings; j++)
      for (let k = 0; k < segments; k++) {
        const a = at((k / segments) * 2 * Math.PI, (j / rings) * Math.PI),
          b = at(((k + 1) / segments) * 2 * Math.PI, (j / rings) * Math.PI),
          c = at(
            ((k + 1) / segments) * 2 * Math.PI,
            ((j + 1) / rings) * Math.PI,
          ),
          d = at((k / segments) * 2 * Math.PI, ((j + 1) / rings) * Math.PI);
        this.tri(a, c, b, color);
        this.tri(a, d, c, color);
      }
  }
  rod(a, b, r, color) {
    const axis = norm(sub(b, a)),
      u = norm(cross(axis, Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])),
      v = cross(axis, u);
    const at = (p, t) =>
      p.map((x, i) => x + r * (u[i] * Math.cos(t) + v[i] * Math.sin(t)));
    for (let k = 0; k < 10; k++) {
      const t = (k / 10) * Math.PI * 2,
        n = ((k + 1) / 10) * Math.PI * 2;
      this.tri(at(a, t), at(b, n), at(b, t), color);
      this.tri(at(a, t), at(a, n), at(b, n), color);
    }
  }
  ring(x, z, r, color, width = 0.012, y = 0.006) {
    for (let k = 0; k < 64; k++) {
      const a = (k / 64) * Math.PI * 2,
        b = ((k + 1) / 64) * Math.PI * 2;
      const p = (t, s) => [x + Math.cos(t) * s, y, z + Math.sin(t) * s];
      this.tri(p(a, r), p(b, r), p(b, r - width), color);
      this.tri(p(a, r), p(b, r - width), p(a, r - width), color);
    }
  }
}
export class Renderer {
  static async create(canvas, device) {
    const self = new Renderer(canvas, device);
    await self.init();
    return self;
  }
  constructor(canvas, device) {
    this.canvas = canvas;
    this.device = device;
    this.yaw = 0.48;
    this.elevation = 0.42;
    this.distance = 3.45;
    this.target = [0, 0.42, 0];
  }
  buffer(data, usage) {
    const b = this.device.createBuffer({
      size: Math.max(16, data.byteLength),
      usage: usage | GPUBufferUsage.COPY_DST,
    });
    this.device.queue.writeBuffer(b, 0, data);
    return b;
  }
  async init() {
    const d = this.device;
    this.context = this.canvas.getContext("webgpu");
    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({
      device: d,
      format: this.format,
      alphaMode: "opaque",
    });
    const module = d.createShaderModule({ code: shader });
    this.pipeline = await d.createRenderPipelineAsync({
      layout: "auto",
      vertex: { module, entryPoint: "vs" },
      fragment: {
        module,
        entryPoint: "fs",
        targets: [{ format: this.format }],
      },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: {
        format: "depth24plus",
        depthWriteEnabled: true,
        depthCompare: "less",
      },
      multisample: { count: 4 },
    });
    this.cam = this.buffer(new Float32Array(20), GPUBufferUsage.UNIFORM);
    this.camBG = d.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.cam } }],
    });
    this.rigidPos = this.buffer(
      new Float32Array(180000),
      GPUBufferUsage.STORAGE,
    );
    this.rigidColors = this.buffer(
      new Float32Array(240000),
      GPUBufferUsage.STORAGE,
    );
    this.rigidIndices = this.buffer(
      Uint32Array.from({ length: 60000 }, (_, i) => i),
      GPUBufferUsage.STORAGE,
    );
    this.rigidBG = this.bind(
      this.rigidPos,
      this.rigidIndices,
      this.rigidColors,
    );
  }
  bind(p, i, c) {
    return this.device.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(1),
      entries: [
        { binding: 0, resource: { buffer: p } },
        { binding: 1, resource: { buffer: i } },
        { binding: 2, resource: { buffer: c } },
      ],
    });
  }
  setSolver(solver) {
    this.clothIndices?.destroy();
    this.clothColors?.destroy();
    this.solver = solver;
    const colors = new Float32Array(solver.mesh.vertexCount * 4),
      rest = solver.mesh.restPositions;
    for (let i = 0; i < solver.mesh.vertexCount; i++) {
      const stripe =
        solver.scene === "scarf" &&
        Math.floor((rest[i * 3 + 1] + 0.01) * 28) % 6 === 0;
      colors.set(
        solver.scene === "scarf"
          ? stripe
            ? [0.98, 0.76, 0.39, 0]
            : [0.92, 0.25, 0.1, 0]
          : [0.22, 0.65, 0.57, 0],
        i * 4,
      );
    }
    this.clothIndices = this.buffer(
      solver.mesh.surfaceFacesGlobal,
      GPUBufferUsage.STORAGE,
    );
    this.clothColors = this.buffer(colors, GPUBufferUsage.STORAGE);
    this.clothBG = this.bind(
      solver.posBuf,
      this.clothIndices,
      this.clothColors,
    );
  }
  render(geometry) {
    const d = this.device,
      c = this.canvas;
    const ratio = Math.min(devicePixelRatio, 1.75),
      w = Math.max(1, Math.round(c.clientWidth * ratio)),
      h = Math.max(1, Math.round(c.clientHeight * ratio));
    if (c.width !== w || c.height !== h || !this.depth) {
      c.width = w;
      c.height = h;
      this.depth?.destroy();
      this.color?.destroy();
      this.depth = d.createTexture({
        size: [w, h],
        sampleCount: 4,
        format: "depth24plus",
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
      });
      this.color = d.createTexture({
        size: [w, h],
        sampleCount: 4,
        format: this.format,
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
      });
    }
    const eye = [
      this.target[0] +
        this.distance * Math.sin(this.yaw) * Math.cos(this.elevation),
      this.target[1] + this.distance * Math.sin(this.elevation),
      this.target[2] +
        this.distance * Math.cos(this.yaw) * Math.cos(this.elevation),
    ];
    const uniform = new Float32Array(20);
    uniform.set(cameraMatrix(eye, this.target, w / h));
    uniform.set([...eye, 1], 16);
    d.queue.writeBuffer(this.cam, 0, uniform);
    d.queue.writeBuffer(this.rigidPos, 0, new Float32Array(geometry.p));
    d.queue.writeBuffer(this.rigidColors, 0, new Float32Array(geometry.c));
    const encoder = d.createCommandEncoder(),
      pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: this.color.createView(),
            resolveTarget: this.context.getCurrentTexture().createView(),
            clearValue: { r: 0.91, g: 0.91, b: 0.88, a: 1 },
            loadOp: "clear",
            storeOp: "store",
          },
        ],
        depthStencilAttachment: {
          view: this.depth.createView(),
          depthClearValue: 1,
          depthLoadOp: "clear",
          depthStoreOp: "store",
        },
      });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.camBG);
    pass.setBindGroup(1, this.rigidBG);
    pass.draw(geometry.p.length / 3);
    if (this.clothBG) {
      pass.setBindGroup(1, this.clothBG);
      pass.draw(this.solver.mesh.surfaceFacesGlobal.length);
    }
    pass.end();
    d.queue.submit([encoder.finish()]);
  }
}
