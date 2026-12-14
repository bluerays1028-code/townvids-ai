import { db } from "../db";
import { decryptToken, encryptSecret, TokenDecryptError } from "../crypto";
import { refreshToken, type Platform } from "./index";
import { logError } from "../ratelimit";

export const RECONNECT_MESSAGE = "Session expired — please reconnect your account.";

type AccountRow = {
  id: string;
  status: string;
  accessToken: string | null;
  refreshToken: string | null;
  expiresAt: Date | null;
};

/** Refresh this early, so an upload never starts with a token about to die. */
const EXPIRY_WINDOW_MS = 5 * 60 * 1000;

export async function markNeedsReconnect(accountId: string, reason: string) {
  await db.socialAccount
    .update({ where: { id: accountId }, data: { status: "EXPIRED" } })
    .catch(() => undefined);
  await logError("Social account needs reconnect", { accountId, reason: reason.slice(0, 300) }).catch(() => undefined);
}

function decryptOrNull(value: string | null): string | null {
  if (!value) return null;
  try {
    return decryptToken(value);
  } catch {
    return null;
  }
}

/** Use the stored refresh token to get a new access token and save both, encrypted. */
export async function refreshAccountToken(account: AccountRow, platform: Platform): Promise<string> {
  const refresh = decryptOrNull(account.refreshToken);
  if (!refresh) {
    await markNeedsReconnect(account.id, "No refresh token stored");
    throw new TokenDecryptError(RECONNECT_MESSAGE);
  }
  try {
    const r = await refreshToken(platform, refresh);
    await db.socialAccount.update({
      where: { id: account.id },
      data: {
        accessToken: encryptSecret(r.accessToken),
        expiresAt: r.expiresAt,
        status: "CONNECTED",
        // TikTok rotates refresh tokens on every refresh, so save the new one.
        ...(r.refreshToken ? { refreshToken: encryptSecret(r.refreshToken) } : {}),
      },
    });
    return r.accessToken;
  } catch (e) {
    await markNeedsReconnect(account.id, e instanceof Error ? e.message : String(e));
    throw new Error(`${RECONNECT_MESSAGE} (${platform.toLowerCase()} token refresh failed)`);
  }
}

/**
 * A usable, decrypted access token for an upload.
 * Refreshes when the token is empty or near expiry. Marks the account as
 * expired and throws a clear message when the token can no longer be used.
 */
export async function getAccessToken(account: AccountRow, platform: Platform): Promise<string> {
  if (account.status !== "CONNECTED") throw new Error(RECONNECT_MESSAGE);

  let token: string;
  try {
    token = decryptToken(account.accessToken || "");
  } catch (e) {
    await markNeedsReconnect(account.id, e instanceof Error ? e.message : "Token decrypt failed");
    throw new Error(RECONNECT_MESSAGE);
  }

  const expiring = account.expiresAt ? account.expiresAt.getTime() <= Date.now() + EXPIRY_WINDOW_MS : false;
  if (!token || expiring) return refreshAccountToken(account, platform);
  return token;
}

/** True when a platform rejected the token, so a refresh and one retry can help. */
export function isAuthError(e: unknown) {
  const m = (e instanceof Error ? e.message : String(e)).toLowerCase();
  return /401|unauthorized|invalid_token|invalid_grant|access_token_invalid|expected oauth 2 access token|token (has )?expired|expired_token|authentication/.test(m);
}
