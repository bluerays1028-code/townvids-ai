/**
 * Small 3D toolkit: vectors, matrices, mesh builders.
 * No GPU is used. The frames are rasterized by renderer.ts.
 */

export type Vec3 = [number, number, number];
export type RGB = [number, number, number];
export type Mat4 = number[]; // row-major 4x4

export const v3 = (x = 0, y = 0, z = 0): Vec3 => [x, y, z];
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len = (a: Vec3) => Math.sqrt(dot(a, a));
export function norm(a: Vec3): Vec3 {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const smoothstep = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
export const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/** Deterministic random numbers. Same story always gives the same town. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function mixColor(a: RGB, b: RGB, t: number): RGB {
  const k = clamp(t, 0, 1);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}
export function color(hex: string): RGB {
  const h = hex.replace("#", "");
  const n = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16)];
}
export function shade(c: RGB, k: number): RGB {
  return [clamp(c[0] * k, 0, 255), clamp(c[1] * k, 0, 255), clamp(c[2] * k, 0, 255)];
}

/* ------------------------------- matrices ------------------------------- */

export function identity(): Mat4 {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

export function matMul(a: Mat4, b: Mat4): Mat4 {
  const out = new Array(16).fill(0);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[r * 4 + k] * b[k * 4 + c];
      out[r * 4 + c] = s;
    }
  }
  return out;
}

export function matTranslate(x: number, y: number, z: number): Mat4 {
  const m = identity();
  m[3] = x;
  m[7] = y;
  m[11] = z;
  return m;
}

export function matScale(x: number, y = x, z = x): Mat4 {
  const m = identity();
  m[0] = x;
  m[5] = y;
  m[10] = z;
  return m;
}

export function matRotX(a: number): Mat4 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1];
}
export function matRotY(a: number): Mat4 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1];
}
export function matRotZ(a: number): Mat4 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

/** Translate to `pos`, rotate (X, then Y, then Z), scale. */
export function trs(pos: Vec3, rot: Vec3 = [0, 0, 0], scale: Vec3 | number = 1): Mat4 {
  const s = typeof scale === "number" ? [scale, scale, scale] : scale;
  let m = matTranslate(pos[0], pos[1], pos[2]);
  if (rot[1]) m = matMul(m, matRotY(rot[1]));
  if (rot[0]) m = matMul(m, matRotX(rot[0]));
  if (rot[2]) m = matMul(m, matRotZ(rot[2]));
  if (s[0] !== 1 || s[1] !== 1 || s[2] !== 1) m = matMul(m, matScale(s[0], s[1], s[2]));
  return m;
}

/** Rotation around a pivot point, useful for shoulders, hips and necks. */
export function pivot(px: number, py: number, pz: number, rot: Vec3): Mat4 {
  let m = matTranslate(px, py, pz);
  if (rot[1]) m = matMul(m, matRotY(rot[1]));
  if (rot[0]) m = matMul(m, matRotX(rot[0]));
  if (rot[2]) m = matMul(m, matRotZ(rot[2]));
  return matMul(m, matTranslate(-px, -py, -pz));
}

export function applyMat(m: Mat4, p: Vec3): Vec3 {
  return [
    m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
    m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
    m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
  ];
}

/** Camera view matrix with -Z pointing forward. */
export function lookAt(eye: Vec3, target: Vec3, up: Vec3 = [0, 1, 0]): Mat4 {
  const f = norm(sub(target, eye));
  let r = cross(f, up);
  if (len(r) < 1e-5) r = cross(f, [0, 0, 1]);
  r = norm(r);
  const u = cross(r, f);
  return [
    r[0], r[1], r[2], -dot(r, eye),
    u[0], u[1], u[2], -dot(u, eye),
    -f[0], -f[1], -f[2], dot(f, eye),
    0, 0, 0, 1,
  ];
}

/* --------------------------------- mesh --------------------------------- */

export type Tri = { a: Vec3; b: Vec3; c: Vec3; color: RGB; glow?: number; matte?: boolean; alpha?: number };
export type Mesh = Tri[];

export function tri(a: Vec3, b: Vec3, c: Vec3, col: RGB, glow = 0): Tri {
  return { a, b, c, color: col, glow };
}

/** Quad as two triangles. `double` adds the reverse side (used for cloth and decals). */
export function quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, col: RGB, opts: { glow?: number; double?: boolean } = {}): Mesh {
  const out = [tri(a, b, c, col, opts.glow), tri(a, c, d, col, opts.glow)];
  if (opts.double) out.push(tri(c, b, a, col, opts.glow), tri(d, c, a, col, opts.glow));
  return out;
}

/** Axis aligned box centred on the origin. */
export function box(w: number, h: number, d: number, col: RGB, glow = 0): Mesh {
  return boxAt(0, 0, 0, w, h, d, col, glow);
}

