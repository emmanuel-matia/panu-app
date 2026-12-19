import { BOOST_DEFAULT_LIMITS, boostCampaignSchema, type BoostCampaign, type BoostLimits } from "./boost-rules";
import { optProviderMode, optReference } from "./optgateway-rules";

/** Reads OPTGateway's own answer for one campaign: it becomes active only for a succeeded payment of the exact budget. */
export async function syncBoost(row: BoostCampaign): Promise<{ state: string; lastAttemptFailed: boolean }> {
  if (!["pending", "processing"].includes(row.status)) return { state: row.status, lastAttemptFailed: false };
  if (!row.session_id) throw new Error("Ce paiement n’a pas été démarré chez OPTGateway");
  const mode = optProviderMode(row.provider);
  if (!mode) throw new Error("Prestataire de paiement inconnu");
  const { readOptOutcome } = await import("./optgateway.server");
  const outcome = await readOptOutcome(row.session_id, { mode, reference: optReference("boost", row.id), amountMinor: row.amount_minor, exponent: row.exponent, currency: row.currency });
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
/** Booster and Premium / Pro are paid in the sandbox only (no money moves): open to the founder and the testers he named, never to all members. */
export async function paymentTestAccess(userId: string): Promise<boolean> {
  const { optKeyReady } = await import("./optgateway.server");
  if (!optKeyReady("test")) return false;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("payment_test_access", { _uid: userId });
  if (error) throw new Error(error.message);
  return data === true;
}
export const boostOpenFor = paymentTestAccess;
/** The founder's limits; a campaign is refused by the database too when it falls outside them. */
export async function loadBoostLimits(): Promise<BoostLimits> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("boost_settings").select("min_minor,max_minor,max_days,currency,cpm_minor").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Limites Booster introuvables");
  return { minMinor: Number(data.min_minor), maxMinor: Number(data.max_minor), maxDays: data.max_days, currency: data.currency, exponent: BOOST_DEFAULT_LIMITS.exponent, cpmMinor: Number(data.cpm_minor) };
}
