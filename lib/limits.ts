import { db } from "./db";
import { getPlan } from "./plans";
import { HttpError } from "./auth";

// The owner account never pays and never hits a limit.
export function isUnlimitedUser(user: { role: string } | null | undefined) {
  return user?.role === "OWNER";
}

export async function checkQuota(userId: string, opts: { durationSec: number; needAfk?: boolean; needSocial?: boolean }) {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) throw new HttpError(401, "Account not found.");
  if (user.banned) throw new HttpError(403, "This account is suspended.");
  const plan = await getPlan(user.plan);

  const dailyLimit = user.dailyLimitOverride ?? plan.dailyVideos;
  const monthlyLimit = user.monthlyLimitOverride ?? plan.monthlyVideos;
  const maxDuration = plan.maxDuration;

  if (user.role !== "OWNER") {
    if (opts.durationSec > maxDuration) throw new HttpError(403, `Your ${plan.name} plan allows videos up to ${maxDuration}s.`);
    if (opts.needAfk && !plan.afkAllowed) throw new HttpError(403, "The AFK generator needs a Pro or Premium plan.");
    if (opts.needSocial && !plan.socialAllowed) throw new HttpError(403, "Social publishing needs a Pro or Premium plan.");
    const startDay = new Date();
    startDay.setHours(0, 0, 0, 0);
    const startMonth = new Date(startDay.getFullYear(), startDay.getMonth(), 1);
    const dayCount = await db.video.count({ where: { userId, createdAt: { gte: startDay } } });
    if (dayCount >= dailyLimit) throw new HttpError(429, `Daily limit reached (${dailyLimit}). Resets at midnight.`);
    const monthCount = await db.video.count({ where: { userId, createdAt: { gte: startMonth } } });
    if (monthCount >= monthlyLimit) throw new HttpError(429, `Monthly limit reached (${monthlyLimit}).`);
  }
  return { plan, user };
}

export async function usageSummary(userId: string) {
  const startDay = new Date();
  startDay.setHours(0, 0, 0, 0);
  const [today, month, total] = await Promise.all([
    db.video.count({ where: { userId, createdAt: { gte: startDay } } }),
    db.video.count({ where: { userId, createdAt: { gte: new Date(startDay.getFullYear(), startDay.getMonth(), 1) } } }),
    db.video.count({ where: { userId } }),
  ]);
  const cost = await db.video.aggregate({ where: { userId }, _sum: { costCents: true } });
  return { today, month, total, costCents: cost._sum.costCents ?? 0 };
}
