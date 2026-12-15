import fs from "fs/promises";
import path from "path";
import { db } from "../db";
import { getSettings, getSecret } from "../settings";
import { generateScript, type Script } from "./story";
import { renderVideo } from "./render";
import { resolveCast } from "./cast";
import { safeName, STORAGE, ensureDirs, ffmpeg } from "./media";
import { falConfigured, falSubmit, falPoll, downloadTo } from "./fal";
import { logError } from "../ratelimit";
import { aspectSize } from "../presets";
import { stageForProgress } from "../stages";
import { isJobCancelled, JobCancelledError } from "./cancel";
import { cleanupOrphanedTemps, removeTempDir } from "./cleanup";

export async function processVideo(videoId: string) {
  // Atomic claim so the web process and the background worker never render the same video twice.
  const claim = await db.video.updateMany({
    where: { id: videoId, status: "QUEUED" },
    data: { status: "PROCESSING", progress: 2, stage: "Writing script & scenes", startedAt: new Date(), heartbeatAt: new Date(), error: null },
  });
  if (claim.count === 0) return;
  const video = await db.video.findUnique({ where: { id: videoId } });
  if (!video) return;
  await db.video.update({ where: { id: videoId }, data: { attempts: { increment: 1 } } });

  const settings = await getSettings(true);
  const cast = resolveCast(JSON.parse(video.characters || "[]"));
  let roles: Record<string, string> = {};
  try {
    roles = JSON.parse((video as { roles?: string }).roles || "{}") as Record<string, string>;
  } catch {
    roles = {};
  }
  const hookCaptions = Boolean((video as { hookCaptions?: boolean }).hookCaptions);
  let lastPercent = 2;
  let lastStage = "Writing script & scenes";
  // Progress never moves backwards for one job. The stored stage always
  // matches the four stage bands (0-20, 20-50, 50-85, 85-100). If the user
  // cancels the video, the conditional update fails and the render stops.
  const progress = async (_stage: string, percent: number) => {
    const next = Math.max(lastPercent, Math.min(99, Math.round(percent)));
    lastPercent = next;
    const stage = stageForProgress(next).name;
    lastStage = stage;
    const updated = await db.video.updateMany({
      where: { id: videoId, status: "PROCESSING" },
      data: { stage, progress: next, heartbeatAt: new Date() },
    });
    if (updated.count === 0) throw new JobCancelledError();
  };
  const isCancelled = async () => {
    const row = await db.video.findUnique({ where: { id: videoId }, select: { status: true } });
    return !row || row.status !== "PROCESSING";
  };
  const onWarning = async (message: string) => {
    await logError("Render worker warning", { videoId, stage: lastStage, message: message.slice(0, 3500) });
  };

  // Heartbeat: while 3D scenes and voices are being built the worker can be
  // busy for minutes without a percent change. Ping the job monitor every
  // 15 seconds so the watchdog knows the job is alive.
  const heartbeatMs = 15000;
  const heartbeat = setInterval(() => {
    db.video
      .updateMany({ where: { id: videoId, status: "PROCESSING" }, data: { heartbeatAt: new Date() } })
      .catch(() => undefined);
  }, heartbeatMs);
  if (typeof heartbeat.unref === "function") heartbeat.unref();

  try {
    const apiKey = await getSecret("gen.openaiKey");
    const baseUrl = settings["gen.openaiBaseUrl"];
    const script: Script = await generateScript({
      prompt: video.prompt,
      style: video.style,
      environment: video.environment,
      cast,
      durationSec: video.durationSec,
      engineHint: video.engine === "builtin" ? "builtin" : "auto",
      apiKey: apiKey || undefined,
      baseUrl,
      model: settings["gen.openaiModel"],
    });

    const scriptUpdate = await db.video.updateMany({
      where: { id: videoId, status: "PROCESSING" },
      data: {
        stage: "Building 3D town & characters",
        progress: 20,
        heartbeatAt: new Date(),
        title: script.title,
        scriptJson: JSON.stringify(script),
        costCents: parseInt(settings["gen.costPerVideoCents"] || "18", 10),
      },
    });
    if (!scriptUpdate.count) throw new JobCancelledError();
    lastPercent = Math.max(lastPercent, 20);
    lastStage = "Building 3D town & characters";

    await ensureDirs();
    // Remove orphaned temp files from older jobs before this render starts.
    await cleanupOrphanedTemps().catch(() => undefined);
    const fileBase = `${safeName(script.title)}-${videoId.slice(-6)}`;
    const outFile = path.join(STORAGE, "videos", `${fileBase}.mp4`);

    const falKey = await getSecret("gen.falKey");
    const useFal = falConfigured(falKey) && video.engine !== "builtin" && settings["gen.defaultEngine"] !== "builtin";

    if (useFal) {
      let falWork: string | null = null;
      try {
        await progress("Building 3D town & characters", 20);
        const clips: string[] = [];
        const work = await fs.mkdtemp(path.join(STORAGE, "tmp", "fal-"));
        falWork = work;
        for (let i = 0; i < script.scenes.length; i++) {
          const s = script.scenes[i];
          const prompt = `Blocky 3D animated Roblox-style town scene, ${s.location}, ${s.timeOfDay} lighting, characters talking, cinematic ${s.camera} camera. Story beat: ${s.heading}. Mood: ${s.timeOfDay}. No text, no watermark.`;
          const job = await falSubmit({
            key: falKey,
            model: settings["gen.falModel"],
            prompt,
            aspectRatio: video.aspectRatio,
            duration: 5,
          });
          if (!job.status_url) throw new Error("fal did not return a status url");
          const url = await falPoll({ key: falKey, statusUrl: job.status_url, timeoutMs: 300000 });
          const clip = path.join(work, `clip-${i}.mp4`);
          await downloadTo(url, clip);
          clips.push(clip);
          await progress(`AI scene ${i + 1}/${script.scenes.length} ready`, 20 + Math.round((55 * (i + 1)) / script.scenes.length));
        }
        await progress("Rendering camera shots", 80);
        const [W, H] = aspectSize(video.aspectRatio).split("x").map(Number);
        await assembleFalClips(clips, script, video.voice, `${W}x${H}`, path.join(work, "video.mp4"));
        await progress("Adding voiceover, music & viral captions", 85);
        const rendered = await renderVideo({
          script,
          voice: video.voice,
          aspectRatio: video.aspectRatio,
          style: video.style,
          castIds: cast.map((c) => c.id),
          outFile,
          progress,
          isCancelled,
          onWarning,
        });
        const done = await db.video.updateMany({
          where: { id: videoId, status: "PROCESSING" },
          data: {
            status: "COMPLETED", progress: 100, stage: "Ready", completedAt: new Date(),
            filePath: `/media/videos/${path.basename(outFile)}`,
            thumbPath: `/media/thumbs/${path.basename(rendered.thumbPath)}`,
            subtitlePath: `/media/videos/${path.basename(rendered.subtitlePath)}`,
            title: script.title,
          },
        });
        if (!done.count) return;
        await notify(video.userId, videoId, script.title);
        return;
      } catch (e) {
        await logError("fal render failed, using built-in renderer", { videoId, error: String(e) });
        await progress("Building 3D town & characters", 20);
      } finally {
        await removeTempDir(falWork);
      }
    }

    const rendered = await renderVideo({
      script,
      voice: video.voice,
      aspectRatio: video.aspectRatio,
      style: video.style,
      castIds: cast.map((c) => c.id),
      roles,
      captions: hookCaptions,
      outFile,
      progress,
      isCancelled,
      onWarning,
    });

    const done = await db.video.updateMany({
      where: { id: videoId, status: "PROCESSING" },
      data: {
        status: "COMPLETED",
        progress: 100,
        stage: "Ready",
        completedAt: new Date(),
        filePath: `/media/videos/${path.basename(rendered.filePath)}`,
        thumbPath: `/media/thumbs/${path.basename(rendered.thumbPath)}`,
        subtitlePath: `/media/videos/${path.basename(rendered.subtitlePath)}`,
        title: script.title,
        costCents: parseInt(settings["gen.costPerVideoCents"] || "18", 10),
      },
    });
    if (!done.count) return;
    await notify(video.userId, videoId, script.title);
  } catch (e) {
    if (isJobCancelled(e)) {
      // The cancel endpoint already marked this video CANCELLED. Clean up any
      // job that was cancelled by a status change without a final stage.
      await db.video.updateMany({
        where: { id: videoId, status: "PROCESSING" },
        data: { status: "CANCELLED", stage: "Cancelled", error: "Job cancelled by user.", completedAt: new Date() },
      });
      return;
    }
    const message = e instanceof Error ? e.message : String(e);
    const stack = e instanceof Error ? e.stack : undefined;
    // Log the exact worker error and the scene/stage that failed for the owner.
    await logError("Video generation failed", { videoId, stage: lastStage, message, stack: stack?.slice(0, 1500) });
    const full = `${lastStage}: ${message}`;
    const shown = full.length > 500 ? `${full.slice(0, 140)}\n...\n${full.slice(-340)}` : full;
    await db.video.updateMany({
      where: { id: videoId, status: "PROCESSING" },
      data: { status: "FAILED", error: shown, stage: "Failed", progress: 100, completedAt: new Date() },
    });
  } finally {
    clearInterval(heartbeat);
  }
}

async function notify(userId: string, videoId: string, title: string) {
  await db.notification.create({
    data: { userId, title: "Your video is ready", body: title, link: `/videos?open=${videoId}` },
  });
}

async function assembleFalClips(clips: string[], script: Script, _voice: string, size: string, out: string) {
  const [W, H] = size.split("x").map(Number);
  const list = clips.map((c) => `file '${c}'`).join("\n");
  const listFile = `${out}.txt`;
  await fs.writeFile(listFile, list);
  await ffmpeg([
    "-y", "-f", "concat", "-safe", "0", "-i", listFile,
    "-vf", `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1`,
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-an", out,
  ]);
  await fs.unlink(listFile).catch(() => {});
}
