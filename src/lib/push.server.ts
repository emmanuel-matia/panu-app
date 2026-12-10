import { createHmac, timingSafeEqual } from 'node:crypto';
import { callReach, type CallReach, callPushAllowed, messagePreview, pushBody, pushTitle, safePushPath, stalePushToken, PUSH_DEVICE_MAX_AGE_MS } from './push-rules';

export function verifyPushWebhook(value: string | null, secret: string): boolean {
  if (!value) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(value);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function receiptProof(id: string, secret: string) {
  return createHmac('sha256', secret).update(`push-receipt:${id}`).digest('hex');
}

export function validReceiptProof(id: string, proof: string, secret: string) {
  const expected = Buffer.from(receiptProof(id, secret));
  const actual = Buffer.from(proof);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function dispatchPushEvent(eventId: string) {
  const apiKey = process.env['LOVABLE_API_KEY'];
  const connectionKey = process.env['FIREBASE_MESSAGING_API_KEY'];
  const secret = process.env['PANU_PUSH_WEBHOOK_SECRET'];
  if (!apiKey || !connectionKey || !secret) throw new Error('Firebase non configuré');
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const claimed = await db.rpc('claim_push_event', { _id: eventId });
  if (claimed.error) throw new Error(claimed.error.message);
  const event = claimed.data?.[0];
  if (!event) return;
  const finish = async (status: string) => { const r = await db.from('push_events').update({ status, processed_at: new Date().toISOString() }).eq('id', event.id); if (r.error) throw new Error(r.error.message); };
  try {
    if (event.actor_id) {
      const blocked = await db.rpc('is_blocked_between', { _a: event.user_id, _b: event.actor_id });
      if (blocked.error) throw new Error(blocked.error.message);
      if (blocked.data) { await finish('skipped'); return; }
    }
    let kind = '';
    let name = '', avatar = '', preview: string | null = null, conversationId = '';
    if (event.type === 'incoming-call' || event.type === 'missed-call' || event.type === 'call-ended') {
      const call = await db.from('private_calls').select('status,kind,callee_id').eq('id', event.source_id).maybeSingle();
      if (call.error) throw new Error(call.error.message);
      if (!call.data || call.data.callee_id !== event.user_id || !callPushAllowed(event.type, call.data.status)) { await finish('skipped'); return; }
      kind = call.data.kind;
    }
    if (event.type === 'live_invite' || event.type === 'live_started') {
      const id = event.path.split('/')[2];
      const live = id ? await db.from('live_streams').select('status,last_heartbeat_at').eq('id', id).maybeSingle() : null;
      if (!live?.data || !['live','paused'].includes(live.data.status) || Date.parse(live.data.last_heartbeat_at) < Date.now() - 60_000) { await finish('skipped'); return; }
    }
    if (event.type === 'message') {
      const [message, settings] = await Promise.all([
        db.from('direct_messages').select('body,voice_path,post_id,conversation_id').eq('id', event.source_id).maybeSingle(),
        db.from('user_settings').select('prefs').eq('user_id', event.user_id).maybeSingle(),
      ]);
      if (message.error) throw new Error(message.error.message);
      if (!message.data) { await finish('skipped'); return; }
      const prefs = settings.data?.prefs;
      const allowed = !(prefs && typeof prefs === 'object' && !Array.isArray(prefs) && prefs['message_preview'] === false);
      preview = messagePreview(message.data, allowed);
      conversationId = message.data.conversation_id;
    }
    if (event.actor_id && ['incoming-call', 'missed-call', 'message'].includes(event.type)) {
      const actor = await db.from('profiles').select('display_name,username,avatar_url').eq('id', event.actor_id).maybeSingle();
      if (actor.data) {
        name = (actor.data.display_name?.trim() || actor.data.username || '').slice(0, 80);
        if (actor.data.avatar_url) {
          const { signStoragePaths } = await import('./supabase-public.server');
          const urls = await signStoragePaths('avatars', [{ path: actor.data.avatar_url, ownerId: event.actor_id }], 3600, 256).catch(() => new Map<string, string>());
          avatar = urls.get(actor.data.avatar_url) ?? '';
        }
      }
    }
    const ttl = String(Math.max(1, Math.min(86400, Math.floor((Date.parse(event.expires_at) - Date.now()) / 1000))));
    const devices = await db.from('communication_push_devices').select('id,token').eq('user_id', event.user_id).eq('enabled', true).gte('updated_at', new Date(Date.now() - PUSH_DEVICE_MAX_AGE_MS).toISOString()).order('updated_at', { ascending: false }).limit(100);
    if (devices.error) throw new Error(devices.error.message);
    const results = await Promise.all((devices.data ?? []).map(async device => {
      const insert = await db.from('push_deliveries').insert({ event_id: event.id, device_id: device.id, user_id: event.user_id }).select('id').single();
      if (insert.error || !insert.data) throw new Error(insert.error?.message ?? 'Journal indisponible');
      const deliveryId = insert.data.id;
      try {
        const response = await fetch('https://connector-gateway.lovable.dev/firebase_messaging/v1/projects/_/messages:send', {
          method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'X-Connection-Api-Key': connectionKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: { token: device.token, data: {
            type: event.type, kind, callId: event.source_id, path: safePushPath(event.path), title: name || pushTitle(event.type),
            body: pushBody(event.type, kind, preview), name, avatar, conversationId,
            expiresAt: String(Date.parse(event.expires_at)), deliveryId, receiptProof: receiptProof(deliveryId, secret),
          }, android: { priority: 'HIGH', ttl: `${ttl}s` }, webpush: { headers: { TTL: ttl, Urgency: 'high' } } } }),
          signal: AbortSignal.timeout(6000),
        });
        if (!response.ok) {
          const body = await response.text();
          console.error(`FCM send failed [${response.status}]: ${body.replaceAll(device.token, '[device]')}`);
          const stale = stalePushToken(response.status, body);
          // Inscription expirée : la ligne est retirée pour que l'appareil se réinscrive seul ; `enabled=false` reste réservé au refus de l'utilisateur.
          if (stale) await db.from('communication_push_devices').delete().eq('id', device.id);
          await db.from('push_deliveries').update({ status: 'failed', provider_status: response.status, error_code: stale ? 'UNREGISTERED' : `FCM_HTTP_${response.status}` }).eq('id', deliveryId);
          return false;
        }
        const recorded = await db.from('push_deliveries').update({ status: 'accepted', provider_status: response.status, accepted_at: new Date().toISOString() }).eq('id', deliveryId);
        if (recorded.error) throw new Error(recorded.error.message);
        return true;
      } catch (error) {
        await db.from('push_deliveries').update({ status: 'failed', error_code: 'NETWORK_OR_LOG_FAILURE' }).eq('id', deliveryId);
        console.error('FCM delivery failed', error instanceof Error ? error.name : 'Error');
        return false;
      }
    }));
    await finish(results.length === 0 ? 'no_devices' : results.every(Boolean) ? 'sent' : 'partial_failure');
  } catch (error) {
    await finish('failed');
    throw error;
  }
}

