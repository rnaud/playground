// Undermine: the ground turned into triangles on the GPU (adapted from Burrow's mesher).
//
// The block is 10 x 3 x 5 chunks of 16^3 samples. A chunk that changed becomes a "job"; up to 32 jobs run in one
// compute dispatch, one invocation per sample. Each sample classifies its eight corners (marching cubes) and, if
// the surface passes through it, reserves room with one atomicAdd on the chunk's vertex counter, which IS the
// chunk's indirect draw count, and writes its vertices straight into a shared pool. Nothing is read back on
// the way to the screen; the counts are read back a few frames later only to grow a chunk that outgrew its slice.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, float, int, uint, vec3, vec4, ivec3, instanceIndex, instancedArray, uniformArray, storage, struct, texture3DLoad, select, clamp, min, atomicAdd, atomicStore, atomicLoad } from 'three/tsl';
import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js';
import { CELL, NX, NY, NZ, OX, OY, OZ, CH, CNX, CNY, CNZ, NCHUNK } from './env.js';
import { volTex, cellPos } from './world.js';

void edgeTable;
const MAXJOBS = 32, CELLS = CH * CH * CH;
const CORNERS = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const EDGES = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];

class Alloc {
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
  constructor(renderer, poolSize = 2400000) {
    this.renderer = renderer;
    const tabA = new Int32Array(4096 + 256 + 12);
    tabA.set(triTable.subarray(0, 4096));
    for (let c = 0; c < 256; c++) { let n = 0; while (n < 16 && triTable[c * 16 + n] !== -1) n++; tabA[4096 + c] = n; }
    EDGES.forEach(([a, b], e) => { const A = CORNERS[a], B = CORNERS[b]; tabA[4352 + e] = A[0] | A[1] << 1 | A[2] << 2 | B[0] << 3 | B[1] << 4 | B[2] << 5; });
    const tab = instancedArray(tabA, 'int').setName('mcTables');
    const drawStruct = struct({ vertexCount: { type: 'uint', atomic: true }, instanceCount: 'uint', firstVertex: 'uint', firstInstance: 'uint' }, 'DrawArgs');
    const L = this.L = { size: poolSize, alloc: new Alloc(poolSize), off: new Int32Array(NCHUNK), cap: new Int32Array(NCHUNK), want: new Int32Array(NCHUNK), meshes: new Array(NCHUNK).fill(null), starved: new Uint8Array(NCHUNK) };
    L.pool = instancedArray(poolSize, 'vec4').setName('terrainPool');
    L.indirect = new THREE.IndirectStorageBufferAttribute(new Uint32Array(NCHUNK * 4), 4);
    L.ind = storage(L.indirect, drawStruct, NCHUNK);
    L.wantBuf = instancedArray(NCHUNK, 'uint').setName('terrainWant');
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
    })().compute(MAXJOBS).setName('mcSetup');
    L.kEmit = Fn(() => {
      const gi = int(instanceIndex);
      const job = jobs.element(gi.shiftRight(int(12)));
      If(job.x.greaterThanEqual(0), () => {
        const chunk = int(job.x).toVar();
        const base = ivec3(chunk.mod(int(CNX)), chunk.div(int(CNX * CNZ)), chunk.div(int(CNX)).mod(int(CNZ))).mul(int(CH));
        const li = gi.bitAnd(int(CELLS - 1));
        const c = base.add(ivec3(li.bitAnd(int(15)), li.shiftRight(int(4)).bitAnd(int(15)), li.shiftRight(int(8)))).toVar();
        If(c.x.lessThan(int(NX - 1)).and(c.y.lessThan(int(NY - 1))).and(c.z.lessThan(int(NZ - 1))), () => {
          const f = (off) => texture3DLoad(volTex, c.add(off)).r;
          const cube = int(0).toVar();
          CORNERS.forEach((o, k) => { cube.addAssign(select(f(ivec3(o[0], o[1], o[2])).lessThan(0.5), int(1 << k), int(0))); });
          If(cube.greaterThan(int(0)).and(cube.lessThan(int(255))), () => {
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
    })().compute(MAXJOBS * CELLS).setName('mcEmit');
    L.kFinish = Fn(() => {
      const job = jobs.element(instanceIndex);
      If(job.x.greaterThanEqual(0), () => {
        const e = ind.element(int(job.x));
        const n = atomicLoad(e.get('vertexCount')).toVar();
        wantBuf.element(int(job.x)).assign(n);
        atomicStore(e.get('vertexCount'), min(n, uint(job.z)));
      });
    })().compute(MAXJOBS).setName('mcFinish');
    this.dirty = new Uint8Array(NCHUNK); this.nDirty = 0;
    this.needCheck = false; this.reading = false;
    this.group = new THREE.Group();
    this.jobsRun = 0; this.overflow = 0; this._list = [];
  }

  setMaterial(mat, setup) { this.mat = mat; this.setup = setup; }
  _mesh(i) {
    const L = this.L;
    if (L.meshes[i]) return L.meshes[i];
    const g = new THREE.BufferGeometry();
    g.setIndirect(L.indirect, i * 16); g.setDrawRange(0, 3);
    const cx = i % CNX, cz = Math.floor(i / CNX) % CNZ, cy = Math.floor(i / (CNX * CNZ)), s = CH * CELL;
    const mn = new THREE.Vector3(OX + cx * s, OY + cy * s, OZ + cz * s), mx = mn.clone().addScalar(s);
    g.boundingBox = new THREE.Box3(mn, mx); g.boundingSphere = new THREE.Sphere(mn.clone().addScalar(s / 2), s * 0.87);
    const m = new THREE.Mesh(g, this.mat);
    m.matrixAutoUpdate = false; m.userData.chunk = i;
    if (this.setup) this.setup(m);
    this.group.add(m); L.meshes[i] = m;
    return m;
  }
  markCells(c0, c1) {
    const x0 = Math.max(0, Math.floor((c0[0] - 1) / CH)), x1 = Math.min(CNX - 1, Math.floor(c1[0] / CH));
    const y0 = Math.max(0, Math.floor((c0[1] - 1) / CH)), y1 = Math.min(CNY - 1, Math.floor(c1[1] / CH));
    const z0 = Math.max(0, Math.floor((c0[2] - 1) / CH)), z1 = Math.min(CNZ - 1, Math.floor(c1[2] / CH));
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.mark(x + z * CNX + y * CNX * CNZ);
  }
  mark(i) { if (!this.dirty[i]) this.nDirty++; this.dirty[i] = 1; }
  markAll() { for (let i = 0; i < NCHUNK; i++) this.mark(i); }

  _resize(i, cap) {
    const L = this.L;
    if (L.cap[i] > 0) L.alloc.give(L.off[i], L.cap[i]);
    let off = L.alloc.take(cap);
    if (off < 0) { cap = Math.floor(Math.min(cap, L.want[i]) / 3) * 3; off = cap > 0 ? L.alloc.take(cap) : -1; if (off < 0) { cap = 0; off = 0; this.overflow++; L.starved[i] = 1; } }
    L.off[i] = off; L.cap[i] = cap;
    if (cap > 0) this._mesh(i).visible = true; else if (L.meshes[i]) L.meshes[i].visible = false;
    if (cap > 0) this.mark(i);
  }
  // give every chunk a small slice up front, so the first bite into solid ground shows at once
  prealloc() { for (let i = 0; i < NCHUNK; i++) if (this.L.cap[i] === 0) this._resize(i, 3072); }

  update(maxJobs = 16) {
    const L = this.L;
    if (this.nDirty > 0) {
      const list = this._list; list.length = 0;
      for (let i = 0; i < NCHUNK; i++) if (this.dirty[i]) { if (L.cap[i] > 0) list.push(i); else { this.dirty[i] = 0; this.nDirty--; } }
      if (list.length > maxJobs) list.length = maxJobs;
      if (list.length) {
        let n = 0;
        for (const i of list) L.jobVals[n++].set(i, L.off[i], L.cap[i], 0);
        for (let k = n; k < MAXJOBS; k++) L.jobVals[k].x = -1;
        L.kEmit.count = n * CELLS;
        const r = this.renderer;
        r.compute(L.kSetup); r.compute(L.kEmit); r.compute(L.kFinish);
        this.jobsRun += n;
        for (const i of list) { this.dirty[i] = 0; this.nDirty--; }
        this.needCheck = true;
      }
    }
    if (this.needCheck && !this.reading) this.check();
  }
  check() {
    this.reading = true; this.needCheck = false;
    return this.renderer.getArrayBufferAsync(this.L.wantBuf.value).then((a) => {
      const want = new Uint32Array(a), L = this.L;
      for (let i = 0; i < NCHUNK; i++) {
        const w = want[i]; L.want[i] = w;
        if (w > L.cap[i]) { if (!L.starved[i]) this._resize(i, Math.ceil((w * 1.25 + 900) / 3) * 3); }
        else if (L.cap[i] > 30000 && w * 4 < L.cap[i]) this._resize(i, Math.ceil((w * 1.25 + 900) / 3) * 3);
      }
      this.reading = false;
    }).catch((e) => { console.warn('mesher readback', e); this.reading = false; });
  }
  async build() {
    const dev = this.renderer.backend.device;
    this.prealloc(); this.markAll();
    for (let round = 0; round < 5; round++) {
      while (this.nDirty > 0) { this.update(MAXJOBS); await dev.queue.onSubmittedWorkDone(); }
      while (this.reading) await new Promise((r) => setTimeout(r, 1));
      await this.check();
      if (this.nDirty === 0) break;
    }
  }
  reset() {
    const L = this.L;
    L.alloc = new Alloc(L.size); L.off.fill(0); L.cap.fill(0); L.want.fill(0); L.starved.fill(0);
    for (const m of L.meshes) if (m) m.visible = false;
    this.dirty.fill(0); this.nDirty = 0;
  }
  get vertsUsed() { let n = 0; for (let i = 0; i < NCHUNK; i++) n += Math.min(this.L.want[i], this.L.cap[i]); return n; }
}
export { MAXJOBS };
void CNY;
