import { describe, expect, it } from 'vitest';
import { parsePlayServiceAccount, playAccessFromStatus, assertPlayCharge, assertRealPlayPurchase, canUsePlayChannel, microsToDecimal, PANU_ANDROID_PACKAGE, playAccountBinding, playMoneyToMinor, playPriceMatches, playPurchaseStage, playRefundEntries } from './play-billing-rules';

// Fixtures are local tests only; no API, financial row, or wallet is created.
const expected = { productId: 'panu_coins_70', accountBinding: 'account-binding', orderBinding: 'order-binding' };
const purchase = {
  orderId: 'GPA.unit-test', purchaseStateContext: { purchaseState: 'PURCHASED' },
  obfuscatedExternalAccountId: expected.accountBinding, obfuscatedExternalProfileId: expected.orderBinding,
  productLineItem: [{ productId: expected.productId, productOfferDetails: { quantity: 1, refundableQuantity: 1, consumptionState: 'CONSUMPTION_STATE_YET_TO_BE_CONSUMED' } }],
};
describe('Préparation Google Play — jamais de crédit sans confirmation réelle', () => {
  it('conserve l’identité Android PANU', () => expect(PANU_ANDROID_PACKAGE).toBe('site.panu.app'));
  it('valide seulement les références liées sans inventer un montant', () => expect(assertRealPlayPurchase(purchase, expected)).toEqual({ externalReference: 'GPA.unit-test', productId: 'panu_coins_70' }));
  it.each(['PENDING', 'CANCELLED', 'PURCHASE_STATE_UNSPECIFIED'])('refuse %s', (purchaseState) => expect(() => assertRealPlayPurchase({ ...purchase, purchaseStateContext: { purchaseState } }, expected)).toThrow());
  it('refuse une carte de test même si PURCHASED', () => expect(() => assertRealPlayPurchase({ ...purchase, testPurchaseContext: { fopType: 'TEST' } }, expected)).toThrow());
  it('refuse un autre compte', () => expect(() => assertRealPlayPurchase({ ...purchase, obfuscatedExternalAccountId: 'other' }, expected)).toThrow());
  it('refuse une autre commande', () => expect(() => assertRealPlayPurchase({ ...purchase, obfuscatedExternalProfileId: 'other' }, expected)).toThrow());
  it('refuse une référence manquante', () => expect(() => assertRealPlayPurchase({ ...purchase, orderId: undefined }, expected)).toThrow());
  it('refuse un autre produit', () => expect(() => assertRealPlayPurchase(purchase, { ...expected, productId: 'other' })).toThrow());
  it('refuse plusieurs produits', () => expect(() => assertRealPlayPurchase({ ...purchase, productLineItem: [...purchase.productLineItem, ...purchase.productLineItem] }, expected)).toThrow());
  it.each([
    { quantity: 2, refundableQuantity: 2, consumptionState: 'CONSUMPTION_STATE_YET_TO_BE_CONSUMED' },
    { quantity: 1, refundableQuantity: 0, consumptionState: 'CONSUMPTION_STATE_YET_TO_BE_CONSUMED' },
    { quantity: 1, refundableQuantity: 1, consumptionState: 'CONSUMPTION_STATE_CONSUMED' },
  ])('refuse quantité, remboursement ou consommation incompatibles', (productOfferDetails) => expect(() => assertRealPlayPurchase({ ...purchase, productLineItem: [{ productId: expected.productId, productOfferDetails }] }, expected)).toThrow());
});
describe('Disponibilité réelle Android', () => {
  const channel = { enabled: true, verified: true, provider: 'google_play' };
  it('bloque un navigateur sans Billing', () => expect(canUsePlayChannel(channel, ['google_play'], false, 'panu_coins_70')).toBe(false));
  it('bloque un produit absent', () => expect(canUsePlayChannel(channel, ['google_play'], true, null)).toBe(false));
  it('bloque sans prestataire vérifié', () => expect(canUsePlayChannel({ ...channel, verified: false }, ['google_play'], true, 'panu_coins_70')).toBe(false));
  it('bloque sans intégration serveur même sur Android', () => expect(canUsePlayChannel(channel, [], true, 'panu_coins_70')).toBe(false));
});
describe('Preuve du montant facturé par Google', () => {
  const exp = { googleOrderId: 'GPA.unit-test', purchaseToken: 'token-unit-test', productId: 'panu_coins_70', amountMinor: '99', currency: 'USD', exponent: 2 };
  const order = { orderId: 'GPA.unit-test', purchaseToken: 'token-unit-test', state: 'PROCESSED', developerRevenueInBuyerCurrency: { currencyCode: 'USD', units: '0', nanos: 840_000_000 }, lineItems: [{ productId: 'panu_coins_70', listingPrice: { currencyCode: 'USD', nanos: 990_000_000 }, oneTimePurchaseDetails: { quantity: 1 } }] };
  it('accepte le prix exact et lit le net après frais', () => expect(assertPlayCharge(order, exp)).toEqual({ amountMinor: '99', currency: 'USD', netMinor: '84' }));
  it('crédite sans net quand Google ne le publie pas encore', () => expect(assertPlayCharge({ ...order, developerRevenueInBuyerCurrency: undefined }, exp).netMinor).toBeNull());
  it('refuse un autre prix', () => expect(() => assertPlayCharge({ ...order, lineItems: [{ ...order.lineItems[0], listingPrice: { currencyCode: 'USD', units: '1', nanos: 0 } }] }, exp)).toThrow());
  it('refuse une autre devise', () => expect(() => assertPlayCharge({ ...order, lineItems: [{ ...order.lineItems[0], listingPrice: { currencyCode: 'CDF', nanos: 990_000_000 } }] }, exp)).toThrow());
  it.each(['PENDING', 'CANCELED', 'REFUNDED', 'PENDING_REFUND', 'STATE_UNSPECIFIED'])('refuse une commande %s', (state) => expect(() => assertPlayCharge({ ...order, state }, exp)).toThrow());
  it('refuse un autre jeton d’achat', () => expect(() => assertPlayCharge({ ...order, purchaseToken: 'other' }, exp)).toThrow());
  it('refuse une autre commande Google', () => expect(() => assertPlayCharge({ ...order, orderId: 'GPA.other' }, exp)).toThrow());
  it('refuse un autre produit ou une quantité multiple', () => { expect(() => assertPlayCharge({ ...order, lineItems: [{ ...order.lineItems[0], productId: 'other' }] }, exp)).toThrow(); expect(() => assertPlayCharge({ ...order, lineItems: [{ ...order.lineItems[0], oneTimePurchaseDetails: { quantity: 2 } }] }, exp)).toThrow(); });
  it('ignore un net supérieur au prix', () => expect(assertPlayCharge({ ...order, developerRevenueInBuyerCurrency: { currencyCode: 'USD', units: '5' } }, exp).netMinor).toBeNull());
  it('convertit sans arrondi', () => { expect(playMoneyToMinor({ currencyCode: 'USD', units: '109', nanos: 990_000_000 }, 2)).toBe(10999n); expect(() => playMoneyToMinor({ currencyCode: 'USD', nanos: 995_000_000 }, 2)).toThrow(); });
});
describe('Prix affiché sur le téléphone', () => {
  const pack = { amount_minor: '99', exponent: 2, currency: 'USD' };
  const product = (value: string, currency = 'USD') => ({ itemId: 'panu_coins_70', title: '70 Coins', price: { currency, value } });
  it('lit les micros de Google', () => { expect(microsToDecimal('990000')).toBe('0.99'); expect(microsToDecimal('109990000')).toBe('109.99'); expect(microsToDecimal('1000000')).toBe('1'); });
  it('propose l’achat seulement au prix PANU exact', () => { expect(playPriceMatches(product('0.99'), pack)).toBe(true); expect(playPriceMatches(product('1.09'), pack)).toBe(false); expect(playPriceMatches(product('0.99', 'CDF'), pack)).toBe(false); expect(playPriceMatches(product('0.995'), pack)).toBe(false); expect(playPriceMatches(undefined, pack)).toBe(false); });
  it('lie l’achat au compte par une empreinte de 64 caractères', async () => { const a = await playAccountBinding('user-1'); expect(a).toMatch(/^[0-9a-f]{64}$/); expect(await playAccountBinding('user-2')).not.toBe(a); });
});

