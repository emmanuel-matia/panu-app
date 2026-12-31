import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AudioLines, Bookmark, Check, ChevronRight, FileAudio, Film, Flame, Infinity as InfinityIcon, Loader2, Music, Music2, Pause, Play, Plus, Search, Star, Trash2, X } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { listPosts } from "@/lib/posts.functions";
import { listSavedSounds } from "@/lib/sounds.functions";
import { deletePersonalSound, extractAudioFromVideo, listPersonalSounds, savePersonalSound, setPersonalFavorite, soundFileSeconds, type PersonalSound } from "@/lib/sound-library";
import { canDeleteSound, searchSounds, SOUND_RIGHTS_NOTICE, SOUND_TABS, soundsFromPosts, soundTitleFromFile, validateSoundVideo, type LibrarySound, type SoundTab } from "@/lib/sound-library-rules";
import { soundAttribution, soundClock, validateSoundDuration, validateSoundFile } from "@/lib/sound-rules";
import { SoundTrimmer } from "./SoundTrimmer";

/** Son retenu : le fichier prêt à être mixé, et le crédit dû à son créateur quand il vient de PANU. */
export type PickedSound = { sound: LibrarySound; file: File; credit: string | null };

const PAGE = 30;
const TAB_ICONS: Record<SoundTab, ReactNode> = {
  "pour-toi": <Flame className="size-4" />, favoris: <Star className="size-4" />, illimite: <InfinityIcon className="size-4" />, "tes-sons": <Music2 className="size-4" />,
};

function Cover({ sound, size }: { sound: LibrarySound; size: string }) {
  const [broken, setBroken] = useState(false);
  // Le fond dégradé reste visible tant que la pochette charge, ou si le son n'en a pas.
  return (
    <span className={`${size} relative flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-linear-to-br from-primary to-electric text-primary-foreground`}>
      <Music aria-hidden className="size-6" />
      {sound.coverUrl && !broken ? <img src={sound.coverUrl} alt="" loading="lazy" decoding="async" width={64} height={64} onError={() => setBroken(true)} className="absolute inset-0 size-full object-cover" /> : null}
    </span>
  );
}

/**
 * Bibliothèque musicale « Ajouter un son » (caméra et Studio de montage) : sons réellement publiés par des membres,
 * favoris du compte, sons personnels de l'appareil, extraction du son d'une vidéo et découpage.
 * `onClose` reçoit le son retenu (ou `null`) : l'écran appelant l'associe à l'enregistrement ou à la timeline.
 */
