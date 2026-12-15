import { z } from 'zod';

export const PLAY_BILLING_METHOD = 'https://play.google.com/billing';
export const PANU_ANDROID_PACKAGE = 'site.panu.app';
export const playProductSchema = z.object({
  itemId: z.string().min(1).max(100), title: z.string().min(1),
  price: z.object({ currency: z.string().regex(/^[A-Z]{3}$/), value: z.string().regex(/^\d+(\.\d+)?$/) }),
});
export type PlayProduct = z.infer<typeof playProductSchema>;

// Only a response read independently from Google may enter this validator.
// This is NOT a receipt or a monetary settlement proof for coin_settle_verified.
export const playPurchaseSchema = z.object({
  orderId: z.string().min(1).max(160).optional(),
  purchaseStateContext: z.object({ purchaseState: z.enum(['PURCHASED', 'PENDING', 'CANCELLED', 'PURCHASE_STATE_UNSPECIFIED']) }),
  testPurchaseContext: z.unknown().optional(),
  obfuscatedExternalAccountId: z.string().optional(),
  obfuscatedExternalProfileId: z.string().optional(),
  productLineItem: z.array(z.object({
    productId: z.string(),
    productOfferDetails: z.object({
      quantity: z.number().int(), refundableQuantity: z.number().int(),
      consumptionState: z.enum(['CONSUMPTION_STATE_YET_TO_BE_CONSUMED', 'CONSUMPTION_STATE_CONSUMED', 'CONSUMPTION_STATE_UNSPECIFIED']),
    }),
  })),
});

export function assertRealPlayPurchase(raw: unknown, expected: { productId: string; accountBinding: string; orderBinding: string }) {
  const purchase = playPurchaseSchema.parse(raw);
  if ('testPurchaseContext' in purchase) throw new Error('Un achat de test ne crédite pas le portefeuille réel');
  if (purchase.purchaseStateContext.purchaseState !== 'PURCHASED') throw new Error('Transaction Google Play non confirmée');
  if (!purchase.orderId) throw new Error('Référence Google Play manquante');
  if (!expected.accountBinding || !expected.orderBinding || purchase.obfuscatedExternalAccountId !== expected.accountBinding || purchase.obfuscatedExternalProfileId !== expected.orderBinding) throw new Error('Achat non lié à ce compte et à cette commande PANU');
  const item = purchase.productLineItem[0];
  if (purchase.productLineItem.length !== 1 || !item || item.productId !== expected.productId) throw new Error('Produit Google Play incompatible');
  if (item.productOfferDetails.quantity !== 1 || item.productOfferDetails.refundableQuantity !== 1) throw new Error('Quantité ou remboursement Google Play incompatible');
  if (item.productOfferDetails.consumptionState !== 'CONSUMPTION_STATE_YET_TO_BE_CONSUMED') throw new Error('Achat déjà consommé ou état inconnu');
  return { externalReference: purchase.orderId, productId: item.productId };
}

