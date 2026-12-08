// Burrow: turning the volume into triangles, on the GPU.
//
// The world is 16 x 4 x 16 chunks of 32^3 cells. A chunk that needs meshing becomes a "job"; up to 64 jobs run in
// one compute dispatch (one invocation per cell). Each cell classifies its eight corners (marching cubes), and if
// the surface passes through it, reserves room for its vertices with one atomicAdd on the chunk's vertex counter
// and writes them straight into a shared vertex pool. That counter IS the chunk's indirect draw argument, so the
// new mesh is on screen in the same frame with nothing read back; neighbouring chunks interpolate the same
// samples along shared edges, so there are no cracks. Normals are not stored: the vertex shader takes the
// gradient of the density texture.
//
// The only thing the CPU decides is where in the pool a chunk lives. The emit pass also records how many
// vertices a chunk wanted; that is read back a few frames later, and a chunk that outgrew its slice is given
// a bigger one and meshed again (it loses a few triangles in the meantime, not the frame).
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, float, int, uint, vec3, vec4, ivec3, instanceIndex, instancedArray, uniformArray, storage, struct, texture3DLoad, select, clamp, max, min, atomicAdd, atomicStore, atomicLoad } from 'three/tsl';
import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js';
import { CELL, NX, NY, NZ, OX, OY, OZ, CH, CNX, CNY, CNZ, NCHUNK, WATER_Y } from './env.js';
import { volTex, cellPos } from './world.js';

const MAXJOBS = 64, CELLS = CH * CH * CH;
const CORNERS = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const EDGES = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];

class Alloc {                                     // first fit over a sorted free list
  constructor(size) { this.free = [[0, size]]; this.used = 0; this.size = size; }
  take(n) {
    for (let i = 0; i < this.free.length; i++) { const f = this.free[i]; if (f[1] >= n) { const s = f[0]; f[0] += n; f[1] -= n; if (f[1] === 0) this.free.splice(i, 1); this.used += n; return s; } }
    return -1;
  }
  give(s, n) {
    if (n <= 0) return; this.used -= n;
    let i = 0; while (i < this.free.length && this.free[i][0] < s) i++;
    this.free.splice(i, 0, [s, n]);
    if (i + 1 < this.free.length && this.free[i][0] + this.free[i][1] === this.free[i + 1][0]) { this.free[i][1] += this.free[i + 1][1]; this.free.splice(i + 1, 1); }
    if (i > 0 && this.free[i - 1][0] + this.free[i - 1][1] === this.free[i][0]) { this.free[i - 1][1] += this.free[i][1]; this.free.splice(i, 1); }
  }
}

