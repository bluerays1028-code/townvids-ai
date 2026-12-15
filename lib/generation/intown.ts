/**
 * "In This Town (Viral Edit)" story planner.
 *
 * Silent cinematic beats: happy flashback, turning point, betrayal,
 * isolation in the rain, one last regretful look. No comedy, no narrator.
 */
import { environmentOf, type Cast } from "./cast";
import type { CameraPresetId } from "./town3d/cinema";
import type { FaceId } from "./town3d/avatar";
import type { Grade } from "./town3d/renderer";
import type { Scene, Script } from "./story";

type Beat = {
  heading: string;
  location: string;
  cameraPreset: CameraPresetId;
  time: "day" | "sunset" | "night";
  expression: FaceId;
  grade: Grade;
  label: string;
};

const BEATS: Beat[] = [
  {
    heading: "Childhood, golden hour",
    location: "Sunset street",
    cameraPreset: "FLASHBACK_ORBIT",
    time: "sunset",
    expression: "happy",
    grade: "warm",
    label: "We were always together",
  },
  {
    heading: "The new group",
    location: "Main street",
    cameraPreset: "PARALLEL_SPLIT_WALK",
    time: "sunset",
    expression: "neutral",
    grade: "neutral",
    label: "Then the distance started",
  },
  {
    heading: "Watching them leave",
    location: "Sidewalk",
    cameraPreset: "BETRAYAL_OVER_SHOULDER",
    time: "sunset",
    expression: "sad",
    grade: "cold",
    label: "They stopped waiting for me",
  },
  {
    heading: "Alone in the rain",
    location: "Rainy curb",
    cameraPreset: "LONELY_CURB_DOLLY",
    time: "night",
    expression: "teary",
    grade: "cold",
    label: "So I sat there alone",
  },
  {
    heading: "One last look",
    location: "Street corner",
    cameraPreset: "FINAL_REGRET_CLOSEUP",
    time: "sunset",
    expression: "regret",
    grade: "cold",
    label: "I still look back",
  },
];

const BEAT_SETS: Record<number, number[]> = {
  4: [0, 2, 3, 4],
  5: [0, 1, 2, 3, 4],
  6: [0, 0, 1, 2, 3, 4],
};

export type InTownOptions = {
  prompt: string;
  style: string;
  environment: string;
  cast: Cast[];
  durationSec: number;
  engineHint: "auto" | "builtin" | "ai";
  apiKey?: string;
  baseUrl?: string;
  model?: string;
};

