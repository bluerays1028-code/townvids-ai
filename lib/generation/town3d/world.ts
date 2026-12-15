/**
 * Low poly "Brookhaven" style town: street, sidewalks, houses, lamps,
 * trees, benches, school lockers and small street props.
 */
import {
  box,
  boxAt,
  bevelBox,
  color,
  cylinder,
  mulberry32,
  place,
  quad,
  shade,
  sphere,
  trs,
  type Mesh,
  type RGB,
  type Vec3,
} from "./geom";

export type TownVariant = "brookhaven" | "downtown" | "school" | "police" | "mansion" | "beach";

export type Town = {
  solid: Mesh;
  /** Emissive points that get a soft bloom: lamp heads, windows, signs. */
  lights: { pos: Vec3; radius: number; color: RGB; strength: number }[];
  lamps: Vec3[];
  variant: TownVariant;
};

type Palette = {
  grass: RGB;
  road: RGB;
  walk: RGB;
  curb: RGB;
  house: RGB[];
  roof: RGB;
  trunk: RGB;
  leaf: RGB[];
  lamp: RGB;
  night: boolean;
};

const DAY: Palette = {
  grass: color("#6f9a5a"),
  road: color("#3b3f4a"),
  walk: color("#b7b1a6"),
  curb: color("#cfc9bd"),
  house: [color("#e8d3b4"), color("#d9b8a6"), color("#bed3d8"), color("#d8cfae"), color("#cbb7d8")],
  roof: color("#7a5140"),
  trunk: color("#6b4a32"),
  leaf: [color("#4f9a4e"), color("#3f8a45"), color("#6aa85a")],
  lamp: color("#cfd6e2"),
  night: false,
};

const NIGHT: Palette = {
  ...DAY,
  grass: color("#2c4231"),
  road: color("#23262e"),
  walk: color("#5b5a5c"),
  curb: color("#6b6862"),
  house: [color("#8e7f74"), color("#7c6c74"), color("#697a86"), color("#847c69"), color("#736782")],
  roof: color("#4a3230"),
  trunk: color("#3e2c22"),
  leaf: [color("#264a2c"), color("#1f3d26"), color("#2e5533")],
  night: true,
};

function windowGlow(night: boolean, lit: boolean): RGB {
  if (!night) return color("#9fc4d8");
  return lit ? color("#ffd38a") : color("#1b2438");
}

/** A gable roof: a triangular prism sitting on top of a house. */
function gableRoof(cx: number, y: number, cz: number, w: number, d: number, h: number, col: RGB): Mesh {
  const hw = w / 2;
  const hd = d / 2;
  const ridgeY = y + h;
  const out: Mesh = [];
  const apexA: Vec3 = [cx, ridgeY, cz - hd];
  const apexB: Vec3 = [cx, ridgeY, cz + hd];
  const left: Vec3[] = [
    [cx - hw, y, cz - hd],
    [cx - hw, y, cz + hd],
  ];
  const right: Vec3[] = [
    [cx + hw, y, cz + hd],
    [cx + hw, y, cz - hd],
  ];
  out.push(...quad(left[0], left[1], apexB, apexA, col));
  out.push(...quad(right[0], right[1], apexA, apexB, shade(col, 0.9)));
  out.push(
    ...quad([cx - hw, y, cz + hd], [cx + hw, y, cz + hd], apexB, apexB, shade(col, 1.02)),
    ...quad([cx + hw, y, cz - hd], [cx - hw, y, cz - hd], apexA, apexA, shade(col, 0.85)),
  );
  return out;
}

