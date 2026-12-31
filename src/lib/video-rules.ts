/** Règles du studio vidéo PANU, sans dépendance au navigateur ni au serveur. */

/** Poids maximal d'une vidéo publiée : celui du stockage PANU. */
export const VIDEO_MAX_BYTES = 200 * 1024 * 1024;
export const VIDEO_MIME_TYPES = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/ogg",
] as const;
const VIDEO_EXTENSIONS: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  ogv: "video/ogg",
};
export const VIDEO_TITLE_MAX = 100;
export const VIDEO_CAPTION_MAX = 500;
export const VIDEO_OVERLAY_MAX = 80;
export const MIN_CLIP_SECONDS = 1;
export const AI_PROMPT_MIN = 10;
export const AI_PROMPT_MAX = 1000;
/** Durées proposées pour une vidéo IA (acceptées par tous les fournisseurs vidéo branchés). */
export const AI_DURATIONS = [5, 10] as const;

/** Préfixes mémorisés dans l'identifiant de tâche pour savoir quel fournisseur suit la vidéo. */
export const PIXVERSE_JOB_PREFIX = "px_";
export const OPENROUTER_JOB_PREFIX = "or_";
export const GEMINI_JOB_PREFIX = "gm_";
export const MAGICHOUR_JOB_PREFIX = "mh_";
export type VideoJobProvider = "gemini" | "openrouter" | "pixverse" | "magichour" | "fal";

/** Fournisseur qui a lancé une vidéo, d'après son identifiant (sans préfixe : Fal.ai, format historique). */
export function videoJobProvider(externalId: string): VideoJobProvider {
  if (externalId.startsWith(GEMINI_JOB_PREFIX)) return "gemini";
  if (externalId.startsWith(OPENROUTER_JOB_PREFIX)) return "openrouter";
  if (externalId.startsWith(PIXVERSE_JOB_PREFIX)) return "pixverse";
  if (externalId.startsWith(MAGICHOUR_JOB_PREFIX)) return "magichour";
  return "fal";
}

/** Type MIME effectif : certains téléphones n'en fournissent pas, on se fie alors à l'extension. */
export function baseMime(type: string): string {
  return (type.split(";")[0] ?? "").trim().toLowerCase();
}

/**
 * Type MIME de publication. Le type annoncé par un enregistreur porte souvent ses codecs
 * (« video/webm;codecs=vp9,opus ») : seule la partie avant le « ; » compte.
 * Certains téléphones n'en fournissent pas, on se fie alors à l'extension.
 */
export function resolveVideoMime(file: { type: string; name?: string }): string | null {
  const type = baseMime(file.type);
  if ((VIDEO_MIME_TYPES as readonly string[]).includes(type)) return type;
  if (type === "video/x-m4v") return "video/mp4";
  const ext = file.name?.split(".").pop()?.toLowerCase() ?? "";
  if (!type || type === "application/octet-stream") return VIDEO_EXTENSIONS[ext] ?? null;
  return null;
}

/** Conteneurs vidéo que PANU ne publie pas tels quels : ils sont convertis sur l'appareil avant l'envoi. */
const CONVERTIBLE_EXTENSIONS = ["mkv", "3gp", "3g2", "avi", "mpg", "mpeg", "wmv", "flv", "ts"];
export type PublishCheck = { ok: true; mime: string | null } | { ok: false; error: string };

/**
 * Contrôle d'une vidéo à publier. `mime` nul = vidéo reconnue mais dans un conteneur à convertir
 * (la conversion se fait automatiquement avant l'envoi).
 */
export function checkPublishVideo(file: { type: string; size: number; name?: string }): PublishCheck {
  if (file.size === 0) return { ok: false, error: "Ce fichier est vide." };
  if (file.size > VIDEO_MAX_BYTES) return { ok: false, error: "Vidéo trop lourde : 200 Mo maximum." };
  const mime = resolveVideoMime(file);
  if (mime) return { ok: true, mime };
  const type = baseMime(file.type);
  const ext = file.name?.split(".").pop()?.toLowerCase() ?? "";
  if (type.startsWith("video/") || ((!type || type === "application/octet-stream") && CONVERTIBLE_EXTENSIONS.includes(ext))) return { ok: true, mime: null };
  return { ok: false, error: "Ce fichier n'est pas une vidéo." };
}

/** Retourne un message d'erreur, ou null si le fichier est accepté. */
export function validateVideoFile(file: { type: string; size: number; name?: string }): string | null {
  if (!resolveVideoMime(file)) {
    return "Format non pris en charge. Utilisez une vidéo MP4, WebM ou MOV.";
  }
  if (file.size === 0) return "Ce fichier est vide.";
  if (file.size > VIDEO_MAX_BYTES) return "Vidéo trop lourde : 200 Mo maximum.";
  return null;
}

export function validateVideoPostFields(fields: {
  title: string;
  caption: string;
  overlayText: string;
}): string | null {
  const title = fields.title.trim();
  if (title.length > VIDEO_TITLE_MAX) {
    return `Le titre ne doit pas dépasser ${VIDEO_TITLE_MAX} caractères.`;
  }
  if (fields.caption.trim().length > VIDEO_CAPTION_MAX) {
    return `La légende ne doit pas dépasser ${VIDEO_CAPTION_MAX} caractères.`;
  }
  if (fields.overlayText.trim().length > VIDEO_OVERLAY_MAX) {
    return `Le texte sur la vidéo ne doit pas dépasser ${VIDEO_OVERLAY_MAX} caractères.`;
  }
  return null;
}

/** Garde un découpage valide : 0 ≤ début < fin ≤ durée, avec au moins 1 s de vidéo. */
export function clampTrim(
  start: number,
  end: number,
  duration: number,
): { start: number; end: number } {
  if (!Number.isFinite(duration) || duration <= 0) return { start: 0, end: 0 };
  const minLength = Math.min(MIN_CLIP_SECONDS, duration);
  const safeEnd = Math.min(Math.max(end, minLength), duration);
  const safeStart = Math.min(Math.max(start, 0), safeEnd - minLength);
  return { start: safeStart, end: safeEnd };
}

/** Chemin de stockage : un dossier par utilisateur (exigé par les règles d'accès). */
export function videoStoragePath(userId: string, mimeType: string, timestamp: number): string {
  const ext =
    mimeType === "video/webm"
      ? "webm"
      : mimeType === "video/quicktime"
        ? "mov"
        : mimeType === "video/ogg"
          ? "ogv"
          : "mp4";
  return `${userId}/video-${timestamp}.${ext}`;
}

export function validateAiPrompt(prompt: string): string | null {
  const text = prompt.trim();
  if (text.length < AI_PROMPT_MIN) {
    return `Décrivez la vidéo en au moins ${AI_PROMPT_MIN} caractères.`;
  }
  if (text.length > AI_PROMPT_MAX) {
    return `La description ne doit pas dépasser ${AI_PROMPT_MAX} caractères.`;
  }
  return null;
}
