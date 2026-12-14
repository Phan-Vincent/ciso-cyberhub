// A small WebGL2 engine for the Hardware Atlas: models built from boxes and cylinders, drawn as a
// lit blueprint (graphite surfaces, blue edges, a fading floor grid). It handles orbit, zoom and
// keyboard control, picking by ID colour, an exploded view, per-part highlight, spinning parts and
// short-lived "packets" for traffic animation. No dependencies; it renders only when something changes.

export type V3 = [number, number, number];
export type Axis = 'x' | 'y' | 'z';
export type Prim =
  | { k: 'box'; p: V3; s: V3; r?: V3; m?: string }
  | { k: 'cyl'; p: V3; r: number; h: number; ax: Axis; seg?: number; m?: string };
export type Part = { id: string; grp?: string; prims: Prim[]; ex?: V3; mat?: string; spin?: { c: V3; ax: Axis; speed: number } };
const key = (p: Part) => p.grp || p.id;
export type Mat = { c: V3; e?: number; edge?: number };
export type Packet = { p: V3; s: number; c: V3 };
export type View = { yaw: number; pitch: number; dist: number; target: V3 };

type M4 = Float32Array;
const m4 = () => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };
function mul(a: M4, b: M4): M4 { const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }
function persp(fov: number, asp: number, n: number, f: number): M4 { const t = 1 / Math.tan(fov / 2), o = new Float32Array(16);
  o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; }
function lookAt(e: V3, t: V3): M4 {
  let zx = e[0] - t[0], zy = e[1] - t[1], zz = e[2] - t[2]; let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
  let xx = zz, xy = 0, xz = -zx; l = Math.hypot(xx, xy, xz) || 1; xx /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx, o = m4();
  o[0] = xx; o[4] = xy; o[8] = xz; o[1] = yx; o[5] = yy; o[9] = yz; o[2] = zx; o[6] = zy; o[10] = zz;
  o[12] = -(xx * e[0] + xy * e[1] + xz * e[2]); o[13] = -(yx * e[0] + yy * e[1] + yz * e[2]); o[14] = -(zx * e[0] + zy * e[1] + zz * e[2]); return o; }
function rotAxis(ax: Axis, a: number, c: V3): M4 { // rotation about an axis through point c
  const o = m4(), s = Math.sin(a), k = Math.cos(a);
  if (ax === 'x') { o[5] = k; o[6] = s; o[9] = -s; o[10] = k; } else if (ax === 'y') { o[0] = k; o[2] = -s; o[8] = s; o[10] = k; } else { o[0] = k; o[1] = s; o[4] = -s; o[5] = k; }
  const t = m4(); t[12] = c[0]; t[13] = c[1]; t[14] = c[2]; const u = m4(); u[12] = -c[0]; u[13] = -c[1]; u[14] = -c[2];
  return mul(t, mul(o, u)); }
const trans = (x: number, y: number, z: number, s = 1): M4 => { const o = m4(); o[0] = o[5] = o[10] = s; o[12] = x; o[13] = y; o[14] = z; return o; };

// rotate a vector by Euler angles (x, then y, then z)
function rot(v: V3, r?: V3): V3 { if (!r) return v; let [x, y, z] = v;
  let s = Math.sin(r[0]), c = Math.cos(r[0]); [y, z] = [y * c - z * s, y * s + z * c];
  s = Math.sin(r[1]); c = Math.cos(r[1]); [x, z] = [x * c + z * s, -x * s + z * c];
  s = Math.sin(r[2]); c = Math.cos(r[2]); [x, y] = [x * c - y * s, x * s + y * c]; return [x, y, z]; }

