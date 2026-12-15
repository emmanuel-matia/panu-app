import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type PointerEvent, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft, ArrowLeftRight, ChevronLeft, ChevronRight, Copy, Crop, Gauge, Music, Pause, Play, Plus, Redo2, Scissors,
  SlidersHorizontal, Sparkles, Trash2, Type, Undo2, Upload, Volume2, X, ZoomIn, type LucideIcon,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { listDrafts, saveDraft } from "@/lib/create-drafts";
import {
  clampClipTrim, clipLength, commit, duplicateClip, EFFECT_LABELS, emptyProject, exportBlocker, FILTER_LABELS, FIT_LABELS,
  FORMAT_IDS, FORMATS, locate, MAX_MONTAGE_SECONDS, MIN_CLIP, MOTION_PRESETS, moveClip, NEUTRAL_ADJUST, newClip, packMontage,
  PHOTO_MAX_SECONDS, redo, removeClip, SPEEDS, splitAt, totalLength, TRANSITION_LABELS, undo, unpackMontage,
  type AudioTrack, type Clip, type FilterId, type FitMode, type FormatId, type History, type Overlay, type Project,
  type Transition, type VisualEffect, type VoiceEffect,
} from "@/lib/editor-rules";
import { readVideoDuration, TimelineEngine, videoThumb, VOICE_EFFECT_LABELS } from "@/lib/video-editor-engine";
import { cn } from "@/lib/utils";
import { resolveVideoMime } from "@/lib/video-rules";

type ToolId = "couper" | "vitesse" | "volume" | "zoom" | "transitions" | "effets" | "filtres" | "texte" | "audio" | "format";
const TOOLS: { id: ToolId; label: string; icon: LucideIcon; simple?: true }[] = [
  { id: "couper", label: "Couper", icon: Scissors, simple: true },
  { id: "vitesse", label: "Vitesse", icon: Gauge },
  { id: "volume", label: "Volume", icon: Volume2 },
  { id: "zoom", label: "Zoom", icon: ZoomIn },
  { id: "transitions", label: "Transitions", icon: ArrowLeftRight },
  { id: "effets", label: "Effets", icon: Sparkles },
  { id: "filtres", label: "Filtres", icon: SlidersHorizontal, simple: true },
  { id: "texte", label: "Texte", icon: Type, simple: true },
  { id: "audio", label: "Audio", icon: Music, simple: true },
  { id: "format", label: "Format", icon: Crop, simple: true },
];

/** Couleurs proposées pour les textes incrustés (contenu de la vidéo, pas thème de l'interface). */
const TEXT_COLORS = ["#ffffff", "#ffe14d", "#ff5fa8", "#5ad1ff", "#8dff7a", "#111111"];
const MODE_KEY = "panu-montage-mode";
const MEDIA_MAX_BYTES = 300 * 1024 * 1024;

function clock(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function Chip({ active, onClick, children, disabled }: { active?: boolean; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={Boolean(active)}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "min-h-10 shrink-0 rounded-full px-3.5 text-sm font-semibold transition-colors disabled:opacity-40",
        active ? "bg-primary text-primary-foreground" : "bg-muted text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function Range({
  label, value, min, max, step, onChange, show,
}: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; show: string }) {
  return (
    <label className="grid grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)_3.25rem] items-center gap-2 text-sm">
      <span className="truncate text-muted-foreground">{label}</span>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-8 w-full accent-primary"
      />
      <span className="text-right text-xs tabular-nums text-foreground">{show}</span>
    </label>
  );
}

