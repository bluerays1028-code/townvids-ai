/**
 * The "In This Town" renderer: builds the timeline, rasterizes every frame
 * at the requested size and fps, mixes the soundtrack and writes the MP4.
 */
import { spawn } from "child_process";
import fs from "fs/promises";
import path from "path";
import sharp from "sharp";
import { ffmpegPath } from "../media";
import type { Script } from "../story";
import { buildAvatar, type RoleId } from "./avatar";
import { directScene, type BeatDirection, type CharacterSeed } from "./cinema";
import { groundShadow, mul, add, norm, type Vec3 } from "./geom";
import {
  addGlowAt,
  beginFrame,
  drawRain,
  drawTris,
  makeFrame,
  postProcess,
  projectPoint,
  PALETTE,
  type Camera,
  type EnvLight,
  type Frame,
  type Grade,
} from "./renderer";
import { buildTown, lampPools, wetStreaks, type Town, type TownVariant } from "./world";
import { buildCaption, blendCaption, type CaptionOverlay } from "./captions";
import { buildSoundtrack } from "./soundtrack";

export type MovieCast = CharacterSeed & { role: RoleId };

export type TownMovieOptions = {
  script: Script;
  cast: MovieCast[];
  width: number;
  height: number;
  fps?: number;
  outFile: string;
  thumbFile?: string;
  captions?: boolean;
  progress?: (stage: string, percent: number) => Promise<void> | void;
};

export type TownMovieResult = {
  filePath: string;
  thumbPath: string | null;
  durationSec: number;
  frames: number;
  fps: number;
  scenes: number;
  engine: string;
};

const DAY: typeof PALETTE.sunset = {
  sunColor: [255, 246, 224],
  ambient: [128, 138, 150],
  bounce: [52, 62, 52],
  fog: [190, 214, 232],
  skyTop: [78, 148, 214],
  skyBottom: [214, 234, 246],
  horizon: [226, 236, 240],
};

function paletteFor(night: boolean, grade: Grade) {
  if (night) return PALETTE.nightRain;
  if (grade === "warm") return PALETTE.golden;
  if (grade === "cold") return PALETTE.night;
  return DAY;
}

function buildEnv(dir: BeatDirection, grade: Grade, night: boolean, exposure: number, sunScreen?: EnvLight["sunScreen"]): EnvLight {
  const pal = paletteFor(night, grade);
  const sunDir = night ? norm([-0.35, 0.72, -0.5]) : norm([0.62, 0.34, -0.72]);
  return {
    sunDir,
    sunColor: night ? [140, 168, 220] : pal.sunColor,
    ambient: night ? [46, 58, 82] : pal.ambient,
    bounce: pal.bounce,
    fog: pal.fog,
    fogDensity: night ? 1.5 : 0.85,
    skyTop: pal.skyTop,
    skyBottom: pal.skyBottom,
    horizon: pal.horizon,
    exposure,
    sunScreen,
  };
}

function raySun(cam: Camera, W: number, H: number): { x: number; y: number; z: number } {
  const dir = norm([0.62, 0.34, -0.72]);
  const p = add(cam.eye, mul(dir, 260));
  return projectPoint(cam, W, H, p);
}

function buildHeroes(cast: MovieCast[]) {
  return cast.length
    ? cast
    : [
        { spec: { color: "#f2c14e", look: "kid", role: "CHILDHOOD_CASUAL" as RoleId }, name: "Cody", role: "CHILDHOOD_CASUAL" as RoleId },
        { spec: { color: "#ff5fa2", look: "girl", role: "POPULAR_RICH" as RoleId }, name: "Mia", role: "POPULAR_RICH" as RoleId },
      ];
}

function sceneDurations(script: Script, totalOverride?: number): number[] {
  const list = script.scenes;
  if (!list.length) return [];
  const explicit = list.map((s) => (typeof s.durationSec === "number" && s.durationSec > 0 ? s.durationSec : 0));
  const total = totalOverride ?? explicit.reduce((a, b) => a + b, 0) ?? 0;
  const missing = explicit.filter((d) => d === 0).length;
  const known = explicit.reduce((a, b) => a + b, 0);
  if (!missing) return explicit;
  const share = Math.max(2.2, (total > 0 ? total : 4 * list.length) - known) / missing;
  return explicit.map((d) => (d > 0 ? d : share));
}

function blendFrames(a: Frame, b: Frame, w: number) {
  const rgb = a.rgb;
  const brgb = b.rgb;
  for (let i = 0; i < rgb.length; i++) {
    rgb[i] = rgb[i] * (1 - w) + brgb[i] * w;
  }
}

