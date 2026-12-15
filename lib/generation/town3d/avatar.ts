/**
 * Articulated R6-style Roblox avatars: blocky torso, separate arms and legs,
 * beveled head, sculpted hair, layered outfit panels and vector face decals.
 * No floating name tags are drawn above the head.
 */
import {
  bevelBox,
  box,
  circleStroke,
  color,
  disc,
  offset,
  place,
  quad,
  shade,
  sphere,
  stroke,
  trs,
  type Mesh,
  type RGB,
  type Vec3,
} from "./geom";

export const ROLES = [
  { id: "CHILDHOOD_CASUAL", label: "Childhood Casual", hint: "Bright tee, shorts, messy hair" },
  { id: "POPULAR_RICH", label: "Popular / Rich", hint: "Designer jacket, gold chain, sharp hair" },
  { id: "LONELY_STRUGGLING", label: "Lonely / Struggling", hint: "Oversized hoodie, backpack, worn look" },
  { id: "CRUSH", label: "Crush", hint: "Soft hoodie, headphones, long hair" },
] as const;

export type RoleId = (typeof ROLES)[number]["id"];
export type FaceId = "happy" | "neutral" | "sad" | "teary" | "regret";
export type PoseId = "idle" | "walk" | "sit" | "wave" | "lookDown" | "turnAway";

export const FACE_LABELS: Record<FaceId, string> = {
  happy: "Happy Classic Smile",
  neutral: "Neutral Blank Stare",
  sad: "Sad Downturned Mouth",
  teary: "Teary / Heartbroken Eyes",
  regret: "Regretful Look",
};

export type AvatarSpec = {
  /** Base colour from the character picker. */
  color: string;
  /** Existing look id: kid, girl, cop, adult, elder, bully, rich, npc. */
  look: string;
  role: RoleId;
  /** 0..1 selects a skin tone so a crowd does not look cloned. */
  skin?: number;
};

export type AvatarState = {
  pos: Vec3;
  yaw: number;
  pose: PoseId;
  /** Walk cycle and idle time, in seconds. */
  time: number;
  phase?: number;
  face: FaceId;
  headYaw?: number;
  headPitch?: number;
  /** Extra lean, used for turning away and regret. */
  lean?: number;
  scale?: number;
  /** Ranges 0..1: smile fading into regret. */
  regret?: number;
  /** 0..1: looks down at the end of a beat. */
  downcast?: number;
  /** 0..1: lip-sync mouth opening driven by the speaker's voice envelope. */
  mouthOpen?: number;
  /** True while this character is speaking, used for small hand gestures. */
  talking?: boolean;
};

const SKIN: RGB[] = [color("#f4c797"), color("#e2ab7c"), color("#c98d62"), color("#a86c45"), color("#7a4a2e"), color("#f7d9b8")];

type Outfit = {
  shirt: RGB;
  shirt2: RGB;
  pants: RGB;
  shoe: RGB;
  hair: RGB;
  hairStyle: "spiky" | "long" | "ponytail" | "cap" | "neat" | "messy";
  hoodUp: boolean;
  backpack: boolean;
  headphones: boolean;
  chain: boolean;
  varsity: boolean;
};

