import type React from "react";
import { canReuseSound } from "@/lib/sound-rules";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from '@tanstack/react-start';
import { Link, useNavigate } from "@tanstack/react-router";
import {
  BadgeCheck,
  Bookmark,
  Flag,
  Gauge,
  Gift,
  Lock,
  Rocket,
  Heart,
  Loader2,
  MapPin,
  MessageCircle,
  MoreVertical,
  Music2,
  PencilLine,
  Play,
  Repeat2,
  Share2,
  Eye,
  Maximize2,
  Sparkles,
  Trash2,
  Video,
  Volume2,
  VolumeX,
  Radio,
  RotateCw,
  type LucideIcon,
} from "lucide-react";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";

import { EmptyState } from "@/components/common/EmptyState";
import { FollowButton } from "@/components/profile/FollowButton";
import { ProfileAvatar } from "@/components/profile/ProfileAvatar";
import { useAuth } from "@/hooks/useAuth";
import { usePaymentAccess } from "@/hooks/usePaymentAccess";
import { useSettings } from "@/hooks/useSettings";
import { uploadVideoThumbnail } from "@/lib/video-thumbnail";
import { supabase } from "@/integrations/supabase/client";
import { canRemix, postShareUrl } from "@/lib/media-rules";
import { shareLink } from "@/lib/share-link";
import { postMatchesFeedPrefs, shouldAutoplay } from "@/lib/prefs";
import { listPosts, listVideoFeed, type FeedMode, type VideoPost } from "@/lib/posts.functions";
import { dedupeById, feedHasMore, VIDEO_FEED_PAGE, videoFit } from "@/lib/feed-rules";
import { VIDEO_CAPTION_MAX, VIDEO_TITLE_MAX } from "@/lib/video-rules";
import { cn } from "@/lib/utils";

import { ReportPostDialog } from "@/components/video/ReportPostDialog";
import { CommentsSheet } from "./CommentsSheet";
import { clock, compactCount, timeAgo } from "./time";
import { excludeFeedPost, readFeedExclusions } from "@/lib/feed-exclusions";
import { toast } from "sonner";
import { publicInteraction } from "@/lib/public-interactions.functions";
import { isReplay,newViewVisit } from "@/lib/view-rules";
import { isLiveReplay, LIVE_REPLAY_BADGE } from "@/lib/live-replay-rules";
import { PostExtrasView } from './PostExtrasView';
import { fetchGroupPosts } from '@/lib/groups.functions';
import { recordPostConsultation } from '@/lib/post-views.functions';
import { PostViews } from './PostViews';
import { useDataMode } from "@/hooks/useDataMode";
import { autoplayAllowed, FEED_PAGE_SIZE, videoPreload } from "@/lib/data-saver-rules";
import { queueAction } from "@/lib/offline-queue";
import { useTrimPlayback, VideoOverlayText } from "./TrimmedVideo";
import { VideoShareSheet } from "./VideoShareSheet";
import { PostGiftSheet } from "@/features/gifts/PostGiftSheet";

export const videoPostsKey = (authorId?: string) => ["posts", "video", authorId ?? "all"] as const;

/** Une seule vidéo joue à la fois : démarrer une vidéo met en pause la précédente (image et son). */
let activeVideo: HTMLVideoElement | null = null;
function claimPlayback(video: HTMLVideoElement) {
  if (activeVideo && activeVideo !== video && !activeVideo.paused) activeVideo.pause();
  activeVideo = video;
}
/** Le son reste coupé au démarrage automatique tant que l'utilisateur ne l'a pas activé une fois. */
let soundUnlocked = false;
/** Part de la vidéo qui doit être visible pour qu'elle démarre automatiquement. */
const AUTOPLAY_VISIBLE_RATIO = 0.6;