export function SoundLibrary({ initial, onClose }: { initial: PickedSound | null; onClose: (picked: PickedSound | null) => void }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const fetchPosts = useServerFn(listPosts);
  const fetchSaved = useServerFn(listSavedSounds);
  const [tab, setTab] = useState<SoundTab>("pour-toi");
  const [query, setQuery] = useState("");
  const [current, setCurrent] = useState<PickedSound | null>(initial);
  const [personal, setPersonal] = useState<PersonalSound[] | null>(null);
  const [personalError, setPersonalError] = useState<string | null>(null);
  const [favOverride, setFavOverride] = useState<Record<string, boolean>>({});
  const [playing, setPlaying] = useState<string | null>(null);
  /** Durées lues à l'écoute, pour les sons publiés sans durée enregistrée. */
  const [heard, setHeard] = useState<Record<string, number>>({});
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; bad: boolean } | null>(null);
  const [trimming, setTrimming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const player = useRef<HTMLAudioElement | null>(null);
  const playerUrl = useRef<string | null>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const audioInput = useRef<HTMLInputElement>(null);
  const uid = user?.id ?? null;

  const forYou = useQuery({ queryKey: ["posts", "sounds", "trending"], queryFn: () => fetchPosts({ data: { mode: "trending", kind: "audio", limit: PAGE } }), staleTime: 60_000 });
  const catalogue = useInfiniteQuery({
    queryKey: ["posts", "sounds", "recent"], initialPageParam: 0, staleTime: 60_000, enabled: tab === "illimite",
    queryFn: ({ pageParam }) => fetchPosts({ data: { mode: "recent", kind: "audio", limit: PAGE, offset: pageParam } }),
    getNextPageParam: (last, pages) => (last.length < PAGE ? undefined : pages.reduce((n, p) => n + p.length, 0)),
  });
  const saved = useQuery({ queryKey: ["posts", "sounds", "saved", uid], queryFn: () => fetchSaved(), enabled: Boolean(uid) && tab === "favoris", staleTime: 30_000 });

  // La recherche porte sur tout le catalogue : les pages suivantes sont lues tant qu'il en reste.
  useEffect(() => {
    if (tab === "illimite" && query.trim() && catalogue.hasNextPage && !catalogue.isFetchingNextPage) void catalogue.fetchNextPage();
  }, [tab, query, catalogue.hasNextPage, catalogue.isFetchingNextPage, catalogue.fetchNextPage]);

  async function reloadPersonal() {
    if (!uid) return;
    try { setPersonal(await listPersonalSounds(uid)); setPersonalError(null); }
    catch (e) { setPersonal([]); setPersonalError(e instanceof Error ? e.message : "Sons personnels indisponibles sur cet appareil."); }
  }
  useEffect(() => { void reloadPersonal(); }, [uid]);

  function stopPreview() {
    player.current?.pause(); player.current = null;
    if (playerUrl.current) { URL.revokeObjectURL(playerUrl.current); playerUrl.current = null; }
    setPlaying(null); setLoadingKey((k) => (k?.startsWith("play:") ? null : k));
  }
  useEffect(() => () => { player.current?.pause(); if (playerUrl.current) URL.revokeObjectURL(playerUrl.current); }, []);

  const withFav = <T extends LibrarySound>(s: T): T => (s.key in favOverride ? { ...s, favorite: favOverride[s.key] === true } : s);
  const list = useMemo<LibrarySound[]>(() => {
    const mine = (personal ?? []).map(withFav);
    const base = tab === "pour-toi" ? soundsFromPosts(forYou.data ?? [], uid).map(withFav)
      : tab === "illimite" ? soundsFromPosts(catalogue.data?.pages.flat() ?? [], uid).map(withFav)
      : tab === "favoris" ? [...mine.filter((s) => s.favorite), ...soundsFromPosts(saved.data ?? [], uid).map(withFav).filter((s) => s.favorite)]
      : mine;
    return searchSounds(base, query);
  }, [tab, query, forYou.data, catalogue.data, saved.data, personal, favOverride, uid]);

  const active = tab === "pour-toi" ? forYou : tab === "illimite" ? catalogue : tab === "favoris" ? saved : null;
  const loading = tab === "tes-sons" ? personal === null : tab === "favoris" ? saved.isLoading || personal === null : Boolean(active?.isLoading);
  const failed = tab === "tes-sons" ? personalError : active?.isError ? "Impossible de charger les sons pour le moment." : null;

  function fileOf(sound: LibrarySound): File | null {
    return sound.source === "perso" ? personal?.find((p) => p.key === sound.key)?.file ?? null : null;
  }

  function preview(sound: LibrarySound) {
    if (playing === sound.key) { stopPreview(); return; }
    stopPreview();
    const file = fileOf(sound);
    const src = file ? (playerUrl.current = URL.createObjectURL(file)) : sound.mediaUrl;
    if (!src) { setNotice({ text: "Ce son n'est pas disponible pour le moment.", bad: true }); return; }
    const a = new Audio(); a.preload = "auto"; player.current = a;
    setLoadingKey(`play:${sound.key}`);
    a.onloadedmetadata = () => { if (Number.isFinite(a.duration) && a.duration > 0) setHeard((h) => ({ ...h, [sound.key]: a.duration })); };
    a.onplaying = () => { if (player.current === a) { setPlaying(sound.key); setLoadingKey(null); } };
    a.onended = () => { if (player.current === a) stopPreview(); };
    a.onerror = () => { if (player.current === a) { stopPreview(); setNotice({ text: "Ce son ne peut pas être lu sur cet appareil.", bad: true }); } };
    a.src = src;
    void a.play().catch(() => { if (player.current === a) { stopPreview(); setNotice({ text: "Lecture impossible. Réessayez.", bad: true }); } });
  }

  async function select(sound: LibrarySound) {
    if (current?.sound.key === sound.key) { setCurrent(null); return; }
    setNotice(null);
    const local = fileOf(sound);
    if (local) { setCurrent({ sound, file: local, credit: null }); return; }
    if (!sound.mediaUrl) { setNotice({ text: "Ce son n'est pas disponible pour le moment.", bad: true }); return; }
    setLoadingKey(`pick:${sound.key}`);
    try {
      const response = await fetch(sound.mediaUrl);
      if (!response.ok) throw new Error("indisponible");
      const blob = await response.blob();
      const type = blob.type.startsWith("audio/") ? blob.type : blob.type === "video/mp4" ? "audio/mp4" : "audio/mpeg";
      setCurrent({ sound, file: new File([blob], sound.title, { type }), credit: sound.authorUsername ? soundAttribution(sound.title, sound.authorUsername) : null });
    } catch { setNotice({ text: "Ce son ne peut pas être chargé pour le moment. Vérifiez la connexion et réessayez.", bad: true }); }
    finally { setLoadingKey(null); }
  }

  async function toggleFavorite(sound: LibrarySound) {
    if (!uid) return;
    const next = !sound.favorite;
    setFavOverride((o) => ({ ...o, [sound.key]: next }));
    setCurrent((c) => (c?.sound.key === sound.key ? { ...c, sound: { ...c.sound, favorite: next } } : c));
    try {
      if (sound.source === "perso") {
        const mine = personal?.find((p) => p.key === sound.key);
        if (!mine) throw new Error("absent");
        await setPersonalFavorite(uid, mine, next);
      } else {
        const { error } = next
          ? await supabase.from("post_saves").insert({ post_id: sound.id, user_id: uid })
          : await supabase.from("post_saves").delete().eq("post_id", sound.id).eq("user_id", uid);
        // 23505 : déjà enregistré depuis un autre écran, le favori est donc bien en place.
        if (error && error.code !== "23505") throw error;
        void queryClient.invalidateQueries({ queryKey: ["posts", "sounds", "saved"] });
      }
    } catch {
      setFavOverride((o) => ({ ...o, [sound.key]: !next }));
      setCurrent((c) => (c?.sound.key === sound.key ? { ...c, sound: { ...c.sound, favorite: !next } } : c));
      setNotice({ text: "Favori non enregistré. Réessayez.", bad: true });
    }
  }

  async function addPersonal(file: File, title: string, origin: "video" | "local", seconds: number) {
    if (!uid) return;
    const id = crypto.randomUUID();
    await savePersonalSound(uid, id, title, file, { artist: "", duration: seconds, favorite: false, origin });
    await reloadPersonal();
    setQuery(""); setTab("tes-sons");
  }

  async function importVideo(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; e.target.value = ""; if (!file) return;
    const problem = validateSoundVideo(file); if (problem) { setNotice({ text: problem, bad: true }); return; }
    stopPreview(); setBusy("Extraction du son de la vidéo…"); setNotice(null);
    try {
      const out = await extractAudioFromVideo(file);
      await addPersonal(out.file, soundTitleFromFile(file.name), "video", out.seconds);
      setNotice({ text: "Son extrait et ajouté à « Tes sons » : écoutez-le, puis ajoutez-le.", bad: false });
    } catch (err) { setNotice({ text: err instanceof Error ? err.message : "Extraction impossible.", bad: true }); }
    finally { setBusy(null); }
  }

  async function importAudio(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; e.target.value = ""; if (!file) return;
    const problem = validateSoundFile(file); if (problem) { setNotice({ text: problem, bad: true }); return; }
    stopPreview(); setBusy("Ajout du son…"); setNotice(null);
    try {
      const seconds = await soundFileSeconds(file);
      const bad = validateSoundDuration(seconds); if (bad) { setNotice({ text: bad, bad: true }); return; }
      await addPersonal(file, soundTitleFromFile(file.name), "local", seconds);
      setNotice({ text: "Son ajouté à « Tes sons ».", bad: false });
    } catch (err) { setNotice({ text: err instanceof Error ? err.message : "Ajout impossible.", bad: true }); }
    finally { setBusy(null); }
  }

  async function removeCurrent() {
    setConfirmDelete(false);
    if (!uid || !current || !canDeleteSound(current.sound)) return;
    stopPreview();
    try { await deletePersonalSound(uid, current.sound.id); setCurrent(null); await reloadPersonal(); setNotice({ text: "Son supprimé de votre bibliothèque.", bad: false }); }
    catch { setNotice({ text: "Suppression impossible. Réessayez.", bad: true }); }
  }

  const close = () => { stopPreview(); onClose(current); };
  const round = "flex size-11 shrink-0 items-center justify-center rounded-full";
  const empty = tab === "pour-toi" ? "Aucun son n'a encore été publié sur PANU. Importez le vôtre ci-dessous."
    : tab === "favoris" ? "Aucun favori pour le moment. Touchez le signet d'un son pour le retrouver ici."
    : tab === "illimite" ? "Le catalogue ne contient encore aucun son."
    : "Votre bibliothèque est vide. Importez un son ou extrayez celui d'une vidéo.";

  const importCards = (
    <div className="grid grid-cols-2 gap-2 pt-1">
      <button type="button" disabled={Boolean(busy)} onClick={() => videoInput.current?.click()} className="grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-2xl border border-border bg-card p-2.5 text-left disabled:opacity-50">
        <span aria-hidden className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground"><Film className="size-5" /></span>
        <span className="min-w-0"><span className="block text-xs leading-tight font-bold">Importer le son à partir d'une vidéo</span><span className="block truncate text-[11px] text-muted-foreground">Extraire l'audio d'une vidéo</span></span>
        <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
      </button>
      <button type="button" disabled={Boolean(busy)} onClick={() => audioInput.current?.click()} className="grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-2xl border border-border bg-card p-2.5 text-left disabled:opacity-50">
        <span aria-hidden className="flex size-10 items-center justify-center rounded-xl bg-electric text-electric-foreground"><FileAudio className="size-5" /></span>
        <span className="min-w-0"><span className="block text-xs leading-tight font-bold">Importer un son local</span><span className="block truncate text-[11px] text-muted-foreground">Depuis votre téléphone</span></span>
        <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
      </button>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/30" data-testid="bibliotheque-sons">
      <button type="button" aria-label="Fermer la bibliothèque de sons" onClick={close} className="h-12 w-full shrink-0" />
      <div role="dialog" aria-label="Ajouter un son" className="welcome-night relative mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col overflow-hidden rounded-t-3xl">
        <div className="shrink-0 px-4 pt-2">
          <span aria-hidden className="mx-auto mb-1 block h-1 w-12 rounded-full bg-foreground/60" />
          <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
            <button type="button" aria-label="Fermer" onClick={close} className={round}><X className="size-6" /></button>
            <h2 className="flex min-w-0 items-center justify-center gap-2 text-lg font-bold"><Music className="size-5 shrink-0" /><span className="truncate">Ajouter un son</span></h2>
            {current ? <button type="button" onClick={close} className="min-h-11 rounded-full bg-primary px-4 text-sm font-bold text-primary-foreground">Terminer</button> : <span className="size-11" />}
          </div>
          <label className="mt-2 flex min-h-11 items-center gap-2 rounded-full border border-border bg-muted/60 px-4">
            <Search aria-hidden className="size-5 shrink-0 text-muted-foreground" />
            <input type="search" aria-label="Rechercher un son" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher un son, un artiste…" className="min-w-0 flex-1 bg-transparent text-sm outline-hidden placeholder:text-muted-foreground" />
            {query ? <button type="button" aria-label="Effacer la recherche" onClick={() => setQuery("")} className="flex size-8 items-center justify-center"><X className="size-4" /></button> : null}
          </label>
          <div role="tablist" aria-label="Rubriques de sons" className="mt-3 flex gap-2 overflow-x-auto pb-2">
            {SOUND_TABS.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-semibold ${tab === t.id ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}`}>
                {TAB_ICONS[t.id]}{t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 pb-3">
          {notice ? <p role={notice.bad ? "alert" : "status"} className={`rounded-xl px-3 py-2 text-sm ${notice.bad ? "bg-destructive/15 text-destructive" : "bg-primary/15 text-foreground"}`}>{notice.text}</p> : null}
          {busy ? <p role="status" className="flex items-center gap-2 rounded-xl bg-muted px-3 py-2 text-sm"><Loader2 className="size-4 animate-spin" /> {busy}</p> : null}
          {tab === "tes-sons" ? importCards : null}
          {tab === "illimite" || tab === "pour-toi" ? <p className="text-[11px] leading-snug text-muted-foreground">{SOUND_RIGHTS_NOTICE}</p> : null}
          {tab === "tes-sons" ? <p className="text-[11px] leading-snug text-muted-foreground">Vos sons restent sur cet appareil, rattachés à votre compte. N'importez que des sons dont vous avez les droits.</p> : null}
          {loading ? (
            <ul aria-label="Chargement des sons" aria-busy className="space-y-2">{[0, 1, 2, 3].map((i) => <li key={i} className="h-16 animate-pulse rounded-xl bg-muted/60" />)}</ul>
          ) : failed ? (
            <div role="alert" className="rounded-xl bg-muted px-3 py-4 text-center text-sm">
              <p>{failed}</p>
              <button type="button" onClick={() => { if (tab === "tes-sons") void reloadPersonal(); else void active?.refetch(); }} className="mt-2 min-h-10 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground">Réessayer</button>
            </div>
          ) : list.length === 0 ? (
            <p role="status" className="rounded-xl bg-muted/60 px-3 py-6 text-center text-sm text-muted-foreground">{query.trim() ? `Aucun son ne correspond à « ${query.trim()} ».` : empty}</p>
          ) : (
            <ul aria-label="Sons" className="space-y-1">
              {list.map((s) => {
                const chosen = current?.sound.key === s.key;
                return (
                  <li key={s.key} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-1.5">
                    <Cover sound={s} size="size-14" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">{s.title}</p>
                      <p className="truncate text-xs text-muted-foreground">{s.artist}</p>
                      <p className="flex items-center gap-1 text-xs text-muted-foreground"><Music2 aria-hidden className="size-3" />{s.duration ?? heard[s.key] ? soundClock(s.duration ?? heard[s.key] ?? 0) : "Durée affichée à l'écoute"}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button type="button" aria-label={playing === s.key ? `Arrêter ${s.title}` : `Écouter ${s.title}`} onClick={() => preview(s)} className={`${round} bg-muted`}>
                        {loadingKey === `play:${s.key}` ? <Loader2 className="size-4 animate-spin" /> : playing === s.key ? <Pause className="size-4" fill="currentColor" /> : <Play className="size-4" fill="currentColor" />}
                      </button>
                      <button type="button" aria-pressed={s.favorite} aria-label={s.favorite ? `Retirer ${s.title} des favoris` : `Ajouter ${s.title} aux favoris`} onClick={() => void toggleFavorite(s)} className={round}>
                        <Bookmark className={`size-5 ${s.favorite ? "text-primary" : ""}`} fill={s.favorite ? "currentColor" : "none"} />
                      </button>
                      <button type="button" aria-pressed={chosen} aria-label={chosen ? `Retirer ${s.title}` : `Utiliser ${s.title}`} disabled={loadingKey === `pick:${s.key}`} onClick={() => void select(s)}
                        className={`${round} border-2 border-primary ${chosen ? "bg-primary text-primary-foreground" : "text-primary"}`}>
                        {loadingKey === `pick:${s.key}` ? <Loader2 className="size-4 animate-spin" /> : chosen ? <Check className="size-5" /> : <Plus className="size-5" />}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {tab === "illimite" && catalogue.hasNextPage && !query.trim() ? (
            <button type="button" disabled={catalogue.isFetchingNextPage} onClick={() => void catalogue.fetchNextPage()} className="mx-auto block min-h-10 rounded-full bg-muted px-4 text-sm font-semibold">{catalogue.isFetchingNextPage ? "Chargement…" : "Voir plus de sons"}</button>
          ) : null}
          {tab === "illimite" && catalogue.isFetchingNextPage && query.trim() ? <p role="status" className="text-center text-xs text-muted-foreground">Recherche dans tout le catalogue…</p> : null}
          {tab !== "tes-sons" ? importCards : null}
        </div>

        {current ? (
          <div data-testid="son-actuel" className="grid shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-t border-border bg-card px-3 py-2">
            <Cover sound={current.sound} size="size-12" />
            <div className="min-w-0"><p className="truncate text-sm font-bold">{current.sound.title}</p><p className="truncate text-xs text-muted-foreground">{current.sound.artist}{current.sound.duration ? ` · ${soundClock(current.sound.duration)}` : ""}</p></div>
            <div className="flex shrink-0 items-stretch">
              <button type="button" onClick={() => { stopPreview(); setTrimming(true); }} className="flex min-h-12 min-w-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold text-primary"><AudioLines className="size-5" />Découper</button>
              <button type="button" aria-pressed={current.sound.favorite} onClick={() => void toggleFavorite(current.sound)} className="flex min-h-12 min-w-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold"><Star className={`size-5 ${current.sound.favorite ? "text-gold" : ""}`} fill={current.sound.favorite ? "currentColor" : "none"} />Favoris</button>
              {canDeleteSound(current.sound) ? <button type="button" onClick={() => setConfirmDelete(true)} className="flex min-h-12 min-w-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold"><Trash2 className="size-5" />Supprimer</button> : null}
            </div>
          </div>
        ) : null}

        {trimming && current ? (
          <SoundTrimmer file={current.file} title={current.sound.title} onCancel={() => setTrimming(false)}
            onConfirm={(file, seconds) => { setCurrent({ ...current, file, sound: { ...current.sound, duration: seconds } }); setTrimming(false); setNotice({ text: `Extrait de ${soundClock(seconds)} prêt : touchez « Terminer » pour l'ajouter.`, bad: false }); }} />
        ) : null}
        <input ref={videoInput} type="file" accept="video/*" hidden aria-label="Vidéo dont extraire le son" onChange={(e) => void importVideo(e)} />
        <input ref={audioInput} type="file" accept="audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/aac,.mp3,.wav,.m4a,.aac" hidden aria-label="Fichier audio à importer" onChange={(e) => void importAudio(e)} />
      </div>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer ce son ?</AlertDialogTitle>
            <AlertDialogDescription>« {current?.sound.title} » sera retiré de votre bibliothèque sur cet appareil. Les vidéos déjà créées avec ce son ne changent pas.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={() => void removeCurrent()}>Supprimer</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
