import fs from "fs/promises";
import path from "path";
import { getSettings } from "../settings";
import { STORAGE } from "../generation/media";

export type Platform = "YOUTUBE" | "TIKTOK" | "INSTAGRAM";

export const PLATFORM_INFO: Record<Platform, { label: string; scopes: string[]; docs: string; needs: string[] }> = {
  YOUTUBE: {
    label: "YouTube / Shorts",
    scopes: ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"],
    docs: "https://developers.google.com/youtube/v3/guides/uploading_a_video",
    needs: ["Google Cloud project", "YouTube Data API v3 enabled", "OAuth consent screen with upload scope", "Quota: 1600 units per upload"],
  },
  TIKTOK: {
    label: "TikTok",
    scopes: ["user.info.basic", "video.upload", "video.publish"],
    docs: "https://developers.tiktok.com/doc/content-posting-api-get-started",
    needs: ["TikTok developer app", "Content Posting API product added", "App approved for direct post (or use inbox upload)"],
  },
  INSTAGRAM: {
    label: "Instagram Reels",
    scopes: ["instagram_basic", "instagram_content_publish", "pages_show_list", "business_management"],
    docs: "https://developers.facebook.com/docs/instagram-api/guides/content-publishing",
    needs: ["Meta app (Facebook Login for Business)", "Instagram Business or Creator account linked to a Page", "App Review for content publishing"],
  },
};

export async function platformConfig(platform: Platform) {
  const s = await getSettings();
  if (platform === "YOUTUBE") {
    const id = s["social.youtubeClientId"] || process.env.YOUTUBE_CLIENT_ID || "";
    const secret = (await (await import("../settings")).getSecret("social.youtubeClientSecret")) || process.env.YOUTUBE_CLIENT_SECRET || "";
    return { clientId: id, clientSecret: secret, configured: Boolean(id && secret) };
  }
  if (platform === "TIKTOK") {
    const id = s["social.tiktokClientKey"] || process.env.TIKTOK_CLIENT_KEY || "";
    const secret = (await (await import("../settings")).getSecret("social.tiktokClientSecret")) || process.env.TIKTOK_CLIENT_SECRET || "";
    return { clientId: id, clientSecret: secret, configured: Boolean(id && secret) };
  }
  const id = s["social.instagramClientId"] || process.env.INSTAGRAM_CLIENT_ID || "";
  const secret = (await (await import("../settings")).getSecret("social.instagramClientSecret")) || process.env.INSTAGRAM_CLIENT_SECRET || "";
  return { clientId: id, clientSecret: secret, configured: Boolean(id && secret) };
}

export function redirectUri(platform: Platform, baseUrl: string) {
  // An explicit <PLATFORM>_REDIRECT_URI wins, so a host can pin the exact URI.
  const override = process.env[`${platform}_REDIRECT_URI`];
  if (override) return override;
  return `${baseUrl}/api/social/${platform.toLowerCase()}/callback`;
}

export async function buildAuthUrl(platform: Platform, state: string, baseUrl: string): Promise<string | null> {
  const cfg = await platformConfig(platform);
  if (!cfg.configured) return null;
  const uri = redirectUri(platform, baseUrl);
  if (platform === "YOUTUBE") {
    const p = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: uri,
      response_type: "code",
      scope: PLATFORM_INFO.YOUTUBE.scopes.join(" "),
      access_type: "offline",
      prompt: "consent",
      state,
      include_granted_scopes: "true",
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
  }
  if (platform === "TIKTOK") {
    const p = new URLSearchParams({
      client_key: cfg.clientId,
      scope: PLATFORM_INFO.TIKTOK.scopes.join(","),
      response_type: "code",
      redirect_uri: uri,
      state,
    });
    return `https://www.tiktok.com/v2/auth/authorize/?${p}`;
  }
  const p = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: uri,
    response_type: "code",
    scope: PLATFORM_INFO.INSTAGRAM.scopes.join(","),
    state,
  });
  return `https://www.facebook.com/v21.0/dialog/oauth?${p}`;
}

