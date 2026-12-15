/**
 * The "In This Town" renderer: builds the timeline, rasterizes every frame
 * at the requested size and 30fps, mixes the soundtrack and writes the MP4.
 *
 * Frame ranges are rendered as parallel chunk jobs (child processes) when the
 * machine has more than one CPU. Each chunk is encoded to its own MP4, then
 * the chunks are stitched and mixed with the soundtrack during the final step.
 * The soundtrack and captions are built while the scene chunks render.
 * If the chunk jobs cannot start, the same frames render in this process.
 */
import { fork, spawn, type ChildProcess } from "child_process";
import fs from "fs/promises";
import os from "os";
import path from "path";
import sharp from "sharp";
import { ffmpeg, ffmpegPath, renderTimeoutMs, videoCodecArgs } from "../media";
import { JobCancelledError, isJobCancelled } from "../cancel";
import { sanitizeScript } from "../text";
import { buildVoiceTimeline, ENVELOPE_FPS, writeStoryAudio, type VoiceLine, type VoiceTimeline } from "./narration";
import type { Script } from "../story";
import { buildAvatar, prewarmAvatars, type RoleId } from "./avatar";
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
import { buildTown, buildTownCached, prewarmTownCache, lampPools, wetStreaks, type Town, type TownVariant } from "./world";
import { buildCaption, blendCaption, type CaptionOverlay } from "./captions";
import { buildSoundtrack } from "./soundtrack";

export type MovieCast = CharacterSeed & { role: RoleId; id?: string };

/** Default frame rate for the 3D renderer. 30fps halves the CPU frame work. */
export const TOWN_MOVIE_FPS = 30;

export type TownMovieOptions = {
  script: Script;
  cast: MovieCast[];
  width: number;
  height: number;
  fps?: number;
  outFile: string;
  thumbFile?: string;
  captions?: boolean;
  /** Voice preset id from lib/presets.ts. "silent" (or empty) skips narration. */
  voice?: string;
  progress?: (stage: string, percent: number) => Promise<void> | void;
  /** Returns true when the user cancelled the video in the database. */
  isCancelled?: () => Promise<boolean> | boolean;
  /** Receives non-fatal worker errors so the Owner dashboard can log them. */
  onWarning?: (message: string) => Promise<void> | void;
};

export type TownMovieResult = {
  filePath: string;
  thumbPath: string | null;
  durationSec: number;
  frames: number;
  fps: number;
  scenes: number;
  engine: string;
  timeline: VoiceTimeline;
};

