/** Règles de l'écran « Importer une musique » : son original publié par un membre (sans dépendance navigateur). */
import { resolveMime } from "./media-rules";

export const SOUND_MAX_BYTES = 15 * 1024 * 1024;
export const SOUND_MAX_SECONDS = 5 * 60;
export const SOUND_GENRES = ["Rumba", "Afropop", "Gospel", "Acoustique", "Original"] as const;
export type SoundGenre = (typeof SOUND_GENRES)[number];

/** Formats annoncés à l'écran : MP3, WAV, M4A, AAC. */
const SOUND_MIME_TYPES = ["audio/mpeg", "audio/wav", "audio/x-wav", "audio/mp4", "audio/x-m4a", "audio/aac"];
/** Formats produits par le micro du navigateur (jamais choisis depuis un fichier). */
const RECORDING_MIME_TYPES = ["audio/webm", "audio/mp4", "audio/ogg"];

export function validateSoundFile(file: { name: string; type: string; size: number }, recorded = false): string | null {
  const mime = (recorded ? file.type.split(";")[0] ?? "" : resolveMime(file)).toLowerCase();
  const allowed = recorded ? RECORDING_MIME_TYPES : SOUND_MIME_TYPES;
  if (!allowed.includes(mime)) return "Format non pris en charge. Utilisez un fichier MP3, WAV, M4A ou AAC.";
  if (file.size === 0) return "Ce fichier est vide.";
  if (file.size > SOUND_MAX_BYTES) return "Fichier audio trop lourd : 15 Mo maximum.";
  return null;
}

export function validateSoundDuration(seconds: number): string | null {
  if (!Number.isFinite(seconds) || seconds <= 0) return "Durée audio illisible. Essayez un fichier MP3 ou M4A.";
  if (seconds < 1) return "Ce son est trop court : 1 seconde minimum.";
  if (seconds > SOUND_MAX_SECONDS + 0.5) return "Ce son est trop long : 5 minutes maximum.";
  return null;
}

export function validateSoundTitle(title: string): string | null {
  const text = title.trim();
  if (!text) return "Donnez un titre à votre son.";
  if (text.length > 100) return "Le titre ne doit pas dépasser 100 caractères.";
  return null;
}

/** Légende publiée avec le son : artiste puis genre en mot-dièse (rien d'inventé si les champs sont vides). */
export function soundCaption(artist: string, genre: SoundGenre | null): string | null {
  const name = artist.trim().slice(0, 80);
  const parts = [name ? `Artiste : ${name}` : "", genre ? `#${genre}` : ""].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

/** Un son n'est réutilisable que si son créateur l'autorise (lui-même peut toujours le reprendre). */
export function canReuseSound(post: { kind: string; allowRemix: boolean; authorId: string; locked?: boolean }, viewerId: string | null | undefined): boolean {
  if (post.kind !== "audio" || post.locked) return false;
  return post.allowRemix || (Boolean(viewerId) && viewerId === post.authorId);
}

export function soundAttribution(title: string, username: string): string {
  const name = title.trim();
  return `Son original${name ? ` « ${name} »` : ""} de @${username.replace(/^@/, "")}`;
}

export function soundClock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
