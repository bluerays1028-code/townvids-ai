import { CHARACTER_OPTIONS } from "../presets";

export type Cast = {
  id: string;
  name: string;
  look: string;
  color: string;
  trait: string;
};

export function character(id: string): Cast {
  const c = CHARACTER_OPTIONS.find((c) => c.id === id) ?? CHARACTER_OPTIONS[0];
  return { id: c.id, name: c.name, look: c.look, color: c.color, trait: c.trait };
}

export function environmentOf(id: string) {
  const map: Record<string, { label: string; kind: string }> = {
    brookhaven: { label: "Brookhaven-style suburb", kind: "suburb" },
    downtown: { label: "Downtown blocks", kind: "city" },
    school: { label: "Blocky High School", kind: "school" },
    police: { label: "Town Police Station", kind: "police" },
    mansion: { label: "Millionaire Mansion", kind: "mansion" },
    beach: { label: "Sunset Beach", kind: "beach" },
  };
  return map[id] ?? map.brookhaven;
}

export function resolveCast(ids: string[]): Cast[] {
  const list = ids.map(character);
  return list.length ? list : [character("cody"), character("mia")];
}
