import { z } from "zod";

/** pawaPay names countries with three letters; PANU stores two. Only countries pawaPay can list. */
const ISO3_TO_ISO2: Record<string, string> = {
  BEN: "BJ", BFA: "BF", CAF: "CF", CIV: "CI", CMR: "CM", COD: "CD", COG: "CG", ETH: "ET", GAB: "GA", GHA: "GH", KEN: "KE", LSO: "LS",
  MOZ: "MZ", MWI: "MW", NGA: "NG", RWA: "RW", SEN: "SN", SLE: "SL", TZA: "TZ", UGA: "UG", ZMB: "ZM", ZWE: "ZW",
};
export type PawaPayEnvironment = "production" | "sandbox";
export const PAWAPAY_CODE = /^[A-Z0-9]+(?:_[A-Z0-9]+)*_[A-Z]{3}$/;
/** True when the stored service of a request is a pawaPay operator code, i.e. the payout can be sent automatically. */
export function isPawaPayOperator(provider: string): boolean {
  return PAWAPAY_CODE.test(provider);
}
const BRANDS: readonly (readonly [string, string])[] = [
  ["VODACOM_MPESA", "M-Pesa (Vodacom)"], ["MPESA", "M-Pesa"], ["AIRTELTIGO", "AirtelTigo Money"], ["AIRTEL", "Airtel Money"], ["ORANGE", "Orange Money"],
  ["MTN_MOMO", "MTN MoMo"], ["MOOV", "Moov Money"], ["WAVE", "Wave"], ["FREE", "Free Money"], ["TIGO", "Tigo Pesa"], ["VODACOM", "Vodacom M-Pesa"],
  ["VODAFONE", "Vodafone Cash"], ["ECOCASH", "EcoCash"], ["TELEBIRR", "Telebirr"], ["ZAMTEL", "Zamtel Money"], ["HALOTEL", "HaloPesa"], ["TNM", "TNM Mpamba"],
];
/** Readable name of an operator code; an unknown code is shown as it is, never renamed by guesswork. */
export function operatorLabel(provider: string): string {
  if (!isPawaPayOperator(provider)) return provider;
  return BRANDS.find(([prefix]) => provider.startsWith(prefix))?.[1] ?? provider;
}

const numeric = z.union([z.string(), z.number()]).transform(String);
const activeConfSchema = z.object({
  companyName: z.string().optional(),
  countries: z.array(z.object({
    country: z.string(), prefix: z.string().optional(), displayName: z.record(z.string()).optional(),
    providers: z.array(z.object({
      provider: z.string(), displayName: z.string().optional(),
      currencies: z.array(z.object({
        currency: z.string(),
        operationTypes: z.record(z.object({ minAmount: numeric.optional(), maxAmount: numeric.optional(), decimalsInAmount: z.string().nullable().optional(), status: z.string().optional() }).passthrough()).optional(),
      }).passthrough()),
    }).passthrough()),
  }).passthrough()),
}).passthrough();

export type PayoutOperator = { code: string; name: string; currency: string; min: string; max: string; decimals: boolean };
export type PayoutOperatorCountry = { country: string; prefix: string; operators: PayoutOperator[] };
/** Operators really enabled for payouts on the pawaPay account, per PANU country. Nothing is added by hand. */
export function parsePayoutOperators(input: unknown): { company: string; countries: PayoutOperatorCountry[] } {
  const conf = activeConfSchema.parse(input);
  const countries: PayoutOperatorCountry[] = [];
  for (const c of conf.countries) {
    const country = ISO3_TO_ISO2[c.country];
    if (!country || !c.prefix || !/^\d{1,4}$/.test(c.prefix)) continue;
    const operators: PayoutOperator[] = [];
    for (const p of c.providers) for (const cur of p.currencies) {
      const op = cur.operationTypes?.["PAYOUT"];
      if (!op || op.status !== "OPERATIONAL" || op.minAmount === undefined || op.maxAmount === undefined || !PAWAPAY_CODE.test(p.provider)) continue;
      operators.push({ code: p.provider, name: operatorLabel(p.provider), currency: cur.currency, min: op.minAmount, max: op.maxAmount, decimals: op.decimalsInAmount === "TWO_PLACES" });
    }
    if (operators.length) countries.push({ country, prefix: c.prefix, operators });
  }
  return { company: (conf.companyName ?? "").trim(), countries };
}
export type AccountOperator = { country: string; prefix: string; code: string; currency: string };
/** Every operator code of the account with its currency, whatever operation is enabled for it. */
export function parseAccountOperators(input: unknown): AccountOperator[] {
  const out: AccountOperator[] = [];
  for (const c of activeConfSchema.parse(input).countries) {
    const country = ISO3_TO_ISO2[c.country];
    if (!country || !c.prefix || !/^\d{1,4}$/.test(c.prefix)) continue;
    for (const p of c.providers) if (PAWAPAY_CODE.test(p.provider)) for (const cur of p.currencies) out.push({ country, prefix: c.prefix, code: p.provider, currency: cur.currency });
  }
  return out;
}
const SERVICE_WORDS: readonly (readonly [string, readonly string[]])[] = [
  ["mpesa", ["VODACOM_MPESA_", "MPESA_", "VODACOM_"]], ["airtel", ["AIRTEL_"]], ["orange", ["ORANGE_"]], ["mtn", ["MTN_MOMO_"]], ["moov", ["MOOV_"]],
  ["wave", ["WAVE_"]], ["ecocash", ["ECOCASH_"]], ["zamtel", ["ZAMTEL_"]], ["freemoney", ["FREE_"]],
];
export type OperatorResolution = { ok: true; code: string } | { ok: false; reason: string };
/**
 * The pawaPay operator of a withdrawal request. Older requests store the service by name ("Airtel Money"):
 * it is matched to the account's own codes for the request's country and currency, and only when exactly one fits.
 */
