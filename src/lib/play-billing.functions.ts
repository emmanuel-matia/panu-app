import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { catalogueSchema, coinOrderSchema } from './coins-data';
import { assertPlayCharge, assertRealPlayPurchase, playAccountBinding, playTokenFingerprint } from './play-billing-rules';

const PROVIDER = 'google_play';

/** Creates the PANU order for a Play purchase. Refused unless the server can read Google and the channel is verified (or the database flags it as the founder's validation purchase). */
export const startPlayPurchase = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ priceId: z.string().uuid(), requestId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { playServerConfigured } = await import('./play-billing.server');
    if (!playServerConfigured()) throw new Error('Les achats Google Play ne sont pas encore ouverts');
    const { data: raw, error } = await context.supabase.rpc('coin_catalogue');
    if (error) throw new Error(error.message);
    const catalogue = catalogueSchema.parse(raw);
    const pack = catalogue.packs.find((p) => p.id === data.priceId);
    if (!pack?.google_product_id) throw new Error('Ce pack n’est pas proposé sur Google Play');
    const channel = catalogue.channels.find((c) => c.provider === PROVIDER && c.channel === 'google_play' && c.enabled && (c.verified || c.validation) && c.country === pack.country && c.currency === pack.currency);
    if (!channel) throw new Error('Les achats Google Play ne sont pas encore ouverts');
    const { data: orderRaw, error: orderError } = await context.supabase.rpc('coin_create_order', { _price: data.priceId, _channel: channel.id, _request: data.requestId });
    if (orderError) throw new Error(orderError.message);
    const order = coinOrderSchema.parse(orderRaw);
    return { orderId: order.id, status: order.status, productId: pack.google_product_id, accountId: await playAccountBinding(context.userId) };
  });

/**
 * Verifies a Play purchase with Google and credits once. The browser only supplies the purchase token;
 * state, product, account/order binding, price and net revenue are all read from Google here.
 */
export const confirmPlayPurchase = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ orderId: z.string().uuid(), purchaseToken: z.string().min(10).max(4096) }).parse(input))
  .handler(async ({ context, data }) => {
    const { playServerConfigured, playAccessToken, readGooglePlayPurchase, readGooglePlayOrder, consumeGooglePlayPurchase } = await import('./play-billing.server');
    if (!playServerConfigured()) throw new Error('Les achats Google Play ne sont pas encore ouverts');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: order, error } = await supabaseAdmin.from('coin_orders').select('id,user_id,price_id,provider,channel,status,amount_minor,exponent,currency,external_reference').eq('id', data.orderId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!order || order.user_id !== context.userId || order.provider !== PROVIDER || order.channel !== 'google_play') throw new Error('Achat introuvable dans votre portefeuille');
    const { data: price } = await supabaseAdmin.from('coin_prices').select('google_product_id').eq('id', order.price_id).maybeSingle();
    const productId = price?.google_product_id;
    if (!productId) throw new Error('Produit Google Play introuvable');
    const accessToken = await playAccessToken();
    const purchase = await readGooglePlayPurchase(data.purchaseToken, accessToken);
    const accountBinding = await playAccountBinding(context.userId);
    if (purchase.obfuscatedExternalAccountId !== accountBinding || purchase.obfuscatedExternalProfileId !== order.id) throw new Error('Achat non lié à ce compte et à cette commande PANU');
    const state = purchase.purchaseStateContext.purchaseState;
    if (state === 'PENDING') {
      await supabaseAdmin.rpc('coin_provider_state', { _order: order.id, _provider: PROVIDER, _state: 'processing' });
      return { state: 'processing' as const };
    }
    if (state === 'CANCELLED') {
      await supabaseAdmin.rpc('coin_provider_state', { _order: order.id, _provider: PROVIDER, _state: 'cancelled' });
      return { state: 'cancelled' as const };
    }
    if (state !== 'PURCHASED') throw new Error('Transaction Google Play non confirmée');
    if ('testPurchaseContext' in purchase) {
      // A licence-tester purchase proves the screen and the verification work; it never credits the real wallet.
      await consumeGooglePlayPurchase(productId, data.purchaseToken, accessToken);
      await supabaseAdmin.rpc('coin_provider_state', { _order: order.id, _provider: PROVIDER, _state: 'cancelled' });
      return { state: 'test' as const };
    }
    let reference = order.external_reference;
    if (order.status !== 'succeeded') {
      if (order.status !== 'pending' && order.status !== 'processing') throw new Error('Achat clôturé');
      const real = assertRealPlayPurchase(purchase, { productId, accountBinding, orderBinding: order.id });
      const charge = assertPlayCharge(await readGooglePlayOrder(real.externalReference, accessToken), { googleOrderId: real.externalReference, purchaseToken: data.purchaseToken, productId, amountMinor: String(order.amount_minor), currency: order.currency, exponent: order.exponent });
      const { error: settleError } = await supabaseAdmin.rpc('coin_settle_verified', { _order: order.id, _provider: PROVIDER, _reference: real.externalReference, _event: await playTokenFingerprint(data.purchaseToken), _amount_minor: Number(charge.amountMinor), _currency: charge.currency });
      if (settleError) throw new Error(settleError.message);
      reference = real.externalReference;
    } else if (!purchase.orderId || purchase.orderId !== reference) throw new Error('Référence de paiement incompatible');
    if (!reference) throw new Error('Référence Google Play manquante');
    // Net revenue (after Google's fees) makes the Coins usable for gifts; retried on a later check when Google has not published it yet.
    let netVerified = false;
    const { data: existingNet } = await supabaseAdmin.from('coin_net_verifications').select('id').eq('order_id', order.id).maybeSingle();
    if (existingNet) netVerified = true;
    else {
      const charge = assertPlayCharge(await readGooglePlayOrder(reference, accessToken), { googleOrderId: reference, purchaseToken: data.purchaseToken, productId, amountMinor: String(order.amount_minor), currency: order.currency, exponent: order.exponent });
      if (charge.netMinor !== null) {
        const gross = BigInt(order.amount_minor), net = BigInt(charge.netMinor);
        const { error: netError } = await supabaseAdmin.rpc('coin_record_net_verification', { _order: order.id, _provider: PROVIDER, _reference: reference, _fee_minor: Number(gross - net), _net_minor: Number(net), _verification: `play-order:${reference}`.slice(0, 160) });
        if (netError) console.error(`Net Google Play non enregistré: ${netError.message}`); else netVerified = true;
      }
    }
    const item = purchase.productLineItem[0];
    const consumed = item?.productOfferDetails.consumptionState === 'CONSUMPTION_STATE_CONSUMED' || await consumeGooglePlayPurchase(productId, data.purchaseToken, accessToken);
    return { state: 'succeeded' as const, netVerified, consumed };
  });

/** Founder's manual run of the refund check that also runs every hour. */
export const checkPlayRefunds = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: founder } = await context.supabase.rpc('is_founder', { _uid: context.userId });
  if (!founder) throw new Error('Réservé au fondateur');
  const { syncPlayRefunds } = await import('./play-refunds.server');
  return syncPlayRefunds();
});

/** Founder's live check of the server's Google Play access. Returns a state, never the key or Google's response. */
export const checkPlayAccess = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: founder } = await context.supabase.rpc('is_founder', { _uid: context.userId });
  if (!founder) throw new Error('Réservé au fondateur');
  const { checkGooglePlayAccess } = await import('./play-billing.server');
  return { state: await checkGooglePlayAccess() };
});
