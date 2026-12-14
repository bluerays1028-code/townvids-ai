import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { exchangeCode, type Platform } from "@/lib/social";
import { encryptSecret } from "@/lib/crypto";
import { logError } from "@/lib/ratelimit";
import { requestOrigin } from "@/lib/site-url";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ platform: string }> }) {
  const { platform: raw } = await ctx.params;
  const platform = raw.toUpperCase() as Platform;
  const url = new URL(req.url);
  const base = requestOrigin(req);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state") || "";
  const error = url.searchParams.get("error_description") || url.searchParams.get("error");
  const store = await cookies();
  const savedState = store.get("oauth_state")?.value;

  if (error) return NextResponse.redirect(`${base}/social?error=${encodeURIComponent(error)}`);
  if (!code || !savedState || state !== savedState) {
    return NextResponse.redirect(`${base}/social?error=${encodeURIComponent("Login check failed. Try connecting again.")}`);
  }
  const userId = state.split(".").pop() as string;

  try {
    const tokens = await exchangeCode(platform, code, base);
    await db.socialAccount.upsert({
      where: { userId_platform: { userId, platform } },
      update: {
        accountName: tokens.accountName,
        accountId: tokens.accountId,
        accessToken: encryptSecret(tokens.accessToken),
        refreshToken: tokens.refreshToken ? encryptSecret(tokens.refreshToken) : null,
        expiresAt: tokens.expiresAt,
        scope: tokens.scope,
        status: "CONNECTED",
      },
      create: {
        userId,
        platform,
        accountName: tokens.accountName,
        accountId: tokens.accountId,
        accessToken: encryptSecret(tokens.accessToken),
        refreshToken: tokens.refreshToken ? encryptSecret(tokens.refreshToken) : null,
        expiresAt: tokens.expiresAt,
        scope: tokens.scope,
        status: "CONNECTED",
      },
    });
    store.delete("oauth_state");
    return NextResponse.redirect(`${base}/social?connected=${platform}`);
  } catch (e) {
    await logError("OAuth callback failed", { platform, message: String(e) });
    return NextResponse.redirect(`${base}/social?error=${encodeURIComponent(e instanceof Error ? e.message : "Connection failed.")}`);
  }
}
