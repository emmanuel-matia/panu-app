/**
 * Règles du fil vidéo continu (module pur, testé dans feed-rules.test.ts).
 */

/** Nombre de vidéos demandées à chaque source pour une page du fil vidéo. */
export const VIDEO_FEED_PAGE = 8;

/**
 * Mélange plusieurs sources (comptes suivis, populaires, récentes) à tour de rôle,
 * sans jamais répéter une publication déjà présente ou déjà montrée.
 */
export function mixFeedLists<T extends { id: string }>(lists: T[][], alreadyShown: Iterable<string> = []): T[] {
  const seen = new Set(alreadyShown);
  const out: T[] = [];
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < longest; i += 1) {
    for (const list of lists) {
      const item = list[i];
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
  }
  return out;
}

/** Retire les doublons d'une suite de pages en gardant la première apparition. */
export function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true)));
}

/** Au-delà de ces proportions (largeur / hauteur), une vidéo est traitée comme horizontale. */
export const PORTRAIT_MAX_RATIO = 0.85;

/**
 * Remplissage du lecteur : une vidéo verticale (ou une rediffusion LIVE, toujours filmée en 9:16)
 * occupe tout le lecteur ; une vidéo horizontale ou carrée est montrée en entier, sans déformation.
 */
export function videoFit(ratio: number | null, liveReplay: boolean): "cover" | "contain" {
  if (liveReplay || ratio === null || !Number.isFinite(ratio) || ratio <= 0) return "cover";
  return ratio <= PORTRAIT_MAX_RATIO ? "cover" : "contain";
}

/** Une page incomplète signifie qu'il ne reste plus rien à charger. */
export function feedHasMore(received: number, pageSize: number): boolean {
  return received >= pageSize;
}
