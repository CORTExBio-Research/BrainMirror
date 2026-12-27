import * as THREE from 'three';
import { areasOf, KEYS } from './brodmann.js';

const LOBE_COLORS = { Frontal: '#5b9bff', Parietal: '#ffb347', Temporal: '#5fd39a', Occipital: '#d9655c', Cingulate: '#b69cff',
  Insula: '#45c4d6', Subcortical: '#ffe08a', Hindbrain: '#c3dd5a' };
export { LOBE_COLORS };
const SHELL = '#e6d9d6';
const BUNDLE_COLORS = { Association: '#5b9bff', ProjectionBasalGanglia: '#ffb347', ProjectionBrainstem: '#5fd39a',
  Commissure: '#ff7d6b', Cerebellum: '#b69cff', CranialNerve: '#ffe08a' };
const FULL = { lo: [-80, -112, -75], hi: [80, 80, 86] };
export const CUT_RANGE = FULL;
export const MAX_SHOWN = 400000; // most fibers drawn at once
// How many fibers a density setting shows. x = 0.5 is the usual look; above that it climbs evenly (on a log scale) to all there are.
export const amount = (x, usual, all) => { const u = Math.min(usual, all); return !all ? 0 : Math.max(1, Math.round(x <= 0.5 ? u * 2 * x : u * (all / u) ** (2 * x - 1))); };

const CLIP = `uniform vec3 uLo, uHi; void clipBox(vec3 p){ if(any(lessThan(p,uLo))||any(greaterThan(p,uHi))) discard; }`;
const HOT = `vec3 hot(float a){ return mix(vec3(1.,.42,.08), vec3(1.,.95,.6), a); }`;

let base = 'data', packed = false, got = 0, want = 0, onProgress = () => {}; // the average template, or brains/<id> for an imported one
async function bin(name, T) {
  const r = await fetch(`${base}/${name}.bin${packed ? '.gz' : ''}`);
  if (!r.ok) throw new Error(`Missing data file ${name}.bin`);
  const count = new TransformStream({ transform(c, out) { got += c.byteLength; if (want) onProgress(Math.min(1, got / want)); out.enqueue(c); } });
  let b = r.body.pipeThrough(count); if (packed) b = b.pipeThrough(new DecompressionStream('gzip'));
  return new T(await new Response(b).arrayBuffer());
}

// All fibers as points in 1/100 mm, four numbers each (the fourth is unused). The tract atlas is stored as is, the rest as a start and small steps.
async function fibers({ npts: N, natlas, ntracts }) {
  const [exact, start, step, len] = await Promise.all([bin('tract_pos', Int16Array), bin('pool_start', Int16Array), bin('pool_step', Int8Array), bin('tract_len', Float32Array)]), p = new Int16Array(ntracts * N * 4);
  for (let i = 0, o = 0; i < exact.length; i += 3, o += 4) { p[o] = exact[i]; p[o + 1] = exact[i + 1]; p[o + 2] = exact[i + 2]; }
  for (let i = natlas, a = 0, q = 0, o = natlas * N * 4; i < ntracts; i++, a += 3) {
    const k = (Math.max(len[i], 1e-3) / (N - 1) / 127) * 100; let x = start[a], y = start[a + 1], z = start[a + 2]; p[o] = x; p[o + 1] = y; p[o + 2] = z; o += 4;
    for (let j = 1; j < N; j++, q += 3, o += 4) { x += step[q] * k; y += step[q + 1] * k; z += step[q + 2] * k; p[o] = Math.round(x); p[o + 1] = Math.round(y); p[o + 2] = Math.round(z); }
  }
  return p;
}

// Left, right and split bundles count as one tract: 'ProjectionBrainstem_CorticopontineTractL_Frontal' -> 'ProjectionBrainstem_CorticopontineTract'.
export const tractKey = (b) => { const [f, n] = b.split('_'); return `${f}_${n.replace(/(-lr|-rl|(?<=[a-zIV])[LR])$/, '').replace(/^NonDecussating/, '')}`; };

export class Brain {
  static async load(from = 'data', progress = () => {}) {
    base = from; const r = await fetch(`${base}/meta.json`); if (!r.ok) throw new Error('its files are missing'); const meta = await r.json(); if (meta.format !== 2) throw new Error('it was imported by an older version; import the scan again');
    packed = !!meta.packed; want = meta.bytes ?? 0; got = 0; onProgress = progress; // released copies have compressed data, see tools/site.mjs
    const [pos, nrm, reg, idx, tp, tl, tm, sc, fc, t1, hp, hn, hi, counts, fold] = await Promise.all([bin('mesh_pos', Float32Array), bin('mesh_nrm', Float32Array),
      bin('mesh_region', Uint8Array), bin('mesh_idx', Uint32Array), fibers(meta), bin('tract_len', Float32Array),
      bin('tract_meta', Uint8Array), bin('sc', Float32Array), bin('fc', Float32Array), bin('t1', Uint8Array),
      bin('head_pos', Float32Array), bin('head_nrm', Float32Array), bin('head_idx', Uint32Array), bin('counts', Uint32Array), bin('mesh_fold', Uint8Array)]);
    let parts = null; // subdivisions; brains imported before they existed have none
    if (meta.subs) { const [mesh, sp, sn, si, sx, pair, cnt] = await Promise.all([bin('mesh_sub', Uint16Array), bin('sub_pos', Float32Array), bin('sub_nrm', Float32Array), bin('sub_id', Uint16Array), bin('sub_idx', Uint32Array), bin('tract_sub', Uint16Array), bin('sub_counts', Uint32Array)]); parts = { mesh, pos: sp, nrm: sn, id: si, idx: sx, pair, counts: cnt }; }
    meta.subs ??= [];
    return new Brain(meta, { parts, pos, nrm, reg, idx, tp, tl, tm, sc, fc, t1, hp, hn, hi, counts, fold });
  }