function outfitFor(spec: AvatarSpec): Outfit {
  const base = color(spec.color);
  if (spec.look === "cop") {
    return { shirt: color("#2f52b8"), shirt2: color("#25408f"), pants: color("#1f2a44"), shoe: color("#12141a"), hair: color("#2b2119"), hairStyle: "cap", hoodUp: false, backpack: false, headphones: false, chain: false, varsity: false };
  }
  switch (spec.role) {
    case "POPULAR_RICH":
      return {
        shirt: color("#1a1a24"),
        shirt2: color("#2b2b3a"),
        pants: color("#12121a"),
        shoe: color("#f0f0f4"),
        hair: color("#3f2d1c"),
        hairStyle: spec.look === "girl" ? "ponytail" : "neat",
        hoodUp: false,
        backpack: false,
        headphones: false,
        chain: true,
        varsity: true,
      };
    case "LONELY_STRUGGLING":
      return {
        shirt: color("#3c4150"),
        shirt2: color("#2f3441"),
        pants: color("#2c2f3a"),
        shoe: color("#3a3a42"),
        hair: color("#2a2018"),
        hairStyle: "messy",
        hoodUp: true,
        backpack: true,
        headphones: false,
        chain: false,
        varsity: false,
      };
    case "CRUSH":
      return {
        shirt: color("#8f6f8c"),
        shirt2: color("#b08fae"),
        pants: color("#3b4c72"),
        shoe: color("#f2f2f5"),
        hair: color("#3a2418"),
        hairStyle: spec.look === "girl" ? "long" : "spiky",
        hoodUp: false,
        backpack: false,
        headphones: true,
        chain: false,
        varsity: false,
      };
    default:
      return {
        shirt: base,
        shirt2: shade(base, 0.82),
        pants: color("#3b5b8c"),
        shoe: color("#f4f4f7"),
        hair: color("#3a2a20"),
        hairStyle: spec.look === "girl" ? "long" : "spiky",
        hoodUp: false,
        backpack: false,
        headphones: false,
        chain: false,
        varsity: false,
      };
  }
}

/* --------------------------------- hair ---------------------------------- */

function hairMesh(style: Outfit["hairStyle"], col: RGB, headY: number): Mesh {
  const out: Mesh = [];
  const top = headY + 0.62;
  switch (style) {
    case "spiky": {
      out.push(...place(bevelBox(1.3, 0.34, 1.3, col, 0.06), trs([0, top - 0.02, 0])));
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const x = Math.cos(a) * 0.36;
        const z = Math.sin(a) * 0.32;
        const spike = place(bevelBox(0.34, 0.6 + (i % 3) * 0.12, 0.34, col, 0.05), trs([x, top + 0.24, z], [Math.cos(a) * 0.32, a, Math.sin(a) * 0.32]));
        out.push(...spike);
      }
      out.push(...place(bevelBox(1.34, 0.42, 0.3, shade(col, 0.92), 0.05), trs([0, headY + 0.36, -0.58])));
      break;
    }
    case "messy": {
      out.push(...place(bevelBox(1.34, 0.4, 1.34, col, 0.08), trs([0, top - 0.04, 0])));
      for (let i = 0; i < 5; i++) {
        const x = -0.45 + i * 0.22;
        out.push(...place(bevelBox(0.26, 0.4 + (i % 2) * 0.18, 0.26, shade(col, 1.03), 0.05), trs([x, top + 0.18, 0.28 - (i % 3) * 0.18], [0.2 * (i % 2 ? 1 : -1), 0, 0.35 * (i % 2 ? 1 : -1)])));
      }
      break;
    }
    case "long": {
      out.push(...place(bevelBox(1.36, 0.44, 1.36, col, 0.08), trs([0, top - 0.06, 0])));
      out.push(...place(bevelBox(0.34, 1.5, 1.32, shade(col, 0.97), 0.06), trs([-0.62, headY - 0.18, 0])));
      out.push(...place(bevelBox(0.34, 1.5, 1.32, shade(col, 0.94), 0.06), trs([0.62, headY - 0.18, 0])));
      out.push(...place(bevelBox(1.3, 1.55, 0.3, col, 0.06), trs([0, headY - 0.16, -0.62])));
      out.push(...place(bevelBox(1.2, 0.3, 0.5, shade(col, 1.05), 0.05), trs([0, headY + 0.38, 0.5])));
      break;
    }
    case "ponytail": {
      out.push(...place(bevelBox(1.34, 0.42, 1.34, col, 0.07), trs([0, top - 0.05, 0])));
      out.push(...place(sphere(0.32, shade(col, 1.03), 10, 7), trs([0, headY + 0.42, -0.66])));
      out.push(...place(bevelBox(0.42, 1.35, 0.36, col, 0.08), trs([0, headY - 0.25, -0.78], [-0.2, 0, 0])));
      out.push(...place(bevelBox(1.3, 0.28, 0.42, shade(col, 1.06), 0.05), trs([0, headY + 0.34, 0.52])));
      break;
    }
    case "cap": {
      out.push(...place(sphere(0.76, col, 12, 6, 0, [1, 0.62, 1]), trs([0, top + 0.04, 0])));
      out.push(...place(bevelBox(1.5, 0.1, 0.8, shade(col, 0.88), 0.03), trs([0, headY + 0.56, 0.62])));
      break;
    }
    default: {
      // neat side part: rounded cap, a swept fringe and short sides
      out.push(...place(bevelBox(1.32, 0.66, 1.3, col, 0.16), trs([0, top - 0.16, 0])));
      out.push(...place(bevelBox(1.3, 0.24, 0.4, shade(col, 1.03), 0.08), trs([0.04, headY + 0.34, 0.48], [0.2, 0, 0.05])));
      out.push(...place(bevelBox(0.22, 0.62, 1.24, shade(col, 0.93), 0.06), trs([-0.62, headY + 0.24, -0.02])));
      out.push(...place(bevelBox(0.22, 0.62, 1.24, shade(col, 0.93), 0.06), trs([0.62, headY + 0.24, -0.02])));
      break;
    }
  }
  return out;
}