function FormatPicker({ format, fit, onFormat, onFit }: { format: FormatId; fit: FitMode; onFormat: (f: FormatId) => void; onFit: (f: FitMode) => void }) {
  return (
    <div className="space-y-4">
      <div>
        <h3 className="mb-2 text-sm font-semibold">Format de la vidéo</h3>
        <div className="grid grid-cols-5 gap-2">
          {FORMAT_IDS.map((id) => {
            const f = FORMATS[id];
            const k = 30 / Math.max(f.w, f.h);
            return (
              <button
                key={id} type="button" aria-pressed={format === id} onClick={() => onFormat(id)}
                className={cn(
                  "flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-xl border p-1.5 text-xs font-semibold",
                  format === id ? "border-primary bg-primary/15 text-foreground" : "border-border bg-card text-muted-foreground",
                )}
              >
                <span className="flex size-8 items-center justify-center">
                  <span className="rounded-[3px] border-2 border-current" style={{ width: f.w * k, height: f.h * k }} />
                </span>
                <span>{id}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">{FORMATS[format].label} · {FORMATS[format].w} × {FORMATS[format].h}. Modifiable à tout moment.</p>
      </div>
      <div>
        <h3 className="mb-2 text-sm font-semibold">Adaptation des médias</h3>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(FIT_LABELS) as FitMode[]).map((id) => (
            <Chip key={id} active={fit === id} onClick={() => onFit(id)}>{FIT_LABELS[id].label}</Chip>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">{FIT_LABELS[fit].detail} Aucune image n'est déformée.</p>
      </div>
    </div>
  );
}

/** Studio de montage PANU : plusieurs vidéos et photos, timeline, outils, export réel sur l'appareil. */
export function MontageStudio({ projectId }: { projectId?: string }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const navigate = useNavigate();

  const [hist, setHist] = useState<History<Project>>(() => ({ past: [], present: emptyProject(), future: [] }));
  const project = hist.present;
  const projectRef = useRef(project);
  projectRef.current = project;
  const apply = useCallback((fn: (p: Project) => Project, tag?: string) => {
    setHist((h) => commit(h, fn(h.present), tag, Date.now()));
  }, []);

  const draftId = useRef(projectId ?? crypto.randomUUID());
  const files = useRef(new Map<string, File>());
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [title, setTitle] = useState("");
  const [ready, setReady] = useState(!projectId);
  const [saved, setSaved] = useState<"idle" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const [sel, setSel] = useState(0);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [tool, setTool] = useState<ToolId | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const [overlayId, setOverlayId] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<TimelineEngine | null>(null);
  const mediaInput = useRef<HTMLInputElement>(null);
  const audioInput = useRef<HTMLInputElement>(null);

  const total = totalLength(project.clips);
  const hasClips = project.clips.length > 0;
  const index = Math.min(sel, Math.max(0, project.clips.length - 1));
  const clip = project.clips[index];
  const overlay = project.overlays.find((o) => o.id === overlayId) ?? null;

  useEffect(() => {
    setAdvanced(localStorage.getItem(MODE_KEY) === "avance");
  }, []);

  // Reprise d'un projet enregistré sur l'appareil.
  useEffect(() => {
    if (!projectId || !userId) return;
    let alive = true;
    void listDrafts(userId)
      .then((rows) => {
        if (!alive) return;
        const row = rows.find((r) => r.id === projectId && r.kind === "montage");
        if (!row) {
          setError("Ce projet est introuvable sur cet appareil.");
          return;
        }
        const urls = row.files.map((f) => URL.createObjectURL(f));
        const restored = unpackMontage(row.text, (i) => urls[i] ?? null);
        if (!restored) {
          setError("Ce projet ne peut pas être relu.");
          return;
        }
        row.files.forEach((f, i) => {
          const url = urls[i];
          if (url) files.current.set(url, f);
        });
        setTitle(row.title);
        setHist({ past: [], present: restored, future: [] });
        for (const c of restored.clips) {
          if (c.kind === "photo") setThumbs((t) => ({ ...t, [c.src]: c.src }));
          else void videoThumb(c.src).then((d) => d && alive && setThumbs((t) => ({ ...t, [c.src]: d })));
        }
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Projet illisible."))
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, [projectId, userId]);

  // Moteur : créé quand l'aperçu existe.
  useEffect(() => {
    if (!hasClips || !canvasRef.current) return;
    const engine = new TimelineEngine(canvasRef.current, () => projectRef.current);
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [hasClips]);

  // Image fixe à chaque modification, hors lecture.
  useEffect(() => {
    if (playing || exporting) return;
    void engineRef.current?.preview(Math.min(time, Math.max(0, total - 0.02)));
  }, [project, time, playing, exporting, total, hasClips]);

  const persist = useCallback(async () => {
    const p = projectRef.current;
    if (!userId || !p.clips.length) return;
    const { stored, sources } = packMontage(p);
    const list = sources.map((src) => files.current.get(src));
    if (list.some((f) => !f)) return;
    await saveDraft({
      id: draftId.current, userId, kind: "montage", title, text: JSON.stringify(stored),
      files: list as File[], updatedAt: Date.now(),
    });
  }, [userId, title]);

  // Enregistrement automatique sur l'appareil.
  useEffect(() => {
    if (!ready || !hasClips) return;
    const timer = setTimeout(() => {
      persist().then(() => setSaved("saved"), () => setSaved("error"));
    }, 800);
    return () => clearTimeout(timer);
  }, [project, title, ready, hasClips, persist]);

  function stopPlayback() {
    engineRef.current?.stop();
    setPlaying(false);
  }

  async function togglePlay() {
    const engine = engineRef.current;
    if (!engine) return;
    if (playing) return stopPlayback();
    setPlaying(true);
    const from = time >= total - 0.05 ? 0 : time;
    try {
      await engine.play(from, { onTime: setTime });
    } finally {
      setPlaying(false);
    }
  }

  function seek(t: number) {
    if (playing) stopPlayback();
    setTime(t);
    const at = locate(project.clips, t);
    if (at) setSel(at.index);
  }

  async function addMedia(event: ChangeEvent<HTMLInputElement>) {
    const list = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!list.length) return;
    stopPlayback();
    setImporting(true);
    setError(null);
    const added: Clip[] = [];
    const refused: string[] = [];
    for (const file of list) {
      const isImage = file.type.startsWith("image/");
      if ((!isImage && !resolveVideoMime(file)) || file.size === 0 || file.size > MEDIA_MAX_BYTES) {
        refused.push(file.name);
        continue;
      }
      const url = URL.createObjectURL(file);
      try {
        if (isImage) {
          added.push(newClip(crypto.randomUUID(), url, file.name, 0, "photo"));
          setThumbs((t) => ({ ...t, [url]: url }));
        } else {
          const duration = await readVideoDuration(url);
          if (!Number.isFinite(duration) || duration < MIN_CLIP) throw new Error("durée");
          added.push(newClip(crypto.randomUUID(), url, file.name, duration));
          void videoThumb(url).then((d) => d && setThumbs((t) => ({ ...t, [url]: d })));
        }
        files.current.set(url, file);
      } catch {
        URL.revokeObjectURL(url);
        refused.push(file.name);
      }
    }
    setImporting(false);
    if (refused.length) setError(`Non ajouté (format illisible ou fichier trop lourd) : ${refused.join(", ")}`);
    if (added.length) {
      apply((p) => ({ ...p, clips: [...p.clips, ...added] }));
      setSel(project.clips.length);
    }
  }

  function addAudio(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("audio/")) {
      setError("Choisissez un fichier audio (MP3, M4A, WAV…).");
      return;
    }
    stopPlayback();
    const url = URL.createObjectURL(file);
    files.current.set(url, file);
    const track: AudioTrack = { id: crypto.randomUUID(), kind: "musique", src: url, name: file.name, at: 0, volume: 0.8, effect: "aucun" };
    apply((p) => ({ ...p, tracks: [...p.tracks, track] }));
  }

  const patchClip = (patch: Partial<Clip>, tag?: string) =>
    apply((p) => ({ ...p, clips: p.clips.map((c, i) => (i === index ? { ...c, ...patch } : c)) }), tag);
  const patchAll = (patch: Partial<Clip>) => apply((p) => ({ ...p, clips: p.clips.map((c) => ({ ...c, ...patch })) }));
  const patchOverlay = (id: string, patch: Partial<Overlay>, tag?: string) =>
    apply((p) => ({ ...p, overlays: p.overlays.map((o) => (o.id === id ? { ...o, ...patch } : o)) }), tag);
  const patchTrack = (id: string, patch: Partial<AudioTrack>, tag?: string) =>
    apply((p) => ({ ...p, tracks: p.tracks.map((t) => (t.id === id ? { ...t, ...patch } : t)) }), tag);

  function addText() {
    const o: Overlay = {
      id: crypto.randomUUID(), kind: "texte", content: "Votre texte", start: 0, end: Math.max(1, total),
      x: 0.5, y: 0.5, size: 64, color: "#ffffff", animated: true,
    };
    apply((p) => ({ ...p, overlays: [...p.overlays, o] }));
    setOverlayId(o.id);
  }

  function dragText(event: PointerEvent<HTMLCanvasElement>) {
    if (tool !== "texte" || !overlay || event.buttons !== 1) return;
    const r = event.currentTarget.getBoundingClientRect();
    const x = Math.min(0.98, Math.max(0.02, (event.clientX - r.left) / r.width));
    const y = Math.min(0.98, Math.max(0.02, (event.clientY - r.top) / r.height));
    patchOverlay(overlay.id, { x, y }, `pos-${overlay.id}`);
  }

  async function exportVideo() {
    const engine = engineRef.current;
    if (!engine || !userId) return;
    const blocker = exportBlocker(project);
    if (blocker) {
      setError(blocker);
      return;
    }
    stopPlayback();
    setError(null);
    setExporting(true);
    try {
      await persist().catch(() => undefined);
      const file = await engine.play(0, { record: true, onTime: setTime });
      if (!file) return;
      const id = crypto.randomUUID();
      await saveDraft({ id, userId, kind: "video", title: title.trim(), text: "", files: [file], updatedAt: Date.now() });
      await navigate({ to: "/creer/video", search: { draft: id } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "L'export a échoué.");
    } finally {
      setExporting(false);
    }
  }

  const shownTools = useMemo(() => TOOLS.filter((t) => advanced || t.simple), [advanced]);
  const format = FORMATS[project.format];
  const pickFiles = (
    <input ref={mediaInput} type="file" accept="video/*,image/*" multiple hidden onChange={(e) => void addMedia(e)} />
  );

  if (!ready) {
    return <div className="welcome-night flex min-h-dvh items-center justify-center bg-background text-sm text-muted-foreground">Ouverture du projet…</div>;
  }

  if (!hasClips) {
    return (
      <div className="welcome-night min-h-dvh bg-background text-foreground">
        <div className="mx-auto w-full max-w-xl space-y-6 px-4 py-4">
          <header className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
            <Link to="/creer" aria-label="Retour au Centre de création" className="flex size-11 items-center justify-center rounded-full bg-muted">
              <ArrowLeft className="size-5" />
            </Link>
            <div className="min-w-0">
              <h1 className="truncate text-xl font-extrabold">Nouveau <span className="text-brand">montage</span></h1>
              <p className="truncate text-sm text-muted-foreground">Vidéos et photos assemblées sur votre téléphone.</p>
            </div>
          </header>
          <FormatPicker
            format={project.format} fit={project.fit}
            onFormat={(f) => apply((p) => ({ ...p, format: f }))}
            onFit={(f) => apply((p) => ({ ...p, fit: f }))}
          />
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          {pickFiles}
          <button
            type="button" disabled={importing} onClick={() => mediaInput.current?.click()}
            className="flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-primary text-base font-semibold text-primary-foreground disabled:opacity-60"
          >
            <Upload className="size-5" /> {importing ? "Lecture des médias…" : "Importer des vidéos et des photos"}
          </button>
          <p className="text-xs text-muted-foreground">
            Vous pouvez choisir plusieurs fichiers à la fois. Le projet reste sur cet appareil et se retrouve dans « Mes projets ».
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="welcome-night flex h-dvh flex-col bg-background text-foreground">
      {pickFiles}
      <input ref={audioInput} type="file" accept="audio/*" hidden onChange={addAudio} />

      <header className="grid shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-3 py-2">
        <Link to="/creer" aria-label="Retour au Centre de création" className="flex size-10 items-center justify-center rounded-full bg-muted">
          <ArrowLeft className="size-5" />
        </Link>
        <input
          value={title} onChange={(e) => setTitle(e.target.value.slice(0, 100))} placeholder="Projet sans titre" aria-label="Nom du projet"
          className="min-w-0 rounded-lg bg-transparent px-2 py-1.5 text-sm font-semibold placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
        />
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Annuler" disabled={!hist.past.length} onClick={() => setHist(undo)} className="flex size-10 items-center justify-center rounded-full bg-muted disabled:opacity-40">
            <Undo2 className="size-4" />
          </button>
          <button type="button" aria-label="Rétablir" disabled={!hist.future.length} onClick={() => setHist(redo)} className="flex size-10 items-center justify-center rounded-full bg-muted disabled:opacity-40">
            <Redo2 className="size-4" />
          </button>
          <button type="button" onClick={() => void exportVideo()} disabled={exporting} className="min-h-10 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60">
            Exporter
          </button>
        </div>
      </header>

      <div className="relative min-h-0 flex-1 bg-black/40">
        <div className="absolute inset-0 flex items-center justify-center p-2">
          <canvas
            ref={canvasRef} width={format.w} height={format.h} aria-label="Aperçu du montage"
            onPointerDown={dragText} onPointerMove={dragText}
            className={cn("max-h-full max-w-full rounded-lg bg-black", tool === "texte" && overlay ? "touch-none cursor-move" : "")}
          />
        </div>
        <span className="absolute top-3 right-3 rounded-full bg-background/70 px-2 py-0.5 text-[0.6875rem] font-semibold">{project.format}</span>
      </div>

      <div className="shrink-0 space-y-2 px-3 pt-2">
        <div className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-3">
          <button type="button" aria-label={playing ? "Pause" : "Lire"} onClick={() => void togglePlay()} className="flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground">
            {playing ? <Pause className="size-5" fill="currentColor" /> : <Play className="size-5" fill="currentColor" />}
          </button>
          <span className="text-xs tabular-nums text-muted-foreground">{clock(time)} / {clock(total)}</span>
          <input
            type="range" aria-label="Position dans le montage" min={0} max={Math.max(0.1, total)} step={0.05}
            value={Math.min(time, total)} onChange={(e) => seek(Number(e.target.value))} className="h-8 w-full accent-primary"
          />
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1" role="list" aria-label="Séquences du montage">
          {project.clips.map((c, i) => (
            <button
              key={c.id} type="button" role="listitem" aria-current={i === index} aria-label={`Séquence ${i + 1} : ${c.name}`}
              onClick={() => { setSel(i); let o = 0; for (let k = 0; k < i; k++) o += clipLength(project.clips[k]!); seek(o + 0.01); setSel(i); }}
              className={cn(
                "relative h-14 shrink-0 overflow-hidden rounded-lg border-2 bg-muted bg-cover bg-center",
                i === index ? "border-primary" : "border-transparent",
              )}
              style={{ width: Math.min(220, Math.max(56, clipLength(c) * 22)), ...(thumbs[c.src] ? { backgroundImage: `url("${thumbs[c.src]}")` } : {}) }}
            >
              <span className="absolute right-0.5 bottom-0.5 rounded bg-background/75 px-1 text-[0.625rem] font-semibold tabular-nums">{clipLength(c).toFixed(1)} s</span>
              {i > 0 && c.transition !== "aucune" ? (
                <span className="absolute top-0.5 left-0.5 flex size-4 items-center justify-center rounded bg-primary text-primary-foreground">
                  <ArrowLeftRight className="size-3" />
                </span>
              ) : null}
            </button>
          ))}
          <button type="button" onClick={() => mediaInput.current?.click()} disabled={importing} aria-label="Ajouter des médias" className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-lg border border-dashed border-border text-[0.625rem] text-muted-foreground">
            <Plus className="size-4" /> {importing ? "…" : "Ajouter"}
          </button>
        </div>

        {project.tracks.length ? (
          <div className="flex gap-1.5 overflow-x-auto">
            {project.tracks.map((t) => (
              <button key={t.id} type="button" onClick={() => setTool("audio")} className="flex h-7 max-w-44 shrink-0 items-center gap-1 rounded-md bg-accent/20 px-2 text-[0.6875rem] font-semibold">
                <Music className="size-3 shrink-0" /> <span className="truncate">{t.name}</span>
              </button>
            ))}
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded-lg bg-destructive/15 px-3 py-2 text-xs text-destructive">
            <span>{error}</span>
            <button type="button" aria-label="Fermer le message" onClick={() => setError(null)}><X className="size-4" /></button>
          </p>
        ) : null}
      </div>

      {tool ? (
        <section aria-label={`Outil ${TOOLS.find((t) => t.id === tool)?.label ?? ""}`} className="max-h-[40dvh] shrink-0 space-y-3 overflow-y-auto border-t border-border bg-card px-3 py-3">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <h2 className="truncate text-sm font-bold">
              {TOOLS.find((t) => t.id === tool)?.label}
              {clip && !["texte", "audio", "format"].includes(tool) ? <span className="font-normal text-muted-foreground"> · séquence {index + 1}</span> : null}
            </h2>
            <button type="button" aria-label="Fermer l'outil" onClick={() => setTool(null)} className="flex size-9 items-center justify-center rounded-full bg-muted"><X className="size-4" /></button>
          </div>

          {tool === "couper" && clip ? (
            <>
              <div className="flex flex-wrap gap-2">
                <Chip onClick={() => apply((p) => ({ ...p, clips: splitAt(p.clips, time, crypto.randomUUID()) }))}><Scissors className="mr-1 inline size-4" />Scinder ici</Chip>
                <Chip onClick={() => apply((p) => ({ ...p, clips: duplicateClip(p.clips, index, crypto.randomUUID()) }))}><Copy className="mr-1 inline size-4" />Dupliquer</Chip>
                <Chip disabled={index === 0} onClick={() => { apply((p) => ({ ...p, clips: removeClip(moveClip(p.clips, index, -1), -1) })); setSel(index - 1); }}><ChevronLeft className="inline size-4" />Avancer</Chip>
                <Chip disabled={index >= project.clips.length - 1} onClick={() => { apply((p) => ({ ...p, clips: removeClip(moveClip(p.clips, index, 1), -1) })); setSel(index + 1); }}>Reculer<ChevronRight className="inline size-4" /></Chip>
                <Chip onClick={() => { stopPlayback(); apply((p) => ({ ...p, clips: removeClip(p.clips, index) })); setSel(Math.max(0, index - 1)); }}><Trash2 className="mr-1 inline size-4" />Supprimer</Chip>
              </div>
              {clip.kind === "photo" ? (
                <Range label="Durée" min={1} max={PHOTO_MAX_SECONDS} step={0.5} value={clip.end} show={`${clip.end.toFixed(1)} s`} onChange={(v) => patchClip({ end: v }, "trim")} />
              ) : (
                <>
                  <Range label="Début" min={0} max={clip.duration} step={0.1} value={clip.start} show={`${clip.start.toFixed(1)} s`} onChange={(v) => patchClip(clampClipTrim(Math.min(v, clip.end - MIN_CLIP), clip.end, clip.duration), "trim")} />
                  <Range label="Fin" min={0} max={clip.duration} step={0.1} value={clip.end} show={`${clip.end.toFixed(1)} s`} onChange={(v) => patchClip(clampClipTrim(clip.start, Math.max(v, clip.start + MIN_CLIP), clip.duration), "trim")} />
                </>
              )}
              <p className="text-xs text-muted-foreground">« Scinder ici » coupe la séquence à la position du curseur de lecture.</p>
            </>
          ) : null}

          {tool === "vitesse" && clip ? (
            clip.kind === "photo" ? <p className="text-sm text-muted-foreground">Une photo n'a pas de vitesse : réglez sa durée dans « Couper ».</p> : (
              <div className="flex flex-wrap gap-2">
                {SPEEDS.map((s) => <Chip key={s} active={clip.speed === s} onClick={() => patchClip({ speed: s })}>{s}×</Chip>)}
              </div>
            )
          ) : null}

          {tool === "volume" && clip ? (
            clip.kind === "photo" ? <p className="text-sm text-muted-foreground">Une photo n'a pas de son. Ajoutez une musique dans « Audio ».</p> : (
              <>
                <Range label="Son d'origine" min={0} max={1} step={0.05} value={clip.volume} show={`${Math.round(clip.volume * 100)} %`} onChange={(v) => patchClip({ volume: v }, "vol")} />
                <div className="flex flex-wrap gap-2">
                  <Chip active={clip.volume === 0} onClick={() => patchClip({ volume: clip.volume === 0 ? 1 : 0 })}>Couper le son</Chip>
                  <Chip onClick={() => patchAll({ volume: clip.volume })}>Appliquer à toutes</Chip>
                </div>
              </>
            )
          ) : null}

          {tool === "zoom" && clip ? (
            <>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {MOTION_PRESETS.map((m) => (
                  <Chip key={m.id} active={clip.zoomFrom === m.zoomFrom && clip.zoomTo === m.zoomTo && clip.panFrom === m.panFrom && clip.panTo === m.panTo}
                    onClick={() => patchClip({ zoomFrom: m.zoomFrom, zoomTo: m.zoomTo, panFrom: m.panFrom, panTo: m.panTo })}>{m.label}</Chip>
                ))}
              </div>
              <Range label="Zoom au début" min={1} max={2.5} step={0.05} value={clip.zoomFrom} show={`${clip.zoomFrom.toFixed(2)}×`} onChange={(v) => patchClip({ zoomFrom: v }, "zoom")} />
              <Range label="Zoom à la fin" min={1} max={2.5} step={0.05} value={clip.zoomTo} show={`${clip.zoomTo.toFixed(2)}×`} onChange={(v) => patchClip({ zoomTo: v }, "zoom")} />
              <Range label="Cadre au début" min={-1} max={1} step={0.05} value={clip.panFrom} show={clip.panFrom.toFixed(2)} onChange={(v) => patchClip({ panFrom: v }, "zoom")} />
              <Range label="Cadre à la fin" min={-1} max={1} step={0.05} value={clip.panTo} show={clip.panTo.toFixed(2)} onChange={(v) => patchClip({ panTo: v }, "zoom")} />
              <p className="text-xs text-muted-foreground">Le mouvement progresse du début à la fin de la séquence. Lancez la lecture pour le voir.</p>
            </>
          ) : null}

          {tool === "transitions" && clip ? (
            index === 0 ? <p className="text-sm text-muted-foreground">Une transition se place entre deux séquences : choisissez la deuxième séquence ou une suivante.</p> : (
              <>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(TRANSITION_LABELS) as Transition[]).map((t) => <Chip key={t} active={clip.transition === t} onClick={() => patchClip({ transition: t })}>{TRANSITION_LABELS[t]}</Chip>)}
                </div>
                <Chip onClick={() => apply((p) => ({ ...p, clips: p.clips.map((c, i) => (i === 0 ? c : { ...c, transition: clip.transition })) }))}>Appliquer entre toutes les séquences</Chip>
                <p className="text-xs text-muted-foreground">Entre la séquence {index} et la séquence {index + 1}. Visible pendant la lecture et dans la vidéo exportée.</p>
              </>
            )
          ) : null}

          {tool === "effets" && clip ? (
            <div className="flex flex-wrap gap-2">
              {(Object.keys(EFFECT_LABELS) as VisualEffect[]).map((e) => <Chip key={e} active={clip.effect === e} onClick={() => patchClip({ effect: e })}>{EFFECT_LABELS[e]}</Chip>)}
            </div>
          ) : null}

          {tool === "filtres" && clip ? (
            <>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {(Object.keys(FILTER_LABELS) as FilterId[]).map((f) => <Chip key={f} active={clip.filter === f} onClick={() => patchClip({ filter: f })}>{FILTER_LABELS[f]}</Chip>)}
              </div>
              <Range label="Luminosité" min={0.5} max={1.5} step={0.02} value={clip.adjust.brightness} show={`${Math.round(clip.adjust.brightness * 100)} %`} onChange={(v) => patchClip({ adjust: { ...clip.adjust, brightness: v } }, "adj")} />
              <Range label="Contraste" min={0.5} max={1.5} step={0.02} value={clip.adjust.contrast} show={`${Math.round(clip.adjust.contrast * 100)} %`} onChange={(v) => patchClip({ adjust: { ...clip.adjust, contrast: v } }, "adj")} />
              <Range label="Saturation" min={0} max={2} step={0.02} value={clip.adjust.saturation} show={`${Math.round(clip.adjust.saturation * 100)} %`} onChange={(v) => patchClip({ adjust: { ...clip.adjust, saturation: v } }, "adj")} />
              <div className="flex flex-wrap gap-2">
                <Chip onClick={() => patchClip({ filter: "aucun", adjust: { ...NEUTRAL_ADJUST } })}>Réinitialiser</Chip>
                <Chip onClick={() => patchAll({ filter: clip.filter, adjust: { ...clip.adjust } })}>Appliquer à toutes</Chip>
              </div>
            </>
          ) : null}

          {tool === "texte" ? (
            <>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {project.overlays.map((o) => <Chip key={o.id} active={o.id === overlayId} onClick={() => setOverlayId(o.id)}><span className="inline-block max-w-28 truncate align-bottom">{o.content.split("\n")[0] || "Texte"}</span></Chip>)}
                <Chip onClick={addText}><Plus className="mr-1 inline size-4" />Ajouter un texte</Chip>
              </div>
              {overlay ? (
                <>
                  <textarea
                    value={overlay.content} rows={2} maxLength={120} aria-label="Texte affiché"
                    onChange={(e) => patchOverlay(overlay.id, { content: e.target.value }, `txt-${overlay.id}`)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Chip active={overlay.kind === "texte"} onClick={() => patchOverlay(overlay.id, { kind: "texte" })}>Titre</Chip>
                    <Chip active={overlay.kind === "sous-titre"} onClick={() => patchOverlay(overlay.id, { kind: "sous-titre" })}>Sous-titre</Chip>
                    <Chip active={overlay.animated} onClick={() => patchOverlay(overlay.id, { animated: !overlay.animated })}>Apparition animée</Chip>
                  </div>
                  <div className="flex items-center gap-2" role="group" aria-label="Couleur du texte">
                    {TEXT_COLORS.map((c) => (
                      <button key={c} type="button" aria-label={`Couleur ${c}`} aria-pressed={overlay.color === c} onClick={() => patchOverlay(overlay.id, { color: c })}
                        className={cn("size-9 rounded-full border-2", overlay.color === c ? "border-primary" : "border-border")} style={{ backgroundColor: c }} />
                    ))}
                  </div>
                  <Range label="Taille" min={24} max={140} step={2} value={overlay.size} show={`${overlay.size}`} onChange={(v) => patchOverlay(overlay.id, { size: v }, "txt-size")} />
                  <Range label="Apparaît à" min={0} max={Math.max(0.5, total)} step={0.1} value={Math.min(overlay.start, total)} show={`${overlay.start.toFixed(1)} s`} onChange={(v) => patchOverlay(overlay.id, { start: Math.min(v, overlay.end - 0.3) }, "txt-time")} />
                  <Range label="Disparaît à" min={0} max={Math.max(0.5, total)} step={0.1} value={Math.min(overlay.end, total)} show={`${overlay.end.toFixed(1)} s`} onChange={(v) => patchOverlay(overlay.id, { end: Math.max(v, overlay.start + 0.3) }, "txt-time")} />
                  <div className="flex flex-wrap items-center gap-2">
                    <Chip onClick={() => { apply((p) => ({ ...p, overlays: p.overlays.filter((o) => o.id !== overlay.id) })); setOverlayId(null); }}><Trash2 className="mr-1 inline size-4" />Supprimer ce texte</Chip>
                  </div>
                  <p className="text-xs text-muted-foreground">Faites glisser le doigt sur l'aperçu pour placer le texte.</p>
                </>
              ) : <p className="text-sm text-muted-foreground">Ajoutez un titre ou un sous-titre, puis placez-le sur l'aperçu.</p>}
            </>
          ) : null}

          {tool === "audio" ? (
            <>
              <Chip onClick={() => audioInput.current?.click()}><Plus className="mr-1 inline size-4" />Importer un son de mon téléphone</Chip>
              {project.tracks.map((t) => (
                <div key={t.id} className="space-y-2 rounded-xl border border-border p-3">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                    <span className="truncate text-sm font-semibold">{t.name}</span>
                    <button type="button" aria-label={`Retirer ${t.name}`} onClick={() => { stopPlayback(); apply((p) => ({ ...p, tracks: p.tracks.filter((x) => x.id !== t.id) })); }} className="flex size-9 items-center justify-center rounded-full bg-muted"><Trash2 className="size-4" /></button>
                  </div>
                  <Range label="Volume" min={0} max={1} step={0.05} value={t.volume} show={`${Math.round(t.volume * 100)} %`} onChange={(v) => patchTrack(t.id, { volume: v }, "trk-vol")} />
                  <Range label="Commence à" min={0} max={Math.max(0.5, total)} step={0.1} value={Math.min(t.at, total)} show={`${t.at.toFixed(1)} s`} onChange={(v) => patchTrack(t.id, { at: v }, "trk-at")} />
                  {advanced ? (
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {(Object.keys(VOICE_EFFECT_LABELS) as VoiceEffect[]).map((e) => <Chip key={e} active={t.effect === e} onClick={() => { stopPlayback(); patchTrack(t.id, { effect: e }); }}>{VOICE_EFFECT_LABELS[e]}</Chip>)}
                    </div>
                  ) : null}
                </div>
              ))}
              <p className="text-xs text-muted-foreground">
                PANU ne fournit pas encore de bibliothèque musicale sous licence : n'importez que des sons dont vous avez les droits.
              </p>
            </>
          ) : null}

          {tool === "format" ? (
            <FormatPicker
              format={project.format} fit={project.fit}
              onFormat={(f) => { stopPlayback(); apply((p) => ({ ...p, format: f })); }}
              onFit={(f) => apply((p) => ({ ...p, fit: f }))}
            />
          ) : null}
        </section>
      ) : null}

      <nav aria-label="Outils de montage" className="shrink-0 border-t border-border bg-card pb-[env(safe-area-inset-bottom)]">
        <div className="flex items-stretch gap-1 overflow-x-auto px-2 py-1.5">
          {shownTools.map((t) => (
            <button
              key={t.id} type="button" aria-pressed={tool === t.id} onClick={() => setTool(tool === t.id ? null : t.id)}
              className={cn("flex min-h-14 min-w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-xl px-2 text-[0.6875rem] font-semibold", tool === t.id ? "bg-primary/20 text-foreground" : "text-muted-foreground")}
            >
              <t.icon className="size-5" /> {t.label}
            </button>
          ))}
          <button
            type="button" aria-pressed={advanced}
            onClick={() => { const next = !advanced; setAdvanced(next); localStorage.setItem(MODE_KEY, next ? "avance" : "simple"); if (!next && tool && !TOOLS.find((t) => t.id === tool)?.simple) setTool(null); }}
            className="ml-auto flex min-h-14 min-w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-border px-2 text-[0.6875rem] font-semibold text-accent"
          >
            <SlidersHorizontal className="size-5" /> {advanced ? "Mode simple" : "Mode avancé"}
          </button>
        </div>
        <p className="px-3 pb-1.5 text-[0.625rem] text-muted-foreground">
          {saved === "saved" ? "Projet enregistré sur cet appareil." : saved === "error" ? "Enregistrement impossible : espace insuffisant sur l'appareil." : "Enregistrement automatique sur cet appareil."}
          {total > MAX_MONTAGE_SECONDS ? ` Montage trop long pour l'export (${MAX_MONTAGE_SECONDS} s maximum).` : ""}
        </p>
      </nav>

      {exporting ? (
        <div role="dialog" aria-modal="true" aria-label="Export de la vidéo" className="absolute inset-0 z-50 flex items-center justify-center bg-background/85 p-6">
          <div className="w-full max-w-sm space-y-4 rounded-2xl border border-border bg-card p-5 text-center">
            <h2 className="text-lg font-bold">Export en cours</h2>
            <p className="text-sm text-muted-foreground">La vidéo est fabriquée en la lisant une fois en entier. Gardez PANU ouvert à l'écran.</p>
            <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((time / Math.max(0.1, total)) * 100)}>
              <div className="h-full bg-primary" style={{ width: `${Math.min(100, (time / Math.max(0.1, total)) * 100)}%` }} />
            </div>
            <p className="text-xs tabular-nums text-muted-foreground">{clock(time)} / {clock(total)}</p>
            <button type="button" onClick={() => engineRef.current?.stop()} className="min-h-11 w-full rounded-full bg-muted text-sm font-semibold">Annuler l'export</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