describe('Remboursements Google Play', () => {
  const voided = { orderId: 'GPA.unit-test', purchaseToken: 'token-unit-test', voidedTimeMillis: '1796947200000', voidedSource: 2, voidedReason: 7 };
  it('lit un remboursement avec sa référence, son origine et son motif', () => expect(playRefundEntries({ voidedPurchases: [voided] })).toEqual({ next: null, refunds: [{ googleOrderId: 'GPA.unit-test', purchaseToken: 'token-unit-test', voidedAt: new Date(1796947200000).toISOString(), source: 'Google', reason: 'Contestation bancaire' }] }));
  it('ignore un remboursement sans référence de commande Google', () => expect(playRefundEntries({ voidedPurchases: [{ ...voided, orderId: undefined }] }).refunds).toEqual([]));
  it('accepte une liste vide et suit la page suivante', () => { expect(playRefundEntries({}).refunds).toEqual([]); expect(playRefundEntries({ tokenPagination: { nextPageToken: 'p2' } }).next).toBe('p2'); });
  it('refuse une réponse sans jeton d’achat', () => expect(() => playRefundEntries({ voidedPurchases: [{ orderId: 'GPA.x', voidedTimeMillis: '1' }] })).toThrow());
});
describe('État des achats Google Play annoncé aux membres', () => {
  it('n’annonce jamais des achats ouverts sans accès serveur', () => { expect(playPurchaseStage(false, false)).toBe('not_connected'); expect(playPurchaseStage(false, true)).toBe('not_connected'); });
  it('reste en validation tant qu’aucun achat réel n’a validé le moyen', () => expect(playPurchaseStage(true, false)).toBe('awaiting_validation'));
  it('ouvre seulement avec accès serveur et moyen validé', () => expect(playPurchaseStage(true, true)).toBe('open'));
});