/* --------------------------------- face ---------------------------------- */

function eye(cx: number, cy: number, open: number, wide = 0.085): Mesh {
  const h = 0.15 * open;
  if (h < 0.03) return stroke([[cx - wide, cy], [cx + wide, cy]], 0.035, color("#1b1b22"), 0.66);
  return disc(cx, cy, wide * 0.92, h, color("#141419"), 0.66, 12);
}

function faceMesh(face: FaceId): Mesh {
  const out: Mesh = [];
  const ink = color("#15151b");
  const DECAL_Z = 0.66;
  const mouth = (pts: [number, number][], w: number) => stroke(pts, w, ink, DECAL_Z);
  const eyeY = 0.1;
  switch (face) {
    case "happy": {
      out.push(...eye(-0.27, eyeY, 1), ...eye(0.27, eyeY, 1));
      out.push(...mouth([[-0.2, -0.24], [-0.1, -0.32], [0.1, -0.32], [0.2, -0.24]], 0.055));
      out.push(...disc(-0.38, -0.12, 0.09, 0.05, color("#e89b8f"), 0.655, 10), ...disc(0.38, -0.12, 0.09, 0.05, color("#e89b8f"), 0.655, 10));
      break;
    }
    case "neutral": {
      out.push(...eye(-0.27, eyeY, 1), ...eye(0.27, eyeY, 1));
      out.push(...mouth([[-0.14, -0.26], [0.14, -0.26]], 0.045));
      break;
    }
    case "sad": {
      out.push(...eye(-0.27, eyeY - 0.02, 1), ...eye(0.27, eyeY - 0.02, 1));
      out.push(...mouth([[-0.2, -0.3], [-0.1, -0.22], [0.1, -0.22], [0.2, -0.3]], 0.05));
      out.push(...mouth([[-0.36, 0.26], [-0.18, 0.21]], 0.035));
      out.push(...mouth([[0.18, 0.21], [0.36, 0.26]], 0.035));
      break;
    }
    case "teary": {
      out.push(...eye(-0.27, eyeY, 1.1), ...eye(0.27, eyeY, 1.1));
      out.push(...disc(-0.29, eyeY + 0.03, 0.03, 0.035, color("#ffffff"), 0.665, 8), ...disc(0.25, eyeY + 0.03, 0.03, 0.035, color("#ffffff"), 0.665, 8));
      out.push(...disc(-0.27, -0.02, 0.05, 0.11, color("#9fd8ff"), 0.655, 10), ...disc(0.27, -0.02, 0.05, 0.11, color("#9fd8ff"), 0.655, 10));
      out.push(...disc(-0.27, -0.16, 0.028, 0.06, color("#bfe6ff"), 0.657, 8), ...disc(0.27, -0.16, 0.028, 0.06, color("#bfe6ff"), 0.657, 8));
      out.push(...mouth([[-0.18, -0.3], [-0.08, -0.23], [0.08, -0.23], [0.18, -0.3]], 0.045));
      break;
    }
    default: {
      // regret: heavy half-lidded eyes, angled brows, tight frown
      out.push(...eye(-0.27, eyeY - 0.01, 0.55), ...eye(0.27, eyeY - 0.01, 0.55));
      out.push(...mouth([[-0.4, 0.16], [-0.16, 0.27]], 0.04));
      out.push(...mouth([[0.16, 0.27], [0.4, 0.16]], 0.04));
      out.push(...mouth([[-0.15, -0.29], [-0.06, -0.25], [0.06, -0.25], [0.15, -0.29]], 0.045));
      out.push(...disc(-0.44, 0.02, 0.07, 0.1, color("#c78f86"), 0.655, 8), ...disc(0.44, 0.02, 0.07, 0.1, color("#c78f86"), 0.655, 8));
      break;
    }
  }
  return out;
}

