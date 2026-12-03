import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Camera,
  CheckCircle2,
  Image as ImageIcon,
  Info,
  Loader2,
  Mic,
  Play,
  RefreshCw,
  Repeat2,
  Scissors,
  Sparkles,
  Volume2,
} from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";

import { ActionButton } from "@/components/common/ActionButton";
import { useAuth } from "@/hooks/useAuth";
import { chromaAlpha } from "@/lib/camera-effects-rules";
import { saveDraft } from "@/lib/create-drafts";
import { listPosts } from "@/lib/posts.functions";
import {
  REMIX_MIME_CANDIDATES,
  REMIX_MODES,
  remixAttribution,
  remixLayout,
  remixRecorderMime,
  remixSourceSegment,
  type RemixMode,
} from "@/lib/remix-rules";
import { resolveVideoMime, validateVideoFile } from "@/lib/video-rules";
import { cn } from "@/lib/utils";

const WIDTH = 720;
const HEIGHT = 1280;
const FILTERS = [
  { id: "none", label: "Original", css: "none" },
  { id: "noir-blanc", label: "Noir & blanc", css: "grayscale(1) contrast(1.12)" },
  { id: "chaud", label: "Chaud", css: "sepia(.3) saturate(1.3)" },
  { id: "eclat", label: "Éclat", css: "brightness(1.12) contrast(1.06)" },
] as const;

function drawCovered(ctx: CanvasRenderingContext2D, media: HTMLVideoElement, x: number, y: number, width: number, height: number, mirror = false) {
  if (!media.videoWidth || !media.videoHeight) return;
  const scale = Math.max(width / media.videoWidth, height / media.videoHeight);
  const w = media.videoWidth * scale;
  const h = media.videoHeight * scale;
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, width, height); ctx.clip();
  if (mirror) { ctx.translate(x + width, 0); ctx.scale(-1, 1); ctx.drawImage(media, 0, y + (height - h) / 2, w, h); }
  else ctx.drawImage(media, x + (width - w) / 2, y + (height - h) / 2, w, h);
  ctx.restore();
}

function drawContained(ctx: CanvasRenderingContext2D, media: HTMLVideoElement, x: number, y: number, width: number, height: number, mirror = false) {
  if (!media.videoWidth || !media.videoHeight) return;
  const scale = Math.min(width / media.videoWidth, height / media.videoHeight);
  const w = media.videoWidth * scale;
  const h = media.videoHeight * scale;
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, width, height); ctx.clip();
  if (mirror) { ctx.translate(x + width, 0); ctx.scale(-1, 1); ctx.drawImage(media, 0, y + (height - h) / 2, w, h); }
  else ctx.drawImage(media, x + (width - w) / 2, y + (height - h) / 2, w, h);
  ctx.restore();
}

