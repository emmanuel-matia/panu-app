import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { signStoragePaths } from './supabase-public.server';
import { liveDb, ownStream } from './live.server';

const invitationInput = z.object({ streamId: z.string().uuid(), targetIds: z.array(z.string().uuid()).min(1).max(10) });

export const liveInviteCandidates = createServerFn({ method: 'GET' })
 .middleware([requireSupabaseAuth])
 .inputValidator((input: unknown) => z.object({ streamId: z.string().uuid(), query: z.string().trim().max(64).default('') }).parse(input))
 .handler(async ({ data, context }) => {
  await ownStream(data.streamId, context.userId);
  const result = data.query.length >= 2
   ? await context.supabase.rpc('search_profiles', { _q: data.query })
   : await context.supabase.rpc('list_follow_users', { _kind: 'following' });
  if (result.error) throw new Error('Membres PANU indisponibles.');
  const rows = (result.data ?? []).filter((row) => row.id !== context.userId).slice(0, 30);
  const db = await liveDb();
  const ids = rows.map((r) => r.id);
  const [watch, seats] = ids.length ? await Promise.all([
   db.from('live_watch_sessions').select('user_id').eq('stream_id', data.streamId).in('user_id', ids).is('left_at', null).gt('last_seen_at', new Date(Date.now() - 15000).toISOString()),
   db.from('live_panel_members').select('user_id,status').eq('stream_id', data.streamId).in('user_id', ids),
  ]) : [{ data: [] }, { data: [] }];
  const watching = new Set((watch.data ?? []).map((w) => w.user_id));
  const seat = new Map((seats.data ?? []).map((s) => [s.user_id, s.status]));
  const avatars = await signStoragePaths('avatars', rows.map((row) => ({ path: row.avatar_url, ownerId: row.id })), 120, 256);
  return rows.map((row) => ({ id: row.id, username: row.username, displayName: row.display_name, avatarUrl: avatars.get(row.avatar_url ?? '') ?? null, watching: watching.has(row.id), seat: seat.get(row.id) ?? null }))
   .sort((a, b) => Number(b.watching) - Number(a.watching));
 });

/** One PANU notification + one real panel seat (status invited) per member; the realtime panel doorbell reaches them on any page. */
export const sendLiveInvitation = createServerFn({ method: 'POST' })
 .middleware([requireSupabaseAuth])
 .inputValidator((input: unknown) => invitationInput.parse(input))
 .handler(async ({ data, context }) => {
  const { panelCommandFor } = await import('./live-panel.server');
  const sent: string[] = [], failed: { id: string; reason: string }[] = [];
  for (const targetId of data.targetIds) {
   try {
    const { error } = await context.supabase.rpc('live_invite_member', { _stream: data.streamId, _target: targetId });
    if (error) throw new Error(error.message);
    await panelCommandFor(data.streamId, context.userId, 'invite', targetId, true, 'grid');
    sent.push(targetId);
   } catch (e) { failed.push({ id: targetId, reason: e instanceof Error ? e.message : 'Invitation impossible.' }); }
  }
  return { sent, failed };
 });

/** Pending panel invitations of the signed-in member, for the global Accept / Refuse prompt. */
export const myLiveInvites = createServerFn({ method: 'GET' })
 .middleware([requireSupabaseAuth])
 .handler(async ({ context }) => {
  const db = await liveDb();
  const { data: rows, error } = await db.from('live_panel_members').select('stream_id,invite_expires_at').eq('user_id', context.userId).eq('status', 'invited').gt('invite_expires_at', new Date().toISOString());
  if (error) throw new Error('Invitations indisponibles.');
  if (!rows?.length) return [];
  const { data: streams } = await db.from('live_streams').select('id,title,host_id,status').in('id', rows.map((r) => r.stream_id)).in('status', ['live', 'paused']);
  const hosts = (streams ?? []).map((s) => s.host_id);
  const { data: profiles } = hosts.length ? await db.from('profiles').select('id,display_name,username').in('id', hosts) : { data: [] };
  return (streams ?? []).map((s) => { const p = profiles?.find((x) => x.id === s.host_id); return { streamId: s.id, title: s.title ?? '', hostName: p?.display_name || p?.username || 'Un membre PANU' }; });
 });