/* -------------------------------- outfit --------------------------------- */

function torsoMesh(o: Outfit, role: RoleId): Mesh {
  // Local space: the torso origin is the hip. Centre of the chest is y = 1.
  const out: Mesh = [];
  out.push(...place(bevelBox(2.0, 2.0, 1.0, o.shirt, 0.07), trs([0, 1.0, 0])));
  if (role === "POPULAR_RICH") {
    out.push(...place(bevelBox(0.72, 1.7, 0.06, o.shirt2, 0.03), trs([0, 1.0, 0.52])));
    out.push(...place(box(0.08, 1.7, 0.03, color("#e8c37a"), 0.25), trs([-0.2, 1.05, 0.56])));
    out.push(...place(box(0.08, 1.7, 0.03, color("#e8c37a"), 0.25), trs([0.2, 1.05, 0.56])));
    out.push(...place(box(0.5, 0.16, 0.04, color("#f0d089"), 0.3), trs([0, 1.71, 0.54])));
  } else if (role === "CHILDHOOD_CASUAL") {
    out.push(...place(box(0.9, 0.5, 0.04, shade(o.shirt, 1.14)), trs([0, 1.15, 0.52])));
    out.push(...place(box(1.1, 0.08, 0.03, shade(o.shirt, 0.8)), trs([0, 0.45, 0.52])));
  } else if (role === "CRUSH") {
    out.push(...place(box(0.5, 0.9, 0.03, o.shirt2), trs([0, 0.85, 0.52])));
  } else {
    out.push(...place(box(0.14, 1.5, 0.03, shade(o.shirt, 0.84)), trs([0, 1.0, 0.52])));
    out.push(...place(box(1.1, 0.34, 0.04, shade(o.shirt, 0.92)), trs([0, 0.25, 0.52])));
  }
  if (o.chain) {
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const x = -0.28 + t * 0.56;
      const y = 1.55 - Math.sin(t * Math.PI) * 0.34;
      out.push(...place(box(0.06, 0.06, 0.03, color("#e7c47a"), 0.2), trs([x, y, 0.545])));
    }
  }
  if (o.varsity) {
    out.push(...place(box(0.1, 1.9, 0.05, color("#f4f1ea")), trs([-0.66, 1.0, 0.51])));
    out.push(...place(box(0.1, 1.9, 0.05, color("#f4f1ea")), trs([0.66, 1.0, 0.51])));
  }
  return out;
}

/* -------------------------------- builder -------------------------------- */

