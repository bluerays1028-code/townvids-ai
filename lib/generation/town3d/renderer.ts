/**
 * CPU rasterizer for the built-in town renderer.
 *
 * The server has no GPU, so the 3D scene is rasterized into a pixel buffer
 * here: perspective camera, depth buffer, sun light, fog, glow sprites,
 * rain, lens flare, colour grading and film grain.
 */
import sharp from "sharp";
import { applyMat, clamp, color, cross, dot, len, lookAt, norm, sub, type Mat4, type RGB, type Tri, type Vec3 } from "./geom";

export type Camera = { eye: Vec3; target: Vec3; up?: Vec3; fov: number; roll?: number };

export type EnvLight = {
  sunDir: Vec3;
  sunColor: RGB;
  ambient: RGB;
  bounce: RGB;
  fog: RGB;
  fogDensity: number;
  skyTop: RGB;
  skyBottom: RGB;
  horizon: RGB;
  /** Screen position of the sun, for flare and sky glow. */
  sunScreen?: { x: number; y: number; strength: number };
  /** Extra darkening of everything (evening, rain). */
  exposure?: number;
};

export type Frame = {
  W: number;
  H: number;
  rgb: Uint8ClampedArray;
  depth: Float32Array;
};

export type Grade = "warm" | "cold" | "neutral";

export function makeFrame(W: number, H: number): Frame {
  return { W, H, rgb: new Uint8ClampedArray(W * H * 3), depth: new Float32Array(W * H) };
}

const NEAR = 0.15;

type Projected = { x: number; y: number; z: number };

function makeProjector(cam: Camera, W: number, H: number): (p: Vec3) => Projected {
  const view: Mat4 = lookAt(cam.eye, cam.target, cam.up ?? [0, 1, 0]);
  const f = H / 2 / Math.tan((cam.fov * Math.PI) / 360);
  const roll = cam.roll ?? 0;
  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);
  const cx = W / 2;
  const cy = H / 2;
  return (p: Vec3) => {
    const v = applyMat(view, p);
    const z = -v[2];
    if (z < 0.0001) return { x: -1e6, y: -1e6, z: -1 };
    let sx = (v[0] / z) * f;
    let sy = (-v[1] / z) * f;
    const rx = sx * cosR - sy * sinR;
    const ry = sx * sinR + sy * cosR;
    sx = rx;
    sy = ry;
    return { x: cx + sx, y: cy + sy, z };
  };
}

export function projectPoint(cam: Camera, W: number, H: number, p: Vec3) {
  return makeProjector(cam, W, H)(p);
}

export function beginFrame(frame: Frame, cam: Camera, env: EnvLight) {
  const { W, H, rgb, depth } = frame;
  depth.fill(0);
  const expo = env.exposure ?? 1;
  const row = new Uint8ClampedArray(W * 3);
  for (let y = 0; y < H; y++) {
    const t = y / (H - 1);
    const k = Math.pow(t, 0.85);
    const hz = Math.exp(-Math.pow((t - 0.52) / 0.26, 2)) * 0.47;
    const r = clamp((env.skyTop[0] + (env.skyBottom[0] - env.skyTop[0]) * k + env.horizon[0] * hz) * expo, 0, 255);
    const g = clamp((env.skyTop[1] + (env.skyBottom[1] - env.skyTop[1]) * k + env.horizon[1] * hz) * expo, 0, 255);
    const b = clamp((env.skyTop[2] + (env.skyBottom[2] - env.skyTop[2]) * k + env.horizon[2] * hz) * expo, 0, 255);
    for (let x = 0; x < W; x++) {
      const i = x * 3;
      row[i] = r;
      row[i + 1] = g;
      row[i + 2] = b;
    }
    rgb.set(row, y * W * 3);
  }
  const sun = env.sunScreen;
  if (sun && sun.strength > 0) {
    addGlowAt(frame, sun.x, sun.y, W * 0.34, [86, 66, 40], 0.9 * sun.strength);
    addGlowAt(frame, sun.x, sun.y, W * 0.055, [150, 122, 74], 1.1 * sun.strength);
  }
}

