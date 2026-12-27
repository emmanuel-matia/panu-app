import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  Bookmark,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileImage,
  Flag,
  Images,
  Loader2,
  MessageCircle,
  Repeat2,
  Search,
  Send,
  Share2,
  UserX,
  Users,
  X,
} from "lucide-react";
import { useMemo, useState, type ComponentType } from "react";
import { toast } from "sonner";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ProfileAvatar } from "@/components/profile/ProfileAvatar";
import { useAuth } from "@/hooks/useAuth";
import { useSettings } from "@/hooks/useSettings";
import { deliverFile } from "@/lib/download-file";
import { listMessageContacts, sendDirectMessage } from "@/lib/messages.functions";
import { postShareUrl } from "@/lib/media-rules";
import type { FeedPost } from "@/lib/posts.functions";
import { copyText, shareLink } from "@/lib/share-link";
import { currentFileRoute, sendFileTo, type FileShareResult } from "@/lib/share-file";
import { facebookShareUrl, messengerShareUrl, TARGET_LABELS, UPLOAD_PAGES, whatsappShareUrl, type FileTarget } from "@/lib/share-targets";
import { FacebookIcon, MessengerIcon, TiktokIcon, YoutubeIcon } from "@/components/share/BrandIcons";
import {
  addSourceVideoToStory,
  createVideoGif,
  createVideoSticker,
  exportPostFile,
  repostSourceVideo,
} from "@/lib/video-share-actions";
import { cn } from "@/lib/utils";

type Icon = ComponentType<{ className?: string }>;

function ShareAction({ icon: Icon, label, onClick, disabled = false }: { icon: Icon; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="flex w-[4.6rem] shrink-0 flex-col items-center gap-1.5 text-center text-[0.6875rem] font-medium text-share-sheet-foreground disabled:opacity-50">
      <span className="flex size-11 items-center justify-center rounded-full bg-share-sheet-muted"><Icon className="size-5" /></span>
      <span className="leading-tight">{label}</span>
    </button>
  );
}

