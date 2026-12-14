import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { PLATFORM_INFO, platformConfig, type Platform } from "@/lib/social";

export const runtime = "nodejs";

export async function GET() {
  const user = await requireUser();
  const accounts = await db.socialAccount.findMany({ where: { userId: user.id } });
  const platforms = await Promise.all(
    (Object.keys(PLATFORM_INFO) as Platform[]).map(async (p) => {
      const cfg = await platformConfig(p);
      const acc = accounts.find((a) => a.platform === p);
      return {
        platform: p,
        label: PLATFORM_INFO[p].label,
        needs: PLATFORM_INFO[p].needs,
        docs: PLATFORM_INFO[p].docs,
        configured: cfg.configured,
        connected: Boolean(acc && acc.status === "CONNECTED"),
        status: acc?.status ?? null,
        needsReconnect: Boolean(acc && acc.status !== "CONNECTED"),
        accountName: acc?.accountName ?? null,
        connectedAt: acc?.connectedAt ?? null,
        expiresAt: acc?.expiresAt ?? null,
      };
    })
  );
  const history = await db.publishRecord.findMany({
    where: { video: { userId: user.id } },
    orderBy: { createdAt: "desc" },
    take: 30,
    include: { video: { select: { title: true, thumbPath: true } } },
  });
  const videos = await db.video.findMany({
    where: { userId: user.id, status: "COMPLETED" },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { id: true, title: true, thumbPath: true, aspectRatio: true, filePath: true },
  });
  return NextResponse.json({ platforms, history, videos });
}

export async function POST(req: Request) {
  const user = await requireUser();
  const body = await req.json().catch(() => ({}));
  if (body.action === "disconnect") {
    await db.socialAccount.deleteMany({ where: { userId: user.id, platform: String(body.platform) } });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