function shadeTri(t: Tri, env: EnvLight): { c: RGB; alpha: number } {
  const n = norm(cross(sub(t.b, t.a), sub(t.c, t.a)));
  const sun = norm(env.sunDir);
  const ndl = Math.max(0, Math.abs(dot(n, sun)));
  const amb = env.ambient;
  const bounce = Math.max(0, -n[1]) * 0.26;
  const lit = 0.3 + 0.85 * Math.pow(ndl, 0.8);
  const c: RGB = [
    t.color[0] * (lit * 0.72 + (amb[0] / 255) * 0.34 + bounce) + env.sunColor[0] * ndl * 0.16,
    t.color[1] * (lit * 0.72 + (amb[1] / 255) * 0.34 + bounce) + env.sunColor[1] * ndl * 0.15,
    t.color[2] * (lit * 0.72 + (amb[2] / 255) * 0.34 + bounce) + env.sunColor[2] * ndl * 0.12,
  ];
  const glow = t.glow ?? 0;
  if (glow > 0) {
    c[0] += t.color[0] * glow;
    c[1] += t.color[1] * glow;
    c[2] += t.color[2] * glow;
  }
  return { c, alpha: t.alpha ?? 1 };
}

/** Draw the scene. Triangles are clipped against the near plane in view space. */

// Lit colour cache: a static mesh (the town) keeps the same shading while the
// light stays the same, so the per-triangle lighting math runs only once.
const shadeCache = new WeakMap<Tri[], { key: string; colors: Float32Array }>();

