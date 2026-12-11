import { z } from "zod";
import { PAYOUT_TERRITORY_SOON } from "./payouts-rules";

const conditionSchema = z.object({
  key: z.string(), state: z.enum(["met", "unmet", "unavailable"]),
  required: z.number().optional(), current: z.number().optional(), missing: z.boolean().optional(),
  country: z.string().nullable().optional(), tier: z.string().nullable().optional(), pending: z.boolean().optional(),
});
const contentSchema = z.object({ required: z.number().int(), total: z.number().int(), reached: z.number().int(), best: z.number().int() });
export const creatorOverviewSchema = z.object({
  followers: z.number().int(),
  tiers: z.array(z.object({ level: z.number().int(), required: z.number().int(), reached: z.boolean() })),
  conditions: z.array(conditionSchema),
  content: z.object({ post: contentSchema, video: contentSchema }),
  withdraw_followers: z.number().int().nullable(),
});
export type CreatorOverview = z.infer<typeof creatorOverviewSchema>;
export type CreatorCondition = z.infer<typeof conditionSchema>;

const count = (n: number | undefined) => (n ?? 0).toLocaleString("fr-FR");
const TIER_NAMES: Record<string, string> = { protection: "Protection", standard: "Standard", pro: "Pro", business: "Business / VIP" };

/** Real progress toward a threshold: whole percent that reaches 100 only when the threshold is truly reached. */
export function progressToward(current: number, required: number): { percent: number; remaining: number } {
  const have = Math.max(0, current);
  if (required <= 0 || have >= required) return { percent: 100, remaining: 0 };
  return { percent: Math.min(99, Math.floor((have / required) * 100)), remaining: required - have };
}

/** The four account conditions: an empty list or a condition without its tool never counts as fulfilled. */
export function creatorConditionsMet(conditions: readonly CreatorCondition[]): boolean {
  return conditions.length > 0 && conditions.every((c) => c.state === "met");
}

export type CreatorStage = "conditions" | "followers" | "tier1" | "tier2";
/** Where the member stands. Reaching a tier never switches a function on by itself: the founder activates each set. */
export function creatorStage(o: Pick<CreatorOverview, "tiers" | "conditions">): CreatorStage {
  if (!creatorConditionsMet(o.conditions)) return "conditions";
  const reached = o.tiers.filter((t) => t.reached).map((t) => t.level);
  if (reached.includes(2)) return "tier2";
  return reached.includes(1) ? "tier1" : "followers";
}
export const CREATOR_STAGE_TEXT: Record<CreatorStage, { title: string; detail: string }> = {
  conditions: { title: "Conditions à compléter", detail: "Complétez les conditions ci-dessous pour devenir éligible à la monétisation." },
  followers: { title: "Conditions remplies", detail: "Il vous reste à atteindre le premier palier d’abonnés." },
  tier1: { title: "Premier palier atteint", detail: "Votre compte peut recevoir le premier ensemble de fonctions de monétisation, activé par le fondateur de PANU." },
  tier2: { title: "Deuxième palier atteint", detail: "Votre compte peut recevoir l’ensemble élargi de fonctions de monétisation, activé par le fondateur de PANU." },
};
export const CREATOR_TIER_TEXT: Record<number, string> = {
  1: "Premier ensemble de fonctions de monétisation",
  2: "Ensemble élargi de fonctions de monétisation",
};
export const BOOST_RULE = "Un contenu boosté ne génère jamais d’argent, quel que soit son nombre de vues. Le boost sert uniquement à la diffusion.";

/** Wording of each account condition with the member's real figures; the database decides the state. */
export function creatorConditionText(c: CreatorCondition): { label: string; detail: string } {
  switch (c.key) {
    case "age": return { label: `Avoir ${c.required ?? 18} ans ou plus`, detail: c.state === "met" ? "Âge confirmé par votre date de naissance" : c.missing ? "Indiquez votre date de naissance dans votre profil" : "Âge minimum non atteint" };
    case "territory": return { label: "Pays où la monétisation est activée", detail: c.state === "met" ? `${c.country ?? "Pays"} : monétisation ouverte` : c.missing ? "Pays pas encore détecté sur votre compte" : `${c.country ? `${c.country} : ` : ""}${PAYOUT_TERRITORY_SOON}` };
    case "active_days": return { label: `Compte actif depuis ${c.required ?? 30} jours`, detail: c.state === "met" ? `Compte actif depuis ${count(c.current)} jours` : `${count(c.current)} / ${count(c.required)} jours` };
    case "verified": {
      const name = c.tier ? TIER_NAMES[c.tier] ?? c.tier : null;
      return { label: "Compte certifié Panu Verified (formule Standard ou Pro)", detail: c.state === "met" ? (name ? `Certifié · formule ${name}` : "Compte certifié") : name ? `Formule ${name} : la monétisation demande la formule Standard ou Pro` : c.pending ? "Demande en attente de validation" : "Demandez votre badge bleu dans Panu Verified" };
    }
    default: return { label: c.key, detail: "Condition inconnue" };
  }
}

export const CONTENT_KINDS = [
  { value: "post", label: "Publications" },
  { value: "video", label: "Vidéos" },
  { value: "story", label: "Stories" },
] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number]["value"];
export const creatorContentsInputSchema = z.object({ kind: z.enum(["post", "video", "story"]) });
const contentItemSchema = z.object({ id: z.string().uuid(), kind: z.string(), title: z.string(), created_at: z.string(), expires_at: z.string().nullable(), views: z.number().int(), boosted: z.boolean() });
export const creatorContentsSchema = z.object({ kind: z.enum(["post", "video", "story"]), required: z.number().int(), eligible: z.boolean(), total: z.number().int(), items: z.array(contentItemSchema) });
export type CreatorContents = z.infer<typeof creatorContentsSchema>;
export type CreatorContentItem = z.infer<typeof contentItemSchema>;

export type ContentState = "boosted" | "validable" | "reached" | "progress";
/**
 * State of one content from its real views. A boosted content is excluded whatever its views;
 * otherwise the threshold makes it "reached", and "validable" once the account conditions also hold.
 */
export function contentState(c: { views: number; boosted: boolean }, required: number, accountEligible: boolean): ContentState {
  if (c.boosted) return "boosted";
  if (c.views < required) return "progress";
  return accountEligible ? "validable" : "reached";
}
export const CONTENT_STATE_TEXT: Record<ContentState, { label: string; detail: string }> = {
  boosted: { label: "Boosté · non rémunéré", detail: "Un contenu boosté ne génère jamais d’argent." },
  validable: { label: "Validable", detail: "Seuil atteint et conditions du compte remplies." },
  reached: { label: "Seuil atteint", detail: "Complétez les conditions de votre compte pour le rendre validable." },
  progress: { label: "Vues réelles", detail: "Seuil pas encore atteint." },
};
export function contentTitle(c: Pick<CreatorContentItem, "title" | "kind">, group: ContentKind): string {
  const t = c.title.trim();
  if (t) return t;
  if (group === "story") return c.kind === "video" ? "Story vidéo" : "Story photo";
  return group === "video" ? "Vidéo sans titre" : "Publication sans titre";
}

/** Shows only the last 4 characters of a payout account; short identifiers are fully hidden. */
export function maskAccount(account: string): string {
  const a = account.trim();
  if (a.length <= 4) return "••••";
  return `•••• ${a.slice(-4)}`;
}