async function renderFrameInto(opts: {
  target: Frame;
  direction: BeatDirection;
  p: number;
  clock: number;
  town: Town;
  cast: MovieCast[];
  captionsOn: boolean;
  fade: number;
  W: number;
  H: number;
}) {
  const { target: frame, direction: dir, p, clock } = opts;
  const W = frame.W;
  const H = frame.H;
  const cam = dir.camera(p, clock);
  const exposure = dir.exposure(p);
  const sun = dir.flare > 0 ? raySun(cam, W, H) : null;
  const env = buildEnv(
    dir,
    dir.grade,
    dir.night,
    exposure,
    sun && sun.z > 0 ? { x: sun.x, y: sun.y, strength: dir.flare * 0.95 } : undefined,
  );

  beginFrame(frame, cam, env);
  drawTris(frame, cam, opts.town.solid, env);

  // characters
  const shots = dir.avatars(p, clock);
  const shadows = [];
  for (const shot of shots) {
    const mesh = buildAvatar(shot.spec, shot.state);
    drawTris(frame, cam, mesh, env);
    shadows.push(...groundShadow(shot.state.pos[0], shot.state.pos[2], shot.state.pose === "sit" ? 0.85 : 0.95, 0.55, 0.34));
  }
  drawTris(frame, cam, shadows, env, true);
  drawTris(frame, cam, lampPools(opts.town.lamps, dir.night), env, true);
  if (dir.rain > 0.05) drawTris(frame, cam, wetStreaks(opts.town.lamps, dir.rain), env, true);

  // lamp bloom and flicker
  if (dir.night) {
    let flick = 1;
    if (dir.lampFlicker > 0) {
      const f = Math.sin(clock * 11.3) * Math.sin(clock * 3.1 + 0.4);
      flick = f > 0.72 ? 0.25 : 1;
    }
    for (const light of opts.town.lights) {
      const pr = projectPoint(cam, W, H, light.pos);
      if (pr.z < 0.5) continue;
      const radius = Math.min(140, (light.radius * 4.2) / pr.z);
      addGlowAt(frame, pr.x, pr.y, Math.max(5, radius), light.color, 0.55 * flick);
    }
  }

  // lens flare for golden hour
  if (sun && sun.z > 0 && dir.flare > 0) {
    const cx = W / 2;
    const cy = H / 2;
    for (let i = 1; i <= 3; i++) {
      const k = i / 3;
      const x = cx + (sun.x - cx) * -k * 0.7;
      const y = cy + (sun.y - cy) * -k * 0.7;
      addGlowAt(frame, x, y, W * (0.05 - i * 0.008), [255, 196, 140], 0.14 * dir.flare);
    }
    addGlowAt(frame, sun.x, sun.y, W * 0.11, [255, 214, 160], 0.5 * dir.flare);
    // anamorphic streak
    for (let i = -6; i <= 6; i++) {
      addGlowAt(frame, sun.x + i * W * 0.028, sun.y, W * 0.01, [255, 190, 130], 0.05 * dir.flare);
    }
  }

  if (dir.rain > 0.05) {
    drawRain(frame, cam, { time: clock * 1.2, density: 700 * dir.rain, intensity: 0.9 * dir.rain });
  }

  postProcess(frame, {
    grade: dir.grade,
    vignette: dir.night ? 0.75 : 0.5,
    grain: 4,
    focus: dir.focus,
    dof: dir.dof,
    fade: opts.fade,
    lift: dir.night ? 0 : 2,
  });
}

