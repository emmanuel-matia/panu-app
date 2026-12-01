import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Image as ImageIcon, Mic, MicOff, Music, RefreshCw, Sparkles, Timer, X, Zap, ZapOff } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { saveDraft } from "@/lib/create-drafts";
import { CAMERA_EFFECTS, captureLimitSeconds, chromaAlpha, EFFECT_CATEGORIES, effectsFor, type CameraEffect, type CaptureMode, type EffectCategory } from "@/lib/camera-effects-rules";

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
  const [recording, setRecording] = useState(false); const [elapsed, setElapsed] = useState(0);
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
    let active: MediaStream | null = null; let cancelled = false; setError(null);
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: facing, width: { ideal: 1080 }, height: { ideal: 1920 } }, audio: true })
      .catch(() => navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: false }))
      .then((s) => { if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; } active = s; setStream(s);
        const track = s.getVideoTracks()[0]; const caps = (track?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean; zoom?: { min: number; max: number } };
        setTorchOk(Boolean(caps.torch)); setZoomRange(caps.zoom ? { min: caps.zoom.min, max: caps.zoom.max } : null); setZoom(caps.zoom?.min ?? 1); setTorch(false);
        if (video.current) { video.current.srcObject = s; void video.current.play(); } })
      .catch(() => setError("Accès à la caméra refusé ou indisponible. Autorisez la caméra et le micro dans les réglages du navigateur."));
    if (!navigator.mediaDevices) setError("Ce navigateur ne permet pas d’utiliser la caméra.");
    return () => { cancelled = true; active?.getTracks().forEach((t) => t.stop()); };
  }, [facing]);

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
        if (c.width !== v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; }
        const ctx = c.getContext("2d", { willReadFrequently: true }); const e = effectRef.current;
        if (ctx) {
          ctx.save(); if (facing === "user") { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
          ctx.filter = e?.filter ?? "none"; ctx.drawImage(v, 0, 0, c.width, c.height); ctx.restore(); ctx.filter = "none";
          if (e?.kind === "chroma") {
            const frame = ctx.getImageData(0, 0, c.width, c.height); const d = frame.data; const { similarity: s, smoothness: m } = chromaRef.current;
            for (let i = 0; i < d.length; i += 4) d[i + 3] = chromaAlpha(d[i]!, d[i + 1]!, d[i + 2]!, s, m);
            work.current ??= document.createElement("canvas"); const wk = work.current; wk.width = c.width; wk.height = c.height;
            wk.getContext("2d")?.putImageData(frame, 0, 0);
            ctx.clearRect(0, 0, c.width, c.height);
            if (bgImage.current) ctx.drawImage(bgImage.current, 0, 0, c.width, c.height); else { ctx.fillStyle = "#111"; ctx.fillRect(0, 0, c.width, c.height); }
            ctx.drawImage(wk, 0, 0);
          }
          if (e?.particle) drawParticles(ctx, particles.current, GLYPH[e.particle]!, c.width, c.height);
          if (e?.frame) drawFrame(ctx, e.frame, c.width, c.height, t);
          if (mode === "texte" && text) { ctx.save(); ctx.font = `700 ${Math.round(c.width / 14)}px system-ui`; ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.shadowColor = "#000"; ctx.shadowBlur = 8; ctx.fillText(text, c.width / 2, c.height / 2); ctx.restore(); }
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf);
  }, [facing, mode, text]);

  useEffect(() => {
    if (!recording) return; const start = Date.now(); const limit = captureLimitSeconds(mode);
    const id = setInterval(() => { const s = (Date.now() - start) / 1000; setElapsed(s); if (limit && s >= limit) stopRecording(); }, 200);
    return () => clearInterval(id);
  }, [recording]);

  function photo() {
    canvas.current?.toBlob((b) => { if (b) setResult({ blob: b, url: URL.createObjectURL(b), kind: "image" }); else setNotice("Capture impossible."); }, "image/jpeg", 0.95);
  }
  function startRecording() {
    const c = canvas.current; if (!c || !stream) return;
    const out = c.captureStream(30); if (mic) stream.getAudioTracks().forEach((t) => out.addTrack(t));
    const mime = ["video/mp4", "video/webm;codecs=vp9,opus", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
    try { const r = new MediaRecorder(out, mime ? { mimeType: mime, videoBitsPerSecond: 6_000_000 } : undefined); chunks.current = [];
      r.ondataavailable = (ev) => { if (ev.data.size) chunks.current.push(ev.data); };
      r.onstop = () => { const blob = new Blob(chunks.current, { type: r.mimeType || "video/webm" }); if (blob.size) setResult({ blob, url: URL.createObjectURL(blob), kind: "video" }); else setNotice("Aucune vidéo enregistrée."); };
      r.start(1000); recorder.current = r; setElapsed(0); setRecording(true);
    } catch { setNotice("L’enregistrement vidéo n’est pas pris en charge par ce navigateur."); }
  }
  function stopRecording() { recorder.current?.state === "recording" && recorder.current.stop(); setRecording(false); }
  function shutter() {
    if (recording) return stopRecording();
    const go = () => (mode === "photo" || mode === "texte" ? photo() : startRecording());
    if (!timer) return go();
    let n = timer; setCountdown(n); const id = setInterval(() => { n -= 1; setCountdown(n); if (n <= 0) { clearInterval(id); go(); } }, 1000);
  }
  function pickBackground(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; const url = URL.createObjectURL(f);
    if (f.type.startsWith("video/")) { const v = document.createElement("video"); v.src = url; v.muted = true; v.loop = true; v.playsInline = true; void v.play(); bgImage.current = v; }
    else { const i = new Image(); i.src = url; bgImage.current = i; }
    setBgName(f.name);
  }
  async function toEditor(blob: Blob, kind: "image" | "video", nameHint?: string) {
    if (!user) return; const id = crypto.randomUUID(); const ext = kind === "image" ? "jpg" : blob.type.includes("mp4") ? "mp4" : "webm";
    const file = new File([blob], nameHint ?? `panu-${Date.now()}.${ext}`, { type: blob.type });
    try { await saveDraft({ id, userId: user.id, kind: kind === "image" ? "photos" : "video", title: "", text: "", files: [file], updatedAt: Date.now() });
      if (kind === "image") void navigate({ to: "/creer/publication", search: { type: "photos", draft: id } }); else void navigate({ to: "/creer/video", search: { draft: id } });
    } catch (e) { setNotice(e instanceof Error ? e.message : "Brouillon non enregistré."); }
  }
  function fromGallery(e: ChangeEvent<HTMLInputElement>) { const f = e.target.files?.[0]; e.target.value = ""; if (f) void toEditor(f, f.type.startsWith("video/") ? "video" : "image", f.name); }
  function download() { if (!result) return; const a = document.createElement("a"); a.href = result.url; a.download = `panu-${Date.now()}.${result.kind === "image" ? "jpg" : result.blob.type.includes("mp4") ? "mp4" : "webm"}`; document.body.appendChild(a); a.click(); a.remove(); }
  async function share() { if (!result) return; const file = new File([result.blob], result.kind === "image" ? "panu.jpg" : "panu.mp4", { type: result.blob.type });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: "Ma création PANU" }); } catch { /* annulé */ } } else setNotice("Partage de fichiers non pris en charge : enregistrez puis partagez depuis votre galerie."); }

  const btn = "flex size-10 items-center justify-center rounded-full bg-background/50 text-foreground backdrop-blur-sm";
  if (result) return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <div className="relative min-h-0 flex-1">{result.kind === "image" ? <img src={result.url} alt="Aperçu de la capture" className="size-full object-contain" /> : <video src={result.url} controls playsInline className="size-full object-contain" />}</div>
      {notice ? <p className="px-4 py-2 text-center text-sm text-muted-foreground">{notice}</p> : null}
      <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-4">
        <button className="rounded-lg border border-border py-3 text-sm font-semibold" onClick={() => { URL.revokeObjectURL(result.url); setResult(null); }}>Reprendre</button>
        <button className="rounded-lg border border-border py-3 text-sm font-semibold" onClick={download}>Enregistrer sur le téléphone</button>
        <button className="rounded-lg border border-border py-3 text-sm font-semibold" onClick={() => void share()}>Partager (WhatsApp, Facebook…)</button>
        <button className="rounded-lg bg-primary py-3 text-sm font-semibold text-primary-foreground" onClick={() => void toEditor(result.blob, result.kind)}>Modifier et publier</button>
      </div>
    </div>
  );
  return (
    <div className="fixed inset-0 z-50 bg-background">
      <video ref={video} muted playsInline className="hidden" />
      <canvas ref={canvas} className="absolute inset-0 size-full object-cover" aria-label="Aperçu caméra en direct" />
      {error ? <p className="absolute inset-x-6 top-1/3 rounded-lg bg-background/80 p-4 text-center text-sm">{error}</p> : null}
      {countdown > 0 ? <p className="absolute inset-0 flex items-center justify-center text-7xl font-bold">{countdown}</p> : null}
      <div className="absolute inset-x-0 top-0 flex items-center justify-between p-4">
        <button className={btn} aria-label="Fermer la caméra" onClick={() => void navigate({ to: "/creer" })}><X className="size-5" /></button>
        <button className="flex items-center gap-2 rounded-full bg-background/50 px-4 py-2 text-sm font-semibold backdrop-blur-sm" onClick={() => void navigate({ to: "/creer/video", search: { audio: true } })}><Music className="size-4" /> Ajouter un son</button>
        {recording ? <span className="rounded-full bg-destructive px-3 py-1 text-sm font-semibold text-destructive-foreground">{Math.floor(elapsed)} s</span> : <span className="size-10" />}
      </div>
      <div className="absolute right-3 top-20 flex flex-col gap-3">
        <button className={btn} aria-label="Retourner la caméra" onClick={() => setFacing(facing === "user" ? "environment" : "user")} disabled={recording}><RefreshCw className="size-5" /></button>
        {torchOk ? <button className={btn} aria-label={torch ? "Éteindre le flash" : "Allumer le flash"} onClick={() => { applyConstraint({ torch: !torch }); setTorch(!torch); }}>{torch ? <Zap className="size-5" /> : <ZapOff className="size-5" />}</button> : null}
        <button className={btn} aria-label={`Minuterie ${timer ? `${timer} s` : "désactivée"}`} onClick={() => setTimer(timer === 0 ? 3 : timer === 3 ? 10 : 0)}><Timer className="size-5" />{timer ? <span className="absolute -mr-8 text-[10px] font-bold">{timer}</span> : null}</button>
        <button className={btn} aria-label={mic ? "Couper le micro" : "Activer le micro"} onClick={() => setMic(!mic)}>{mic ? <Mic className="size-5" /> : <MicOff className="size-5" />}</button>
        <button className={btn} aria-label="Effets et filtres" onClick={() => setPanel(!panel)}><Sparkles className="size-5" /></button>
      </div>
      {zoomRange ? <input aria-label="Zoom" type="range" min={zoomRange.min} max={zoomRange.max} step={0.1} value={zoom} onChange={(e) => { const z = Number(e.target.value); setZoom(z); applyConstraint({ zoom: z }); }} className="absolute bottom-52 left-1/2 w-48 -translate-x-1/2" /> : null}
      {mode === "texte" ? <input aria-label="Texte à afficher" value={text} onChange={(e) => setText(e.target.value)} placeholder="Écrivez votre texte…" className="absolute inset-x-8 top-1/4 rounded-lg bg-background/60 p-3 text-center" /> : null}
      {effect?.kind === "chroma" ? (
        <div className="absolute inset-x-4 top-20 mr-14 space-y-2 rounded-lg bg-background/70 p-3 text-xs backdrop-blur-sm">
          <label className="block font-semibold">Fond : {bgName ?? "aucun"} <input type="file" accept="image/*,video/*" onChange={pickBackground} className="mt-1 block w-full text-xs" /></label>
          <label className="block">Intensité <input type="range" min={0.3} max={0.95} step={0.01} value={similarity} onChange={(e) => setSimilarity(Number(e.target.value))} className="w-full" /></label>
          <label className="block">Contours <input type="range" min={0.01} max={0.3} step={0.01} value={smoothness} onChange={(e) => setSmoothness(Number(e.target.value))} className="w-full" /></label>
        </div>
      ) : null}
      {panel ? (
        <div className="absolute inset-x-0 bottom-0 z-10 max-h-[45%] overflow-y-auto rounded-t-2xl bg-background/95 p-3">
          <div className="flex gap-2 overflow-x-auto pb-2">{EFFECT_CATEGORIES.map((c) => <button key={c.id} onClick={() => setCategory(c.id)} className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${category === c.id ? "bg-primary text-primary-foreground" : "bg-muted"}`}>{c.label}</button>)}</div>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            <button onClick={() => setEffect(null)} className={`rounded-lg border p-2 text-xs ${!effect ? "border-primary" : "border-border"}`}>Aucun</button>
            {effectsFor(category).map((e) => <button key={e.id} onClick={() => setEffect(effect?.id === e.id ? null : e)} aria-pressed={effect?.id === e.id} className={`flex flex-col items-center gap-1 rounded-lg border p-2 text-xs ${effect?.id === e.id ? "border-primary" : "border-border"}`}>
              <span className="flex size-10 items-center justify-center rounded-md bg-muted text-lg" style={e.filter ? { filter: e.filter, background: "linear-gradient(135deg,#e8a,#58f)" } : undefined}>{e.particle ? GLYPH[e.particle] : e.frame === "roses" ? "🌹" : e.frame === "coeurs" ? "💗" : e.kind === "chroma" ? "🟩" : e.frame ? "▢" : ""}</span>{e.label}</button>)}
          </div>
          {effectsFor(category).length === 0 ? <p className="py-3 text-center text-xs text-muted-foreground">{category === "accessoires" ? "Les accessoires qui suivent le visage arrivent avec la détection faciale (prochaine étape)." : "Les effets IA arrivent dans une prochaine étape ; utilisez le Studio IA en attendant."}</p> : null}
          <button className="mt-3 w-full rounded-lg border border-border py-2 text-sm" onClick={() => setPanel(false)}>Fermer</button>
        </div>
      ) : null}
      <div className="absolute inset-x-0 bottom-0 space-y-4 pb-6">
        <div className="flex items-center justify-around px-6">
          <label className="flex cursor-pointer flex-col items-center gap-1 text-xs"><span className={btn}><ImageIcon className="size-5" /></span>Galerie<input type="file" accept="image/*,video/*" className="hidden" onChange={fromGallery} /></label>
          <button aria-label={recording ? "Arrêter l’enregistrement" : mode === "photo" || mode === "texte" ? "Prendre une photo" : "Démarrer l’enregistrement"} onClick={shutter} disabled={!stream} className={`size-20 rounded-full border-4 border-foreground ${recording ? "bg-destructive" : mode === "photo" || mode === "texte" ? "bg-foreground" : "bg-destructive/80"}`} />
          <button className="flex flex-col items-center gap-1 text-xs" onClick={() => setPanel(true)}><span className={btn}><Sparkles className="size-5" /></span>Effets</button>
        </div>
        <div className="flex justify-center gap-4 text-xs font-semibold">{MODES.map((m) => <button key={m.id} disabled={recording} onClick={() => setMode(m.id)} className={mode === m.id ? "text-foreground" : "text-muted-foreground"}>{m.label}</button>)}</div>
        {notice ? <p className="text-center text-xs">{notice}</p> : null}
      </div>
    </div>
  );
}
export { CAMERA_EFFECTS };
