import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { checkQuota } from "@/lib/limits";
import { runPublish } from "@/lib/social/publish";
import type { Platform } from "@/lib/social";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: Request) {
  const user = await requireUser();
  const body = await req.json().catch(() => ({}));
  try {
    await checkQuota(user.id, { durationSec: 0, needSocial: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Publishing is not available." }, { status: (e as { status?: number }).status ?? 400 });
  }
  const videoId = String(body.videoId || "");
  const platforms: Platform[] = (Array.isArray(body.platforms) ? body.platforms : [body.platform])
    .map((p: string) => String(p).toUpperCase())
    .filter((p: string) => ["YOUTUBE", "TIKTOK", "INSTAGRAM"].includes(p));
  const video = await db.video.findUnique({ where: { id: videoId } });
  if (!video || video.userId !== user.id) return NextResponse.json({ error: "Video not found." }, { status: 404 });
  if (video.status !== "COMPLETED") return NextResponse.json({ error: "This video is still rendering." }, { status: 400 });
  if (!platforms.length) return NextResponse.json({ error: "Pick a platform." }, { status: 400 });

  const title = String(body.title || video.title).slice(0, 100);
  const description = String(body.description || video.prompt).slice(0, 4900);
  const hashtags = String(body.hashtags || "#roblox #storytime #townstory").slice(0, 300);
  const scheduledFor = body.scheduledFor ? new Date(body.scheduledFor) : null;

  if (scheduledFor && scheduledFor.getTime() > Date.now() + 60000) {
    for (const platform of platforms) {
      await db.publishRecord.create({ data: { videoId, platform, title, description, hashtags, scheduledFor, status: "PENDING" } });
    }
    return NextResponse.json({ ok: true, scheduled: true, results: platforms.map((p) => ({ platform: p, status: "PENDING" })) });
  }

  const results: { platform: string; status: string; url?: string; error?: string }[] = [];
  for (const platform of platforms) {
    try {
      const rec = await runPublish({ videoId, platform, title, description, hashtags });
      results.push({ platform, status: rec.status, url: rec.remoteUrl ?? undefined });
    } catch (e) {
      results.push({ platform, status: "FAILED", error: e instanceof Error ? e.message : "Upload failed" });
    }
  }
  return NextResponse.json({ ok: true, results });
}