export function resolvePayoutOperator(req: { method: string; provider: string; country: string; currency: string; account: string }, operators: readonly AccountOperator[]): OperatorResolution {
  if (req.method !== "mobile_money") return { ok: false, reason: "Cette demande ne passe pas par Mobile Money : pawaPay ne peut pas la verser, payez-la à la main." };
  const local = operators.filter((o) => o.country === req.country && o.currency === req.currency);
  if (!local.length) return { ok: false, reason: `Votre compte pawaPay n’a aucun opérateur en ${req.currency} pour ce pays (${req.country}) : aucun versement n’a été envoyé.` };
  const name = req.provider.toLowerCase().replace(/[^a-z0-9]/g, "");
  const prefixes = SERVICE_WORDS.find(([word]) => name.includes(word))?.[1] ?? [];
  const found = isPawaPayOperator(req.provider) ? local.filter((o) => o.code === req.provider) : local.filter((o) => prefixes.some((p) => o.code.startsWith(p)));
  const op = found.length === 1 ? found[0] : undefined;
  if (!op) return { ok: false, reason: `« ${req.provider} » ne correspond à aucun opérateur de votre compte pawaPay pour ce pays : aucun versement n’a été envoyé.` };
  if (!pawaPayPhone(req.account, op.prefix)) return { ok: false, reason: `Le numéro du bénéficiaire doit commencer par l’indicatif +${op.prefix} : aucun versement n’a été envoyé.` };
  return { ok: true, code: op.code };
}
/** No conversion is ever invented: an operator is offered only when it pays in the currency of the member's earnings. */
export function operatorsFor(countries: readonly PayoutOperatorCountry[], country: string, currency: string): { prefix: string; operators: PayoutOperator[] } | null {
  const c = countries.find((x) => x.country === country);
  if (!c) return null;
  const operators = c.operators.filter((o) => o.currency === currency);
  return operators.length ? { prefix: c.prefix, operators } : null;
}
/** pawaPay wants digits only, starting with the country calling code. */
export function pawaPayPhone(account: string, prefix: string): string | null {
  const digits = account.replace(/[^\d]/g, "");
  return digits.startsWith(prefix) && /^\d{9,15}$/.test(digits) ? digits : null;
}
export type OperatorCheck = { ok: true } | { ok: false; reason: string };
/** Limits of the chosen operator, checked before the request is stored. */
export function checkOperatorRequest(input: { country: string; currency: string; provider: string; account: string; amountMinor: string; exponent: number }, countries: readonly PayoutOperatorCountry[]): OperatorCheck {
  const found = operatorsFor(countries, input.country, input.currency);
  const op = found?.operators.find((o) => o.code === input.provider);
  if (!found || !op) return { ok: false, reason: "Cet opérateur n’est pas disponible pour ce pays et cette devise." };
  if (!pawaPayPhone(input.account, found.prefix)) return { ok: false, reason: `Le numéro doit commencer par l’indicatif +${found.prefix} du pays choisi.` };
  const scale = 10 ** input.exponent;
  const amount = Number(input.amountMinor) / scale;
  if (!op.decimals && Number(input.amountMinor) % scale !== 0) return { ok: false, reason: "Cet opérateur n’accepte que des montants sans centimes." };
  if (amount < Number(op.min)) return { ok: false, reason: `Montant inférieur au minimum de l’opérateur (${op.min} ${op.currency}).` };
  if (amount > Number(op.max)) return { ok: false, reason: `Montant supérieur au maximum de l’opérateur (${op.max} ${op.currency}).` };
  return { ok: true };
}

export const TRANSFER_STATUS_LABELS: Record<string, string> = { created: "Envoi à pawaPay non confirmé", accepted: "Accepté par pawaPay", processing: "En cours chez l’opérateur", completed: "Réussi", failed: "Échoué" };
export function transferIsFinal(status: string): boolean {
  return status === "completed" || status === "failed";
}
export const transferSchema = z.object({
  id: z.string().uuid(), request_id: z.string().uuid().nullable(), environment: z.enum(["production", "sandbox"]), operator: z.string(), phone: z.string(), amount: z.string(), currency: z.string(),
  status: z.string(), provider_status: z.string(), provider_transaction_id: z.string().nullable(), failure_code: z.string().nullable(), failure_message: z.string().nullable(),
  created_at: z.string(), updated_at: z.string(), finished_at: z.string().nullable(), username: z.string().nullable(),
});
export type PayoutTransfer = z.infer<typeof transferSchema>;
export const sandboxTestSchema = z.object({
  operator: z.string().regex(PAWAPAY_CODE, "Opérateur invalide"), phone: z.string().regex(/^\d{9,15}$/, "Numéro en chiffres, avec l’indicatif, sans +"),
  amount: z.string().regex(/^\d{1,9}(\.\d{1,2})?$/, "Montant invalide"), currency: z.string().regex(/^[A-Z]{3}$/),
});
export const pauseSchema = z.object({ paused: z.boolean(), note: z.string().trim().max(300).default("") }).superRefine((v, ctx) => {
  if (v.paused && v.note.length < 4) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["note"], message: "Indiquez le motif de la suspension" });
});
export const pauseStateSchema = z.object({ paused: z.boolean(), note: z.string(), at: z.string().nullable() });