/** One parallel chunk job, written to a temp file and read by render-worker.ts. */
export type TownChunkJob = {
  outFile: string;
  width: number;
  height: number;
  fps: number;
  script: Script;
  cast: MovieCast[];
  captions: boolean;
  startFrame: number;
  endFrame: number;
  thumbFile?: string;
  thumbFrame?: number;
  /** Voice timeline from the parent so every chunk matches scene timing and lip-sync. */
  timeline?: VoiceTimeline;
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

/** Turns and tightens the shot toward the character who is talking. */
function aimCameraAt(cam: Camera, pos: Vec3, strength = 0.58): Camera {
  const target: Vec3 = [
    cam.target[0] + (pos[0] - cam.target[0]) * strength,
    cam.target[1] + (pos[1] + 1.05 - cam.target[1]) * strength,
    cam.target[2] + (pos[2] - cam.target[2]) * strength,
  ];
  return { ...cam, target, fov: cam.fov * (1 - strength * 0.08) };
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
  speakerName?: string | null;
  mouthOpen?: number;
  speakerFocus?: number;
}) {
  const { target: frame, direction: dir, p, clock } = opts;
  const W = frame.W;
  const H = frame.H;
  // Slow-motion emphasis: scale the animation clock by the shot's speed curve.
  const shots = dir.avatars(p, clock * dir.speed(p));
  let cam = dir.camera(p, clock);
  const speakingShot = opts.speakerName
    ? shots.find((s) => s.name && s.name.toLowerCase() === opts.speakerName!.toLowerCase())
    : undefined;
  if (speakingShot) cam = aimCameraAt(cam, speakingShot.state.pos, 0.58 * Math.max(0, Math.min(1, opts.speakerFocus ?? 1)));
  // Punch-in at every cut: a quick zoom that settles in the first second.
  cam = { ...cam, fov: cam.fov * (1 - 0.09 * Math.exp(-p * 12)) };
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

  // characters (the active speaker gets lip-sync mouth motion and a hand gesture)
  const shadows = [];
  for (let si = 0; si < shots.length; si++) {
    const shot = shots[si];
    const isSpeaker = Boolean(opts.speakerName && shot.name && shot.name.toLowerCase() === opts.speakerName.toLowerCase());
    const state = isSpeaker
      ? { ...shot.state, mouthOpen: opts.mouthOpen ?? 0, talking: (opts.mouthOpen ?? 0) > 0.02 }
      : shot.state;
    const mesh = buildAvatar(shot.spec, state);
    drawTris(frame, cam, mesh, env);
    // Main characters get full contact shadows; background extras skip them.
    if (si < 2 && (shot.state.scale ?? 1) >= 0.9) {
      shadows.push(...groundShadow(shot.state.pos[0], shot.state.pos[2], shot.state.pose === "sit" ? 0.85 : 0.95, 0.55, 0.34));
    }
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
    // anamorphic streak (every other step to save CPU)
    for (let i = -6; i <= 6; i += 2) {
      addGlowAt(frame, sun.x + i * W * 0.028, sun.y, W * 0.01, [255, 190, 130], 0.05 * dir.flare);
    }
  }

  if (dir.rain > 0.05) {
    drawRain(frame, cam, { time: clock * 1.2, density: 420 * dir.rain, intensity: 0.9 * dir.rain });
  }

  // Fast post pass: colour grade, vignette and fade only. The blur pass
  // (depth of field) and film grain are off so CPU frames finish sooner.
  postProcess(frame, {
    grade: dir.grade,
    vignette: dir.night ? 0.75 : 0.5,
    grain: 0,
    focus: null,
    dof: 0,
    fade: opts.fade,
    lift: dir.night ? 0 : 2,
    fast: true,
  });
}

type Plan = {
  cast: MovieCast[];
  durations: number[];
  total: number;
  frames: number;
  starts: number[];
  dissolve: number;
  dirs: BeatDirection[];
  lines: VoiceLine[];
  audioOptions: { durationSec: number; cuts: number[]; rain: number; seed: number };
};

function buildPlan(opts: { script: Script; cast: MovieCast[]; fps: number; timeline?: VoiceTimeline }): Plan {
  const script = opts.script;
  const cast = buildHeroes(opts.cast);
  const durations = opts.timeline?.durations?.length ? opts.timeline.durations : sceneDurations(script);
  const total = durations.reduce((a, b) => a + b, 0);
  const frames = Math.max(2, Math.round(total * opts.fps));
  // Fast viral edit: very short flash cut between beats, not a long dissolve.
  const DISSOLVE = Math.min(0.14, Math.min(...durations.filter(Boolean)) * 0.1);

  const starts: number[] = [];
  let acc = 0;
  for (const d of durations) {
    starts.push(acc);
    acc += d;
  }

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

  return {
    cast,
    durations,
    total,
    frames,
    starts,
    dissolve: DISSOLVE,
    dirs,
    lines: opts.timeline?.lines ?? [],
    audioOptions: {
      durationSec: total,
      cuts: starts.slice(1),
      rain: dirs.some((d) => d.rain > 0.5) ? 1 : 0.45,
      seed: 31 + script.scenes.length,
    },
  };
}

/** Scene index for a global frame number, used for the progress stage text. */
function sceneAtFrame(plan: Plan, fps: number, frame: number): number {
  const t = frame / fps;
  let i = plan.starts.length - 1;
  for (let s = 0; s < plan.starts.length; s++) {
    if (t >= plan.starts[s]) i = s;
  }
  return i;
}

/** Voice line active at time t (binary search over start times). */
function voiceLineAt(lines: VoiceLine[], t: number): VoiceLine | null {
  if (!lines.length) return null;
  let lo = 0;
  let hi = lines.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].start <= t) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (found < 0) return null;
  const line = lines[found];
  return t < line.end ? line : null;
}

