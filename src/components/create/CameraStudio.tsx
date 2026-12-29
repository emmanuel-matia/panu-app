import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Image as ImageIcon, Mic, MicOff, Music, Pause, Play, RefreshCw, Sparkles, Timer, X, Zap, ZapOff } from "lucide-react";
import { saveWithNotice } from "@/lib/download-file";
import { ActionButton } from "@/components/common/ActionButton";
import { resolveMime, validateImageFile } from "@/lib/media-rules";
import { resolveVideoMime, validateVideoFile, VIDEO_MAX_BYTES } from "@/lib/video-rules";
import { useAuth } from "@/hooks/useAuth";
import { saveDraft } from "@/lib/create-drafts";
import { CAMERA_EFFECTS, cameraFrameSize, cameraFileExtension, recordingCanStop, captureLimitSeconds, chromaAlpha, facePose, toCanvas, EFFECT_CATEGORIES, effectsFor, type CameraEffect, type CaptureMode, type EffectCategory } from "@/lib/camera-effects-rules";

import { loadFaceTracker } from "@/lib/face-tracker";
import { FX_BY_ID, fxNeeds, STUDIO_FAV_KEY } from "@/lib/fx-library";
import { drawFx } from "@/lib/fx-render";
import { fxTracker } from "@/lib/fx-tracker";
import { handToStudio } from "@/lib/studio-handoff";
import { FxLibrary } from "./studio/FxLibrary";
import type { FaceLandmarker, NormalizedLandmark } from "@mediapipe/tasks-vision";

