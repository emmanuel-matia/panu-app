import { liveDb } from './live.server';
import { assertLiveModerator } from './live-control-rules';

export async function liveModerationAccess(streamId: string, userId: string) {
  const db = await liveDb();
  const { data: stream, error } = await db.from('live_streams').select('host_id,status').eq('id', streamId).single();
  if (error || !stream) throw new Error('Direct introuvable.');
  const { data: moderator } = await db.from('live_moderators').select('user_id').eq('stream_id', streamId).eq('user_id', userId).maybeSingle();
  assertLiveModerator(userId, stream.host_id, Boolean(moderator));
  return { db, stream };
}

export async function assertLiveNotExcluded(streamId: string, userId: string | null, sessionId?: string) {
  const keys = [...(userId ? [`u:${userId}`] : []), ...(sessionId ? [`s:${sessionId}`] : [])];
  if (!keys.length) return;
  const db = await liveDb();
  const { data, error } = await db.from('live_exclusions').select('subject_key').eq('stream_id', streamId).in('subject_key', keys).limit(1);
  if (error) throw new Error('Accès au direct non confirmé.');
  if (data?.length) throw new Error('Vous avez été exclu de ce direct.');
}