/** Mouth opening 0..1 from the stored audio envelope of the active line. */
function envelopeAt(line: VoiceLine, t: number): number {
  if (!line.envelope.length) return 0;
  const idx = Math.floor((t - line.start) * ENVELOPE_FPS);
  return line.envelope[Math.max(0, Math.min(line.envelope.length - 1, idx))] ?? 0;
}

/** Watches for cancellation while work is in flight. */
function cancelPoller(isCancelled?: () => Promise<boolean> | boolean) {
  let stopped = false;
  let cancelled = false;
  const timer = isCancelled
    ? setInterval(async () => {
        if (stopped || cancelled || !isCancelled) return;
        try {
          if (await isCancelled()) cancelled = true;
        } catch {
          /* keep rendering; the next DB progress write will report the real error */
        }
      }, 1500)
    : null;
  return {
    isCancelled: () => cancelled,
    stop: () => {
      stopped = true;
      if (timer) clearInterval(timer);
    },
  };
}

/**
 * Renders frames [start, end) of the timeline, including dissolves and hook
 * captions. Shared town meshes are cached across scenes in this process.
 */
async function renderFrameRange(p: {
  plan: Plan;
  W: number;
  H: number;
  fps: number;
  script: Script;
  captionsOn: boolean;
  start: number;
  end: number;
  thumbFile?: string;
  thumbFrame?: number;
  write: (buf: Buffer) => Promise<void>;
  onProgress?: (done: number, total: number) => Promise<void> | void;
  cancelled?: () => boolean;
}): Promise<string | null> {
  const { plan, W, H, fps, script, captionsOn } = p;
  const { dirs, starts, durations, total, dissolve: DISSOLVE } = plan;

  // Pre-load every reusable town asset and character rig once, before frames.
  // Town meshes depend only on environment, weather and time of day, so the
  // same static town is reused across every matching scene and chunk.
  prewarmTownCache(dirs.map((dir) => ({ variant: dir.variant, night: dir.night, rain: dir.rain > 0.4 })));
  const rigSpecs = new Map<string, MovieCast["spec"]>();
  for (const dir of dirs) {
    for (const shot of dir.avatars(0, 0)) {
      rigSpecs.set(`${shot.spec.color}|${shot.spec.look}|${shot.spec.role}|${shot.spec.skin ?? 0.35}`, shot.spec);
    }
  }
  prewarmAvatars([...rigSpecs.values()]);

  const townCache = new Map<string, Town>();
  const townFor = (dir: BeatDirection) => {
    const key = `${dir.variant}|${dir.night ? 1 : 0}|${dir.rain > 0.4 ? 1 : 0}`;
    let town = townCache.get(key);
    if (!town) {
      town = buildTownCached({ variant: dir.variant, night: dir.night, seed: 101, rain: dir.rain > 0.4 });
      townCache.set(key, town);
    }
    return town;
  };

  // captions: one per spoken line and a fallback scene caption, built before frames
  const captionCache = new Map<string, CaptionOverlay | null>();
  if (captionsOn) {
    const texts = new Set<string>();
    for (const line of plan.lines) if (line.text.trim()) texts.add(line.text.trim());
    for (const s of script.scenes) {
      if (s.caption?.trim() && !(s.lines && s.lines.length)) texts.add(s.caption.trim());
    }
    await Promise.all(
      [...texts].map(async (text) => {
        captionCache.set(text, await buildCaption(text, W, H));
      }),
    );
  }

  const frameA = makeFrame(W, H);
  const frameB = makeFrame(W, H);
  let thumb: string | null = null;
  const reportEvery = Math.max(1, Math.round(fps / 2));
  const rangeFrames = Math.max(1, p.end - p.start);

  for (let f = p.start; f < p.end; f++) {
    if (p.cancelled?.()) throw new JobCancelledError();
    const t = f / fps;
    let i = starts.length - 1;
    for (let s = 0; s < starts.length; s++) {
      if (t >= starts[s]) i = s;
    }
    const dir = dirs[i];
    const dur = durations[i];
    const p01 = Math.min(1, Math.max(0, (t - starts[i]) / dur));
    const fade = Math.min(1, t / 0.45, Math.max(0, (total - t) / 0.7));
    const town = townFor(dir);
    const activeLine = voiceLineAt(plan.lines, t);
    const speakerName = activeLine && activeLine.speakerId !== "narrator" ? activeLine.speakerName : null;
    const mouthOpen = activeLine ? envelopeAt(activeLine, t) : 0;
    const speakerFocus = activeLine && speakerName
      ? Math.min(1, Math.max(0, (t - activeLine.start) / 0.3), Math.max(0, (activeLine.end - t) / 0.3))
      : 0;
    await renderFrameInto({
      target: frameA,
      direction: dir,
      p: p01,
      clock: t,
      town,
      cast: plan.cast,
      captionsOn,
      fade,
      W,
      H,
      speakerName,
      mouthOpen,
      speakerFocus,
    });

    let frame = frameA;
    if (i + 1 < dirs.length && p01 > 1 - DISSOLVE / dur) {
      const next = dirs[i + 1];
      const pNext = Math.min(1, Math.max(0, (t - starts[i + 1] + DISSOLVE) / durations[i + 1]));
      await renderFrameInto({
        target: frameB,
        direction: next,
        p: pNext,
        clock: t,
        town: townFor(next),
        cast: plan.cast,
        captionsOn,
        fade,
        W,
        H,
        speakerName,
        mouthOpen,
        speakerFocus,
      });
      const w = Math.min(1, Math.max(0, (p01 - (1 - DISSOLVE / dur)) / (DISSOLVE / dur)));
      blendFrames(frameA, frameB, w * w * (3 - 2 * w));
      frame = frameA;
    }

    if (captionsOn) {
      // Captions follow each spoken phrase: narrator and character dialogue.
      let text = "";
      let alpha = 0;
      if (activeLine) {
        text = activeLine.text;
        const fadeIn = Math.max(0, Math.min(1, (t - activeLine.start) / 0.1));
        const fadeOut = Math.max(0, Math.min(1, (activeLine.end - t) / 0.12));
        alpha = Math.min(fadeIn, fadeOut);
      } else {
        const scene = script.scenes[i];
        if (scene?.caption) {
          text = scene.caption;
          alpha = Math.min(1, p01 * 6, (1 - p01) * 6);
        }
      }
      if (text && alpha > 0.01) {
        const cap = captionCache.get(text.trim());
        if (cap) blendCaption(frame.rgb, W, H, cap, alpha);
      }
    }

    if (p.thumbFile && !thumb && p.thumbFrame !== undefined && f >= p.thumbFrame) {
      const copy = Buffer.from(frame.rgb);
      const thumbFile = p.thumbFile;
      await sharp(copy, { raw: { width: W, height: H, channels: 3 } })
        .resize({ width: 640 })
        .jpeg({ quality: 86 })
        .toFile(thumbFile)
        .then(() => {
          thumb = thumbFile;
        })
        .catch(() => undefined);
    }

    const buf = Buffer.from(frame.rgb.buffer, frame.rgb.byteOffset, frame.rgb.length);
    await p.write(buf);

    const done = f - p.start + 1;
    if (done % reportEvery === 0 || done === rangeFrames) {
      await p.onProgress?.(done, rangeFrames);
    }
  }
  return thumb;
}

