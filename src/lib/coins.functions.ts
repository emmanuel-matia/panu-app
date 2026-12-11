import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { adminCoinsSchema, catalogueSchema, coinOrderSchema, walletSchema } from "./coins-data";
import { assertMatchingProof, channelConfigSchema, coinGrantSchema, configSchema, FOUNDER_PROVIDER, packConfigSchema, priceConfigSchema, providerProofSchema, toMinorUnits, toMinorUnitsOrZero } from "./coins-rules";
import { providerNetProofSchema } from './gifts-data';

export const getCoins = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const [wallet, catalogue] = await Promise.all([context.supabase.rpc("coin_get_wallet"), context.supabase.rpc("coin_catalogue")]);
  if (wallet.error) throw new Error(wallet.error.message);
  if (catalogue.error) throw new Error(catalogue.error.message);
  const { configuredCoinProviders } = await import("./coin-providers.server");
  const parsed = catalogueSchema.parse(catalogue.data);
  // The founder's attribution channel is an accounting record, never a payment means offered to members.
  return { wallet: walletSchema.parse(wallet.data), catalogue: { ...parsed, channels: parsed.channels.filter((c) => c.provider !== FOUNDER_PROVIDER) }, adapters: configuredCoinProviders() };
});
export const getAdminCoins = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.rpc("coin_admin_data");
  if (error) throw new Error(error.message);
  const { playKeyState } = await import("./play-billing.server");
  const playKey = playKeyState();
  return { ...adminCoinsSchema.parse(data), playServer: playKey === "ok", playKey };
});
export const findCoinGrantUser = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ username: z.string().trim().min(1).max(64) }).parse(input)).handler(async ({ context, data }) => {
    const { data: raw, error } = await context.supabase.rpc("coin_admin_find_user", { _username: data.username });
    if (error) throw new Error(error.message);
    return z.object({ id: z.string().uuid(), username: z.string(), displayName: z.string().nullable(), balance: z.string() }).parse(raw);
  });
/** Founder-only attribution after a payment he verified himself; the database re-checks founder, step-up and the unique payment reference. */
export const grantCoins = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => coinGrantSchema.parse(input)).handler(async ({ context, data }) => {
    const { data: raw, error } = await context.supabase.rpc("coin_admin_grant", { _user: data.userId, _price: data.priceId, _channel: data.channel, _reference: data.reference, _fee_minor: Number(toMinorUnitsOrZero(data.fee, data.exponent)), _request: data.requestId, _note: data.note });
    if (error) throw new Error(error.message);
    return z.object({ order: z.string(), duplicate: z.boolean(), coins: z.string(), balance: z.string() }).parse(raw);
  });
export const saveCoinsConfig = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => configSchema.parse(input)).handler(async ({ context, data }) => {
    const payload = data.kind === "price" ? (() => {
      const p = priceConfigSchema.parse(data.data);
      return { ...p, amount_minor: toMinorUnits(p.amount, p.exponent) };
    })() : data.kind === "pack" ? packConfigSchema.parse(data.data) : channelConfigSchema.parse(data.data);
    const { data: id, error } = await context.supabase.rpc("coin_admin_save", { _kind: data.kind, _data: payload });
    if (error) throw new Error(error.message);
    return { id };
  });
export const setDefaultCoinMethod = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input)).handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("coin_set_default_method", { _id: data.id });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
export const startCoinPurchase = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ priceId: z.string().uuid(), channelId: z.string().uuid(), requestId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: raw, error } = await context.supabase.rpc("coin_catalogue");
    if (error) throw new Error(error.message);
    const catalogue = catalogueSchema.parse(raw);
    const channel = catalogue.channels.find((c) => c.id === data.channelId && c.enabled && c.verified);
    if (!channel) throw new Error("Moyen de paiement non disponible");
    const { requireCoinProvider } = await import("./coin-providers.server");
    const adapter = requireCoinProvider(channel.provider); // Fail before creating a financial order when not integrated.
    const { data: orderRaw, error: orderError } = await context.supabase.rpc("coin_create_order", { _price: data.priceId, _channel: data.channelId, _request: data.requestId });
    if (orderError) throw new Error(orderError.message);
    const order = coinOrderSchema.parse(orderRaw);
    if (order.status !== "pending" && order.status !== "processing") return { orderId: order.id, url: null, state: order.status };
    const checkout = await adapter.createCheckout(order); // Provider must use order.id as its idempotency key.
    const url = z.string().url().parse(checkout.url);
    if (new URL(url).protocol !== "https:") throw new Error("Adresse de paiement non sécurisée");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: stateError } = await supabaseAdmin.rpc("coin_provider_state", { _order: order.id, _provider: order.provider, _state: checkout.state, _url: url });
    if (stateError) throw new Error(stateError.message);
    return { orderId: order.id, url, state: checkout.state };
  });
export const verifyCoinPurchase = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ orderId: z.string().uuid() }).parse(input)).handler(async ({ context, data }) => {
    const { data: raw, error } = await context.supabase.rpc("coin_get_wallet");
    if (error) throw new Error(error.message);
    const order = walletSchema.parse(raw).orders.find((o) => o.id === data.orderId);
    if (!order) throw new Error("Achat introuvable dans votre portefeuille");
    const { requireCoinProvider } = await import("./coin-providers.server");
    const adapter = requireCoinProvider(order.provider);
    const proof = providerProofSchema.parse(await adapter.verifyPayment(order));
    assertMatchingProof(order, proof);
    if (proof.state === "succeeded") {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error: settleError } = await supabaseAdmin.rpc("coin_settle_verified", { _order: order.id, _provider: proof.provider, _reference: proof.externalReference, _event: proof.eventId, _amount_minor: Number(proof.amountMinor), _currency: proof.currency });
      if (settleError) throw new Error(settleError.message);
      if (adapter.verifyNetSettlement) {
        const rawNet = await adapter.verifyNetSettlement(order);
        if (rawNet) {
          const net = providerNetProofSchema.parse(rawNet);
          if (net.orderId !== order.id || net.provider !== order.provider || net.externalReference !== proof.externalReference || net.currency !== order.currency || BigInt(net.grossMinor) !== BigInt(order.amount_minor)) throw new Error('Preuve nette incompatible avec le paiement');
          const { error: netError } = await supabaseAdmin.rpc('coin_record_net_verification', { _order: order.id, _provider: net.provider, _reference: net.externalReference, _fee_minor: Number(net.feeMinor), _net_minor: Number(net.netMinor), _verification: net.verificationReference });
          if (netError) throw new Error(netError.message);
        }
      }
    } else {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error: stateError } = await supabaseAdmin.rpc("coin_provider_state", { _order: order.id, _provider: proof.provider, _state: proof.state });
      if (stateError) throw new Error(stateError.message);
    }
    return { state: proof.state }; // No Coins credited for pending, failed, or cancelled provider responses.
  });