/** Règles de la bibliothèque musicale « Ajouter un son » (sans dépendance navigateur). */
import { canReuseSound, SOUND_MAX_SECONDS } from "./sound-rules";
import { resolveVideoMime } from "./video-rules";

export type SoundTab = "pour-toi" | "favoris" | "illimite" | "tes-sons";
export const SOUND_TABS: { id: SoundTab; label: string }[] = [
  { id: "pour-toi", label: "Pour toi" },
  { id: "favoris", label: "Favoris" },
  { id: "illimite", label: "Illimité" },
  { id: "tes-sons", label: "Tes sons" },
];

/** Un son de la bibliothèque : publié sur PANU par un membre (`panu`) ou gardé sur cet appareil (`perso`). */
export type LibrarySound = {
  key: string;
  id: string;
  source: "panu" | "perso";
  title: string;
  artist: string;
  duration: number | null;
  coverUrl: string | null;
  mediaUrl: string | null;
  favorite: boolean;
  /** Créateur du son publié (crédit ajouté à la légende). */
  authorUsername?: string;
  origin?: PersonalOrigin;
};

export type PersonalOrigin = "video" | "local";
export type PersonalMeta = { artist: string; duration: number | null; favorite: boolean; origin: PersonalOrigin };

/** Aucune licence commerciale n'est accordée par PANU : la mention accompagne le catalogue. */
export const SOUND_RIGHTS_NOTICE =
  "Sons publiés par des membres de PANU qui autorisent leur réutilisation dans les créations PANU. Aucun droit d'utilisation commerciale ou publicitaire n'est accordé : demandez l'accord de l'auteur pour cet usage.";

/** Vidéo dont on extrait le son : elle est lue en entier en mémoire, d'où un plafond adapté aux téléphones modestes. */
export const SOUND_VIDEO_MAX_BYTES = 100 * 1024 * 1024;
export const TRIM_MIN_SECONDS = 1;

type PostLike = {
  id: string; kind: string; allowRemix: boolean; authorId: string; locked?: boolean; title: string; caption: string | null;
  authorUsername: string; authorDisplayName: string; mediaUrl: string | null; coverUrl: string | null; mediaDuration: number | null; savedByMe: boolean;
};

