import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type PointerEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Activity, ArrowLeftRight, ChevronLeft, Crosshair, Film, Wind, ChevronRight, Copy, Crop, Gauge, Image as ImageIcon, ImageDown, Layers, LayoutTemplate, Maximize, Music, Pause, Play, Plus,
  Redo2, Rewind, FastForward, Rows3, Scissors, Search, Send, Download, VolumeX, SlidersHorizontal, Smile, Sparkles, Star, Trash2, Type, Undo2, Volume2, Wand2, X, ZoomIn, ZoomOut, type LucideIcon,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { usePaymentAccess } from "@/hooks/usePaymentAccess";
import { canExportClean } from "@/lib/watermark-rules";
import { deleteDraft, listDrafts, saveDraft, type CreationDraft } from "@/lib/create-drafts";
import { COLLAGE_MAX, collageLayout, ENTRY_INFO, type StudioEntry } from "@/lib/create-hub-rules";
import { buildDemoProject } from "@/lib/effect-demo";
import { DEFAULT_CHROMA, keyframePose, slotPlacement, splitSlots, upsertKey, type SplitLayout } from "@/lib/effect-engine";
import { fillTemplate, templateSlots, type SlotMedia, type TemplateSlot } from "@/lib/montage-template";
import {
  clampClipTrim, clipLength, clipSource, clipToLayer, commit, laneClips, laneStart, MAX_VIDEO_TRACKS, moveToLane, orderVideoTrack, patchVideoTrack, snapCuts, withLane, duplicateClip, EFFECT_CATEGORIES, EFFECT_CATEGORY_LABELS, EFFECT_LABELS, elementBox, elementPose, freezeAt,
  emptyProject, exportBlocker, FILTER_LABELS, FIT_LABELS, FORMAT_IDS, FORMATS, frameSize, hitTest, layerToClip, locate, MAX_MONTAGE_SECONDS,
  MIN_CLIP, MOTION_PRESETS, moveClip, NEUTRAL_ADJUST, newClip, packMontage, PHOTO_MAX_SECONDS, QUALITIES, redo, removeClip, reorderClip, SPEEDS,
  splitAt, splitLayer, splitSpan, splitTrack, totalLength, trackEnd, TRANSITION_LABELS, TRANSITION_MAX, TRANSITION_MIN, transitionLength, undo,
  unpackMontage,
  type AudioTrack, type Clip, type EffectCategory, type FilterId, type FitMode, type FormatId, type History, type MediaLayer, type Overlay,
  type Project, type Quality, type StoredMontage, type Transition, type VideoTrack, type VisualEffect,
} from "@/lib/editor-rules";
import { GRADE_RANGES, type Grade } from "@/lib/color-grade";
import { fxTracker } from "@/lib/fx-tracker";
import { SFX_BY_ID, sfxFile, sfxSeconds } from "@/lib/sfx-library";
import { DIR_LABELS, TRANSITION_BY_ID, TRANSITION_FAMILIES, transitionAmount, transitionDir, transitionsOf } from "@/lib/transition-library";
import { analyseBeats, measureShake, reverseVideo, trackObject } from "@/lib/motion-analysis";
import {
  cleanMarkers, sortRamp, toggleMarker, trackPoint,
  type BeatFx, type Distort, type DrawnMask, type Follow, type MotionBlur, type Parallax, type SpeedPoint, type Stab,
} from "@/lib/motion-engine";
import { TEXT_PRESETS, type TextPreset } from "@/lib/studio-library";
import { readAudioInfo, readMediaSize, readVideoDuration, TimelineEngine, videoThumb } from "@/lib/video-editor-engine";
import { cn } from "@/lib/utils";
import { resolveVideoMime, VIDEO_MAX_BYTES } from "@/lib/video-rules";

import { FX_BY_ID, fxNeeds, newFxSpan, STUDIO_FAV_KEY, type FxSpan } from "@/lib/fx-library";
import { takeStudioHandoff } from "@/lib/studio-handoff";
import { saveWithNotice } from "@/lib/download-file";
import {
  estimateMegabytes, EXPORT_FPS, EXPORT_LEVELS, exportRate, groupOfTool, parseExportFps, parseExportLevel, QUALITY_NAMES, searchTools, TOOL_GROUPS,
  type ExportFps, type ExportLevel, type ToolGroupId,
} from "@/lib/studio-flow-rules";

import { TemplatePanel, TemplateStart } from "./studio/EffectPanels";
import { FxLibrary } from "./studio/FxLibrary";
import { MediaPicker } from "./studio/MediaPicker";
import { DrawnMaskGroup, FollowGroup, MaskStage, MotionPanel, RhythmPanel, SpeedPanel, TrackingPanel, VideoTracksPanel, type Busy, type MaskMode } from "./studio/MotionPanels";
import { SoundLibrary } from "./sound/SoundLibrary";
import { AudioPanel, CoverPanel, LayerPanel, StickerPanel, TextPanel } from "./studio/panels";
import { Timeline, type Pick, type RowId } from "./studio/Timeline";
import { Chip, clock, Range, ValuePoints } from "./studio/ui";

type ToolId = "bibliotheque" | "couper" | "vitesse" | "volume" | "zoom" | "transitions" | "effets" | "filtres" | "texte" | "stickers" | "superposition" | "audio" | "couverture" | "format" | "modele" | "mouvement" | "suivi" | "rythme" | "pistes";
const TOOLS: { id: ToolId; label: string; icon: LucideIcon; simple?: true }[] = [
  { id: "bibliotheque", label: "Effets", icon: Wand2, simple: true },
  { id: "couper", label: "Couper", icon: Scissors, simple: true },
  { id: "vitesse", label: "Vitesse", icon: Gauge },
  { id: "mouvement", label: "Mouvement", icon: Wind },
  { id: "suivi", label: "Suivi", icon: Crosshair },
  { id: "rythme", label: "Rythme", icon: Activity },
  { id: "pistes", label: "Pistes vidéo", icon: Film },
  { id: "volume", label: "Volume", icon: Volume2 },
  { id: "zoom", label: "Zoom", icon: ZoomIn },
  { id: "effets", label: "Effets de séquence", icon: Sparkles },
  { id: "superposition", label: "Superposition", icon: Layers, simple: true },
  { id: "stickers", label: "Stickers", icon: Smile, simple: true },
  { id: "filtres", label: "Filtres", icon: SlidersHorizontal, simple: true },
  { id: "transitions", label: "Transitions", icon: ArrowLeftRight },
  { id: "texte", label: "Texte", icon: Type, simple: true },
  { id: "audio", label: "Audio", icon: Music, simple: true },
  { id: "couverture", label: "Couverture", icon: ImageIcon, simple: true },
  { id: "format", label: "Format", icon: Crop, simple: true },
  { id: "modele", label: "Modèle", icon: LayoutTemplate },
];
const CLIP_TOOLS: ToolId[] = ["couper", "vitesse", "volume", "zoom", "transitions", "effets", "filtres", "mouvement", "suivi", "pistes"];
const GROUP_ICONS: Record<ToolGroupId, LucideIcon> = { editer: Scissors, audio: Music, texte: Type, effets: Sparkles, superposition: Layers, autres: SlidersHorizontal };
/** Nom d'un outil dans sa rubrique, quand il diffère de son nom court. */
const TOOL_NAMES: Partial<Record<ToolId, string>> = {
  couper: "Découper et diviser", format: "Rogner et recadrer", zoom: "Zoom et animation", audio: "Musique, sons et voix", bibliotheque: "Effets visuels", filtres: "Filtres et couleurs",
  mouvement: "Effets de mouvement", superposition: "Vidéo ou photo", stickers: "Éléments graphiques", pistes: "Pistes et calques", couverture: "Image de couverture", texte: "Texte et sous-titres",
};
/** Mots courants menant à un outil depuis la recherche. */
const TOOL_WORDS: Record<string, string> = {
  couper: "découper diviser scinder séparer dupliquer supprimer durée", format: "rogner recadrer format ratio adaptation", vitesse: "ralenti accéléré inverser lecture inversée courbe",
  volume: "son muet fondu", zoom: "animation mouvement de caméra", audio: "musique importer bibliothèque effets sonores voix off enregistrer", rythme: "synchroniser tempo repères autocut",
  texte: "titre sous-titres légendes police couleur animation", bibliotheque: "effets visuels lumière créatifs détourage arrière-plan", filtres: "couleurs luminosité contraste saturation réglages",
  transitions: "fondu passage entre séquences", effets: "vignette grain vhs", mouvement: "stabilisation flou distorsion parallaxe", superposition: "calque fond vert masque transparence position taille incrustation écran partagé",
  stickers: "emoji autocollants graphiques", pistes: "calques pistes vidéo", suivi: "objet main visage accrocher", couverture: "miniature image de couverture", modele: "modèle réutilisable",
};
const EXPORT_KEY = "panu-export-reglages";
const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

const MODE_KEY = "panu-montage-mode";
const FAV_KEY = STUDIO_FAV_KEY;
const MEDIA_MAX_BYTES = 300 * 1024 * 1024;
const ZOOMS = [12, 20, 32, 48, 72, 96];

type WakeLock = { request?: (type: "screen") => Promise<{ release: () => Promise<void> }> };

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
                key={id} type="button" aria-pressed={format === id} aria-label={`Format ${id} ${f.label}`} onClick={() => onFormat(id)}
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
        <p className="mt-1.5 text-xs text-muted-foreground">{FORMATS[format].label}. Modifiable à tout moment.</p>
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