export function drawTris(frame: Frame, cam: Camera, tris: Tri[], env: EnvLight, transparent = false) {
  const { W, H, rgb, depth } = frame;
  const view = lookAt(cam.eye, cam.target, cam.up ?? [0, 1, 0]);
  const f = H / 2 / Math.tan((cam.fov * Math.PI) / 360);
  const roll = cam.roll ?? 0;
  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);
  const cx = W / 2;
  const cy = H / 2;
  const fog = env.fog;
  const fogDensity = env.fogDensity;
  const eye = cam.eye;
  const NEARZ = -NEAR;

  // Screen space positions of a clipped polygon, 4 points max.
  const px = [0, 0, 0, 0];
  const py = [0, 0, 0, 0];
  const pz = [0, 0, 0, 0];
  const vx = [0, 0, 0];
  const vy = [0, 0, 0];
  const vz = [0, 0, 0];
  const clipX: number[] = [];
  const clipY: number[] = [];
  const clipZ: number[] = [];

  const shadeKey = `${env.sunDir.join()}|${env.sunColor.join()}|${env.ambient.join()}|${env.bounce.join()}`;
  let shade = shadeCache.get(tris);
  if (!shade || shade.key !== shadeKey || shade.colors.length !== tris.length * 3) {
    shade = { key: shadeKey, colors: new Float32Array(tris.length * 3).fill(NaN) };
    shadeCache.set(tris, shade);
  }
  const shadeColors = shade.colors;

  for (let ti = 0; ti < tris.length; ti++) {
    const raw = tris[ti];
    if ((raw.alpha ?? 1) >= 0.999 && transparent) continue;
    if ((raw.alpha ?? 1) < 0.999 && !transparent) continue;
    if (!transparent) {
      const n = cross(sub(raw.b, raw.a), sub(raw.c, raw.a));
      if (dot(n, sub(eye, raw.a)) <= 0) continue;
    }
    const world0 = raw.a, world1 = raw.b, world2 = raw.c;
    const w0 = applyMat(view, world0);
    const w1 = applyMat(view, world1);
    const w2 = applyMat(view, world2);

    // Fast path: everything in front of the camera.
    let count = 0;
    let clipped = false;
    if (w0[2] <= NEARZ && w1[2] <= NEARZ && w2[2] <= NEARZ) {
      vx[0] = w0[0]; vy[0] = w0[1]; vz[0] = w0[2];
      vx[1] = w1[0]; vy[1] = w1[1]; vz[1] = w1[2];
      vx[2] = w2[0]; vy[2] = w2[1]; vz[2] = w2[2];
      count = 3;
    } else {
      // Sutherland-Hodgman clip against z = -NEAR
      clipped = true;
      clipX.length = 0;
      clipY.length = 0;
      clipZ.length = 0;
      const inA = w0[2] <= NEARZ, inB = w1[2] <= NEARZ, inC = w2[2] <= NEARZ;
      if (!inA && !inB && !inC) continue;
      const src = [w0, w1, w2];
      for (let i = 0; i < 3; i++) {
        const a = src[i];
        const b = src[(i + 1) % 3];
        const aIn = a[2] <= NEARZ;
        const bIn = b[2] <= NEARZ;
        if (aIn) {
          clipX.push(a[0]);
          clipY.push(a[1]);
          clipZ.push(a[2]);
        }
        if (aIn !== bIn) {
          const t = (NEARZ - a[2]) / (b[2] - a[2]);
          clipX.push(a[0] + (b[0] - a[0]) * t);
          clipY.push(a[1] + (b[1] - a[1]) * t);
          clipZ.push(NEARZ);
        }
      }
      count = clipX.length;
      if (count < 3) continue;
    }

    const projectVert = (i: number) => {
      const z = -vz[i];
      let sx = (vx[i] / z) * f;
      let sy = (-vy[i] / z) * f;
      const rx = sx * cosR - sy * sinR;
      const ry = sx * sinR + sy * cosR;
      sx = rx;
      sy = ry;
      px[i] = cx + sx;
      py[i] = cy + sy;
      pz[i] = z;
    };
    if (clipped) {
      for (let i = 0; i < count; i++) {
        vx[i] = clipX[i];
        vy[i] = clipY[i];
        vz[i] = clipZ[i];
      }
    }
    for (let i = 0; i < count; i++) projectVert(i);

    const sIdx = ti * 3;
    let cr = shadeColors[sIdx];
    let cg = shadeColors[sIdx + 1];
    let cb = shadeColors[sIdx + 2];
    if (Number.isNaN(cr)) {
      const { c } = shadeTri(raw, env);
      cr = c[0]; cg = c[1]; cb = c[2];
      shadeColors[sIdx] = cr; shadeColors[sIdx + 1] = cg; shadeColors[sIdx + 2] = cb;
    }
    const c = [cr, cg, cb];
    const baseAlpha = raw.alpha ?? 1;
    const extraTri = count === 4;

    for (let t = 0; t < (extraTri ? 2 : 1); t++) {
      const i0 = 0;
      const i1 = t === 0 ? 1 : 2;
      const i2 = t === 0 ? 2 : 3;
      const x0 = px[i0], y0 = py[i0], z0 = pz[i0];
      const x1 = px[i1], y1 = py[i1], z1 = pz[i1];
      const x2 = px[i2], y2 = py[i2], z2 = pz[i2];
      const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
      const maxX = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
      const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
      const maxY = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
      if (minX > maxX || minY > maxY) continue;
      const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      if (Math.abs(area) < 1e-6) continue;

      const avgZ = (z0 + z1 + z2) / 3;
      const fogF = 1 - Math.exp(-fogDensity * avgZ * 0.022);
      const fr = c[0] + (fog[0] - c[0]) * fogF;
      const fg = c[1] + (fog[1] - c[1]) * fogF;
      const fb = c[2] + (fog[2] - c[2]) * fogF;
      const invArea = 1 / area;
      const inv0 = 1 / z0, inv1 = 1 / z1, inv2 = 1 / z2;
      const e0dx = y1 - y2, e0dy = x2 - x1;
      const e1dx = y2 - y0, e1dy = x0 - x2;
      const e2dx = y0 - y1, e2dy = x1 - x0;
      const px0 = minX + 0.5;
      const py0 = minY + 0.5;
      let w0e = (x2 - x1) * (py0 - y1) - (y2 - y1) * (px0 - x1);
      let w1e = (x0 - x2) * (py0 - y2) - (y0 - y2) * (px0 - x2);
      let w2e = (x1 - x0) * (py0 - y0) - (y1 - y0) * (px0 - x0);
      const insideNeg = area < 0;

      for (let y = minY; y <= maxY; y++) {
        let a0 = w0e, a1 = w1e, a2 = w2e;
        const rowOff = y * W;
        for (let x = minX; x <= maxX; x++) {
          if (insideNeg ? a0 > 0 || a1 > 0 || a2 > 0 : a0 < 0 || a1 < 0 || a2 < 0) {
            a0 += e0dx; a1 += e1dx; a2 += e2dx;
            continue;
          }
          const idx = rowOff + x;
          const iz = (a0 * inv0 + a1 * inv1 + a2 * inv2) * invArea;
          const z = 1 / iz;
          if (depth[idx] > 0 && z >= depth[idx]) {
            a0 += e0dx; a1 += e1dx; a2 += e2dx;
            continue;
          }
          if (!transparent) depth[idx] = z;
          const o = idx * 3;
          if (baseAlpha < 0.999) {
            const a = baseAlpha;
            rgb[o] = rgb[o] * (1 - a) + fr * a;
            rgb[o + 1] = rgb[o + 1] * (1 - a) + fg * a;
            rgb[o + 2] = rgb[o + 2] * (1 - a) + fb * a;
          } else {
            rgb[o] = fr;
            rgb[o + 1] = fg;
            rgb[o + 2] = fb;
          }
          a0 += e0dx; a1 += e1dx; a2 += e2dx;
        }
        w0e += e0dy; w1e += e1dy; w2e += e2dy;
      }
    }
  }
}

