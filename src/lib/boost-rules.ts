import { z } from "zod";
import { toMinorUnits } from "./coins-rules";

/** Limits of a campaign. The founder sets them (`boost_settings`); these are only the values the table starts with. */
export type BoostLimits = { minMinor: number; maxMinor: number; maxDays: number; currency: string; exponent: number; /** Price of 1,000 impressions, set by the founder. */ cpmMinor: number };
export const BOOST_DEFAULT_LIMITS: BoostLimits = { minMinor: 100, maxMinor: 50_000, maxDays: 30, currency: "USD", exponent: 2, cpmMinor: 100 };

export type BoostPostKind = "video" | "image" | "text" | "audio";
/** Where the action button sends: the post, the advertiser's profile, a conversation, a link or a phone number the advertiser gives. */
export type BoostDestination = "post" | "profile" | "message" | "link" | "call";
export type BoostMetric = "impressions" | "reach" | "views" | "clicks" | "interactions" | "followers" | "leads";
export type BoostObjective = {
  id: string; label: string; ctas: readonly string[]; destination: BoostDestination;
  /** Used when the advertiser gives no link (services, quotes). */
  fallback?: BoostDestination; kinds?: readonly BoostPostKind[]; metrics: readonly BoostMetric[]; unavailable?: string;
};
const BASE = ["impressions", "reach"] as const;
export const BOOST_OBJECTIVES: readonly BoostObjective[] = [
  { id: "auto", label: "Objectif automatique recommandé par PANU", ctas: [], destination: "post", metrics: BASE },
  { id: "views", label: "Augmenter les vues d’une vidéo", ctas: ["Regarder la vidéo"], destination: "post", kinds: ["video"], metrics: [...BASE, "views"] },
  { id: "likes", label: "Obtenir davantage de mentions J’aime", ctas: ["Voir la publication", "J’aime"], destination: "post", metrics: [...BASE, "interactions"] },
  { id: "followers", label: "Obtenir davantage d’abonnés", ctas: ["Suivre"], destination: "profile", metrics: [...BASE, "clicks", "followers"] },
  { id: "engagement", label: "Augmenter les commentaires et interactions", ctas: ["Interagir"], destination: "post", metrics: [...BASE, "interactions"] },
  { id: "profile", label: "Attirer des visiteurs vers un profil", ctas: ["Voir le profil"], destination: "profile", metrics: [...BASE, "clicks"] },
  { id: "product", label: "Promouvoir un produit", ctas: ["Voir le produit", "Acheter"], destination: "link", metrics: [...BASE, "clicks"] },
  { id: "service", label: "Promouvoir un service", ctas: ["En savoir plus"], destination: "link", fallback: "profile", metrics: [...BASE, "clicks"] },
  { id: "leads", label: "Générer des prospects et demandes commerciales", ctas: ["Demander un devis", "S’inscrire"], destination: "link", fallback: "message", metrics: [...BASE, "clicks", "leads"] },
  { id: "website", label: "Attirer des visiteurs vers un site Web", ctas: ["Visiter le site"], destination: "link", metrics: [...BASE, "clicks"] },
  { id: "messages", label: "Recevoir des messages", ctas: ["Envoyer un message"], destination: "message", metrics: [...BASE, "clicks"] },
  { id: "calls", label: "Recevoir des appels", ctas: ["Appeler"], destination: "call", metrics: [...BASE, "clicks"] },
  { id: "installs", label: "Obtenir des installations de l’application PANU", ctas: ["Télécharger PANU", "Installer"], destination: "link", metrics: [...BASE, "clicks"], unavailable: "Le lien officiel de téléchargement de PANU n’est pas encore renseigné." },
  { id: "shares", label: "Augmenter les partages", ctas: ["Voir et partager"], destination: "post", metrics: [...BASE, "interactions"] },
  { id: "brand", label: "Augmenter la visibilité d’une marque ou d’une entreprise", ctas: ["Voir le profil"], destination: "profile", metrics: BASE },
];
export const BOOST_METRIC_LABEL: Record<BoostMetric, string> = { impressions: "Impressions", reach: "Portée", views: "Vues", clicks: "Clics", interactions: "Interactions", followers: "Abonnés potentiels", leads: "Prospects potentiels" };
export function findObjective(id: string): BoostObjective | null { return BOOST_OBJECTIVES.find((o) => o.id === id) ?? null; }
/** The automatic objective becomes a concrete one from the kind of post: views for a video, interactions otherwise. */
export function resolveObjective(id: string, kind: BoostPostKind): BoostObjective | null {
  const found = findObjective(id === "auto" ? (kind === "video" ? "views" : "engagement") : id);
  return found && !found.unavailable && (!found.kinds || found.kinds.includes(kind)) ? found : null;
}
/** Why this objective cannot be chosen for this post, or null. */
export function objectiveBlocker(o: BoostObjective, kind: BoostPostKind): string | null {
  if (o.unavailable) return o.unavailable;
  return o.kinds && !o.kinds.includes(kind) ? "Réservé aux publications vidéo." : null;
}
const LINK = /^https:\/\/[^\s/$.?#][^\s]{2,490}$/i;
const PHONE = /^\+?[0-9][0-9 ]{5,18}[0-9]$/;
/** The destination the button really opens, or the reason it cannot work. */
export function boostTarget(o: BoostObjective, value: string): { type: BoostDestination; value: string } | { error: string } {
  const v = value.trim();
  if (o.destination === "call") return PHONE.test(v) ? { type: "call", value: v.replace(/\s+/g, "") } : { error: "Indiquez le numéro à appeler, avec l’indicatif du pays." };
  if (o.destination === "link") {
    if (!v && o.fallback) return { type: o.fallback, value: "" };
    return LINK.test(v) ? { type: "link", value: v } : { error: "Indiquez un lien complet commençant par https://" };
  }
  return { type: o.destination, value: "" };
}

export const BOOST_AUDIENCES = [
  { id: "advantage", label: "Audience Advantage+", hint: "PANU choisit automatiquement les membres à qui montrer la publication." },
  { id: "manual", label: "Personnes que vous choisissez de cibler", hint: "Pays, villes, âge, centres d’intérêt et langues." },
  { id: "followers", label: "Personnes qui suivent votre profil", hint: "Uniquement vos abonnés." },
  { id: "lookalike", label: "Abonnés et personnes similaires", hint: "Vos abonnés et les membres qui ont aimé ou commenté vos publications." },
  { id: "nearby", label: "Personnes à proximité", hint: "Les membres de votre pays et de votre ville, d’après votre profil." },
] as const;
export type BoostAudienceType = (typeof BOOST_AUDIENCES)[number]["id"];
export const BOOST_INTERESTS = ["Musique", "Sport", "Mode", "Beauté", "Cuisine", "Humour", "Danse", "Business", "Technologie", "Éducation", "Actualité", "Foi"] as const;
export const BOOST_LANGUAGES = ["Français", "Anglais", "Lingala", "Swahili", "Kikongo", "Tshiluba", "Portugais", "Arabe"] as const;
export const BOOST_AGE = { min: 13, max: 65 } as const;
export const BOOST_MAX_COUNTRIES = 60;
export const audienceSchema = z.object({
  type: z.enum(["advantage", "manual", "followers", "lookalike", "nearby"]),
  countries: z.array(z.string().regex(/^[A-Z]{2}$/)).max(BOOST_MAX_COUNTRIES),
  cities: z.array(z.string().trim().min(1).max(60)).max(20),
  ageMin: z.number().int().min(BOOST_AGE.min).max(BOOST_AGE.max).nullable(),
  ageMax: z.number().int().min(BOOST_AGE.min).max(BOOST_AGE.max).nullable(),
  interests: z.array(z.enum(BOOST_INTERESTS)).max(BOOST_INTERESTS.length),
  languages: z.array(z.enum(BOOST_LANGUAGES)).max(BOOST_LANGUAGES.length),
}).refine((a) => a.ageMin === null || a.ageMax === null || a.ageMin <= a.ageMax, "L’âge minimum dépasse l’âge maximum");
export type BoostAudience = z.infer<typeof audienceSchema>;
export const EMPTY_AUDIENCE: BoostAudience = { type: "advantage", countries: [], cities: [], ageMin: null, ageMax: null, interests: [], languages: [] };
/** Only a manual audience carries criteria; the other types are defined by PANU and ignore them. */
export function cleanAudience(a: BoostAudience): BoostAudience {
  if (a.type !== "manual") return { ...EMPTY_AUDIENCE, type: a.type };
  return { ...a, countries: [...new Set(a.countries)].sort(), cities: [...new Set(a.cities.map((c) => c.trim()).filter(Boolean))] };
}
export function toggleItem<T>(list: readonly T[], item: T): T[] { return list.includes(item) ? list.filter((x) => x !== item) : [...list, item]; }

export const BOOST_PLACEMENTS = [
  { id: "feed", label: "Fil d’actualité" },
  { id: "videos", label: "PANU Vidéos", kinds: ["video"] as readonly BoostPostKind[] },
  { id: "discover", label: "PANU Découvrir" },
] as const;
export type BoostPlacement = (typeof BOOST_PLACEMENTS)[number]["id"];
/** External networks: none has an official connection in PANU yet, so none can be selected or billed. */
export const BOOST_EXTERNALS = ["Facebook", "Instagram", "TikTok", "YouTube", "Google Ads", "LinkedIn", "X (Twitter)"] as const;
export function placementsFor(kind: BoostPostKind): BoostPlacement[] {
  return BOOST_PLACEMENTS.filter((p) => !("kinds" in p) || p.kinds.includes(kind)).map((p) => p.id);
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const boostInputSchema = z.object({
  postId: z.string().uuid(), requestId: z.string().uuid(),
  objective: z.string().min(1).max(20), cta: z.string().min(1).max(40), destination: z.string().max(500),
  audience: audienceSchema,
  placements: z.array(z.enum(["feed", "videos", "discover"])).min(1, "Choisissez au moins un emplacement"),
  externals: z.array(z.string()).max(0, "Cette plateforme n’est pas connectée : elle ne peut pas être sélectionnée"),
  budgetMode: z.enum(["daily", "total"]),
  budget: z.string().trim().regex(/^\d{1,6}(\.\d{1,2})?$/, "Budget invalide"),
  continuous: z.boolean(),
  days: z.number().int().min(1).max(30),
  startDate: z.string().regex(DATE).nullable(), endDate: z.string().regex(DATE).nullable(),
});
export type BoostInput = z.infer<typeof boostInputSchema>;
export type BoostPlan = { days: number; amountMinor: number; dailyMinor: number; start: string | null };
const DAY = 86_400_000;
/** Duration, amount to pay and start of the campaign. Continuous = daily budget paid in advance for a number of days (the provider cannot debit every day). */
export function boostPlan(input: Pick<BoostInput, "budgetMode" | "budget" | "continuous" | "days" | "startDate" | "endDate">, limits: BoostLimits, now: number): BoostPlan | { error: string } {
  let days = input.days; let start: string | null = null;
  if (!input.continuous) {
    if (!input.startDate || !input.endDate) return { error: "Choisissez la date de début et la date de fin." };
    const from = Date.parse(`${input.startDate}T00:00:00Z`); const to = Date.parse(`${input.endDate}T00:00:00Z`);
    if (Number.isNaN(from) || Number.isNaN(to)) return { error: "Dates invalides." };
    const today = Math.floor(now / DAY) * DAY;
    if (from < today) return { error: "La date de début est déjà passée." };
    days = Math.round((to - from) / DAY);
    if (days < 1) return { error: "La date de fin doit suivre la date de début." };
    if (from > today) start = new Date(from).toISOString();
  }
  if (days > limits.maxDays) return { error: `La durée maximale est de ${limits.maxDays} jour${limits.maxDays > 1 ? "s" : ""}.` };
  let entered: number;
  try { entered = Number(toMinorUnits(input.budget.trim().replace(",", "."), limits.exponent)); } catch { return { error: "Budget invalide." }; }
  if (!Number.isSafeInteger(entered) || entered <= 0) return { error: "Budget invalide." };
  const daily = input.continuous || input.budgetMode === "daily";
  const amountMinor = daily ? entered * days : entered;
  if (amountMinor < limits.minMinor || amountMinor > limits.maxMinor) return { error: `Le montant total doit être compris entre ${limits.minMinor / 10 ** limits.exponent} et ${limits.maxMinor / 10 ** limits.exponent} ${limits.currency}.` };
  return { days, amountMinor, dailyMinor: daily ? entered : Math.floor(entered / days), start };
}

const configSchema = z.object({
  objective: z.string(), resolved: z.string(), cta: z.string(), destination: z.object({ type: z.string(), value: z.string() }),
  audience: audienceSchema, placements: z.array(z.string()), budget: z.object({ mode: z.string(), dailyMinor: z.number() }), continuous: z.boolean(),
});
export type BoostConfig = z.infer<typeof configSchema>;
/** Campaigns created before the campaign manager have an empty configuration. */
export function parseBoostConfig(raw: unknown): BoostConfig | null { const r = configSchema.safeParse(raw); return r.success ? r.data : null; }
export const boostCampaignSchema = z.object({
  id: z.string().uuid(), user_id: z.string().uuid(), post_id: z.string().uuid(), audience_country: z.string().nullable(), countries: z.array(z.string()), config: z.unknown(), days: z.number().int(),
  amount_minor: z.union([z.string(), z.number()]).transform(String), exponent: z.number().int(), currency: z.string(), provider: z.string(), test: z.boolean(),
  status: z.string(), session_id: z.string().nullable(), checkout_url: z.string().nullable(), scheduled_start: z.string().nullable(), starts_at: z.string().nullable(), ends_at: z.string().nullable(), created_at: z.string(),
});
export type BoostCampaign = z.infer<typeof boostCampaignSchema>;

export const BOOST_BUCKETS = [["pending", "En attente"], ["active", "Actives"], ["ended", "Terminées"], ["paused", "Suspendues"], ["refused", "Refusées"]] as const;
export type BoostBucket = (typeof BOOST_BUCKETS)[number][0];
/** The list a campaign belongs to: active only once paid and inside its period. */
export function boostBucket(status: string, startsAt: string | null, endsAt: string | null, now: number): BoostBucket {
  if (status === "active") return endsAt && Date.parse(endsAt) <= now ? "ended" : startsAt && Date.parse(startsAt) > now ? "pending" : "active";
  if (status === "paused") return "paused";
  if (status === "stopped" || status === "refunded") return "ended";
  return status === "failed" || status === "cancelled" ? "refused" : "pending";
}
export function boostLabel(status: string, startsAt: string | null, endsAt: string | null, now: number): string {
  if (status === "active") return endsAt && Date.parse(endsAt) <= now ? "Paiement réussi · campagne terminée" : startsAt && Date.parse(startsAt) > now ? "Paiement réussi · campagne programmée" : "Paiement réussi · campagne active";
  return ({ pending: "En attente de paiement", processing: "Paiement en cours de vérification", paused: "Suspendue", stopped: "Arrêtée", failed: "Paiement refusé", cancelled: "Paiement annulé", refunded: "Remboursée" } as Record<string, string>)[status] ?? status;
}
/** What the owner may do with a campaign right now. */
export function boostActions(status: string, endsAt: string | null, now: number): ("pause" | "resume" | "stop")[] {
  if (status === "paused") return ["resume", "stop"];
  return status === "active" && endsAt !== null && Date.parse(endsAt) > now ? ["pause", "stop"] : [];
}
/** Links written in a caption, shown in the preview of the post. */
export function captionLinks(text: string | null): string[] { return [...new Set(text?.match(/https?:\/\/[^\s<>"']+/g) ?? [])].slice(0, 5); }
/** Impressions the budget buys at the founder's price per 1,000: a quantity derived from the tariff, not a forecast of results. */
export function plannedImpressions(amountMinor: number, cpmMinor: number): number { return cpmMinor > 0 ? Math.floor((amountMinor * 1000) / cpmMinor) : 0; }
