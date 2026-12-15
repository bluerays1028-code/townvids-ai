import { db } from "./db";
import { decryptSecret, encryptSecret } from "./crypto";

export const DEFAULT_SETTINGS: Record<string, string> = {
  "site.name": "TownVids AI",
  "site.tagline": "AI Roblox-style town videos",
  "site.logoText": "TownVids",
  "site.logoEmoji": "🎬",
  "site.logoUrl": "",
  "site.font": "",
  "site.primary": "#7c3aed",
  "site.accent": "#22d3ee",
  "site.bg": "#07060f",
  "home.heroTitle": "Turn Your Ideas Into Viral Roblox Town Videos With AI",
  "home.heroSubtitle":
    "Create hilarious, dramatic, and addictive AI-powered town videos in seconds. Generate, automate, and publish your videos effortlessly.",
  "home.ctaPrimary": "Create Video",
  "home.ctaSecondary": "Start AFK Generator",
  "home.badge": "AI town stories · Real MP4 output",
  "home.heroMedia": "",
  "home.featuresTitle": "One prompt in. A finished town video out.",
  "home.featuresSubtitle": "Story, voices, subtitles, music and rendering run on our cloud. You just pick the idea.",
  "home.footerNote": "TownVids AI. Original AI-generated town stories. Not affiliated with Roblox Corporation.",
  "home.showPricing": "true",
  "home.showShowcase": "true",
  "home.showFaq": "true",
  "home.announcement": "",
  "features.afk": "true",
  "features.social": "true",
  "features.pricing": "true",
  "features.signups": "true",
  "features.storyIdeas": "true",
  "gen.defaultEngine": "builtin",
  "gen.falModel": "fal-ai/kling-video/v1.6/standard/text-to-video",
  "gen.falKey": "",
  "gen.openaiKey": "",
  "gen.openaiBaseUrl": "https://api.openai.com/v1",
  "gen.openaiModel": "gpt-4o-mini",
  "gen.costPerVideoCents": "18",
  "gen.maxParallelScenes": "3",
  "gen.freeDailyLimit": "2",
  "gen.workerConcurrency": "1",
  "gen.stallMs": "600000",
  "afk.enabled": "true",
  "afk.maxVideosPerCampaign": "12",
  "afk.minIntervalMinutes": "5",
  "afk.dailyLimitDefault": "6",
  "social.youtubeClientId": "",
  "social.youtubeClientSecret": "",
  "social.tiktokClientKey": "",
  "social.tiktokClientSecret": "",
  "social.instagramClientId": "",
  "social.instagramClientSecret": "",
  "social.autoPublishDefault": "false",
  "billing.provider": "stripe",
  "billing.stripeKey": "",
  "billing.stripeWebhookSecret": "",
  "billing.currency": "usd",
  "seo.title": "TownVids AI — AI Roblox Town Video Generator",
  "seo.description":
    "Generate viral Roblox-style town videos with AI. Story, voices, subtitles, music and rendering. Automate with the AFK generator and publish to YouTube, TikTok and Instagram.",
  "seo.keywords": "roblox town ai video, ai video generator, brookhaven ai, shorts generator, tiktok video ai",
  "admin.notes": "",
};

const SECRET_KEYS = ["gen.falKey", "gen.openaiKey", "social.youtubeClientSecret", "social.tiktokClientSecret", "social.instagramClientSecret", "billing.stripeKey", "billing.stripeWebhookSecret"];

let cache: { at: number; map: Record<string, string> } | null = null;

export async function getSettings(force = false): Promise<Record<string, string>> {
  if (!force && cache && Date.now() - cache.at < 10000) return cache.map;
  const rows = await db.setting.findMany();
  const map: Record<string, string> = { ...DEFAULT_SETTINGS };
  for (const r of rows) map[r.key] = r.value;
  cache = { at: Date.now(), map };
  return map;
}

export async function getSetting(key: string, fallback = ""): Promise<string> {
  const s = await getSettings();
  return s[key] ?? fallback;
}

export async function setSetting(key: string, value: string) {
  const stored = SECRET_KEYS.includes(key) && value && !value.startsWith("v1.") ? encryptSecret(value) : value;
  await db.setting.upsert({ where: { key }, update: { value: stored }, create: { key, value: stored } });
  cache = null;
}

export async function setSettings(values: Record<string, string>) {
  for (const [k, v] of Object.entries(values)) await setSetting(k, v);
  cache = null;
}

export async function getSecret(key: string): Promise<string> {
  const raw = (await getSettings(true))[key] || "";
  return raw ? decryptSecret(raw) : "";
}

export async function publicSettings() {
  const s = await getSettings();
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(s)) if (!SECRET_KEYS.includes(k)) out[k] = v;
  return out;
}
