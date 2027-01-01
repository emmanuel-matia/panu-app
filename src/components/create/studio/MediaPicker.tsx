import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Camera, Check, ChevronDown, ChevronLeft, ChevronRight, FolderOpen, Images, MoreVertical, Trash2, X } from "lucide-react";

import { listDrafts } from "@/lib/create-drafts";
import {
  accessMessage, GALLERY_PAGE, galleryKind, galleryReadable, galleryThumb, mediaProblem, nativeGallery, nativeItemId, readNativeFile, streamUrl,
  type GalleryAccess, type NativeAlbum, type NativeGallery, type NativeMedia,
} from "@/lib/native-gallery";
import { nativeShell } from "@/lib/native-shell";
import {
  acceptedKinds, filterMedia, MEDIA_TABS, mediaKey, moveSelected, selectionLabel, toggleSelected, type MediaKind, type MediaTab,
} from "@/lib/studio-flow-rules";
import { cn } from "@/lib/utils";
import { resolveVideoMime } from "@/lib/video-rules";

import { clock } from "./ui";

type Source = "telephone" | "projets" | "galerie";
/** `file` et `url` sont nuls pour un média de la galerie du téléphone tant qu'il n'a pas été lu. */
type Item = { id: string; key: string; name: string; file: File | null; url: string | null; kind: MediaKind; source: Source; native: NativeMedia | null; problem: string | null };
type Info = { thumb: string | null; seconds: number | null };
type AlbumRow = { id: string; label: string; detail: string; count: number };
const RECENT_MAX = 30;

/** Image d'une vidéo (240 px) et sa durée, lues sur l'appareil. */
function readVideo(src: string): Promise<Info> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    const done = (info: Info) => { clearTimeout(timer); v.removeAttribute("src"); v.load(); resolve(info); };
    const timer = setTimeout(() => done({ thumb: null, seconds: Number.isFinite(v.duration) ? v.duration : null }), 6000);
    v.onerror = () => done({ thumb: null, seconds: null });
    v.onloadeddata = () => { v.currentTime = Math.min(0.3, (v.duration || 1) / 2); };
    v.onseeked = () => {
      const seconds = Number.isFinite(v.duration) ? v.duration : null;
      try {
        const c = document.createElement("canvas");
        c.width = 240;
        c.height = Math.max(2, Math.round((240 * v.videoHeight) / (v.videoWidth || 240)));
        c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
        done({ thumb: c.toDataURL("image/jpeg", 0.7), seconds });
      } catch { done({ thumb: null, seconds }); }
    };
    v.src = src;
  });
}

/** Vignette d'un média de la galerie du téléphone, demandée à Android quand la case s'affiche. */
function GalleryThumb({ gallery, media }: { gallery: NativeGallery; media: NativeMedia }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    void galleryThumb(gallery, media).then((t) => { if (on) setSrc(t); });
    return () => { on = false; };
  }, [gallery, media]);
  return src
    ? <img src={src} alt="" decoding="async" className="size-full object-cover" />
    : <span className="flex size-full items-center justify-center text-[0.625rem] text-muted-foreground">{media.kind === "video" ? "Vidéo" : "Photo"}</span>;
}

/**
 * Sélecteur de médias du Studio. Dans l'application Android (code 13+), il affiche la vraie galerie du téléphone
 * (albums, photos, vidéos) après accord ; ailleurs, les fichiers viennent du sélecteur du système ou des projets de l'appareil.
 */
