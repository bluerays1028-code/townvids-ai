import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { checkQuota } from "@/lib/limits";
import { getSettings } from "@/lib/settings";
import { DURATIONS } from "@/lib/presets";

export const runtime = "nodejs";

export async function GET() {
  const user = await requireUser();
  const campaigns = await db.afkCampaign.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    include: { videos: { orderBy: { createdAt: "desc" }, take: 6, select: { id: true, title: true, status: true, progress: true, thumbPath: true, filePath: true, createdAt: true } } },
  });
  const counts = await db.video.groupBy({ by: ["status"], where: { userId: user.id, source: "AFK" }, _count: true });
  const settings = await getSettings();
  return NextResponse.json({
    campaigns,
    counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
    limits: {
      enabled: settings["afk.enabled"] !== "false",
      maxVideos: parseInt(settings["afk.maxVideosPerCampaign"] || "12", 10),
      minInterval: parseInt(settings["afk.minIntervalMinutes"] || "5", 10),
      dailyDefault: parseInt(settings["afk.dailyLimitDefault"] || "6", 10),
    },
  });
}

export async function POST(req: Request) {
  const user = await requireUser();
  const settings = await getSettings();
  if (settings["afk.enabled"] === "false") return NextResponse.json({ error: "The AFK generator is switched off right now." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  let durationSec = parseInt(body.durationSec, 10) || 30;
  if (!DURATIONS.includes(durationSec as (typeof DURATIONS)[number])) durationSec = 30;
  try {
    await checkQuota(user.id, { durationSec, needAfk: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "AFK is not available." }, { status: (e as { status?: number }).status ?? 400 });
  }
  const owner = user.role === "OWNER";
  const maxVideos = owner ? 500 : parseInt(settings["afk.maxVideosPerCampaign"] || "12", 10);
  const minInterval = parseInt(settings["afk.minIntervalMinutes"] || "5", 10);
  const videosRequested = Math.max(1, Math.min(maxVideos, parseInt(body.videosRequested, 10) || 4));
  const intervalMin = Math.max(minInterval, parseInt(body.intervalMin, 10) || 30);
  const campaign = await db.afkCampaign.create({
    data: {
      userId: user.id,
      name: String(body.name || "AFK session").slice(0, 60),
      style: String(body.style || "drama"),
      environment: String(body.environment || "brookhaven"),
      theme: String(body.theme || "").slice(0, 500),
      targetPlatform: ["YOUTUBE", "TIKTOK", "INSTAGRAM"].includes(body.targetPlatform) ? body.targetPlatform : "YOUTUBE",
      videosRequested,
      intervalMin,
      dailyLimit: Math.max(1, Math.min(owner ? 500 : 40, parseInt(body.dailyLimit, 10) || 6)),
      autoPublish: Boolean(body.autoPublish),
      aspectRatio: ["9:16", "16:9", "1:1"].includes(body.aspectRatio) ? body.aspectRatio : "9:16",
      durationSec,
      voice: String(body.voice || "narrator"),
      status: "ACTIVE",
      nextRunAt: new Date(Date.now() + 1500),
    },
  });
  return NextResponse.json({ ok: true, campaign });
}
