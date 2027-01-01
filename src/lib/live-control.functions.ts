import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { liveDetailsSchema, assertFutureLive } from './live-control-rules';

const streamInput = z.object({ streamId: z.string().uuid() });
export const readLiveControl = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => streamInput.parse(i)).handler(async ({ data, context }) => {
  const { liveModerationAccess } = await import('./live-control.server');
  const { db, stream } = await liveModerationAccess(data.streamId, context.userId);
  const { data: details, error } = await db.from('live_streams').select('title,description,category,started_at,peak_viewers,hearts_total').eq('id', data.streamId).single();
  if (error || !details) throw new Error('Réglages indisponibles.');
  const [{ data: moderators }, { data: exclusions }, legacy, comments] = await Promise.all([
    db.from('live_moderators').select('user_id').eq('stream_id', data.streamId).order('created_at').limit(100),
    db.from('live_exclusions').select('subject_key,user_id,session_id').eq('stream_id', data.streamId).order('created_at', { ascending: false }).limit(100),
    db.from('live_comments').select('id', { count: 'exact', head: true }).eq('stream_id', data.streamId),
    db.from('public_engagement').select('id', { count: 'exact', head: true }).eq('target_kind', 'live').eq('target_id', data.streamId).eq('action', 'comment').is('hidden_at', null),
  ]);
  if (legacy.error || comments.error) throw new Error('Statistiques indisponibles.');
  const { newFollowersSince } = await import('./live.server'); const newFollowers = await newFollowersSince(db, stream.host_id, details.started_at);
  const ids = [...new Set([...(moderators ?? []).map(m => m.user_id), ...(exclusions ?? []).flatMap(m => m.user_id ? [m.user_id] : [])])];
  const { data: profiles } = ids.length ? await db.from('profiles').select('id,username,display_name').in('id', ids) : { data: [] };
  return { ...details, newFollowers, host: stream.host_id === context.userId, comments: (legacy.count ?? 0) + (comments.count ?? 0), moderators: (moderators ?? []).map(m => ({ id: m.user_id, name: profiles?.find(p => p.id === m.user_id)?.display_name ?? 'Membre PANU' })), exclusions: (exclusions ?? []).map(m => ({ key: m.subject_key, name: profiles?.find(p => p.id === m.user_id)?.display_name ?? 'Visiteur exclu' })) };
});
export const saveLiveDetails = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => liveDetailsSchema.extend({ streamId: z.string().uuid() }).parse(i)).handler(async ({ data, context }) => {
  const { ownStream } = await import('./live.server'); const { db } = await ownStream(data.streamId, context.userId);
  const { error } = await db.from('live_streams').update({ title: data.title, description: data.description, category: data.category }).eq('id', data.streamId).eq('host_id', context.userId);
  if (error) throw new Error('Réglages non enregistrés.');
  const { roomBroadcast, liveRoomName } = await import('./livekit.server'); await roomBroadcast(liveRoomName(data.streamId), { t: 'live-update' });
  return { ok: true };
});
export const scheduleLive = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => liveDetailsSchema.extend({ scheduledAt: z.string().datetime() }).parse(i)).handler(async ({ data, context }) => {
  assertFutureLive(data.scheduledAt, Date.now());
  const { data: profile } = await context.supabase.from('profiles').select('is_locked,deactivated_at').eq('id', context.userId).single();
  if (!profile || profile.is_locked || profile.deactivated_at) throw new Error('Compte actif requis.');
  const { liveDb } = await import('./live.server'); const db = await liveDb();
  const { data: row, error } = await db.from('live_streams').insert({ host_id: context.userId, title: data.title, description: data.description, category: data.category, scheduled_at: data.scheduledAt, status: 'ended', panel_open: false }).select('id').single();
  if (error || !row) throw new Error('Programmation non enregistrée.');
  return { id: row.id };
});
export const myScheduledLives = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.from('live_streams').select('id,title,description,category,scheduled_at').eq('host_id', context.userId).not('scheduled_at', 'is', null).is('ended_at', null).order('scheduled_at').limit(50);
  if (error) throw new Error('Programmations indisponibles.'); return data ?? [];
});
export const cancelScheduledLive = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => streamInput.parse(i)).handler(async ({ data, context }) => {
  const { liveDb } = await import('./live.server'); const db = await liveDb();
  const { data: rows, error } = await db.from('live_streams').update({ scheduled_at: null, ended_at: new Date().toISOString() }).eq('id', data.streamId).eq('host_id', context.userId).eq('status', 'ended').not('scheduled_at', 'is', null).select('id');
  if (error || !rows?.length) throw new Error('Programmation non annulée.'); return { ok: true };
});
export const liveModerationCommand = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => streamInput.extend({ action: z.enum(['appoint', 'revoke', 'exclude', 'restore']), targetId: z.string().uuid().optional(), sessionId: z.string().uuid().optional(), subjectKey: z.string().regex(/^[us]:[0-9a-f-]{36}$/).optional() }).parse(i)).handler(async ({ data, context }) => {
  const { liveModerationAccess } = await import('./live-control.server'); const { db, stream } = await liveModerationAccess(data.streamId, context.userId);
  const host = stream.host_id === context.userId;
  if (data.action === 'appoint' || data.action === 'revoke') {
    if (!host || !data.targetId || data.targetId === stream.host_id) throw new Error('Seul l’hôte nomme les modérateurs.');
    const { data: profile } = await db.from('profiles').select('id,is_locked,deactivated_at').eq('id', data.targetId).single();
    if (!profile || profile.is_locked || profile.deactivated_at) throw new Error('Membre indisponible.');
    const result = data.action === 'appoint' ? await db.from('live_moderators').upsert({ stream_id: data.streamId, user_id: data.targetId, appointed_by: context.userId }) : await db.from('live_moderators').delete().eq('stream_id', data.streamId).eq('user_id', data.targetId);
    if (result.error) throw new Error('Modérateur non modifié.');
  } else if (data.action === 'restore') {
    if (!host || !data.subjectKey) throw new Error('Seul l’hôte rétablit cet accès.');
    const { error } = await db.from('live_exclusions').delete().eq('stream_id', data.streamId).eq('subject_key', data.subjectKey);
    if (error) throw new Error('Accès non rétabli.');
  } else {
    if ((!data.targetId && !data.sessionId) || data.targetId === stream.host_id) throw new Error('Exclusion non autorisée.');
    if (data.targetId) {
      const { data: moderator } = await db.from('live_moderators').select('user_id').eq('stream_id', data.streamId).eq('user_id', data.targetId).maybeSingle();
      if (moderator && !host) throw new Error('Seul l’hôte peut exclure un modérateur.');
    }
    const key = data.targetId ? `u:${data.targetId}` : `s:${data.sessionId}`;
    const { error } = await db.from('live_exclusions').upsert({ stream_id: data.streamId, subject_key: key, user_id: data.targetId ?? null, session_id: data.targetId ? null : data.sessionId ?? null, excluded_by: context.userId });
    if (error) throw new Error('Exclusion non enregistrée.');
    if (data.targetId) {
      await db.from('live_panel_members').update({ status: 'removed', updated_at: new Date().toISOString() }).eq('stream_id', data.streamId).eq('user_id', data.targetId);
      await db.from('live_moderators').delete().eq('stream_id', data.streamId).eq('user_id', data.targetId);
    }
    const { data: sessions } = await db.from('live_watch_sessions').select('token_hash,user_id').eq('stream_id', data.streamId).is('left_at', null).eq(data.targetId ? 'user_id' : 'visitor_session_id', data.targetId ?? data.sessionId ?? '').limit(100);
    const { roomService, liveRoomName } = await import('./livekit.server');
    const room = liveRoomName(data.streamId);
    for (const session of sessions ?? []) {
      // Authenticated identities are stable; anonymous identities use the stored token hash.
      const actualIdentity = session.user_id ?? `v-${session.token_hash.slice(0, 20)}`;
      try { await roomService().updateParticipant(room, actualIdentity, { permission: { canSubscribe: false, canPublish: false, canPublishData: false } }); await roomService().removeParticipant(room, actualIdentity, {revokeTokenTs:BigInt(Math.ceil(Date.now()/1000))}); } catch { /* already disconnected */ }
    }
    await db.from('live_watch_sessions').update({ left_at: new Date().toISOString() }).eq('stream_id', data.streamId).is('left_at', null).eq(data.targetId ? 'user_id' : 'visitor_session_id', data.targetId ?? data.sessionId ?? '');
  }
  const { roomBroadcast, liveRoomName } = await import('./livekit.server'); await roomBroadcast(liveRoomName(data.streamId), { t: 'live-update' });
  return { ok: true };
});

export const liveGiftControl = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => streamInput.extend({ offset: z.number().int().min(0).default(0) }).parse(i)).handler(async ({ data, context }) => {
  const { ownStream } = await import('./live.server'); const { db } = await ownStream(data.streamId, context.userId);
  const [{ data: totals, error }, history] = await Promise.all([
    db.rpc('live_gift_totals', { _stream: data.streamId }),
    db.from('gift_sends').select('id,gift_name,sender_name,sender_username,coins_spent,quantity,created_at').eq('target_kind', 'live').eq('target_id', data.streamId).eq('recipient_id', context.userId).order('created_at', { ascending: false }).range(data.offset, data.offset + 29),
  ]);
  if (error || history.error) throw new Error('Cadeaux indisponibles.');
  const summary = z.object({ count: z.number(), coins: z.string(), revenues: z.array(z.object({ currency: z.string(), exponent: z.number(), creator_minor: z.string() })) }).parse(totals);
  return { ...summary, history: (history.data ?? []).map(r => ({ ...r, coins_spent: String(r.coins_spent) })) };
});