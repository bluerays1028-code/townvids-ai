import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs/promises";
import fsSync from "fs";
import path from "path";
import os from "os";
import { stripStageTags } from "./text";

const run = promisify(execFile);

export const STORAGE = process.env.STORAGE_DIR
  ? path.resolve(process.env.STORAGE_DIR)
  : path.join(process.cwd(), "storage");

export async function ensureDirs() {
  for (const d of ["videos", "thumbs", "audio", "tmp", "frames"]) {
    await fs.mkdir(path.join(STORAGE, d), { recursive: true });
  }
}

const LOOK_VOICE: Record<string, { voice: string; pitch: string; rate: string }> = {
  kid: { voice: "en-US-AnaNeural", pitch: "+35Hz", rate: "+8%" },
  girl: { voice: "en-US-JennyNeural", pitch: "+10Hz", rate: "+3%" },
  cop: { voice: "en-US-BrianNeural", pitch: "-20Hz", rate: "+0%" },
  adult: { voice: "en-US-AvaNeural", pitch: "+0Hz", rate: "+0%" },
  elder: { voice: "en-US-MichelleNeural", pitch: "-10Hz", rate: "-8%" },
  bully: { voice: "en-US-ChristopherNeural", pitch: "-25Hz", rate: "+2%" },
  rich: { voice: "en-GB-RyanNeural", pitch: "-10Hz", rate: "-3%" },
  npc: { voice: "en-US-EricNeural", pitch: "+20Hz", rate: "+6%" },
};

export function voiceFor(look: string, narratorVoice: string) {
  return LOOK_VOICE[look] ?? { voice: narratorVoice, pitch: "+0Hz", rate: "+0%" };
}

export async function synthSpeech(text: string, outFile: string, voice: string, pitch = "+0Hz", rate = "+0%") {
  // Stage and scene tags must never be read aloud by the voice.
  const clean = stripStageTags(text).slice(0, 500);
  if (!clean) throw new Error("No speech text left after removing stage tags");
  await run(
    "edge-tts",
    ["--voice", voice, `--pitch=${pitch}`, `--rate=${rate}`, "--text", clean, "--write-media", outFile],
    { timeout: 90000 }
  );
  const stat = await fs.stat(outFile);
  if (!stat.size) throw new Error("TTS returned an empty file");
  return outFile;
}

export async function probeDuration(file: string): Promise<number> {
  const ffprobe = guessFfprobe();
  if (ffprobe) {
    try {
      const { stdout } = await run(ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
      const d = parseFloat(stdout.trim());
      if (!Number.isNaN(d) && d > 0) return d;
    } catch {
      /* fall back */
    }
  }
  // Fallback: estimate from mp3 bitrate = 48kbps mono (edge-tts default)
  const stat = await fs.stat(file);
  return Math.max(0.8, (stat.size * 8) / 48000);
}

function guessFfprobe() {
  const candidates = [
    "/usr/bin/ffprobe",
    path.join(path.dirname(process.execPath), "ffprobe"),
  ];
  return candidates.find((c) => {
    try {
      require("fs").accessSync(c);
      return true;
    } catch {
      return false;
    }
  });
}

export async function tmpDir(prefix: string) {
  await ensureDirs();
  return fs.mkdtemp(path.join(STORAGE, "tmp", `${prefix}-`));
}

export function ffmpegPath(): string {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require("ffmpeg-static") as string;
  } catch {
    return "ffmpeg";
  }
}

let codecCache: string[] | null | undefined;

/**
 * H.264 encoder settings. Uses NVENC when an NVIDIA GPU is present and this
 * ffmpeg build has it. Otherwise uses the CPU encoder with veryfast.
 * Set FFMPEG_HWACCEL=0 to force the CPU encoder.
 */
export async function videoCodecArgs(threads?: number): Promise<string[]> {
  if (codecCache === undefined) {
    codecCache = null;
    if (process.env.FFMPEG_HWACCEL !== "0") {
      try {
        const hasGpu = fsSync.existsSync("/dev/nvidia0");
        if (hasGpu) {
          const { stdout } = await run(ffmpegPath(), ["-hide_banner", "-encoders"]);
          if (/h264_nvenc/.test(stdout)) {
            codecCache = ["-c:v", "h264_nvenc", "-preset", "p2", "-tune", "hq", "-rc", "vbr", "-cq", "20", "-b:v", "0"];
          }
        }
      } catch {
        codecCache = null;
      }
    }
  }
  if (codecCache) return [...codecCache];
  return ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", ...(threads ? ["-threads", String(threads)] : [])];
}

/**
 * Timeout for a render step. Longer videos get more time, and
 * RENDER_TIMEOUT_MS can override the value on the server.
 */
export function renderTimeoutMs(durationSec = 60) {
  const env = parseInt(process.env.RENDER_TIMEOUT_MS || "", 10);
  if (Number.isFinite(env) && env > 0) return env;
  return Math.max(600000, Math.round(Math.max(1, durationSec) * 20000));
}

/** True when the MP4 contains at least one audio stream. */
export async function hasAudioStream(file: string): Promise<boolean> {
  const bin = ffmpegPath();
  try {
    await fs.access(bin);
  } catch {
    return false;
  }
  let stderr = "";
  try {
    const res = await run(bin, ["-hide_banner", "-i", file], { timeout: 30000 });
    stderr = String(res.stderr || "");
  } catch (e) {
    stderr = String((e as { stderr?: string }).stderr || "");
  }
  return /Stream #\d+:\d+[^\n]*Audio:/.test(stderr);
}

export async function ffmpeg(args: string[], timeout = 240000) {
  const bin = ffmpegPath();
  try {
    await fs.access(bin);
  } catch {
    throw new Error("ffmpeg binary is missing");
  }
  try {
    return await run(bin, args, { timeout, maxBuffer: 1024 * 1024 * 32 });
  } catch (e) {
    const err = e as { stderr?: string; message?: string; killed?: boolean };
    const detail = String(err.stderr || err.message || "unknown error").trim();
    const tail = detail.split("\n").slice(-6).join("\n");
    throw new Error(`ffmpeg ${args[0] || ""} failed${err.killed ? " (stopped)" : ""}: ${tail}`);
  }
}

export function safeName(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "video";
}

export function tmpRoot() {
  return os.tmpdir();
}
