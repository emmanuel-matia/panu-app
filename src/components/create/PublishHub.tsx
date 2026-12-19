import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Camera, Check, CheckCircle2, ChevronDown, CircleDashed, Image as ImageIcon, Images, Loader2, MapPin, Music, Plus, Scissors, Trash2, Type, User, Video, X } from "lucide-react";
import { toast } from "sonner";

import { ActionButton } from "@/components/common/ActionButton";
import { SoundPublisher } from "@/components/create/SoundPublisher";
import { ProfileAvatar, useAvatarUrl } from "@/components/profile/ProfileAvatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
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
import type { Visibility } from "@/lib/prefs";
import { captionProblem, clipSeconds, formatClock, HUB_CLIP_MAX_SECONDS, HUB_MAX_ITEMS, hubMediaKind, modeAccepts, nextSelection, PLACE_MAX, placeOf, publishPlan, validateHubFile, withMention, withPlace, type HubMediaKind, type PublishMode } from "@/lib/publish-rules";
import { silentAudio } from "@/lib/silent-audio";
import { cn } from "@/lib/utils";
import { resolveVideoMime, VIDEO_CAPTION_MAX, VIDEO_TITLE_MAX, videoStoragePath } from "@/lib/video-rules";
import { uploadVideoThumbnail } from "@/lib/video-thumbnail";
import { uploadVideoWithProgress } from "@/lib/video-upload";

type Item = { id: string; file: File; kind: HubMediaKind; url: string };
type Sound = { file: File; seconds: number };