export function boxAt(cx: number, cy: number, cz: number, w: number, h: number, d: number, col: RGB, glow = 0): Mesh {
  const x0 = cx - w / 2, x1 = cx + w / 2;
  const y0 = cy - h / 2, y1 = cy + h / 2;
  const z0 = cz - d / 2, z1 = cz + d / 2;
  const p = (x: number, y: number, z: number): Vec3 => [x, y, z];
  return [
    ...quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), col, { glow }),
    ...quad(p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), col, { glow }),
    ...quad(p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), shade(col, 0.94), { glow }),
    ...quad(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), shade(col, 0.94), { glow }),
    ...quad(p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0), shade(col, 1.06), { glow }),
    ...quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), shade(col, 0.82), { glow }),
  ];
}

/** Box with chamfered edges: the classic soft Roblox block look. */
export function bevelBox(w: number, h: number, d: number, col: RGB, bevel = 0.06, glow = 0): Mesh {
  const hx = w / 2, hy = h / 2, hz = d / 2;
  const b = Math.min(bevel, hx * 0.4, hy * 0.4, hz * 0.4);
  const P = (x: number, y: number, z: number): Vec3 => [x, y, z];
  const out: Mesh = [];
  // six inset faces
  out.push(...quad(P(-hx + b, -hy + b, hz), P(hx - b, -hy + b, hz), P(hx - b, hy - b, hz), P(-hx + b, hy - b, hz), col));
  out.push(...quad(P(hx - b, -hy + b, -hz), P(-hx + b, -hy + b, -hz), P(-hx + b, hy - b, -hz), P(hx - b, hy - b, -hz), shade(col, 0.92)));
  out.push(...quad(P(hx, -hy + b, hz - b), P(hx, -hy + b, -hz + b), P(hx, hy - b, -hz + b), P(hx, hy - b, hz - b), shade(col, 0.95)));
  out.push(...quad(P(-hx, -hy + b, -hz + b), P(-hx, -hy + b, hz - b), P(-hx, hy - b, hz - b), P(-hx, hy - b, -hz + b), shade(col, 0.95)));
  out.push(...quad(P(-hx + b, hy, hz - b), P(hx - b, hy, hz - b), P(hx - b, hy, -hz + b), P(-hx + b, hy, -hz + b), shade(col, 1.07)));
  out.push(...quad(P(-hx + b, -hy, -hz + b), P(hx - b, -hy, -hz + b), P(hx - b, -hy, hz - b), P(-hx + b, -hy, hz - b), shade(col, 0.78)));
  // 12 chamfer strips
  const edgeQuad = (a: Vec3, bb: Vec3, c: Vec3, d: Vec3) => out.push(...quad(a, bb, c, d, shade(col, 0.88)));
  // front (+z) edges
  edgeQuad(P(-hx + b, hy - b, hz), P(hx - b, hy - b, hz), P(hx - b, hy, hz - b), P(-hx + b, hy, hz - b));
  edgeQuad(P(hx - b, -hy + b, hz), P(-hx + b, -hy + b, hz), P(-hx + b, -hy, hz - b), P(hx - b, -hy, hz - b));
  edgeQuad(P(-hx + b, -hy + b, hz), P(-hx + b, hy - b, hz), P(-hx, hy - b, hz - b), P(-hx, -hy + b, hz - b));
  edgeQuad(P(hx - b, hy - b, hz), P(hx - b, -hy + b, hz), P(hx, -hy + b, hz - b), P(hx, hy - b, hz - b));
  // back (-z) edges
  edgeQuad(P(hx - b, hy - b, -hz), P(-hx + b, hy - b, -hz), P(-hx + b, hy, -hz + b), P(hx - b, hy, -hz + b));
  edgeQuad(P(-hx + b, -hy + b, -hz), P(hx - b, -hy + b, -hz), P(hx - b, -hy, -hz + b), P(-hx + b, -hy, -hz + b));
  edgeQuad(P(-hx, hy - b, -hz + b), P(-hx, -hy + b, -hz + b), P(-hx, -hy + b, hz - b), P(-hx, hy - b, hz - b));
  edgeQuad(P(hx, -hy + b, -hz + b), P(hx, hy - b, -hz + b), P(hx, hy - b, hz - b), P(hx, -hy + b, hz - b));
  // top / bottom corner chamfers
  const corners: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [sx, sz] of corners) {
    out.push(
      ...quad(
        P(sx * (hx - b), hy, sz * (hz - b)),
        P(sx * (hx - b), hy, sz * hz),
        P(sx * hx, hy, sz * (hz - b)),
        P(sx * (hx - b), hy, sz * (hz - b)),
        shade(col, 1.0),
      ),
    );
    out.push(
      ...quad(
        P(sx * (hx - b), -hy, sz * hz),
        P(sx * (hx - b), -hy, sz * (hz - b)),
        P(sx * hx, -hy, sz * (hz - b)),
        P(sx * (hx - b), -hy, sz * hz),
        shade(col, 0.8),
      ),
    );
  }
  return out;
}

