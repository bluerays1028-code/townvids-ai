import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { generateViralIdeas } from "@/lib/generation/story";
import { getSecret, getSettings } from "@/lib/settings";

export const runtime = "nodejs";

export async function POST(req: Request) {
  await requireUser();
  const body = await req.json().catch(() => ({}));
  const style = String(body.style || "inthistown");
  const environment = String(body.environment && body.environment !== "auto" ? body.environment : "brookhaven");
  const key = await getSecret("gen.openaiKey");
  const s = await getSettings();

  try {
    const ideas = await generateViralIdeas({
      style,
      environment,
      apiKey: key || undefined,
      baseUrl: s["gen.openaiBaseUrl"],
      model: s["gen.openaiModel"],
      seed: Date.now(),
    });
    return NextResponse.json({ ideas });
  } catch {
    /* generateViralIdeas already falls back; this is a final safety net */
    const { viralIdeas } = await import("@/lib/generation/story");
    return NextResponse.json({ ideas: viralIdeas(Date.now(), style, environment) });
  }
}