/** Refus d'un appel depuis la notification : la preuve liée à la livraison désigne le seul destinataire autorisé. */
export async function declineCallFromPush(deliveryId: string): Promise<boolean> {
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const delivery = await db.from('push_deliveries').select('user_id,event_id').eq('id', deliveryId).maybeSingle();
  if (delivery.error || !delivery.data) return false;
  const event = await db.from('push_events').select('type,source_id,user_id').eq('id', delivery.data.event_id).maybeSingle();
  if (event.error || !event.data || event.data.type !== 'incoming-call' || event.data.user_id !== delivery.data.user_id) return false;
  const updated = await db.from('private_calls').update({ status: 'declined', ended_at: new Date().toISOString() })
    .eq('id', event.data.source_id).eq('callee_id', delivery.data.user_id).eq('status', 'ringing').select('id');
  if (updated.error) throw new Error(updated.error.message);
  return (updated.data?.length ?? 0) > 0;
}


/** État de l'alerte d'un appel sortant, réservé à l'appelant tant que l'appel sonne. */
export async function callReachFor(callId: string, userId: string): Promise<CallReach | null> {
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const call = await db.from('private_calls').select('caller_id,callee_id,status').eq('id', callId).maybeSingle();
  if (call.error || !call.data || call.data.caller_id !== userId || call.data.status !== 'ringing') return null;
  const since = new Date(Date.now() - PUSH_DEVICE_MAX_AGE_MS).toISOString();
  const [devices, events] = await Promise.all([
    db.from('communication_push_devices').select('id', { count: 'exact', head: true }).eq('user_id', call.data.callee_id).eq('enabled', true).gte('updated_at', since),
    db.from('push_events').select('id').eq('type', 'incoming-call').eq('source_id', callId).eq('user_id', call.data.callee_id),
  ]);
  if (devices.error || events.error) return null;
  const ids = (events.data ?? []).map(e => e.id);
  let accepted = 0, received = 0;
  if (ids.length) {
    const rows = await db.from('push_deliveries').select('status,received_at').in('event_id', ids);
    if (rows.error) return null;
    accepted = (rows.data ?? []).filter(r => r.status === 'accepted').length;
    received = (rows.data ?? []).filter(r => r.received_at).length;
  }
  return callReach(devices.count ?? 0, accepted, received);
}
