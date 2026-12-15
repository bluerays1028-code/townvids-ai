/**
 * Builds the audio track for a 3D story: the synthesized soundtrack plus a
 * spoken narration track when the voice option is not "silent".
 */
import fs from "fs/promises";
import path from "path";
import { ffmpeg, probeDuration, renderTimeoutMs, synthSpeech } from "../media";
import { mapLimit, ttsConcurrency } from "../parallel";
import { stripStageTags } from "../text";
import { voiceEdge } from "../../presets";
import type { Script } from "../story";

type NarrationLine = { scene: number; text: string; start: number };

export function narrationLines(script: Script, starts: number[]): NarrationLine[] {
  const out: NarrationLine[] = [];
  script.scenes.forEach((scene, i) => {
    const spoken = scene.lines.map((line) => stripStageTags(line.text)).filter(Boolean).join(" ");
    const text = (spoken || stripStageTags(scene.caption || "") || stripStageTags(scene.heading || "")).slice(0, 450);
    if (!text) return;
    out.push({ scene: i, text, start: (starts[i] ?? i * 6) + 0.25 });
  });
  return out;
}

/** Writes soundtrack (+ voiceover) to workDir and returns the audio file path. */
export async function writeStoryAudio(opts: {
  soundtrack: Buffer;
  script: Script;
  starts: number[];
  total: number;
  voiceId?: string;
  workDir: string;
}): Promise<string> {
  const wav = path.join(opts.workDir, "soundtrack.wav");
  await fs.writeFile(wav, opts.soundtrack);

  const voiceId = opts.voiceId || "silent";
  if (voiceId === "silent") return wav;

  const edge = voiceEdge(voiceId);
  const lines = narrationLines(opts.script, opts.starts);
  if (!lines.length) return wav;

  const clips = await mapLimit(lines, ttsConcurrency(), async (line, i) => {
    const file = path.join(opts.workDir, `vo-${String(i).padStart(3, "0")}.mp3`);
    try {
      await synthSpeech(line.text, file, edge, "+0Hz", "-5%");
    } catch (first) {
      try {
        await synthSpeech(line.text, file, "en-US-GuyNeural", "+0Hz", "-2%");
      } catch (second) {
        const a = first instanceof Error ? first.message : String(first);
        const b = second instanceof Error ? second.message : String(second);
        throw new Error(`Voiceover failed for scene ${line.scene + 1}: ${b || a}`);
      }
    }
    // Keep a usable duration check here so a corrupt clip fails with a clear scene number.
    const dur = await probeDuration(file).catch(() => 0);
    if (!dur) throw new Error(`Voiceover failed for scene ${line.scene + 1}: empty audio clip`);
    return { ...line, file };
  });

  const out = path.join(opts.workDir, "story-audio.m4a");
  const args = ["-y", "-i", wav];
  for (const clip of clips) args.push("-i", clip.file);

  // The synthesized music bed is loud, so turn it down under the voice.
  const filters: string[] = ["[0:a]volume=0.14[music]"];
  const mix = ["[music]"];
  clips.forEach((clip, i) => {
    const delay = Math.max(0, Math.round(clip.start * 1000));
    filters.push(`[${i + 1}:a]aresample=44100,adelay=${delay}|${delay},volume=2.2[v${i}]`);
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
