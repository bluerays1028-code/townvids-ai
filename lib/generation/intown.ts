/**
 * "In This Town (Viral Edit)" story planner.
 *
 * Silent cinematic beats: happy flashback, turning point, betrayal,
 * isolation in the rain, one last regretful look. No comedy, no narrator.
 */
import { environmentOf, type Cast } from "./cast";
import { targetSceneCount } from "../presets";
import { stripStageTags } from "./text";
import type { CameraPresetId } from "./town3d/cinema";
import type { FaceId } from "./town3d/avatar";
import type { Grade } from "./town3d/renderer";
import type { Scene, Script } from "./story";

type DialogueVariant = { friend?: string[]; main?: string[] };

type Beat = {
  heading: string;
  location: string;
  cameraPreset: CameraPresetId;
  time: "day" | "sunset" | "night";
  expression: FaceId;
  grade: Grade;
  label: string;
  dialogue: DialogueVariant[];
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
    dialogue: [
      { friend: ["We will always be best friends."], main: ["Nothing will ever change."] },
      { friend: ["Promise you will never leave me."], main: ["I promise. Always."] },
      { friend: ["This town is ours forever."], main: ["Forever sounds good to me."] },
    ],
  },
  {
    heading: "The new group",
    location: "Main street",
    cameraPreset: "PARALLEL_SPLIT_WALK",
    time: "sunset",
    expression: "neutral",
    grade: "neutral",
    label: "Then the distance started",
    dialogue: [
      { friend: ["Come meet my new friends."], main: ["They do not want me there."] },
      { friend: ["The popular kids invited me."], main: ["So you are leaving me?"] },
      { friend: ["I have new plans tonight."], main: ["You promised we would hang out."] },
    ],
  },
  {
    heading: "Watching them leave",
    location: "Sidewalk",
    cameraPreset: "BETRAYAL_OVER_SHOULDER",
    time: "sunset",
    expression: "sad",
    grade: "cold",
    label: "They stopped waiting for me",
    dialogue: [
      { friend: ["Sorry, I have other plans now."], main: ["You promised you would wait."] },
      { friend: ["Do not follow us, okay?"], main: ["I was always right behind you."] },
      { friend: ["You do not fit in with us."], main: ["I never fit in anywhere."] },
    ],
  },
  {
    heading: "Alone in the rain",
    location: "Rainy curb",
    cameraPreset: "LONELY_CURB_DOLLY",
    time: "night",
    expression: "teary",
    grade: "cold",
    label: "So I sat there alone",
    dialogue: [
      { main: ["I guess it was always just me."] },
      { main: ["I still saved your seat."] },
      { main: ["The rain does not care either."] },
    ],
  },
  {
    heading: "One last look",
    location: "Street corner",
    cameraPreset: "FINAL_REGRET_CLOSEUP",
    time: "sunset",
    expression: "regret",
    grade: "cold",
    label: "I still look back",
    dialogue: [
      { main: ["I hope you are happy now."] },
      { main: ["I still look back for you."] },
      { main: ["Goodbye, old friend."] },
    ],
  },
];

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

