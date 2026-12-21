/** Règles du moteur IA multifournisseurs de PANU (sans dépendance navigateur/serveur). */

export const AI_PROVIDERS = ["gemini", "openai", "openrouter", "cloudflare", "stability", "elevenlabs", "fal", "pixverse", "magichour"] as const;
export type AiProviderId = (typeof AI_PROVIDERS)[number];

export const AI_CAPABILITIES = ["text", "vision", "image", "photo_edit", "voice", "music", "video"] as const;
export type AiCapability = (typeof AI_CAPABILITIES)[number];

export const AI_PROVIDER_LABELS: Record<AiProviderId, string> = {
  gemini: "Google Gemini",
  openai: "OpenAI",
  openrouter: "OpenRouter",
  cloudflare: "Cloudflare Workers AI",
  stability: "Stability AI",
  elevenlabs: "ElevenLabs",
  fal: "Fal.ai",
  pixverse: "PixVerse",
  magichour: "Magic Hour",
};

export const AI_CAPABILITY_LABELS: Record<AiCapability, string> = {
  text: "Texte et assistant",
  vision: "Analyse d'images et de documents",
  image: "Création d'images",
  photo_edit: "Retouche de photo",
  voice: "Voix off",
  music: "Musique",
  video: "Vidéo",
};

/** Noms des secrets serveur lus pour chaque fournisseur (jamais leurs valeurs). */
export const AI_PROVIDER_KEYS: Record<AiProviderId, string[]> = {
  gemini: ["GEMINI_API_KEY"],
  openai: ["OPENAI_API_KEY"],
  openrouter: ["OPENROUTER_API_KEY"],
  cloudflare: ["CLOUDFLARE_API_TOKEN"],
  stability: ["STABILITY_API_KEY"],
  elevenlabs: ["ELEVENLABS_API_KEY"],
  fal: ["FAL_KEY", "FAL_API_KEY"],
  pixverse: ["PIXVERSE_API_KEY"],
  // Le secret a été enregistré sous le second nom ; les deux sont acceptés.
  magichour: ["MAGIC_HOUR_API_KEY", "Magichour_API_key"],
};

/** Ce que chaque adaptateur sait faire dans PANU (un adaptateur = un fournisseur). */
export const AI_PROVIDER_CAPABILITIES: Record<AiProviderId, AiCapability[]> = {
  gemini: ["text", "vision", "image", "photo_edit", "voice", "music", "video"],
  openai: ["text", "vision", "image", "voice"],
  openrouter: ["text", "video"],
  cloudflare: ["text", "image"],
  stability: ["image", "photo_edit"],
  elevenlabs: ["voice", "music"],
  fal: ["image", "photo_edit", "video"],
  pixverse: ["video"],
  magichour: ["image", "photo_edit", "music", "video"],
};

/** Ordre d'essai par défaut (utilisé si la configuration en base est illisible). */
export const DEFAULT_AI_ROUTING: Record<AiCapability, AiProviderId[]> = {
  text: ["gemini", "openai", "openrouter", "cloudflare"],
  vision: ["gemini", "openai"],
  image: ["magichour", "gemini", "openai", "cloudflare", "stability", "fal"],
  photo_edit: ["magichour", "gemini", "stability", "fal"],
  voice: ["gemini", "openai", "elevenlabs"],
  music: ["magichour", "elevenlabs", "gemini"],
  video: ["magichour", "gemini", "openrouter", "fal", "pixverse"],
};

/** Fal.ai et PixVerse sont isolés : désactivés tant que le fondateur ne les réactive pas. */
export const DEFAULT_AI_ENABLED: Record<AiProviderId, boolean> = {
  gemini: true,
  openai: true,
  openrouter: true,
  cloudflare: true,
  stability: true,
  elevenlabs: true,
  fal: false,
  pixverse: false,
  magichour: true,
};

export function isAiProvider(value: unknown): value is AiProviderId {
  return typeof value === "string" && (AI_PROVIDERS as readonly string[]).includes(value);
}

/** Fournisseurs capables de traiter ce type de demande. */
export function providersFor(capability: AiCapability): AiProviderId[] {
  return AI_PROVIDERS.filter((p) => AI_PROVIDER_CAPABILITIES[p].includes(capability));
}

/** Ordre complet d'un type de demande : l'ordre enregistré, puis les fournisseurs compatibles oubliés. */
export function fullOrder(capability: AiCapability, saved: readonly string[] | null | undefined): AiProviderId[] {
  const compatible = providersFor(capability);
  const base = (saved ?? DEFAULT_AI_ROUTING[capability]).filter(
    (p, i, all): p is AiProviderId => isAiProvider(p) && compatible.includes(p) && all.indexOf(p) === i,
  );
  return [...base, ...compatible.filter((p) => !base.includes(p))];
}

/**
 * Ordre réel des essais : fournisseurs actifs et disponibles dans l'ordre de priorité ;
 * ceux qui viennent d'échouer pour une raison de compte (solde, quota, clé) passent en dernier
 * pour ne pas faire attendre les autres.
 */
export function planProviders(input: {
  order: readonly AiProviderId[];
  enabled: Partial<Record<AiProviderId, boolean>>;
  available: readonly AiProviderId[];
  cooling?: readonly AiProviderId[];
}): AiProviderId[] {
  const usable = input.order.filter(
    (p, i, all) => all.indexOf(p) === i && input.enabled[p] !== false && input.available.includes(p),
  );
  const cooling = input.cooling ?? [];
  return [...usable.filter((p) => !cooling.includes(p)), ...usable.filter((p) => cooling.includes(p))];
}

/** L'échec vient-il du compte du fournisseur (inutile de le réessayer tout de suite) ? */
export function isAccountFailure(message: string | null | undefined): boolean {
  return /solde|quota|crédit|credit|clé .*refusée|refusé la demande|payment|paiement|billing|locked/i.test(message ?? "");
}

/**
 * Message montré à l'utilisateur quand aucun fournisseur n'a répondu (jamais le détail du fournisseur).
 * Si tous les essais ont buté sur un quota ou un solde, on le dit clairement.
 */
export function failureNotice(service: string, messages: readonly (string | null | undefined)[], blocked = false): string {
  if (blocked) return `${service} a échoué : la demande a peut-être été refusée par un filtre de contenu. Reformulez-la.`;
  if (messages.length > 0 && messages.every((m) => isAccountFailure(m))) {
    return `${service} est indisponible : le quota de l'intelligence artificielle est atteint pour le moment. Réessayez plus tard.`;
  }
  return `${service} est indisponible pour le moment. Réessayez plus tard.`;
}

/** Déplace un fournisseur d'un cran dans l'ordre de priorité. */
export function moveProvider(order: readonly AiProviderId[], provider: AiProviderId, direction: -1 | 1): AiProviderId[] {
  const i = order.indexOf(provider);
  const j = i + direction;
  if (i < 0 || j < 0 || j >= order.length) return [...order];
  const next = [...order];
  [next[i], next[j]] = [next[j] as AiProviderId, next[i] as AiProviderId];
  return next;
}
