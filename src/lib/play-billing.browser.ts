import { microsToDecimal, playProductSchema, type PlayProduct } from './play-billing-rules';

/** Bridge to the Android app's Google Play Billing screen (PanuBillingPlugin). Absent in a browser: no purchase is offered. */
export type PlayPurchase = { state: 'purchased' | 'pending' | 'cancelled' | 'unknown'; token?: string; productId?: string; accountId?: string; orderId?: string };
type NativeBilling = {
  products(options: { ids: string[] }): Promise<{ available: boolean; products: { id: string; title: string; price: string; currency: string; amountMicros: string }[] }>;
  purchase(options: { productId: string; accountId: string; orderId: string }): Promise<PlayPurchase>;
  pending(): Promise<{ available: boolean; purchases: PlayPurchase[] }>;
};

/** Load after hydration only. Being inside the Android app is not proof that Billing works. */
export function getPlayBillingService(): NativeBilling | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: Record<string, unknown> } }).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  const plugin = cap.Plugins?.['PanuBilling'];
  return plugin ? (plugin as NativeBilling) : null;
}

/** Products really published in Play, with the price Google will charge on this phone. */
export async function getPlayProducts(service: NativeBilling, ids: string[]): Promise<{ available: boolean; products: PlayProduct[] }> {
  const requested = [...new Set(ids.filter(Boolean))];
  if (!requested.length) return { available: true, products: [] };
  const raw = await service.products({ ids: requested });
  return { available: raw.available, products: raw.products.flatMap((item) => {
    try {
      const parsed = playProductSchema.safeParse({ itemId: item.id, title: item.title || item.id, price: { currency: item.currency, value: microsToDecimal(item.amountMicros) } });
      return parsed.success && requested.includes(parsed.data.itemId) ? [parsed.data] : [];
    } catch { return []; }
  }) };
}
