import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowUpCircle, AtSign, CheckCircle2, ChevronLeft, ChevronRight, Download, FolderClosed, Hash, Link2, Loader2, LockOpen, MessageCircle, MoreHorizontal, Repeat2, Share2 } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { HubAvatar, useMemberSearch } from "@/features/communication/ContactPicker";
import { useAuth } from "@/hooks/useAuth";
import { useDataMode } from "@/hooks/useDataMode";
import { useSettings } from "@/hooks/useSettings";
import { supabase } from "@/integrations/supabase/client";
import { POST_CATEGORIES } from "@/lib/categories";
import { deleteDraft, listDrafts, saveDraft } from "@/lib/create-drafts";
import { heavyUploadBlocked } from "@/lib/data-saver-rules";
import { saveWithNotice } from "@/lib/download-file";
import {
  availableShareTargets, hashtagsOf, parsePreviewMeta, publicationUrl, shareLinkFor, shareMode, shareTargetLabel, startHashtag,
  VISIBILITY_OPTIONS, visibilityLabel, type PreviewMeta, type ShareTargetId,
} from "@/lib/publish-preview-rules";
import { withMention } from "@/lib/publish-rules";
import { sendFileAnywhere, sendFileTo } from "@/lib/share-file";
import { copyText, shareLink } from "@/lib/share-link";
import { checkPublishVideo, VIDEO_CAPTION_MAX, videoStoragePath } from "@/lib/video-rules";
import { uploadCoverImage, uploadVideoThumbnail } from "@/lib/video-thumbnail";
import { uploadVideoResumable } from "@/lib/video-upload";
import { convertVideoForPublish } from "@/lib/watermark";
import { isStudioExportName } from "@/lib/watermark-rules";

type Panel = "cover" | "visibility" | "share" | "more" | "mention" | null;
type Step =
  | { step: "idle" }
  | { step: "converting"; progress: number }
  | { step: "uploading"; progress: number }
  | { step: "saving" }
  | { step: "error"; message: string; resumable: boolean }
  | { step: "done"; postId: string };

const SHARE_COLORS: Record<ShareTargetId, string> = {
  whatsapp: "bg-[#25D366]", facebook: "bg-[#1877F2]", messenger: "bg-[#0084FF]", tiktok: "bg-black", sms: "bg-[#34C759]", telegram: "bg-[#229ED9]", autres: "bg-muted-foreground",
};