  constructor(meta, d) {
    this.meta = meta; this.d = d; this.group = new THREE.Group();
    this.hidden = new Set(); this.selected = new Set(); this.subs = new Set(); this.version = 0; this.reach = 'all'; // subs: highlighted subdivisions (indexes into meta.subs), never together with selected; version: goes up when the fibers on screen change
    const lut = () => { const t = new THREE.DataTexture(new Uint8Array(256 * 4), 256, 1); t.needsUpdate = true; return t; };
    this.regionTex = lut(); this.actTex = lut();
    this.subTex = new THREE.DataTexture(new Uint8Array(512 * 4), 512, 1); this.subTex.needsUpdate = true; // color and on/off of each subdivision; 0 = none
    this.shared = { uLo: { value: new THREE.Vector3(...FULL.lo) }, uHi: { value: new THREE.Vector3(...FULL.hi) },
      uRegion: { value: this.regionTex }, uSub: { value: this.subTex }, uAct: { value: this.actTex }, uActOn: { value: 0 }, uFade: { value: 1 }, uTime: { value: 0 }, uHl: { value: 0.8 }, uGrow: { value: 1 }, uBeat: { value: 0 }, // for the quiz: how far fibers have grown, and a glow on what is highlighted
      // the light rig, set by light.js; uLit 0 = the plain look
      uLit: { value: 0 }, uL: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uLC: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uLS: { value: new THREE.Vector2() },
      uAmb: { value: new THREE.Vector3() }, uKd: { value: 1 }, uKs: { value: 0 }, uShine: { value: 30 }, uForm: { value: 1 }, uDimK: { value: 0.4 }, uThin: { value: 0 },
      uShadow: { value: 0 }, uTrans: { value: null }, uGorg: { value: new THREE.Vector3() }, uGsize: { value: new THREE.Vector3(1, 1, 1) }, // self-shadows, see shadow.js
      uKey: { value: new THREE.Vector3(-0.45, 0.65, 0.62) }, uFill: { value: new THREE.Vector3(0.7, -0.15, 0.5) } };
    { const { idx } = this.d, S = this.meta.sections; let top = 0; for (const n of ['cortex', 'cerebellum']) for (let i = S[n][0]; i < S[n][0] + S[n][1]; i++) if (idx[i] > top) top = idx[i]; this.surfaceEnd = top + 1; }
    this.#mesh(); this.#tracts(); this.#planes(); this.#head();
    this.links = new THREE.Group(); this.group.add(this.links);
  }