/** Artiste saisi à la publication (« Artiste : … » dans la légende), sinon le nom du membre : jamais un nom inventé. */
export function soundArtist(caption: string | null, displayName: string, username: string): string {
  const found = caption?.match(/Artiste\s*:\s*([^·#\n]+)/i)?.[1]?.trim();
  return found || displayName.trim() || `@${username}`;
}

/** Son publié réutilisable par ce membre ; `null` si l'auteur ne l'autorise pas ou si le fichier n'est pas accessible. */
export function soundFromPost(post: PostLike, viewerId: string | null | undefined): LibrarySound | null {
  if (!post.mediaUrl || !canReuseSound(post, viewerId)) return null;
  return {
    key: `panu:${post.id}`, id: post.id, source: "panu", title: post.title.trim() || "Son sans titre",
    artist: soundArtist(post.caption, post.authorDisplayName, post.authorUsername), duration: post.mediaDuration,
    coverUrl: post.coverUrl, mediaUrl: post.mediaUrl, favorite: post.savedByMe, authorUsername: post.authorUsername,
  };
}

export function soundsFromPosts(posts: PostLike[], viewerId: string | null | undefined): LibrarySound[] {
  const seen = new Set<string>();
  return posts.flatMap((post) => {
    const sound = soundFromPost(post, viewerId);
    if (!sound || seen.has(sound.key)) return [];
    seen.add(sound.key);
    return [sound];
  });
}

const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Recherche sur le titre et l'artiste, sans tenir compte des accents ni de la casse. */
export function searchSounds<T extends { title: string; artist: string }>(list: T[], query: string): T[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  return list.filter((s) => { const hay = plain(`${s.title} ${s.artist}`); return words.every((w) => hay.includes(w)); });
}

/** Extrait gardé : dans le fichier, au moins une seconde (ou tout le son s'il est plus court). */
export function trimRange(duration: number, start: number, end: number): { start: number; end: number } {
  const total = Math.max(0, Number.isFinite(duration) ? duration : 0);
  const min = Math.min(TRIM_MIN_SECONDS, total);
  const s = Math.min(Math.max(0, Number.isFinite(start) ? start : 0), Math.max(0, total - min));
  const e = Math.min(total, Math.max(s + min, Number.isFinite(end) ? end : total));
  return { start: s, end: e };
}

/** Forme d'onde : `count` crêtes entre 0 et 1. */
export function wavePeaks(data: Float32Array, count: number): number[] {
  const n = Math.max(1, Math.floor(count));
  const size = Math.max(1, Math.floor(data.length / n));
  const step = Math.max(1, Math.floor(size / 64));
  const peaks: number[] = [];
  for (let i = 0; i < n; i++) {
    let max = 0;
    for (let j = i * size; j < Math.min(data.length, (i + 1) * size); j += step) max = Math.max(max, Math.abs(data[j] ?? 0));
    peaks.push(max);
  }
  const top = Math.max(0.01, ...peaks);
  return peaks.map((v) => v / top);
}

/** Portion `start`…`end` (secondes) de chaque canal, deux canaux au plus. */
export function sliceChannels(channels: Float32Array[], rate: number, start: number, end: number): Float32Array[] {
  const from = Math.max(0, Math.round(start * rate));
  return channels.slice(0, 2).map((c) => c.subarray(Math.min(from, c.length), Math.min(c.length, Math.max(from, Math.round(end * rate)))));
}

/** Fichier WAV (PCM 16 bits, mono ou stéréo entrelacé). */
export function encodePcmWav(channels: Float32Array[], rate: number): Uint8Array {
  const chans = channels.slice(0, 2);
  const count = Math.max(1, chans.length);
  const frames = chans.reduce((n, c) => Math.min(n, c.length), chans[0]?.length ?? 0);
  const bytes = frames * count * 2;
  const out = new Uint8Array(44 + bytes);
  const v = new DataView(out.buffer);
  const text = (o: number, t: string) => { for (let i = 0; i < t.length; i++) out[o + i] = t.charCodeAt(i); };
  text(0, "RIFF"); v.setUint32(4, 36 + bytes, true); text(8, "WAVE"); text(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, count, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * count * 2, true); v.setUint16(32, count * 2, true); v.setUint16(34, 16, true); text(36, "data"); v.setUint32(40, bytes, true);
  let o = 44;
  for (let i = 0; i < frames; i++) for (let c = 0; c < count; c++) { v.setInt16(o, Math.round(Math.max(-1, Math.min(1, chans[c]?.[i] ?? 0)) * 32767), true); o += 2; }
  return out;
}

/** Vidéo acceptée pour l'extraction du son. */
export function validateSoundVideo(file: { name: string; type: string; size: number }): string | null {
  if (!file.type.startsWith("video/") && !resolveVideoMime(file)) return "Choisissez une vidéo (MP4, WebM ou MOV).";
  if (file.size === 0) return "Cette vidéo est vide.";
  if (file.size > SOUND_VIDEO_MAX_BYTES) return "Vidéo trop lourde pour en extraire le son : 100 Mo maximum.";
  return null;
}

/** Durée gardée d'un son extrait : cinq minutes au plus, comme les sons importés. */
export function extractSeconds(duration: number): number {
  return Math.min(Math.max(0, duration), SOUND_MAX_SECONDS);
}

/** Titre proposé pour un fichier : son nom sans l'extension. */
export function soundTitleFromFile(name: string): string {
  return name.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_]+/g, " ").trim().slice(0, 100) || "Mon son";
}

export function parsePersonalMeta(text: string): PersonalMeta {
  let raw: Record<string, unknown> = {};
  try { const v: unknown = JSON.parse(text); if (v && typeof v === "object") raw = v as Record<string, unknown>; } catch { /* note illisible : valeurs par défaut */ }
  const duration = raw["duration"];
  return {
    artist: typeof raw["artist"] === "string" ? raw["artist"] : "",
    duration: typeof duration === "number" && Number.isFinite(duration) ? duration : null,
    favorite: raw["favorite"] === true,
    origin: raw["origin"] === "video" ? "video" : "local",
  };
}

export function personalArtist(meta: PersonalMeta): string {
  return meta.artist || (meta.origin === "video" ? "Son extrait d'une vidéo" : "Importé de ce téléphone");
}

/** Seul un son personnel peut être supprimé de la bibliothèque. */
export function canDeleteSound(sound: { source: string }): boolean {
  return sound.source === "perso";
}