function isPhone(): boolean {
  return typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

function Row({ icon, label, detail, onClick, testId }: { icon: ReactNode; label: string; detail?: string; onClick: () => void; testId?: string }) {
  return (
    <button type="button" onClick={onClick} data-testid={testId} className="grid min-h-14 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 py-3 text-left">
      <span className="text-foreground">{icon}</span>
      <span className="min-w-0"><span className="block text-base font-semibold text-foreground">{label}</span>{detail ? <span className="block truncate text-xs text-muted-foreground">{detail}</span> : null}</span>
      <ChevronRight className="size-5 text-muted-foreground" />
    </button>
  );
}

/** Dernière étape commune : une vidéo terminée (caméra, Studio ou galerie) reçoit sa description, sa couverture et ses réglages, puis part en publication. */
export function PublishPreview({ draftId }: { draftId: string | null }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const dataMode = useDataMode();
  const { settings, loading: settingsLoading } = useSettings();

  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [unreadable, setUnreadable] = useState(false);
  const [duration, setDuration] = useState(0);
  const [cover, setCover] = useState<{ file: File; url: string } | null>(null);
  const [caption, setCaption] = useState("");
  const [title, setTitle] = useState("");
  const [meta, setMeta] = useState<PreviewMeta | null>(null);
  const rawMeta = useRef<string | undefined>(undefined);
  const [panel, setPanel] = useState<Panel>(null);
  const [state, setState] = useState<Step>({ step: "idle" });
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const captionRef = useRef<HTMLTextAreaElement>(null);
  const coverVideo = useRef<HTMLVideoElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  /** Fichier prêt pour l'envoi (converti une seule fois) et chemin déjà envoyé : une reprise ne refait pas ces étapes. */
  const ready = useRef<{ file: File; mime: string } | null>(null);
  const stored = useRef<string | null>(null);
  const people = useMemberSearch(panel === "mention" ? query : "", user?.id);
  const phone = isPhone();

  // Brouillon de l'appareil : le fichier vient de la caméra, du Studio ou de la galerie, jamais d'une nouvelle sélection.
  useEffect(() => {
    if (!user) return;
    if (!draftId) { setMissing(true); return; }
    let cancelled = false; let made: string[] = [];
    void listDrafts(user.id).then((rows) => {
      if (cancelled) return;
      const row = rows.find((item) => item.id === draftId && item.kind === "video"); const video = row?.files[0];
      if (!row || !video) { setMissing(true); return; }
      const videoUrl = URL.createObjectURL(video); made.push(videoUrl);
      setFile(video); setUrl(videoUrl); setCaption(row.text); setTitle(row.title); rawMeta.current = row.meta;
      const image = row.files[1];
      if (image && image.type.startsWith("image/")) { const imageUrl = URL.createObjectURL(image); made.push(imageUrl); setCover({ file: image, url: imageUrl }); }
    }).catch(() => { if (!cancelled) setMissing(true); });
    return () => { cancelled = true; made.forEach((u) => URL.revokeObjectURL(u)); made = []; };
  }, [draftId, user?.id]);

  // Réglages : ceux du brouillon, sinon les préférences du compte.
  useEffect(() => {
    if (meta || settingsLoading || !file) return;
    setMeta(parsePreviewMeta(rawMeta.current, { visibility: settings.prefs.default_post_visibility, allowComments: settings.prefs.default_allow_comments, allowRemix: settings.default_allow_remix, category: "", share: null }));
  }, [meta, settingsLoading, file, settings]);

  // Reprise automatique quand le réseau revient.
  const publishRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (state.step !== "error" || !state.resumable) return;
    const retry = () => publishRef.current();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [state]);

  const check = file ? checkPublishVideo(file) : null;
  const busy = state.step === "converting" || state.step === "uploading" || state.step === "saving";
  const patch = (next: Partial<PreviewMeta>) => setMeta((current) => (current ? { ...current, ...next } : current));

  function onMeta(video: HTMLVideoElement) {
    if (Number.isFinite(video.duration) && video.duration > 0) { setDuration(video.duration); setUnreadable(false); }
    // Un enregistrement WebM annonce parfois une durée infinie : aller à la fin force le navigateur à la calculer.
    else if (video.duration === Infinity && video.currentTime < 1) video.currentTime = 1e7;
  }

  async function persist(): Promise<boolean> {
    if (!user || !file || !draftId) return false;
    try {
      await saveDraft({ id: draftId, userId: user.id, kind: "video", title, text: caption, files: cover ? [file, cover.file] : [file], updatedAt: Date.now(), ...(meta ? { meta: JSON.stringify(meta) } : {}) });
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : "Brouillon non enregistré."); return false; }
  }

  async function toDrafts() {
    if (await persist()) { toast.success("Brouillon enregistré sur cet appareil avec sa description et ses réglages."); void navigate({ to: "/creer", search: { vue: "projets" } }); }
  }

  function useFrame() {
    const video = coverVideo.current;
    if (!video || !video.videoWidth) return;
    const scale = Math.min(1, 1200 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale); canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) { toast.error("Image illisible à cet instant de la vidéo."); return; }
      setCover((current) => { if (current) URL.revokeObjectURL(current.url); const image = new File([blob], "couverture.jpg", { type: "image/jpeg" }); return { file: image, url: URL.createObjectURL(image) }; });
      setPanel(null);
    }, "image/jpeg", 0.85);
  }

  function pickCover(event: ChangeEvent<HTMLInputElement>) {
    const image = event.target.files?.[0]; event.target.value = "";
    if (!image) return;
    if (!image.type.startsWith("image/")) { toast.error("Choisissez une image JPG, PNG ou WebP."); return; }
    if (image.size > 15 * 1024 * 1024) { toast.error("Image trop lourde : 15 Mo maximum."); return; }
    setCover((current) => { if (current) URL.revokeObjectURL(current.url); return { file: image, url: URL.createObjectURL(image) }; });
    setPanel(null);
  }

  async function publish() {
    if (!user || !file || !url || !meta || busy) return;
    if (!check?.ok) { setState({ step: "error", message: check?.error ?? "Vidéo introuvable.", resumable: false }); return; }
    if (caption.trim().length > VIDEO_CAPTION_MAX) { setState({ step: "error", message: `La description ne doit pas dépasser ${VIDEO_CAPTION_MAX} caractères.`, resumable: false }); return; }
    if (heavyUploadBlocked(dataMode.heavyWifiOnly, dataMode.connection)) { setState({ step: "error", message: "Envoi de vidéo réservé au Wi-Fi (Paramètres → Économie de données).", resumable: false }); return; }
    try {
      if (!ready.current) {
        if (check.mime) ready.current = { file, mime: check.mime };
        else {
          // Conteneur non publiable tel quel : conversion automatique sur l'appareil, image et son gardés.
          setState({ step: "converting", progress: 0 });
          const blob = await convertVideoForPublish(file, (ratio) => setState({ step: "converting", progress: Math.round(ratio * 100) }));
          const mime = blob.type.includes("mp4") ? "video/mp4" : "video/webm";
          ready.current = { file: new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.${mime === "video/mp4" ? "mp4" : "webm"}`, { type: mime, lastModified: file.lastModified }), mime };
        }
      }
      if (!stored.current) {
        setState({ step: "uploading", progress: 0 });
        const send = ready.current;
        stored.current = await uploadVideoResumable(send.file, send.mime, () => videoStoragePath(user.id, send.mime, Date.now()), (progress) => setState({ step: "uploading", progress }));
      }
    } catch (e) {
      setState({ step: "error", message: e instanceof Error ? e.message : "L'envoi de la vidéo a échoué.", resumable: Boolean(ready.current) });
      return;
    }
    setState({ step: "saving" });
    const coverPath = (cover ? await uploadCoverImage(user.id, cover.file).catch(() => null) : null) ?? await uploadVideoThumbnail(user.id, url, 0).catch(() => null);
    const { data, error } = await supabase.from("posts").insert({
      author_id: user.id,
      kind: "video",
      source: isStudioExportName(file.name) ? "studio" : "upload",
      title: title.trim().slice(0, 100),
      caption: caption.trim() || null,
      video_path: stored.current,
      cover_path: coverPath,
      media_duration: duration > 0 ? Number(duration.toFixed(2)) : null,
      category: meta.category || null,
      allow_remix: meta.allowRemix,
      allow_comments: meta.allowComments,
      visibility: meta.visibility,
      ...(meta.options ?? {}),
      ...(meta.groupId ? { group_id: meta.groupId } : {}),
    }).select("id").single();
    if (error || !data) {
      console.error(error);
      // La vidéo est déjà dans le stockage : « Reprendre » n'enverra plus que la fiche de publication.
      setState({ step: "error", message: "La vidéo est envoyée, mais la publication n'a pas pu être enregistrée. Appuyez sur « Reprendre ».", resumable: true });
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ["posts"] });
    if (draftId) await deleteDraft(user.id, draftId).catch(() => undefined);
    setState({ step: "done", postId: data.id });
  }
  publishRef.current = () => void publish();

  /** Envoi vers l'application choisie, déclenché par un appui (les navigateurs l'exigent). */
  async function shareTo(target: ShareTargetId, postId: string) {
    if (!meta) return;
    const link = publicationUrl(postId); const shareTitle = caption.trim().split("\n")[0]?.slice(0, 80) || "Ma vidéo sur PANU";
    const video = ready.current?.file ?? file;
    if (shareMode(target, meta.visibility) === "file") {
      if (!video) return;
      if (target === "tiktok") { const result = await sendFileTo("tiktok", video, shareTitle); if (result.route === "update") toast.error("Mettez à jour l'application PANU pour envoyer une vidéo à TikTok."); return; }
      const sent = await sendFileAnywhere(video, shareTitle);
      if (sent === "unsupported") toast.error("Ce navigateur ne peut pas remettre un fichier à une autre application. Enregistrez la vidéo sur le téléphone, puis partagez-la depuis votre galerie.");
      return;
    }
    const address = shareLinkFor(target, shareTitle, link, phone);
    if (!address) { const outcome = await shareLink({ url: link, title: shareTitle }); if (outcome === "copied") toast.success("Lien copié."); else if (outcome === "failed") toast.error("Partage impossible sur cet appareil."); return; }
    if (/^https?:/.test(address)) window.open(address, "_blank", "noopener,noreferrer"); else window.location.href = address;
  }

  async function shareFileNow() {
    if (!file) return;
    const sent = await sendFileAnywhere(file, caption.trim().split("\n")[0]?.slice(0, 80) || "Ma vidéo PANU");
    if (sent === "unsupported") toast.error("Ce navigateur ne peut pas remettre un fichier à une autre application. Enregistrez la vidéo sur le téléphone, puis partagez-la depuis votre galerie.");
  }

  if (missing) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background px-6 text-center">
        <h1 className="text-lg font-semibold text-foreground">Vidéo introuvable sur cet appareil</h1>
        <p className="max-w-xs text-sm text-muted-foreground">Ce brouillon a été publié ou supprimé. Vos autres vidéos sont dans vos brouillons.</p>
        <Link to="/creer" search={{ vue: "projets" }} className="flex min-h-12 items-center rounded-full bg-primary px-6 text-sm font-bold text-primary-foreground">Ouvrir mes brouillons</Link>
      </main>
    );
  }

  if (state.step === "done") {
    const target = meta?.share ?? null;
    const link = publicationUrl(state.postId);
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-6 py-10 text-center">
        <CheckCircle2 className="size-14 text-accent" strokeWidth={1.5} />
        <h1 className="mt-5 text-lg font-semibold text-foreground">Votre vidéo est publiée</h1>
        <p className="mt-2 max-w-xs text-sm text-muted-foreground">{meta?.visibility === "private" ? "Elle est visible par vous seul, sur votre profil." : meta?.visibility === "followers" ? "Elle est visible par vos abonnés et sur votre profil." : "Elle apparaît sur votre profil et dans le fil public de PANU."}</p>
        <div className="mt-6 flex w-full max-w-xs flex-col gap-2">
          {target ? <button type="button" onClick={() => void shareTo(target, state.postId)} className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary text-sm font-bold text-primary-foreground"><Share2 className="size-4" /> Partager sur {shareTargetLabel(target)}</button> : null}
          <Link to="/p/$postId" params={{ postId: state.postId }} className={`flex min-h-12 items-center justify-center rounded-full text-sm font-bold ${target ? "bg-muted text-foreground" : "bg-primary text-primary-foreground"}`}>Voir la publication</Link>
          {meta?.visibility !== "private" ? <button type="button" onClick={() => void copyText(link).then((ok) => (ok ? toast.success("Lien de la publication copié.") : toast.error("Copie impossible sur cet appareil.")))} className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-muted text-sm font-semibold text-foreground"><Link2 className="size-4" /> Copier le lien</button> : null}
          <Link to="/" className="flex min-h-11 items-center justify-center rounded-full text-sm font-semibold text-muted-foreground">Retour à l'accueil</Link>
        </div>
      </main>
    );
  }

  const tags = hashtagsOf(caption);
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col bg-background text-foreground">
      <header className="grid grid-cols-[auto_minmax(0,1fr)] items-center px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button type="button" aria-label="Retour" disabled={busy} onClick={() => { if (window.history.length > 1) router.history.back(); else void navigate({ to: "/creer" }); }} className="flex size-11 items-center justify-center disabled:opacity-40"><ChevronLeft className="size-7" /></button>
        <h1 className="justify-self-end pr-2 text-lg font-bold">Aperçu</h1>
      </header>

      <div className="flex-1 overflow-y-auto px-4 pb-28">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 pt-3">
          <textarea ref={captionRef} value={caption} maxLength={VIDEO_CAPTION_MAX} onChange={(event) => setCaption(event.target.value)} placeholder="Ajouter une description…" aria-label="Description" className="min-h-40 w-full resize-none bg-transparent text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-hidden" />
          <button type="button" onClick={() => setPanel("cover")} aria-label="Modifier la couverture" className="relative h-44 w-32 shrink-0 overflow-hidden rounded-2xl bg-black">
            {cover ? <img src={cover.url} alt="" className="size-full object-cover" /> : url ? <video src={url} muted playsInline preload="metadata" onLoadedMetadata={(e) => onMeta(e.currentTarget)} onDurationChange={(e) => onMeta(e.currentTarget)} onError={() => setUnreadable(true)} className="size-full object-cover" /> : <span className="flex size-full items-center justify-center"><Loader2 className="size-5 animate-spin text-white" /></span>}
            <span className="absolute inset-x-2 bottom-2 rounded-lg bg-black/60 px-1 py-1.5 text-xs font-semibold leading-tight text-white">Modifier la couverture</span>
          </button>
        </div>
        {cover && url ? <video src={url} muted playsInline preload="metadata" onLoadedMetadata={(e) => onMeta(e.currentTarget)} onDurationChange={(e) => onMeta(e.currentTarget)} onError={() => setUnreadable(true)} className="hidden" /> : null}

        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => { setCaption((current) => startHashtag(current).slice(0, VIDEO_CAPTION_MAX)); captionRef.current?.focus(); }} className="flex min-h-10 items-center gap-1 rounded-lg bg-muted px-3 text-sm font-semibold"><Hash className="size-4" /> Hashtags</button>
          <button type="button" onClick={() => { setQuery(""); setPanel("mention"); }} className="flex min-h-10 items-center gap-1 rounded-lg bg-muted px-3 text-sm font-semibold"><AtSign className="size-4" /> Mention</button>
          {tags.length ? <span className="flex min-h-10 items-center text-xs text-muted-foreground">{tags.length} hashtag{tags.length > 1 ? "s" : ""}</span> : null}
        </div>
        {unreadable ? <p role="alert" className="mt-3 text-sm text-destructive">Cet appareil n'arrive pas à lire cette vidéo : elle ne peut pas être convertie ici. Essayez de la réenregistrer avec la caméra PANU.</p> : null}
        {check && !check.ok ? <p role="alert" className="mt-3 text-sm text-destructive">{check.error}</p> : null}
        {check?.ok && !check.mime ? <p className="mt-3 text-xs text-muted-foreground">Cette vidéo sera convertie automatiquement avant l'envoi. Gardez PANU à l'écran pendant la conversion.</p> : null}

        <div className="mt-4 divide-y divide-border/60 border-t border-border">
          <Row testId="ligne-visibilite" icon={<LockOpen className="size-6" />} label={meta?.groupId ? "Visible dans votre groupe" : meta ? visibilityLabel(meta.visibility) : "Visibilité"} onClick={() => { if (!meta?.groupId) setPanel("visibility"); }} />
          <div className="grid min-h-14 grid-cols-[auto_minmax(0,1fr)] items-center gap-4 py-3 text-muted-foreground">
            <Link2 className="size-6" />
            <span className="min-w-0"><span className="block text-base font-semibold">Lien</span><span className="block text-xs">Le lien de la publication est créé à la publication : vous pourrez alors le copier.</span></span>
          </div>
          <Row testId="ligne-partager" icon={<Share2 className="size-6" />} label="Partager" {...(meta?.share ? { detail: `Après la publication : ${shareTargetLabel(meta.share)}` } : {})} onClick={() => setPanel("share")} />
          <Row testId="ligne-plus" icon={<MoreHorizontal className="size-6" />} label="Plus" detail={meta ? `Commentaires ${meta.allowComments ? "autorisés" : "désactivés"} · Remix ${meta.allowRemix ? "autorisés" : "désactivés"}` : ""} onClick={() => setPanel("more")} />
        </div>

        {state.step === "converting" ? <p role="status" className="mt-4 text-sm text-muted-foreground">Conversion de la vidéo… {state.progress} %. Gardez PANU à l'écran.</p> : null}
        {state.step === "uploading" ? (
          <div role="status" className="mt-4 space-y-1.5">
            <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${state.progress}%` }} /></div>
            <p className="text-xs text-muted-foreground">Envoi de la vidéo… {state.progress} %. Si la connexion se coupe, l'envoi reprendra d'où il s'est arrêté.</p>
          </div>
        ) : null}
        {state.step === "saving" ? <p role="status" className="mt-4 text-sm text-muted-foreground">Enregistrement de la publication…</p> : null}
        {state.step === "error" ? <p role="alert" className="mt-4 text-sm text-destructive">{state.message}</p> : null}
      </div>

      <footer className="fixed inset-x-0 bottom-0 z-10 mx-auto grid w-full max-w-2xl grid-cols-2 gap-3 border-t border-border bg-background px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        <button type="button" disabled={busy || !file} onClick={() => void toDrafts()} className="flex min-h-13 items-center justify-center gap-2 rounded-full bg-muted py-3.5 text-base font-bold disabled:opacity-50"><FolderClosed className="size-5" /> Brouillons</button>
        <button type="button" disabled={busy || !file || !meta || unreadable || (check ? !check.ok : true)} onClick={() => void publish()} className="flex min-h-13 items-center justify-center gap-2 rounded-full bg-primary py-3.5 text-base font-bold text-primary-foreground disabled:opacity-50">
          {busy ? <Loader2 className="size-5 animate-spin" /> : <ArrowUpCircle className="size-5" />}
          {state.step === "error" && state.resumable ? (stored.current ? "Reprendre" : "Reprendre l'envoi") : "Publier"}
        </button>
      </footer>

      <Sheet open={panel === "cover"} onOpenChange={(open) => !open && setPanel(null)}>
        <SheetContent side="bottom" className="mx-auto max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl">
          <SheetHeader><SheetTitle>Modifier la couverture</SheetTitle><SheetDescription>Regardez la vidéo, arrêtez-vous sur l'image voulue, puis utilisez-la comme couverture.</SheetDescription></SheetHeader>
          {url ? <video ref={coverVideo} src={url} controls playsInline preload="auto" className="mt-3 max-h-[50dvh] w-full rounded-xl bg-black object-contain" /> : null}
          <div className="mt-3 grid gap-2">
            <button type="button" onClick={useFrame} className="min-h-12 rounded-full bg-primary text-sm font-bold text-primary-foreground">Utiliser cette image</button>
            <button type="button" onClick={() => coverInput.current?.click()} className="min-h-12 rounded-full bg-muted text-sm font-semibold">Choisir une photo du téléphone</button>
            {cover ? <button type="button" onClick={() => { setCover((current) => { if (current) URL.revokeObjectURL(current.url); return null; }); setPanel(null); }} className="min-h-11 rounded-full text-sm font-semibold text-muted-foreground">Revenir à l'image automatique</button> : null}
          </div>
          <input ref={coverInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={pickCover} aria-label="Photo de couverture" />
        </SheetContent>
      </Sheet>

      <Sheet open={panel === "visibility"} onOpenChange={(open) => !open && setPanel(null)}>
        <SheetContent side="bottom" className="mx-auto w-full max-w-2xl rounded-t-3xl">
          <SheetHeader><SheetTitle>Qui peut voir cette publication</SheetTitle><SheetDescription>Vous pourrez changer ce réglage après la publication.</SheetDescription></SheetHeader>
          <div role="radiogroup" aria-label="Visibilité" className="mt-3 divide-y divide-border/60 rounded-2xl bg-muted/50 px-4">
            {VISIBILITY_OPTIONS.map((option) => (
              <button key={option.id} type="button" role="radio" aria-checked={meta?.visibility === option.id} onClick={() => { patch({ visibility: option.id }); setPanel(null); }} className="grid min-h-16 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 text-left">
                <span className="min-w-0"><span className="block text-sm font-semibold">{option.label}</span><span className="block text-xs text-muted-foreground">{option.detail}</span></span>
                <span className={`size-6 rounded-full border-2 ${meta?.visibility === option.id ? "border-primary bg-primary" : "border-muted-foreground/50"}`} />
              </button>
            ))}
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={panel === "share"} onOpenChange={(open) => !open && setPanel(null)}>
        <SheetContent side="bottom" className="mx-auto max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl">
          <SheetHeader><SheetTitle>Partager</SheetTitle><SheetDescription>{meta?.visibility === "private" ? "Cette vidéo est réglée sur « Moi uniquement » : après la publication, PANU remettra le fichier vidéo à l'application choisie." : "Après la publication, PANU ouvrira l'application choisie avec le lien de votre vidéo. TikTok reçoit le fichier vidéo."}</SheetDescription></SheetHeader>
          <div role="radiogroup" aria-label="Application de partage" className="mt-3 divide-y divide-border/60 rounded-2xl bg-muted/50 px-4">
            {availableShareTargets(phone).map((id) => (
              <button key={id} type="button" role="radio" aria-checked={meta?.share === id} onClick={() => patch({ share: meta?.share === id ? null : id })} className="grid min-h-14 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2 text-left">
                <span className={`flex size-9 items-center justify-center rounded-full text-xs font-bold text-white ${SHARE_COLORS[id]}`}>{id === "autres" ? <Share2 className="size-4" /> : shareTargetLabel(id).slice(0, 1)}</span>
                <span className="text-sm font-semibold">{shareTargetLabel(id)}</span>
                <span className={`size-6 rounded-full border-2 ${meta?.share === id ? "border-primary bg-primary" : "border-muted-foreground/50"}`} />
              </button>
            ))}
          </div>
          <button type="button" onClick={() => void shareFileNow()} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-muted text-sm font-semibold"><Share2 className="size-4" /> Envoyer le fichier vidéo maintenant</button>
          <p className="mt-2 text-xs text-muted-foreground">Le partage du téléphone s'ouvre : vous y choisissez l'application qui reçoit la vidéo, sans la publier sur PANU.</p>
        </SheetContent>
      </Sheet>

      <Sheet open={panel === "more"} onOpenChange={(open) => !open && setPanel(null)}>
        <SheetContent side="bottom" className="mx-auto max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl">
          <SheetHeader><SheetTitle>Plus</SheetTitle><SheetDescription>Paramètres de confidentialité de cette publication.</SheetDescription></SheetHeader>
          <div className="mt-3 divide-y divide-border/60 rounded-2xl bg-muted/50 px-4">
            <label className="grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-3">
              <MessageCircle className="size-5" /><span className="text-sm font-semibold">Autoriser les commentaires</span>
              <Switch checked={meta?.allowComments ?? true} onCheckedChange={(value) => patch({ allowComments: value })} aria-label="Autoriser les commentaires" />
            </label>
            <label className="grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-3">
              <Repeat2 className="size-5" /><span className="min-w-0"><span className="block text-sm font-semibold">Autoriser les remix</span><span className="block text-xs text-muted-foreground">Les autres membres peuvent réutiliser cette vidéo et son son.</span></span>
              <Switch checked={meta?.allowRemix ?? true} onCheckedChange={(value) => patch({ allowRemix: value })} aria-label="Autoriser les remix" />
            </label>
            <label className="block py-3 text-sm font-semibold">Catégorie
              <select value={meta?.category ?? ""} onChange={(event) => patch({ category: event.target.value })} className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm font-normal text-foreground">
                <option value="">Aucune</option>
                {POST_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
          </div>
          <button type="button" disabled={saving || !file} onClick={() => { if (!file) return; setSaving(true); void saveWithNotice(file, `panu-${Date.now()}.${file.name.split(".").pop() || "mp4"}`).finally(() => setSaving(false)); }} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-muted text-sm font-semibold disabled:opacity-60"><Download className="size-4" /> {saving ? "Enregistrement…" : "Enregistrer sur le téléphone"}</button>
        </SheetContent>
      </Sheet>

      <Sheet open={panel === "mention"} onOpenChange={(open) => !open && setPanel(null)}>
        <SheetContent side="bottom" className="mx-auto max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl">
          <SheetHeader><SheetTitle>Mentionner un membre</SheetTitle><SheetDescription>La personne mentionnée est prévenue à la publication.</SheetDescription></SheetHeader>
          <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nom ou identifiant d'un membre" aria-label="Rechercher un membre à mentionner" className="mt-3 w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm" />
          {people.isFetching ? <p className="mt-2 text-xs text-muted-foreground">Recherche…</p> : null}
          {people.isError ? <p role="alert" className="mt-2 text-xs text-destructive">Recherche indisponible pour le moment.</p> : null}
          {people.data && people.data.length === 0 ? <p className="mt-2 text-xs text-muted-foreground">Aucun membre trouvé.</p> : null}
          <ul className="mt-1 max-h-64 overflow-y-auto">
            {(people.data ?? []).map((person) => (
              <li key={person.id}>
                <button type="button" onClick={() => { setCaption((current) => withMention(current, person.username).slice(0, VIDEO_CAPTION_MAX)); setPanel(null); }} className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-xl px-1 py-1.5 text-left hover:bg-muted">
                  <HubAvatar url={person.avatarUrl} className="size-9" />
                  <span className="min-w-0"><span className="block truncate text-sm font-semibold">{person.displayName}</span><span className="block truncate text-xs text-muted-foreground">@{person.username}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </SheetContent>
      </Sheet>
    </main>
  );
}
