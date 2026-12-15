import { db } from "./db";
import { cached } from "./cache";

export type PlanShape = {
  id: string;
  name: string;
  priceCents: number;
  interval: string;
  dailyVideos: number;
  monthlyVideos: number;
  maxDuration: number;
  afkAllowed: boolean;
  socialAllowed: boolean;
  aiModels: string;
  features: string[];
  active: boolean;
  sortOrder: number;
};

export const DEFAULT_PLANS: PlanShape[] = [
  {
    id: "FREE",
    name: "Free",
    priceCents: 0,
    interval: "month",
    dailyVideos: 2,
    monthlyVideos: 20,
    maxDuration: 30,
    afkAllowed: false,
    socialAllowed: false,
    aiModels: "builtin",
    features: ["2 videos per day", "Up to 30s videos", "Auto subtitles + voices", "Video library"],
    active: true,
    sortOrder: 0,
  },
  {
    id: "PRO",
    name: "Pro",
    priceCents: 1900,
    interval: "month",
    dailyVideos: 10,
    monthlyVideos: 200,
    maxDuration: 60,
    afkAllowed: true,
    socialAllowed: true,
    aiModels: "builtin,ai-video",
    features: ["10 videos per day", "Up to 60s videos", "AFK cloud generator", "Auto publish to YouTube, TikTok, Instagram"],
    active: true,
    sortOrder: 1,
  },
  {
    id: "PREMIUM",
    name: "Premium",
    priceCents: 4900,
    interval: "month",
    dailyVideos: 40,
    monthlyVideos: 900,
    maxDuration: 300,
    afkAllowed: true,
    socialAllowed: true,
    aiModels: "builtin,ai-video,premium-models",
    features: ["40 videos per day", "Up to 300s videos", "Priority render queue", "Premium AI video models", "Full social automation"],
    active: true,
    sortOrder: 2,
  },
];

export async function getPlans(): Promise<PlanShape[]> {
  return cached("plans", 10000, async () => {
    const rows = await db.plan.findMany({ orderBy: { sortOrder: "asc" } });
    if (!rows.length) return DEFAULT_PLANS;
    return rows.map((r) => ({
      ...r,
      features: safeJson<string[]>(r.features, []),
    }));
  });
}

export async function getPlan(id: string): Promise<PlanShape> {
  const plans = await getPlans();
  return plans.find((p) => p.id === id) ?? plans[0];
}

export function safeJson<T>(s: string | null | undefined, fallback: T): T {
  try {
    return s ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
}
