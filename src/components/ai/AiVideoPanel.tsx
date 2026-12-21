import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Download, ImagePlus, RefreshCw, Send, Sparkles, Type, X } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";

import { ActionButton } from "@/components/common/ActionButton";
import { timeAgo } from "@/components/video/time";
import { useAuth } from "@/hooks/useAuth";
import { useCredits } from "@/hooks/useCredits";
import { supabase } from "@/integrations/supabase/client";
import { AI_CREDIT_COSTS } from "@/lib/credits";
import { videoLaunchProblem } from "@/lib/magic-rules";
import { TEMPLATE_PHOTO_PICK_MAX, TEMPLATE_PHOTO_TYPES, uploadTemplatePhoto } from "@/lib/template-photo";
import { checkAiVideo, latestRunningAiVideo, startAiVideo } from "@/lib/video-ai.functions";
import { AI_DURATIONS, AI_PROMPT_MAX, validateAiPrompt } from "@/lib/video-rules";
import { cn } from "@/lib/utils";

import { GenerationStatus } from "./GenerationStatus";

const inputClass =
  "w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden";
const choice = "flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold";
const choiceOn = "border-transparent bg-brand text-primary-foreground";
const choiceOff = "border-border bg-surface text-muted-foreground";

type Source = "text" | "image";
type Result = { videoPath: string; url: string; provider: string | null };

/**
 * Génération vidéo de PANU MAGIC : texte vers vidéo ou image vers vidéo, suivi réel de la tâche,
 * aperçu, nouvelle génération, téléchargement et passage à la publication.
 */