/** Upright cylinder along Y, centred on the origin. */
export function cylinder(radius: number, height: number, col: RGB, sides = 10, glow = 0, topCol?: RGB): Mesh {
  const out: Mesh = [];
  const hy = height / 2;
  const pts: Vec3[] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    pts.push([Math.cos(a) * radius, 0, Math.sin(a) * radius]);
  }
  for (let i = 0; i < sides; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % sides];
    const k = 0.82 + 0.18 * Math.abs(Math.cos((i / sides) * Math.PI * 2 + 0.6));
    out.push(...quad([p0[0], -hy, p0[2]], [p1[0], -hy, p1[2]], [p1[0], hy, p1[2]], [p0[0], hy, p0[2]], shade(col, k), { glow }));
    out.push(tri([0, hy, 0], [p0[0], hy, p0[2]], [p1[0], hy, p1[2]], topCol ?? shade(col, 1.06), glow));
    out.push(tri([0, -hy, 0], [p1[0], -hy, p1[2]], [p0[0], -hy, p0[2]], shade(col, 0.72), glow));
  }
  return out;
}

/** Low polygon sphere, used for tree crowns, heads and hair. */
export function sphere(radius: number, col: RGB, segments = 12, rings = 8, glow = 0, squash: Vec3 = [1, 1, 1]): Mesh {
  const out: Mesh = [];
  const put = (i: number, j: number): Vec3 => {
    const phi = (i / segments) * Math.PI * 2;
    const theta = (j / rings) * Math.PI;
    return [Math.sin(theta) * Math.cos(phi) * radius * squash[0], Math.cos(theta) * radius * squash[1], Math.sin(theta) * Math.sin(phi) * radius * squash[2]];
  };
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < rings; j++) {
      const a = put(i, j);
      const b = put(i + 1, j);
      const c = put(i + 1, j + 1);
      const d = put(i, j + 1);
      const k = 0.78 + 0.3 * Math.cos((j / rings) * Math.PI - 0.4);
      out.push(...quad(a, b, c, d, shade(col, k), { glow }));
    }
  }
  return out;
}

/** Flat disc facing +Z. Used for eyes, cheeks and soft glow decals. */
export function disc(cx: number, cy: number, rx: number, ry: number, col: RGB, z = 0, sides = 18, glow = 0): Mesh {
  const out: Mesh = [];
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    out.push(
      tri(
        [cx, cy, z],
        [cx + Math.cos(a0) * rx, cy + Math.sin(a0) * ry, z],
        [cx + Math.cos(a1) * rx, cy + Math.sin(a1) * ry, z],
        col,
        glow,
      ),
    );
  }
  return out;
}

/** Thick rounded stroke in the XY plane, for eyebrows and mouths. */
export function stroke(points: [number, number][], width: number, col: RGB, z = 0): Mesh {
  const out: Mesh = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    const dx = x1 - x0;
    const dy = y1 - y0;
    const l = Math.hypot(dx, dy) || 1;
    const nx = (-dy / l) * (width / 2);
    const ny = (dx / l) * (width / 2);
    out.push(...quad([x0 + nx, y0 + ny, z], [x0 - nx, y0 - ny, z], [x1 - nx, y1 - ny, z], [x1 + nx, y1 + ny, z], col));
  }
  return out;
}

export function circleStroke(cx: number, cy: number, r: number, width: number, col: RGB, z = 0, sides = 16): Mesh {
  const out: Mesh = [];
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const p0: Vec3 = [cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, z];
    const p1: Vec3 = [cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, z];
    const p2: Vec3 = [cx + Math.cos(a1) * (r - width), cy + Math.sin(a1) * (r - width), z];
    const p3: Vec3 = [cx + Math.cos(a0) * (r - width), cy + Math.sin(a0) * (r - width), z];
    out.push(...quad(p0, p1, p2, p3, col));
  }
  return out;
}

/** Transform a mesh into another local space. */
export function place(mesh: Mesh, m: Mat4): Mesh {
  return mesh.map((t) => ({ ...t, a: applyMat(m, t.a), b: applyMat(m, t.b), c: applyMat(m, t.c) }));
}

/** Move a mesh without changing its shape. */
export function offset(mesh: Mesh, dx: number, dy: number, dz: number): Mesh {
  return mesh.map((t) => ({
    ...t,
    a: [t.a[0] + dx, t.a[1] + dy, t.a[2] + dz] as Vec3,
    b: [t.b[0] + dx, t.b[1] + dy, t.b[2] + dz] as Vec3,
    c: [t.c[0] + dx, t.c[1] + dy, t.c[2] + dz] as Vec3,
  }));
}

/** Soft elliptical contact shadow on the ground, drawn in the transparent pass. */
export function groundShadow(cx: number, cz: number, rx: number, rz: number, opacity = 0.32): Mesh {
  const out: Mesh = [];
  const col: RGB = [8, 10, 18];
  const sides = 22;
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    out.push({
      ...tri([cx, 0.014, cz], [cx + Math.cos(a0) * rx, 0.014, cz + Math.sin(a0) * rz], [cx + Math.cos(a1) * rx, 0.014, cz + Math.sin(a1) * rz], col),
      alpha: opacity,
      matte: true,
    });
  }
  return out;
}