export class Mesher {
  constructor(renderer, { poolT = 5200000, poolW = 600000 } = {}) {
    this.renderer = renderer;
    const tabA = new Int32Array(4096 + 256 + 12);
    tabA.set(triTable.subarray(0, 4096));
    for (let c = 0; c < 256; c++) { let n = 0; while (n < 16 && triTable[c * 16 + n] !== -1) n++; tabA[4096 + c] = n; }
    EDGES.forEach(([a, b], e) => { const A = CORNERS[a], B = CORNERS[b]; tabA[4352 + e] = A[0] | A[1] << 1 | A[2] << 2 | B[0] << 3 | B[1] << 4 | B[2] << 5; });
    const tab = instancedArray(tabA, 'int').setName('mcTables');

    const drawStruct = struct({ vertexCount: { type: 'uint', atomic: true }, instanceCount: 'uint', firstVertex: 'uint', firstInstance: 'uint' }, 'DrawArgs');
    const mk = (size, name, water) => {
      const L = { size, water, alloc: new Alloc(size), off: new Int32Array(NCHUNK), cap: new Int32Array(NCHUNK), want: new Int32Array(NCHUNK), meshes: new Array(NCHUNK).fill(null), starved: new Uint8Array(NCHUNK) };
      L.pool = instancedArray(size, 'vec4').setName(name + 'Pool');
      L.indirect = new THREE.IndirectStorageBufferAttribute(new Uint32Array(NCHUNK * 4), 4);
      L.ind = storage(L.indirect, drawStruct, NCHUNK);
      L.wantBuf = instancedArray(NCHUNK, 'uint').setName(name + 'Want');
      L.jobVals = []; for (let i = 0; i < MAXJOBS; i++) L.jobVals.push(new THREE.Vector4(-1, 0, 0, 0));
      L.jobs = uniformArray(L.jobVals);
      const { pool, ind, wantBuf, jobs } = L;
      L.kSetup = Fn(() => {
        const job = jobs.element(instanceIndex);
        If(job.x.greaterThanEqual(0), () => {
          const e = ind.element(int(job.x));
          atomicStore(e.get('vertexCount'), uint(0));
          e.get('instanceCount').assign(uint(1)); e.get('firstVertex').assign(uint(job.y)); e.get('firstInstance').assign(uint(0));
        });
      })().compute(MAXJOBS).setName(name + 'Setup');
      L.kEmit = Fn(() => {
        const gi = int(instanceIndex);
        const job = jobs.element(gi.shiftRight(int(15)));
        If(job.x.greaterThanEqual(0), () => {
          const chunk = int(job.x).toVar();
          const base = ivec3(chunk.mod(int(CNX)), chunk.div(int(CNX * CNZ)), chunk.div(int(CNX)).mod(int(CNZ))).mul(int(CH));
          const li = gi.bitAnd(int(CELLS - 1));
          const c = base.add(ivec3(li.bitAnd(int(31)), li.shiftRight(int(5)).bitAnd(int(31)), li.shiftRight(int(10)))).toVar();
          If(c.x.lessThan(int(NX - 1)).and(c.y.lessThan(int(NY - 1))).and(c.z.lessThan(int(NZ - 1))), () => {
            const f = (off) => { const v = texture3DLoad(volTex, c.add(off)); return water ? min(v.r.add(v.b), 1) : v.r; };
            const cube = int(0).toVar(), wet = float(0).toVar();
            CORNERS.forEach((o, k) => {
              const v = texture3DLoad(volTex, c.add(ivec3(o[0], o[1], o[2])));
              const fv = water ? min(v.r.add(v.b), 1) : v.r;
              cube.addAssign(select(fv.lessThan(0.5), int(1 << k), int(0)));
              if (water) wet.assign(max(wet, v.b));
            });
            const pass = cube.greaterThan(int(0)).and(cube.lessThan(int(255)));
            If(water ? pass.and(wet.greaterThan(0.03)) : pass, () => {
              const n = tab.element(cube.add(int(4096))).toVar();
              const b0 = int(atomicAdd(ind.element(chunk).get('vertexCount'), uint(n))).toVar();
              If(b0.add(n).lessThanEqual(int(job.z)), () => {
                const cp = cellPos(c).toVar();
                Loop({ start: int(0), end: n, type: 'int', condition: '<' }, ({ i }) => {
                  const pk = tab.element(tab.element(cube.mul(int(16)).add(i)).add(int(4352))).toVar();
                  const a = ivec3(pk.bitAnd(int(1)), pk.shiftRight(int(1)).bitAnd(int(1)), pk.shiftRight(int(2)).bitAnd(int(1))).toVar();
                  const b = ivec3(pk.shiftRight(int(3)).bitAnd(int(1)), pk.shiftRight(int(4)).bitAnd(int(1)), pk.shiftRight(int(5)).bitAnd(int(1))).toVar();
                  const da = f(a).toVar(), db = f(b).toVar();
                  const den = db.sub(da);
                  const t = clamp(float(0.5).sub(da).div(select(den.abs().lessThan(1e-5), float(1), den)), 0, 1);
                  const pos = cp.add(vec3(a).add(vec3(b.sub(a)).mul(t)).mul(CELL));
                  pool.element(int(job.y).add(b0).add(i)).assign(vec4(pos, 1));
                });
              });
            });
          });
        });
      })().compute(MAXJOBS * CELLS).setName(name + 'Emit');
      L.kFinish = Fn(() => {
        const job = jobs.element(instanceIndex);
        If(job.x.greaterThanEqual(0), () => {
          const e = ind.element(int(job.x));
          const n = atomicLoad(e.get('vertexCount')).toVar();
          wantBuf.element(int(job.x)).assign(n);
          atomicStore(e.get('vertexCount'), min(n, uint(job.z)));
        });
      })().compute(MAXJOBS).setName(name + 'Finish');
      return L;
    };
    this.T = mk(poolT, 'terrain', false);
    this.W = mk(poolW, 'water', true);
    this.dirty = new Uint8Array(NCHUNK);        // 1 terrain, 2 water
    this.nDirty = 0;
    this.needCheck = false; this.reading = false;
    this.group = new THREE.Group();
    this.jobsRun = 0; this.overflow = 0;
    this._list = [];
  }

