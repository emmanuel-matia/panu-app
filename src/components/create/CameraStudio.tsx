import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Camera, ChevronDown, Grid3x3, Image as ImageIcon, LayoutGrid, Loader2, Mic, MicOff, Music, Pause, Play, ScrollText, Sparkles, Square, SwitchCamera, Timer, Type, Video, Wand2, X, Zap, ZapOff, ZoomIn } from "lucide-react";
import { saveWithNotice } from "@/lib/download-file";
import { ActionButton } from "@/components/common/ActionButton";
import { resolveMime, validateImageFile } from "@/lib/media-rules";
import { baseMime, checkPublishVideo, resolveVideoMime, validateVideoFile, VIDEO_MAX_BYTES } from "@/lib/video-rules";
import { useAuth } from "@/hooks/useAuth";
import { saveDraft } from "@/lib/create-drafts";
import { CAMERA_EFFECTS, cameraFrameSize, cameraFileExtension, recordingCanStop, captureLimitSeconds, chromaAlpha, facePose, toCanvas, EFFECT_CATEGORIES, effectsFor, cameraVideoConstraints, cameraFit, zoomCrop, quickFxIds, prompterSpeed, LAYOUT_FX, DIGITAL_ZOOM_MAX, type CameraEffect, type CaptureMode, type EffectCategory } from "@/lib/camera-effects-rules";

import { FX_BY_ID, fxNeeds, STUDIO_FAV_KEY } from "@/lib/fx-library";
import { drawFx } from "@/lib/fx-render";
import { fxTracker } from "@/lib/fx-tracker";
import { handToStudio } from "@/lib/studio-handoff";
import { loadFxDemo, paintFxThumb } from "@/lib/fx-demo";
import { validateSoundDuration } from "@/lib/sound-rules";
import { SoundLibrary, type PickedSound } from "./sound/SoundLibrary";
import { FxLibrary } from "./studio/FxLibrary";
import { useDataMode } from "@/hooks/useDataMode";
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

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
// Le mode TEXTE reste disponible dans les outils supplémentaires de la colonne de droite.
const MODES: { id: CaptureMode; label: string }[] = [{ id: "photo", label: "PHOTO" }, { id: "15s", label: "15 s" }, { id: "60s", label: "60 s" }, { id: "10min", label: "10 min" }];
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