type AvatarParts = {
  torso: Mesh;
  pack: Mesh | null;
  legs: Mesh;
  arm: Mesh;
  head: Mesh;
};

/**
 * Local-space geometry for one outfit and face. None of it depends on time,
 * position or pose, so it is built once and shared by every frame that shows
 * this character. The per-frame step only places these parts.
 */
const partsCache = new Map<string, AvatarParts>();
const PARTS_CACHE_MAX = 128;

function avatarParts(spec: AvatarSpec, face: FaceId): AvatarParts {
  const key = `${spec.color}|${spec.look}|${spec.role}|${spec.skin ?? 0.35}|${face}`;
  const hit = partsCache.get(key);
  if (hit) return hit;

  const o = outfitFor(spec);
  const skin = SKIN[Math.floor((spec.skin ?? 0.35) * SKIN.length) % SKIN.length];

  const legs: Mesh = [];
  legs.push(...place(bevelBox(0.86, 1.9, 0.9, o.pants, 0.05), trs([0, -0.95, 0])));
  legs.push(...place(box(0.95, 0.26, 1.15, o.shoe, 0), trs([0, -1.78, 0.12])));
  legs.push(...place(box(0.97, 0.1, 1.17, shade(o.shoe, 0.9)), trs([0, -1.89, 0.12])));

  const torso = torsoMesh(o, spec.role);

  let pack: Mesh | null = null;
  if (o.backpack) {
    pack = [
      ...place(bevelBox(1.15, 1.35, 0.55, color("#3a4a5c"), 0.06), trs([0, 1.15, -0.72])),
      ...place(box(0.9, 0.28, 0.2, color("#2c3a48")), trs([0, 0.6, -0.98])),
    ];
  }

  const arm: Mesh = [];
  arm.push(...place(bevelBox(0.8, 2.0, 0.92, o.shirt, 0.06), trs([0, -1.0, 0])));
  arm.push(...place(bevelBox(0.72, 0.36, 0.84, skin, 0.04), trs([0, -2.08, 0])));
  if (o.varsity) arm.push(...place(box(0.84, 0.5, 0.94, o.shirt2), trs([0, -1.5, 0])));

  const head: Mesh = [];
  head.push(...place(bevelBox(0.46, 0.5, 0.46, skin, 0.04), trs([0, -0.32, 0])));
  head.push(...place(bevelBox(1.28, 1.24, 1.28, skin, 0.1), trs([0, 0, 0])));
  // ears
  head.push(...place(bevelBox(0.12, 0.3, 0.28, shade(skin, 0.95), 0.03), trs([-0.66, 0, 0])));
  head.push(...place(bevelBox(0.12, 0.3, 0.28, shade(skin, 0.95), 0.03), trs([0.66, 0, 0])));
  head.push(...hairMesh(o.hairStyle, o.hair, 0));
  head.push(...faceMesh(face));
  if (o.hoodUp) {
    head.push(...place(bevelBox(1.72, 1.6, 0.4, shade(o.shirt, 0.9), 0.1), trs([0, -0.05, -0.66])));
    head.push(...place(bevelBox(1.7, 0.34, 1.1, shade(o.shirt, 0.94), 0.1), trs([0, 0.66, -0.26])));
    head.push(...place(bevelBox(0.42, 1.5, 1.42, shade(o.shirt, 0.88), 0.08), trs([-0.7, -0.05, -0.2])));
    head.push(...place(bevelBox(0.42, 1.5, 1.42, shade(o.shirt, 0.88), 0.08), trs([0.7, -0.05, -0.2])));
  }
  if (o.headphones) {
    head.push(...place(box(1.42, 0.16, 0.16, color("#22242c")), trs([0, 0.7, 0])));
    head.push(...place(box(0.18, 0.5, 0.18, color("#22242c")), trs([-0.7, 0.46, 0])));
    head.push(...place(box(0.18, 0.5, 0.18, color("#22242c")), trs([0.7, 0.46, 0])));
    head.push(...place(cylinderLike(0.2, 0.16, color("#2f3340")), trs([-0.72, 0.2, 0])));
    head.push(...place(cylinderLike(0.2, 0.16, color("#2f3340")), trs([0.72, 0.2, 0])));
  }

  const parts: AvatarParts = { torso, pack, legs, arm, head };
  if (partsCache.size >= PARTS_CACHE_MAX) {
    const first = partsCache.keys().next().value;
    if (first !== undefined) partsCache.delete(first);
  }
  partsCache.set(key, parts);
  return parts;
}