  // meshes are made lazily, the first time a chunk has a slice of the pool
  setMaterials(matT, matW, layersFn) { this.matT = matT; this.matW = matW; this.layersFn = layersFn; }
  _mesh(L, i) {
    if (L.meshes[i]) return L.meshes[i];
    const g = new THREE.BufferGeometry();
    g.setIndirect(L.indirect, i * 16); g.setDrawRange(0, 3);
    const cx = i % CNX, cz = Math.floor(i / CNX) % CNZ, cy = Math.floor(i / (CNX * CNZ)), s = CH * CELL;
    const min = new THREE.Vector3(OX + cx * s, OY + cy * s, OZ + cz * s), maxv = min.clone().addScalar(s);
    g.boundingBox = new THREE.Box3(min, maxv); g.boundingSphere = new THREE.Sphere(min.clone().addScalar(s / 2), s * 0.87);
    const m = new THREE.Mesh(g, L.water ? this.matW : this.matT);
    m.matrixAutoUpdate = false; m.userData.chunk = i;
    if (L.water) m.renderOrder = 5;
    if (this.layersFn) this.layersFn(m, L.water);
    this.group.add(m); L.meshes[i] = m;
    return m;
  }

  // cells c0..c1 (inclusive, sample indices) changed. frozenRim: the outermost layer did not change (the sim block)
  markCells(c0, c1, frozenRim = false) {
    const k = frozenRim ? 1 : 0;
    const x0 = Math.max(0, Math.floor((c0[0] + k - 1) / CH)), x1 = Math.min(CNX - 1, Math.floor((c1[0] - k) / CH));
    const y0 = Math.max(0, Math.floor((c0[1] + k - 1) / CH)), y1 = Math.min(CNY - 1, Math.floor((c1[1] - k) / CH));
    const z0 = Math.max(0, Math.floor((c0[2] + k - 1) / CH)), z1 = Math.min(CNZ - 1, Math.floor((c1[2] - k) / CH));
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.mark(x + z * CNX + y * CNX * CNZ);
  }
  mark(i) { if (!this.dirty[i]) this.nDirty++; this.dirty[i] = 3; }
  markAll() { for (let i = 0; i < NCHUNK; i++) this.mark(i); }
  hasWater(i) { return OY + Math.floor(i / (CNX * CNZ)) * CH * CELL < WATER_Y + 1.5; }

  // give untouched solid chunks around the player a small slice, so the first bite into one shows at once
  prealloc(pos) {
    const cx = Math.floor((pos.x - OX) / CELL / CH), cy = Math.floor((pos.y - OY) / CELL / CH), cz = Math.floor((pos.z - OZ) / CELL / CH);
    for (let y = cy - 1; y <= cy + 1; y++) for (let z = cz - 1; z <= cz + 1; z++) for (let x = cx - 1; x <= cx + 1; x++) {
      if (x < 0 || y < 0 || z < 0 || x >= CNX || y >= CNY || z >= CNZ) continue;
      const i = x + z * CNX + y * CNX * CNZ;
      if (this.T.cap[i] === 0) this._resize(this.T, i, 2304);
    }
  }