export async function exchangeCode(platform: Platform, code: string, baseUrl: string) {
  const cfg = await platformConfig(platform);
  const uri = redirectUri(platform, baseUrl);
  if (!cfg.configured) throw new Error(`${platform} is not configured yet.`);
  if (platform === "YOUTUBE") {
    const body = new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: uri,
      grant_type: "authorization_code",
    });
    const res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error_description || "YouTube token exchange failed");
    const ch = await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", {
      headers: { authorization: `Bearer ${data.access_token}` },
    });
    const chData = await ch.json();
    const name = chData.items?.[0]?.snippet?.title || "YouTube channel";
    const id = chData.items?.[0]?.id;
    return { accessToken: data.access_token, refreshToken: data.refresh_token, expiresAt: new Date(Date.now() + (data.expires_in ?? 3600) * 1000), scope: PLATFORM_INFO.YOUTUBE.scopes.join(" "), accountName: name, accountId: id };
  }
  if (platform === "TIKTOK") {
    const body = new URLSearchParams({
      client_key: cfg.clientId,
      client_secret: cfg.clientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: uri,
    });
    const res = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error_description || "TikTok token exchange failed");
    const me = await fetch("https://open.tiktokapis.com/v2/user/info/?fields=display_name,username,open_id", {
      headers: { authorization: `Bearer ${data.access_token}` },
    });
    const meData = await me.json();
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: new Date(Date.now() + (data.expires_in ?? 86400) * 1000),
      scope: data.scope,
      accountName: meData.data?.user?.display_name || meData.data?.user?.username || "TikTok account",
      accountId: data.open_id,
    };
  }
  const tokenRes = await fetch(`https://graph.facebook.com/v21.0/oauth/access_token?${new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, redirect_uri: uri, code })}`);
  const tok = await tokenRes.json();
  if (tok.error) throw new Error(tok.error.message || "Instagram token exchange failed");
  type Page = { id: string; name: string; access_token?: string; instagram_business_account?: { id: string } };
  const pages = (await fetch(
    `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,access_token,instagram_business_account&access_token=${tok.access_token}`,
  ).then((r) => r.json())) as { data?: Page[]; error?: { message?: string } };
  if (pages.error) throw new Error(pages.error.message || "Could not read your Facebook Pages.");
  // Instagram publishing needs the Instagram Business account ID, not the Page ID.
  const page = (pages.data || []).find((p) => p.instagram_business_account?.id);
  if (!page) {
    throw new Error(
      "No Instagram Business account is linked to your Facebook Page. Link one, then connect Instagram again.",
    );
  }
  return {
    accessToken: page.access_token || tok.access_token,
    refreshToken: null,
    expiresAt: page.access_token ? null : new Date(Date.now() + 5184000 * 1000),
    scope: PLATFORM_INFO.INSTAGRAM.scopes.join(","),
    accountName: page.name || "Instagram account",
    accountId: page.instagram_business_account!.id,
  };
}

export async function refreshToken(platform: Platform, refresh: string) {
  const cfg = await platformConfig(platform);
  if (platform === "YOUTUBE") {
    const body = new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, refresh_token: refresh, grant_type: "refresh_token" });
    const res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body });
    const d = await res.json();
    if (!res.ok) throw new Error(`YouTube token refresh failed: ${d.error_description || d.error || res.status}`);
    if (!d.access_token) throw new Error("YouTube token refresh failed: no access token returned");
    return { accessToken: d.access_token as string, refreshToken: d.refresh_token as string | undefined, expiresAt: new Date(Date.now() + (d.expires_in ?? 3600) * 1000) };
  }
  if (platform === "TIKTOK") {
    const body = new URLSearchParams({ client_key: cfg.clientId, client_secret: cfg.clientSecret, grant_type: "refresh_token", refresh_token: refresh });
    const res = await fetch("https://open.tiktokapis.com/v2/oauth/token/", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body });
    const d = await res.json();
    if (!res.ok || d.error) throw new Error(`TikTok token refresh failed: ${d.error_description || d.error || res.status}`);
    if (!d.access_token) throw new Error("TikTok token refresh failed: no access token returned");
    // TikTok returns a new refresh token on every refresh. Save it.
    return { accessToken: d.access_token as string, refreshToken: d.refresh_token as string | undefined, expiresAt: new Date(Date.now() + (d.expires_in ?? 86400) * 1000) };
  }
  throw new Error("Instagram tokens are long lived. Reconnect if it expired.");
}

export function videoAbsPath(filePath: string | null) {
  if (!filePath) throw new Error("This video has no rendered file yet.");
  const name = path.basename(filePath);
  return path.join(STORAGE, "videos", name);
}

