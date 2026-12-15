import { character, environmentOf, type Cast } from "./cast";
import { generateInThisTown } from "./intown";
import type { CameraPresetId } from "./town3d/cinema";
import type { FaceId } from "./town3d/avatar";
import { targetSceneCount } from "../presets";

export type Line = { speaker: string; speakerId: string; text: string; emotion?: string };
export type Scene = {
  index: number;
  heading: string;
  location: string;
  environment: string;
  timeOfDay: "day" | "sunset" | "night";
  camera: "wide" | "close" | "pan-left" | "pan-right" | "zoom";
  /** Named cinematic move assigned by the In This Town planner. */
  cameraPreset?: CameraPresetId;
  cast: string[];
  lines: Line[];
  expression?: FaceId;
  grade?: "warm" | "cold" | "neutral";
  caption?: string;
  durationSec?: number;
  sfx?: string;
};
export type Script = {
  title: string;
  logline: string;
  hook: string;
  hashtags: string[];
  description: string;
  scenes: Scene[];
  engine: string;
};

function rng(seed: number) {
  let s = seed || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return Math.abs(s % 100000) / 100000;
  };
}
function pick<T>(arr: T[], r: () => number): T {
  return arr[Math.floor(r() * arr.length) % arr.length];
}
export function hashString(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

type Beat = { heading: string; location: string; time: "day" | "sunset" | "night"; camera: Scene["camera"]; mood: string };

const BEATS: Record<string, Beat[]> = {
  comedy: [
    { heading: "The weird morning", location: "Front lawn", time: "day", camera: "wide", mood: "silly" },
    { heading: "Total misunderstanding", location: "Corner store", time: "day", camera: "close", mood: "chaotic" },
    { heading: "The town reacts", location: "Main street", time: "sunset", camera: "pan-right", mood: "loud" },
    { heading: "Nobody expected that", location: "Town square", time: "night", camera: "zoom", mood: "twist" },
  ],
  drama: [
    { heading: "A normal family dinner", location: "Kitchen", time: "sunset", camera: "close", mood: "tense" },
    { heading: "The secret comes out", location: "Living room", time: "night", camera: "zoom", mood: "shock" },
    { heading: "Everyone takes sides", location: "Driveway", time: "day", camera: "pan-left", mood: "angry" },
    { heading: "One last choice", location: "Town square", time: "night", camera: "wide", mood: "emotional" },
  ],
  richpoor: [
    { heading: "Kicked out with nothing", location: "Mansion gate", time: "day", camera: "wide", mood: "sad" },
    { heading: "Sleeping on a bench", location: "Bus stop", time: "night", camera: "close", mood: "low" },
    { heading: "The lucky break", location: "Downtown shop", time: "day", camera: "pan-right", mood: "hope" },
    { heading: "Rich again, but different", location: "Mansion pool", time: "sunset", camera: "zoom", mood: "triumph" },
  ],
  police: [
    { heading: "The call comes in", location: "Police station", time: "day", camera: "close", mood: "urgent" },
    { heading: "The chase begins", location: "Main street", time: "sunset", camera: "pan-right", mood: "fast" },
    { heading: "Caught in the alley", location: "Back alley", time: "night", camera: "zoom", mood: "tense" },
    { heading: "Case closed", location: "Police station", time: "night", camera: "wide", mood: "calm" },
  ],
  school: [
    { heading: "First period chaos", location: "Classroom", time: "day", camera: "wide", mood: "awkward" },
    { heading: "Hallway drama", location: "Hallway", time: "day", camera: "pan-left", mood: "gossip" },
    { heading: "The lunch table moment", location: "School yard", time: "sunset", camera: "close", mood: "bold" },
    { heading: "Everyone finds out", location: "School yard", time: "night", camera: "zoom", mood: "shock" },
  ],
  mystery: [
    { heading: "Something is missing", location: "Town square", time: "day", camera: "wide", mood: "odd" },
    { heading: "The first clue", location: "Old garage", time: "sunset", camera: "close", mood: "creepy" },
    { heading: "The hidden room", location: "Mansion hall", time: "night", camera: "zoom", mood: "shock" },
    { heading: "The reveal", location: "Town square", time: "night", camera: "wide", mood: "twist" },
  ],
  emotional: [
    { heading: "The last normal day", location: "Front porch", time: "sunset", camera: "wide", mood: "warm" },
    { heading: "The hard news", location: "Kitchen", time: "day", camera: "close", mood: "sad" },
    { heading: "The town shows up", location: "Main street", time: "night", camera: "pan-right", mood: "hopeful" },
    { heading: "A new beginning", location: "Sunset pier", time: "sunset", camera: "zoom", mood: "warm" },
  ],
  chaos: [
    { heading: "Everything starts fine", location: "Main street", time: "day", camera: "wide", mood: "calm" },
    { heading: "And then it happens", location: "Town square", time: "day", camera: "zoom", mood: "chaos" },
    { heading: "Full town panic", location: "Downtown", time: "sunset", camera: "pan-left", mood: "loud" },
    { heading: "The strange ending", location: "Main street", time: "night", camera: "wide", mood: "twist" },
  ],
};

const STYLE_LINES: Record<string, string[][]> = {
  comedy: [
    ["Wait... why is everyone staring at me?", "Because you just did the weirdest thing this town has ever seen."],
    ["I only wanted a sandwich!", "You asked for a sandwich, then robbed the sandwich."],
    ["Is this on the news?", "It is now."],
    ["Do I get a statue for this?", "You get a nickname. It is not a nice one."],
  ],
  drama: [
    ["Sit down. We need to talk about the house.", "You sold it, didn't you?"],
    ["I did it for us!", "You did it for you. Like always."],
    ["I am not the villain in this family.", "Then stop acting like one."],
    ["You can keep the money. I keep my peace.", "Then leave. And do not come back."],
  ],
  richpoor: [
    ["You are out of this house. Today.", "Fine. I do not need your mansion."],
    ["I have three coins and a bench.", "That is a start. Some people need less."],
    ["Someone actually believed in me today.", "Write that name down. Remember it."],
    ["You were rich before. Now you are dangerous.", "Because now I know how it feels to have nothing."],
  ],
  police: [
    ["We got a report about a runaway in a red cap.", "It was me. I panicked."],
    ["Stop running! It only makes it worse!", "It really does not feel that way!"],
    ["You are not going to believe what is in this bag.", "Try me."],
    ["Let us start over. Why did you run?", "Because someone lied about me."],
  ],
  school: [
    ["Did you see what happened at lunch?", "Everyone saw. That is the problem."],
    ["I did not tell anyone your secret.", "Then how does the whole school know?"],
    ["Everyone thinks you cheated.", "Then why am I the only one staying after class?"],
    ["Maybe the truth is worse than the rumour.", "The truth is a lot worse."],
  ],
  mystery: [
    ["The money was here last night.", "Then someone in this town took it."],
    ["Look at the floorboards. They are new.", "New enough to hide something."],
    ["There is a whole room in here.", "And someone was living in it."],
    ["It was never about the money, was it?", "It was about who would find it first."],
  ],
  emotional: [
    ["You are not alone in this.", "It feels like I am."],
    ["The whole street made you dinner.", "I do not even know their names."],
    ["I cannot fix this. But I can sit with you.", "That is more than I had this morning."],
    ["So what now?", "Now we go home. Together."],
  ],
  chaos: [
    ["Why is the sky purple?", "Why are the cars floating?"],
    ["Grab your dog and get to the school!", "The school is gone!"],
    ["The mayor just announced the town is a game.", "That... actually explains a lot."],
    ["So we just keep living here?", "We keep living here. Same time tomorrow?"],
  ],
};

const HOOKS: Record<string, string[]> = {
  comedy: ["Nobody in this town will ever forget what happened at the corner store.", "The sandwich was not the problem. What he did next was."],
  drama: ["One sentence at dinner broke this family into pieces.", "She kept the secret for ten years. Tonight it ended."],
  richpoor: ["He had a mansion. Now he had one coin and a bench.", "She threw him out. Nobody knew he would come back rich."],
  police: ["One call, one lie, and the whole town went on lockdown.", "The quietest kid in town became the case of the year."],
  school: ["The secret came out in the middle of lunch.", "One hallway rumour and everyone chose a side."],
  mystery: ["The vault was locked. The money still disappeared.", "Someone lived in that hidden room. For months."],
  emotional: ["Nobody knew this would be the last normal day.", "The whole town showed up when it mattered."],
  chaos: ["The town went completely insane at 9:04 am.", "Nobody believed the mayor. The mayor was right."],
};

const STYLE_TITLES: Record<string, string[]> = {
  comedy: ["The Weirdest Day In Town", "He Asked For A Sandwich And Got A Court Case", "Nobody Told The NPC About Mondays"],
  drama: ["The House Was Already Sold", "Dinner Ended In One Sentence", "You Sold It?!"],
  richpoor: ["Kicked Out With One Coin", "The Bench Millionaire", "He Lost The Mansion, Then Won The Town"],
  police: ["The Red Cap Chase", "One Call Changed The Town", "The Bag Nobody Opened"],
  school: ["The Lunch Table Secret", "Everyone Saw"],
  mystery: ["The Room Nobody Built", "The Vault Was Locked"],
  emotional: ["The Last Normal Day", "The Town Showed Up"],
  chaos: ["The Sky Turned Purple", "The Mayor Said It Was A Game"],
};

export async function generateScript(opts: {
  prompt: string;
  style: string;
  environment: string;
  cast: Cast[];
  durationSec: number;
  engineHint: "auto" | "builtin" | "ai";
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  ideaOnly?: boolean;
}): Promise<Script> {
  if (opts.style === "inthistown") {
    return generateInThisTown({
      prompt: opts.prompt,
      style: opts.style,
      environment: opts.environment,
      cast: opts.cast,
      durationSec: opts.durationSec,
      engineHint: opts.engineHint,
      apiKey: opts.apiKey,
      baseUrl: opts.baseUrl,
      model: opts.model,
    });
  }
  if (opts.apiKey && opts.engineHint !== "builtin") {
    try {
      return await generateWithLLM(opts);
    } catch {
      /* fall through to built-in writer */
    }
  }
  return builtinScript(opts);
}

async function generateWithLLM(opts: Parameters<typeof generateScript>[0]): Promise<Script> {
  const sceneCount = targetSceneCount(opts.durationSec);
  const cast = opts.cast.map((c) => `${c.name} (${c.trait})`).join(", ") || "Cody, Mia, Officer Dan";
  const sys = `You write short vertical videos about a blocky Roblox-style town. Return STRICT JSON only:
{"title":"","logline":"","hook":"","hashtags":["#"],"description":"","scenes":[{"heading":"","location":"","environment":"${opts.environment}","timeOfDay":"day|sunset|night","camera":"wide|close|pan-left|pan-right|zoom","cast":["name"],"lines":[{"speaker":"","speakerId":"","text":"","emotion":""}]}]}
Rules: write exactly ${sceneCount} scenes (one scene for every 5-8 seconds). Start each scene with one short Narrator line (speaker "Narrator", speakerId "narrator") that sets the scene. Then add spoken dialogue between the characters, 4-10 words per line, natural and punchy. Do not use stage directions or square-bracket tags. Use only these speakers: ${cast}, plus Narrator. Keep total spoken words under ${Math.round(opts.durationSec * 2.6)}. Make it original, dramatic and addictive.`;
  const base = opts.baseUrl || "https://api.openai.com/v1";
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${opts.apiKey}` },
    body: JSON.stringify({
      model: opts.model || "gpt-4o-mini",
      temperature: 0.9,
      messages: [
        { role: "system", content: sys },
        { role: "user", content: `Idea: ${opts.prompt}\nStyle: ${opts.style}\nTown: ${opts.environment}\nLength: ${opts.durationSec}s` },
      ],
      response_format: { type: "json_object" },
    }),
  });
  if (!res.ok) throw new Error(`LLM ${res.status}`);
  const data = await res.json();
  const parsed = JSON.parse(data.choices?.[0]?.message?.content ?? "{}");
  const rawScenes: any[] = Array.isArray(parsed.scenes) ? parsed.scenes : [];
  const scenes: Scene[] = Array.from({ length: sceneCount }, (_, i) => {
    const s = rawScenes[i % rawScenes.length] || {};
    return {
      index: i,
      heading: s.heading || `Scene ${i + 1}`,
      location: s.location || "Town",
      environment: s.environment || opts.environment,
      timeOfDay: s.timeOfDay || "day",
      camera: s.camera || "wide",
      cast: Array.isArray(s.cast) && s.cast.length ? s.cast : opts.cast.map((c) => c.name),
      sfx: s.sfx,
      durationSec: opts.durationSec / sceneCount,
      lines: (s.lines || []).map((l: any) => {
        const isNarrator = String(l.speakerId || "").toLowerCase() === "narrator" || String(l.speaker || "").toLowerCase() === "narrator";
        const found = opts.cast.find((c) => c.id === l.speakerId || c.name.toLowerCase() === String(l.speaker || "").toLowerCase()) || opts.cast[0];
        return {
          speaker: isNarrator ? "Narrator" : l.speaker || found?.name || "Cody",
          speakerId: isNarrator ? "narrator" : found?.id || "cody",
          text: String(l.text || ""),
          emotion: l.emotion,
        };
      }),
    };
  });
  if (!scenes.length) throw new Error("LLM returned no scenes");
  return {
    title: parsed.title || "Untitled Town Story",
    logline: parsed.logline || opts.prompt,
    hook: parsed.hook || scenes[0].lines[0]?.text || "",
    hashtags: Array.isArray(parsed.hashtags) ? parsed.hashtags.slice(0, 8) : ["#roblox", "#storytime"],
    description: parsed.description || parsed.logline || opts.prompt,
    scenes,
    engine: `ai:${opts.model || "gpt-4o-mini"}`,
  };
}

export function builtinScript(opts: Parameters<typeof generateScript>[0]): Script {
  const r = rng(hashString(opts.prompt + opts.style + opts.durationSec + Date.now().toString().slice(0, 7)));
  const style = STYLE_LINES[opts.style] ? opts.style : "comedy";
  const beats = BEATS[style];
  const cast: Cast[] = opts.cast.length ? opts.cast : [character("cody"), character("mia"), character("officer")];
  const lines = STYLE_LINES[style];
  const sceneCount = targetSceneCount(opts.durationSec);
  const scenes: Scene[] = [];
  const subject = opts.prompt.replace(/[.!?]+$/, "").trim();
  const envLabelName = environmentOf(opts.environment).label;
  const hookLine = pick(HOOKS[style] ?? HOOKS.comedy, r);

  for (let i = 0; i < sceneCount; i++) {
    const beat = beats[i % beats.length];
    const pair = lines[i % lines.length];
    const a = cast[(i + 1) % cast.length];
    const b = cast[(i + 2) % cast.length] ?? cast[0];
    const sceneLines: Line[] = [
      { speaker: "Narrator", speakerId: "narrator", text: i === 0 ? hookLine : beat.heading, emotion: "calm" },
      { speaker: a.name, speakerId: a.id, text: i === 0 ? pair[0] : pick(variants(pair[0], r), r).toString(), emotion: beat.mood },
      { speaker: b.name, speakerId: b.id, text: pair[1], emotion: beat.mood },
    ];
    scenes.push({
      index: i,
      heading: beat.heading,
      location: `${beat.location}, ${envLabelName}`,
      environment: opts.environment,
      timeOfDay: beat.time,
      camera: beat.camera,
      cast: [a.name, b.name],
      lines: sceneLines,
      sfx: i === 1 ? "whoosh" : undefined,
    });
  }

  const title = pick(STYLE_TITLES[style] ?? STYLE_TITLES.comedy, r);
  return {
    title,
    logline: subject,
    hook: hookLine,
    hashtags: ["#roblox", "#storytime", "#townstory", `#${style}`, "#ai"],
    description: `${subject} — an original AI-generated town story. ${pick(HOOKS[style] ?? HOOKS.comedy, r)}`,
    scenes,
    engine: "builtin-townwriter-v1",
  };
}

function variants(base: string, r: () => number) {
  const extra = [
    base,
    base.replace(/\.$/, "!"),
    base + " I swear.",
    base.replace("I ", "I really "),
  ];
  return [base, extra[1 + Math.floor(r() * 3)]];
}

export function viralIdeas(seed = Date.now()) {
  const r = rng(seed);
  const formats = [
    "Rich vs poor", "Family drama", "School drama", "Police story", "Funny NPC", "Unexpected twist", "Secret identity", "Emotional ending", "Crazy town event",
  ];
  const hooks: string[] = [];
  Object.values(HOOKS).forEach((arr) => hooks.push(...arr));
  const ideas = [];
  for (let i = 0; i < 3; i++) {
    const f = pick(formats, r);
    const h = pick(hooks, r);
    const town = pick(["Brookhaven-style suburb", "downtown blocks", "blocky high school", "town police station", "millionaire mansion", "sunset beach"], r);
    ideas.push({
      format: f,
      idea: `${f} in a ${town}: ${h}`,
      prompt: `${f} story in a ${town}. ${h} Keep it original, with a strong twist and a clean ending.`,
    });
  }
  return ideas;
}
