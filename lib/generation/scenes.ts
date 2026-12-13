import sharp from "sharp";
import path from "path";
import { character } from "./cast";
import { measureText, textSvg } from "./pixelfont";
import type { Scene } from "./story";

type Palette = { skyTop: string; skyBottom: string; ground: string; road: string; bld: string[]; accent: string };

const PALETTES: Record<string, Palette> = {
  day: { skyTop: "#5ec8ff", skyBottom: "#cfeeff", ground: "#6fce6f", road: "#3f4652", bld: ["#f2b56b", "#e98f8f", "#8fd0f0", "#c7a6f5", "#f5e18b"], accent: "#ffd447" },
  sunset: { skyTop: "#ff8a5c", skyBottom: "#ffd6a5", ground: "#4f9f5a", road: "#3a3f4c", bld: ["#e8795e", "#d4698a", "#a97cc9", "#e9a55f", "#f0c96b"], accent: "#ffcb6b" },
  night: { skyTop: "#150f34", skyBottom: "#3a2a6b", ground: "#1f5b3a", road: "#20232c", bld: ["#3b3370", "#4b3f86", "#2d2a55", "#5a4a9e", "#3a2f66"], accent: "#8b7bff" },
};

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function mulberry(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function house(x: number, y: number, w: number, h: number, color: string, roof: string, lit: boolean) {
  const win = lit ? "#ffe9a8" : "#cfe9ff";
  return `
  <g>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}" rx="${w * 0.03}"/>
    <rect x="${x}" y="${y}" width="${w}" height="${h * 0.06}" fill="#000" opacity="0.08"/>
    <polygon points="${x - w * 0.08},${y} ${x + w + w * 0.08},${y} ${x + w * 0.62},${y - h * 0.42} ${x + w * 0.38},${y - h * 0.42}" fill="${roof}"/>
    <rect x="${x + w * 0.12}" y="${y + h * 0.2}" width="${w * 0.24}" height="${h * 0.24}" fill="${win}" stroke="#00000022" stroke-width="3" rx="3"/>
    <rect x="${x + w * 0.6}" y="${y + h * 0.2}" width="${w * 0.24}" height="${h * 0.24}" fill="${win}" stroke="#00000022" stroke-width="3" rx="3"/>
    <rect x="${x + w * 0.4}" y="${y + h * 0.62}" width="${w * 0.2}" height="${h * 0.38}" fill="#6b4b32" rx="3"/>
  </g>`;
}

function tree(x: number, y: number, s: number) {
  return `<g><rect x="${x - s * 0.09}" y="${y}" width="${s * 0.18}" height="${s * 0.55}" fill="#7a5230" rx="${s * 0.03}"/>
  <rect x="${x - s * 0.42}" y="${y - s * 0.42}" width="${s * 0.84}" height="${s * 0.55}" fill="#3fbf6a" rx="${s * 0.12}"/>
  <rect x="${x - s * 0.3}" y="${y - s * 0.62}" width="${s * 0.6}" height="${s * 0.35}" fill="#57d67e" rx="${s * 0.1}"/></g>`;
}

function avatar(cx: number, baseY: number, size: number, color: string, look: string, name: string, active: boolean, time = 0, flip = false) {
  const h = size;
  const phase = (name.length % 5) * 0.7;
  const talking = active && Math.floor(time * 7) % 2 === 0;
  const blink = (time + phase) % 3.6 < 0.14;
  const headW = h * 0.42;
  const headH = h * 0.34;
  const torsoW = h * 0.46;
  const torsoH = h * 0.3;
  const legW = h * 0.15;
  const legH = h * 0.3;
  const headY = baseY - h * 0.98;
  const torsoY = headY + headH + h * 0.02;
  const armW = h * 0.11;
  const skin = look === "npc" ? "#9df5d0" : "#f6c98f";
  const hair = look === "elder" ? "#d9d9e2" : look === "rich" ? "#3a2c17" : look === "bully" ? "#3b2a1a" : "#3a2a20";
  const glow = active ? `<ellipse cx="${cx}" cy="${baseY + h * 0.03}" rx="${h * 0.5}" ry="${h * 0.09}" fill="#a78bfa" opacity="${(0.38 + 0.22 * Math.sin(time * 4)).toFixed(2)}"/>` : "";
  const armLift = active ? -(18 + 12 * Math.sin(time * 6)) : 0;
  const hat =
    look === "cop"
      ? `<rect x="${cx - headW * 0.62}" y="${headY - headH * 0.22}" width="${headW * 1.24}" height="${headH * 0.24}" fill="#26418f" rx="3"/>
         <rect x="${cx - headW * 0.5}" y="${headY - headH * 0.34}" width="${headW}" height="${headH * 0.16}" fill="#2f52b8" rx="3"/>`
      : look === "elder"
      ? `<rect x="${cx - headW * 0.55}" y="${headY - headH * 0.06}" width="${headW * 1.1}" height="${headH * 0.2}" fill="${hair}" rx="${headH * 0.1}"/>`
      : look === "rich"
      ? `<rect x="${cx - headW * 0.56}" y="${headY - headH * 0.08}" width="${headW * 1.12}" height="${headH * 0.22}" fill="${hair}" rx="4"/>`
      : look === "bully"
      ? `<rect x="${cx - headW * 0.6}" y="${headY - headH * 0.14}" width="${headW * 1.2}" height="${headH * 0.26}" fill="#e34b4b" rx="4"/>`
      : `<rect x="${cx - headW * 0.54}" y="${headY - headH * 0.05}" width="${headW * 1.08}" height="${headH * 0.2}" fill="${hair}" rx="${headH * 0.08}"/>`;

  const extra =
    look === "elder"
      ? `<rect x="${cx - headW * 0.4}" y="${headY + headH * 0.34}" width="${headW * 0.8}" height="${headH * 0.08}" fill="none" stroke="#222" stroke-width="3"/>`
      : look === "npc"
      ? `<rect x="${cx - headW * 0.5}" y="${headY + headH * 0.5}" width="${headW}" height="${headH * 0.06}" fill="#0f766e" opacity="0.7"/>`
      : look === "rich"
      ? `<rect x="${cx - torsoW * 0.5}" y="${torsoY + torsoH * 0.15}" width="${torsoW}" height="${torsoH * 0.09}" fill="#ffd447"/>`
      : "";

  const suit = look === "cop" ? "#2f52b8" : look === "rich" ? "#1b1b24" : look === "elder" ? "#b6a5e0" : color;
  const legs = look === "cop" ? "#1f2a44" : "#2c3e78";

  return `<g transform="translate(0,0)${flip ? "" : ""}">
    ${glow}
    <ellipse cx="${cx}" cy="${baseY + h * 0.02}" rx="${h * 0.26}" ry="${h * 0.05}" fill="#000" opacity="0.22"/>
    <rect x="${cx - legW}" y="${baseY - legH}" width="${legW * 0.88}" height="${legH}" fill="${legs}" rx="3"/>
    <rect x="${cx + legW * 0.12}" y="${baseY - legH}" width="${legW * 0.88}" height="${legH}" fill="${legs}" rx="3"/>
    <rect x="${cx - torsoW / 2}" y="${torsoY}" width="${torsoW}" height="${torsoH}" fill="${suit}" rx="${h * 0.03}"/>
    <rect x="${cx - torsoW / 2 - armW}" y="${torsoY + h * 0.02}" width="${armW}" height="${torsoH * 0.9}" fill="${suit}" rx="3"/>
    <rect x="${cx + torsoW / 2}" y="${torsoY + h * 0.02}" width="${armW}" height="${torsoH * 0.9}" fill="${suit}" rx="3" transform="rotate(${armLift.toFixed(1)} ${cx + torsoW / 2 + armW / 2} ${torsoY + h * 0.04})"/>
    <rect x="${cx - headW / 2}" y="${headY}" width="${headW}" height="${headH}" fill="${skin}" rx="${headW * 0.14}"/>
    ${hat}${extra}
    <rect x="${cx - headW * 0.26}" y="${headY + headH * 0.42}" width="${headW * 0.13}" height="${blink ? headH * 0.04 : headH * 0.15}" fill="#20202a" rx="2"/>
    <rect x="${cx + headW * 0.13}" y="${headY + headH * 0.42}" width="${headW * 0.13}" height="${blink ? headH * 0.04 : headH * 0.15}" fill="#20202a" rx="2"/>
    ${talking
      ? `<rect x="${cx - headW * 0.15}" y="${headY + headH * 0.68}" width="${headW * 0.3}" height="${headH * 0.18}" rx="${headH * 0.08}" fill="#5a2e1e"/>`
      : `<path d="M ${cx - headW * 0.16} ${headY + headH * 0.74} q ${headW * 0.16} ${headH * 0.14} ${headW * 0.32} 0" stroke="#8a5a3b" stroke-width="${Math.max(2, h * 0.012)}" fill="none" stroke-linecap="round"/>`}
  </g>`;
}

function cameraTransform(camera: string, p: number, width: number, height: number) {
  let z = 1.02 + 0.05 * p;
  let tx = 0;
  let ty = 0;
  let cy = height * 0.5;
  if (camera === "close") { z = 1.14 + 0.05 * p; cy = height * 0.56; }
  else if (camera === "zoom") { z = 1.0 + 0.12 * p; }
  else if (camera === "pan-left") { z = 1.12; tx = (0.055 - 0.11 * p) * width; }
  else if (camera === "pan-right") { z = 1.12; tx = (-0.055 + 0.11 * p) * width; }
  if (camera === "close") ty = Math.sin(p * 14) * height * 0.0015;
  const cx = width / 2;
  return `translate(${(cx + tx).toFixed(2)} ${(cy + ty).toFixed(2)}) scale(${z.toFixed(4)}) translate(${(-cx).toFixed(2)} ${(-cy).toFixed(2)})`;
}

export function buildSceneSvg(scene: Scene, width: number, height: number, castColors: Record<string, string>, castLooks: Record<string, string>, time = 0, progress = 0.5) {
  const pal = PALETTES[scene.timeOfDay] ?? PALETTES.day;
  const r = mulberry(scene.index * 977 + scene.heading.length * 31);
  const portrait = height > width;
  const horizon = height * (portrait ? 0.54 : 0.64);
  const close = scene.camera === "close" || scene.camera === "zoom";
  const parts: string[] = [];

  parts.push(`<defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${pal.skyTop}"/><stop offset="100%" stop-color="${pal.skyBottom}"/>
    </linearGradient>
    <linearGradient id="vig" x1="0" y1="0" x2="0" y2="1">
      <stop offset="55%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity="0.55"/>
    </linearGradient>
  </defs>`);
  parts.push(`<rect width="${width}" height="${height}" fill="url(#sky)"/>`);

  // sun / moon
  if (scene.timeOfDay === "night") {
    parts.push(`<rect x="${width * 0.76}" y="${height * 0.1}" width="${height * 0.07}" height="${height * 0.07}" fill="#f4f1c9" rx="${height * 0.035}" opacity="0.9"/>`);
    for (let i = 0; i < 26; i++) {
      const sx = r() * width;
      const sy = r() * height * 0.45;
      const ss = 3 + r() * 3;
      const tw = 0.25 + 0.65 * Math.abs(Math.sin(time * 1.6 + i * 1.3));
      parts.push(`<rect x="${sx}" y="${sy}" width="${ss}" height="${ss}" fill="#fff" opacity="${tw.toFixed(2)}"/>`);
    }
  } else {
    parts.push(`<rect x="${width * 0.74}" y="${height * 0.08}" width="${height * 0.11}" height="${height * 0.11}" fill="${pal.accent}" rx="${height * 0.055}" opacity="0.95"/>`);
  }
  // clouds
  for (let i = 0; i < 4; i++) {
    const cw = width * (0.16 + r() * 0.16);
    const cx0 = r() * width;
    const cy0 = height * (0.06 + r() * 0.2);
    const drift = (time * width * 0.012) % (width + cw);
    const cxx = ((cx0 + drift) % (width + cw)) - cw * 0.4;
    parts.push(`<g opacity="${scene.timeOfDay === "night" ? 0.18 : 0.7}">
      <rect x="${cxx.toFixed(1)}" y="${cy0}" width="${cw}" height="${cw * 0.26}" fill="#fff" rx="${cw * 0.13}"/>
      <rect x="${(cxx + cw * 0.2).toFixed(1)}" y="${cy0 - cw * 0.12}" width="${cw * 0.5}" height="${cw * 0.3}" fill="#fff" rx="${cw * 0.14}"/></g>`);
  }

  const kind = scene.environment;
  // far skyline
  if (kind === "downtown" || kind === "police" || kind === "school" || kind === "brookhaven") {
    let x = -20;
    while (x < width + 40) {
      const w = width * (0.06 + r() * 0.07);
      const h = height * (0.1 + r() * 0.18);
      parts.push(`<rect x="${x}" y="${horizon - h}" width="${w}" height="${h}" fill="${pal.bld[Math.floor(r() * pal.bld.length)]}" opacity="0.55" rx="4"/>`);
      x += w + width * 0.012;
    }
  }

  // ground
  if (kind === "beach") {
    parts.push(`<rect x="0" y="${horizon - height * 0.04}" width="${width}" height="${height * 0.05}" fill="#2ea3c9"/>`);
    parts.push(`<rect x="0" y="${horizon}" width="${width}" height="${height}" fill="#f0d9a8"/>`);
  } else {
    parts.push(`<rect x="0" y="${horizon}" width="${width}" height="${height}" fill="${pal.ground}"/>`);
    parts.push(`<rect x="0" y="${horizon + height * 0.14}" width="${width}" height="${height * 0.12}" fill="#c9ccd6"/>`);
    parts.push(`<rect x="0" y="${horizon + height * 0.26}" width="${width}" height="${height * 0.42}" fill="${pal.road}"/>`);
    for (let x = width * 0.03; x < width; x += width * 0.12) {
      parts.push(`<rect x="${x}" y="${horizon + height * 0.45}" width="${width * 0.06}" height="${height * 0.022}" fill="#f2d64b" rx="3"/>`);
    }
  }

  // buildings / houses
  if (kind === "mansion") {
    parts.push(`<rect x="${width * 0.08}" y="${horizon - height * 0.44}" width="${width * 0.84}" height="${height * 0.44}" fill="${scene.timeOfDay === "night" ? "#3d3670" : "#f4ead8"}"/>`);
    for (let i = 0; i < 5; i++) {
      const ww = width * 0.09;
      const x = width * 0.16 + i * width * 0.145;
      parts.push(`<rect x="${x}" y="${horizon - height * 0.34}" width="${ww}" height="${height * 0.16}" fill="${scene.timeOfDay === "night" ? "#ffe9a8" : "#9fd8ff"}" rx="4"/>`);
      parts.push(`<rect x="${x}" y="${horizon - height * 0.15}" width="${ww}" height="${height * 0.12}" fill="${scene.timeOfDay === "night" ? "#ffe9a8" : "#9fd8ff"}" rx="4"/>`);
    }
    parts.push(`<rect x="${width * 0.4}" y="${horizon - height * 0.14}" width="${width * 0.2}" height="${height * 0.14}" fill="#7b5a3a"/>`);
    parts.push(`<rect x="${width * 0.05}" y="${horizon + height * 0.02}" width="${width * 0.9}" height="${height * 0.1}" fill="#79d2ff" opacity="0.85"/>`);
    parts.push(`<rect x="${width * 0.05}" y="${horizon + height * 0.02}" width="${width * 0.9}" height="${height * 0.1}" fill="none" stroke="#ffffff" stroke-width="4"/>`);
  } else if (kind === "school") {
    parts.push(`<rect x="${width * 0.05}" y="${horizon - height * 0.4}" width="${width * 0.9}" height="${height * 0.4}" fill="${scene.timeOfDay === "night" ? "#3a3366" : "#e9dcc4"}"/>`);
    for (let i = 0; i < 7; i++) {
      parts.push(`<rect x="${width * 0.1 + i * width * 0.115}" y="${horizon - height * 0.33}" width="${width * 0.08}" height="${height * 0.14}" fill="${scene.timeOfDay === "night" ? "#ffe9a8" : "#bfe4ff"}" rx="3"/>`);
    }
    parts.push(`<rect x="${width * 0.42}" y="${horizon - height * 0.18}" width="${width * 0.16}" height="${height * 0.18}" fill="#7a5a3c"/>`);
    parts.push(`<rect x="${width * 0.36}" y="${horizon - height * 0.46}" width="${width * 0.28}" height="${height * 0.08}" fill="#8b5cf6" rx="4"/>`);
    parts.push(`<rect x="${width * 0.44}" y="${horizon - height * 0.44}" width="${width * 0.12}" height="${height * 0.035}" fill="#a78bfa" opacity="0.7" rx="3"/>`);
  } else if (kind === "police") {
    parts.push(`<rect x="${width * 0.1}" y="${horizon - height * 0.36}" width="${width * 0.8}" height="${height * 0.36}" fill="${scene.timeOfDay === "night" ? "#2f3560" : "#cdd6e6"}"/>`);
    for (let i = 0; i < 5; i++) {
      parts.push(`<rect x="${width * 0.16 + i * width * 0.14}" y="${horizon - height * 0.3}" width="${width * 0.09}" height="${height * 0.13}" fill="${scene.timeOfDay === "night" ? "#ffe9a8" : "#9fd8ff"}" rx="3"/>`);
    }
    parts.push(`<rect x="${width * 0.44}" y="${horizon - height * 0.16}" width="${width * 0.12}" height="${height * 0.16}" fill="#4a5878"/>`);
    parts.push(`<rect x="${width * 0.3}" y="${horizon - height * 0.02}" width="${width * 0.4}" height="${height * 0.11}" fill="#f3f6ff" rx="${height * 0.02}"/>`);
    parts.push(`<rect x="${width * 0.31}" y="${horizon + height * 0.012}" width="${width * 0.38}" height="${height * 0.035}" fill="#2f52b8"/>`);
    parts.push(`<rect x="${width * 0.32}" y="${horizon + height * 0.04}" width="${width * 0.02}" height="${height * 0.02}" fill="#ff4444"/><rect x="${width * 0.66}" y="${horizon + height * 0.04}" width="${width * 0.02}" height="${height * 0.02}" fill="#ff4444"/>`);
  } else if (kind === "beach") {
    parts.push(`<rect x="${width * 0.72}" y="${horizon - height * 0.3}" width="${width * 0.02}" height="${height * 0.3}" fill="#8a6239"/>`);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      parts.push(`<rect x="${width * 0.73 + Math.cos(a) * width * 0.06}" y="${horizon - height * 0.33 + Math.sin(a) * height * 0.05}" width="${width * 0.07}" height="${height * 0.03}" fill="#3fbf6a" rx="6" transform="rotate(${i * 30} ${width * 0.73} ${horizon - height * 0.3})"/>`);
    }
    parts.push(`<rect x="${width * 0.1}" y="${horizon - height * 0.16}" width="${width * 0.12}" height="${height * 0.16}" fill="#d97b4a" rx="6"/>`);
  } else {
    const count = close ? 2 : 4;
    for (let i = 0; i < count; i++) {
      const w = width / (count + 0.6);
      const x = (i + 0.2) * (width / count) - w * 0.1;
      const h = height * (0.26 + r() * 0.12);
      parts.push(house(x, horizon - h * 0.02, w * 0.86, h, pal.bld[i % pal.bld.length], i % 2 ? "#8b5a3c" : "#6b4028", scene.timeOfDay === "night"));
    }
  }

  // street lamps / trees
  const treeCount = close ? 1 : 3;
  for (let i = 0; i < treeCount; i++) {
    if (kind === "beach" || kind === "mansion") break;
    const x = width * (0.08 + i * 0.42) + r() * width * 0.05;
    if (x < width * 0.85) parts.push(tree(x, horizon + height * 0.03, height * 0.3));
  }
  if (kind !== "beach") {
    for (let i = 0; i < (close ? 1 : 2); i++) {
      const x = width * (0.12 + i * 0.7);
      parts.push(`<rect x="${x}" y="${horizon - height * 0.22}" width="${height * 0.012}" height="${height * 0.24}" fill="#4a4a58"/>`);
      parts.push(`<rect x="${x - height * 0.035}" y="${horizon - height * 0.24}" width="${height * 0.08}" height="${height * 0.03}" fill="${scene.timeOfDay === "night" ? "#ffe9a8" : "#dfe4ef"}" rx="4"/>`);
    }
  }

  // cast
  const names = scene.cast.length ? scene.cast : Object.keys(castLooks);
  const size = close ? height * (portrait ? 0.4 : 0.46) : height * (portrait ? 0.3 : 0.33);
  const baseY = kind === "beach" ? horizon + height * 0.26 : horizon + height * (portrait ? 0.26 : 0.18);
  const positions = names.length === 1 ? [width * 0.5] : names.map((_, i) => width * (0.3 + (i * 0.4) / Math.max(1, names.length - 1)));
  names.forEach((name, i) => {
    const look = castLooks[name] || "kid";
    const color = castColors[name] || "#7c3aed";
    const active = i === 0;
    const bob = Math.sin(time * 3.1 + i * 1.9) * size * 0.012;
    const standY = baseY + bob;
    parts.push(avatar(positions[i] ?? width * 0.5, standY, size, color, look, name, active, time));
    const unit = Math.max(2, Math.round(height * 0.0032));
    const plateW = measureText(name, unit) + unit * 12;
    const plateY = standY - size * 1.06;
    parts.push(`<rect x="${(positions[i] ?? width * 0.5) - plateW / 2}" y="${plateY - unit * 3}" width="${plateW}" height="${unit * 13}" rx="${unit * 3}" fill="#08061a" opacity="0.72"/>`);
    parts.push(textSvg(name, { x: positions[i] ?? width * 0.5, y: plateY, unit, color: active ? "#c4b5fd" : "#ffffff", align: "center" }));
  });

  const overlay = `<rect width="${width}" height="${height}" fill="url(#vig)"/>` +
    `<rect x="0" y="0" width="${width}" height="${height}" fill="none" stroke="#a78bfa" stroke-opacity="0.25" stroke-width="${Math.max(4, height * 0.006)}"/>`;
  const cam = cameraTransform(scene.camera, progress, width, height);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <g transform="${cam}">${parts.join("")}</g>${overlay}</svg>`;
}

export async function renderSceneImage(opts: {
  scene: Scene;
  width: number;
  height: number;
  castColors: Record<string, string>;
  castLooks: Record<string, string>;
  outPath: string;
}) {
  const svg = buildSceneSvg(opts.scene, opts.width, opts.height, opts.castColors, opts.castLooks);
  await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(opts.outPath);
  return opts.outPath;
}

export async function renderSceneFrame(opts: {
  scene: Scene;
  width: number;
  height: number;
  castColors: Record<string, string>;
  castLooks: Record<string, string>;
  time: number;
  progress: number;
  outPath: string;
}) {
  const svg = buildSceneSvg(opts.scene, opts.width, opts.height, opts.castColors, opts.castLooks, opts.time, opts.progress);
  await sharp(Buffer.from(svg)).jpeg({ quality: 88, chromaSubsampling: "4:2:0" }).toFile(opts.outPath);
  return opts.outPath;
}

export function castLookMap(ids: string[]) {
  const colors: Record<string, string> = {};
  const looks: Record<string, string> = {};
  for (const id of ids) {
    const c = character(id);
    colors[c.name] = c.color;
    looks[c.name] = c.look;
  }
  return { colors, looks };
}

export const sceneFrameDir = (dir: string, i: number) => path.join(dir, `scene-${String(i).padStart(2, "0")}.png`);