/** Additive glow sprite, used for streetlamps, windows and the lens flare. */
export function drawGlow(frame: Frame, cam: Camera, world: Vec3, radiusPx: number, col: RGB, strength: number, opts: { depthTest?: boolean } = {}) {
  const p = projectPoint(cam, frame.W, frame.H, world);
  if (p.z < NEAR) return;
  addGlowAt(frame, p.x, p.y, radiusPx, col, strength);
  void opts;
}

export function addGlowAt(frame: Frame, cx: number, cy: number, radius: number, col: RGB, strength: number) {
  const { W, H, rgb } = frame;
  const r = Math.max(2, radius);
  const minX = Math.max(0, Math.floor(cx - r * 2.4));
  const maxX = Math.min(W - 1, Math.ceil(cx + r * 2.4));
  const minY = Math.max(0, Math.floor(cy - r * 2.4));
  const maxY = Math.min(H - 1, Math.ceil(cy + r * 2.4));
  const invR = 1 / r;
  for (let y = minY; y <= maxY; y++) {
    const dy = (y - cy) * invR;
    const dy2 = dy * dy;
    for (let x = minX; x <= maxX; x++) {
      const dx = (x - cx) * invR;
      const d2 = dx * dx + dy2;
      if (d2 > 6) continue;
      const a = GLOW_LUT[(d2 * 256) | 0] * strength;
      if (a < 0.003) continue;
      const o = (y * W + x) * 3;
      rgb[o] = rgb[o] + col[0] * a;
      rgb[o + 1] = rgb[o + 1] + col[1] * a;
      rgb[o + 2] = rgb[o + 2] + col[2] * a;
    }
  }
}

/** Falloff table for the glow sprites: exp(-d2 * 1.9), d2 in steps of 1/256 up to 6. */
const GLOW_LUT = new Float32Array(6 * 256 + 2);
for (let i = 0; i < GLOW_LUT.length; i++) GLOW_LUT[i] = Math.exp(-(i / 256) * 1.9);

/**
 * Rain: particles are seeded once and fall in a box around the camera.
 * Each drop is a short screen-space streak.
 */