/** `validation` is set by the database for the founder alone while the channel awaits its first Google-verified real purchase. */
export function canUsePlayChannel(channel: { enabled: boolean; verified: boolean; validation?: boolean; provider: string }, providers: string[], supported: boolean, productId: string | null) {
  return channel.enabled && (channel.verified || channel.validation === true) && providers.includes(channel.provider) && supported && Boolean(productId);
}
/** Why no Google Play purchase is offered right now, first blocking cause only; null when a purchase can start. */
export type PlayClosedReason = 'no_app' | 'server' | 'no_channel' | 'validation' | 'billing' | 'product';
export function playClosedReason(s: { inApp: boolean; serverConnected: boolean; channel: { enabled: boolean; verified: boolean; validation?: boolean } | undefined; billingAvailable: boolean; packSelected: boolean; productMatches: boolean }): PlayClosedReason | null {
  if (!s.inApp) return 'no_app';
  if (!s.serverConnected) return 'server';
  if (!s.channel?.enabled) return 'no_channel';
  if (!s.channel.verified && s.channel.validation !== true) return 'validation';
  if (!s.billingAvailable) return 'billing';
  if (s.packSelected && !s.productMatches) return 'product';
  return null;
}
export const PLAY_CLOSED_TEXT: Record<PlayClosedReason, string> = {
  no_app: 'Les achats se font dans l’application Android PANU installée depuis Google Play.',
  server: 'Les achats ne sont pas encore ouverts : PANU n’est pas encore autorisé à vérifier les paiements auprès de Google Play.',
  no_channel: 'Les achats ne sont pas encore ouverts dans ce pays.',
  validation: 'Les achats ne sont pas encore ouverts : ils le seront après la validation d’un premier achat réel.',
  billing: 'Google Play ne répond pas sur ce téléphone. Vérifiez que PANU a été installée depuis Google Play.',
  product: 'Ce pack n’est pas encore disponible au même prix sur Google Play. Choisissez un autre pack.',
};
/** Money as Google returns it (units + nanos) converted exactly to minor units; fails closed on fractions the currency cannot hold. */
export const playMoneySchema = z.object({ currencyCode: z.string().regex(/^[A-Z]{3}$/), units: z.union([z.string().regex(/^\d{1,13}$/), z.number().int().nonnegative()]).optional(), nanos: z.number().int().min(0).max(999_999_999).optional() });
export function playMoneyToMinor(money: z.infer<typeof playMoneySchema>, exponent: number): bigint {
  if (!Number.isInteger(exponent) || exponent < 0 || exponent > 3) throw new Error('Devise incompatible');
  const scale = 10n ** BigInt(9 - exponent);
  const nanos = BigInt(money.nanos ?? 0);
  if (nanos % scale !== 0n) throw new Error('Montant Google Play incompatible avec la devise');
  return BigInt(money.units ?? 0) * 10n ** BigInt(exponent) + nanos / scale;
}
// Only an order read independently from Google (orders.get) may enter this validator.
export const playOrderSchema = z.object({
  orderId: z.string().min(1).max(160), purchaseToken: z.string().min(1).max(4096),
  state: z.string(),
  developerRevenueInBuyerCurrency: playMoneySchema.optional(),
  lineItems: z.array(z.object({ productId: z.string(), listingPrice: playMoneySchema, total: playMoneySchema.optional(), oneTimePurchaseDetails: z.object({ quantity: z.number().int() }).optional() })),
});
/** Exact charge proof: Google processed this order, for this token and product, at the price snapshotted in the PANU order. */
export function assertPlayCharge(raw: unknown, expected: { googleOrderId: string; purchaseToken: string; productId: string; amountMinor: string; currency: string; exponent: number }) {
  const order = playOrderSchema.parse(raw);
  if (order.orderId !== expected.googleOrderId || order.purchaseToken !== expected.purchaseToken) throw new Error('Commande Google Play incompatible avec cet achat');
  if (order.state !== 'PROCESSED') throw new Error('Paiement Google Play non encaissé');
  const item = order.lineItems[0];
  if (order.lineItems.length !== 1 || !item || item.productId !== expected.productId || (item.oneTimePurchaseDetails && item.oneTimePurchaseDetails.quantity !== 1)) throw new Error('Produit Google Play incompatible');
  if (item.listingPrice.currencyCode !== expected.currency || playMoneyToMinor(item.listingPrice, expected.exponent) !== BigInt(expected.amountMinor)) throw new Error('Le prix facturé par Google Play ne correspond pas au prix PANU de ce pack');
  // Net revenue is optional in Google's answer; without it the Coins stay unusable for gifts until it is known.
  let netMinor: string | null = null;
  const revenue = order.developerRevenueInBuyerCurrency;
  if (revenue && revenue.currencyCode === expected.currency) {
    try { const net = playMoneyToMinor(revenue, expected.exponent); if (net >= 0n && net <= BigInt(expected.amountMinor)) netMinor = net.toString(); } catch { netMinor = null; }
  }
  return { amountMinor: expected.amountMinor, currency: expected.currency, netMinor };
}
/** The Play price shown on this phone must equal the PANU price before a purchase is offered. */
export function playPriceMatches(product: PlayProduct | undefined, pack: { amount_minor: string; exponent: number; currency: string }): boolean {
  if (!product || product.price.currency !== pack.currency) return false;
  const [whole = '0', fraction = ''] = product.price.value.split('.');
  const kept = fraction.slice(0, pack.exponent).padEnd(pack.exponent, '0');
  if (/[1-9]/.test(fraction.slice(pack.exponent))) return false;
  try { return BigInt(whole) * 10n ** BigInt(pack.exponent) + BigInt(kept || '0') === BigInt(pack.amount_minor); } catch { return false; }
}
/** Price in micros (as the Android Billing library reports it) to a decimal string, without floats. */
export function microsToDecimal(micros: string): string {
  if (!/^\d{1,18}$/.test(micros)) throw new Error('Prix Google Play invalide');
  const padded = micros.padStart(7, '0');
  const fraction = padded.slice(-6).replace(/0+$/, '');
  return fraction ? `${BigInt(padded.slice(0, -6))}.${fraction}` : BigInt(padded.slice(0, -6)).toString();
}
/** Opaque binding of a Play purchase to a PANU account: 64 hex chars, the limit Google accepts. */
export async function playAccountBinding(userId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`panu-play:${userId}`));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export async function playTokenFingerprint(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return `play:${[...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}
export const GRANT_CHANNELS = [{ value: 'mobile_money', label: 'Mobile Money' }, { value: 'card', label: 'Carte bancaire' }, { value: 'bank_transfer', label: 'Virement bancaire' }] as const;

// Only the list read independently from Google (purchases.voidedpurchases) may enter this validator.
export const playVoidedSchema = z.object({
  voidedPurchases: z.array(z.object({ orderId: z.string().min(1).max(160).optional(), purchaseToken: z.string().min(1).max(4096), voidedTimeMillis: z.string().regex(/^\d{1,16}$/), voidedSource: z.number().int().optional(), voidedReason: z.number().int().optional() })).default([]),
  tokenPagination: z.object({ nextPageToken: z.string().min(1).optional() }).optional(),
});
const VOID_SOURCES = ['Acheteur', 'PANU', 'Google'];
const VOID_REASONS = ['Autre', 'Rétractation', 'Non reçu', 'Défectueux', 'Achat accidentel', 'Fraude', 'Fraude d’un proche', 'Contestation bancaire', 'Achat non clôturé'];
/** A Google refund, revocation or chargeback, reduced to what PANU records. Entries without a Google order reference cannot be matched and are ignored. */
export function playRefundEntries(raw: unknown) {
  const page = playVoidedSchema.parse(raw);
  return {
    next: page.tokenPagination?.nextPageToken ?? null,
    refunds: page.voidedPurchases.flatMap((v) => v.orderId ? [{ googleOrderId: v.orderId, purchaseToken: v.purchaseToken, voidedAt: new Date(Number(v.voidedTimeMillis)).toISOString(), source: VOID_SOURCES[v.voidedSource ?? -1] ?? 'Inconnue', reason: VOID_REASONS[v.voidedReason ?? -1] ?? 'Inconnu' }] : []),
  };
}

/** What a member may be told about Google Play purchases: open only when the server reads Google AND a real purchase validated the channel. */
export type PlayStage = 'not_connected' | 'awaiting_validation' | 'open';
export function playPurchaseStage(serverConnected: boolean, channelVerified: boolean): PlayStage {
  if (!serverConnected) return 'not_connected';
  return channelVerified ? 'open' : 'awaiting_validation';
}
export const PLAY_STAGE_LABELS: Record<PlayStage, { state: string; detail: string }> = {
  not_connected: { state: 'Pas encore ouvert', detail: 'PANU n’est pas encore relié à Google Play pour vérifier les paiements. Aucun achat n’est proposé.' },
  awaiting_validation: { state: 'En validation', detail: 'PANU est relié à Google Play. Les achats s’ouvriront après la validation d’un premier achat réel.' },
  open: { state: 'Ouvert', detail: 'Achat des packs dans l’application Android installée depuis Google Play. Les Coins sont crédités après vérification du paiement auprès de Google.' },
};

/** Server secret holding the full JSON key file of the Google service account; the second name is accepted as a fallback. */
export const PLAY_KEY_ENV = ['GOOGLE_PLAY_SERVICE_ACCOUNT_JSON', 'panu_play_billing'] as const;
const playAccountSchema = z.object({ client_email: z.string().email().endsWith('.gserviceaccount.com'), private_key: z.string().includes('PRIVATE KEY') });
export type PlayServiceAccount = z.infer<typeof playAccountSchema>;
export type PlayKeyState = 'missing' | 'invalid' | 'ok';
/** Reads the key file content (JSON, or the same JSON in base64). Never returns or logs the raw value on failure. */
export function parsePlayServiceAccount(raw: string | null | undefined): { state: 'missing' | 'invalid' } | { state: 'ok'; account: PlayServiceAccount } {
  const value = raw?.trim();
  if (!value) return { state: 'missing' };
  for (const decode of [(v: string) => v, (v: string) => atob(v)]) {
    try {
      const parsed = playAccountSchema.safeParse(JSON.parse(decode(value)));
      if (parsed.success) return { state: 'ok', account: parsed.data };
    } catch { /* not this encoding */ }
  }
  return { state: 'invalid' };
}
/** Result of the founder's live check of the server's Google Play access. */
export type PlayAccessState = PlayKeyState | 'key_rejected' | 'api_disabled' | 'no_play_permission' | 'app_not_found' | 'unreachable';
/** Google answers 403 both when the Play Developer API is switched off in the Cloud project and when Play Console grants no access; only the body tells them apart. */
export function playAccessFromStatus(status: number, body = ''): PlayAccessState {
  if (status >= 200 && status < 300) return 'ok';
  if (status === 403 && /SERVICE_DISABLED|accessNotConfigured|has not been used in project|it is disabled/i.test(body)) return 'api_disabled';
  if (status === 401 || status === 403) return 'no_play_permission';
  if (status === 404) return 'app_not_found';
  return 'unreachable';
}
export const PLAY_ACCESS_LABELS: Record<PlayAccessState, string> = {
  missing: 'Clé du compte de service absente : enregistrez le fichier JSON complet dans le secret GOOGLE_PLAY_SERVICE_ACCOUNT_JSON.',
  invalid: 'Le secret enregistré n’est pas le fichier JSON de clé du compte de service (adresse du compte et clé privée introuvables).',
  key_rejected: 'Google a refusé cette clé : elle est révoquée, incomplète ou ne correspond plus au compte de service.',
  api_disabled: 'Clé valide, mais l’API « Google Play Android Developer API » n’est pas activée dans le projet Google Cloud du compte de service. Activez-la dans Google Cloud (API et services → Bibliothèque), puis relancez ce contrôle.',
  no_play_permission: 'Clé valide, mais le compte de service n’a pas encore accès à PANU dans Play Console (Utilisateurs et autorisations).',
  app_not_found: 'Clé valide, mais Google Play ne connaît pas encore l’application site.panu.app.',
  unreachable: 'Google Play n’a pas répondu. Réessayez dans quelques minutes.',
  ok: 'Le serveur PANU lit bien les commandes Google Play de site.panu.app.',
};
