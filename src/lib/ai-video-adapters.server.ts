/** Adaptateurs vidéo du moteur IA PANU (serveur uniquement) : un fournisseur = un adaptateur. */
import { base64ToBytes, bytesToBase64, providerError } from "./ai-providers.server";
import { GEMINI_JOB_PREFIX, MAGICHOUR_JOB_PREFIX, OPENROUTER_JOB_PREFIX } from "./video-rules";

export type VideoPoll =
  | { state: "queued" | "in_progress"; queuePosition: number | null; progress?: number }
  /** Vidéo prête : soit un lien (avec les en-têtes à joindre s'il n'est pas public), soit directement les octets. */
  | { state: "done"; url: string; headers?: Record<string, string> }
  | { state: "done"; bytes: ArrayBuffer }
  | { state: "failed"; message: string };

const GEMINI_INTERACTIONS = "https://generativelanguage.googleapis.com/v1beta/interactions";
/** Modèle vidéo de Google (3 à 15 secondes, portrait ou paysage, photo de départ possible). */
const GEMINI_VIDEO_MODEL = "gemini-omni-1.2-flash";
const GEMINI_RESOLUTION = "720p";
const GEMINI_INTERACTION_ID = /^v1_[A-Za-z0-9_-]{1,400}$/;
const GEMINI_FILE_URL = /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/files\//;

type GeminiInteraction = {
  id?: string;
  status?: string;
  errors?: { message?: string }[];
  error?: { message?: string };
  steps?: { type?: string; content?: { type?: string; data?: string; uri?: string }[] }[];
};

/**
 * Lance une vidéo Gemini en arrière-plan (texte, ou photo de départ si `photo`). Renvoie l'identifiant PANU `gm_<id>`.
 * Un compte Google sans facturation est refusé ici (quota vidéo à zéro) : le moteur passe au fournisseur suivant.
 */