export function VideoShareSheet({
  post,
  open,
  onOpenChange,
  onReport,
  onNotInterested,
}: {
  post: FeedPost;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReport: () => void;
  onNotInterested: () => void;
}) {
  const { user } = useAuth();
  const { settings } = useSettings();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fetchContacts = useServerFn(listMessageContacts);
  const sendMessage = useServerFn(sendDirectMessage);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  /** Envoi de la vidéo vers TikTok ou YouTube : choix, préparation du fichier, puis remise à l'application. */
  const [send, setSend] = useState<{ target: FileTarget; stage: "choose" | "preparing" | "ready" | "done"; progress: number; file: File | null; result: FileShareResult | null } | null>(null);
  const contacts = useQuery({ queryKey: ["message-contacts", user?.id], queryFn: () => fetchContacts(), enabled: open && Boolean(user), staleTime: 60_000 });
  const url = postShareUrl("https://panu.site", post.id);
  const title = `${post.title || "Vidéo"} — ${post.authorDisplayName} sur PANU`;
  const canReuse = post.allowRemix || post.authorId === user?.id;
  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("fr");
    return (contacts.data ?? []).filter((person) => !q || `${person.displayName} ${person.username}`.toLocaleLowerCase("fr").includes(q));
  }, [contacts.data, query]);

  async function run(key: string, action: () => Promise<void>): Promise<void> {
    if (busy) return;
    setBusy(key);
    try { await action(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Action impossible. Réessayez."); }
    finally { setBusy(null); }
  }

  async function copy() {
    if (await copyText(url)) {
      if (user) await supabaseShare("lien");
      toast.success("Lien copié");
    } else toast.error("Copie impossible sur ce navigateur.");
  }

  async function supabaseShare(channel: string) {
    const { supabase } = await import("@/integrations/supabase/client");
    await supabase.rpc("record_post_share", { _post_id: post.id, _channel: channel });
  }

  async function native() {
    const outcome = await shareLink({ url, title });
    if (outcome === "native" || outcome === "copied") {
      if (user) await supabaseShare(outcome === "native" ? "natif" : "lien");
      if (outcome === "copied") toast.success("Lien copié");
    } else if (outcome === "failed") toast.error("Partage indisponible. Utilisez « Copier le lien ».");
  }

  async function sendToContacts() {
    if (!selected.size || busy) return;
    setBusy("contacts");
    const ids = [...selected];
    let firstConversation: string | null = null;
    const failed: string[] = [];
    for (const id of ids) {
      try {
        const result = await sendMessage({ data: { recipientId: id, postId: post.id, body: `Publication de @${post.authorUsername} : ${url}` } });
        firstConversation ??= result.conversationId;
      } catch { failed.push(id); }
    }
    setBusy(null);
    await queryClient.invalidateQueries({ queryKey: ["direct-conversations"] });
    if (failed.length) toast.error(`${failed.length} envoi${failed.length > 1 ? "s" : ""} n'a pas abouti.`);
    if (firstConversation) {
      toast.success(`Publication envoyée à ${ids.length - failed.length} contact${ids.length - failed.length > 1 ? "s" : ""}.`);
      onOpenChange(false);
      void navigate({ to: "/messages", search: { conversation: firstConversation } });
    }
  }

  const external = [
    { name: "WhatsApp", href: whatsappShareUrl(title, url), channel: "whatsapp", icon: ExternalLink },
    { name: "Facebook", href: facebookShareUrl(url), channel: "facebook", icon: FacebookIcon },
  ];
  const canSendFile = canReuse && Boolean(user) && Boolean(post.mediaUrl);

  async function messenger() {
    const phone = matchMedia("(pointer: coarse)").matches;
    const link = messengerShareUrl(url, phone);
    if (link) {
      // Ouvre l'application Messenger avec le lien ; sans l'application, le téléphone ne réagit pas.
      window.location.href = link;
      if (user) await supabaseShare("messenger");
      toast.info("Si Messenger ne s'ouvre pas, utilisez « Autres applications ».");
      return;
    }
    if (await copyText(url)) {
      if (user) await supabaseShare("messenger");
      window.open("https://www.messenger.com/new", "_blank", "noopener,noreferrer");
      toast.success("Lien copié : collez-le dans la conversation Messenger ouverte.");
    } else toast.error("Copie impossible sur ce navigateur.");
  }

  async function prepareFile() {
    if (!send || send.stage === "preparing") return;
    const target = send.target;
    if (currentFileRoute() === "update") { setSend({ ...send, stage: "done", result: { route: "update" } }); return; }
    setSend({ ...send, stage: "preparing", progress: 0 });
    try {
      const file = await exportPostFile(post, (progress) => setSend((s) => (s && s.stage === "preparing" ? { ...s, progress } : s)));
      setSend((s) => (s && s.target === target ? { ...s, stage: "ready", file } : s));
    } catch (error) {
      console.warn("[partage] préparation du fichier", target, error);
      toast.error(error instanceof Error ? error.message : "La vidéo n'a pas pu être préparée.");
      setSend((s) => (s ? { ...s, stage: "choose" } : s));
    }
  }

  async function deliver() {
    if (!send?.file) return;
    try {
      const result = await sendFileTo(send.target, send.file, post.title || "Vidéo PANU");
      if (result.route === "cancelled") return;
      if (result.route === "app" && !result.opened) { toast.error("Aucune application n'a pu recevoir la vidéo sur ce téléphone."); return; }
      if (result.route !== "update" && user) await supabaseShare(send.target);
      setSend({ ...send, stage: "done", result });
    } catch (error) {
      console.warn("[partage] envoi du fichier", send.target, error);
      toast.error("L'envoi de la vidéo n'a pas abouti. Réessayez.");
    }
  }

  async function copyFor(target: FileTarget) {
    if (await copyText(url)) {
      if (user) await supabaseShare("lien");
      toast.success(`Lien copié : collez-le dans ${TARGET_LABELS[target]}.`);
    } else toast.error("Copie impossible sur ce navigateur.");
  }

  const sendLabel = send ? TARGET_LABELS[send.target] : "";
  const sendPanel = send ? (
    <section aria-label={`Partager sur ${sendLabel}`} className="space-y-3 border-b border-share-sheet-border bg-share-sheet-muted/50 px-4 py-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Partager sur {sendLabel}</h3>
        <button type="button" onClick={() => setSend(null)} aria-label={`Fermer le partage ${sendLabel}`} className="flex size-8 items-center justify-center rounded-full bg-share-sheet-muted"><X className="size-4" /></button>
      </div>
      {send.stage === "choose" ? (
        <>
          {canSendFile ? (
            <button type="button" onClick={() => void prepareFile()} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground">
              <Send className="size-4" /> Envoyer la vidéo vers {sendLabel}
            </button>
          ) : (
            <p className="text-xs text-share-sheet-muted-foreground">{user ? "Le créateur n'autorise pas l'envoi du fichier de cette vidéo. Vous pouvez partager son lien." : "Connectez-vous pour envoyer le fichier de la vidéo. Vous pouvez partager son lien."}</p>
          )}
          <button type="button" onClick={() => void copyFor(send.target)} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-share-sheet-border px-4 text-sm font-semibold">
            <Copy className="size-4" /> Copier le lien de la vidéo PANU
          </button>
          <p className="text-[0.6875rem] leading-relaxed text-share-sheet-muted-foreground">
            {send.target === "youtube"
              ? "« Envoyer la vidéo » remet le fichier à YouTube : rien n'est mis en ligne sur votre chaîne tant que vous ne validez pas dans YouTube. « Copier le lien » ne partage que l'adresse PANU."
              : "« Envoyer la vidéo » remet le fichier à TikTok, où vous terminez la publication. « Copier le lien » ne partage que l'adresse PANU."}
          </p>
        </>
      ) : null}
      {send.stage === "preparing" ? (
        <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" /> Préparation de la vidéo…{send.progress > 0 ? ` ${Math.round(send.progress * 100)} %` : ""} Gardez PANU à l'écran.</p>
      ) : null}
      {send.stage === "ready" && send.file ? (
        <>
          <p className="text-sm">Vidéo prête ({(send.file.size / 1048576).toFixed(1)} Mo).</p>
          <button type="button" onClick={() => void deliver()} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground">
            <Send className="size-4" /> Continuer vers {sendLabel}
          </button>
        </>
      ) : null}
      {send.stage === "done" && send.result ? (
        <div role="status" className="space-y-2 text-sm">
          {send.result.route === "app" ? <p>{send.result.direct ? `${sendLabel} s'est ouvert avec votre vidéo : terminez la publication dans ${sendLabel}.` : `${sendLabel} n'est pas installé : le choix d'application d'Android s'est ouvert avec votre vidéo.`}</p> : null}
          {send.result.route === "system" ? <p>Le partage du téléphone a reçu la vidéo. Si vous y avez choisi {sendLabel}, terminez la publication dans {sendLabel}.</p> : null}
          {send.result.route === "download" ? (
            <>
              <p>La vidéo a été téléchargée sur cet appareil. Dans la page {sendLabel} ouverte, choisissez ce fichier pour terminer.</p>
              <a href={UPLOAD_PAGES[send.target]} target="_blank" rel="noopener noreferrer" className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-share-sheet-border px-4 font-semibold"><ExternalLink className="size-4" /> Ouvrir {sendLabel}</a>
            </>
          ) : null}
          {send.result.route === "update" ? <p>Cette version de l'application PANU ne peut pas encore remettre un fichier à {sendLabel}. Mettez l'application à jour, ou partagez le lien de la vidéo.</p> : null}
        </div>
      ) : null}
    </section>
  ) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="fixed inset-x-0 bottom-0 top-auto z-[81] flex max-h-[88dvh] w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-t-3xl border-share-sheet-border bg-share-sheet p-0 text-share-sheet-foreground sm:left-1/2 sm:max-w-xl sm:-translate-x-1/2">
        <DialogHeader className="relative shrink-0 border-b border-share-sheet-border px-5 py-4 text-left">
          <DialogTitle className="text-base text-share-sheet-foreground">Envoyer à</DialogTitle>
          <DialogDescription className="sr-only">Partager cette vidéo avec vos contacts PANU ou une autre application.</DialogDescription>
          <button type="button" aria-label="Fermer le partage" onClick={() => onOpenChange(false)} className="absolute right-4 top-3 flex size-9 items-center justify-center rounded-full bg-share-sheet-muted"><X className="size-5" /></button>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {user ? (
            <section className="border-b border-share-sheet-border px-4 py-3">
              <h3 className="mb-2 text-xs font-semibold text-share-sheet-muted-foreground">Amis PANU · envoi dans la messagerie PANU</h3>
              <label className="flex h-10 items-center gap-2 rounded-full bg-share-sheet-muted px-3 text-sm">
                <Search className="size-4 shrink-0" />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher un contact" aria-label="Rechercher un contact" className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-share-sheet-muted-foreground" />
              </label>
              <div className="mt-3 flex min-h-24 gap-3 overflow-x-auto pb-1">
                {contacts.isPending ? <Loader2 className="m-auto size-5 animate-spin" /> : contacts.isError ? <p className="m-auto text-xs text-share-sheet-muted-foreground">Contacts indisponibles.</p> : filtered.length ? filtered.map((person) => {
                  const checked = selected.has(person.id);
                  return <button key={person.id} type="button" aria-pressed={checked} onClick={() => setSelected((current) => { const next = new Set(current); if (next.has(person.id)) next.delete(person.id); else next.add(person.id); return next; })} className="relative w-16 shrink-0 text-center text-xs">
                    <span className={cn("relative mx-auto block w-fit rounded-full p-0.5", checked && "bg-primary")}><ProfileAvatar url={person.avatarUrl} alt="" size="md" />{checked ? <span className="absolute bottom-0 right-0 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="size-3" /></span> : null}</span>
                    <span className="mt-1 block truncate">{person.displayName}</span>
                  </button>;
                }) : <p className="m-auto max-w-60 text-center text-xs text-share-sheet-muted-foreground">Aucun compte suivi ne correspond. Suivez un membre pour lui envoyer cette vidéo.</p>}
              </div>
              {selected.size ? <button type="button" disabled={busy === "contacts"} onClick={() => void sendToContacts()} className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-60">{busy === "contacts" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}Envoyer à {selected.size} contact{selected.size > 1 ? "s" : ""}</button> : null}
            </section>
          ) : null}

          {sendPanel}
          <section aria-label="Applications de partage" className="flex gap-2 overflow-x-auto border-b border-share-sheet-border px-4 py-4">
            {canReuse && user ? <ShareAction icon={busy === "repost" ? Loader2 : Repeat2} label="Republier" disabled={Boolean(busy)} onClick={() => void run("repost", async () => { if (!user) return; await repostSourceVideo(post, user.id, settings.prefs.default_post_visibility, settings.prefs.default_allow_comments); await queryClient.invalidateQueries({ queryKey: ["posts"] }); toast.success("Vidéo republiée sur votre profil."); onOpenChange(false); })} /> : null}
            {external.map((item) => <a key={item.name} href={item.href} target="_blank" rel="noopener noreferrer" onClick={() => { if (user) void supabaseShare(item.channel); }} className="flex w-[4.6rem] shrink-0 flex-col items-center gap-1.5 text-center text-[0.6875rem] font-medium"><span className="flex size-11 items-center justify-center rounded-full bg-share-sheet-muted"><item.icon className="size-5" /></span>{item.name}</a>)}
            <ShareAction icon={TiktokIcon} label="TikTok" onClick={() => setSend({ target: "tiktok", stage: "choose", progress: 0, file: null, result: null })} />
            <ShareAction icon={YoutubeIcon} label="YouTube" onClick={() => setSend({ target: "youtube", stage: "choose", progress: 0, file: null, result: null })} />
            <ShareAction icon={MessengerIcon} label="Messenger" onClick={() => void run("messenger", messenger)} />
            <ShareAction icon={Copy} label="Copier le lien" onClick={() => void run("copy", copy)} />
            <ShareAction icon={Share2} label="Autres applications" onClick={() => void run("native", native)} />
          </section>

          {canReuse && user ? <section aria-label="Créer à partir de cette vidéo" className="flex gap-2 overflow-x-auto border-b border-share-sheet-border px-4 py-4">
            <ShareAction icon={Images} label="Collage" onClick={() => { onOpenChange(false); void navigate({ to: "/creer/remix", search: { source: post.id, mode: "composition" } }); }} />
            <ShareAction icon={FileImage} label="Créer un sticker" disabled={Boolean(busy)} onClick={() => void run("sticker", async () => { const blob = await createVideoSticker(post); await deliverFile(blob, `sticker-panu-${post.id}.png`); toast.success("Sticker PNG créé."); })} />
            <ShareAction icon={busy === "gif" ? Loader2 : FileImage} label="Partager en GIF" disabled={Boolean(busy)} onClick={() => void run("gif", async () => { const blob = await createVideoGif(post); await deliverFile(blob, `panu-${post.id}.gif`); toast.success("GIF créé."); })} />
          </section> : null}

          <section aria-label="Autres actions" className="flex gap-2 overflow-x-auto px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {!user || post.authorId !== user.id ? <ShareAction icon={Flag} label="Signaler" onClick={() => { onOpenChange(false); onReport(); }} /> : null}
            <ShareAction icon={UserX} label="Pas intéressé(e)" onClick={() => { onOpenChange(false); onNotInterested(); }} />
            {canReuse && user ? <ShareAction icon={busy === "download" ? Loader2 : Download} label="Télécharger" disabled={Boolean(busy)} onClick={() => void run("download", async () => { const file = await exportPostFile(post); await deliverFile(file, file.name); })} /> : null}
            {canReuse && user ? <ShareAction icon={busy === "story" ? Loader2 : Bookmark} label="Ajouter à la Story" disabled={Boolean(busy)} onClick={() => void run("story", async () => { if (!user) return; await addSourceVideoToStory(post, user.id); await queryClient.invalidateQueries({ queryKey: ["stories"] }); await queryClient.invalidateQueries({ queryKey: ["posts"] }); toast.success("Vidéo ajoutée à votre story pour 24 h."); onOpenChange(false); })} /> : null}
            {canReuse && user ? <ShareAction icon={Users} label="Duo" onClick={() => { onOpenChange(false); void navigate({ to: "/creer/remix", search: { source: post.id, mode: "collab" } }); }} /> : null}
          </section>
          {busy === "gif" ? <p role="status" className="px-5 pb-4 text-center text-xs text-share-sheet-muted-foreground">Création du GIF à partir de la vidéo…</p> : null}
          <p className="px-5 pb-4 text-center text-[0.6875rem] text-share-sheet-muted-foreground"><MessageCircle className="mr-1 inline size-3" /> « Autres applications » ouvre le partage du téléphone (SMS, e-mail, autres messageries installées).</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