function house(cx: number, cz: number, w: number, h: number, d: number, p: Palette, rnd: () => number, lit: boolean): Mesh {
  const body = p.house[Math.floor(rnd() * p.house.length)];
  const out: Mesh = [];
  out.push(...place(bevelBox(w, h, d, body, 0.1), trs([cx, h / 2, cz])));
  out.push(...gableRoof(cx, h, cz, w + 0.5, d + 0.5, h * 0.34, p.roof));
  // windows
  const winW = w * 0.22;
  const winH = h * 0.2;
  const y = h * 0.62;
  for (const dx of [-w * 0.26, w * 0.26]) {
    out.push(...place(box(winW, winH, 0.08, windowGlow(p.night, lit), p.night && lit ? 0.9 : 0), trs([cx + dx, y, cz + d / 2 + 0.02])));
    out.push(...place(box(winW, winH, 0.08, windowGlow(p.night, !lit), p.night && !lit ? 0.7 : 0), trs([cx + dx, y, cz - d / 2 - 0.02])));
    out.push(...quad([cx + dx - winW / 2 - 0.06, y - winH / 2 - 0.06, cz + d / 2 + 0.04], [cx + dx + winW / 2 + 0.06, y - winH / 2 - 0.06, cz + d / 2 + 0.04], [cx + dx + winW / 2 + 0.06, y + winH / 2 + 0.06, cz + d / 2 + 0.04], [cx + dx - winW / 2 - 0.06, y + winH / 2 + 0.06, cz + d / 2 + 0.04], color("#f2ede2")));
  }
  // door + step
  out.push(...place(box(w * 0.16, h * 0.36, 0.1, color("#7c5334")), trs([cx, h * 0.18, cz + d / 2 + 0.03])));
  out.push(...place(box(w * 0.24, 0.14, 0.5, p.walk), trs([cx, 0.07, cz + d / 2 + 0.24])));
  // porch light
  if (p.night) {
    out.push(...place(box(0.12, 0.12, 0.1, color("#ffd9a2"), 1.1), trs([cx + w * 0.14, h * 0.4, cz + d / 2 + 0.08])));
  }
  return out;
}

function streetLamp(x: number, z: number, facing: number, p: Palette): { mesh: Mesh; light: { pos: Vec3; radius: number; color: RGB; strength: number } } {
  const metal = color("#3c4048");
  const h = 7.2;
  const out: Mesh = [];
  out.push(...place(cylinder(0.16, h, metal, 6), trs([x, h / 2, z])));
  out.push(...place(box(0.5, 0.35, 0.5, shade(metal, 0.7)), trs([x, 0.18, z])));
  out.push(...place(box(1.5, 0.16, 0.16, metal), trs([x + facing * 0.72, h - 0.1, z])));
  out.push(...place(box(0.78, 0.2, 0.46, shade(metal, 0.9)), trs([x + facing * 1.4, h - 0.22, z])));
  out.push(...place(box(0.62, 0.1, 0.34, p.night ? color("#ffe6b4") : color("#dfe6f0"), p.night ? 1.4 : 0.15), trs([x + facing * 1.4, h - 0.32, z])));
  if (p.night) out.push(...place(sphere(0.3, color("#ffe9bc"), 6, 4, 1.3), trs([x + facing * 1.4, h - 0.34, z])));
  return {
    mesh: out,
    light: { pos: [x + facing * 1.4, h - 0.4, z], radius: p.night ? 60 : 0, color: color("#ffd9a0"), strength: p.night ? 0.9 : 0 },
  };
}

function tree(x: number, z: number, s: number, p: Palette, rnd: () => number): Mesh {
  // Background prop: low-poly canopy and trunk, enough for the town silhouette.
  const out: Mesh = [];
  out.push(...place(cylinder(0.22 * s, 3.6 * s, p.trunk, 6), trs([x, 1.8 * s, z])));
  const leaf = p.leaf[Math.floor(rnd() * p.leaf.length)];
  out.push(...place(sphere(1.55 * s, leaf, 7, 5, 0, [1.05, 0.85, 1.05]), trs([x, 4.3 * s, z])));
  out.push(...place(sphere(1.1 * s, shade(leaf, 1.12), 6, 4), trs([x + 0.7 * s, 4.9 * s, z - 0.3 * s])));
  out.push(...place(sphere(0.9 * s, shade(leaf, 0.94), 6, 4), trs([x - 0.8 * s, 4.7 * s, z + 0.4 * s])));
  return out;
}

function bench(x: number, z: number, rotY: number, p: Palette): Mesh {
  const wood = color("#8a5f3a");
  const metal = color("#3a3d44");
  const out: Mesh = [];
  out.push(...place(box(3.2, 0.16, 1.0, wood), trs([0, 1.0, 0])));
  out.push(...place(box(3.2, 0.9, 0.14, shade(wood, 1.05)), trs([0, 1.5, -0.45])));
  for (const dx of [-1.3, 1.3]) {
    out.push(...place(box(0.14, 1.0, 0.9, metal), trs([dx, 0.5, 0])));
  }
  return place(out, trs([x, 0.22, z], [0, rotY, 0]));
}

