import { boostCampaignSchema, type BoostCampaign } from "./boost-rules";
import { optReference } from "./optgateway-rules";

/** Reads OPTGateway's own answer for one campaign: it becomes active only for a succeeded payment of the exact budget. */
export async function syncBoost(row: BoostCampaign): Promise<{ state: string; lastAttemptFailed: boolean }> {
  if (!["pending", "processing"].includes(row.status)) return { state: row.status, lastAttemptFailed: false };
  if (!row.session_id) throw new Error("Ce paiement n’a pas été démarré chez OPTGateway");
  const { readOptOutcome } = await import("./optgateway.server");
  const outcome = await readOptOutcome(row.session_id, { reference: optReference("boost", row.id), amountMinor: row.amount_minor, exponent: row.exponent, currency: row.currency });
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  if (outcome.state === "succeeded") {
    if (!outcome.paymentId) throw new Error("Paiement confirmé sans référence");
    const { error } = await supabaseAdmin.rpc("boost_settle", { _id: row.id, _provider: row.provider, _reference: outcome.paymentId, _amount_minor: Number(row.amount_minor), _currency: row.currency });
    if (error) throw new Error(error.message);
    return { state: "active", lastAttemptFailed: false };
  }
  const { error } = await supabaseAdmin.rpc("boost_state", { _id: row.id, _provider: row.provider, _state: outcome.state });
  if (error) throw new Error(error.message);
  return { state: outcome.state, lastAttemptFailed: outcome.lastAttemptFailed };
}
export async function loadBoost(id: string, userId?: string): Promise<BoostCampaign | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  let query = supabaseAdmin.from("boost_campaigns").select("*").eq("id", id);
  if (userId) query = query.eq("user_id", userId);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error(error.message);
  return data ? boostCampaignSchema.parse(data) : null;
}
/** While the key is a sandbox key no money moves: test payments are open to the founder and the testers he named, never to all members. */
export async function paymentTestAccess(userId: string): Promise<boolean> {
  const { optMode } = await import("./optgateway.server");
  if (optMode() !== "test") return false;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("payment_test_access", { _uid: userId });
  if (error) throw new Error(error.message);
  return data === true;
}
export const boostOpenFor = paymentTestAccess;
