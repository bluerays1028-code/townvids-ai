/**
 * Temp-file cleanup for render jobs.
 * Removes old orphaned frame folders, audio chunks and intermediate render
 * files so long videos never fill the disk (ENOSPC).
 */
import fs from "fs/promises";
import os from "os";
import path from "path";
import { STORAGE } from "./media";

export const TEMP_MAX_AGE_MS = 30 * 60 * 1000;

/** Newest modification time in a folder tree, so active renders are never purged. */
async function newestMtime(full: string, depth = 0): Promise<number> {
  const stat = await fs.stat(full);
  let newest = stat.mtimeMs;
  if (stat.isDirectory() && depth < 3) {
    const entries = await fs.readdir(full, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const t = await newestMtime(path.join(full, entry.name), depth + 1).catch(() => 0);
      if (t > newest) newest = t;
    }
  }
  return newest;
}

async function purgeDir(
  dir: string,
  opts: { maxAgeMs: number; prefixes?: string[]; filesOnly?: boolean },
): Promise<number> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  let removed = 0;
  const cutoff = Date.now() - opts.maxAgeMs;
  for (const entry of entries) {
    if (opts.prefixes && !opts.prefixes.some((prefix) => entry.name.startsWith(prefix))) continue;
    if (opts.filesOnly && !entry.isFile()) continue;
    const full = path.join(dir, entry.name);
    try {
      const newest = await newestMtime(full);
      if (newest > cutoff) continue;
      await fs.rm(full, { recursive: true, force: true });
      removed++;
    } catch {
      /* file vanished or is locked: leave it for the next cleanup */
    }
  }
  return removed;
}

/**
 * Deletes orphaned temp files older than maxAgeMs (default 30 minutes).
 * Covers the storage temp/cache folders and our own temp folders in /tmp.
 */
export async function cleanupOrphanedTemps(opts: { maxAgeMs?: number } = {}): Promise<number> {
  const maxAgeMs = Math.max(60000, opts.maxAgeMs ?? TEMP_MAX_AGE_MS);
  const removed = await Promise.all([
    purgeDir(path.join(STORAGE, "tmp"), { maxAgeMs }),
    purgeDir(path.join(STORAGE, "frames"), { maxAgeMs }),
    purgeDir(path.join(STORAGE, "audio"), { maxAgeMs }),
    purgeDir(path.join(STORAGE, "videos"), {
      maxAgeMs,
      prefixes: [".townchunks-", ".townsingle-", ".townaudio-", "tmp-"],
    }),
    purgeDir(os.tmpdir(), {
      maxAgeMs,
      prefixes: ["townvids-", "job-", "fal-", "townchunks-", "townsingle-"],
    }),
  ]);
  return removed.reduce((a, b) => a + b, 0);
}

/** Deletes one temp folder. Safe to call when the folder is already gone. */
export async function removeTempDir(dir: string | null | undefined): Promise<void> {
  if (!dir) return;
  await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
}
