import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { BarChart3, Bell, CalendarClock, Camera, Check, CheckCircle2, ChevronDown, ChevronUp, CircleDashed, Clapperboard, FileText, EyeOff, Globe, HelpCircle, Hourglass, Image as ImageIcon, Loader2, Lock, MapPin, MessageCircle, Mic, MoreHorizontal, Music, Plus, PlusCircle, Save, Scissors, Send, ShieldCheck, SlidersHorizontal, Smile, Square, Tag, Trash2, Trophy, Type, User, Users, Video, X, type LucideIcon } from "lucide-react";
import { toast } from "sonner";

import { ActionButton } from "@/components/common/ActionButton";
import { SoundPublisher } from "@/components/create/SoundPublisher";
import { ProfileAvatar, useAvatarUrl } from "@/components/profile/ProfileAvatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { HubAvatar, useMemberSearch } from "@/features/communication/ContactPicker";
import { useAuth } from "@/hooks/useAuth";
import { useDataMode } from "@/hooks/useDataMode";
import { useSettings } from "@/hooks/useSettings";
import { supabase } from "@/integrations/supabase/client";
import { deleteDraft, listDrafts, saveDraft, type CreationDraft } from "@/lib/create-drafts";
import { heavyUploadBlocked, uploadImageTarget } from "@/lib/data-saver-rules";
import { compressImage } from "@/lib/image-compress";
import { mediaStoragePath, STORY_TEXT_MAX, validateAudioFile } from "@/lib/media-rules";
import { renderMusicClip } from "@/lib/music-clip";
import { ARTICLE_MAX, articleProblem, cleanPollOptions, contestProblem, POLL_MAX, POLL_MIN, POLL_OPTION_MAX, pollProblem, POST_LABELS, PRIZE_MAX, scheduleProblem, type PostFormat, type PostLabel, type PostOptionFields } from "@/lib/post-extras";
import type { Visibility } from "@/lib/prefs";
import { captionProblem, clipSeconds, formatClock, HUB_CLIP_MAX_SECONDS, HUB_MAX_ITEMS, formatFits, hubMediaKind, modeAccepts, MOODS, moodOf, PLACE_MAX, placeOf, PUBLISH_TOOLS, publishOptionsFor, publishPlan, validateHubFile, VOICE_MAX_SECONDS, withMention, withMood, withPlace, type HubMediaKind, type PublishMode, type PublishToolId } from "@/lib/publish-rules";
import { silentAudio } from "@/lib/silent-audio";
import { cn } from "@/lib/utils";
import { resolveVideoMime, VIDEO_CAPTION_MAX, VIDEO_TITLE_MAX, videoStoragePath } from "@/lib/video-rules";
import { uploadVideoThumbnail } from "@/lib/video-thumbnail";
import { uploadVideoWithProgress } from "@/lib/video-upload";

type Item = { id: string; file: File; kind: HubMediaKind; url: string };
type Sound = { file: File; seconds: number };
type Voice = { file: File; seconds: number; url: string };
type Panel = "place" | "tag" | "mood" | null;
const FORMAT_TOOL: Partial<Record<PublishToolId, PostFormat>> = { sondage: "poll", article: "article", concours: "contest" };
/** Valeur d'un champ date-heure local, lue dans le fuseau du téléphone. */
const localDate = (value: string) => (value ? new Date(value) : null);

const MODES: { value: PublishMode; label: string; icon: LucideIcon }[] = [
  { value: "texte", label: "Texte", icon: Type },
  { value: "photo", label: "Photos", icon: ImageIcon },
  { value: "video", label: "Vidéo / Reel", icon: Video },
  { value: "story", label: "Story", icon: CircleDashed },
  { value: "vocal", label: "Vocal", icon: Mic },
  { value: "musique", label: "Musique", icon: Music },
];
const VISIBILITY: { value: Visibility; label: string; icon: LucideIcon }[] = [
  { value: "public", label: "Public", icon: Globe },
  { value: "followers", label: "Abonnés", icon: Users },
  { value: "private", label: "Privé", icon: Lock },
];
const TOOL_LOOK: Record<PublishToolId, { icon: LucideIcon; tone: string }> = {
  photos: { icon: ImageIcon, tone: "text-electric" },
  video: { icon: Video, tone: "text-destructive" },
  camera: { icon: Camera, tone: "text-electric" },
  vocal: { icon: Mic, tone: "text-primary" },
  sondage: { icon: BarChart3, tone: "text-gold" },
  identifier: { icon: User, tone: "text-electric" },
  humeur: { icon: Smile, tone: "text-gold" },
  lieu: { icon: MapPin, tone: "text-destructive" },
  article: { icon: FileText, tone: "text-primary" },
  live: { icon: Clapperboard, tone: "text-electric" },
  concours: { icon: Trophy, tone: "text-gold" },
  plus: { icon: MoreHorizontal, tone: "text-electric" },
};
const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp,image/gif";
const VIDEO_ACCEPT = "video/mp4,video/webm,video/quicktime,video/ogg,.mp4,.mov,.webm,.m4v";
const chip = "inline-flex h-9 max-w-full shrink-0 items-center gap-1.5 rounded-full border border-border bg-background/60 px-3 text-xs font-medium text-foreground";
const field = "w-full rounded-xl border border-border bg-background px-3.5 py-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden";
const card = "rounded-2xl border border-border bg-surface";
const optionRow = "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3";

function audioSeconds(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const end = (run: () => void) => { URL.revokeObjectURL(url); run(); };
    audio.onloadedmetadata = () => end(() => (Number.isFinite(audio.duration) && audio.duration > 0 ? resolve(audio.duration) : reject(new Error("Durée audio illisible. Essayez un fichier MP3 ou M4A."))));
    audio.onerror = () => end(() => reject(new Error("Ce fichier audio ne peut pas être lu sur cet appareil.")));
    audio.src = url;
  });
}

