// Self-shadows: dense bundles block light from the fibers behind them.
// 1. The fibers on screen are counted into a 3D grid of 2 mm cells (only when they change).
// 2. The graphics chip walks from every cell toward each light and stores how much light gets through (only when the light turns, seen from the brain).
// 3. The fiber shader reads that with one smooth lookup per point.
import * as THREE from 'three';

const CELL = 2, ABSORB = 0.22, PAD = 3;

export class Shadows {
  constructor(brain) {
    this.brain = brain; this.quality = 1; this.minTurn = 1.5; // degrees the light must move before the volume is redone
    const { tp } = brain.d, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < brain.meta.natlas * brain.meta.npts * 4; i++) { const v = tp[i] * 0.01, a = i % 4; if (a > 2) continue; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; }
    this.org = lo.map((v) => v - PAD * CELL); this.dim = hi.map((v, a) => Math.ceil((v - this.org[a]) / CELL) + PAD);
    const n = this.dim[0] * this.dim[1] * this.dim[2];
    this.grid = new Float32Array(n); this.tmp = new Float32Array(n);
    this.tex = new THREE.Data3DTexture(new Uint16Array(n), ...this.dim); Object.assign(this.tex, { format: THREE.RedFormat, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, unpackAlignment: 1 });
    this.mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false,
      uniforms: { uDens: { value: this.tex }, uDim: { value: new THREE.Vector3(...this.dim) }, uOut: { value: new THREE.Vector3() }, uZ: { value: 0 }, uDir: { value: [new THREE.Vector3(), new THREE.Vector3()] } },
      vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `precision highp float; precision highp sampler3D; uniform sampler3D uDens; uniform vec3 uDim,uOut,uDir[2]; uniform float uZ; out vec4 o;
        float through(vec3 g, vec3 d){ if(dot(d,d)<.5) return 1.; float sum=0.;
          for(int i=0;i<200;i++){ g+=d; if(any(lessThan(g,vec3(0.)))||any(greaterThan(g,uDim))) break; sum+=texture(uDens,g/uDim).r; }
          return exp(-${ABSORB}*sum); }
        void main(){ vec3 g=vec3(gl_FragCoord.xy,uZ+.5)/uOut*uDim; o=vec4(through(g,uDir[0]),through(g,uDir[1]),0.,1.); }` });
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const mesh = new THREE.Mesh(tri, this.mat); mesh.frustumCulled = false; this.scene = new THREE.Scene().add(mesh); this.cam = new THREE.Camera();
    this.dirs = [new THREE.Vector3(), new THREE.Vector3()]; this.builds = 0;
    this.ref = this.#count(1); // the usual sample of the whole connectome sets what counts as dense, so a thin bundle casts a thin shadow
    const u = brain.shared; u.uGorg.value.fromArray(this.org); u.uGsize.value.fromArray(this.dim).multiplyScalar(CELL);
    this.#target();
  }

  #target() {
    this.rt?.dispose(); const d = this.dim.map((v) => Math.ceil(v * this.quality));
    this.rt = new THREE.WebGL3DRenderTarget(...d, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.rt.texture.minFilter = this.rt.texture.magFilter = THREE.LinearFilter; this.rt.texture.generateMipmaps = false;
    this.brain.shared.uTrans.value = this.rt.texture; this.mat.uniforms.uOut.value.fromArray(d); this.stale = true;
  }
  setQuality(q) { if (q !== this.quality) { this.quality = q; this.#target(); } } // 1 or 0.5

  // Counts fiber points per cell and softens the result (six passes, so it ends up back in this.grid). Returns the 90th percentile of the occupied cells.
  #count(set) {
    const { tp, tm } = this.brain.d, { npts: N, ntracts } = this.brain.meta, [nx, ny] = this.dim, [ox, oy, oz] = this.org, G = this.grid.fill(0), T = this.tmp, k = 0.01 / CELL;
    const lo = this.brain.shared.uLo.value, hi = this.brain.shared.uHi.value, all = set !== undefined;
    const add = (v) => { for (let e = v + N; v < e; v++) {
      const x = tp[v * 4], y = tp[v * 4 + 1], z = tp[v * 4 + 2];
      if (!all && (x < lo.x * 100 || y < lo.y * 100 || z < lo.z * 100 || x > hi.x * 100 || y > hi.y * 100 || z > hi.z * 100)) continue; // cut away
      G[((z * k - oz / CELL) | 0) * nx * ny + ((y * k - oy / CELL) | 0) * nx + ((x * k - ox / CELL) | 0)]++;
    } };
    if (all) { for (let i = 0, k = 0; i < ntracts && k < 14000; i++) if (tm[i * 4] === set && tm[i * 4 + 2] < 255 && tm[i * 4 + 3] < 255) { add(i * N); k++; } } else {
      const I = this.brain.tIndex, step = (N - 1) * 2, end = this.brain.tracts.geometry.drawRange.count; for (let i = 0; i < end; i += step) add(I[i]);
    }
    let a = G, b = T;
    for (let pass = 0; pass < 2; pass++) for (const s of [1, nx, nx * ny]) { for (let i = s, e = a.length - s; i < e; i++) b[i] = 0.25 * (a[i - s] + a[i + s]) + 0.5 * a[i]; [a, b] = [b, a]; }
    const hist = new Uint32Array(4096); let occ = 0, seen = 0; // steps of 1/16 point; much faster than sorting
    for (let i = 0; i < a.length; i++) if (a[i] > 0.05) { hist[Math.min(4095, (a[i] * 16) | 0)]++; occ++; }
    if (!occ) return 1;
    for (let i = 0; i < 4096; i++) { seen += hist[i]; if (seen >= occ * 0.9) return (i + 1) / 16; }
    return 256;
  }

  // dirs: toward each light in the brain's own axes (zero = no light). Returns true while a recount is still waiting.
  update(renderer, dirs) {
    const changed = this.version !== this.brain.version, wait = changed && performance.now() - (this.counted ?? -1e9) < (this.brain.recount ?? 200); // a recount takes about 40 ms, so while a slider is dragged do it a few times a second
    if (changed && !wait) {
      this.counted = performance.now(); this.version = this.brain.version; const k = 1 / Math.max(this.ref, this.#count()), out = this.tex.image.data, h = THREE.DataUtils.toHalfFloat;
      for (let i = 0; i < out.length; i++) out[i] = this.grid[i] ? h(this.grid[i] * k) : 0;
      this.tex.needsUpdate = true; this.stale = true;
    }
    const lim = Math.cos(this.minTurn * Math.PI / 180), moved = dirs.some((d, i) => (d.lengthSq() < 0.5) !== (this.dirs[i].lengthSq() < 0.5) || (d.lengthSq() > 0.5 && d.dot(this.dirs[i]) < lim));
    if (!moved && !this.stale && this.minTurn > 0) return wait;
    this.stale = false; this.builds++;
    dirs.forEach((d, i) => { this.dirs[i].copy(d); this.mat.uniforms.uDir.value[i].copy(d); });
    const was = renderer.getRenderTarget();
    for (let z = 0; z < this.rt.depth; z++) { this.mat.uniforms.uZ.value = z; this.mat.uniformsNeedUpdate = true; renderer.setRenderTarget(this.rt, z); renderer.render(this.scene, this.cam); }
    renderer.setRenderTarget(was); return wait;
  }
}
