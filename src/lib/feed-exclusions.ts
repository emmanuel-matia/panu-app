const KEY = "panu-feed-exclusions-v1";
const MAX_EXCLUSIONS = 200;

type Exclusions = Record<string, string[]>;

function readAll(): Exclusions {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter((entry): entry is [string, string[]] =>
        Array.isArray(entry[1]) && entry[1].every((id) => typeof id === "string"),
      ),
    );
  } catch {
    return {};
  }
}

/** Préférence locale et réversible en effaçant les données du site ; jamais présentée comme un signalement. */
export function readFeedExclusions(viewerKey: string): Set<string> {
  return new Set(readAll()[viewerKey] ?? []);
}

export function excludeFeedPost(viewerKey: string, postId: string): Set<string> {
  const all = readAll();
  const next = [...new Set([postId, ...(all[viewerKey] ?? [])])].slice(0, MAX_EXCLUSIONS);
  all[viewerKey] = next;
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* Le fil reste utilisable si le stockage est plein. */ }
  return new Set(next);
}

/** Règle pure testable : les plus récentes exclusions sont conservées, sans doublon. */
export function nextExclusions(current: readonly string[], postId: string, max = MAX_EXCLUSIONS): string[] {
  return [...new Set([postId, ...current])].slice(0, max);
}