export function RemixStudio({ sourceId, initialMode = "composition" }: { sourceId: string; initialMode?: RemixMode }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const sourceQuery = useQuery({ queryKey: ["posts", "remix-source", sourceId], queryFn: async () => (await listPosts({ data: { mode: "recent", postId: sourceId } }))[0] ?? null });
  const source = sourceQuery.data;
  const sourceVideo = useRef<HTMLVideoElement>(null);
  const ownVideo = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const work = useRef<HTMLCanvasElement | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const output = useRef<MediaStream | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const galleryUrl = useRef<string | null>(null);
  const [mode, setMode] = useState<RemixMode>(initialMode);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("none");
  const [gallery, setGallery] = useState<File | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [sourceReady, setSourceReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [trim, setTrim] = useState({ start: 0, end: 0 });
  const [sourceVolume, setSourceVolume] = useState(1);
  const [ownVolume, setOwnVolume] = useState(1);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<{ file: File; url: string } | null>(null);
  const [statsOpen, setStatsOpen] = useState(false);
  const [statsTick, setStatsTick] = useState(0);
  const modeRef = useRef(mode); modeRef.current = mode;
  const filterRef = useRef(filter); filterRef.current = filter;
  const facingRef = useRef(facing); facingRef.current = facing;
  const trimRef = useRef(trim); trimRef.current = trim;

  useEffect(() => {
    if (!source || source.kind !== "video" || !source.mediaUrl || (!source.allowRemix && source.authorId !== user?.id)) return;
    setError(null);
  }, [source, user?.id]);

  // La caméra n'est demandée que pour les modes qui ont besoin d'une nouvelle image.
  useEffect(() => {
    if (!source || gallery || result || mode === "couper") return;
    let cancelled = false;
    setCameraReady(false);
    void navigator.mediaDevices?.getUserMedia({ video: { facingMode: facing, width: { ideal: 720 }, height: { ideal: 1280 } }, audio: true })
      .catch(() => navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: false }))
      .then((media) => {
        if (cancelled) { media.getTracks().forEach((track) => track.stop()); return; }
        stream.current?.getTracks().forEach((track) => track.stop());
        stream.current = media;
        if (ownVideo.current) { ownVideo.current.srcObject = media; void ownVideo.current.play().catch(() => undefined); }
      })
      .catch(() => setError("Caméra indisponible. Autorisez-la ou choisissez une vidéo dans votre galerie."));
    return () => { cancelled = true; };
  }, [facing, gallery, result, mode, source]);

  useEffect(() => () => {
    stream.current?.getTracks().forEach((track) => track.stop());
    output.current?.getTracks().forEach((track) => track.stop());
    void audio.current?.close();
    if (galleryUrl.current) URL.revokeObjectURL(galleryUrl.current);
  }, []);
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);

  // Composition réelle des deux sources sur le canvas enregistré.
  useEffect(() => {
    let frame = 0;
    const draw = () => {
      const ctx = canvas.current?.getContext("2d", { willReadFrequently: true });
      const original = sourceVideo.current;
      const own = ownVideo.current;
      if (ctx && canvas.current) {
        ctx.fillStyle = getComputedStyle(canvas.current).backgroundColor; ctx.fillRect(0, 0, WIDTH, HEIGHT);
        ctx.filter = FILTERS.find((item) => item.id === filterRef.current)?.css ?? "none";
        if (original) {
          if (modeRef.current === "couper") drawContained(ctx, original, 0, 0, WIDTH, HEIGHT);
          else if (remixLayout(modeRef.current) === "stack") drawCovered(ctx, original, 0, 0, WIDTH, HEIGHT / 2);
          else drawCovered(ctx, original, 0, 0, remixLayout(modeRef.current) === "green" ? WIDTH : WIDTH / 2, HEIGHT);
        }
        if (own && modeRef.current !== "couper") {
          if (remixLayout(modeRef.current) === "stack") drawCovered(ctx, own, 0, HEIGHT / 2, WIDTH, HEIGHT / 2, facingRef.current === "user" && !gallery);
          else if (remixLayout(modeRef.current) === "side") drawCovered(ctx, own, WIDTH / 2, 0, WIDTH / 2, HEIGHT, facingRef.current === "user" && !gallery);
          else {
            work.current ??= document.createElement("canvas");
            const wk = work.current; wk.width = 360; wk.height = 640;
            const wctx = wk.getContext("2d", { willReadFrequently: true });
            if (wctx && own.videoWidth) {
              wctx.clearRect(0, 0, wk.width, wk.height); drawCovered(wctx, own, 0, 0, wk.width, wk.height, facingRef.current === "user" && !gallery);
              const pixels = wctx.getImageData(0, 0, wk.width, wk.height);
              for (let i = 0; i < pixels.data.length; i += 4) pixels.data[i + 3] = chromaAlpha(pixels.data[i] ?? 0, pixels.data[i + 1] ?? 0, pixels.data[i + 2] ?? 0, 0.65, 0.12);
              wctx.putImageData(pixels, 0, 0); ctx.filter = "none"; ctx.drawImage(wk, 0, 0, WIDTH, HEIGHT);
            }
          }
        }
        ctx.filter = "none";
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [gallery]);

  useEffect(() => {
    if (!recording) return;
    const started = Date.now();
    const length = trim.end - trim.start;
    const timer = window.setInterval(() => {
      const seconds = (Date.now() - started) / 1000;
      setElapsed(seconds);
      if (seconds >= length) stopRecording();
    }, 150);
    return () => window.clearInterval(timer);
  }, [recording, trim]);

  useEffect(() => {
    if (!statsOpen) return;
    const id = window.setInterval(() => setStatsTick((n) => n + 1), 500);
    return () => window.clearInterval(id);
  }, [statsOpen]);

  function chooseMode(next: RemixMode) {
    if (recording) return;
    setMode(next);
    if (next === "audio") { setSourceVolume(1); setNotice("Le son original sera intégré au remix."); }
    else setNotice(null);
  }

  function chooseGallery(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file) return;
    const problem = validateVideoFile(file);
    if (problem) { setError(problem); return; }
    stream.current?.getTracks().forEach((track) => track.stop()); stream.current = null;
    if (galleryUrl.current) URL.revokeObjectURL(galleryUrl.current);
    const url = URL.createObjectURL(file); galleryUrl.current = url;
    setGallery(file); setCameraReady(false); setError(null);
    window.setTimeout(() => {
      if (ownVideo.current) { ownVideo.current.srcObject = null; ownVideo.current.src = url; ownVideo.current.loop = true; void ownVideo.current.play().catch(() => undefined); }
    }, 0);
  }

  function useCamera() {
    if (galleryUrl.current) { URL.revokeObjectURL(galleryUrl.current); galleryUrl.current = null; }
    if (ownVideo.current) { ownVideo.current.pause(); ownVideo.current.removeAttribute("src"); }
    setGallery(null);
  }

  function togglePreview() {
    const original = sourceVideo.current;
    if (!original) return;
    if (original.paused) {
      original.currentTime = Math.max(trim.start, Math.min(original.currentTime, trim.end - 0.1));
      void original.play().catch(() => setError("Lecture de la source impossible."));
      if (mode !== "couper") void ownVideo.current?.play().catch(() => undefined);
    } else { original.pause(); ownVideo.current?.pause(); }
  }

  function startRecording() {
    const original = sourceVideo.current;
    const own = ownVideo.current;
    const target = canvas.current;
    if (!original || !target || !sourceReady) { setError("La vidéo source n'est pas encore prête."); return; }
    if (mode !== "couper" && !cameraReady) { setError("Activez la caméra ou choisissez une vidéo dans la galerie."); return; }
    if (!target.captureStream || typeof MediaRecorder === "undefined") { setError("L'enregistrement du remix n'est pas pris en charge par ce navigateur."); return; }
    const mime = remixRecorderMime(REMIX_MIME_CANDIDATES, (value) => MediaRecorder.isTypeSupported(value));
    if (!mime) { setError("Aucun format d'enregistrement vidéo compatible."); return; }
    try {
      const context = new AudioContext();
      audio.current = context;
      const destination = context.createMediaStreamDestination();
      const originalTrack = context.createMediaElementSource(original);
      const originalGain = context.createGain(); originalGain.gain.value = sourceVolume;
      originalTrack.connect(originalGain); originalGain.connect(destination);
      if (mode !== "couper" && own) {
        const ownGain = context.createGain(); ownGain.gain.value = ownVolume;
        if (gallery) { const ownTrack = context.createMediaElementSource(own); ownTrack.connect(ownGain); }
        else if (stream.current?.getAudioTracks().length) { const ownTrack = context.createMediaStreamSource(new MediaStream(stream.current.getAudioTracks())); ownTrack.connect(ownGain); }
        ownGain.connect(destination);
      }
      const out = target.captureStream(24); output.current = out;
      destination.stream.getAudioTracks().forEach((track) => out.addTrack(track));
      const mediaRecorder = new MediaRecorder(out, { mimeType: mime, videoBitsPerSecond: 2_000_000 });
      recorder.current = mediaRecorder; chunks.current = [];
      mediaRecorder.ondataavailable = (event) => { if (event.data.size) chunks.current.push(event.data); };
      mediaRecorder.onerror = () => { setError("L'enregistrement a été interrompu."); setRecording(false); };
      mediaRecorder.onstop = () => {
        const blob = new Blob(chunks.current, { type: mime });
        output.current?.getTracks().forEach((track) => track.stop()); output.current = null;
        void context.close(); audio.current = null;
        original.pause(); own?.pause();
        stream.current?.getTracks().forEach((track) => track.stop()); stream.current = null;
        if (blob.size) {
          const ext = mime.includes("mp4") ? "mp4" : "webm";
          const file = new File([blob], `remix-panu-${Date.now()}.${ext}`, { type: mime.includes("mp4") ? "video/mp4" : "video/webm" });
          setResult({ file, url: URL.createObjectURL(blob) });
        } else setError("Aucune image n'a été enregistrée.");
      };
      original.currentTime = trim.start;
      if (gallery && own) own.currentTime = 0;
      void context.resume();
      void original.play(); if (mode !== "couper") void own?.play();
      mediaRecorder.start(500); setElapsed(0); setRecording(true); setError(null);
    } catch { setError("Impossible de mixer les vidéos et le son sur ce navigateur. Vérifiez l'accès à la source."); }
  }

  function stopRecording() {
    if (recorder.current && ["recording", "paused"].includes(recorder.current.state)) recorder.current.stop();
    recorder.current = null; setRecording(false);
  }

  async function publishRemix() {
    if (!result || !user) return;
    const id = crypto.randomUUID();
    try {
      await saveDraft({ id, userId: user.id, kind: "video", title: "", text: source ? remixAttribution(source.authorUsername) : "", files: [result.file], updatedAt: Date.now() });
      void navigate({ to: "/creer/video", search: { remix: sourceId, draft: id } });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Brouillon non enregistré."); }
  }

  if (sourceQuery.isPending) return <Loader2 className="mx-auto my-20 size-7 animate-spin text-muted-foreground" />;
  if (!source || source.kind !== "video" || !source.mediaUrl || (!source.allowRemix && source.authorId !== user?.id)) {
    return <p role="alert" className="rounded-2xl border border-border px-4 py-10 text-center text-sm text-muted-foreground">Cette vidéo est introuvable ou son créateur n'autorise pas le remix.</p>;
  }

  if (result) return (
    <div className="space-y-4">
      <video src={result.url} controls playsInline className="max-h-[62dvh] w-full rounded-2xl bg-background object-contain" />
      <p className="flex items-center gap-2 rounded-xl border border-accent/30 bg-accent/10 p-3 text-sm"><CheckCircle2 className="size-5 text-accent" /> Remix enregistré. La source reste attribuée à @{source.authorUsername}.</p>
      <div className="grid grid-cols-2 gap-2">
        <ActionButton variant="outline" onClick={() => { setResult(null); setElapsed(0); }}>Reprendre</ActionButton>
        <ActionButton onClick={() => void publishRemix()}>Modifier et publier</ActionButton>
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    </div>
  );

  const segment = remixSourceSegment(duration, trim.start, trim.end);
  const sourceStats = sourceVideo.current;
  void statsTick;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-xs">
        <Repeat2 className="size-4 shrink-0 text-electric" />
        <span className="min-w-0 flex-1 truncate">{remixAttribution(source.authorUsername)}</span>
        <Link to="/p/$postId" params={{ postId: source.id }} className="shrink-0 font-semibold text-electric">Voir la source</Link>
      </div>

      <div className="relative mx-auto aspect-[9/16] max-h-[58dvh] w-full overflow-hidden rounded-2xl border border-border bg-background">
        <video
          ref={sourceVideo}
          src={source.mediaUrl}
          crossOrigin="anonymous"
          playsInline
          preload="auto"
          className="hidden"
          onLoadedMetadata={(event) => {
            const value = event.currentTarget.duration;
            setDuration(value); setTrim({ start: source.trimStart, end: Math.min(source.trimEnd ?? value, source.trimStart + 15) }); setSourceReady(true);
          }}
          onTimeUpdate={(event) => { if (event.currentTarget.currentTime >= trimRef.current.end) { if (recording) stopRecording(); else { event.currentTarget.pause(); event.currentTarget.currentTime = trimRef.current.start; } } }}
          onError={() => setError("La vidéo source ne peut pas être utilisée pour le remix sur cet appareil.")}
        />
        <video ref={ownVideo} muted playsInline className="hidden" onPlaying={() => setCameraReady(true)} onLoadedData={() => setCameraReady(true)} />
        <canvas ref={canvas} width={WIDTH} height={HEIGHT} className="size-full bg-background" aria-label="Aperçu du remix côte à côte" />
        <button type="button" onClick={togglePreview} aria-label="Lire ou mettre en pause l'aperçu" className="absolute left-3 top-3 flex size-10 items-center justify-center rounded-full bg-media-scrim text-on-media"><Play className="size-5" /></button>
        <button type="button" onClick={() => setStatsOpen(!statsOpen)} aria-label="Stats for nerds" className="absolute right-3 top-3 flex size-10 items-center justify-center rounded-full bg-media-scrim text-on-media"><Info className="size-5" /></button>
        {recording ? <span className="absolute left-1/2 top-4 -translate-x-1/2 rounded-full bg-destructive px-3 py-1 text-xs font-bold text-destructive-foreground">REC · {elapsed.toFixed(1)} s</span> : null}
        {statsOpen ? <dl className="absolute inset-x-3 top-16 max-h-56 overflow-auto rounded-xl bg-media-scrim p-3 font-mono text-[0.6875rem] text-on-media">
          <div className="flex justify-between"><dt>Source</dt><dd>{sourceStats?.videoWidth ?? 0} × {sourceStats?.videoHeight ?? 0}</dd></div>
          <div className="flex justify-between"><dt>Durée</dt><dd>{duration.toFixed(2)} s</dd></div>
          <div className="flex justify-between"><dt>Position</dt><dd>{sourceStats?.currentTime.toFixed(2) ?? "0.00"} s</dd></div>
          <div className="flex justify-between"><dt>État / réseau</dt><dd>{sourceStats?.readyState ?? 0} / {sourceStats?.networkState ?? 0}</dd></div>
          <div className="flex justify-between"><dt>Composition</dt><dd>{WIDTH} × {HEIGHT} · 24 i/s</dd></div>
        </dl> : null}
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">{REMIX_MODES.map((item) => <button key={item} type="button" disabled={recording} onClick={() => chooseMode(item)} className={cn("shrink-0 rounded-full border px-3 py-2 text-xs font-semibold", mode === item ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground")}>{item === "fond-vert" ? "Fond vert" : item === "couper" ? "Couper cette vidéo" : item === "effets" ? "Effets" : item === "composition" ? "Composition" : item === "collab" ? "Collab" : "Audio"}</button>)}</div>

      {mode === "effets" ? <div className="flex gap-2 overflow-x-auto">{FILTERS.map((item) => <button key={item.id} type="button" onClick={() => setFilter(item.id)} className={cn("shrink-0 rounded-lg border px-3 py-2 text-xs", filter === item.id ? "border-primary text-primary" : "border-border")}><Sparkles className="mr-1 inline size-3" />{item.label}</button>)}</div> : null}
      {mode === "fond-vert" ? <p className="text-xs text-muted-foreground">Placez-vous devant un fond vert uniforme : il sera remplacé par la vidéo originale dans l’enregistrement.</p> : null}
      {mode === "couper" ? <p className="flex items-center gap-2 text-xs text-muted-foreground"><Scissors className="size-4" /> Seul l’extrait source choisi sera enregistré, avec son attribution.</p> : null}

      <div className="grid grid-cols-2 gap-3 rounded-xl border border-border p-3 text-xs">
        <label>Début : {trim.start.toFixed(1)} s<input aria-label="Début de l'extrait source" type="range" min={0} max={Math.max(0, duration - 0.5)} step={0.1} value={trim.start} onChange={(event) => { const start = Number(event.target.value); setTrim((current) => ({ start, end: Math.max(start + 0.5, current.end) })); if (sourceVideo.current) sourceVideo.current.currentTime = start; }} className="mt-2 w-full accent-primary" /></label>
        <label>Fin : {trim.end.toFixed(1)} s<input aria-label="Fin de l'extrait source" type="range" min={0.5} max={duration || 0.5} step={0.1} value={trim.end} onChange={(event) => setTrim((current) => ({ ...current, end: Math.max(current.start + 0.5, Number(event.target.value)) }))} className="mt-2 w-full accent-primary" /></label>
        <label><Volume2 className="mr-1 inline size-3" /> Son original<input aria-label="Volume du son original" type="range" min={0} max={1} step={0.05} value={sourceVolume} onChange={(event) => setSourceVolume(Number(event.target.value))} className="mt-2 w-full accent-primary" /></label>
        {mode !== "couper" ? <label><Mic className="mr-1 inline size-3" /> Ma voix / mon son<input aria-label="Volume de ma voix ou de ma vidéo" type="range" min={0} max={1} step={0.05} value={ownVolume} onChange={(event) => setOwnVolume(Number(event.target.value))} className="mt-2 w-full accent-primary" /></label> : null}
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <label className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-full border border-border text-xs font-semibold"><ImageIcon className="size-4" /> Galerie<input type="file" accept="video/mp4,video/webm,video/quicktime,video/ogg,.mp4,.mov,.webm,.m4v" className="hidden" onChange={chooseGallery} disabled={recording || mode === "couper"} /></label>
        <button type="button" aria-label={recording ? "Arrêter l'enregistrement du remix" : "Enregistrer le remix"} disabled={!sourceReady || !segment || (mode !== "couper" && !cameraReady)} onClick={recording ? stopRecording : startRecording} className={cn("size-18 rounded-full border-4 border-foreground shadow-lg disabled:opacity-40", recording ? "bg-destructive" : "bg-live-rose")} />
        {gallery ? <ActionButton variant="outline" className="gap-2 text-xs" onClick={useCamera} disabled={recording}><Camera className="size-4" /> Caméra</ActionButton> : <ActionButton variant="outline" className="gap-2 text-xs" onClick={() => setFacing(facing === "user" ? "environment" : "user")} disabled={recording || mode === "couper"}><RefreshCw className="size-4" /> Retourner</ActionButton>}
      </div>
      {notice ? <p role="status" className="text-center text-xs text-accent">{notice}</p> : null}
      {error ? <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-center text-xs text-destructive">{error}</p> : null}
      {!segment && duration ? <p className="text-center text-xs text-destructive">Choisissez un extrait d’au moins 0,5 seconde.</p> : null}
    </div>
  );
}
