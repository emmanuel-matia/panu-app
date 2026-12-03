export const REMIX_MODES = ["audio", "composition", "effets", "collab", "fond-vert", "couper"] as const;
export type RemixMode = (typeof REMIX_MODES)[number];

export type RemixLayout = "side" | "stack" | "green";

export function remixLayout(mode: RemixMode): RemixLayout {
  if (mode === "fond-vert") return "green";
  if (mode === "collab") return "stack";
  return "side";
}

export function remixSourceSegment(duration: number, start: number, end: number): { start: number; end: number } | null {
  if (![duration, start, end].every(Number.isFinite) || duration <= 0) return null;
  const safeStart = Math.max(0, Math.min(start, duration));
  const safeEnd = Math.max(safeStart, Math.min(end, duration));
  return safeEnd - safeStart >= 0.5 ? { start: safeStart, end: safeEnd } : null;
}

export function remixAttribution(username: string): string {
  return `Remix de @${username.replace(/^@/, "")}`;
}

export function remixRecorderMime(candidates: readonly string[], supported: (mime: string) => boolean): string | null {
  return candidates.find((mime) => supported(mime)) ?? null;
}

export const REMIX_MIME_CANDIDATES = [
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
] as const;