/** Met en valeur les #hashtags d'une légende. */
function Caption({ text }: { text: string }) {
  return (
    <>
      {text.split(/(#[\p{L}\p{N}_]+)/u).map((part, i) =>
        part.startsWith("#") ? (
          <span key={i} className="font-semibold text-electric">
            {part}
          </span>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

function RailButton({
  icon: Icon,
  label,
  onClick,
  active = false,
  activeClass,
  disabled,
  ariaLabel,
  solid = false,
}: {
  icon: LucideIcon;
  label: string;
  onClick?: () => void;
  active?: boolean;
  activeClass?: string;
  disabled?: boolean;
  ariaLabel?: string;
  /** Icône pleine, comme sur le lecteur vidéo immersif. */
  solid?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel ?? label}
      aria-pressed={active}
      className="flex flex-col items-center gap-1 text-foreground drop-shadow-md transition-transform active:scale-90 disabled:opacity-50"
    >
      <Icon
        className={cn("size-7", active && activeClass)}
        strokeWidth={1.75}
        fill={active || solid ? "currentColor" : "none"}
      />
      <span className="text-[0.6875rem] font-semibold">{label}</span>
    </button>
  );
}

function VideoPostCard({ post, social = false, preview: previewProp = false, upNext = false, moderate = false, onActive, onExclude }: { post: VideoPost; social?: boolean; /** Groupe : modération des publications des autres membres. */ moderate?: boolean; /** Fil multiformat : la vidéo est une carte qui ouvre le lecteur immersif. */ preview?: boolean; upNext?: boolean; onActive: (id: string) => void; onExclude: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [failed, setFailed] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [ratio, setRatio] = useState<number | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [time, setTime] = useState(post.trimStart);
  const [duration, setDuration] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(post.title);
  const [editCaption, setEditCaption] = useState(post.caption ?? "");
  const [savingEdit, setSavingEdit] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [gifting, setGifting] = useState(false);
  const [reserving, setReserving] = useState(false);
  const access = usePaymentAccess();
  const [expanded, setExpanded] = useState(false);
  const [liked, setLiked] = useState(post.likedByMe);
  const [likes, setLikes] = useState(post.likesCount);
  const [saved, setSaved] = useState(post.savedByMe);
  const [saves, setSaves] = useState(post.savesCount);
  const viewRecorded = useRef(false);
  const recordConsultation=useServerFn(recordPostConsultation);
  const visitId=useRef<string|null>(null);
  const visibleVisit=useRef(false);
  const lastPlayback=useRef(post.trimStart);
  const playedSeconds=useRef(0);
  const [views, setViews] = useState(post.viewsCount);
  useEffect(() => {setViews(post.viewsCount);}, [post.viewsCount]);
  function resetVisit(){viewRecorded.current=false;visitId.current=null;playedSeconds.current=0;lastPlayback.current=ref.current?.currentTime??post.trimStart;}
  // Une consultation = 1 seconde réellement affichée/lue ; pause et buffering ne créent pas une nouvelle consultation.
  const recordView = () => {
    if (viewRecorded.current) return;
    viewRecorded.current = true;
    const eventId=visitId.current??crypto.randomUUID();visitId.current=eventId;
    void recordConsultation({data:{postId:post.id,eventId}}).then(c=>{setViews(c.total);},()=>{if(visitId.current===eventId)viewRecorded.current=false;});
  };
  const { prefs } = useSettings();
  const data = useDataMode();
  const [onScreen, setOnScreen] = useState(false);
  useTrimPlayback(ref, post.trimStart, post.trimEnd, post.volume);

  useEffect(() => {
    setLiked(post.likedByMe);
    setLikes(post.likesCount);
    setSaved(post.savedByMe);
    setSaves(post.savesCount);
  }, [post.likedByMe, post.likesCount, post.savedByMe, post.savesCount]);

  const isOwner = user?.id === post.authorId;
  const countsHidden = Boolean(post.extras?.countsHidden);
  const isImage = post.kind === "image";
  const isText = post.kind === "text";
  const preview = previewProp && post.kind === "video";
  /** Lecteur immersif : toute vidéo, sauf sa carte d'aperçu dans le fil multiformat. */
  const isVideo = post.kind === "video" && !preview;
  const replay = isLiveReplay(post.category);
  const fit = videoFit(ratio, replay);
  const [imageFailed, setImageFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const img = imgRef.current;
    if (!isImage || !img || typeof IntersectionObserver === "undefined") return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const schedule=()=>{clearTimeout(t);if(visibleVisit.current&&document.visibilityState==='visible'&&img.complete&&img.naturalWidth>0)t=setTimeout(recordView,1000);};
    const o = new IntersectionObserver(([e]) => {
      const visible=Boolean(e&&e.intersectionRatio>=0.6);
      if(newViewVisit(visibleVisit.current,visible))resetVisit();
      visibleVisit.current=visible;schedule();
    }, { threshold: [0, 0.6] });
    img.addEventListener('load',schedule);document.addEventListener('visibilitychange',schedule);
    o.observe(img);
    return () => { clearTimeout(t); o.disconnect();img.removeEventListener('load',schedule);document.removeEventListener('visibilitychange',schedule); };
  }, [isImage, post.id]);

  // Proportions réelles : image déjà chargée, ou image de prévisualisation d'une vidéo avant lecture.
  useEffect(() => {
    const img = imgRef.current;
    if (isImage && img?.complete && img.naturalWidth && img.naturalHeight) setRatio(img.naturalWidth / img.naturalHeight);
    if (post.kind !== "video" || !post.coverUrl) return;
    const probe = new Image();
    probe.onload = () => setRatio((r) => r ?? (probe.naturalWidth && probe.naturalHeight ? probe.naturalWidth / probe.naturalHeight : null));
    probe.src = post.coverUrl;
    return () => { probe.onload = null; };
  }, [isImage, post.kind, post.coverUrl]);

  // Anciennes vidéos sans couverture : le propriétaire génère la miniature une fois.
  useEffect(() => {
    if (!isOwner || !user || post.kind !== "video" || post.coverUrl || !post.mediaUrl) return;
    let cancelled = false;
    void uploadVideoThumbnail(user.id, post.mediaUrl, post.trimStart).then(async (path) => {
      if (!path || cancelled) return;
      const { error } = await supabase.from("posts").update({ cover_path: path }).eq("id", post.id);
      if (error) await supabase.storage.from("videos").remove([path]);
    });
    return () => {
      cancelled = true;
    };
  }, [isOwner, user, post.id, post.kind, post.coverUrl, post.mediaUrl, post.trimStart]);

  const end = post.trimEnd && post.trimEnd > post.trimStart ? post.trimEnd : duration;

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const onPlay = () => {
      claimPlayback(video);
      setPlaying(true);
    };
    const onPause = () => { setPlaying(false); setBuffering(false); };
    const onWaiting = () => setBuffering(true);
    const onReady = () => setBuffering(false);
    const onTime = () => {
      const current=video.currentTime;
      if(isReplay(lastPlayback.current,current,post.trimStart))resetVisit();
      const delta=current-lastPlayback.current;
      if(!video.paused&&!video.seeking&&video.readyState>=3&&document.visibilityState==='visible'&&delta>0&&delta<1)playedSeconds.current+=delta;
      lastPlayback.current=current;
      if(playedSeconds.current>=1)recordView();
      setTime(current);
    };
    const onVolume = () => setMuted(video.muted);
    const onMeta = () => {
      setDuration(video.duration || 0);
      if (video.videoWidth && video.videoHeight) setRatio(video.videoWidth / video.videoHeight);
    };
    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    video.addEventListener("waiting", onWaiting);
    video.addEventListener("playing", onReady);
    video.addEventListener("canplay", onReady);
    video.addEventListener("timeupdate", onTime);
    video.addEventListener("volumechange", onVolume);
    video.addEventListener("loadedmetadata", onMeta);
    if (video.readyState >= 1) onMeta();
    return () => {
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("playing", onReady);
      video.removeEventListener("canplay", onReady);
      video.removeEventListener("timeupdate", onTime);
      video.removeEventListener("volumechange", onVolume);
      video.removeEventListener("loadedmetadata", onMeta);
      video.pause();
      if (activeVideo === video) activeVideo = null;
    };
  }, [post.mediaUrl, post.id, user]);

  // Lecture automatique de la vidéo visible ; arrêt (image et son) dès qu'elle sort de l'écran.
  useEffect(() => {
    const video = ref.current;
    if (!video || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        const visible = entry.intersectionRatio >= AUTOPLAY_VISIBLE_RATIO;
        if(newViewVisit(visibleVisit.current,visible))resetVisit();
        visibleVisit.current=visible;
        setOnScreen(visible);
        if (visible) {
          onActive(post.id);
          if (!video.paused) return;
          if (!shouldAutoplay(prefs.autoplay, data.connection, prefs.data_saver)) return;
          if (!autoplayAllowed(data.mode, data.heavyWifiOnly, data.connection)) return;
          video.muted = prefs.start_muted || !soundUnlocked;
          claimPlayback(video);
          video.play().catch(() => {
            // Le navigateur refuse le son sans geste de l'utilisateur : on démarre sans le son.
            video.muted = true;
            void video.play().catch(() => undefined);
          });
        } else if (!video.paused) {
          video.pause();
        }
      },
      { threshold: [0, AUTOPLAY_VISIBLE_RATIO, 1] },
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, [post.mediaUrl, prefs.autoplay, prefs.data_saver, prefs.start_muted, data.mode, data.heavyWifiOnly, data.connection]);

  function requireUser(): boolean {
    if (user) return true;
    void navigate({ to: "/connexion" });
    return false;
  }

  function togglePlay() {
    const video = ref.current;
    if (!video) return;
    if (video.paused) {
      if (post.volume > 0) {
        video.muted = false;
        soundUnlocked = true;
      }
      claimPlayback(video);
      void video.play().catch(() => undefined);
    } else video.pause();
  }

  /** Nouvel essai après un échec de chargement : le fichier est redemandé puis relancé. */
  function retryPlayback() {
    const video = ref.current;
    if (!video) return;
    setFailed(false);
    video.load();
    claimPlayback(video);
    void video.play().catch(() => undefined);
  }

  function openFullscreen() {
    const video = ref.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    const box = boxRef.current;
    if (!video) return;
    if (box?.requestFullscreen) void box.requestFullscreen().catch(() => video.webkitEnterFullscreen?.());
    else video.webkitEnterFullscreen?.();
  }

  function toggleMute() {
    const video = ref.current;
    if (!video) return;
    video.muted = !video.muted;
    if (!video.muted) soundUnlocked = true;
  }

  async function toggleLike() {
    if (!requireUser() || !user) return;
    const next = !liked;
    setLiked(next);
    setLikes((n) => n + (next ? 1 : -1));
    if (!navigator.onLine) return queueAction(user.id, { kind: "like", postId: post.id, on: next, at: Date.now() });
    const { error: likeError } = next
      ? await supabase.from("post_likes").insert({ post_id: post.id, user_id: user.id })
      : await supabase.from("post_likes").delete().eq("post_id", post.id).eq("user_id", user.id);
    if (likeError) {
      setLiked(!next);
      setLikes((n) => n + (next ? -1 : 1));
      setError("Action impossible. Réessayez.");
    }
  }

  async function toggleSave() {
    if (!requireUser() || !user) return;
    const next = !saved;
    setSaved(next);
    setSaves((n) => n + (next ? 1 : -1));
    if (!navigator.onLine) return queueAction(user.id, { kind: "save", postId: post.id, on: next, at: Date.now() });
    const { error: saveError } = next
      ? await supabase.from("post_saves").insert({ post_id: post.id, user_id: user.id })
      : await supabase.from("post_saves").delete().eq("post_id", post.id).eq("user_id", user.id);
    if (saveError) {
      setSaved(!next);
      setSaves((n) => n + (next ? -1 : 1));
      setError("Action impossible. Réessayez.");
    }
  }

  async function handleSaveEdit() {
    const title = editTitle.trim();
    if (isText && !editCaption.trim()) {
      setError("Le texte de la publication ne peut pas être vide.");
      return;
    }
    setSavingEdit(true);
    setError(null);
    const { error: updateError } = await supabase
      .from("posts")
      .update({ title, caption: editCaption.trim() ? editCaption.trim() : null })
      .eq("id", post.id);
    setSavingEdit(false);
    if (updateError) {
      setError("Modification impossible. Réessayez.");
      return;
    }
    setEditing(false);
    await queryClient.invalidateQueries({ queryKey: ["posts"] });
  }

  async function handleShare() {
    ref.current?.pause();
    if (post.kind === "video") {
      setShareOpen(true);
      return;
    }
    const url = postShareUrl("https://panu.site", post.id);
    const outcome = await shareLink({ url, title: `${post.title || "Publication"} — ${post.authorDisplayName} sur PANU` });
    if (outcome === "native" || outcome === "copied") {
      const channel = outcome === "native" ? "natif" : "lien";
      if (user) void supabase.rpc("record_post_share", { _post_id: post.id, _channel: channel });
      else void publicInteraction({ data: { kind: "post", id: post.id, action: "share", channel } }).catch(() => undefined);
    }
    if (outcome === "copied") toast.success("Lien copié");
    else if (outcome === "failed") window.prompt("Copiez le lien de la publication :", url);
  }

  function handleRemix(mode: "composition" | "audio" = "composition") {
    if (!canRemix(post)) {
      setError("Le créateur n'autorise pas le remix de cette publication.");
      return;
    }
    if (!requireUser()) return;
    ref.current?.pause();
    void navigate({ to: "/creer/remix", search: { source: post.id, mode } });
  }

  async function togglePremium() {
    setMenuOpen(false);
    setReserving(true);
    const { error: failure } = await supabase.rpc("post_set_premium", { _post: post.id, _on: !post.premiumOnly });
    setReserving(false);
    if (failure) { toast.error(failure.message); return; }
    toast.success(post.premiumOnly ? "Publication ouverte à tous" : "Publication réservée aux abonnés Premium");
    await queryClient.invalidateQueries({ queryKey: ["posts"] });
  }
  async function removeFromGroup() {
    if (!window.confirm("Retirer cette publication du groupe ? Elle sera supprimée.")) return;
    setDeleting(true);
    const { error: removeError } = await supabase.rpc("group_remove_post", { _post: post.id });
    setDeleting(false);
    setMenuOpen(false);
    if (removeError) { setError("Retrait impossible. Réessayez."); return; }
    await queryClient.invalidateQueries({ queryKey: ["posts"] });
  }

  async function handleDelete() {
    setMenuOpen(false);
    if (!window.confirm("Supprimer définitivement cette publication ?")) return;
    setDeleting(true);
    setError(null);
    const { error: deleteError } = await supabase.from("posts").delete().eq("id", post.id);
    if (deleteError) {
      setDeleting(false);
      setError("Suppression impossible. Réessayez.");
      return;
    }
    if (post.mediaPath) await supabase.storage.from("videos").remove([post.mediaPath]);
    await queryClient.invalidateQueries({ queryKey: ["posts"] });
  }

  const overlayBtn =
    "flex size-9 items-center justify-center rounded-full bg-background/40 text-foreground backdrop-blur-sm";

  return (
    <article data-post-id={post.id} className={cn("snap-start", isVideo ? "p-0" : social ? "scroll-mt-20 px-1.5 py-1" : "scroll-mt-20 px-3 py-2", ((social && !isVideo) || isText) && "social-feed", isText && "text-post", isVideo && "immersive-video")}>
      <div className="post-frame relative h-[calc(100dvh-17rem)] min-h-[26rem] w-full overflow-hidden rounded-3xl border border-border bg-card">
        {isText ? null : <div
          ref={boxRef}
          className="post-media-box absolute inset-0"
          data-fit={isVideo ? fit : undefined}
          style={ratio ? ({ "--media-ar": String(ratio) } as React.CSSProperties) : undefined}
        >
        {post.locked ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-surface-gradient px-6 text-center">
            <span className="flex size-14 items-center justify-center rounded-full bg-media-scrim text-gold"><Lock className="size-7" aria-hidden /></span>
            <p className="text-sm font-semibold text-foreground">{isImage ? "Photo réservée" : "Vidéo réservée"} aux abonnés Premium</p>
            <Link to="/abonnement" className="rounded-full bg-gold px-4 py-2 text-sm font-semibold text-gold-foreground">Voir les offres</Link>
          </div>
        ) : preview ? (
          <Link to="/p/$postId" params={{ postId: post.id }} aria-label={`Regarder la vidéo${post.title ? ` « ${post.title} »` : ""} de ${post.authorDisplayName}`} className="absolute inset-0 block">
            {post.coverUrl ? (
              <img src={post.coverUrl} alt="" loading="lazy" decoding="async" className="post-media absolute inset-0 size-full object-cover" />
            ) : post.mediaUrl ? (
              <video src={post.mediaUrl} muted playsInline preload={data.mode === "max" ? "none" : "metadata"} onLoadedMetadata={(e) => { const v = e.currentTarget; if (v.videoWidth && v.videoHeight) setRatio(v.videoWidth / v.videoHeight); }} className="post-media pointer-events-none absolute inset-0 size-full object-cover" />
            ) : null}
            <span className="absolute top-1/2 left-1/2 flex size-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-on-media/70 bg-media-scrim text-on-media backdrop-blur-sm">
              <Play className="ml-0.5 size-7" fill="currentColor" strokeWidth={1.5} />
            </span>
            {post.mediaDuration ? <span className="absolute right-2 bottom-2 rounded-md bg-media-scrim px-1.5 py-0.5 text-xs font-semibold text-on-media tabular-nums">{clock(post.trimEnd && post.trimEnd > post.trimStart ? post.trimEnd - post.trimStart : post.mediaDuration - post.trimStart)}</span> : null}
            {replay ? <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md bg-live-red px-2 py-0.5 text-xs font-bold text-on-media"><Radio className="size-3.5" aria-hidden />{LIVE_REPLAY_BADGE}</span> : null}
          </Link>
        ) : isImage && post.mediaUrl && imageFailed ? (
          <p role="alert" className="absolute inset-0 flex items-center justify-center bg-card px-4 text-center text-sm text-muted-foreground">
            Image impossible à charger pour le moment.
          </p>
        ) : isImage && post.mediaUrl ? (
          <img ref={imgRef} onError={() => setImageFailed(true)} onLoad={(e) => { const i = e.currentTarget; if (i.naturalWidth && i.naturalHeight) setRatio(i.naturalWidth / i.naturalHeight); }} src={post.mediaUrl} alt={post.title || post.caption?.slice(0, 80) || "Photo"} loading="lazy" decoding="async" className="post-media absolute inset-0 size-full object-cover" />
        ) : post.mediaUrl ? (
          <>
            {post.kind === "audio" ? (
              post.coverUrl ? (
                <img src={post.coverUrl} alt="" loading="lazy" decoding="async" className="post-media absolute inset-0 size-full object-cover" />
              ) : (
                <div className="post-media absolute inset-0 flex items-center justify-center bg-surface-gradient">
                  <Music2 className="size-16 text-accent" strokeWidth={1.25} />
                </div>
              )
            ) : null}
            {isVideo && post.coverUrl && fit === "contain" ? <img src={post.coverUrl} alt="" aria-hidden className="post-media-ambient absolute inset-0 size-full object-cover" /> : null}
            <video
              ref={ref}
              src={post.mediaUrl}
              poster={post.coverUrl ?? undefined}
              playsInline
              muted
              preload={playing ? "auto" : videoPreload(data.mode, onScreen, upNext)}
              onClick={togglePlay}
              onError={() => setFailed(true)}
              onLoadedData={() => setFailed(false)}
              className={cn(
                "post-media absolute inset-0 size-full",
                post.kind === "audio" ? "opacity-0" : "bg-transparent",
                "object-contain",
              )}
            />
            {failed && post.kind === "video" ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-card">
                {post.coverUrl ? (
                  <img src={post.coverUrl} alt={post.title} className="absolute inset-0 size-full object-cover" />
                ) : null}
                <p className="relative rounded-full bg-media-scrim px-3 py-1 text-xs text-on-media">
                  Lecture impossible pour le moment.
                </p>
                <button type="button" onClick={retryPlayback} className="relative flex h-10 items-center gap-2 rounded-full bg-media-scrim px-4 text-sm font-semibold text-on-media">
                  <RotateCw className="size-4" /> Réessayer
                </button>
              </div>
            ) : null}
          </>
        ) : (
          <p className="absolute inset-0 flex items-center justify-center px-4 text-center text-sm text-muted-foreground">
            Publication momentanément indisponible.
          </p>
        )}

        {/* Dégradés de lisibilité */}
        <div className="post-shade pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-background/80 to-transparent" />
        <div className="post-shade pointer-events-none absolute inset-x-0 bottom-0 h-60 bg-gradient-to-t from-background/95 via-background/55 to-transparent" />

        <VideoOverlayText text={post.overlayText} className="top-20" />

        {buffering && playing && !failed ? (
          <span role="status" aria-label="Chargement de la vidéo" className="pointer-events-none absolute top-1/2 left-1/2 flex size-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-media-scrim text-on-media">
            <Loader2 className="size-6 animate-spin" />
          </span>
        ) : null}

        {post.mediaUrl && !isImage && !preview && !playing && !failed ? (
          <button
            type="button"
            onClick={togglePlay}
            aria-label="Lire"
            className="absolute top-1/2 left-1/2 flex size-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-background/50 text-foreground backdrop-blur-sm"
          >
            <Play className="ml-1 size-8" fill="currentColor" strokeWidth={1.5} />
          </button>
        ) : null}

        {post.mediaUrl && !isImage && !preview ? (
          <div className="post-playback-controls absolute right-3 bottom-6 z-[1] flex items-center gap-2">
            {end > 0 ? (
              <span className="text-[0.6875rem] font-medium text-foreground/85 tabular-nums drop-shadow-md">
                {clock(Math.max(0, time - post.trimStart))} / {clock(end - post.trimStart)}
              </span>
            ) : null}
            {post.kind === "video" ? (
              <button type="button" onClick={openFullscreen} aria-label="Plein écran" className="flex size-9 items-center justify-center rounded-full bg-background/50 text-foreground backdrop-blur-sm">
                <Maximize2 className="size-4" />
              </button>
            ) : null}
            {post.volume > 0 ? (
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? "Activer le son" : "Couper le son"}
                className="flex size-9 items-center justify-center rounded-full bg-background/50 text-foreground backdrop-blur-sm"
              >
                {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
              </button>
            ) : null}
          </div>
        ) : null}

        {post.mediaUrl && !isImage && !preview && end > post.trimStart ? (
          <input
            type="range"
            aria-label="Position dans la lecture"
            min={post.trimStart}
            max={end}
            step={0.1}
            value={Math.min(Math.max(time, post.trimStart), end)}
            onChange={(e) => {
              if (ref.current) ref.current.currentTime = Number(e.target.value);
            }}
            className="post-seek absolute inset-x-4 bottom-1.5 z-[1] h-1 accent-gold"
          />
        ) : null}

        </div>}

        {/* En-tête créateur */}
        <div className="post-author absolute inset-x-0 top-0 flex items-center gap-2 p-3">
          <Link
            to="/@{$username}"
            params={{ username: post.authorUsername }}
            className="flex min-w-0 flex-1 items-center gap-2.5"
          >
            <span className="rounded-full bg-brand p-0.5">
              <ProfileAvatar url={post.authorAvatarUrl} alt={`Avatar de ${post.authorDisplayName}`} size="sm" />
            </span>
            <span className="min-w-0 drop-shadow-md">
              <span className="flex items-center gap-1 text-sm font-bold text-foreground">
                <span className="truncate">{post.authorDisplayName}</span>
                {post.authorVerified ? <BadgeCheck role="img" aria-label="Compte certifié Panu Verified" className="size-4 shrink-0 fill-electric text-on-media" /> : null}
              </span>
              <span className="flex items-center gap-1 truncate text-xs text-foreground/80">
                {post.authorLocation && !isVideo ? (
                  <>
                    <MapPin className="size-3 shrink-0" />
                    <span className="truncate">{post.authorLocation}</span> ·
                  </>
                ) : (
                  <span className="truncate">@{post.authorUsername} ·</span>
                )}
                <span className="shrink-0">{timeAgo(post.createdAt)}</span>
                {isVideo && !countsHidden ? <span className="flex shrink-0 items-center gap-1">· <PostViews total={views} compact /></span> : null}
              </span>
            </span>
          </Link>
          {isOwner || isVideo ? null : <FollowButton profileId={post.authorId} username={post.authorUsername} compact />}
          {user ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-label="Options de la publication"
                aria-expanded={menuOpen}
                className={overlayBtn}
              >
                <MoreVertical className="size-4" />
              </button>
              {menuOpen && !isOwner ? (
                <div className="absolute top-11 right-0 z-10 w-44 overflow-hidden rounded-xl border border-border bg-popover text-sm shadow-glow">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      ref.current?.pause();
                      setReporting(true);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-foreground hover:bg-muted"
                  >
                    <Flag className="size-4" /> Signaler
                  </button>
                  {moderate ? (
                    <button type="button" disabled={deleting} onClick={() => void removeFromGroup()} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-destructive hover:bg-muted">
                      <Trash2 className="size-4" /> Retirer du groupe
                    </button>
                  ) : null}
                  <Link to="/parametres/$section" params={{ section: "donnees" }} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-foreground hover:bg-muted">
                    <Gauge className="size-4" /> Économie de données
                  </Link>
                </div>
              ) : null}
              {menuOpen && isOwner ? (
                <div className="absolute top-11 right-0 z-10 w-44 overflow-hidden rounded-xl border border-border bg-popover text-sm shadow-glow">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      ref.current?.pause();
                      setEditing(true);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-foreground hover:bg-muted"
                  >
                    <PencilLine className="size-4" /> Modifier
                  </button>
                  {access.test ? (
                    <Link to="/booster" search={{ publication: post.id }} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-foreground hover:bg-muted">
                      <Rocket className="size-4" /> Booster
                    </Link>
                  ) : null}
                  {(access.test || post.premiumOnly) && (post.kind === "video" || isImage) ? (
                    <button type="button" disabled={reserving} onClick={() => void togglePremium()} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-foreground hover:bg-muted">
                      <Lock className="size-4 shrink-0" /> {post.premiumOnly ? "Ouvrir à tous" : "Réserver aux abonnés"}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => void handleDelete()}
                    className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-destructive hover:bg-muted"
                  >
                    <Trash2 className="size-4" /> Supprimer
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Titre + légende + son */}
        <div className="post-caption absolute inset-x-0 bottom-0 space-y-1.5 pr-20 pb-6 pl-4">
          {isLiveReplay(post.category) ? <span className="inline-flex items-center gap-1 rounded-full bg-live-red px-2.5 py-0.5 text-xs font-semibold text-on-media"><Radio className="size-3.5" aria-hidden />{LIVE_REPLAY_BADGE}</span> : null}
          {post.premiumOnly ? <span className="mr-1 inline-flex items-center gap-1 rounded-full bg-gold px-2.5 py-0.5 text-xs font-semibold text-gold-foreground"><Lock className="size-3.5" aria-hidden />Abonnés Premium</span> : null}
          {post.title ? <h3 className="text-base font-bold break-words text-foreground drop-shadow-md">{post.title}</h3> : null}
          {post.caption ? (
            <p
              className={cn(
                "whitespace-pre-line break-words text-foreground/90 drop-shadow-md",
                isText ? "text-[0.9375rem] leading-relaxed text-foreground" : "text-sm",
                !expanded && (isText ? "line-clamp-[10]" : "line-clamp-2"),
              )}
            >
              <Caption text={post.caption} />
            </p>
          ) : null}
          {post.caption && (isText ? post.caption.length > 400 || post.caption.split("\n").length > 10 : post.caption.length > 90) ? (
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              className="text-xs font-semibold text-foreground"
            >
              {expanded ? "Moins" : "Plus"}
            </button>
          ) : null}
          <PostExtrasView post={post} />
          {post.remixOf ? (
            <Link to="/p/$postId" params={{ postId: post.remixOf }} className="flex items-center gap-1 text-xs font-medium text-foreground/85 underline decoration-foreground/40">
              <Repeat2 className="size-3.5 shrink-0" />
              <span className="truncate">Remix{post.remixOfUsername ? ` de @${post.remixOfUsername}` : ""} · Voir la publication source</span>
            </Link>
          ) : null}
          {!isImage && !isText ? (
            <p className="flex max-w-full items-center gap-1.5 truncate text-xs text-foreground/85">
              <Music2 className="size-3.5 shrink-0" /> Son original - {post.authorUsername}
            </p>
          ) : null}
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </div>

        {/* Barre d'actions */}
        <div className="post-actions absolute right-2 bottom-24 flex flex-col items-center gap-4">
          {isVideo && !isOwner ? <span className="mb-2"><FollowButton profileId={post.authorId} username={post.authorUsername} avatarUrl={post.authorAvatarUrl} avatarMode /></span> : null}
          {isVideo && isOwner ? (
            <Link to="/@{$username}" params={{ username: post.authorUsername }} aria-label="Mon profil" className="block rounded-full bg-brand p-0.5 drop-shadow-md">
              <ProfileAvatar url={post.authorAvatarUrl} alt="Mon avatar" size="sm" />
            </Link>
          ) : null}
          {isVideo || countsHidden ? null : <span className="max-w-36 rounded-md bg-media-scrim px-2 py-1 text-on-media"><PostViews total={views}/></span>}
          <RailButton
            icon={Heart}
            label={prefs.show_reaction_counts && !countsHidden ? compactCount(likes) : "J'aime"}
            ariaLabel={liked ? "Retirer le j'aime" : "J'aime"}
            active={liked}
            activeClass="text-destructive"
            solid={isVideo}
            onClick={() => void toggleLike()}
          />
          <RailButton
            icon={MessageCircle}
            label={compactCount(post.commentsCount)}
            ariaLabel="Commentaires"
            solid={isVideo}
            onClick={() => {
              ref.current?.pause();
              setShowComments(true);
            }}
          />
          <RailButton
            icon={Bookmark}
            label={compactCount(saves)}
            ariaLabel={saved ? "Retirer des enregistrements" : "Enregistrer"}
            active={saved}
            activeClass="text-gold"
            solid={isVideo}
            onClick={() => void toggleSave()}
          />
          {isVideo && !post.locked && (post.allowRemix || isOwner) ? <RailButton icon={Repeat2} label="Remixer" onClick={() => handleRemix()} /> : null}
          {isOwner && access.test ? <RailButton icon={Rocket} label="Booster" ariaLabel="Booster cette publication" solid={isVideo} onClick={() => void navigate({ to: "/booster", search: { publication: post.id } })} /> : null}
          <RailButton
            icon={Share2}
            label="Partager"
            solid={isVideo}
            onClick={handleShare}
          />
          {isVideo && !post.locked && (post.allowRemix || isOwner) ? <RailButton icon={Music2} label="Ce son" ariaLabel="Utiliser ce son" onClick={() => handleRemix("audio")} /> : null}
          {!preview && canReuseSound(post, user?.id) ? <RailButton icon={Music2} label="Ce son" ariaLabel="Utiliser ce son" onClick={() => { if (!requireUser()) return; ref.current?.pause(); void navigate({ to: "/creer/video", search: { son: post.id } }); }} /> : null}
          {!isOwner ? (
            <RailButton
              icon={Gift}
              label="Cadeau"
              ariaLabel="Envoyer un cadeau"
              activeClass="text-gold"
              onClick={() => {
                if (!user) { toast.info("Connectez-vous pour envoyer un cadeau."); return; }
                ref.current?.pause();
                setGifting(true);
              }}
            />
          ) : null}
          {post.source === "ai" ? (
            <span title="Créée avec l'IA" className="flex size-9 items-center justify-center rounded-full bg-gold text-gold-foreground">
              <Sparkles className="size-4" strokeWidth={2} />
            </span>
          ) : null}
        </div>

        {editing ? (
          <div className="absolute inset-0 z-10 flex flex-col justify-end bg-background/80 p-4 backdrop-blur-sm">
            <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
              <h3 className="text-sm font-semibold text-foreground">Modifier la publication</h3>
              <label className="block text-xs text-muted-foreground">
                Titre
                <input
                  value={editTitle}
                  maxLength={VIDEO_TITLE_MAX}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                />
              </label>
              <label className="block text-xs text-muted-foreground">
                Légende et #hashtags
                <textarea
                  value={editCaption}
                  rows={3}
                  maxLength={VIDEO_CAPTION_MAX}
                  onChange={(e) => setEditCaption(e.target.value)}
                  className="mt-1 w-full resize-none rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                />
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setEditTitle(post.title);
                    setEditCaption(post.caption ?? "");
                  }}
                  className="h-10 flex-1 rounded-full border border-border text-sm font-semibold text-foreground"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => void handleSaveEdit()}
                  className="flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-brand text-sm font-semibold text-primary-foreground disabled:opacity-60"
                >
                  {savingEdit ? <Loader2 className="size-4 animate-spin" /> : null}
                  Enregistrer
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
      {reporting ? <ReportPostDialog postId={post.id} onClose={() => setReporting(false)} /> : null}
      {gifting ? <PostGiftSheet postId={post.id} authorName={post.authorDisplayName || post.authorUsername} onClose={() => setGifting(false)} /> : null}
      {showComments ? <CommentsSheet postId={post.id} onClose={() => setShowComments(false)} /> : null}
      {post.kind === "video" ? <VideoShareSheet post={post} open={shareOpen} onOpenChange={setShareOpen} onReport={() => setReporting(true)} onNotInterested={() => { onExclude(); toast.success("Publication masquée sur cet appareil."); }} /> : null}
    </article>
  );
}

type FeedPage = { posts: VideoPost[]; done: boolean };

/**
 * Liste des publications (fil d'accueil, profil d'un auteur, recherche) chargée page par page.
 * Avec `postId`, la publication ouverte est suivie du fil vidéo continu : on ne reste jamais sur une seule vidéo.
 */
export function VideoPostList({
  authorId,
  postId,
  groupId,
  canModerate = false,
  mode = "recent",
  filter,
  emptyTitle,
  emptyDescription,
  emptyAction,
  social = false,
  interlude,
}: {
  authorId?: string | undefined;
  postId?: string | undefined;
  /** Fil d'un groupe : publications de ce groupe uniquement. */
  groupId?: string | undefined;
  /** Dans un groupe : la personne peut retirer les publications des autres membres. */
  canModerate?: boolean;
  mode?: FeedMode;
  /** Compact home presentation with unchanged playback and interaction handlers. */
  social?: boolean;
  /** Filtre local (recherche, catégorie) appliqué aux publications chargées. */
  filter?: ((post: VideoPost) => boolean) | undefined;
  filterKey?: string | undefined;
  emptyTitle: string;
  emptyDescription: string;
  emptyAction?: ReactNode;
  /** Bloc inséré après les deux premières publications (tendances de l'accueil). */
  interlude?: ReactNode;
}) {
  const { user } = useAuth();
  const { prefs } = useSettings();
  const preview = social && !postId;
  const viewerKey = user?.id ?? "invite";
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [activeId, setActiveId] = useState<string | null>(null);
  useEffect(() => { setExcluded(readFeedExclusions(viewerKey)); }, [viewerKey]);

  // Défilement « une vidéo par écran » : la page s'aligne sur la vidéo la plus proche
  // (strictement dans le fil vidéo ouvert depuis une publication).
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.style.scrollSnapType;
    root.style.scrollSnapType = postId ? "y mandatory" : preview ? "none" : "y proximity";
    return () => {
      root.style.scrollSnapType = previous;
    };
  }, [postId, preview]);

  // Le lecteur occupe exactement l'espace entre l'en-tête et la navigation basse, mesurés sur l'écran réel.
  useEffect(() => {
    const root = document.documentElement;
    const header = document.querySelector<HTMLElement>("header");
    const nav = document.getElementById("menu-principal");
    const measure = () => {
      if (header) root.style.setProperty("--shell-top", `${header.offsetHeight}px`);
      if (nav) root.style.setProperty("--shell-bottom", `${nav.offsetHeight}px`);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    if (header) observer.observe(header);
    if (nav) observer.observe(nav);
    return () => observer.disconnect();
  }, []);

  const pageSize = postId ? VIDEO_FEED_PAGE : FEED_PAGE_SIZE;
  const query = useInfiniteQuery({
    queryKey: groupId ? ["posts", "group", groupId, "pages"] : [...videoPostsKey(authorId), mode, postId ?? "", "pages"],
    // Les liens des médias restent valides 6 h : on les garde pour ne pas retélécharger les mêmes images.
    staleTime: 5 * 60 * 1000,
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<FeedPage> => {
      if (postId) {
        const [opened, feed] = await Promise.all([
          pageParam === 0 ? listPosts({ data: { postId } }) : Promise.resolve<VideoPost[]>([]),
          listVideoFeed({ data: { offset: pageParam } }),
        ]);
        // Publication introuvable : on l'annonce au lieu de montrer autre chose à sa place.
        if (pageParam === 0 && opened.length === 0) return { posts: [], done: true };
        return { posts: [...opened, ...feed.posts], done: feed.done };
      }
      if (groupId) {
        const rows = await fetchGroupPosts({ data: { groupId, offset: pageParam, limit: FEED_PAGE_SIZE } });
        return { posts: rows, done: !feedHasMore(rows.length, FEED_PAGE_SIZE) };
      }
      const posts = await listPosts({ data: { mode, ...(authorId ? { authorId } : {}), offset: pageParam, limit: FEED_PAGE_SIZE } });
      return { posts, done: !feedHasMore(posts.length, FEED_PAGE_SIZE) };
    },
    getNextPageParam: (last, pages) => (last.done ? undefined : pages.length * pageSize),
  });
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;

  const loaded = dedupeById(query.data?.pages.flatMap((page) => page.posts) ?? []);
  const byPrefs = authorId || postId || groupId ? loaded : loaded.filter((p) => postMatchesFeedPrefs(prefs, p, user?.id));
  const visiblePosts = byPrefs.filter((post) => !excluded.has(post.id));
  const posts = filter ? visiblePosts.filter(filter) : visiblePosts;
  const activeIndex = activeId ? posts.findIndex((p) => p.id === activeId) : -1;
  const upNextId = activeIndex >= 0 ? posts[activeIndex + 1]?.id : posts[0]?.id;

  // Chargement anticipé : la page suivante est demandée avant d'atteindre la dernière vidéo.
  useEffect(() => {
    if (activeIndex >= 0 && activeIndex >= posts.length - 3 && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [activeIndex, posts.length, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const sentinel = useRef<IntersectionObserver | null>(null);
  const sentinelRef = (el: HTMLDivElement | null) => {
    sentinel.current?.disconnect();
    if (!el || typeof IntersectionObserver === "undefined") return;
    sentinel.current = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: "800px 0px" },
    );
    sentinel.current.observe(el);
  };

  if (query.isPending) {
    return preview ? <div role="status" aria-label="Chargement des publications" className="mx-1.5 my-1 h-72 animate-pulse rounded-xl bg-surface" /> : <div className="immersive-video"><div className="post-frame w-full animate-pulse bg-surface" /></div>;
  }
  if (query.isError) {
    return (
      <div role="alert" className="px-4 py-10 text-center">
        <p className="text-sm text-muted-foreground">{query.error.message}</p>
        <button
          type="button"
          onClick={() => void query.refetch()}
          className="mt-4 inline-flex h-10 items-center justify-center rounded-full bg-brand px-5 text-sm font-semibold text-primary-foreground"
        >
          Réessayer
        </button>
      </div>
    );
  }
  if (posts.length === 0 && !hasNextPage) {
    return <EmptyState icon={Video} title={emptyTitle} description={emptyDescription} action={emptyAction} />;
  }
  return (
    <div className="flex flex-col">
      {posts.map((post, index) => (
        <Fragment key={post.id}>
        <VideoPostCard post={post} social={social} preview={preview} moderate={canModerate} upNext={post.id === upNextId} onActive={setActiveId} onExclude={() => setExcluded(excludeFeedPost(viewerKey, post.id))} />
        {interlude && index === Math.min(1, posts.length - 1) ? interlude : null}
        </Fragment>
      ))}
      {hasNextPage ? (
        <div ref={sentinelRef} role="status" className="flex h-12 items-center justify-center text-muted-foreground">
          <Loader2 className="size-5 animate-spin" aria-label="Chargement des publications suivantes" />
        </div>
      ) : null}
    </div>
  );
}