export function MediaPicker({
  userId, title, hint, accept, min = 1, max, maxBytes, busy, error, onNext, extra,
}: {
  userId: string | null; title: string; hint?: string | undefined; accept: string; min?: number; max?: number | undefined; maxBytes: number;
  busy: boolean; error: string | null; onNext: (files: File[]) => void; extra: ReactNode;
}) {
  const kinds = useMemo(() => acceptedKinds(accept), [accept]);
  const [items, setItems] = useState<Item[]>([]);
  const itemsRef = useRef<Item[]>([]);
  const [infos, setInfos] = useState<Record<string, Info>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [tab, setTab] = useState<MediaTab>("tous");
  const [album, setAlbum] = useState<string>("recents");
  // Galerie du téléphone (application Android) : accès, albums réels et page courante.
  const [gallery, setGallery] = useState<NativeGallery | null>(null);
  const [access, setAccess] = useState<GalleryAccess | null>(null);
  const [phoneAlbums, setPhoneAlbums] = useState<NativeAlbum[]>([]);
  const [phoneTotal, setPhoneTotal] = useState(0);
  const [page, setPage] = useState<{ key: string; items: Item[]; total: number }>({ key: "", items: [], total: 0 });
  const [paging, setPaging] = useState(false);
  const [galleryError, setGalleryError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<{ id: string; url: string } | null>(null);
  const known = useRef(new Map<string, Item>());
  const pageRef = useRef(page);
  const more = useRef<HTMLLIElement>(null);
  const [albums, setAlbums] = useState(false);
  const [options, setOptions] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);
  const reading = useRef(new Set<string>());

  const kindOf = (file: File): MediaKind | null =>
    file.type.startsWith("image/") ? (kinds.includes("photo") ? "photo" : null) : resolveVideoMime(file) ? (kinds.includes("video") ? "video" : null) : null;

  function add(files: File[], source: Source, select: boolean) {
    const bad: string[] = [];
    const fresh: Item[] = [];
    const picked: string[] = [];
    const out = itemsRef.current;
    for (const file of files) {
      const kind = kindOf(file);
      if (!kind || file.size === 0 || file.size > maxBytes) { bad.push(file.name); continue; }
      const key = mediaKey(file);
      const same = out.find((m) => m.key === key) ?? fresh.find((m) => m.key === key);
      if (same) { picked.push(same.id); continue; }
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      const item: Item = { id: crypto.randomUUID(), key, name: file.name, file, url, kind, source, native: null, problem: null };
      known.current.set(item.id, item);
      fresh.push(item);
      picked.push(item.id);
    }
    itemsRef.current = source === "telephone" ? [...fresh, ...out] : [...out, ...fresh];
    setItems(itemsRef.current);
    if (select) setSelected((s) => { let next = s; for (const id of picked) if (!next.includes(id)) next = toggleSelected(next, id, max); return next; });
    if (source === "telephone") setRefused(bad.length ? `Non ajouté (format illisible ou fichier trop lourd) : ${bad.join(", ")}` : null);
  }

  // Médias des projets et brouillons enregistrés sur cet appareil : de vrais fichiers du membre, jamais d'exemple.
  useEffect(() => {
    let on = true;
    if (!userId) { setLoading(false); return; }
    void listDrafts(userId).then((drafts) => {
      if (!on) return;
      const files = drafts
        .filter((d) => d.kind === "montage" || d.kind === "video" || d.kind === "photos")
        .flatMap((d) => (d.kind === "video" ? d.files.slice(0, 1) : d.files))
        .slice(0, RECENT_MAX * 2);
      add(files.slice(0, RECENT_MAX), "projets", false);
    }).catch(() => undefined).finally(() => { if (on) setLoading(false); });
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
  useEffect(() => () => { for (const u of urls.current) URL.revokeObjectURL(u); }, []);

  // Vignettes des vidéos, une à la fois pour ménager les téléphones modestes.
  useEffect(() => {
    let on = true;
    void (async () => {
      for (const m of items) {
        if (!on) return;
        if (m.kind !== "video" || !m.url || reading.current.has(m.id)) continue;
        reading.current.add(m.id);
        const info = await readVideo(m.url);
        if (on) setInfos((old) => ({ ...old, [m.id]: info }));
      }
    })();
    return () => { on = false; };
  }, [items]);

  // --- Galerie du téléphone ---
  const readable = Boolean(gallery) && galleryReadable(access);
  const phoneAlbum = album === "recents" ? "" : album.startsWith("a:") ? album.slice(2) : null;
  const onPhone = readable && phoneAlbum !== null;
  const kindAsked = galleryKind(tab, kinds);
  const pageKey = `${phoneAlbum}|${kindAsked}`;

  useEffect(() => {
    const g = nativeGallery();
    if (!g) return;
    setGallery(g);
    const check = () => { void g.status().then((r) => setAccess((old) => (old === "denied" && r.access === "prompt" ? old : r.access))).catch(() => setAccess("prompt")); };
    check();
    // Retour des réglages Android : l'accès a pu changer.
    const onShow = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);

  const toItem = (m: NativeMedia): Item => {
    const id = nativeItemId(m);
    const old = known.current.get(id);
    if (old) return old;
    const item: Item = { id, key: id, name: m.name, file: null, url: null, kind: m.kind, source: "galerie", native: m, problem: mediaProblem(m, maxBytes) };
    known.current.set(id, item);
    return item;
  };

  async function loadPage(g: NativeGallery, key: string, albumId: string, offset: number) {
    setPaging(true);
    try {
      const r = await g.list({ kind: kindAsked, album: albumId, offset, limit: GALLERY_PAGE });
      const fresh = r.items.map(toItem);
      const next = { key, total: r.total, items: offset === 0 || pageRef.current.key !== key ? fresh : [...pageRef.current.items, ...fresh.filter((f) => !pageRef.current.items.some((m) => m.id === f.id))] };
      pageRef.current = next;
      setPage(next);
      setGalleryError(null);
      if (r.access !== access) setAccess(r.access);
    } catch {
      setGalleryError("La galerie du téléphone n'a pas pu être lue. Réessayez.");
      if (offset === 0) { pageRef.current = { key, items: [], total: 0 }; setPage(pageRef.current); }
    } finally { setPaging(false); }
  }

  // Albums réels du téléphone, relus quand l'accès change (accès partiel modifié, autorisation accordée).
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!gallery || !readable) return;
    let on = true;
    void gallery.albums({ kind: kinds.length === 1 ? kinds[0]! : "all" }).then((r) => { if (on) { setPhoneAlbums(r.albums); setPhoneTotal(r.total); } }).catch(() => undefined);
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gallery, readable, access, refresh]);
  useEffect(() => {
    if (!gallery || !onPhone || phoneAlbum === null) return;
    void loadPage(gallery, pageKey, phoneAlbum, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gallery, onPhone, pageKey, access, refresh]);
  // Page suivante quand la fin de la grille approche.
  const canMore = onPhone && page.key === pageKey && page.items.length < page.total;
  useEffect(() => {
    const el = more.current;
    if (!el || !gallery || !canMore || paging || phoneAlbum === null) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) void loadPage(gallery, pageKey, phoneAlbum, pageRef.current.items.length);
    }, { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gallery, canMore, paging, pageKey, page.items.length]);

  async function askAccess() {
    if (!gallery) return;
    if (access === "denied") { await nativeShell()?.openSettings({ target: "app" }).catch(() => undefined); return; }
    try {
      const r = await gallery.request();
      setAccess(r.access);
      setRefresh((n) => n + 1);
    } catch { setAccess("denied"); }
  }

  /** Lit sur le téléphone les médias choisis dans la galerie, puis remet tous les fichiers au Studio dans l'ordre. */
  async function next() {
    const files: File[] = [];
    try {
      for (const [i, m] of chosen.entries()) {
        if (m.file) { files.push(m.file); continue; }
        if (!m.native || !gallery) throw new Error(m.name);
        const label = `Lecture du média ${i + 1} sur ${chosen.length}`;
        setPreparing(`${label}…`);
        const file = await readNativeFile(gallery, m.native, (f) => setPreparing(`${label} — ${Math.round(f * 100)} %`)).catch(() => { throw new Error(m.name); });
        m.file = file;
        files.push(file);
      }
    } catch (e) {
      setPreparing(null);
      setRefused(`Ce média n'a pas pu être lu sur le téléphone : ${e instanceof Error ? e.message : "fichier"}. Retirez-le ou réessayez.`);
      return;
    }
    setPreparing(null);
    setRefused(null);
    onNext(files);
  }

  const pool = onPhone ? (page.key === pageKey ? page.items : []) : album === "recents" ? items : items.filter((m) => m.source === album);
  const shown = onPhone ? pool : filterMedia(pool, tab);
  const chosen = selected.map((id) => known.current.get(id)).filter((m): m is Item => Boolean(m));
  const videos = chosen.filter((m) => m.kind === "video").length;
  const current = preview ? known.current.get(preview) ?? null : null;
  const rank = current ? selected.indexOf(current.id) : -1;
  const full = max !== undefined && selected.length >= max;
  const projectCount = items.filter((m) => m.source === "projets").length;
  const pickedCount = items.filter((m) => m.source === "telephone").length;
  const albumRows: AlbumRow[] = readable
    ? [
        { id: "recents", label: "Récents", detail: access === "limited" ? "Les médias que vous avez ouverts à PANU" : "Toutes les photos et vidéos du téléphone", count: phoneTotal },
        ...phoneAlbums.map((a) => ({ id: `a:${a.id}`, label: a.name, detail: "Album du téléphone", count: a.count })),
        { id: "projets", label: "Mes projets PANU", detail: "Médias de vos montages et brouillons", count: projectCount },
        ...(pickedCount ? [{ id: "telephone", label: "Choisis avec Android", detail: "Médias ouverts par le sélecteur d'Android", count: pickedCount }] : []),
      ]
    : [
        { id: "recents", label: "Récents", detail: "Tout ce qui est disponible ici", count: items.length },
        { id: "telephone", label: "Choisis sur ce téléphone", detail: "Médias ouverts depuis la galerie", count: pickedCount },
        { id: "projets", label: "Mes projets PANU", detail: "Médias de vos montages et brouillons", count: projectCount },
      ];
  const albumLabel = albumRows.find((a) => a.id === album)?.label ?? "Récents";
  const thumbOf = (m: Item) => (m.kind === "photo" ? m.url : infos[m.id]?.thumb ?? null);
  const thumbNode = (m: Item, empty: ReactNode) =>
    m.native && gallery && !thumbOf(m) ? <GalleryThumb gallery={gallery} media={m.native} />
      : thumbOf(m) ? <img src={thumbOf(m)!} alt="" loading="lazy" decoding="async" className="size-full object-cover" /> : empty;
  const notice = gallery && access ? accessMessage(access) : null;
  // Aperçu : lecture directe par l'application ; si elle échoue, le média est lu en entier sur le téléphone.
  const directUrl = current?.native ? streamUrl(window.location.origin, current.native.uri) : null;
  const currentUrl = current ? current.url ?? (previewUrl?.id === current.id ? previewUrl.url : directUrl) : null;
  function previewFallback(m: Item) {
    if (!m.native || !gallery || m.url || previewUrl?.id === m.id) return;
    void readNativeFile(gallery, m.native).then((file) => {
      m.file = file;
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      m.url = url;
      setPreviewUrl({ id: m.id, url });
    }).catch(() => undefined);
  }

  return (
    <div className="welcome-night flex h-dvh flex-col bg-background text-foreground">
      <input
        ref={input} type="file" accept={accept} multiple hidden aria-label="Importer des vidéos et des photos"
        onChange={(e) => { const list = Array.from(e.target.files ?? []); e.target.value = ""; if (list.length) { setAlbum(readable ? "telephone" : "recents"); add(list, "telephone", true); } }}
      />
      <header className="shrink-0 px-3 pt-2">
        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
          <Link to="/creer" aria-label="Fermer" className="flex size-11 items-center justify-center rounded-full"><X className="size-6" /></Link>
          <button type="button" aria-haspopup="listbox" aria-expanded={albums} onClick={() => setAlbums(!albums)} className="flex min-h-11 min-w-0 items-center gap-1.5 text-left text-xl font-extrabold">
            <span className="truncate">{albumLabel}</span> <ChevronDown className={cn("size-5 shrink-0 transition-transform", albums ? "rotate-180" : "")} />
          </button>
          <button type="button" aria-label="Format, modèles et démonstration" aria-expanded={options} onClick={() => setOptions(true)} className="flex size-11 items-center justify-center rounded-full"><MoreVertical className="size-5" /></button>
        </div>
        {albums ? (
          <ul role="listbox" aria-label="Albums et dossiers" className="mt-1 max-h-[55dvh] space-y-1 overflow-y-auto rounded-2xl border border-border bg-card p-2">
            {albumRows.map((a) => (
              <li key={a.id}>
                <button type="button" role="option" aria-selected={album === a.id} onClick={() => { setAlbum(a.id); setAlbums(false); }} className={cn("grid min-h-12 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl px-3 text-left", album === a.id ? "bg-primary/20" : "")}>
                  <span className="min-w-0"><span className="block truncate text-sm font-semibold">{a.label}</span><span className="block truncate text-xs text-muted-foreground">{a.detail}</span></span>
                  <span className="text-xs tabular-nums text-muted-foreground">{a.count}</span>
                </button>
              </li>
            ))}
            <li>
              <button type="button" onClick={() => { setAlbums(false); input.current?.click(); }} className="grid min-h-12 w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-xl px-3 text-left">
                <FolderOpen className="size-5 text-primary" />
                <span className="min-w-0"><span className="block truncate text-sm font-semibold">{readable ? "Choisir avec Android" : "Albums et dossiers du téléphone"}</span><span className="block truncate text-xs text-muted-foreground">{readable ? "Ouvre le sélecteur d'Android (autres dossiers, Drive…)" : "Ouvre la galerie d'Android, avec tous ses albums"}</span></span>
              </button>
            </li>
          </ul>
        ) : null}
        {kinds.length > 1 ? (
          <div role="tablist" aria-label="Type de média" className="mt-1 grid grid-cols-3">
            {MEDIA_TABS.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={cn("min-h-11 border-b-2 text-base font-bold", tab === t.id ? "border-foreground text-foreground" : "border-transparent text-muted-foreground")}>{t.label}</button>
            ))}
          </div>
        ) : null}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <p className="px-3 py-2 text-xs text-muted-foreground">{title}{hint ? ` — ${hint}` : ""}</p>
        {notice ? (
          <section aria-label="Accès à la galerie du téléphone" className={cn("mx-3 mb-2 rounded-2xl border border-border bg-card p-3", access === "limited" ? "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3" : "space-y-2")}>
            <div className="min-w-0">
              <h2 className="text-sm font-bold">{notice.title}</h2>
              <p className="text-xs text-muted-foreground">{notice.body}</p>
            </div>
            <button type="button" onClick={() => void askAccess()} className={cn("flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-bold", access === "limited" ? "bg-muted" : "w-full bg-primary text-primary-foreground")}>{notice.action}</button>
            {access === "denied" ? <button type="button" onClick={() => { setAccess("prompt"); }} className="flex min-h-11 w-full items-center justify-center rounded-full bg-muted text-sm font-semibold">J'ai autorisé l'accès, réessayer</button> : null}
          </section>
        ) : null}
        {galleryError && onPhone ? <p role="alert" className="px-3 pb-2 text-xs text-destructive">{galleryError}</p> : null}
        <ul aria-label="Médias disponibles" className="grid grid-cols-3 gap-0.5">
          {readable ? null : (
            <li>
              <button type="button" onClick={() => input.current?.click()} className="flex aspect-square w-full flex-col items-center justify-center gap-1.5 bg-card p-2 text-center text-xs font-semibold">
                <Images className="size-7 text-primary" /> {gallery ? "Choisir avec Android" : "Galerie du téléphone"}
              </button>
            </li>
          )}
          <li>
            <Link to="/creer/camera" className="flex aspect-square w-full flex-col items-center justify-center gap-1.5 bg-card p-2 text-center text-xs font-semibold">
              <Camera className="size-7 text-primary" /> Caméra PANU
            </Link>
          </li>
          {shown.map((m) => {
            const n = selected.indexOf(m.id);
            const seconds = m.native?.ms ? m.native.ms / 1000 : infos[m.id]?.seconds;
            return (
              <li key={m.id} className="relative aspect-square bg-card">
                <button type="button" aria-label={`Aperçu de ${m.name}`} onClick={() => setPreview(m.id)} className="absolute inset-0">
                  {thumbNode(m, <span className="flex size-full items-center justify-center text-[0.625rem] text-muted-foreground">{m.kind === "video" ? "Vidéo" : "Photo"}</span>)}
                </button>
                {m.problem ? <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-background/80 px-1 py-0.5 text-center text-[0.625rem] font-semibold">{m.problem}</span> : null}
                {m.kind === "video" && seconds ? <span className="pointer-events-none absolute right-1 bottom-1 rounded bg-background/75 px-1 text-[0.6875rem] font-semibold tabular-nums">{clock(seconds)}</span> : null}
                <button
                  type="button" role="checkbox" aria-checked={n >= 0} aria-label={`Sélectionner ${m.name}`} disabled={n < 0 && (full || Boolean(m.problem))}
                  onClick={() => setSelected((s) => toggleSelected(s, m.id, max))}
                  className="absolute top-0 right-0 flex size-11 items-start justify-end p-1.5 disabled:opacity-40"
                >
                  <span className={cn("flex size-7 items-center justify-center rounded-full border-2 text-xs font-bold", n >= 0 ? "border-primary bg-primary text-primary-foreground" : "border-foreground/80 bg-background/30")}>{n >= 0 ? n + 1 : ""}</span>
                </button>
              </li>
            );
          })}
          {canMore ? <li ref={more} aria-hidden className="aspect-square bg-card" /> : null}
        </ul>
        {onPhone && paging ? <p role="status" className="px-4 py-4 text-center text-sm text-muted-foreground">Lecture de la galerie…</p> : null}
        {loading && !onPhone ? <p role="status" className="px-4 py-6 text-center text-sm text-muted-foreground">Lecture de vos médias…</p> : null}
        {!(onPhone ? paging : loading) && !shown.length ? (
          <p className="px-6 py-8 text-center text-sm text-muted-foreground">
            {onPhone ? (access === "limited" ? "Aucun média ouvert à PANU ici. Touchez « Modifier la sélection »." : "Aucune photo ni vidéo de ce type dans cet album.") : items.length ? "Aucun média de ce type ici." : "Touchez « Galerie du téléphone » pour choisir vos vidéos et vos photos, une ou plusieurs à la fois. Elles s'affichent ici, prêtes à être sélectionnées."}
          </p>
        ) : null}
      </div>

      <footer className="shrink-0 space-y-2 border-t border-border bg-card px-3 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        {refused ?? error ? <p role="alert" className="text-xs text-destructive">{refused ?? error}</p> : null}
        <p className="text-xs font-semibold text-muted-foreground" data-testid="compteur-selection">
          {selectionLabel(videos, chosen.length - videos)}{max !== undefined ? ` · ${max} au plus` : ""}{chosen.length > 1 ? " · montage combiné, dans cet ordre" : ""}
        </p>
        {chosen.length ? (
          <ul aria-label="Médias sélectionnés" className="flex gap-2 overflow-x-auto pb-1">
            {chosen.map((m, i) => (
              <li key={m.id} className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-background">
                <button type="button" aria-label={`Aperçu du média ${i + 1}`} onClick={() => setPreview(m.id)} className="absolute inset-0">
                  {thumbNode(m, null)}
                  <span className="absolute bottom-0.5 left-1 rounded bg-background/75 px-1 text-[0.625rem] font-bold">{i + 1}</span>
                </button>
                <button type="button" aria-label={`Retirer le média ${i + 1}`} onClick={() => setSelected((s) => s.filter((x) => x !== m.id))} className="absolute top-0 right-0 flex size-7 items-center justify-center rounded-bl-xl bg-background/75"><X className="size-4" /></button>
              </li>
            ))}
          </ul>
        ) : null}
        <button
          type="button" disabled={busy || Boolean(preparing) || chosen.length < min} onClick={() => void next()}
          className="flex min-h-13 w-full items-center justify-center rounded-full bg-primary text-base font-bold text-primary-foreground disabled:opacity-50"
        >
          {preparing ?? (busy ? "Préparation du montage…" : chosen.length < min && min > 1 ? `Choisissez au moins ${min} médias` : chosen.length ? `Suivant (${chosen.length})` : "Suivant")}
        </button>
      </footer>

      {current ? (
        <div role="dialog" aria-modal="true" aria-label="Aperçu du média" className="absolute inset-0 z-50 flex flex-col bg-background">
          <div className="grid shrink-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-2 px-3 py-2">
            <button type="button" aria-label="Fermer l'aperçu" onClick={() => setPreview(null)} className="flex size-11 items-center justify-center rounded-full"><X className="size-6" /></button>
            <p className="truncate text-sm font-semibold">{current.name}</p>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center bg-black">
            {!currentUrl ? <p role="status" className="text-sm text-muted-foreground">Lecture du média…</p>
              : current.kind === "video"
                ? <video key={currentUrl} src={currentUrl} controls playsInline autoPlay onError={() => previewFallback(current)} className="max-h-full max-w-full" />
                : <img key={currentUrl} src={currentUrl} alt={current.name} onError={() => previewFallback(current)} className="max-h-full max-w-full object-contain" />}
          </div>
          <div className="shrink-0 space-y-2 px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            {rank >= 0 ? (
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
                <button type="button" aria-label="Placer plus tôt dans le montage" disabled={rank === 0} onClick={() => setSelected((s) => moveSelected(s, current.id, -1))} className="flex size-11 items-center justify-center rounded-full bg-muted disabled:opacity-40"><ChevronLeft className="size-5" /></button>
                <p className="text-center text-sm font-semibold" data-testid="rang-media">Position {rank + 1} sur {selected.length}</p>
                <button type="button" aria-label="Placer plus tard dans le montage" disabled={rank === selected.length - 1} onClick={() => setSelected((s) => moveSelected(s, current.id, 1))} className="flex size-11 items-center justify-center rounded-full bg-muted disabled:opacity-40"><ChevronRight className="size-5" /></button>
              </div>
            ) : null}
            <button
              type="button" disabled={rank < 0 && (full || Boolean(current.problem))} onClick={() => setSelected((s) => toggleSelected(s, current.id, max))}
              className={cn("flex min-h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-bold disabled:opacity-50", rank >= 0 ? "bg-muted" : "bg-primary text-primary-foreground")}
            >
              {rank >= 0 ? <><Trash2 className="size-4" /> Retirer de la sélection</> : <><Check className="size-4" /> Ajouter à la sélection</>}
            </button>
          </div>
        </div>
      ) : null}

      {options ? (
        <div role="dialog" aria-modal="true" aria-label="Format, modèles et démonstration" className="absolute inset-0 z-50 flex flex-col bg-background">
          <div className="grid shrink-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-2 px-3 py-2">
            <button type="button" aria-label="Fermer les options" onClick={() => setOptions(false)} className="flex size-11 items-center justify-center rounded-full"><X className="size-6" /></button>
            <h2 className="truncate text-lg font-extrabold">Options du montage</h2>
          </div>
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 pb-6">{extra}</div>
        </div>
      ) : null}
    </div>
  );
}
