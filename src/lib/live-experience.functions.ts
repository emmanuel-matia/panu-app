import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
const streamInput = z.object({ streamId: z.string().uuid() });
export const liveExperience = createServerFn({ method: 'GET' }).inputValidator((i: unknown) => streamInput.parse(i)).handler(async ({ data }) => {
  const { assertPublicTarget } = await import('./public-interactions.server');
  await assertPublicTarget('live', data.streamId);
  const { liveDb } = await import('./live.server'); const db = await liveDb();
  const { data: stream } = await db.from('live_streams').select('host_id,presentation_mode,focus_user_id,hearts_total,panel_open,title,description,category,started_at').eq('id', data.streamId).single();
  if (!stream) throw new Error('Direct introuvable.');
  const { data: seats } = await db.from('live_panel_members').select('user_id,status').eq('stream_id', data.streamId).in('status', ['accepted', 'connected']).limit(10);
  const ids = [stream.host_id, ...(seats ?? []).map(s => s.user_id)];
  const { data: profiles } = await db.from('profiles').select('id,username,display_name,avatar_url').in('id', ids);
  const { newFollowersSince } = await import('./live.server');
  const [{ data: counts, error }, newFollowers] = await Promise.all([db.rpc('live_social_counts', { _ids: ids }), newFollowersSince(db, stream.host_id, stream.started_at)]);
  if (error) throw new Error('Informations sociales indisponibles.');
  const { signStoragePaths } = await import('./supabase-public.server');
  const avatars = await signStoragePaths('avatars', (profiles ?? []).map(p => ({ path: p.avatar_url, ownerId: p.id })), 600, 256);
  return { title:stream.title,description:stream.description,category:stream.category,startedAt:stream.started_at,layout: stream.presentation_mode as 'auto' | 'grid' | 'focus', focusId: stream.focus_user_id, hearts: Number(stream.hearts_total), newFollowers, open: stream.panel_open, people: (profiles ?? []).map(p => ({ id: p.id, username: p.username, name: p.display_name, avatarUrl: avatars.get(p.avatar_url ?? '') ?? null, followers: Number(counts?.find(c => c.user_id === p.id)?.followers ?? 0), host: p.id === stream.host_id, status: p.id === stream.host_id ? 'connected' : seats?.find(s => s.user_id === p.id)?.status ?? 'accepted' })) };
});
export const setLiveLayout = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => streamInput.extend({ layout: z.enum(['auto', 'grid', 'focus']), focusId: z.string().uuid().nullable().default(null) }).parse(i)).handler(async ({ data, context }) => {
  const { ownStream } = await import('./live.server'); const { db } = await ownStream(data.streamId, context.userId);
  if (data.focusId && data.focusId !== context.userId) { const { data: seat } = await db.from('live_panel_members').select('user_id').eq('stream_id', data.streamId).eq('user_id', data.focusId).eq('status', 'connected').maybeSingle(); if (!seat) throw new Error('Intervenant indisponible.'); }
  const { error } = await db.from('live_streams').update({ presentation_mode: data.layout, focus_user_id: data.focusId }).eq('id', data.streamId);
  if (error) throw new Error('Disposition non enregistrée.');
  const { roomBroadcast, liveRoomName } = await import('./livekit.server'); await roomBroadcast(liveRoomName(data.streamId), { t: 'live-update' });
  return { ok: true };
});
export const sendLiveHearts = createServerFn({ method: 'POST' }).inputValidator((i: unknown) => streamInput.extend({ requestId: z.string().uuid(), quantity: z.number().int().min(1).max(50) }).parse(i)).handler(async ({ data }) => {
  const { visitorSession, verifiedPublicUser, assertPublicTarget } = await import('./public-interactions.server');
  await assertPublicTarget('live', data.streamId); const session = await visitorSession(); const uid = await verifiedPublicUser();
  const { assertLiveNotExcluded } = await import('./live-control.server'); await assertLiveNotExcluded(data.streamId, uid, session.id);
  const { data: stream } = await session.db.from('live_streams').select('host_id').eq('id', data.streamId).single();
  if (uid && stream) { const { data: blocked } = await session.db.rpc('is_blocked_between', { _a: uid, _b: stream.host_id }); if (blocked) throw new Error('Accès refusé.'); }
  const { data: total, error } = await session.db.rpc('record_live_hearts', { _stream: data.streamId, _session: session.id, _request: data.requestId, _quantity: data.quantity });
  if (error) throw new Error('Réactions non enregistrées. Réessayez.');
  const { roomBroadcast, liveRoomName } = await import('./livekit.server'); await roomBroadcast(liveRoomName(data.streamId), { t: 'hearts', total: Number(total), quantity: data.quantity });
  return { total: Number(total) };
});
export const moderateLegacyLiveComment = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => streamInput.extend({ id: z.string().uuid() }).parse(i)).handler(async ({ data, context }) => {
  const { liveDb } = await import('./live.server'); const db = await liveDb();
  const { data: comment } = await db.from('live_comments').select('author_id,stream_id').eq('id', data.id).eq('stream_id', data.streamId).single();
  const { data: stream } = await db.from('live_streams').select('host_id').eq('id', data.streamId).single();
  const { data: staff } = await context.supabase.rpc('my_staff_role');
  if (!comment) throw new Error('Commentaire introuvable.');
  if (comment.author_id !== context.userId && stream?.host_id !== context.userId && !staff) {const {liveModerationAccess}=await import('./live-control.server');await liveModerationAccess(data.streamId,context.userId);}
  const { error } = await db.from('live_comments').delete().eq('id', data.id).eq('stream_id', data.streamId);
  if (error) throw new Error('Suppression impossible.');
  const { roomBroadcast, liveRoomName } = await import('./livekit.server'); await roomBroadcast(liveRoomName(data.streamId), { t: 'live-comment' });
  return { ok: true };
});