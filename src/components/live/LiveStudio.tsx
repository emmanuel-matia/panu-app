import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { SwitchCamera, Zap, ZapOff, Mic, MicOff, Settings, Video, VideoOff, X, Globe, ImagePlus, Radio, Square, Eye, Sparkles, Gift, Share2, MoreHorizontal, Pause, Play, RefreshCw, Users, Maximize, Minimize, Volume2, Wand2, Target, SlidersHorizontal, UserPlus, SignalLow } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useLivePanel } from '@/hooks/useLivePanel';
import { PanelHostControls, SpectatorMenu } from './PanelControls';
import { LiveInviteContent } from './LiveInviteMenu';
import { useLiveRoom, type RoomMessage } from '@/hooks/useLiveRoom';
import { useLiveArrivals } from '@/hooks/useLiveArrivals';
import { RoomAudio } from './RoomTrack';
import { LiveGiftPanel } from './LiveGiftPanel';
import { LiveGiftAnimation } from './LiveGiftAnimation';
import { giftShowDuration } from '@/lib/gifts-rules';
import { LiveControlPanel, LiveDetailsFields, LiveScheduleControl } from './LiveControlPanel';
import { LIVE_CATEGORIES, liveDuration, type LiveDetails } from '@/lib/live-control-rules';
import { liveModerationCommand } from '@/lib/live-control.functions';
import { getGiftCatalogue } from '@/lib/gifts.functions';
import { giftBroadcastQuantity, isServerGiftBroadcast } from '@/lib/live-rules';
import { LiveStage, LiveHearts, LiveLayoutControl } from './LiveStage';
import { LiveChat } from './LiveChat';
import { useLiveExperience } from '@/hooks/useLiveExperience';
import { useDataMode } from '@/hooks/useDataMode';
import { liveNetNotice, livePublishPlan, rejoinDelay, shouldAutoRejoin } from '@/lib/live-network-rules';
import { loadSegmenter, segmentInto } from '@/lib/live-segmenter';
import { useWakeLock } from '@/hooks/useWakeLock';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { startLive, liveHeartbeat, endLive, liveComments, hostAudience, setLiveCover } from '@/lib/live.functions';
import { Button } from '@/components/ui/button';
import { composeLiveCard, loadImage } from '@/lib/live-card';
import { shareLink } from '@/lib/share-link';
import { createRenderer, needsSegmentation, needsFace, coverCrop, DEFAULT_LOOK, canvasFilter, type FacePoint, type LiveLook } from '@/lib/live-effects';
import { loadFaceTracker } from '@/lib/face-tracker';
import { liveInterval, liveProbeSize } from '@/lib/fx-track-rules';
import { BeautyPanel, EffectsPanel } from './LiveLookPanels';
import { LiveReplayPanel } from './LiveReplayPanel';
import { BrowserLiveRecorder, type LiveRecordingResult } from '@/lib/live-recording';
import { replayMaxMinutes } from '@/lib/live-replay-rules';
const panuLogo = '/favicon.png';

const OUT_W = 720, OUT_H = 1280;
type Facing = 'user' | 'environment';

const VOICE = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
/** Attend la première image de la caméra au lieu de refuser le démarrage. */
async function waitForVideo(v: HTMLVideoElement, ms: number) {
  const end = Date.now() + ms;
  while (v.readyState < 2 && Date.now() < end) await new Promise(r => setTimeout(r, 100));
  return v.readyState >= 2;
}
/** Ouvre une caméra précise ; l'ancienne est fermée avant (beaucoup d'Android refusent deux caméras ouvertes). */
async function openCamera(facing: Facing, withMic: boolean) {
  const base = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } };
  const audio = withMic ? VOICE : false;
  try { return await navigator.mediaDevices.getUserMedia({ video: { ...base, facingMode: { exact: facing } }, audio }); }
  catch { return await navigator.mediaDevices.getUserMedia({ video: { ...base, facingMode: { ideal: facing } }, audio }); }
}

