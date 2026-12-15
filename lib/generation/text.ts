import type { Script } from "./story";

/**
 * Removes markdown symbols (#, *, **, _, `, ~, >) so TTS and captions read
 * plain words. Also drops bullet markers at the start of lines.
 */
export function stripMarkdown(input: unknown): string {
  if (typeof input !== "string") return "";
  return input
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[a-z]*/gi, " "))
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/\*\*|__|~~|[*_`#]/g, "");
}

/**
 * Removes raw stage/scene tags such as "[Scene: kitchen]", "[pause]" or
 * "(cut to: street)" from text that is spoken by TTS or drawn as a caption.
 * Markdown symbols are removed too, so voices never read "asterisk".
 */
export function stripStageTags(input: unknown): string {
  if (typeof input !== "string") return "";
  return stripMarkdown(input)
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\[(?:scene|stage|cut to|sfx|music|voiceover|v\.o\.|camera|shot|direction)[^\]]*/gi, " ")
    .replace(/\(\s*(?:scene|stage|cut to|sfx|music cue|voiceover|v\.o\.|camera|shot|direction)\b[^)]*\)/gi, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
}

/** Clean text for speech synthesis: no tags, no markdown, one line. */
export function cleanSpeech(input: unknown): string {
  return stripStageTags(input).replace(/\s+/g, " ").trim();
}

/** Returns a copy of the script with clean text in every spoken or shown field. */
export function sanitizeScript(script: Script): Script {
  return {
    ...script,
    title: stripStageTags(script.title) || "Town Story",
    logline: stripStageTags(script.logline),
    hook: stripStageTags(script.hook),
    description: stripStageTags(script.description),
    scenes: script.scenes.map((scene) => ({
      ...scene,
      heading: stripStageTags(scene.heading),
      location: stripStageTags(scene.location),
      caption: stripStageTags(scene.caption ?? ""),
      lines: scene.lines
        .map((line) => ({ ...line, speaker: stripStageTags(line.speaker), text: stripStageTags(line.text) }))
        .filter((line) => line.text.length > 0),
    })),
  };
}
