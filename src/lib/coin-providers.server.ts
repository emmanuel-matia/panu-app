import type { CoinOrder } from "./coins-data";
import { providerProofSchema } from "./coins-rules";
import type { z } from "zod";
import type { providerNetProofSchema } from './gifts-data';
import { playServerConfigured } from './play-billing.server';
import { createOptSession, optKeyReady, readOptOutcome } from './optgateway.server';
import { optNetProof, optProvider, optReference, sessionIdFromUrl, type OptExpected, type OptMode } from './optgateway-rules';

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
/** OPTGateway, one adapter per mode: hosted payment page, state read back from OPTGateway with the key of that mode only. */
function optAdapter(mode: OptMode): CoinPaymentAdapter {
  const provider = optProvider(mode);
  const expected = (order: CoinOrder): OptExpected => ({ mode, reference: optReference("coin", order.id), amountMinor: order.amount_minor, exponent: order.exponent, currency: order.currency });
  const read = async (order: CoinOrder) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.from("coin_orders").select("checkout_url").eq("id", order.id).maybeSingle();
    if (error) throw new Error(error.message);
    const sessionId = sessionIdFromUrl(data?.checkout_url, mode);
    if (!sessionId) throw new Error("Ce paiement n’a pas été démarré chez OPTGateway");
    return { sessionId, outcome: await readOptOutcome(sessionId, expected(order)) };
  };
  return {
    checkAmount(amountMinor, exponent, currency) {
      if (currency !== "USD" || exponent !== 2) throw new Error("OPTGateway est ouvert en USD uniquement pour l’instant");
      if (BigInt(amountMinor) < 100n) throw new Error("Ce pack est inférieur au minimum accepté par OPTGateway (1 USD)");
    },
    async createCheckout(order, returnOrigin) {
      const session = await createOptSession({ mode, kind: "coin", id: order.id, amountMinor: order.amount_minor, exponent: order.exponent, currency: order.currency, description: order.pack_name, returnUrl: `${returnOrigin}/coins?paiement=${order.id}` });
      return { url: session.url, state: "pending" };
    },
    async verifyPayment(order) {
      const { sessionId, outcome } = await read(order);
      return { orderId: order.id, provider, externalReference: outcome.paymentId ?? sessionId, eventId: sessionId, amountMinor: order.amount_minor, currency: order.currency, state: outcome.state, lastAttemptFailed: outcome.lastAttemptFailed };
    },
    // Sandbox: no money moved, so no net. Live: only when OPTGateway's own fields show the merchant received exactly the price.
    async verifyNetSettlement(order) {
      if (mode !== "live") return null;
      const { outcome } = await read(order);
      const net = outcome.state === "succeeded" && outcome.payment ? optNetProof(outcome.payment, expected(order)) : null;
      if (!net || !outcome.paymentId) return null;
      return { orderId: order.id, provider, externalReference: outcome.paymentId, verificationReference: `optgateway:${outcome.paymentId}`, grossMinor: order.amount_minor, feeMinor: net.feeMinor, netMinor: net.netMinor, currency: order.currency };
    },
  };
}
// Redirect-based providers. A database channel or an admin switch cannot bypass this registry: each OPTGateway mode counts only with its own key on the server.
function adapters(): Map<string, CoinPaymentAdapter> {
  return new Map((["test", "live"] as const).filter(optKeyReady).map((mode) => [optProvider(mode), optAdapter(mode)] as const));
}
/** Google Play has its own verified flow (play-billing.functions.ts): it counts as connected only when the server can read Google. */
export function configuredCoinProviders(): string[] { return [...adapters().keys(), ...(playServerConfigured() ? ['google_play'] : [])]; }
export function requireCoinProvider(provider: string): CoinPaymentAdapter {
  const adapter = adapters().get(provider);
  if (!adapter) throw new Error("Ce prestataire de paiement n’est pas encore connecté et validé");
  return adapter;
}
