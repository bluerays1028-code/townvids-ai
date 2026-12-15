import fs from "fs/promises";
import path from "path";
import sharp from "sharp";
import { ffmpeg, hasAudioStream, probeDuration, renderTimeoutMs, synthSpeech, voiceFor, ensureDirs, STORAGE } from "./media";
import { renderSceneFrame } from "./scenes";
import type { Line, Script } from "./story";
import { sanitizeScript } from "./text";
import { frameConcurrency, mapLimit, ttsConcurrency } from "./parallel";
import { castLookMap } from "./scenes";
import { measureText, textSvg, wrap } from "./pixelfont";
import { resolveCast } from "./cast";
import { aspectSize, renderSize, voiceEdge, defaultRole, STYLES } from "../presets";
import { renderTownMovie } from "./town3d/movie";
import { renderStagePercent } from "../stages";
import type { RoleId } from "./town3d/avatar";

export type RenderResult = {
  filePath: string;
  thumbPath: string;
  subtitlePath: string;
  durationSec: number;
  engine: string;
  renderedLines: number;
};

type Progress = (stage: string, percent: number) => Promise<void> | void;

const MOOD_SCALE: Record<string, boolean> = { major: true };

function musicExpr(mood: string) {
  const major = !["sad", "low", "tense", "creepy", "shock", "angry", "emotional"].includes(mood);
  const chord = major
    ? [261.63, 329.63, 392.0, 523.25]
    : [220.0, 261.63, 329.63, 440.0];
  const alt = major ? [349.23, 440.0, 523.25, 698.46] : [196.0, 246.94, 293.66, 392.0];
  const a = chord.map((f, i) => `${(0.11 - i * 0.02).toFixed(3)}*sin(2*PI*${f}*t)*pow(0.5+0.5*sin(2*PI*0.5*t),1.4)`).join("+");
  const b = alt.map((f, i) => `${(0.1 - i * 0.02).toFixed(3)}*sin(2*PI*${f}*t)*pow(0.5+0.5*sin(2*PI*0.5*t),1.4)`).join("+");
  return `if(lt(t,4),${a},${b})`;
}

