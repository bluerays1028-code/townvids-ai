import { db } from "../db";
import { getSettings } from "../settings";
import { uploadYouTube, uploadTikTok, uploadInstagram, refreshToken, videoAbsPath, type Platform } from "./index";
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
    let accessToken = account.accessToken;
    if (account.expiresAt && account.expiresAt.getTime() < Date.now() + 60000 && account.refreshToken) {
      const r = await refreshToken(opts.platform, account.refreshToken);
      accessToken = r.accessToken;
      await db.socialAccount.update({ where: { id: account.id }, data: { accessToken, expiresAt: r.expiresAt } });
    }
    const file = videoAbsPath(video.filePath);
    let result: { id: string; url: string; raw: string };

    if (opts.platform === "YOUTUBE") {
      result = await uploadYouTube({ accessToken, file, title: opts.title, description: opts.description, hashtags: opts.hashtags });
    } else if (opts.platform === "TIKTOK") {
      result = await uploadTikTok({ accessToken, file, title: opts.title, description: opts.description, hashtags: opts.hashtags });
    } else {
      const s = await getSettings();
      const publicUrl = `${siteUrl()}${video.filePath}`;
      if (!s["social.instagramClientId"]) throw new Error("Instagram is not configured.");
      result = await uploadInstagram({ accessToken, accountId: account.accountId || "", publicUrl, caption: `${opts.title}\n\n${opts.description}\n\n${opts.hashtags}` });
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
