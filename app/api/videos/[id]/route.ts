import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { kickIfNoWorker } from "@/lib/generation/runner";
import { STORAGE } from "@/lib/generation/media";
import { checkQuota } from "@/lib/limits";
import { invalidate } from "@/lib/cache";

export const runtime = "nodejs";

async function owned(id: string, userId: string) {
  const video = await db.video.findUnique({ where: { id }, include: { publishes: true } });
  if (!video || video.userId !== userId) return null;
  return video;
}

export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await ctx.params;
  const v = await owned(id, user.id);
  if (!v) return NextResponse.json({ error: "Video not found." }, { status: 404 });
  return NextResponse.json({
    video: {
      id: v.id,
      title: v.title,
      status: v.status,
      progress: v.progress,
      stage: v.stage,
      error: v.error,
      filePath: v.filePath,
      thumbPath: v.thumbPath,
      subtitlePath: v.subtitlePath,
      durationSec: v.durationSec,
      prompt: v.prompt,
      style: v.style,
      aspectRatio: v.aspectRatio,
      publishes: v.publishes,
    },
  });
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await ctx.params;
  const v = await owned(id, user.id);
  if (!v) return NextResponse.json({ error: "Video not found." }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const data: Record<string, string> = {};
  if (typeof body.title === "string") data.title = body.title.slice(0, 120);
  if (typeof body.prompt === "string" && body.prompt.length >= 8) data.prompt = body.prompt.slice(0, 1200);
  if (!Object.keys(data).length) return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  await db.video.update({ where: { id }, data });
  invalidate(`videos:${user.id}:`);
  return NextResponse.json({ ok: true });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await ctx.params;
  const v = await owned(id, user.id);
  if (!v) return NextResponse.json({ error: "Video not found." }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const action = body.action;

  if (action === "retry" || action === "regenerate") {
    // Never restart an active job. Two workers would fight over the same video
    // and the progress bar would jump back to 0%.
    if (["QUEUED", "PROCESSING"].includes(v.status)) {
      return NextResponse.json({ error: "This video is already rendering. Cancel it first to start a new job." }, { status: 409 });
    }
    try {
      await checkQuota(user.id, { durationSec: v.durationSec });
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Limit reached." }, { status: (e as { status?: number }).status ?? 400 });
    }
    if (v.filePath) {
      await fs.unlink(path.join(STORAGE, "videos", path.basename(v.filePath))).catch(() => {});
    }
    const reset = await db.video.updateMany({
      where: { id, status: v.status },
      data: {
        status: "QUEUED", progress: 0, stage: "Queued", error: null, filePath: null, thumbPath: null, subtitlePath: null,
        prompt: action === "regenerate" && body.prompt ? String(body.prompt).slice(0, 1200) : v.prompt,
        completedAt: null, startedAt: null, heartbeatAt: null, createdAt: new Date(),
      },
    });
    if (!reset.count) return NextResponse.json({ error: "This job changed while you clicked. Please try again." }, { status: 409 });
    invalidate(`videos:${user.id}:`);
    invalidate(`stats:${user.id}`);
    await kickIfNoWorker([id]);
    return NextResponse.json({ ok: true });
  }

  if (action === "cancel") {
    if (!["QUEUED", "PROCESSING"].includes(v.status)) {
      return NextResponse.json({ error: "This video is not running." }, { status: 400 });
    }
    const cancelled = await db.video.updateMany({
      where: { id, status: { in: ["QUEUED", "PROCESSING"] } },
      data: { status: "CANCELLED", stage: "Cancelled", error: "Job cancelled by user.", completedAt: new Date() },
    });
    if (!cancelled.count) return NextResponse.json({ error: "This video just finished. Refresh to see it." }, { status: 409 });
    invalidate(`videos:${user.id}:`);
    invalidate(`stats:${user.id}`);
    return NextResponse.json({ ok: true, status: "CANCELLED" });
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}

export async function DELETE(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await ctx.params;
  const v = await owned(id, user.id);
  if (!v) return NextResponse.json({ error: "Video not found." }, { status: 404 });
  for (const p of [v.filePath, v.thumbPath, v.subtitlePath]) {
    if (p) await fs.unlink(path.join(STORAGE, p.split("/")[1] || "", path.basename(p))).catch(() => {});
  }
  await db.video.delete({ where: { id } });
  invalidate(`videos:${user.id}:`);
  invalidate(`stats:${user.id}`);
  return NextResponse.json({ ok: true });
}
