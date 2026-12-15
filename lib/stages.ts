/** High-level render stages shown in the Generator progress panel. */
export const RENDER_STAGES = [
  { name: "Writing script & scenes", from: 0, to: 20 },
  { name: "Building 3D town & characters", from: 20, to: 50 },
  { name: "Rendering camera shots", from: 50, to: 85 },
  { name: "Adding voiceover, music & viral captions", from: 85, to: 100 },
] as const;

export type RenderStage = (typeof RENDER_STAGES)[number];

/** Maps a 0-100 progress value to one of the four render stages. */
export function stageForProgress(percent: number): { index: number; name: string; from: number; to: number } {
  const p = Math.max(0, Math.min(100, Number(percent) || 0));
  let index = RENDER_STAGES.length - 1;
  for (let i = 0; i < RENDER_STAGES.length; i++) {
    if (p < RENDER_STAGES[i].to) {
      index = i;
      break;
    }
  }
  const s = RENDER_STAGES[index];
  return { index, name: s.name, from: s.from, to: s.to };
}

export function stageNameForProgress(percent: number): string {
  return stageForProgress(percent).name;
}

/**
 * Maps a renderer-local percent (0-100) into the 20-98 band used by the
 * pipeline after the script has been written:
 * 20-50 building town & characters, 50-85 camera shots, 85-100 audio & captions.
 */
export function renderStagePercent(percent: number): number {
  const raw = Math.max(0, Math.min(100, Number(percent) || 0));
  if (raw < 38) return 20 + Math.round((raw / 38) * 30);
  if (raw < 82) return 50 + Math.round(((raw - 38) / 44) * 35);
  return 85 + Math.round(((raw - 82) / 18) * 13);
}
