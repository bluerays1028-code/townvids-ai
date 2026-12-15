/**
 * Shot design for the "In This Town" edit.
 * Each story beat gets its own camera move, weather, grade and acting notes.
 */
import type { Camera } from "./renderer";
import type { Grade } from "./renderer";
import { clamp, lerp, mulberry32, smoothstep, type RGB, type Vec3 } from "./geom";
import type { AvatarSpec, AvatarState, FaceId, RoleId } from "./avatar";
import type { TownVariant } from "./world";

export type CameraPresetId =
  | "FLASHBACK_ORBIT"
  | "BETRAYAL_OVER_SHOULDER"
  | "LONELY_CURB_DOLLY"
  | "PARALLEL_SPLIT_WALK"
  | "FINAL_REGRET_CLOSEUP"
  | "WIDE"
  | "CLOSE"
  | "PAN_LEFT"
  | "PAN_RIGHT"
  | "ZOOM";

export const CAMERA_PRESETS: { id: CameraPresetId; label: string; hint: string }[] = [
  { id: "FLASHBACK_ORBIT", label: "Flashback Orbit", hint: "Golden hour 360° orbit around two friends" },
  { id: "BETRAYAL_OVER_SHOULDER", label: "Betrayal Over Shoulder", hint: "Watching a friend walk away with a new group" },
  { id: "LONELY_CURB_DOLLY", label: "Lonely Curb Dolly", hint: "Slow backward dolly on a rainy curb" },
  { id: "PARALLEL_SPLIT_WALK", label: "Parallel Split Walk", hint: "Two friends walk apart in slow motion" },
  { id: "FINAL_REGRET_CLOSEUP", label: "Final Regret Close-up", hint: "Tight face shot as the smile fades" },
];

export type CharacterSeed = { spec: AvatarSpec; name: string };

export type AvatarShot = { spec: AvatarSpec; state: AvatarState; name?: string };

export type BeatDirection = {
  preset: CameraPresetId;
  variant: TownVariant;
  night: boolean;
  rain: number;
  grade: Grade;
  flare: number;
  focus: number | null;
  dof: number;
  camera(p: number, t: number): Camera;
  avatars(p: number, animT: number): AvatarShot[];
  speed(p: number): number;
  exposure(p: number): number;
  lampFlicker: number;
  /** Extra colour accent used by the grade (sunset warmth / rainy blue). */
  tint: RGB;
};

const SUNSET_TINT: RGB = [255, 150, 90];
const COLD_TINT: RGB = [110, 140, 210];

function hand(t: number, amp = 0.035, seed = 1): Vec3 {
  return [
    Math.sin(t * 0.73 + seed) * amp + Math.sin(t * 1.91 + seed * 2) * amp * 0.4,
    Math.sin(t * 0.61 + seed * 3) * amp * 0.8 + Math.cos(t * 1.37) * amp * 0.3,
    Math.sin(t * 0.51 + seed * 5) * amp * 0.6,
  ];
}

function addJitter(eye: Vec3, target: Vec3, t: number, amp: number): { eye: Vec3; target: Vec3 } {
  const a = hand(t, amp, 1.7);
  const b = hand(t, amp * 0.4, 4.2);
  return {
    eye: [eye[0] + a[0], eye[1] + a[1] * 0.5, eye[2] + a[2]],
    target: [target[0] + b[0], target[1] + b[1], target[2] + b[2]],
  };
}

function spec(seed: CharacterSeed, index: number, role: RoleId): AvatarSpec {
  return { ...seed.spec, role, skin: (seed.spec.skin ?? 0.2) + index * 0.22 };
}

const SIDEWALK_Y = 0.36;
const ROAD_Y = 0.12;

