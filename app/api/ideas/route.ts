import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { viralIdeas } from "@/lib/generation/story";
import { generateScript } from "@/lib/generation/story";
import { resolveCast } from "@/lib/generation/cast";
import { getSecret, getSettings } from "@/lib/settings";

export const runtime = "nodejs";

export async function POST(req: Request) {
  await requireUser();
  const body = await req.json().catch(() => ({}));
  const style = String(body.style || "inthistown");
  const environment = String(body.environment && body.environment !== "auto" ? body.environment : "brookhaven");
  const key = await getSecret("gen.openaiKey");
  const s = await getSettings();

  if (key) {
    try {
      const script = await generateScript({
        prompt: `Give me one fresh viral ${style} idea for a ${environment} town video.`,
        style,
        environment,
        cast: resolveCast(["cody", "mia", "officer", "mayor"]),
        durationSec: 30,
        engineHint: "ai",
        apiKey: key,
        baseUrl: s["gen.openaiBaseUrl"],
        model: s["gen.openaiModel"],
        ideaOnly: true,
      });
      return NextResponse.json({ ideas: [{ format: style, idea: script.hook, prompt: `${script.title}. ${script.logline}. ${script.hook}` }] });
    } catch {
      /* use built-in ideas */
    }
  }
  return NextResponse.json({ ideas: viralIdeas(Date.now()) });
}