/** Écran unifié « Nouvelle publication » : modes, galerie des fichiers choisis et tiroir de publication. */
export function PublishHub({ mode, draftId, group, onMode }: { mode: PublishMode; draftId?: string; /** Groupe dans lequel on publie. */ group?: { id: string; name: string }; onMode: (mode: PublishMode) => void }) {
  const { user, profile } = useAuth();
  const { settings, loading: settingsLoading } = useSettings();
  const dataMode = useDataMode();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const avatar = useAvatarUrl(profile?.avatar_url);
  const photoPicker = useRef<HTMLInputElement>(null);
  const videoPicker = useRef<HTMLInputElement>(null);
  const soundPicker = useRef<HTMLInputElement>(null);
  const urls = useRef(new Set<string>());
  const draftRef = useRef(draftId ?? crypto.randomUUID());
  const recorder = useRef<MediaRecorder | null>(null);
  const micStream = useRef<MediaStream | null>(null);
  const recStart = useRef(0);

  const [items, setItems] = useState<Item[]>([]);
  const [durations, setDurations] = useState<Record<string, number>>({});
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [sound, setSound] = useState<Sound | null>(null);
  const [voice, setVoice] = useState<Voice | null>(null);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [visibility, setVisibility] = useState<Visibility>("public");
  const [visibilityTouched, setVisibilityTouched] = useState(false);
  const [comments, setComments] = useState<boolean | null>(null);
  const [protect, setProtect] = useState<boolean | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [tagQuery, setTagQuery] = useState("");
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<"post" | "story" | "scheduled" | null>(null);
  const [wanted, setWanted] = useState<PostFormat>("standard");
  const [pollOptions, setPollOptions] = useState<string[]>(["", ""]);
  const [body, setBody] = useState("");
  const [prize, setPrize] = useState("");
  const [contestEnd, setContestEnd] = useState("");
  const [label, setLabel] = useState<PostLabel | null>(null);
  const [quiet, setQuiet] = useState(false);
  const [expire, setExpire] = useState(false);
  const [scheduled, setScheduled] = useState(false);
  const [scheduleAt, setScheduleAt] = useState("");
  const [notify, setNotify] = useState(false);

  const people = useMemberSearch(panel === "tag" ? tagQuery : "", user?.id);

  useEffect(() => {
    if (!settingsLoading && !visibilityTouched) setVisibility(settings.prefs.default_post_visibility);
  }, [settingsLoading, settings.prefs.default_post_visibility, visibilityTouched]);
  useEffect(() => {
    const all = urls.current;
    return () => {
      all.forEach((url) => URL.revokeObjectURL(url)); all.clear();
      if (recorder.current && recorder.current.state !== "inactive") { recorder.current.onstop = null; recorder.current.stop(); }
      micStream.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);
  // `?draft=` : reprend un brouillon de l'appareil (photos, texte ou vidéo).
  useEffect(() => {
    if (!draftId || !user) return;
    let cancelled = false;
    void listDrafts(user.id).then((rows) => {
      const draft = rows.find((row) => row.id === draftId);
      if (cancelled || !draft || draft.kind === "montage") return;
      setTitle(draft.title); setCaption(draft.text);
      const loaded = draft.files.flatMap((file) => { const kind = hubMediaKind(file); return kind ? [makeItem(file, kind)] : []; });
      setItems(loaded);
      onMode(draft.kind === "texte" ? "texte" : draft.kind === "video" ? "video" : "photo");
    }).catch((e: unknown) => setError(e instanceof Error ? e.message : "Brouillon illisible."));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftId, user?.id]);
  useEffect(() => { setError(null); }, [mode, caption, title, items, sound, voice, wanted, pollOptions, body, prize, contestEnd, scheduled, scheduleAt]);

  function makeItem(file: File, kind: HubMediaKind): Item {
    const url = URL.createObjectURL(file);
    urls.current.add(url);
    return { id: crypto.randomUUID(), file, kind, url };
  }

  const visible = items.filter((item) => modeAccepts(mode, item.kind));
  const chosen = mode === "photo" ? visible : visible.slice(-1);
  const first = chosen[0];
  const usesGallery = mode === "video" || mode === "photo" || mode === "story";
  const plan = publishPlan(mode, chosen.map((item) => item.kind), mode === "vocal" ? Boolean(voice) : Boolean(sound));
  const working = busy !== null;
  /** Sondage, article, concours et question n'existent qu'en publication texte. */
  const format: PostFormat = formatFits(mode, wanted) ? wanted : "standard";
  const options = publishOptionsFor(mode, format, visibility, Boolean(group));
  const allowComments = comments ?? settings.prefs.default_allow_comments;
  const protectRights = protect ?? (mode === "vocal" ? true : !settings.default_allow_remix);

  function dropUrls(rows: Item[]) { rows.forEach((item) => { URL.revokeObjectURL(item.url); urls.current.delete(item.url); }); }

  function addFiles(target: HubMediaKind, event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!files.length) return;
    const next: PublishMode = mode === "story" ? "story" : target === "image" ? "photo" : "video";
    const problem = files.map((file) => validateHubFile(next, file)).find(Boolean);
    if (problem) { setError(problem); return; }
    const kept = next === "photo" ? items.filter((item) => item.kind === "image") : [];
    if (kept.length + files.length > HUB_MAX_ITEMS) { setError(`Une publication garde ${HUB_MAX_ITEMS} photos au maximum. Retirez-en avant d'en ajouter.`); return; }
    const added = files.flatMap((file) => { const kind = hubMediaKind(file); return kind ? [makeItem(file, kind)] : []; });
    const rows = next === "photo" ? [...kept, ...added] : added.slice(-1);
    dropUrls([...items, ...added].filter((item) => !rows.includes(item)));
    setError(null);
    setItems(rows);
    if (next !== mode) onMode(next);
  }
  function removeItem(id: string) {
    dropUrls(items.filter((row) => row.id === id));
    setItems((current) => current.filter((row) => row.id !== id));
  }
  function dropVoice() { if (voice) URL.revokeObjectURL(voice.url); setVoice(null); setElapsed(0); }
  async function startVoice() {
    try {
      setError(null);
      if (!navigator.mediaDevices || !window.MediaRecorder) throw new Error("L'enregistrement n'est pas disponible sur ce navigateur.");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStream.current = stream;
      const mime = ["audio/webm", "audio/mp4", "audio/ogg"].find((type) => MediaRecorder.isTypeSupported(type));
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : {});
      recorder.current = rec;
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
        const type = rec.mimeType.split(";")[0] || "audio/webm";
        const seconds = (Date.now() - recStart.current) / 1000;
        const file = new File(chunks, `vocal.${type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm"}`, { type });
        const problem = seconds < 1 ? "Vocal trop court : enregistrez au moins une seconde." : validateAudioFile(file);
        if (problem) { setError(problem); return; }
        setVoice({ file, seconds, url: URL.createObjectURL(file) });
      };
      dropVoice();
      recStart.current = Date.now();
      rec.start();
      setRecording(true);
    } catch (e) {
      setError(e instanceof Error && e.name !== "NotAllowedError" ? e.message : "Autorisez le microphone pour enregistrer un vocal.");
    }
  }
  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => {
      const seconds = (Date.now() - recStart.current) / 1000;
      setElapsed(seconds);
      if (seconds >= VOICE_MAX_SECONDS && recorder.current?.state === "recording") recorder.current.stop();
    }, 250);
    return () => window.clearInterval(timer);
  }, [recording]);
  async function addSound(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const problem = validateAudioFile(file);
    if (problem) { setError(problem); return; }
    try { setSound({ file, seconds: await audioSeconds(file) }); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : "Ce son ne peut pas être lu."); }
  }

  async function sendStory(item: Item) {
    if (!user) return;
    if (item.kind === "video" && heavyUploadBlocked(dataMode.heavyWifiOnly, dataMode.connection)) throw new Error("Envoi de vidéo réservé au Wi-Fi (Paramètres → Économie de données).");
    const problem = validateHubFile("story", item.file);
    if (problem) throw new Error(problem);
    setBusy("Envoi de la story…");
    const file = item.kind === "image" ? await compressImage(item.file, uploadImageTarget(dataMode.mode)) : item.file;
    const path = mediaStoragePath(user.id, "stories", file.type, Date.now());
    const upload = await supabase.storage.from("videos").upload(path, file, { contentType: file.type, upsert: false });
    if (upload.error) throw new Error("L'envoi a échoué. Réessayez.");
    const text = mode === "story" ? caption.trim().slice(0, STORY_TEXT_MAX) : "";
    const insert = await supabase.from("stories").insert({ author_id: user.id, media_path: path, media_type: item.kind, overlay_text: text || null });
    if (insert.error) { await supabase.storage.from("videos").remove([path]); throw new Error("La story n'a pas pu être publiée. Réessayez."); }
    await queryClient.invalidateQueries({ queryKey: ["stories"] });
  }

  async function addToStory() {
    if (!first || working) return;
    setError(null);
    try { await sendStory(first); toast.success("Ajouté à votre story, visible 24 h."); }
    catch (e) { setError(e instanceof Error ? e.message : "Story non publiée."); }
    finally { setBusy(null); }
  }

  async function uploadVideo(file: Blob, mime: string): Promise<string> {
    if (!user) throw new Error("Session expirée : reconnectez-vous pour publier.");
    if (heavyUploadBlocked(dataMode.heavyWifiOnly, dataMode.connection)) throw new Error("Envoi de vidéo réservé au Wi-Fi (Paramètres → Économie de données).");
    const path = videoStoragePath(user.id, mime, Date.now());
    await uploadVideoWithProgress(path, file, mime, (percent) => setBusy(`Envoi de la vidéo… ${percent} %`));
    return path;
  }

  async function publish() {
    if (!user || working) return;
    if ("error" in plan) { setError(plan.error); return; }
    const now = Date.now();
    const problem = (format === "article" ? articleProblem(title, body) : captionProblem(mode, caption))
      ?? (format === "poll" ? pollProblem(pollOptions) : format === "contest" ? contestProblem(prize, localDate(contestEnd), now) : null)
      ?? (options.includes("schedule") && scheduled ? scheduleProblem(localDate(scheduleAt), now) : null);
    if (problem) { setError(problem); return; }
    const later = options.includes("schedule") && scheduled ? localDate(scheduleAt) : null;
    setError(null); setBusy("Préparation…");
    let stored: string | null = null;
    try {
      const common = { author_id: user.id, source: "upload", caption: caption.trim() || null, visibility, allow_comments: allowComments, ...optionFields(), ...(group ? { group_id: group.id } : {}) };
      if (plan.type === "story") {
        if (first) await sendStory(first);
        if (user) await deleteDraft(user.id, draftRef.current).catch(() => undefined);
        setDone("story"); return;
      }
      if (plan.type === "text") {
        const end = localDate(contestEnd);
        const shape = format === "poll" ? { poll_options: cleanPollOptions(pollOptions) }
          : format === "article" ? { body: body.trim() }
          : format === "contest" && end ? { contest_prize: prize.trim(), contest_ends_at: end.toISOString() } : {};
        const text = format === "article" ? (caption.trim() || body.trim().slice(0, 200)) : caption.trim();
        const insert = await supabase.from("posts").insert({ ...common, kind: "text", format, ...shape, title: title.trim(), caption: text, video_path: null });
        if (insert.error) throw new Error("Publication non enregistrée. Réessayez.");
      } else if (plan.type === "voice" && voice) {
        const mime = voice.file.type.split(";")[0] || "audio/webm";
        setBusy("Envoi du vocal…");
        stored = mediaStoragePath(user.id, "audio", mime, Date.now());
        const upload = await supabase.storage.from("videos").upload(stored, voice.file, { contentType: mime, upsert: false });
        if (upload.error) { stored = null; throw new Error("Envoi impossible. Réessayez."); }
        const insert = await supabase.from("posts").insert({ ...common, kind: "audio", title: "Vocal", video_path: stored, category: "Vocal", allow_remix: !protectRights, media_duration: Number(voice.seconds.toFixed(2)) });
        if (insert.error) throw new Error("Publication non enregistrée. Réessayez.");
      } else if (plan.type === "image" && first) {
        const file = await compressImage(first.file, uploadImageTarget(dataMode.mode));
        setBusy("Envoi de la photo…");
        stored = mediaStoragePath(user.id, "images", file.type, Date.now());
        const upload = await supabase.storage.from("videos").upload(stored, file, { contentType: file.type, upsert: false });
        if (upload.error) { stored = null; throw new Error("Envoi impossible. Réessayez."); }
        const insert = await supabase.from("posts").insert({ ...common, kind: "image", title: "", video_path: stored });
        if (insert.error) throw new Error("Publication non enregistrée. Réessayez.");
      } else if (plan.type === "video" && first) {
        // Une vidéo seule est terminée : elle passe par l'écran Aperçu, commun à la caméra et au Studio.
        const draft = currentDraft();
        if (!draft) throw new Error("Choisissez un média à publier.");
        await saveDraft(draft);
        await navigate({ to: "/creer/apercu", search: { draft: draft.id } });
        return;
      } else if (plan.type === "clip" && first) {
        // Plusieurs photos, ou un média accompagné d'un son : assemblage sur l'appareil.
        const isVideo = first.kind === "video";
        const length = isVideo ? (durations[first.id] ?? 0) : clipSeconds(chosen.length, sound?.seconds ?? null);
        if (isVideo && length <= 0) throw new Error("Durée de la vidéo illisible. Essayez un fichier MP4.");
        if (isVideo && length > HUB_CLIP_MAX_SECONDS) throw new Error("Avec un son, la vidéo doit durer 60 secondes au plus. Appuyez sur « Découper » pour la raccourcir.");
        const selection = sound ? { start: 0, end: Math.min(sound.seconds, length), at: 0, volume: 1 } : null;
        const result = await renderMusicClip({
          audio: sound?.file ?? silentAudio(length),
          media: chosen.map((item) => ({ file: item.file, kind: item.kind })),
          duration: length,
          ...(selection ? { audioSelection: selection } : {}),
          ...(isVideo ? { originalVolume: 1, videoStart: 0, videoEnd: length } : {}),
          onProgress: (_, label) => setBusy(label),
        });
        const mime = result.mime.startsWith("video/mp4") ? "video/mp4" : "video/webm";
        stored = await uploadVideo(result.blob, mime);
        setBusy("Enregistrement de la publication…");
        const preview = URL.createObjectURL(result.blob);
        const cover = await uploadVideoThumbnail(user.id, preview, 0).catch(() => null);
        URL.revokeObjectURL(preview);
        const insert = await supabase.from("posts").insert({ ...common, kind: "video", title: "", video_path: stored, cover_path: cover, allow_remix: !protectRights, media_duration: Math.round(length) });
        if (insert.error) throw new Error("Publication non enregistrée. Réessayez.");
      } else {
        throw new Error("Choisissez un média à publier.");
      }
      stored = null;
      await queryClient.invalidateQueries({ queryKey: ["posts"] });
      await deleteDraft(user.id, draftRef.current).catch(() => undefined);
      setDone(later ? "scheduled" : "post");
    } catch (e) {
      if (stored) await supabase.storage.from("videos").remove([stored]);
      setError(e instanceof Error ? e.message : "Publication impossible.");
    } finally { setBusy(null); }
  }

  /** Réglages réellement proposés pour ce type, dans le format de la base. */
  function optionFields(): PostOptionFields {
    const later = options.includes("schedule") && scheduled ? localDate(scheduleAt) : null;
    return {
      ...(options.includes("label") && label ? { label } : {}),
      ...(options.includes("quiet") && quiet ? { quiet: true } : {}),
      ...(options.includes("notify") && notify ? { notify_followers: true } : {}),
      ...(options.includes("expire") && expire ? { expires_at: new Date(Date.now() + 86_400_000).toISOString() } : {}),
      ...(later ? { scheduled_for: later.toISOString() } : {}),
    };
  }

  function currentDraft(): CreationDraft | null {
    if (!user) return null;
    const files = chosen.map((item) => item.file);
    const kind = mode === "texte" ? "texte" : (first?.kind ?? (mode === "video" ? "video" : "image")) === "video" ? "video" : "photos";
    if (mode !== "texte" && !files.length) return null;
    if (mode === "texte" && !caption.trim() && !title.trim()) return null;
    const meta = kind === "video" ? { meta: JSON.stringify({ visibility, allowComments, allowRemix: !protectRights, category: "", share: null, options: optionFields(), ...(group ? { groupId: group.id } : {}) }) } : {};
    return { id: draftRef.current, userId: user.id, kind, title: title.trim(), text: caption, files, updatedAt: Date.now(), ...meta };
  }
  async function saveAsDraft() {
    if (mode === "vocal") { setError("Un vocal ne se garde pas en brouillon : publiez-le ou enregistrez-le de nouveau plus tard."); return; }
    const draft = currentDraft();
    if (!draft) { setError(mode === "texte" ? "Écrivez quelque chose avant d'enregistrer un brouillon." : "Choisissez un média avant d'enregistrer un brouillon."); return; }
    try { await saveDraft(draft); setError(null); toast.success(format === "poll" || format === "contest" || format === "article" ? "Texte enregistré en brouillon. Le sondage, l'article ou le concours devra être complété à nouveau." : sound ? "Brouillon enregistré sur cet appareil. Le son devra être ajouté à nouveau." : "Brouillon enregistré sur cet appareil."); }
    catch (e) { setError(e instanceof Error ? e.message : "Brouillon non enregistré."); }
  }
  async function openEditor() {
    const draft = currentDraft();
    if (!draft || draft.kind !== "video") return;
    try { await saveDraft(draft); await navigate({ to: "/creer/video", search: { draft: draft.id } }); }
    catch (e) { setError(e instanceof Error ? e.message : "Ouverture du montage impossible."); }
  }
  function reset() {
    dropUrls(items); dropVoice();
    draftRef.current = crypto.randomUUID();
    setItems([]); setDurations({}); setTitle(""); setCaption(""); setSound(null); setError(null); setDone(null);
    setWanted("standard"); setPollOptions(["", ""]); setBody(""); setPrize(""); setContestEnd(""); setLabel(null); setQuiet(false); setExpire(false); setScheduled(false); setScheduleAt(""); setNotify(false);
  }

  if (done) {
    return (
      <div className="flex flex-col items-center px-6 py-16 text-center">
        <CheckCircle2 className="size-14 text-accent" strokeWidth={1.5} />
        <h2 className="mt-5 text-lg font-semibold">{done === "story" ? "Votre story est en ligne" : done === "scheduled" ? "Votre publication est programmée" : "Votre publication est en ligne"}</h2>
        <p className="mt-2 max-w-xs text-sm text-muted-foreground">{done === "story" ? "Elle reste visible 24 heures." : done === "scheduled" ? "Vous seul la voyez sur votre profil jusqu'à l'heure choisie ; elle sera ensuite mise en ligne automatiquement." : group ? `Elle est visible dans le groupe « ${group.name} ».` : "Elle apparaît dans l'accueil PANU et sur votre profil, selon la visibilité choisie."}</p>
        <div className="mt-6 flex w-full max-w-xs flex-col gap-2">
          {group && done !== "story" ? <Link to="/communautes/$groupId" params={{ groupId: group.id }}><ActionButton className="w-full">Voir dans le groupe</ActionButton></Link>
            : <Link to="/"><ActionButton className="w-full">Voir dans l'accueil</ActionButton></Link>}
          <ActionButton variant="outline" onClick={reset}>Nouvelle publication</ActionButton>
        </div>
      </div>
    );
  }

  const place = placeOf(caption);
  const mood = moodOf(caption);
  const name = profile?.display_name?.trim() || profile?.username || "";
  const current = VISIBILITY.find((option) => option.value === visibility) ?? VISIBILITY[0];
  const VisibilityIcon = current?.icon ?? Globe;
  const barVisible = mode !== "musique";
  const captionMax = mode === "story" ? STORY_TEXT_MAX : VIDEO_CAPTION_MAX;
  const primaryLabel = mode === "story" ? "Publier la story" : options.includes("schedule") && scheduled && !(plan && "type" in plan && plan.type === "video") ? "Programmer la publication" : plan && "type" in plan && plan.type === "video" ? "Continuer vers l'aperçu" : "Publier maintenant";

  function runTool(id: PublishToolId) {
    if (id === "photos") photoPicker.current?.click();
    else if (id === "video") videoPicker.current?.click();
    else if (id === "camera") void navigate({ to: "/creer/camera" });
    else if (id === "vocal") onMode("vocal");
    else if (id === "identifier") setPanel(panel === "tag" ? null : "tag");
    else if (id === "humeur") setPanel(panel === "mood" ? null : "mood");
    else if (id === "lieu") setPanel(panel === "place" ? null : "place");
    else if (id === "live") void navigate({ to: "/studio-live" });
    else {
      const next = FORMAT_TOOL[id];
      if (!next) return;
      if (mode !== "texte") onMode("texte");
      setWanted(format === next && mode === "texte" ? "standard" : next);
    }
  }

  return (
    <div className={cn("mx-auto w-full max-w-2xl px-3 pt-3", barVisible ? "pb-44" : "pb-6")}>
      <section aria-label="Auteur et visibilité" className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
        <ProfileAvatar url={avatar.data ?? null} alt="Votre photo de profil" size="sm" />
        <div className="min-w-0">
          <p className="truncate text-base font-bold">{name}</p>
          {group ? <p className="mt-1 inline-flex h-8 max-w-full items-center gap-1.5 rounded-full bg-primary/20 px-3 text-xs font-semibold"><Users className="size-3.5 shrink-0" /><span className="truncate">Groupe : {group.name}</span></p> : (
          <DropdownMenu>
            <DropdownMenuTrigger aria-label={`Visibilité : ${current?.label ?? "Public"}`} className="mt-1 inline-flex h-8 items-center gap-1.5 rounded-full bg-primary/20 px-3 text-xs font-semibold">
              <VisibilityIcon className="size-3.5" /> {current?.label} <ChevronDown className="size-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {VISIBILITY.map(({ value, label, icon: Icon }) => (
                <DropdownMenuItem key={value} onSelect={() => { setVisibilityTouched(true); setVisibility(value); }}>
                  <Icon className="size-4" /> {label} {value === visibility ? <Check className="ml-auto size-4" /> : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>)}
        </div>
      </section>

      {mode !== "musique" ? (
        <section aria-label="Votre message" className={cn(card, "mt-3 px-3.5 py-3")}>
          {mode === "texte" ? (
            <input value={title} maxLength={VIDEO_TITLE_MAX} onChange={(event) => setTitle(event.target.value)} placeholder={format === "article" ? "Titre de l'article" : "Titre (facultatif)"} aria-label={format === "article" ? "Titre de l'article" : "Titre (facultatif)"}
              className="mb-1 w-full bg-transparent text-sm font-semibold text-foreground outline-hidden placeholder:text-muted-foreground" />
          ) : null}
          <textarea value={caption} maxLength={captionMax} rows={mode === "texte" ? 4 : 2} onChange={(event) => setCaption(event.target.value)}
            placeholder={mode === "story" ? "Texte sur la story (facultatif)" : format === "poll" ? "Posez votre question" : format === "article" ? "Résumé (facultatif)" : format === "contest" ? "Présentez votre concours et ses règles" : format === "question" ? "Posez votre question à la communauté" : name ? `Quoi de neuf, ${name} ?` : "Quoi de neuf ?"} aria-label="Quoi de neuf ?"
            className="w-full resize-none bg-transparent text-base text-foreground outline-hidden placeholder:text-muted-foreground" />
          <p className="text-right text-[0.6875rem] text-muted-foreground">{caption.length} / {captionMax}</p>
        </section>
      ) : null}

      <nav aria-label="Type de publication" className="-mx-3 mt-3 flex gap-2 overflow-x-auto px-3 pb-1">
        {MODES.filter(({ value }) => !group || (value !== "story" && value !== "musique")).map(({ value, label, icon: Icon }) => {
          const active = value === mode;
          return (
            <button key={value} type="button" aria-pressed={active} disabled={working || recording} onClick={() => onMode(value)}
              className={cn("inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium whitespace-nowrap transition-colors",
                active ? "border-primary bg-primary/20 text-foreground" : "border-border bg-surface text-muted-foreground")}>
              <Icon className="size-4" strokeWidth={1.75} /> {label}
            </button>
          );
        })}
        <Link to="/studio-live" className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-sm font-medium whitespace-nowrap text-muted-foreground">
          <Clapperboard className="size-4" strokeWidth={1.75} /> PANU LIVE
        </Link>
      </nav>

      {usesGallery ? (
        <section aria-label="Médias" className="mt-3">
          <ul className="grid grid-cols-4 gap-1.5">
            {chosen.map((item, index) => {
              const seconds = durations[item.id];
              return (
                <li key={item.id} className="relative aspect-square overflow-hidden rounded-xl bg-muted">
                  {item.kind === "image" ? (
                    <img src={item.url} alt={`Photo ${index + 1}`} className="size-full object-cover" />
                  ) : (
                    <video src={`${item.url}#t=0.1`} muted playsInline preload="metadata" aria-label="Vidéo choisie" className="size-full object-cover"
                      onLoadedMetadata={(event) => { const value = event.currentTarget.duration; if (Number.isFinite(value) && value > 0) setDurations((rows) => ({ ...rows, [item.id]: value })); }}
                      onDurationChange={(event) => { const value = event.currentTarget.duration; if (Number.isFinite(value) && value > 0) setDurations((rows) => (rows[item.id] === value ? rows : { ...rows, [item.id]: value })); }} />
                  )}
                  {seconds ? <span className="absolute bottom-1 left-1 rounded-md bg-background/75 px-1.5 py-0.5 text-[0.6875rem] font-semibold">{formatClock(seconds)}</span> : null}
                  <button type="button" aria-label={`Retirer ${item.kind === "video" ? "la vidéo" : `la photo ${index + 1}`}`} disabled={working} onClick={() => removeItem(item.id)}
                    className="absolute top-1 right-1 flex size-7 items-center justify-center rounded-full bg-background/75 text-foreground">
                    <Trash2 className="size-3.5" />
                  </button>
                </li>
              );
            })}
            {mode !== "video" ? (
              <li>
                <button type="button" disabled={working} onClick={() => photoPicker.current?.click()} className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border text-[0.6875rem] font-medium text-muted-foreground">
                  <Plus className="size-5" strokeWidth={1.75} /> Photo
                </button>
              </li>
            ) : null}
            {mode !== "photo" ? (
              <li>
                <button type="button" disabled={working} onClick={() => videoPicker.current?.click()} className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border text-[0.6875rem] font-medium text-muted-foreground">
                  <Plus className="size-5" strokeWidth={1.75} /> Vidéo
                </button>
              </li>
            ) : null}
          </ul>
          {mode !== "story" && first ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {sound ? (
                <span className={cn(chip, "border-primary bg-primary/15")}>
                  <Music className="size-3.5 shrink-0" /> <span className="max-w-32 truncate">{sound.file.name}</span>
                  <button type="button" aria-label="Retirer le son" onClick={() => setSound(null)}><X className="size-3.5" /></button>
                </span>
              ) : (
                <button type="button" disabled={working} onClick={() => soundPicker.current?.click()} className={chip}><Music className="size-3.5" /> Ajouter un son</button>
              )}
              {mode === "video" ? <button type="button" disabled={working} onClick={() => void openEditor()} className={chip}><Scissors className="size-3.5" /> Découper</button> : null}
              {chosen.length === 1 ? <button type="button" disabled={working} onClick={() => void addToStory()} className={chip}><CircleDashed className="size-3.5" /> Ajouter aussi à ma story</button> : null}
            </div>
          ) : null}
          <p className="mt-2 text-xs text-muted-foreground">
            {mode === "video" ? "MP4, WebM ou MOV · 200 Mo maximum." : mode === "photo" ? "Jusqu'à 10 photos · 15 Mo chacune. Plusieurs photos ou une photo avec un son deviennent un montage vidéo." : "Une photo ou une vidéo · 30 Mo maximum · disparaît après 24 h."}
          </p>
        </section>
      ) : null}

      {mode === "vocal" ? (
        <section aria-label="Vocal" className={cn(card, "mt-3 flex flex-wrap items-center gap-3 p-3")}>
          {recording ? (
            <button type="button" onClick={() => recorder.current?.stop()} className="inline-flex h-11 items-center gap-2 rounded-full bg-destructive px-4 text-sm font-semibold text-destructive-foreground">
              <Square className="size-4" /> Arrêter · {formatClock(elapsed)}
            </button>
          ) : voice ? (
            <>
              <audio controls src={voice.url} className="h-10 min-w-0 flex-1" />
              <button type="button" aria-label="Supprimer le vocal" disabled={working} onClick={dropVoice} className="flex size-10 items-center justify-center rounded-full border border-border"><Trash2 className="size-4" /></button>
            </>
          ) : (
            <button type="button" onClick={() => void startVoice()} className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground">
              <Mic className="size-4" /> Enregistrer un vocal
            </button>
          )}
          <p className="w-full text-xs text-muted-foreground">{formatClock(VOICE_MAX_SECONDS)} maximum. Le vocal est publié comme une publication audio.</p>
        </section>
      ) : null}

      {mode === "musique" ? <div className="mt-3"><SoundPublisher /></div> : null}

      {mode !== "musique" ? (
        <>
          <h2 className="mt-5 flex items-center gap-2 text-base font-bold"><PlusCircle className="size-5 text-electric" /> Ajouter à votre publication</h2>
          <ul className="mt-2 grid grid-cols-4 gap-2">
            {PUBLISH_TOOLS.map((tool) => {
              const { icon: Icon, tone } = TOOL_LOOK[tool.id];
              const soon = false;
              const active = (tool.id === "lieu" && (panel === "place" || Boolean(place))) || (tool.id === "humeur" && (panel === "mood" || Boolean(mood))) || (tool.id === "identifier" && panel === "tag") || (tool.id === "vocal" && mode === "vocal") || (FORMAT_TOOL[tool.id] !== undefined && FORMAT_TOOL[tool.id] === format);
              const tile = cn(card, "relative flex h-20 w-full flex-col items-center justify-center gap-1 px-1 text-center text-[0.6875rem] leading-tight font-semibold", active && "border-primary bg-primary/15", soon && "opacity-60");
              const body = <><Icon className={cn("size-6", tone)} strokeWidth={1.75} /><span>{tool.label}</span>{soon ? <span className="absolute top-1 right-1 rounded-full bg-muted px-1.5 text-[0.5625rem] font-medium text-muted-foreground">Bientôt</span> : null}</>;
              return (
                <li key={tool.id}>
                  {tool.id === "plus" ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger className={tile}>{body}</DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {group ? null : <DropdownMenuItem onSelect={() => onMode("story")}><CircleDashed className="size-4" /> Story</DropdownMenuItem>}
                        {group ? null : <DropdownMenuItem onSelect={() => onMode("musique")}><Music className="size-4" /> Publier une musique</DropdownMenuItem>}
                        <DropdownMenuItem asChild><Link to="/creer/montage"><Scissors className="size-4" /> Studio de montage</Link></DropdownMenuItem>
                        <DropdownMenuItem asChild><Link to="/creer"><Clapperboard className="size-4" /> Centre de création</Link></DropdownMenuItem>
                        <DropdownMenuItem asChild><Link to="/creer/video" search={{ mode: "ai" }}><Video className="size-4" /> Studio IA</Link></DropdownMenuItem>
                        <DropdownMenuItem asChild><Link to="/modeles"><ImageIcon className="size-4" /> Modèles</Link></DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : (
                    <button type="button" disabled={working || recording} aria-disabled={soon || undefined} aria-pressed={soon ? undefined : active} onClick={() => runTool(tool.id)} className={tile}>{body}</button>
                  )}
                </li>
              );
            })}
          </ul>

          {format === "poll" ? (
            <section aria-label="Sondage" className={cn(card, "mt-2 space-y-2 p-3")}>
              <p className="text-sm font-semibold">Choix du sondage</p>
              {pollOptions.map((option, index) => (
                <div key={index} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                  <input value={option} maxLength={POLL_OPTION_MAX} onChange={(event) => setPollOptions(pollOptions.map((row, at) => (at === index ? event.target.value : row)))} placeholder={`Choix ${index + 1}`} aria-label={`Choix ${index + 1}`} className={field} />
                  {pollOptions.length > POLL_MIN ? <button type="button" aria-label={`Retirer le choix ${index + 1}`} onClick={() => setPollOptions(pollOptions.filter((_, at) => at !== index))} className="flex size-10 items-center justify-center rounded-full border border-border"><X className="size-4" /></button> : <span />}
                </div>
              ))}
              {pollOptions.length < POLL_MAX ? <button type="button" onClick={() => setPollOptions([...pollOptions, ""])} className={chip}><Plus className="size-3.5" /> Ajouter un choix</button> : null}
              <p className="text-xs text-muted-foreground">De {POLL_MIN} à {POLL_MAX} choix. Chaque membre vote une fois et peut changer d'avis ; votre question s'écrit dans « Quoi de neuf ? ».</p>
            </section>
          ) : null}
          {format === "article" ? (
            <section aria-label="Article" className={cn(card, "mt-2 p-3")}>
              <textarea value={body} maxLength={ARTICLE_MAX} rows={10} onChange={(event) => setBody(event.target.value)} placeholder="Écrivez votre article…" aria-label="Texte de l'article" className="w-full resize-y bg-transparent text-[0.9375rem] leading-relaxed text-foreground outline-hidden placeholder:text-muted-foreground" />
              <p className="text-right text-[0.6875rem] text-muted-foreground">{body.length} / {ARTICLE_MAX}</p>
            </section>
          ) : null}
          {format === "contest" ? (
            <section aria-label="Concours" className={cn(card, "mt-2 space-y-2 p-3")}>
              <label className="block text-sm font-semibold">Lot à gagner
                <input value={prize} maxLength={PRIZE_MAX} onChange={(event) => setPrize(event.target.value)} placeholder="Ex : un téléphone, 10 000 FC de crédit" className={cn(field, "mt-1 font-normal")} />
              </label>
              <label className="block text-sm font-semibold">Fin du concours
                <input type="datetime-local" value={contestEnd} onChange={(event) => setContestEnd(event.target.value)} className={cn(field, "mt-1 font-normal")} />
              </label>
              <p className="text-xs text-muted-foreground">Les membres participent d'un appui. À la fin, vous tirez au sort le gagnant depuis la publication : PANU le prévient, la remise du lot vous revient.</p>
            </section>
          ) : null}

          {panel === "place" ? (
            <input autoFocus value={place} maxLength={PLACE_MAX} onChange={(event) => setCaption(withPlace(caption, event.target.value))} placeholder="Ex : Kinshasa, Gombe" aria-label="Lieu" className={cn(field, "mt-2")} />
          ) : null}
          {panel === "mood" ? (
            <div role="group" aria-label="Humeur" className="mt-2 flex flex-wrap gap-2">
              {MOODS.map((item) => {
                const picked = mood === `${item.emoji} Se sent ${item.label}`;
                return <button key={item.label} type="button" aria-pressed={picked} onClick={() => setCaption(withMood(caption, picked ? null : item))} className={cn(chip, picked && "border-primary bg-primary/15")}>{item.emoji} {item.label}</button>;
              })}
            </div>
          ) : null}
          {panel === "tag" ? (
            <div className="mt-2">
              <input autoFocus value={tagQuery} onChange={(event) => setTagQuery(event.target.value)} placeholder="Nom ou identifiant d'un membre" aria-label="Rechercher un membre à identifier" className={field} />
              {people.isFetching ? <p className="mt-2 text-xs text-muted-foreground">Recherche…</p> : null}
              {people.isError ? <p role="alert" className="mt-2 text-xs text-destructive">Recherche indisponible pour le moment.</p> : null}
              {people.data && people.data.length === 0 ? <p className="mt-2 text-xs text-muted-foreground">Aucun membre trouvé.</p> : null}
              <ul className="mt-1 max-h-40 overflow-y-auto">
                {(people.data ?? []).map((person) => (
                  <li key={person.id}>
                    <button type="button" onClick={() => { setCaption(withMention(caption, person.username)); setTagQuery(""); setPanel(null); }} className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-xl px-1 py-1.5 text-left hover:bg-muted">
                      <HubAvatar url={person.avatarUrl} className="size-9" />
                      <span className="min-w-0"><span className="block truncate text-sm font-semibold">{person.displayName}</span><span className="block truncate text-xs text-muted-foreground">@{person.username}</span></span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <section className={cn(card, "mt-4 px-3.5")}>
            <button type="button" aria-expanded={optionsOpen} onClick={() => setOptionsOpen(!optionsOpen)} className="grid h-12 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 text-left text-base font-bold">
              <SlidersHorizontal className="size-5 text-electric" /> Options de publication {optionsOpen ? <ChevronUp className="size-5" /> : <ChevronDown className="size-5" />}
            </button>
            {optionsOpen ? (
              <div className="space-y-3 border-t border-border py-3">
                {options.includes("label") ? (
                  <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
                    <Tag className="size-5 text-primary" />
                    <div className="min-w-0">
                      <span className="block text-sm font-semibold">Étiquette</span>
                      <div role="group" aria-label="Étiquette" className="mt-1 flex flex-wrap gap-2">
                        {POST_LABELS.map((item) => <button key={item.id} type="button" aria-pressed={label === item.id} onClick={() => setLabel(label === item.id ? null : item.id)} className={cn(chip, label === item.id && "border-primary bg-primary/15")}>{item.label}</button>)}
                      </div>
                    </div>
                  </div>
                ) : null}
                {options.includes("comments") ? (
                  <label className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
                    <MessageCircle className="size-5 text-electric" />
                    <span className="min-w-0"><span className="block text-sm font-semibold">Commentaires</span><span className="block text-xs text-muted-foreground">Autoriser les réponses</span></span>
                    <Switch checked={allowComments} onCheckedChange={setComments} aria-label="Autoriser les commentaires" />
                  </label>
                ) : null}
                {options.includes("rights") ? (
                  <label className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
                    <ShieldCheck className="size-5 text-success" />
                    <span className="min-w-0"><span className="block text-sm font-semibold">Droits d'auteur</span><span className="block text-xs text-muted-foreground">Interdire les remix et la réutilisation du son</span></span>
                    <Switch checked={protectRights} onCheckedChange={setProtect} aria-label="Protéger votre contenu" />
                  </label>
                ) : null}
                {options.includes("quiet") ? (
                  <label className={optionRow}>
                    <EyeOff className="size-5 text-electric" />
                    <span className="min-w-0"><span className="block text-sm font-semibold">Mode calme</span><span className="block text-xs text-muted-foreground">Masquer aux autres le nombre de J'aime et de vues</span></span>
                    <Switch checked={quiet} onCheckedChange={setQuiet} aria-label="Mode calme" />
                  </label>
                ) : null}
                {options.includes("expire") ? (
                  <label className={optionRow}>
                    <Hourglass className="size-5 text-gold" />
                    <span className="min-w-0"><span className="block text-sm font-semibold">Autodestruction 24 h</span><span className="block text-xs text-muted-foreground">La publication est supprimée 24 heures après sa mise en ligne</span></span>
                    <Switch checked={expire} onCheckedChange={setExpire} aria-label="Autodestruction après 24 heures" />
                  </label>
                ) : null}
                {options.includes("schedule") ? (
                  <div>
                    <label className={optionRow}>
                      <CalendarClock className="size-5 text-electric" />
                      <span className="min-w-0"><span className="block text-sm font-semibold">Programmer</span><span className="block text-xs text-muted-foreground">Mettre en ligne plus tard, automatiquement</span></span>
                      <Switch checked={scheduled} onCheckedChange={setScheduled} aria-label="Programmer la publication" />
                    </label>
                    {scheduled ? <input type="datetime-local" value={scheduleAt} onChange={(event) => setScheduleAt(event.target.value)} aria-label="Date et heure de publication" className={cn(field, "mt-2")} /> : null}
                  </div>
                ) : null}
                {options.includes("notify") ? (
                  <label className={optionRow}>
                    <Bell className="size-5 text-gold" />
                    <span className="min-w-0"><span className="block text-sm font-semibold">Prévenir mes abonnés</span><span className="block text-xs text-muted-foreground">Une notification à la mise en ligne · 3 fois par 24 h au plus</span></span>
                    <Switch checked={notify} onCheckedChange={setNotify} aria-label="Prévenir mes abonnés" />
                  </label>
                ) : null}
                {options.includes("question") ? (
                  <label className={optionRow}>
                    <HelpCircle className="size-5 text-primary" />
                    <span className="min-w-0"><span className="block text-sm font-semibold">Post question</span><span className="block text-xs text-muted-foreground">Publier comme une question ; les réponses arrivent en commentaires</span></span>
                    <Switch checked={format === "question"} onCheckedChange={(on) => setWanted(on ? "question" : "standard")} aria-label="Publier sous forme de question" />
                  </label>
                ) : null}
                {mode === "story" ? <p className="text-sm text-muted-foreground">Une story disparaît toute seule après 24 heures.</p> : null}
              </div>
            ) : null}
          </section>
        </>
      ) : null}

      <input ref={photoPicker} type="file" accept={PHOTO_ACCEPT} multiple={mode !== "story"} className="hidden" onChange={(event) => addFiles("image", event)} />
      <input ref={videoPicker} type="file" accept={VIDEO_ACCEPT} className="hidden" onChange={(event) => addFiles("video", event)} />
      <input ref={soundPicker} type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg" className="hidden" onChange={(event) => void addSound(event)} />

      {barVisible ? (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] backdrop-blur-md">
          <div className="mx-auto w-full max-w-2xl">
            {error ? <p role="alert" className="mb-2 text-sm text-destructive">{error}</p> : null}
            {busy ? <p role="status" className="mb-2 text-xs text-muted-foreground">{busy}</p> : null}
            <ActionButton className="h-12 w-full gap-2 rounded-xl text-base" disabled={working || recording} onClick={() => void publish()}>
              {working ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-5" />}
              {working ? "Publication…" : primaryLabel}
            </ActionButton>
            <ActionButton variant="outline" className="mt-2 h-10 w-full gap-2 rounded-xl text-sm" disabled={working || recording} onClick={() => void saveAsDraft()}><Save className="size-4" /> Enregistrer en brouillon</ActionButton>
          </div>
        </div>
      ) : null}
    </div>
  );
}
