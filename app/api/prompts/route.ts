import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET() {
  const user = await requireUser();
  const prompts = await db.savedPrompt.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 50 });
  return NextResponse.json({ prompts });
}

export async function POST(req: Request) {
  const user = await requireUser();
  const body = await req.json().catch(() => ({}));
  const text = String(body.text || "").trim();
  if (text.length < 8) return NextResponse.json({ error: "Write a longer prompt first." }, { status: 400 });
  const prompt = await db.savedPrompt.create({ data: { userId: user.id, text: text.slice(0, 1200), style: String(body.style || "comedy") } });
  return NextResponse.json({ ok: true, prompt });
}

export async function DELETE(req: Request) {
  const user = await requireUser();
  const id = new URL(req.url).searchParams.get("id") || "";
  await db.savedPrompt.deleteMany({ where: { id, userId: user.id } });
  return NextResponse.json({ ok: true });
}
