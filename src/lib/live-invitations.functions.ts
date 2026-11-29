import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { signStoragePaths } from './supabase-public.server';
import { ownStream } from './live.server';

const invitationInput = z.object({ streamId: z.string().uuid(), targetId: z.string().uuid() });

export const liveInviteCandidates = createServerFn({ method: 'GET' })
 .middleware([requireSupabaseAuth])
 .inputValidator((input: unknown) => z.object({ streamId: z.string().uuid(), query: z.string().trim().max(64).default('') }).parse(input))
 .handler(async ({ data, context }) => {
  await ownStream(data.streamId, context.userId);
  const result = data.query.length >= 2
   ? await context.supabase.rpc('search_profiles', { _q: data.query })
   : await context.supabase.rpc('list_follow_users', { _kind: 'following' });
  if (result.error) throw new Error('Membres PANU indisponibles.');
  const rows = (result.data ?? []).slice(0, 20);
  const avatars = await signStoragePaths('avatars', rows.map((row) => ({ path: row.avatar_url, ownerId: row.id })), 120, 256);
  return rows.map((row) => ({ id: row.id, username: row.username, displayName: row.display_name, avatarUrl: avatars.get(row.avatar_url ?? '') ?? null }));
 });

export const sendLiveInvitation = createServerFn({ method: 'POST' })
 .middleware([requireSupabaseAuth])
 .inputValidator((input: unknown) => invitationInput.parse(input))
 .handler(async ({ data, context }) => {
  const { error } = await context.supabase.rpc('live_invite_member', { _stream: data.streamId, _target: data.targetId });
  if (error) throw new Error(error.message);
  return { ok: true };
 });
