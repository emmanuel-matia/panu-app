import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUp, Camera, Disc3, Mic, Music2, Plus, Square, Trash2, Volume2 } from "lucide-react";

import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/useAuth";
import { useDataMode } from "@/hooks/useDataMode";
import { useSettings } from "@/hooks/useSettings";
import { supabase } from "@/integrations/supabase/client";
import { uploadImageTarget } from "@/lib/data-saver-rules";
import { compressImage } from "@/lib/image-compress";
import { mediaStoragePath, validateImageFile } from "@/lib/media-rules";
import {
  SOUND_GENRES,
  SOUND_MAX_SECONDS,
  soundCaption,
  soundClock,
  validateSoundDuration,
  validateSoundFile,
  validateSoundTitle,
  type SoundGenre,
} from "@/lib/sound-rules";
import { cn } from "@/lib/utils";

type Sound = { file: File; url: string; recorded: boolean; duration: number };

const card = "rounded-2xl border border-border bg-surface p-4";
const field =
  "mt-1.5 h-12 w-full rounded-xl border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden";
const label = "block text-xs font-semibold text-muted-foreground";

/** Importation et publication d'un son original : le fichier devient une publication audio que les créateurs peuvent reprendre. */
export function SoundPublisher() {
  const { user } = useAuth();
  const { settings } = useSettings();
  const dataMode = useDataMode();
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | null>(null);
  const startedAt = useRef(0);

  const [sound, setSound] = useState<Sound | null>(null);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [genre, setGenre] = useState<SoundGenre | null>(null);
  const [cover, setCover] = useState<{ file: File; url: string } | null>(null);
  const [reuse, setReuse] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => () => { if (sound) URL.revokeObjectURL(sound.url); }, [sound]);
  useEffect(() => () => { if (cover) URL.revokeObjectURL(cover.url); }, [cover]);
  useEffect(() => () => {
    if (timer.current) window.clearInterval(timer.current);
    if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
  }, []);

  function pick(file: File, recorded: boolean, duration = 0) {
    const problem = validateSoundFile(file, recorded);
    setError(problem);
    if (problem) return;
    setSound({ file, url: URL.createObjectURL(file), recorded, duration });
  }

  async function startRecording() {
    setError(null);
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError("L'enregistrement au micro n'est pas disponible sur cet appareil. Choisissez un fichier audio.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError("Micro refusé. Autorisez le micro pour PANU dans les réglages de votre appareil.");
      return;
    }
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(stream);
    rec.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    rec.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      if (timer.current) window.clearInterval(timer.current);
      timer.current = null;
      setRecording(false);
      const seconds = (Date.now() - startedAt.current) / 1000;
      const mime = (rec.mimeType || chunks[0]?.type || "audio/webm").split(";")[0] ?? "audio/webm";
      const ext = mime === "audio/mp4" ? "m4a" : mime === "audio/ogg" ? "ogg" : "webm";
      const file = new File(chunks, `enregistrement.${ext}`, { type: mime });
      if (seconds < 1) { setError("Enregistrement trop court : 1 seconde minimum."); return; }
      pick(file, true, Math.min(seconds, SOUND_MAX_SECONDS));
    };
    recorder.current = rec;
    startedAt.current = Date.now();
    setElapsed(0);
    setSound(null);
    setRecording(true);
    rec.start();
    timer.current = window.setInterval(() => {
      const seconds = (Date.now() - startedAt.current) / 1000;
      setElapsed(seconds);
      if (seconds >= SOUND_MAX_SECONDS && rec.state !== "inactive") rec.stop();
    }, 250);
  }

  async function publish() {
    if (!user || !sound) return;
    const problem = validateSoundTitle(title) ?? validateSoundDuration(sound.duration);
    if (problem) { setError(problem); return; }
    setError(null);
    const stamp = Date.now();
    const mime = sound.file.type.split(";")[0] || "audio/mpeg";
    const soundPath = mediaStoragePath(user.id, "audio", mime, stamp);
    let coverPath: string | null = null;
    let uploaded = false;
    try {
      setBusy("Envoi du son…");
      const upload = await supabase.storage.from("videos").upload(soundPath, sound.file, { contentType: mime, upsert: false });
      if (upload.error) throw new Error("L'envoi du son a échoué. Vérifiez votre connexion et réessayez.");
      uploaded = true;
      if (cover) {
        setBusy("Envoi de la pochette…");
        const image = await compressImage(cover.file, uploadImageTarget(dataMode.mode));
        const path = `${user.id}/cover-${stamp}.${image.type === "image/png" ? "png" : image.type === "image/webp" ? "webp" : "jpg"}`;
        const result = await supabase.storage.from("videos").upload(path, image, { contentType: image.type, upsert: false });
        if (result.error) throw new Error("L'envoi de la pochette a échoué. Réessayez ou retirez la pochette.");
        coverPath = path;
      }
      setBusy("Publication…");
      const insert = await supabase.from("posts").insert({
        author_id: user.id,
        kind: "audio",
        source: "upload",
        title: title.trim(),
        caption: soundCaption(artist, genre),
        video_path: soundPath,
        cover_path: coverPath,
        media_duration: Number(sound.duration.toFixed(2)),
        category: "Musique",
        allow_remix: reuse,
        visibility: settings.prefs.default_post_visibility,
        allow_comments: settings.prefs.default_allow_comments,
      });
      if (insert.error) throw new Error("Le son n'a pas pu être publié. Réessayez.");
      await queryClient.invalidateQueries({ queryKey: ["posts"] });
      setDone(true);
    } catch (e) {
      const paths = [...(uploaded ? [soundPath] : []), ...(coverPath ? [coverPath] : [])];
      if (paths.length) await supabase.storage.from("videos").remove(paths);
      setError(e instanceof Error ? e.message : "Publication impossible.");
    } finally {
      setBusy(null);
    }
  }

  if (done) {
    return (
      <div role="status" className={cn(card, "space-y-3 text-center")}>
        <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-brand text-primary-foreground">
          <Disc3 className="size-7" />
        </span>
        <h2 className="text-base font-bold">Votre son est en ligne</h2>
        <p className="text-sm text-muted-foreground">
          {reuse ? "Les créateurs qui le voient peuvent l'utiliser dans leurs vidéos avec le bouton « Ce son »." : "La réutilisation par d'autres créateurs est désactivée pour ce son."}
        </p>
        <Link to="/profil" className="inline-flex h-11 items-center justify-center rounded-full bg-brand px-6 text-sm font-semibold text-primary-foreground">
          Voir mon profil
        </Link>
      </div>
    );
  }

  const visibility = settings.prefs.default_post_visibility;
  return (
    <div className="space-y-4">
      <section aria-label="Fichier audio" className="relative overflow-hidden rounded-3xl border border-border bg-surface-gradient p-5 text-center shadow-glow">
        <span className="relative mx-auto flex size-16 items-center justify-center rounded-2xl border border-border bg-background/60">
          <Music2 className="size-8 text-accent" strokeWidth={1.6} />
          <span className="absolute -right-2 -bottom-2 flex size-7 items-center justify-center rounded-full bg-brand text-primary-foreground shadow-glow">
            <ArrowUp className="size-4" strokeWidth={2.5} />
          </span>
        </span>
        <h2 className="mt-4 text-base font-bold">Sélectionner un fichier audio</h2>
        <p className="mt-1 text-xs text-muted-foreground">MP3, WAV, M4A, AAC • Jusqu'à 15 Mo • Durée max. 5 min</p>

        {sound ? (
          <div className="mt-4 space-y-2 rounded-2xl border border-border bg-background/60 p-3 text-left">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <p className="min-w-0 truncate text-sm font-semibold">
                {sound.recorded ? "Enregistrement au micro" : sound.file.name}
                {sound.duration ? <span className="font-normal text-muted-foreground"> · {soundClock(sound.duration)}</span> : null}
              </p>
              <button type="button" aria-label="Retirer le son" disabled={Boolean(busy)} onClick={() => { setSound(null); setError(null); }} className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground">
                <Trash2 className="size-4" />
              </button>
            </div>
            <audio
              src={sound.url}
              controls
              preload="metadata"
              className="w-full"
              onLoadedMetadata={(event) => {
                if (sound.recorded) return;
                const seconds = event.currentTarget.duration;
                const problem = validateSoundDuration(seconds);
                if (problem) { setError(problem); setSound(null); return; }
                setSound((current) => (current ? { ...current, duration: seconds } : current));
              }}
              onError={() => { setError("Ce fichier audio ne peut pas être lu sur cet appareil."); setSound(null); }}
            />
          </div>
        ) : null}

        {recording ? (
          <div className="mt-4 space-y-3">
            <p role="status" className="text-sm font-semibold tabular-nums">
              <span className="mr-2 inline-block size-2.5 rounded-full bg-destructive align-middle motion-safe:animate-pulse" />
              Enregistrement… {soundClock(elapsed)} / {soundClock(SOUND_MAX_SECONDS)}
            </p>
            <button type="button" onClick={() => recorder.current?.stop()} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-border bg-surface text-sm font-semibold">
              <Square className="size-4" fill="currentColor" /> Arrêter l'enregistrement
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-2">
            <button type="button" disabled={Boolean(busy)} onClick={() => fileInput.current?.click()} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground disabled:opacity-50">
              <Music2 className="size-5" /> {sound ? "Choisir un autre fichier audio" : "Choisir un fichier audio"}
            </button>
            <button type="button" disabled={Boolean(busy)} onClick={() => void startRecording()} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-border bg-background/60 px-5 text-sm font-semibold disabled:opacity-50">
              <Mic className="size-5 text-accent" /> Enregistrer un son au micro
            </button>
          </div>
        )}
        <input
          ref={fileInput}
          type="file"
          accept=".mp3,.wav,.m4a,.aac,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/aac"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) pick(file, false);
          }}
        />
      </section>

      <section aria-label="Infos de la chanson" className={cn(card, "space-y-4")}>
        <label className={label}>
          Titre de la chanson / du son
          <input className={field} value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} placeholder="Ex : Bolingo ya Solo (Remix)" />
        </label>
        <label className={label}>
          Artiste / Créateur du son
          <input className={field} value={artist} maxLength={80} onChange={(e) => setArtist(e.target.value)} placeholder="Ex : Fally, Votre nom ou Groupe" />
        </label>
        <div>
          <p className={label}>Genre</p>
          <div role="group" aria-label="Genre" className="mt-2 flex flex-wrap gap-2">
            {SOUND_GENRES.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={genre === item}
                onClick={() => setGenre(genre === item ? null : item)}
                className={cn(
                  "h-9 rounded-full border px-3.5 text-xs font-semibold",
                  genre === item ? "border-transparent bg-brand text-primary-foreground" : "border-border bg-background text-muted-foreground",
                )}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className={label}>Pochette (facultatif)</p>
          <div className="mt-2 flex items-center gap-3">
            <button type="button" aria-label={cover ? "Changer la pochette" : "Ajouter une pochette"} disabled={Boolean(busy)} onClick={() => coverInput.current?.click()} className="relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-dashed border-border bg-background">
              {cover ? <img src={cover.url} alt="Pochette choisie" className="size-full object-cover" /> : <Camera className="size-7 text-muted-foreground" strokeWidth={1.6} />}
              {cover ? null : (
                <span className="absolute right-1 bottom-1 flex size-6 items-center justify-center rounded-full bg-brand text-primary-foreground">
                  <Plus className="size-4" strokeWidth={2.5} />
                </span>
              )}
            </button>
            <div className="min-w-0 text-xs text-muted-foreground">
              <p>Image carrée conseillée (JPG, PNG ou WebP).</p>
              {cover ? (
                <button type="button" onClick={() => setCover(null)} className="mt-1 flex min-h-9 items-center font-semibold text-accent">
                  Retirer la pochette
                </button>
              ) : null}
            </div>
          </div>
          <input
            ref={coverInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              const problem = file.type === "image/gif" ? "Choisissez une image JPG, PNG ou WebP." : validateImageFile(file);
              setError(problem);
              if (!problem) setCover({ file, url: URL.createObjectURL(file) });
            }}
          />
        </div>
      </section>

      <section aria-label="Réutilisation par la communauté" className={card}>
        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-brand text-primary-foreground">
            <Volume2 className="size-5" />
          </span>
          <label htmlFor="reutilisation" className="min-w-0">
            <span className="block text-sm font-bold">Permettre la réutilisation par les créateurs</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">Les utilisateurs pourront utiliser ce son dans leurs Reels et vidéos PANU</span>
          </label>
          <Switch id="reutilisation" checked={reuse} onCheckedChange={setReuse} className="mt-1 h-6 w-11 [&>span]:size-5 [&>span]:data-[state=checked]:translate-x-5" />
        </div>
        <p className="mt-3 inline-flex rounded-full border border-border bg-background px-3 py-1 text-[0.6875rem] font-semibold text-accent">
          {reuse ? "Son Original • Disponible pour tous" : "Son Original • Réutilisation désactivée"}
        </p>
        {reuse && visibility !== "public" ? (
          <p className="mt-2 text-xs text-muted-foreground">
            Vos publications sont réglées sur « {visibility === "followers" ? "Abonnés" : "Moi uniquement"} » : seules ces personnes verront ce son (Paramètres → Confidentialité).
          </p>
        ) : null}
      </section>

      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {busy ? <p role="status" className="text-sm text-muted-foreground">{busy}</p> : null}

      <button type="button" disabled={!sound || Boolean(busy) || recording} onClick={() => void publish()} className="inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-brand px-6 text-base font-bold text-primary-foreground shadow-glow disabled:opacity-50">
        <Disc3 className="size-5" /> {busy ? "Publication en cours…" : "Importer et publier le son"}
      </button>
      <p className="text-center text-[0.6875rem] text-muted-foreground">En publiant, vous certifiez posséder les droits ou l'autorisation de ce son.</p>
    </div>
  );
}
