import type { CoinOrder } from "./coins-data";
import { providerProofSchema } from "./coins-rules";
import type { z } from "zod";
import type { providerNetProofSchema } from './gifts-data';
import { playServerConfigured } from './play-billing.server';
import { createOptSession, optMode, readOptOutcome } from './optgateway.server';
import { OPT_TEST_PROVIDER, optReference, sessionIdFromUrl } from './optgateway-rules';

/** Provider implementations must verify payments independently; no browser proof is accepted. */
export interface CoinPaymentAdapter {
  /** Refuses, before any financial order exists, an amount the provider cannot collect. */
  checkAmount?(amountMinor: string, exponent: number, currency: string): void;
  createCheckout(order: CoinOrder, returnOrigin: string): Promise<{ url: string; state: "pending" | "processing" }>;
  /** `lastAttemptFailed`: an attempt was refused but the payer may still retry, so the order is not closed. */
  verifyPayment(order: CoinOrder): Promise<z.infer<typeof providerProofSchema> & { lastAttemptFailed?: boolean }>;
  /** Independent provider settlement read, never inferred from a configured percentage or browser input. */
  verifyNetSettlement?(order: CoinOrder): Promise<z.infer<typeof providerNetProofSchema> | null>;
}
/** OPTGateway sandbox: hosted payment page, state read back from OPTGateway with the server key. No net settlement: no money moved. */
const optTestAdapter: CoinPaymentAdapter = {
  checkAmount(amountMinor, exponent, currency) {
    if (currency !== "USD" || exponent !== 2) throw new Error("OPTGateway est ouvert en USD uniquement pour l’instant");
    if (BigInt(amountMinor) < 100n) throw new Error("Ce pack est inférieur au minimum accepté par OPTGateway (1 USD)");
  },
  async createCheckout(order, returnOrigin) {
    const session = await createOptSession({ kind: "coin", id: order.id, amountMinor: order.amount_minor, exponent: order.exponent, currency: order.currency, description: order.pack_name, returnUrl: `${returnOrigin}/coins?paiement=${order.id}` });
    return { url: session.url, state: "pending" };
  },
  async verifyPayment(order) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.from("coin_orders").select("checkout_url").eq("id", order.id).maybeSingle();
    if (error) throw new Error(error.message);
    const sessionId = sessionIdFromUrl(data?.checkout_url);
    if (!sessionId) throw new Error("Ce paiement n’a pas été démarré chez OPTGateway");
    const outcome = await readOptOutcome(sessionId, { reference: optReference("coin", order.id), amountMinor: order.amount_minor, exponent: order.exponent, currency: order.currency });
    return { orderId: order.id, provider: OPT_TEST_PROVIDER, externalReference: outcome.paymentId ?? sessionId, eventId: sessionId, amountMinor: order.amount_minor, currency: order.currency, state: outcome.state, lastAttemptFailed: outcome.lastAttemptFailed };
  },
};
// Redirect-based providers. A database channel or an admin switch cannot bypass this registry: OPTGateway counts only with a test key on the server.
function adapters(): Map<string, CoinPaymentAdapter> {
  return new Map(optMode() === "test" ? [[OPT_TEST_PROVIDER, optTestAdapter]] : []);
}
/** Google Play has its own verified flow (play-billing.functions.ts): it counts as connected only when the server can read Google. */
export function configuredCoinProviders(): string[] { return [...adapters().keys(), ...(playServerConfigured() ? ['google_play'] : [])]; }
export function requireCoinProvider(provider: string): CoinPaymentAdapter {
  const adapter = adapters().get(provider);
  if (!adapter) throw new Error("Ce prestataire de paiement n’est pas encore connecté et validé");
  return adapter;
}
