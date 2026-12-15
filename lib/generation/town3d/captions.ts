/**
 * Clean viral hook captions. Inter is turned into vector paths with
 * opentype.js, so no system fonts are needed on the server.
 */
import fs from "fs";
import path from "path";
import sharp from "sharp";
import { stripStageTags } from "../text";

type Font = {
  getPath(text: string, x: number, y: number, size: number): { toPathData(): string };
  getAdvanceWidth(text: string, size: number): number;
};

let font: Font | null = null;
let fontTried = false;

function loadFont(): Font | null {
  if (font || fontTried) return font;
  fontTried = true;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const opentype = require("opentype.js");
    const file = path.join(process.cwd(), "public", "fonts", "Inter-SemiBold.ttf");
    font = opentype.parse(fs.readFileSync(file).buffer) as Font;
  } catch {
    font = null;
  }
  return font;
}

export function wrapCaption(text: string, maxChars = 26, maxLines = 2): string[] {
  const words = stripStageTags(text).split(" ").filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if (cur && (cur + " " + w).length > maxChars) {
      lines.push(cur);
      cur = w;
    } else {
      cur = cur ? `${cur} ${w}` : w;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1].replace(/[.,;:]$/, "")}…`;
    return kept;
  }
  return lines;
}

export type CaptionOverlay = { data: Buffer; width: number; height: number; y: number };

const captionCache = new Map<string, Promise<CaptionOverlay | null>>();
const CAPTION_CACHE_MAX = 48;

/**
 * Rasterizes one caption into an RGBA strip that is blended onto the frame.
 * White Inter with a soft drop shadow, lower third, centred.
 * Results are cached, so the same caption text is built only once.
 */
export function buildCaption(text: string, W: number, H: number): Promise<CaptionOverlay | null> {
  const cleanText = stripStageTags(text);
  const key = `${W}x${H}|${cleanText}`;
  const hit = captionCache.get(key);
  if (hit) return hit;
  const job = buildCaptionUncached(cleanText, W, H);
  if (captionCache.size >= CAPTION_CACHE_MAX) {
    const first = captionCache.keys().next().value;
    if (first !== undefined) captionCache.delete(first);
  }
  captionCache.set(key, job);
  return job;
}

async function buildCaptionUncached(text: string, W: number, H: number): Promise<CaptionOverlay | null> {
  const f = loadFont();
  const clean = stripStageTags(text);
  if (!f || !clean) return null;
  const size = Math.round(W * 0.048);
  const lineH = Math.round(size * 1.32);
  const lines = wrapCaption(clean, Math.round(W / (size * 0.58)), 2);
  const bandH = Math.max(lineH * 3, Math.round(H * 0.2));
  // Centered white hook caption for viral vertical edits.
  const y0 = Math.round(H * 0.43 - bandH / 2);
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${bandH}"><defs><filter id="sh" x="-20%" y="-40%" width="140%" height="200%"><feGaussianBlur stdDeviation="${Math.round(size * 0.14)}"/></filter></defs>`;
  const totalH = lines.length * lineH;
  const startY = bandH / 2 - totalH / 2 + lineH * 0.78;
  const shadow: string[] = [];
  const white: string[] = [];
  lines.forEach((line, i) => {
    const wpx = f.getAdvanceWidth(line, size);
    const x = (W - wpx) / 2;
    const y = startY + i * lineH;
    shadow.push(f.getPath(line, x, y + Math.round(size * 0.09), size).toPathData());
    white.push(f.getPath(line, x, y, size).toPathData());
  });
  svg += `<g fill="#05060a" opacity="0.55" filter="url(#sh)">${shadow.map((d) => `<path d="${d}"/>`).join("")}</g>`;
  svg += `<g fill="#ffffff">${white.map((d) => `<path d="${d}"/>`).join("")}</g>`;
  svg += "</svg>";
  const { data, info } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, y: y0 };
}

/** Alpha blend a caption strip into an RGB frame buffer. */
export function blendCaption(
  rgb: Uint8ClampedArray,
  W: number,
  H: number,
  cap: CaptionOverlay,
  alpha: number,
) {
  if (alpha <= 0.01) return;
  const { data, width: cw, height: ch, y: cy } = cap;
  for (let y = 0; y < ch; y++) {
    const dy = y + cy;
    if (dy < 0 || dy >= H) continue;
    for (let x = 0; x < cw; x++) {
      const a = (data[(y * cw + x) * 4 + 3] / 255) * alpha;
      if (a <= 0.004) continue;
      const o = (dy * W + x) * 3;
      const i = (y * cw + x) * 4;
      rgb[o] = rgb[o] * (1 - a) + data[i] * a;
      rgb[o + 1] = rgb[o + 1] * (1 - a) + data[i + 1] * a;
      rgb[o + 2] = rgb[o + 2] * (1 - a) + data[i + 2] * a;
    }
  }
}
