import os from "os";

/** Runs async work over a list with a fixed maximum number of workers. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  if (!items.length) return out;
  let next = 0;
  const workers = Math.max(1, Math.min(items.length, Math.floor(limit) || 1));
  await Promise.all(
    Array.from({ length: workers }, async () => {
      for (;;) {
        const index = next++;
        if (index >= items.length) return;
        out[index] = await worker(items[index], index);
      }
    }),
  );
  return out;
}

export function cpuCount() {
  return typeof os.availableParallelism === "function" ? os.availableParallelism() : os.cpus().length;
}

/** Parallel workers for speech synthesis (network bound, so a little above CPU count). */
export function ttsConcurrency() {
  const env = parseInt(process.env.TTS_CONCURRENCY || "", 10);
  if (Number.isFinite(env) && env > 0) return Math.min(12, env);
  return Math.max(2, Math.min(6, cpuCount()));
}

/** Parallel workers for sharp/ffmpeg frame work inside this process. */
export function frameConcurrency() {
  const env = parseInt(process.env.FRAME_CONCURRENCY || "", 10);
  if (Number.isFinite(env) && env > 0) return Math.min(8, env);
  return Math.max(2, Math.min(4, cpuCount()));
}
