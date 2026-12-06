import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { SwitchCamera, Zap, ZapOff, Mic, MicOff, Settings, Video, VideoOff, X, Pencil, Globe, ImagePlus, Radio, Square, Eye, Sparkles, Gift, Share2, MoreHorizontal, Pause, Play, RefreshCw, Smile, Send, Ban, Users, Maximize, Minimize, Volume2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useLivePanel } from '@/hooks/useLivePanel';
import { PanelHostControls, SpectatorMenu } from './PanelControls';
import { LiveInviteContent } from './LiveInviteMenu';
import { useLiveRoom, type RoomMessage } from '@/hooks/useLiveRoom';
import { RoomAudio } from './RoomTrack';
import { LiveGiftPanel } from './LiveGiftPanel';
import { LiveGiftAnimation } from './LiveGiftAnimation';
import { LiveControlPanel, LiveDetailsFields, LiveScheduleControl } from './LiveControlPanel';
import { LIVE_CATEGORIES, liveDuration, type LiveDetails } from '@/lib/live-control-rules';
import { liveModerationCommand } from '@/lib/live-control.functions';
import { getGiftCatalogue } from '@/lib/gifts.functions';
import { isServerGiftBroadcast } from '@/lib/live-rules';
import { LiveStage, LiveHearts, LiveLayoutControl } from './LiveStage';
import { LiveChat } from './LiveChat';
import { useLiveExperience } from '@/hooks/useLiveExperience';
import { useDataMode } from '@/hooks/useDataMode';
import { liveNetwork } from '@/lib/live-experience-rules';
import { loadSegmenter, segmentInto } from '@/lib/live-segmenter';
import { useWakeLock } from '@/hooks/useWakeLock';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { startLive, liveHeartbeat, endLive, liveComments, hostAudience } from '@/lib/live.functions';
import { Button } from '@/components/ui/button';
import { composeLiveCard, loadImage } from '@/lib/live-card';
import { shareLink } from '@/lib/share-link';
import { createRenderer, needsSegmentation, DEFAULT_LOOK, EFFECT_OPTIONS, CATEGORY_LABELS, canvasFilter, type EffectCategory, type LiveLook } from '@/lib/live-effects';
const panuLogo = '/favicon.png';

const OUT_W = 720, OUT_H = 1280;
type Facing = 'user' | 'environment';

/** Ouvre une caméra précise ; l'ancienne est fermée avant (beaucoup d'Android refusent deux caméras ouvertes). */
async function openCamera(facing: Facing, audio: boolean) {
  const base = { width: { ideal: 1280 }, height: { ideal: 720 } };
  try { return await navigator.mediaDevices.getUserMedia({ video: { ...base, facingMode: { exact: facing } }, audio }); }
  catch { return await navigator.mediaDevices.getUserMedia({ video: { ...base, facingMode: { ideal: facing } }, audio }); }
}

