/** Règles de la modération automatique (sans dépendance navigateur/serveur). */

export const MODERATION_MODEL = "omni-moderation-latest";
/** Score à partir duquel un contenu est soumis à une relecture humaine. */
export const REVIEW_SCORE = 0.5;
/** Score à partir duquel l'alerte est classée « grave ». */
export const HIGH_SCORE = 0.85;
/** Catégories traitées comme graves dès un score plus bas. */
const STRICT: Record<string, number> = { "sexual/minors": 0.3, "self-harm/instructions": 0.5 };
/** Nombre d'essais avant d'abandonner un contenu que le service ne parvient pas à analyser. */
export const MAX_ATTEMPTS = 3;

export const MODERATION_KINDS = ["post", "comment", "live_comment", "story", "profile"] as const;
export type ModerationKind = (typeof MODERATION_KINDS)[number];

export const KIND_LABELS: Record<ModerationKind, string> = {
  post: "Publication",
  comment: "Commentaire",
  live_comment: "Message de direct",
  story: "Story",
  profile: "Profil",
};

const CATEGORY_LABELS: Record<string, string> = {
  harassment: "Harcèlement",
  "harassment/threatening": "Menaces",
  hate: "Haine",
  "hate/threatening": "Haine avec menaces",
  illicit: "Activité illicite",
  "illicit/violent": "Activité illicite violente",
  "self-harm": "Automutilation",
  "self-harm/intent": "Intention d'automutilation",
  "self-harm/instructions": "Incitation à l'automutilation",
  sexual: "Contenu sexuel",
  "sexual/minors": "Contenu sexuel impliquant des mineurs",
  violence: "Violence",
  "violence/graphic": "Violence choquante",
};

export function categoryLabel(key: string): string {
  return CATEGORY_LABELS[key] ?? key;
}

export type ModerationVerdict = { severity: "review" | "high"; categories: string[]; topScore: number };

/** Décide, à partir des scores du service, si un contenu doit être relu par un humain. `null` = rien à signaler. */
export function classifyModeration(scores: Record<string, number>): ModerationVerdict | null {
  const hits: { key: string; score: number; high: boolean }[] = [];
  for (const [key, raw] of Object.entries(scores)) {
    const score = Number.isFinite(raw) ? raw : 0;
    const strict = STRICT[key];
    if (strict !== undefined && score >= strict) hits.push({ key, score, high: true });
    else if (score >= REVIEW_SCORE) hits.push({ key, score, high: score >= HIGH_SCORE });
  }
  if (hits.length === 0) return null;
  hits.sort((a, b) => b.score - a.score);
  return {
    severity: hits.some((h) => h.high) ? "high" : "review",
    categories: hits.map((h) => h.key),
    topScore: hits[0]?.score ?? 0,
  };
}

/** Ce que le serveur fait d'une réponse du service d'analyse. */
export type ProviderOutcome = "ok" | "quota" | "key" | "unsupported" | "retry";

export function providerOutcome(status: number): ProviderOutcome {
  if (status >= 200 && status < 300) return "ok";
  if (status === 429) return "quota";
  if (status === 401 || status === 403) return "key";
  if (status === 400 || status === 413 || status === 415 || status === 422) return "unsupported";
  return "retry";
}

export type ModerationStop = "none" | "not_configured" | "quota" | "key" | "unavailable";

export const STOP_TEXT: Record<ModerationStop, string> = {
  none: "Analyse terminée.",
  not_configured: "La clé OpenAI n'est pas enregistrée : aucun contenu n'a été analysé.",
  quota: "Quota OpenAI atteint : l'analyse reprendra automatiquement au prochain passage.",
  key: "OpenAI refuse la clé enregistrée : aucun contenu n'a été analysé.",
  unavailable: "Le service d'analyse ne répond pas : l'analyse reprendra automatiquement.",
};

export type ModerationRun = { stop: ModerationStop; checked: number; flagged: number; skipped: number; waiting: number };

export function excerptOf(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > 280 ? `${clean.slice(0, 279)}…` : clean;
}
