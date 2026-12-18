import { z } from "zod";

/** Prices set by the founder (17 Dec. 2026, confirmed as the real prices on 18 Dec. 2026): Premium 2 USD, Pro 5 USD, 30 days, no automatic renewal. */
export const PLAN_TERMS = { days: 30, currency: "USD", exponent: 2 } as const;
export const PLAN_OFFERS = {
  premium: { label: "Premium", amountMinor: "200", benefit: "Accès aux photos et vidéos réservées aux abonnés." },
  pro: { label: "Pro", amountMinor: "500", benefit: "Tout Premium. Les outils Pro seront annoncés à leur ouverture." },
} as const;
export type PaidPlan = keyof typeof PLAN_OFFERS;
export const planInputSchema = z.object({ plan: z.enum(["premium", "pro"]), requestId: z.string().uuid() });
export const planSubscriptionSchema = z.object({
  id: z.string().uuid(), user_id: z.string().uuid(), plan: z.enum(["premium", "pro"]), days: z.number().int(),
  amount_minor: z.union([z.string(), z.number()]).transform(String), exponent: z.number().int(), currency: z.string(), provider: z.string(), test: z.boolean(),
  status: z.string(), session_id: z.string().nullable(), checkout_url: z.string().nullable(), starts_at: z.string().nullable(), ends_at: z.string().nullable(), created_at: z.string(),
});
export type PlanSubscription = z.infer<typeof planSubscriptionSchema>;
export type PlanPayMode = "live" | "test" | null;
export function planPayMode(value: unknown): PlanPayMode { return value === "live" || value === "test" ? value : null; }
/** The pay button never suggests a fictitious payment when money is real, and always says so when it is a test. */
export function planPayLabel(plan: PaidPlan, mode: Exclude<PlanPayMode, null>): string { return mode === "live" ? `Payer ${PLAN_OFFERS[plan].label}` : `Payer ${PLAN_OFFERS[plan].label} (test)`; }
/** A paid period counts only once confirmed, and only between its two dates. */
export function planPeriodActive(status: string, startsAt: string | null, endsAt: string | null, now: number): boolean {
  return status === "active" && startsAt !== null && endsAt !== null && Date.parse(startsAt) <= now && Date.parse(endsAt) > now;
}
export function planLabel(status: string, startsAt: string | null, endsAt: string | null, now: number): string {
  if (status === "active") {
    if (planPeriodActive(status, startsAt, endsAt, now)) return "Paiement confirmé · abonnement actif";
    return endsAt && Date.parse(endsAt) <= now ? "Paiement confirmé · période terminée" : "Paiement confirmé · période à venir";
  }
  return ({ pending: "En attente de paiement", processing: "Paiement en cours de vérification", failed: "Paiement échoué", cancelled: "Annulé", refunded: "Remboursé" } as Record<string, string>)[status] ?? status;
}
/** A reserved post shows its media only to its author, Premium / Pro subscribers and staff: the server decides, this only reads its answer. */
export function premiumState(postId: string, rows: readonly { post_id: string; locked: boolean }[]): { premiumOnly: boolean; locked: boolean } {
  const row = rows.find((r) => r.post_id === postId);
  return { premiumOnly: Boolean(row), locked: Boolean(row?.locked) };
}
