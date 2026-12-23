import { z } from "zod";
import { toMinorUnits } from "./coins-rules";
import { isAfricanCountry } from "./countries";

/**
 * Receiving means, taken from the founder's OPTGateway payment page. No disbursement provider is connected:
 * every payout is still paid by the founder and confirmed with the transfer reference. `phone` means the
 * beneficiary's number is asked in the request itself (never required in the profile).
 */
export const PAYOUT_METHODS = [
  { value: "mobile_money", label: "Mobile Money", services: ["M-Pesa", "Orange Money", "Airtel Money", "Afrimoney"], accountLabel: "Numéro Mobile Money du bénéficiaire (avec indicatif, ex. +243…)", phone: true },
  { value: "aggregator", label: "Portefeuille électronique", services: ["Illicocash (Rawbank)", "Moko Afrika"], accountLabel: "Numéro du compte (avec indicatif, ex. +243…)", phone: true },
  { value: "bank_transfer", label: "Virement bancaire", services: ["Virement bancaire local", "Virement bancaire international"], accountLabel: "IBAN ou numéro de compte, avec le nom de la banque", phone: false },
] as const;
/** Asked for by the founder, but no provider that really pays them out is connected: listed, never selectable. */
export const PAYOUT_METHODS_CLOSED = ["Carte bancaire", "Retrait Cash"] as const;
/** A beneficiary number: international format, 9 to 15 digits; spaces, dots and dashes are ignored. */
export function payoutPhone(input: string): string | null {
  const digits = input.replace(/[\s.\-()]/g, "");
  return /^\+?\d{9,15}$/.test(digits) ? digits : null;
}
export const OTHER_SERVICE = "__autre__";
export const PAYOUT_TERRITORY_SOON = "La monétisation arrive bientôt dans votre pays";
/** Local Mobile Money first in Africa; elsewhere only card, bank and transfer are offered. "Other service" stays available everywhere. */
export function payoutMethodsFor(countryCode: string | null | undefined) {
  return isAfricanCountry(countryCode) ? PAYOUT_METHODS : PAYOUT_METHODS.filter((m) => m.value === "bank_transfer");
}
export const PAYOUT_STATUS_LABELS: Record<string, string> = {
  requested: "En cours de vérification", approved: "Approuvée, versement à venir", blocked: "Bloquée temporairement", processing: "Paiement lancé", paid: "Payée", rejected: "Refusée", cancelled: "Annulée", failed: "Versement échoué",
};
/** A request in one of these states reserves its amount and forbids a second one. */
export const PAYOUT_OPEN_STATUSES = ["requested", "approved", "blocked", "processing"] as const;
export function payoutIsOpen(status: string): boolean {
  return (PAYOUT_OPEN_STATUSES as readonly string[]).includes(status);
}
/** What the founder may do from each state; the database enforces the same transitions. */
export const PAYOUT_ACTIONS = ["approve", "block", "unblock", "launch", "pay", "reject"] as const;
export type PayoutAction = (typeof PAYOUT_ACTIONS)[number];
export const PAYOUT_ACTION_LABELS: Record<PayoutAction, string> = { approve: "Approuver", block: "Bloquer", unblock: "Débloquer", launch: "Lancer le paiement", pay: "Confirmer le paiement", reject: "Refuser" };
export function payoutActionsFor(status: string): PayoutAction[] {
  switch (status) {
    case "requested": return ["approve", "block", "reject"];
    case "approved": return ["launch", "pay", "block", "reject"];
    case "blocked": return ["unblock", "reject"];
    case "processing": return ["pay", "reject"];
    default: return [];
  }
}
/** Payments are grouped on the 15th and the last day of each month; the founder may still pay exceptionally at any time. */
export function nextPayoutDay(today: Date): Date {
  const y = today.getUTCFullYear(); const m = today.getUTCMonth(); const d = today.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, d <= 15 ? 15 : last));
}
const integerString = z.union([z.string().regex(/^-?\d+$/), z.number().int().safe()]).transform(String);
const balanceSchema = z.object({ currency: z.string(), exponent: z.number().int(), earned_minor: integerString, held_minor: integerString, reserved_minor: integerString, paid_minor: integerString, available_minor: integerString, minimum_minor: integerString.nullable() });
const requestSchema = z.object({
  id: z.string().uuid(), currency: z.string(), exponent: z.number().int(), amount_minor: integerString, method: z.string(), provider: z.string(), country: z.string(),
  holder: z.string(), account: z.string(), status: z.string(), payment_reference: z.string().nullable(), decision_note: z.string(), created_at: z.string(), decided_at: z.string().nullable(), paid_at: z.string().nullable(),
});
const criterionSchema = z.object({
  key: z.string(), state: z.enum(["met", "unmet", "unavailable"]),
  required: z.number().optional(), current: z.number().optional(), days: z.number().optional(), missing: z.boolean().optional(), country: z.string().nullable().optional(), email: z.boolean().optional(), phone: z.boolean().optional(),
});
export type PayoutCriterion = z.infer<typeof criterionSchema>;
export const payoutSummarySchema = z.object({
  balances: z.array(balanceSchema), requests: z.array(requestSchema),
  rules: z.object({ hold_days: z.number().int(), monthly_max: z.number().int() }), month_count: z.number().int(), eligibility: z.array(criterionSchema),
  minimums: z.array(z.object({ currency: z.string(), exponent: z.number().int(), minimum_minor: integerString })),
});
export const adminPayoutsSchema = z.array(requestSchema.extend({ user_id: z.string().uuid(), username: z.string(), display_name: z.string().nullable(), earned_minor: integerString.nullable(), paid_minor: integerString.nullable() }));
export type PayoutBalance = z.infer<typeof balanceSchema>;
export type PayoutSummary = z.infer<typeof payoutSummarySchema>;
export type AdminPayout = z.infer<typeof adminPayoutsSchema>[number];

