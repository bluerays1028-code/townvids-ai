import { db } from "../db";
import { processVideo } from "./pipeline";
import { logError } from "../ratelimit";
import { getSettings } from "../settings";

const active = new Set<string>();

/** True when a worker has written a heartbeat in the last 60 seconds. */
export async function workerIsAlive() {
  const s = await getSettings();
  const last = s["worker.lastSeen"];
  if (!last) return false;
  return Date.now() - new Date(last).getTime() < 60000;
}

/**
 * True when renders must run only in the separate worker process. On Railway
 * the Docker entrypoint sets WORKER_ONLY=1, so API and page requests never
 * share CPU or the event loop with a render.
 */
function workerOnly() {
  return process.env.WORKER_ONLY === "1" || Boolean(process.env.RAILWAY_ENVIRONMENT);
}

/**
 * Renders a queued video inside the web process.
 * Only used when no background worker is running, so single-process installs still work.
 */
export function startProcessing(videoId: string) {
  if (workerOnly()) return;
  if (active.has(videoId)) return;
  active.add(videoId);
  setTimeout(async () => {
    try {
      await processVideo(videoId);
    } catch (e) {
      await logError("Background video job crashed", { videoId, error: String(e) });
    } finally {
      active.delete(videoId);
    }
  }, 50);
}

/** Kicks jobs only when the cloud worker is not running. */
export async function kickIfNoWorker(videoIds: string[]) {
  if (workerOnly()) return;
  if (await workerIsAlive()) return;
  for (const id of videoIds) startProcessing(id);
}

export async function queueHealth() {
  const [queued, processing] = await Promise.all([
    db.video.count({ where: { status: "QUEUED" } }),
    db.video.count({ where: { status: "PROCESSING" } }),
  ]);
  return { queued, processing, workerAlive: await workerIsAlive() };
}