export function directScene(opts: {
  preset?: CameraPresetId;
  legacyCamera?: string;
  night: boolean;
  grade: Grade;
  variant: TownVariant;
  cast: CharacterSeed[];
  seed: number;
  expression?: FaceId;
}): BeatDirection {
  const rnd = mulberry32(opts.seed || 3);
  const preset: CameraPresetId =
    opts.preset ??
    (opts.legacyCamera === "close" || opts.legacyCamera === "zoom"
      ? "CLOSE"
      : opts.legacyCamera === "pan-left"
        ? "PAN_LEFT"
        : opts.legacyCamera === "pan-right"
          ? "PAN_RIGHT"
          : "WIDE");
  const cast = opts.cast.length ? opts.cast : [];
  const first = cast[0];
  const second = cast[1];
  const roleA: RoleId = (first?.spec.role as RoleId) || "POPULAR_RICH";
  const roleB: RoleId = (second?.spec.role as RoleId) || "LONELY_STRUGGLING";
  const a = first ? spec(first, 0, roleA) : { color: "#7c3aed", look: "kid", role: roleA, skin: 0.2 } as AvatarSpec;
  const b = second ? spec(second, 1, roleB) : { color: "#ff5fa2", look: "girl", role: roleB, skin: 0.55 } as AvatarSpec;
  const face: FaceId = opts.expression ?? (preset === "FLASHBACK_ORBIT" ? "happy" : "sad");
  const variant = opts.variant;
  const night = opts.night || preset === "LONELY_CURB_DOLLY";
  const grade: Grade = preset === "FLASHBACK_ORBIT" ? "warm" : preset === "LONELY_CURB_DOLLY" || preset === "FINAL_REGRET_CLOSEUP" ? "cold" : opts.grade;
  const rain = preset === "LONELY_CURB_DOLLY" ? 1 : preset === "FINAL_REGRET_CLOSEUP" ? 0.18 : preset === "BETRAYAL_OVER_SHOULDER" ? 0.1 : 0;
  const flare = preset === "FLASHBACK_ORBIT" ? 1 : preset === "PARALLEL_SPLIT_WALK" ? 0.5 : 0;

  const base: BeatDirection = {
    preset,
    variant,
    night,
    rain,
    grade,
    flare,
    focus: null,
    dof: 0,
    speed: () => 1,
    exposure: () => 1,
    lampFlicker: preset === "LONELY_CURB_DOLLY" ? 1 : 0,
    tint: grade === "warm" ? SUNSET_TINT : COLD_TINT,
    camera: () => ({ eye: [0, 3, 6], target: [0, 3, 0], fov: 40 }),
    avatars: () => [],
  };

  if (preset === "FLASHBACK_ORBIT") {
    const center: Vec3 = [0, 0, -8.4];
    base.camera = (p, t) => {
      // The orbit stays on the street side of the sidewalk, away from the trees.
      const ang = 0.34 + smoothstep(p) * 0.92;
      const r = 10.4 - Math.sin(p * Math.PI) * 2.2;
      const eye: Vec3 = [center[0] + Math.sin(ang) * r, 3.4 + p * 0.4, center[2] + Math.cos(ang) * r];
      const target: Vec3 = [center[0] + 0.25, 1.75, center[2]];
      const j = addJitter(eye, target, t, 0.035);
      return { eye: j.eye, target: j.target, fov: 38 };
    };
    base.avatars = (p, animT) => {
      const walkX = -1.7 + p * 3.0;
      const aState: AvatarState = {
        pos: [walkX - 1.35, SIDEWALK_Y, -8.55],
        yaw: Math.PI / 2,
        pose: "walk",
        time: animT,
        phase: animT * 5.4,
        face: p < 0.62 ? "happy" : "neutral",
        headYaw: Math.sin(animT * 0.8) * 0.18,
      };
      const bState: AvatarState = {
        pos: [walkX + 1.45, SIDEWALK_Y, -8.05],
        yaw: Math.PI / 2 - 0.18,
        pose: "walk",
        time: animT + 1.7,
        phase: animT * 5.4 + 0.9,
        face: p < 0.5 ? "happy" : p < 0.8 ? "neutral" : "sad",
        headYaw: 0.25 + Math.sin(animT * 0.7 + 1) * 0.12,
      };
      return [
        { spec: a, state: aState, name: first?.name },
        { spec: b, state: bState, name: second?.name },
      ];
    };
    base.speed = (p) => (p > 0.78 ? 0.55 : 1);
    base.exposure = (p) => 1 + 0.06 * Math.sin(p * Math.PI);
    return base;
  }

  if (preset === "BETRAYAL_OVER_SHOULDER") {
    base.focus = 4.0;
    base.dof = 0.85;
    base.camera = (p, t) => {
      const eye: Vec3 = [-0.3 + p * 0.15, 2.3 + p * 0.05, -3.35 - p * 0.3];
      const target: Vec3 = [1.15, 1.4, -11.0];
      const j = addJitter(eye, target, t, 0.025);
      return { eye: j.eye, target: j.target, fov: 38 };
    };
    base.avatars = (p, animT) => {
      const friend: AvatarState = {
        pos: [-0.55, SIDEWALK_Y, -7.45],
        yaw: Math.PI,
        pose: "idle",
        time: animT,
        face: p < 0.35 ? "neutral" : p < 0.7 ? "sad" : "teary",
        headPitch: 0.04 + p * 0.1,
        headYaw: -0.25,
        downcast: p > 0.75 ? 0.55 : 0,
      };
      const leaver: AvatarState = {
        pos: [1.05 + p * 0.5, SIDEWALK_Y, -9.4 - p * 4.2],
        yaw: Math.PI - 0.12,
        pose: "walk",
        time: animT + 0.6,
        phase: animT * 5.0,
        face: "happy",
        headYaw: 0.3,
      };
      const g1: AvatarState = {
        pos: [2.0 + p * 0.4, SIDEWALK_Y, -14.2 - p * 1.4],
        yaw: Math.PI + 0.2,
        pose: "walk",
        time: animT + 1.9,
        phase: animT * 4.7 + 1.2,
        face: "happy",
      };
      const g2: AvatarState = {
        pos: [0.55 + p * 0.3, SIDEWALK_Y, -15.2 - p * 1.2],
        yaw: Math.PI - 0.3,
        pose: "walk",
        time: animT + 2.7,
        phase: animT * 4.7,
        face: "neutral",
      };
      return [
        { spec: a, state: friend, name: first?.name },
        { spec: b, state: leaver, name: second?.name },
        { spec: { ...spec(second ?? first, 2, "POPULAR_RICH"), color: "#6f8fd8" }, state: g1, name: (second ?? first)?.name },
        { spec: { ...spec(first ?? second, 3, "POPULAR_RICH"), color: "#d8a3c8" }, state: g2, name: (first ?? second)?.name },
      ];
    };
    base.speed = (p) => (p > 0.55 ? 0.55 : 0.9);
    base.exposure = (p) => 1 - p * 0.12;
    return base;
  }

  if (preset === "LONELY_CURB_DOLLY") {
    base.rain = 1;
    base.night = true;
    base.lampFlicker = 1;
    base.camera = (p, t) => {
      const k = smoothstep(p);
      const eye: Vec3 = [0.15 + k * 0.15, 1.05 + k * 0.62, 3.95 - k * 5.7];
      const target: Vec3 = [0.4, 0.86 + k * 0.06, 6.25];
      const j = addJitter(eye, target, t, 0.04);
      return { eye: j.eye, target: j.target, fov: lerp(48, 27, k) };
    };
    base.avatars = (p, animT) => {
      const lonely: AvatarState = {
        pos: [0.4, 0.34, 6.25],
        yaw: Math.PI,
        pose: "sit",
        time: animT,
        face: p < 0.45 ? "sad" : "teary",
        headPitch: 0.1 + p * 0.2,
        headYaw: Math.sin(animT * 0.4) * 0.12,
        downcast: p * 0.8,
      };
      const walker: AvatarState = {
        pos: [-9 + p * 3.5, SIDEWALK_Y, -8.2],
        yaw: Math.PI / 2,
        pose: "walk",
        time: animT + 2.2,
        phase: animT * 5.2,
        face: "neutral",
      };
      return [
        { spec: a, state: lonely, name: first?.name },
        { spec: b, state: walker, name: second?.name },
      ];
    };
    base.speed = (p) => (p > 0.6 ? 0.5 : 0.85);
    base.exposure = (p) => 0.92 - p * 0.08;
    return base;
  }

  if (preset === "PARALLEL_SPLIT_WALK") {
    base.grade = "cold";
    base.camera = (p, t) => {
      const eye: Vec3 = [0.2, 1.55 + p * 0.25, 9.4 - p * 1.4];
      const target: Vec3 = [0.1, 1.35, 0.4];
      const j = addJitter(eye, target, t, 0.028);
      return { eye: j.eye, target: j.target, fov: 40 };
    };
    base.avatars = (p, animT) => {
      const headTurn = p > 0.72 ? (p - 0.72) / 0.28 : 0;
      const aState: AvatarState = {
        pos: [-9.5 + p * 12.5, ROAD_Y, -2.1],
        yaw: Math.PI / 2,
        pose: "walk",
        time: animT,
        phase: animT * 4.2,
        face: p < 0.35 ? "happy" : p < 0.75 ? "neutral" : "sad",
        headYaw: headTurn * -1.15,
        headPitch: headTurn * 0.05,
      };
      const bState: AvatarState = {
        pos: [9.5 - p * 12.5, ROAD_Y, 2.1],
        yaw: -Math.PI / 2,
        pose: "walk",
        time: animT + 1.1,
        phase: animT * 4.2 + 1.4,
        face: headTurn > 0.25 ? "regret" : "happy",
        headYaw: headTurn * 1.15,
      };
      return [
        { spec: a, state: aState, name: first?.name },
        { spec: b, state: bState, name: second?.name },
      ];
    };
    base.speed = () => 0.45;
    base.exposure = (p) => 1.02 - p * 0.12;
    return base;
  }

  if (preset === "FINAL_REGRET_CLOSEUP") {
    base.focus = 2.1;
    base.dof = 0.9;
    base.camera = (p, t) => {
      const k = smoothstep(p);
      const eye: Vec3 = [0.35 + k * 0.01, 2.5 - k * 0.04, -5.35 + k * 0.12];
      const target: Vec3 = [0.35, 2.4, -8.2];
      const j = addJitter(eye, target, t, 0.016);
      return { eye: j.eye, target: j.target, fov: lerp(33, 28, k) };
    };
    base.avatars = (p, animT) => {
      const regret: AvatarState = {
        pos: [0.35, SIDEWALK_Y, -8.25],
        yaw: 0,
        pose: p > 0.55 ? "lookDown" : "idle",
        time: animT,
        face: p < 0.5 ? "happy" : "regret",
        headPitch: p * 0.1,
        headYaw: Math.sin(animT * 0.5) * 0.08,
        regret: p,
      };
      const behind: AvatarState = {
        pos: [2.6, SIDEWALK_Y, -13.2],
        yaw: Math.PI + 0.4,
        pose: "walk",
        time: animT + 1.4,
        phase: animT * 4.6,
        face: "happy",
        scale: 0.72,
      };
      return [
        { spec: a, state: regret, name: first?.name },
        { spec: b, state: behind, name: second?.name },
      ];
    };
    base.speed = (p) => (p > 0.78 ? 0.42 : 0.7);
    base.exposure = (p) => 1.0 - p * 0.24;
    return base;
  }

  // Generic two shot for the older story styles.
  const wide = preset === "WIDE";
  base.camera = (p, t) => {
    const pan = preset === "PAN_LEFT" ? 2.4 : preset === "PAN_RIGHT" ? -2.4 : 0;
    const push = preset === "ZOOM" || preset === "CLOSE" ? p * 1.2 : 0;
    const eye: Vec3 = [0.1 + pan * p, 1.95 + p * 0.1, -4.2 - push];
    const target: Vec3 = [0, 1.4, -8.4];
    const j = addJitter(eye, target, t, 0.03);
    return { eye: j.eye, target: j.target, fov: wide ? 48 : 40 };
  };
  base.avatars = (p, animT) => {
    const state: AvatarState = {
      pos: [-0.75, SIDEWALK_Y, -8.4],
      yaw: 0,
      pose: "idle",
      time: animT,
      face,
      headYaw: Math.sin(animT * 0.6) * 0.1,
    };
    const state2: AvatarState = {
      pos: [1.05, SIDEWALK_Y, -8.1],
      yaw: 0.2,
      pose: "idle",
      time: animT + 1.4,
      face,
    };
    return [
      { spec: a, state, name: first?.name },
      { spec: b, state: state2, name: second?.name },
    ];
  };
  base.speed = (p) => (p > 0.8 ? 0.65 : 1);
  void rnd;
  void clamp;
  return base;
}