const LIPS = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
function drawFace(ctx: CanvasRenderingContext2D, kind: string, lm: NormalizedLandmark[], w: number, h: number, mirrored: boolean) {
  const P = (i: number) => toCanvas(lm[i] ?? { x: 0, y: 0 }, w, h, mirrored);
  const a = P(33), b = P(263); const { cx, cy, span, angle } = facePose(a.x < b.x ? a : b, a.x < b.x ? b : a);
  ctx.save();
  if (kind === "rouge-levres") { ctx.globalCompositeOperation = "multiply"; ctx.fillStyle = "rgba(200,20,60,0.55)"; ctx.beginPath(); LIPS.forEach((i, k) => { const p = P(i); if (k) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }); ctx.closePath(); ctx.fill(); ctx.restore(); return; }
  if (kind === "blush") { for (const i of [50, 280]) { const p = P(i); const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, span * 0.35); g.addColorStop(0, "rgba(255,90,120,0.45)"); g.addColorStop(1, "rgba(255,90,120,0)"); ctx.fillStyle = g; ctx.fillRect(p.x - span, p.y - span, span * 2, span * 2); } ctx.restore(); return; }
  ctx.translate(cx, cy); ctx.rotate(angle);
  if (kind === "lunettes") {
    ctx.lineWidth = span * 0.06; ctx.strokeStyle = "#111"; ctx.fillStyle = "rgba(20,20,40,0.55)";
    for (const x of [-span / 2, span / 2]) { ctx.beginPath(); ctx.ellipse(x, 0, span * 0.32, span * 0.24, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(-span * 0.18, -span * 0.04); ctx.quadraticCurveTo(0, -span * 0.12, span * 0.18, -span * 0.04); ctx.stroke();
  } else if (kind === "couronne" || kind === "oreilles-chat") {
    const top = -span * 1.15;
    if (kind === "couronne") {
      const g = ctx.createLinearGradient(0, top - span * 0.5, 0, top); g.addColorStop(0, "#ffe680"); g.addColorStop(1, "#d4a017"); ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(-span * 0.7, top); [-0.7, -0.35, 0, 0.35, 0.7].forEach((x, i) => { ctx.lineTo(span * (x - 0.17), top - span * 0.2); ctx.lineTo(span * x, top - span * (i % 2 ? 0.45 : 0.6)); }); ctx.lineTo(span * 0.7, top); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#c0154a"; ctx.beginPath(); ctx.arc(0, top - span * 0.15, span * 0.07, 0, Math.PI * 2); ctx.fill();
    } else {
      for (const s of [-1, 1]) { ctx.fillStyle = "#3a2a22"; ctx.beginPath(); ctx.moveTo(s * span * 0.25, top + span * 0.15); ctx.lineTo(s * span * 0.65, top - span * 0.55); ctx.lineTo(s * span * 0.85, top + span * 0.2); ctx.closePath(); ctx.fill(); ctx.fillStyle = "#f6a5b8"; ctx.beginPath(); ctx.moveTo(s * span * 0.38, top + span * 0.1); ctx.lineTo(s * span * 0.63, top - span * 0.35); ctx.lineTo(s * span * 0.75, top + span * 0.12); ctx.closePath(); ctx.fill(); }
    }
  } else if (kind === "moustache") {
    const m = P(164); ctx.rotate(-angle); ctx.translate(m.x - cx, m.y - cy); ctx.rotate(angle); ctx.fillStyle = "#1b120c";
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(s * span * 0.25, -span * 0.12, s * span * 0.5, span * 0.05, s * span * 0.62, -span * 0.08); ctx.bezierCurveTo(s * span * 0.45, span * 0.18, s * span * 0.2, span * 0.12, 0, span * 0.05); ctx.fill(); }
  }
  ctx.restore();
}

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
  const tracker = useRef<FaceLandmarker | null>(null); const lastFace = useRef<NormalizedLandmark[] | null>(null);
  const [faceState, setFaceState] = useState<"off" | "loading" | "ready" | "error">("off");
  useEffect(() => {
    if (effect?.kind !== "face" || tracker.current) return;
    setFaceState("loading");
    loadFaceTracker().then((t) => { tracker.current = t; setFaceState("ready"); }).catch(() => setFaceState("error"));
  }, [effect]);
  // Bibliothèque d'effets PANU (la même que celle du Studio de montage), dessinée en direct sur l'image de la caméra.
  const [fx, setFx] = useState<string | null>(null); const [fxAmount, setFxAmount] = useState(1);
  const [fxState, setFxState] = useState<"pret" | "chargement" | "erreur">("pret"); const [fxSeen, setFxSeen] = useState(true);
  const [tab, setTab] = useState<"bibliotheque" | "camera">("bibliotheque");
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set());
  const fxRef = useRef<{ id: string; amount: number } | null>(null); fxRef.current = fx ? { id: fx, amount: fxAmount } : null;
  const fxMiss = useRef(0);
  const fxDef = fx ? FX_BY_ID.get(fx) ?? null : null;
  useEffect(() => {
    try { const raw: unknown = JSON.parse(localStorage.getItem(STUDIO_FAV_KEY) ?? "[]"); if (Array.isArray(raw)) setFavorites(new Set(raw.filter((v): v is string => typeof v === "string"))); } catch { /* favoris illisibles */ }
  }, []);
  useEffect(() => {
    fxMiss.current = 0; setFxSeen(true);
    const needs = fxNeeds(fx ? [fx] : []);
    if (!needs.corps && !needs.visage) { setFxState("pret"); return; }
    if (fxTracker.ready(needs)) { setFxState("pret"); return; }
    let on = true; setFxState("chargement");
    void fxTracker.ensure(needs).then((ok) => { if (on) setFxState(ok ? "pret" : "erreur"); });
    return () => { on = false; };
  }, [fx]);
  function toggleFavorite(id: string) {
    setFavorites((old) => { const next = new Set(old); const key = `lib:${id}`; if (next.has(key)) next.delete(key); else next.add(key); localStorage.setItem(STUDIO_FAV_KEY, JSON.stringify([...next])); return next; });
  }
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
          if (e?.face && tracker.current) {
            try { const r = tracker.current.detectForVideo(v, performance.now()); lastFace.current = r.faceLandmarks[0] ?? null; } catch { lastFace.current = null; }
            if (lastFace.current) drawFace(ctx, e.face, lastFace.current, c.width, c.height, facing === "user");
          }
          if (e?.particle) drawParticles(ctx, particles.current, GLYPH[e.particle] ?? "✦", c.width, c.height);
          if (e?.frame) drawFrame(ctx, e.frame, c.width, c.height, t);
          const lib = fxRef.current; const def = lib ? FX_BY_ID.get(lib.id) : undefined;
          if (lib && def) {
            const needs = fxNeeds([lib.id]);
            const track = (needs.corps || needs.visage) && fxTracker.ready(needs) ? fxTracker.track(ctx, needs) : null;
            const shown = drawFx(ctx, lib.id, t / 1000, c.width, c.height, lib.amount, track, def.needs);
            // Le rappel « placez-vous dans le cadre » n'apparaît qu'après une demi-seconde sans personne, pour ne pas clignoter.
            if (shown) { if (fxMiss.current >= 15) setFxSeen(true); fxMiss.current = 0; } else if (++fxMiss.current === 15) setFxSeen(false);
          }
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
      if (kind === "image") void navigate({ to: "/creer/publier", search: { mode: "photo", draft: id } }); else void navigate({ to: "/creer/video", search: { draft: id } });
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
  function toStudio() {
    if (!result) return;
    const type = result.blob.type.split(";")[0] || (result.kind === "image" ? "image/jpeg" : "video/webm");
    handToStudio([new File([result.blob], `panu-${Date.now()}.${cameraFileExtension(type)}`, { type })]);
    void navigate({ to: "/creer/montage" });
  }
  function download() {
    if (!result) return;
    void saveWithNotice(result.blob, `panu-${Date.now()}.${cameraFileExtension(result.blob.type)}`);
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
      <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-5">
        <ActionButton variant="ghost" className="h-auto min-h-12 whitespace-normal rounded-lg border border-border px-3 py-3 text-sm font-semibold" onClick={() => { setNotice(null); setResult(null); }}>Reprendre</ActionButton>
        <ActionButton variant="ghost" className="h-auto min-h-12 whitespace-normal rounded-lg border border-border px-3 py-3 text-sm font-semibold" onClick={download}>Enregistrer sur le téléphone</ActionButton>
        <ActionButton variant="ghost" className="h-auto min-h-12 whitespace-normal rounded-lg border border-border px-3 py-3 text-sm font-semibold" onClick={() => void share()}>Partager (WhatsApp, Facebook…)</ActionButton>
        <ActionButton variant="ghost" className="h-auto min-h-12 whitespace-normal rounded-lg border border-border px-3 py-3 text-sm font-semibold" onClick={toStudio}>Ouvrir dans le Studio de montage</ActionButton>
        <ActionButton variant="ghost" className="col-span-2 h-auto min-h-12 whitespace-normal rounded-lg bg-primary px-3 py-3 text-sm font-semibold text-primary-foreground sm:col-span-1" onClick={() => void toEditor(result.blob, result.kind)}>Modifier et publier</ActionButton>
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
      {effect?.kind === "face" && faceState !== "ready" ? <p role="status" className="px-4 py-1 text-center text-xs text-muted-foreground">{faceState === "error" ? "Détection du visage indisponible sur cet appareil ou sans connexion." : "Chargement de la détection du visage (sur l’appareil)…"}</p> : null}
      {effect?.kind === "chroma" ? (
        <div className="absolute inset-x-4 top-20 mr-14 space-y-2 rounded-lg bg-background/70 p-3 text-xs backdrop-blur-sm">
          <label className="block font-semibold">Fond : {bgName ?? "aucun"} <input type="file" accept="image/*,video/*" onChange={pickBackground} className="mt-1 block w-full text-xs" /></label>
          <label className="block">Intensité <input type="range" min={0.3} max={0.95} step={0.01} value={similarity} onChange={(e) => setSimilarity(Number(e.target.value))} className="w-full" /></label>
          <label className="block">Contours <input type="range" min={0.01} max={0.3} step={0.01} value={smoothness} onChange={(e) => setSmoothness(Number(e.target.value))} className="w-full" /></label>
        </div>
      ) : null}
      {fxDef && !panel ? (
        <div className="absolute inset-x-0 top-16 flex justify-center px-16" data-testid="effet-camera">
          <span className="flex max-w-full items-center gap-1 rounded-full bg-media-scrim py-1 pr-1 pl-3 text-xs font-semibold text-on-media backdrop-blur-sm">
            <Sparkles className="size-3.5 shrink-0" /><span className="truncate">{fxDef.label}</span>
            <button type="button" aria-label="Retirer l’effet" disabled={recording} onClick={() => setFx(null)} className="flex size-7 shrink-0 items-center justify-center rounded-full"><X className="size-4" /></button>
          </span>
        </div>
      ) : null}
      {fxDef && (fxState !== "pret" || !fxSeen) ? (
        <p role={fxState === "erreur" ? "alert" : "status"} className="absolute inset-x-8 top-28 rounded-lg bg-media-scrim px-3 py-2 text-center text-xs text-on-media backdrop-blur-sm">
          {fxState === "chargement" ? "Chargement du suivi sur l’appareil…" : fxState === "erreur" ? "Suivi indisponible sur cet appareil ou sans connexion : cet effet ne peut pas s’afficher." : fxDef.needs === "visage" ? "Placez votre visage dans le cadre pour voir l’effet." : "Placez-vous dans le cadre pour voir l’effet."}
        </p>
      ) : null}
      {panel ? (
        <div className="absolute inset-x-0 bottom-0 z-10 flex max-h-[58%] flex-col rounded-t-2xl bg-background/95" role="dialog" aria-label="Effets de la caméra">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-3 pb-2">
            <div className="flex gap-2 overflow-x-auto" role="tablist" aria-label="Type d’effets">
              <button type="button" role="tab" aria-selected={tab === "bibliotheque"} onClick={() => setTab("bibliotheque")} className={`min-h-10 rounded-full px-3 text-sm font-semibold ${tab === "bibliotheque" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}`}>Bibliothèque</button>
              <button type="button" role="tab" aria-selected={tab === "camera"} onClick={() => setTab("camera")} className={`min-h-10 rounded-full px-3 text-sm font-semibold ${tab === "camera" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}`}>Filtres et écran vert</button>
            </div>
            <button type="button" aria-label="Fermer les effets" onClick={() => setPanel(false)} className="flex size-10 items-center justify-center rounded-full bg-muted"><X className="size-5" /></button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          {tab === "bibliotheque" ? (
            <FxLibrary selected={fx} favorites={favorites} onToggleFavorite={toggleFavorite} onTry={(id) => { if (recording && FX_BY_ID.get(id)?.needs !== "aucun" && !fxTracker.ready(fxNeeds([id]))) { setNotice("Arrêtez l’enregistrement pour charger cet effet."); return; } setEffect(null); setFxAmount(1); setFx(id); }}>
              {fxDef && !fxDef.fixed ? <label className="block text-xs font-semibold">Intensité <input aria-label="Intensité de l’effet" type="range" min={0.2} max={1} step={0.05} value={fxAmount} onChange={(e) => setFxAmount(Number(e.target.value))} className="w-full" /></label> : null}
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setPanel(false)} className="min-h-9 rounded-full bg-primary px-3 text-xs font-bold text-primary-foreground">Utiliser</button>
                <button type="button" onClick={() => setFx(null)} className="min-h-9 rounded-full bg-muted px-3 text-xs font-semibold">Retirer l’effet</button>
              </div>
            </FxLibrary>
          ) : (<>
          <div className="flex gap-2 overflow-x-auto pb-2">{EFFECT_CATEGORIES.map((c) => <ActionButton variant="ghost" key={c.id} onClick={() => setCategory(c.id)} className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${category === c.id ? "bg-primary text-primary-foreground" : "bg-muted"}`}>{c.label}</ActionButton>)}</div>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            <ActionButton variant="ghost" onClick={() => setEffect(null)} className={`rounded-lg border p-2 text-xs ${!effect ? "border-primary" : "border-border"}`}>Aucun</ActionButton>
            {effectsFor(category).map((e) => <ActionButton variant="ghost" key={e.id} onClick={() => { setFx(null); setEffect(effect?.id === e.id ? null : e); }} aria-pressed={effect?.id === e.id} className={`h-auto min-h-20 whitespace-normal flex flex-col items-center gap-1 rounded-lg border p-2 text-xs ${effect?.id === e.id ? "border-primary" : "border-border"}`}>
              <span className="flex size-10 items-center justify-center rounded-md bg-muted text-lg" >{e.particle ? GLYPH[e.particle] : e.frame === "roses" ? "🌹" : e.frame === "coeurs" ? "💗" : e.kind === "chroma" ? "🟩" : e.frame ? "▢" : ""}</span>{e.label}</ActionButton>)}
          </div>
          {effectsFor(category).length === 0 ? <p className="py-3 text-center text-xs text-muted-foreground">Les effets IA arrivent dans une prochaine étape ; utilisez le Studio IA en attendant.</p> : null}
          </>)}
          </div>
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
