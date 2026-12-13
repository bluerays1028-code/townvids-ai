import { db } from "./db";

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: limit - 1 };
  }
  b.count++;
  return { ok: b.count <= limit, remaining: Math.max(0, limit - b.count) };
}

export async function logError(message: string, meta: unknown = {}) {
  try {
    await db.errorLog.create({ data: { level: "error", message: message.slice(0, 900), meta: JSON.stringify(meta).slice(0, 4000) } });
  } catch {
    /* ignore */
  }
}