export function drawRain(frame: Frame, cam: Camera, opts: { time: number; density: number; wind?: number; intensity?: number }) {
  const { W, H, rgb } = frame;
  const count = Math.round(opts.density);
  if (count <= 0) return;
  const project = makeProjector(cam, W, H);
  const wind = opts.wind ?? 0.16;
  const intensity = opts.intensity ?? 1;
  const local = norm(sub(cam.target, cam.eye));
  const right = norm(cross(local, [0, 1, 0]));
  for (let i = 0; i < count; i++) {
    const s = (i * 0.6180339887) % 1;
    const s2 = (i * 0.7548776662) % 1;
    const spanX = 26;
    const spanZ = 26;
    const px = cam.eye[0] + (s - 0.5) * spanX + right[0] * (s2 - 0.5) * 6;
    const pz = cam.eye[2] + (s2 - 0.5) * spanZ + right[2] * (s2 - 0.5) * 6;
    const fall = (opts.time * (11 + s * 5) + i * 3.37) % 14;
    const py = 9 - fall;
    const a = project([px, py, pz]);
    const b = project([px - wind * 1.4, py + 0.85, pz]);
    if (a.z < NEAR || b.z < NEAR) continue;
    const dist = a.z;
    const fade = clamp(1.25 - dist / 26, 0, 1) * intensity;
    if (fade <= 0.02) continue;
    drawLine(rgb, W, H, a.x, a.y, b.x, b.y, [190, 205, 230], 0.38 * fade);
  }
}

function drawLine(rgb: Uint8ClampedArray, W: number, H: number, x0: number, y0: number, x1: number, y1: number, col: RGB, alpha: number) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
  if (steps > 400) return;
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(x0 + (dx * i) / steps);
    const y = Math.round(y0 + (dy * i) / steps);
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const o = (y * W + x) * 3;
    rgb[o] = rgb[o] * (1 - alpha) + col[0] * alpha;
    rgb[o + 1] = rgb[o + 1] * (1 - alpha) + col[1] * alpha;
    rgb[o + 2] = rgb[o + 2] * (1 - alpha) + col[2] * alpha;
  }
}

export type PostOptions = {
  grade: Grade;
  vignette?: number;
  grain?: number;
  /** Depth (in world units) of the focal plane. Far pixels soften a little. */
  focus?: number | null;
  dof?: number;
  fade?: number;
  lift?: number;
  /** Fast mode: skip depth-of-field blur and film grain. */
  fast?: boolean;
};

/** Vignette lookup table, built once per output size. */
const vignetteCache = new Map<string, Float32Array>();
function vignetteLut(W: number, H: number, vig: number): Float32Array {
  const key = `${W}x${H}x${vig}`;
  const hit = vignetteCache.get(key);
  if (hit) return hit;
  const lut = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const ny = (y - H * 0.5) / (H * 0.5);
    for (let x = 0; x < W; x++) {
      const nx = (x - W * 0.5) / (W * 0.5);
      const vd = nx * nx * 0.85 + ny * ny * 0.62;
      lut[y * W + x] = 1 - vig * Math.pow(vd, 1.5) * 0.9;
    }
  }
  if (vignetteCache.size > 4) vignetteCache.clear();
  vignetteCache.set(key, lut);
  return lut;
}