export async function uploadYouTube(opts: {
  accessToken: string;
  file: string;
  title: string;
  description: string;
  hashtags: string;
  thumbnail?: string | null;
}) {
  if (!opts.accessToken) throw new Error("YouTube needs a new login. Reconnect the account.");
  const meta = {
    snippet: {
      title: opts.title.slice(0, 95),
      description: `${opts.description}\n\n${opts.hashtags}`.slice(0, 4900),
      tags: opts.hashtags.split(/[\s,]+/).filter(Boolean).map((t) => t.replace(/^#/, "")).slice(0, 15),
      categoryId: "24",
    },
    status: { privacyStatus: "public", selfDeclaredMadeForKids: false, madeForKids: false },
  };
  const size = (await fs.stat(opts.file)).size;
  const init = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: {
      authorization: `Bearer ${opts.accessToken}`,
      "content-type": "application/json; charset=UTF-8",
      "x-upload-content-length": String(size),
      "x-upload-content-type": "video/mp4",
    },
    body: JSON.stringify(meta),
  });
  if (!init.ok) throw new Error(`YouTube upload init failed: ${(await init.text()).slice(0, 300)}`);
  const uploadUrl = init.headers.get("location");
  if (!uploadUrl) throw new Error("YouTube did not return an upload URL");
  const buf = await fs.readFile(opts.file);
  const up = await fetch(uploadUrl, { method: "PUT", headers: { "content-type": "video/mp4", "content-length": String(buf.length) }, body: buf });
  const data = await up.json().catch(() => ({}));
  if (!up.ok) throw new Error(`YouTube upload failed: ${JSON.stringify(data).slice(0, 300)}`);
  return { id: data.id as string, url: `https://youtube.com/shorts/${data.id}`, raw: JSON.stringify(data).slice(0, 2000) };
}

export async function uploadTikTok(opts: { accessToken: string; file: string; title: string; description: string; hashtags: string }) {
  if (!opts.accessToken) throw new Error("TikTok needs a new login. Reconnect the account.");
  const buf = await fs.readFile(opts.file);
  const chunkSize = Math.min(buf.length, 10 * 1024 * 1024);
  const init = await fetch("https://open.tiktokapis.com/v2/post/publish/video/init/", {
    method: "POST",
    headers: { authorization: `Bearer ${opts.accessToken}`, "content-type": "application/json" },
    body: JSON.stringify({
      post_info: {
        title: `${opts.title} ${opts.hashtags}`.slice(0, 2100),
        privacy_level: "PUBLIC_TO_EVERYONE",
        disable_duet: false,
        disable_comment: false,
        disable_stitch: false,
        video_cover_timestamp_ms: 1000,
      },
      source_info: { source: "FILE_UPLOAD", video_size: buf.length, chunk_size: chunkSize, total_chunk_count: Math.ceil(buf.length / chunkSize) },
    }),
  });
  const data = await init.json();
  if (!init.ok || data.error?.code) throw new Error(`TikTok init failed: ${JSON.stringify(data).slice(0, 300)}`);
  const uploadUrl = data.data.upload_url as string;
  const publishId = data.data.publish_id as string;
  const put = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      "content-type": "video/mp4",
      "content-range": `bytes 0-${buf.length - 1}/${buf.length}`,
      "content-length": String(buf.length),
    },
    body: buf,
  });
  if (!put.ok) throw new Error(`TikTok upload failed: ${put.status}`);
  return { id: publishId, url: "", raw: JSON.stringify(data).slice(0, 2000) };
}

export async function uploadInstagram(opts: { accessToken: string; accountId: string; publicUrl: string; caption: string }) {
  if (!opts.accessToken) throw new Error("Instagram needs a new login. Reconnect the account.");
  if (!/^https:\/\//.test(opts.publicUrl)) throw new Error("Instagram needs a public HTTPS video URL. Set the site URL in Owner settings.");
  const create = await fetch(`https://graph.facebook.com/v21.0/${opts.accountId}/media`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ media_type: "REELS", video_url: opts.publicUrl, caption: opts.caption.slice(0, 2200), access_token: opts.accessToken }),
  });
  const created = await create.json();
  if (created.error) throw new Error(created.error.message);
  const containerId = created.id as string;
  for (let i = 0; i < 30; i++) {
    const st = await fetch(`https://graph.facebook.com/v21.0/${containerId}?fields=status_code&access_token=${opts.accessToken}`).then((r) => r.json());
    if (st.status_code === "FINISHED") break;
    if (st.status_code === "ERROR") throw new Error("Instagram could not process the video.");
    await new Promise((r) => setTimeout(r, 5000));
  }
  const pub = await fetch(`https://graph.facebook.com/v21.0/${opts.accountId}/media_publish`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ creation_id: containerId, access_token: opts.accessToken }),
  });
  const published = await pub.json();
  if (published.error) throw new Error(published.error.message);
  return { id: published.id as string, url: "", raw: JSON.stringify(published).slice(0, 2000) };
}