export async function startGeminiVideo(
  key: string,
  prompt: string,
  duration: number,
  aspectRatio: string,
  photo?: { bytes: ArrayBuffer; mime: string },
): Promise<string> {
  const response = await fetch(GEMINI_INTERACTIONS, {
    method: "POST",
    headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: GEMINI_VIDEO_MODEL,
      input: photo
        ? [
            { type: "image", data: bytesToBase64(photo.bytes), mime_type: photo.mime },
            { type: "text", text: prompt },
          ]
        : prompt,
      background: true,
      response_format: { type: "video", aspect_ratio: aspectRatio, duration: `${duration}s`, resolution: GEMINI_RESOLUTION },
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) throw await providerError("Google Gemini", response);
  const job = (await response.json()) as GeminiInteraction;
  if (!job.id || !GEMINI_INTERACTION_ID.test(job.id)) throw new Error("Google Gemini n'a pas renvoyé d'identifiant de génération.");
  if (job.status === "failed" || job.status === "cancelled") {
    throw new Error(`Google Gemini n'a pas pu lancer la vidéo. ${job.errors?.[0]?.message ?? job.error?.message ?? ""}`.trim());
  }
  return `${GEMINI_JOB_PREFIX}${job.id}`;
}

/** Suit une vidéo Gemini ; la vidéo terminée arrive dans la réponse (octets) ou par un lien Google protégé par la clé. */
export async function pollGeminiVideo(key: string, jobId: string): Promise<VideoPoll> {
  const id = jobId.slice(GEMINI_JOB_PREFIX.length);
  if (!GEMINI_INTERACTION_ID.test(id)) return { state: "failed", message: "Génération introuvable chez Google Gemini." };
  const response = await fetch(`${GEMINI_INTERACTIONS}/${id}`, {
    headers: { "x-goog-api-key": key },
    signal: AbortSignal.timeout(60_000),
  });
  if (response.status === 404 || response.status === 400) {
    return { state: "failed", message: "Génération introuvable chez Google Gemini." };
  }
  if (!response.ok) throw await providerError("Google Gemini", response);
  const job = (await response.json()) as GeminiInteraction;
  if (job.status === "in_progress") return { state: "in_progress", queuePosition: null };
  if (job.status !== "completed") {
    const detail = job.errors?.[0]?.message ?? job.error?.message ?? "";
    // Le détail du fournisseur reste dans les journaux du serveur.
    console.error(`[Gemini vidéo] ${job.status}: ${detail}`);
    return {
      state: "failed",
      message: /quota|rate limit|billing/i.test(detail)
        ? "Google Gemini : quota vidéo atteint sur le compte."
        : "Google Gemini n'a pas pu générer cette vidéo.",
    };
  }
  const video = job.steps
    ?.filter((s) => s.type === "model_output")
    .flatMap((s) => s.content ?? [])
    .find((c) => c.type === "video");
  if (video?.data) return { state: "done", bytes: base64ToBytes(video.data) };
  if (video?.uri && GEMINI_FILE_URL.test(video.uri)) return { state: "done", url: video.uri, headers: { "x-goog-api-key": key } };
  return { state: "failed", message: "Google Gemini n'a renvoyé aucune vidéo (contenu peut-être refusé par son filtre)." };
}

const OPENROUTER_VIDEOS = "https://openrouter.ai/api/v1/videos";
/** Modèle vidéo de Google servi par OpenRouter : accepte 5 et 10 secondes, portrait et paysage, photo de départ. */
const OPENROUTER_VIDEO_MODEL = "google/gemini-omni-1.2-flash";
const OPENROUTER_RESOLUTION = "720p";
const OPENROUTER_JOB_ID = /^gen-vid-[A-Za-z0-9-]{1,80}$/;
const OPENROUTER_HOSTS = /^https:\/\/((eu|us)\.)?openrouter\.ai\/api\/v1\/videos\//;

type OpenrouterJob = {
  id?: string;
  status?: "pending" | "in_progress" | "completed" | "failed" | "cancelled" | "expired";
  progress?: number;
  error?: string;
  unsigned_urls?: string[];
};

/** Lance une vidéo chez OpenRouter (texte, ou photo de départ si `imageUrl`). Renvoie l'identifiant PANU `or_<id>`. */
export async function startOpenrouterVideo(
  key: string,
  prompt: string,
  duration: number,
  aspectRatio: string,
  imageUrl?: string,
): Promise<string> {
  const response = await fetch(OPENROUTER_VIDEOS, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: OPENROUTER_VIDEO_MODEL,
      prompt,
      duration,
      resolution: OPENROUTER_RESOLUTION,
      aspect_ratio: aspectRatio,
      ...(imageUrl
        ? { frame_images: [{ type: "image_url", image_url: { url: imageUrl }, frame_type: "first_frame" }] }
        : {}),
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw await providerError("OpenRouter", response);
  const job = (await response.json()) as OpenrouterJob;
  if (!job.id || !OPENROUTER_JOB_ID.test(job.id)) throw new Error("OpenRouter n'a pas renvoyé d'identifiant de génération.");
  if (job.status === "failed" || job.status === "cancelled" || job.status === "expired") {
    throw new Error(`OpenRouter n'a pas pu lancer la vidéo. ${job.error ?? ""}`.trim());
  }
  return `${OPENROUTER_JOB_PREFIX}${job.id}`;
}

/** Suit une vidéo OpenRouter ; l'identifiant est vérifié avant d'être placé dans l'URL. */
export async function pollOpenrouterVideo(key: string, jobId: string): Promise<VideoPoll> {
  const id = jobId.slice(OPENROUTER_JOB_PREFIX.length);
  if (!OPENROUTER_JOB_ID.test(id)) return { state: "failed", message: "Génération introuvable chez OpenRouter." };
  const response = await fetch(`${OPENROUTER_VIDEOS}/${id}`, {
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status === 404) return { state: "failed", message: "Génération introuvable chez OpenRouter." };
  if (!response.ok) throw await providerError("OpenRouter", response);
  const job = (await response.json()) as OpenrouterJob;
  switch (job.status) {
    case "completed": {
      const url = job.unsigned_urls?.[0];
      if (!url || !OPENROUTER_HOSTS.test(url)) return { state: "failed", message: "OpenRouter n'a renvoyé aucune vidéo." };
      return { state: "done", url, headers: { Authorization: `Bearer ${key}` } };
    }
    case "failed":
    case "cancelled":
    case "expired":
      // Le détail du fournisseur reste dans les journaux du serveur.
      console.error(`[OpenRouter vidéo] ${job.status}: ${job.error ?? ""}`);
      return { state: "failed", message: "OpenRouter n'a pas pu générer cette vidéo." };
    case "in_progress":
      return { state: "in_progress", queuePosition: null, ...(typeof job.progress === "number" ? { progress: job.progress } : {}) };
    default:
      return { state: "queued", queuePosition: null };
  }
}

export const MAGICHOUR_API = "https://api.magichour.ai/v1";
/** Résolution acceptée par l'offre gratuite de Magic Hour (modèle choisi automatiquement par Magic Hour). */
const MAGICHOUR_RESOLUTION = "480p";
const MAGICHOUR_JOB_ID = /^[A-Za-z0-9_-]{1,100}$/;

type MagichourError = { code?: string; message?: string };
type MagichourProject = {
  id?: string;
  status?: "draft" | "queued" | "rendering" | "complete" | "error" | "canceled";
  downloads?: { url?: string; expires_at?: string }[];
  error?: MagichourError | null;
};

/** Traduit un refus de Magic Hour : clé (401), crédits ou offre (402), demande invalide. Le détail reste dans les journaux. */
export async function magichourError(response: Response): Promise<Error> {
  const raw = await response.text().catch(() => "");
  console.error(`[Magic Hour] ${response.status}: ${raw.slice(0, 800)}`);
  let body: MagichourError = {};
  try {
    body = JSON.parse(raw) as MagichourError;
  } catch {
    // Réponse non JSON : on se fie au code HTTP.
  }
  if (response.status === 401) return new Error("Magic Hour : clé refusée ou absente (401). Vérifiez la clé Magic Hour enregistrée dans les secrets.");
  if (response.status === 402) {
    return new Error(
      body.code === "insufficient_credits"
        ? "Magic Hour : crédits insuffisants sur votre compte Magic Hour."
        : "Magic Hour : l'offre actuelle du compte ne permet pas cette création (paiement ou abonnement requis).",
    );
  }
  if (response.status === 429) return new Error("Magic Hour : quota atteint ou trop de demandes.");
  return new Error(`Magic Hour a refusé la demande (${response.status}). ${body.message ?? ""}`.trim());
}

/**
 * Lance une vidéo Magic Hour à partir d'un texte, ou d'une photo déjà envoyée chez Magic Hour (`imagePath`).
 * Renvoie l'identifiant PANU `mh_<id>`.
 */
export async function startMagichourVideo(
  key: string,
  prompt: string,
  duration: number,
  aspectRatio: string,
  imagePath?: string,
): Promise<string> {
  const response = await fetch(`${MAGICHOUR_API}/${imagePath ? "image-to-video" : "text-to-video"}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      end_seconds: duration,
      resolution: MAGICHOUR_RESOLUTION,
      style: { prompt },
      ...(imagePath ? { assets: { image_file_path: imagePath } } : { aspect_ratio: aspectRatio }),
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw await magichourError(response);
  const job = (await response.json()) as MagichourProject;
  if (!job.id || !MAGICHOUR_JOB_ID.test(job.id)) throw new Error("Magic Hour n'a pas renvoyé d'identifiant de génération.");
  return `${MAGICHOUR_JOB_PREFIX}${job.id}`;
}

/** Suit une vidéo Magic Hour jusqu'à `complete`, puis renvoie le lien de téléchargement de `downloads`. */
export async function pollMagichourVideo(key: string, jobId: string): Promise<VideoPoll> {
  const id = jobId.slice(MAGICHOUR_JOB_PREFIX.length);
  if (!MAGICHOUR_JOB_ID.test(id)) return { state: "failed", message: "Génération introuvable chez Magic Hour." };
  const response = await fetch(`${MAGICHOUR_API}/video-projects/${id}`, {
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status === 404) return { state: "failed", message: "Génération introuvable chez Magic Hour." };
  if (!response.ok) throw await magichourError(response);
  const job = (await response.json()) as MagichourProject;
  switch (job.status) {
    case "complete": {
      const url = job.downloads?.[0]?.url;
      if (!url?.startsWith("https://")) return { state: "failed", message: "Magic Hour n'a renvoyé aucune vidéo." };
      return { state: "done", url };
    }
    case "error":
    case "canceled":
      // Le détail du fournisseur reste dans les journaux du serveur.
      console.error(`[Magic Hour vidéo] ${job.status}: ${job.error?.code ?? ""} ${job.error?.message ?? ""}`);
      return {
        state: "failed",
        message: job.status === "canceled" ? "La vidéo a été annulée chez Magic Hour." : "Magic Hour n'a pas pu générer cette vidéo.",
      };
    case "rendering":
      return { state: "in_progress", queuePosition: null };
    default:
      return { state: "queued", queuePosition: null };
  }
}
