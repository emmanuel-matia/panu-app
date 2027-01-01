/** Formats et options d'une publication (sondage, article, concours, étiquette, programmation…), sans dépendance navigateur. */
export const POST_FORMATS = ["standard", "question", "poll", "article", "contest"] as const;
export type PostFormat = (typeof POST_FORMATS)[number];
export const POST_LABELS = [
  { id: "reel", label: "Réel" },
  { id: "ia", label: "IA" },
  { id: "classique", label: "Classique" },
] as const;
export type PostLabel = (typeof POST_LABELS)[number]["id"];

export const POLL_MIN = 2;
export const POLL_MAX = 4;
export const POLL_OPTION_MAX = 60;
export const ARTICLE_MAX = 20000;
export const PRIZE_MAX = 120;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export type PostExtras = {
  format: PostFormat;
  label: PostLabel | null;
  quiet: boolean;
  /** Mode calme vu par une autre personne que l'auteur : nombres de J'aime et de vues non fournis. */
  countsHidden: boolean;
  expiresAt: string | null;
  scheduledFor: string | null;
  scheduledVisibility: string | null;
  /** `myVote` : numéro du choix (à partir de 1). */
  poll: { options: string[]; counts: number[]; myVote: number | null } | null;
  contest: { prize: string; endsAt: string; entries: number; joined: boolean; winner: string | null } | null;
};

export function labelName(label: string | null): string | null {
  return POST_LABELS.find((item) => item.id === label)?.label ?? null;
}

export function cleanPollOptions(options: string[]): string[] {
  return options.map((option) => option.replace(/\s+/g, " ").trim()).filter(Boolean);
}

export function pollProblem(options: string[]): string | null {
  const clean = cleanPollOptions(options);
  if (clean.length < POLL_MIN) return `Un sondage propose au moins ${POLL_MIN} choix.`;
  if (clean.length > POLL_MAX) return `Un sondage propose ${POLL_MAX} choix au plus.`;
  if (clean.some((option) => option.length > POLL_OPTION_MAX)) return `Un choix ne dépasse pas ${POLL_OPTION_MAX} caractères.`;
  return new Set(clean).size === clean.length ? null : "Deux choix du sondage sont identiques.";
}

export function articleProblem(title: string, body: string): string | null {
  if (!title.trim()) return "Donnez un titre à votre article.";
  if (!body.trim()) return "Écrivez le texte de votre article.";
  return body.trim().length > ARTICLE_MAX ? `Un article ne dépasse pas ${ARTICLE_MAX} caractères.` : null;
}

/** Fin du concours : entre 1 heure et 60 jours après la publication (marge de 5 min pour l'envoi). */
export function contestProblem(prize: string, endsAt: Date | null, now: number): string | null {
  if (!prize.trim()) return "Indiquez le lot à gagner.";
  if (prize.trim().length > PRIZE_MAX) return `Le lot ne dépasse pas ${PRIZE_MAX} caractères.`;
  if (!endsAt || Number.isNaN(endsAt.getTime())) return "Choisissez la date de fin du concours.";
  if (endsAt.getTime() < now + HOUR + 5 * MINUTE) return "Le concours doit durer au moins une heure.";
  return endsAt.getTime() > now + 60 * DAY ? "Le concours dure 60 jours au plus." : null;
}

/** Programmation : au moins 5 minutes plus tard, 90 jours au plus. */
export function scheduleProblem(when: Date | null, now: number): string | null {
  if (!when || Number.isNaN(when.getTime())) return "Choisissez la date et l'heure de publication.";
  if (when.getTime() < now + 5 * MINUTE) return "Programmez la publication au moins 5 minutes plus tard.";
  return when.getTime() > now + 90 * DAY ? "La programmation va jusqu'à 90 jours." : null;
}

/** Pourcentages entiers dont la somme fait 100 (plus forts restes) ; tout à zéro sans vote. */
export function pollPercents(counts: number[]): number[] {
  const total = counts.reduce((sum, n) => sum + n, 0);
  if (total <= 0) return counts.map(() => 0);
  const exact = counts.map((n) => (n * 100) / total);
  const floors = exact.map(Math.floor);
  let rest = 100 - floors.reduce((sum, n) => sum + n, 0);
  const order = exact.map((value, index) => ({ index, frac: value - Math.floor(value) })).sort((a, b) => b.frac - a.frac || a.index - b.index);
  for (const { index } of order) {
    if (rest <= 0) break;
    floors[index] = (floors[index] ?? 0) + 1;
    rest -= 1;
  }
  return floors;
}

