/**
 * Tiny in-process TTL cache for read-heavy database queries.
 * Each server process keeps its own copy. Writes call invalidate() to clear
 * stale entries; short TTLs keep data fresh across the web and worker processes.
 */
type Entry = { value: unknown; expires: number };

const g = globalThis as unknown as {
  __tvCache?: Map<string, Entry>;
  __tvInflight?: Map<string, Promise<unknown>>;
};

const store = (g.__tvCache ??= new Map<string, Entry>());
const inflight = (g.__tvInflight ??= new Map<string, Promise<unknown>>());

/** Returns a cached value, or runs fn and caches the result for ttlMs. */
export async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as T;
  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;
  const job = (async () => {
    try {
      const value = await fn();
      store.set(key, { value, expires: Date.now() + ttlMs });
      if (store.size > 500) {
        const now = Date.now();
        for (const [k, v] of store) if (v.expires <= now) store.delete(k);
      }
      return value;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, job);
  return job;
}

/** Removes every cached entry whose key starts with prefix. "" clears all. */
export function invalidate(prefix: string) {
  for (const key of store.keys()) {
    if (!prefix || key.startsWith(prefix)) store.delete(key);
  }
}
