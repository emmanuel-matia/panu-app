import type { CoinOrder } from "./coins-data";
import { assertMatchingProof, providerProofSchema } from "./coins-rules";
import { providerNetProofSchema } from "./gifts-data";

/**
 * Reads the provider's own answer for one order and applies it: Coins only for a succeeded payment, once.
 * Shared by the member's status check and the provider webhook, so both follow the same proof rules.
 */
export async function syncCoinOrder(order: CoinOrder): Promise<{ state: string; lastAttemptFailed: boolean }> {
  if (!["pending", "processing"].includes(order.status)) return { state: order.status, lastAttemptFailed: false };
  const { requireCoinProvider } = await import("./coin-providers.server");
  const adapter = requireCoinProvider(order.provider);
  const raw = await adapter.verifyPayment(order);
  const proof = providerProofSchema.parse(raw);
  assertMatchingProof(order, proof);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  if (proof.state === "succeeded") {
    const { error: settleError } = await supabaseAdmin.rpc("coin_settle_verified", { _order: order.id, _provider: proof.provider, _reference: proof.externalReference, _event: proof.eventId, _amount_minor: Number(proof.amountMinor), _currency: proof.currency });
    if (settleError) throw new Error(settleError.message);
    if (adapter.verifyNetSettlement) {
      const rawNet = await adapter.verifyNetSettlement(order);
      if (rawNet) {
        const net = providerNetProofSchema.parse(rawNet);
        if (net.orderId !== order.id || net.provider !== order.provider || net.externalReference !== proof.externalReference || net.currency !== order.currency || BigInt(net.grossMinor) !== BigInt(order.amount_minor)) throw new Error("Preuve nette incompatible avec le paiement");
        const { error: netError } = await supabaseAdmin.rpc("coin_record_net_verification", { _order: order.id, _provider: net.provider, _reference: net.externalReference, _fee_minor: Number(net.feeMinor), _net_minor: Number(net.netMinor), _verification: net.verificationReference });
        if (netError) throw new Error(netError.message);
      }
    }
  } else {
    const { error: stateError } = await supabaseAdmin.rpc("coin_provider_state", { _order: order.id, _provider: proof.provider, _state: proof.state });
    if (stateError) throw new Error(stateError.message);
  }
  return { state: proof.state, lastAttemptFailed: raw.lastAttemptFailed === true }; // No Coins credited for pending, failed, or cancelled provider responses.
}
