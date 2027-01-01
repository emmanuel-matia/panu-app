/** Règles de l'écran universel « Créer une publication » (`/creer/publier`), sans dépendance navigateur. */
import { resolveMime, validateImageFile, validateStoryFile } from "./media-rules";
import type { PostFormat } from "./post-extras";
import { resolveVideoMime, validateVideoFile, VIDEO_CAPTION_MAX } from "./video-rules";

export const PUBLISH_MODES = ["texte", "photo", "video", "story", "vocal", "musique"] as const;
export type PublishMode = (typeof PUBLISH_MODES)[number];
export type HubMediaKind = "image" | "video";
type FileLike = { type: string; size: number; name?: string };

/** Nombre maximal de médias gardés dans la galerie et dans un montage photo. */
export const HUB_MAX_ITEMS = 10;
/** Durée maximale d'un montage assemblé sur l'appareil (photos ou vidéo + son). */
export const HUB_CLIP_MAX_SECONDS = 60;
export const PLACE_MAX = 60;

export function parsePublishMode(value: unknown): PublishMode {
  return (PUBLISH_MODES as readonly unknown[]).includes(value) ? (value as PublishMode) : "texte";
}

export function hubMediaKind(file: { type: string; name?: string }): HubMediaKind | null {
  if (resolveVideoMime(file)) return "video";
  const mime = resolveMime(file);
  if (mime.startsWith("video/")) return "video";
  return mime.startsWith("image/") ? "image" : null;
}

/** Un mode n'affiche et ne publie que les médias qu'il sait publier. */
export function modeAccepts(mode: PublishMode, kind: HubMediaKind): boolean {
  if (mode === "video") return kind === "video";
  if (mode === "photo") return kind === "image";
  return mode === "story";
}

/** Reprend les limites existantes : 200 Mo en vidéo, 15 Mo en photo, 30 Mo en story. */
export function validateHubFile(mode: PublishMode, file: FileLike): string | null {
  if (mode === "video") return validateVideoFile(file);
  if (mode === "photo") return validateImageFile(file);
  if (mode === "story") return validateStoryFile(file).error;
  return "Ce mode n'utilise pas la galerie.";
}

/** Sélection simple : un seul média ; sélection multiple : ordre d'appui conservé, plafonné. */
export function nextSelection(current: string[], id: string, multi: boolean): string[] {
  if (!multi) return current.length === 1 && current[0] === id ? [] : [id];
  if (current.includes(id)) return current.filter((item) => item !== id);
  return current.length >= HUB_MAX_ITEMS ? current : [...current, id];
}

export type PublishPlan = { type: "text" | "image" | "video" | "clip" | "story" | "voice" } | { error: string };

/** Ce que « Publier » doit produire : aucun média pour un texte, un montage dès qu'il faut assembler. */
export function publishPlan(mode: PublishMode, kinds: HubMediaKind[], hasSound: boolean): PublishPlan {
  if (mode === "musique") return { error: "Utilisez le bouton « Importer et publier le son »." };
  if (mode === "texte") return { type: "text" };
  if (mode === "vocal") return hasSound ? { type: "voice" } : { error: "Enregistrez d'abord votre vocal." };
  if (kinds.some((kind) => !modeAccepts(mode, kind))) return { error: "Ce média ne correspond pas au mode choisi." };
  if (mode === "story") {
    if (kinds.length === 0) return { error: "Choisissez une photo ou une vidéo." };
    return kinds.length > 1 ? { error: "Une story contient un seul média." } : { type: "story" };
  }
  if (mode === "photo") {
    if (kinds.length === 0) return { error: "Choisissez au moins une photo." };
    if (kinds.length > HUB_MAX_ITEMS) return { error: `Le montage accepte jusqu'à ${HUB_MAX_ITEMS} photos.` };
    return { type: kinds.length === 1 && !hasSound ? "image" : "clip" };
  }
  if (kinds.length === 0) return { error: "Choisissez une vidéo." };
  if (kinds.length > 1) return { error: "Une seule vidéo par publication." };
  return { type: hasSound ? "clip" : "video" };
}

/** Durée d'un montage photo : 3 s par photo sans musique, la durée du son sinon, entre 3 et 60 s. */
export function clipSeconds(photoCount: number, soundSeconds: number | null): number {
  const wanted = soundSeconds && soundSeconds > 0 ? soundSeconds : photoCount * 3;
  return Math.min(HUB_CLIP_MAX_SECONDS, Math.max(3, Math.round(wanted)));
}

export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

const PLACE_LINE = /\n?📍[^\n]*/gu;

