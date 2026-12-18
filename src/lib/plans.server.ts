import { optProviderMode, optReference } from "./optgateway-rules";
import { planSubscriptionSchema, type PlanSubscription } from "./plan-rules";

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