export function LiveStudio() {
  const { user, profile } = useAuth(); const navigate = useNavigate();
  const start = useServerFn(startLive), finish = useServerFn(endLive), moderate = useServerFn(liveModerationCommand);
  const studio = useRef<HTMLDivElement>(null), footer = useRef<HTMLDivElement>(null), cameraBusy = useRef(false);
  const canvas = useRef<HTMLCanvasElement>(null); const cam = useRef<HTMLVideoElement>(null); const source = useRef<HTMLVideoElement>(null);
  const camStream = useRef<MediaStream | null>(null); const out = useRef<MediaStream | null>(null);
  const id = useRef<string | null>(null);
  const look = useRef<LiveLook>(DEFAULT_LOOK); const paused = useRef(false); const busy = useRef(false); const disposed = useRef(false);
  const segmenter = useRef<Awaited<ReturnType<typeof loadSegmenter>> | null>(null);
  const bgImage = useRef<HTMLImageElement | null>(null); const mask = useRef<HTMLCanvasElement | null>(null);
  const coverPath = useRef<string | undefined>(undefined);
  const audioGraph = useRef<{ ctx: AudioContext; dest: MediaStreamAudioDestinationNode } | null>(null);

  const [title, setTitle] = useState(''); const [facing, setFacing] = useState<Facing>('user'); const [mic, setMic] = useState(true);
  const [description, setDescription] = useState(''), [category, setCategory] = useState<LiveDetails['category']>('general');
  const [quality, setQuality] = useState<'high' | 'balanced'>('balanced'), [startedAt, setStartedAt] = useState<string | null>(null), [duration, setDuration] = useState('00:00:00');
  const [fullscreen, setFullscreen] = useState(false);
  const details: LiveDetails = { title, description, category };
  function changeDetails(d: LiveDetails) { setTitle(d.title); setDescription(d.description); setCategory(d.category); }
  const [torch, setTorch] = useState(false); const [torchOk, setTorchOk] = useState(false);
  const [state, setState] = useState('idle'); const [error, setError] = useState(''); const [count, setCount] = useState(0);
  const [streamId, setStreamId] = useState<string | null>(null); const [cover, setCover] = useState<File | null>(null); const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [cat, setCat] = useState<EffectCategory>('effets'); const [lk, setLk] = useState<LiveLook>(DEFAULT_LOOK);
  const [sheet, setSheet] = useState<'' | 'settings' | 'effects' | 'gifts' | 'more' | 'audience' | 'viewers' | 'panel' | 'control'>('');
  const [mode, setMode] = useState<'camera' | 'prerecorded'>('camera'); const [fileUrl, setFileUrl] = useState<string | null>(null); const [rights, setRights] = useState(false);
  const [hearts, setHearts] = useState<{ id: number; x: number; e: string }[]>([]);

  const [likes, setLikes] = useState(0); const [bgNote, setBgNote] = useState('');
  const experience = useLiveExperience(streamId);
  const { mode: dataMode } = useDataMode();
  const [cameraOn, setCameraOn] = useState(true);
  const [giftShow, setGiftShow] = useState<{ id: string; giftId: string; sender: string; coins: string | null } | null>(null);
  const onRoom = (m: RoomMessage, from: string | undefined) => { experience.receive(m, from); if(isServerGiftBroadcast(m,from)){setGiftShow({id:m.id,giftId:m.giftId,sender:String(m.sender??'Membre PANU'),coins:typeof m.coinsSpent==='string'?m.coinsSpent:null});} };
  const lkRoom = useLiveRoom(onRoom, { preserveTracks: true, quality });
  const catalogue = useQuery({queryKey:['panu-gifts','catalogue'],queryFn:()=>getGiftCatalogue(),enabled:Boolean(giftShow)});
  const shownGift = catalogue.data?.find(g=>g.id===giftShow?.giftId);
  const panel=useLivePanel(streamId,user?.id,true,lkRoom);
  const guests = lkRoom.tiles.filter(t => !t.isLocal);
  const [selected,setSelected]=useState<{id:string;displayName:string;username:string}|null>(null);
  look.current = lk;
  useWakeLock(Boolean(streamId) && ['live','paused','reconnecting','connecting'].includes(state));
  const audience = useQuery({queryKey:['live-host-audience',streamId],enabled:Boolean(streamId),queryFn:()=>streamId ? hostAudience({data:{streamId}}) : Promise.resolve(null),refetchInterval:2000});
  useEffect(()=>{if(!giftShow)return;const timer=setTimeout(()=>setGiftShow(null),4500);return()=>clearTimeout(timer);},[giftShow]);
  useEffect(()=>{if(!streamId||!startedAt)return;const tick=()=>setDuration(liveDuration(startedAt,Date.now()));tick();const timer=setInterval(tick,1000);return()=>clearInterval(timer);},[streamId,startedAt]);
  useEffect(()=>{const changed=()=>setFullscreen(Boolean(document.fullscreenElement));document.addEventListener('fullscreenchange',changed);return()=>document.removeEventListener('fullscreenchange',changed);},[]);
  useEffect(()=>{const el=footer.current,root=studio.current;if(!el||!root)return;const size=()=>root.style.setProperty('--studio-footer-height',`${el.getBoundingClientRect().height+12}px`);const observer=new ResizeObserver(size);observer.observe(el);size();return()=>observer.disconnect();},[streamId]);
  async function toggleFullscreen(){try{if(document.fullscreenElement)await document.exitFullscreen();else if(studio.current?.requestFullscreen)await studio.current.requestFullscreen();else throw new Error('Plein écran non disponible sur ce navigateur.');}catch(e){setError(e instanceof Error?e.message:'Plein écran indisponible.');}}
  async function manageSpectator(action:'appoint'|'exclude',targetId:string){if(!streamId)return;if(action==='exclude'&&!window.confirm('Exclure cet utilisateur de ce direct ?'))return;try{await moderate({data:{streamId,action,targetId}});setSelected(null);toast.success(action==='appoint'?'Modérateur nommé.':'Utilisateur exclu de ce direct.');}catch(e){setError(e instanceof Error?e.message:'Action impossible.');}}
  // Notification d'arrivée : seuls les membres réellement connectés, jamais à la première liste.
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => { const list = audience.data?.users; if (!list) return; if (!seen.current) { seen.current = new Set(list.map(v => v.id)); return; } for (const v of list) if (!seen.current.has(v.id)) { seen.current.add(v.id); toast(`${v.displayName} vient de rejoindre le direct.`); } }, [audience.data]);
  useEffect(() => { seen.current = null; }, [streamId]);
  // Boucle de rendu : la vidéo de la caméra passe par le canvas, donc les effets sont dans le flux diffusé.
  useEffect(() => {
    disposed.current = false; const c = canvas.current; if(!c)return; c.width = OUT_W; c.height = OUT_H;
    const draw = createRenderer(c); let raf = 0; let lastFrame = 0;
    const loop = () => {
      const v = mode === 'camera' ? cam.current : source.current;
      const now = performance.now();
      if (v && !paused.current && now - lastFrame >= 1000 / liveNetwork(quality).fps) {
        lastFrame = now;
        const seg = segmenter.current; let m: HTMLCanvasElement | null = null;
        if (seg && needsSegmentation(look.current) && v.readyState >= 2) { mask.current ??= document.createElement('canvas'); try { if (segmentInto(seg, v, mask.current, performance.now())) m = mask.current; } catch { /* frame skipped */ } }
        draw(v, look.current, { mask: m, image: bgImage.current });
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [mode, quality]);
  useEffect(() => { if (mode === 'camera') void camera('user'); return () => { disposed.current = true; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { void lkRoom.disconnect(); camStream.current?.getTracks().forEach(t => t.stop()); if (id.current) void endLive({ data: { streamId: id.current } }).catch(() => undefined); void audioGraph.current?.ctx.close().catch(() => undefined); }, []);
  useEffect(() => { if (!cover) { setCoverUrl(null); return; } const u = URL.createObjectURL(cover); setCoverUrl(u); return () => URL.revokeObjectURL(u); }, [cover]);

  function outputStream() {
    if (!out.current || out.current.getVideoTracks().some(t=>t.readyState==='ended')) {const c=canvas.current;if(!c)throw new Error("Caméra indisponible.");out.current=c.captureStream(30);}
    return out.current;
  }
  async function attachAudio(track: MediaStreamTrack | undefined) {
    const o = outputStream(); o.getAudioTracks().forEach(t => o.removeTrack(t));
    if (track) { track.enabled = mic && !paused.current; o.addTrack(track); }
    if (track && lkRoom.state === 'connected') {await lkRoom.replace(track, 'mic');await lkRoom.setMuted('mic',!mic);}
  }
  async function camera(next: Facing = facing) {
    if(cameraBusy.current)return false;cameraBusy.current=true;
    setError('');
    camStream.current?.getTracks().forEach(t => t.stop()); camStream.current = null;
    try {
      const m = await openCamera(next, true); camStream.current = m;
      if (cam.current) { cam.current.srcObject = m; await cam.current.play().catch(() => undefined); }
      const vt = m.getVideoTracks()[0]; const caps = (vt?.getCapabilities?.() ?? {}) as { torch?: boolean };
      setTorchOk(Boolean(caps.torch)); setTorch(false);
      await attachAudio(m.getAudioTracks()[0]); setFacing(next);return true;
    } catch { setError('Autorisez la caméra et le microphone pour PANU dans les réglages du téléphone.');return false; }
    finally{cameraBusy.current=false;}
  }
  async function toggleTorch() {
    const vt = camStream.current?.getVideoTracks()[0]; if (!vt) return;
    try { await vt.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] }); setTorch(!torch); } catch { setError('Le flash n’est pas disponible sur cette caméra.'); }
  }
  async function toggleMic() {
    const next = !mic;
    try {
      camStream.current?.getAudioTracks().forEach(t => { t.enabled = next && !paused.current; });
      outputStream().getAudioTracks().forEach(t => { t.enabled = next && !paused.current; });
      if (streamId) await lkRoom.setMuted('mic', !next);
      setMic(next);
    } catch { setError('Impossible de modifier le microphone.'); }
  }
  async function toggleCamera() {
    try {
      if (cameraOn) {
        camStream.current?.getVideoTracks().forEach(t => t.stop());
        outputStream().getVideoTracks().forEach(t => { t.enabled = false; });
        if (streamId) await lkRoom.setMuted('camera', true);
        setCameraOn(false);
      } else {
        if(!await camera(facing))return; outputStream().getVideoTracks().forEach(t => { t.enabled = true; });
        if (streamId) await lkRoom.setMuted('camera', false);
        setCameraOn(true);
      }
    } catch { setError('Impossible de modifier la caméra.'); }
  }

  async function prepareCover() {
    if (!user || coverPath.current) return;
    if (cover && (cover.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(cover.type))) throw new Error('Miniature JPG, PNG ou WebP : 5 Mo maximum.');
    const src: CanvasImageSource | null = cover ? await loadImage(cover).catch(() => null) : canvas.current;
    const blob = src ? await composeLiveCard(src as unknown as HTMLVideoElement, { hostName: profile?.display_name || profile?.username || 'Créateur PANU', title: title.trim() }).catch(() => null) : null;
    if (!blob) return;
    const path = `${user.id}/live-${crypto.randomUUID()}.jpg`;
    const { error: e } = await supabase.storage.from('videos').upload(path, blob, { contentType: 'image/jpeg' });
    if (e) throw new Error('Miniature non enregistrée.'); coverPath.current = path;
  }
  /** Capte le son de la vidéo préenregistrée et l'ajoute au flux diffusé (sinon les spectateurs n'entendent rien). */
  async function attachSourceAudio() {
    const v = source.current; if (!v) { await attachAudio(undefined); return; }
    try {
      if (!audioGraph.current) {
        const ctx = new AudioContext();
        const src = ctx.createMediaElementSource(v);
        const dest = ctx.createMediaStreamDestination();
        src.connect(dest); src.connect(ctx.destination); // le créateur continue d'entendre sa vidéo
        audioGraph.current = { ctx, dest };
      }
      await audioGraph.current.ctx.resume().catch(() => undefined);
      await attachAudio(audioGraph.current.dest.stream.getAudioTracks()[0]);
    } catch { await attachAudio(undefined); }
  }
  async function publish(isRetry = false) {
    if (busy.current) return; busy.current = true; setError(''); setState(isRetry ? 'reconnecting' : 'connecting');
    try {
      if (mode === 'prerecorded' && !isRetry) { if (!fileUrl || !rights) throw new Error('Sélectionnez une vidéo autorisée et confirmez vos droits.'); await source.current?.play(); await attachSourceAudio(); }
      if (mode === 'camera' && (!camStream.current || camStream.current.getVideoTracks().every(t=>t.readyState==='ended'))) {if(!await camera())throw new Error('Caméra non disponible. Autorisez son accès avant de démarrer.');}
      if(mode==='camera'&&cam.current&&cam.current.readyState<2)throw new Error('La caméra se prépare. Réessayez dans un instant.');
      if (!isRetry) await prepareCover();
      const m = outputStream(); if (!m.getVideoTracks().length) throw new Error('Aucune source vidéo disponible.');
      const r = await start({ data: { ...details, ...(coverPath.current?{coverPath:coverPath.current}:{}), sourceKind: mode, ...(id.current ? { streamId: id.current } : {}) } });
      id.current = r.streamId; setStreamId(r.streamId);setStartedAt(r.startedAt);
      // Same LiveKit room for host, guests and spectators; the key stays on the server, only a scoped token arrives here.
      await lkRoom.connect(r.url, r.token);
      const videoTrack = m.getVideoTracks()[0]; if (!videoTrack) throw new Error('Caméra indisponible.');
      await lkRoom.publish(videoTrack, 'camera');
      const at = m.getAudioTracks()[0]; if (at) await lkRoom.publish(at, 'mic');
      if(!mic)await lkRoom.setMuted('mic',true);if(!cameraOn)await lkRoom.setMuted('camera',true);
      setState(paused.current ? 'paused' : 'live');
    } catch (e) { setError(e instanceof Error ? e.message : 'Diffusion impossible.'); setState(id.current ? 'reconnecting' : 'idle'); }
    finally { busy.current = false; }
  }
  useEffect(() => { if (!streamId) return; if (lkRoom.state === 'reconnecting') setState('reconnecting'); else if (lkRoom.state === 'connected' && state === 'reconnecting') setState(paused.current ? 'paused' : 'live'); else if (lkRoom.state === 'disconnected' && state !== 'ended') setState('reconnecting'); }, [lkRoom.state]); // eslint-disable-line react-hooks/exhaustive-deps
  // Virtual background: load on-device segmentation only when chosen; fall back to the plain camera.
  useEffect(() => {
    if (!needsSegmentation(lk)) { setBgNote(''); return; }
    if (lk.fond === 'photo' && !bgImage.current) setBgNote('Choisissez une photo de la galerie pour l’arrière-plan.');
    if (segmenter.current) return;
    setBgNote('Préparation de l’arrière-plan virtuel…');
    loadSegmenter().then(sg => { segmenter.current = sg; setBgNote(lk.fond === 'photo' && !bgImage.current ? 'Choisissez une photo de la galerie pour l’arrière-plan.' : ''); }).catch(() => setBgNote('Arrière-plan virtuel non pris en charge sur cet appareil : la caméra normale est diffusée.'));
  }, [lk.fond]); // eslint-disable-line react-hooks/exhaustive-deps
  async function pickBackground(f: File | undefined) {
    if (!f) return; if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > 10 * 1024 * 1024) { setBgNote('Arrière-plan : JPG, PNG ou WebP, 10 Mo maximum.'); return; }
    const img = new Image(); img.src = URL.createObjectURL(f); await img.decode().catch(() => undefined); bgImage.current = img; setLk({ ...look.current, fond: 'photo' }); setBgNote(segmenter.current ? '' : 'Préparation de l’arrière-plan virtuel…');
  }

  useEffect(() => {
    if (!streamId) return; let running = false;
    const beat = async () => { if (running) return; running = true; try { const r = await liveHeartbeat({ data: { streamId, status: paused.current ? 'paused' : 'live' } }); setCount(r.viewersCount); } catch (e) { setError(e instanceof Error ? e.message : 'Connexion interrompue.'); } finally { running = false; } };
    void beat(); const t = setInterval(() => void beat(), 10000); return () => clearInterval(t);
  }, [streamId]);

  async function pause() {
    if (!streamId) return; const n = !paused.current;
    try { await liveHeartbeat({ data: { streamId, status: n ? 'paused' : 'live' } }); paused.current = n; outputStream().getTracks().forEach(t => t.enabled = !n && (t.kind === 'audio' ? mic : cameraOn));await lkRoom.setMuted('mic',n||!mic);await lkRoom.setMuted('camera',n||!cameraOn); if (mode==='prerecorded'&&source.current) { if (n) source.current.pause(); else await source.current.play(); } setState(n ? 'paused' : 'live'); setSheet(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Statut non enregistré.'); }
  }
  async function stop() {
    if (!streamId || !window.confirm('Terminer ce direct pour tous les spectateurs ?')) return;
    try { await finish({ data: { streamId } }); id.current = null; setStreamId(null); await lkRoom.disconnect(); camStream.current?.getTracks().forEach(t => t.stop()); camStream.current = null;out.current?.getTracks().forEach(t=>t.stop());out.current=null;coverPath.current=undefined;paused.current=false;setCameraOn(true); source.current?.pause(); setState('ended');setSheet(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Arrêt impossible.'); }
  }
  // Le partage ouvre la feuille native : la page reste montée, la connexion n'est jamais fermée.
  async function share() {
    if (!streamId) return;
    await shareLink({ url: `https://panu.site/live/${streamId}`, title: `${title.trim()} — PANU EN DIRECT` }).catch(() => undefined);
  }
  function heart(e = '💜') { const h = { id: Date.now() + Math.random(), x: Math.random() * 30, e }; setHearts(l => [...l.slice(-14), h]); setTimeout(() => setHearts(l => l.filter(x => x.id !== h.id)), 2200); }

  if (!user) return <div className="p-4"><Link className="text-primary underline" to="/connexion">Se connecter pour diffuser</Link></div>;
  const live = Boolean(streamId); const mirror = mode === 'camera' && facing === 'user';
  const pill = 'flex flex-col items-center gap-1 rounded-2xl bg-media-scrim px-3 py-2 text-[11px] font-medium text-on-media backdrop-blur-md';

  return (
    <div ref={studio} className="live-studio fixed inset-0 z-[60] overflow-hidden bg-background text-on-media">
      <video ref={cam} muted playsInline className="hidden" />
      <video ref={source} src={fileUrl ?? undefined} loop playsInline className="hidden" />
      <canvas ref={canvas} aria-label="Aperçu de la caméra" className={live ? 'hidden' : 'absolute inset-0 h-full w-full object-cover'} style={{ transform: mirror ? 'scaleX(-1)' : undefined }} />
      <RoomAudio tiles={lkRoom.tiles} muted={false} />
      {live ? <><LiveStage experience={experience} tiles={lkRoom.tiles} hostId={user.id} host /><LiveHearts experience={experience} /></> : null}
      {live && giftShow && shownGift ? <LiveGiftAnimation gift={shownGift} senderName={giftShow.sender} coinsSpent={giftShow.coins} /> : null}
      <SpectatorMenu spectator={selected} onClose={()=>setSelected(null)} panel={panel} onAppoint={target=>void manageSpectator('appoint',target)} onExclude={target=>void manageSpectator('exclude',target)}/>
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-media-scrim to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-media-scrim via-media-scrim/60 to-transparent" />

      {!live ? (
        <>
          <header className="absolute inset-x-0 top-0 flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),12px)]">
            <div className="flex items-center gap-2"><img src={panuLogo} alt="" className="size-9 rounded-lg" /><div className="leading-tight"><p className="font-display text-lg font-bold">PANU</p><p className="text-xs">Studio Live</p></div></div>
            <div className="flex gap-1"><Button variant="ghost" size="icon" aria-label="Plein écran" onClick={()=>void toggleFullscreen()}><Maximize/></Button><Button variant="ghost" size="icon" aria-label="Fermer" onClick={() => void navigate({ to: '/live' })}><X className="size-6" /></Button></div>
          </header>
          <div className="absolute inset-x-0 top-[calc(max(env(safe-area-inset-top),12px)+56px)] grid grid-cols-4 gap-2 px-4">
            <button className={pill} disabled={mode !== 'camera'} onClick={() => void camera(facing === 'user' ? 'environment' : 'user')}><SwitchCamera className="size-5" />Retourner</button>
            <button className={pill + (torchOk ? '' : ' opacity-50')} onClick={() => torchOk ? void toggleTorch() : setError('Flash indisponible sur cette caméra (souvent seulement sur la caméra arrière).')}>{torch ? <Zap className="size-5" /> : <ZapOff className="size-5" />}Flash</button>
            <button className={pill} onClick={toggleMic}>{mic ? <Mic className="size-5" /> : <MicOff className="size-5" />}Micro</button>
            <Button variant="ghost" className={pill+' h-auto'} onClick={() => setSheet('settings')}><Settings className="size-5" />Paramètres</Button>
          </div>
          <div className="live-studio-preflight absolute inset-x-0 bottom-0 space-y-3 px-4 pb-[max(env(safe-area-inset-bottom),16px)]">
            <label className="flex items-center gap-3 rounded-2xl border border-on-media/15 bg-media-scrim p-3 backdrop-blur-md">
              <Pencil className="size-5 shrink-0" />
              <span className="min-w-0 flex-1"><span className="block text-xs opacity-80">Titre du live</span>
                <input value={title} maxLength={100} onChange={e => setTitle(e.target.value)} placeholder="Titre facultatif" className="w-full bg-transparent text-base font-medium text-on-media outline-none placeholder:text-on-media/50" /></span>
              <span className="shrink-0 text-xs opacity-70">{title.length}/100</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setSheet('audience')} className="flex items-center gap-2 rounded-2xl border border-on-media/15 bg-media-scrim p-3 text-left backdrop-blur-md"><Globe className="size-6 shrink-0" /><span className="text-sm leading-tight">Qui peut voir ?<br /><b>Tout le monde ›</b></span></button>
              <label className="flex cursor-pointer items-center gap-2 rounded-2xl border border-on-media/15 bg-media-scrim p-2 backdrop-blur-md">
                {coverUrl ? <img src={coverUrl} alt="Miniature choisie" className="h-11 w-16 shrink-0 rounded-lg object-cover" /> : <span className="grid h-11 w-16 shrink-0 place-items-center rounded-lg bg-on-media/10"><ImagePlus className="size-5" /></span>}
                <span className="text-sm leading-tight">Miniature<br /><span className="opacity-70">(optionnel)</span></span>
                <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={e => { coverPath.current = undefined; setCover(e.target.files?.[0] ?? null); }} />
              </label>
            </div>
            <EffectsPanel cat={cat} setCat={setCat} look={lk} setLook={setLk} onPhoto={f => void pickBackground(f)} note={bgNote} />
            {error ? <p role="alert" className="rounded-xl bg-destructive/90 px-3 py-2 text-sm text-destructive-foreground">{error}</p> : null}
            <Button disabled={state === 'connecting'} onClick={() => void publish()} className="flex h-12 w-full items-center justify-center gap-3 rounded-full bg-primary text-lg font-bold text-primary-foreground shadow-lg disabled:opacity-60">
              <Radio className="size-6" />{state === 'connecting' ? 'CONNEXION…' : 'DÉMARRER LE LIVE'}
            </Button>
            {state === 'ended' ? <p className="text-center text-sm">Direct terminé. Vous pouvez en lancer un nouveau.</p> : null}
          </div>
        </>
      ) : (
        <>
          <header className="absolute inset-x-0 top-0 px-4 pt-[max(env(safe-area-inset-top),12px)]">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              <div className="flex min-w-0 items-center gap-3">
                {experience.data?.people.find(p => p.host)?.avatarUrl ? <img src={experience.data.people.find(p => p.host)?.avatarUrl ?? ''} alt="" className="size-12 shrink-0 rounded-full border-2 border-on-media object-cover" /> : <span className="grid size-12 shrink-0 place-items-center rounded-full border-2 border-on-media bg-primary font-bold">{(profile?.display_name ?? 'P')[0]}</span>}
                <div className="min-w-0"><p className="truncate font-semibold">{profile?.display_name ?? profile?.username}</p><p className="text-xs opacity-80">{experience.data?.people.find(p=>p.host)?.followers.toLocaleString('fr-FR') ?? '…'} abonnés</p><Button variant="ghost" size="sm" onClick={()=>setSheet('viewers')} className="px-0 text-on-media"><Eye className="size-4" />{audience.data?.viewersCount ?? count} spectateurs</Button></div>
              </div>
              <div className="flex gap-1"><Button variant="ghost" size="icon" aria-label={fullscreen?'Quitter le plein écran':'Plein écran'} onClick={()=>void toggleFullscreen()}>{fullscreen?<Minimize/>:<Maximize/>}</Button><Button variant="ghost" size="icon" aria-label="Terminer le direct" onClick={() => void stop()}><X className="size-4" /></Button></div>
            </div>
            <span className={'mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-bold ' + (state === 'live' ? 'bg-live-red' : 'bg-media-scrim')}>
              <span className="size-2 animate-pulse rounded-full bg-on-media" />{state === 'live' ? 'EN DIRECT' : state === 'paused' ? 'EN PAUSE' : 'RECONNEXION…'}
            </span>
            <span className="ml-2 text-xs tabular-nums">{duration} · {LIVE_CATEGORIES[category]}</span>
          </header>
          <div className="absolute left-3 right-3 top-32 flex flex-wrap items-center justify-between gap-2"><LiveLayoutControl experience={experience}/><div className="flex gap-1"><Button variant="outline" size="icon" aria-label={mic?'Couper le micro':'Activer le micro'} onClick={()=>void toggleMic()}>{mic?<Mic/>:<MicOff/>}</Button><Button variant="outline" size="icon" aria-label={cameraOn?'Couper la caméra':'Activer la caméra'} onClick={()=>void toggleCamera()}>{cameraOn?<Video/>:<VideoOff/>}</Button></div></div>
          <div ref={footer} className="live-studio-footer absolute inset-x-0 bottom-0 space-y-2 px-3 pb-[max(env(safe-area-inset-bottom),12px)]">
            <p className="text-sm font-semibold [text-shadow:0_1px_2px_rgb(0_0_0/0.6)]">❤️ {(experience.data?.hearts ?? 0).toLocaleString('fr-FR')} cœurs reçus</p>
            <LiveChat streamId={streamId ?? ""} overlay onHeart={() => experience.tap()} />
            {lkRoom.audioBlocked?<Button size="sm" variant="outline" onClick={()=>void lkRoom.startAudio()}><Volume2 className="size-4"/>Activer le son des invités</Button>:null}
            {experience.error?<p role="alert" className="text-xs text-destructive">{experience.error}</p>:null}
            {lkRoom.qualityError?<p role="alert" className="text-xs text-destructive">{lkRoom.qualityError}</p>:null}
            {error ? <p role="alert" className="rounded-xl bg-destructive/90 px-3 py-2 text-sm text-destructive-foreground">{error}</p> : null}
            {state === 'reconnecting' && lkRoom.state !== 'reconnecting' ? <button onClick={() => void publish(true)} className="flex w-full items-center justify-center gap-2 rounded-full bg-media-scrim py-2 text-sm"><RefreshCw className="size-4" />Reconnecter</button> : null}
            <div className="grid grid-cols-5 gap-1">
              <button className="flex flex-col items-center gap-1 text-xs" onClick={() => setSheet('effects')}><span className="grid size-11 place-items-center rounded-full bg-media-scrim"><Sparkles className="size-5" /></span>Effets</button>
              <button className="flex flex-col items-center gap-1 text-xs" onClick={() => setSheet('panel')}><span className="grid size-11 place-items-center rounded-full bg-media-scrim"><Users className="size-5" /></span>Invités</button>
              <button className="flex flex-col items-center gap-1 text-xs" onClick={() => setSheet('gifts')}><span className="grid size-11 place-items-center rounded-full bg-media-scrim"><Gift className="size-5" /></span>Cadeau</button>
              <button className="flex flex-col items-center gap-1 text-xs" onClick={() => void share()}><span className="grid size-11 place-items-center rounded-full bg-media-scrim"><Share2 className="size-5" /></span>Partager</button>
              <Button variant="ghost" className="flex h-auto flex-col items-center gap-1 p-0 text-xs" onClick={() => setSheet('control')}><span className="grid size-10 place-items-center rounded-full bg-media-scrim"><Settings className="size-5" /></span>Contrôle</Button>
            </div>
            <div className="flex gap-2"><Button variant="outline" size="icon" aria-label="Plus de commandes" onClick={()=>setSheet('more')}><MoreHorizontal/></Button><Button onClick={() => void stop()} className="flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-live-red text-on-media font-bold"><Square className="size-4" />TERMINER LE LIVE</Button></div>
          </div>
        </>
      )}

      {sheet ? (
        <div className="absolute inset-0 z-10 flex items-end bg-media-scrim" onClick={() => setSheet('')}>
          <div className="max-h-[85dvh] w-full space-y-3 overflow-y-auto rounded-t-3xl bg-card p-4 pb-[max(env(safe-area-inset-bottom),20px)] text-card-foreground" onClick={e => e.stopPropagation()}>
            {sheet==='control'&&streamId?<LiveControlPanel streamId={streamId} details={details} onChange={changeDetails} quality={quality} onQuality={setQuality} viewers={audience.data?.viewersCount??count} totalViews={audience.data?.totalViews??0}/>:null}
            {sheet === 'panel' ? <><LiveLayoutControl experience={experience}/><PanelHostControls panel={panel}/>{streamId ? <div className="mt-4 border-t border-border pt-4"><LiveInviteContent streamId={streamId} title={title} members /></div> : null}</> : null}
            {sheet === 'effects' ? <EffectsPanel cat={cat} setCat={setCat} look={lk} setLook={setLk} onPhoto={f => void pickBackground(f)} note={bgNote} /> : null}
            {sheet === 'viewers' ? <><h2 className="font-semibold">{audience.data?.viewersCount ?? count} spectateurs connectés</h2><p className="text-sm text-muted-foreground">{audience.data?.anonymousCount ?? 0} visiteurs sans compte</p><div className="max-h-72 space-y-3 overflow-y-auto">{audience.data?.users.map(v=><Button key={v.id} variant="ghost" className="flex h-auto w-full justify-start gap-3 text-left" onClick={()=>setSelected(v)}>{v.avatarUrl ? <img src={v.avatarUrl} alt="" className="size-9 rounded-full object-cover"/> : <span className="grid size-9 place-items-center rounded-full bg-muted">{v.displayName.slice(0,1)}</span>}<span>{v.displayName}<span className="block text-xs text-muted-foreground">@{v.username}</span></span></Button>)}</div></> : null}
            {sheet === 'audience' ? <><h2 className="font-semibold">Qui peut voir ?</h2><p className="text-sm text-muted-foreground">Les directs PANU sont actuellement publics : tout le monde peut les regarder. Les audiences restreintes (abonnés, amis) arriveront plus tard.</p></> : null}
            {sheet === 'gifts' && streamId ? <><h2 className="font-semibold">Cadeaux reçus</h2><LiveGiftPanel streamId={streamId} host /></> : null}
            {sheet === 'more' ? <><h2 className="font-semibold">Plus</h2>
              <button onClick={() => void pause()} className="flex w-full items-center gap-3 rounded-xl bg-muted p-3">{state === 'paused' ? <Play /> : <Pause />}{state === 'paused' ? 'Reprendre le direct' : 'Mettre en pause'}</button>
              <button disabled={mode !== 'camera'} onClick={() => void camera(facing === 'user' ? 'environment' : 'user')} className="flex w-full items-center gap-3 rounded-xl bg-muted p-3"><SwitchCamera />Retourner la caméra</button>
              <button onClick={toggleMic} className="flex w-full items-center gap-3 rounded-xl bg-muted p-3">{mic ? <MicOff /> : <Mic />}{mic ? 'Couper le micro' : 'Activer le micro'}</button>
              {torchOk ? <button onClick={() => void toggleTorch()} className="flex w-full items-center gap-3 rounded-xl bg-muted p-3"><Zap />{torch ? 'Éteindre le flash' : 'Allumer le flash'}</button> : null}</> : null}
            {sheet === 'settings' ? <><h2 className="font-semibold">Paramètres du direct</h2>
              <LiveDetailsFields details={details} onChange={changeDetails}/>
              <label className="block text-sm">Qualité<select aria-label="Qualité de diffusion" value={quality} onChange={e=>setQuality(e.target.value==='high'?'high':'balanced')} className="mt-1 w-full rounded-md border border-input bg-background p-2"><option value="balanced">Économique · 15 images/s</option><option value="high">Haute · 30 images/s</option></select></label>
              <Button variant="outline" onClick={()=>void toggleCamera()}>{cameraOn?<VideoOff/>:<Video/>}{cameraOn?'Désactiver la caméra':'Activer la caméra'}</Button>
              <div className="flex gap-2">
                <button className={'flex-1 rounded-xl p-3 ' + (mode === 'camera' ? 'bg-primary text-primary-foreground' : 'bg-muted')} onClick={() => { setMode('camera'); void camera(facing); }}>Caméra</button>
                <button className={'flex-1 rounded-xl p-3 ' + (mode === 'prerecorded' ? 'bg-primary text-primary-foreground' : 'bg-muted')} onClick={() => { camStream.current?.getTracks().forEach(t => t.stop()); camStream.current = null; setMode('prerecorded'); }}>Vidéo préenregistrée</button>
              </div>
              {mode === 'prerecorded' ? <><input type="file" accept="video/*" className="block w-full text-sm" onChange={e => { const f = e.target.files?.[0]; if (f) setFileUrl(URL.createObjectURL(f)); }} />
                <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={rights} onChange={e => setRights(e.target.checked)} />Je possède les droits de diffusion de cette vidéo.</label>
                <button className="text-sm text-primary underline" onClick={() => void navigate({ to: '/creer/video', search: { mode: 'ai' } })}>Ouvrir le Studio IA</button></> : null}
              <LiveScheduleControl details={details} onSelect={(scheduledId,d)=>{id.current=scheduledId;changeDetails(d);setSheet('');toast.success('Direct programmé prêt à démarrer.');}}/>
              <p className="text-xs text-muted-foreground">Image diffusée : 720×1280 (9:16). Effet actif : {canvasFilter(lk) === 'none' ? 'aucun' : 'oui'}.</p></> : null}
            <button onClick={() => setSheet('')} className="w-full rounded-xl bg-muted p-3 font-medium">Fermer</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function EffectsPanel({ cat, setCat, look, setLook, onPhoto, note }: { cat: EffectCategory; setCat: (c: EffectCategory) => void; look: LiveLook; setLook: (l: LiveLook) => void; onPhoto: (f: File | undefined) => void; note: string }) {
  const key = ({ effets: 'effet', filtres: 'filtre', beaute: 'beaute', fond: 'fond' } as const)[cat];
  return (
    <div className="rounded-2xl border border-on-media/15 bg-media-scrim p-3 text-on-media backdrop-blur-md">
      <div role="tablist" className="mb-3 grid grid-cols-4 text-sm">
        {(Object.keys(CATEGORY_LABELS) as EffectCategory[]).map(c => <button key={c} role="tab" aria-selected={c === cat} onClick={() => setCat(c)} className={'border-b-2 pb-2 font-semibold ' + (c === cat ? 'border-primary' : 'border-transparent opacity-70')}>{CATEGORY_LABELS[c]}</button>)}
      </div>
      <div className="flex gap-3 overflow-x-auto pb-1">
        {EFFECT_OPTIONS[cat].map(o => {
          const on = look[key] === o.id;
          if (o.id === 'photo') return <label key={o.id} className="flex w-16 shrink-0 cursor-pointer flex-col items-center gap-1 text-xs"><span className={'grid size-16 place-items-center rounded-xl bg-on-media/10 text-2xl ' + (on ? 'ring-2 ring-primary' : '')}><ImagePlus className="size-7" /></span>{o.label}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Importer une photo d’arrière-plan" onChange={e => onPhoto(e.target.files?.[0])} /></label>;
          return <button key={o.id} aria-pressed={on} onClick={() => setLook({ ...look, [key]: o.id })} className="flex w-16 shrink-0 flex-col items-center gap-1 text-xs">
            <span className={'grid size-16 place-items-center rounded-xl bg-on-media/10 text-2xl ' + (on ? 'ring-2 ring-primary' : '')}>{o.id === 'aucun' || o.id === 'normal' ? <Ban className="size-7" /> : ({ flou: '🌫️', cinema: '🎬', coeurs: '💖', etoiles: '✨', chaud: '🌅', froid: '❄️', vif: '🌈', nb: '⚫', sepia: '📜', doux: '🌸', eclat: '💡', vignette: '🔲', halo: '💜', 'flou-fond': '🫧', 'panu-nuit': '🌌', 'panu-violet': '💜', 'panu-aurore': '🌅' } as Record<string, string>)[o.id]}</span>{o.label}
          </button>;
        })}
      </div>
      {note ? <p role="status" className="mt-2 text-xs opacity-90">{note}</p> : null}
    </div>
  );
}