/** Splits the user's story into short clean caption phrases (5-7 words). */
export function storyCaptions(prompt: string, count: number): string[] {
  const clean = prompt.replace(/\s+/g, " ").trim();
  const sentences = clean
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/["“”']/g, "").trim())
    .filter((s) => s.length > 2);
  const STOP = new Set(["the", "a", "an", "and", "or", "but", "on", "in", "at", "to", "of", "with", "for", "that", "this", "my", "her", "his", "their", "was", "were", "is", "she", "he"]);
  const out: string[] = [];
  for (const s of sentences) {
    if (out.length >= count) break;
    const clause = s.split(/[,;:]/)[0].trim();
    let words = clause.split(" ");
    if (words.length > 8) words = words.slice(0, 8);
    while (words.length > 3 && STOP.has(words[words.length - 1].toLowerCase().replace(/[^a-z']/g, ""))) words.pop();
    const trimmed = words.join(" ").replace(/[.!?]+$/, "").trim();
    if (trimmed) out.push(trimmed);
  }
  if (!out.length) {
    const words = clean.split(" ").filter(Boolean);
    if (words.length) out.push(words.slice(0, 7).join(" "));
  }
  return out;
}

function beatCount(durationSec: number) {
  if (durationSec <= 24) return 4;
  if (durationSec <= 42) return 5;
  return 6;
}

function titleFrom(prompt: string) {
  const clean = prompt.replace(/\s+/g, " ").replace(/[.!?]+$/, "").trim();
  const words = clean.split(" ").slice(0, 7).join(" ");
  const short = words.length > 48 ? `${words.slice(0, 48)}…` : words;
  return `In This Town: ${short || "We Were Always Together"}`;
}

export function builtinInThisTown(opts: InTownOptions): Script {
  const count = beatCount(opts.durationSec);
  const indexes = BEAT_SETS[count] ?? BEAT_SETS[5];
  const cast: Cast[] = opts.cast.length ? opts.cast : [];
  const names = cast.map((c) => c.name);
  const captions = storyCaptions(opts.prompt, indexes.length);
  const sceneDur = Math.max(3, opts.durationSec / indexes.length);
  const env = environmentOf(opts.environment);

  const scenes: Scene[] = indexes.map((beatIndex, i) => {
    const beat = BEATS[beatIndex];
    const characters = names.length ? names : ["Cody", "Mia"];
    return {
      index: i,
      heading: beat.heading,
      location: `${beat.location}, ${env.label}`,
      environment: opts.environment,
      timeOfDay: beat.time,
      camera: "wide",
      cameraPreset: beat.cameraPreset,
      cast: characters.slice(0, 2),
      lines: [],
      expression: beat.expression,
      grade: beat.grade,
      caption: captions[i] ?? "",
      durationSec: sceneDur,
      sfx: i === 0 ? "rain" : undefined,
    };
  });

  return {
    title: titleFrom(opts.prompt),
    logline: opts.prompt,
    hook: captions[0] || "In this town, friends forget you fast.",
    hashtags: ["#roblox", "#inthistown", "#storytime", "#sad", "#brookhaven", "#3danimation"],
    description: `${opts.prompt} — a silent 3D Roblox-style story.`,
    scenes,
    engine: "builtin-town3d-v2",
  };
}

export async function generateInThisTown(opts: InTownOptions): Promise<Script> {
  if (opts.apiKey && opts.engineHint !== "builtin") {
    try {
      return await planWithLLM(opts);
    } catch {
      /* built-in planner below */
    }
  }
  return builtinInThisTown(opts);
}

async function planWithLLM(opts: InTownOptions): Promise<Script> {
  const cast = opts.cast.map((c) => `${c.name} (${c.trait})`).join(", ") || "Cody, Mia";
  const sys = `You plan a silent, cinematic 3D Roblox-style "In This Town" edit. The video has NO dialogue and NO narrator. Return STRICT JSON only:
{"title":"","logline":"","hook":"","hashtags":["#"],"description":"","scenes":[{"heading":"","location":"","environment":"${opts.environment}","timeOfDay":"day|sunset|night","cameraPreset":"FLASHBACK_ORBIT|BETRAYAL_OVER_SHOULDER|LONELY_CURB_DOLLY|PARALLEL_SPLIT_WALK|FINAL_REGRET_CLOSEUP","expression":"happy|neutral|sad|teary|regret","grade":"warm|cold|neutral","caption":"","cast":["name"]}]}
Rules:
- 4 to 6 scenes, in this emotional order: happy childhood flashback, turning point (friend pulled away by a new group), betrayal (left-behind friend watches them leave), isolation at night in the rain, final regretful look.
- Every scene has "lines": [] and no comedy. The title must be emotional, never a joke.
- caption is at most 7 words, lowercase is fine, clean and simple. Set it to "" when the scene needs no words.
- Use only these characters: ${cast}.
- Total length about ${Math.round(opts.durationSec)} seconds.`;
  const base = opts.baseUrl || "https://api.openai.com/v1";
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${opts.apiKey}` },
    body: JSON.stringify({
      model: opts.model || "gpt-4o-mini",
      temperature: 0.8,
      messages: [
        { role: "system", content: sys },
        { role: "user", content: `Story: ${opts.prompt}\nStyle: silent cinematic\nTown: ${opts.environment}` },
      ],
      response_format: { type: "json_object" },
    }),
  });
  if (!res.ok) throw new Error(`LLM ${res.status}`);
  const data = await res.json();
  const parsed = JSON.parse(data.choices?.[0]?.message?.content ?? "{}");
  const allowed: CameraPresetId[] = ["FLASHBACK_ORBIT", "BETRAYAL_OVER_SHOULDER", "LONELY_CURB_DOLLY", "PARALLEL_SPLIT_WALK", "FINAL_REGRET_CLOSEUP"];
  const scenes: Scene[] = (parsed.scenes || []).slice(0, 6).map((s: Record<string, unknown>, i: number) => ({
    index: i,
    heading: String(s.heading || `Beat ${i + 1}`),
    location: String(s.location || "Town"),
    environment: String(s.environment || opts.environment),
    timeOfDay: s.timeOfDay === "night" ? "night" : s.timeOfDay === "day" ? "day" : "sunset",
    camera: "wide",
    cameraPreset: allowed.includes(s.cameraPreset as CameraPresetId) ? (s.cameraPreset as CameraPresetId) : "WIDE",
    cast: Array.isArray(s.cast) && s.cast.length ? (s.cast as string[]) : opts.cast.map((c) => c.name),
    lines: [],
    expression: (["happy", "neutral", "sad", "teary", "regret"].includes(String(s.expression)) ? s.expression : "sad") as FaceId,
    grade: (["warm", "cold", "neutral"].includes(String(s.grade)) ? s.grade : "cold") as Grade,
    caption: typeof s.caption === "string" ? s.caption.slice(0, 60) : "",
    durationSec: Math.max(3, opts.durationSec / Math.max(4, (parsed.scenes || []).length)),
  }));
  if (scenes.length < 3) throw new Error("LLM returned too few scenes");
  return {
    title: String(parsed.title || titleFrom(opts.prompt)),
    logline: String(parsed.logline || opts.prompt),
    hook: String(parsed.hook || scenes[0].caption || ""),
    hashtags: Array.isArray(parsed.hashtags) ? parsed.hashtags.slice(0, 8) : ["#roblox", "#storytime", "#sad"],
    description: String(parsed.description || opts.prompt),
    scenes,
    engine: `ai:${opts.model || "gpt-4o-mini"}`,
  };
}

