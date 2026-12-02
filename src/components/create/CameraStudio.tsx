import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Image as ImageIcon, Mic, MicOff, Music, Pause, Play, RefreshCw, Sparkles, Timer, X, Zap, ZapOff } from "lucide-react";
import { ActionButton } from "@/components/common/ActionButton";
import { resolveMime, validateImageFile } from "@/lib/media-rules";
import { resolveVideoMime, validateVideoFile, VIDEO_MAX_BYTES } from "@/lib/video-rules";
import { useAuth } from "@/hooks/useAuth";
import { saveDraft } from "@/lib/create-drafts";
import { CAMERA_EFFECTS, cameraFrameSize, cameraFileExtension, recordingCanStop, captureLimitSeconds, chromaAlpha, EFFECT_CATEGORIES, effectsFor, type CameraEffect, type CaptureMode, type EffectCategory } from "@/lib/camera-effects-rules";

type Particle = { x: number; y: number; vy: number; vx: number; size: number; spin: number };
const MODES: { id: CaptureMode; label: string }[] = [{ id: "10min", label: "10 min" }, { id: "60s", label: "60 s" }, { id: "15s", label: "15 s" }, { id: "photo", label: "PHOTO" }, { id: "texte", label: "TEXTE" }];
const GLYPH: Record<string, string> = { coeurs: "❤", roses: "🌹", pigeons: "🕊", etoiles: "✦" };