/** Splits the user's story into short, natural narrator phrases. */
export function storyCaptions(prompt: string, count: number): string[] {
  const clean = stripStageTags(prompt).replace(/["“”']/g, "").replace(/\s+/g, " ").trim();
  const out: string[] = [];
  const add = (raw: string) => {
    if (out.length >= count) return;
    const words = raw.split(" ").filter(Boolean).slice(0, 9);
    while (words.length > 4 && /^(and|but|the|a|an|of|to|in|on|at|with|for|my|her|his|their|was|were|is|are)$/i.test(words[words.length - 1])) {
      words.pop();
    }
    if (words.length < 3) return;
    const text = words
      .join(" ")
      .replace(/^(and|but)\s+/i, "")
      .replace(/^[,;:.!?\s]+|[,;:.!?\s]+$/g, "")
      .trim();
    if (text && !out.includes(text)) out.push(text);
  };

  const sentences = clean.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  for (const sentence of sentences) {
    if (out.length >= count) break;
    const words = sentence.split(" ").filter(Boolean);
    if (words.length <= 9) {
      add(sentence);
      continue;
    }
    const clauses = sentence.split(/[,;:]\s*/).map((s) => s.trim()).filter(Boolean);
    if (clauses.length > 1) {
      for (const clause of clauses) {
        if (out.length >= count) break;
        add(clause);
      }
    } else {
      // One long sentence: keep its natural opening instead of cutting a fragment.
      add(words.slice(0, 9).join(" "));
    }
  }
  if (!out.length) {
    const words = clean.split(" ").filter(Boolean);
    if (words.length) add(words.slice(0, 8).join(" "));
  }
  return out.slice(0, count);
}

function titleFrom(prompt: string) {
  const clean = prompt.replace(/\s+/g, " ").replace(/[.!?]+$/, "").trim();
  const words = clean.split(" ").slice(0, 7).join(" ");
  const short = words.length > 48 ? `${words.slice(0, 48)}…` : words;
  return `In This Town: ${short || "We Were Always Together"}`;
}

export function builtinInThisTown(opts: InTownOptions): Script {
  const count = targetSceneCount(opts.durationSec);
  const cast: Cast[] = opts.cast.length ? opts.cast : [];
  const mainCast = cast.find((c) => c.id === "cody") ?? cast[0] ?? { id: "cody", name: "Cody" };
  const friendCast = cast.find((c) => c.id !== mainCast.id) ?? cast[1] ?? { id: "mia", name: "Mia" };
  const characters = [mainCast.name, friendCast.name];
  const captions = storyCaptions(opts.prompt, count);
  const sceneDur = Math.max(3, opts.durationSec / count);
  const env = environmentOf(opts.environment);
  const beatUses = new Array(BEATS.length).fill(0);

  const scenes: Scene[] = Array.from({ length: count }, (_, i) => {
    // The five emotional beats are spread over the full target scene count.
    const beatIndex = Math.min(BEATS.length - 1, Math.round((i / Math.max(1, count - 1)) * (BEATS.length - 1)));
    const beat = BEATS[beatIndex];
    const variant = beat.dialogue[beatUses[beatIndex]++ % beat.dialogue.length];
    const caption = captions[i] ?? beat.label;
    const narratorLine = {
      speaker: "Narrator",
      speakerId: "narrator",
      text: caption,
      emotion: beat.grade === "warm" ? "warm" : "calm",
    };
    const dialogueLines: Scene["lines"] = [];
    if (variant.friend?.[0]) {
      dialogueLines.push({ speaker: friendCast.name, speakerId: friendCast.id, text: variant.friend[0], emotion: beat.expression });
    }
    if (variant.main?.[0]) {
      dialogueLines.push({ speaker: mainCast.name, speakerId: mainCast.id, text: variant.main[0], emotion: beat.expression });
    }
    return {
      index: i,
      heading: beat.heading,
      location: `${beat.location}, ${env.label}`,
      environment: opts.environment,
      timeOfDay: beat.time,
      camera: "wide",
      cameraPreset: beat.cameraPreset,
      cast: characters.slice(0, 2),
      lines: [narratorLine, ...dialogueLines],
      expression: beat.expression,
      grade: beat.grade,
      caption,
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
  const sceneCount = targetSceneCount(opts.durationSec);
  const cast = opts.cast.map((c) => `${c.name} (${c.trait})`).join(", ") || "Cody, Mia";
  const sys = `You plan a cinematic 3D Roblox-style "In This Town" edit with a narrator and spoken character dialogue. Return STRICT JSON only:
{"title":"","logline":"","hook":"","hashtags":["#"],"description":"","scenes":[{"heading":"","location":"","environment":"${opts.environment}","timeOfDay":"day|sunset|night","cameraPreset":"FLASHBACK_ORBIT|BETRAYAL_OVER_SHOULDER|LONELY_CURB_DOLLY|PARALLEL_SPLIT_WALK|FINAL_REGRET_CLOSEUP","expression":"happy|neutral|sad|teary|regret","grade":"warm|cold|neutral","caption":"","cast":["name"],"lines":[{"speaker":"Narrator","speakerId":"narrator","text":"","emotion":""}]}]}
Rules:
- Write exactly ${sceneCount} scenes (one scene for every 5-8 seconds), in this emotional order: happy childhood flashback, turning point (friend pulled away by a new group), betrayal (left-behind friend watches them leave), isolation at night in the rain, final regretful look.
- Every scene has 2-3 very short lines (4-7 words each): one Narrator line (speaker "Narrator", speakerId "narrator") plus 1-2 spoken dialogue lines where the characters talk directly to each other.
- The title must be emotional, never a joke. No comedy.
- caption is 5-7 words, clean and simple. Never use square-bracket scene or stage tags.
- Dialogue speakers must be only these characters: ${cast}. Always include speakerId (cody, mia, officer, mayor, nana, bull, rich, npc).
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
  const rawScenes: Record<string, unknown>[] = Array.isArray(parsed.scenes) ? parsed.scenes : [];
  if (!rawScenes.length) throw new Error("LLM returned too few scenes");
  const scenes: Scene[] = Array.from({ length: sceneCount }, (_, i) => {
    const s = rawScenes[i % rawScenes.length];
    return {
      index: i,
      heading: String(s.heading || `Beat ${i + 1}`),
      location: String(s.location || "Town"),
      environment: String(s.environment || opts.environment),
      timeOfDay: s.timeOfDay === "night" ? "night" : s.timeOfDay === "day" ? "day" : "sunset",
      camera: "wide",
      cameraPreset: allowed.includes(s.cameraPreset as CameraPresetId) ? (s.cameraPreset as CameraPresetId) : "WIDE",
      cast: Array.isArray(s.cast) && s.cast.length ? (s.cast as string[]) : opts.cast.map((c) => c.name),
      lines: (Array.isArray(s.lines) ? s.lines : []).map((rawLine: Record<string, unknown>) => {
        const speaker = String(rawLine.speaker || "Narrator");
        const isNarrator = speaker.toLowerCase() === "narrator" || String(rawLine.speakerId || "").toLowerCase() === "narrator";
        const found = opts.cast.find((c) => c.id === String(rawLine.speakerId || "") || c.name.toLowerCase() === speaker.toLowerCase());
        return {
          speaker: isNarrator ? "Narrator" : found?.name || speaker,
          speakerId: isNarrator ? "narrator" : found?.id || String(rawLine.speakerId || "cody"),
          text: stripStageTags(String(rawLine.text || "")).slice(0, 140),
          emotion: typeof rawLine.emotion === "string" ? rawLine.emotion : undefined,
        };
      }).filter((line) => line.text),
      expression: (["happy", "neutral", "sad", "teary", "regret"].includes(String(s.expression)) ? s.expression : "sad") as FaceId,
      grade: (["warm", "cold", "neutral"].includes(String(s.grade)) ? s.grade : "cold") as Grade,
      caption: typeof s.caption === "string" ? s.caption.slice(0, 60) : BEATS[Math.min(BEATS.length - 1, Math.round((i / Math.max(1, sceneCount - 1)) * (BEATS.length - 1)))].label,
      durationSec: Math.max(3, opts.durationSec / sceneCount),
    };
  });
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