function srtTime(t: number) {
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = Math.floor(t % 60);
  const ms = Math.round((t - Math.floor(t)) * 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}
function assTime(t: number) {
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return `${h}:${String(m).padStart(2, "0")}:${s.toFixed(2).padStart(5, "0")}`;
}
async function drawSubtitlePng(opts: { out: string; width: number; height: number; speaker: string; text: string; maxChars: number }) {
  const { width: W, height: H } = opts;
  const unit = Math.max(2, Math.round(H * 0.0034));
  const lines = wrap(opts.text, opts.maxChars, 3);
  const lineH = unit * 11;
  const nameUnit = Math.max(2, Math.round(unit * 0.8));
  const maxLineW = Math.max(...lines.map((l) => measureText(l, unit)), measureText(opts.speaker.toUpperCase(), nameUnit));
  const padX = Math.round(W * 0.05);
  const padY = Math.round(unit * 5);
  const boxW = Math.min(W - padX * 2, maxLineW + padX * 2);
  const boxH = lines.length * lineH + padY * 2 + unit * 8;
  const x = Math.round((W - boxW) / 2);
  const y = Math.round(H - H * 0.09 - boxH);
  const parts: string[] = [];
  parts.push(`<rect x="${x}" y="${y}" width="${boxW}" height="${boxH}" rx="${unit * 5}" fill="#08061a" opacity="0.74"/>`);
  parts.push(`<rect x="${x}" y="${y}" width="${boxW}" height="${boxH}" rx="${unit * 5}" fill="none" stroke="#a78bfa" stroke-opacity="0.55" stroke-width="${Math.max(2, unit * 0.6)}"/>`);
  parts.push(textSvg(opts.speaker.toUpperCase().slice(0, 22), { x: W / 2, y: y + padY, unit: nameUnit, color: "#7ceaff", align: "center" }));
  lines.forEach((l, i) => {
    parts.push(textSvg(l, { x: W / 2, y: y + padY + unit * 8 + i * lineH, unit, color: "#ffffff", align: "center" }));
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join("")}</svg>`;
  await sharp(Buffer.from(svg)).png().toFile(opts.out);
}

export async function renderVideo(opts: {
  script: Script;
  voice: string;
  aspectRatio: string;
  style: string;
  castIds: string[];
  roles?: Record<string, string>;
  captions?: boolean;
  outFile: string;
  progress?: Progress;
  onScriptUpdate?: (s: Script) => Promise<void> | void;
  /** Receives worker warnings/errors so the pipeline can log them for the owner. */
  onWarning?: (message: string) => Promise<void> | void;
  /** Returns true when the user cancelled the video. */
  isCancelled?: () => Promise<boolean> | boolean;
}): Promise<RenderResult> {
  await ensureDirs();
  // Strip raw stage/scene bracket tags before TTS, captions and SRT output.
  const script = sanitizeScript(opts.script);
  const [wStr, hStr] = aspectSize(opts.aspectRatio).split("x");
  const W = parseInt(wStr, 10);
  const H = parseInt(hStr, 10);

  // Internal 3D frames render at 720p on the short side (720x1280 for 9:16)
  // and 30fps to cut CPU work. Output stays sharp for Shorts, Reels and TikTok.
  const [renderW, renderH] = renderSize(opts.aspectRatio).split("x").map(Number);

  // Every built-in style uses the continuous 3D town renderer. It animates
  // every frame at 30fps with camera moves, character motion and lip-sync.
  if (opts.voice === "silent" || STYLES.some((s) => s.id === opts.style)) {
    const base = path.basename(opts.outFile, ".mp4");
    const thumb = path.join(STORAGE, "thumbs", `${base}.jpg`);
    const cast = resolveCast(opts.castIds).map((c, i) => {
      const role = (opts.roles?.[c.id] || defaultRole(i)) as RoleId;
      return { id: c.id, spec: { color: c.color, look: c.look, role }, name: c.name, role };
    });
    const rendered = await renderTownMovie({
      script,
      cast,
      width: renderW,
      height: renderH,
      fps: 30,
      outFile: opts.outFile,
      thumbFile: thumb,
      captions: opts.captions,
      voice: opts.voice,
      onWarning: opts.onWarning,
      isCancelled: opts.isCancelled,
      progress: async (stage, percent) => {
        await opts.progress?.(stage, renderStagePercent(percent));
      },
    });
    await opts.progress?.("Adding voiceover, music & viral captions", 99);
    if (!(await hasAudioStream(rendered.filePath))) {
      throw new Error("3D render finished without an audio stream");
    }
    // Subtitle cues follow the same per-line voice timeline as the captions.
    const cues = rendered.timeline.lines.length
      ? rendered.timeline.lines.map((line) => ({
          start: line.start,
          end: line.end,
          text: line.speakerId === "narrator" ? line.text : `${line.speaker}: ${line.text}`,
        }))
      : script.scenes
          .map((scene, i) => {
            const start = rendered.timeline.starts[i] ?? 0;
            const end = start + (rendered.timeline.durations[i] ?? 3);
            return scene.caption ? { start, end, text: scene.caption } : null;
          })
          .filter(Boolean) as { start: number; end: number; text: string }[];
    const srtOut = path.join(STORAGE, "videos", `${base}.srt`);
    await fs.writeFile(
      srtOut,
      cues.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text}\n`).join("\n"),
    );
    return {
      filePath: rendered.filePath,
      thumbPath: rendered.thumbPath ?? thumb,
      subtitlePath: srtOut,
      durationSec: rendered.durationSec,
      engine: rendered.engine,
      renderedLines: 0,
    };
  }
  const work = await fs.mkdtemp(path.join(STORAGE, "tmp", "job-"));
  try {
  const report = async (stage: string, percent: number) => {
    await opts.progress?.(stage, renderStagePercent(percent));
  };

  const cast = resolveCast(opts.castIds);
  const { colors, looks } = castLookMap(cast.map((c) => c.id));
  const narrator = voiceFor("adult", voiceEdge(opts.voice));

  await report("Writing voices", 12);
  type TimedLine = { start: number; end: number; text: string; speaker: string };
  type VoiceJob = { sceneIndex: number; li: number; line: Line; file: string; voice: ReturnType<typeof voiceFor>; dur: number };
  const timed: TimedLine[] = [];
  const sceneTimings: { scene: number; start: number; dur: number; lines: TimedLine[] }[] = [];
  const files: string[] = [];

  // Create all TTS clips in parallel, then place them on the timeline in order.
  const voiceJobs: VoiceJob[] = [];
  for (const scene of script.scenes) {
    for (let li = 0; li < scene.lines.length; li++) {
      const line = scene.lines[li];
      const castMatch = cast.find((c) => c.name === line.speaker || c.id === line.speakerId);
      voiceJobs.push({
        sceneIndex: scene.index,
        li,
        line,
        file: path.join(work, `line-${scene.index}-${li}.mp3`),
        voice: castMatch ? voiceFor(castMatch.look, narrator.voice) : narrator,
        dur: 0,
      });
    }
  }
  let voiced = 0;
  const voiceProgressEvery = Math.max(1, Math.floor(voiceJobs.length / 8));
  await mapLimit(voiceJobs, ttsConcurrency(), async (job) => {
    const { line, file } = job;
    try {
      await synthSpeech(line.text, file, job.voice.voice, job.voice.pitch, job.voice.rate);
    } catch (first) {
      try {
        await synthSpeech(line.text, file, narrator.voice, "+0Hz", "+0%");
      } catch (second) {
        const a = first instanceof Error ? first.message : String(first);
        const b = second instanceof Error ? second.message : String(second);
        throw new Error(`Voice failed for scene ${job.sceneIndex + 1}, line ${job.li + 1}: ${b || a}`);
      }
    }
    job.dur = await probeDuration(file);
    voiced++;
    if (voiced % voiceProgressEvery === 0 || voiced === voiceJobs.length) {
      await report(
        `Writing voices (${voiced}/${voiceJobs.length})`,
        12 + Math.round((20 * voiced) / Math.max(1, voiceJobs.length)),
      );
    }
  });

  let cursor = 0.8;
  for (const scene of script.scenes) {
    const sceneStart = cursor;
    const sceneLines: TimedLine[] = [];
    const jobs = voiceJobs.filter((job) => job.sceneIndex === scene.index);
    for (const job of jobs) {
      if (!job.dur) continue;
      const start = cursor;
      const end = start + job.dur;
      sceneLines.push({ start, end, text: job.line.text, speaker: job.line.speaker });
      timed.push({ start, end, text: job.line.text, speaker: job.line.speaker });
      files.push(job.file);
      cursor = end + 0.28;
    }
    const sceneEnd = cursor + 0.55;
    sceneTimings.push({ scene: scene.index, start: sceneStart, dur: Math.max(2.2, sceneEnd - sceneStart), lines: sceneLines });
    cursor = sceneEnd;
  }
  const total = Math.min(900, cursor + 0.6);

  await report("Animating town scenes", 35);
  const segFiles: string[] = new Array(script.scenes.length).fill("");
  const totalScenes = script.scenes.length;
  // Render scene batches in parallel instead of one scene at a time.
  const sceneConcurrency = Math.max(1, Math.min(3, Math.ceil(frameConcurrency() / 2)));
  await mapLimit(Array.from({ length: totalScenes }, (_, i) => i), sceneConcurrency, async (i) => {
    const scene = script.scenes[i];
    const timing = sceneTimings[i];
    const fps = timing.dur <= 30 ? 24 : timing.dur <= 60 ? 20 : 16;
    const frameCount = Math.max(2, Math.ceil(timing.dur * fps));
    const frameDir = path.join(work, `scene-${i}`);
    await fs.mkdir(frameDir, { recursive: true });
    let framesDone = 0;
    const frameProgressEvery = Math.max(1, Math.floor(frameCount / 6));
    await mapLimit(Array.from({ length: frameCount }, (_, f) => f), frameConcurrency(), async (f) => {
      await renderSceneFrame({
        scene, width: W, height: H, castColors: colors, castLooks: looks,
        time: f / fps, progress: frameCount > 1 ? f / (frameCount - 1) : 1,
        outPath: path.join(frameDir, `f${String(f).padStart(4, "0")}.jpg`),
      });
      framesDone++;
      if (framesDone % frameProgressEvery === 0 || framesDone === frameCount) {
        const done = 35 + (30 * (i + framesDone / frameCount)) / totalScenes;
        await report(`Animating scene ${i + 1}/${totalScenes}`, Math.min(65, Math.round(done)));
      }
    });
    const seg = path.join(work, `seg-${i}.mp4`);
    const fadeOut = Math.max(0, timing.dur - 0.18);
    const vf = `fade=t=in:st=0:d=0.15,fade=t=out:st=${fadeOut.toFixed(2)}:d=0.18,format=yuv420p`;
    await ffmpeg([
      "-y", "-framerate", String(fps), "-i", path.join(frameDir, "f%04d.jpg"),
      "-r", "24", "-vf", vf, "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
      "-pix_fmt", "yuv420p", "-an", seg,
    ], renderTimeoutMs(timing.dur));
    segFiles[i] = seg;
    await report(`Scene ${i + 1}/${totalScenes} ready`, 35 + Math.round((30 * (i + 1)) / totalScenes));
  });

  const listFile = path.join(work, "list.txt");
  await fs.writeFile(listFile, segFiles.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join("\n"));
  const silent = path.join(work, "silent.mp4");
  await ffmpeg(["-y", "-f", "concat", "-safe", "0", "-i", listFile, "-c", "copy", silent]);

  await report("Mixing dialogue, music and sound effects", 72);
  // audio timeline
  const args: string[] = ["-y"];
  for (const f of files) args.push("-i", f);
  args.push("-f", "lavfi", "-t", total.toFixed(2), "-i", `aevalsrc=exprs='${musicExpr(script.scenes[0]?.timeOfDay === "night" ? "sad" : "warm")}':s=44100:d=${total.toFixed(2)}`);
  const musicIdx = files.length;
  const filters: string[] = [];
  const mixInputs: string[] = [];
  files.forEach((_, i) => {
    const line = timed[i];
    const delay = Math.max(0, Math.round(line.start * 1000));
    filters.push(`[${i}:a]aresample=44100,adelay=${delay}|${delay},volume=1.0[a${i}]`);
    mixInputs.push(`[a${i}]`);
  });
  filters.push(`[${musicIdx}:a]volume=0.075,tremolo=f=0.25:d=0.15,lowpass=f=2400,afade=t=in:st=0:d=1.5[m]`);
  mixInputs.push("[m]");
  // whoosh at scene starts
  let sfxIndex = -1;
  if (script.scenes.length > 1) {
    args.push("-f", "lavfi", "-t", "0.45", "-i", "anoisesrc=d=0.45:c=pink:a=0.5");
    sfxIndex = files.length + 1;
    const cuts = sceneTimings.slice(1).map((s) => Math.round(s.start * 1000));
    let chain = `[${sfxIndex}:a]aresample=44100,highpass=f=700,lowpass=f=5000,afade=t=in:st=0:d=0.12,afade=t=out:st=0.2:d=0.25,volume=0.5,asplit=${cuts.length}`;
    filters.push(chain + cuts.map((_, i) => `[w${i}]`).join(""));
    cuts.forEach((c, i) => {
      filters.push(`[w${i}]adelay=${c}|${c}[ws${i}]`);
      mixInputs.push(`[ws${i}]`);
    });
  }
  filters.push(`${mixInputs.join("")}amix=inputs=${mixInputs.length}:normalize=0:duration=longest,alimiter=limit=0.95,aresample=44100[aout]`);
  const audioFile = path.join(work, "audio.m4a");
  args.push("-filter_complex", filters.join(";"), "-map", "[aout]", "-t", total.toFixed(2), "-c:a", "aac", "-b:a", "160k", audioFile);
  await ffmpeg(args, renderTimeoutMs(total));

  // subtitles: drawn with a Skia canvas (no system fonts needed), then overlaid
  await report("Burning subtitles", 84);
  const subsDir = path.join(work, "subs");
  await fs.mkdir(subsDir, { recursive: true });
  const subImages: string[] = [];
  const maxChars = W > H ? 54 : W === H ? 32 : 28;
  for (let i = 0; i < timed.length; i++) {
    const p = path.join(subsDir, `s${String(i).padStart(3, "0")}.png`);
    await drawSubtitlePng({ out: p, width: W, height: H, speaker: timed[i].speaker, text: timed[i].text, maxChars });
    subImages.push(p);
  }

  const srt = timed.map((l, i) => `${i + 1}\n${srtTime(l.start)} --> ${srtTime(l.end)}\n${l.speaker}: ${l.text}\n`).join("\n");

  const finalFile = opts.outFile;
  await fs.mkdir(path.dirname(finalFile), { recursive: true });
  const encode = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-threads", "2", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", finalFile];
  try {
    if (!subImages.length) throw new Error("no subtitles");
    const args: string[] = ["-y", "-filter_threads", "1", "-i", silent];
    const filters: string[] = [];
    subImages.forEach((img) => {
      args.push("-loop", "1", "-framerate", "10", "-i", img);
    });
    args.push("-i", audioFile);
    let last = "0:v";
    subImages.forEach((_, i) => {
      const l = timed[i];
      const out = `v${i}`;
      filters.push(`[${last}][${i + 1}:v]overlay=0:0:enable='between(t,${l.start.toFixed(2)},${(l.end + 0.12).toFixed(2)})'[${out}]`);
      last = out;
    });
    const audioIdx = subImages.length + 1;
    args.push("-filter_complex", filters.join(";"), "-map", `[${last}]`, "-map", `${audioIdx}:a:0`, ...encode);
    await ffmpeg(args, renderTimeoutMs(total));
  } catch {
    // A subtitle failure must never cost the user their video.
    await ffmpeg(["-y", "-i", silent, "-i", audioFile, "-map", "0:v:0", "-map", "1:a:0", ...encode], renderTimeoutMs(total));
  }
  if (!(await hasAudioStream(finalFile))) {
    throw new Error("Rendered video has no audio stream");
  }

  await report("Creating thumbnail", 94);
  const thumbDir = path.join(STORAGE, "thumbs");
  await fs.mkdir(thumbDir, { recursive: true });
  const thumb = path.join(thumbDir, `${path.basename(finalFile, ".mp4")}.jpg`);
  await ffmpeg(["-y", "-i", finalFile, "-ss", "0.4", "-frames:v", "1", "-vf", "scale=640:-2", "-q:v", "3", thumb]);

  const subsOut = path.join(STORAGE, "videos", `${path.basename(finalFile, ".mp4")}.srt`);
  await fs.writeFile(subsOut, srt);
  const stat = await fs.stat(finalFile);
  if (!stat.size) throw new Error("Rendered file is empty");

  await report("Done", 100);
  return {
    filePath: finalFile,
    thumbPath: thumb,
    subtitlePath: subsOut,
    durationSec: total,
    engine: "builtin-townwriter-v1",
    renderedLines: timed.length,
  };
  } finally {
    // Always remove frame images, audio chunks and intermediates after encoding.
    await fs.rm(work, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function actualDuration(file: string) {
  return probeDuration(file).catch(() => 0);
}
