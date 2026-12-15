/**
 * TownVids 3D chunk renderer.
 * Started by lib/generation/town3d/movie.ts with a JSON job file.
 * Renders one frame range, encodes it to an MP4 chunk, and reports progress
 * over IPC so the parent can keep the same progress stages in the UI.
 */
import fs from "fs/promises";
import { renderTownChunk, type TownChunkJob } from "../lib/generation/town3d/movie";

const jobFile = process.argv[2];
if (!jobFile) {
  console.error("render-worker: missing job file");
  process.exit(2);
}

(async () => {
  const job = JSON.parse(await fs.readFile(jobFile, "utf8")) as TownChunkJob;
  let last = 0;
  const res = await renderTownChunk(job, (done, total) => {
    if (typeof process.send === "function" && (done - last >= 2 || done === total)) {
      last = done;
      process.send({ type: "progress", done });
    }
  });
  if (typeof process.send === "function") process.send({ type: "done", thumb: res.thumb, frames: res.frames });
  process.exit(0);
})().catch((e) => {
  console.error(e instanceof Error ? e.stack || e.message : String(e));
  process.exit(1);
});