/** Triangles (pos, normal, colour, emissive) and edge lines for one part. Exported for tests. */
export function buildPart(part: Part, mats: Record<string, Mat>): { tri: number[]; lines: number[]; min: V3; max: V3 } {
  const tri: number[] = [], lines: number[] = []; const min: V3 = [1e9, 1e9, 1e9], max: V3 = [-1e9, -1e9, -1e9];
  const grow = (p: V3) => { for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], p[i]); max[i] = Math.max(max[i], p[i]); } };
  for (const pr of part.prims) {
    const mat = mats[pr.m || part.mat || 'steel'] || { c: [.5, .5, .5] as V3 }; const col = mat.c, em = mat.e || 0, ea = mat.edge ?? 1;
    const face = (a: V3, b: V3, c: V3, n: V3) => { for (const v of [a, b, c]) { tri.push(v[0], v[1], v[2], n[0], n[1], n[2], col[0], col[1], col[2], em); grow(v); } };
    const line = (a: V3, b: V3) => lines.push(a[0], a[1], a[2], ea, b[0], b[1], b[2], ea);
    if (pr.k === 'box') {
      const [w, h, d] = pr.s.map(v => v / 2); const P = (x: number, y: number, z: number): V3 => { const q = rot([x, y, z], pr.r); return [q[0] + pr.p[0], q[1] + pr.p[1], q[2] + pr.p[2]]; };
      const c = [P(-w, -h, -d), P(w, -h, -d), P(w, h, -d), P(-w, h, -d), P(-w, -h, d), P(w, -h, d), P(w, h, d), P(-w, h, d)];
      const F: [number, number, number, number, V3][] = [[0, 3, 2, 1, [0, 0, -1]], [4, 5, 6, 7, [0, 0, 1]], [0, 4, 7, 3, [-1, 0, 0]], [1, 2, 6, 5, [1, 0, 0]], [3, 7, 6, 2, [0, 1, 0]], [0, 1, 5, 4, [0, -1, 0]]];
      for (const [a, b, cc, dd, n] of F) { const nn = rot(n, pr.r); face(c[a], c[b], c[cc], nn); face(c[a], c[cc], c[dd], nn); }
      for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]) line(c[a], c[b]);
    } else {
      const seg = pr.seg || 20, h = pr.h / 2;
      const P = (a: number, t: number, rr = pr.r): V3 => { const u = Math.cos(a) * rr, v = Math.sin(a) * rr;
        const l: V3 = pr.ax === 'y' ? [u, t, v] : pr.ax === 'x' ? [t, u, v] : [u, v, t]; return [l[0] + pr.p[0], l[1] + pr.p[1], l[2] + pr.p[2]]; };
      const N = (a: number): V3 => { const u = Math.cos(a), v = Math.sin(a); return pr.ax === 'y' ? [u, 0, v] : pr.ax === 'x' ? [0, u, v] : [u, v, 0]; };
      const up: V3 = pr.ax === 'y' ? [0, 1, 0] : pr.ax === 'x' ? [1, 0, 0] : [0, 0, 1]; const dn: V3 = [-up[0], -up[1], -up[2]];
      const ctop = P(0, h, 0), cbot = P(0, -h, 0);
      for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2, b = (i + 1) / seg * Math.PI * 2;
        const a0 = P(a, -h), b0 = P(b, -h), a1 = P(a, h), b1 = P(b, h), na = N(a), nb = N(b);
        for (const [v, n] of [[a0, na], [b0, nb], [b1, nb], [a0, na], [b1, nb], [a1, na]] as [V3, V3][]) { tri.push(v[0], v[1], v[2], n[0], n[1], n[2], col[0], col[1], col[2], em); grow(v); }
        face(ctop, b1, a1, up); face(cbot, a0, b0, dn); line(a0, b0); line(a1, b1); }
    }
  }
  return { tri, lines, min, max };
}

