import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Download, Home, Loader2, Radio, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ShareMenu } from '@/components/share/ShareMenu';
import { supabase } from '@/integrations/supabase/client';
import { finalizeLiveReplay } from '@/lib/live-replay.functions';
import { downloadLiveRecording, type LiveRecordingResult } from '@/lib/live-recording';
import { LIVE_REPLAY_BADGE, replayTitle } from '@/lib/live-replay-rules';
import { uploadVideoWithProgress } from '@/lib/video-upload';
import { videoStoragePath } from '@/lib/video-rules';
import { uploadVideoThumbnail } from '@/lib/video-thumbnail';

/** End-of-live screen: the recording is sent to storage and published as a replay post without any action from the host. */
export function LiveReplayPanel({ streamId, userId, title, recording, url, onNew }: {
 streamId: string; userId: string; title: string; recording: LiveRecordingResult; url: string; onNew: () => void;
}) {
 const [postId, setPostId] = useState<string | null>(null);
 const [busy, setBusy] = useState<'publish' | 'delete' | null>('publish');
 const [progress, setProgress] = useState(0);
 const [error, setError] = useState('');
 const [deleted, setDeleted] = useState(false);
 const path = useRef<string | null>(null), uploaded = useRef(false), started = useRef(false);
 const cache = useQueryClient();

 const publish = useCallback(async () => {
  setBusy('publish'); setError('');
  try {
   path.current ??= videoStoragePath(userId, recording.mime, Date.now());
   if (!uploaded.current) { await uploadVideoWithProgress(path.current, recording.blob, recording.mime, setProgress, '200 Mo'); uploaded.current = true; }
   const result = await finalizeLiveReplay({ data: { streamId, path: path.current, mime: recording.mime, duration: recording.duration, title: replayTitle(title), publish: true } });
   setPostId(result.postId);
   // Aperçu tiré de l'enregistrement lui-même (jamais l'affiche « EN DIRECT » du direct).
   if (result.postId) {
    const cover = await uploadVideoThumbnail(userId, url).catch(() => null);
    if (cover) { const { error: coverError } = await supabase.from('posts').update({ cover_path: cover }).eq('id', result.postId); if (coverError) await supabase.storage.from('videos').remove([cover]); }
   }
   await cache.invalidateQueries({ queryKey: ['posts'] });
  } catch (cause) {
   setError(cause instanceof Error ? cause.message : 'Publication de la rediffusion impossible.');
  } finally { setBusy(null); }
 }, [cache, recording, streamId, title, url, userId]);

 useEffect(() => { if (started.current) return; started.current = true; void publish(); }, [publish]);

 async function remove() {
  if (!postId || !path.current || !window.confirm('Supprimer définitivement cette rediffusion ?')) return;
  setBusy('delete'); setError('');
  const { error: deleteError } = await supabase.from('posts').delete().eq('id', postId);
  if (deleteError) { setBusy(null); setError('Suppression impossible. Réessayez.'); return; }
  await supabase.storage.from('videos').remove([path.current]);
  await cache.invalidateQueries({ queryKey: ['posts'] });
  setPostId(null); setDeleted(true); setBusy(null);
  toast.success('Rediffusion supprimée.');
 }

 const minutes = Math.floor(recording.duration / 60), seconds = Math.round(recording.duration % 60);
 return <section className="fixed inset-0 z-[70] overflow-y-auto bg-background px-4 py-[max(env(safe-area-inset-top),20px)] text-foreground">
  <div className="mx-auto max-w-lg space-y-4 pb-[max(env(safe-area-inset-bottom),24px)]">
   <header className="text-center">
    <h1 className="font-display text-2xl font-bold">LIVE terminé</h1>
    <p className="text-sm text-muted-foreground">{LIVE_REPLAY_BADGE} · {minutes} min {seconds} s · {(recording.blob.size / 1024 / 1024).toFixed(1)} Mo</p>
   </header>
   <video src={url} controls playsInline className="mx-auto max-h-[45dvh] w-full rounded-2xl bg-media-scrim object-contain" aria-label="Aperçu de la rediffusion" />
   {recording.truncated ? <p className="rounded-xl bg-muted p-3 text-sm text-muted-foreground">Le direct a dépassé la taille maximale d’une rediffusion (200 Mo) : seul le début a été enregistré.</p> : null}
   {busy === 'publish' ? <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 shrink-0 animate-spin" />Envoi et publication de la rediffusion… {progress > 0 && progress < 100 ? `${progress} %` : ''} Gardez PANU ouvert.</p> : null}
   {error ? <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}
   {postId ? <p role="status" className="flex items-center gap-2 text-sm text-accent"><Check className="size-4 shrink-0" />Rediffusion publiée dans le fil PANU.</p> : null}
   {deleted ? <p role="status" className="text-sm text-muted-foreground">Rediffusion supprimée de PANU. Le fichier reste sur cet écran tant que vous ne le quittez pas.</p> : null}
   <div className="grid gap-2">
    {postId ? <Button asChild><Link to="/p/$postId" params={{ postId }}><Check />Voir la rediffusion</Link></Button> : null}
    {postId ? <ShareMenu url={`https://panu.site/p/${postId}`} title={replayTitle(title)} label="Partager la rediffusion" className="w-full" /> : null}
    {error && !postId ? <Button disabled={Boolean(busy)} onClick={() => void publish()}><RefreshCw />Réessayer la publication</Button> : null}
    <Button variant="outline" onClick={() => { downloadLiveRecording(recording.blob, recording.mime); toast.info('Téléchargement demandé. Vérifiez votre navigateur ou votre galerie.'); }}><Download />Enregistrer dans mon téléphone</Button>
    {postId ? <Button variant="outline" className="text-destructive" disabled={Boolean(busy)} onClick={() => void remove()}>{busy === 'delete' ? <Loader2 className="animate-spin" /> : <Trash2 />}Supprimer la rediffusion</Button> : null}
   </div>
   <div className="grid grid-cols-2 gap-2"><Button variant="outline" disabled={busy === 'publish'} onClick={onNew}><Radio />Nouveau LIVE</Button><Button variant="ghost" asChild={busy !== 'publish'} disabled={busy === 'publish'}>{busy === 'publish' ? <span><Home />Accueil</span> : <Link to="/"><Home />Accueil</Link>}</Button></div>
  </div>
 </section>;
}