describe('Clé du compte de service Google Play', () => {
  const file = JSON.stringify({ type: 'service_account', client_email: 'unit-test@example-project.iam.gserviceaccount.com', private_key: '-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----\n' });
  it('signale une clé absente', () => { expect(parsePlayServiceAccount(undefined).state).toBe('missing'); expect(parsePlayServiceAccount('   ').state).toBe('missing'); });
  it('refuse ce qui n’est pas le fichier JSON de clé', () => {
    for (const bad of ['panu-play-billing', 'unit-test@example-project.iam.gserviceaccount.com', '{"client_email":"a@b.iam.gserviceaccount.com"}', '{"client_email":"someone@gmail.com","private_key":"-----BEGIN PRIVATE KEY-----"}', '{']) expect(parsePlayServiceAccount(bad).state).toBe('invalid');
  });
  it('accepte le fichier JSON, tel quel ou en base64', () => { expect(parsePlayServiceAccount(file).state).toBe('ok'); expect(parsePlayServiceAccount(btoa(file)).state).toBe('ok'); });
  it('distingue autorisation manquante, application inconnue et panne', () => {
    expect(playAccessFromStatus(200)).toBe('ok'); expect(playAccessFromStatus(403)).toBe('no_play_permission'); expect(playAccessFromStatus(401)).toBe('no_play_permission');
    expect(playAccessFromStatus(403, 'Google Play Android Developer API has not been used in project 1 before or it is disabled.')).toBe('api_disabled'); expect(playAccessFromStatus(403, 'The current user has insufficient permissions')).toBe('no_play_permission');
    expect(playAccessFromStatus(404)).toBe('app_not_found'); expect(playAccessFromStatus(503)).toBe('unreachable');
  });
});

describe('ouverture des achats Google Play', () => {
  const base = { inApp: true, serverConnected: true, channel: { enabled: true, verified: true }, billingAvailable: true, packSelected: true, productMatches: true };
  it('donne la première cause qui ferme les achats', async () => {
    const { playClosedReason } = await import('./play-billing-rules');
    expect(playClosedReason(base)).toBeNull();
    expect(playClosedReason({ ...base, inApp: false, serverConnected: false })).toBe('no_app');
    expect(playClosedReason({ ...base, serverConnected: false })).toBe('server');
    expect(playClosedReason({ ...base, channel: undefined })).toBe('no_channel');
    expect(playClosedReason({ ...base, channel: { enabled: true, verified: false } })).toBe('validation');
    expect(playClosedReason({ ...base, billingAvailable: false })).toBe('billing');
    expect(playClosedReason({ ...base, productMatches: false })).toBe('product');
  });
  it('réserve l’achat de validation au compte que la base désigne', async () => {
    const { canUsePlayChannel, playClosedReason } = await import('./play-billing-rules');
    const unverified = { enabled: true, verified: false, provider: 'google_play' };
    expect(canUsePlayChannel(unverified, ['google_play'], true, 'panu_coins_70')).toBe(false);
    expect(canUsePlayChannel({ ...unverified, validation: true }, ['google_play'], true, 'panu_coins_70')).toBe(true);
    expect(canUsePlayChannel({ ...unverified, validation: true }, [], true, 'panu_coins_70')).toBe(false);
    expect(playClosedReason({ ...base, channel: { enabled: true, verified: false, validation: true } })).toBeNull();
  });
});