export const payoutRequestSchema = z.object({
  requestId: z.string().uuid(), currency: z.string().regex(/^[A-Z]{3}$/), amountMinor: z.string().regex(/^[1-9]\d{0,12}$/),
  method: z.enum(["mobile_money", "aggregator", "bank_transfer", "other"]),
  provider: z.string().trim().min(2, "Indiquez le service de paiement").max(60),
  country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Code pays à deux lettres requis (ex. CD)"),
  holder: z.string().trim().min(2, "Indiquez le nom du titulaire du compte").max(120),
  account: z.string().trim().min(4, "Indiquez le numéro ou l’identifiant du compte").max(120),
}).superRefine((v, ctx) => {
  const def = PAYOUT_METHODS.find((m) => m.value === v.method);
  if (def?.phone && !payoutPhone(v.account)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["account"], message: "Numéro du bénéficiaire invalide : indiquez-le avec l’indicatif du pays (ex. +243 81 234 56 78)" });
}).transform((v) => { const def = PAYOUT_METHODS.find((m) => m.value === v.method); return def?.phone ? { ...v, account: payoutPhone(v.account) ?? v.account } : v; });
export const payoutDecisionSchema = z.object({
  id: z.string().uuid(), action: z.enum(PAYOUT_ACTIONS), reference: z.string().trim().max(160).default(""), note: z.string().trim().max(300).default(""),
}).superRefine((v, ctx) => {
  if (v.action === "block" && v.note.length < 4) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["note"], message: "Indiquez le motif du blocage" });
  if (v.action === "reject" && v.note.length < 4) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["note"], message: "Indiquez le motif du refus" });
  if (v.action === "pay" && v.reference.length < 4) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["reference"], message: "Référence du versement requise (4 à 160 caractères)" });
});

