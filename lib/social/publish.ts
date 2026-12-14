import { db } from "../db";
import { getSettings } from "../settings";
import { uploadYouTube, uploadTikTok, uploadInstagram, videoAbsPath, type Platform } from "./index";
import { getAccessToken, markNeedsReconnect, refreshAccountToken, isAuthError } from "./tokens";
import { logError } from "../ratelimit";
import { siteUrl } from "../site-url";

export async function runPublish(opts: {
  videoId: string;
  platform: Platform;
  title: string;
  description: string;
  hashtags: string;
  scheduledFor?: Date | null;
}) {
  const video = await db.video.findUnique({ where: { id: opts.videoId }, include: { user: true } });
  if (!video) throw new Error("Video not found");
  const account = await db.socialAccount.findUnique({ where: { userId_platform: { userId: video.userId, platform: opts.platform } } });
  if (!account || account.status !== "CONNECTED" || !account.accessToken) {
    throw new Error(`${opts.platform} is not connected. Connect the account first.`);
  }
  const record = await db.publishRecord.create({
    data: {
      videoId: video.id,
      platform: opts.platform,
      title: opts.title,
      description: opts.description,
      hashtags: opts.hashtags,
      scheduledFor: opts.scheduledFor ?? null,
      status: "UPLOADING",
    },
  });

  try {
    // Decrypt the saved token and refresh it before the upload when it is old.
    let accessToken = await getAccessToken(account, opts.platform);
    const file = videoAbsPath(video.filePath);
    let result: { id: string; url: string; raw: string };

    const upload = async (token: string) => {
      if (opts.platform === "YOUTUBE") {
        return uploadYouTube({ accessToken: token, file, title: opts.title, description: opts.description, hashtags: opts.hashtags });
      }
      if (opts.platform === "TIKTOK") {
        return uploadTikTok({ accessToken: token, file, title: opts.title, description: opts.description, hashtags: opts.hashtags });
      }
      const s = await getSettings();
      if (!s["social.instagramClientId"]) throw new Error("Instagram is not configured.");
      const publicUrl = `${siteUrl()}${video.filePath}`;
      return uploadInstagram({ accessToken: token, accountId: account.accountId || "", publicUrl, caption: `${opts.title}\n\n${opts.description}\n\n${opts.hashtags}` });
    };

    try {
      result = await upload(accessToken);
    } catch (e) {
      // The platform rejected the token (for example access_token_invalid).
      // Refresh once from the saved refresh token, then retry one time.
      if (!isAuthError(e)) throw e;
      await logError("Publish auth rejected, trying a refresh", {
        platform: opts.platform,
        videoId: video.id,
        message: e instanceof Error ? e.message : String(e),
      });
      try {
        accessToken = await refreshAccountToken(account, opts.platform);
        result = await upload(accessToken);
      } catch (retryError) {
        await markNeedsReconnect(account.id, retryError instanceof Error ? retryError.message : "Upload rejected after refresh");
        throw retryError;
      }
    }

    return await db.publishRecord.update({
      where: { id: record.id },
      data: { status: "PUBLISHED", remoteId: result.id, remoteUrl: result.url || null },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await logError("Publish failed", { videoId: video.id, platform: opts.platform, message });
    await db.publishRecord.update({ where: { id: record.id }, data: { status: "FAILED", error: message.slice(0, 500) } });
    throw new Error(message);
  }
}
