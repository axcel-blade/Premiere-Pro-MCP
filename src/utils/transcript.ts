interface Segment {
  start?: number;
  speaker?: string;
  words?: { text?: string }[];
}

interface Line {
  at: number;
  speaker?: string;
  text: string;
}

/** Shortens Premiere's word-by-word transcript to one line per segment. Returns undefined if the format is not the expected one. */
export function readTranscript(json: string): Line[] | undefined {
  let data: { segments?: Segment[]; speakers?: { id?: string; name?: string }[] } | null;
  try {
    data = JSON.parse(json) as typeof data;
  } catch {
    return undefined;
  }
  if (!Array.isArray(data?.segments)) return undefined;
  const speakers = new Map((data.speakers ?? []).map((s) => [s.id, s.name]));
  const lines: Line[] = [];
  for (const { start, speaker, words } of data.segments) {
    if (typeof start !== "number" || !Array.isArray(words)) return undefined;
    const text = words.map((w) => w.text ?? "").join(" ").replace(/\s+([,.!?;:])/g, "$1").trim();
    lines.push({ at: Math.round(start * 100) / 100, speaker: speakers.get(speaker), text });
  }
  return lines;
}
