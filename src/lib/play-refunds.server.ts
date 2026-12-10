import { playTokenFingerprint } from './play-billing-rules';

/**
 * Reads Google's refunds and chargebacks and takes back the Coins of each matching confirmed PANU purchase, once.
 * Nothing from a browser enters here: the list comes from Google, the match is the Google order reference of the receipt.
 */
export async function syncPlayRefunds(): Promise<{ configured: boolean; seen: number; refunded: number; errors: number }> {
  const { playServerConfigured, playAccessToken, listGooglePlayRefunds } = await import('./play-billing.server');
  if (!playServerConfigured()) return { configured: false, seen: 0, refunded: 0, errors: 0 };
  const refunds = await listGooglePlayRefunds(await playAccessToken());
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  let refunded = 0, errors = 0;
  for (const refund of refunds) {
    const { data: order, error } = await supabaseAdmin.from('coin_orders').select('id,status').eq('provider', 'google_play').eq('external_reference', refund.googleOrderId).maybeSingle();
    if (error) { errors += 1; continue; }
    if (!order || order.status !== 'succeeded') continue;
    const { data: done, error: refundError } = await supabaseAdmin.rpc('coin_refund_verified', { _order: order.id, _provider: 'google_play', _reference: refund.googleOrderId, _event: `void:${await playTokenFingerprint(refund.purchaseToken)}`.slice(0, 160), _source: refund.source, _reason: refund.reason, _voided_at: refund.voidedAt });
    if (refundError) { errors += 1; console.error(`Remboursement Google Play non enregistré: ${refundError.message}`); } else if (done) refunded += 1;
  }
  return { configured: true, seen: refunds.length, refunded, errors };
}
