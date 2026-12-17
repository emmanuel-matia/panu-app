import { z } from "zod";
import { toMinorUnits } from "./coins-rules";

/** Provisional launch bounds; the minimum is OPTGateway's own minimum per payment. */
export const BOOST_LIMITS = { minDays: 1, maxDays: 30, minMinor: 100n, maxMinor: 50_000n, currency: "USD", exponent: 2 } as const;
export const boostInputSchema = z.object({
  postId: z.string().uuid(), requestId: z.string().uuid(),
  country: z.string().regex(/^[A-Z]{2}$/).nullable(),
  days: z.number().int().min(BOOST_LIMITS.minDays).max(BOOST_LIMITS.maxDays),
  budget: z.string().trim().regex(/^\d{1,5}(\.\d{1,2})?$/, "Budget invalide"),
}).superRefine((value, ctx) => {
  let minor: bigint;
  try { minor = BigInt(toMinorUnits(value.budget, BOOST_LIMITS.exponent)); } catch { ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["budget"], message: "Budget invalide" }); return; }
  if (minor < BOOST_LIMITS.minMinor || minor > BOOST_LIMITS.maxMinor) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["budget"], message: "Le budget doit être compris entre 1 et 500 USD" });
});
export const boostCampaignSchema = z.object({
  id: z.string().uuid(), user_id: z.string().uuid(), post_id: z.string().uuid(), audience_country: z.string().nullable(), days: z.number().int(),
  amount_minor: z.union([z.string(), z.number()]).transform(String), exponent: z.number().int(), currency: z.string(), provider: z.string(), test: z.boolean(),
  status: z.string(), session_id: z.string().nullable(), checkout_url: z.string().nullable(), starts_at: z.string().nullable(), ends_at: z.string().nullable(), created_at: z.string(),
});
export type BoostCampaign = z.infer<typeof boostCampaignSchema>;
/** Label of a campaign: active only after a confirmed payment, ended once its paid period is over. */
export function boostLabel(status: string, endsAt: string | null, now: number): string {
  if (status === "active") return endsAt && Date.parse(endsAt) <= now ? "Paiement réussi · campagne terminée" : "Paiement réussi · campagne active";
  return ({ pending: "En attente de paiement", processing: "Paiement en cours de vérification", failed: "Paiement échoué", cancelled: "Annulé", refunded: "Remboursé" } as Record<string, string>)[status] ?? status;
}
