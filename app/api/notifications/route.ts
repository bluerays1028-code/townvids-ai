import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET() {
  const user = await requireUser();
  const items = await db.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 20 });
  return NextResponse.json({ items, unread: items.filter((i) => !i.read).length });
}

export async function POST(req: Request) {
  const user = await requireUser();
  const body = await req.json().catch(() => ({}));
  if (body.action === "read-all") await db.notification.updateMany({ where: { userId: user.id }, data: { read: true } });
  else if (body.id) await db.notification.updateMany({ where: { id: String(body.id), userId: user.id }, data: { read: true } });
  return NextResponse.json({ ok: true });
}