export async function renderTownMovie(opts: TownMovieOptions): Promise<TownMovieResult> {
  const W = opts.width;
  const H = opts.height;
  const fps = opts.fps ?? 60;
  const script = opts.script;
  const cast = buildHeroes(opts.cast);
  const durations = sceneDurations(script);
  const total = durations.reduce((a, b) => a + b, 0);
  const frames = Math.max(2, Math.round(total * fps));
  const report = async (stage: string, percent: number) => opts.progress?.(stage, percent);
  const DISSOLVE = Math.min(0.45, Math.min(...durations.filter(Boolean)) * 0.22);

  const starts: number[] = [];
  let acc = 0;
  for (const d of durations) {
    starts.push(acc);
    acc += d;
  }

  const townCache = new Map<string, Town>();
  const dirs = script.scenes.map((scene, i) => {
    const seeds = cast.map((c, j) => ({ spec: { ...c.spec, skin: 0.18 + j * 0.2 }, name: c.name }));
    return directScene({
      preset: scene.cameraPreset,
      legacyCamera: scene.camera,
      night: scene.timeOfDay === "night",
      grade: scene.grade ?? "neutral",
      variant: (scene.environment || "brookhaven") as TownVariant,
      cast: seeds,
      seed: (scene.index + 1) * 977 + i * 31,
      expression: scene.expression,
    });
  });

  const townFor = (dir: BeatDirection, i: number) => {
    const key = `${dir.variant}|${dir.night ? 1 : 0}|${dir.rain > 0.4 ? 1 : 0}|${i}`;
    let town = townCache.get(key);
    if (!town) {
      town = buildTown({ variant: dir.variant, night: dir.night, seed: 101 + i * 37, rain: dir.rain > 0.4 });
      townCache.set(key, town);
    }
    return town;
  };

  // captions
  const captionCache = new Map<string, CaptionOverlay | null>();
  if (opts.captions) {
    for (const scene of script.scenes) {
      const text = (scene.caption || "").trim();
      if (!text) continue;
      captionCache.set(text, await buildCaption(text, W, H));
    }
  }

  const audio = buildSoundtrack({
    durationSec: total,
    cuts: starts.slice(1),
    rain: dirs.some((d) => d.rain > 0.5) ? 1 : 0.45,
    seed: 31 + script.scenes.length,
  });
  const tmpAudio = `${opts.outFile}.audio.wav`;
  await fs.mkdir(path.dirname(opts.outFile), { recursive: true });
  await fs.writeFile(tmpAudio, audio);

  const args = [
    "-y",
    "-f", "rawvideo",
    "-pix_fmt", "rgb24",
    "-s", `${W}x${H}`,
    "-r", String(fps),
    "-i", "pipe:0",
    "-i", tmpAudio,
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-crf", "20",
    "-pix_fmt", "yuv420p",
    "-threads", "2",
    "-c:a", "aac",
    "-b:a", "160k",
    "-shortest",
    "-movflags", "+faststart",
    opts.outFile,
  ];
  const proc = spawn(ffmpegPath(), args, { stdio: ["pipe", "ignore", "pipe"] });
  let stderr = "";
  proc.stderr?.on("data", (d) => {
    stderr += String(d);
    if (stderr.length > 8000) stderr = stderr.slice(-4000);
  });
  const done = new Promise<number>((resolve, reject) => {
    proc.on("error", reject);
    proc.on("close", (code) => resolve(code ?? 1));
  });

  const frameA = makeFrame(W, H);
  const frameB = makeFrame(W, H);
  let thumb: string | null = null;
  let writeTotal = 0;

  for (let f = 0; f < frames; f++) {
    const t = f / fps;
    let i = starts.length - 1;
    for (let s = 0; s < starts.length; s++) {
      if (t >= starts[s]) i = s;
    }
    const dir = dirs[i];
    const dur = durations[i];
    const p = Math.min(1, Math.max(0, (t - starts[i]) / dur));
    const fade = Math.min(1, t / 0.45, Math.max(0, (total - t) / 0.7));
    const town = townFor(dir, i);
    await renderFrameInto({
      target: frameA,
      direction: dir,
      p,
      clock: t,
      town,
      cast,
      captionsOn: Boolean(opts.captions),
      fade,
      W,
      H,
    });

    let frame = frameA;
    if (i + 1 < dirs.length && p > 1 - DISSOLVE / dur) {
      const next = dirs[i + 1];
      const pNext = Math.min(1, Math.max(0, (t - starts[i + 1] + DISSOLVE) / durations[i + 1]));
      await renderFrameInto({
        target: frameB,
        direction: next,
        p: pNext,
        clock: t,
        town: townFor(next, i + 1),
        cast,
        captionsOn: Boolean(opts.captions),
        fade,
        W,
        H,
      });
      const w = Math.min(1, Math.max(0, (p - (1 - DISSOLVE / dur)) / (DISSOLVE / dur)));
      blendFrames(frameA, frameB, w * w * (3 - 2 * w));
      frame = frameA;
    }

    if (opts.captions && script.scenes[i]?.caption) {
      const cap = captionCache.get(script.scenes[i].caption!.trim());
      if (cap) {
        const inA = Math.min(1, p * 6);
        const outA = Math.min(1, (1 - p) * 6);
        blendCaption(frame.rgb, W, H, cap, Math.min(inA, outA));
      }
    }

    if (!thumb && f >= Math.round(fps * 1.2)) {
      const copy = Buffer.from(frame.rgb);
      const thumbFile = opts.thumbFile;
      if (thumbFile) {
        await sharp(copy, { raw: { width: W, height: H, channels: 3 } })
          .resize({ width: 640 })
          .jpeg({ quality: 86 })
          .toFile(thumbFile)
          .then(() => {
            thumb = thumbFile;
          })
          .catch(() => undefined);
      }
    }

    const buf = Buffer.from(frame.rgb.buffer, frame.rgb.byteOffset, frame.rgb.length);
    if (!proc.stdin?.write(buf)) {
      await new Promise<void>((resolve) => proc.stdin?.once("drain", () => resolve()));
    }
    writeTotal += buf.length;
    if (f % Math.max(1, Math.round(fps / 2)) === 0) {
      await report(`Rendering 3D scene ${i + 1}/${dirs.length}`, 15 + Math.round((75 * f) / frames));
    }
  }

  await new Promise<void>((resolve) => proc.stdin?.end(() => resolve()));
  const code = await done;
  await fs.unlink(tmpAudio).catch(() => undefined);
  if (code !== 0) {
    const tail = stderr.split("\n").slice(-6).join("\n");
    throw new Error(`Video encoder failed: ${tail || code}`);
  }
  const stat = await fs.stat(opts.outFile);
  if (!stat.size) throw new Error("Rendered file is empty");
  void writeTotal;

  return {
    filePath: opts.outFile,
    thumbPath: thumb,
    durationSec: total,
    frames,
    fps,
    scenes: dirs.length,
    engine: "builtin-town3d-v2",
  };
}

export { sceneDurations };
void norm;