function lockerWall(x0: number, z: number, count: number): Mesh {
  const out: Mesh = [];
  const steel = color("#5c7f8e");
  const h = 3.2;
  for (let i = 0; i < count; i++) {
    const x = x0 + i * 0.94;
    out.push(...place(bevelBox(0.9, h, 0.5, steel, 0.03), trs([x, h / 2 + 0.2, z])));
    out.push(...place(box(0.7, 0.06, 0.04, shade(steel, 0.7)), trs([x, h - 0.3, z + 0.26])));
    out.push(...place(box(0.7, 0.06, 0.04, shade(steel, 0.7)), trs([x, h - 0.45, z + 0.26])));
    out.push(...place(box(0.1, 0.22, 0.06, color("#d8dde4")), trs([x + 0.28, h * 0.55, z + 0.28])));
  }
  return out;
}

function schoolBuilding(p: Palette): Mesh {
  const body = color("#c9b79a");
  const out: Mesh = [];
  out.push(...place(box(56, 11, 10, body), trs([0, 5.5, -22])));
  out.push(...place(box(58, 0.8, 11, color("#8f7f68")), trs([0, 11.2, -22])));
  for (let i = 0; i < 9; i++) {
    const x = -22 + i * 5.4;
    out.push(...place(box(3.4, 3.2, 0.2, windowGlow(p.night, i % 3 !== 0), p.night ? 0.55 : 0), trs([x, 7.2, -16.95])));
    out.push(...place(box(3.4, 3.2, 0.2, windowGlow(p.night, i % 2 === 0), p.night ? 0.5 : 0), trs([x, 3.0, -16.95])));
  }
  out.push(...place(box(9, 5, 0.5, color("#7d6448")), trs([0, 2.5, -16.8])));
  out.push(...place(box(10, 1.2, 1.4, color("#5b4632")), trs([0, 5.4, -16.6])));
  return out;
}

function downtown(p: Palette, rnd: () => number): Mesh {
  const out: Mesh = [];
  for (let i = 0; i < 8; i++) {
    const x = -40 + i * 11;
    const w = 8 + rnd() * 3;
    const h = 12 + rnd() * 16;
    const d = 10;
    const base = color("#4a5162");
    out.push(...place(box(w, h, d, base), trs([x, h / 2, -22])));
    for (let fy = 2; fy < h - 1.5; fy += 3.4) {
      for (let fx = -w / 2 + 1.2; fx < w / 2 - 1; fx += 3.2) {
        out.push(...place(box(1.8, 1.7, 0.15, windowGlow(p.night, rnd() > 0.35), p.night ? 0.5 : 0), trs([x + fx, fy, -16.9])));
      }
    }
  }
  return out;
}

function mansion(p: Palette): Mesh {
  const out: Mesh = [];
  out.push(...place(box(22, 9, 12, color("#efe7d6")), trs([0, 4.5, -24])));
  out.push(...gableRoof(0, 9, -24, 23, 13, 3.4, color("#5c4a44")));
  for (const dx of [-7, -2.4, 2.4, 7]) {
    out.push(...place(cylinder(0.55, 8.6, color("#f7f2e6"), 10), trs([dx, 4.3, -17.6])));
  }
  out.push(...place(box(20, 2.6, 1.0, color("#dfd6c2")), trs([0, 9.6, -17.9])));
  out.push(...place(box(9, 5.4, 0.4, color("#6b4a2e")), trs([0, 2.7, -17.7])));
  for (const dx of [-6.5, 6.5]) {
    out.push(...place(box(4.2, 3.4, 0.2, windowGlow(p.night, true), p.night ? 0.6 : 0), trs([dx, 6.2, -17.75])));
  }
  return out;
}

function policeStation(p: Palette): Mesh {
  const out: Mesh = [];
  out.push(...place(box(26, 8, 10, color("#8d97ab")), trs([0, 4, -21])));
  out.push(...place(box(27, 1.0, 11, color("#6c7688")), trs([0, 8.3, -21])));
  out.push(...place(box(9, 4.4, 0.3, color("#5a6578")), trs([0, 2.2, -15.9])));
  for (let i = 0; i < 5; i++) {
    out.push(...place(box(2.6, 2.4, 0.2, windowGlow(p.night, true), p.night ? 0.5 : 0), trs([-9 + i * 4.5, 5.5, -15.9])));
  }
  out.push(...place(box(10, 1.6, 0.3, color("#1f3b7a"), 0.6), trs([0, 7.0, -15.85])));
  out.push(...place(box(3.0, 3.2, 2.0, color("#e8edf5")), trs([8.5, 1.8, -12])));
  out.push(...place(box(3.1, 0.7, 0.3, color("#2f52b8")), trs([8.5, 2.4, -11.0])));
  return out;
}