/** Vignette réelle : la séquence affichée, redessinée par le moteur avec l'effet ou le filtre proposé. */
function FxTile({
  label, active, patch, stamp, ratio, paint, onClick,
}: { label: string; active: boolean; patch: Partial<Clip>; stamp: number; ratio: number; paint: (c: HTMLCanvasElement, patch: Partial<Clip>) => void; onClick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify(patch);
  useEffect(() => {
    if (ref.current) paint(ref.current, patch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stamp, key]);
  return (
    <button type="button" aria-pressed={active} aria-label={label} onClick={onClick}
      className={cn("flex min-w-0 flex-col items-center gap-1 rounded-xl border-2 p-1 text-[0.6875rem] font-semibold", active ? "border-primary bg-primary/15" : "border-transparent bg-background")}>
      <canvas ref={ref} width={96} height={Math.round(96 / ratio)} className="max-h-24 w-full rounded-lg bg-black object-contain" />
      <span className="max-w-full truncate">{label}</span>
    </button>
  );
}

/** Studio de montage PANU : timeline multipiste, outils, voix off, couverture et export réel sur l'appareil. */
export function MontageStudio({ projectId, templateId, entry, entryFx }: {
  projectId?: string; templateId?: string;
  /** Outil ouvert dès l'import (raccourcis de l'écran Créer) ; `entryFx` = effet de la bibliothèque mis à l'essai. */
  entry?: StudioEntry; entryFx?: string;
}) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { plan } = usePaymentAccess();
  const mayClean = canExportClean({ isAuthor: true, plan });
  /** Export sans filigrane, réservé aux abonnés Premium et Pro ; le filigrane reste actif par défaut. */
  const [clean, setClean] = useState(false);
  const navigate = useNavigate();

  const [hist, setHist] = useState<History<Project>>(() => ({ past: [], present: emptyProject(), future: [] }));
  const project = hist.present;
  const projectRef = useRef(project);
  const engineRef = useRef<TimelineEngine | null>(null);
  const playingRef = useRef(false);
  const apply = useCallback((fn: (p: Project) => Project, tag?: string) => {
    if (playingRef.current) engineRef.current?.stop();
    setHist((h) => commit(h, fn(h.present), tag, Date.now()));
  }, []);

  const draftId = useRef(projectId ?? crypto.randomUUID());
  const files = useRef(new Map<string, File>());
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [peaks, setPeaks] = useState<Record<string, number[]>>({});
  const [title, setTitle] = useState("");
  const [ready, setReady] = useState(!projectId && !templateId);
  /** Modèle en cours d'ouverture : le membre remplace ses médias avant d'entrer dans le Studio. */
  const [tpl, setTpl] = useState<{ project: Project; title: string; slots: TemplateSlot[] } | null>(null);
  const [fills, setFills] = useState<Map<string, SlotMedia>>(() => new Map());
  const [tplBusy, setTplBusy] = useState(false);
  const [tplState, setTplState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [models, setModels] = useState<CreationDraft[]>([]);
  const [demoBusy, setDemoBusy] = useState(false);
  const [saved, setSaved] = useState<"idle" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const [sel, setSel] = useState(0);
  /** Piste de la séquence sélectionnée : 0 = principale, 1… = pistes vidéo supplémentaires. */
  const [lane, setLane] = useState(0);
  const [busy, setBusy] = useState<(NonNullable<Busy> & { kind: "stab" | "suivi" | "inverse" }) | null>(null);
  const job = useRef(0);
  const [shake, setShake] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const [maskMode, setMaskMode] = useState<MaskMode>(null);
  const [bpm, setBpm] = useState<number | null | undefined>(undefined);
  const [beatBusy, setBeatBusy] = useState(false);
  const [handState, setHandState] = useState<"inactif" | "chargement" | "pret" | "erreur">("inactif");
  /** Séquences d'origine des vidéos inversées pendant cette session (fichier inversé → séquence avant inversion). */
  const originals = useRef(new Map<string, Clip>());
  const [pick, setPick] = useState<Pick | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [muteRec, setMuteRec] = useState(true);
  const [exp, setExp] = useState<{ step: "running" } | { step: "error"; message: string } | { step: "done"; id: string; file: File } | null>(null);
  const [sheet, setSheet] = useState(false);
  const [fps, setFps] = useState<ExportFps>(30);
  const [level, setLevel] = useState<ExportLevel>("standard");
  const [group, setGroup] = useState<ToolGroupId | null>(null);
  const [search, setSearch] = useState<string | null>(null);
  const [monitor, setMonitor] = useState(1);
  const monitorRef = useRef(1);
  const [volumeOpen, setVolumeOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(EXPORT_KEY) ?? "{}") as Record<string, unknown>;
      setFps(parseExportFps(saved["fps"]));
      setLevel(parseExportLevel(saved["level"]));
    } catch { /* réglages par défaut */ }
  }, []);
  const setExport = (next: { fps?: ExportFps; level?: ExportLevel }) => {
    const all = { fps, level, ...next };
    setFps(all.fps);
    setLevel(all.level);
    localStorage.setItem(EXPORT_KEY, JSON.stringify(all));
  };
  const exporting = exp?.step === "running";
  const [tool, setTool] = useState<ToolId | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const [zoom, setZoom] = useState(2);
  const [allRows, setAllRows] = useState(true);
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set());
  /** Effet de la bibliothèque à l'essai : visible dans l'aperçu, pas encore posé sur la vidéo. */
  const [trial, setTrial] = useState<string | null>(null);
  const [trialAmount, setTrialAmount] = useState(1);
  const [fxState, setFxState] = useState<"pret" | "chargement" | "erreur">("pret");
  const [fxCategory, setFxCategory] = useState<EffectCategory | "toutes" | "favoris">("toutes");
  const [compare, setCompare] = useState(false);
  const [stamp, setStamp] = useState(0);
  const [canvasBox, setCanvasBox] = useState<{ left: number; top: number; w: number; h: number } | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [canFullscreen, setCanFullscreen] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const mediaInput = useRef<HTMLInputElement>(null);
  const layerInput = useRef<HTMLInputElement>(null);
  const layerWidth = useRef(0.45);
  const audioInput = useRef<HTMLInputElement>(null);
  const [soundLibrary, setSoundLibrary] = useState(false);
  const coverInput = useRef<HTMLInputElement>(null);
  const drag = useRef<{ type: "overlay" | "layer"; id: string; dx: number; dy: number; sx: number; sy: number } | null>(null);
  const grip = useRef<{ cx: number; cy: number; d0: number; base: number } | null>(null);
  const voice = useRef<{ rec: MediaRecorder; stream: MediaStream; at: number; chunks: Blob[] } | null>(null);

  const total = totalLength(project.clips);
  const hasClips = project.clips.length > 0;
  const laneNo = lane > 0 && project.videoTracks?.[lane - 1] ? lane : 0;
  const laneTrack = laneNo ? project.videoTracks?.[laneNo - 1] ?? null : null;
  const laneList = laneClips(project, laneNo);
  const index = Math.min(sel, Math.max(0, laneList.length - 1));
  const clip = laneList[index];
  /** Secondes écoulées depuis le début de la séquence choisie (points de volume et d'intensité). */
  const clipTime = time - laneStart(project, laneNo) - laneList.slice(0, index).reduce((sum, c) => sum + clipLength(c), 0);
  /** Temps écoulé dans la piste de la séquence sélectionnée, et instant de son fichier sous le curseur (null si le curseur est ailleurs). */
  const laneTime = time - (laneTrack?.at ?? 0);
  let clipBegin = 0;
  for (let k = 0; k < index; k++) clipBegin += clipLength(laneList[k]!);
  const clipLocalNow = laneTime - clipBegin;
  const sourceNow = clip && clip.kind === "video" && clipLocalNow >= 0 && clipLocalNow <= clipLength(clip) ? clipSource(clip, clipLocalNow) : null;
  const overlay = pick?.type === "overlay" ? project.overlays.find((o) => o.id === pick.id) ?? null : null;
  const layer = pick?.type === "layer" ? project.layers.find((l) => l.id === pick.id) ?? null : null;
  const track = pick?.type === "track" ? project.tracks.find((t) => t.id === pick.id) ?? null : null;
  const fxSpan = pick?.type === "fx" ? project.effects?.find((f) => f.id === pick.id) ?? null : null;
  const px = ZOOMS[zoom] ?? 32;
  const size = frameSize(project.format, project.quality);

  // Le moteur lit ce projet ; « Voir l'original » lui présente la séquence sans filtre ni réglage.
  projectRef.current = compare && clip && laneNo === 0
    ? { ...project, clips: project.clips.map((c, i) => (i === index ? { ...c, filter: "aucun" as const, adjust: { ...NEUTRAL_ADJUST } } : c)) }
    : project;
  playingRef.current = playing;
  const timeNow = useRef(0);
  timeNow.current = time;
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.watermark = !(clean && mayClean);
    if (!playingRef.current) void engine.preview(timeNow.current);
  }, [clean, mayClean]);

  useEffect(() => {
    setAdvanced(localStorage.getItem(MODE_KEY) === "avance");
    if (window.innerWidth >= 1024) {
      setAllRows(true);
      setTool("filtres");
    }
    setCanFullscreen(Boolean(document.fullscreenEnabled));
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(FAV_KEY) ?? "[]");
      if (Array.isArray(raw)) setFavorites(new Set(raw.filter((v): v is string => typeof v === "string")));
    } catch { /* favoris illisibles : on repart d'une liste vide */ }
  }, []);

  const register = useCallback((file: File) => {
    const url = URL.createObjectURL(file);
    files.current.set(url, file);
    return url;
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
        const urls = row.files.map((f) => (f instanceof Blob && f.size > 0 ? URL.createObjectURL(f) : null));
        const restored = unpackMontage(row.text, (i) => urls[i] ?? null);
        if (!restored) {
          setError("Ce projet ne peut pas être relu.");
          return;
        }
        row.files.forEach((f, i) => {
          const url = urls[i];
          if (url) files.current.set(url, f);
        });
        let stored: Partial<StoredMontage> = {};
        try { stored = JSON.parse(row.text) as Partial<StoredMontage>; } catch { /* déjà relu ci-dessus */ }
        const lost = (stored.clips?.length ?? 0) + (stored.tracks?.length ?? 0) + (stored.layers?.length ?? 0)
          - restored.clips.length - restored.tracks.length - restored.layers.length;
        if (lost > 0) setNotice(`${lost} élément${lost > 1 ? "s" : ""} du projet n'${lost > 1 ? "ont" : "a"} pas pu être relu${lost > 1 ? "s" : ""} : le fichier n'est plus disponible sur cet appareil. Le reste du montage est intact.`);
        setTitle(row.title);
        setHist({ past: [], present: restored, future: [] });
        for (const c of [...restored.clips, ...(restored.videoTracks ?? []).flatMap((t) => t.clips), ...restored.layers]) {
          if (c.kind === "photo") setThumbs((t) => ({ ...t, [c.src]: c.src }));
          else void videoThumb(c.src).then((d) => d && alive && setThumbs((t) => ({ ...t, [c.src]: d })));
        }
        for (const tr of restored.tracks) {
          const file = files.current.get(tr.src);
          if (!file) continue;
          void readAudioInfo(file).then((info) => {
            if (!alive) return;
            if (info.peaks) setPeaks((p) => ({ ...p, [tr.src]: info.peaks! }));
            // Projets enregistrés avant que la durée des sons ne soit connue : on la complète sans créer d'étape d'annulation.
            if (tr.duration === undefined && info.duration) {
              const duration = info.duration;
              setHist((h) => ({ ...h, present: { ...h.present, tracks: h.present.tracks.map((x) => (x.id === tr.id ? { ...x, duration } : x)) } }));
            }
          });
        }
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Projet illisible."))
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, [projectId, userId]);

  /** Vignettes et formes d'onde des médias d'un projet qui vient d'être ouvert (démonstration, modèle). */
  const showMedia = useCallback((p: Project) => {
    for (const c of [...p.clips, ...(p.videoTracks ?? []).flatMap((t) => t.clips), ...p.layers]) {
      if (c.kind === "photo") setThumbs((t) => ({ ...t, [c.src]: c.src }));
      else void videoThumb(c.src).then((d) => d && setThumbs((t) => ({ ...t, [c.src]: d })));
    }
    for (const tr of p.tracks) {
      const file = files.current.get(tr.src);
      if (file) void readAudioInfo(file).then((info) => info.peaks && setPeaks((k) => ({ ...k, [tr.src]: info.peaks! })));
    }
  }, []);

  // Ouverture d'un modèle enregistré sur l'appareil.
  useEffect(() => {
    if (!templateId || !userId) return;
    let alive = true;
    void listDrafts(userId)
      .then((rows) => {
        if (!alive) return;
        const row = rows.find((r) => r.id === templateId && r.kind === "modele");
        if (!row) return setError("Ce modèle est introuvable sur cet appareil.");
        const urls = row.files.map((f) => (f instanceof Blob && f.size > 0 ? URL.createObjectURL(f) : null));
        const restored = unpackMontage(row.text, (i) => urls[i] ?? null);
        if (!restored || !restored.clips.length) return setError("Ce modèle ne peut pas être relu.");
        row.files.forEach((f, i) => { const url = urls[i]; if (url) files.current.set(url, f); });
        setTpl({ project: restored, title: row.title, slots: templateSlots(restored) });
        showMedia(restored);
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Modèle illisible."))
      .finally(() => alive && setReady(true));
    return () => { alive = false; };
  }, [templateId, userId, showMedia]);

  // « Mes modèles » de l'écran d'accueil du Studio.
  useEffect(() => {
    if (!userId || projectId || templateId) return;
    let alive = true;
    void listDrafts(userId).then((rows) => alive && setModels(rows.filter((r) => r.kind === "modele"))).catch(() => undefined);
    return () => { alive = false; };
  }, [userId, projectId, templateId, tplState]);

  // Moteur : créé quand l'aperçu existe.
  useEffect(() => {
    if (!hasClips || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const engine = new TimelineEngine(canvas, () => projectRef.current);
    engineRef.current = engine;
    const measure = () => setCanvasBox({ left: canvas.offsetLeft, top: canvas.offsetTop, w: canvas.offsetWidth, h: canvas.offsetHeight });
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    if (canvas.parentElement) observer.observe(canvas.parentElement);
    measure();
    return () => {
      observer.disconnect();
      engine.dispose();
      engineRef.current = null;
    };
  }, [hasClips]);

  // Image fixe à chaque modification, hors lecture.
  useEffect(() => {
    if (engineRef.current) engineRef.current.fxTrial = trial ? { fx: trial, amount: trialAmount } : null;
    if (playing || exporting) return;
    let on = true;
    void engineRef.current?.preview(Math.min(time, Math.max(0, total - 0.02))).then(() => on && setStamp((s) => s + 1));
    return () => {
      on = false;
    };
  }, [project, time, playing, exporting, total, hasClips, compare, trial, trialAmount]);

  // Suivi du corps ou du visage : chargé seulement quand un effet en a besoin.
  const fxIds = useMemo(() => [...(project.effects ?? []).map((f) => f.fx), ...(trial ? [trial] : [])].join(","), [project.effects, trial]);
  useEffect(() => {
    const needs = fxNeeds(fxIds ? fxIds.split(",") : []);
    if (!needs.corps && !needs.visage) return setFxState("pret");
    let on = true;
    setFxState("chargement");
    void engineRef.current?.prepareFx().then((ok) => {
      if (!on) return;
      setFxState(ok ? "pret" : "erreur");
      if (ok && !playingRef.current) void engineRef.current?.preview(timeNow.current);
    });
    return () => { on = false; };
  }, [fxIds, hasClips]);

  // Hors lecture, l'image fixe s'anime tant qu'un effet de la bibliothèque est visible.
  const fxLive = Boolean(trial) || (project.effects ?? []).some((f) => time >= f.start && time < f.end);
  useEffect(() => {
    if (!fxLive || playing || exporting || !hasClips) return;
    let raf = 0;
    const began = performance.now();
    const tick = () => { engineRef.current?.refresh((performance.now() - began) / 1000); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [fxLive, playing, exporting, hasClips, stamp]);

  useEffect(() => { setCompare(false); }, [tool, index]);
  useEffect(() => { setPicking(false); setMaskMode(null); }, [tool, pick?.id]);

  // Suivi des mains ou du visage : chargé seulement quand un élément s'y accroche.
  const followsHand = [...project.layers, ...project.overlays].some((e) => e.follow?.type === "main");
  const followsFace = [...project.layers, ...project.overlays].some((e) => e.follow?.type === "visage");
  useEffect(() => {
    if (!followsHand && !followsFace) return setHandState("inactif");
    let on = true;
    if (followsHand && !fxTracker.handsReady()) setHandState("chargement");
    void engineRef.current?.prepareFx().then(() => {
      if (!on) return;
      setHandState(!followsHand ? "inactif" : fxTracker.handsReady() ? "pret" : "erreur");
      if (!playingRef.current) void engineRef.current?.preview(timeNow.current).then(() => on && setStamp((v) => v + 1));
    });
    return () => { on = false; };
  }, [followsHand, followsFace, hasClips]);

  const persist = useCallback(async () => {
    const p = hist.present;
    if (!userId || !p.clips.length) return;
    const { stored, sources } = packMontage(p);
    const list = sources.map((src) => files.current.get(src));
    if (list.some((f) => !f)) throw new Error("Un média du projet est introuvable.");
    await saveDraft({
      id: draftId.current, userId, kind: "montage", title, text: JSON.stringify(stored),
      files: list as File[], updatedAt: Date.now(),
    });
  }, [userId, title, hist.present]);
  const persistRef = useRef(persist);
  persistRef.current = persist;

  // Enregistrement automatique sur l'appareil, et immédiat quand PANU passe en arrière-plan ou que le studio se ferme.
  useEffect(() => {
    if (!ready || !hasClips) return;
    const timer = setTimeout(() => {
      persist().then(() => setSaved("saved"), () => setSaved("error"));
    }, 800);
    return () => clearTimeout(timer);
  }, [ready, hasClips, persist]);
  useEffect(() => {
    if (!ready) return;
    const flush = () => { if (document.hidden) void persistRef.current().catch(() => undefined); };
    document.addEventListener("visibilitychange", flush);
    return () => {
      document.removeEventListener("visibilitychange", flush);
      void persistRef.current().catch(() => undefined);
    };
  }, [ready]);

  // Aperçu de la couverture, refait quand elle change.
  const cover = project.cover ?? null;
  useEffect(() => {
    if (tool !== "couverture" || !cover || playing || exporting) return;
    let on = true;
    const timer = setTimeout(() => {
      const engine = engineRef.current;
      if (!engine) return;
      void engine.coverBlob(cover).then(async (blob) => {
        await engine.preview(Math.min(time, Math.max(0, total - 0.02)));
        if (on && blob) setCoverPreview((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(blob); });
      });
    }, 250);
    return () => {
      on = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, cover?.time, cover?.src, cover?.title, playing, exporting]);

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
    engine.setMonitor(monitorRef.current);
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
    if (at && laneNo === 0) setSel(at.index);
  }

  function clipStart(i: number) {
    let o = 0;
    for (let k = 0; k < i; k++) o += clipLength(project.clips[k]!);
    return o;
  }

  function select(next: Pick | null) {
    setPick(next);
    if (!next) return;
    const element = next.type === "layer" ? project.layers.find((l) => l.id === next.id) : next.type === "overlay" ? project.overlays.find((o) => o.id === next.id) : null;
    if (element && (time < element.start || time >= element.end)) setTime(element.start + Math.min(0.01, (element.end - element.start) / 2));
    if (next.type === "fx") { setTrial(null); setTool("bibliotheque"); }
    else if (next.type === "track") setTool("audio");
    else if (next.type === "layer") setTool("superposition");
    else setTool(project.overlays.find((o) => o.id === next.id)?.kind === "sticker" ? "stickers" : "texte");
  }

  /** Plage d'un nouvel élément posé à la position du curseur de lecture. */
  function spanAt(length: number) {
    const start = Math.min(time, Math.max(0, total - 1));
    return { start, end: Math.max(start + MIN_CLIP, Math.min(total, start + length)) };
  }

  function addMedia(event: ChangeEvent<HTMLInputElement>) {
    const list = Array.from(event.target.files ?? []);
    event.target.value = "";
    void addFiles(list);
  }
  // Capture remise par la caméra PANU (« Ouvrir dans le Studio de montage »).
  useEffect(() => {
    if (projectId) return;
    const handed = takeStudioHandoff();
    if (handed.length) void addFiles(handed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** Raccourci de l'écran Créer : ouvre l'outil demandé sur le montage qui vient de recevoir ses médias. */
  function openEntry(first: Clip) {
    if (!entry) return;
    setNotice(ENTRY_INFO[entry].notice);
    if (entry === "photo") setTool("filtres");
    else if (entry === "autocut") { setAdvanced(true); setTool("rythme"); }
    else if (entry === "detourage") setTool("bibliotheque");
    else if (entry === "effets") {
      setTool("bibliotheque");
      if (entryFx && FX_BY_ID.has(entryFx)) { setTrial(entryFx); setTrialAmount(1); }
    } else if (entry === "legendes") {
      const preset = TEXT_PRESETS.find((t) => t.style.kind === "sous-titre");
      if (!preset) return setTool("texte");
      const o: Overlay = { id: crypto.randomUUID(), content: preset.sample, start: 0, end: Math.min(4, clipLength(first)), x: 0.5, animated: false, ...preset.style };
      apply((p) => ({ ...p, overlays: [...p.overlays, o] }));
      setAllRows(true);
      setPick({ type: "overlay", id: o.id });
      setTool("texte");
    }
  }

  /** Collage : la première photo porte la durée, toutes les photos remplissent les cases d'un écran partagé. */
  async function addCollage(list: File[]) {
    const photos = list.filter((f) => f.type.startsWith("image/") && f.size > 0 && f.size <= MEDIA_MAX_BYTES).slice(0, COLLAGE_MAX);
    stopPlayback();
    setImporting(true);
    setError(null);
    const read: { url: string; name: string }[] = [];
    for (const file of photos) {
      const url = URL.createObjectURL(file);
      try {
        await readMediaSize(url, "photo");
        files.current.set(url, file);
        setThumbs((t) => ({ ...t, [url]: url }));
        read.push({ url, name: file.name });
      } catch {
        URL.revokeObjectURL(url);
      }
    }
    setImporting(false);
    const layout = collageLayout(read.length);
    const head = read[0];
    if (!layout || !head) {
      for (const r of read) { files.current.delete(r.url); URL.revokeObjectURL(r.url); }
      setError("Choisissez au moins deux photos lisibles pour faire un collage (quatre au plus).");
      return;
    }
    const base = newClip(crypto.randomUUID(), head.url, head.name, 0, "photo");
    const cells = splitSlots(layout);
    const placed: MediaLayer[] = read.map((r, i) => ({
      id: crypto.randomUUID(), kind: "photo", src: r.url, name: r.name, start: 0, end: clipLength(base),
      ...slotPlacement(cells[i]!, size.w, size.h), rotation: 0, opacity: 1, inPoint: 0, duration: 0, volume: 1, cover: true,
    }));
    apply((p) => ({ ...p, clips: [base], layers: placed }));
    setAllRows(true);
    setTool("superposition");
    setNotice(`${list.length > read.length ? `Les ${read.length} premières photos lisibles ont été placées. ` : ""}${ENTRY_INFO.collage.notice}`);
  }

  async function addFiles(list: File[]) {
    if (!list.length) return;
    if (entry === "collage" && !project.clips.length) return addCollage(list);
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
      setPick(null);
      setSel(project.clips.length);
      if (!project.clips.length) openEntry(added[0]!);
    }
  }

  async function addLayers(event: ChangeEvent<HTMLInputElement>) {
    const list = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!list.length) return;
    stopPlayback();
    setError(null);
    const added: MediaLayer[] = [];
    const refused: string[] = [];
    for (const file of list) {
      const isImage = file.type.startsWith("image/");
      if ((!isImage && !resolveVideoMime(file)) || file.size === 0 || file.size > MEDIA_MAX_BYTES) {
        refused.push(file.name);
        continue;
      }
      const url = URL.createObjectURL(file);
      try {
        const kind = isImage ? "photo" as const : "video" as const;
        const info = await readMediaSize(url, kind);
        const duration = kind === "video" ? (info.duration > 0 ? info.duration : await readVideoDuration(url)) : 0;
        if (kind === "video" && (!Number.isFinite(duration) || duration < MIN_CLIP)) throw new Error("durée");
        added.push({
          id: crypto.randomUUID(), kind, src: url, name: file.name, ...spanAt(kind === "video" ? duration : 4),
          x: 0.5, y: 0.5 - added.length * 0.06, width: layerWidth.current, aspect: info.w / info.h, rotation: 0, opacity: 1, inPoint: 0, duration, volume: 1,
        });
        files.current.set(url, file);
        if (isImage) setThumbs((t) => ({ ...t, [url]: url }));
        else void videoThumb(url).then((d) => d && setThumbs((t) => ({ ...t, [url]: d })));
      } catch {
        URL.revokeObjectURL(url);
        refused.push(file.name);
      }
    }
    if (refused.length) setError(`Non ajouté (format illisible ou fichier trop lourd) : ${refused.join(", ")}`);
    const last = added[added.length - 1];
    if (last) {
      apply((p) => ({ ...p, layers: [...p.layers, ...added] }));
      select({ type: "layer", id: last.id });
      if (time < last.start || time >= last.end) setTime(last.start + Math.min(0.01, (last.end - last.start) / 2));
    }
  }

  async function addSound(file: File, kind: AudioTrack["kind"], at: number, sfx?: { id: string; label: string }, label?: string) {
    if (!file.type.startsWith("audio/") && !file.type.startsWith("video/webm")) {
      setError("Choisissez un fichier audio (MP3, M4A, WAV…).");
      return;
    }
    stopPlayback();
    const url = register(file);
    const info = await readAudioInfo(file);
    if (info.peaks) setPeaks((p) => ({ ...p, [url]: info.peaks! }));
    const tr: AudioTrack = {
      id: crypto.randomUUID(), kind, src: url, name: kind === "voix" ? "Voix off" : sfx?.label ?? label ?? file.name, at, volume: kind === "voix" ? 1 : 0.8, effect: "aucun", ...(sfx ? { sfx: sfx.id } : {}),
      ...(info.duration ? { duration: info.duration, length: Math.max(MIN_CLIP, Math.min(info.duration, Math.max(MIN_CLIP, total - at))) } : {}),
    };
    apply((p) => ({ ...p, tracks: [...p.tracks, tr] }));
    select({ type: "track", id: tr.id });
  }

  /** Son de la bibliothèque PANU : fabriqué sur l'appareil, puis posé comme un son normal du projet. */
  function addSfx(id: string) {
    const def = SFX_BY_ID.get(id);
    const file = def ? sfxFile(id) : null;
    if (def && file) void addSound(file, "musique", Math.min(time, Math.max(0, total - 0.1)), { id, label: def.label });
  }

  /** Durée d'un effet sonore : le son est refabriqué à cette durée et remplace le fichier de la piste. */
  function setSfxSeconds(seconds: number) {
    const def = track?.sfx ? SFX_BY_ID.get(track.sfx) : undefined;
    if (!track || !def) return;
    const wanted = sfxSeconds(def, seconds);
    const file = sfxFile(def.id, { seconds: wanted });
    if (!file) return;
    const url = register(file);
    void readAudioInfo(file).then((info) => { if (info.peaks) setPeaks((p) => ({ ...p, [url]: info.peaks! })); });
    const { start: _s, ...rest } = track;
    apply((p) => ({ ...p, tracks: p.tracks.map((t) => (t.id === track.id ? { ...rest, src: url, duration: wanted, length: Math.max(MIN_CLIP, Math.min(wanted, Math.max(MIN_CLIP, total - track.at))) } : t)) }), `sfxd-${track.id}`);
  }

  function addAudio(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void addSound(file, "musique", Math.min(time, Math.max(0, total - 1)));
  }

  async function startVoice() {
    const engine = engineRef.current;
    if (!engine || recording) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Ce navigateur ne permet pas d'enregistrer la voix.");
      return;
    }
    stopPlayback();
    setError(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError("Micro refusé ou indisponible : autorisez le micro pour PANU dans les réglages du téléphone.");
      return;
    }
    const rec = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const at = time >= total - 0.3 ? 0 : time;
    voice.current = { rec, stream, at, chunks };
    rec.start();
    setRecording(true);
    setPlaying(true);
    engine.setMonitor(muteRec ? 0 : 1);
    try {
      await engine.play(at, { onTime: setTime });
    } finally {
      engine.setMonitor(monitorRef.current);
      setPlaying(false);
      const v = voice.current;
      voice.current = null;
      if (v) {
        await new Promise<void>((resolve) => {
          v.rec.onstop = () => resolve();
          v.rec.stop();
        });
        v.stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        const type = v.rec.mimeType.split(";")[0] || "audio/webm";
        const file = new File(v.chunks, `voix-off-${Date.now()}.${type.includes("mp4") ? "m4a" : "webm"}`, { type: type.replace("video/", "audio/") });
        if (file.size < 600) setError("Aucun son n'a été enregistré.");
        else await addSound(file, "voix", v.at);
      }
    }
  }

  /** Modifie la séquence sélectionnée, quelle que soit sa piste. */
  const editClip = (fn: (c: Clip) => Clip, tag?: string) => {
    const id = clip?.id;
    if (id) apply((p) => withLane(p, laneNo, (clips) => clips.map((c) => (c.id === id ? fn(c) : c))), tag);
  };
  const patchClip = (patch: Partial<Clip>, tag?: string) => editClip((c) => ({ ...c, ...patch }), tag);
  /** Pose ou retire un réglage facultatif de la séquence (courbe de vitesse, stabilisation, flou, distorsion, parallaxe, objets suivis). */
  const setClipKey = <K extends "ramp" | "stab" | "mblur" | "distort" | "parallax" | "tracks">(key: K, value: NonNullable<Clip[K]> | null, tag?: string) =>
    editClip((c) => {
      const next = { ...c };
      delete next[key];
      return value === null ? next : ({ ...next, [key]: value } as Clip);
    }, tag ? `${tag}-${clip?.id ?? ""}` : undefined);
  const editLane = (fn: (clips: Clip[]) => Clip[], tag?: string) => apply((p) => withLane(p, laneNo, fn), tag);

  function cancelJob() {
    job.current++;
    setBusy(null);
  }
  const jobError = (e: unknown) => setError(e instanceof Error ? e.message : "L'analyse a échoué sur cet appareil.");

  /** Stabilisation : mesure la trajectoire de l'image de la séquence sélectionnée. */
  async function measureStab() {
    if (!clip || clip.kind !== "video") return;
    stopPlayback();
    const mine = ++job.current;
    const id = clip.id, ln = laneNo;
    setError(null);
    setBusy({ kind: "stab", label: "Mesure des tremblements…", done: 0 });
    try {
      const r = await measureShake(clip.src, clip.start, clip.end, (d) => { if (job.current === mine) setBusy((b) => b && { ...b, done: d }); }, () => job.current === mine);
      if (!r || job.current !== mine) return;
      setShake(r.shake);
      const path = r.path.map(([x, y]): [number, number] => [round(x, 5), round(y, 5)]);
      apply((p) => withLane(p, ln, (clips) => clips.map((c) => (c.id === id ? { ...c, stab: { level: c.stab?.level ?? "moyen", amount: c.stab?.amount ?? 1, from: r.from, step: r.step, path, ...(r.times ? { times: r.times } : {}) } } : c))));
    } catch (e) {
      jobError(e);
    } finally {
      if (job.current === mine) setBusy(null);
    }
  }

  /** Suivi d'objet : le motif touché dans l'aperçu est cherché image par image dans la séquence. */
  async function trackAt(pt: { x: number; y: number }) {
    const engine = engineRef.current;
    setPicking(false);
    if (!engine || !clip || clip.kind !== "video" || laneNo !== 0) return;
    if (sourceNow === null) return setError("Placez d'abord le curseur de lecture sur la séquence sélectionnée.");
    const uv = engine.sourcePoint(pt.x, pt.y);
    if (!uv) return setError("Touchez un point situé sur l'image de la vidéo.");
    const mine = ++job.current;
    const id = clip.id;
    const name = `Objet ${(clip.tracks?.length ?? 0) + 1}`;
    setError(null);
    setBusy({ kind: "suivi", label: "Suivi de l'objet…", done: 0 });
    try {
      const r = await trackObject(clip.src, clip.start, clip.end, sourceNow, uv.u, uv.v, crypto.randomUUID(), name, (d) => { if (job.current === mine) setBusy((b) => b && { ...b, done: d }); }, () => job.current === mine);
      if (!r || job.current !== mine) return;
      const track = { ...r.track, pts: r.track.pts.map(([x, y]): [number, number] => [round(x, 4), round(y, 4)]) };
      apply((p) => ({ ...p, clips: p.clips.map((c) => (c.id === id ? { ...c, tracks: [...(c.tracks ?? []), track] } : c)) }));
      if (r.lost > 0.25) setNotice(`${name} n'a pas été retrouvé sur ${Math.round(r.lost * 100)} % de la séquence (sorti du cadre ou trop transformé) : sa dernière position connue est gardée sur ces images.`);
    } catch (e) {
      jobError(e);
    } finally {
      if (job.current === mine) setBusy(null);
    }
  }

  /** Lecture inversée : fabrique le fichier inversé, ou remet la séquence d'origine quand elle est encore connue. */
  async function reverseClip() {
    if (!clip || clip.kind !== "video") return;
    stopPlayback();
    const before = clip.reversed ? originals.current.get(clip.src) : undefined;
    if (before) {
      editClip((c) => {
        const { reversed: _r, ramp: _p, stab: _s, tracks: _t, ...rest } = c;
        return {
          ...rest, src: before.src, name: before.name, duration: before.duration, start: before.start, end: before.end,
          ...(before.ramp ? { ramp: before.ramp } : {}), ...(before.stab ? { stab: before.stab } : {}), ...(before.tracks ? { tracks: before.tracks } : {}),
        };
      });
      return;
    }
    const mine = ++job.current;
    const origin = clip, ln = laneNo;
    setError(null);
    setBusy({ kind: "inverse", label: "Fabrication de la vidéo inversée…", done: 0 });
    try {
      const file = await reverseVideo(origin.src, files.current.get(origin.src), origin.start, origin.end, origin.name, (d) => { if (job.current === mine) setBusy((b) => b && { ...b, done: d }); }, () => job.current === mine);
      if (!file || job.current !== mine) return;
      if (file.size < 2000) throw new Error("Le fichier inversé est vide : ce navigateur n'a pas pu l'enregistrer.");
      const url = register(file);
      const duration = await readVideoDuration(url);
      if (!Number.isFinite(duration) || duration < MIN_CLIP) throw new Error("La vidéo inversée ne peut pas être relue sur cet appareil.");
      originals.current.set(url, origin);
      void videoThumb(url).then((d) => d && setThumbs((t) => ({ ...t, [url]: d })));
      apply((p) => withLane(p, ln, (clips) => clips.map((c) => {
        if (c.id !== origin.id) return c;
        const { ramp, stab: _s, tracks: _t, reversed: _r, ...rest } = c;
        const span = c.end - c.start;
        // La courbe de vitesse est retournée avec la séquence.
        const mirrored = ramp?.length ? sortRamp(ramp.map((pt) => ({ t: Math.min(duration, Math.max(0, ((span - (pt.t - c.start)) / span) * duration)), v: pt.v }))) : [];
        const name = c.reversed ? c.name.replace(/ \(inversée\)$/, "") : `${c.name} (inversée)`;
        return { ...rest, src: url, name, duration, start: 0, end: duration, ...(mirrored.length ? { ramp: mirrored } : {}), ...(c.reversed ? {} : { reversed: true }) };
      })));
    } catch (e) {
      jobError(e);
    } finally {
      if (job.current === mine) setBusy(null);
    }
  }

  const setMarkers = (list: number[]) => apply((p) => {
    const { markers: _m, ...rest } = p;
    return list.length ? { ...rest, markers: list } : rest;
  });
  /** Rythme : battements d'un son du montage, convertis en repères de la timeline. */
  async function detectBeatsOf(trackId: string) {
    const tr = project.tracks.find((t) => t.id === trackId);
    const file = tr ? files.current.get(tr.src) : undefined;
    if (!tr || !file) return setError("Ce son est introuvable sur cet appareil.");
    setBeatBusy(true);
    setError(null);
    try {
      const r = await analyseBeats(file);
      const rate = tr.effect === "grave" ? 0.8 : tr.effect === "aigue" ? 1.35 : 1;
      const end = Math.min(total, trackEnd(tr, total));
      const marks = cleanMarkers(r.beats.map((b) => tr.at + (b - (tr.start ?? 0)) / rate).filter((t) => t >= tr.at && t <= end), total);
      setBpm(r.bpm ? Math.round(r.bpm * rate) : null);
      if (marks.length) setMarkers(marks);
      else setNotice("Aucun battement net n'a été trouvé dans la partie de ce son utilisée par le montage. Vous pouvez poser les repères à la main.");
      setAllRows(true);
    } catch (e) {
      jobError(e);
    } finally {
      setBeatBusy(false);
    }
  }

  /** Change la séquence sélectionnée de piste vidéo et la garde sélectionnée. */
  function moveLane(to: number) {
    if (!clip) return;
    stopPlayback();
    const id = clip.id;
    const next = moveToLane(project, laneNo, index, to, crypto.randomUUID());
    if (!next) return setError("Ce déplacement est impossible : la piste principale doit garder au moins une séquence, et le montage accepte trois pistes supplémentaires au plus.");
    apply(() => next);
    const main = next.clips.findIndex((c) => c.id === id);
    const n = (next.videoTracks ?? []).findIndex((t) => t.clips.some((c) => c.id === id));
    setPick(null);
    setLane(main >= 0 ? 0 : n + 1);
    setSel(main >= 0 ? main : (next.videoTracks?.[n]?.clips.findIndex((c) => c.id === id) ?? 0));
    setAllRows(true);
  }

  /** Accroche (ou détache) un texte, un sticker ou une superposition à une cible suivie. */
  function setFollow(type: "overlay" | "layer", id: string, follow: Follow | null) {
    const at = engineRef.current?.report.anchors.get(id);
    const place = <T extends { x: number; y: number; follow?: Follow }>(e: T): T => {
      const { follow: _f, ...rest } = e;
      // Accroché : la position devient un écart nul par rapport à la cible. Détaché : l'élément reste où il se trouvait.
      return (follow ? { ...rest, x: 0.5, y: e.follow ? e.y : 0.5, follow } : { ...rest, x: at ? Math.min(0.98, Math.max(0.02, e.x + at.x - 0.5)) : e.x, y: at ? Math.min(0.98, Math.max(0.02, e.y + at.y - 0.5)) : e.y }) as T;
    };
    apply((p) => (type === "layer" ? { ...p, layers: p.layers.map((l) => (l.id === id ? place(l) : l)) } : { ...p, overlays: p.overlays.map((o) => (o.id === id ? place(o) : o)) }));
  }
  /** Nouveau texte ou sticker déjà accroché à une cible (objet suivi, main, visage). */
  function attachNew(kind: "texte" | "sticker", follow: Follow) {
    const span = follow.type === "objet" && clip ? { start: clipBegin, end: Math.min(total, clipBegin + clipLength(clip)) } : { start: 0, end: total };
    const o: Overlay = kind === "sticker"
      ? { id: crypto.randomUUID(), kind: "sticker", content: "⭐", ...span, x: 0.5, y: 0.5, size: 110, color: "#ffffff", animated: false, follow }
      : { id: crypto.randomUUID(), kind: "texte", content: "Texte", ...span, x: 0.5, y: 0.42, size: 56, color: "#ffffff", animated: false, shadow: true, follow };
    apply((p) => ({ ...p, overlays: [...p.overlays, o] }));
    setAllRows(true);
    setPick({ type: "overlay", id: o.id });
    setTool(kind === "sticker" ? "stickers" : "texte");
  }
  const followTargets = project.clips.flatMap((c, i) => (c.tracks ?? []).map((t) => ({ label: `${t.name} (séquence ${i + 1})`, follow: { type: "objet", clip: c.id, track: t.id } as Follow })));
  const patchAll = (patch: Partial<Clip>) => apply((p) => ({ ...p, clips: p.clips.map((c) => ({ ...c, ...patch })) }));
  const patchOverlay = (id: string, patch: Partial<Overlay>, tag?: string) =>
    apply((p) => ({ ...p, overlays: p.overlays.map((o) => (o.id === id ? { ...o, ...patch } : o)) }), tag ? `${tag}-${id}` : undefined);
  const clearOverlay = (id: string, keys: (keyof Overlay)[]) =>
    apply((p) => ({ ...p, overlays: p.overlays.map((o) => (o.id === id ? (Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k as keyof Overlay))) as unknown as Overlay) : o)) }));
  const patchLayer = (id: string, patch: Partial<MediaLayer>, tag?: string) =>
    apply((p) => ({ ...p, layers: p.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) }), tag ? `${tag}-${id}` : undefined);
  const patchTrack = (id: string, patch: Partial<AudioTrack>, tag?: string) =>
    apply((p) => ({ ...p, tracks: p.tracks.map((t) => (t.id === id ? { ...t, ...patch } : t)) }), tag ? `${tag}-${id}` : undefined);

  function addText(preset: TextPreset) {
    const o: Overlay = {
      id: crypto.randomUUID(), content: preset.sample, ...spanAt(4), x: 0.5, animated: false, ...preset.style,
    };
    apply((p) => ({ ...p, overlays: [...p.overlays, o] }));
    select({ type: "overlay", id: o.id });
  }

  function addSticker(char: string) {
    const o: Overlay = { id: crypto.randomUUID(), kind: "sticker", content: char, ...spanAt(4), x: 0.5, y: 0.4, size: 120, color: "#ffffff", animated: false, animIn: "zoom", animOut: "fondu" };
    apply((p) => ({ ...p, overlays: [...p.overlays, o] }));
    // Le sticker vient d'être créé : il n'est pas encore dans `project`, l'outil est donc choisi ici.
    setPick({ type: "overlay", id: o.id });
    setTool("stickers");
  }

  /** Bibliothèque : un effet choisi remplace l'effet sélectionné sur la timeline, sinon il passe à l'essai dans l'aperçu. */
  function tryFx(id: string) {
    if (fxSpan) apply((p) => ({ ...p, effects: (p.effects ?? []).map((f) => (f.id === fxSpan.id ? { ...f, fx: id } : f)) }));
    else { setTrial(id); setTrialAmount(1); }
  }
  function addFx() {
    if (!trial) return;
    const span = { ...newFxSpan(crypto.randomUUID(), trial, time, total), amount: trialAmount };
    apply((p) => ({ ...p, effects: [...(p.effects ?? []), span] }));
    setTrial(null);
    setPick({ type: "fx", id: span.id });
    setAllRows(true);
  }
  const patchFx = (patch: { amount?: number; start?: number; end?: number; amountKeys?: NonNullable<FxSpan["amountKeys"]> }, tag?: string) => {
    if (fxSpan) apply((p) => ({ ...p, effects: (p.effects ?? []).map((f) => (f.id === fxSpan.id ? { ...f, ...patch } : f)) }), tag);
  };

  function toggleFavorite(key: string) {
    setFavorites((old) => {
      const next = new Set(old);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      localStorage.setItem(FAV_KEY, JSON.stringify([...next]));
      return next;
    });
  }

  const canSplit = fxSpan ? time - fxSpan.start >= MIN_CLIP && fxSpan.end - time >= MIN_CLIP : track ? time - track.at >= MIN_CLIP && trackEnd(track, total) - time >= MIN_CLIP
    : layer ? time - layer.start >= MIN_CLIP && layer.end - time >= MIN_CLIP
      : overlay ? time - overlay.start >= MIN_CLIP && overlay.end - time >= MIN_CLIP
        : hasClips;

  /** Coupe l'élément sélectionné (ou la séquence sous le curseur) à la position de lecture. */
  function splitSelection() {
    const id = crypto.randomUUID();
    if (fxSpan) {
      const parts = splitSpan(fxSpan, time, id);
      if (parts) apply((p) => ({ ...p, effects: (p.effects ?? []).flatMap((f) => (f.id === fxSpan.id ? parts : [f])) }));
    } else if (track) {
      const parts = splitTrack(track, time, id, total);
      if (parts) apply((p) => ({ ...p, tracks: p.tracks.flatMap((t) => (t.id === track.id ? parts : [t])) }));
    } else if (layer) {
      const parts = splitLayer(layer, time, id);
      if (parts) apply((p) => ({ ...p, layers: p.layers.flatMap((l) => (l.id === layer.id ? parts : [l])) }));
    } else if (overlay) {
      const parts = splitSpan(overlay, time, id);
      if (parts) apply((p) => ({ ...p, overlays: p.overlays.flatMap((o) => (o.id === overlay.id ? parts : [o])) }));
    } else editLane((clips) => splitAt(clips, laneTime, id));
  }

  function deleteSelection() {
    stopPlayback();
    if (pick) {
      const id = pick.id;
      apply((p) => ({ ...p, tracks: p.tracks.filter((t) => t.id !== id), layers: p.layers.filter((l) => l.id !== id), overlays: p.overlays.filter((o) => o.id !== id), ...(p.effects ? { effects: p.effects.filter((f) => f.id !== id) } : {}) }));
      setPick(null);
    } else {
      if (laneNo === 0 && project.clips.length < 2 && project.videoTracks?.length) return setError("La piste principale doit garder au moins une séquence tant que d'autres pistes vidéo existent.");
      editLane((clips) => removeClip(clips, index));
      setSel(Math.max(0, index - 1));
    }
  }

  function duplicateSelection() {
    const id = crypto.randomUUID();
    if (fxSpan) apply((p) => ({ ...p, effects: [...(p.effects ?? []), { ...fxSpan, id }] }));
    else if (overlay) apply((p) => ({ ...p, overlays: [...p.overlays, { ...overlay, id, x: Math.min(0.95, overlay.x + 0.05), y: Math.min(0.95, overlay.y + 0.05) }] }));
    else if (layer) apply((p) => ({ ...p, layers: [...p.layers, { ...layer, id, x: Math.min(0.95, layer.x + 0.05), y: Math.min(0.95, layer.y + 0.05) }] }));
    else if (track) apply((p) => ({ ...p, tracks: [...p.tracks, { ...track, id }] }));
    else editLane((clips) => duplicateClip(clips, index, id));
    if (pick) setPick({ type: pick.type, id });
  }

  async function clipToOverlay() {
    if (!clip || laneNo !== 0 || project.clips.length < 2) return;
    stopPlayback();
    const info = await readMediaSize(clip.src, clip.kind).catch(() => null);
    if (!info) return setError("Ce média ne peut pas être relu.");
    const id = clip.id;
    apply((p) => {
      const i = p.clips.findIndex((c) => c.id === id);
      const moved = clipToLayer(p.clips, i, info.w / info.h);
      return moved ? { ...p, clips: moved.clips, layers: [...p.layers, moved.layer] } : p;
    });
    setSel(Math.max(0, index - 1));
    select({ type: "layer", id });
  }

  function layerToMain() {
    if (!layer) return;
    stopPlayback();
    const id = layer.id;
    apply((p) => {
      const l = p.layers.find((x) => x.id === id);
      return l ? { ...p, layers: p.layers.filter((x) => x.id !== id), clips: [...p.clips, layerToClip(l)] } : p;
    });
    setPick(null);
    setSel(project.clips.length);
    setTool("couper");
  }

  const point = (event: PointerEvent<HTMLElement>, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    return { x: (event.clientX - r.left) / r.width, y: (event.clientY - r.top) / r.height };
  };
  function stageDown(event: PointerEvent<HTMLCanvasElement>) {
    if (playing) return;
    const pt = point(event, event.currentTarget);
    if (picking) return void trackAt(pt);
    const anchors = engineRef.current?.report.anchors;
    const hit = hitTest(project, pt.x, pt.y, time, (id) => anchors?.get(id) ?? null);
    if (!hit) {
      setPick(null);
      return;
    }
    const item = hit.type === "layer" ? project.layers.find((l) => l.id === hit.id) : project.overlays.find((o) => o.id === hit.id);
    if (!item) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const shown = keyframePose(item.keys, time - item.start) ?? item;
    // Élément accroché : sa position est un écart par rapport à la cible, que le glissement doit conserver.
    const a = item.follow ? anchors?.get(item.id) : undefined;
    const sx = a ? a.x - 0.5 : 0, sy = a ? a.y - 0.5 : 0;
    drag.current = { ...hit, dx: shown.x + sx - pt.x, dy: shown.y + sy - pt.y, sx, sy };
    select(hit);
  }
  function stageMove(event: PointerEvent<HTMLCanvasElement>) {
    const d = drag.current;
    if (!d) return;
    const pt = point(event, event.currentTarget);
    const pos = { x: Math.min(0.98, Math.max(0.02, pt.x + d.dx)) - d.sx, y: Math.min(0.98, Math.max(0.02, pt.y + d.dy)) - d.sy };
    const item = d.type === "layer" ? project.layers.find((l) => l.id === d.id) : project.overlays.find((o) => o.id === d.id);
    // Avec des images clés, déplacer l'élément pose ou corrige l'image clé de l'instant du curseur.
    const patch = item?.keys?.length ? { keys: upsertKey(item.keys, time - item.start, pos, item) } : pos;
    if (d.type === "layer") patchLayer(d.id, patch, "pos");
    else patchOverlay(d.id, patch, "pos");
  }
  function gripDown(event: PointerEvent<HTMLSpanElement>) {
    const canvas = canvasRef.current;
    const box = pick && pick.type !== "track" && pick.type !== "fx" ? elementBox(project, { type: pick.type, id: pick.id }) : null;
    if (!canvas || !box) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const r = canvas.getBoundingClientRect();
    const cx = r.left + box.x * r.width;
    const cy = r.top + box.y * r.height;
    grip.current = { cx, cy, d0: Math.max(8, Math.hypot(event.clientX - cx, event.clientY - cy)), base: layer ? layer.width : overlay?.size ?? 64 };
  }
  function gripMove(event: PointerEvent<HTMLSpanElement>) {
    const g = grip.current;
    if (!g) return;
    const f = Math.hypot(event.clientX - g.cx, event.clientY - g.cy) / g.d0;
    if (layer) patchLayer(layer.id, { width: Math.min(1.5, Math.max(0.08, g.base * f)) }, "w");
    else if (overlay) patchOverlay(overlay.id, { size: Math.round(Math.min(320, Math.max(20, g.base * f))) }, "size");
  }

  /** Arrêt sur image : l'image affichée devient une photo de 2 s insérée à la position du curseur. */
  async function freezeFrame() {
    const engine = engineRef.current;
    if (!engine || !clip || clip.kind !== "video" || laneNo !== 0) return;
    stopPlayback();
    await engine.preview(time);
    const blob = await engine.grabFrame();
    if (!blob) return setError("L'image de cet instant ne peut pas être lue.");
    const url = register(new File([blob], `arret-sur-image-${Math.round(time * 10) / 10}s.jpg`, { type: "image/jpeg" }));
    setThumbs((t) => ({ ...t, [url]: url }));
    const still = { ...newClip(crypto.randomUUID(), url, "Arrêt sur image", 0, "photo"), end: 2, filter: clip.filter, adjust: { ...clip.adjust }, keep: true };
    apply((p) => ({ ...p, clips: freezeAt(p.clips, time, crypto.randomUUID(), still) ?? p.clips }));
  }

  /** Écran partagé : les superpositions visibles au curseur remplissent les cases, dans l'ordre des calques. */
  function splitScreen(layout: SplitLayout) {
    const cells = splitSlots(layout);
    const ids = visibleLayers.slice(0, cells.length).map((l) => l.id);
    if (ids.length < cells.length) return;
    apply((p) => ({
      ...p,
      layers: p.layers.map((l) => {
        const cell = cells[ids.indexOf(l.id)];
        if (!cell) return l;
        const { keys: _k, mask: _m, ...rest } = l;
        return { ...rest, ...slotPlacement(cell, size.w, size.h), rotation: 0, cover: true };
      }),
    }));
  }

  function setChroma(on: boolean) {
    if (!layer) return;
    apply((p) => ({ ...p, layers: p.layers.map((l) => {
      if (l.id !== layer.id) return l;
      const { chroma: _c, ...rest } = l;
      return on ? { ...rest, chroma: { ...DEFAULT_CHROMA } } : rest;
    }) }));
  }

  function keepMedia(src: string, keep: boolean) {
    const mark = <T extends { src: string; keep?: boolean }>(m: T): T => {
      if (m.src !== src) return m;
      const { keep: _k, ...rest } = m;
      return (keep ? { ...rest, keep: true } : rest) as T;
    };
    apply((p) => ({
      ...p, clips: p.clips.map(mark), layers: p.layers.map(mark),
      ...(p.videoTracks ? { videoTracks: p.videoTracks.map((t) => ({ ...t, clips: t.clips.map(mark) })) } : {}),
    }));
  }

  async function saveTemplate() {
    if (!userId || !project.clips.length) return;
    setTplState("saving");
    try {
      const { stored, sources } = packMontage(project);
      const list = sources.map((src) => files.current.get(src));
      if (list.some((f) => !f)) throw new Error("Un média du projet est introuvable.");
      await saveDraft({ id: crypto.randomUUID(), userId, kind: "modele", title: title.trim() || "Modèle sans titre", text: JSON.stringify(stored), files: list as File[], updatedAt: Date.now() });
      setTplState("saved");
    } catch {
      setTplState("error");
    }
  }

  async function openDemo() {
    setDemoBusy(true);
    setError(null);
    try {
      const demo = await buildDemoProject(register, () => crypto.randomUUID());
      setTitle("Démonstration PANU Effect Studio");
      setHist({ past: [], present: demo, future: [] });
      showMedia(demo);
      setAdvanced(true);
      localStorage.setItem(MODE_KEY, "avance");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Le projet de démonstration n'a pas pu être créé.");
    } finally {
      setDemoBusy(false);
    }
  }

  async function pickSlot(slot: TemplateSlot, file: File) {
    const isImage = file.type.startsWith("image/");
    if ((!isImage && !resolveVideoMime(file)) || file.size === 0 || file.size > MEDIA_MAX_BYTES) return setError(`Non ajouté (format illisible ou fichier trop lourd) : ${file.name}`);
    setTplBusy(true);
    setError(null);
    const url = register(file);
    try {
      const kind = isImage ? "photo" as const : "video" as const;
      const info = await readMediaSize(url, kind);
      const duration = kind === "video" ? (info.duration > 0 ? info.duration : await readVideoDuration(url)) : 0;
      if (kind === "video" && (!Number.isFinite(duration) || duration < MIN_CLIP)) throw new Error("durée");
      setFills((m) => new Map(m).set(slot.src, { src: url, name: file.name, kind, duration, aspect: info.w / info.h }));
    } catch {
      setError(`Ce média ne peut pas être lu : ${file.name}`);
    } finally {
      setTplBusy(false);
    }
  }

  function openTemplate() {
    if (!tpl) return;
    const filled = fillTemplate(tpl.project, fills);
    setTitle(tpl.title);
    setHist({ past: [], present: filled, future: [] });
    showMedia(filled);
    setTpl(null);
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
    setPick(null);
    setSheet(false);
    setExp({ step: "running" });
    let hidden = false;
    const onHide = () => {
      if (!document.hidden) return;
      hidden = true;
      engine.stop();
    };
    document.addEventListener("visibilitychange", onHide);
    const lock = await ((navigator as Navigator & { wakeLock?: WakeLock }).wakeLock?.request?.("screen") ?? Promise.resolve(null)).catch(() => null);
    try {
      await persist().catch(() => undefined);
      const coverBlob = project.cover ? await engine.coverBlob(project.cover) : null;
      const file = await engine.play(0, { record: true, onTime: setTime, fps, bitrate: exportRate(project.quality ?? 720, total, VIDEO_MAX_BYTES, level) });
      if (!file) {
        setExp(hidden ? { step: "error", message: "L'export s'est arrêté parce que PANU n'était plus à l'écran. Le montage est enregistré : relancez l'export en gardant PANU ouvert." } : null);
        return;
      }
      if (file.size > VIDEO_MAX_BYTES) {
        setExp({ step: "error", message: `Le fichier obtenu (${Math.round(file.size / 1048576)} Mo) dépasse la limite de publication. Choisissez une qualité plus basse puis relancez l'export.` });
        return;
      }
      if (file.size < 2000) throw new Error("Le fichier produit est vide : ce navigateur n'a pas pu enregistrer la vidéo.");
      const id = crypto.randomUUID();
      const coverFile = coverBlob ? new File([coverBlob], "couverture.jpg", { type: "image/jpeg" }) : null;
      await saveDraft({ id, userId, kind: "video", title: title.trim() || (project.cover?.title.trim() ?? ""), text: "", files: coverFile ? [file, coverFile] : [file], updatedAt: Date.now() });
      setExp({ step: "done", id, file });
      // La vidéo est terminée : on passe à l'aperçu de publication, jamais de retour au montage.
      void navigate({ to: "/creer/apercu", search: { draft: id } });
    } catch (e) {
      setExp({ step: "error", message: e instanceof Error ? e.message : "L'export a échoué." });
    } finally {
      document.removeEventListener("visibilitychange", onHide);
      void lock?.release().catch(() => undefined);
    }
  }

  /** Montage fait uniquement de photos : l'image composée peut aussi être enregistrée comme photo à publier. */
  const photoOnly = project.clips.length > 0 && project.clips.every((c) => c.kind === "photo") && project.layers.every((l) => l.kind === "photo") && !(project.videoTracks ?? []).some((t) => t.clips.length);
  const [photoBusy, setPhotoBusy] = useState(false);
  async function savePhoto() {
    const engine = engineRef.current;
    if (!engine || !userId || photoBusy) return;
    stopPlayback();
    setError(null);
    setPick(null);
    setPhotoBusy(true);
    try {
      await persist().catch(() => undefined);
      const blob = await engine.coverBlob({ time, title: "" });
      if (!blob || blob.size < 500) throw new Error("La photo n'a pas pu être créée sur cet appareil.");
      const id = crypto.randomUUID();
      await saveDraft({ id, userId, kind: "photos", title: title.trim(), text: "", files: [new File([blob], "photo-panu.jpg", { type: "image/jpeg" })], updatedAt: Date.now() });
      await navigate({ to: "/creer/publier", search: { mode: "photo", draft: id } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "La photo n'a pas pu être enregistrée.");
    } finally {
      setPhotoBusy(false);
    }
  }

  const openGroup = TOOL_GROUPS.find((g) => g.id === (tool ? groupOfTool(tool, group) : null)) ?? null;
  const openTool = (id: ToolId) => { if (CLIP_TOOLS.includes(id)) setPick(null); setTool(id); };
  const found = search === null ? [] : searchTools(TOOLS, search, TOOL_WORDS);
  const thumbLane = useRef<{ track: string; clip: Clip } | undefined>(undefined);
  thumbLane.current = laneTrack && clip ? { track: laneTrack.id, clip } : undefined;
  const paint = useCallback((c: HTMLCanvasElement, patch: Partial<Clip>) => { engineRef.current?.paintThumb(c, patch, thumbLane.current); }, []);
  const texts = project.overlays.filter((o) => o.kind !== "sticker");
  const sticker = overlay?.kind === "sticker" ? overlay : null;
  const text = overlay && overlay.kind !== "sticker" ? overlay : null;
  const box = pick && pick.type !== "track" && pick.type !== "fx" && !playing ? elementBox(project, { type: pick.type, id: pick.id }) : null;
  const boxItem = layer ?? overlay;
  const boxPose = boxItem ? elementPose(boxItem, time) : null;
  // `stamp` change à chaque image fixe redessinée : la position des éléments accrochés est alors à jour.
  const boxAnchor = boxItem?.follow && stamp >= 0 ? engineRef.current?.report.anchors.get(boxItem.id) : undefined;
  const boxShown = box && boxItem && boxPose && time >= boxItem.start && time <= boxItem.end && (!boxItem.follow || boxAnchor)
    ? { ...box, x: box.x + boxPose.dx + (boxAnchor ? boxAnchor.x - 0.5 : 0), y: box.y + boxPose.dy + (boxAnchor ? boxAnchor.y - 0.5 : 0), hw: box.hw * boxPose.scale, hh: box.hh * boxPose.scale, rotation: box.rotation + boxPose.rot } : null;
  const cursor = { time, onSeek: seek };
  // Points dorés des objets suivis de la séquence, à l'endroit où le moteur les situe sur l'image affichée.
  const trackDots = tool === "suivi" && canvasBox && clip && laneNo === 0 && sourceNow !== null && !playing && stamp >= 0
    ? (clip.tracks ?? []).flatMap((tr) => {
      const at = trackPoint(tr, sourceNow);
      const f = at ? engineRef.current?.framePoint(at.u, at.v) : null;
      return f ? [{ id: tr.id, name: tr.name, x: f.x, y: f.y }] : [];
    }) : [];
  const visibleLayers = project.layers.filter((l) => time >= l.start && time <= l.end);
  const slots = templateSlots(project);
  const fixedMedia = [...project.clips, ...(project.videoTracks ?? []).flatMap((t) => t.clips), ...project.layers].filter((m) => m.keep).filter((m, i, list) => list.findIndex((x) => x.src === m.src) === i).map((m) => ({ src: m.src, name: m.name }));
  const ratio = size.w / size.h;
  const effects = (Object.keys(EFFECT_CATEGORIES) as Exclude<VisualEffect, "aucun">[]).filter((e) =>
    fxCategory === "toutes" ? true : fxCategory === "favoris" ? favorites.has(`fx:${e}`) : EFFECT_CATEGORIES[e].includes(fxCategory));
  const selectionLabel = fxSpan ? "l'effet" : track ? "le son" : layer ? "la superposition" : sticker ? "le sticker" : text ? "le texte" : "la séquence";

  const entryInfo = entry && !hasClips ? ENTRY_INFO[entry] : null;
  const pickFiles = (
    <input ref={mediaInput} type="file" accept={entryInfo?.accept ?? "video/*,image/*"} multiple hidden aria-label="Importer des vidéos et des photos" onChange={(e) => void addMedia(e)} />
  );

  if (!ready) {
    return <div className="welcome-night flex min-h-dvh items-center justify-center bg-background text-sm text-muted-foreground">Ouverture du projet…</div>;
  }

  if (tpl) {
    return (
      <TemplateStart
        title={tpl.title} slots={tpl.slots} thumbs={thumbs} busy={tplBusy} error={error}
        chosen={Object.fromEntries([...fills].map(([src, m]) => [src, m.name]))}
        onPick={(slot, file) => void pickSlot(slot, file)} onOpen={openTemplate} onBack={() => void navigate({ to: "/creer/montage" })}
      />
    );
  }

  if (!hasClips) {
    return (
      <MediaPicker
        userId={userId} title={entryInfo?.title ?? "Nouvelle vidéo"} hint={entryInfo?.hint ?? "Choisissez vos vidéos et vos photos, puis touchez « Suivant »."}
        accept={entryInfo?.accept ?? "video/*,image/*"} maxBytes={MEDIA_MAX_BYTES} busy={importing} error={error}
        {...(entry === "collage" ? { min: 2, max: COLLAGE_MAX } : {})}
        onNext={(list) => void addFiles(list)}
        extra={<>
          <FormatPicker
            format={project.format} fit={project.fit}
            onFormat={(f) => apply((p) => ({ ...p, format: f }))}
            onFit={(f) => apply((p) => ({ ...p, fit: f }))}
          />
          <section aria-label="PANU Effect Studio" className="space-y-3 rounded-2xl border border-border bg-card p-4">
            <h2 className="text-base font-bold">PANU <span className="text-brand">Effect Studio</span></h2>
            <p className="text-sm text-muted-foreground">Calques, images clés, fond vert, masques, modes de fusion, écran partagé, transitions et modèles réutilisables : ouvrez un projet déjà monté pour les découvrir, puis modifiez-le.</p>
            <button type="button" disabled={demoBusy} onClick={() => void openDemo()} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-muted text-sm font-semibold disabled:opacity-60">
              <Sparkles className="size-4" /> {demoBusy ? "Création du projet…" : "Ouvrir le projet de démonstration"}
            </button>
          </section>
          {models.length ? (
            <section aria-label="Mes modèles" className="space-y-2">
              <h2 className="text-base font-bold">Mes modèles</h2>
              <ul className="space-y-2">
                {models.map((m) => {
                  const p = unpackMontage(m.text, (i) => `fichier-${i}`);
                  const n = p ? templateSlots(p).length : 0;
                  return (
                    <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 rounded-2xl bg-card p-3">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{m.title || "Modèle sans titre"}</span>
                        <span className="block truncate text-xs text-muted-foreground">{n} média{n > 1 ? "s" : ""} à remplacer · {p ? `${Math.round(totalLength(p.clips))} s` : "illisible"}</span>
                      </span>
                      <Link to="/creer/montage" search={{ modele: m.id }} className="flex min-h-11 items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground">Utiliser ce modèle</Link>
                      <button type="button" aria-label={`Supprimer le modèle ${m.title || "sans titre"}`} onClick={() => { if (userId) void deleteDraft(userId, m.id).then(() => setModels((list) => list.filter((x) => x.id !== m.id))); }} className="flex size-11 items-center justify-center rounded-full bg-muted">
                        <Trash2 className="size-4" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </>}
      />
    );
  }

  const iconButton = "flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted disabled:opacity-40";

  return (
    <div className="welcome-night flex h-dvh flex-col bg-background text-foreground">
      {pickFiles}
      <input ref={layerInput} type="file" accept="video/*,image/*" multiple hidden aria-label="Importer une superposition" onChange={(e) => void addLayers(e)} />
      <input ref={audioInput} type="file" accept="audio/*" hidden aria-label="Importer un son" onChange={addAudio} />
      {soundLibrary ? (
        <SoundLibrary initial={null} onClose={(p) => { setSoundLibrary(false); if (p) void addSound(p.file, "musique", Math.min(time, Math.max(0, total - 1)), undefined, p.sound.title); }} />
      ) : null}
      <input ref={coverInput} type="file" accept="image/*" hidden aria-label="Importer une photo de couverture"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file || !file.type.startsWith("image/")) return;
          const src = register(file);
          apply((p) => ({ ...p, cover: { time: p.cover?.time ?? 0, title: p.cover?.title ?? "", src } }));
        }} />

      <header className="grid shrink-0 grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-1.5 px-2 py-2">
        <Link to="/creer" aria-label="Retour au Centre de création" className="flex size-11 items-center justify-center rounded-full"><X className="size-6" /></Link>
        <button type="button" aria-label="Rechercher un outil" onClick={() => setSearch("")} className="flex size-11 items-center justify-center rounded-full"><Search className="size-5" /></button>
        <div className="flex min-w-0 items-center justify-end gap-1.5">
          {photoOnly ? (
            <button type="button" aria-label="Enregistrer en photo" title="Enregistrer l'image affichée comme photo à publier" onClick={() => void savePhoto()} disabled={photoBusy || exporting || recording} className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-card disabled:opacity-60">
              <ImageDown className="size-5" />
            </button>
          ) : null}
          <select
            aria-label="Qualité de la vidéo exportée" value={project.quality ?? 720}
            onChange={(e) => { stopPlayback(); const q = Number(e.target.value) as Quality; apply((p) => ({ ...p, quality: q })); }}
            className="min-h-10 min-w-0 rounded-xl border border-border bg-card px-2 text-sm font-semibold"
          >
            {QUALITIES.map((q) => <option key={q} value={q}>{QUALITY_NAMES[q]}</option>)}
          </select>
        </div>
        <button type="button" onClick={() => { stopPlayback(); setSheet(true); }} disabled={exporting || recording} className="min-h-10 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-60">
          Exporter
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
          <div ref={stageRef} className="relative min-h-[22dvh] flex-1 bg-black/40">
            <div className="absolute inset-0 flex items-center justify-center p-2">
              <canvas
                ref={canvasRef} width={size.w} height={size.h} aria-label="Aperçu du montage"
                onPointerDown={stageDown} onPointerMove={stageMove} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
                className="max-h-full max-w-full touch-none rounded-lg bg-black"
              />
              {boxShown && canvasBox ? (
                <div
                  aria-hidden className="pointer-events-none absolute border-2 border-gold"
                  style={{
                    left: canvasBox.left + (boxShown.x - boxShown.hw) * canvasBox.w, top: canvasBox.top + (boxShown.y - boxShown.hh) * canvasBox.h,
                    width: boxShown.hw * 2 * canvasBox.w, height: boxShown.hh * 2 * canvasBox.h, transform: `rotate(${boxShown.rotation}deg)`,
                  }}
                >
                  <span
                    data-testid="poignee" onPointerDown={gripDown} onPointerMove={gripMove} onPointerUp={() => { grip.current = null; }} onPointerCancel={() => { grip.current = null; }}
                    className="pointer-events-auto absolute -right-3.5 -bottom-3.5 size-7 cursor-nwse-resize touch-none rounded-full border-2 border-background bg-gold"
                  />
                </div>
              ) : null}
              {maskMode && layer && boxShown && canvasBox && tool === "superposition" ? (
                <MaskStage
                  box={boxShown} frame={canvasBox} mode={maskMode} mask={layer.maskPath} progress={(time - layer.start) / Math.max(0.01, layer.end - layer.start)}
                  onDrawn={(pts) => { patchLayer(layer.id, { maskPath: { ...(layer.maskPath ?? {}), pts } }); setMaskMode("points"); }}
                  onPoints={(pts) => layer.maskPath && patchLayer(layer.id, { maskPath: { ...layer.maskPath, pts } }, "mpts")}
                />
              ) : null}
              {trackDots.map((d) => (
                <span key={d.id} aria-hidden data-testid="objet-suivi" title={d.name} className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-gold" style={{ left: canvasBox!.left + d.x * canvasBox!.w, top: canvasBox!.top + d.y * canvasBox!.h }} />
              ))}
              {picking ? <span role="status" className="pointer-events-none absolute inset-x-4 top-12 rounded-full bg-background/85 px-3 py-1.5 text-center text-xs font-semibold">Touchez l'objet à suivre dans l'image</span> : null}
            </div>
            <span className="absolute top-3 left-3 rounded-full bg-background/70 px-2 py-0.5 text-[0.6875rem] font-semibold">{project.format} · {size.w} × {size.h}</span>
          </div>

          <div className="shrink-0 space-y-2 px-3 pt-2 pb-2">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2" role="toolbar" aria-label="Lecture de l'aperçu">
              <div className="flex items-center gap-1.5">
                {canFullscreen ? (
                  <button type="button" aria-label="Aperçu en plein écran" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void stageRef.current?.requestFullscreen().catch(() => undefined); }} className={iconButton}><Maximize className="size-4" /></button>
                ) : null}
                <button type="button" aria-label="Volume de l'aperçu" aria-expanded={volumeOpen} onClick={() => setVolumeOpen((v) => !v)} className={cn(iconButton, volumeOpen ? "bg-primary/25" : "")}>{monitor > 0 ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}</button>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" aria-label="Reculer de 5 secondes" disabled={recording || time <= 0} onClick={() => seek(Math.max(0, time - 5))} className={iconButton}><Rewind className="size-4" /></button>
                <button type="button" aria-label={playing ? "Pause" : "Lire"} disabled={recording} onClick={() => void togglePlay()} className="flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-60">
                  {playing ? <Pause className="size-5" fill="currentColor" /> : <Play className="size-5" fill="currentColor" />}
                </button>
                <button type="button" aria-label="Avancer de 5 secondes" disabled={recording || time >= total - 0.05} onClick={() => seek(Math.min(Math.max(0, total - 0.02), time + 5))} className={iconButton}><FastForward className="size-4" /></button>
              </div>
              <div className="flex items-center justify-end gap-1.5">
                <button type="button" aria-label="Annuler" disabled={!hist.past.length} onClick={() => { stopPlayback(); setHist(undo); }} className={iconButton}><Undo2 className="size-4" /></button>
                <button type="button" aria-label="Rétablir" disabled={!hist.future.length} onClick={() => { stopPlayback(); setHist(redo); }} className={iconButton}><Redo2 className="size-4" /></button>
              </div>
            </div>
            {volumeOpen ? (
              <Range label="Volume de l'aperçu (l'export garde toujours le son)" min={0} max={1} step={0.05} value={monitor} show={`${Math.round(monitor * 100)} %`}
                onChange={(v) => { setMonitor(v); monitorRef.current = v; engineRef.current?.setMonitor(v); }} />
            ) : null}
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
              <span className="text-xs tabular-nums text-muted-foreground" data-testid="temps">{clock(time)} / {clock(total)}</span>
              <input
                type="range" aria-label="Position dans le montage" min={0} max={Math.max(0.1, total)} step={0.05}
                value={Math.min(time, total)} onChange={(e) => seek(Number(e.target.value))} className="h-8 w-full accent-primary"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto" role="toolbar" aria-label="Actions sur la timeline">
              <button type="button" aria-label={`Scinder ${selectionLabel} au curseur`} disabled={!canSplit} onClick={splitSelection} className={iconButton}><Scissors className="size-4" /></button>
              <button type="button" aria-label={`Dupliquer ${selectionLabel}`} onClick={duplicateSelection} className={iconButton}><Copy className="size-4" /></button>
              <button type="button" aria-label={`Supprimer ${selectionLabel}`} onClick={deleteSelection} className={iconButton}><Trash2 className="size-4" /></button>
              <button type="button" onClick={() => mediaInput.current?.click()} disabled={importing} className="flex h-9 shrink-0 items-center gap-1 rounded-lg bg-muted px-2.5 text-xs font-semibold disabled:opacity-40">
                <Plus className="size-4" /> {importing ? "Lecture…" : "Médias"}
              </button>
              <span className="ml-auto flex shrink-0 items-center gap-1.5">
                <button type="button" aria-label="Afficher toutes les pistes" aria-pressed={allRows} onClick={() => setAllRows(!allRows)} className={cn(iconButton, allRows ? "bg-primary/25" : "")}><Rows3 className="size-4" /></button>
                <button type="button" aria-label="Réduire la timeline" disabled={zoom === 0} onClick={() => setZoom(zoom - 1)} className={iconButton}><ZoomOut className="size-4" /></button>
                <button type="button" aria-label="Agrandir la timeline" disabled={zoom >= ZOOMS.length - 1} onClick={() => setZoom(zoom + 1)} className={iconButton}><ZoomIn className="size-4" /></button>
              </span>
            </div>

            <div className={cn("overflow-y-auto lg:max-h-none", tool ? "max-h-[17dvh]" : "max-h-[30dvh]")}>
              <Timeline
                project={project} total={total} time={time} px={px} thumbs={thumbs} peaks={peaks} clipIndex={index} lane={laneNo} pick={pick} showEmpty={allRows}
                onSeek={seek}
                onPickLane={(n, i) => {
                  setPick(null); setLane(n); setSel(i);
                  if (!tool || !CLIP_TOOLS.includes(tool)) setTool("pistes");
                  const tr = project.videoTracks?.[n - 1];
                  if (!tr) return;
                  let at = tr.at;
                  for (let k = 0; k < i; k++) at += clipLength(tr.clips[k]!);
                  const len = clipLength(tr.clips[i]!);
                  if (time < at || time >= at + len) { if (playing) stopPlayback(); setTime(Math.min(Math.max(0, total - 0.02), at + 0.01)); }
                }}
                onPickClip={(i) => { setPick(null); setLane(0); setSel(i); if (tool && !CLIP_TOOLS.includes(tool)) setTool("couper"); if (time < clipStart(i) || time >= clipStart(i) + clipLength(project.clips[i]!)) { seek(clipStart(i) + 0.01); setSel(i); } }}
                onMoveClip={(id, to) => { apply((p) => ({ ...p, clips: reorderClip(p.clips, id, to) }), `ordre-${id}`); setLane(0); setSel(to); }}
                onPick={(p) => (p ? select(p) : setPick(null))}
                onApply={apply}
                onAdd={(row: RowId) => {
                  if (row === "principale") mediaInput.current?.click();
                  else if (row === "superposition") { layerWidth.current = 0.45; layerInput.current?.click(); }
                  else if (row === "audio") audioInput.current?.click();
                  else if (row === "effets") setTool("bibliotheque");
                  else setTool(row === "voix" ? "audio" : row);
                }}
              />
            </div>

            {notice ? (
              <p role="status" className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded-lg bg-muted px-3 py-2 text-xs">
                <span>{notice}</span>
                <button type="button" aria-label="Fermer l'information" onClick={() => setNotice(null)}><X className="size-4" /></button>
              </p>
            ) : null}
            {error ? (
              <p role="alert" className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded-lg bg-destructive/15 px-3 py-2 text-xs text-destructive">
                <span>{error}</span>
                <button type="button" aria-label="Fermer le message" onClick={() => setError(null)}><X className="size-4" /></button>
              </p>
            ) : null}
          </div>
        </div>

        {tool ? (
          <section aria-label={`Outil ${TOOLS.find((t) => t.id === tool)?.label ?? ""}`} className={cn("shrink-0 space-y-3 overflow-y-auto border-t border-border bg-card px-3 py-3 lg:max-h-none lg:w-96 lg:border-t-0 lg:border-l", tool === "bibliotheque" ? "max-h-[42dvh]" : "max-h-[32dvh]")}>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <h2 className="truncate text-sm font-bold">
                {TOOLS.find((t) => t.id === tool)?.label}
                {clip && CLIP_TOOLS.includes(tool) ? <span className="font-normal text-muted-foreground"> · séquence {index + 1}{laneTrack ? ` · ${laneTrack.name}` : ""}</span> : null}
              </h2>
              <button type="button" aria-label="Fermer l'outil" onClick={() => setTool(null)} className="flex size-9 items-center justify-center rounded-full bg-muted"><X className="size-4" /></button>
            </div>

            {tool === "bibliotheque" ? (
              <FxLibrary {...(entry === "detourage" ? { initialCategory: "arriere-plans" as const } : {})} selected={fxSpan?.fx ?? trial} favorites={favorites} onToggleFavorite={(id) => toggleFavorite(`lib:${id}`)} onTry={tryFx}>
                {fxSpan ? (
                  <>
                    <p className="text-xs font-semibold text-accent">Posé sur la vidéo de {fxSpan.start.toFixed(1)} s à {fxSpan.end.toFixed(1)} s</p>
                    {FX_BY_ID.get(fxSpan.fx)?.fixed ? null : <Range label="Intensité" min={0.2} max={1} step={0.05} value={fxSpan.amount} show={`${Math.round(fxSpan.amount * 100)} %`} onChange={(v) => patchFx({ amount: v }, "fx-amount")} />}
                    {FX_BY_ID.get(fxSpan.fx)?.fixed ? null : <ValuePoints noun="d'intensité" keys={fxSpan.amountKeys} at={time - fxSpan.start} span={fxSpan.end - fxSpan.start} value={fxSpan.amount} onKeys={(amountKeys) => patchFx({ amountKeys })} />}
                    <Range label="Commence à" min={0} max={Math.max(0.5, total)} step={0.1} value={Math.min(fxSpan.start, total)} show={`${fxSpan.start.toFixed(1)} s`} onChange={(v) => patchFx({ start: Math.min(v, fxSpan.end - MIN_CLIP) }, "fx-time")} />
                    <Range label="Se termine à" min={0} max={Math.max(0.5, total)} step={0.1} value={Math.min(fxSpan.end, total)} show={`${fxSpan.end.toFixed(1)} s`} onChange={(v) => patchFx({ end: Math.max(v, fxSpan.start + MIN_CLIP) }, "fx-time")} />
                    <div className="flex flex-wrap gap-2">
                      <Chip onClick={() => patchFx({ start: 0, end: total })}>Toute la vidéo</Chip>
                      <Chip onClick={deleteSelection}><Trash2 className="mr-1 inline size-4" />Supprimer</Chip>
                      <Chip onClick={() => setPick(null)}>Terminer</Chip>
                    </div>
                    <p className="text-xs text-muted-foreground">Touchez un autre effet pour le remplacer. Sur la timeline, faites glisser la barre dorée pour le déplacer ou tirez ses bords.</p>
                  </>
                ) : trial ? (
                  <>
                    {FX_BY_ID.get(trial)?.fixed ? null : <Range label="Intensité" min={0.2} max={1} step={0.05} value={trialAmount} show={`${Math.round(trialAmount * 100)} %`} onChange={setTrialAmount} />}
                    <div className="flex flex-wrap gap-2">
                      <Chip active onClick={addFx}><Plus className="mr-1 inline size-4" />Ajouter à la vidéo</Chip>
                      <Chip onClick={() => setTrial(null)}>Arrêter l'essai</Chip>
                    </div>
                    <p className="text-xs text-muted-foreground">Essai en cours dans l'aperçu : l'effet n'est exporté qu'une fois ajouté à la vidéo.</p>
                  </>
                ) : null}
                {fxState === "chargement" ? <p role="status" className="text-xs text-muted-foreground">Chargement du suivi sur l'appareil…</p> : null}
                {fxState === "erreur" ? <p role="alert" className="text-xs text-destructive">Suivi indisponible sur cet appareil ou sans connexion : les effets de corps et de visage ne s'afficheront pas.</p> : null}
                {fxState === "pret" && FX_BY_ID.get(fxSpan?.fx ?? trial ?? "")?.needs !== "aucun" && (fxSpan || trial) ? <p className="text-xs text-muted-foreground">Cet effet apparaît quand {FX_BY_ID.get(fxSpan?.fx ?? trial ?? "")?.needs === "visage" ? "un visage" : "une personne"} est visible à l'image.</p> : null}
              </FxLibrary>
            ) : null}

            {tool === "couper" && clip ? (
              <>
                <div className="flex flex-wrap gap-2">
                  <Chip onClick={() => editLane((clips) => splitAt(clips, laneTime, crypto.randomUUID()))}><Scissors className="mr-1 inline size-4" />Scinder ici</Chip>
                  <Chip onClick={() => editLane((clips) => duplicateClip(clips, index, crypto.randomUUID()))}><Copy className="mr-1 inline size-4" />Dupliquer</Chip>
                  <Chip disabled={index === 0} onClick={() => { editLane((clips) => removeClip(moveClip(clips, index, -1), -1)); setSel(index - 1); }}><ChevronLeft className="inline size-4" />Avancer</Chip>
                  <Chip disabled={index >= laneList.length - 1} onClick={() => { editLane((clips) => removeClip(moveClip(clips, index, 1), -1)); setSel(index + 1); }}>Reculer<ChevronRight className="inline size-4" /></Chip>
                  {laneNo === 0 ? <Chip disabled={project.clips.length < 2} onClick={() => void clipToOverlay()}><Layers className="mr-1 inline size-4" />Mettre en superposition</Chip> : null}
                  {clip.kind === "video" && laneNo === 0 ? <Chip onClick={() => void freezeFrame()}><Pause className="mr-1 inline size-4" />Arrêt sur image</Chip> : null}
                  <Chip onClick={() => setTool("pistes")}><Film className="mr-1 inline size-4" />Changer de piste</Chip>
                  <Chip onClick={deleteSelection}><Trash2 className="mr-1 inline size-4" />Supprimer</Chip>
                </div>
                {clip.kind === "photo" ? (
                  <Range label="Durée" min={1} max={PHOTO_MAX_SECONDS} step={0.5} value={clip.end} show={`${clip.end.toFixed(1)} s`} onChange={(v) => patchClip({ end: v }, "trim")} />
                ) : (
                  <>
                    <Range label="Début" min={0} max={clip.duration} step={0.1} value={clip.start} show={`${clip.start.toFixed(1)} s`} onChange={(v) => patchClip(clampClipTrim(Math.min(v, clip.end - MIN_CLIP), clip.end, clip.duration), "trim")} />
                    <Range label="Fin" min={0} max={clip.duration} step={0.1} value={clip.end} show={`${clip.end.toFixed(1)} s`} onChange={(v) => patchClip(clampClipTrim(clip.start, Math.max(v, clip.start + MIN_CLIP), clip.duration), "trim")} />
                  </>
                )}
                <p className="text-xs text-muted-foreground">Sur la timeline, faites glisser une séquence pour la changer de place et tirez ses bords dorés pour la raccourcir.</p>
              </>
            ) : null}

            {tool === "vitesse" && clip ? (
              clip.kind === "photo" ? <p className="text-sm text-muted-foreground">Une photo n'a pas de vitesse : réglez sa durée dans « Couper ».</p> : (
                <SpeedPanel
                  clip={clip} source={sourceNow} busy={busy?.kind === "inverse" ? busy : null} undoReverse={Boolean(clip.reversed && originals.current.has(clip.src))}
                  onSpeed={(v) => editClip((c) => { const { ramp: _r, ...rest } = c; return { ...rest, speed: v }; })}
                  onRamp={(ramp, tag) => setClipKey("ramp", ramp?.length ? ramp : null, tag)}
                  onReverse={() => void reverseClip()} onCancel={cancelJob}
                />
              )
            ) : null}

            {tool === "mouvement" && clip ? (
              <MotionPanel
                clip={clip} busy={busy?.kind === "stab" ? busy : null} shake={shake}
                onMeasure={() => void measureStab()} onCancel={cancelJob}
                onStab={(v: Stab | null, tag) => setClipKey("stab", v, tag)} onBlur={(v: MotionBlur | null, tag) => setClipKey("mblur", v, tag)}
                onDistort={(v: Distort | null, tag) => setClipKey("distort", v, tag)} onParallax={(v: Parallax | null, tag) => setClipKey("parallax", v, tag)}
              />
            ) : null}

            {tool === "suivi" ? (
              <TrackingPanel
                clip={clip && clip.kind === "video" && laneNo === 0 ? clip : null} picking={picking} busy={busy?.kind === "suivi" ? busy : null} hands={handState}
                onPickMode={(on) => { stopPlayback(); setPick(null); setPicking(on); }} onCancel={cancelJob}
                onDelete={(id) => { if (clip) setClipKey("tracks", (clip.tracks ?? []).filter((t) => t.id !== id).length ? (clip.tracks ?? []).filter((t) => t.id !== id) : null); }}
                onAttach={attachNew}
              />
            ) : null}

            {tool === "rythme" ? (
              <RhythmPanel
                tracks={project.tracks} markers={project.markers ?? []} bpm={bpm} busy={beatBusy} time={time} beat={project.beat} cuts={project.clips.length - 1}
                onDetect={(id) => void detectBeatsOf(id)} onSeek={seek}
                onToggle={() => setMarkers(toggleMarker(project.markers ?? [], time))}
                onClear={() => setMarkers([])}
                onSnap={() => apply((p) => ({ ...p, clips: snapCuts(p.clips, p.markers ?? []) }))}
                onBeat={(b: BeatFx | null, tag) => apply((p) => { const { beat: _b, ...rest } = p; return b ? { ...rest, beat: b } : rest; }, tag)}
              />
            ) : null}

            {tool === "pistes" ? (
              <VideoTracksPanel
                tracks={project.videoTracks ?? []} lane={laneNo} clipName={pick ? null : clip?.name ?? null} total={total}
                canLeave={laneNo !== 0 || project.clips.length > 1} canAdd={(project.videoTracks?.length ?? 0) < MAX_VIDEO_TRACKS}
                onMove={moveLane}
                onPatch={(id, fn: (t: VideoTrack) => VideoTrack, tag) => apply((p) => patchVideoTrack(p, id, fn), tag ? `${tag}-${id}` : undefined)}
                onOrder={(id, dir) => apply((p) => orderVideoTrack(p, id, dir))}
                onDelete={(id) => { stopPlayback(); setLane(0); apply((p) => { const { videoTracks: _v, ...rest } = p; const left = (p.videoTracks ?? []).filter((t) => t.id !== id); return left.length ? { ...rest, videoTracks: left } : rest; }); }}
              />
            ) : null}

            {tool === "volume" && clip ? (
              clip.kind === "photo" ? <p className="text-sm text-muted-foreground">Une photo n'a pas de son. Ajoutez une musique dans « Audio ».</p> : (
                <>
                  <Range label="Son d'origine" min={0} max={1} step={0.05} value={clip.volume} show={`${Math.round(clip.volume * 100)} %`} onChange={(v) => patchClip({ volume: v }, "vol")} />
                  <ValuePoints noun="de volume" keys={clip.volumeKeys} at={clipTime} span={clipLength(clip)} value={clip.volume} onKeys={(volumeKeys) => patchClip({ volumeKeys })} />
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
              laneNo !== 0 ? <p className="text-sm text-muted-foreground">Les transitions se règlent entre les séquences de la piste principale. Une piste supplémentaire se fond avec son opacité, dans « Pistes vidéo ».</p> : index === 0 ? <p className="text-sm text-muted-foreground">Une transition se place entre deux séquences : choisissez la deuxième séquence ou une suivante.</p> : (
                <>
                  <Chip active={clip.transition === "aucune"} onClick={() => patchClip({ transition: "aucune" })}>{TRANSITION_LABELS.aucune}</Chip>
                  {TRANSITION_FAMILIES.map((f) => (
                    <div key={f.id} className="space-y-1.5" role="group" aria-label={`Transitions : ${f.label}`}>
                      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{f.label}</h3>
                      <div className="flex flex-wrap gap-2">
                        {transitionsOf(f.id).map((t) => <Chip key={t.id} active={clip.transition === t.id} onClick={() => patchClip({ transition: t.id })}>{t.label}</Chip>)}
                      </div>
                    </div>
                  ))}
                  {clip.transition !== "aucune" ? (
                    <>
                      {TRANSITION_BY_ID.get(clip.transition)?.amount ? <Range label="Intensité" min={0.2} max={1} step={0.05} value={transitionAmount(clip.transitionAmount)} show={`${Math.round(transitionAmount(clip.transitionAmount) * 100)} %`} onChange={(v) => patchClip({ transitionAmount: v }, "tramt")} /> : null}
                      {(TRANSITION_BY_ID.get(clip.transition)?.dirs.length ?? 0) > 1 ? (
                        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Sens de la transition">
                          {TRANSITION_BY_ID.get(clip.transition)!.dirs.map((d) => <Chip key={d} active={transitionDir(clip.transition, clip.transitionDir) === d} onClick={() => patchClip({ transitionDir: d })}>{DIR_LABELS[d]}</Chip>)}
                        </div>
                      ) : null}
                      <Range label="Durée" min={TRANSITION_MIN} max={TRANSITION_MAX} step={0.1} value={transitionLength(clip)} show={`${transitionLength(clip).toFixed(1)} s`} onChange={(v) => patchClip({ transitionSeconds: v }, "trans")} />
                      <Chip onClick={() => {
                        const engine = engineRef.current;
                        if (!engine) return;
                        stopPlayback();
                        setPlaying(true);
                        void engine.play(Math.max(0, clipStart(index) - 1), { onTime: (t) => { setTime(t); if (t > clipStart(index) + transitionLength(clip) + 0.6) engine.stop(); } }).finally(() => setPlaying(false));
                      }}><Play className="mr-1 inline size-4" />Voir la transition</Chip>
                    </>
                  ) : null}
                  <Chip onClick={() => apply((p) => ({ ...p, clips: p.clips.map((c, i) => (i === 0 ? c : { ...c, transition: clip.transition, ...(clip.transitionSeconds !== undefined ? { transitionSeconds: clip.transitionSeconds } : {}), ...(clip.transitionAmount !== undefined ? { transitionAmount: clip.transitionAmount } : {}), ...(clip.transitionDir !== undefined ? { transitionDir: clip.transitionDir } : {}) })) }))}>Appliquer entre toutes les séquences</Chip>
                  <p className="text-xs text-muted-foreground">Entre la séquence {index} et la séquence {index + 1}. Visible pendant la lecture et dans la vidéo exportée.</p>
                </>
              )
            ) : null}

            {tool === "effets" && clip ? (
              <>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  <Chip active={fxCategory === "toutes"} onClick={() => setFxCategory("toutes")}>Tous</Chip>
                  {(Object.keys(EFFECT_CATEGORY_LABELS) as EffectCategory[]).map((c) => <Chip key={c} active={fxCategory === c} onClick={() => setFxCategory(c)}>{EFFECT_CATEGORY_LABELS[c]}</Chip>)}
                  <Chip active={fxCategory === "favoris"} onClick={() => setFxCategory("favoris")}><Star className="mr-1 inline size-4" />Favoris</Chip>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  <FxTile label="Aucun" active={clip.effect === "aucun"} patch={{ effect: "aucun" }} stamp={stamp} ratio={ratio} paint={paint} onClick={() => patchClip({ effect: "aucun" })} />
                  {effects.map((e) => <FxTile key={e} label={EFFECT_LABELS[e]} active={clip.effect === e} patch={{ effect: e }} stamp={stamp} ratio={ratio} paint={paint} onClick={() => patchClip({ effect: e })} />)}
                </div>
                {fxCategory === "favoris" && !effects.length ? <p className="text-sm text-muted-foreground">Aucun favori : choisissez un effet puis « Ajouter aux favoris ».</p> : null}
                {clip.effect !== "aucun" ? (
                  <>
                    <Range label="Intensité" min={0.2} max={1} step={0.05} value={clip.effectAmount ?? 1} show={`${Math.round((clip.effectAmount ?? 1) * 100)} %`} onChange={(v) => patchClip({ effectAmount: v }, "fx")} />
                    <ValuePoints noun="d'intensité" keys={clip.effectKeys} at={clipTime} span={clipLength(clip)} value={clip.effectAmount ?? 1} onKeys={(effectKeys) => patchClip({ effectKeys })} />
                    <Range label="Durée" min={0} max={Math.max(0.5, clipLength(clip))} step={0.1} value={Math.min(clip.effectSeconds ?? 0, clipLength(clip))} show={clip.effectSeconds ? `${clip.effectSeconds.toFixed(1)} s` : "Tout"} onChange={(v) => patchClip({ effectSeconds: v }, "fxd")} />
                    <div className="flex flex-wrap gap-2">
                      <Chip active={favorites.has(`fx:${clip.effect}`)} onClick={() => toggleFavorite(`fx:${clip.effect}`)}><Star className="mr-1 inline size-4" />{favorites.has(`fx:${clip.effect}`) ? "Retirer des favoris" : "Ajouter aux favoris"}</Chip>
                      <Chip onClick={() => patchAll({ effect: clip.effect, effectAmount: clip.effectAmount ?? 1 })}>Appliquer à toutes</Chip>
                    </div>
                    <p className="text-xs text-muted-foreground">Durée à 0 : l'effet couvre toute la séquence. Les effets animés se voient pendant la lecture.</p>
                  </>
                ) : null}
              </>
            ) : null}

            {tool === "filtres" && clip ? (
              <>
                <div className="grid grid-cols-4 gap-1.5">
                  {(Object.keys(FILTER_LABELS) as FilterId[]).map((f) => <FxTile key={f} label={FILTER_LABELS[f]} active={clip.filter === f} patch={{ filter: f, filterAmount: 1, effect: "aucun" }} stamp={stamp} ratio={ratio} paint={paint} onClick={() => patchClip({ filter: f })} />)}
                </div>
                {clip.filter !== "aucun" ? <Range label="Intensité" min={0} max={1} step={0.05} value={clip.filterAmount ?? 1} show={`${Math.round((clip.filterAmount ?? 1) * 100)} %`} onChange={(v) => patchClip({ filterAmount: v }, "famt")} /> : null}
                <Range label="Luminosité" min={0.5} max={1.5} step={0.02} value={clip.adjust.brightness} show={`${Math.round(clip.adjust.brightness * 100)} %`} onChange={(v) => patchClip({ adjust: { ...clip.adjust, brightness: v } }, "adj")} />
                <Range label="Contraste" min={0.5} max={1.5} step={0.02} value={clip.adjust.contrast} show={`${Math.round(clip.adjust.contrast * 100)} %`} onChange={(v) => patchClip({ adjust: { ...clip.adjust, contrast: v } }, "adj")} />
                <Range label="Saturation" min={0} max={2} step={0.02} value={clip.adjust.saturation} show={`${Math.round(clip.adjust.saturation * 100)} %`} onChange={(v) => patchClip({ adjust: { ...clip.adjust, saturation: v } }, "adj")} />
                <Range label="Exposition" min={0.5} max={1.5} step={0.02} value={clip.adjust.exposure ?? 1} show={`${Math.round((clip.adjust.exposure ?? 1) * 100)} %`} onChange={(v) => patchClip({ adjust: { ...clip.adjust, exposure: v } }, "adj")} />
                <Range label="Température" min={-1} max={1} step={0.05} value={clip.adjust.temperature ?? 0} show={(clip.adjust.temperature ?? 0) === 0 ? "Neutre" : (clip.adjust.temperature ?? 0) > 0 ? "Chaud" : "Froid"} onChange={(v) => patchClip({ adjust: { ...clip.adjust, temperature: v } }, "adj")} />
                {(Object.keys(GRADE_RANGES) as (keyof Grade)[]).map((g) => {
                  const r = GRADE_RANGES[g], v = clip.adjust[g] ?? 0;
                  return <Range key={g} label={r.label} min={r.min} max={r.max} step={0.05} value={v} show={`${Math.round(v * 100)} %`} onChange={(n) => patchClip({ adjust: { ...clip.adjust, [g]: n } }, "adj")} />;
                })}
                <div className="flex flex-wrap gap-2">
                  <Chip active={compare} onClick={() => setCompare(!compare)}>Voir l'original</Chip>
                  <Chip onClick={() => patchClip({ filter: "aucun", filterAmount: 1, adjust: { ...NEUTRAL_ADJUST } })}>Réinitialiser</Chip>
                  <Chip onClick={() => patchAll({ filter: clip.filter, filterAmount: clip.filterAmount ?? 1, adjust: { ...clip.adjust } })}>Appliquer à toutes</Chip>
                </div>
              </>
            ) : null}

            {tool === "texte" ? (
              <TextPanel
                texts={texts} current={text} total={total} cursor={cursor} onPick={(id) => setPick({ type: "overlay", id })} onAdd={addText}
                onPatch={(patch, tag) => text && patchOverlay(text.id, patch, tag)} onClear={(keys) => text && clearOverlay(text.id, keys)} onDelete={deleteSelection}
                extra={text && advanced ? <FollowGroup follow={text.follow} mblur={text.mblur} targets={followTargets} onFollow={(f) => setFollow("overlay", text.id, f)} onBlur={(v) => patchOverlay(text.id, { mblur: v }, "mblur")} /> : null}
              />
            ) : null}

            {tool === "stickers" ? (
              <StickerPanel
                current={sticker} total={total} cursor={cursor} favorites={favorites} onToggleFavorite={(c) => toggleFavorite(`stk:${c}`)} onAdd={addSticker}
                onImport={() => { layerWidth.current = 0.25; layerInput.current?.click(); }}
                onPatch={(patch, tag) => sticker && patchOverlay(sticker.id, patch, tag)} onDelete={deleteSelection}
                extra={sticker && advanced ? <FollowGroup follow={sticker.follow} mblur={sticker.mblur} targets={followTargets} onFollow={(f) => setFollow("overlay", sticker.id, f)} onBlur={(v) => patchOverlay(sticker.id, { mblur: v }, "mblur")} /> : null}
              />
            ) : null}

            {tool === "superposition" ? (
              <LayerPanel
                layers={project.layers} current={layer} total={total} canSplit={canSplit} cursor={cursor} visible={visibleLayers.length}
                onChroma={setChroma} onSplitScreen={splitScreen} onPick={(id) => setPick({ type: "layer", id })}
                onImport={() => { layerWidth.current = 0.45; layerInput.current?.click(); }}
                onPatch={(patch, tag) => layer && patchLayer(layer.id, patch, tag)}
                onOrder={(dir) => layer && apply((p) => ({ ...p, layers: moveClip(p.layers, p.layers.findIndex((l) => l.id === layer.id), dir) }))}
                onToMain={layerToMain} onSplit={splitSelection} onDelete={deleteSelection}
                extra={layer && advanced ? (
                  <>
                    <DrawnMaskGroup
                      mask={layer.maskPath} mode={maskMode} onMode={(m) => { stopPlayback(); setMaskMode(m); }}
                      onMask={(m: DrawnMask | null, tag) => apply((p) => ({ ...p, layers: p.layers.map((l) => { if (l.id !== layer.id) return l; const { maskPath: _m, ...rest } = l; return m ? { ...rest, maskPath: m } : rest; }) }), tag ? `${tag}-${layer.id}` : undefined)}
                    />
                    <FollowGroup follow={layer.follow} mblur={layer.mblur} targets={followTargets} onFollow={(f) => setFollow("layer", layer.id, f)} onBlur={(v) => patchLayer(layer.id, { mblur: v }, "mblur")} />
                  </>
                ) : null}
              />
            ) : null}

            {tool === "audio" ? (
              <AudioPanel
                tracks={project.tracks} current={track} total={total} advanced={advanced} recording={recording} muteWhileRecording={muteRec} canSplit={canSplit} time={time} onAddSfx={addSfx} onSfxSeconds={setSfxSeconds} onLibrary={() => { stopPlayback(); setSoundLibrary(true); }}
                onPick={(id) => setPick({ type: "track", id })} onImport={() => audioInput.current?.click()}
                onPatch={(patch, tag) => track && patchTrack(track.id, patch, tag)} onSplit={splitSelection} onDelete={deleteSelection}
                onRecord={() => void startVoice()} onStopRecord={() => engineRef.current?.stop()} onMuteWhileRecording={setMuteRec}
              />
            ) : null}

            {tool === "couverture" ? (
              <CoverPanel
                cover={cover} preview={coverPreview} time={clock(time)}
                onUseFrame={() => apply((p) => ({ ...p, cover: { time, title: p.cover?.title ?? "" } }))}
                onImport={() => coverInput.current?.click()}
                onTitle={(t) => apply((p) => (p.cover ? { ...p, cover: { ...p.cover, title: t } } : p), "cover-title")}
                onClear={() => apply((p) => { const { cover: _removed, ...rest } = p; return rest; })}
              />
            ) : null}

            {tool === "modele" ? (
              <TemplatePanel
                title={title} slots={slots} fixed={fixedMedia} thumbs={thumbs} state={tplState}
                onTitle={(t) => { setTitle(t); setTplState("idle"); }} onKeep={keepMedia} onSave={() => void saveTemplate()}
              />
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
      </div>

      <nav aria-label="Outils de montage" className="shrink-0 border-t border-border bg-card pb-[env(safe-area-inset-bottom)]">
        {openGroup ? (
          <div role="toolbar" aria-label={`Outils : ${openGroup.label}`} className="flex items-center gap-1.5 overflow-x-auto border-b border-border px-2 py-1.5">
            {openGroup.tools.map((id) => {
              const t = TOOLS.find((x) => x.id === id);
              if (!t) return null;
              return (
                <button key={id} type="button" aria-pressed={tool === id} onClick={() => openTool(id)}
                  className={cn("flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold", tool === id ? "bg-primary text-primary-foreground" : "bg-muted")}>
                  <t.icon className="size-4" /> {TOOL_NAMES[id] ?? t.label}
                </button>
              );
            })}
            <button
              type="button" aria-pressed={advanced}
              onClick={() => { const next = !advanced; setAdvanced(next); localStorage.setItem(MODE_KEY, next ? "avance" : "simple"); }}
              className={cn("ml-auto flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-semibold", advanced ? "text-accent" : "text-muted-foreground")}
            >
              <SlidersHorizontal className="size-4" /> Réglages avancés
            </button>
          </div>
        ) : null}
        <div className="flex items-stretch overflow-x-auto px-1 py-1.5">
          {TOOL_GROUPS.map((g) => {
            const Icon = GROUP_ICONS[g.id];
            const on = openGroup?.id === g.id;
            return (
              <button
                key={g.id} type="button" aria-pressed={on}
                onClick={() => {
                  if (on) { setTool(null); setGroup(null); return; }
                  setGroup(g.id);
                  openTool(tool && (g.tools as readonly string[]).includes(tool) ? tool : g.tools[0]);
                }}
                className={cn("flex min-h-14 min-w-[4.75rem] flex-1 shrink-0 flex-col items-center justify-center gap-1 rounded-xl px-1.5 text-[0.6875rem] font-semibold whitespace-nowrap", on ? "bg-primary/20 text-foreground" : "text-muted-foreground")}
              >
                <Icon className="size-5" /> {g.label}
              </button>
            );
          })}
        </div>
        <p className="px-3 pb-1.5 text-[0.625rem] text-muted-foreground" data-testid="etat-sauvegarde">
          {saved === "saved" ? "Projet enregistré sur cet appareil." : saved === "error" ? "Enregistrement impossible : espace insuffisant sur l'appareil." : "Enregistrement automatique sur cet appareil."}
          {total > MAX_MONTAGE_SECONDS ? ` Montage trop long pour l'export (${MAX_MONTAGE_SECONDS} s maximum).` : ""}
        </p>
      </nav>

      {search !== null ? (
        <div role="dialog" aria-modal="true" aria-label="Rechercher un outil" className="absolute inset-0 z-50 flex flex-col bg-background">
          <div className="grid shrink-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-2 px-3 py-2">
            <button type="button" aria-label="Fermer la recherche" onClick={() => setSearch(null)} className="flex size-11 items-center justify-center rounded-full"><X className="size-6" /></button>
            <input
              autoFocus type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rogner, musique, sous-titres…" aria-label="Nom de l'outil"
              className="min-h-11 min-w-0 rounded-full border border-border bg-card px-4 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
            />
          </div>
          <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
            {found.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => { setGroup(groupOfTool(t.id, null)); openTool(t.id); setSearch(null); }} className="grid min-h-12 w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-xl bg-card px-3 text-left">
                  <t.icon className="size-5 text-primary" />
                  <span className="min-w-0"><span className="block truncate text-sm font-semibold">{TOOL_NAMES[t.id] ?? t.label}</span><span className="block truncate text-xs text-muted-foreground">{TOOL_GROUPS.find((g) => g.id === groupOfTool(t.id, null))?.label}</span></span>
                </button>
              </li>
            ))}
            {!found.length ? <li className="px-3 py-8 text-center text-sm text-muted-foreground">Aucun outil ne porte ce nom.</li> : null}
          </ul>
        </div>
      ) : null}

      {sheet ? (
        <div role="dialog" aria-modal="true" aria-label="Réglages de l'export" className="absolute inset-0 z-50 flex items-end justify-center bg-background/85 sm:items-center">
          <div className="max-h-full w-full max-w-md space-y-4 overflow-y-auto rounded-t-3xl border border-border bg-card p-5 sm:rounded-3xl">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <h2 className="text-lg font-bold">Exporter la vidéo</h2>
              <button type="button" aria-label="Fermer les réglages de l'export" onClick={() => setSheet(false)} className="flex size-10 items-center justify-center rounded-full bg-muted"><X className="size-4" /></button>
            </div>
            <label className="block space-y-1.5 text-sm font-semibold">
              Nom du projet
              <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 100))} placeholder="Projet sans titre" aria-label="Nom du projet"
                className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm font-normal placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden" />
            </label>
            <div role="group" aria-label="Résolution" className="space-y-1.5">
              <h3 className="text-sm font-semibold">Résolution</h3>
              <div className="flex flex-wrap gap-2">{QUALITIES.map((q) => <Chip key={q} active={(project.quality ?? 720) === q} onClick={() => apply((p) => ({ ...p, quality: q }))}>{QUALITY_NAMES[q]}</Chip>)}</div>
              <p className="text-xs text-muted-foreground">{size.w} × {size.h} pixels. La vidéo est fabriquée sur ce téléphone : Full HD est la plus haute résolution disponible.</p>
            </div>
            <div role="group" aria-label="Fréquence d'images" className="space-y-1.5">
              <h3 className="text-sm font-semibold">Fréquence d'images</h3>
              <div className="flex flex-wrap gap-2">{EXPORT_FPS.map((f) => <Chip key={f} active={fps === f} onClick={() => setExport({ fps: f })}>{f} images/s</Chip>)}</div>
              <p className="text-xs text-muted-foreground">Fréquence maximale demandée : un téléphone modeste peut en produire moins sur un montage chargé.</p>
            </div>
            <div role="group" aria-label="Qualité" className="space-y-1.5">
              <h3 className="text-sm font-semibold">Qualité</h3>
              <div className="flex flex-wrap gap-2">{EXPORT_LEVELS.map((l) => <Chip key={l.id} active={level === l.id} onClick={() => setExport({ level: l.id })}>{l.label}</Chip>)}</div>
              <p className="text-xs text-muted-foreground">{EXPORT_LEVELS.find((l) => l.id === level)?.detail} Poids estimé : environ {estimateMegabytes(project.quality ?? 720, total, VIDEO_MAX_BYTES, level)} Mo pour {clock(total)}.</p>
            </div>
            {mayClean ? (
              <button type="button" aria-pressed={!clean} onClick={() => setClean((v) => !v)} title="Filigrane PANU sur la vidéo exportée (retrait réservé à Premium / Pro)" className="min-h-10 rounded-full border border-border bg-background px-3 text-xs font-semibold">
                {clean ? "Sans logo" : "Logo PANU"}
              </button>
            ) : null}
            <button type="button" onClick={() => void exportVideo()} className="min-h-12 w-full rounded-full bg-primary text-base font-bold text-primary-foreground">Exporter la vidéo</button>
          </div>
        </div>
      ) : null}

      {exp ? (
        <div role="dialog" aria-modal="true" aria-label="Export de la vidéo" className="absolute inset-0 z-50 flex items-center justify-center bg-background/85 p-6">
          <div className="w-full max-w-sm space-y-4 rounded-2xl border border-border bg-card p-5 text-center">
            {exp.step === "running" ? (
              <>
                <h2 className="text-lg font-bold">Export en cours</h2>
                <p className="text-sm text-muted-foreground">La vidéo est fabriquée sur ce téléphone en la lisant une fois en entier ({size.w} × {size.h}). Gardez PANU ouvert à l'écran : l'export s'arrête si vous changez d'application.</p>
                <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((time / Math.max(0.1, total)) * 100)}>
                  <div className="h-full bg-primary" style={{ width: `${Math.min(100, (time / Math.max(0.1, total)) * 100)}%` }} />
                </div>
                <p className="text-xs tabular-nums text-muted-foreground">{clock(time)} / {clock(total)}</p>
                <button type="button" onClick={() => engineRef.current?.stop()} className="min-h-11 w-full rounded-full bg-muted text-sm font-semibold">Annuler l'export</button>
              </>
            ) : exp.step === "done" ? (
              <>
                <h2 className="text-lg font-bold">Vidéo exportée</h2>
                <p className="text-sm text-muted-foreground">{(exp.file.size / 1048576).toFixed(1)} Mo · {size.w} × {size.h}. Elle est gardée dans vos brouillons sur ce téléphone.</p>
                <button type="button" onClick={() => void navigate({ to: "/creer/apercu", search: { draft: exp.id } })} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-bold text-primary-foreground"><Send className="size-4" /> Publier sur PANU</button>
                <button type="button" disabled={saving} onClick={() => { setSaving(true); void saveWithNotice(exp.file, `panu-${Date.now()}.${exp.file.name.split(".").pop() || "mp4"}`).finally(() => setSaving(false)); }} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-muted text-sm font-semibold disabled:opacity-60"><Download className="size-4" /> {saving ? "Enregistrement…" : "Enregistrer sur le téléphone"}</button>
                <button type="button" onClick={() => setExp(null)} className="min-h-11 w-full rounded-full text-sm font-semibold text-muted-foreground">Revenir au montage</button>
              </>
            ) : (
              <>
                <h2 className="text-lg font-bold">Export interrompu</h2>
                <p role="alert" className="text-sm text-muted-foreground">{exp.message}</p>
                <button type="button" onClick={() => void exportVideo()} className="min-h-11 w-full rounded-full bg-primary text-sm font-semibold text-primary-foreground">Relancer l'export</button>
                <button type="button" onClick={() => setExp(null)} className="min-h-11 w-full rounded-full bg-muted text-sm font-semibold">Revenir au montage</button>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
