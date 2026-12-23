import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { pauseSchema, pauseStateSchema, resolvePayoutOperator, sandboxTestSchema, transferSchema } from "./pawapay-rules";
import { applyPawaPayOutcome, checkPawaPayPayout, connectPawaPay, initiatePawaPayPayout, pawaPayAccountOperators, pawaPayBalances } from "./pawapay.server";
import { adminPayoutsSchema } from "./payouts-rules";

const begun = z.object({ transfer: z.string().uuid(), amount: z.string(), currency: z.string(), operator: z.string(), phone: z.string() }).passthrough();
const TEST_KEY = "La clé pawaPay enregistrée est une clé de test : aucun argent réel ne peut être envoyé. Remplacez-la par la clé de production.";

/** Operators the pawaPay account really pays out to; members only get the list, never the account details. */
export const getPayoutOperators = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async () => {
  const conn = await connectPawaPay();
  return conn.environment ? { available: true as const, countries: conn.countries } : { available: false as const, countries: [] };
});
// Founder only below: every call starts with a database function that re-checks the founder.
export const getPawaPayAdmin = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.rpc("payout_transfer_admin_list");
  if (error) throw new Error(error.message);
  const pause = await context.supabase.rpc("payout_pause_state");
  if (pause.error) throw new Error(pause.error.message);
  const conn = await connectPawaPay();
  const balances = conn.environment ? await pawaPayBalances(conn.environment) : null;
  return {
    transfers: z.array(transferSchema).parse(data), pause: pauseStateSchema.parse(pause.data),
    connection: conn.environment ? { environment: conn.environment, company: conn.company, countries: conn.countries, balances } : { environment: null, reason: conn.reason },
  };
});
export const setPayoutPause = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => pauseSchema.parse(input)).handler(async ({ context, data }) => {
  const { error } = await context.supabase.rpc("payout_pause_set", { _paused: data.paused, _note: data.note });
  if (error) throw new Error(error.message);
  return { ok: true };
});
/** Founder only: pawaPay attempts of the withdrawal requests, without any call to pawaPay. */
export const getPayoutTransfers = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.rpc("payout_transfer_admin_list");
  if (error) throw new Error(error.message);
  return z.array(transferSchema).parse(data);
});
const NO_KEY = { missing: "Aucune clé pawaPay n’est enregistrée : aucun versement n’a été envoyé.", refused: "pawaPay refuse la clé enregistrée : aucun versement n’a été envoyé.", unreachable: "pawaPay ne répond pas pour l’instant : aucun versement n’a été envoyé." } as const;
/**
 * "Lancer le paiement": sends the real payout. Everything thrown here happens before pawaPay was asked, so the request stays approved.
 * `sent` only when pawaPay took the payout; `rejected` carries pawaPay's own reason and the request is back to approved;
 * `unknown` means pawaPay's answer never arrived: the attempt stays open and must be checked, never assumed failed.
 */
export const launchPawaPayPayout = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ requestId: z.string().uuid() }).parse(input)).handler(async ({ context, data }) => {
  const { data: list, error: listError } = await context.supabase.rpc("payout_admin_list");
  if (listError) throw new Error(listError.message);
  const request = adminPayoutsSchema.parse(list).find((x) => x.id === data.requestId);
  if (!request) throw new Error("Demande introuvable");
  const conn = await connectPawaPay();
  if (!conn.environment) throw new Error(NO_KEY[conn.reason]);
  if (conn.environment !== "production") throw new Error(TEST_KEY);
  const operators = await pawaPayAccountOperators(conn.environment);
  if (!operators) throw new Error(NO_KEY.unreachable);
  const operator = resolvePayoutOperator(request, operators);
  if (!operator.ok) throw new Error(operator.reason);
  const { data: row, error } = await context.supabase.rpc("payout_transfer_begin", { _request: data.requestId, _environment: conn.environment, _operator: operator.code });
  if (error) throw new Error(error.message);
  const t = begun.parse(row);
  let result = await initiatePawaPayPayout(conn.environment, t);
  if (!result) { const state = await checkPawaPayPayout(conn.environment, t.transfer); if (state?.found) result = state.outcome; }
  if (!result) return { outcome: "unknown" as const, payoutId: t.transfer };
  const applied = await applyPawaPayOutcome(t.transfer, conn.environment, result);
  if (applied.status === "failed") return { outcome: "rejected" as const, payoutId: t.transfer, error: [result.failureCode, result.failureMessage].filter(Boolean).join(" — ") || `pawaPay a répondu ${result.status} sans motif` };
  return { outcome: "sent" as const, payoutId: t.transfer, status: applied.status ?? "accepted" };
});
export const testPawaPayPayout = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => sandboxTestSchema.parse(input)).handler(async ({ context, data }) => {
  const conn = await connectPawaPay();
  if (conn.environment !== "sandbox") throw new Error("L’essai n’existe qu’avec une clé pawaPay de test.");
  const { data: row, error } = await context.supabase.rpc("payout_transfer_test_begin", { _operator: data.operator, _phone: data.phone, _amount: data.amount, _currency: data.currency });
  if (error) throw new Error(error.message);
  const t = begun.parse(row);
  const result = await initiatePawaPayPayout("sandbox", t);
  if (!result) return { status: "created" };
  const applied = await applyPawaPayOutcome(t.transfer, "sandbox", result);
  return { status: applied.status ?? "created" };
});
export const checkPawaPayTransfer = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input)).handler(async ({ context, data }) => {
  const { data: rows, error } = await context.supabase.rpc("payout_transfer_admin_list");
  if (error) throw new Error(error.message);
  const t = z.array(transferSchema).parse(rows).find((x) => x.id === data.id);
  if (!t) throw new Error("Versement introuvable");
  const conn = await connectPawaPay();
  if (conn.environment !== t.environment) throw new Error("La clé pawaPay enregistrée n’appartient pas à l’environnement de ce versement.");
  const state = await checkPawaPayPayout(t.environment, t.id);
  if (!state) throw new Error("pawaPay n’a pas pu confirmer le statut pour l’instant.");
  // Unknown to pawaPay: the first sending never arrived. The same identifier is sent again, so it can never pay twice.
  const result = state.found ? state.outcome : await initiatePawaPayPayout(t.environment, { transfer: t.id, amount: t.amount, currency: t.currency, operator: t.operator, phone: t.phone });
  if (!result) return { status: t.status };
  const applied = await applyPawaPayOutcome(t.id, t.environment, result);
  return { status: applied.status ?? t.status };
});
