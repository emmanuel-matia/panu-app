import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Camera, Check, ChevronDown, ChevronLeft, ChevronRight, FolderOpen, Images, MoreVertical, Trash2, X } from "lucide-react";

import { listDrafts } from "@/lib/create-drafts";
import {
  acceptedKinds, filterMedia, MEDIA_TABS, mediaKey, moveSelected, selectionLabel, toggleSelected, type MediaKind, type MediaTab,
} from "@/lib/studio-flow-rules";
import { cn } from "@/lib/utils";
import { resolveVideoMime } from "@/lib/video-rules";

import { clock } from "./ui";

type Source = "telephone" | "projets";
type Item = { id: string; key: string; file: File; url: string; kind: MediaKind; source: Source };
type Info = { thumb: string | null; seconds: number | null };
const ALBUMS: { id: "recents" | Source; label: string; detail: string }[] = [
  { id: "recents", label: "Récents", detail: "Tout ce qui est disponible ici" },
  { id: "telephone", label: "Choisis sur ce téléphone", detail: "Médias ouverts depuis la galerie" },
  { id: "projets", label: "Mes projets PANU", detail: "Médias de vos montages et brouillons" },
];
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

/** Sélecteur de médias du Studio : les fichiers viennent de la galerie du téléphone (sélecteur du système) ou des projets enregistrés sur l'appareil. */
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
  const [album, setAlbum] = useState<(typeof ALBUMS)[number]["id"]>("recents");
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
      const known = out.find((m) => m.key === key) ?? fresh.find((m) => m.key === key);
      if (known) { picked.push(known.id); continue; }
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      const item = { id: crypto.randomUUID(), key, file, url, kind, source };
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
        if (m.kind !== "video" || reading.current.has(m.id)) continue;
        reading.current.add(m.id);
        const info = await readVideo(m.url);
        if (on) setInfos((old) => ({ ...old, [m.id]: info }));
      }
    })();
    return () => { on = false; };
  }, [items]);

  const pool = album === "recents" ? items : items.filter((m) => m.source === album);
  const shown = filterMedia(pool, tab);
  const chosen = selected.map((id) => items.find((m) => m.id === id)).filter((m): m is Item => Boolean(m));
  const videos = chosen.filter((m) => m.kind === "video").length;
  const current = preview ? items.find((m) => m.id === preview) ?? null : null;
  const rank = current ? selected.indexOf(current.id) : -1;
  const full = max !== undefined && selected.length >= max;
  const albumLabel = ALBUMS.find((a) => a.id === album)?.label ?? "Récents";
  const thumbOf = (m: Item) => (m.kind === "photo" ? m.url : infos[m.id]?.thumb ?? null);

  return (
    <div className="welcome-night flex h-dvh flex-col bg-background text-foreground">
      <input
        ref={input} type="file" accept={accept} multiple hidden aria-label="Importer des vidéos et des photos"
        onChange={(e) => { const list = Array.from(e.target.files ?? []); e.target.value = ""; if (list.length) { setAlbum("recents"); add(list, "telephone", true); } }}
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
          <ul role="listbox" aria-label="Albums et dossiers" className="mt-1 space-y-1 rounded-2xl border border-border bg-card p-2">
            {ALBUMS.map((a) => (
              <li key={a.id}>
                <button type="button" role="option" aria-selected={album === a.id} onClick={() => { setAlbum(a.id); setAlbums(false); }} className={cn("grid min-h-12 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl px-3 text-left", album === a.id ? "bg-primary/20" : "")}>
                  <span className="min-w-0"><span className="block truncate text-sm font-semibold">{a.label}</span><span className="block truncate text-xs text-muted-foreground">{a.detail}</span></span>
                  <span className="text-xs tabular-nums text-muted-foreground">{a.id === "recents" ? items.length : items.filter((m) => m.source === a.id).length}</span>
                </button>
              </li>
            ))}
            <li>
              <button type="button" onClick={() => { setAlbums(false); input.current?.click(); }} className="grid min-h-12 w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-xl px-3 text-left">
                <FolderOpen className="size-5 text-primary" />
                <span className="min-w-0"><span className="block truncate text-sm font-semibold">Albums et dossiers du téléphone</span><span className="block truncate text-xs text-muted-foreground">Ouvre la galerie d'Android, avec tous ses albums</span></span>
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
        <ul aria-label="Médias disponibles" className="grid grid-cols-3 gap-0.5">
          <li>
            <button type="button" onClick={() => input.current?.click()} className="flex aspect-square w-full flex-col items-center justify-center gap-1.5 bg-card p-2 text-center text-xs font-semibold">
              <Images className="size-7 text-primary" /> Galerie du téléphone
            </button>
          </li>
          <li>
            <Link to="/creer/camera" className="flex aspect-square w-full flex-col items-center justify-center gap-1.5 bg-card p-2 text-center text-xs font-semibold">
              <Camera className="size-7 text-primary" /> Caméra PANU
            </Link>
          </li>
          {shown.map((m) => {
            const n = selected.indexOf(m.id);
            const thumb = thumbOf(m);
            const seconds = infos[m.id]?.seconds;
            return (
              <li key={m.id} className="relative aspect-square bg-card">
                <button type="button" aria-label={`Aperçu de ${m.file.name}`} onClick={() => setPreview(m.id)} className="absolute inset-0">
                  {thumb ? <img src={thumb} alt="" loading="lazy" decoding="async" className="size-full object-cover" /> : <span className="flex size-full items-center justify-center text-[0.625rem] text-muted-foreground">{m.kind === "video" ? "Vidéo" : "Photo"}</span>}
                </button>
                {m.kind === "video" && seconds ? <span className="pointer-events-none absolute right-1 bottom-1 rounded bg-background/75 px-1 text-[0.6875rem] font-semibold tabular-nums">{clock(seconds)}</span> : null}
                <button
                  type="button" role="checkbox" aria-checked={n >= 0} aria-label={`Sélectionner ${m.file.name}`} disabled={n < 0 && full}
                  onClick={() => setSelected((s) => toggleSelected(s, m.id, max))}
                  className="absolute top-0 right-0 flex size-11 items-start justify-end p-1.5 disabled:opacity-40"
                >
                  <span className={cn("flex size-7 items-center justify-center rounded-full border-2 text-xs font-bold", n >= 0 ? "border-primary bg-primary text-primary-foreground" : "border-foreground/80 bg-background/30")}>{n >= 0 ? n + 1 : ""}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {loading ? <p role="status" className="px-4 py-6 text-center text-sm text-muted-foreground">Lecture de vos médias…</p> : null}
        {!loading && !shown.length ? (
          <p className="px-6 py-8 text-center text-sm text-muted-foreground">
            {items.length ? "Aucun média de ce type ici." : "Touchez « Galerie du téléphone » pour choisir vos vidéos et vos photos, une ou plusieurs à la fois. Elles s'affichent ici, prêtes à être sélectionnées."}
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
                  {thumbOf(m) ? <img src={thumbOf(m)!} alt="" className="size-full object-cover" /> : null}
                  <span className="absolute bottom-0.5 left-1 rounded bg-background/75 px-1 text-[0.625rem] font-bold">{i + 1}</span>
                </button>
                <button type="button" aria-label={`Retirer le média ${i + 1}`} onClick={() => setSelected((s) => s.filter((x) => x !== m.id))} className="absolute top-0 right-0 flex size-7 items-center justify-center rounded-bl-xl bg-background/75"><X className="size-4" /></button>
              </li>
            ))}
          </ul>
        ) : null}
        <button
          type="button" disabled={busy || chosen.length < min} onClick={() => onNext(chosen.map((m) => m.file))}
          className="flex min-h-13 w-full items-center justify-center rounded-full bg-primary text-base font-bold text-primary-foreground disabled:opacity-50"
        >
          {busy ? "Préparation du montage…" : chosen.length < min && min > 1 ? `Choisissez au moins ${min} médias` : chosen.length ? `Suivant (${chosen.length})` : "Suivant"}
        </button>
      </footer>

      {current ? (
        <div role="dialog" aria-modal="true" aria-label="Aperçu du média" className="absolute inset-0 z-50 flex flex-col bg-background">
          <div className="grid shrink-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-2 px-3 py-2">
            <button type="button" aria-label="Fermer l'aperçu" onClick={() => setPreview(null)} className="flex size-11 items-center justify-center rounded-full"><X className="size-6" /></button>
            <p className="truncate text-sm font-semibold">{current.file.name}</p>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center bg-black">
            {current.kind === "video"
              ? <video key={current.id} src={current.url} controls playsInline autoPlay className="max-h-full max-w-full" />
              : <img src={current.url} alt={current.file.name} className="max-h-full max-w-full object-contain" />}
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
              type="button" disabled={rank < 0 && full} onClick={() => setSelected((s) => toggleSelected(s, current.id, max))}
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
