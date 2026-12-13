import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await ctx.params;
  const campaign = await db.afkCampaign.findUnique({ where: { id } });
  if (!campaign || campaign.userId !== user.id) return NextResponse.json({ error: "AFK session not found." }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "");

  if (action === "pause") await db.afkCampaign.update({ where: { id }, data: { status: "PAUSED" } });
  else if (action === "resume") await db.afkCampaign.update({ where: { id }, data: { status: "ACTIVE", nextRunAt: new Date(Date.now() + 1500) } });
  else if (action === "stop") await db.afkCampaign.update({ where: { id }, data: { status: "STOPPED" } });
  else if (action === "update") {
    const data: Record<string, unknown> = {};
    if (body.intervalMin) data.intervalMin = Math.max(5, parseInt(body.intervalMin, 10));
    if (body.dailyLimit) data.dailyLimit = Math.max(1, Math.min(user.role === "OWNER" ? 500 : 40, parseInt(body.dailyLimit, 10)));
    if (typeof body.autoPublish === "boolean") data.autoPublish = body.autoPublish;
    if (body.videosRequested) data.videosRequested = Math.max(campaign.videosDone, Math.min(user.role === "OWNER" ? 500 : 50, parseInt(body.videosRequested, 10)));
    if (body.targetPlatform) data.targetPlatform = String(body.targetPlatform);
    if (body.theme !== undefined) data.theme = String(body.theme).slice(0, 500);
    await db.afkCampaign.update({ where: { id }, data });
  } else return NextResponse.json({ error: "Unknown action." }, { status: 400 });

  const updated = await db.afkCampaign.findUnique({ where: { id } });
  return NextResponse.json({ ok: true, campaign: updated });
}

export async function DELETE(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await ctx.params;
  const campaign = await db.afkCampaign.findUnique({ where: { id } });
  if (!campaign || campaign.userId !== user.id) return NextResponse.json({ error: "AFK session not found." }, { status: 404 });
  await db.afkCampaign.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
