/**
 * TownVids AI background worker.
 * Runs the render queue and the AFK scheduler in the cloud, not in a browser.
 * Start with: npm run worker
 */
import { PrismaClient } from "@prisma/client";
import { processVideo } from "../lib/generation/pipeline";
import { generateScript } from "../lib/generation/story";
import { resolveCast } from "../lib/generation/cast";
import { getSettings, setSetting } from "../lib/settings";
import { runPublish } from "../lib/social/publish";
import type { Platform } from "../lib/social";
import { logError } from "../lib/ratelimit";
import { cleanupOrphanedTemps } from "../lib/generation/cleanup";

const db = new PrismaClient();
const running = new Set<string>();
let stopping = false;

const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

async function claimAndRender(videoId: string) {
  if (running.has(videoId)) return;
  running.add(videoId);
  try {
    await processVideo(videoId);
  } catch (e) {
    log("render error", videoId, e);
    const message = e instanceof Error ? e.stack || e.message : String(e);
    await logError("Worker job crashed", { videoId, message: message.slice(0, 3500) });
  } finally {
    running.delete(videoId);
  }
}

async function tick() {
  const settings = await getSettings(true);
  await setSetting("worker.lastSeen", new Date().toISOString());

  // Watchdog: a job that makes no progress for 10 minutes is marked FAILED
  // with a clear message, so the UI shows an error and a Retry button instead
  // of hanging forever. Long videos keep updating heartbeatAt, so they are
  // never touched. WORKER_STALL_MS or gen.stallMs can change the wait.
  // The old 3-minute default ("180000") is treated as the new 10-minute default.
  const storedStall = settings["gen.stallMs"];
  const stallRaw = process.env.WORKER_STALL_MS || (storedStall && storedStall !== "180000" ? storedStall : "600000");
  const stallMs = Math.max(60000, parseInt(stallRaw, 10) || 600000);
  const processing = await db.video.findMany({
    where: { status: "PROCESSING" },
    select: { id: true, startedAt: true, heartbeatAt: true, stage: true },
  });
  const stallMinutes = Math.max(1, Math.round(stallMs / 60000));
  for (const s of processing) {
    const last = s.heartbeatAt ?? s.startedAt;
    if (last && Date.now() - last.getTime() < stallMs) continue;
    const message = `Render stopped making progress for ${stallMinutes} minute${stallMinutes === 1 ? "" : "s"} at stage "${s.stage || "Working"}". Click Retry to start it again.`;
    const failed = await db.video.updateMany({
      where: { id: s.id, status: "PROCESSING" },
      data: { status: "FAILED", progress: 100, stage: "Failed", error: message, completedAt: new Date() },
    });
    if (failed.count) {
      log("failed stalled job", s.id);
      await logError("Render watchdog failed a stalled job", {
        videoId: s.id,
        stage: s.stage,
        lastProgressAt: last ? last.toISOString() : null,
        stallMs,
      });
    }
  }
  const concurrency = Math.max(1, parseInt(settings["gen.workerConcurrency"] || "1", 10));
  if (running.size < concurrency) {
    const queued = await db.video.findMany({
      where: { status: "QUEUED" },
      orderBy: { createdAt: "asc" },
      take: concurrency - running.size,
      select: { id: true },
    });
    for (const v of queued) claimAndRender(v.id);
  }

  // AFK scheduler
  if (settings["afk.enabled"] !== "false") {
    const due = await db.afkCampaign.findMany({
      where: { status: "ACTIVE", nextRunAt: { lte: new Date() } },
      include: { user: true },
      take: 3,
    });
    for (const camp of due) {
      if (camp.videosDone >= camp.videosRequested) {
        await db.afkCampaign.update({ where: { id: camp.id }, data: { status: "COMPLETED" } });
        continue;
      }
      const startDay = new Date();
      startDay.setHours(0, 0, 0, 0);
      const todayCount = await db.video.count({ where: { userId: camp.userId, createdAt: { gte: startDay } } });
      if (camp.user.role !== "OWNER" && todayCount >= camp.dailyLimit) {
        const next = new Date(startDay.getTime() + 24 * 60 * 60 * 1000 + 60 * 1000);
        await db.afkCampaign.update({ where: { id: camp.id }, data: { nextRunAt: next } });
        log("afk daily limit hit, waiting until", next.toISOString());
        continue;
      }
      const cast = resolveCast(["cody", "mia", "officer", "rich"]);
      const idea = await generateScript({
        prompt: camp.theme || `An original ${camp.style} story in a ${camp.environment} town`,
        style: camp.style,
        environment: camp.environment,
        cast,
        durationSec: camp.durationSec,
        engineHint: "auto",
        ideaOnly: true,
      });
      const video = await db.video.create({
        data: {
          userId: camp.userId,
          title: idea.title,
          prompt: idea.logline || camp.theme || idea.title,
          style: camp.style,
          environment: camp.environment,
          characters: JSON.stringify(cast.map((c) => c.id)),
          durationSec: camp.durationSec,
          aspectRatio: camp.aspectRatio,
          voice: camp.voice,
          engine: "builtin",
          hookCaptions: true,
          source: "AFK",
          afkId: camp.id,
          status: "QUEUED",
        },
      });
      await db.afkCampaign.update({
        where: { id: camp.id },
        data: {
          videosDone: { increment: 1 },
          lastRunAt: new Date(),
          nextRunAt: new Date(Date.now() + camp.intervalMin * 60 * 1000),
          status: camp.videosDone + 1 >= camp.videosRequested ? "COMPLETED" : "ACTIVE",
        },
      });
      await db.notification.create({
        data: { userId: camp.userId, title: "AFK video started", body: idea.title, link: "/afk" },
      });
      log("afk queued video", video.id, "for", camp.user.email);
    }
  }

  // Scheduled uploads that are due
  const duePublishes = await db.publishRecord.findMany({
    where: { status: "PENDING", scheduledFor: { lte: new Date() } },
    take: 3,
  });
  for (const p of duePublishes) {
    try {
      await runPublish({ videoId: p.videoId, platform: p.platform as Platform, title: p.title, description: p.description, hashtags: p.hashtags });
      await db.publishRecord.update({ where: { id: p.id }, data: { status: "PUBLISHED" } });
      log("scheduled publish done", p.id);
    } catch (e) {
      await db.publishRecord.update({ where: { id: p.id }, data: { status: "FAILED", error: String(e).slice(0, 400) } });
      log("scheduled publish failed", p.id, String(e));
    }
  }

  // Auto publish finished AFK videos
  const toPublish = await db.video.findMany({
    where: { status: "COMPLETED", source: "AFK", afk: { autoPublish: true } },
    include: { publishes: true, afk: true },
    take: 3,
  });
  for (const v of toPublish) {
    const platform = v.afk?.targetPlatform as Platform | undefined;
    if (!platform) continue;
    if (v.publishes.some((p) => p.platform === platform)) continue;
    try {
      await runPublish({ videoId: v.id, platform, title: v.title, description: v.prompt, hashtags: "#roblox #storytime #ai" });
      log("auto published", v.id, platform);
    } catch (e) {
      await db.publishRecord.create({ data: { videoId: v.id, platform, title: v.title, status: "FAILED", error: String(e).slice(0, 400) } });
      log("auto publish failed", v.id, String(e));
    }
  }
}

async function loop() {
  log("TownVids worker started");
  // Startup cleanup: purge orphaned temp files left by earlier crashes.
  try {
    const cleaned = await cleanupOrphanedTemps();
    if (cleaned) log("cleaned orphaned temp entries", cleaned);
  } catch (e) {
    log("startup cleanup failed", String(e));
  }
  while (!stopping) {
    try {
      await tick();
    } catch (e) {
      log("worker tick error", e);
    }
    await new Promise((r) => setTimeout(r, 4000));
  }
  log("worker stopped");
  await db.$disconnect();
}

process.on("SIGINT", () => (stopping = true));
process.on("SIGTERM", () => (stopping = true));
loop();