export function AiVideoPanel({
  initialSource = "text",
  onPublish,
}: {
  initialSource?: Source;
  onPublish: (videoPath: string, url: string) => void;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const credits = useCredits();
  const start = useServerFn(startAiVideo);
  const check = useServerFn(checkAiVideo);
  const fetchRunning = useServerFn(latestRunningAiVideo);
  const photoInput = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState<Source>(initialSource);
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const [prompt, setPrompt] = useState("");
  const [duration, setDuration] = useState<(typeof AI_DURATIONS)[number]>(5);
  const [aspectRatio, setAspectRatio] = useState<"9:16" | "16:9">("9:16");
  const [jobId, setJobId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [provider, setProvider] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => setSource(initialSource), [initialSource]);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);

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
    const stop = () => {
      setJobId(null);
      setStatus(null);
      setProgress(null);
      setStartedAt(null);
      void queryClient.invalidateQueries({ queryKey: ["credits"] });
    };
    const tick = async () => {
      try {
        const r = await check({ data: { jobId } });
        if (cancelled) return;
        if (r.status === "completed") {
          stop();
          setResult({ videoPath: r.videoPath, url: r.videoUrl, provider: r.provider });
          void queryClient.invalidateQueries({ queryKey: ["ai-videos"] });
          return;
        }
        if (r.status === "failed") {
          stop();
          setError(r.error);
          return;
        }
        setProvider(r.provider);
        setProgress(r.progress);
        setStatus(
          r.status === "queued"
            ? `En file d'attente chez ${r.provider}${r.queuePosition !== null ? ` (position ${r.queuePosition + 1})` : ""}`
            : `${r.provider} génère la vidéo${r.progress ? ` (${Math.round(r.progress)} %)` : "…"}`,
        );
        timer = setTimeout(() => void tick(), 5000);
      } catch (e) {
        if (cancelled) return;
        stop();
        setError(e instanceof Error ? e.message : "Suivi de la génération impossible.");
      }
    };
    timer = setTimeout(() => void tick(), 3000);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [jobId, check, queryClient]);

  function pickPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!TEMPLATE_PHOTO_TYPES.includes(file.type)) return setError("Choisissez une photo JPEG, PNG ou WebP.");
    if (file.size > TEMPLATE_PHOTO_PICK_MAX) return setError("Photo trop lourde (15 Mo maximum).");
    setError(null);
    setPhoto({ file, url: URL.createObjectURL(file) });
  }

  const balance = credits.data ? credits.data.balance : credits.isPending ? null : 0;
  const cost = AI_CREDIT_COSTS.video;

  async function handleGenerate() {
    const problem = validateAiPrompt(prompt) ?? videoLaunchProblem({ balance, cost, source, hasPhoto: Boolean(photo) });
    if (problem) {
      setError(problem);
      return;
    }
    if (!user) return;
    setError(null);
    setResult(null);
    setStarting(true);
    setProgress(null);
    setStartedAt(Date.now());
    try {
      let photoPath: string | undefined;
      if (source === "image" && photo) {
        setStatus("Envoi de votre photo…");
        photoPath = await uploadTemplatePhoto(user.id, photo.file);
      }
      setStatus("Envoi de la demande au fournisseur…");
      const r = await start({ data: { prompt: prompt.trim(), duration, aspectRatio, ...(photoPath ? { photoPath } : {}) } });
      setProvider(r.provider);
      setStatus(`Génération lancée chez ${r.provider}`);
      setJobId(r.jobId);
    } catch (e) {
      setStatus(null);
      setStartedAt(null);
      setError(e instanceof Error ? e.message : "La génération n'a pas pu démarrer.");
    } finally {
      setStarting(false);
      void queryClient.invalidateQueries({ queryKey: ["credits"] });
    }
  }

  const running = starting || Boolean(jobId);

  return (
    <>
      <section aria-label="Générer une vidéo avec l'IA" className="space-y-4 rounded-2xl border border-border bg-surface-gradient p-4">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Sparkles className="size-4 text-accent" /> Générer une vidéo
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Rien n'est lancé avant votre appui sur « Générer ma vidéo ». Une vidéo coûte {cost} crédits ; ils sont rendus si
            la création échoue.
          </p>
        </div>

        <div role="group" aria-label="Point de départ" className="flex gap-2">
          <button type="button" disabled={running} aria-pressed={source === "text"} onClick={() => setSource("text")} className={cn(choice, source === "text" ? choiceOn : choiceOff)}>
            <Type className="size-4" /> Texte vers vidéo
          </button>
          <button type="button" disabled={running} aria-pressed={source === "image"} onClick={() => setSource("image")} className={cn(choice, source === "image" ? choiceOn : choiceOff)}>
            <ImagePlus className="size-4" /> Image vers vidéo
          </button>
        </div>

        {source === "image" ? (
          <div>
            <input ref={photoInput} type="file" accept={TEMPLATE_PHOTO_TYPES.join(",")} className="hidden" onChange={pickPhoto} />
            {photo ? (
              <div className="relative mx-auto w-fit">
                <img src={photo.url} alt="Aperçu de la photo à animer" className="max-h-56 rounded-xl border border-border object-contain" />
                <button type="button" disabled={running} aria-label="Retirer la photo" onClick={() => setPhoto(null)} className="absolute top-2 right-2 flex size-8 items-center justify-center rounded-full bg-background/85 text-foreground">
                  <X className="size-4" />
                </button>
              </div>
            ) : (
              <button type="button" disabled={running} onClick={() => photoInput.current?.click()} className="flex min-h-28 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-surface text-sm font-semibold text-foreground">
                <ImagePlus className="size-6 text-accent" />
                Choisir la photo à animer
                <span className="text-[0.6875rem] font-normal text-muted-foreground">JPEG, PNG ou WebP · 15 Mo au plus · supprimée après la création</span>
              </button>
            )}
          </div>
        ) : null}

        <label className="block text-xs text-muted-foreground">
          {source === "image" ? "Comment l'IA doit-elle animer cette photo ?" : "Décrivez la vidéo souhaitée"}
          <textarea
            value={prompt}
            maxLength={AI_PROMPT_MAX}
            onChange={(e) => setPrompt(e.target.value)}
            rows={4}
            disabled={running}
            placeholder={
              source === "image"
                ? "Ex. : La personne sourit et tourne lentement la tête, lumière douce du soir"
                : "Ex. : Coucher de soleil sur le fleuve Congo, pirogue qui glisse lentement"
            }
            className={`${inputClass} mt-1 resize-none`}
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block text-xs text-muted-foreground">
            Durée
            <select value={duration} disabled={running} onChange={(e) => setDuration(Number(e.target.value) as (typeof AI_DURATIONS)[number])} className={`${inputClass} mt-1`}>
              {AI_DURATIONS.map((d) => (
                <option key={d} value={d}>{d} secondes</option>
              ))}
            </select>
          </label>
          <label className="block text-xs text-muted-foreground">
            Format
            <select value={aspectRatio} disabled={running} onChange={(e) => setAspectRatio(e.target.value as "9:16" | "16:9")} className={`${inputClass} mt-1`}>
              <option value="9:16">Vertical (9:16)</option>
              <option value="16:9">Horizontal (16:9)</option>
            </select>
          </label>
        </div>
        {source === "image" ? (
          <p className="text-[0.6875rem] text-muted-foreground">Selon le moteur disponible, la vidéo peut garder les proportions de votre photo.</p>
        ) : null}

        {running && startedAt !== null ? (
          <div
            role="progressbar"
            aria-label="Progression de la génération"
            aria-valuemin={0}
            aria-valuemax={100}
            {...(progress !== null ? { "aria-valuenow": Math.round(progress) } : {})}
            className="h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div className={cn("h-full rounded-full bg-brand", progress === null && "w-1/3 animate-pulse")} style={progress !== null ? { width: `${Math.max(4, Math.min(100, progress))}%` } : undefined} />
          </div>
        ) : null}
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
        {!result ? (
          <>
            <ActionButton className="w-full gap-2" disabled={running} onClick={() => void handleGenerate()}>
              <Sparkles className="size-4" />
              {running ? "Génération en cours…" : `Générer ma vidéo · ${cost} crédits`}
            </ActionButton>
            <p className="text-center text-[0.6875rem] text-muted-foreground">
              {balance === null ? "Lecture de votre solde…" : `Votre solde : ${balance} crédit${balance > 1 ? "s" : ""}`}
            </p>
          </>
        ) : null}
      </section>

      {result ? (
        <section aria-label="Votre vidéo" className="space-y-3 rounded-2xl border border-border bg-surface p-4">
          <h2 className="text-base font-semibold text-foreground">Votre vidéo est prête</h2>
          <video src={result.url} controls playsInline preload="metadata" className="mx-auto max-h-[60vh] w-full rounded-xl bg-background object-contain" />
          <p className="text-center text-xs text-muted-foreground">
            Enregistrée dans votre espace PANU (privée){result.provider ? ` · créée avec ${result.provider}` : ""}.
          </p>
          <ActionButton className="w-full gap-2" onClick={() => onPublish(result.videoPath, result.url)}>
            <Send className="size-4" /> Publier sur PANU
          </ActionButton>
          <div className="grid grid-cols-2 gap-2">
            <ActionButton variant="outline" className="gap-2" disabled={running} onClick={() => void handleGenerate()}>
              <RefreshCw className="size-4" /> Régénérer · {cost} crédits
            </ActionButton>
            <a href={`${result.url}${result.url.includes("?") ? "&" : "?"}download=panu-video-ia.mp4`} className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border text-sm font-semibold text-foreground">
              <Download className="size-4" /> Télécharger
            </a>
          </div>
        </section>
      ) : null}

      <MyAiVideos userId={user?.id ?? null} />
    </>
  );
}

/** Vidéos IA déjà créées par le membre (fichiers conservés dans son espace privé). */
function MyAiVideos({ userId }: { userId: string | null }) {
  const query = useQuery({
    queryKey: ["ai-videos", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("video_jobs")
        .select("id, prompt, created_at")
        .eq("status", "completed")
        .not("video_path", "is", null)
        .order("created_at", { ascending: false })
        .limit(6);
      if (error) throw error;
      return data;
    },
  });
  if (!query.data?.length) return null;
  return (
    <section aria-label="Mes vidéos IA" className="rounded-2xl border border-border bg-surface p-4">
      <h2 className="text-sm font-semibold text-foreground">Mes vidéos IA</h2>
      <ul className="mt-2 divide-y divide-border">
        {query.data.map((job) => (
          <li key={job.id}>
            <Link to="/creer/video" search={{ edit: job.id }} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5">
              <span className="min-w-0">
                <span className="block truncate text-sm text-foreground">{job.prompt}</span>
                <span className="block text-[0.6875rem] text-muted-foreground">{timeAgo(job.created_at)}</span>
              </span>
              <span className="text-xs font-semibold text-accent">Ouvrir</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
