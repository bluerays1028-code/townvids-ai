import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function PATCH(req: Request) {
  const user = await requireUser();
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.slice(0, 60) : undefined;
  const onboarded = typeof body.onboarded === "boolean" ? body.onboarded : undefined;
  await db.user.update({ where: { id: user.id }, data: { ...(name !== undefined ? { name } : {}), ...(onboarded !== undefined ? {} : {}) } });
  return NextResponse.json({ ok: true });
}