export function LiveStudio() {
  const { user, profile } = useAuth(); const navigate = useNavigate();
  const start = useServerFn(startLive), finish = useServerFn(endLive), moderate = useServerFn(liveModerationCommand);
  const studio = useRef<HTMLDivElement>(null), cameraBusy = useRef(false);
  const canvas = useRef<HTMLCanvasElement>(null); const cam = useRef<HTMLVideoElement>(null); const source = useRef<HTMLVideoElement>(null);
  const camStream = useRef<MediaStream | null>(null); const out = useRef<MediaStream | null>(null);
  /** Le micro vit à part de la caméra : retourner ou couper la caméra ne coupe jamais la voix. */
  const micTrack = useRef<MediaStreamTrack | null>(null);
  const retry = useRef(0); const fps = useRef(15); const [retryTick, setRetryTick] = useState(0); const [camReady, setCamReady] = useState(false);
  const id = useRef<string | null>(null);
  const look = useRef<LiveLook>(DEFAULT_LOOK); const paused = useRef(false); const busy = useRef(false); const disposed = useRef(false);
  const segmenter = useRef<Awaited<ReturnType<typeof loadSegmenter>> | null>(null);
  const tracker = useRef<Awaited<ReturnType<typeof loadFaceTracker>> | null>(null); const faceSeen = useRef(true);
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
  const [snapshot, setSnapshot] = useState<string | null>(null); const [faceNote, setFaceNote] = useState(''); const [faceFound, setFaceFound] = useState(true);
  const [lk, setLk] = useState<LiveLook>(DEFAULT_LOOK);
  const [sheet, setSheet] = useState<'' | 'settings' | 'effects' | 'beauty' | 'objective' | 'gifts' | 'more' | 'audience' | 'viewers' | 'panel' | 'control'>('');
  const [mode, setMode] = useState<'camera' | 'prerecorded'>('camera'); const [fileUrl, setFileUrl] = useState<string | null>(null); const [rights, setRights] = useState(false);
  const [hearts, setHearts] = useState<{ id: number; x: number; e: string }[]>([]);

  const rec = useRef<BrowserLiveRecorder | null>(null);
  const [keepReplay, setKeepReplay] = useState(true);
  const [replay, setReplay] = useState<{ streamId: string; title: string; recording: LiveRecordingResult; url: string } | null>(null);
  const [likes, setLikes] = useState(0); const [bgNote, setBgNote] = useState('');
  const experience = useLiveExperience(streamId);
  const { mode: dataMode } = useDataMode();
  const [cameraOn, setCameraOn] = useState(true);
  const [giftShow, setGiftShow] = useState<{ id: string; giftId: string; sender: string; coins: string | null; quantity: number } | null>(null);
  const { arrivals, receive: receiveArrival } = useLiveArrivals();
  const onRoom = (m: RoomMessage, from: string | undefined) => { experience.receive(m, from); receiveArrival(m, from); if(isServerGiftBroadcast(m,from)){setGiftShow({id:m.id,giftId:m.giftId,sender:String(m.sender??'Membre PANU'),coins:typeof m.coinsSpent==='string'?m.coinsSpent:null,quantity:giftBroadcastQuantity(m.quantity)});} };
  const lkRoom = useLiveRoom(onRoom, { preserveTracks: true, quality });
  const catalogue = useQuery({queryKey:['panu-gifts','catalogue'],queryFn:()=>getGiftCatalogue(),enabled:Boolean(giftShow)});
  const shownGift = catalogue.data?.find(g=>g.id===giftShow?.giftId);
  const panel=useLivePanel(streamId,user?.id,true,lkRoom);
  const guests = lkRoom.tiles.filter(t => !t.isLocal);
  const [selected,setSelected]=useState<{id:string;displayName:string;username:string}|null>(null);
  // Guests on stage are drawn and mixed into the replay; the key changes whenever one of their tracks changes.
  useEffect(()=>{const r=rec.current;if(!r)return;const m=new Map<string,MediaStream>();for(const t of guests){const tracks=[t.video?.mediaStreamTrack,t.audio?.mediaStreamTrack].filter((x):x is MediaStreamTrack=>Boolean(x));if(tracks.length)m.set(`${t.identity}:${tracks.map(x=>x.id).join(':')}`,new MediaStream(tracks));}r.setRemote(m);},[lkRoom.tiles]); // eslint-disable-line react-hooks/exhaustive-deps
  look.current = lk;
  useWakeLock(Boolean(streamId) && ['live','paused','reconnecting','connecting'].includes(state));
  const audience = useQuery({queryKey:['live-host-audience',streamId],enabled:Boolean(streamId),queryFn:()=>streamId ? hostAudience({data:{streamId}}) : Promise.resolve(null),refetchInterval:5000});
  useEffect(()=>{if(!giftShow)return;const timer=setTimeout(()=>setGiftShow(null),giftShowDuration(shownGift));return()=>clearTimeout(timer);},[giftShow,shownGift]);
  useEffect(()=>{if(!streamId||!startedAt)return;const tick=()=>setDuration(liveDuration(startedAt,Date.now()));tick();const timer=setInterval(tick,1000);return()=>clearInterval(timer);},[streamId,startedAt]);
  useEffect(()=>{const changed=()=>setFullscreen(Boolean(document.fullscreenElement));document.addEventListener('fullscreenchange',changed);return()=>document.removeEventListener('fullscreenchange',changed);},[]);
  async function toggleFullscreen(){try{if(document.fullscreenElement)await document.exitFullscreen();else if(studio.current?.requestFullscreen)await studio.current.requestFullscreen();else throw new Error('Plein écran non disponible sur ce navigateur.');}catch(e){setError(e instanceof Error?e.message:'Plein écran indisponible.');}}
  async function manageSpectator(action:'appoint'|'exclude',targetId:string){if(!streamId)return;if(action==='exclude'&&!window.confirm('Exclure cet utilisateur de ce direct ?'))return;try{await moderate({data:{streamId,action,targetId}});setSelected(null);toast.success(action==='appoint'?'Modérateur nommé.':'Utilisateur exclu de ce direct.');}catch(e){setError(e instanceof Error?e.message:'Action impossible.');}}
  // Boucle de rendu : la vidéo de la caméra passe par le canvas, donc les effets sont dans le flux diffusé.
  useEffect(() => {
    disposed.current = false; const c = canvas.current; if(!c)return; c.width = OUT_W; c.height = OUT_H;
    const draw = createRenderer(c); let raf = 0; let lastFrame = 0;
    // Analyse du visage/corps sur une petite image et à une cadence limitée ; les effets sont dessinés à chaque image.
    const probe = document.createElement('canvas'), pg = probe.getContext('2d');
    let lastAnalysis = 0, interval = 80, face: FacePoint[] | null = null, hasMask = false;
    const loop = () => {
      const v = mode === 'camera' ? cam.current : source.current;
      const now = performance.now();
      if (v && !paused.current && now - lastFrame >= 1000 / fps.current) {
        lastFrame = now;
        const seg = segmenter.current, ft = tracker.current;
        if (v.readyState >= 2 && now - lastAnalysis >= interval && pg && ((seg && needsSegmentation(look.current)) || (ft && needsFace(look.current)))) {
          const started = performance.now(), size = liveProbeSize(v.videoWidth, v.videoHeight);
          if (probe.width !== size.w || probe.height !== size.h) { probe.width = size.w; probe.height = size.h; }
          pg.drawImage(v, 0, 0, size.w, size.h);
          if (seg && needsSegmentation(look.current)) { mask.current ??= document.createElement('canvas'); try { hasMask = segmentInto(seg, probe, mask.current, now); } catch { /* garde le dernier masque */ } }
          if (ft && needsFace(look.current)) { try { face = ft.detectForVideo(probe, now).faceLandmarks[0] ?? null; } catch { /* garde les derniers repères */ } if ((face !== null) !== faceSeen.current) { faceSeen.current = face !== null; setFaceFound(face !== null); } }
          lastAnalysis = now; interval = Math.max(80, liveInterval(performance.now() - started));
        }
        draw(v, look.current, { mask: hasMask && needsSegmentation(look.current) ? mask.current : null, image: bgImage.current, face: needsFace(look.current) ? face : null });
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [mode]);
  useEffect(() => { if (mode === 'camera') void camera('user'); const warm = setTimeout(() => { void import('livekit-client'); }, 800); return () => { disposed.current = true; clearTimeout(warm); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { void lkRoom.disconnect(); camStream.current?.getTracks().forEach(t => t.stop()); micTrack.current?.stop(); rec.current?.cancel(); rec.current = null; if (id.current) void endLive({ data: { streamId: id.current } }).catch(() => undefined); void audioGraph.current?.ctx.close().catch(() => undefined); }, []);
  useEffect(() => { if (!cover) { setCoverUrl(null); return; } const u = URL.createObjectURL(cover); setCoverUrl(u); return () => URL.revokeObjectURL(u); }, [cover]);

  function outputStream() {
    if (!out.current || out.current.getVideoTracks().some(t=>t.readyState==='ended')) {const c=canvas.current;if(!c)throw new Error("Caméra indisponible.");out.current=c.captureStream(30);}
    return out.current;
  }
  async function attachAudio(track: MediaStreamTrack | undefined) {
    const o = outputStream(); const same = o.getAudioTracks()[0] === track;
    if (track) track.enabled = mic && !paused.current;
    if (same) return;
    o.getAudioTracks().forEach(t => o.removeTrack(t));
    if (track) o.addTrack(track);
    rec.current?.setHostAudio(track);
    if (track && lkRoom.state === 'connected') {await lkRoom.replace(track, 'mic');await lkRoom.setMuted('mic',!mic);}
  }
  async function camera(next: Facing = facing) {
    if(cameraBusy.current)return false;cameraBusy.current=true;
    setError('');
    // Seule l'image est rouverte : le micro déjà ouvert continue, la voix n'est pas coupée par un changement de caméra.
    camStream.current?.getVideoTracks().forEach(t => t.stop());
    const needMic = !micTrack.current || micTrack.current.readyState === 'ended';
    try {
      const m = await openCamera(next, needMic); camStream.current = m;
      if (needMic) micTrack.current = m.getAudioTracks()[0] ?? null;
      if (cam.current) { cam.current.srcObject = m; await cam.current.play().catch(() => undefined); }
      const vt = m.getVideoTracks()[0]; const caps = (vt?.getCapabilities?.() ?? {}) as { torch?: boolean };
      setTorchOk(Boolean(caps.torch)); setTorch(false);
      await attachAudio(micTrack.current ?? undefined); setFacing(next);return true;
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
      if (micTrack.current) micTrack.current.enabled = next && !paused.current;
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
  async function sendCover(forStream: string) {
    try { await prepareCover(); if (coverPath.current && id.current === forStream) await setLiveCover({ data: { streamId: forStream, coverPath: coverPath.current } }); }
    catch { toast.info('La miniature n’a pas pu être enregistrée : le direct continue sans elle.'); }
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
      if(mode==='camera'&&cam.current&&!await waitForVideo(cam.current,6000))throw new Error('La caméra ne répond pas. Vérifiez qu’aucune autre application ne l’utilise, puis réessayez.');
      const m = outputStream(); if (!m.getVideoTracks().length) throw new Error('Aucune source vidéo disponible.');
      const r = await start({ data: { ...details, ...(coverPath.current?{coverPath:coverPath.current}:{}), sourceKind: mode, ...(id.current ? { streamId: id.current } : {}) } });
      id.current = r.streamId; setStreamId(r.streamId);setStartedAt(r.startedAt);
      // Same LiveKit room for host, guests and spectators; the key stays on the server, only a scoped token arrives here.
      await lkRoom.connect(r.url, r.token);
      const videoTrack = m.getVideoTracks()[0]; if (!videoTrack) throw new Error('Caméra indisponible.');
      // La voix et l'image partent ensemble : le son n'attend pas la fin de la mise en place de la vidéo.
      const at = m.getAudioTracks()[0];
      await Promise.all([at ? lkRoom.publish(at, 'mic') : Promise.resolve(), lkRoom.publish(videoTrack, 'camera')]);
      if(!mic)await lkRoom.setMuted('mic',true);if(!cameraOn)await lkRoom.setMuted('camera',true);
      // The replay is recorded on this device from the broadcast canvas, from the first second of the live.
      if (keepReplay && !rec.current && canvas.current) { try { const r2 = new BrowserLiveRecorder(); r2.start(canvas.current, m.getAudioTracks()[0], () => toast.info('La rediffusion a atteint sa taille maximale : la suite du direct n’est plus enregistrée.')); rec.current = r2; } catch { toast.info('Ce navigateur ne peut pas enregistrer la rediffusion : le direct continue sans elle.'); } }
      retry.current = 0; setState(paused.current ? 'paused' : 'live');
      // La miniature part après le démarrage : une connexion lente ne retarde plus le direct.
      if (!isRetry) void sendCover(r.streamId);
    } catch (e) { setError(e instanceof Error ? e.message : 'Diffusion impossible.'); setState(id.current ? 'reconnecting' : 'idle'); setRetryTick(x => x + 1); }
    finally { busy.current = false; }
  }
  useEffect(() => { if (!streamId) return; if (lkRoom.state === 'reconnecting') setState('reconnecting'); else if (lkRoom.state === 'connected' && state === 'reconnecting') setState(paused.current ? 'paused' : 'live'); else if (lkRoom.state === 'disconnected' && state !== 'ended') setState('reconnecting'); }, [lkRoom.state]); // eslint-disable-line react-hooks/exhaustive-deps
  // Reprise automatique après une coupure complète : même direct, caméra et micro gardés ouverts, attentes croissantes.
  const republish = useRef(publish); republish.current = publish;
  const autoRejoin = Boolean(streamId) && state === 'reconnecting' && lkRoom.state !== 'reconnecting' && lkRoom.state !== 'connecting' && shouldAutoRejoin(lkRoom.dropReason) && rejoinDelay(retry.current) !== null;
  useEffect(() => {
    if (!autoRejoin) return;
    const timer = setTimeout(() => { if (busy.current) return; retry.current += 1; void republish.current(true); }, rejoinDelay(retry.current) ?? 15_000);
    const online = () => { retry.current = 0; setRetryTick(x => x + 1); };
    window.addEventListener('online', online);
    return () => { clearTimeout(timer); window.removeEventListener('online', online); };
  }, [autoRejoin, retryTick]);
  // Virtual background: load on-device segmentation only when chosen; fall back to the plain camera.
  useEffect(() => {
    if (!needsSegmentation(lk)) { setBgNote(''); return; }
    if (lk.fond === 'photo' && !bgImage.current) setBgNote('Choisissez une photo de la galerie pour l’arrière-plan.');
    if (segmenter.current) return;
    setBgNote('Préparation de l’arrière-plan virtuel…');
    loadSegmenter().then(sg => { segmenter.current = sg; setBgNote(lk.fond === 'photo' && !bgImage.current ? 'Choisissez une photo de la galerie pour l’arrière-plan.' : ''); }).catch(() => setBgNote('Arrière-plan virtuel non pris en charge sur cet appareil : la caméra normale est diffusée.'));
  }, [lk.fond]); // eslint-disable-line react-hooks/exhaustive-deps
  // Maquillage : le suivi du visage reste sur l'appareil et ne se charge que lorsqu'une teinte est choisie.
  useEffect(() => {
    if (!needsFace(lk)) { setFaceNote(''); return; }
    if (tracker.current) return;
    setFaceNote('Préparation du maquillage…');
    loadFaceTracker().then(t => { tracker.current = t; setFaceNote(''); }).catch(() => setFaceNote('Maquillage non pris en charge sur cet appareil : l’image reste naturelle.'));
  }, [lk.maquillage]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Photo instantanée de la caméra pour les vignettes d'aperçu. */
  function openLook(kind: 'beauty' | 'effects') {
    const v = mode === 'camera' ? cam.current : source.current;
    if (kind === 'beauty' && v?.videoWidth) { try { const c = document.createElement('canvas'); c.width = 120; c.height = 160; const g = c.getContext('2d'); if (g) { const k = coverCrop(v.videoWidth, v.videoHeight, 120, 160); if (mode === 'camera' && facing === 'user') { g.translate(120, 0); g.scale(-1, 1); } g.drawImage(v, k.x, k.y, k.w, k.h); setSnapshot(c.toDataURL('image/jpeg', 0.7)); } } catch { setSnapshot(null); } }
    setSheet(kind);
  }
  async function pickBackground(f: File | undefined) {
    if (!f) return; if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > 10 * 1024 * 1024) { setBgNote('Arrière-plan : JPG, PNG ou WebP, 10 Mo maximum.'); return; }
    const img = new Image(); img.src = URL.createObjectURL(f); await img.decode().catch(() => undefined); bgImage.current = img; setLk({ ...look.current, fond: 'photo' }); setBgNote(segmenter.current ? '' : 'Préparation de l’arrière-plan virtuel…');
  }

  useEffect(() => {
    if (!streamId) return; let running = false;
    const beat = async () => { if (running) return; running = true; try { const r = await liveHeartbeat({ data: { streamId, status: paused.current ? 'paused' : 'live' } }); setCount(r.viewersCount); } catch (e) { if (e instanceof Error && /plus actif/.test(e.message)) setError(e.message); } finally { running = false; } };
    void beat(); const t = setInterval(() => void beat(), 10000); return () => clearInterval(t);
  }, [streamId]);

  async function pause() {
    if (!streamId) return; const n = !paused.current;
    try { await liveHeartbeat({ data: { streamId, status: n ? 'paused' : 'live' } }); paused.current = n; if (n) rec.current?.pause(); else rec.current?.resume(); outputStream().getTracks().forEach(t => t.enabled = !n && (t.kind === 'audio' ? mic : cameraOn));await lkRoom.setMuted('mic',n||!mic);await lkRoom.setMuted('camera',n||!cameraOn); if (mode==='prerecorded'&&source.current) { if (n) source.current.pause(); else await source.current.play(); } setState(n ? 'paused' : 'live'); setSheet(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Statut non enregistré.'); }
  }
  async function stop() {
    if (!streamId || !window.confirm('Terminer ce direct pour tous les spectateurs ?')) return;
    try { await finish({ data: { streamId } }); id.current = null;
      // Close the recording before the camera stops, then hand it to the replay screen.
      const r = rec.current; rec.current = null;
      if (r) { try { const recording = await r.stop(); if (recording) setReplay({ streamId, title, recording, url: URL.createObjectURL(recording.blob) }); } catch { toast.error('La rediffusion n’a pas pu être enregistrée sur cet appareil.'); } }
      setStreamId(null); await lkRoom.disconnect(); camStream.current?.getTracks().forEach(t => t.stop()); camStream.current = null;micTrack.current?.stop();micTrack.current=null;out.current?.getTracks().forEach(t=>t.stop());out.current=null;coverPath.current=undefined;paused.current=false;setCameraOn(true); source.current?.pause(); setState('ended');setSheet(''); }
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
  const hostPerson = experience.data?.people.find(p => p.host);
  const viewers = audience.data?.viewersCount ?? count;
  const requests = panel.data?.members.filter(m => m.status === 'requested').length ?? 0;
  const lookOpen = sheet === 'beauty' || sheet === 'effects';
  const multi = (experience.data?.people.length ?? 1) > 1;
  const quick = 'live-text-shadow flex w-16 flex-col items-center gap-1 text-[11px] font-medium text-on-media disabled:opacity-50';
  const row = 'flex w-full items-center gap-3 rounded-xl bg-muted p-3 text-left';
  const flip = () => void camera(facing === 'user' ? 'environment' : 'user');
  fps.current = livePublishPlan(quality, lkRoom.net).fps;
  const netNotice = live ? liveNetNotice(lkRoom.net) : '';
  const beautyNote = faceNote || (needsFace(lk) && !faceFound ? 'Visage non détecté : placez votre visage face à la caméra.' : '');

  return (
    <div ref={studio} className={'live-frame fixed inset-0 z-[60] overflow-hidden bg-background text-on-media' + (multi ? ' live-stage-with-grid' : '')}>
      <video ref={cam} muted playsInline className="hidden" onLoadedData={() => setCamReady(true)} />
      {!live && !replay && mode === 'camera' && !camReady && !error ? <p role="status" className="live-text-shadow absolute inset-0 grid place-items-center text-sm">Ouverture de la caméra…</p> : null}
      <video ref={source} src={fileUrl ?? undefined} loop playsInline className="hidden" />
      <canvas ref={canvas} aria-label="Aperçu de la caméra" className={live ? 'hidden' : 'absolute inset-0 h-full w-full object-cover'} style={{ transform: mirror ? 'scaleX(-1)' : undefined }} />
      <RoomAudio tiles={lkRoom.tiles} muted={false} />
      {replay ? <LiveReplayPanel key={replay.streamId} streamId={replay.streamId} userId={user.id} title={replay.title} recording={replay.recording} url={replay.url} onNew={() => { URL.revokeObjectURL(replay.url); setReplay(null); if (mode === 'camera') void camera(facing); }} /> : null}
      {live ? <><LiveStage experience={experience} tiles={lkRoom.tiles} hostId={user.id} host speakerId={lkRoom.speaker} levels={{ ...lkRoom.peerNet, [user.id]: lkRoom.net }} /><LiveHearts experience={experience} /></> : null}
      {live && giftShow && shownGift ? <LiveGiftAnimation key={giftShow.id} gift={shownGift} senderName={giftShow.sender} coinsSpent={giftShow.coins} quantity={giftShow.quantity} /> : null}
      <SpectatorMenu spectator={selected} onClose={()=>setSelected(null)} panel={panel} onAppoint={target=>void manageSpectator('appoint',target)} onExclude={target=>void manageSpectator('exclude',target)}/>
      <div className="live-shade-top" />
      {lookOpen ? null : <div className="live-shade-bottom" />}

      {!live ? (
        <>
          <header className="absolute inset-x-0 top-0 z-[2] flex items-center justify-between gap-2 px-3 pt-[max(env(safe-area-inset-top),12px)]">
            <button type="button" aria-label="Fermer" className="live-round" onClick={() => void navigate({ to: '/live' })}><X className="size-6" /></button>
            <div className="flex gap-2">
              <button type="button" className="live-pill" onClick={() => setSheet('audience')}><Globe className="size-4" />Public</button>
              <button type="button" className="live-pill" onClick={() => setSheet('settings')}><Settings className="size-4" />Réglages</button>
            </div>
          </header>
          {lookOpen ? null : <div className="absolute inset-x-0 bottom-0 z-[2] space-y-3 px-3 pb-[max(env(safe-area-inset-bottom),16px)]">
            <div className="flex items-end gap-1">
              <button type="button" className={quick} disabled={mode !== 'camera'} onClick={flip}><SwitchCamera className="size-7" />Retourner</button>
              <button type="button" className={quick} onClick={() => openLook('beauty')}><Wand2 className="size-7" />Embellir</button>
              <button type="button" className={quick} onClick={() => openLook('effects')}><Sparkles className="size-7" />Effets</button>
              <button type="button" className={quick} onClick={() => void toggleMic()}>{mic ? <Mic className="size-7" /> : <MicOff className="size-7" />}Micro</button>
              {torchOk ? <button type="button" className={quick} onClick={() => void toggleTorch()}>{torch ? <Zap className="size-7" /> : <ZapOff className="size-7" />}Flash</button> : null}
            </div>
            {error ? <p role="alert" className="rounded-xl bg-destructive/90 px-3 py-2 text-sm text-destructive-foreground">{error}</p> : null}
            {state === 'ended' ? <p className="live-text-shadow text-center text-sm">Direct terminé. Vous pouvez en lancer un nouveau.</p> : null}
            <div className="space-y-3 rounded-3xl border border-on-media/10 bg-media-scrim p-3 backdrop-blur-md">
              <div className="flex items-center gap-3">
                <label className="shrink-0 cursor-pointer" title="Miniature du live (facultatif)">
                  {coverUrl ? <img src={coverUrl} alt="Miniature choisie" className="size-11 rounded-lg object-cover" /> : <span className="grid size-11 place-items-center rounded-lg bg-on-media/10"><ImagePlus className="size-5" /></span>}
                  <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Choisir une miniature" onChange={e => { coverPath.current = undefined; setCover(e.target.files?.[0] ?? null); }} />
                </label>
                <input value={title} maxLength={100} onChange={e => setTitle(e.target.value)} aria-label="Titre du live" placeholder="Ajouter un titre" className="min-w-0 flex-1 bg-transparent text-base font-semibold text-on-media outline-hidden placeholder:text-on-media/60" />
                <button type="button" onClick={() => setSheet('objective')} className="flex max-w-[42%] shrink-0 items-center gap-1 text-sm font-semibold"><Target className="size-4 shrink-0" /><span className="truncate">{description.trim() || 'Objectif'}</span></button>
              </div>
              <button type="button" disabled={state === 'connecting'} onClick={() => void publish()} className="bg-brand flex w-full items-center justify-center gap-2 rounded-full py-3.5 text-lg font-bold text-on-media shadow-lg disabled:opacity-60">
                <Radio className="size-5" />{state === 'connecting' ? 'Connexion…' : 'Démarrer le LIVE'}
              </button>
            </div>
          </div>}
        </>
      ) : (
        <>
          <header className="absolute inset-x-0 top-0 z-[2] space-y-2 px-3 pt-[max(env(safe-area-inset-top),10px)]">
            <div className="flex items-center gap-2">
              <div className="flex min-w-0 items-center gap-2 rounded-full bg-media-scrim p-1 pr-3 backdrop-blur-md">
                {hostPerson?.avatarUrl ? <img src={hostPerson.avatarUrl} alt="" className="size-9 shrink-0 rounded-full object-cover" /> : <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary font-bold text-primary-foreground">{(profile?.display_name ?? 'P')[0]}</span>}
                <div className="min-w-0 leading-tight"><p className="max-w-[9rem] truncate text-sm font-semibold">{profile?.display_name ?? profile?.username}</p><p className="text-[11px] opacity-80" aria-label={`${experience.data?.hearts ?? 0} J’aime reçus pendant ce direct`}>♥ {(experience.data?.hearts ?? 0).toLocaleString('fr-FR')} J’aime</p></div>
              </div>
              <span className="flex-1" />
              <button type="button" onClick={() => setSheet('viewers')} aria-label={`${viewers} spectateurs`} className="flex shrink-0 items-center rounded-full bg-media-scrim p-1 pr-3 text-sm font-semibold backdrop-blur-md">
                <span className="flex -space-x-2">{audience.data?.users.slice(0, 2).map(v => v.avatarUrl ? <img key={v.id} src={v.avatarUrl} alt="" className="size-7 rounded-full border border-on-media/60 object-cover" /> : <span key={v.id} className="grid size-7 place-items-center rounded-full border border-on-media/60 bg-muted text-xs text-foreground">{v.displayName.slice(0, 1)}</span>)}</span>
                <Eye className="ml-1.5 size-4" /><span className="ml-1 tabular-nums">{viewers}</span>
              </button>
              <button type="button" aria-label="Terminer le direct" className="live-round" onClick={() => void stop()}><X className="size-5" /></button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
              <span className={'live-chip ' + (state === 'live' ? 'bg-live-red' : '')}><span className="size-1.5 animate-pulse rounded-full bg-on-media" />{state === 'live' ? 'LIVE' : state === 'paused' ? 'EN PAUSE' : 'RECONNEXION…'} · <span className="tabular-nums">{duration}</span></span>
              <span className="live-chip" aria-label={`${experience.data?.newFollowers ?? 0} nouveaux abonnés pendant ce direct`}><UserPlus className="size-3.5" />+{(experience.data?.newFollowers ?? 0).toLocaleString('fr-FR')} abonnés</span>
              {netNotice ? <span role="status" className="live-chip"><SignalLow className="size-3.5" />{netNotice}</span> : null}
              <button type="button" className="live-chip" onClick={() => setSheet('gifts')}><Gift className="size-3.5 text-gold" />Cadeaux</button>
              <span className="live-chip">{LIVE_CATEGORIES[category]}</span>
            </div>
          </header>
          {lookOpen ? null : <>
            <div className="absolute left-3 top-[calc(max(env(safe-area-inset-top),10px)+6.25rem)] z-[2] flex flex-col gap-2">
              <button type="button" className="live-round" aria-label={mic ? 'Couper le micro' : 'Activer le micro'} onClick={() => void toggleMic()}>{mic ? <Mic className="size-5" /> : <MicOff className="size-5" />}</button>
              <button type="button" className="live-round" aria-label={cameraOn ? 'Couper la caméra' : 'Activer la caméra'} onClick={() => void toggleCamera()}>{cameraOn ? <Video className="size-5" /> : <VideoOff className="size-5" />}</button>
              <button type="button" className="live-round" aria-label="Retourner la caméra" disabled={mode !== 'camera'} onClick={flip}><SwitchCamera className="size-5" /></button>
            </div>
            <div className="absolute inset-x-0 bottom-0 z-[2] space-y-2 px-3 pb-[max(env(safe-area-inset-bottom),10px)]">
              {lkRoom.audioBlocked ? <button type="button" className="live-pill" onClick={() => void lkRoom.startAudio()}><Volume2 className="size-4" />Activer le son des invités</button> : null}
              {experience.error ? <p role="alert" className="live-chip text-xs">{experience.error}</p> : null}
              {error ? <p role="alert" className="rounded-xl bg-destructive/90 px-3 py-2 text-sm text-destructive-foreground">{error}</p> : null}
              {state === 'reconnecting' && lkRoom.state !== 'reconnecting' ? <button type="button" onClick={() => { retry.current = 0; void publish(true); }} className="live-pill"><RefreshCw className="size-4" />{autoRejoin ? 'Reprise automatique… Reconnecter maintenant' : 'Reconnecter'}</button> : null}
              <LiveChat streamId={streamId ?? ''} overlay onHeart={() => experience.tap()} arrivals={arrivals} actions={<>
                <button type="button" className="live-round" aria-label="Invités" onClick={() => setSheet('panel')}><Users className="size-5" />{requests ? <span className="absolute -right-0.5 -top-0.5 grid size-4 place-items-center rounded-full bg-live-red text-[10px] font-bold">{requests}</span> : null}</button>
                <button type="button" className="live-round" aria-label="Cadeaux reçus" onClick={() => setSheet('gifts')}><Gift className="size-5 text-gold" /></button>
                <button type="button" className="live-round" aria-label="Partager" onClick={() => void share()}><Share2 className="size-5" /></button>
                <button type="button" className="live-round" aria-label="Plus de commandes" onClick={() => setSheet('more')}><MoreHorizontal className="size-5" /></button>
              </>} />
            </div>
          </>}
        </>
      )}

      {lookOpen ? (
        <div className="absolute inset-0 z-10 flex items-end" onClick={() => setSheet('')}>
          <div className="w-full" onClick={e => e.stopPropagation()}>
            {sheet === 'beauty' ? <BeautyPanel look={lk} setLook={setLk} snapshot={snapshot} note={beautyNote} /> : <EffectsPanel look={lk} setLook={setLk} onPhoto={f => void pickBackground(f)} note={bgNote} />}
          </div>
        </div>
      ) : sheet ? (
        <div className="absolute inset-0 z-10 flex items-end bg-media-scrim" onClick={() => setSheet('')}>
          <div className="max-h-[85dvh] w-full space-y-3 overflow-y-auto rounded-t-3xl bg-card p-4 pb-[max(env(safe-area-inset-bottom),20px)] text-card-foreground" onClick={e => e.stopPropagation()}>
            <div className="mx-auto h-1 w-10 rounded-full bg-muted" aria-hidden="true" />
            {sheet==='control'&&streamId?<LiveControlPanel streamId={streamId} details={details} onChange={changeDetails} quality={quality} onQuality={setQuality} viewers={viewers} totalViews={audience.data?.totalViews??0}/>:null}
            {sheet === 'panel' ? <><LiveLayoutControl experience={experience}/><PanelHostControls panel={panel}/>{streamId ? <div className="mt-4 border-t border-border pt-4"><LiveInviteContent streamId={streamId} title={title} members /></div> : null}</> : null}
            {sheet === 'viewers' ? <><h2 className="font-semibold">{viewers} spectateurs connectés</h2><p className="text-sm text-muted-foreground">{audience.data?.anonymousCount ?? 0} visiteurs sans compte</p><div className="max-h-72 space-y-3 overflow-y-auto">{audience.data?.users.map(v=><Button key={v.id} variant="ghost" className="flex h-auto w-full justify-start gap-3 text-left" onClick={()=>setSelected(v)}>{v.avatarUrl ? <img src={v.avatarUrl} alt="" className="size-9 rounded-full object-cover"/> : <span className="grid size-9 place-items-center rounded-full bg-muted">{v.displayName.slice(0,1)}</span>}<span>{v.displayName}<span className="block text-xs text-muted-foreground">@{v.username}</span></span></Button>)}</div></> : null}
            {sheet === 'audience' ? <><h2 className="font-semibold">Qui peut voir ?</h2><p className="text-sm text-muted-foreground">Les directs PANU sont actuellement publics : tout le monde peut les regarder. Les audiences restreintes (abonnés, amis) arriveront plus tard.</p></> : null}
            {sheet === 'objective' ? <><h2 className="font-semibold">Objectif du live</h2><p className="text-sm text-muted-foreground">Écrivez dans la description ce que vous visez pendant ce direct : vos spectateurs la voient dans « À propos ».</p><LiveDetailsFields details={details} onChange={changeDetails}/></> : null}
            {sheet === 'gifts' && streamId ? <><h2 className="font-semibold">Cadeaux reçus</h2><LiveGiftPanel streamId={streamId} host /></> : null}
            {sheet === 'more' ? <><h2 className="font-semibold">Commandes du direct</h2>
              <button onClick={() => void pause()} className={row}>{state === 'paused' ? <Play /> : <Pause />}{state === 'paused' ? 'Reprendre le direct' : 'Mettre en pause'}</button>
              <button onClick={() => openLook('beauty')} className={row}><Wand2 />Embellir</button>
              <button onClick={() => openLook('effects')} className={row}><Sparkles />Effets et arrière-plan</button>
              {torchOk ? <button onClick={() => void toggleTorch()} className={row}><Zap />{torch ? 'Éteindre le flash' : 'Allumer le flash'}</button> : null}
              <button onClick={() => setSheet('control')} className={row}><SlidersHorizontal />Contrôle du direct</button>
              <button onClick={() => void toggleFullscreen()} className={row}>{fullscreen ? <Minimize /> : <Maximize />}{fullscreen ? 'Quitter le plein écran' : 'Plein écran'}</button>
              <button onClick={() => void stop()} className={row + ' text-destructive'}><Square />Terminer le live</button></> : null}
            {sheet === 'settings' ? <><h2 className="font-semibold">Réglages du direct</h2>
              <LiveDetailsFields details={details} onChange={changeDetails}/>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={keepReplay} disabled={live} onChange={e => setKeepReplay(e.target.checked)} /><span>Enregistrer le direct et le publier en rediffusion à la fin<span className="block text-xs text-muted-foreground">Environ {replayMaxMinutes()} minutes au maximum ; au-delà, seul le début est gardé. Vous pourrez supprimer la rediffusion.</span></span></label>
              <label className="block text-sm">Qualité<select aria-label="Qualité de diffusion" value={quality} onChange={e=>setQuality(e.target.value==='high'?'high':'balanced')} className="mt-1 w-full rounded-md border border-input bg-background p-2"><option value="balanced">Économique · 540p · 15 images/s</option><option value="high">Haute · 720p · 30 images/s</option></select></label>
              <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={()=>void toggleCamera()}>{cameraOn?<VideoOff/>:<Video/>}{cameraOn?'Désactiver la caméra':'Activer la caméra'}</Button><Button variant="outline" onClick={()=>void toggleFullscreen()}>{fullscreen?<Minimize/>:<Maximize/>}{fullscreen?'Quitter le plein écran':'Plein écran'}</Button>{torchOk?null:<span className="self-center text-xs text-muted-foreground">Flash indisponible sur cette caméra.</span>}</div>
              <div className="flex gap-2">
                <button className={'flex-1 rounded-xl p-3 ' + (mode === 'camera' ? 'bg-primary text-primary-foreground' : 'bg-muted')} onClick={() => { setMode('camera'); void camera(facing); }}>Caméra</button>
                <button className={'flex-1 rounded-xl p-3 ' + (mode === 'prerecorded' ? 'bg-primary text-primary-foreground' : 'bg-muted')} onClick={() => { camStream.current?.getTracks().forEach(t => t.stop()); camStream.current = null; setMode('prerecorded'); }}>Vidéo préenregistrée</button>
              </div>
              {mode === 'prerecorded' ? <><input type="file" accept="video/*" className="block w-full text-sm" onChange={e => { const f = e.target.files?.[0]; if (f) setFileUrl(URL.createObjectURL(f)); }} />
                <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={rights} onChange={e => setRights(e.target.checked)} />Je possède les droits de diffusion de cette vidéo.</label>
                <button className="text-sm text-primary underline" onClick={() => void navigate({ to: '/creer/video', search: { mode: 'ai' } })}>Ouvrir le Studio IA</button></> : null}
              <LiveScheduleControl details={details} onSelect={(scheduledId,d)=>{id.current=scheduledId;changeDetails(d);setSheet('');toast.success('Direct programmé prêt à démarrer.');}}/>
              <p className="text-xs text-muted-foreground">Image en 9:16, jusqu’à 720×1280. Si la connexion faiblit, l’image s’allège seule et le son reste prioritaire. Effet actif : {canvasFilter(lk) === 'none' && !needsFace(lk) ? 'aucun' : 'oui'}.</p></> : null}
            <button onClick={() => setSheet('')} className="w-full rounded-xl bg-muted p-3 font-medium">Fermer</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