const MODES: { value: PublishMode; label: string; icon: typeof Video }[] = [
  { value: "video", label: "Vidéo / Reel", icon: Video },
  { value: "story", label: "Story", icon: CircleDashed },
  { value: "photo", label: "Photo", icon: ImageIcon },
  { value: "texte", label: "Texte", icon: Type },
  { value: "musique", label: "Musique", icon: Music },
];
const VISIBILITY: { value: Visibility; label: string }[] = [
  { value: "public", label: "Public" },
  { value: "followers", label: "Abonnés uniquement" },
  { value: "private", label: "Moi uniquement" },
];
const ACCEPT: Record<PublishMode, string> = {
  video: "video/mp4,video/webm,video/quicktime,video/ogg,.mp4,.mov,.webm,.m4v",
  photo: "image/jpeg,image/png,image/webp,image/gif",
  story: "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime",
  texte: "",
  musique: "",
};
const chip = "inline-flex h-9 max-w-full shrink-0 items-center gap-1.5 rounded-full border border-border bg-background/60 px-3 text-xs font-medium text-foreground";
const field = "w-full rounded-xl border border-border bg-background px-3.5 py-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden";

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
export function PublishHub({ mode, draftId, onMode }: { mode: PublishMode; draftId?: string; onMode: (mode: PublishMode) => void }) {
  const { user, profile } = useAuth();
  const { settings, loading: settingsLoading } = useSettings();
  const dataMode = useDataMode();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const avatar = useAvatarUrl(profile?.avatar_url);
  const picker = useRef<HTMLInputElement>(null);
  const soundPicker = useRef<HTMLInputElement>(null);
  const captionField = useRef<HTMLTextAreaElement>(null);
  const urls = useRef(new Set<string>());
  const draftRef = useRef(draftId ?? crypto.randomUUID());

  const [items, setItems] = useState<Item[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [multi, setMulti] = useState(false);
  const [durations, setDurations] = useState<Record<string, number>>({});
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [sound, setSound] = useState<Sound | null>(null);
  const [visibility, setVisibility] = useState<Visibility>("public");
  const [visibilityTouched, setVisibilityTouched] = useState(false);
  const [panel, setPanel] = useState<"place" | "tag" | null>(null);
  const [tagQuery, setTagQuery] = useState("");
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<"post" | "story" | null>(null);

  const people = useMemberSearch(panel === "tag" ? tagQuery : "", user?.id);

  useEffect(() => {
    if (!settingsLoading && !visibilityTouched) setVisibility(settings.prefs.default_post_visibility);
  }, [settingsLoading, settings.prefs.default_post_visibility, visibilityTouched]);
  useEffect(() => {
    const all = urls.current;
    return () => { all.forEach((url) => URL.revokeObjectURL(url)); all.clear(); };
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
      setItems(loaded); setSelected(loaded.map((item) => item.id)); setMulti(loaded.length > 1);
      onMode(draft.kind === "texte" ? "texte" : draft.kind === "video" ? "video" : "photo");
    }).catch((e: unknown) => setError(e instanceof Error ? e.message : "Brouillon illisible."));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftId, user?.id]);
  useEffect(() => { setError(null); setPanel(null); }, [mode]);
  useEffect(() => { setError(null); }, [caption, title, selected, sound]);

  function makeItem(file: File, kind: HubMediaKind): Item {
    const url = URL.createObjectURL(file);
    urls.current.add(url);
    return { id: crypto.randomUUID(), file, kind, url };
  }

  const visible = items.filter((item) => modeAccepts(mode, item.kind));
  const single = mode !== "photo" || !multi;
  const chosenIds = selected.filter((id) => visible.some((item) => item.id === id));
  const chosen = (single ? chosenIds.slice(-1) : chosenIds).flatMap((id) => { const item = visible.find((row) => row.id === id); return item ? [item] : []; });
  const first = chosen[0];
  const usesGallery = mode === "video" || mode === "photo" || mode === "story";
  const plan = publishPlan(mode, chosen.map((item) => item.kind), Boolean(sound));
  const working = busy !== null;

  function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!files.length) return;
    const problem = files.map((file) => validateHubFile(mode, file)).find(Boolean);
    if (problem) { setError(problem); return; }
    if (items.length + files.length > HUB_MAX_ITEMS) { setError(`La galerie garde ${HUB_MAX_ITEMS} médias au maximum. Retirez-en avant d'en ajouter.`); return; }
    const added = files.flatMap((file) => { const kind = hubMediaKind(file); return kind ? [makeItem(file, kind)] : []; });
    setError(null);
    setItems((current) => [...current, ...added]);
    setSelected((current) => (single ? added.slice(-1).map((item) => item.id) : [...current, ...added.map((item) => item.id)].slice(0, HUB_MAX_ITEMS)));
  }
  function removeItem(id: string) {
    const item = items.find((row) => row.id === id);
    if (item) { URL.revokeObjectURL(item.url); urls.current.delete(item.url); }
    setItems((current) => current.filter((row) => row.id !== id));
    setSelected((current) => current.filter((row) => row !== id));
  }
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
    const problem = captionProblem(mode, caption);
    if (problem) { setError(problem); return; }
    setError(null); setBusy("Préparation…");
    let stored: string | null = null;
    try {
      const common = { author_id: user.id, source: "upload", caption: caption.trim() || null, visibility, allow_comments: settings.prefs.default_allow_comments };
      if (plan.type === "story") {
        if (first) await sendStory(first);
        if (user) await deleteDraft(user.id, draftRef.current).catch(() => undefined);
        setDone("story"); return;
      }
      if (plan.type === "text") {
        const insert = await supabase.from("posts").insert({ ...common, kind: "text", title: title.trim(), caption: caption.trim(), video_path: null });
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
        stored = await uploadVideo(first.file, resolveVideoMime(first.file) ?? "video/mp4");
        setBusy("Enregistrement de la publication…");
        const cover = await uploadVideoThumbnail(user.id, first.url, 0).catch(() => null);
        const seconds = durations[first.id];
        const insert = await supabase.from("posts").insert({ ...common, kind: "video", title: "", video_path: stored, cover_path: cover, allow_remix: settings.default_allow_remix, media_duration: seconds ? Math.round(seconds) : null });
        if (insert.error) throw new Error("Publication non enregistrée. Réessayez.");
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
        const insert = await supabase.from("posts").insert({ ...common, kind: "video", title: "", video_path: stored, cover_path: cover, allow_remix: settings.default_allow_remix, media_duration: Math.round(length) });
        if (insert.error) throw new Error("Publication non enregistrée. Réessayez.");
      } else {
        throw new Error("Choisissez un média à publier.");
      }
      stored = null;
      await queryClient.invalidateQueries({ queryKey: ["posts"] });
      await deleteDraft(user.id, draftRef.current).catch(() => undefined);
      setDone("post");
    } catch (e) {
      if (stored) await supabase.storage.from("videos").remove([stored]);
      setError(e instanceof Error ? e.message : "Publication impossible.");
    } finally { setBusy(null); }
  }

  function currentDraft(): CreationDraft | null {
    if (!user) return null;
    const files = chosen.map((item) => item.file);
    const kind = mode === "texte" ? "texte" : (first?.kind ?? (mode === "video" ? "video" : "image")) === "video" ? "video" : "photos";
    if (mode !== "texte" && !files.length) return null;
    if (mode === "texte" && !caption.trim() && !title.trim()) return null;
    return { id: draftRef.current, userId: user.id, kind, title: title.trim(), text: caption, files, updatedAt: Date.now() };
  }
  async function saveAsDraft() {
    const draft = currentDraft();
    if (!draft) { setError(mode === "texte" ? "Écrivez quelque chose avant d'enregistrer un brouillon." : "Choisissez un média avant d'enregistrer un brouillon."); return; }
    try { await saveDraft(draft); setError(null); toast.success(sound ? "Brouillon enregistré sur cet appareil. Le son devra être ajouté à nouveau." : "Brouillon enregistré sur cet appareil."); }
    catch (e) { setError(e instanceof Error ? e.message : "Brouillon non enregistré."); }
  }
  async function openEditor() {
    const draft = currentDraft();
    if (!draft || draft.kind !== "video") return;
    try { await saveDraft(draft); await navigate({ to: "/creer/video", search: { draft: draft.id } }); }
    catch (e) { setError(e instanceof Error ? e.message : "Ouverture du montage impossible."); }
  }
  function reset() {
    items.forEach((item) => { URL.revokeObjectURL(item.url); urls.current.delete(item.url); });
    draftRef.current = crypto.randomUUID();
    setItems([]); setSelected([]); setDurations({}); setTitle(""); setCaption(""); setSound(null); setError(null); setDone(null);
  }

  if (done) {
    return (
      <div className="flex flex-col items-center px-6 py-16 text-center">
        <CheckCircle2 className="size-14 text-accent" strokeWidth={1.5} />
        <h2 className="mt-5 text-lg font-semibold">{done === "story" ? "Votre story est en ligne" : "Votre publication est en ligne"}</h2>
        <p className="mt-2 max-w-xs text-sm text-muted-foreground">{done === "story" ? "Elle reste visible 24 heures." : "Elle apparaît dans l'accueil PANU et sur votre profil, selon la visibilité choisie."}</p>
        <div className="mt-6 flex w-full max-w-xs flex-col gap-2">
          <Link to="/"><ActionButton className="w-full">Voir dans l'accueil</ActionButton></Link>
          <ActionButton variant="outline" onClick={reset}>Nouvelle publication</ActionButton>
        </div>
      </div>
    );
  }

  const place = placeOf(caption);
  const primaryLabel = mode === "story" ? "Publier la story" : "Suivant / Publier";
  const drawerVisible = mode !== "musique";

  return (
    <div className={cn("px-3 pt-3", drawerVisible ? (open ? "pb-84" : "pb-32") : "pb-4")}>
      <nav aria-label="Type de publication" className="-mx-3 flex gap-2 overflow-x-auto px-3 pt-1.5 pb-2">
        {MODES.map(({ value, label, icon: Icon }) => {
          const active = value === mode;
          return (
            <button key={value} type="button" aria-pressed={active} disabled={working} onClick={() => onMode(value)}
              className={cn("relative flex h-16 min-w-[4.75rem] shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border px-3 text-xs font-medium whitespace-nowrap transition-colors",
                active ? "border-primary bg-primary/15 text-foreground ring-2 ring-primary/40" : "border-border bg-surface text-muted-foreground")}>
              <Icon className="size-5" strokeWidth={1.75} />
              {label}
              {active ? <span aria-hidden className="absolute -top-1 -right-1 size-3 rounded-full border-2 border-background bg-electric" /> : null}
            </button>
          );
        })}
      </nav>

      {usesGallery ? (
        <section aria-label="Galerie" className="mt-2">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger className="flex min-w-0 items-center gap-1 justify-self-start text-base font-bold">
                <span className="truncate">Galerie</span> <ChevronDown className="size-4 shrink-0" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem onSelect={() => picker.current?.click()}>Fichiers de l'appareil</DropdownMenuItem>
                <DropdownMenuItem asChild><Link to="/creer" search={{ vue: "projets" }}>Mes brouillons</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link to="/creer/video" search={{ mode: "ai" }}>Créations du Studio IA</Link></DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <div className="flex gap-2">
              {mode === "video" && first ? (
                <button type="button" disabled={working} onClick={() => void openEditor()} className={chip}><Scissors className="size-3.5" /> Découper</button>
              ) : null}
              {mode === "photo" ? (
                <button type="button" aria-pressed={multi} onClick={() => { setMulti(!multi); if (multi) setSelected((current) => current.slice(-1)); }}
                  className={cn(chip, multi && "border-primary bg-primary/15")}>
                  <Images className="size-3.5" /> Sélection multiple
                </button>
              ) : null}
            </div>
          </div>
          <ul className="mt-3 grid grid-cols-3 gap-1.5">
            <li>
              <Link to="/creer/camera" className="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-gradient text-xs font-medium">
                <Camera className="size-6" strokeWidth={1.75} /> Caméra
              </Link>
            </li>
            {visible.map((item, index) => {
              const order = chosen.findIndex((row) => row.id === item.id);
              const picked = order >= 0;
              const seconds = durations[item.id];
              return (
                <li key={item.id} className="relative">
                  <button type="button" aria-pressed={picked} aria-label={`${item.kind === "video" ? "Vidéo" : "Photo"} ${index + 1}`} onClick={() => setSelected((current) => nextSelection(single ? current.slice(-1) : current, item.id, !single))}
                    className={cn("relative block aspect-square w-full overflow-hidden rounded-xl bg-muted", picked && "ring-3 ring-primary")}>
                    {item.kind === "image" ? (
                      <img src={item.url} alt="" className="size-full object-cover" />
                    ) : (
                      <video src={`${item.url}#t=0.1`} muted playsInline preload="metadata" className="size-full object-cover"
                        onLoadedMetadata={(event) => { const value = event.currentTarget.duration; if (Number.isFinite(value) && value > 0) setDurations((current) => ({ ...current, [item.id]: value })); }}
                        onDurationChange={(event) => { const value = event.currentTarget.duration; if (Number.isFinite(value) && value > 0) setDurations((current) => (current[item.id] === value ? current : { ...current, [item.id]: value })); }} />
                    )}
                    {seconds ? <span className="absolute right-1.5 bottom-1.5 rounded-md bg-background/75 px-1.5 py-0.5 text-[0.6875rem] font-semibold">{formatClock(seconds)}</span> : null}
                    {picked ? (
                      <span className="absolute top-1.5 left-1.5 flex size-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                        {single ? <Check className="size-3.5" strokeWidth={3} /> : order + 1}
                      </span>
                    ) : null}
                  </button>
                  <button type="button" aria-label={`Retirer ${item.kind === "video" ? "la vidéo" : "la photo"} ${index + 1}`} disabled={working} onClick={() => removeItem(item.id)}
                    className="absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-full bg-background/75 text-foreground">
                    <Trash2 className="size-3.5" />
                  </button>
                </li>
              );
            })}
            <li>
              <button type="button" disabled={working} onClick={() => picker.current?.click()} className="flex aspect-square w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border text-xs font-medium text-muted-foreground">
                <Plus className="size-6" strokeWidth={1.75} /> {mode === "video" ? "Ajouter une vidéo" : mode === "photo" ? "Ajouter des photos" : "Ajouter"}
              </button>
            </li>
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            {visible.length === 0
              ? "Les photos et vidéos que vous choisissez sur votre appareil s'affichent ici. "
              : ""}
            {mode === "video" ? "MP4, WebM ou MOV · 50 Mo maximum." : mode === "photo" ? "JPG, PNG, WebP ou GIF · 15 Mo par photo. Plusieurs photos ou une photo avec un son deviennent un montage vidéo." : "Photo ou vidéo · 30 Mo maximum · visible 24 h."}
          </p>
          <input ref={picker} type="file" accept={ACCEPT[mode]} multiple={mode === "photo" && multi} className="hidden" onChange={addFiles} />
        </section>
      ) : null}

      {mode === "texte" ? (
        <section aria-label="Publication textuelle" className="mt-2 space-y-3">
          <input value={title} maxLength={VIDEO_TITLE_MAX} onChange={(event) => setTitle(event.target.value)} placeholder="Titre (facultatif)" aria-label="Titre (facultatif)" className={cn(field, "font-semibold")} />
          <textarea value={caption} maxLength={VIDEO_CAPTION_MAX} rows={8} onChange={(event) => setCaption(event.target.value)} placeholder="Quoi de neuf ?…" aria-label="Votre publication" className={cn(field, "resize-none")} />
          <p className="flex justify-between text-xs text-muted-foreground"><span>Publié tel quel, sans image.</span><span>{caption.length} / {VIDEO_CAPTION_MAX}</span></p>
        </section>
      ) : null}

      {mode === "musique" ? <div className="mt-2"><SoundPublisher /></div> : null}

      {drawerVisible ? (
        <div className="fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30">
          <section aria-label="Publier" className="mx-auto w-full max-w-2xl rounded-t-3xl border border-b-0 border-border bg-surface px-4 pb-3 shadow-lg">
            <button type="button" aria-expanded={open} aria-label={open ? "Réduire le panneau de publication" : "Ouvrir le panneau de publication"} onClick={() => setOpen(!open)} className="flex h-6 w-full items-center justify-center">
              <span className="h-1 w-10 rounded-full bg-muted-foreground/50" />
            </button>
            {open ? (
              <div className="max-h-[46dvh] space-y-3 overflow-y-auto pb-3">
                {mode !== "texte" ? (
                  <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
                    <span className="[&>*]:size-11"><ProfileAvatar url={avatar.data ?? null} alt="Votre photo de profil" size="sm" /></span>
                    <label className="block min-w-0">
                      <span className="block text-sm font-semibold">{mode === "story" ? "Texte sur la story" : "Légende"}</span>
                      <textarea ref={captionField} value={caption} rows={2} maxLength={mode === "story" ? STORY_TEXT_MAX : VIDEO_CAPTION_MAX} onChange={(event) => setCaption(event.target.value)}
                        placeholder={mode === "story" ? "Facultatif" : "Quoi de neuf ?…"} className="mt-0.5 w-full resize-none bg-transparent text-sm text-foreground outline-hidden placeholder:text-muted-foreground" />
                    </label>
                  </div>
                ) : null}
                {mode !== "story" ? (
                  <div className="flex flex-wrap gap-2">
                    {mode !== "texte" ? (
                      sound ? (
                        <span className={cn(chip, "border-primary bg-primary/15")}>
                          <Music className="size-3.5 shrink-0" /> <span className="max-w-32 truncate">{sound.file.name}</span>
                          <button type="button" aria-label="Retirer le son" onClick={() => setSound(null)}><X className="size-3.5" /></button>
                        </span>
                      ) : (
                        <DropdownMenu>
                          <DropdownMenuTrigger className={chip}><Music className="size-3.5" /> Ajouter un son</DropdownMenuTrigger>
                          <DropdownMenuContent align="start">
                            <DropdownMenuItem onSelect={() => soundPicker.current?.click()}>Mes fichiers</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => toast.info("La Bibliothèque PANU ouvrira après vérification des droits des musiques. Utilisez un fichier dont vous détenez les droits.")}>Bibliothèque PANU</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => onMode("musique")}>Importer et publier un son</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )
                    ) : null}
                    <button type="button" aria-expanded={panel === "tag"} onClick={() => setPanel(panel === "tag" ? null : "tag")} className={cn(chip, panel === "tag" && "border-primary bg-primary/15")}><User className="size-3.5" /> Identifier</button>
                    <button type="button" aria-expanded={panel === "place"} onClick={() => setPanel(panel === "place" ? null : "place")} className={cn(chip, (panel === "place" || place) && "border-primary bg-primary/15")}>
                      <MapPin className="size-3.5 shrink-0" /> <span className="max-w-28 truncate">{place || "Lieu"}</span>
                    </button>
                    <DropdownMenu>
                      <DropdownMenuTrigger className={chip}>Visibilité : {VISIBILITY.find((option) => option.value === visibility)?.label ?? "Public"} <ChevronDown className="size-3.5" /></DropdownMenuTrigger>
                      <DropdownMenuContent align="start">
                        {VISIBILITY.map((option) => (
                          <DropdownMenuItem key={option.value} onSelect={() => { setVisibilityTouched(true); setVisibility(option.value); }}>
                            {option.label} {option.value === visibility ? <Check className="ml-auto size-4" /> : null}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                ) : null}
                {panel === "place" ? (
                  <input autoFocus value={place} maxLength={PLACE_MAX} onChange={(event) => setCaption(withPlace(caption, event.target.value))} placeholder="Ex : Kinshasa, Gombe" aria-label="Lieu" className={field} />
                ) : null}
                {panel === "tag" ? (
                  <div>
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
              </div>
            ) : null}
            {error ? <p role="alert" className="mb-2 text-sm text-destructive">{error}</p> : null}
            {busy ? <p role="status" className="mb-2 text-xs text-muted-foreground">{busy}</p> : null}
            <ActionButton className="h-12 w-full gap-2 rounded-xl text-base" disabled={working} onClick={() => void publish()}>
              {working ? <Loader2 className="size-4 animate-spin" /> : null}
              {working ? "Publication…" : primaryLabel}
              {working ? null : <ArrowRight className="size-5" />}
            </ActionButton>
            {open ? (
              <div className={cn("mt-2 grid gap-2", mode === "video" || mode === "photo" ? "grid-cols-2" : "grid-cols-1")}>
                {mode === "video" || mode === "photo" ? (
                  <ActionButton variant="outline" className="rounded-xl px-2 text-xs sm:text-sm" disabled={working || chosen.length !== 1} onClick={() => void addToStory()}>Ajouter à la story</ActionButton>
                ) : null}
                <ActionButton variant="outline" className="rounded-xl px-2 text-xs sm:text-sm" disabled={working} onClick={() => void saveAsDraft()}>Enregistrer en brouillon</ActionButton>
              </div>
            ) : null}
          </section>
          <input ref={soundPicker} type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg" className="hidden" onChange={(event) => void addSound(event)} />
        </div>
      ) : null}
    </div>
  );
}