/** Pre-builds body rigs for a whole cast and its faces, so frames reuse them. */
export function prewarmAvatars(specs: AvatarSpec[], faces: FaceId[] = ["happy", "neutral", "sad", "teary", "regret"]) {
  const seen = new Set<string>();
  for (const spec of specs) {
    const key = `${spec.color}|${spec.look}|${spec.role}|${spec.skin ?? 0.35}`;
    if (seen.has(key)) continue;
    seen.add(key);
    for (const face of faces) avatarParts(spec, face);
  }
}

export function buildAvatar(spec: AvatarSpec, state: AvatarState): Mesh {
  const o = outfitFor(spec);
  const parts = avatarParts(spec, state.face);
  const t = state.time;
  const pose = state.pose;
  const walk = pose === "walk";
  const sit = pose === "sit";
  const phase = state.phase ?? t * 6.2;
  const swing = Math.sin(phase);
  const breath = Math.sin(t * 1.7) * 0.02;
  const lean = state.lean ?? 0;
  const regret = state.regret ?? 0;
  const downcast = (state.downcast ?? 0) + (pose === "lookDown" ? 1 : 0);

  const rootY = sit ? -1.4 : 0;
  const bob = walk ? Math.abs(Math.cos(phase)) * 0.05 : breath * 0.5;
  const out: Mesh = [];

  // legs: pivot at the hip
  const legSwing = sit ? -Math.PI / 2.05 : walk ? swing * 0.55 : 0;
  const legSwingB = sit ? -Math.PI / 2.05 : walk ? -swing * 0.55 : 0;

  const hipY = 1.98 + rootY + bob;
  if (sit) {
    // Sitting: thighs forward, shins down from the curb, shoes on the road.
    for (const side of [-1, 1]) {
      const x = side * 0.48;
      out.push(...place(bevelBox(0.84, 0.52, 1.2, o.pants, 0.05), trs([x, hipY - 0.26, 0.62])));
      out.push(...place(bevelBox(0.8, 1.15, 0.82, o.pants, 0.05), trs([x, hipY - 1.06, 1.02])));
      out.push(...place(box(0.88, 0.24, 1.02, o.shoe), trs([x, hipY - 1.68, 1.18])));
    }
  } else {
    out.push(...place(parts.legs, trs([-0.48, hipY, 0], [legSwing, 0, 0])));
    out.push(...place(parts.legs, trs([0.48, hipY, 0], [legSwingB, 0, 0])));
  }

  // torso leans slightly while walking
  const torsoLean = lean + (walk ? 0.05 : 0) + downcast * 0.05;
  const torsoM = trs([0, hipY, 0], [torsoLean, 0, 0]);
  out.push(...place(parts.torso, torsoM));

  // backpack sits on the back of the torso
  if (parts.pack) {
    out.push(...place(parts.pack, torsoM));
  }

  // arms: pivot at the shoulder
  const shoulderY = 1.74;
  const waveArm = pose === "wave" ? -2.35 + Math.sin(t * 7) * 0.18 : 0;
  const talkGesture = state.talking && !walk ? 0.16 + Math.sin(t * 3.4) * 0.14 : 0;
  const armSwingA = walk ? -swing * 0.5 : Math.sin(t * 1.3) * 0.03;
  const armSwingB = walk ? swing * 0.5 : -Math.sin(t * 1.3) * 0.03 + talkGesture * 0.35;
  const armL = place(parts.arm, trs([-1.42, shoulderY, 0], [armSwingA, 0, 0.06]));
  const armR = place(parts.arm, trs([1.42, shoulderY, 0], [waveArm || armSwingB, 0, waveArm ? -0.35 : -0.06 - (state.talking ? 0.1 : 0)]));
  out.push(...place(armL, torsoM), ...place(armR, torsoM));

  // neck + head
  const headM = trs([0, 2.62, 0], [0, 0, 0]);
  const headTilt = (state.headPitch ?? 0) + downcast * 0.28 + regret * 0.16 + (state.talking ? Math.sin(t * 7.2) * 0.025 : 0);
  const headTurn = (state.headYaw ?? 0) + (pose === "turnAway" ? 0.55 : 0);
  const headGroup = trs([0, 0, 0], [headTilt, headTurn, 0]);
  const mouthOpen = Math.max(0, Math.min(1, state.mouthOpen ?? (state.talking ? 0.3 + 0.12 * Math.max(0, Math.sin(t * 18)) : 0)));
  let headMesh: Mesh = parts.head;
  if (mouthOpen > 0.02) {
    // Cover the static expression mouth with a skin patch, then draw an open jaw.
    const mouthH = 0.07 + mouthOpen * 0.3;
    const skin = SKIN[Math.floor((spec.skin ?? 0.35) * SKIN.length) % SKIN.length];
    const overlay: Mesh = [
      ...place(bevelBox(0.7, 0.44, 0.05, skin, 0.02), trs([0, -0.26, 0.668])),
      ...place(bevelBox(0.34 + mouthOpen * 0.04, mouthH, 0.04, color("#1b1114"), 0.03), trs([0, -0.3, 0.696])),
      ...place(bevelBox(0.22, 0.05, 0.03, color("#f3c8c1"), 0.02), trs([0, -0.3 + mouthH * 0.16, 0.712])),
    ];
    headMesh = [...parts.head, ...overlay];
  }
  out.push(...place(headMesh, mat4Concat(torsoM, headM, headGroup)));

  // soft contact shadow
  const shadow: Mesh = [];
  if (!sit) shadow.push(...disc(0, 0.02, 1.1, 0.6, color("#0b0c14"), 0, 16));
  out.push(...shadow.map((tri) => ({ ...tri, alpha: 0.0 })));

  // World scale: a Roblox avatar is about 5 studs tall. 0.45 keeps people
  // correctly small next to houses, lamps and the road.
  return place(out, trs(state.pos, [0, state.yaw, 0], 0.45 * (state.scale ?? 1)));
}

function cylinderLike(r: number, h: number, c: RGB): Mesh {
  return sphere(r, c, 10, 6, 0, [1, h / (r * 2), 1]);
}

/** Cheap multiply of three matrices without importing another helper name. */
function mat4Concat(a: number[], b: number[], c: number[]): number[] {
  const mul34 = (m: number[], n: number[]) => {
    const out = new Array(16).fill(0);
    for (let r = 0; r < 4; r++) {
      for (let k = 0; k < 4; k++) {
        for (let j = 0; j < 4; j++) out[r * 4 + j] += m[r * 4 + k] * n[k * 4 + j];
      }
    }
    return out;
  };
  return mul34(mul34(a, b), c);
}

/** Waving hand pose used by crowds and the final beat. */
export function waveOffset(mesh: Mesh, amount: number): Mesh {
  return offset(mesh, 0, amount * 0.02, 0);
}

/** A cheap crowd member: no role detail, still a full 3D avatar. */
export function crowdAvatar(spec: AvatarSpec, state: AvatarState): Mesh {
  return buildAvatar({ ...spec, role: spec.role ?? "CHILDHOOD_CASUAL" }, state);
}

void circleStroke;
void quad;
void shade;
