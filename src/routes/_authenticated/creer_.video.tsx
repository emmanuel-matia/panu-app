import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Repeat2,
  Sparkles,
  Upload,
  Volume2,
  X,
  Camera,
  Save,
} from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";

import { AiHistory } from "@/components/ai/AiHistory";
import { AiImagePanel } from "@/components/ai/AiImagePanel";
import { AiMusicPanel } from "@/components/ai/AiMusicPanel";
import { AiTextPanel } from "@/components/ai/AiTextPanel";
import { AiVoicePanel } from "@/components/ai/AiVoicePanel";
import { GenerationStatus } from "@/components/ai/GenerationStatus";
import { CreditsBadge } from "@/components/ai/CreditsBadge";
import { ActionButton } from "@/components/common/ActionButton";
import { AppShell } from "@/components/layout/AppShell";
import { useTrimPlayback, VideoOverlayText } from "@/components/video/TrimmedVideo";
import { useAuth } from "@/hooks/useAuth";
import { useDataMode } from "@/hooks/useDataMode";
import { heavyUploadBlocked } from "@/lib/data-saver-rules";
import { useSettings } from "@/hooks/useSettings";
import { supabase } from "@/integrations/supabase/client";
import { uploadVideoThumbnail } from "@/lib/video-thumbnail";
import { POST_CATEGORIES } from "@/lib/categories";
import { AI_CREDIT_COSTS } from "@/lib/credits";
import { STUDIO_TOOLS, type StudioTool } from "@/lib/media-rules";
import { listPosts } from "@/lib/posts.functions";
import { checkAiVideo, latestRunningAiVideo, startAiVideo } from "@/lib/video-ai.functions";
import { uploadVideoWithProgress } from "@/lib/video-upload";
import { AudioImport, type PersonalAudio } from "@/components/create/AudioImport";
import { canReuseSound, soundAttribution } from "@/lib/sound-rules";
import { listDrafts, saveDraft, deleteDraft } from "@/lib/create-drafts";
import { renderMusicClip } from "@/lib/music-clip";
import {
  AI_DURATIONS,
  AI_PROMPT_MAX,
  clampTrim,
  resolveVideoMime,
  validateAiPrompt,
  validateVideoFile,
  validateVideoPostFields,
  VIDEO_CAPTION_MAX,
  VIDEO_OVERLAY_MAX,
  VIDEO_TITLE_MAX,
  videoStoragePath,
} from "@/lib/video-rules";