function drawParticles(ctx: CanvasRenderingContext2D, list: Particle[], glyph: string, w: number, h: number) {
  ctx.save(); ctx.textAlign = "center";
  for (const p of list) {
    p.y += p.vy; p.x += p.vx + Math.sin(p.y / 40) * 0.6; p.spin += 0.02;
    if (p.y > h + 40 || p.y < -60) { p.y = p.vy > 0 ? -30 : h + 30; p.x = Math.random() * w; }
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.sin(p.spin) * 0.4); ctx.font = `${p.size}px system-ui`; ctx.fillStyle = "#ff4d7a"; ctx.fillText(glyph, 0, 0); ctx.restore();
  }
  ctx.restore();
}
function drawFrame(ctx: CanvasRenderingContext2D, frame: NonNullable<CameraEffect["frame"]>, w: number, h: number, t: number) {
  ctx.save();
  if (frame === "polaroid") { ctx.fillStyle = "#fff"; const m = w * 0.05; ctx.fillRect(0, 0, w, m); ctx.fillRect(0, 0, m, h); ctx.fillRect(w - m, 0, m, h); ctx.fillRect(0, h - m * 4, w, m * 4); }
  else if (frame === "lumiere") { const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, w * 0.9); g.addColorStop(0, "rgba(255,230,180,0)"); g.addColorStop(1, `rgba(255,200,120,${0.45 + Math.sin(t / 500) * 0.15})`); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); }
  else { const glyph = frame === "roses" ? "🌹" : "💗"; const s = w / 9; ctx.font = `${s}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (let i = 0; i < 9; i++) { const bob = Math.sin(t / 400 + i) * 4; ctx.fillText(glyph, s * (i + 0.5), s * 0.6 + bob); ctx.fillText(glyph, s * (i + 0.5), h - s * 0.6 - bob); }
    for (let j = 1; j < h / s - 1; j++) { ctx.fillText(glyph, s * 0.5, s * (j + 0.5)); ctx.fillText(glyph, w - s * 0.5, s * (j + 0.5)); } }
  ctx.restore();
}

export function CameraStudio() {
  const { user } = useAuth(); const navigate = useNavigate();
  const video = useRef<HTMLVideoElement>(null); const canvas = useRef<HTMLCanvasElement>(null);
  const bgImage = useRef<HTMLImageElement | HTMLVideoElement | null>(null);
  const work = useRef<HTMLCanvasElement | null>(null);
  const particles = useRef<Particle[]>([]);
  const recorder = useRef<MediaRecorder | null>(null); const chunks = useRef<Blob[]>([]);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<CaptureMode>("15s");
  const [mic, setMic] = useState(true); const [torch, setTorch] = useState(false);
  const [torchOk, setTorchOk] = useState(false); const [zoomRange, setZoomRange] = useState<{ min: number; max: number } | null>(null); const [zoom, setZoom] = useState(1);
  const [timer, setTimer] = useState<0 | 3 | 10>(0); const [countdown, setCountdown] = useState(0);
  const [recording, setRecording] = useState(false); const [paused, setPaused] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const elapsedRef = useRef(0);
  const outputStream = useRef<MediaStream | null>(null);
  const backgroundUrl = useRef<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [ready, setReady] = useState(false); const [elapsed, setElapsed] = useState(0);
  const [panel, setPanel] = useState(false); const [category, setCategory] = useState<EffectCategory>("pour-toi");
  const [effect, setEffect] = useState<CameraEffect | null>(null);
  const [similarity, setSimilarity] = useState(0.6); const [smoothness, setSmoothness] = useState(0.1);
  const [bgName, setBgName] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [result, setResult] = useState<{ blob: Blob; url: string; kind: "image" | "video" } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const effectRef = useRef(effect); effectRef.current = effect;
  const chromaRef = useRef({ similarity, smoothness }); chromaRef.current = { similarity, smoothness };

  useEffect(() => {
    if (result) return;
    let active: MediaStream | null = null; let cancelled = false;
    setError(null); setReady(false); setStream(null);
    const devices = navigator.mediaDevices;
    if (!devices?.getUserMedia) { setError("Ce navigateur ne permet pas d’utiliser la caméra. Ouvrez PANU dans un navigateur compatible avec HTTPS."); return; }
    void devices.getUserMedia({ video: { facingMode: facing, width: { ideal: 720 }, height: { ideal: 1280 } }, audio: true })
      .catch(() => devices.getUserMedia({ video: { facingMode: facing, width: { ideal: 720 }, height: { ideal: 1280 } }, audio: false }))
      .then((s) => {
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
        active = s; setStream(s);
        if (!s.getAudioTracks().length) setNotice("Micro indisponible : la vidéo sera enregistrée sans son.");
        const track = s.getVideoTracks()[0];
        if (track) track.onended = () => { stopRecording(); setReady(false); setError("La caméra a été interrompue. Réessayez pour la rouvrir."); };
        const caps = (track?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean; zoom?: { min: number; max: number } };
        setTorchOk(Boolean(caps.torch)); setZoomRange(caps.zoom ? { min: caps.zoom.min, max: caps.zoom.max } : null); setZoom(caps.zoom?.min ?? 1); setTorch(false);
        if (video.current) { video.current.srcObject = s; void video.current.play().catch(() => setError("L’aperçu caméra ne peut pas démarrer. Réessayez.")); }
      })
      .catch(() => { if (!cancelled) setError("Accès à la caméra refusé ou indisponible. Autorisez la caméra dans les réglages du navigateur, puis réessayez."); });
    return () => { cancelled = true; active?.getTracks().forEach((t) => { t.onended = null; t.stop(); }); };
  }, [facing, retry, Boolean(result)]);

  useEffect(() => () => {
    if (timerRef.current) clearInterval(timerRef.current);
    const r = recorder.current;
    if (r) { r.onstop = null; if (recordingCanStop(r.state)) r.stop(); }
    outputStream.current?.getVideoTracks().forEach((t) => t.stop());
    if (backgroundUrl.current) URL.revokeObjectURL(backgroundUrl.current);
    if (bgImage.current instanceof HTMLVideoElement) { bgImage.current.pause(); bgImage.current.removeAttribute("src"); bgImage.current.load(); }
  }, []);
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);
  useEffect(() => {
    const interrupted = () => {
      if (document.hidden && recorder.current?.state === "recording") {
        recorder.current.pause(); setPaused(true); setNotice("Enregistrement en pause : revenez ici pour reprendre ou arrêter.");
      }
      if (document.hidden && timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; setCountdown(0); }
    };
    document.addEventListener("visibilitychange", interrupted);
    return () => document.removeEventListener("visibilitychange", interrupted);
  }, []);

  useEffect(() => { stream?.getAudioTracks().forEach((t) => { t.enabled = mic; }); }, [mic, stream]);
  function applyConstraint(c: Record<string, unknown>) { void stream?.getVideoTracks()[0]?.applyConstraints({ advanced: [c as MediaTrackConstraintSet] }).catch(() => setNotice("Réglage non pris en charge par cette caméra.")); }

  useEffect(() => {
    const p = effect?.particle; particles.current = [];
    if (!p) return; const w = canvas.current?.width ?? 720; const h = canvas.current?.height ?? 1280;
    particles.current = Array.from({ length: 22 }, () => ({ x: Math.random() * w, y: Math.random() * h, vy: p === "pigeons" ? -(1.5 + Math.random() * 2) : 1.5 + Math.random() * 2.5, vx: p === "pigeons" ? 1 + Math.random() : 0, size: 28 + Math.random() * 36, spin: Math.random() * 6 }));
  }, [effect]);

  useEffect(() => {
    let raf = 0;
    const loop = (t: number) => {
      const v = video.current; const c = canvas.current;
      if (v && c && v.videoWidth) {
        const size = cameraFrameSize(v.videoWidth, v.videoHeight);
        if (c.width !== size.width || c.height !== size.height) { c.width = size.width; c.height = size.height; }
        const ctx = c.getContext("2d", { willReadFrequently: true }); const e = effectRef.current;
        if (ctx) {
          ctx.save(); if (facing === "user") { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
          ctx.filter = e?.filter ?? "none"; ctx.drawImage(v, 0, 0, c.width, c.height); ctx.restore(); ctx.filter = "none";
          if (e?.kind === "chroma") {
            const frame = ctx.getImageData(0, 0, c.width, c.height); const d = frame.data; const { similarity: s, smoothness: m } = chromaRef.current;
            for (let i = 0; i < d.length; i += 4) d[i + 3] = chromaAlpha(d[i] ?? 0, d[i + 1] ?? 0, d[i + 2] ?? 0, s, m);
            work.current ??= document.createElement("canvas"); const wk = work.current; wk.width = c.width; wk.height = c.height;
            wk.getContext("2d")?.putImageData(frame, 0, 0);
            ctx.clearRect(0, 0, c.width, c.height);
            if (bgImage.current) ctx.drawImage(bgImage.current, 0, 0, c.width, c.height); else { ctx.fillStyle = "#111"; ctx.fillRect(0, 0, c.width, c.height); }
            ctx.drawImage(wk, 0, 0);
          }
          if (e?.particle) drawParticles(ctx, particles.current, GLYPH[e.particle] ?? "✦", c.width, c.height);
          if (e?.frame) drawFrame(ctx, e.frame, c.width, c.height, t);
          if (mode === "texte" && text) { ctx.save(); ctx.font = `700 ${Math.round(c.width / 14)}px system-ui`; ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.shadowColor = "#000"; ctx.shadowBlur = 8; ctx.fillText(text, c.width / 2, c.height / 2); ctx.restore(); }
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf);
  }, [facing, mode, text]);

  useEffect(() => {
    if (!recording || paused) return; const start = Date.now(); const previous = elapsedRef.current; const limit = captureLimitSeconds(mode);
    const id = setInterval(() => { const seconds = previous + (Date.now() - start) / 1000; elapsedRef.current = seconds; setElapsed(seconds); if (limit && seconds >= limit) stopRecording(); }, 200);
    return () => clearInterval(id);
  }, [recording, paused]);

  function photo() {
    canvas.current?.toBlob((b) => { if (b) setResult({ blob: b, url: URL.createObjectURL(b), kind: "image" }); else setNotice("Capture impossible."); }, "image/jpeg", 0.95);
  }
  function startRecording() {
    const c = canvas.current; if (!c || !stream || !ready) return;
    if (typeof MediaRecorder === "undefined" || !c.captureStream) { setNotice("Enregistrement indisponible sur ce navigateur."); return; }
    const out = c.captureStream(24); outputStream.current = out; if (mic) stream.getAudioTracks().forEach((t) => out.addTrack(t));
    const mime = ["video/mp4", "video/webm;codecs=vp9,opus", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
    try { const r = new MediaRecorder(out, mime ? { mimeType: mime, videoBitsPerSecond: 2_000_000 } : undefined); chunks.current = [];
      let bytes = 0;
      r.ondataavailable = (ev) => { if (ev.data.size) { chunks.current.push(ev.data); bytes += ev.data.size; if (bytes >= VIDEO_MAX_BYTES && recordingCanStop(r.state)) { setNotice("Limite de taille atteinte. Conservez ce fichier sur votre téléphone ou réduisez sa durée avant publication."); stopRecording(); } } };
      r.onerror = () => { setNotice("L’enregistrement a été interrompu. Vérifiez le fichier avant de le conserver."); stopRecording(); };
      r.onstop = () => { out.getVideoTracks().forEach((t) => t.stop()); const blob = new Blob(chunks.current, { type: r.mimeType || "video/webm" }); if (blob.size) setResult({ blob, url: URL.createObjectURL(blob), kind: "video" }); else setNotice("Aucune vidéo enregistrée."); };
      r.start(1000); recorder.current = r; elapsedRef.current = 0; setElapsed(0); setPaused(false); setRecording(true);
    } catch { out.getVideoTracks().forEach((t) => t.stop()); setNotice("L’enregistrement vidéo n’est pas pris en charge par ce navigateur."); }
  }
  function stopRecording() { const r = recorder.current; if (r && recordingCanStop(r.state)) r.stop(); setRecording(false); setPaused(false); }
  function togglePause() { const r = recorder.current; if (!r) return; if (r.state === "recording") { r.pause(); setPaused(true); } else if (r.state === "paused") { r.resume(); setPaused(false); } }
  function shutter() {
    if (recording) return stopRecording();
    if (!ready || countdown) return;
    if (effect?.kind === "chroma" && !bgName) { setNotice("Importez un fond avant la capture écran vert."); return; }
    const go = () => (mode === "photo" || mode === "texte" ? photo() : startRecording());
    if (!timer) return go();
    let n = timer; setCountdown(n); timerRef.current = setInterval(() => { n -= 1; setCountdown(n); if (n <= 0) { if (timerRef.current) clearInterval(timerRef.current); timerRef.current = null; go(); } }, 1000);
  }
  function pickBackground(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
    const kind = resolveVideoMime(f) ? "video" : "image";
    const problem = kind === "video" ? validateVideoFile(f) : validateImageFile(f);
    if (problem) { setNotice(problem); return; }
    const url = URL.createObjectURL(f);
    const commit = (media: HTMLImageElement | HTMLVideoElement) => {
      if (bgImage.current instanceof HTMLVideoElement) { bgImage.current.pause(); bgImage.current.removeAttribute("src"); bgImage.current.load(); }
      if (backgroundUrl.current) URL.revokeObjectURL(backgroundUrl.current);
      backgroundUrl.current = url; bgImage.current = media; setBgName(f.name); setNotice(null);
    };
    const fail = () => { URL.revokeObjectURL(url); setNotice("Ce fond ne peut pas être lu sur cet appareil."); };
    if (kind === "video") { const v = document.createElement("video"); v.muted = true; v.loop = true; v.playsInline = true; v.onloadeddata = () => { void v.play().then(() => commit(v)).catch(fail); }; v.onerror = fail; v.src = url; }
    else { const i = new Image(); i.onload = () => commit(i); i.onerror = fail; i.src = url; }
  }
  async function toEditor(blob: Blob, kind: "image" | "video", nameHint?: string) {
    if (!user) return; const id = crypto.randomUUID(); const ext = cameraFileExtension(blob.type);
    const file = new File([blob], nameHint ?? `panu-${Date.now()}.${ext}`, { type: blob.type });
    try { await saveDraft({ id, userId: user.id, kind: kind === "image" ? "photos" : "video", title: "", text: "", files: [file], updatedAt: Date.now() });
      if (kind === "image") void navigate({ to: "/creer/publication", search: { type: "photos", draft: id } }); else void navigate({ to: "/creer/video", search: { draft: id } });
    } catch (e) { setNotice(e instanceof Error ? e.message : "Brouillon non enregistré."); }
  }
  function fromGallery(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
    const mime = resolveVideoMime(f) ?? resolveMime(f); const kind = mime.startsWith("video/") ? "video" : "image";
    const problem = kind === "video" ? validateVideoFile(f) : validateImageFile(f);
    if (problem) { setNotice(problem); return; }
    const probe = kind === "video" ? document.createElement("video") : new Image(); const url = URL.createObjectURL(f);
    const cleanup = () => { URL.revokeObjectURL(url); probe.removeAttribute("src"); };
    const success = () => { cleanup(); void toEditor(new File([f], f.name, { type: mime }), kind, f.name); };
    probe.onerror = () => { cleanup(); setNotice("Format reconnu mais illisible sur cet appareil. Essayez JPG, PNG ou MP4."); };
    if (probe instanceof HTMLVideoElement) probe.onloadeddata = success; else probe.onload = success;
    probe.src = url;
  }
  function download() {
    if (!result) return;
    const a = document.createElement("a"); a.href = result.url; a.download = `panu-${Date.now()}.${cameraFileExtension(result.blob.type)}`;
    document.body.appendChild(a); a.click(); a.remove();
    setNotice("Téléchargement demandé. Vérifiez les fichiers de votre téléphone : PANU ne peut pas confirmer leur sauvegarde.");
  }
  async function share() {
    if (!result) return;
    const file = new File([result.blob], `panu.${cameraFileExtension(result.blob.type)}`, { type: result.blob.type });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: "Ma création PANU" }); }
      catch (e) { if (!(e instanceof DOMException && e.name === "AbortError")) setNotice("Partage impossible sur cet appareil. Téléchargez le fichier pour le partager."); }
    } else setNotice("Partage de fichiers non pris en charge : enregistrez puis partagez depuis votre galerie.");
  }

  const btn = "shrink-0 p-0 flex size-10 items-center justify-center rounded-full bg-media-scrim text-on-media backdrop-blur-sm";
  if (result) return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <div className="relative min-h-0 flex-1">{result.kind === "image" ? <img src={result.url} alt="Aperçu de la capture" className="size-full object-contain" /> : <video src={result.url} onError={() => setNotice("La vidéo enregistrée ne peut pas être relue sur cet appareil. Vérifiez le format téléchargé.")} controls playsInline className="size-full object-contain" />}</div>
      {notice ? <p className="px-4 py-2 text-center text-sm text-muted-foreground">{notice}</p> : null}
      <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-4">
        <ActionButton variant="ghost" className="h-auto min-h-12 whitespace-normal rounded-lg border border-border px-3 py-3 text-sm font-semibold" onClick={() => { setNotice(null); setResult(null); }}>Reprendre</ActionButton>
        <ActionButton variant="ghost" className="h-auto min-h-12 whitespace-normal rounded-lg border border-border px-3 py-3 text-sm font-semibold" onClick={download}>Enregistrer sur le téléphone</ActionButton>
        <ActionButton variant="ghost" className="h-auto min-h-12 whitespace-normal rounded-lg border border-border px-3 py-3 text-sm font-semibold" onClick={() => void share()}>Partager (WhatsApp, Facebook…)</ActionButton>
        <ActionButton variant="ghost" className="h-auto min-h-12 whitespace-normal rounded-lg bg-primary px-3 py-3 text-sm font-semibold text-primary-foreground" onClick={() => void toEditor(result.blob, result.kind)}>Modifier et publier</ActionButton>
      </div>
    </div>
  );
  return (
    <div className="fixed inset-0 z-50 bg-background">
      <video ref={video} muted playsInline className="hidden" onPlaying={() => setReady(true)} />
      <canvas ref={canvas} className="absolute inset-0 size-full object-cover" aria-label="Aperçu caméra en direct" />
      {error ? <div className="absolute inset-x-6 top-1/3 rounded-lg bg-background/80 p-4 text-center text-sm"><p role="alert">{error}</p><ActionButton variant="outline" className="mt-3" onClick={() => setRetry(retry + 1)}>Réessayer</ActionButton></div> : null}
      {countdown > 0 ? <p className="absolute inset-0 flex items-center justify-center text-7xl font-bold">{countdown}</p> : null}
      <div className="absolute inset-x-0 top-0 flex items-center justify-between p-4">
        <ActionButton variant="ghost" className={btn} aria-label="Fermer la caméra" onClick={() => { if (recording) stopRecording(); else if (!countdown) void navigate({ to: "/creer" }); }}><X className="size-5" /></ActionButton>
        <ActionButton variant="ghost" className="flex items-center gap-2 rounded-full bg-background/50 px-4 py-2 text-sm font-semibold backdrop-blur-sm" disabled={recording || countdown > 0} onClick={() => void navigate({ to: "/creer/video", search: { audio: true } })}><Music className="size-4" /> Ajouter un son</ActionButton>
        {recording ? <span className="rounded-full bg-destructive px-3 py-1 text-sm font-semibold text-destructive-foreground">{Math.floor(elapsed)} s</span> : <span className="size-10" />}
      </div>
      <div className="absolute right-3 top-20 flex flex-col gap-3">
        <ActionButton variant="ghost" className={btn} aria-label="Retourner la caméra" onClick={() => setFacing(facing === "user" ? "environment" : "user")} disabled={recording || countdown > 0}><RefreshCw className="size-5" /></ActionButton>
        {torchOk ? <ActionButton variant="ghost" className={btn} aria-label={torch ? "Éteindre le flash" : "Allumer le flash"} onClick={() => { applyConstraint({ torch: !torch }); setTorch(!torch); }}>{torch ? <Zap className="size-5" /> : <ZapOff className="size-5" />}</ActionButton> : null}
        <ActionButton variant="ghost" className={btn} aria-label={`Minuterie ${timer ? `${timer} s` : "désactivée"}`} disabled={recording || countdown > 0} onClick={() => setTimer(timer === 0 ? 3 : timer === 3 ? 10 : 0)}><Timer className="size-5" />{timer ? <span className="absolute -mr-8 text-[10px] font-bold">{timer}</span> : null}</ActionButton>
        <ActionButton variant="ghost" className={btn} aria-label={mic ? "Couper le micro" : "Activer le micro"} onClick={() => setMic(!mic)}>{mic ? <Mic className="size-5" /> : <MicOff className="size-5" />}</ActionButton>
        <ActionButton variant="ghost" className={btn} aria-label="Effets et filtres" onClick={() => setPanel(!panel)}><Sparkles className="size-5" /></ActionButton>
      </div>
      {zoomRange ? <input aria-label="Zoom" type="range" min={zoomRange.min} max={zoomRange.max} step={0.1} value={zoom} onChange={(e) => { const z = Number(e.target.value); setZoom(z); applyConstraint({ zoom: z }); }} className="absolute bottom-52 left-1/2 w-48 -translate-x-1/2" /> : null}
      {mode === "texte" ? <input aria-label="Texte à afficher" maxLength={80} value={text} onChange={(e) => setText(e.target.value)} placeholder="Écrivez votre texte…" className="absolute inset-x-8 top-1/4 rounded-lg bg-background/60 p-3 text-center" /> : null}
      {effect?.kind === "chroma" ? (
        <div className="absolute inset-x-4 top-20 mr-14 space-y-2 rounded-lg bg-background/70 p-3 text-xs backdrop-blur-sm">
          <label className="block font-semibold">Fond : {bgName ?? "aucun"} <input type="file" accept="image/*,video/*" onChange={pickBackground} className="mt-1 block w-full text-xs" /></label>
          <label className="block">Intensité <input type="range" min={0.3} max={0.95} step={0.01} value={similarity} onChange={(e) => setSimilarity(Number(e.target.value))} className="w-full" /></label>
          <label className="block">Contours <input type="range" min={0.01} max={0.3} step={0.01} value={smoothness} onChange={(e) => setSmoothness(Number(e.target.value))} className="w-full" /></label>
        </div>
      ) : null}
      {panel ? (
        <div className="absolute inset-x-0 bottom-0 z-10 max-h-[45%] overflow-y-auto rounded-t-2xl bg-background/95 p-3">
          <div className="flex gap-2 overflow-x-auto pb-2">{EFFECT_CATEGORIES.map((c) => <ActionButton variant="ghost" key={c.id} onClick={() => setCategory(c.id)} className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${category === c.id ? "bg-primary text-primary-foreground" : "bg-muted"}`}>{c.label}</ActionButton>)}</div>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            <ActionButton variant="ghost" onClick={() => setEffect(null)} className={`rounded-lg border p-2 text-xs ${!effect ? "border-primary" : "border-border"}`}>Aucun</ActionButton>
            {effectsFor(category).map((e) => <ActionButton variant="ghost" key={e.id} onClick={() => setEffect(effect?.id === e.id ? null : e)} aria-pressed={effect?.id === e.id} className={`h-auto min-h-20 whitespace-normal flex flex-col items-center gap-1 rounded-lg border p-2 text-xs ${effect?.id === e.id ? "border-primary" : "border-border"}`}>
              <span className="flex size-10 items-center justify-center rounded-md bg-muted text-lg" >{e.particle ? GLYPH[e.particle] : e.frame === "roses" ? "🌹" : e.frame === "coeurs" ? "💗" : e.kind === "chroma" ? "🟩" : e.frame ? "▢" : ""}</span>{e.label}</ActionButton>)}
          </div>
          {effectsFor(category).length === 0 ? <p className="py-3 text-center text-xs text-muted-foreground">{category === "accessoires" ? "Les accessoires qui suivent le visage arrivent avec la détection faciale (prochaine étape)." : "Les effets IA arrivent dans une prochaine étape ; utilisez le Studio IA en attendant."}</p> : null}
          <ActionButton variant="ghost" className="mt-3 w-full rounded-lg border border-border py-2 text-sm" onClick={() => setPanel(false)}>Fermer</ActionButton>
        </div>
      ) : null}
      <div className="absolute inset-x-0 bottom-0 space-y-4 bg-media-scrim pb-6 pt-3 text-on-media">
        {recording ? <ActionButton variant="outline" className="mx-auto flex gap-2" onClick={togglePause} aria-label={paused ? "Reprendre l’enregistrement" : "Mettre en pause"}>{paused ? <Play className="size-4" /> : <Pause className="size-4" />}{paused ? "Reprendre" : "Pause"}</ActionButton> : null}
        <div className="flex items-center justify-around px-6">
          <label className="flex cursor-pointer flex-col items-center gap-1 text-xs"><span className={btn}><ImageIcon className="size-5" /></span>Galerie<input type="file" accept="image/*,video/*" className="hidden" onChange={fromGallery} /></label>
          <ActionButton variant="ghost" aria-label={recording ? "Arrêter l’enregistrement" : mode === "photo" || mode === "texte" ? "Prendre une photo" : "Démarrer l’enregistrement"} onClick={shutter} disabled={!stream || !ready || countdown > 0} className={`size-20 rounded-full border-4 border-foreground ${recording ? "bg-destructive" : mode === "photo" || mode === "texte" ? "bg-foreground" : "bg-destructive/80"}`} />
          <ActionButton variant="ghost" className="h-auto flex flex-col items-center gap-1 px-2 text-xs" onClick={() => setPanel(true)}><span className={btn}><Sparkles className="size-5" /></span>Effets</ActionButton>
        </div>
        <div className="flex justify-center gap-4 text-xs font-semibold">{MODES.map((m) => <ActionButton variant="ghost" key={m.id} disabled={recording || countdown > 0} onClick={() => setMode(m.id)} className={`px-2 ${mode === m.id ? "text-foreground" : "text-muted-foreground"}`}>{m.label}</ActionButton>)}</div>
        {notice ? <p className="text-center text-xs">{notice}</p> : null}
      </div>
    </div>
  );
}
export { CAMERA_EFFECTS };