export type ContestState = "open" | "ended" | "drawn";
export function contestState(contest: { endsAt: string; winner: string | null }, now: number): ContestState {
  if (contest.winner) return "drawn";
  return new Date(contest.endsAt).getTime() > now ? "open" : "ended";
}

/** « 3 h », « 12 min », « 2 j » : temps restant, jamais négatif. */
export function timeLeft(iso: string, now: number): string {
  const ms = Math.max(0, new Date(iso).getTime() - now);
  if (ms >= DAY) return `${Math.floor(ms / DAY)} j`;
  if (ms >= HOUR) return `${Math.floor(ms / HOUR)} h`;
  return `${Math.max(1, Math.ceil(ms / MINUTE))} min`;
}

/** Réglages gardés avec une publication, dans le format attendu par la base. */
export type PostOptionFields = { label?: PostLabel; quiet?: boolean; notify_followers?: boolean; expires_at?: string; scheduled_for?: string };

/** Relit des réglages enregistrés (brouillon) : valeurs inconnues ignorées, date de programmation dépassée retirée. */
export function parsePostOptionFields(value: unknown, now: number): PostOptionFields {
  if (!value || typeof value !== "object") return {};
  const v = value as Record<string, unknown>;
  const label = POST_LABELS.find((item) => item.id === v["label"])?.id;
  const when = typeof v["scheduled_for"] === "string" ? new Date(v["scheduled_for"]) : null;
  return {
    ...(label ? { label } : {}),
    ...(v["quiet"] === true ? { quiet: true } : {}),
    ...(v["notify_followers"] === true ? { notify_followers: true } : {}),
    ...(typeof v["expires_at"] === "string" ? { expires_at: new Date(now + DAY).toISOString() } : {}),
    ...(when && !scheduleProblem(when, now) ? { scheduled_for: when.toISOString() } : {}),
  };
}

type ExtrasRow = {
  format: string; label: string | null; quiet: boolean; counts_hidden: boolean | null; expires_at: string | null; scheduled_for: string | null; scheduled_visibility: string | null;
  poll_options: string[] | null; poll_counts: number[] | null; poll_my_vote: number | null;
  contest_prize: string | null; contest_ends_at: string | null; contest_entries: number | null; contest_joined: boolean | null; contest_winner_username: string | null;
};

export function extrasFromRow(row: ExtrasRow): PostExtras {
  const format = (POST_FORMATS as readonly string[]).includes(row.format) ? (row.format as PostFormat) : "standard";
  const options = row.poll_options ?? [];
  return {
    format,
    label: POST_LABELS.find((item) => item.id === row.label)?.id ?? null,
    quiet: Boolean(row.quiet),
    countsHidden: Boolean(row.counts_hidden),
    expiresAt: row.expires_at,
    scheduledFor: row.scheduled_for,
    scheduledVisibility: row.scheduled_visibility,
    poll: format === "poll" && options.length ? { options, counts: options.map((_, index) => Number(row.poll_counts?.[index] ?? 0)), myVote: row.poll_my_vote } : null,
    contest: format === "contest" && row.contest_prize && row.contest_ends_at
      ? { prize: row.contest_prize, endsAt: row.contest_ends_at, entries: Number(row.contest_entries ?? 0), joined: Boolean(row.contest_joined), winner: row.contest_winner_username }
      : null,
  };
}

/** Une publication classique sans réglage particulier n'affiche rien de plus. */
export function hasVisibleExtras(extras: PostExtras | undefined): extras is PostExtras {
  return Boolean(extras && (extras.format !== "standard" || extras.label || extras.quiet || extras.expiresAt || extras.scheduledFor));
}

/** Mode calme : les autres ne reçoivent ni le nombre de J'aime ni le nombre de vues. */
export function hideQuietCounts<T extends { likesCount: number; viewsCount: number; uniqueViewersCount: number; extras?: PostExtras }>(post: T): T {
  return post.extras?.countsHidden ? { ...post, likesCount: 0, viewsCount: 0, uniqueViewersCount: 0 } : post;
}
