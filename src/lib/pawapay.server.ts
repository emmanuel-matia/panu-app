import { z } from "zod";
import { parseAccountOperators, parsePayoutOperators, type AccountOperator, type PawaPayEnvironment, type PayoutOperatorCountry } from "./pawapay-rules";

const BASES: Record<PawaPayEnvironment, string> = { production: "https://api.pawapay.io", sandbox: "https://api.sandbox.pawapay.io" };
export type PawaPayConnection = { environment: PawaPayEnvironment; company: string; countries: PayoutOperatorCountry[] };
export type PawaPayOutcome = { status: string; amount?: string; currency?: string; providerTransactionId?: string; failureCode?: string; failureMessage?: string };

/** The production key the founder registered comes first; the earlier test key is only a fallback. */
function token(): string | null {
  return process.env["PAWAPAY_API_TOKEN"]?.trim() || process.env["GREEN_MATIA_PAYMENT_API"]?.trim() || null;
}
async function call(environment: PawaPayEnvironment, path: string, init?: { method: "POST"; body: unknown }): Promise<{ status: number; json: unknown }> {
  const key = token();
  if (!key) throw new Error("Clé pawaPay absente");
  const response = await fetch(`${BASES[environment]}${path}`, {
    method: init?.method ?? "GET", signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Bearer ${key}`, ...(init ? { "Content-Type": "application/json" } : {}) },
    ...(init ? { body: JSON.stringify(init.body) } : {}),
  });
  let json: unknown = null;
  try { json = await response.json(); } catch { json = null; }
  return { status: response.status, json };
}
/** The key itself says which environment it belongs to: production refuses a sandbox token and the reverse. */
export async function connectPawaPay(): Promise<PawaPayConnection | { environment: null; reason: "missing" | "refused" | "unreachable" }> {
  if (!token()) return { environment: null, reason: "missing" };
  let refused = 0;
  for (const environment of ["production", "sandbox"] as const) {
    try {
      const res = await call(environment, "/v2/active-conf?operationType=PAYOUT");
      if (res.status === 200) return { environment, ...parsePayoutOperators(res.json) };
      if (res.status === 401 || res.status === 403) refused += 1;
    } catch (error) { console.error("pawaPay active-conf", environment, error instanceof Error ? error.message : "Error"); }
  }
  return { environment: null, reason: refused === 2 ? "refused" : "unreachable" };
}
const balancesSchema = z.object({ balances: z.array(z.object({ country: z.string(), balance: z.union([z.string(), z.number()]).transform(String), currency: z.string() }).passthrough()) });
export async function pawaPayBalances(environment: PawaPayEnvironment): Promise<{ country: string; balance: string; currency: string }[] | null> {
  try {
    const res = await call(environment, "/v2/wallet-balances");
    return res.status === 200 ? balancesSchema.parse(res.json).balances.map(({ country, balance, currency }) => ({ country, balance, currency })) : null;
  } catch { return null; }
}
/** Operator codes that exist on the account, whatever operation they are enabled for: used to name the operator of a request, never to promise a payout. */
export async function pawaPayAccountOperators(environment: PawaPayEnvironment): Promise<AccountOperator[] | null> {
  try {
    const res = await call(environment, "/v2/active-conf");
    return res.status === 200 ? parseAccountOperators(res.json) : null;
  } catch { return null; }
}
const failure = z.object({ failureCode: z.string().optional(), failureMessage: z.string().optional() }).passthrough().optional();
const initiated = z.object({ status: z.string(), failureReason: failure }).passthrough();
const payoutData = z.object({ status: z.string(), amount: z.union([z.string(), z.number()]).transform(String).optional(), currency: z.string().optional(), providerTransactionId: z.string().optional(), failureReason: failure }).passthrough();
const checked = z.object({ status: z.string(), data: payoutData.optional() }).passthrough();
function outcome(d: z.infer<typeof payoutData>): PawaPayOutcome {
  return {
    status: d.status, ...(d.amount ? { amount: d.amount } : {}), ...(d.currency ? { currency: d.currency } : {}), ...(d.providerTransactionId ? { providerTransactionId: d.providerTransactionId } : {}),
    ...(d.failureReason?.failureCode ? { failureCode: d.failureReason.failureCode } : {}), ...(d.failureReason?.failureMessage ? { failureMessage: d.failureReason.failureMessage } : {}),
  };
}
/** Null means "unknown": the payout may or may not have reached pawaPay and must be checked, never assumed failed. */
export async function initiatePawaPayPayout(environment: PawaPayEnvironment, t: { transfer: string; amount: string; currency: string; operator: string; phone: string }): Promise<PawaPayOutcome | null> {
  try {
    const res = await call(environment, "/v2/payouts", { method: "POST", body: { payoutId: t.transfer, amount: t.amount, currency: t.currency, recipient: { type: "MMO", accountDetails: { phoneNumber: t.phone, provider: t.operator } } } });
    const parsed = initiated.safeParse(res.json);
    if (parsed.success && ["ACCEPTED", "REJECTED", "DUPLICATE_IGNORED"].includes(parsed.data.status)) return outcome(parsed.data);
    // A 4xx answer carrying pawaPay's reason (bad key, refused request) means the payout was not taken.
    const refused = z.object({ failureReason: failure }).passthrough().safeParse(res.json);
    if (res.status >= 400 && res.status < 500 && refused.success && refused.data.failureReason) return outcome({ status: "REJECTED", failureReason: refused.data.failureReason });
    return null;
  } catch (error) { console.error("pawaPay payout initiation", error instanceof Error ? error.message : "Error"); return null; }
}
export async function checkPawaPayPayout(environment: PawaPayEnvironment, id: string): Promise<{ found: true; outcome: PawaPayOutcome } | { found: false } | null> {
  try {
    const res = await call(environment, `/v2/payouts/${id}`);
    const parsed = checked.safeParse(res.json);
    if (res.status !== 200 || !parsed.success) return null;
    if (parsed.data.status === "NOT_FOUND") return { found: false };
    return parsed.data.status === "FOUND" && parsed.data.data ? { found: true, outcome: outcome(parsed.data.data) } : null;
  } catch { return null; }
}
/** Single writer of a pawaPay status: the database decides what it changes and ignores a status already final. */
export async function applyPawaPayOutcome(id: string, environment: PawaPayEnvironment, o: PawaPayOutcome): Promise<{ found: boolean; status?: string | undefined; refused?: boolean | undefined }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("payout_transfer_apply", {
    _id: id, _environment: environment, _status: o.status,
    ...(o.amount ? { _amount: o.amount } : {}), ...(o.currency ? { _currency: o.currency } : {}), ...(o.providerTransactionId ? { _provider_tx: o.providerTransactionId } : {}),
    ...(o.failureCode ? { _failure_code: o.failureCode } : {}), ...(o.failureMessage ? { _failure_message: o.failureMessage } : {}),
  });
  if (error) throw new Error(error.message);
  return z.object({ found: z.boolean(), status: z.string().optional(), refused: z.boolean().optional() }).passthrough().parse(data);
}
