/**
 * Builds per-line voice clips for a 3D story: one narrator voice plus a
 * distinct AI voice for every speaking character. Each line also stores the
 * real loudness envelope of its audio, used for mouth lip-sync in the frames.
 */
import fs from "fs/promises";
import path from "path";
import { audioEnvelope, characterVoice, ffmpeg, probeDuration, renderTimeoutMs, synthSpeech } from "../media";
import { mapLimit, ttsConcurrency } from "../parallel";
import { stripStageTags } from "../text";
import { voiceEdge } from "../../presets";
import type { Script } from "../story";

export const ENVELOPE_FPS = 30;

export type VoiceCastMember = {
  id?: string;
  name: string;
  look?: string;
  spec?: { look?: string };
};

export type VoiceLine = {
  scene: number;
  speaker: string;
  speakerId: string;
  speakerName: string;
  text: string;
  audioFile: string;
  start: number;
  end: number;
  duration: number;
  /** Loudness 0..1 for each 1/30s frame of this line. */
  envelope: number[];
};

export type VoiceTimeline = {
  lines: VoiceLine[];
  starts: number[];
  durations: number[];
  total: number;
};

function synthEnvelope(durationSec: number): number[] {
  const count = Math.max(1, Math.ceil(durationSec * ENVELOPE_FPS));
  return Array.from({ length: count }, (_, i) => {
    const wave = 0.35 + 0.3 * Math.max(0, Math.sin(i * 0.85)) + 0.12 * Math.sin(i * 2.1);
    return Math.max(0, Math.min(1, Math.round(wave * 100) / 100));
  });
}

/**
 * Generates all voice clips in parallel, then places them inside each scene.
 * Scene durations grow only when the spoken lines need more time.
 */