export const Route = createFileRoute("/_authenticated/creer_/video")({
  // `?mode=ai` ouvre l'onglet « Créer avec l'IA », `&outil=` un outil précis ; `?remix=` prépare un remix.
  validateSearch: (search: Record<string, unknown>): { mode?: "ai"; outil?: StudioTool; remix?: string; edit?: string; capture?: "camera"; audio?: boolean; son?: string; draft?: string } => ({
    ...(typeof search["son"] === "string" && /^[0-9a-f-]{36}$/i.test(search["son"]) ? { son: search["son"] } : {}),
    ...(search["capture"] === "camera" ? { capture: "camera" as const } : {}),
    ...(search["audio"] === true ? { audio: true } : {}),
    ...(typeof search["draft"] === "string" ? { draft: search["draft"] } : {}),
    ...(typeof search["edit"] === "string" && /^[0-9a-f-]{36}$/i.test(search["edit"]) ? { edit: search["edit"] } : {}),
    ...(search["mode"] === "ai" ? { mode: "ai" as const } : {}),
    ...((STUDIO_TOOLS as readonly unknown[]).includes(search["outil"]) ? { outil: search["outil"] as StudioTool } : {}),
    ...(typeof search["remix"] === "string" && /^[0-9a-f-]{36}$/i.test(search["remix"]) ? { remix: search["remix"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Studio vidéo — PANU" },
      {
        name: "description",
        content:
          "Importez une vidéo depuis votre téléphone ou créez-la avec l'IA, montez-la et publiez-la sur PANU.",
      },
      { property: "og:title", content: "Studio vidéo — PANU" },
      {
        property: "og:description",
        content: "Importer, découper, titrer et publier vos vidéos sur PANU.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: VideoStudioPage,
});

type AiKind = "video" | "image" | "music" | "voice" | "text";
const TOOL_TO_KIND: Record<StudioTool, AiKind> = {
  video: "video",
  image: "image",
  musique: "music",
  voix: "voice",
  texte: "text",
};

type Selected =
  | { kind: "file"; file: File; mime: string; url: string }
  | { kind: "ai"; videoPath: string; url: string };

type PublishState =
  | { step: "idle" }
  | { step: "uploading"; progress: number }
  | { step: "saving" }
  | { step: "done" }
  | { step: "error"; message: string };

const inputClass =
  "w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

function formatTime(seconds: number) {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  return `${m}:${(s % 60).toFixed(1).padStart(4, "0")}`;
}

function VideoStudioPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const { mode: searchMode, outil, remix, edit, capture, audio: audioEntry, son, draft } = Route.useSearch();
  const [personalAudio, setPersonalAudio] = useState<PersonalAudio | null>(null);
  const [mixed, setMixed] = useState<{ file: File; url: string } | null>(null);
  const [mixing, setMixing] = useState(false);
  const [mixStatus, setMixStatus] = useState<string | null>(null);
  const draftId = useRef(draft ?? crypto.randomUUID());
  const [mode, setMode] = useState<"import" | "ai">(searchMode === "ai" ? "ai" : "import");
  const [aiKind, setAiKind] = useState<AiKind>(outil ? TOOL_TO_KIND[outil] : "video");
  useEffect(() => {
    setMode(searchMode === "ai" ? "ai" : "import");
    if (outil) setAiKind(TOOL_TO_KIND[outil]);
  }, [searchMode, outil]);
  const remixSource = useQuery({
    queryKey: ["posts", "remix-source", remix],
    enabled: Boolean(remix),
    queryFn: async () => (await listPosts({ data: { mode: "recent", postId: remix } }))[0] ?? null,
  });
  const remixOf = remixSource.data && remixSource.data.allowRemix ? remixSource.data : null;
  const [category, setCategory] = useState<string>("");
  // `?son=` : reprend un son original publié sur PANU, si son créateur l'autorise.
  const soundSource = useQuery({
    queryKey: ["posts", "sound-source", son],
    enabled: Boolean(son),
    queryFn: async () => (await listPosts({ data: { mode: "recent", postId: son } }))[0] ?? null,
  });
  const reusedSound = soundSource.data;
  useEffect(() => {
    if (!son || soundSource.isLoading) return;
    if (!reusedSound || !reusedSound.mediaUrl || !canReuseSound(reusedSound, user?.id)) {
      setFileError("Ce son n'est pas disponible : son créateur n'autorise pas sa réutilisation.");
      return;
    }
    let cancelled = false;
    void fetch(reusedSound.mediaUrl)
      .then((response) => { if (!response.ok) throw new Error("indisponible"); return response.blob(); })
      .then((blob) => {
        if (cancelled) return;
        setPersonalAudio({ file: new File([blob], reusedSound.title || "Son PANU", { type: blob.type || "audio/mpeg" }), selection: { start: 0, end: 0, at: 0, volume: 1 } });
        setCaption((current) => current || soundAttribution(reusedSound.title, reusedSound.authorUsername));
      })
      .catch(() => { if (!cancelled) setFileError("Ce son ne peut pas être chargé pour le moment. Réessayez."); });
    return () => { cancelled = true; };
  }, [son, soundSource.isLoading, reusedSound?.id, user?.id]);
  const { settings: userSettings, loading: settingsLoading } = useSettings();
  const [allowRemix, setAllowRemix] = useState(true);
  const [remixTouched, setRemixTouched] = useState(false);
  useEffect(() => {
    if (!settingsLoading && !remixTouched) setAllowRemix(userSettings.default_allow_remix);
  }, [settingsLoading, userSettings.default_allow_remix, remixTouched]);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [trim, setTrim] = useState({ start: 0, end: 0 });
  const [volume, setVolume] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [overlayText, setOverlayText] = useState("");
  const [publish, setPublish] = useState<PublishState>({ step: "idle" });

  useEffect(() => {
    if (!draft || !user) return;
    void listDrafts(user.id).then((rows) => {
      const row = rows.find((item) => item.id === draft); const file = row?.files[0];
      if (!row || !file) return;
      setSelected({ kind: "file", file, mime: resolveVideoMime(file) ?? "video/mp4", url: URL.createObjectURL(file) }); setTitle(row.title); setCaption(row.text);
    }).catch((e: unknown) => setFileError(e instanceof Error ? e.message : "Brouillon illisible."));
  }, [draft, user?.id]);
  useEffect(() => { setMixed(null); }, [personalAudio, selected, trim.start, trim.end, volume]);
  useEffect(() => () => { if (mixed) URL.revokeObjectURL(mixed.url); }, [mixed]);

  async function prepareAudio() {
    if (!selected || !personalAudio || !duration) return;
    if (trim.end - trim.start > 60) { setMixStatus("Le montage audio accepte 60 secondes maximum. Découpez votre vidéo."); return; }
    setMixing(true); setMixStatus(null);
    try {
      const source = selected.kind === "file" ? selected.file : new File([await (await fetch(selected.url)).blob()], "video.mp4", { type: "video/mp4" });
      const result = await renderMusicClip({ audio: personalAudio.file, audioSelection: personalAudio.selection, originalVolume: volume, duration: trim.end - trim.start, videoStart: trim.start, videoEnd: trim.end, media: [{ file: source, kind: "video" }], onProgress: (_, label) => setMixStatus(label) });
      const file = new File([result.blob], `panu-montage.${result.mime === "video/mp4" ? "mp4" : "webm"}`, { type: result.mime });
      setMixed({ file, url: URL.createObjectURL(file) }); setMixStatus("Montage audio prêt.");
    } catch (e) { setMixStatus(e instanceof Error ? e.message : "Montage audio impossible."); } finally { setMixing(false); }
  }

  useTrimPlayback(videoRef, trim.start, duration ? trim.end : null, volume);

  // `?edit=` ouvre dans l'éditeur une vidéo IA terminée (par exemple créée avec un modèle).
  const loadAiVideo = useServerFn(checkAiVideo);
  useEffect(() => {
    if (!edit) return;
    let cancelled = false;
    void loadAiVideo({ data: { jobId: edit } })
      .then((r) => {
        if (cancelled) return;
        if (r.status === "completed") {
          resetEditor();
          setSelected({ kind: "ai", videoPath: r.videoPath, url: r.videoUrl });
        } else {
          setFileError(r.status === "failed" ? r.error : "Cette vidéo n'est pas encore prête.");
        }
      })
      .catch(() => {
        if (!cancelled) setFileError("Cette vidéo est introuvable.");
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edit, loadAiVideo]);

  // Libère l'aperçu local quand on change de vidéo.
  useEffect(() => {
    const current = selected;
    return () => {
      if (current?.kind === "file") URL.revokeObjectURL(current.url);
    };
  }, [selected]);

  function resetEditor() {
    setSelected(null);
    setDuration(0);
    setTrim({ start: 0, end: 0 });
    setVolume(1);
    setPlaying(false);
    setPublish({ step: "idle" });
  }

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const error = validateVideoFile(file);
    if (error) {
      setFileError(error);
      return;
    }
    setFileError(null);
    resetEditor();
    setSelected({
      kind: "file",
      file,
      mime: resolveVideoMime(file) ?? "video/mp4",
      url: URL.createObjectURL(file),
    });
  }

  function togglePlay() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play();
    else video.pause();
  }

  // Certains enregistrements WebM annoncent Infinity au premier chargement, puis leur vraie durée.
  // On relit durationchange/canplay pour ne pas laisser le bouton Publier bloqué sur une durée nulle.
  function syncDuration(video: HTMLVideoElement) {
    const value = video.duration;
    if (!Number.isFinite(value) || value <= 0) return;
    setDuration(value);
    setTrim((current) => current.end > 0 ? current : { start: 0, end: value });
    setFileError(null);
  }

  const dataMode = useDataMode();

  async function handlePublish() {
    if (!user || !selected) return;
    if (personalAudio && !mixed) { setPublish({ step: "error", message: "Préparez le montage audio avant de publier." }); return; }
    const fieldsError = validateVideoPostFields({ title, caption, overlayText });
    if (fieldsError) {
      setPublish({ step: "error", message: fieldsError });
      return;
    }

    let videoPath: string;
    let uploadedHere = false;
    try {
      if (selected.kind === "file" || mixed) {
        if (heavyUploadBlocked(dataMode.heavyWifiOnly, dataMode.connection)) {
          setPublish({ step: "error", message: "Envoi de vidéo réservé au Wi-Fi (Paramètres → Économie de données)." });
          return;
        }
        const uploadFile = mixed?.file ?? (selected.kind === "file" ? selected.file : null);
        if (!uploadFile) throw new Error("Vidéo introuvable.");
        const mime = mixed?.file.type ?? (selected.kind === "file" ? selected.mime : "video/mp4");
        const validation = validateVideoFile(uploadFile); if (validation) throw new Error(validation);
        videoPath = videoStoragePath(user.id, mime, Date.now());
        setPublish({ step: "uploading", progress: 0 });
        await uploadVideoWithProgress(videoPath, uploadFile, mime, (progress) =>
          setPublish({ step: "uploading", progress }),
        );
        uploadedHere = true;
      } else {
        videoPath = selected.videoPath;
      }
    } catch (error) {
      setPublish({
        step: "error",
        message: error instanceof Error ? error.message : "L'envoi de la vidéo a échoué.",
      });
      return;
    }

    setPublish({ step: "saving" });
    const coverPath = await uploadVideoThumbnail(user.id, mixed?.url ?? selected.url, mixed ? 0 : trim.start).catch(() => null);
    const fullLength = duration > 0 && trim.end >= duration - 0.05;
    const { error } = await supabase.from("posts").insert({
      author_id: user.id,
      kind: "video",
      source: selected.kind === "ai" ? "ai" : "upload",
      title: title.trim(),
      caption: caption.trim() || null,
      video_path: videoPath,
      cover_path: coverPath,
      trim_start: mixed ? 0 : Number(trim.start.toFixed(2)),
      trim_end: mixed || fullLength || duration === 0 ? null : Number(trim.end.toFixed(2)),
      volume: mixed ? 1 : Number(volume.toFixed(2)),
      overlay_text: overlayText.trim() || null,
      category: category || null,
      allow_remix: allowRemix,
      remix_of: remixOf?.id ?? null,
      visibility: userSettings.prefs.default_post_visibility,
      allow_comments: userSettings.prefs.default_allow_comments,
    });
    if (error) {
      console.error(error);
      if (uploadedHere) await supabase.storage.from("videos").remove([videoPath]);
      setPublish({
        step: "error",
        message: "La publication n'a pas pu être enregistrée. Réessayez.",
      });
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ["posts"] });
    if (user) await deleteDraft(user.id, draftId.current).catch(() => undefined);
    setPublish({ step: "done" });
  }

  const busy = mixing || publish.step === "uploading" || publish.step === "saving";

  if (publish.step === "done") {
    return (
      <AppShell title="Vidéo publiée">
        <div className="flex flex-col items-center px-6 py-16 text-center">
          <CheckCircle2 className="size-14 text-accent" strokeWidth={1.5} />
          <h2 className="mt-5 text-lg font-semibold text-foreground">Votre vidéo est en ligne</h2>
          <p className="mt-2 max-w-xs text-sm text-muted-foreground">
            Elle apparaît maintenant dans l'accueil PANU et sur votre profil.
          </p>
          <div className="mt-6 flex w-full max-w-xs flex-col gap-2">
            <Link to="/">
              <ActionButton className="w-full">Voir dans l'accueil</ActionButton>
            </Link>
            <ActionButton
              variant="outline"
              onClick={() => {
                resetEditor();
                setTitle("");
                setCaption("");
                setOverlayText("");
              }}
            >
              Publier une autre vidéo
            </ActionButton>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      title={mode === "ai" ? "Studio IA" : capture ? "Caméra" : "Reel / vidéo"}
      headerAction={
        <Link
          to="/creer"
          aria-label="Retour"
          className="flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground"
        >
          <ArrowLeft className="size-4" strokeWidth={1.75} />
        </Link>
      }
    >
      <div className="space-y-5 px-4 py-5">
        {remixOf ? (
          <p className="flex items-center gap-2 rounded-2xl border border-electric/50 bg-electric/10 px-4 py-3 text-sm text-foreground">
            <Repeat2 className="size-4 shrink-0 text-electric" />
            <span className="min-w-0 truncate">
              Remix de « {remixOf.title} » par @{remixOf.authorUsername}
            </span>
          </p>
        ) : null}
        {!selected ? (
          <>
            <div className="hidden">
              {(
                [
                  ["import", "Importer", Upload],
                  ["ai", "Créer avec l'IA", Sparkles],
                ] as const
              ).map(([value, label, Icon]) => (
                <ActionButton
                  key={value}
                  type="button"
                  onClick={() => setMode(value)}
                  className={
                    mode === value
                      ? "flex items-center justify-center gap-2 rounded-xl bg-brand py-2.5 text-sm font-semibold text-primary-foreground"
                      : "flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-medium text-muted-foreground"
                  }
                >
                  <Icon className="size-4" strokeWidth={1.75} />
                  {label}
                </ActionButton>
              ))}
            </div>

            {mode === "import" ? (
              <section className="rounded-2xl border border-dashed border-border bg-surface-gradient px-5 py-10 text-center">
                <Upload className="mx-auto size-10 text-accent" strokeWidth={1.5} />
                <h2 className="mt-4 text-base font-semibold text-foreground">
                  {capture ? "Caméra du téléphone" : "Importer depuis votre téléphone"}
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">MP4, WebM ou MOV · 50 Mo maximum</p>
                <ActionButton className="mt-5" onClick={() => fileInput.current?.click()}>
                  Choisir une vidéo
                </ActionButton>
                <ActionButton variant="outline" className="mt-3 gap-2" onClick={() => cameraInput.current?.click()}><Camera className="size-4" /> Ouvrir la caméra</ActionButton>
                {capture ? <p className="mt-3 text-xs text-muted-foreground">La caméra native s’ouvre sur les téléphones compatibles. Sur ordinateur, sélectionnez un fichier.</p> : null}
                {fileError ? (
                  <p role="alert" className="mt-4 text-sm text-destructive">
                    {fileError}
                  </p>
                ) : null}
              </section>
            ) : (
              <>
                <CreditsBadge />
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ["video", "Vidéo"],
                      ["image", "Image"],
                      ["music", "Musique"],
                      ["voice", "Voix"],
                      ["text", "Texte"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setAiKind(value)}
                      className={
                        aiKind === value
                          ? "rounded-full bg-accent/20 px-4 py-1.5 text-xs font-semibold text-accent"
                          : "rounded-full border border-border px-4 py-1.5 text-xs font-medium text-muted-foreground"
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {aiKind === "text" ? (
                  <AiTextPanel />
                ) : aiKind === "image" ? (
                  <AiImagePanel />
                ) : aiKind === "music" ? (
                  <AiMusicPanel />
                ) : aiKind === "voice" ? (
                  <AiVoicePanel />
                ) : (
                  <AiVideoPanel
                    onReady={(videoPath, url) => {
                      resetEditor();
                      setSelected({ kind: "ai", videoPath, url });
                    }}
                  />
                )}
                <AiHistory />
              </>
            )}
          </>
        ) : (
          <>
            <div className="relative overflow-hidden rounded-2xl border border-border bg-background">
              <video
                ref={videoRef}
                src={selected.url}
                playsInline
                preload="metadata"
                onClick={togglePlay}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onLoadedMetadata={(e) => syncDuration(e.currentTarget)}
                onDurationChange={(e) => syncDuration(e.currentTarget)}
                onCanPlay={(e) => syncDuration(e.currentTarget)}
                onError={() =>
                  setFileError(
                    "Cette vidéo ne peut pas être lue par votre navigateur. Essayez un fichier MP4.",
                  )
                }
                className="max-h-[60vh] w-full bg-background object-contain"
              />
              <VideoOverlayText text={overlayText} />
            </div>
            {fileError ? (
              <p role="alert" className="text-sm text-destructive">
                {fileError}
              </p>
            ) : null}

            <div className="flex items-center gap-2">
              <ActionButton onClick={togglePlay} className="flex-1 gap-2" disabled={!duration}>
                {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
                {playing ? "Pause" : "Lecture"}
              </ActionButton>
              {selected.kind === "file" ? (
                <ActionButton
                  variant="outline"
                  className="gap-2"
                  disabled={busy}
                  onClick={() => fileInput.current?.click()}
                >
                  <RefreshCw className="size-4" /> Changer
                </ActionButton>
              ) : null}
              <ActionButton
                variant="outline"
                className="gap-2"
                disabled={busy}
                onClick={resetEditor}
              >
                <X className="size-4" /> Annuler
              </ActionButton>
            </div>

            {duration > 0 ? (
              <section className="space-y-4 rounded-2xl border border-border bg-surface-gradient p-4">
                <h2 className="text-sm font-semibold text-foreground">Montage</h2>
                <label className="block text-xs text-muted-foreground">
                  Début : {formatTime(trim.start)}
                  <input
                    type="range"
                    min={0}
                    max={duration}
                    step={0.1}
                    value={trim.start}
                    onChange={(e) => {
                      const next = clampTrim(Number(e.target.value), trim.end, duration);
                      setTrim(next);
                      if (videoRef.current) videoRef.current.currentTime = next.start;
                    }}
                    className="mt-1 w-full accent-primary"
                  />
                </label>
                <label className="block text-xs text-muted-foreground">
                  Fin : {formatTime(trim.end)}
                  <input
                    type="range"
                    min={0}
                    max={duration}
                    step={0.1}
                    value={trim.end}
                    onChange={(e) => {
                      const next = clampTrim(trim.start, Number(e.target.value), duration);
                      setTrim(next);
                      if (videoRef.current) videoRef.current.currentTime = Math.max(next.start, next.end - 1);
                    }}
                    className="mt-1 w-full accent-primary"
                  />
                </label>
                <p className="text-xs text-muted-foreground">
                  Durée publiée : {formatTime(trim.end - trim.start)} sur {formatTime(duration)}
                </p>
                <label className="block text-xs text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <Volume2 className="size-3.5" /> Volume : {Math.round(volume * 100)} %
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    className="mt-1 w-full accent-primary"
                  />
                </label>
                <label className="block text-xs text-muted-foreground">
                  Texte sur la vidéo
                  <input
                    value={overlayText}
                    maxLength={VIDEO_OVERLAY_MAX}
                    onChange={(e) => setOverlayText(e.target.value)}
                    placeholder="Ex. : Mon premier tournage"
                    className={`${inputClass} mt-1`}
                  />
                </label>
              </section>
            ) : null}

            <AudioImport value={personalAudio} onChange={setPersonalAudio} />
            {personalAudio ? <>
              <ActionButton className="w-full" disabled={busy || !duration || personalAudio.selection.end <= personalAudio.selection.start} onClick={() => void prepareAudio()}>Préparer le montage audio</ActionButton>
              {mixStatus ? <p role="status" className="text-sm text-muted-foreground">{mixStatus}</p> : null}
              {mixed ? <video src={mixed.url} controls playsInline className="max-h-[55dvh] w-full rounded-lg bg-background" /> : null}
            </> : null}

            <section className="space-y-3">
              <label className="block text-xs font-medium text-muted-foreground">
                Titre (facultatif)
                <input
                  value={title}
                  maxLength={VIDEO_TITLE_MAX}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ajoutez un titre si vous le souhaitez"
                  className={`${inputClass} mt-1`}
                />
              </label>
              <label className="block text-xs font-medium text-muted-foreground">
                Légende
                <textarea
                  value={caption}
                  maxLength={VIDEO_CAPTION_MAX}
                  onChange={(e) => setCaption(e.target.value)}
                  rows={3}
                  placeholder="Décrivez votre vidéo (facultatif)"
                  className={`${inputClass} mt-1 resize-none`}
                />
              </label>
              <label className="block text-xs font-medium text-muted-foreground">
                Catégorie
                <select value={category} onChange={(e) => setCategory(e.target.value)} className={`${inputClass} mt-1`}>
                  <option value="">Aucune</option>
                  {POST_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={allowRemix}
                  onChange={(e) => {
                    setRemixTouched(true);
                    setAllowRemix(e.target.checked);
                  }}
                  className="size-4 accent-primary"
                />
                Autoriser les remix de cette vidéo
              </label>
            </section>

            {publish.step === "uploading" ? (
              <div aria-live="polite" className="space-y-1.5">
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-brand transition-all"
                    style={{ width: `${publish.progress}%` }}
                  />
                </div>
                <p className="text-xs text-muted-foreground">Envoi de la vidéo… {publish.progress} %</p>
              </div>
            ) : null}
            {publish.step === "saving" ? (
              <p aria-live="polite" className="text-xs text-muted-foreground">
                Enregistrement de la publication…
              </p>
            ) : null}
            {publish.step === "error" ? (
              <p role="alert" className="text-sm text-destructive">
                {publish.message}
              </p>
            ) : null}

            <ActionButton
              className="w-full gap-2"
              disabled={busy || !duration || Boolean(fileError)}
              onClick={() => void handlePublish()}
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : null}
              Publier la vidéo
            </ActionButton>
            {selected.kind === "file" ? <ActionButton variant="outline" disabled={busy} className="w-full gap-2" onClick={() => {
              if (!user || selected.kind !== "file") return;
              void saveDraft({ id: draftId.current, userId: user.id, kind: "video", title, text: caption, files: [selected.file], updatedAt: Date.now() }).then(() => setFileError("Brouillon enregistré sur cet appareil : vidéo, titre et légende. Les réglages et la piste audio devront être réappliqués.")).catch((e: unknown) => setFileError(e instanceof Error ? e.message : "Brouillon non enregistré."));
            }}><Save className="size-4" /> Enregistrer le brouillon</ActionButton> : null}
          </>
        )}

        {!selected && mode === "import" && (audioEntry || son) ? <AudioImport value={personalAudio} onChange={setPersonalAudio} /> : null}
        <input ref={cameraInput} type="file" accept="video/*" capture="environment" className="hidden" onChange={handleFile} />
        <input
          ref={fileInput}
          type="file"
          accept="video/mp4,video/webm,video/quicktime,video/ogg,.mp4,.mov,.webm,.m4v"
          className="hidden"
          onChange={handleFile}
        />
      </div>
    </AppShell>
  );
}

function AiVideoPanel({ onReady }: { onReady: (videoPath: string, url: string) => void }) {
  const start = useServerFn(startAiVideo);
  const check = useServerFn(checkAiVideo);
  const fetchRunning = useServerFn(latestRunningAiVideo);
  const [prompt, setPrompt] = useState("");
  const [duration, setDuration] = useState<(typeof AI_DURATIONS)[number]>(5);
  const [aspectRatio, setAspectRatio] = useState<"9:16" | "16:9">("9:16");
  const [jobId, setJobId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [provider, setProvider] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  // Reprend le suivi d'une génération lancée avant un rechargement de la page.
  useEffect(() => {
    let cancelled = false;
    void fetchRunning()
      .then((job) => {
        if (cancelled || !job) return;
        setPrompt(job.prompt);
        setStartedAt(new Date(job.createdAt).getTime());
        setStatus("Reprise du suivi de votre génération…");
        setJobId(job.jobId);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [fetchRunning]);

  useEffect(() => {
    if (!jobId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const result = await check({ data: { jobId } });
        if (cancelled) return;
        if (result.status === "completed") {
          setJobId(null);
          setStatus(null);
          setStartedAt(null);
          onReadyRef.current(result.videoPath, result.videoUrl);
          return;
        }
        if (result.status === "failed") {
          setJobId(null);
          setStatus(null);
          setStartedAt(null);
          setError(result.error);
          return;
        }
        setProvider(result.provider);
        setStatus(
          result.status === "queued"
            ? `En file d'attente chez ${result.provider}${
                result.queuePosition !== null ? ` (position ${result.queuePosition + 1})` : ""
              }`
            : `${result.provider} génère la vidéo${result.progress ? ` (${Math.round(result.progress)} %)` : "…"}`,
        );
        timer = setTimeout(() => void tick(), 5000);
      } catch (e) {
        if (cancelled) return;
        setJobId(null);
        setStatus(null);
        setStartedAt(null);
        setError(e instanceof Error ? e.message : "Suivi de la génération impossible.");
      }
    };
    timer = setTimeout(() => void tick(), 3000);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [jobId, check]);

  async function handleGenerate() {
    const promptError = validateAiPrompt(prompt);
    if (promptError) {
      setError(promptError);
      return;
    }
    setError(null);
    setStarting(true);
    setStartedAt(Date.now());
    setStatus("Envoi de la demande au fournisseur…");
    try {
      const result = await start({ data: { prompt: prompt.trim(), duration, aspectRatio } });
      setProvider(result.provider);
      setStatus(`Génération lancée chez ${result.provider}`);
      setJobId(result.jobId);
    } catch (e) {
      setStatus(null);
      setStartedAt(null);
      setError(e instanceof Error ? e.message : "La génération n'a pas pu démarrer.");
    } finally {
      setStarting(false);
    }
  }

  const running = starting || Boolean(jobId);

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-surface-gradient p-4">
      <div>
        <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
          <Sparkles className="size-4 text-accent" /> Créer avec l'IA
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Décrivez la scène, l'ambiance et le son souhaité. La vidéo est créée par le fournisseur vidéo actif ;
          si aucun n'est disponible, vos crédits ne sont pas retenus.
        </p>
      </div>
      <textarea
        value={prompt}
        maxLength={AI_PROMPT_MAX}
        onChange={(e) => setPrompt(e.target.value)}
        rows={4}
        disabled={running}
        placeholder="Ex. : Coucher de soleil sur le fleuve Congo, pirogue qui glisse lentement, musique douce de likembé"
        className={`${inputClass} resize-none`}
      />
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-xs text-muted-foreground">
          Durée
          <select
            value={duration}
            disabled={running}
            onChange={(e) => setDuration(Number(e.target.value) as (typeof AI_DURATIONS)[number])}
            className={`${inputClass} mt-1`}
          >
            {AI_DURATIONS.map((d) => (
              <option key={d} value={d}>
                {d} secondes
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs text-muted-foreground">
          Format
          <select
            value={aspectRatio}
            disabled={running}
            onChange={(e) => setAspectRatio(e.target.value as "9:16" | "16:9")}
            className={`${inputClass} mt-1`}
          >
            <option value="9:16">Vertical (9:16)</option>
            <option value="16:9">Horizontal (16:9)</option>
          </select>
        </label>
      </div>
      <GenerationStatus
        state={
          error
            ? { phase: "error", message: error }
            : status && startedAt !== null
              ? {
                  phase: "running",
                  label: status,
                  startedAt,
                  hint: `${provider ? `${provider} · ` : ""}Comptez 1 à 3 minutes. Vous pouvez quitter la page : le suivi reprendra à votre retour.`,
                }
              : { phase: "idle" }
        }
      />
      <ActionButton className="w-full gap-2" disabled={running} onClick={() => void handleGenerate()}>
        <Sparkles className="size-4" />
        {running ? "Génération en cours…" : `Générer la vidéo · ${AI_CREDIT_COSTS.video} crédits`}
      </ActionButton>
    </section>
  );
}
