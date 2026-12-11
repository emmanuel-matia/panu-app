import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { liveDb } from './live.server';
import { LIVE_REPLAY_MAX_BYTES } from './live-replay-rules';

const replayInput = z.object({
 streamId: z.string().uuid(),
 path: z.string().max(300).regex(/^[a-f0-9-]{36}\/video-\d+\.(webm|mp4)$/),
 mime: z.enum(['video/webm', 'video/mp4']),
 duration: z.number().finite().min(0).max(86400),
 title: z.string().trim().min(1).max(100),
 publish: z.boolean().default(false),
});

export const finalizeLiveReplay = createServerFn({ method: 'POST' })
 .middleware([requireSupabaseAuth])
 .inputValidator((input: unknown) => replayInput.parse(input))
 .handler(async ({ data, context }) => {
  const db = await liveDb();
  const { data: stream, error: streamError } = await context.supabase.from('live_streams').select('id,status,replay_path,replay_post_id').eq('id', data.streamId).eq('host_id', context.userId).single();
  if (streamError || !stream || stream.status !== 'ended') throw new Error('Direct terminé introuvable ou non autorisé.');
  if (stream.replay_path && stream.replay_path !== data.path) throw new Error('Un autre replay est déjà enregistré.');
  if (stream.replay_post_id) return { postId: stream.replay_post_id, path: stream.replay_path };
  const [folder, filename] = data.path.split('/');
  if (folder !== context.userId || !filename) throw new Error('Fichier replay non autorisé.');
  const { data: objects, error: storageError } = await db.storage.from('videos').list(folder, { search: filename, limit: 2 });
  const object = objects?.find((item) => item.name === filename);
  const size = Number(object?.metadata?.['size'] ?? 0);
  if (storageError || !object || size <= 0 || size > LIVE_REPLAY_MAX_BYTES) throw new Error('Le fichier vidéo de la rediffusion est introuvable ou dépasse 200 Mo.');
  const { data: postId, error } = await context.supabase.rpc('live_finalize_replay', {
   _stream: data.streamId, _path: data.path, _mime: data.mime, _duration: data.duration, _title: data.title, _publish: data.publish,
  });
  if (error) throw new Error(error.message);
  return { postId: postId ?? null, path: data.path };
 });
