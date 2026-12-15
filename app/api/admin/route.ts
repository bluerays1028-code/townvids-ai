import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireOwner, hashPassword, randomToken } from "@/lib/auth";
import { DEFAULT_SETTINGS, getSettings, setSettings } from "@/lib/settings";
import { kickIfNoWorker } from "@/lib/generation/runner";
import { getPlans } from "@/lib/plans";
import { inferProduction } from "@/lib/generation/infer";
import { cached, invalidate } from "@/lib/cache";

export const runtime = "nodejs";

export async function GET(req: Request) {
  await requireOwner();
  const url = new URL(req.url);
  const section = url.searchParams.get("section") || "overview";

  if (section === "settings") {
    const settings = await getSettings(true);
    const secrets = ["gen.falKey", "gen.openaiKey", "social.youtubeClientSecret", "social.tiktokClientSecret", "social.instagramClientSecret", "billing.stripeKey", "billing.stripeWebhookSecret"];
    const hasSecret = Object.fromEntries(secrets.map((k) => [k, Boolean(settings[k])]));
    // Keep a blank row for each secret so the owner dashboard can show an input box.
    const visible = Object.fromEntries(Object.entries(settings).filter(([k]) => !secrets.includes(k)));
    for (const k of secrets) visible[k] = "";
    return NextResponse.json({ settings: visible, hasSecret, defaults: DEFAULT_SETTINGS });
  }

  if (section === "users") {
    const { users, counts } = await cached("admin:users", 8000, async () => {
      const users = await db.user.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
      const counts = await db.video.groupBy({ by: ["userId"], _count: true });
      return { users, counts };
    });
    return NextResponse.json({
      users: users.map((u) => ({
        id: u.id, email: u.email, name: u.name, role: u.role, plan: u.plan, banned: u.banned,
        suspendedUntil: u.suspendedUntil, emailVerified: u.emailVerified, createdAt: u.createdAt,
        lastLoginAt: u.lastLoginAt, videos: counts.find((c) => c.userId === u.id)?._count ?? 0,
        dailyLimitOverride: u.dailyLimitOverride, monthlyLimitOverride: u.monthlyLimitOverride,
      })),
    });
  }

  if (section === "videos") {
    const videos = await cached("admin:videos", 5000, () =>
      db.video.findMany({ orderBy: { createdAt: "desc" }, take: 200, include: { user: { select: { email: true } } } }),
    );
    return NextResponse.json({ videos });
  }

  if (section === "plans") return NextResponse.json({ plans: await getPlans() });

  if (section === "logs") {
    const logs = await cached("admin:logs", 5000, () =>
      db.errorLog.findMany({ orderBy: { createdAt: "desc" }, take: 150 }),
    );
    return NextResponse.json({ logs });
  }

  const overview = await cached("admin:overview", 8000, async () => {
  const startDay = new Date();
  startDay.setHours(0, 0, 0, 0);
  const [users, videos, completed, failed, processing, cost, traffic, recentErrors, publishes] = await Promise.all([
    db.user.count(),
    db.video.count(),
    db.video.count({ where: { status: "COMPLETED" } }),
    db.video.count({ where: { status: "FAILED" } }),
    db.video.count({ where: { status: { in: ["QUEUED", "PROCESSING"] } } }),
    db.video.aggregate({ _sum: { costCents: true } }),
    db.trafficEvent.count(),
    db.errorLog.findMany({ orderBy: { createdAt: "desc" }, take: 8 }),
    db.publishRecord.count({ where: { status: "PUBLISHED" } }),
  ]);
  const todayUsers = await db.user.count({ where: { createdAt: { gte: startDay } } });
  const todayVideos = await db.video.count({ where: { createdAt: { gte: startDay } } });
  const traffic7 = await db.trafficEvent.findMany({ where: { createdAt: { gte: new Date(Date.now() - 7 * 86400000) } }, select: { createdAt: true } });
  const byDay: Record<string, number> = {};
  for (const t of traffic7) {
    const k = t.createdAt.toISOString().slice(0, 10);
    byDay[k] = (byDay[k] ?? 0) + 1;
  }
  const plans = await getPlans();
  const subs = await db.user.groupBy({ by: ["plan"], _count: true });
  const mrr = subs.reduce((sum, s) => sum + (plans.find((p) => p.id === s.plan)?.priceCents ?? 0) * s._count, 0);
  return {
    stats: {
      users, todayUsers, videos, todayVideos, completed, failed, processing, publishes,
      costCents: cost._sum.costCents ?? 0, traffic, mrrCents: mrr,
      queue: await db.video.count({ where: { status: "QUEUED" } }),
      afkActive: await db.afkCampaign.count({ where: { status: "ACTIVE" } }),
      subs: Object.fromEntries(subs.map((s) => [s.plan, s._count])),
    },
    traffic: byDay,
    recentErrors,
  };
  });
  return NextResponse.json(overview);
}

