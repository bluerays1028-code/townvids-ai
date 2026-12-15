import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { checkQuota, usageSummary } from "@/lib/limits";
import { rateLimit } from "@/lib/ratelimit";
import { kickIfNoWorker } from "@/lib/generation/runner";
import { getPlan } from "@/lib/plans";
import { DURATIONS, LENGTH_PRESETS, STYLES, VOICES } from "@/lib/presets";
import { inferProduction } from "@/lib/generation/infer";
import { cached, invalidate } from "@/lib/cache";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await requireUser();
  const url = new URL(req.url);
  const status = url.searchParams.get("status");
  const where: Record<string, unknown> = { userId: user.id };
  if (status && status !== "ALL" && status !== "PUBLISHED") where.status = status;
  // Cache the list for a few seconds so polling and page navigation do not
  // hit the database each time. Worker progress still shows within seconds.
  const payload = await cached(`videos:${user.id}:${status || "ALL"}`, 3000, async () => {
  const videos = await db.video.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { publishes: true },
  });
  const filtered = status === "PUBLISHED" ? videos.filter((v) => v.publishes.some((p) => p.status === "PUBLISHED")) : videos;
  const usage = await usageSummary(user.id);
  const plan = await getPlan(user.plan);
  const queued = filtered.filter((v) => v.status === "QUEUED").map((v) => v.id);
  if (queued.length) await kickIfNoWorker(queued.slice(0, 2));
  return {
    videos: filtered.map((v) => ({
      id: v.id,
      title: v.title,
      prompt: v.prompt,
      style: v.style,
      environment: v.environment,
      status: v.status,
      progress: v.progress,
      stage: v.stage,
      durationSec: v.durationSec,
      aspectRatio: v.aspectRatio,
      filePath: v.filePath,
      thumbPath: v.thumbPath,
      subtitlePath: v.subtitlePath,
      error: v.error,
      source: v.source,
      createdAt: v.createdAt,
      publishes: v.publishes.map((p) => ({ id: p.id, platform: p.platform, status: p.status, remoteUrl: p.remoteUrl, error: p.error })),
    })),
    usage,
    plan: { id: plan.id, name: plan.name, dailyVideos: plan.dailyVideos, monthlyVideos: plan.monthlyVideos, maxDuration: plan.maxDuration, afkAllowed: plan.afkAllowed, socialAllowed: plan.socialAllowed },
  };
  });
  return NextResponse.json(payload);
}

export async function POST(req: Request) {
  const user = await requireUser();
  if (!rateLimit(`gen:${user.id}`, 20, 60000).ok) return NextResponse.json({ error: "Slow down a little. Try again in a minute." }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const prompt = String(body.prompt || "").trim();
  if (prompt.length < 8) return NextResponse.json({ error: "Describe your video idea in at least 8 characters." }, { status: 400 });

  const style = STYLES.some((s) => s.id === body.style) ? String(body.style) : "inthistown";
  const aspectRatio = ["9:16", "16:9", "1:1"].includes(body.aspectRatio) ? body.aspectRatio : "9:16";
  const voice = VOICES.some((v) => v.id === body.voice) ? String(body.voice) : "narrator";
  const rolesRaw = body.roles && typeof body.roles === "object" ? (body.roles as Record<string, unknown>) : {};
  // The Generator is prompt-first. Environment, characters and outfits are
  // inferred from the prompt unless the user set a valid override.
  const inferred = inferProduction(prompt, {
    environment: typeof body.environment === "string" ? body.environment : undefined,
    characters: Array.isArray(body.characters) ? body.characters.map(String) : undefined,
    roles: rolesRaw,
  });
  const environment = inferred.environment;
  const characters = inferred.characters;
  const roles = inferred.roles;
  // Hook captions are on by default; only an explicit false turns them off.
  const hookCaptions = body.hookCaptions === undefined || body.hookCaptions === null ? true : Boolean(body.hookCaptions);
  const engine = ["auto", "builtin", "ai"].includes(body.engine) ? body.engine : "builtin";
  const preset = LENGTH_PRESETS.find((p) => p.id === body.length);
  const allowedDurations = new Set<number>([
    ...DURATIONS,
    ...LENGTH_PRESETS.map((p) => p.durationSec),
  ]);
  let durationSec = preset ? preset.durationSec : parseInt(body.durationSec, 10) || 30;
  if (!allowedDurations.has(durationSec)) durationSec = preset ? preset.durationSec : 30;

  try {
    const { plan } = await checkQuota(user.id, { durationSec });
    // The owner account is unlimited and may render every supported length.
    if (user.role !== "OWNER") durationSec = Math.min(durationSec, plan.maxDuration);
    const video = await db.video.create({
      data: {
        userId: user.id,
        title: prompt.slice(0, 70),
        prompt,
        style,
        environment,
        characters: JSON.stringify(characters),
        durationSec,
        aspectRatio,
        voice,
        engine,
        roles: JSON.stringify(roles),
        hookCaptions,
        status: "QUEUED",
        stage: "Queued",
      },
    });
    await db.usageLog.create({ data: { userId: user.id, kind: "video_generation", units: 1, meta: JSON.stringify({ videoId: video.id, style, durationSec }) } });
    invalidate(`videos:${user.id}:`);
    invalidate(`stats:${user.id}`);
    await kickIfNoWorker([video.id]);
    return NextResponse.json({ ok: true, video: { id: video.id, status: video.status } });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Could not start the video.";
    const status = (e as { status?: number }).status ?? 500;
    return NextResponse.json({ error: message }, { status });
  }
}
