/**
 * "In This Town (Viral Edit)" story planner.
 *
 * Silent cinematic beats: happy flashback, turning point, betrayal,
 * isolation in the rain, one last regretful look. No comedy, no narrator.
 */
import { environmentOf, type Cast } from "./cast";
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

/**
 * Splits the user's story into short hook-size phrases (5-7 words each)
 * without changing its words. Used as the fallback when no LLM key is set.
 */
export function storyCaptions(prompt: string, count: number): string[] {
  const clean = stripStageTags(prompt).replace(/["“”']/g, "").replace(/\s+/g, " ").trim();
  const out: string[] = [];
  const add = (raw: string) => {
    if (out.length >= count) return;
    const words = raw.split(" ").filter(Boolean).slice(0, 7);
    while (words.length > 5 && /^(and|but|the|a|an|of|to|in|on|at|with|for|my|her|his|their|was|were|is|are)$/i.test(words[words.length - 1])) {
      words.pop();
    }
    if (words.length < 3) return;
    const text = words
      .join(" ")
      .replace(/^(and|but)\s+/i, "")
      .replace(/^[,;:.!?\s]+|[,;:.!?\s]+$/g, "")
      .trim();
    if (text && !out.some((x) => x.toLowerCase().startsWith(text.toLowerCase()) || text.toLowerCase().startsWith(x.toLowerCase()))) out.push(text);
  };

  const chunk = (raw: string, size: number) => {
    const words = raw.split(" ").filter(Boolean);
    for (let i = 0; i < words.length && out.length < count; i += size) {
      const piece = words.slice(i, i + size);
      if (piece.length < 3 && i > 0) break;
      add(piece.join(" "));
    }
  };

  const sentences = clean.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  for (const sentence of sentences) {
    if (out.length >= count) break;
    const words = sentence.split(" ").filter(Boolean);
    if (words.length <= 7) {
      add(sentence);
      continue;
    }
    const clauses = sentence.split(/[,;:]\s*/).map((s) => s.trim()).filter(Boolean);
    if (clauses.length > 1) {
      for (const clause of clauses) {
        if (out.length >= count) break;
        const cw = clause.split(" ").filter(Boolean);
        if (cw.length <= 7) add(clause);
        else chunk(clause, 5);
      }
    } else {
      chunk(sentence, 5);
    }
  }
  // Short prompt with few sentences: break it into 5-word phrases from the same words.
  if (out.length < count) {
    for (const sentence of sentences) {
      if (out.length >= count) break;
      const words = sentence.split(" ").filter(Boolean);
      if (words.length > 7) continue;
      chunk(sentence, 5);
    }
  }
  if (!out.length) {
    const words = clean.split(" ").filter(Boolean);
    if (words.length) add(words.slice(0, 7).join(" "));
  }
  return out.slice(0, count);
}

/** Fast viral edit: one cut about every 3.5 seconds. */
function viralSceneCount(durationSec: number): number {
  const d = Math.max(12, Math.min(300, Number(durationSec) || 30));
  return Math.max(5, Math.min(24, Math.round(d / 3.5)));
}

const NAME_STOP = new Set([
  "In", "This", "Town", "The", "Then", "But", "And", "One", "Day", "Every", "When", "After", "Before", "Until", "Now", "She", "He", "They", "We", "I", "It", "His", "Her", "Their", "My", "Our", "A", "An",
]);

/** Finds the real names written in the user's idea, so the fallback uses them. */
function ideaCast(prompt: string, cast: Cast[]): { main: Cast; friend: Cast; characters: string[] } {
  const names: string[] = [];
  for (const c of cast) {
    if (new RegExp(`\\b${c.name.split(" ")[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(prompt) && !names.includes(c.name)) {
      names.push(c.name);
    }
  }
  const capTokens = prompt.match(/\b[A-Z][a-z]{2,}\b/g) || [];
  for (const token of capTokens) {
    if (NAME_STOP.has(token)) continue;
    const found = cast.find((c) => c.name.toLowerCase() === token.toLowerCase() || c.name.split(" ")[0].toLowerCase() === token.toLowerCase());
    if (found) {
      if (!names.includes(found.name)) names.push(found.name);
    } else if (names.length < 2 && !names.includes(token)) {
      names.push(token);
    }
  }
  if (!names.length) {
    names.push(cast[0]?.name || "Cody");
    names.push(cast[1]?.name || "Mia");
  } else if (names.length === 1) {
    const other = cast.find((c) => c.name !== names[0]);
    names.push(other?.name || "Mia");
  }
  const byName = (n: string, i: number): Cast =>
    cast.find((c) => c.name === n) || { id: `char${i + 1}`, name: n } as Cast;
  return { main: byName(names[0], 0), friend: byName(names[1], 1), characters: names.slice(0, 2) };
}

function titleFrom(prompt: string) {
  const clean = prompt.replace(/\s+/g, " ").replace(/[.!?]+$/, "").trim();
  const words = clean.split(" ").slice(0, 7).join(" ");
  const short = words.length > 48 ? `${words.slice(0, 48)}…` : words;
  return `In This Town: ${short || "We Were Always Together"}`;
}

export function builtinInThisTown(opts: InTownOptions): Script {
  const count = viralSceneCount(opts.durationSec);
  const cast: Cast[] = opts.cast.length ? opts.cast : [];
  const { main: mainCast, friend: friendCast, characters } = ideaCast(opts.prompt, cast);
  const captions = storyCaptions(opts.prompt, count);
  const sceneDur = Math.max(2.4, opts.durationSec / count);
  const env = environmentOf(opts.environment);
  const beatUses = new Array(BEATS.length).fill(0);

  const scenes: Scene[] = Array.from({ length: count }, (_, i) => {
    // The five emotional beats are spread over the full target cut count.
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
    // One fast spoken line per cut so each cut stays short and punchy.
    const dialogueLines: Scene["lines"] = [];
    const useFriend = i % 2 === 0 && variant.friend?.[0];
    if (useFriend && variant.friend?.[0]) {
      dialogueLines.push({ speaker: friendCast.name, speakerId: friendCast.id, text: variant.friend[0], emotion: beat.expression });
    } else if (variant.main?.[0]) {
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
    hook: captions[0] || "In this town, secrets never stay hidden.",
    hashtags: ["#roblox", "#inthistown", "#storytime", "#sad", "#brookhaven", "#3danimation"],
    description: `${opts.prompt} — a 3D Roblox-style "In This Town" viral edit.`,
    scenes,
    engine: "builtin-town3d-v3",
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

function slugId(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 20) || "cody";
}

async function planWithLLM(opts: InTownOptions): Promise<Script> {
  const sceneCount = viralSceneCount(opts.durationSec);
  const cast = opts.cast.map((c) => `${c.name} (${c.trait})`).join(", ") || "Cody, Mia";
  const sys = `You plan a fast-paced viral 3D Roblox "In This Town..." TikTok/Shorts edit with a narrator and spoken character dialogue. Return STRICT JSON only:
{"title":"","logline":"","hook":"","hashtags":["#"],"description":"","scenes":[{"heading":"","location":"","environment":"${opts.environment}","timeOfDay":"day|sunset|night","cameraPreset":"FLASHBACK_ORBIT|BETRAYAL_OVER_SHOULDER|LONELY_CURB_DOLLY|PARALLEL_SPLIT_WALK|FINAL_REGRET_CLOSEUP","expression":"happy|neutral|sad|teary|regret","grade":"warm|cold|neutral","caption":"","cast":["name"],"lines":[{"speaker":"Narrator","speakerId":"narrator","text":"","emotion":""}]}]}
CRITICAL RULE - FOLLOW THE VIDEO IDEA EXACTLY:
- The VIDEO IDEA is the script. Adapt and narrate the exact events, dialogue, character names and ending written by the user.
- Do NOT invent a random plot, a new twist, a new villain, or unrelated characters. Do NOT replace the user's story with a generic town story.
- Only add tiny connective narration lines that help the cuts flow. Every major beat and every named character must come from the video idea.
- Keep the user's exact names in "speaker" and cast.
FORMAT - VIRAL "IN THIS TOWN..." EDIT:
- Write exactly ${sceneCount} quick cuts (about one cut every 2.5-4 seconds). This is a continuous fast-paced edit, not slow movie scenes.
- Each cut has 1-2 very short lines: one Narrator hook line (5-7 words) taken from the idea, plus optionally one short spoken dialogue line (4-7 words) spoken by a named character from the idea.
- caption is the centered white hook caption for that cut, 5-7 words, in the viral "In this town..." storytelling style. Open the first cut with "In this town..." and use that voice where it fits. Never use square-bracket tags or markdown.
- Give key betrayal, reveal or secret moments slow-motion camera presets: BETRAYAL_OVER_SHOULDER, PARALLEL_SPLIT_WALK, LONELY_CURB_DOLLY or FINAL_REGRET_CLOSEUP. Use FLASHBACK_ORBIT for happy memories.
- Make the character faces expressive: happy for good memories, sad or teary for hurt, regret for the ending. No comedy unless the idea is funny.
- Title must be emotional and short.
- Characters available as avatars: ${cast}. Use the idea's own names for speakers. Set speakerId to cody, mia, officer, mayor, nana, bull, rich or npc when the name matches one of them; otherwise use a lowercase id of the character's name.
- Total length about ${Math.round(opts.durationSec)} seconds.`;
  const base = opts.baseUrl || "https://api.openai.com/v1";
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${opts.apiKey}` },
    body: JSON.stringify({
      model: opts.model || "gpt-4o-mini",
      temperature: 0.35,
      messages: [
        { role: "system", content: sys },
        { role: "user", content: `VIDEO IDEA (follow this exactly, do not invent a different story):\n${opts.prompt}\n\nStyle: viral "In This Town..." Roblox edit\nTown: ${opts.environment}\nLength: ${Math.round(opts.durationSec)}s\nCuts: ${sceneCount}` },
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
    const lines = (Array.isArray(s.lines) ? s.lines : []).map((rawLine: Record<string, unknown>) => {
      const speaker = String(rawLine.speaker || "Narrator");
      const isNarrator = speaker.toLowerCase() === "narrator" || String(rawLine.speakerId || "").toLowerCase() === "narrator";
      const found = opts.cast.find((c) => c.id === String(rawLine.speakerId || "") || c.name.toLowerCase() === speaker.toLowerCase());
      return {
        speaker: isNarrator ? "Narrator" : found?.name || speaker,
        speakerId: isNarrator ? "narrator" : found?.id || slugId(String(rawLine.speakerId || speaker || "cody")),
        text: stripStageTags(String(rawLine.text || "")).slice(0, 140),
        emotion: typeof rawLine.emotion === "string" ? rawLine.emotion : undefined,
      };
    }).filter((line) => line.text).slice(0, 2);
    const fallbackCaption = BEATS[Math.min(BEATS.length - 1, Math.round((i / Math.max(1, sceneCount - 1)) * (BEATS.length - 1)))].label;
    const caption = stripStageTags(String(s.caption || lines[0]?.text || fallbackCaption)).slice(0, 60);
    if (!lines.length) {
      lines.push({ speaker: "Narrator", speakerId: "narrator", text: caption, emotion: "calm" });
    }
    return {
      index: i,
      heading: String(s.heading || `Cut ${i + 1}`),
      location: String(s.location || "Town"),
      environment: String(s.environment || opts.environment),
      timeOfDay: s.timeOfDay === "night" ? "night" : s.timeOfDay === "day" ? "day" : "sunset",
      camera: "wide",
      cameraPreset: allowed.includes(s.cameraPreset as CameraPresetId) ? (s.cameraPreset as CameraPresetId) : "WIDE",
      cast: Array.isArray(s.cast) && s.cast.length ? (s.cast as string[]) : opts.cast.map((c) => c.name),
      lines,
      expression: (["happy", "neutral", "sad", "teary", "regret"].includes(String(s.expression)) ? s.expression : "sad") as FaceId,
      grade: (["warm", "cold", "neutral"].includes(String(s.grade)) ? s.grade : "cold") as Grade,
      caption,
      durationSec: Math.max(2.2, opts.durationSec / sceneCount),
    };
  });
  return {
    title: String(parsed.title || titleFrom(opts.prompt)),
    logline: String(parsed.logline || opts.prompt),
    hook: String(parsed.hook || scenes[0].caption || ""),
    hashtags: Array.isArray(parsed.hashtags) ? parsed.hashtags.slice(0, 8) : ["#roblox", "#inthistown", "#storytime", "#sad"],
    description: String(parsed.description || opts.prompt),
    scenes,
    engine: `ai:${opts.model || "gpt-4o-mini"}`,
  };
}