/** Vignette réelle d'un effet de la bibliothèque (même rendu que dans `FxLibrary`). */
function FxThumb({ id, className }: { id: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let on = true;
    void loadFxDemo().then((demo) => { if (on && ref.current) paintFxThumb(ref.current, demo, id, 1.37); }).catch(() => undefined);
    return () => { on = false; };
  }, [id]);
  return <canvas ref={ref} width={120} height={120} aria-hidden className={`bg-muted ${className ?? ""}`} />;
}
/** Bouton rond de la colonne de droite, avec son nom dessous. */
function Tool({ label, name, active, disabled, badge, onClick, children }: { label: string; name?: string; active?: boolean; disabled?: boolean; badge?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={name ?? label} aria-pressed={active} disabled={disabled} onClick={onClick} className="flex w-full shrink-0 flex-col items-center gap-0.5 text-[10px] leading-tight font-bold [text-shadow:0_1px_3px_rgb(0_0_0/0.8)] disabled:opacity-50">
      <span className={`relative flex size-11 items-center justify-center rounded-full backdrop-blur-sm ${active ? "bg-primary text-primary-foreground" : "bg-media-scrim"}`}>{children}{badge ? <span className="absolute -top-1 -right-1 rounded-full bg-foreground px-1 text-[10px] text-background [text-shadow:none]">{badge}</span> : null}</span>
      <span className="max-w-full truncate">{label}</span>
    </button>
  );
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
  const [mode, setMode] = useState<CaptureMode>("photo");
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
  const lastFace = useRef<NormalizedLandmark[] | null>(null);
  const [faceState, setFaceState] = useState<"off" | "loading" | "ready" | "error">("off");
  useEffect(() => {
    if (effect?.kind !== "face") return;
    const needs = { corps: false, visage: true };
    if (fxTracker.ready(needs)) { setFaceState("ready"); return; }
    let on = true; setFaceState("loading");
    void fxTracker.ensure(needs).then((ok) => { if (on) setFaceState(ok ? "ready" : "error"); });
    return () => { on = false; };
  }, [effect]);
  // Les modèles de suivi se chargent dès que la caméra tourne, pour qu'un effet s'applique au premier toucher
  // (sauf en économie de données, où ils ne se chargent qu'à la demande).
  const { lite } = useDataMode();
  useEffect(() => {
    if (!ready || lite) return;
    const id = setTimeout(() => { void fxTracker.ensure({ corps: true, visage: false }).then(() => fxTracker.ensure({ corps: false, visage: true })); }, 1200);
    return () => clearTimeout(id);
  }, [ready, lite]);
  useEffect(() => { fxTracker.resetLive(); }, [facing]);
  // Bibliothèque d'effets PANU (la même que celle du Studio de montage), dessinée en direct sur l'image de la caméra.
  const [fx, setFx] = useState<string | null>(null); const [fxAmount, setFxAmount] = useState(1);
  const [fxState, setFxState] = useState<"pret" | "chargement">("pret"); const [fxSeen, setFxSeen] = useState(true);
  const [tab, setTab] = useState<"bibliotheque" | "camera">("bibliotheque");
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set());
  const fxRef = useRef<{ id: string; amount: number } | null>(null); fxRef.current = fx ? { id: fx, amount: fxAmount } : null;
  const fxMiss = useRef(0);
  const fxDef = fx ? FX_BY_ID.get(fx) ?? null : null;
  useEffect(() => {
    try { const raw: unknown = JSON.parse(localStorage.getItem(STUDIO_FAV_KEY) ?? "[]"); if (Array.isArray(raw)) setFavorites(new Set(raw.filter((v): v is string => typeof v === "string"))); } catch { /* favoris illisibles */ }
  }, []);
  useEffect(() => {
    fxMiss.current = 0; setFxSeen(true); fxTracker.resetLive();
    const needs = fxNeeds(fx ? [fx] : []);
    if (!needs.corps && !needs.visage) { setFxState("pret"); return; }
    if (fxTracker.ready(needs)) { setFxState("pret"); return; }
    let on = true; setFxState("chargement");
    void fxTracker.ensure(needs).then((ok) => {
      if (!on) return;
      if (ok) { setFxState("pret"); return; }
      // Jamais de nom d'effet affiché sans l'effet : s'il ne peut pas se charger, il est retiré et le membre est prévenu.
      setFxState("pret"); setFx(null); setNotice("Cet effet n’a pas pu se charger (connexion ou appareil). Réessayez dans un instant.");
    });
    return () => { on = false; };
  }, [fx]);
  function toggleFavorite(id: string) {
    setFavorites((old) => { const next = new Set(old); const key = `lib:${id}`; if (next.has(key)) next.delete(key); else next.add(key); localStorage.setItem(STUDIO_FAV_KEY, JSON.stringify([...next])); return next; });
  }
  // Écran caméra : feuilles du bas, outils supplémentaires, flash d'écran, zoom, son et téléprompteur.
  const [sheet, setSheet] = useState<"son" | "disposition" | "prompteur" | null>(null);
  const [more, setMore] = useState(false); const [zoomOpen, setZoomOpen] = useState(false); const [guide, setGuide] = useState(false);
  const [screenFlash, setScreenFlash] = useState(false); const [flashing, setFlashing] = useState(false);
  const [fit, setFit] = useState<"cover" | "contain">("cover"); const fitRef = useRef(fit);
  const digital = useRef(1);
  const [sound, setSound] = useState<string | null>(null); const [picked, setPicked] = useState<PickedSound | null>(null); const [, setSoundPlaying] = useState(false); const recordedCredit = useRef<string | null>(null);
  const soundEl = useRef<HTMLAudioElement | null>(null); const soundUrl = useRef<string | null>(null);
  const audioCtx = useRef<AudioContext | null>(null); const soundNode = useRef<MediaElementAudioSourceNode | null>(null);
  const micNode = useRef<MediaStreamAudioSourceNode | null>(null); const mixDest = useRef<MediaStreamAudioDestinationNode | null>(null);
  const [promptText, setPromptText] = useState(""); const [promptOn, setPromptOn] = useState(true);
  const [promptSpeed, setPromptSpeed] = useState(3); const [promptSize, setPromptSize] = useState(22); const [promptTest, setPromptTest] = useState(false);
  const promptEl = useRef<HTMLDivElement>(null); const promptPos = useRef(0);
  const promptRun = promptOn && promptText.trim() !== "" && ((recording && !paused) || promptTest);
  useEffect(() => { promptPos.current = 0; if (promptEl.current) promptEl.current.style.transform = "translateY(0px)"; }, [promptText, recording, promptTest]);
  useEffect(() => {
    if (!promptRun) return;
    let raf = 0; let last = performance.now();
    const tick = (now: number) => {
      const el = promptEl.current;
      if (el) { promptPos.current = Math.min(promptPos.current + ((now - last) / 1000) * prompterSpeed(promptSpeed), el.scrollHeight); el.style.transform = `translateY(${-promptPos.current}px)`; }
      last = now; raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [promptRun, promptSpeed]);
  useEffect(() => () => { soundEl.current?.pause(); if (soundUrl.current) URL.revokeObjectURL(soundUrl.current); void audioCtx.current?.close().catch(() => undefined); }, []);
  function dropSound() {
    soundEl.current?.pause(); soundNode.current?.disconnect(); soundNode.current = null;
    if (soundUrl.current) URL.revokeObjectURL(soundUrl.current);
    soundUrl.current = null; soundEl.current = null; setSound(null); setPicked(null); setSoundPlaying(false);
  }
  /** Son retenu dans la bibliothèque musicale : il sera mélangé à la vidéo dès le début de l'enregistrement. */
  function applySound(p: PickedSound) {
    const url = URL.createObjectURL(p.file); const a = new Audio(); a.preload = "auto";
    a.onloadedmetadata = () => {
      const bad = validateSoundDuration(a.duration); if (bad) { URL.revokeObjectURL(url); setNotice(bad); return; }
      dropSound(); a.onerror = null; a.onended = () => setSoundPlaying(false);
      soundEl.current = a; soundUrl.current = url; setSound(p.sound.title); setPicked(p); setMic(false);
      setNotice("Son ajouté : il démarrera avec l’enregistrement. Micro coupé pour éviter l’écho.");
    };
    a.onerror = () => { URL.revokeObjectURL(url); setNotice("Ce son ne peut pas être lu sur cet appareil. Essayez un fichier MP3 ou M4A."); };
    a.src = url;
  }
  /** Mélange le son choisi (et le micro s'il est allumé) dans la piste audio de la vidéo. Renvoie faux si l'appareil ne le permet pas. */
  function mixSound(out: MediaStream, cam: MediaStream): boolean {
    const a = soundEl.current; if (!a) return false;
    try {
      audioCtx.current ??= new AudioContext(); const ac = audioCtx.current; void ac.resume();
      const dest = ac.createMediaStreamDestination(); mixDest.current = dest;
      if (!soundNode.current) { soundNode.current = ac.createMediaElementSource(a); soundNode.current.connect(ac.destination); }
      soundNode.current.connect(dest);
      if (cam.getAudioTracks().length) { micNode.current = ac.createMediaStreamSource(new MediaStream(cam.getAudioTracks())); micNode.current.connect(dest); }
      dest.stream.getAudioTracks().forEach((t) => out.addTrack(t));
      a.pause(); a.currentTime = 0; setSoundPlaying(false);
      void a.play().catch(() => setNotice("Le son n’a pas pu démarrer : la vidéo sera enregistrée sans lui."));
      return true;
    } catch { setNotice("Cet appareil ne peut pas ajouter le son à la vidéo."); return false; }
  }
  function endMix() {
    soundEl.current?.pause();
    if (mixDest.current) { try { soundNode.current?.disconnect(mixDest.current); } catch { /* déjà débranché */ } }
    micNode.current?.disconnect(); micNode.current = null; mixDest.current = null;
  }
  // Un message de la caméra disparaît seul, pour ne pas rester posé sur les commandes.
  useEffect(() => { if (!notice || result) return; const id = setTimeout(() => setNotice(null), 6000); return () => clearTimeout(id); }, [notice, result]);
  function toggleFlash() {
    if (torchOk) { applyConstraint({ torch: !torch }); setTorch(!torch); return; }
    setScreenFlash(!screenFlash);
    setNotice(screenFlash ? null : "Éclair d’écran activé : l’écran s’illumine au moment de la photo. Cette caméra n’a pas de flash.");
  }
  function changeZoom(z: number) { setZoom(z); if (zoomRange) applyConstraint({ zoom: z }); else digital.current = z; }
  function chooseFx(id: string, toggle = false) {
    if (toggle && fx === id) { setFx(null); return; }
    if (recording && FX_BY_ID.get(id)?.needs !== "aucun" && !fxTracker.ready(fxNeeds([id]))) { setNotice("Arrêtez l’enregistrement pour charger cet effet."); return; }
    setEffect(null); setFxAmount(1); setFx(id);
  }
  const chromaRef = useRef({ similarity, smoothness }); chromaRef.current = { similarity, smoothness };

  useEffect(() => {
    if (result) return;
    let active: MediaStream | null = null; let cancelled = false;
    setError(null); setReady(false); setStream(null);
    const devices = navigator.mediaDevices;
    if (!devices?.getUserMedia) { setError("Ce navigateur ne permet pas d’utiliser la caméra. Ouvrez PANU dans un navigateur compatible avec HTTPS."); return; }
    void devices.getUserMedia({ video: cameraVideoConstraints(facing), audio: true })
      .catch(() => devices.getUserMedia({ video: cameraVideoConstraints(facing), audio: false }))
      .then((s) => {
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
        active = s; setStream(s);
        if (!s.getAudioTracks().length) setNotice("Micro indisponible : la vidéo sera enregistrée sans son.");
        const track = s.getVideoTracks()[0];
        if (track) track.onended = () => { stopRecording(); setReady(false); setError("La caméra a été interrompue. Réessayez pour la rouvrir."); };
        const caps = (track?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean; zoom?: { min: number; max: number } };
        setTorchOk(Boolean(caps.torch)); setZoomRange(caps.zoom ? { min: caps.zoom.min, max: caps.zoom.max } : null); setZoom(caps.zoom?.min ?? 1); setTorch(false); digital.current = 1;
        if (caps.zoom) void track?.applyConstraints({ advanced: [{ zoom: caps.zoom.min } as MediaTrackConstraintSet] }).catch(() => undefined);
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
        recorder.current.pause(); soundEl.current?.pause(); setPaused(true); setNotice("Enregistrement en pause : revenez ici pour reprendre ou arrêter.");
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
        const ctx = c.getContext("2d"); const e = effectRef.current;
        const nextFit = cameraFit(c.width, c.height, c.clientWidth, c.clientHeight); if (nextFit !== fitRef.current) { fitRef.current = nextFit; setFit(nextFit); }
        if (ctx) {
          ctx.save(); if (facing === "user") { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
          const crop = zoomCrop(v.videoWidth, v.videoHeight, digital.current);
          ctx.filter = e?.filter ?? "none"; ctx.drawImage(v, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, c.width, c.height); ctx.restore(); ctx.filter = "none";
          if (e?.kind === "chroma") {
            // La lecture des pixels se fait sur une toile à part : l'aperçu lui-même reste dessiné par la puce graphique.
            work.current ??= document.createElement("canvas"); const wk = work.current; if (wk.width !== c.width || wk.height !== c.height) { wk.width = c.width; wk.height = c.height; }
            const wctx = wk.getContext("2d", { willReadFrequently: true });
            if (wctx) {
              wctx.globalCompositeOperation = "copy"; wctx.drawImage(c, 0, 0);
              const frame = wctx.getImageData(0, 0, c.width, c.height); const d = frame.data; const { similarity: s, smoothness: m } = chromaRef.current;
              for (let i = 0; i < d.length; i += 4) d[i + 3] = chromaAlpha(d[i] ?? 0, d[i + 1] ?? 0, d[i + 2] ?? 0, s, m);
              wctx.putImageData(frame, 0, 0);
              ctx.clearRect(0, 0, c.width, c.height);
              if (bgImage.current) ctx.drawImage(bgImage.current, 0, 0, c.width, c.height); else { ctx.fillStyle = "#111"; ctx.fillRect(0, 0, c.width, c.height); }
              ctx.drawImage(wk, 0, 0);
            }
          }
          if (e?.face) {
            lastFace.current = fxTracker.liveLandmarks(v);
            if (lastFace.current) drawFace(ctx, e.face, lastFace.current, c.width, c.height, facing === "user");
          }
          if (e?.particle) drawParticles(ctx, particles.current, GLYPH[e.particle] ?? "✦", c.width, c.height);
          if (e?.frame) drawFrame(ctx, e.frame, c.width, c.height, t);
          const lib = fxRef.current; const def = lib ? FX_BY_ID.get(lib.id) : undefined;
          if (lib && def) {
            const needs = fxNeeds([lib.id]);
            const track = (needs.corps || needs.visage) && fxTracker.ready(needs) ? fxTracker.trackLive(ctx, needs) : null;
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
    const snap = () => canvas.current?.toBlob((b) => { if (b) setResult({ blob: b, url: URL.createObjectURL(b), kind: "image" }); else setNotice("Capture impossible."); }, "image/jpeg", 0.95);
    // Sans flash matériel : l'écran s'illumine un instant pour éclairer le visage, puis la photo est prise.
    if (screenFlash && !torchOk) { setFlashing(true); setTimeout(() => { snap(); setFlashing(false); }, 220); } else snap();
  }
  function startRecording() {
    const c = canvas.current; if (!c || !stream || !ready) return;
    if (typeof MediaRecorder === "undefined" || !c.captureStream) { setNotice("Enregistrement indisponible sur ce navigateur."); return; }
    const out = c.captureStream(24); outputStream.current = out; const mixed = mixSound(out, stream); recordedCredit.current = mixed ? picked?.credit ?? null : null; if (!mixed && mic) stream.getAudioTracks().forEach((t) => out.addTrack(t));
    const mime = ["video/mp4", "video/webm;codecs=vp9,opus", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
    try { const r = new MediaRecorder(out, mime ? { mimeType: mime, videoBitsPerSecond: 2_000_000 } : undefined); chunks.current = [];
      let bytes = 0;
      r.ondataavailable = (ev) => { if (ev.data.size) { chunks.current.push(ev.data); bytes += ev.data.size; if (bytes >= VIDEO_MAX_BYTES && recordingCanStop(r.state)) { setNotice("Limite de taille atteinte. Conservez ce fichier sur votre téléphone ou réduisez sa durée avant publication."); stopRecording(); } } };
      r.onerror = () => { setNotice("L’enregistrement a été interrompu. Vérifiez le fichier avant de le conserver."); stopRecording(); };
      r.onstop = () => { out.getVideoTracks().forEach((t) => t.stop()); const blob = new Blob(chunks.current, { type: r.mimeType || "video/webm" }); if (blob.size) setResult({ blob, url: URL.createObjectURL(blob), kind: "video" }); else setNotice("Aucune vidéo enregistrée."); };
      r.start(1000); recorder.current = r; elapsedRef.current = 0; setElapsed(0); setPaused(false); setRecording(true);
    } catch { endMix(); out.getVideoTracks().forEach((t) => t.stop()); setNotice("L’enregistrement vidéo n’est pas pris en charge par ce navigateur."); }
  }
  function stopRecording() { endMix(); const r = recorder.current; if (r && recordingCanStop(r.state)) r.stop(); setRecording(false); setPaused(false); }
  function togglePause() { const r = recorder.current; if (!r) return; if (r.state === "recording") { r.pause(); soundEl.current?.pause(); setPaused(true); } else if (r.state === "paused") { r.resume(); if (mixDest.current) void soundEl.current?.play().catch(() => undefined); setPaused(false); } }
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
    // Le type d'un enregistrement porte ses codecs (« video/webm;codecs=vp9,opus ») : le fichier garde le type simple.
    const type = kind === "video" ? (resolveVideoMime({ type: blob.type, ...(nameHint ? { name: nameHint } : {}) }) ?? baseMime(blob.type)) : blob.type;
    const file = new File([blob], nameHint ?? `panu-${Date.now()}.${ext}`, { type });
    try { await saveDraft({ id, userId: user.id, kind: kind === "image" ? "photos" : "video", title: "", text: kind === "video" && !nameHint ? recordedCredit.current ?? "" : "", files: [file], updatedAt: Date.now() });
      if (kind === "image") void navigate({ to: "/creer/publier", search: { mode: "photo", draft: id } }); else void navigate({ to: "/creer/apercu", search: { draft: id } });
    } catch (e) { setNotice(e instanceof Error ? e.message : "Brouillon non enregistré."); }
  }
  function fromGallery(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
    const asVideo = baseMime(f.type).startsWith("video/") || Boolean(resolveVideoMime(f));
    const mime = asVideo ? (resolveVideoMime(f) ?? baseMime(f.type)) : resolveMime(f); const kind = asVideo ? "video" : "image";
    const verdict = asVideo ? checkPublishVideo(f) : null;
    const problem = verdict ? (verdict.ok ? null : verdict.error) : validateImageFile(f);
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

  if (result) return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <div className="relative min-h-0 flex-1">{result.kind === "image" ? <img src={result.url} alt="Aperçu de la capture" className="size-full object-contain" /> : <video src={result.url} onError={() => setNotice("La vidéo enregistrée ne peut pas être relue sur cet appareil. Vérifiez le format téléchargé.")} controls playsInline className="size-full object-contain" />}</div>
      {notice ? <p className="px-4 py-2 text-center text-sm text-muted-foreground">{notice}</p> : null}
      <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-5">
        <ActionButton variant="ghost" className="h-auto min-h-12 whitespace-normal rounded-lg border border-border px-3 py-3 text-sm font-semibold" onClick={() => { setNotice(null); setResult(null); }}>Reprendre</ActionButton>
        <ActionButton variant="ghost" className="h-auto min-h-12 whitespace-normal rounded-lg border border-border px-3 py-3 text-sm font-semibold" onClick={download}>Enregistrer sur le téléphone</ActionButton>
        <ActionButton variant="ghost" className="h-auto min-h-12 whitespace-normal rounded-lg border border-border px-3 py-3 text-sm font-semibold" onClick={() => void share()}>Partager (WhatsApp, Facebook…)</ActionButton>
        <ActionButton variant="ghost" className="h-auto min-h-12 whitespace-normal rounded-lg border border-border px-3 py-3 text-sm font-semibold" onClick={toStudio}>Ouvrir dans le Studio de montage</ActionButton>
        <ActionButton variant="ghost" className="col-span-2 h-auto min-h-12 whitespace-normal rounded-lg bg-primary px-3 py-3 text-sm font-semibold text-primary-foreground sm:col-span-1" onClick={() => void toEditor(result.blob, result.kind)}>Suivant</ActionButton>
      </div>
    </div>
  );
  const locked = recording || countdown > 0;
  const still = mode === "photo" || mode === "texte";
  const quick = quickFxIds(favorites, (id) => FX_BY_ID.has(id));
  const zr = zoomRange ?? { min: 1, max: DIGITAL_ZOOM_MAX };
  const sheetBox = "absolute inset-x-0 bottom-0 z-20 max-h-[72%] overflow-y-auto rounded-t-2xl bg-background/95 p-4 pb-6 text-foreground backdrop-blur-sm";
  const chip = (on: boolean) => `min-h-11 rounded-xl border px-3 text-sm font-semibold ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-muted text-foreground"}`;
  const sheetHead = (title: string) => (
    <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
      <h2 className="truncate text-base font-bold">{title}</h2>
      <button type="button" aria-label={`Fermer : ${title}`} onClick={() => { setSheet(null); setPromptTest(false); }} className="flex size-10 items-center justify-center rounded-full bg-muted"><X className="size-5" /></button>
    </div>
  );
  return (
    <div className="welcome-night fixed inset-0 z-50 flex flex-col bg-background pt-[env(safe-area-inset-top)] text-on-media">
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-t-3xl">
      <video ref={video} muted playsInline className="hidden" onPlaying={() => setReady(true)} />
      <canvas ref={canvas} className={`absolute inset-0 size-full ${fit === "contain" ? "object-contain" : "object-cover"}`} aria-label="Aperçu caméra en direct" />
      {guide ? <div aria-hidden data-testid="grille-cadrage" className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">{Array.from({ length: 9 }, (_, i) => <span key={i} className="border-[0.5px] border-on-media/40" />)}</div> : null}
      {flashing ? <div aria-hidden className="absolute inset-0 z-30 bg-on-media" /> : null}
      {error ? <div className="absolute inset-x-6 top-1/3 z-10 rounded-lg bg-background/80 p-4 text-center text-sm text-foreground"><p role="alert">{error}</p><ActionButton variant="outline" className="mt-3" onClick={() => setRetry(retry + 1)}>Réessayer</ActionButton></div> : null}
      {countdown > 0 ? <p className="absolute inset-0 flex items-center justify-center text-7xl font-bold">{countdown}</p> : null}
      <div className="absolute inset-x-0 top-0 z-10 grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-2 p-3">
        <button type="button" className="flex size-11 items-center justify-center drop-shadow-md" aria-label="Fermer la caméra" onClick={() => { if (recording) stopRecording(); else if (!countdown) void navigate({ to: "/creer" }); }}><X className="size-8" /></button>
        <div className="flex min-w-0 justify-center">
          {recording ? <span role="timer" className="rounded-full bg-destructive px-4 py-2 text-sm font-bold text-destructive-foreground">{Math.floor(elapsed)} s / {captureLimitSeconds(mode)} s</span> : (
            <span className="flex max-w-full items-center rounded-full bg-media-scrim text-sm font-semibold backdrop-blur-sm">
              <button type="button" disabled={locked} onClick={() => { setPanel(false); setSheet("son"); }} className="flex min-h-11 min-w-0 items-center gap-2 pr-3 pl-4"><Music className="size-5 shrink-0" /><span className="truncate">{sound ?? "Ajouter un son"}</span></button>
              {sound ? <><span aria-hidden className="h-5 w-px bg-on-media/40" /><button type="button" aria-label="Retirer le son" disabled={locked} onClick={dropSound} className="flex size-11 shrink-0 items-center justify-center"><X className="size-4" /></button></> : null}
            </span>
          )}
        </div>
        <button type="button" className="flex size-11 items-center justify-center drop-shadow-md disabled:opacity-50" aria-label="Retourner la caméra" onClick={() => setFacing(facing === "user" ? "environment" : "user")} disabled={locked}><SwitchCamera className="size-8" /></button>
      </div>
      <div className="absolute top-[4.25rem] right-0 bottom-[14rem] z-10 flex w-20 flex-col items-center gap-2 overflow-y-auto pb-1" aria-label="Outils de la caméra" role="group">
        <Tool label="Flash" name={torchOk ? (torch ? "Éteindre le flash" : "Allumer le flash") : screenFlash ? "Désactiver l’éclair d’écran" : "Activer l’éclair d’écran"} active={torchOk ? torch : screenFlash} onClick={toggleFlash}>{(torchOk ? torch : screenFlash) ? <Zap className="size-5" /> : <ZapOff className="size-5" />}</Tool>
        <Tool label="Minuterie" name={`Minuterie ${timer ? `${timer} s` : "désactivée"}`} active={timer > 0} disabled={locked} onClick={() => setTimer(timer === 0 ? 3 : timer === 3 ? 10 : 0)} {...(timer ? { badge: `${timer}` } : {})}><Timer className="size-5" /></Tool>
        <Tool label="Disposition" active={guide || (fx !== null && LAYOUT_FX.includes(fx))} onClick={() => { setPanel(false); setSheet("disposition"); }}><LayoutGrid className="size-5" /></Tool>
        <Tool label="Micro" name={mic ? "Couper le micro" : "Activer le micro"} active={!mic} onClick={() => setMic(!mic)}>{mic ? <Mic className="size-5" /> : <MicOff className="size-5" />}</Tool>
        <Tool label="Retouche" active={effect !== null} onClick={() => { setSheet(null); setCategory("retouche"); setTab("camera"); setPanel(true); }}><Wand2 className="size-5" /></Tool>
        <Tool label="Téléprompteur" active={promptOn && promptText.trim() !== ""} onClick={() => { setPanel(false); setSheet("prompteur"); }}><ScrollText className="size-5" /></Tool>
        {more ? <>
          <Tool label="Texte" name={mode === "texte" ? "Quitter le mode texte" : "Mode texte"} active={mode === "texte"} disabled={locked} onClick={() => setMode(mode === "texte" ? "photo" : "texte")}><Type className="size-5" /></Tool>
          <Tool label="Zoom" name={zoomOpen ? "Masquer le zoom" : "Afficher le zoom"} active={zoomOpen || zoom > zr.min} onClick={() => setZoomOpen(!zoomOpen)}><ZoomIn className="size-5" /></Tool>
        </> : null}
        <button type="button" aria-label={more ? "Masquer les outils supplémentaires" : "Afficher les outils supplémentaires"} aria-expanded={more} onClick={() => setMore(!more)} className="flex size-10 shrink-0 items-center justify-center rounded-full bg-media-scrim backdrop-blur-sm"><ChevronDown className={`size-6 transition-transform ${more ? "rotate-180" : ""}`} /></button>
      </div>
      {mode === "texte" ? <input aria-label="Texte à afficher" maxLength={80} value={text} onChange={(e) => setText(e.target.value)} placeholder="Écrivez votre texte…" className="absolute top-1/3 right-24 left-6 z-10 rounded-lg bg-background/60 p-3 text-center text-foreground" /> : null}
      {promptOn && promptText.trim() ? (
        <div data-testid="prompteur" className="pointer-events-none absolute top-[4.5rem] right-24 left-4 h-[26%] max-w-md overflow-hidden rounded-xl bg-media-scrim p-3 backdrop-blur-sm">
          <div ref={promptEl} className="font-semibold leading-snug whitespace-pre-wrap" style={{ fontSize: promptSize }}>{promptText}</div>
        </div>
      ) : null}
      {effect?.kind === "face" && faceState !== "ready" ? <p role="status" className="absolute top-1/2 right-24 left-6 rounded-lg bg-media-scrim px-3 py-2 text-center text-xs backdrop-blur-sm">{faceState === "error" ? "Détection du visage indisponible sur cet appareil ou sans connexion." : "Chargement de la détection du visage (sur l’appareil)…"}</p> : null}
      {effect?.kind === "chroma" ? (
        <div className="absolute inset-x-4 top-[4.5rem] z-10 mr-20 text-foreground space-y-2 rounded-lg bg-background/70 p-3 text-xs backdrop-blur-sm">
          <label className="block font-semibold">Fond : {bgName ?? "aucun"} <input type="file" accept="image/*,video/*" onChange={pickBackground} className="mt-1 block w-full text-xs" /></label>
          <label className="block">Intensité <input type="range" min={0.3} max={0.95} step={0.01} value={similarity} onChange={(e) => setSimilarity(Number(e.target.value))} className="w-full" /></label>
          <label className="block">Contours <input type="range" min={0.01} max={0.3} step={0.01} value={smoothness} onChange={(e) => setSmoothness(Number(e.target.value))} className="w-full" /></label>
        </div>
      ) : null}
      {fxDef && !panel && !recording ? (
        <div className="absolute inset-x-0 top-[4.25rem] flex justify-center px-20" data-testid="effet-camera">
          <span className="flex max-w-full items-center gap-1 rounded-full bg-media-scrim py-1 pr-1 pl-3 text-xs font-semibold backdrop-blur-sm">
            {fxState === "chargement" ? <Loader2 aria-hidden className="size-3.5 shrink-0 animate-spin" /> : <Sparkles className="size-3.5 shrink-0" />}<span className="truncate" role={fxState === "chargement" ? "status" : undefined}>{fxState === "chargement" ? `Chargement de ${fxDef.label}…` : fxDef.label}</span>
            <button type="button" aria-label="Retirer l’effet" onClick={() => setFx(null)} className="flex size-7 shrink-0 items-center justify-center rounded-full"><X className="size-4" /></button>
          </span>
        </div>
      ) : null}
      {fxDef && fxState === "pret" && !fxSeen ? (
        <p role="status" className="absolute top-[45%] right-24 left-6 rounded-lg bg-media-scrim px-3 py-2 text-center text-xs backdrop-blur-sm">
          {fxDef.needs === "visage" ? "Placez votre visage dans le cadre pour voir l’effet." : "Placez-vous dans le cadre pour voir l’effet."}
        </p>
      ) : null}
      {panel ? (
        <div className="absolute inset-x-0 bottom-0 z-20 flex max-h-[62%] flex-col rounded-t-2xl bg-background/95 text-foreground" role="dialog" aria-label="Effets de la caméra">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-3 pb-2">
            <div className="flex gap-2 overflow-x-auto" role="tablist" aria-label="Type d’effets">
              <button type="button" role="tab" aria-selected={tab === "bibliotheque"} onClick={() => setTab("bibliotheque")} className={`min-h-10 rounded-full px-3 text-sm font-semibold ${tab === "bibliotheque" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}`}>Bibliothèque</button>
              <button type="button" role="tab" aria-selected={tab === "camera"} onClick={() => setTab("camera")} className={`min-h-10 rounded-full px-3 text-sm font-semibold ${tab === "camera" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}`}>Filtres et écran vert</button>
            </div>
            <button type="button" aria-label="Fermer les effets" onClick={() => setPanel(false)} className="flex size-10 items-center justify-center rounded-full bg-muted"><X className="size-5" /></button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          {tab === "bibliotheque" ? (
            <FxLibrary selected={fx} favorites={favorites} onToggleFavorite={toggleFavorite} onTry={(id) => chooseFx(id)}>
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
      {sheet === "son" ? (
        <SoundLibrary initial={picked} onClose={(p) => { setSheet(null); if (!p) { if (picked) dropSound(); } else if (p !== picked) applySound(p); }} />
      ) : null}
      {sheet === "disposition" ? (
        <div className={sheetBox} role="dialog" aria-label="Disposition">
          {sheetHead("Disposition")}
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            <button type="button" aria-pressed={!guide && !(fx !== null && LAYOUT_FX.includes(fx))} onClick={() => { setGuide(false); if (fx !== null && LAYOUT_FX.includes(fx)) setFx(null); }} className="flex flex-col items-center gap-1 text-xs font-semibold"><span className={`flex aspect-square w-full items-center justify-center rounded-xl border-2 bg-muted ${!guide && !(fx !== null && LAYOUT_FX.includes(fx)) ? "border-primary" : "border-transparent"}`}><X className="size-6" /></span>Aucune</button>
            <button type="button" aria-pressed={guide} onClick={() => setGuide(!guide)} className="flex flex-col items-center gap-1 text-xs font-semibold"><span className={`flex aspect-square w-full items-center justify-center rounded-xl border-2 bg-muted ${guide ? "border-primary" : "border-transparent"}`}><Grid3x3 className="size-6" /></span>Grille de cadrage</button>
            {LAYOUT_FX.map((id) => <button type="button" key={id} aria-pressed={fx === id} onClick={() => chooseFx(id, true)} className="flex flex-col items-center gap-1 text-xs font-semibold"><FxThumb id={id} className={`aspect-square w-full rounded-xl border-2 object-cover ${fx === id ? "border-primary" : "border-transparent"}`} />{FX_BY_ID.get(id)?.label}</button>)}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">La grille de cadrage aide à composer l’image et n’apparaît pas dans la photo ni la vidéo. Les autres dispositions sont enregistrées dans la capture.</p>
        </div>
      ) : null}
      {sheet === "prompteur" ? (
        <div className={sheetBox} role="dialog" aria-label="Téléprompteur">
          {sheetHead("Téléprompteur")}
          <textarea aria-label="Texte du téléprompteur" value={promptText} maxLength={4000} rows={4} onChange={(e) => { setPromptText(e.target.value); setPromptOn(true); }} placeholder="Écrivez ou collez le texte à lire pendant l’enregistrement…" className="w-full rounded-lg border border-border bg-muted p-3 text-sm" />
          <label className="mt-2 block text-xs font-semibold">Vitesse de défilement <input aria-label="Vitesse du téléprompteur" type="range" min={1} max={5} step={1} value={promptSpeed} onChange={(e) => setPromptSpeed(Number(e.target.value))} className="w-full" /></label>
          <label className="mt-2 block text-xs font-semibold">Taille du texte <input aria-label="Taille du texte du téléprompteur" type="range" min={14} max={34} step={2} value={promptSize} onChange={(e) => setPromptSize(Number(e.target.value))} className="w-full" /></label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" aria-pressed={promptOn} className={chip(promptOn)} onClick={() => setPromptOn(!promptOn)}>{promptOn ? "Affiché à l’écran" : "Masqué"}</button>
            <button type="button" aria-pressed={promptTest} disabled={!promptText.trim() || !promptOn} className={chip(promptTest)} onClick={() => setPromptTest(!promptTest)}>{promptTest ? "Arrêter l’essai" : "Essayer le défilement"}</button>
            <button type="button" disabled={!promptText} className={chip(false)} onClick={() => { setPromptText(""); setPromptTest(false); }}>Effacer</button>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Le texte défile pendant l’enregistrement, s’arrête en pause et n’apparaît jamais dans la photo ni la vidéo.</p>
        </div>
      ) : null}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 space-y-3 bg-linear-to-t from-media-scrim to-transparent px-3 pt-10 pb-4 *:pointer-events-auto">
        {notice ? <p role="status" className="mr-20 w-fit rounded-lg bg-media-scrim px-3 py-1.5 text-center text-xs backdrop-blur-sm">{notice}</p> : null}
        {zoomOpen ? <label className="mx-auto flex w-full max-w-xs items-center gap-2 rounded-full bg-media-scrim px-3 py-1 text-xs font-bold backdrop-blur-sm"><span className="w-9 shrink-0">{zoom.toFixed(1)}×</span><input aria-label="Zoom" type="range" min={zr.min} max={zr.max} step={0.1} value={zoom} onChange={(e) => changeZoom(Number(e.target.value))} className="min-w-0 flex-1" /></label> : null}
        <div className="mx-auto flex w-full max-w-md items-center rounded-full bg-media-scrim p-1 backdrop-blur-sm" role="group" aria-label="Mode de capture">
          {MODES.map((m) => <button type="button" key={m.id} aria-pressed={mode === m.id} disabled={locked} onClick={() => setMode(m.id)} className={`flex min-h-10 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full px-1 text-xs font-bold ${mode === m.id ? "bg-foreground text-background" : ""}`}>{m.id === "photo" ? <Camera className="size-4 shrink-0" /> : <Video className="size-4 shrink-0" />}<span className="truncate">{m.label}</span></button>)}
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-2">
          {recording ? <button type="button" onClick={togglePause} aria-label={paused ? "Reprendre l’enregistrement" : "Mettre en pause"} className="flex flex-col items-center gap-1 justify-self-start text-xs font-bold"><span className="flex size-14 items-center justify-center rounded-full bg-media-scrim backdrop-blur-sm">{paused ? <Play className="size-6" /> : <Pause className="size-6" />}</span>{paused ? "Reprendre" : "Pause"}</button>
            : <label className={`flex cursor-pointer flex-col items-center gap-1 justify-self-start text-xs font-bold ${countdown > 0 ? "pointer-events-none opacity-50" : ""}`}><span className="flex size-14 items-center justify-center rounded-xl border-2 border-on-media bg-media-scrim backdrop-blur-sm"><ImageIcon className="size-6" /></span>Galerie<input type="file" aria-label="Galerie" accept="image/*,video/*" className="hidden" onChange={fromGallery} /></label>}
          <button type="button" aria-label={recording ? "Arrêter l’enregistrement" : still ? "Prendre une photo" : "Démarrer l’enregistrement"} onClick={shutter} disabled={!stream || !ready || countdown > 0} className="flex size-20 items-center justify-center rounded-full border-4 border-on-media bg-media-scrim backdrop-blur-sm disabled:opacity-50">
            {recording ? <Square className="size-8 fill-destructive text-destructive" /> : still ? <Camera className="size-9" /> : <span className="size-12 rounded-full bg-destructive" />}
          </button>
          <div className="flex flex-col items-center gap-1 justify-self-end">
            <div className="flex gap-1.5">{quick.map((id) => <button type="button" key={id} aria-label={`Effet rapide : ${FX_BY_ID.get(id)?.label ?? id}`} aria-pressed={fx === id} onClick={() => chooseFx(id, true)} className={`size-12 overflow-hidden rounded-full border-2 ${fx === id ? "border-primary" : "border-on-media/50"}`}><FxThumb id={id} className="size-full object-cover" /></button>)}</div>
            <button type="button" onClick={() => { setSheet(null); setTab("bibliotheque"); setPanel(true); }} className="min-h-6 px-2 text-xs font-bold">Effets</button>
          </div>
        </div>
      </div>
      </div>
      <div className="grid shrink-0 grid-cols-2 gap-10 bg-background px-8 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-base font-extrabold tracking-wide" role="tablist" aria-label="Caméra ou création">
        <span role="tab" aria-selected className="relative justify-self-end pb-2 text-foreground">CAMÉRA<span aria-hidden className="absolute inset-x-3 bottom-0 h-1 rounded-full bg-primary" /></span>
        <button type="button" role="tab" aria-selected={false} disabled={locked} onClick={() => void navigate({ to: "/creer" })} className="justify-self-start pb-2 text-muted-foreground disabled:opacity-50">CRÉER</button>
      </div>
    </div>
  );
}
export { CAMERA_EFFECTS };
