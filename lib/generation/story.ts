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
  if (opts.ideaOnly) {
    // AFK mode asks for a fresh story concept, then renders that exact concept.
    const ideas = opts.apiKey
      ? await generateViralIdeas({
          style: opts.style,
          environment: opts.environment,
          apiKey: opts.apiKey,
          baseUrl: opts.baseUrl,
          model: opts.model,
          seed: Date.now(),
        }).catch(() => viralIdeas(Date.now(), opts.style, opts.environment))
      : viralIdeas(Date.now(), opts.style, opts.environment);
    opts = { ...opts, prompt: ideas[0]?.prompt || opts.prompt };
  }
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
CRITICAL RULE: The user's VIDEO IDEA is the script. Follow it exactly. Use the exact events, dialogue, character names and ending from the idea. Do NOT invent a random plot, a new twist or unrelated characters. Only add small connective lines that help the scenes flow.
Rules: write exactly ${sceneCount} scenes (one scene for every 5-8 seconds). Start each scene with one short Narrator line (speaker "Narrator", speakerId "narrator") taken from the idea. Then add spoken dialogue between the characters, 4-10 words per line, natural and punchy. Do not use stage directions, markdown or square-bracket tags. Use the idea's character names for speakers; map speakerId to cody, mia, officer, mayor, nana, bull, rich or npc when the name matches, otherwise use a lowercase id of the name. Keep total spoken words under ${Math.round(opts.durationSec * 2.6)}. Make it dramatic and addictive, but faithful to the idea.`;
  const base = opts.baseUrl || "https://api.openai.com/v1";
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${opts.apiKey}` },
    body: JSON.stringify({
      model: opts.model || "gpt-4o-mini",
      temperature: 0.9,
      messages: [
        { role: "system", content: sys },
        { role: "user", content: `VIDEO IDEA (follow this exactly, do not invent a different story):\n${opts.prompt}\n\nStyle: ${opts.style}\nTown: ${opts.environment}\nLength: ${opts.durationSec}s` },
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

export type ViralIdea = { format: string; idea: string; prompt: string };

/** Original "In This Town..." concepts for each style. Every one opens with the viral hook. */
const IDEA_BANK: Record<string, { format: string; ideas: string[] }> = {
  inthistown: {
    format: "In This Town",
    ideas: [
      "In this town, the quiet kid everyone laughed at just bought the mansion on Oak Street. When the popular group shows up to his pool party, he opens the gate with one question: 'Remember the lunch line?'",
      "In this town, Mia found a wallet with ten thousand dollars and hid it in her locker. The next morning the whole school was searching, and the wallet belonged to the girl who ruined her life.",
      "In this town, I pretended to be poor so my rich friends would stop using me. Then my real chauffeur pulled up to the school gate in front of everyone.",
    ],
  },
  comedy: {
    format: "Funny",
    ideas: [
      "In this town, a kid tells one tiny lie to skip school and by lunch the whole town thinks he is a secret millionaire. Now the mayor wants a photo with him.",
      "In this town, a chicken escapes from Nana Joy's yard and walks into the bank. The teller gives it a lollipop, and now the chicken is on the town's most wanted poster.",
      "In this town, Cody buys a mystery box at the corner store for one dollar. It contains a whistle that makes every adult in town dance for ten seconds.",
    ],
  },
  drama: {
    format: "Family drama",
    ideas: [
      "In this town, a family sits down for dinner and the mother slides a bank letter to her daughter. The house was sold months ago, and nobody knows who signed it.",
      "In this town, two sisters inherit one house. At the will reading, one sister brings a key and the other brings a new lock.",
      "In this town, a father misses his son's birthday for a secret second job. The son follows him one night and sees why the birthday cake went cold.",
    ],
  },
  richpoor: {
    format: "Rich vs poor",
    ideas: [
      "In this town, a rich kid gets cut off at eighteen and forced to live on a bench. The first person who helps him is the kid he used to bully.",
      "In this town, a broke girl finds a designer jacket in a charity bin. Inside the pocket is a winning lottery ticket with her late mother's name on it.",
      "In this town, a millionaire hides as a school janitor to see who treats people kindly. Only one student passes the test, and she becomes his heir.",
    ],
  },
  police: {
    format: "Police story",
    ideas: [
      "In this town, a rookie cop pulls over a speeding car and finds the mayor in the back seat with a stolen painting.",
      "In this town, Officer Dan arrests his own brother for a crime he did not commit. The real thief is sitting in the front row of the trial.",
      "In this town, a wanted thief turns himself in with one condition: look inside the chief's desk drawer before the press arrives.",
    ],
  },
  school: {
    format: "School drama",
    ideas: [
      "In this town, the new girl at school sits at the forbidden lunch table and everyone waits for her to be expelled. By Friday she owns the table.",
      "In this town, a quiet student aces the exam nobody could pass. The teacher accuses her of cheating, then finds out she wrote the textbook.",
      "In this town, the school bully apologizes to the kid he tormented for years. The kid listens, then reads his secret out loud to the whole hallway.",
    ],
  },
  mystery: {
    format: "Mystery",
    ideas: [
      "In this town, everyone on Maple Street gets the same anonymous letter at midnight. It says only: 'One of you was never a neighbor.'",
      "In this town, a girl finds a hidden room behind her bedroom wall. Inside are photos of her family from years before she was born.",
      "In this town, a missing boy returns after five years with no memory. He knows the exact spot where the first clue is buried.",
    ],
  },
  emotional: {
    format: "Emotional",
    ideas: [
      "In this town, an old man eats alone at the same diner every night. A teenager asks why, and he shows her a photo of the boy who never came home.",
      "In this town, a girl keeps writing letters to her best friend who moved away. One day the friend walks back into town carrying every letter.",
      "In this town, a mom works nights to save for her son's dream. On graduation day he hands her a plane ticket with her name on it.",
    ],
  },
  chaos: {
    format: "Crazy town event",
    ideas: [
      "In this town, every phone rings at noon with the same message. By sunset, half the town has joined the cult of the golden gnome.",
      "In this town, a pet chicken becomes mayor after winning a write-in campaign. The old mayor demands a recount in the middle of a storm.",
      "In this town, gravity stops for ten seconds on Main Street. One kid records it, and the next morning everyone pretends it never happened.",
    ],
  },
};

/** Built-in fallback ideas: real story concepts, not placeholder text. */
export function viralIdeas(seed = Date.now(), style = "inthistown", environment = "brookhaven"): ViralIdea[] {
  const r = rng(seed);
  const bank = IDEA_BANK[style] ?? IDEA_BANK.inthistown;
  const town = environmentOf(environment).label;
  const start = Math.floor(r() * bank.ideas.length) % bank.ideas.length;
  const ideas: ViralIdea[] = [];
  for (let i = 0; i < 3; i++) {
    const story = bank.ideas[(start + i) % bank.ideas.length];
    ideas.push({
      format: bank.format,
      idea: story,
      prompt: `${story} (Setting: ${town}.)`,
    });
  }
  return ideas;
}

/** Asks the LLM for fresh, original viral ideas. Falls back to the built-in bank. */
export async function generateViralIdeas(opts: {
  style: string;
  environment: string;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  seed?: number;
}): Promise<ViralIdea[]> {
  const fallback = () => viralIdeas(opts.seed ?? Date.now(), opts.style, opts.environment);
  if (!opts.apiKey) return fallback();
  const bank = IDEA_BANK[opts.style] ?? IDEA_BANK.inthistown;
  const sys = `You create original viral Roblox "In This Town..." story ideas for TikTok and YouTube Shorts. Return STRICT JSON only:
{"ideas":[{"format":"","idea":"","prompt":""}]}
Rules:
- Write exactly 3 new, different ideas. Never repeat an idea and never write placeholder text such as "give me one idea".
- Every idea MUST open with the words "In this town".
- Each idea needs relatable emotional stakes plus at least one of: betrayal, secret wealth, hidden identity, or a dramatic twist.
- Use specific character names, places, concrete events and a clear ending. No generic filler.
- Tailor the story to the selected video style (${bank.format}).
- idea: 2-3 punchy sentences with the complete hook and twist.
- prompt: the full story for the video AI. Keep the same names, events, dialogue and ending, and add a short note to follow it exactly.
- No markdown, no square-bracket tags.`;
  const base = opts.baseUrl || "https://api.openai.com/v1";
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${opts.apiKey}` },
    body: JSON.stringify({
      model: opts.model || "gpt-4o-mini",
      temperature: 0.95,
      messages: [
        { role: "system", content: sys },
        { role: "user", content: `Give me 3 fresh viral ideas. Style: ${opts.style} (${bank.format}). Town: ${environmentOf(opts.environment).label}.` },
      ],
      response_format: { type: "json_object" },
    }),
  });
  if (!res.ok) throw new Error(`LLM ${res.status}`);
  const data = await res.json();
  const parsed = JSON.parse(data.choices?.[0]?.message?.content ?? "{}");
  const raw: Record<string, unknown>[] = Array.isArray(parsed.ideas) ? parsed.ideas : [];
  const clean = raw
    .map((item) => ({
      format: bank.format,
      idea: String(item.idea || "").trim(),
      prompt: String(item.prompt || item.idea || "").trim(),
    }))
    .filter((item) => item.idea.length > 30 && /^in this town/i.test(item.idea));
  if (!clean.length) return fallback();
  return clean.slice(0, 3);
}
