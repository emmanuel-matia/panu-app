import { z } from "zod";
import { toMinorUnits } from "./coins-rules";

/** Trésorerie de PANU : the platform's own share of verified gift payments, never mixed with creator wallets. */
const integerString = z.union([z.string().regex(/^-?\d+$/), z.number().int().safe()]).transform(String);
const balanceSchema = z.object({ currency: z.string(), exponent: z.number().int(), total_minor: integerString, pending_minor: integerString, withdrawn_minor: integerString, available_minor: integerString, refunded_minor: integerString });
const commissionSchema = z.object({
  id: z.string().uuid(), created_at: z.string(), send_id: z.string().uuid(), gift_name: z.string(), quantity: z.number().int(), kind: z.string(),
  sender_username: z.string().nullable(), recipient_username: z.string().nullable(), panu_percent: z.coerce.number(),
  coins: integerString, currency: z.string(), exponent: z.number().int(), net_minor: integerString, creator_minor: integerString, panu_minor: integerString,
  provider: z.string(), order_reference: z.string().nullable(), payment_reference: z.string().nullable(), verification_reference: z.string().nullable(),
  hold_reason: z.string().nullable(), state: z.enum(["available", "pending", "suspended", "refunded"]),
});
const withdrawalSchema = z.object({
  id: z.string().uuid(), currency: z.string(), exponent: z.number().int(), amount_minor: integerString, method: z.string(), destination: z.string(),
  reference: z.string(), note: z.string(), status: z.enum(["recorded", "cancelled"]), created_at: z.string(), cancelled_at: z.string().nullable(), cancel_note: z.string(),
});
export const treasurySchema = z.object({
  panu_percent: z.coerce.number().nullable(), balances: z.array(balanceSchema), commission_count: z.number().int(),
  commissions: z.array(commissionSchema), withdrawals: z.array(withdrawalSchema),
});
export type Treasury = z.infer<typeof treasurySchema>;
export type TreasuryBalance = z.infer<typeof balanceSchema>;
export type TreasuryCommission = z.infer<typeof commissionSchema>;

export const COMMISSION_STATE_LABELS: Record<TreasuryCommission["state"], string> = {
  available: "Disponible", pending: "En attente", suspended: "Suspendue pour vérification", refunded: "Annulée (achat remboursé)",
};
export const treasuryWithdrawSchema = z.object({
  currency: z.string().regex(/^[A-Z]{3}$/), amountMinor: z.string().regex(/^[1-9]\d{0,12}$/),
  method: z.enum(["mobile_money", "aggregator", "bank_transfer", "other"]),
  destination: z.string().trim().min(2, "Indiquez le compte qui reçoit les fonds").max(160),
  reference: z.string().trim().min(4, "Référence du retrait requise (4 à 160 caractères)").max(160),
  note: z.string().trim().max(300).default(""),
});
export const treasuryCancelSchema = z.object({ id: z.string().uuid(), note: z.string().trim().min(4, "Indiquez le motif de l’annulation").max(300) });
export const giftHoldSchema = z.object({ sendId: z.string().uuid(), hold: z.boolean(), reason: z.string().trim().max(300).default("") })
  .superRefine((v, ctx) => { if (v.hold && v.reason.length < 4) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["reason"], message: "Indiquez le motif de la suspension" }); });

export type TreasuryCheck = { ok: true; amountMinor: string } | { ok: false; reason: string };
/** Mirror of the database rule: PANU can only take out what is available in its own treasury. */
export function checkTreasuryAmount(amount: string, balance: Pick<TreasuryBalance, "exponent" | "available_minor">): TreasuryCheck {
  let minor: bigint;
  try { minor = BigInt(toMinorUnits(amount.trim().replace(",", "."), balance.exponent)); } catch { return { ok: false, reason: "Montant invalide." }; }
  if (minor <= 0n) return { ok: false, reason: "Montant invalide." };
  if (minor > BigInt(balance.available_minor)) return { ok: false, reason: "Montant supérieur au solde disponible de PANU." };
  return { ok: true, amountMinor: minor.toString() };
}
/** Split of a verified net amount: the creator's share is rounded down, PANU keeps the remainder, so both always add up to the net. */
export function splitNet(netMinor: bigint, creatorPercent: number): { creator: bigint; panu: bigint } {
  const creator = (netMinor * BigInt(Math.round(creatorPercent * 100))) / 10000n;
  return { creator, panu: netMinor - creator };
}