/** Colour grading, shallow focus softness, vignette and grain in one pass. */
export function postProcess(frame: Frame, opts: PostOptions) {
  const { W, H, rgb, depth } = frame;
  const grade = opts.grade;
  const warm = grade === "warm";
  const cold = grade === "cold";
  const grain = opts.grain ?? 4;
  const fade = opts.fade ?? 1;
  const lift = opts.lift ?? 0;
  const focus = opts.focus ?? null;
  const dof = opts.dof ?? 0;
  const lut = vignetteLut(W, H, opts.vignette ?? 0.5);
  // Saturation + channel offset that express the grade.
  let sr = 1.03, sg = 1.03, sb = 1.03, ar = 0, ag = 0, ab = 0;
  if (warm) {
    sr = 1.17; sg = 1.045; sb = 0.94; ar = 5; ag = 1; ab = -3;
  } else if (cold) {
    sr = 0.6; sg = 0.66; sb = 0.78; ar = -8; ag = 0; ab = 17;
  }
  // Fast mode skips the expensive depth-of-field blur pass and film grain.
  const fast = Boolean(opts.fast);
  const dofOn = !fast && dof > 0 && Boolean(focus);
  const grainOn = !fast && grain > 0;
  const src = dofOn ? Uint8ClampedArray.from(rgb) : rgb;
  const ox = Math.max(1, Math.round(W / 360));
  const oy = Math.max(1, Math.round(H / 540));

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    for (let x = 0; x < W; x++) {
      const i = rowOff + x;
      const s = i * 3;
      let r = src[s];
      let g = src[s + 1];
      let b = src[s + 2];
      if (dofOn && focus) {
        const z = depth[i];
        const far = Math.min(1, Math.max(0, (z - focus) / 10)) * dof;
        if (far > 0.02) {
          const x2 = x + ox < W ? x + ox : W - 1;
          const x3 = x - ox > 0 ? x - ox : 0;
          const y2 = y + oy < H ? y + oy : H - 1;
          const y3 = y - oy > 0 ? y - oy : 0;
          const i2 = (y * W + x2) * 3;
          const i3 = (y * W + x3) * 3;
          const i4 = (y2 * W + x) * 3;
          const i5 = (y3 * W + x) * 3;
          const mix = far * 0.85;
          r += ((src[i2] + src[i3] + src[i4] + src[i5]) * 0.25 - r) * mix;
          g += ((src[i2 + 1] + src[i3 + 1] + src[i4 + 1] + src[i5 + 1]) * 0.25 - g) * mix;
          b += ((src[i2 + 2] + src[i3 + 2] + src[i4 + 2] + src[i5 + 2]) * 0.25 - b) * mix;
        }
      }
      const lum = r * 0.299 + g * 0.587 + b * 0.114;
      r = lum + (r - lum) * sr + ar;
      g = lum + (g - lum) * sg + ag;
      b = lum + (b - lum) * sb + ab;
      const vk = lut[i];
      r *= vk;
      g *= vk;
      b *= vk;
      if (grainOn) {
        let hsh = (x * 374761393 + y * 668265263) | 0;
        hsh = (hsh ^ (hsh >>> 13)) * 1274126177;
        const n = (((hsh ^ (hsh >>> 16)) & 255) / 255 - 0.5) * grain;
        r += n;
        g += n;
        b += n;
      }
      rgb[s] = (r + lift) * fade;
      rgb[s + 1] = (g + lift) * fade;
      rgb[s + 2] = (b + lift) * fade;
    }
  }
}

export async function writeJpeg(frame: Frame, outPath: string, quality = 92) {
  await sharp(Buffer.from(frame.rgb.buffer, frame.rgb.byteOffset, frame.rgb.length), {
    raw: { width: frame.W, height: frame.H, channels: 3 },
  })
    .jpeg({ quality, chromaSubsampling: "4:2:0" })
    .toFile(outPath);
}

const C = {
  gold: color("#ffd9a0"),
  blueNight: color("#8fb6ff"),
};

export const PALETTE = {
  sunset: {
    sunColor: C.gold,
    ambient: color("#6b5f70"),
    bounce: color("#3a2c34"),
    fog: color("#f0a878"),
    skyTop: color("#2c3f78"),
    skyBottom: color("#ffc48a"),
    horizon: color("#ffb06a"),
  },
  golden: {
    sunColor: color("#ffe1b0"),
    ambient: color("#7a6a6c"),
    bounce: color("#493a38"),
    fog: color("#f6c090"),
    skyTop: color("#3a4f8c"),
    skyBottom: color("#ffdca8"),
    horizon: color("#ffc98c"),
  },
  nightRain: {
    sunColor: color("#8fa8d8"),
    ambient: color("#3a4a68"),
    bounce: color("#1a2233"),
    fog: color("#2a3a52"),
    skyTop: color("#070c18"),
    skyBottom: color("#1d2c42"),
    horizon: color("#2a3c58"),
  },
  night: {
    sunColor: C.blueNight,
    ambient: color("#42506e"),
    bounce: color("#1c2438"),
    fog: color("#243348"),
    skyTop: color("#050912"),
    skyBottom: color("#16233a"),
    horizon: color("#22314a"),
  },
} as const;

export function fogColorOf(c: RGB) {
  return c;
}

void len;
