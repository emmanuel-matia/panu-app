/** Destinations de partage externes : adresses officielles et choix du mode d'envoi d'un fichier. */
export type FileTarget = "tiktok" | "youtube";

export const TARGET_LABELS: Record<FileTarget, string> = { tiktok: "TikTok", youtube: "YouTube" };

/** Pages officielles de mise en ligne, ouvertes quand l'application n'est pas disponible. */
export const UPLOAD_PAGES: Record<FileTarget, string> = {
  tiktok: "https://www.tiktok.com/upload",
  youtube: "https://www.youtube.com/upload",
};

export function facebookShareUrl(url: string): string {
  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
}

export function whatsappShareUrl(title: string, url: string): string {
  return `https://wa.me/?text=${encodeURIComponent(`${title}\n${url}`)}`;
}

/** Messenger : lien direct vers l'application sur téléphone ; sur ordinateur Facebook exige un identifiant d'application, donc aucun lien. */
export function messengerShareUrl(url: string, phone: boolean): string | null {
  return phone ? `fb-messenger://share/?link=${encodeURIComponent(url)}` : null;
}

/**
 * Comment remettre un fichier vidéo à une autre application :
 * - `app` : application Android PANU, envoi direct à TikTok / YouTube ;
 * - `system` : partage du téléphone (l'utilisateur y choisit l'application) ;
 * - `download` : téléchargement puis page officielle de mise en ligne ;
 * - `update` : ancienne application PANU, incapable d'envoyer un fichier.
 */
export type FileRoute = "app" | "system" | "download" | "update";
export function fileRoute(env: { nativeApp: boolean; nativeShare: boolean; systemFiles: boolean }): FileRoute {
  if (env.nativeApp) return env.nativeShare ? "app" : "update";
  return env.systemFiles ? "system" : "download";
}

export function sharedFileName(postId: string, mime: string): string {
  const ext = mime.includes("webm") ? "webm" : mime.includes("quicktime") ? "mov" : mime.includes("mp4") ? "mp4"
    : mime.includes("jpeg") ? "jpg" : mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : mime.includes("gif") ? "gif"
    : mime.includes("mpeg") ? "mp3" : mime.startsWith("video/") ? "mp4" : "bin";
  return `panu-${postId}.${ext}`;
}

/** Durée ISO 8601 (PT1M5S) pour les métadonnées vidéo. */
export function isoDuration(seconds: number): string {
  const s = Math.max(1, Math.round(seconds));
  const m = Math.floor(s / 60);
  return `PT${m ? `${m}M` : ""}${s % 60 || !m ? `${s % 60}S` : ""}`;
}

/** Durée réellement lue d'une vidéo publiée (après découpe), en secondes ; null si inconnue. */
export function playedSeconds(p: { mediaDuration: number | null; trimStart: number; trimEnd: number | null }): number | null {
  const end = p.trimEnd ?? p.mediaDuration;
  if (end === null || !Number.isFinite(end)) return null;
  const length = end - (p.trimStart || 0);
  return length > 0 ? length : null;
}