export async function POST(req: Request) {
  const owner = await requireOwner();
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "");
  // Any owner change can affect cached reads. Clear the cache before writing.
  invalidate("");

  if (action === "save-settings") {
    const incoming = body.settings || {};
    await setSettings(incoming);
    return NextResponse.json({ ok: true });
  }

  if (action === "user-update") {
    const target = await db.user.findUnique({ where: { id: String(body.userId) } });
    if (!target) return NextResponse.json({ error: "User not found." }, { status: 404 });
    const data: Record<string, unknown> = {};
    if (body.plan) data.plan = String(body.plan);
    if (typeof body.banned === "boolean") data.banned = body.banned;
    if (typeof body.role === "string" && target.email !== owner.email) data.role = body.role === "OWNER" ? "OWNER" : "USER";
    if (body.suspendedUntil === null) data.suspendedUntil = null;
    else if (body.suspendedUntil) data.suspendedUntil = new Date(body.suspendedUntil);
    if (body.dailyLimitOverride === null) data.dailyLimitOverride = null;
    else if (body.dailyLimitOverride !== undefined) data.dailyLimitOverride = parseInt(body.dailyLimitOverride, 10);
    if (body.monthlyLimitOverride === null) data.monthlyLimitOverride = null;
    else if (body.monthlyLimitOverride !== undefined) data.monthlyLimitOverride = parseInt(body.monthlyLimitOverride, 10);
    if (typeof body.resetPassword === "boolean" && body.resetPassword) {
      data.resetToken = randomToken(20);
      data.resetExpires = new Date(Date.now() + 86400000);
    }
    const updated = await db.user.update({ where: { id: target.id }, data });
    return NextResponse.json({ ok: true, resetLink: updated.resetToken ? `/reset?token=${updated.resetToken}` : null });
  }

  if (action === "user-create") {
    const email = String(body.email || "").toLowerCase().trim();
    if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) return NextResponse.json({ error: "Enter a valid email." }, { status: 400 });
    if (await db.user.findUnique({ where: { email } })) return NextResponse.json({ error: "That email exists." }, { status: 409 });
    const password = String(body.password || randomToken(9));
    const user = await db.user.create({ data: { email, passwordHash: await hashPassword(password), plan: String(body.plan || "FREE"), emailVerified: true, role: "USER" } });
    return NextResponse.json({ ok: true, user: { id: user.id, email: user.email }, tempPassword: body.password ? null : password });
  }

  if (action === "user-delete") {
    const target = await db.user.findUnique({ where: { id: String(body.userId) } });
    if (!target) return NextResponse.json({ error: "User not found." }, { status: 404 });
    if (target.role === "OWNER") return NextResponse.json({ error: "You cannot delete an owner account." }, { status: 400 });
    await db.user.delete({ where: { id: target.id } });
    return NextResponse.json({ ok: true });
  }

  if (action === "video-delete") {
    await db.video.delete({ where: { id: String(body.videoId) } });
    return NextResponse.json({ ok: true });
  }

  if (action === "video-retry") {
    const target = await db.video.findUnique({ where: { id: String(body.videoId) } });
    if (!target) return NextResponse.json({ error: "Video not found." }, { status: 404 });
    if (["QUEUED", "PROCESSING"].includes(target.status)) {
      return NextResponse.json({ error: "This video is already rendering. Cancel it first." }, { status: 409 });
    }
    const reset = await db.video.updateMany({
      where: { id: target.id, status: target.status },
      data: { status: "QUEUED", progress: 0, stage: "Queued", error: null, completedAt: null, startedAt: null, heartbeatAt: null },
    });
    if (!reset.count) return NextResponse.json({ error: "Video status changed. Try again." }, { status: 409 });
    await kickIfNoWorker([target.id]);
    return NextResponse.json({ ok: true });
  }

  if (action === "video-cancel") {
    const target = await db.video.findUnique({ where: { id: String(body.videoId) } });
    if (!target) return NextResponse.json({ error: "Video not found." }, { status: 404 });
    if (!["QUEUED", "PROCESSING"].includes(target.status)) {
      return NextResponse.json({ error: "This video is not running." }, { status: 400 });
    }
    await db.video.updateMany({
      where: { id: target.id, status: { in: ["QUEUED", "PROCESSING"] } },
      data: { status: "CANCELLED", stage: "Cancelled", error: "Job cancelled by the owner.", completedAt: new Date() },
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "plan-save") {
    const p = body.plan || {};
    if (!p.id) return NextResponse.json({ error: "Plan id is required." }, { status: 400 });
    const data = {
      name: String(p.name || p.id),
      priceCents: parseInt(p.priceCents, 10) || 0,
      dailyVideos: parseInt(p.dailyVideos, 10) || 1,
      monthlyVideos: parseInt(p.monthlyVideos, 10) || 10,
      maxDuration: parseInt(p.maxDuration, 10) || 30,
      afkAllowed: Boolean(p.afkAllowed),
      socialAllowed: Boolean(p.socialAllowed),
      aiModels: String(p.aiModels || "builtin"),
      features: JSON.stringify(Array.isArray(p.features) ? p.features : []),
      active: p.active !== false,
      interval: String(p.interval || "month"),
      sortOrder: parseInt(p.sortOrder, 10) || 0,
    };
    await db.plan.upsert({ where: { id: String(p.id) }, update: data, create: { id: String(p.id), ...data } });
    return NextResponse.json({ ok: true });
  }

  if (action === "plan-delete") {
    await db.plan.delete({ where: { id: String(body.planId) } });
    return NextResponse.json({ ok: true });
  }

  if (action === "log-clear") {
    await db.errorLog.deleteMany({});
    return NextResponse.json({ ok: true });
  }

  if (action === "test-generation") {
    const prompt = "A blocky town mayor hides a secret millionaire in the town clock tower.";
    const inferred = inferProduction(prompt);
    const v = await db.video.create({
      data: {
        userId: owner.id, title: "Owner test video", prompt,
        style: "inthistown", environment: inferred.environment, characters: JSON.stringify(inferred.characters), roles: JSON.stringify(inferred.roles),
        durationSec: 42, aspectRatio: "9:16", voice: "narrator", engine: "builtin", hookCaptions: true, status: "QUEUED", source: "TEST",
      },
    });
    await kickIfNoWorker([v.id]);
    return NextResponse.json({ ok: true, videoId: v.id });
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