export type PayoutCheck = { ok: true; amountMinor: string } | { ok: false; reason: string };
/** Mirror of the database rule, for an immediate message; the database stays the authority. */
export function checkPayoutAmount(amount: string, balance: Pick<PayoutBalance, "exponent" | "available_minor" | "minimum_minor">, hasOpenRequest: boolean): PayoutCheck {
  if (balance.minimum_minor === null) return { ok: false, reason: "Les retraits ne sont pas encore ouverts dans cette devise." };
  if (hasOpenRequest) return { ok: false, reason: "Une demande de retrait est déjà en cours." };
  let minor: bigint;
  try { minor = BigInt(toMinorUnits(amount.trim().replace(",", "."), balance.exponent)); } catch { return { ok: false, reason: "Montant invalide." }; }
  if (minor < BigInt(balance.minimum_minor)) return { ok: false, reason: "Montant inférieur au minimum de retrait." };
  if (minor > BigInt(balance.available_minor)) return { ok: false, reason: "Montant supérieur à vos revenus disponibles." };
  return { ok: true, amountMinor: minor.toString() };
}

const count = (n: number | undefined) => (n ?? 0).toLocaleString("fr-FR");
/** Wording of each founder condition, with the member's real figures; the database decides the state. */
export function payoutCriterionText(c: PayoutCriterion): { label: string; detail: string } {
  switch (c.key) {
    case "age": return { label: `Avoir ${c.required ?? 18} ans ou plus`, detail: c.state === "met" ? "Âge confirmé par votre date de naissance" : c.missing ? "Indiquez votre date de naissance dans Compte" : "Âge minimum non atteint" };
    case "verified": return { label: "Panu Verified actif", detail: c.state === "met" ? "Compte certifié" : "Demandez votre certification dans Paramètres → Panu Verified" };
    case "territory": return { label: "Territoire éligible à la monétisation", detail: c.state === "met" ? `${c.country ?? "Pays"} : monétisation ouverte` : c.missing ? "Pays pas encore détecté sur votre compte" : PAYOUT_TERRITORY_SOON };
    case "followers": return { label: `Au moins ${count(c.required)} abonnés`, detail: `${count(c.current)} abonnés actuellement` };
    case "views": return { label: `Au moins ${count(c.required)} vues sur ${c.days ?? 60} jours`, detail: `${count(c.current)} vues sur la période` };
    case "warnings": return { label: `Aucun avertissement pendant ${c.days ?? 90} jours`, detail: c.state === "met" ? "Aucun avertissement" : `${count(c.current)} avertissement(s) sur la période` };
    case "contact": return { label: "E-mail vérifié", detail: c.email ? "E-mail vérifié · le numéro du bénéficiaire est demandé dans la demande de retrait" : "Confirmez votre adresse e-mail" };
    case "kyc": return { label: "Identité (KYC) validée", detail: c.state === "met" ? "Identité validée par l’équipe PANU" : "Validée avec votre demande Panu Verified" };
    default: return { label: c.key, detail: "Condition inconnue" };
  }
}
/** A condition without its tool ('unavailable') blocks exactly like an unmet one; an empty list never opens withdrawals. */
export function payoutEligible(criteria: readonly PayoutCriterion[]): boolean {
  return criteria.length > 0 && criteria.every((c) => c.state === "met");
}
export function payoutMonthlyLeft(monthCount: number, monthlyMax: number): number {
  return Math.max(0, monthlyMax - Math.max(0, monthCount));
}

/** Founder's one-time release of the earnings still retained by the former 7-day delay (`payout_hold_status`). */
const minorString = z.union([z.string().regex(/^\d+$/), z.number().int().nonnegative().safe()]).transform(String);
export const holdStatusSchema = z.object({
  hold_days: z.number().int(), released_at: z.string().nullable(), suspended_count: z.coerce.number().int(),
  waiting: z.array(z.object({ currency: z.string(), exponent: z.number().int(), earnings: z.coerce.number().int(), creators: z.coerce.number().int(), creator_minor: minorString, panu_minor: minorString })),
});
export type HoldStatus = z.infer<typeof holdStatusSchema>;
export type HoldReleaseState = "released" | "nothing_waiting" | "waiting";
/** "released": the founder lifted the delay; "nothing_waiting": the delay still exists but retains no earning; "waiting": earnings are retained by it. */
export function holdReleaseState(s: Pick<HoldStatus, "released_at" | "waiting">): HoldReleaseState {
  if (s.released_at) return "released";
  return s.waiting.some((w) => w.earnings > 0) ? "waiting" : "nothing_waiting";
}
