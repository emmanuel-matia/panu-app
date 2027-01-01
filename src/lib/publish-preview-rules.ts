import { parsePostOptionFields, type PostOptionFields } from "./post-extras";
/** Règles de l'écran « Aperçu » : dernière étape commune à la caméra et au Studio avant la publication d'une vidéo. */
import type { Visibility } from "./prefs";
import { facebookShareUrl, messengerShareUrl, whatsappShareUrl } from "./share-targets";

export const VISIBILITY_OPTIONS: { id: Visibility; label: string; detail: string }[] = [
  { id: "public", label: "Tout le monde peut voir cette publication", detail: "Visible dans le fil public et sur votre profil." },
  { id: "followers", label: "Mes abonnés", detail: "Visible seulement par les personnes qui vous suivent." },
  { id: "private", label: "Moi uniquement", detail: "Visible par vous seul, sur votre profil." },
];
export function visibilityLabel(value: Visibility): string {
  return VISIBILITY_OPTIONS.find((o) => o.id === value)?.label ?? VISIBILITY_OPTIONS[0]!.label;
}

export const SHARE_TARGETS = [
  { id: "whatsapp", label: "WhatsApp" },
  { id: "facebook", label: "Facebook" },
  { id: "messenger", label: "Messenger" },
  { id: "tiktok", label: "TikTok" },
  { id: "sms", label: "SMS" },
  { id: "telegram", label: "Telegram" },
  { id: "autres", label: "Autres applications" },
] as const;
export type ShareTargetId = (typeof SHARE_TARGETS)[number]["id"];
export function isShareTarget(value: unknown): value is ShareTargetId {
  return SHARE_TARGETS.some((t) => t.id === value);
}
export function shareTargetLabel(id: ShareTargetId): string {
  return SHARE_TARGETS.find((t) => t.id === id)!.label;
}

/** Destinations proposées : Messenger n'a de lien direct que sur téléphone. */
export function availableShareTargets(phone: boolean): ShareTargetId[] {
  return SHARE_TARGETS.map((t) => t.id).filter((id) => id !== "messenger" || phone);
}

/**
 * Ce qui part vers l'application choisie :
 * - `file` : le fichier vidéo lui-même (TikTok n'accepte pas de lien ; une vidéo « Moi uniquement » n'a pas de lien lisible par d'autres) ;
 * - `link` : le lien de la publication PANU.
 */
export function shareMode(target: ShareTargetId, visibility: Visibility): "file" | "link" {
  if (target === "tiktok" || visibility === "private") return "file";
  return "link";
}

/** Adresse qui ouvre l'application choisie avec le lien de la publication ; null quand elle passe par le partage du téléphone. */
export function shareLinkFor(target: ShareTargetId, title: string, url: string, phone: boolean): string | null {
  const text = title.trim() || "Ma vidéo sur PANU";
  if (target === "whatsapp") return whatsappShareUrl(text, url);
  if (target === "facebook") return facebookShareUrl(url);
  if (target === "messenger") return messengerShareUrl(url, phone);
  if (target === "telegram") return `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  if (target === "sms") return `sms:?&body=${encodeURIComponent(`${text}\n${url}`)}`;
  return null;
}

export function publicationUrl(postId: string): string {
  return `https://panu.site/p/${postId}`;
}

/** Hashtags écrits dans la description (ils servent à la recherche et aux tendances). */
export function hashtagsOf(caption: string): string[] {
  const found = caption.match(/#[\p{L}\p{N}_]+/gu) ?? [];
  return [...new Set(found.map((tag) => tag.toLowerCase()))];
}

/** Bouton « # Hashtags » : prépare un « # » en fin de description, sans en doubler un déjà ouvert. */
export function startHashtag(caption: string): string {
  if (/(^|\s)#$/.test(caption)) return caption;
  return caption && !/\s$/.test(caption) ? `${caption} #` : `${caption}#`;
}

/** Réglages gardés avec le brouillon d'une vidéo terminée. */
export type PreviewMeta = { visibility: Visibility; allowComments: boolean; allowRemix: boolean; category: string; share: ShareTargetId | null; /** Réglages choisis dans « Créer une publication » (étiquette, mode calme, programmation…). */ options?: PostOptionFields; /** Groupe dans lequel la vidéo est publiée. */ groupId?: string };

export function parsePreviewMeta(raw: string | undefined, defaults: PreviewMeta): PreviewMeta {
  if (!raw) return defaults;
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    return {
      visibility: v["visibility"] === "public" || v["visibility"] === "followers" || v["visibility"] === "private" ? v["visibility"] : defaults.visibility,
      allowComments: typeof v["allowComments"] === "boolean" ? v["allowComments"] : defaults.allowComments,
      allowRemix: typeof v["allowRemix"] === "boolean" ? v["allowRemix"] : defaults.allowRemix,
      category: typeof v["category"] === "string" ? v["category"].slice(0, 30) : defaults.category,
      share: isShareTarget(v["share"]) ? v["share"] : null,
      ...(typeof v["groupId"] === "string" && /^[0-9a-f-]{36}$/i.test(v["groupId"]) ? { groupId: v["groupId"] } : {}),
      ...(Object.keys(parsePostOptionFields(v["options"], Date.now())).length ? { options: parsePostOptionFields(v["options"], Date.now()) } : {}),
    };
  } catch {
    return defaults;
  }
}
