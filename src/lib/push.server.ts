import { callPushData, stalePushToken } from './push-rules';

export async function sendIncomingCallPush(callId: string, callerId: string) {
  const apiKey = process.env['LOVABLE_API_KEY'];
  const connectionKey = process.env['FIREBASE_MESSAGING_API_KEY'];
  if (!apiKey || !connectionKey) throw new Error('Firebase non configuré');
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  // Invoked only after start_private_call has authorized and created the call.
  const { data: call, error } = await supabaseAdmin.from('private_calls').select('id,caller_id,callee_id,kind,status,created_at').eq('id', callId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!call || call.caller_id !== callerId || call.status !== 'ringing' || Date.parse(call.created_at) + 45_000 <= Date.now()) return;
  const blocked = await supabaseAdmin.rpc('is_blocked_between', { _a: callerId, _b: call.callee_id });
  if (blocked.error) throw new Error(blocked.error.message);
  if (blocked.data) return;
  const devices = await supabaseAdmin.from('communication_push_devices').select('token').eq('user_id', call.callee_id).gte('updated_at', new Date(Date.now() - 30 * 86400_000).toISOString()).order('updated_at', { ascending: false }).limit(20);
  if (devices.error) throw new Error(devices.error.message);
  const kind = call.kind === 'video' ? 'video' : 'audio';
  await Promise.all((devices.data ?? []).map(async ({ token }) => {
    const response = await fetch('https://connector-gateway.lovable.dev/firebase_messaging/v1/projects/_/messages:send', {
      method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'X-Connection-Api-Key': connectionKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: { token, data: callPushData(call.id, kind, call.created_at), webpush: { headers: { TTL: '45', Urgency: 'high' } } } }),
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) {
      const body = await response.text();
      // Do not log the registration token or other notification credentials.
      console.error(`FCM send failed [${response.status}]: ${body.replaceAll(token, '[device]')}`);
      if (stalePushToken(response.status, body)) await supabaseAdmin.from('communication_push_devices').delete().eq('token', token);
      throw new Error(`FCM [${response.status}]: ${body.replaceAll(token, '[device]')}`);
    }
  }));
}