const VS = `#version 300 es
in vec3 aP; in vec3 aN; in vec3 aC; in float aE;
uniform mat4 uVP; uniform mat4 uM;
out vec3 vN; out vec3 vC; out float vE; out vec3 vW;
void main(){ vec4 w = uM * vec4(aP,1.0); vW = w.xyz; vN = mat3(uM) * aN; vC = aC; vE = aE; gl_Position = uVP * w; }`;
const FS = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vC; in float vE; in vec3 vW;
uniform vec3 uEye; uniform float uHi; uniform float uAlpha; uniform vec3 uTint; uniform float uUseTint; uniform float uTime; uniform vec3 uAccent;
out vec4 o;
void main(){
  vec3 n = normalize(vN); vec3 v = normalize(uEye - vW);
  vec3 c = mix(vC, uTint, uUseTint);
  vec3 L = normalize(vec3(-0.45, 0.85, -0.35)); vec3 L2 = normalize(vec3(0.6, 0.3, 0.7));
  float d = max(dot(n, L), 0.0) * 0.72 + max(dot(n, L2), 0.0) * 0.22;
  float hemi = mix(0.18, 0.42, n.y * 0.5 + 0.5);
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  vec3 col = c * (hemi + d) + uAccent * rim * (0.22 + 0.6 * uHi);
  col = mix(col, uAccent, uHi * (0.28 + 0.08 * sin(uTime * 4.0)));
  col += c * vE * (0.75 + 0.25 * sin(uTime * 3.0 + vW.x));
  o = vec4(col, uAlpha);
}`;
const LVS = `#version 300 es
in vec3 aP; in float aA; uniform mat4 uVP; uniform mat4 uM; out float vA; out vec3 vW;
void main(){ vec4 w = uM * vec4(aP,1.0); vW = w.xyz; vA = aA; gl_Position = uVP * w; }`;
const LFS = `#version 300 es
precision highp float; in float vA; in vec3 vW; uniform vec4 uCol; uniform float uFade; uniform vec3 uCenter; out vec4 o;
void main(){ float f = uFade > 0.0 ? clamp(1.0 - length(vW.xz - uCenter.xz) / uFade, 0.0, 1.0) : 1.0; o = vec4(uCol.rgb, uCol.a * vA * f * f); }`;
const IFS = `#version 300 es
precision highp float; uniform vec3 uId; out vec4 o; void main(){ o = vec4(uId, 1.0); }`;

type GPU = { tri: WebGLVertexArrayObject; triN: number; lin: WebGLVertexArrayObject; linN: number };
export type EngineOpts = { mats: Record<string, Mat>; view: View; accent?: V3; edge?: [number, number, number, number]; grid?: number; floorY?: number; minDist?: number; maxDist?: number; minPitch?: number; maxPitch?: number };

export class Engine {
  canvas: HTMLCanvasElement; gl: WebGL2RenderingContext; opts: EngineOpts;
  prog: WebGLProgram; lprog: WebGLProgram; iprog: WebGLProgram;
  parts: Part[] = []; gpu = new Map<string, GPU>(); centers = new Map<string, V3>(); boxes = new Map<string, [V3, V3]>();
  view: View; goal: View | null = null; explode = 0; explodeGoal = 0; time = 0; spinning = true; autoRotate = false;
  hidden = new Set<string>(); ghost = new Set<string>(); alert = new Map<string, number>(); selected = ''; hover = ''; packets: Packet[] = [];
  extraLines: GPU | null = null; grid: GPU | null = null; cube: GPU | null = null;
  vp: M4 = m4(); eye: V3 = [0, 0, 0]; w = 1; h = 1; dpr = 1; dirty = true; raf = 0; visible = true; last = 0;
  idFbo: WebGLFramebuffer | null = null; idTex: WebGLTexture | null = null; idDepth: WebGLRenderbuffer | null = null; idSize = [0, 0];
  pickAt: [number, number] | null = null; onPick: (id: string) => void = () => {}; onHover: (id: string) => void = () => {}; onFrame: (dt: number) => void = () => {};
  animate = false; reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(canvas: HTMLCanvasElement, opts: EngineOpts) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: false });
    if (!gl) throw new Error('WebGL2 unavailable');
    this.canvas = canvas; this.gl = gl; this.opts = opts; this.view = { ...opts.view, target: [...opts.view.target] as V3 };
    this.prog = this.program(VS, FS); this.lprog = this.program(LVS, LFS); this.iprog = this.program(VS, IFS);
    this.cube = this.upload(buildPart({ id: '_cube', prims: [{ k: 'box', p: [0, 0, 0], s: [1, 1, 1] }] }, { steel: { c: [1, 1, 1] } }));
    if (opts.grid) this.grid = this.uploadLines(gridLines(opts.grid, opts.floorY || 0));
    this.controls(); new ResizeObserver(() => this.resize()).observe(canvas); this.resize();
    new IntersectionObserver(es => { this.visible = es[0].isIntersecting; if (this.visible) this.kick(); }).observe(canvas);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.kick(); });
  }
  program(vs: string, fs: string): WebGLProgram { const gl = this.gl, p = gl.createProgram()!;
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as [number, string][]) { const sh = gl.createShader(t)!; gl.shaderSource(sh, s); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || 'shader'); gl.attachShader(p, sh); }
    gl.bindAttribLocation(p, 0, 'aP'); gl.bindAttribLocation(p, 1, 'aN'); gl.bindAttribLocation(p, 2, 'aC'); gl.bindAttribLocation(p, 3, 'aE'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link'); return p; }
  upload(b: { tri: number[]; lines: number[] }): GPU { const gl = this.gl;
    const tri = gl.createVertexArray()!; gl.bindVertexArray(tri); const tb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, tb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(b.tri), gl.STATIC_DRAW);
    for (const [i, n, off] of [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 1, 9]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, off * 4); }
    const l = this.uploadLines(b.lines); gl.bindVertexArray(null); return { tri, triN: b.tri.length / 10, lin: l.lin, linN: l.linN }; }
  uploadLines(lines: number[]): GPU { const gl = this.gl; const lin = gl.createVertexArray()!; gl.bindVertexArray(lin);
    const lb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, lb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lines), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);
    gl.bindVertexArray(null); return { tri: lin, triN: 0, lin, linN: lines.length / 4 }; }

  setParts(parts: Part[]) { this.parts = parts; for (const p of parts) { const b = buildPart(p, this.opts.mats); this.gpu.set(p.id, this.upload(b));
    this.boxes.set(p.id, [b.min, b.max]); this.centers.set(p.id, [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2]); } this.kick(); }
  /** Extra static line work (cables, rails) drawn in the edge colour. Each segment: [a, b]. */
  setLines(segs: [V3, V3, number?][]) { const l: number[] = []; for (const [a, b, al] of segs) l.push(a[0], a[1], a[2], al ?? 1, b[0], b[1], b[2], al ?? 1); this.extraLines = this.uploadLines(l); this.kick(); }
  offset(id: string): V3 { const p = this.parts.find(q => q.id === id); const e = p?.ex || [0, 0, 0]; const t = easeIO(this.explode); return [e[0] * t, e[1] * t, e[2] * t]; }
  /** World position of a part's centre, including its exploded offset. */
  where(id: string): V3 { const ps = this.parts.filter(p => key(p) === id); if (!ps.length) return [0, 0, 0];
    const mn: V3 = [1e9, 1e9, 1e9], mx: V3 = [-1e9, -1e9, -1e9]; for (const p of ps) { const [a, b] = this.boxes.get(p.id)!; for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], a[i]); mx[i] = Math.max(mx[i], b[i]); } }
    const o = this.offset(ps[0].id); return [(mn[0] + mx[0]) / 2 + o[0], (mn[1] + mx[1]) / 2 + o[1], (mn[2] + mx[2]) / 2 + o[2]]; }
  /** Where to pin a label: the centre of the part's first shape (its main piece), plus its exploded offset. */
  anchor(id: string): V3 { const p = this.parts.find(q => key(q) === id); const pr = p?.prims[0]; if (!p || !pr) return [0, 0, 0]; const o = this.offset(p.id); return [pr.p[0] + o[0], pr.p[1] + o[1], pr.p[2] + o[2]]; }
  /** Size of a part (or group) bounding box, for framing the camera on it. */
  size(id: string): number { const ps = this.parts.filter(p => key(p) === id); let r = 0; for (const p of ps) { const [a, b] = this.boxes.get(p.id)!; r = Math.max(r, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])); } return r; }
  project(p: V3): [number, number, boolean] { const v = this.vp; const x = v[0] * p[0] + v[4] * p[1] + v[8] * p[2] + v[12], y = v[1] * p[0] + v[5] * p[1] + v[9] * p[2] + v[13], w = v[3] * p[0] + v[7] * p[1] + v[11] * p[2] + v[15];
    return [(x / w * .5 + .5) * this.w, (1 - (y / w * .5 + .5)) * this.h, w > 0]; }
  fly(v: Partial<View>) { this.goal = { ...this.view, ...v, target: (v.target || this.view.target).slice() as V3 }; if (this.reduce) { this.view = this.goal; this.goal = null; } this.kick(); }
  setExplode(t: number, instant = false) { this.explodeGoal = Math.max(0, Math.min(1, t)); if (instant || this.reduce) this.explode = this.explodeGoal; this.kick(); }
  kick() { this.dirty = true; if (!this.raf) this.raf = requestAnimationFrame(t => this.frame(t)); }

  resize() { const r = this.canvas.getBoundingClientRect(); this.dpr = Math.min(devicePixelRatio || 1, 2); this.w = Math.max(1, r.width); this.h = Math.max(1, r.height);
    this.canvas.width = Math.round(this.w * this.dpr); this.canvas.height = Math.round(this.h * this.dpr); this.kick(); }

  controls() { const c = this.canvas; const pts = new Map<number, [number, number]>(); let moved = 0, pinch = 0;
    c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; this.goal = null; this.autoRotate = false; c.dispatchEvent(new CustomEvent('hw-interact')); });
    c.addEventListener('pointermove', e => { const r = c.getBoundingClientRect();
      if (!pts.has(e.pointerId)) { if (e.pointerType === 'mouse') { this.pickAt = [e.clientX - r.left, e.clientY - r.top]; this.kick(); } return; }
      const [px, py] = pts.get(e.pointerId)!; const dx = e.clientX - px, dy = e.clientY - py; pts.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
      if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) this.zoom(pinch / d); pinch = d; return; }
      this.view.yaw -= dx * .0075; this.view.pitch = clamp(this.view.pitch + dy * .006, this.opts.minPitch ?? -.15, this.opts.maxPitch ?? 1.45); this.kick(); });
    const up = (e: PointerEvent) => { const r = c.getBoundingClientRect(); if (pts.size === 1 && moved < 6 && e.type === 'pointerup') { this.pick(e.clientX - r.left, e.clientY - r.top, true); }
      pts.delete(e.pointerId); if (pts.size < 2) pinch = 0; };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', () => { if (this.hover) { this.hover = ''; this.onHover(''); this.kick(); } });
    c.addEventListener('wheel', e => { e.preventDefault(); this.goal = null; this.zoom(Math.exp(e.deltaY * .0012)); }, { passive: false });
    c.addEventListener('keydown', e => { const k = e.key; let h = true;
      if (k === 'ArrowLeft') this.view.yaw += .12; else if (k === 'ArrowRight') this.view.yaw -= .12; else if (k === 'ArrowUp') this.view.pitch = clamp(this.view.pitch + .1, this.opts.minPitch ?? -.15, this.opts.maxPitch ?? 1.45);
      else if (k === 'ArrowDown') this.view.pitch = clamp(this.view.pitch - .1, this.opts.minPitch ?? -.15, this.opts.maxPitch ?? 1.45); else if (k === '+' || k === '=') this.zoom(.88); else if (k === '-' || k === '_') this.zoom(1.14);
      else if (k === 'Home') this.fly(this.opts.view); else h = false; if (h) { e.preventDefault(); this.goal = null; this.kick(); } }); }
  zoom(f: number) { const v = this.goal || this.view; v.dist = clamp(v.dist * f, this.opts.minDist || 20, this.opts.maxDist || 600); this.kick(); }

  pick(x: number, y: number, click: boolean) { const id = this.readId(x, y); if (click) this.onPick(id); else if (id !== this.hover) { this.hover = id; this.onHover(id); } }
  readId(x: number, y: number): string { const gl = this.gl, W = this.canvas.width, H = this.canvas.height;
    if (!this.idFbo || this.idSize[0] !== W || this.idSize[1] !== H) { this.idFbo = this.idFbo || gl.createFramebuffer(); this.idTex = this.idTex || gl.createTexture(); this.idDepth = this.idDepth || gl.createRenderbuffer();
      gl.bindTexture(gl.TEXTURE_2D, this.idTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.idDepth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.idFbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.idTex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.idDepth); this.idSize = [W, H]; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.idFbo); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(this.iprog); gl.uniformMatrix4fv(gl.getUniformLocation(this.iprog, 'uVP'), false, this.vp);
    const uM = gl.getUniformLocation(this.iprog, 'uM'), uId = gl.getUniformLocation(this.iprog, 'uId');
    this.parts.forEach((p, i) => { if (this.hidden.has(key(p)) || this.ghost.has(key(p))) return; const g = this.gpu.get(p.id)!; gl.uniformMatrix4fv(uM, false, this.model(p));
      gl.uniform3f(uId, ((i + 1) & 255) / 255, (((i + 1) >> 8) & 255) / 255, 0); gl.bindVertexArray(g.tri); gl.drawArrays(gl.TRIANGLES, 0, g.triN); });
    const px = new Uint8Array(4); gl.readPixels(Math.round(x * this.dpr), Math.round(H - y * this.dpr), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); const n = px[0] + (px[1] << 8); const hit = n ? this.parts[n - 1] : undefined; return hit ? key(hit) : ''; }

  model(p: Part): M4 { const o = this.offset(p.id); let m = trans(o[0], o[1], o[2]);
    if (p.spin && this.spinning && !this.reduce) m = mul(m, rotAxis(p.spin.ax, this.time * p.spin.speed, p.spin.c)); return m; }

  frame(now: number) { this.raf = 0; const dt = Math.min(.05, this.last ? (now - this.last) / 1000 : .016); this.last = now; this.time += dt;
    let moving = this.animate || (this.spinning && !this.reduce && this.parts.some(p => p.spin)) || this.autoRotate;
    if (this.autoRotate && !this.reduce) this.view.yaw += dt * .18;
    if (this.goal) { const k = 1 - Math.pow(.0015, dt); const g = this.goal, v = this.view; let dy = g.yaw - v.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      v.yaw += dy * k; v.pitch += (g.pitch - v.pitch) * k; v.dist += (g.dist - v.dist) * k; for (let i = 0; i < 3; i++) v.target[i] += (g.target[i] - v.target[i]) * k;
      if (Math.abs(dy) + Math.abs(g.pitch - v.pitch) + Math.abs(g.dist - v.dist) / 50 + Math.hypot(g.target[0] - v.target[0], g.target[1] - v.target[1], g.target[2] - v.target[2]) / 50 < .002) { this.view = { ...g, target: g.target.slice() as V3 }; this.goal = null; }
      moving = true; }
    if (this.explode !== this.explodeGoal) { const s = dt * 1.4; this.explode = Math.abs(this.explodeGoal - this.explode) < s ? this.explodeGoal : this.explode + Math.sign(this.explodeGoal - this.explode) * s; moving = true; }
    this.onFrame(dt);
    if (!this.dirty && !moving) return; this.dirty = false; this.draw();
    if (this.pickAt) { const [x, y] = this.pickAt; this.pickAt = null; this.pick(x, y, false); }
    if ((moving || this.dirty) && this.visible && !document.hidden) this.raf = requestAnimationFrame(t => this.frame(t)); else this.last = 0; }

  draw() { const gl = this.gl, v = this.view; const cp = Math.cos(v.pitch);
    this.eye = [v.target[0] + v.dist * cp * Math.sin(v.yaw), v.target[1] + v.dist * Math.sin(v.pitch), v.target[2] + v.dist * cp * Math.cos(v.yaw)];
    this.vp = mul(persp(.62, this.w / this.h, Math.max(1, v.dist * .05), v.dist * 8), lookAt(this.eye, v.target));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const acc = this.opts.accent || [.302, .616, .902], ed = this.opts.edge || [.55, .72, .95, .34];
    // floor grid
    gl.useProgram(this.lprog); const lu = (n: string) => gl.getUniformLocation(this.lprog, n);
    gl.uniformMatrix4fv(lu('uVP'), false, this.vp); gl.uniformMatrix4fv(lu('uM'), false, m4());
    if (this.grid) { gl.depthMask(false); gl.uniform4f(lu('uCol'), acc[0], acc[1], acc[2], .16); gl.uniform1f(lu('uFade'), this.opts.grid! * .5); gl.uniform3f(lu('uCenter'), 0, 0, 0);
      gl.bindVertexArray(this.grid.lin); gl.drawArrays(gl.LINES, 0, this.grid.linN); gl.depthMask(true); }
    // solids: opaque first, then ghosted parts with depth writes off
    gl.useProgram(this.prog); const u = (n: string) => gl.getUniformLocation(this.prog, n);
    gl.uniformMatrix4fv(u('uVP'), false, this.vp); gl.uniform3f(u('uEye'), ...this.eye); gl.uniform1f(u('uTime'), this.time); gl.uniform3f(u('uAccent'), acc[0], acc[1], acc[2]); gl.uniform1f(u('uUseTint'), 0);
    const solid = (p: Part, alpha: number) => { const g = this.gpu.get(p.id)!; gl.uniformMatrix4fv(u('uM'), false, this.model(p));
      gl.uniform1f(u('uHi'), key(p) === this.selected ? 1 : key(p) === this.hover ? .45 : 0); gl.uniform1f(u('uAlpha'), alpha);
      const al = this.alert.get(key(p)) || 0; gl.uniform3f(u('uTint'), .9, .2, .22); gl.uniform1f(u('uUseTint'), al * (.55 + .2 * Math.sin(this.time * 6))); gl.bindVertexArray(g.tri); gl.drawArrays(gl.TRIANGLES, 0, g.triN); };
    for (const p of this.parts) if (!this.hidden.has(key(p)) && !this.ghost.has(key(p))) solid(p, 1);
    // packets
    gl.uniform1f(u('uUseTint'), 0);
    if (this.packets.length) { gl.uniform1f(u('uUseTint'), 1); gl.uniform1f(u('uHi'), 0); gl.uniform1f(u('uAlpha'), 1); gl.bindVertexArray(this.cube!.tri);
      for (const k of this.packets) { gl.uniform3f(u('uTint'), k.c[0] * 2.2, k.c[1] * 2.2, k.c[2] * 2.2); gl.uniformMatrix4fv(u('uM'), false, trans(k.p[0], k.p[1], k.p[2], k.s)); gl.drawArrays(gl.TRIANGLES, 0, this.cube!.triN); }
      gl.uniform1f(u('uUseTint'), 0); }
    gl.depthMask(false); for (const p of this.parts) if (this.ghost.has(key(p)) && !this.hidden.has(key(p))) solid(p, .16); gl.depthMask(true);
    // edges
    gl.useProgram(this.lprog); gl.uniformMatrix4fv(lu('uVP'), false, this.vp); gl.uniform1f(lu('uFade'), 0);
    for (const p of this.parts) { const k = key(p); if (this.hidden.has(k)) continue; const g = this.gpu.get(p.id)!; const sel = k === this.selected, hov = k === this.hover, gh = this.ghost.has(k);
      gl.uniformMatrix4fv(lu('uM'), false, this.model(p)); if (sel) gl.uniform4f(lu('uCol'), acc[0] * 1.3, acc[1] * 1.3, acc[2] * 1.3, 1); else gl.uniform4f(lu('uCol'), ed[0], ed[1], ed[2], gh ? ed[3] * .7 : hov ? Math.min(1, ed[3] * 2) : ed[3]);
      gl.bindVertexArray(g.lin); gl.drawArrays(gl.LINES, 0, g.linN); }
    if (this.extraLines) { gl.uniformMatrix4fv(lu('uM'), false, m4()); gl.uniform4f(lu('uCol'), acc[0], acc[1], acc[2], .55); gl.bindVertexArray(this.extraLines.lin); gl.drawArrays(gl.LINES, 0, this.extraLines.linN); }
    gl.bindVertexArray(null); }
}

function gridLines(size: number, y: number): number[] { const l: number[] = [], step = size / 40, h = size / 2;
  for (let i = -20; i <= 20; i++) { const a = i % 5 === 0 ? 1 : .45; l.push(i * step, y, -h, a, i * step, y, h, a, -h, y, i * step, a, h, y, i * step, a); } return l; }
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const easeIO = (t: number) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
/** Point along a polyline at fraction t (0..1), by length. */
export function along(pts: V3[], t: number): V3 { let total = 0; const seg: number[] = [];
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); seg.push(d); total += d; }
  let want = clamp(t, 0, 1) * total; for (let i = 0; i < seg.length; i++) { if (want <= seg[i] || i === seg.length - 1) { const f = seg[i] ? Math.min(1, want / seg[i]) : 0, a = pts[i], b = pts[i + 1];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; } want -= seg[i]; } return pts[0]; }
