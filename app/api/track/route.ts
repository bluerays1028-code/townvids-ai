import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/ratelimit";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for") || "local";
  if (!rateLimit(`track:${ip}`, 60, 60000).ok) return NextResponse.json({ ok: true });
  const body = await req.json().catch(() => ({}));
  const path = String(body.path || "/").slice(0, 200);
  if (path.startsWith("/_next") || path.startsWith("/api")) return NextResponse.json({ ok: true });
  await db.trafficEvent.create({ data: { path, referrer: String(body.referrer || "").slice(0, 200) || null } }).catch(() => {});
  return NextResponse.json({ ok: true });
}