export async function buildVoiceTimeline(opts: {
  script: Script;
  cast: VoiceCastMember[];
  voiceId?: string;
  workDir: string;
  durations: number[];
  onProgress?: (done: number, total: number) => Promise<void> | void;
}): Promise<VoiceTimeline> {
  const voiceId = opts.voiceId || "silent";
  const narrator = {
    voice: voiceEdge(voiceId === "silent" ? "narrator" : voiceId),
    pitch: "+0Hz",
    rate: "-5%",
  };

  type Job = {
    scene: number;
    speakerName: string;
    speakerId: string;
    isNarrator: boolean;
    text: string;
    file: string;
    voice: { voice: string; pitch: string; rate: string };
    duration: number;
    envelope: number[];
  };

  const jobs: Job[] = [];
  opts.script.scenes.forEach((scene, si) => {
    (scene.lines || []).forEach((line, li) => {
      const text = stripStageTags(line.text || "").trim();
      if (!text) return;
      const speakerNameRaw = stripStageTags(line.speaker || "Narrator").trim() || "Narrator";
      const speakerIdRaw = String(line.speakerId || "").toLowerCase();
      const isNarrator = speakerIdRaw === "narrator" || speakerNameRaw.toLowerCase() === "narrator";
      const castMatch = isNarrator
        ? undefined
        : opts.cast.find(
            (c) =>
              (speakerIdRaw && String(c.id || "").toLowerCase() === speakerIdRaw) ||
              c.name.toLowerCase() === speakerNameRaw.toLowerCase(),
          );
      const speakerId = isNarrator ? "narrator" : castMatch?.id || speakerIdRaw || castMatch?.name?.toLowerCase() || "cody";
      const speakerName = isNarrator ? "Narrator" : castMatch?.name || speakerNameRaw;
      const voice = isNarrator
        ? narrator
        : characterVoice(speakerId, castMatch?.spec?.look || castMatch?.look, narrator.voice);
      jobs.push({
        scene: si,
        speakerName,
        speakerId,
        isNarrator,
        text,
        file: path.join(opts.workDir, `line-${si}-${li}.mp3`),
        voice,
        duration: 0,
        envelope: [],
      });
    });
  });

  let done = 0;
  const totalJobs = jobs.length;
  await mapLimit(jobs, ttsConcurrency(), async (job) => {
    if (voiceId === "silent") {
      // Silent edit: keep captions and mouth motion timed to an estimated length.
      const words = job.text.split(/\s+/).filter(Boolean).length;
      job.duration = Math.max(0.9, Math.min(6, words / 2.6 + 0.35));
      job.envelope = synthEnvelope(job.duration);
    } else {
      try {
        await synthSpeech(job.text, job.file, job.voice.voice, job.voice.pitch, job.voice.rate);
      } catch (first) {
        // synthSpeech already cycles backup voices. Try the narrator voice
        // one more time with neutral pitch and rate as a last resort.
        try {
          await synthSpeech(job.text, job.file, narrator.voice, "+0Hz", "+0%");
        } catch (second) {
          const a = first instanceof Error ? first.message : String(first);
          const b = second instanceof Error ? second.message : String(second);
          throw new Error(`Voiceover failed for scene ${job.scene + 1} (${job.speakerName}): ${b || a}`);
        }
      }
      const dur = await probeDuration(job.file).catch(() => 0);
      if (!dur) throw new Error(`Voiceover failed for scene ${job.scene + 1} (${job.speakerName}): empty audio clip`);
      job.duration = dur;
      job.envelope = await audioEnvelope(job.file, ENVELOPE_FPS).catch(() => synthEnvelope(dur));
    }
    done++;
    await opts.onProgress?.(done, totalJobs);
  });

  const lines: VoiceLine[] = [];
  const starts: number[] = [];
  const durations: number[] = [];
  let cursor = 0;
  for (let si = 0; si < opts.script.scenes.length; si++) {
    const base = Math.max(2.2, opts.durations[si] || 4);
    const sceneStart = cursor;
    starts.push(sceneStart);
    let t = sceneStart + 0.25;
    for (const job of jobs) {
      if (job.scene !== si) continue;
      const dur = Math.max(0.55, job.duration);
      const start = t;
      const end = t + dur;
      lines.push({
        scene: si,
        speaker: job.isNarrator ? "Narrator" : job.speakerName,
        speakerId: job.speakerId,
        speakerName: job.speakerName,
        text: job.text,
        audioFile: voiceId === "silent" ? "" : job.file,
        start,
        end,
        duration: dur,
        envelope: job.envelope,
      });
      t = end + 0.18;
    }
    const dur = Math.max(base, t - sceneStart + 0.2);
    durations.push(dur);
    cursor += dur;
  }

  return { lines, starts, durations, total: cursor };
}

/**
 * Mixes the synthesized soundtrack with all voice clips (narrator and
 * characters) into one AAC audio track for the final MP4.
 */
export async function writeStoryAudio(opts: {
  soundtrack: Buffer;
  lines: VoiceLine[];
  total: number;
  workDir: string;
}): Promise<string> {
  const wav = path.join(opts.workDir, "soundtrack.wav");
  await fs.writeFile(wav, opts.soundtrack);

  const clips = opts.lines.filter((line) => line.audioFile);
  if (!clips.length) return wav;

  const out = path.join(opts.workDir, "story-audio.m4a");
  const args = ["-y", "-i", wav];
  for (const clip of clips) args.push("-i", clip.audioFile);

  // The synthesized music bed is loud, so turn it down under the voices.
  const filters: string[] = ["[0:a]volume=0.14[music]"];
  const mix = ["[music]"];
  clips.forEach((clip, i) => {
    const delay = Math.max(0, Math.round(clip.start * 1000));
    filters.push(`[${i + 1}:a]aresample=44100,adelay=${delay}|${delay},volume=2.1[v${i}]`);
    mix.push(`[v${i}]`);
  });
  filters.push(
    `${mix.join("")}amix=inputs=${mix.length}:normalize=0:duration=longest,alimiter=limit=0.95,atrim=0:${opts.total.toFixed(2)},asetpts=N/SR/TB[aout]`,
  );
  args.push(
    "-filter_complex",
    filters.join(";"),
    "-map",
    "[aout]",
    "-t",
    opts.total.toFixed(2),
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-ar",
    "44100",
    out,
  );
  await ffmpeg(args, renderTimeoutMs(opts.total));
  return out;
}
