/**
 * Galerie du téléphone dans l'application Android PANU (`PanuGalleryPlugin`, absent avant le code 13 et dans un navigateur).
 * Le site ne lit que des médias réels de MediaStore ; seuls ceux que le membre choisit deviennent des fichiers du Studio.
 */
import type { MediaKind, MediaTab } from "@/lib/studio-flow-rules";
import { resolveVideoMime } from "@/lib/video-rules";

export type GalleryAccess = "granted" | "limited" | "prompt" | "denied";
export type GalleryKind = "all" | "video" | "photo";
export type NativeMedia = { id: string; kind: MediaKind; name: string; mime: string; size: number; modified: number; width: number; height: number; uri: string; ms?: number };
export type NativeAlbum = { id: string; name: string; count: number; coverId: string; coverKind: MediaKind };
export type NativeGallery = {
  status(): Promise<{ access: GalleryAccess; sdk: number }>;
  request(): Promise<{ access: GalleryAccess }>;
  albums(options: { kind: GalleryKind }): Promise<{ total: number; albums: NativeAlbum[]; access: GalleryAccess }>;
  list(options: { kind: GalleryKind; album: string; offset: number; limit: number }): Promise<{ total: number; items: NativeMedia[]; access: GalleryAccess }>;
  thumb(options: { id: string; kind: MediaKind; size: number }): Promise<{ data: string }>;
  read(options: { id: string; kind: MediaKind; offset: number; length: number }): Promise<{ bytes: number; size: number; data: string }>;
};

export const GALLERY_PAGE = 60;
const CHUNK = 1024 * 1024;

export function nativeGallery(): NativeGallery | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: Record<string, unknown> } }).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  const plugin = cap.Plugins?.["PanuGallery"] as Partial<NativeGallery> | undefined;
  return plugin && typeof plugin.status === "function" && typeof plugin.list === "function" ? (plugin as NativeGallery) : null;
}

/** La galerie s'affiche avec un accès complet ou partiel ; sinon il faut d'abord l'accord du membre. */
export const galleryReadable = (access: GalleryAccess | null): boolean => access === "granted" || access === "limited";

/** Genre demandé au téléphone d'après l'onglet et ce que l'outil accepte : la pagination porte ainsi sur le bon genre. */
export function galleryKind(tab: MediaTab, kinds: readonly MediaKind[]): GalleryKind {
  if (tab === "videos") return "video";
  if (tab === "photos") return "photo";
  return kinds.length === 1 ? kinds[0]! : "all";
}

export const nativeItemId = (m: { kind: MediaKind; id: string }) => `galerie:${m.kind}:${m.id}`;

/** Adresse de lecture directe d'un média de MediaStore par l'enveloppe Android ; nulle pour toute autre adresse. */
export function streamUrl(origin: string, uri: string): string | null {
  return /^content:\/\/media\/[a-z0-9_]+\/(images|video)\/media\/\d+$/i.test(uri) ? `${origin}/_capacitor_content_/${uri.slice("content://".length)}` : null;
}

/** Raison pour laquelle un média du téléphone ne peut pas être choisi, ou null. */
export function mediaProblem(m: Pick<NativeMedia, "kind" | "mime" | "name" | "size">, maxBytes: number): string | null {
  if (m.size <= 0) return "Fichier vide";
  if (m.size > maxBytes) return `Trop lourd (${Math.round(m.size / 1048576)} Mo, ${Math.round(maxBytes / 1048576)} Mo au plus)`;
  if (m.kind === "video" && !resolveVideoMime({ type: m.mime, name: m.name })) return "Format vidéo non pris en charge";
  if (m.kind === "photo" && m.mime && !m.mime.startsWith("image/")) return "Format d'image non pris en charge";
  return null;
}

export function accessMessage(access: GalleryAccess): { title: string; body: string; action: string } | null {
  if (access === "prompt") return { title: "Afficher la galerie du téléphone", body: "Autorisez PANU à lire vos photos et vos vidéos pour afficher ici vos albums. Rien ne quitte le téléphone tant que vous n'avez pas choisi un média.", action: "Autoriser l'accès" };
  if (access === "denied") return { title: "Accès aux photos et vidéos refusé", body: "Activez « Photos et vidéos » dans les autorisations Android de PANU pour afficher vos albums ici.", action: "Ouvrir les réglages" };
  if (access === "limited") return { title: "Accès limité", body: "PANU ne voit que les photos et vidéos que vous avez choisies dans Android.", action: "Modifier la sélection" };
  return null;
}

function bytesOf(base64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(base64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Vignettes : quatre lectures à la fois, gardées en mémoire (800 au plus).
const thumbs = new Map<string, Promise<string | null>>();
const waiting: (() => void)[] = [];
let running = 0;
function slot(): Promise<void> {
  if (running < 4) { running++; return Promise.resolve(); }
  return new Promise((resolve) => waiting.push(() => { running++; resolve(); }));
}
export function galleryThumb(gallery: NativeGallery, m: { id: string; kind: MediaKind }): Promise<string | null> {
  const key = nativeItemId(m);
  const known = thumbs.get(key);
  if (known) return known;
  const job = slot().then(() => gallery.thumb({ id: m.id, kind: m.kind, size: 256 }))
    .then((r) => (r.data ? `data:image/jpeg;base64,${r.data}` : null), () => null)
    .finally(() => { running--; waiting.shift()?.(); });
  thumbs.set(key, job);
  if (thumbs.size > 800) thumbs.delete(thumbs.keys().next().value!);
  return job;
}

/** Transforme un média choisi en fichier du Studio : lecture directe, sinon par morceaux ; la taille est toujours vérifiée. */
export async function readNativeFile(gallery: NativeGallery, m: NativeMedia, onProgress?: (fraction: number) => void): Promise<File> {
  const options = { type: m.mime || (m.kind === "video" ? "video/mp4" : "image/jpeg"), lastModified: m.modified || Date.now() };
  const url = streamUrl(window.location.origin, m.uri);
  if (url) {
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (r.ok) {
        const blob = await r.blob();
        if (blob.size === m.size) { onProgress?.(1); return new File([blob], m.name, options); }
      }
    } catch { /* repli par morceaux ci-dessous */ }
  }
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  let size = m.size;
  while (offset < size) {
    const r = await gallery.read({ id: m.id, kind: m.kind, offset, length: CHUNK });
    if (r.size > 0) size = r.size;
    if (r.bytes <= 0) break;
    parts.push(bytesOf(r.data));
    offset += r.bytes;
    onProgress?.(Math.min(1, offset / size));
  }
  if (offset !== size || size <= 0) throw new Error("Lecture incomplète");
  return new File(parts, m.name, options);
}