  _resize(L, i, cap) {
    if (L.cap[i] > 0) L.alloc.give(L.off[i], L.cap[i]);
    let off = L.alloc.take(cap);
    if (off < 0) { cap = Math.floor(Math.min(cap, L.want[i]) / 3) * 3; off = cap > 0 ? L.alloc.take(cap) : -1; if (off < 0) { cap = 0; off = 0; this.overflow++; L.starved[i] = 1; } }
    L.off[i] = off; L.cap[i] = cap;
    if (cap > 0) this._mesh(L, i).visible = true; else if (L.meshes[i]) L.meshes[i].visible = false;
    if (cap > 0) this.mark(i);
  }

  // run up to maxJobs of the dirty chunks nearest to focus
  update(focus, maxJobs = 12) {
    if (this.nDirty > 0) {
      const fx = (focus.x - OX) / CELL / CH - 0.5, fy = (focus.y - OY) / CELL / CH - 0.5, fz = (focus.z - OZ) / CELL / CH - 0.5;
      const list = this._list; list.length = 0;
      for (let i = 0; i < NCHUNK; i++) if (this.dirty[i]) list.push(i);
      if (list.length > maxJobs) {
        const d = (i) => { const x = i % CNX - fx, z = Math.floor(i / CNX) % CNZ - fz, y = Math.floor(i / (CNX * CNZ)) - fy; return x * x + y * y * 4 + z * z; };
        list.sort((a, b) => d(a) - d(b)); list.length = maxJobs;
      }
      const r = this.renderer;
      for (const L of [this.T, this.W]) {
        let n = 0;
        for (const i of list) { if (L.water && !this.hasWater(i)) continue; L.jobVals[n++].set(i, L.off[i], L.cap[i], 0); }
        if (n === 0) continue;
        for (let k = n; k < MAXJOBS; k++) L.jobVals[k].x = -1;
        L.kEmit.count = n * CELLS;
        r.compute(L.kSetup); r.compute(L.kEmit); r.compute(L.kFinish);
        this.jobsRun += n;
      }
      for (const i of list) { this.dirty[i] = 0; this.nDirty--; }
      this.needCheck = true;
    }
    if (this.needCheck && !this.reading) this.check();
  }

  check() {
    this.reading = true; this.needCheck = false;
    const r = this.renderer;
    const p = Promise.all([r.getArrayBufferAsync(this.T.wantBuf.value), r.getArrayBufferAsync(this.W.wantBuf.value)]).then(([a, b]) => {
      this._apply(this.T, new Uint32Array(a)); this._apply(this.W, new Uint32Array(b));
      this.reading = false;
    }).catch((e) => { console.warn('mesher readback', e); this.reading = false; });
    return p;
  }
  _apply(L, want) {
    for (let i = 0; i < NCHUNK; i++) {
      const w = want[i]; L.want[i] = w;
      if (w > L.cap[i]) { if (!L.starved[i]) this._resize(L, i, Math.ceil((w * 1.22 + 480) / 3) * 3); }
      else if (L.cap[i] > 9000 && w * 4 < L.cap[i]) this._resize(L, i, Math.ceil((w * 1.22 + 480) / 3) * 3);
    }
  }

  // mesh everything; used once while the title is up
  async build(progress) {
    const dev = this.renderer.backend.device, focus = new THREE.Vector3();
    this.markAll();
    for (let round = 0; round < 6; round++) {
      const total = this.nDirty; if (total === 0) break;
      while (this.nDirty > 0) { this.update(focus, MAXJOBS); await dev.queue.onSubmittedWorkDone(); progress && progress(round, 1 - this.nDirty / total); }
      while (this.reading) await new Promise((r) => setTimeout(r, 1));
      if (this.needCheck) await this.check();
    }
  }
  get vertsUsed() { let n = 0; for (let i = 0; i < NCHUNK; i++) n += Math.min(this.T.want[i], this.T.cap[i]); return n; }
}
