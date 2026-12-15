/**
 * Infers the town environment, characters and outfits from the user's prompt.
 * The Generator UI is prompt-first, so these values are optional overrides.
 */
import { CHARACTER_OPTIONS, ENVIRONMENTS, ROLES } from "../presets";
import { resolveCast, type Cast } from "./cast";

export type ProductionInference = {
  environment: string;
  characters: string[];
  roles: Record<string, string>;
  cast: Cast[];
};

const ENV_RULES: [string, RegExp][] = [
  ["police", /\b(police(?:\s+station)?|cop|cops|officer|sheriff|jail|prison|arrest(?:ed)?|patrol|cruiser|crime|detective)\b/i],
  ["school", /\b(school|classroom|class|teacher|student|hallway|locker|lockers|lunch(?:room|table)?|principal|exam|homework|prom|cheerleader)\b/i],
  ["beach", /\b(beach|ocean|sea|pier|shore|sand|waves?|sunset beach|boardwalk)\b/i],
  ["mansion", /\b(mansion|millionaire|billionaire|pool party|villa|estate|big house|gold gate)\b/i],
  ["downtown", /\b(downtown|city|downtown blocks|shop|store|cafe|mall|main street|office|apartment|skyscraper|square)\b/i],
];

const EXPLICIT_CHARACTERS: [string, RegExp][] = [
  ["cody", /\bcody\b/i],
  ["mia", /\bmia\b/i],
  ["officer", /\bofficer(?:\s+dan)?\b|\bsheriff\b/i],
  ["mayor", /\bmayor(?:\s+rose)?\b|\btown hall\b/i],
  ["nana", /\bnana(?:\s+joy)?\b|\bgrandma\b|\bgrandmother\b|\bgranny\b/i],
  ["bull", /\bbull\b|\bbully\b|\bbullies\b|\bmean kid\b/i],
  ["rich", /\bmr\.?\s*gold\b|\bmillionaire\b|\bbillionaire\b|\brich man\b|\brich guy\b/i],
  ["npc", /\bnpc\b|\bgame character\b|\brobot\b/i],
];

const COMPANION: Record<string, string> = {
  cody: "mia",
  mia: "cody",
  officer: "cody",
  mayor: "mia",
  nana: "cody",
  bull: "cody",
  rich: "mia",
  npc: "cody",
};

export function inferEnvironment(prompt: string): string {
  for (const [id, re] of ENV_RULES) {
    if (re.test(prompt)) return id;
  }
  return "brookhaven";
}

export function inferCharacters(prompt: string): string[] {
  const found: string[] = [];
  const add = (id: string) => {
    if (!found.includes(id) && CHARACTER_OPTIONS.some((c) => c.id === id)) found.push(id);
  };
  for (const [id, re] of EXPLICIT_CHARACTERS) {
    if (re.test(prompt)) add(id);
  }
  // Role words also introduce the matching town character.
  if (/\b(cop|cops|police|sheriff|arrest(?:ed)?|jail)\b/i.test(prompt)) add("officer");
  if (/\b(mayor)\b/i.test(prompt)) add("mayor");
  if (/\b(grandma|grandmother|nana)\b/i.test(prompt)) add("nana");
  if (/\b(bully|bullies|mean kid)\b/i.test(prompt)) add("bull");
  if (/\b(millionaire|billionaire|rich man|rich guy)\b/i.test(prompt)) add("rich");
  // Pronouns pick the remaining lead when only one character is named.
  if (!found.includes("mia") && /\b(she|her|girl|girlfriend|sister|daughter)\b/i.test(prompt)) add("mia");
  if (!found.includes("cody") && /\b(he|him|his|boy|boyfriend|brother|son)\b/i.test(prompt)) add("cody");

  if (!found.length) return ["cody", "mia"];
  if (found.length === 1) add(COMPANION[found[0]] ?? "mia");
  return found.slice(0, 4);
}

export function inferRoles(prompt: string, characterIds: string[]): Record<string, string> {
  const text = prompt;
  const richish = /\b(rich|richest|popular|new group|new friends|stopped waiting|walked away|walk away|left me|too cool|designer|fancy)\b/i.test(text);
  const lonelyish = /\b(lonely|alone|rain|rainy|curb|wait(?:ing)?|forgot(?:ten)?|left behind|sad|broke|poor|struggl(?:e|ing)|empty|ignored|miss(?:ed)?|hurt|heartbroken)\b/i.test(text);
  const crushish = /\b(crush|in love|secret admirer|love letter|prom date|heart)\b/i.test(text);
  const childhood = /\b(grew up|childhood|when we were (?:kids|young)|best friends since|together since|always together|best friend)\b/i.test(text);

  const roles: Record<string, string> = {};
  characterIds.forEach((id, index) => {
    let role: string;
    if (id === "officer") role = "POPULAR_RICH";
    else if (id === "rich" || id === "mayor" || id === "bull") role = "POPULAR_RICH";
    else if (id === "mia") {
      if (richish) role = "POPULAR_RICH";
      else if (crushish) role = "CRUSH";
      else if (lonelyish) role = "LONELY_STRUGGLING";
      else if (childhood) role = "CHILDHOOD_CASUAL";
      else role = "POPULAR_RICH";
    } else if (id === "cody") {
      if (lonelyish) role = "LONELY_STRUGGLING";
      else if (crushish) role = "CRUSH";
      else if (childhood) role = "CHILDHOOD_CASUAL";
      else role = richish ? "LONELY_STRUGGLING" : "CHILDHOOD_CASUAL";
    } else if (crushish) role = "CRUSH";
    else if (index === 0) role = lonelyish ? "LONELY_STRUGGLING" : "CHILDHOOD_CASUAL";
    else if (index === 1) role = richish ? "POPULAR_RICH" : "LONELY_STRUGGLING";
    else role = "CHILDHOOD_CASUAL";
    if (ROLES.some((r) => r.id === role)) roles[id] = role;
  });
  return roles;
}

/**
 * Resolves the final environment, characters and outfits.
 * Valid overrides win. Anything missing or set to "auto" comes from the prompt.
 */
export function inferProduction(
  prompt: string,
  override: {
    environment?: string;
    characters?: string[];
    roles?: Record<string, unknown>;
  } = {},
): ProductionInference {
  const envOverride =
    override.environment && override.environment !== "auto" && ENVIRONMENTS.some((e) => e.id === override.environment)
      ? override.environment
      : undefined;
  const charOverride = (override.characters ?? [])
    .map(String)
    .filter((id) => CHARACTER_OPTIONS.some((c) => c.id === id));

  const environment = envOverride ?? inferEnvironment(prompt);
  const characters = charOverride.length
    ? Array.from(new Set(charOverride)).slice(0, 4)
    : inferCharacters(prompt);
  const roles = inferRoles(prompt, characters);
  const rawRoles = override.roles && typeof override.roles === "object" ? override.roles : {};
  for (const [key, value] of Object.entries(rawRoles)) {
    if (characters.includes(key) && typeof value === "string" && ROLES.some((r) => r.id === value)) {
      roles[key] = value;
    }
  }
  return { environment, characters, roles, cast: resolveCast(characters) };
}