function beach(p: Palette): Mesh {
  const out: Mesh = [];
  out.push(...place(box(90, 0.3, 20, color("#e8d6ac")), trs([0, 0.03, 20])));
  out.push(...place(box(90, 0.4, 40, color("#2f7f9c"), 0.1), trs([0, -0.05, 48])));
  for (let i = 0; i < 6; i++) {
    const x = -30 + i * 12;
    out.push(...place(cylinder(0.35, 8, color("#8a6a44"), 8), trs([x, 4, 26], [0, 0, 0.12])));
    out.push(...place(sphere(2.6, color("#3f8f52"), 9, 6, 0, [1.2, 0.5, 1.2]), trs([x + 0.5, 8.2, 26])));
  }
  out.push(...place(box(6, 0.3, 18, color("#a8895e")), trs([24, 0.4, 20])));
  return out;
}

/** Shared town cache: the same street layout is reused across scenes and videos. */
const townCache = new Map<string, Town>();
const TOWN_CACHE_MAX = 16;

export function buildTownCached(opts: { variant: TownVariant; night: boolean; seed: number; rain?: boolean }): Town {
  const key = `${opts.variant}|${opts.night ? 1 : 0}|${opts.rain ? 1 : 0}|${opts.seed}`;
  const hit = townCache.get(key);
  if (hit) {
    townCache.delete(key);
    townCache.set(key, hit);
    return hit;
  }
  const town = buildTown(opts);
  if (townCache.size >= TOWN_CACHE_MAX) {
    const first = townCache.keys().next().value;
    if (first !== undefined) townCache.delete(first);
  }
  townCache.set(key, town);
  return town;
}

/** Pre-builds and caches the town meshes a job will need, before frames start. */
export function prewarmTownCache(keys: { variant: TownVariant; night: boolean; rain: boolean }[]) {
  const seen = new Set<string>();
  for (const k of keys) {
    const id = `${k.variant}|${k.night ? 1 : 0}|${k.rain ? 1 : 0}`;
    if (seen.has(id)) continue;
    seen.add(id);
    buildTownCached({ variant: k.variant, night: k.night, seed: 101, rain: k.rain });
  }
}

