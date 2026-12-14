import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth";
import { buildAuthUrl, platformConfig, type Platform } from "@/lib/social";
import { randomToken } from "@/lib/auth";
import { requestOrigin } from "@/lib/site-url";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ platform: string }> }) {
  const user = await requireUser();
  const { platform: raw } = await ctx.params;
  const platform = raw.toUpperCase() as Platform;
  if (!["YOUTUBE", "TIKTOK", "INSTAGRAM"].includes(platform)) return NextResponse.json({ error: "Unknown platform." }, { status: 404 });
  const cfg = await platformConfig(platform);
  if (!cfg.configured) {
    return NextResponse.json(
      {
        error: `${platform} is not configured yet.`,
        required: platform === "YOUTUBE" ? ["social.youtubeClientId", "social.youtubeClientSecret"] : platform === "TIKTOK" ? ["social.tiktokClientKey", "social.tiktokClientSecret"] : ["social.instagramClientId", "social.instagramClientSecret"],
        where: "Owner dashboard -> Social integrations",
      },
      { status: 400 }
    );
  }
  const state = randomToken(12) + "." + user.id;
  const store = await cookies();
  store.set("oauth_state", state, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 600 });
  const authUrl = await buildAuthUrl(platform, state, requestOrigin(req));
  if (!authUrl) return NextResponse.json({ error: "Could not build the login URL." }, { status: 500 });
  return NextResponse.redirect(authUrl);
}