  #mesh() {
    const { nrm, reg, idx } = this.d, pos = this.d.pos.slice(), fold = this.d.fold.slice(), stem = this.meta.regions.findIndex((r) => r.name === 'brainstem');
    // The brainstem is drawn twice, as part of the outer surface and as a shape of its own. The second sits 1.2 mm further in, so the two never flicker through each other.
    for (let i = 0; i < reg.length; i++) if (reg[i] === stem) { if (i >= this.surfaceEnd) for (let a = i * 3; a < i * 3 + 3; a++) pos[a] -= nrm[a] * 1.2; else fold[i] = 0; }
    const base = new THREE.BufferGeometry();
    base.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    base.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    base.setAttribute('region', new THREE.BufferAttribute(reg, 1));
    base.setAttribute('fold', new THREE.BufferAttribute(fold, 1, true));
    base.setAttribute('sub', new THREE.BufferAttribute(this.d.parts?.mesh ?? new Uint16Array(reg.length), 1));
    const mat = (o, more) => new THREE.ShaderMaterial({
      uniforms: { ...this.shared, uOpacity: { value: 0.3 }, uGlass: { value: 1 }, uXray: { value: 0 }, ...more }, side: THREE.DoubleSide, transparent: true, ...o,
      vertexShader: `in float region, fold, sub; out float vF; uniform sampler2D uRegion, uAct, uSub; out vec3 vP, vN, vV, vC; out float vS, vA;
        void main(){ ivec2 r=ivec2(int(region+.5),0); vec4 c=texelFetch(uRegion,r,0), u=texelFetch(uSub,ivec2(int(sub+.5),0),0); if(u.a>.5&&c.a>0.) c=u; vC=c.rgb; vS=c.a; vA=texelFetch(uAct,r,0).r;
        vF=fold; vP=position; vec4 m=modelViewMatrix*vec4(position,1.); vV=-m.xyz; vN=normalMatrix*normal; gl_Position=projectionMatrix*m; }`,
      fragmentShader: `${CLIP}${HOT} uniform float uOpacity,uGlass,uActOn,uFade,uHl,uXray,uBeat; uniform vec3 uKey,uFill; in vec3 vP,vN,vV,vC; in float vS,vA,vF; out vec4 o;
        void main(){ clipBox(vP); if(vS<.25||(uXray>.5&&vS<.9)) discard; vec3 n=normalize(vN), v=normalize(vV); float d=abs(dot(n,v)); if(dot(n,v)<0.) n=-n;
        float hl=smoothstep(.75,.95,vS), rim=pow(1.-d,1.7);
        vec3 kl=normalize(uKey); float key=max(0.,dot(n,kl)), fill=max(0.,dot(n,uFill)/max(length(uFill),1e-4));
        float solid=smoothstep(.15,.9,uOpacity), fold=mix(1.,.34,smoothstep(.12,.85,vF));
        float lit=(.22+.6*key+.22*fill+.12*d)*mix(1.,fold,mix(.55,1.,solid));
        float spec=pow(max(0.,dot(n,normalize(kl+v))),38.)*.22*fold;
        float a=mix(uOpacity*mix(1.,.5+1.9*rim,uGlass),1.,pow(uOpacity,4.)); a=mix(a,max(a,uHl),hl); if(vS>.66&&vS<.75) a=max(a,.62); // cut off by simulated damage
        float act=vA*uActOn; a=max(a,act*.75*step(.02,uOpacity)); vec3 c=mix(vC,hot(act),smoothstep(.05,.5,act))*lit+rim*mix(.35,.07,solid)*vec3(.95,.96,1.08)+spec+hl*uBeat*.38;
        if(uXray>.5&&uXray<1.5) a=.16+.3*rim; o=vec4(c,clamp(a,0.,1.)*uFade); }`, glslVersion: THREE.GLSL3 });
    const part = (names, material, order) => {
      const g = new THREE.BufferGeometry(); g.attributes = base.attributes; g.setIndex(new THREE.BufferAttribute(idx, 1));
      const s = names.map((n) => this.meta.sections[n]); g.setDrawRange(s[0][0], s.reduce((t, x) => t + x[1], 0));
      const m = new THREE.Mesh(g, material); m.frustumCulled = false; m.renderOrder = order; this.group.add(m); return m;
    };
    this.cortexMat = mat({ depthWrite: false, depthFunc: THREE.LessEqualDepth });
    this.deepMat = mat({ depthWrite: true });
    const pre = this.cortexMat.clone(); pre.colorWrite = false; pre.depthWrite = true;
    pre.uniforms = this.cortexMat.uniforms; this.preMat = pre;
    this.deep = part(['subcortical'], this.deepMat, 2);
    this.pre = part(['cortex', 'cerebellum'], pre, 4);
    this.cortex = part(['cortex', 'cerebellum'], this.cortexMat, 5);
    this.deepMat.uniforms.uOpacity.value = 0.6;
    if (this.d.parts) { // deep subdivisions: their own closed shapes
      const { pos: p, nrm: n, id, idx: x } = this.d.parts, g = new THREE.BufferGeometry(), none = new Float32Array(id.length);
      g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('sub', new THREE.BufferAttribute(id.map((i) => i + 1), 1));
      g.setAttribute('region', new THREE.BufferAttribute(none, 1)); g.setAttribute('fold', new THREE.BufferAttribute(none, 1)); g.setIndex(new THREE.BufferAttribute(x, 1));
      const off = new THREE.DataTexture(new Uint8Array([0, 0, 0, 1]), 1, 1); off.needsUpdate = true; // region 0 here means "only draw if highlighted"
      this.parts = new THREE.Mesh(g, mat({ depthWrite: true }, { uRegion: { value: off }, uAct: { value: off }, uActOn: { value: 0 }, uOpacity: { value: 0.95 }, uGlass: { value: 0 } }));
      this.parts.frustumCulled = false; this.parts.renderOrder = 5.5; // after the fibers, on a fresh depth buffer, so a nucleus is never buried
      this.parts.onBeforeRender = (r) => { r.state.buffers.depth.setMask(true); r.clearDepth(); }; this.parts.visible = false; this.group.add(this.parts);
    }
    // Highlighted regions are drawn again as solid shapes. Cortex sits among the fibers; deep ones go on top, or fibers would bury them.
    const solid = () => mat({ depthWrite: true }, { uOpacity: { value: 0.95 }, uGlass: { value: 0 }, uXray: { value: 2 } });
    this.cortexSel = part(['cortex', 'cerebellum'], solid(), 1.5); this.deepSel = part(['subcortical'], solid(), 5.5);
    this.deepSel.onBeforeRender = (r) => { r.state.buffers.depth.setMask(true); r.clearDepth(); }; this.cortexSel.visible = this.deepSel.visible = false;
    // A faint second pass, so a highlighted region shows even behind other folds.
    const xray = mat({ depthWrite: false, depthTest: false, side: THREE.FrontSide }); xray.uniforms.uXray.value = 1;
    this.xray = part(['cortex', 'cerebellum'], xray, 6); this.xray.visible = false;
  }

  #tracts() {
    const { tp, tl, tm } = this.d, N = this.meta.npts, n = this.meta.ntracts, W = 4096;
    // Points and directions live in textures that both kinds of line read from.
    const rows = Math.ceil((n * N) / W), data = (Type, src, o) => { const all = new Type(W * rows * 4); all.set(src); return Object.assign(new THREE.DataTexture(all, W, rows, o.format, o.type), { internalFormat: o.internal, needsUpdate: true }); };
    const tan = new Int8Array(n * N * 4);
    for (let i = 0; i < n; i++) for (let k = 0; k < N; k++) {
      const a = (i * N + Math.max(0, k - 1)) * 4, b = (i * N + Math.min(N - 1, k + 1)) * 4, o = (i * N + k) * 4;
      const x = tp[b] - tp[a], y = tp[b + 1] - tp[a + 1], z = tp[b + 2] - tp[a + 2], l = Math.sqrt(x * x + y * y + z * z) || 1;
      tan[o] = x / l * 127; tan[o + 1] = y / l * 127; tan[o + 2] = z / l * 127;
    }
    const pos = data(Int16Array, tp, { format: THREE.RGBAIntegerFormat, type: THREE.ShortType, internal: 'RGBA16I' }), dir = data(Int8Array, tan, { format: THREE.RGBAFormat, type: THREE.ByteType, internal: 'RGBA8_SNORM' });
    this.d.tp = pos.image.data; // one copy is enough
    const most = Math.min(n, MAX_SHOWN), g = new THREE.BufferGeometry(); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 200);
    this.tIndex = new Uint32Array(most * (N - 1) * 2); g.setIndex(new THREE.BufferAttribute(this.tIndex, 1));
    const h = Math.ceil(n / 256);
    this.tColor = new THREE.DataTexture(new Uint8Array(256 * h * 4), 256, h);
    const uniforms = { ...this.shared, uTract: { value: this.tColor }, uOpacity: { value: 0.55 }, uDir: { value: 1 }, uPulse: { value: 0 } };
    // Color, light and pulse position of point k on fiber i. Shared by the thin lines and the ribbons.
    const shade = `precision highp sampler3D; uniform sampler3D uTrans; uniform float uShadow; uniform vec3 uGorg,uGsize; uniform sampler2D uTract,uAct; uniform float uDir,uTime; out vec3 vP,vC,vG; out float vS,vA,vL,vD,vO,vX,vK;
        uniform float uLit,uKd,uKs,uShine,uForm,uDimK; uniform vec3 uL[2],uLC[2],uAmb; uniform vec2 uLS;
        // Hair shading (Kajiya-Kay): a fiber is brightest where it crosses the light. n is the rounded shape of the whole brain, which gives it a lit side and a shadow side.
        void light(vec3 p, vec3 dir, vec3 v, float depth){ vec3 t=normalize(mat3(modelViewMatrix)*dir), n=normalize(normalMatrix*((p-vec3(0.,-18.,8.))*vec3(1./4624.,1./8100.,1./6084.)));
          float tv=dot(t,v), sv=sqrt(max(0.,1.-tv*tv)); vec3 d=uAmb, g=vec3(0.); vec2 sh=uShadow>0.?1.-uShadow*(1.-textureLod(uTrans,(p-uGorg)/uGsize,0.).rg):vec2(1.);
          for(int l=0;l<2;l++){ float tl=dot(t,uL[l]), sl=sqrt(max(0.,1.-tl*tl)), form=1.-uForm+uForm*pow(max(0.,.5+.5*dot(n,uL[l])),1.3);
            d+=uKd*uLC[l]*sl*form*sh[l]; g+=uLC[l]*pow(max(0.,sl*sv-tl*tv),uShine)*uLS[l]*sh[l]; }
          vec3 c=vC*d*depth; vG=uKs*g*depth; const vec3 Y=vec3(.299,.587,.114); vO=clamp(dot(c+vG,Y)/max(dot(vC,Y),.02),.0,1.); vC=c; }
        void shade(int i, int k, vec3 p, vec3 dir, float len, float src, vec4 m){ vP=p; vX=0.;
        vec4 c4=texelFetch(uTract,ivec2(i%256,i/256),0); vec3 c=c4.rgb; vK=float(k)/${N - 1}.; if(c4.a>.5) vK=1.-vK; vec3 t=normalize(normalMatrix*dir);
        float zc=(modelViewMatrix*vec4(0.,-18.,8.,1.)).z, sc=length(modelViewMatrix[0].xyz); vD=clamp((m.z-zc)/(sc*85.),-1.,1.); vL=.55+.45*sqrt(max(0.,1.-pow(dot(t,normalize(-m.xyz)),2.))); vC=mix(c,pow(abs(dir),vec3(.8))+.08,uDir);
        float r=fract(sin(float(i)*12.9898)*43758.5453); vS=float(k)/${N - 1}.*len/90.-uTime*.55+r;
        vA=src>254.?.4:texelFetch(uAct,ivec2(int(src+.5),0),0).r; vG=vec3(0.); vO=1.;
        if(uLit>.5) light(p,dir,normalize(-m.xyz),1.-uDimK*clamp(.5-.5*(m.z-zc)/(sc*100.),0.,1.)); }`;
    const fragmentShader = `${CLIP}${HOT} uniform float uOpacity,uPulse,uFade,uLit,uThin,uGrow; in vec3 vP,vC,vG; in float vS,vA,vL,vD,vO,vX,vK; out vec4 o;
        void main(){ clipBox(vP); if(uGrow<1.&&vK>uGrow) discard; float f=fract(vS); float p=uPulse*smoothstep(.72,.97,f)*(1.-smoothstep(.97,1.,f))*(.3+1.1*vA);
        p=min(p,1.); vec3 base=uLit>.5?(vC+vG)*(1.-.45*vX*vX):vC*vL*(.8+.32*vD); float op=uOpacity*(uLit>.5?mix(1.,mix(.3,1.,vO),uThin):1.);
        vec3 c=mix(base*mix(1.,.6,uPulse),hot(p),p); o=vec4(c,min(1.,op*mix(1.,.55,uPulse)+p*.9)*uFade); }`;
    const material = (vertexShader, more) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, uniforms: { ...uniforms, ...more }, vertexShader, fragmentShader, side: THREE.DoubleSide, forceSinglePass: true });

    // Thin: one-pixel lines, the plain look.
    const fib = new THREE.DataTexture(new Float32Array(256 * h * 4), 256, h, THREE.RGBAFormat, THREE.FloatType); fib.needsUpdate = true;
    for (let i = 0; i < n; i++) { fib.image.data[i * 4] = tl[i]; fib.image.data[i * 4 + 1] = tm[i * 4 + 2]; }
    const from = { uPos: { value: pos }, uTan: { value: dir }, uFib: { value: fib } }, fetch = `precision highp isampler2D; ${shade} uniform isampler2D uPos; uniform sampler2D uTan,uFib;`;
    const point = `i=v/${N}; ivec2 at=ivec2(v%${W},v/${W}); vec3 p=vec3(texelFetch(uPos,at,0).xyz)*.01, dir=texelFetch(uTan,at,0).xyz; vec2 f=texelFetch(uFib,ivec2(i%256,i/256),0).rg;`;
    this.tractMat = material(`${fetch}
        void main(){ int v=gl_VertexID, ${point} vec4 m=modelViewMatrix*vec4(p,1.); shade(i,v%${N},p,dir,f.x,f.y,m); gl_Position=projectionMatrix*m; }`, from);
    this.tracts = new THREE.LineSegments(g, this.tractMat);

    // Thick: a flat ribbon per segment that always faces the viewer. Neighbors share their end edges, so there are no gaps or doubled joints.
    this.segs = new Uint32Array(most * (N - 1)); const q = new THREE.InstancedBufferGeometry();
    q.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0]), 3)); q.setIndex([0, 1, 2, 2, 1, 3]); // x: which end, y: which edge
    q.setAttribute('seg', new THREE.InstancedBufferAttribute(this.segs, 1)); q.instanceCount = 0;
    this.ribbonMat = material(`${fetch} in uint seg; uniform vec2 uView; uniform float uWidth,uDpr;
        void main(){ int v=int(seg)+int(position.x+.5), ${point}
        vec4 m=modelViewMatrix*vec4(p,1.), a=projectionMatrix*m, b=projectionMatrix*modelViewMatrix*vec4(p+dir*.5,1.);
        shade(i,v%${N},p,dir,f.x,f.y,m);
        // uWidth is in screen points at the normal size (4 points per mm). It grows with the square root of the zoom, so close-ups gain body without turning into ropes.
        float perMm=length(modelViewMatrix[0].xyz)*projectionMatrix[1][1]*uView.y*.5/a.w/uDpr, w=max(1.,uWidth*uDpr*sqrt(perMm/4.));
        vec2 d=(b.xy/b.w-a.xy/a.w)*uView; float l=length(d); d=l>1e-4?d/l:vec2(1.,0.);
        vX=position.y*smoothstep(1.5,3.5,w); gl_Position=a+vec4(vec2(-d.y,d.x)*position.y*w/uView*a.w,0.,0.); }`,
      { ...from, uView: { value: new THREE.Vector2(1, 1) }, uWidth: { value: 1.6 }, uDpr: { value: 1 } });
    this.ribbons = new THREE.Mesh(q, this.ribbonMat); this.ribbons.visible = false;
    for (const m of [this.tracts, this.ribbons]) { m.frustumCulled = false; m.renderOrder = 1; this.group.add(m); }
  }

  // The most fibers to draw at a time, lowered to keep a slow picture smooth. They are in random order, so a part of them is a fair sample.
  setLimit(most) { this.limit = most; this.drawUpTo(most); }
  drawUpTo(most) { const k = Math.min(this.chosen ?? 0, most) * (this.meta.npts - 1); this.tracts.geometry.setDrawRange(0, k * 2); this.ribbons.geometry.instanceCount = k; }
  // Width in screen points; 0 draws the thin lines.
  setWidth(w, view, dpr) {
    const u = this.ribbonMat.uniforms; this.tracts.visible = this.shown > 0 && !w; this.ribbons.visible = this.shown > 0 && w > 0;
    if (w) { u.uWidth.value = w * (this.few ? 1.8 : 1); u.uView.value.copy(view); u.uDpr.value = dpr; }
  }

  // Scalp of the same head, as a see-through outline for judging the fit.
  #head() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.d.hp, 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.d.hn, 3));
    g.setIndex(new THREE.BufferAttribute(this.d.hi, 1));
    this.head = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, depthTest: false, uniforms: { uFade: this.shared.uFade },
      vertexShader: `out vec3 vN,vV; void main(){ vec4 m=modelViewMatrix*vec4(position,1.); vV=-m.xyz; vN=normalMatrix*normal; gl_Position=projectionMatrix*m; }`,
      fragmentShader: `uniform float uFade; in vec3 vN,vV; out vec4 o; void main(){ float d=dot(normalize(vN),normalize(vV)); if(d<0.) discard; o=vec4(.35,.95,1.,(pow(1.-d,3.)*.9+.03)*uFade); }` }));
    this.head.renderOrder = 8; this.head.visible = false; this.group.add(this.head);
  }

  #planes() {
    const { shape: s, origin: o } = this.meta.t1;
    const tex = new THREE.Data3DTexture(this.d.t1, ...s);
    tex.format = THREE.RedFormat; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.unpackAlignment = 1; tex.needsUpdate = true;
    this.planes = [];
    for (let ax = 0; ax < 3; ax++) for (const end of ['lo', 'hi']) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, P = new Float32Array(12);
      [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([a, b], i) => { P[i * 3 + u] = a ? FULL.hi[u] : FULL.lo[u]; P[i * 3 + v] = b ? FULL.hi[v] : FULL.lo[v]; });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, transparent: true,
        uniforms: { ...this.shared, uT1: { value: tex }, uAt: { value: new THREE.Vector3() }, uO: { value: new THREE.Vector3(...o) }, uS: { value: new THREE.Vector3(...s) } },
        vertexShader: `uniform vec3 uAt; out vec3 vP; void main(){ vP=position+uAt; gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.); }`,
        fragmentShader: `precision highp sampler3D; ${CLIP} uniform sampler3D uT1; uniform vec3 uO,uS; uniform float uFade; in vec3 vP; out vec4 o;
          void main(){ clipBox(vP); float t=texture(uT1,(vP-uO+.5)/uS).r; if(t<.06) discard; o=vec4(vec3(pow(t,1.3)*1.05),.96*uFade); }` }));
      m.frustumCulled = false; m.renderOrder = 0; m.visible = false; this.group.add(m); this.planes.push({ m, ax, end });
    }
  }

  setCuts(lo, hi, mri) {
    this.version++; this.shared.uLo.value.fromArray(lo); this.shared.uHi.value.fromArray(hi);
    for (const { m, ax, end } of this.planes) {
      const val = (end === 'lo' ? lo : hi)[ax];
      m.visible = mri && val !== FULL[end][ax];
      m.material.uniforms.uAt.value.setComponent(ax, val + (end === 'lo' ? 0.05 : -0.05));
    }
  }

  inCuts(p) { const { uLo, uHi } = this.shared; return ['x', 'y', 'z'].every((k) => p[k] >= uLo.value[k] && p[k] <= uHi.value[k]); }

  regionColor(i, mode) {
    const r = this.meta.regions[i], c = new THREE.Color();
    if (r.kind === 'other') c.set(SHELL); else if (r.lobe === 'Subcortical' || mode === 'lobe') c.set(LOBE_COLORS[r.lobe]);
    else if (mode === 'region' && r.kind === 'cortex') c.setHSL(((i % 31) * 0.381966) % 1, 0.62, 0.62);
    else c.set(SHELL);
    if (r.lobe === 'Subcortical') { const k = this.meta.regions.filter((q) => q.kind === 'subcortical' && q.side === r.side).indexOf(r); c.setHSL((0.09 + k * 0.137) % 1, 0.6, 0.62); }
    return c;
  }

  areaColor(k) { const i = KEYS.indexOf(k); return new THREE.Color().setHSL((i * 0.381966 + 0.55) % 1, [0.6, 0.45, 0.7][i % 3], [0.62, 0.72, 0.54][i % 3]); } // one color per Brodmann area
  // Where to write each Brodmann number on the surface: once for the outer and once for the inner side of each half, if it shows there.
  areaSpots() {
    if (this.spots) return this.spots; const { pos, nrm, fold, parts, reg } = this.d, S = this.meta.subs, groups = new Map(); this.spots = []; if (!parts) return this.spots;
    const key = S.map((r) => (r.atlas === 'HCP' ? areasOf(r.short)[0] : undefined));
    for (let v = 0; v < parts.mesh.length; v++) {
      const k = parts.mesh[v] && key[parts.mesh[v] - 1]; if (!k || this.meta.regions[reg[v]]?.kind !== 'cortex') continue;
      const x = pos[v * 3], nx = nrm[v * 3], face = Math.abs(nx) > 0.5 && nx * x < 0 && Math.abs(x) < 14 ? 'inner' : fold[v] <= 60 ? 'outer' : 'groove', id = `${k}|${S[parts.mesh[v] - 1].side}`; // the fold depth counts the whole inner side as deep
      if (!groups.has(id)) groups.set(id, { inner: [], outer: [], groove: [] }); groups.get(id)[face].push(v);
    }
    for (const [id, g] of groups) {
      const [k, side] = id.split('|'), seen = g.inner.length + g.outer.length, use = ['outer', 'inner'].filter((f) => g[f].length >= Math.max(30, 0.15 * seen)).sort((a, b) => g[b].length - g[a].length); if (!use.length) use.push('groove');
      for (const f of use) { // the larger one first
        const list = g[f].length ? g[f] : [...g.outer, ...g.inner], m = [0, 1, 2].map((a) => list.reduce((t, v) => t + pos[v * 3 + a], 0) / list.length); let best = list[0], d = Infinity;
        for (const v of list) { const e = (pos[v * 3] - m[0]) ** 2 + (pos[v * 3 + 1] - m[1]) ** 2 + (pos[v * 3 + 2] - m[2]) ** 2; if (e < d) { d = e; best = v; } }
        this.spots.push({ key: k, side, face: f, kind: 'cortex', center: [0, 1, 2].map((a) => pos[best * 3 + a]), normal: [0, 1, 2].map((a) => nrm[best * 3 + a]) });
      }
    }
    return this.spots;
  }

  subColor(i) { const r = this.meta.subs[i]; if (this.byArea && r.atlas === 'HCP') return this.areaColor(areasOf(r.short)[0]); return r.kind === 'cortex' ? new THREE.Color(LOBE_COLORS[r.lobe]) : new THREE.Color().setHSL((0.47 + this.meta.subs.filter((q, k) => k < i && q.side === r.side && q.kind !== 'cortex').length * 0.137) % 1, 0.65, 0.62); }

  // lesion: paint the highlighted regions as damaged tissue, and the others by the share of their fibers that is cut: a Map of region to share
  updateRegions(mode, partners = new Set(), lesion = null, quiz = false) {
    const a = this.regionTex.image.data, any = this.selected.size + this.subs.size > 0; this.xray.visible = any;
    const t = this.subTex.image.data.fill(0); let deep = false;
    const bytes = (c) => c.toArray().map((v) => Math.round(Math.min(1, v ** (1 / 2.2)) * 255));
    if (mode === 'brodmann' && !this.selected.size && !lesion && !quiz) this.meta.subs.forEach((r, i) => { const k = r.atlas === 'HCP' && areasOf(r.short)[0]; if (k) t.set([...bytes(this.subs.size ? this.areaColor(k).lerp(new THREE.Color('#8d8794'), 0.75) : this.areaColor(k)), 140], (i + 1) * 4); }); // 140: painted, not highlighted
    for (const i of this.subs) { t.set([...this.subColor(i).toArray().map((v) => Math.round(Math.min(1, v ** (1 / 2.2)) * 255)), 255], (i + 1) * 4); deep ||= this.meta.subs[i].kind !== 'cortex'; }
    this.subTex.needsUpdate = true; if (this.parts) this.parts.visible = deep;
    const kinds = [...this.selected].map((i) => this.meta.regions[i].kind === 'subcortical');
    this.deepSel.visible = kinds.includes(true); this.cortexSel.visible = kinds.includes(false) || [...this.subs].some((i) => this.meta.subs[i].kind === 'cortex');
    this.meta.regions.forEach((r, i) => {
      const lit = this.selected.has(i) || partners.has(i), c = this.regionColor(i, any && lit && mode === 'plain' ? 'lobe' : mode);
      if (any && !lit) c.lerp(new THREE.Color('#8d8794'), 0.5);
      if (lesion) { const cut = lesion.get(i) ?? 0; if (this.selected.has(i)) c.set('#ff2a3d'); else c.set('#8d8794').lerp(new THREE.Color('#ff8a1f'), cut < 0.02 ? 0 : Math.min(1, 0.3 + cut * 3)); }
      if (quiz && this.selected.has(i)) c.set('#f2b84b'); // the lobe color would give the answer away
      a.set([...c.toArray().map((v) => Math.round(Math.min(1, v ** (1 / 2.2)) * 255)), this.hidden.has(i) ? 0 : this.selected.has(i) ? 255 : lesion?.get(i) >= 0.08 ? 180 : 128], i * 4);
    });
    this.regionTex.needsUpdate = true;
  }

  updateActivity(sim) {
    const a = this.actTex.image.data;
    for (let i = 0; i < this.meta.nr; i++) a[i * 4] = sim.level(i) * 255;
    this.actTex.needsUpdate = true;
  }

  // What the highlighted regions connect to, from every fiber in the source data: { total, rows: [{ i, n }] }, most fibers first.
  // i = -1 stands for fibers between two highlighted regions.
  // reach: 'all', or only partners among the 'deep' structures or the 'cortex'.
  inReach(j, reach = this.reach) { const r = this.meta.regions[j]; return reach === 'all' || (r && (reach === 'deep' ? r.lobe === 'Subcortical' : r.kind === 'cortex')); }
  partners(reach = this.reach) {
    if (this.subs.size) {
      const C = this.d.parts.counts, n = this.meta.nr, rows = [];
      for (let j = 0; j < n; j++) { let sum = 0; for (const i of this.subs) sum += C[i * n + j]; if (sum && !this.hidden.has(j) && this.inReach(j, reach)) rows.push({ i: j, n: sum }); }
      rows.sort((a, b) => b.n - a.n); return { total: rows.reduce((t, r) => t + r.n, 0), rows };
    }
    const C = this.d.counts, n = this.meta.nr, sel = [...this.selected].filter((i) => i < n && !this.hidden.has(i)), rows = []; let inner = 0;
    for (let j = 0; j < n; j++) {
      if (this.hidden.has(j)) continue;
      const sum = sel.reduce((t, i) => t + C[i * n + j], 0);
      if (this.selected.has(j)) inner += sum; else if (sum && this.inReach(j, reach)) rows.push({ i: j, n: sum });
    }
    if (inner && reach === 'all') rows.push({ i: -1, n: inner / 2 });
    rows.sort((a, b) => b.n - a.n);
    return { total: rows.reduce((t, r) => t + r.n, 0), rows };
  }

  // What a lesion of the highlighted regions would cut off, as each other region's share of its own fibers: [{ i, share }], worst first.
  losses() {
    const C = this.d.counts, n = this.meta.nr;
    this.totals ??= Array.from({ length: n }, (_, j) => { let t = 0; for (let i = 0; i < n; i++) t += C[i * n + j]; return t; });
    return this.partners('all').rows.filter((r) => r.i >= 0).map((r) => ({ i: r.i, share: r.n / this.totals[r.i] })).sort((a, b) => b.share - a.share);
  }

  // Sets: 0 the tract atlas, 1 the whole-brain trace, 2 thalamus to cortex, 3 extra fibers from the hindbrain to deep structures, 4 the locus coeruleus.
  // f.show: 'none' | 'bundles' | 'whole' | 'thalamus' | 'region' (fibers of what is highlighted) | 'only' (the fiber numbers in f.only).
  // Others: {families:Set, tract, nucleus, ends:Set|null, both, density, color, focus}. f.focus keeps fibers to one partner region (-1 between highlighted ones, null all).
  // Returns how many are drawn, and of how many (and how many of those are extra).
  filterTracts(f) {
    const { tm, parts } = this.d, { npts: N, ntracts: n, bundles, nsets, natlas } = this.meta, NO = 255, idx = this.tIndex, col = this.tColor.image.data, x = f.density ?? 0.5, R = this.meta.regions.length;
    const hid = new Uint8Array(256), sel = new Uint8Array(256), end = new Uint8Array(256), list = []; let total = 0, extra = 0;
    for (const i of this.hidden) hid[i] = 1; for (const i of this.selected) if (i < this.meta.nr) sel[i] = 1; if (f.ends) for (const i of f.ends) end[i] = 1;
    const seen = (i) => !hid[tm[i * 4 + 2]] && !hid[tm[i * 4 + 3]], joins = (i) => tm[i * 4 + 2] !== NO && tm[i * 4 + 3] !== NO;
    const ended = (i) => { if (!f.ends) return true; const a = end[tm[i * 4 + 2]], b = end[tm[i * 4 + 3]]; return f.both && tm[i * 4] !== 2 ? a && b : a || b; };
    const at1 = natlas, at2 = at1 + nsets[1], at3 = at2 + nsets[2], at4 = at3 + nsets[3];
    if (f.show === 'only') { for (const i of f.only) if (seen(i)) list.push(i, NO, 0); total = list.length / 3; } else if (f.show === 'bundles') {
      const on = bundles.map((b) => (f.tract ? tractKey(b) === f.tract : f.families.has(b.split('_')[0]))), ok = (i) => on[tm[i * 4 + 1]] && seen(i) && ended(i), mine = [], more = [];
      for (let i = 0; i < at1; i++) if (ok(i)) mine.push(i); for (let i = at1; i < at2; i++) if (tm[i * 4 + 1] !== NO && ok(i)) more.push(i);
      total = mine.length + more.length; const want = amount(x, f.tract ? Math.max(mine.length, 300) : mine.length || 1, total); // the atlas first, spread evenly over its bundles, then traced fibers that follow them
      if (want < mine.length) { for (const i of mine) if ((i * 0.618034) % 1 <= 2 * x) list.push(i, NO, 0); } else { for (const i of mine) list.push(i, NO, 0); for (let k = 0; k < want - mine.length; k++) list.push(more[k], NO, 0); }
    } else if (f.show === 'whole') { // the first so many of a random order, then narrowed down, so a part keeps its share of the whole
      this.joined ??= (() => { let k = 0; for (let i = at1; i < at2; i++) if (joins(i)) k++; return k; })(); let left = amount(x, 14000, this.joined);
      for (let i = at1; i < at2; i++) if (joins(i) && seen(i)) { if (ended(i)) { total++; if (left > 0) list.push(i, NO, 0); } left--; }
    } else if (f.show === 'thalamus') {
      let left = amount(x, 10000, nsets[2]);
      for (let i = at2; i < at3; i++, left--) if (seen(i) && ended(i) && (f.nucleus < 0 || tm[i * 4 + 1] === f.nucleus)) { total++; if (left > 0) list.push(i, NO, 0); }
    } else if (f.show === 'region') {
      // Every highlighted region or part gets its own allowance, so a small one is not lost next to a large one.
      const parting = this.subs.size > 0, pair = parts?.pair, on = new Uint8Array(1024), key = (i, e) => (parting ? (on[pair[i * 2 + e]] ? pair[i * 2 + e] : 0) : sel[tm[i * 4 + 2 + e]] ? tm[i * 4 + 2 + e] + 1 : 0), have = new Uint32Array(1024), got = new Uint32Array(1024), hits = [];
      for (const i of this.subs) on[i + 1] = 1;
      const hind = !parting && [...this.selected].some((i) => this.meta.regions[i].lobe === 'Hindbrain') && (this.reach === 'deep' || (f.focus >= 0 && f.focus !== null && this.inReach(f.focus, 'deep')));
      const take = (i) => {
        if (!seen(i)) return false; const a = key(i, 0), b = key(i, 1); if (!a && !b) return false;
        const other = a && b && !parting ? -1 : a ? tm[i * 4 + 3] : tm[i * 4 + 2]; if (other === NO || (f.focus !== null && f.focus !== other) || (other < 0 ? this.reach !== 'all' : !this.inReach(other))) return false;
        if (a) have[a]++; if (b && b !== a) have[b]++; hits.push(i, a, b, other < 0 ? tm[i * 4 + 3] : other); total++; return true;
      };
      for (let i = at1; i < at2; i++) if (parting || joins(i)) take(i);
      if (parting) { for (let i = at2; i < at3; i++) take(i); for (let i = at4; i < n; i++) take(i); }
      if (hind) for (let i = at3; i < at4; i++) if (take(i)) extra++;
      const usual = (k) => (parting && this.meta.subs[k - 1].atlas !== 'HCP' ? 500 : parting ? 120 : 500), most = new Uint32Array(1024); for (let k = 0; k < 1024; k++) if (have[k]) most[k] = amount(x, usual(k), have[k]);
      for (let h = 0; h < hits.length; h += 4) { const a = hits[h + 1], b = hits[h + 2]; if (!((a && got[a] < most[a]) || (b && got[b] < most[b]))) continue; if (a) got[a]++; if (b && b !== a) got[b]++; list.push(hits[h], hits[h + 3], a ? 0 : 255); }
    }
    // colors as bytes, worked out once each
    const byte = (c) => c.toArray().map((v) => Math.round(v ** (1 / 2.2) * 255)), C = (c) => byte(new THREE.Color(c));
    const fam = bundles.map((b) => C(BUNDLE_COLORS[b.split('_')[0]])), nuc = this.meta.nuclei.map((_, g) => byte(new THREE.Color().setHSL(((g * 0.381966) + 0.08) % 1, 0.75, 0.62)));
    const lobe = Array.from({ length: R }, (_, i) => byte(this.regionColor(i, 'lobe'))), partner = Array.from({ length: R }, (_, i) => C(LOBE_COLORS[this.meta.regions[i].lobe])), plain = C('#e9eef4'), cut = C('#ff5a5f');
    let o = 0; const shown = Math.min(list.length / 3, MAX_SHOWN);
    for (let k = 0; k < shown; k++) {
      const i = list[k * 3], other = list[k * 3 + 1], [, g, a, b] = [0, tm[i * 4 + 1], tm[i * 4 + 2], tm[i * 4 + 3]], set = tm[i * 4];
      const c = f.color === 'lesion' ? cut : f.show === 'region' ? partner[other] ?? plain : f.show === 'bundles' || set === 0 ? fam[g] : set === 2 ? (f.color === 'cortical target' ? lobe[b] : nuc[g]) : lobe[a < 62 ? a : b] ?? plain;
      col[i * 4] = c[0]; col[i * 4 + 1] = c[1]; col[i * 4 + 2] = c[2]; col[i * 4 + 3] = list[k * 3 + 2]; // the last: which end it grows out of
      for (let j = i * N, e = j + N - 1; j < e; j++) { this.segs[o >> 1] = j; idx[o++] = j; idx[o++] = j + 1; }
    }
    this.few = shown < 60; // a thin nerve of a few fibers would be lost otherwise
    this.tColor.needsUpdate = true; this.version++;
    for (const [a, count] of [[this.tracts.geometry.index, o], [this.ribbons.geometry.attributes.seg, o / 2]]) { a.clearUpdateRanges(); if (count) { a.addUpdateRange(0, count); a.needsUpdate = true; } } // send only the part in use
    this.chosen = shown; this.setLimit(this.limit ?? Infinity);
    this.tractMat.uniforms.uDir.value = f.color === 'direction' ? 1 : 0;
    this.shown = shown; // setWidth, called before each frame, shows the lines or the ribbons
    return { shown, total, extra };
  }

  // kind: 'off' | 'fc' | 'sc'. Draws the strongest links, from the seeds if any.
  updateLinks(kind, seeds, count, ends) {
    this.links.traverse((m) => { m.geometry?.dispose(); m.material?.dispose(); }); this.links.clear();
    if (kind === 'off') return 0;
    const M = this.d[kind], n = this.meta.nr, R = this.meta.regions, e = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (this.hidden.has(i) || this.hidden.has(j) || !(M[i * n + j] > 0)) continue;
      if (seeds.size ? !(seeds.has(i) || seeds.has(j)) : ends && !(ends.has(i) && ends.has(j))) continue;
      e.push([M[i * n + j], i, j]);
    }
    e.sort((a, b) => b[0] - a[0]); e.length = Math.min(e.length, count);
    if (!e.length) return 0;
    const hi = e[0][0], lo = e[e.length - 1][0], nodes = new Set(), mid0 = new THREE.Vector3(0, -18, 8);
    for (const [w, i, j] of e) {
      const k = hi > lo ? (w - lo) / (hi - lo) : 1, a = new THREE.Vector3(...R[i].center), b = new THREE.Vector3(...R[j].center);
      const mid = a.clone().add(b).multiplyScalar(0.5); mid.add(mid.clone().sub(mid0).normalize().multiplyScalar(a.distanceTo(b) * 0.28));
      const g = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 20, 0.35 + 0.9 * k, 6);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color('#4cc9f0').lerp(new THREE.Color('#ffd166'), k), transparent: true, opacity: 0.45 + 0.5 * k }));
      m.renderOrder = 6; m.material.depthTest = false; this.links.add(m); nodes.add(i); nodes.add(j);
    }
    for (const i of nodes) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(seeds.has(i) ? 3.4 : 2, 14, 10), new THREE.MeshBasicMaterial({ color: LOBE_COLORS[R[i].lobe], transparent: true, depthTest: false }));
      m.position.fromArray(R[i].center); m.renderOrder = 7; this.links.add(m);
    }
    return e.length;
  }

  // Region under a ray, skipping whatever is hidden or cut away. With part: the finer part there instead.
  pick(ray, part = false) {
    const local = (h) => this.group.worldToLocal(h.point.clone()), reg = this.d.reg;
    const targets = this.cortex.visible ? [this.cortex, this.deep] : [this.deep];
    const hit = ray.intersectObjects(targets, false).find((h) => !this.hidden.has(reg[h.face.a]) && this.inCuts(local(h)));
    if (part) return hit?.object === this.cortex && this.d.parts ? this.d.parts.mesh[hit.face.a] - 1 : -1;
    return hit ? reg[hit.face.a] : -1;
  }
}
