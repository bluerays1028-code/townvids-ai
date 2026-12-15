export const STYLES = [
  { id: "inthistown", label: "In This Town (Viral Edit)", hint: "3D cinematic story: flashback, betrayal, rain, regret" },
  { id: "comedy", label: "Funny", hint: "Jokes, silly NPCs, punchlines" },
  { id: "drama", label: "Drama", hint: "Family fights, secrets, betrayal" },
  { id: "richpoor", label: "Rich vs Poor", hint: "Rags to riches, class contrast" },
  { id: "police", label: "Police Story", hint: "Cops, criminals, chases" },
  { id: "school", label: "School Story", hint: "Classroom, bullies, crushes" },
  { id: "mystery", label: "Mystery", hint: "Secrets, twists, reveals" },
  { id: "emotional", label: "Emotional", hint: "Sad, heartwarming endings" },
  { id: "chaos", label: "Crazy Event", hint: "Unexpected town chaos" },
] as const;

export const ENVIRONMENTS = [
  { id: "brookhaven", label: "Brookhaven Suburb", hint: "Houses, lawns, driveways" },
  { id: "downtown", label: "Downtown Blocks", hint: "Shops, towers, traffic" },
  { id: "school", label: "Blocky High School", hint: "Lockers, hallways, yard" },
  { id: "police", label: "Town Police Station", hint: "Cells, cruisers, sirens" },
  { id: "mansion", label: "Millionaire Mansion", hint: "Pool, gates, gold" },
  { id: "beach", label: "Sunset Beach", hint: "Pier, waves, palm trees" },
] as const;

export const ROLES = [
  { id: "CHILDHOOD_CASUAL", label: "Childhood Casual", hint: "Bright tee, shorts, messy hair" },
  { id: "POPULAR_RICH", label: "Popular / Rich", hint: "Designer jacket, gold chain" },
  { id: "LONELY_STRUGGLING", label: "Lonely / Struggling", hint: "Oversized hoodie, backpack" },
  { id: "CRUSH", label: "Crush", hint: "Soft hoodie, headphones, long hair" },
] as const;

export function roleLabel(id: string) {
  return ROLES.find((r) => r.id === id)?.label ?? ROLES[0].label;
}

/** Default role for each picked character, in pick order. */
export function defaultRole(index: number) {
  return ["CHILDHOOD_CASUAL", "POPULAR_RICH", "LONELY_STRUGGLING", "CRUSH"][index % 4];
}

export const CHARACTER_OPTIONS = [
  { id: "cody", name: "Cody", look: "kid", color: "#f2c14e", trait: "the town kid with big plans" },
  { id: "mia", name: "Mia", look: "girl", color: "#ff5fa2", trait: "the popular girl with a secret" },
  { id: "officer", name: "Officer Dan", look: "cop", color: "#3b6fe0", trait: "the tired but fair cop" },
  { id: "mayor", name: "Mayor Rose", look: "adult", color: "#b06bff", trait: "the mayor who hides things" },
  { id: "nana", name: "Nana Joy", look: "elder", color: "#a8d8ff", trait: "the grandma who knows everyone" },
  { id: "bull", name: "Bull", look: "bully", color: "#e34b4b", trait: "the school bully" },
  { id: "rich", name: "Mr. Gold", look: "rich", color: "#ffd447", trait: "the mystery millionaire" },
  { id: "npc", name: "Nico the NPC", look: "npc", color: "#7cf5c8", trait: "an NPC who starts acting human" },
] as const;

export const VOICES = [
  { id: "silent", label: "No narrator (silent edit)", edge: "en-US-GuyNeural" },
  { id: "narrator", label: "Narrator (calm male)", edge: "en-US-GuyNeural" },
  { id: "narrator-f", label: "Narrator (warm female)", edge: "en-US-AriaNeural" },
  { id: "hype", label: "Hype storyteller", edge: "en-US-AndrewNeural" },
  { id: "kid", label: "Young kid", edge: "en-US-AnaNeural" },
  { id: "dramatic", label: "Dramatic deep", edge: "en-US-DavisNeural" },
] as const;

export const ASPECTS = [
  { id: "9:16", label: "Vertical 9:16", size: "1080x1920" },
  { id: "16:9", label: "Landscape 16:9", size: "1280x720" },
  { id: "1:1", label: "Square 1:1", size: "900x900" },
] as const;

export const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 300] as const;

/** Three rough length presets for the prompt-first Generator. */
export const LENGTH_PRESETS = [
  { id: "short", label: "Short (~15–20s)", hint: "3–4 fast-paced scenes", durationSec: 20, scenes: 4 },
  { id: "medium", label: "Medium (~30–45s)", hint: "6–8 scenes · standard viral story", durationSec: 42, scenes: 7 },
  { id: "long", label: "Long (~60s+)", hint: "10–12 scenes · full dramatic arc", durationSec: 72, scenes: 11 },
] as const;

export type LengthPresetId = (typeof LENGTH_PRESETS)[number]["id"];

export function lengthPreset(id: string) {
  return LENGTH_PRESETS.find((p) => p.id === id);
}

/** One scene for each 5-8 seconds of video (about 7 seconds per scene). */
export function targetSceneCount(durationSec: number): number {
  const preset = LENGTH_PRESETS.find((p) => p.durationSec === durationSec);
  if (preset) return preset.scenes;
  const d = Math.max(15, Math.min(300, Number(durationSec) || 30));
  return Math.max(3, Math.round(d / 7));
}

export function durationLabel(seconds: number): string {
  if (seconds === 120) return "120s (2m)";
  if (seconds === 180) return "180s (3m)";
  if (seconds === 300) return "300s (5m)";
  return `${seconds}s`;
}

export const PLATFORMS = [
  { id: "YOUTUBE", label: "YouTube / Shorts" },
  { id: "TIKTOK", label: "TikTok" },
  { id: "INSTAGRAM", label: "Instagram Reels" },
] as const;

export function styleLabel(id: string) {
  return STYLES.find((s) => s.id === id)?.label ?? id;
}
export function envLabel(id: string) {
  return ENVIRONMENTS.find((e) => e.id === id)?.label ?? id;
}
export function aspectSize(ratio: string) {
  return ASPECTS.find((a) => a.id === ratio)?.size ?? "720x1280";
}
/** Internal 3D frame size: 720p on the short side. 9:16 is 720x1280. */
export function renderSize(ratio: string) {
  if (ratio === "16:9") return "1280x720";
  if (ratio === "1:1") return "720x720";
  return "720x1280";
}
export function voiceEdge(id: string) {
  return VOICES.find((v) => v.id === id)?.edge ?? "en-US-GuyNeural";
}
export function character(id: string) {
  return CHARACTER_OPTIONS.find((c) => c.id === id) ?? CHARACTER_OPTIONS[0];
}