function pipeWriter(proc: ChildProcess) {
  return async (buf: Buffer) => {
    if (!proc.stdin?.write(buf)) {
      await new Promise<void>((resolve) => proc.stdin?.once("drain", () => resolve()));
    }
  };
}

/** Render a frame range as its own MP4 chunk (video only). Runs in a child process. */
export async function renderTownChunk(
  job: TownChunkJob,
  onProgress?: (done: number, total: number) => void,
): Promise<{ file: string; thumb: string | null; frames: number }> {
  const W = job.width;
  const H = job.height;
  const fps = job.fps;
  const plan = buildPlan({ script: job.script, cast: job.cast, fps, timeline: job.timeline });
  await fs.mkdir(path.dirname(job.outFile), { recursive: true });
  const codec = await videoCodecArgs(1);
  const args = [
    "-y",
    "-f", "rawvideo",
    "-pix_fmt", "rgb24",
    "-s", `${W}x${H}`,
    "-r", String(fps),
    "-i", "pipe:0",
    ...codec,
    "-an",
    job.outFile,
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

  const start = Math.max(0, Math.min(plan.frames, job.startFrame));
  const end = Math.max(start, Math.min(plan.frames, job.endFrame));
  const __t0 = Date.now();
  if (process.env.TOWN_RENDER_TIMING) console.error(`[chunk ${start}-${end}] begin ${new Date(__t0).toISOString()}`);
  const thumb = await renderFrameRange({
    plan,
    W,
    H,
    fps,
    script: job.script,
    captionsOn: job.captions,
    start,
    end,
    thumbFile: job.thumbFile,
    thumbFrame: job.thumbFrame,
    write: pipeWriter(proc),
    onProgress: (d, t) => onProgress?.(d, t),
  });

  await new Promise<void>((resolve) => proc.stdin?.end(() => resolve()));
  const code = await done;
  if (process.env.TOWN_RENDER_TIMING) console.error(`[chunk ${start}-${end}] rendered ${Date.now() - __t0}ms`);
  if (code !== 0) {
    const tail = stderr.split("\n").slice(-6).join("\n");
    throw new Error(`Video encoder failed: ${tail || code}`);
  }
  const stat = await fs.stat(job.outFile);
  if (!stat.size) throw new Error("Rendered chunk is empty");
  return { file: job.outFile, thumb, frames: end - start };
}

/** Splits the timeline into up to `jobs` batches, aligned to scene cuts. */
function chunkRanges(plan: Plan, fps: number, jobs: number): { start: number; end: number }[] {
  const sceneCount = plan.starts.length;
  if (sceneCount >= jobs && jobs > 1) {
    const starts = plan.starts.map((s) => Math.max(0, Math.min(plan.frames, Math.round(s * fps))));
    const ends = plan.starts.map((s, i) => (i + 1 < sceneCount ? Math.max(starts[i], Math.min(plan.frames, Math.round((plan.starts[i + 1]) * fps))) : plan.frames));
    // Greedy balanced groups of complete scenes.
    const ranges: { start: number; end: number }[] = [];
    let current = 0;
    let currentStart = starts[0] ?? 0;
    for (let i = 0; i < sceneCount; i++) {
      const remainingScenes = sceneCount - i;
      const remainingJobs = jobs - ranges.length;
      const shouldClose = current > 0 && (remainingJobs <= 1 || current >= Math.ceil(plan.frames / jobs) || remainingScenes <= remainingJobs);
      if (shouldClose) {
        ranges.push({ start: currentStart, end: ends[i - 1] });
        current = 0;
        currentStart = starts[i];
      }
      current += ends[i] - starts[i];
      if (ranges.length === jobs - 1) {
        ranges.push({ start: currentStart, end: plan.frames });
        return ranges.filter((r) => r.end > r.start);
      }
    }
    if (current > 0) ranges.push({ start: currentStart, end: plan.frames });
    const clean = ranges.filter((r) => r.end > r.start);
    if (clean.length) return clean;
  }
  const ranges: { start: number; end: number }[] = [];
  const base = Math.floor(plan.frames / jobs);
  const extra = plan.frames % jobs;
  let cursor = 0;
  for (let i = 0; i < jobs; i++) {
    const len = base + (i < extra ? 1 : 0);
    ranges.push({ start: cursor, end: cursor + len });
    cursor += len;
  }
  return ranges;
}

export function townRenderJobs(frameCount: number): number {
  const envJobs = parseInt(process.env.TOWN_RENDER_JOBS || "", 10);
  const cpus = typeof os.availableParallelism === "function" ? os.availableParallelism() : os.cpus().length;
  const wanted = Number.isFinite(envJobs) && envJobs > 0 ? envJobs : Math.max(1, cpus);
  // Each chunk needs enough frames to cover its own encoder start-up.
  const byFrames = Math.max(1, Math.floor(frameCount / 40));
  return Math.max(1, Math.min(8, wanted, byFrames));
}

async function renderSingle(
  opts: TownMovieOptions,
  plan: Plan,
  report: (stage: string, percent: number) => Promise<void>,
  audioFile: string,
): Promise<TownMovieResult> {
  const W = opts.width;
  const H = opts.height;
  const fps = opts.fps ?? TOWN_MOVIE_FPS;
  const thumbFrame = Math.round(fps * 1.2);
  const outDir = path.dirname(opts.outFile);
  await fs.mkdir(outDir, { recursive: true });
  const poller = cancelPoller(opts.isCancelled);
  let proc: ChildProcess | null = null;
  let encoderTimer: NodeJS.Timeout | null = null;
  let timedOut = false;

  try {
    const codec = await videoCodecArgs();
    const args = [
      "-y",
      "-f", "rawvideo",
      "-pix_fmt", "rgb24",
      "-s", `${W}x${H}`,
      "-r", String(fps),
      "-i", "pipe:0",
      "-i", audioFile,
      ...codec,
      "-c:a", "aac",
      "-b:a", "160k",
      "-shortest",
      "-movflags", "+faststart",
      opts.outFile,
    ];
    proc = spawn(ffmpegPath(), args, { stdio: ["pipe", "ignore", "pipe"] });
    const activeProc = proc;
    encoderTimer = setTimeout(() => {
      timedOut = true;
      try {
        activeProc.kill("SIGKILL");
      } catch {
        /* already gone */
      }
    }, renderTimeoutMs(plan.total));
    let stderr = "";
    proc.stderr?.on("data", (d) => {
      stderr += String(d);
      if (stderr.length > 8000) stderr = stderr.slice(-4000);
    });
    const done = new Promise<number>((resolve, reject) => {
      proc?.on("error", reject);
      proc?.on("close", (code) => resolve(code ?? 1));
    });

    let thumb: string | null = null;
    thumb = await renderFrameRange({
      plan,
      W,
      H,
      fps,
      script: opts.script,
      captionsOn: Boolean(opts.captions),
      start: 0,
      end: plan.frames,
      thumbFile: opts.thumbFile,
      thumbFrame,
      write: pipeWriter(proc),
      onProgress: async (doneFrames) => {
        const sceneIdx = sceneAtFrame(plan, fps, doneFrames);
        await report(
          `Rendering 3D scene ${sceneIdx + 1}/${plan.dirs.length}`,
          25 + Math.round((65 * doneFrames) / plan.frames),
        );
      },
      cancelled: poller.isCancelled,
    });

    await new Promise<void>((resolve) => proc?.stdin?.end(() => resolve()));
    const code = await done;
    if (poller.isCancelled()) throw new JobCancelledError();
    if (code !== 0) {
      const tail = stderr.split("\n").filter(Boolean).slice(-8).join("\n");
      throw new Error(`Video encoder failed${timedOut ? " (render timeout)" : ""}: ${tail || code}`);
    }
    const stat = await fs.stat(opts.outFile);
    if (!stat.size) throw new Error("Rendered file is empty");

    return {
      filePath: opts.outFile,
      thumbPath: thumb,
      durationSec: plan.total,
      frames: plan.frames,
      fps,
      scenes: plan.dirs.length,
      engine: "builtin-town3d-v2",
      timeline: { lines: plan.lines, starts: plan.starts, durations: plan.durations, total: plan.total },
    };
  } catch (e) {
    try {
      proc?.kill("SIGKILL");
    } catch {
      /* already gone */
    }
    throw e;
  } finally {
    poller.stop();
    if (encoderTimer) clearTimeout(encoderTimer);
  }
}

async function renderParallel(
  opts: TownMovieOptions,
  plan: Plan,
  jobs: number,
  report: (stage: string, percent: number) => Promise<void>,
  audioFile: string,
): Promise<TownMovieResult> {
  const W = opts.width;
  const H = opts.height;
  const fps = opts.fps ?? TOWN_MOVIE_FPS;
  const outDir = path.dirname(opts.outFile);
  await fs.mkdir(outDir, { recursive: true });
  const workDir = await fs.mkdtemp(path.join(outDir, ".townchunks-"));
  const thumbFrame = Math.round(fps * 1.2);

  // Split frame ranges in scene-aligned parallel batches when possible so each
  // chunk builds and caches only the scenes it renders.
  const ranges = chunkRanges(plan, fps, jobs);

  const __p0 = Date.now();
  const children: ChildProcess[] = [];
  const poller = cancelPoller(opts.isCancelled);
  let fatalError: Error | null = null;
  const killChildren = () => {
    for (const c of children) {
      if (c.exitCode === null && !c.killed) {
        try {
          c.kill("SIGKILL");
        } catch {
          /* already gone */
        }
      }
    }
  };
  const cleanup = async () => {
    poller.stop();
    killChildren();
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  };

  try {
    const workerScript = path.join(process.cwd(), "scripts", "render-worker.ts");
    const chunkDone = new Array<number>(jobs).fill(0);
    const chunkTotal = ranges.map((r) => r.end - r.start);
    let lastReport = 0;
    let maxDone = 0;

    const sendReport = (stage: string, percent: number) => {
      Promise.resolve(report(stage, percent)).catch((e) => {
        fatalError = e instanceof Error ? e : new Error(String(e));
        killChildren();
      });
    };

    const chunkFiles = ranges.map((r, idx) => path.join(workDir, `chunk-${String(idx).padStart(2, "0")}.mp4`));
    const childDone = ranges.map(async (range, idx) => {
      const job: TownChunkJob = {
        outFile: chunkFiles[idx],
        width: W,
        height: H,
        fps,
        script: opts.script,
        cast: opts.cast,
        captions: Boolean(opts.captions),
        startFrame: range.start,
        endFrame: range.end,
        thumbFile: opts.thumbFile && thumbFrame >= range.start && thumbFrame < range.end ? opts.thumbFile : undefined,
        thumbFrame: opts.thumbFile && thumbFrame >= range.start && thumbFrame < range.end ? thumbFrame : undefined,
        timeline: { lines: plan.lines, starts: plan.starts, durations: plan.durations, total: plan.total },
      };
      const jobFile = path.join(workDir, `job-${idx}.json`);
      await fs.writeFile(jobFile, JSON.stringify(job));

      let stderr = "";
      let lastSent = 0;
      const child = fork(workerScript, [jobFile], {
        execArgv: ["--import", "tsx"],
        silent: true,
        env: process.env,
      });
      children.push(child);
      child.stderr?.on("data", (d) => {
        if (process.env.TOWN_RENDER_TIMING) process.stderr.write(`[child ${idx}] ${String(d)}`);
        stderr += String(d);
        if (stderr.length > 8000) stderr = stderr.slice(-4000);
      });
      child.on("message", (msg: { type?: string; done?: number }) => {
        if (msg?.type !== "progress" || typeof msg.done !== "number") return;
        if (poller.isCancelled() || fatalError) return;
        lastSent = msg.done;
        chunkDone[idx] = msg.done;
        const totalDone = chunkDone.reduce((a, b) => a + b, 0);
        if (totalDone > maxDone) maxDone = totalDone;
        const now = Date.now();
        if (now - lastReport >= 1200) {
          lastReport = now;
          const sceneIdx = sceneAtFrame(plan, fps, maxDone);
          sendReport(
            `Rendering 3D scene ${sceneIdx + 1}/${plan.dirs.length}`,
            25 + Math.round((65 * maxDone) / plan.frames),
          );
        }
      });
      const code = await new Promise<number>((resolve) => {
        child.on("error", () => resolve(1));
        child.on("exit", (c) => resolve(c ?? 1));
      });
      if (code !== 0) {
        const tail = stderr.split("\n").filter(Boolean).slice(-8).join("\n");
        throw new Error(`Chunk ${idx + 1}/${jobs} failed (${lastSent}/${chunkTotal[idx]} frames, exit ${code}): ${tail}`);
      }
      chunkDone[idx] = chunkTotal[idx];
      const stat = await fs.stat(chunkFiles[idx]).catch(() => null);
      if (!stat || !stat.size) throw new Error(`Chunk ${idx + 1}/${jobs} left no file`);
    });

    try {
      await Promise.all(childDone);
    } catch (e) {
      if (poller.isCancelled()) throw new JobCancelledError();
      if (fatalError) throw fatalError;
      throw e;
    }
    if (poller.isCancelled()) throw new JobCancelledError();
    if (fatalError) throw fatalError;
    if (process.env.TOWN_RENDER_TIMING) console.error(`[parent] chunks done in ${Date.now() - __p0}ms`);
    const sceneIdx = sceneAtFrame(plan, fps, plan.frames - 1);
    await report(`Rendering 3D scene ${sceneIdx + 1}/${plan.dirs.length}`, 90);

    // Stitch step: join the encoded chunks and add the soundtrack + narration.
    const listFile = path.join(workDir, "list.txt");
    await fs.writeFile(listFile, chunkFiles.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join("\n"));
    await ffmpeg(
      [
        "-y",
        "-f", "concat",
        "-safe", "0",
        "-i", listFile,
        "-i", audioFile,
        "-map", "0:v:0",
        "-map", "1:a:0",
        "-c:v", "copy",
        "-c:a", "aac",
        "-b:a",
        "160k",
        "-shortest",
        "-movflags",
        "+faststart",
        opts.outFile,
      ],
      renderTimeoutMs(plan.total),
    );
    if (process.env.TOWN_RENDER_TIMING) console.error(`[parent] stitched in ${Date.now() - __p0}ms`);
    const stat = await fs.stat(opts.outFile).catch(() => null);
    if (!stat || !stat.size) throw new Error("Rendered file is empty");
    const thumb = opts.thumbFile
      ? await fs
          .stat(opts.thumbFile)
          .then((s) => (s.size ? (opts.thumbFile as string) : null))
          .catch(() => null)
      : null;

    return {
      filePath: opts.outFile,
      thumbPath: thumb,
      durationSec: plan.total,
      frames: plan.frames,
      fps,
      scenes: plan.dirs.length,
      engine: "builtin-town3d-v2-parallel",
      timeline: { lines: plan.lines, starts: plan.starts, durations: plan.durations, total: plan.total },
    };
  } finally {
    await cleanup();
  }
}

export async function renderTownMovie(input: TownMovieOptions): Promise<TownMovieResult> {
  const fps = input.fps ?? TOWN_MOVIE_FPS;
  // Strip raw stage tags from captions before they are drawn or spoken.
  const opts: TownMovieOptions = { ...input, script: sanitizeScript(input.script) };
  const outDir = path.dirname(opts.outFile);
  await fs.mkdir(outDir, { recursive: true });
  const audioDir = await fs.mkdtemp(path.join(outDir, ".townaudio-"));
  let highest = 0;
  const report = async (stage: string, percent: number) => {
    highest = Math.max(highest, Math.min(100, Math.round(percent)));
    await opts.progress?.(stage, highest);
  };

  try {
    // Voices are generated before frames so mouth motion, camera focus and
    // captions can follow the real audio timing.
    const timeline = await buildVoiceTimeline({
      script: opts.script,
      cast: opts.cast,
      voiceId: opts.voice,
      workDir: audioDir,
      durations: sceneDurations(opts.script),
      onProgress: async (done, total) => {
        if (total > 0) await report("Building 3D town & characters", Math.round((done / total) * 25));
      },
    });
    const plan = buildPlan({ script: opts.script, cast: opts.cast, fps, timeline });
    const soundtrack = buildSoundtrack(plan.audioOptions);
    const audioFile = await writeStoryAudio({
      soundtrack,
      lines: timeline.lines,
      total: plan.total,
      workDir: audioDir,
    });
    const jobs = townRenderJobs(plan.frames);

    if (jobs > 1) {
      try {
        return await renderParallel(opts, plan, jobs, report, audioFile);
      } catch (e) {
        if (isJobCancelled(e)) throw e;
        // Parallel path is an accelerator only. Fall back to one process so the
        // video still finishes. Never log secrets; the error is short.
        const message = e instanceof Error ? e.message : String(e);
        console.warn("[town3d] parallel render failed, using single process:", message);
        await Promise.resolve(opts.onWarning?.(`Parallel 3D render failed; using single process: ${message}`)).catch(() => undefined);
      }
    }
    const fallbackReport = async (stage: string, percent: number) => {
      const label = jobs > 1 ? stage.replace(/^Rendering 3D scene/, "Finishing 3D render · scene") : stage;
      await report(label, percent);
    };
    return await renderSingle(opts, plan, fallbackReport, audioFile);
  } finally {
    await fs.rm(audioDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export { sceneDurations };
void buildTown;