export function buildTown(opts: { variant: TownVariant; night: boolean; seed: number; rain?: boolean }): Town {
  const p: Palette = opts.night ? NIGHT : DAY;
  const rnd = mulberry32(opts.seed || 7);
  const solid: Mesh = [];
  const lights: Town["lights"] = [];
  const lamps: Vec3[] = [];

  // grass and far ground
  solid.push(...place(box(140, 0.4, 120, p.grass), trs([0, -0.2, 0])));
  // road + sidewalks
  solid.push(...place(box(140, 0.12, 12.4, p.road), trs([0, 0.06, 0])));
  for (const side of [-1, 1]) {
    const zc = side * 8.4;
    solid.push(...place(box(140, 0.36, 5.2, p.walk), trs([0, 0.18, zc])));
    solid.push(...place(box(140, 0.36, 0.34, p.curb), trs([0, 0.18, side * 5.85])));
    // paving seams (coarse step keeps the background prop triangle count low)
    for (let x = -68; x < 68; x += 4.4) {
      solid.push(...place(box(0.06, 0.02, 4.9, shade(p.walk, 0.9)), trs([x, 0.37, zc])));
    }
    // lawn strips
    solid.push(...place(box(140, 0.34, 7.6, shade(p.grass, 0.92)), trs([0, 0.1, side * 14.6])));
  }
  // lane markings
  for (let x = -66; x < 66; x += 6.4) {
    solid.push(...place(box(2.8, 0.03, 0.22, color("#d9c37a"), 0.05), trs([x, 0.14, 0])));
  }
  // crosswalk
  for (let i = 0; i < 8; i++) {
    solid.push(...place(box(0.6, 0.03, 11, color("#e6e2d8")), trs([22 + i * 1.1, 0.14, 0])));
  }
  // wet sheen stripes
  if (opts.rain) {
    for (const z of [-4, 0.5, 4]) {
      solid.push(...quad([-70, 0.13, z - 0.2], [70, 0.13, z - 0.2], [70, 0.13, z + 0.2], [-70, 0.13, z + 0.2], color("#7d90b8")).map((t) => ({ ...t, alpha: 0.12 })));
    }
  }

  if (opts.variant === "downtown") solid.push(...downtown(p, rnd));
  else if (opts.variant === "school") solid.push(...schoolBuilding(p));
  else if (opts.variant === "mansion") solid.push(...mansion(p));
  else if (opts.variant === "police") solid.push(...policeStation(p));
  else if (opts.variant === "beach") solid.push(...beach(p));

  // houses on both sides
  if (opts.variant === "brookhaven" || opts.variant === "school") {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        if (opts.variant === "school" && side === -1) continue;
        const cx = -26 + i * 13 + (rnd() - 0.5) * 1.6;
        const w = 8.2 + rnd() * 1.8;
        const h = 5.6 + rnd() * 1.6;
        const d = 7.5;
        const cz = side * 20;
        solid.push(...house(cx, cz, w, h, d, p, rnd, rnd() > 0.4));
        // driveway
        solid.push(...place(box(3.4, 0.06, 5.6, shade(p.walk, 0.82)), trs([cx + w * 0.34, 0.34, side * 14.4])));
        // hedge
        solid.push(...place(box(w * 0.9, 0.9, 0.6, p.leaf[0]), trs([cx, 0.75, side * 12.4])));
      }
    }
  }

  if (opts.variant === "school") {
    solid.push(...lockerWall(-7.5, 9.8, 16));
    solid.push(...place(box(16, 0.2, 1.4, color("#8d8a86")), trs([0, 3.5, 9.8])));
  }

  // streetlamps, kept away from the middle of the street where the action is
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const x = -42 + i * 19 + (side > 0 ? 9 : 0);
      const z = side * 9.5;
      const lamp = streetLamp(x, z, -side, p);
      solid.push(...lamp.mesh);
      if (lamp.light.radius > 0) lights.push(lamp.light);
      lamps.push([x - side * 1.4, 6.6, z]);
    }
  }

  // trees
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const x = -30 + i * 11.5 + (side > 0 ? 5.5 : 0);
      solid.push(...tree(x, side * 11.6, 0.95 + rnd() * 0.25, p, rnd));
    }
  }

  // benches face the street
  solid.push(...bench(-4.2, 9.1, Math.PI, p));
  solid.push(...bench(13.5, -9.1, 0, p));
  solid.push(...bench(-16.5, 9.1, Math.PI, p));

  // small props
  solid.push(...place(box(0.5, 0.7, 0.4, color("#4a5568")), trs([6.2, 0.7, -9.4])));
  solid.push(...place(cylinder(0.22, 0.8, color("#c94a3a"), 8), trs([9.6, 0.72, 10.0])));
  solid.push(...place(box(0.3, 2.6, 0.3, color("#4b5563")), trs([-10.5, 1.65, -9.6])));
  solid.push(...place(box(1.1, 0.7, 0.12, color("#e8eef7"), 0.35), trs([-10.5, 3.1, -9.6])));
  solid.push(...place(box(0.34, 1.2, 0.34, color("#3f6f4f")), trs([2.5, 0.95, 10.2])));
  // trash bin
  solid.push(...place(cylinder(0.42, 1.1, color("#3f4652"), 10), trs([-2.6, 0.9, 7.9])));

  return { solid, lights, lamps, variant: opts.variant };
}

/** Streetlamp light pools on the wet ground: soft warm ellipses. */
export function lampPools(lamps: Vec3[], night: boolean): Mesh {
  if (!night) return [];
  const out: Mesh = [];
  for (const [x, , z] of lamps) {
    const cx = x;
    const cz = z;
    for (let i = 0; i < 3; i++) {
      out.push(
        ...quad([cx - 4.2, 0.15, cz - 3.4], [cx + 4.2, 0.15, cz - 3.4], [cx + 4.2, 0.15, cz + 3.4], [cx - 4.2, 0.15, cz + 3.4], color("#3a3222")).map((t) => ({
          ...t,
          alpha: 0.12 * (3 - i),
          matte: true,
        })),
      );
    }
  }
  return out;
}

/** Faint vertical light streaks on the wet asphalt (rain scenes). */
export function wetStreaks(lamps: Vec3[], intensity: number): Mesh {
  const out: Mesh = [];
  for (const [x, , z] of lamps) {
    for (let k = 0; k < 3; k++) {
      const w = 0.5 + k * 0.35;
      out.push(
        ...quad([x - w / 2, 0.16, z - 0.4], [x + w / 2, 0.16, z - 0.4], [x + w / 2, 0.16, z + 9], [x - w / 2, 0.16, z + 9], color("#ffe0a8")).map((t) => ({
          ...t,
          alpha: 0.06 * intensity,
          matte: true,
        })),
      );
    }
  }
  return out;
}

void boxAt;