/** Le lieu est une ligne « 📍 … » de la légende : une seule, remplacée ou retirée. */
export function withPlace(caption: string, place: string): string {
  const base = caption.replace(PLACE_LINE, "").trimEnd();
  const clean = place.replace(/\s+/g, " ").trim().slice(0, PLACE_MAX);
  if (!clean) return base;
  return base ? `${base}\n📍 ${clean}` : `📍 ${clean}`;
}

export function placeOf(caption: string): string {
  return /📍\s*([^\n]*)/u.exec(caption)?.[1]?.trim() ?? "";
}

/** Identifier quelqu'un = écrire @identifiant dans la légende (la mention prévient la personne). */
export function withMention(caption: string, username: string): string {
  const name = username.replace(/^@/, "");
  if (!/^[a-zA-Z0-9_]+$/.test(name)) return caption;
  if (new RegExp(`(^|[^a-zA-Z0-9_])@${name}(?![a-zA-Z0-9_])`).test(caption)) return caption;
  const place = placeOf(caption);
  const body = withPlace(caption, "");
  return withPlace(body ? `${body} @${name}` : `@${name}`, place);
}

export function captionProblem(mode: PublishMode, caption: string): string | null {
  if (mode === "texte" && !caption.trim()) return "Écrivez votre publication.";
  return caption.trim().length > VIDEO_CAPTION_MAX ? `La légende ne peut pas dépasser ${VIDEO_CAPTION_MAX} caractères.` : null;
}

/** Durée maximale d'un vocal publié. */
export const VOICE_MAX_SECONDS = 180;

export const MOODS = [
  { emoji: "😊", label: "heureux" }, { emoji: "🥰", label: "amoureux" }, { emoji: "😎", label: "confiant" }, { emoji: "🙏", label: "reconnaissant" },
  { emoji: "🎉", label: "en fête" }, { emoji: "💪", label: "motivé" }, { emoji: "😴", label: "fatigué" }, { emoji: "😢", label: "triste" },
] as const;
const MOOD_LINE = /\n?\S+ Se sent [^\n]*/gu;

/** L'humeur est une ligne « 😊 Se sent … » de la légende : une seule, placée avant le lieu. */
export function withMood(caption: string, mood: { emoji: string; label: string } | null): string {
  const place = placeOf(caption);
  const base = withPlace(caption, "").replace(MOOD_LINE, "").trim();
  const line = mood ? `${mood.emoji} Se sent ${mood.label}` : "";
  return withPlace([base, line].filter(Boolean).join("\n"), place);
}

export function moodOf(caption: string): string {
  return /(\S+ Se sent [^\n]*)/u.exec(caption)?.[1]?.trim() ?? "";
}

export type PublishOption = "label" | "comments" | "quiet" | "rights" | "expire" | "schedule" | "notify" | "question";

/** Seuls les réglages réellement appliqués au type, au format et à la visibilité choisis sont proposés. */
export function publishOptionsFor(mode: PublishMode, format: PostFormat = "standard", visibility: "public" | "followers" | "private" = "public", inGroup = false): PublishOption[] {
  if (mode === "story" || mode === "musique") return [];
  // Dans un groupe : ni programmation ni alerte des abonnés (les membres du groupe sont prévenus).
  const shared = visibility !== "private" && !inGroup;
  const options: PublishOption[] = ["label", "comments", "quiet"];
  if (mode === "video" || mode === "vocal") options.push("rights");
  // Un concours garde sa publication jusqu'au tirage au sort : pas d'autodestruction.
  if (format !== "contest") options.push("expire");
  if (shared) options.push("schedule", "notify");
  if (mode === "texte" && (format === "standard" || format === "question")) options.push("question");
  return options;
}

/** Sondage, article, concours et question sont des publications texte. */
export function formatFits(mode: PublishMode, format: PostFormat): boolean {
  return format === "standard" || mode === "texte";
}

/** Outils de « Ajouter à votre publication » ; tous ouverts. */
export const PUBLISH_TOOLS = [
  { id: "photos", label: "Photos" }, { id: "video", label: "Vidéo" }, { id: "camera", label: "Caméra" }, { id: "vocal", label: "Vocal" },
  { id: "sondage", label: "Sondage" }, { id: "identifier", label: "Identifier une personne" }, { id: "humeur", label: "Humeur" }, { id: "lieu", label: "Lieu" },
  { id: "article", label: "Article" }, { id: "live", label: "En direct (PANU LIVE)" }, { id: "concours", label: "Concours" }, { id: "plus", label: "Plus" },
] as const;
export type PublishToolId = (typeof PUBLISH_TOOLS)[number]["id"];
