/** Règles de la rubrique « Audience et fréquentation » (sans dépendance navigateur/serveur). */

export const AUDIENCE_LISTS = ["visiteurs", "membres", "actifs", "uniques"] as const;
export type AudienceListId = (typeof AUDIENCE_LISTS)[number];

export function parseAudienceList(value: unknown): AudienceListId | null {
  return AUDIENCE_LISTS.find((l) => l === value) ?? null;
}

export const AUDIENCE_PAGE = 30;
/** Rythme de l'actualisation automatique de la rubrique. Sans rapport avec la durée d'une visite (30 minutes). */
export const AUDIENCE_REFRESH_SECONDS = 30;
export const AUDIENCE_REFRESH_LABEL = `Actualisation automatique — toutes les ${AUDIENCE_REFRESH_SECONDS} secondes`;
/** Un membre est « actif » s'il a utilisé PANU dans les 3 dernières minutes (même définition que la présence en ligne). */
export const ACTIVE_WINDOW_MINUTES = 3;
/** Une nouvelle visite est comptée après 30 minutes sans activité. */
export const VISIT_GAP_MINUTES = 30;

export const AUDIENCE_TITLES: Record<AudienceListId, string> = {
  visiteurs: "Visiteurs",
  membres: "Membres inscrits",
  actifs: "Utilisateurs actifs",
  uniques: "Visiteurs uniques",
};

export const AUDIENCE_NOTES: Record<AudienceListId, string> = {
  visiteurs: "Toutes les personnes détectées par PANU : membres connectés et visiteurs anonymes.",
  membres: "Toutes les personnes qui ont créé un compte PANU. Les nouvelles inscriptions apparaissent automatiquement.",
  actifs: "Membres ayant utilisé PANU pendant la durée choisie (3 minutes = en ligne maintenant).",
  uniques: "Chaque personne est comptée une seule fois sur la période : un membre par son compte, un visiteur anonyme par son identifiant pseudonyme.",
};

type Period = { id: string; label: string };
const DAYS: Period[] = [
  { id: "jour", label: "Aujourd'hui" },
  { id: "7j", label: "7 derniers jours" },
  { id: "28j", label: "28 derniers jours" },
  { id: "90j", label: "90 derniers jours" },
];
const ALL: Period = { id: "tout", label: "Depuis le début" };

/** Périodes proposées par liste ; la première est celle par défaut. */
export const AUDIENCE_PERIODS: Record<AudienceListId, Period[]> = {
  visiteurs: [ALL, ...DAYS],
  membres: [ALL, ...DAYS],
  uniques: [DAYS[1]!, DAYS[0]!, DAYS[2]!, DAYS[3]!],
  actifs: [
    { id: "3min", label: "En ligne maintenant (3 min)" },
    { id: "15min", label: "15 dernières minutes" },
    { id: "1h", label: "Dernière heure" },
    { id: "24h", label: "24 dernières heures" },
  ],
};

export function parsePeriod(list: AudienceListId, value: unknown): string {
  const periods = AUDIENCE_PERIODS[list];
  return periods.find((p) => p.id === value)?.id ?? periods[0]!.id;
}

const DAY_COUNT: Record<string, number> = { jour: 1, "7j": 7, "28j": 28, "90j": 90 };
const MINUTES: Record<string, number> = { "15min": 15, "1h": 60, "24h": 1440 };

/** Bornes d'une période. Les jours sont des jours entiers (UTC), aujourd'hui compris. `from` nul = pas de borne. */
export function periodRange(period: string, now: Date): { from: string | null; to: string | null } {
  const days = DAY_COUNT[period];
  if (days) {
    const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - (days - 1) * 86_400_000;
    return { from: new Date(start).toISOString(), to: now.toISOString() };
  }
  const minutes = MINUTES[period];
  if (minutes) return { from: new Date(now.getTime() - minutes * 60_000).toISOString(), to: now.toISOString() };
  return { from: null, to: null };
}

export const VISITOR_STATUSES = [
  { value: "member", label: "Membre inscrit" },
  { value: "anonymous", label: "Visiteur anonyme" },
] as const;

/** Identifiant pseudonyme d'un visiteur anonyme : un simple numéro, jamais une identité. */
export function visitorPseudonym(label: number): string {
  return `V-${label}`;
}

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|meta-externalagent|whatsapp|telegram|preview|headless|lighthouse|pingdom|uptime|monitor|curl|wget|python|axios|node-fetch|go-http/i;

export function isBot(userAgent: string): boolean {
  return userAgent.trim() === "" || BOT.test(userAgent);
}

/** Résumé grossier de l'appareil (« Android · Chrome »). Le texte complet du navigateur n'est jamais conservé. */
export function deviceLabel(userAgent: string): string | null {
  const ua = userAgent;
  if (!ua.trim()) return null;
  const os = /KAIOS/i.test(ua) ? "KaiOS"
    : /Android/i.test(ua) ? "Android"
    : /iPhone|iPod/i.test(ua) ? "iPhone"
    : /iPad/i.test(ua) ? "iPad"
    : /Windows/i.test(ua) ? "Windows"
    : /Macintosh|Mac OS X/i.test(ua) ? "Mac"
    : /CrOS/i.test(ua) ? "ChromeOS"
    : /Linux/i.test(ua) ? "Linux" : null;
  const browser = /; wv\)|site\.panu\.app/i.test(ua) ? "Application PANU"
    : /OPR\/|Opera/i.test(ua) ? "Opera"
    : /Edg(e|A|iOS)?\//i.test(ua) ? "Edge"
    : /SamsungBrowser/i.test(ua) ? "Samsung Internet"
    : /Firefox|FxiOS/i.test(ua) ? "Firefox"
    : /Chrome|CriOS/i.test(ua) ? "Chrome"
    : /Safari/i.test(ua) ? "Safari" : null;
  const parts = [os, browser].filter((p): p is string => Boolean(p));
  return parts.length > 0 ? parts.join(" · ") : null;
}

export function pageCount(total: number, size: number = AUDIENCE_PAGE): number {
  return Math.max(Math.ceil(total / size), 1);
}

/** Photos déjà reçues par l'écran : d'une actualisation à l'autre, on ne redemande pas un lien pour la même photo. */
export type AvatarCache = Map<string, { url: string; at: number }>;
export const AVATAR_KEEP_MS = 10 * 60_000;
export const AVATAR_KNOWN_MAX = 200;

/** Oublie les liens trop anciens et renvoie les photos que le serveur n'a pas besoin de signer à nouveau. */
export function knownAvatars(cache: AvatarCache, now: number): string[] {
  for (const [path, entry] of cache) if (now - entry.at >= AVATAR_KEEP_MS) cache.delete(path);
  return [...cache.keys()].slice(-AVATAR_KNOWN_MAX);
}

/** Lien à afficher pour une photo : le nouveau s'il vient d'être fourni, sinon celui déjà reçu. */
export function resolveAvatar(cache: AvatarCache, path: string | null, fresh: string | null, now: number): string | null {
  if (!path) return null;
  if (fresh) {
    cache.set(path, { url: fresh, at: now });
    return fresh;
  }
  return cache.get(path)?.url ?? null;
}
