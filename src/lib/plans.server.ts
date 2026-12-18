import { optProviderMode, optReference } from "./optgateway-rules";
import { planPayMode, planSubscriptionSchema, type PlanSubscription } from "./plan-rules";

/** Reads OPTGateway's own answer for one subscription payment: the period opens only for a succeeded payment of the exact price. */
export async function syncPlan(row: PlanSubscription): Promise<{ state: string; lastAttemptFailed: boolean }> {
  if (!["pending", "processing"].includes(row.status)) return { state: row.status, lastAttemptFailed: false };
  if (!row.session_id) throw new Error("Ce paiement n’a pas été démarré chez OPTGateway");
  const mode = optProviderMode(row.provider);
  if (!mode) throw new Error("Prestataire de paiement inconnu");
  const { readOptOutcome } = await import("./optgateway.server");
  const outcome = await readOptOutcome(row.session_id, { mode, reference: optReference("plan", row.id), amountMinor: row.amount_minor, exponent: row.exponent, currency: row.currency });
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  if (outcome.state === "succeeded") {
    if (!outcome.paymentId) throw new Error("Paiement confirmé sans référence");
    const { error } = await supabaseAdmin.rpc("plan_settle", { _id: row.id, _provider: row.provider, _reference: outcome.paymentId, _amount_minor: Number(row.amount_minor), _currency: row.currency });
    if (error) throw new Error(error.message);
    return { state: "active", lastAttemptFailed: false };
  }
  const { error } = await supabaseAdmin.rpc("plan_state", { _id: row.id, _provider: row.provider, _state: outcome.state });
  if (error) throw new Error(error.message);
  return { state: outcome.state, lastAttemptFailed: outcome.lastAttemptFailed };
}
export async function loadPlan(id: string, userId?: string): Promise<PlanSubscription | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  let query = supabaseAdmin.from("plan_subscriptions").select("*").eq("id", id);
  if (userId) query = query.eq("user_id", userId);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error(error.message);
  return data ? planSubscriptionSchema.parse(data) : null;
}
/** A refund is a provider fact: the period ends once, only when OPTGateway itself reports the confirmed payment as refunded. */
export async function syncPlanRefund(row: PlanSubscription): Promise<boolean> {
  const mode = optProviderMode(row.provider);
  if (!mode || row.status !== "active") return false;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("plan_subscriptions").select("external_reference").eq("id", row.id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data?.external_reference) return false;
  const { readOptPayment } = await import("./optgateway.server");
  const payment = await readOptPayment(mode, data.external_reference);
  if (payment.id !== data.external_reference || payment.mode !== mode || payment.reference !== optReference("plan", row.id) || payment.status !== "refunded") return false;
  const { data: done, error: refundError } = await supabaseAdmin.rpc("plan_refund_verified", { _id: row.id, _provider: row.provider, _reference: payment.id });
  if (refundError) throw new Error(refundError.message);
  return done === true;
}
/** The mode in which this account may pay each offer right now, as the database decides it. */
export async function planAccess(userId: string): Promise<{ premium: "live" | "test" | null; pro: "live" | "test" | null }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [premium, pro] = await Promise.all((["premium", "pro"] as const).map((plan) => supabaseAdmin.rpc("payment_product_access", { _uid: userId, _product: plan })));
  if (premium?.error ?? pro?.error) throw new Error((premium?.error ?? pro?.error)?.message);
  return { premium: planPayMode(premium?.data), pro: planPayMode(pro?.data) };
}
