import fs from "fs/promises";
import path from "path";
import { STORAGE } from "@/lib/generation/media";

export const runtime = "nodejs";

const TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".srt": "text/plain; charset=utf-8",
  ".vtt": "text/vtt",
};

export async function GET(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path: parts } = await ctx.params;
  const dir = parts[0];
  if (!["videos", "thumbs", "frames"].includes(dir)) return new Response("Not found", { status: 404 });
  const file = path.join(STORAGE, dir, path.basename(parts.slice(1).join("/")));
  let stat;
  try {
    stat = await fs.stat(file);
  } catch {
    return new Response("Not found", { status: 404 });
  }
  const ext = path.extname(file).toLowerCase();
  const type = TYPES[ext] ?? "application/octet-stream";
  const range = req.headers.get("range");
  const name = path.basename(file);

  if (range && type === "video/mp4") {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    const start = m && m[1] ? parseInt(m[1], 10) : 0;
    const end = m && m[2] ? parseInt(m[2], 10) : Math.min(stat.size - 1, start + 2_000_000);
    const handle = await fs.open(file, "r");
    const buf = Buffer.alloc(end - start + 1);
    await handle.read(buf, 0, buf.length, start);
    await handle.close();
    return new Response(buf, {
      status: 206,
      headers: {
        "content-type": type,
        "accept-ranges": "bytes",
        "content-range": `bytes ${start}-${end}/${stat.size}`,
        "content-length": String(buf.length),
        "cache-control": "public, max-age=31536000, immutable",
      },
    });
  }

  const buf = await fs.readFile(file);
  return new Response(buf, {
    headers: {
      "content-type": type,
      "content-length": String(buf.length),
      "accept-ranges": "bytes",
      "cache-control": "public, max-age=31536000, immutable",
      "content-disposition": ext === ".mp4" || ext === ".srt" ? `inline; filename="${name}"` : "inline",
    },
  });
}
