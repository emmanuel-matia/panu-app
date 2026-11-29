import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Check, Download, Home, Loader2, Radio, Share2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ShareMenu } from '@/components/share/ShareMenu';
import { finalizeLiveReplay } from '@/lib/live-replay.functions';
import { downloadLiveRecording, type LiveRecordingResult } from '@/lib/live-recording';
import { uploadVideoWithProgress } from '@/lib/video-upload';
import { videoStoragePath } from '@/lib/video-rules';
import { useQueryClient } from '@tanstack/react-query';

export function LiveReplayPanel({ streamId, userId, title, recording, url, autoSave, downloadOffered, onNew }: {
 streamId: string; userId: string; title: string; recording: LiveRecordingResult; url: string; autoSave: boolean; downloadOffered: boolean; onNew: () => void;
}) {
 const [savedPath, setSavedPath] = useState<string | null>(null);
 const [postId, setPostId] = useState<string | null>(null);
 const [busy, setBusy] = useState<'save' | 'publish' | null>(autoSave ? 'save' : null);
 const [progress, setProgress] = useState(0);
 const [error, setError] = useState('');
 const attemptedAutoSave = useRef(false);
 const cache = useQueryClient();

 const finalize = useCallback(async (publish: boolean) => {
  setBusy(publish ? 'publish' : 'save'); setError('');
  try {
   const path = savedPath ?? videoStoragePath(userId, recording.mime, Date.now());
   if (!savedPath) await uploadVideoWithProgress(path, recording.blob, recording.mime, setProgress);
   const result = await finalizeLiveReplay({ data: { streamId, path, mime: recording.mime, duration: recording.duration, title: title.trim() || 'Replay du direct PANU', publish } });
   setSavedPath(result.path); setPostId(result.postId);
   await cache.invalidateQueries({ queryKey: ['posts'] });
   toast.success(result.postId ? 'Replay réellement publié sur PANU.' : 'Copie privée enregistrée dans votre espace PANU.');
  } catch (cause) {
   setError(cause instanceof Error ? cause.message : 'Enregistrement de la copie impossible.');
  } finally { setBusy(null); }
 }, [cache, recording, savedPath, streamId, title, userId]);

 useEffect(() => {
  if (!autoSave || attemptedAutoSave.current) return;
  attemptedAutoSave.current = true;
  void finalize(false);
 }, [autoSave, finalize]);

 async function shareFile() {
  try {
   const file = new File([recording.blob], `panu-live.${recording.mime === 'video/mp4' ? 'mp4' : recording.mime === 'video/ogg' ? 'ogv' : 'webm'}`, { type: recording.mime });
   if (!navigator.share || !navigator.canShare?.({ files: [file] })) { toast.info('Le partage de fichier n’est pas disponible ici. Publiez le replay pour partager son lien.'); return; }
   await navigator.share({ title: title || 'Replay PANU LIVE', files: [file] });
  } catch (cause) { if (!(cause instanceof Error) || cause.name !== 'AbortError') toast.error('Partage du fichier indisponible.'); }
 }

 return <section className="fixed inset-0 z-[70] overflow-y-auto bg-background px-4 py-[max(env(safe-area-inset-top),20px)] text-foreground">
  <div className="mx-auto max-w-lg space-y-5 pb-[max(env(safe-area-inset-bottom),24px)]">
   <header className="text-center"><span className="mx-auto mb-3 grid size-14 place-items-center rounded-full bg-primary text-primary-foreground"><Check className="size-7" /></span><h1 className="font-display text-2xl font-bold">LIVE terminé</h1><p className="text-sm text-muted-foreground">Durée enregistrée : {Math.floor(recording.duration / 60)} min {Math.round(recording.duration % 60)} s</p></header>
   <video src={url} controls playsInline className="mx-auto max-h-[45dvh] w-full rounded-2xl bg-media-scrim object-contain" aria-label="Aperçu réel du replay" />
   <div className="rounded-xl border border-border bg-card p-3 text-sm text-card-foreground">
    <p className="font-semibold">Fichier vidéo créé sur cet appareil</p>
    <p className="mt-1 text-muted-foreground">{(recording.blob.size / 1024 / 1024).toFixed(1)} Mo · {recording.mime}. {downloadOffered ? 'Le téléchargement a été proposé ; vérifiez les téléchargements de votre navigateur.' : 'Utilisez le bouton ci-dessous pour proposer son enregistrement.'}</p>
   </div>
   {error ? <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}
   {busy ? <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />{busy === 'publish' ? 'Publication du replay…' : 'Enregistrement de la copie privée…'} {progress > 0 && progress < 100 ? `${progress} %` : ''}</p> : null}
   {savedPath ? <p className="flex items-center gap-2 text-sm text-accent"><Check className="size-4" />Copie privée confirmée dans votre espace PANU.</p> : null}
   <div className="grid gap-2">
    <Button variant="outline" onClick={() => { downloadLiveRecording(recording.blob, recording.mime); toast.info('Téléchargement demandé. Vérifiez votre navigateur ou votre galerie.'); }}><Download />Enregistrer dans mon téléphone</Button>
    {!savedPath ? <Button variant="outline" disabled={Boolean(busy)} onClick={() => void finalize(false)}><Upload />Conserver une copie privée sur PANU</Button> : null}
    {!postId ? <Button disabled={Boolean(busy)} onClick={() => void finalize(true)}><Radio />Publier le replay sur PANU</Button> : <Button asChild><Link to="/p/$postId" params={{ postId }}><Check />Voir la publication du replay</Link></Button>}
    <Button variant="outline" onClick={() => void shareFile()}><Share2 />Partager le fichier vidéo</Button>
    {postId ? <ShareMenu url={`https://panu.site/p/${postId}`} title={title || 'Replay PANU LIVE'} label="Partager le lien du replay" className="w-full" /> : null}
   </div>
   <p className="text-xs text-muted-foreground">Le fichier contient le programme composé par ce navigateur. Une sauvegarde dans la galerie n’est jamais annoncée sans confirmation de l’appareil.</p>
   <div className="grid grid-cols-2 gap-2"><Button variant="outline" onClick={onNew}><Radio />Nouveau LIVE</Button><Button variant="ghost" asChild><Link to="/"><Home />Accueil</Link></Button></div>
  </div>
 </section>;
}
