import { optProviderMode, optReference } from "./optgateway-rules";

export type MarketPayment = {
  id: string; order_id: string; buyer_id: string | null; provider: string; session_id: string | null; session_url: string | null;
  amount_minor: number; currency: string; exponent: number; status: string; external_reference: string | null;
};

export async function loadMarketPayment(id: string, buyerId?: string): Promise<MarketPayment | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  let query = supabaseAdmin.from("market_payments").select("id,order_id,buyer_id,provider,session_id,session_url,amount_minor,currency,exponent,status,external_reference").eq("id", id);
  if (buyerId) query = query.eq("buyer_id", buyerId);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error(error.message);
  return data ? { ...data, amount_minor: Number(data.amount_minor) } : null;
}

/** Reads OPTGateway's own answer for one order payment: the order becomes « Payée » only for a succeeded payment of the exact total. */
export async function syncMarketPayment(row: MarketPayment): Promise<{ state: string; lastAttemptFailed: boolean }> {
  if (!["pending", "processing"].includes(row.status)) return { state: row.status, lastAttemptFailed: false };
  if (!row.session_id) throw new Error("Ce paiement n’a pas été démarré chez OPTGateway");
  const mode = optProviderMode(row.provider);
  if (!mode) throw new Error("Prestataire de paiement inconnu");
  const { readOptOutcome } = await import("./optgateway.server");
  const outcome = await readOptOutcome(row.session_id, { mode, reference: optReference("market", row.id), amountMinor: String(row.amount_minor), exponent: row.exponent, currency: row.currency });
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  if (outcome.state === "succeeded") {
    if (!outcome.paymentId) throw new Error("Paiement confirmé sans référence");
    const { error } = await supabaseAdmin.rpc("market_pay_settle", { _id: row.id, _provider: row.provider, _reference: outcome.paymentId, _amount_minor: row.amount_minor, _currency: row.currency });
    if (error) throw new Error(error.message);
    return { state: "succeeded", lastAttemptFailed: false };
  }
  const { error } = await supabaseAdmin.rpc("market_pay_state", { _id: row.id, _provider: row.provider, _state: outcome.state });
  if (error) throw new Error(error.message);
  return { state: outcome.state, lastAttemptFailed: outcome.lastAttemptFailed };
}

/** A refund is a provider fact: the order becomes « Remboursée » only when OPTGateway itself reports the confirmed payment as refunded. */
export async function syncMarketRefund(row: MarketPayment): Promise<boolean> {
  const mode = optProviderMode(row.provider);
  if (!mode || row.status !== "succeeded" || !row.external_reference) return false;
  const { readOptPayment } = await import("./optgateway.server");
  const payment = await readOptPayment(mode, row.external_reference);
  if (payment.id !== row.external_reference || payment.mode !== mode || payment.reference !== optReference("market", row.id) || payment.status !== "refunded") return false;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("market_pay_refund", { _id: row.id, _provider: row.provider, _reference: payment.id });
  if (error) throw new Error(error.message);
  return data === true;
}

/** Mode in which this account may pay a Market order right now: the database decides, and the matching key must be on the server. */
export async function marketPayMode(userId: string): Promise<"live" | "test" | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("market_pay_mode", { _uid: userId });
  if (error) throw new Error(error.message);
  const mode = data === "live" || data === "test" ? data : null;
  if (!mode) return null;
  const { optKeyReady } = await import("./optgateway.server");
  return optKeyReady(mode) ? mode : null;
}
