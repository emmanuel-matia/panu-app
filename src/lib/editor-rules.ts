/** Règles pures du montage vidéo et de la retouche photo PANU (aucune dépendance navigateur). */

export const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3] as const;
export const MIN_CLIP = 0.3;
export const TRANSITION_SECONDS = 0.5;

export type Transition = "aucune" | "fondu" | "glissement" | "glissement-haut" | "zoom" | "rotation" | "flash";
export const TRANSITION_LABELS: Record<Transition, string> = {
  aucune: "Aucune", fondu: "Fondu enchaîné", glissement: "Glissement", "glissement-haut": "Glissement vertical",
  zoom: "Zoom", rotation: "Rotation", flash: "Flash",
};
export type VisualEffect = "aucun" | "vignette" | "lignes" | "lueur" | "miroir" | "grain" | "secousse";
export const EFFECT_LABELS: Record<VisualEffect, string> = {
  aucun: "Aucun", vignette: "Vignette", lignes: "VHS rétro", lueur: "Éclat lumineux", miroir: "Miroir",
  grain: "Grain cinéma", secousse: "Secousse",
};

/** Formats d'export du montage (dimensions réelles de la vidéo produite). */
export const FORMATS = {
  "9:16": { w: 720, h: 1280, label: "Vertical" },
  "16:9": { w: 1280, h: 720, label: "Horizontal" },
  "1:1": { w: 720, h: 720, label: "Carré" },
  "3:4": { w: 720, h: 960, label: "Portrait" },
  "4:3": { w: 960, h: 720, label: "Paysage" },
} as const;
export type FormatId = keyof typeof FORMATS;
export const FORMAT_IDS = Object.keys(FORMATS) as FormatId[];

/** Adaptation d'un média au format : il n'est jamais déformé. */
export type FitMode = "remplir" | "ajuster" | "arriere-plan";
export const FIT_LABELS: Record<FitMode, { label: string; detail: string }> = {
  remplir: { label: "Remplir", detail: "Le média couvre tout le cadre, les bords sont rognés." },
  ajuster: { label: "Ajuster", detail: "Le média entier est visible, sur fond noir." },
  "arriere-plan": { label: "Arrière-plan", detail: "Le média entier est visible, sur son propre flou." },
};

export type ClipKind = "video" | "photo";
export const PHOTO_DEFAULT_SECONDS = 4;
export const PHOTO_MAX_SECONDS = 15;
/** Durée maximale d'un montage exporté, pour rester sous la limite d'envoi des vidéos. */
export const MAX_MONTAGE_SECONDS = 150;
export type FilterId = "aucun" | "vif" | "chaud" | "froid" | "noir-blanc" | "vintage" | "drame" | "doux";

export interface Adjust {
  brightness: number; // 0.5 – 1.5
  contrast: number;
  saturation: number;
}
export const NEUTRAL_ADJUST: Adjust = { brightness: 1, contrast: 1, saturation: 1 };

export interface Clip {
  id: string;
  kind: ClipKind;
  src: string;
  name: string;
  /** Volume du son d'origine, 0…1 (vidéos uniquement). */
  volume: number;
  duration: number;
  start: number;
  end: number;
  speed: number;
  filter: FilterId;
  adjust: Adjust;
  effect: VisualEffect;
  zoomFrom: number;
  zoomTo: number;
  panFrom: number; // -1 … 1
  panTo: number;
  transition: Transition;
}

export function newClip(id: string, src: string, name: string, duration: number, kind: ClipKind = "video"): Clip {
  const photo = kind === "photo";
  return {
    id, kind, src, name, volume: 1, duration: photo ? PHOTO_MAX_SECONDS : duration, start: 0,
    end: photo ? PHOTO_DEFAULT_SECONDS : duration, speed: 1, filter: "aucun",
    adjust: { ...NEUTRAL_ADJUST }, effect: "aucun", zoomFrom: 1, zoomTo: 1, panFrom: 0, panTo: 0, transition: "aucune",
  };
}

/** Durée d'un clip sur la timeline (vitesse incluse). */
export function clipLength(c: Pick<Clip, "start" | "end" | "speed">): number {
  return Math.max(0, (c.end - c.start) / c.speed);
}

export function totalLength(clips: readonly Clip[]): number {
  return clips.reduce((s, c) => s + clipLength(c), 0);
}

/** Clip actif et temps local (en secondes de timeline) au temps t. */
export function locate(clips: readonly Clip[], t: number): { index: number; offset: number; local: number } | null {
  let offset = 0;
  for (let i = 0; i < clips.length; i++) {
    const len = clipLength(clips[i]!);
    if (t < offset + len || i === clips.length - 1) {
      return { index: i, offset, local: Math.min(Math.max(0, t - offset), len) };
    }
    offset += len;
  }
  return null;
}

/** Divise le clip au temps de timeline t ; renvoie la liste inchangée si la coupe est trop près d'un bord. */
export function splitAt(clips: readonly Clip[], t: number, newId: string): Clip[] {
  const at = locate(clips, t);
  if (!at) return [...clips];
  const c = clips[at.index]!;
  const cut = c.start + at.local * c.speed;
  if (cut - c.start < MIN_CLIP || c.end - cut < MIN_CLIP) return [...clips];
  const first: Clip = { ...c, end: cut };
  const second: Clip = { ...c, id: newId, start: cut, transition: "aucune" };
  return [...clips.slice(0, at.index), first, second, ...clips.slice(at.index + 1)];
}

export function moveClip<T>(list: readonly T[], index: number, dir: -1 | 1): T[] {
  const to = index + dir;
  if (to < 0 || to >= list.length) return [...list];
  const next = [...list];
  [next[index], next[to]] = [next[to]!, next[index]!];
  return next;
}

export function duplicateClip(clips: readonly Clip[], index: number, newId: string): Clip[] {
  const c = clips[index];
  if (!c) return [...clips];
  return [...clips.slice(0, index + 1), { ...c, id: newId, adjust: { ...c.adjust } }, ...clips.slice(index + 1)];
}

export function removeClip(clips: readonly Clip[], index: number): Clip[] {
  const next = clips.filter((_, i) => i !== index);
  // La première séquence n'a rien avant elle : aucune transition possible.
  return next.map((c, i) => (i === 0 && c.transition !== "aucune" ? { ...c, transition: "aucune" as const } : c));
}

/** Mouvements prêts à l'emploi (zoom et panoramique progressifs). */
export const MOTION_PRESETS = [
  { id: "fixe", label: "Fixe", zoomFrom: 1, zoomTo: 1, panFrom: 0, panTo: 0 },
  { id: "avant", label: "Zoom avant", zoomFrom: 1, zoomTo: 1.35, panFrom: 0, panTo: 0 },
  { id: "arriere", label: "Zoom arrière", zoomFrom: 1.35, zoomTo: 1, panFrom: 0, panTo: 0 },
  { id: "pan-droite", label: "Panoramique →", zoomFrom: 1.25, zoomTo: 1.25, panFrom: -1, panTo: 1 },
  { id: "pan-gauche", label: "Panoramique ←", zoomFrom: 1.25, zoomTo: 1.25, panFrom: 1, panTo: -1 },
] as const;

/** Bornes de découpe valides (au moins MIN_CLIP secondes). */
export function clampClipTrim(start: number, end: number, duration: number): { start: number; end: number } {
  const s = Math.min(Math.max(0, start), Math.max(0, duration - MIN_CLIP));
  const e = Math.max(Math.min(duration, end), s + MIN_CLIP);
  return { start: s, end: Math.min(e, duration) };
}

const lerp = (a: number, b: number, p: number) => a + (b - a) * p;

/** Zoom et panoramique progressifs ; p = avancement 0…1 dans le clip. */
export function motionAt(c: Pick<Clip, "zoomFrom" | "zoomTo" | "panFrom" | "panTo">, p: number) {
  const q = Math.min(1, Math.max(0, p));
  return { zoom: lerp(c.zoomFrom, c.zoomTo, q), pan: lerp(c.panFrom, c.panTo, q) };
}

const FILTERS: Record<FilterId, string> = {
  aucun: "",
  vif: "saturate(1.45) contrast(1.1)",
  chaud: "sepia(0.25) saturate(1.25) hue-rotate(-10deg)",
  froid: "saturate(1.1) hue-rotate(15deg) brightness(1.03)",
  "noir-blanc": "grayscale(1) contrast(1.15)",
  vintage: "sepia(0.55) contrast(0.95) brightness(1.05)",
  drame: "contrast(1.35) saturate(0.85) brightness(0.92)",
  doux: "brightness(1.08) contrast(0.9) saturate(0.9)",
};
export const FILTER_LABELS: Record<FilterId, string> = {
  aucun: "Original", vif: "Vif", chaud: "Chaud", froid: "Froid", "noir-blanc": "Noir & blanc",
  vintage: "Vintage", drame: "Drame", doux: "Doux",
};

/** Chaîne CSS `filter` (canvas) pour un filtre et des réglages. */
export function filterCss(filter: FilterId, a: Adjust, extra = ""): string {
  const parts = [FILTERS[filter]];
  if (a.brightness !== 1) parts.push(`brightness(${a.brightness})`);
  if (a.contrast !== 1) parts.push(`contrast(${a.contrast})`);
  if (a.saturation !== 1) parts.push(`saturate(${a.saturation})`);
  if (extra) parts.push(extra);
  const css = parts.filter(Boolean).join(" ");
  return css || "none";
}

/** Opacité d'un texte animé (apparition en 0,4 s) ; 0 hors de sa plage. */
export function overlayAlpha(t: number, start: number, end: number, animated: boolean): number {
  if (t < start || t > end) return 0;
  if (!animated) return 1;
  return Math.min(1, (t - start) / 0.4, (end - t) / 0.4);
}

/** Taille de rendu « couvrir » avec zoom : l'image remplit toujours le cadre. */
export function coverRect(srcW: number, srcH: number, W: number, H: number, zoom: number, panX: number, panY = 0) {
  const scale = Math.max(W / srcW, H / srcH) * Math.max(1, zoom);
  const w = srcW * scale;
  const h = srcH * scale;
  return { x: (W - w) / 2 - (panX * (w - W)) / 2, y: (H - h) / 2 - (panY * (h - H)) / 2, w, h };
}

/** Rectangle de rendu selon le mode d'adaptation ; le rapport largeur/hauteur du média est toujours conservé. */
export function fitRect(mode: FitMode, srcW: number, srcH: number, W: number, H: number, zoom: number, panX: number) {
  if (mode === "remplir") return coverRect(srcW, srcH, W, H, zoom, panX);
  const c = containRect(srcW, srcH, W, H);
  const z = Math.max(1, zoom);
  const w = c.w * z;
  const h = c.h * z;
  return { x: (W - w) / 2 - (panX * Math.max(0, w - W)) / 2, y: (H - h) / 2, w, h };
}

export function containRect(srcW: number, srcH: number, W: number, H: number) {
  const scale = Math.min(W / srcW, H / srcH);
  const w = srcW * scale;
  const h = srcH * scale;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}

/** Normalise des hashtags saisis (« afrique, #RDC musique ») en « #afrique #RDC #musique ». */
export function normalizeHashtags(input: string): string {
  const tags = input
    .split(/[\s,;]+/)
    .map((t) => t.replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, ""))
    .filter(Boolean);
  return [...new Set(tags)].map((t) => `#${t}`).join(" ");
}

/** Légende publiée : description puis hashtags (lus ensuite par Découvrir). */
export function captionWithHashtags(caption: string, hashtags: string): string {
  return [caption.trim(), normalizeHashtags(hashtags)].filter(Boolean).join("\n\n");
}

/** Type MIME d'export pris en charge, MP4 d'abord (lu partout), sinon WebM. */
export function pickRecorderMime(isSupported: (m: string) => boolean): string | null {
  const list = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  return list.find((m) => isSupported(m)) ?? null;
}

export type PhotoAspect = "original" | "1:1" | "4:5" | "9:16" | "16:9";
export function aspectSize(aspect: PhotoAspect, srcW: number, srcH: number, maxSide: number): { w: number; h: number } {
  const ratio = aspect === "original" ? srcW / srcH : aspect === "1:1" ? 1 : aspect === "4:5" ? 4 / 5 : aspect === "9:16" ? 9 / 16 : 16 / 9;
  return ratio >= 1 ? { w: maxSide, h: Math.round(maxSide / ratio) } : { w: Math.round(maxSide * ratio), h: maxSide };
}

export type VoiceEffect = "aucun" | "grave" | "aigue" | "robot" | "echo" | "radio";

export interface Overlay {
  id: string;
  kind: "texte" | "sous-titre" | "sticker";
  content: string;
  start: number;
  end: number;
  x: number; // 0…1
  y: number;
  size: number; // px pour un cadre de 720 de large
  color: string;
  animated: boolean;
}

export interface AudioTrack {
  id: string;
  kind: "musique" | "voix";
  src: string;
  name: string;
  at: number; // début sur la timeline
  volume: number;
  effect: VoiceEffect;
}

export interface Project {
  format: FormatId;
  fit: FitMode;
  clips: Clip[];
  overlays: Overlay[];
  tracks: AudioTrack[];
  originalVolume: number;
}

export function emptyProject(format: FormatId = "9:16", fit: FitMode = "remplir"): Project {
  return { format, fit, clips: [], overlays: [], tracks: [], originalVolume: 1 };
}

/** Message d'erreur si le montage ne peut pas être exporté, sinon null. */
export function exportBlocker(p: Project): string | null {
  const total = totalLength(p.clips);
  if (!p.clips.length || total <= 0) return "Ajoutez au moins une vidéo ou une photo.";
  if (total > MAX_MONTAGE_SECONDS) {
    return `Montage trop long : ${Math.round(total)} s. La limite est de ${MAX_MONTAGE_SECONDS} s (2 min 30).`;
  }
  return null;
}

/** Historique annuler / rétablir. Les modifications de même `tag` rapprochées (curseur glissé) ne font qu'une étape. */
export interface History<T> {
  past: T[];
  present: T;
  future: T[];
  tag?: string;
  at?: number;
}
export function commit<T>(h: History<T>, next: T, tag?: string, now = 0, limit = 50): History<T> {
  if (next === h.present) return h;
  const merge = tag !== undefined && h.tag === tag && h.at !== undefined && now - h.at < 1200;
  const past = merge ? h.past : [...h.past, h.present].slice(-limit);
  return { past, present: next, future: [], ...(tag !== undefined ? { tag, at: now } : {}) };
}
export function undo<T>(h: History<T>): History<T> {
  const prev = h.past[h.past.length - 1];
  if (prev === undefined) return h;
  return { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future] };
}
export function redo<T>(h: History<T>): History<T> {
  const next = h.future[0];
  if (next === undefined) return h;
  return { past: [...h.past, h.present], present: next, future: h.future.slice(1) };
}

/** Projet tel qu'enregistré sur l'appareil : les médias sont désignés par leur rang dans la liste des fichiers. */
export interface StoredMontage {
  v: 1;
  format: FormatId;
  fit: FitMode;
  originalVolume: number;
  clips: (Omit<Clip, "src"> & { file: number })[];
  overlays: Overlay[];
  tracks: (Omit<AudioTrack, "src"> & { file: number })[];
}

/** Prépare l'enregistrement ; renvoie aussi la liste ordonnée des sources à stocker. */
export function packMontage(p: Project): { stored: StoredMontage; sources: string[] } {
  const sources: string[] = [];
  const rank = (src: string) => {
    const i = sources.indexOf(src);
    return i >= 0 ? i : sources.push(src) - 1;
  };
  const clips = p.clips.map(({ src, ...rest }) => ({ ...rest, file: rank(src) }));
  const tracks = p.tracks.map(({ src, ...rest }) => ({ ...rest, file: rank(src) }));
  return { stored: { v: 1, format: p.format, fit: p.fit, originalVolume: p.originalVolume, clips, overlays: p.overlays, tracks }, sources };
}

/** Relit un projet enregistré ; les séquences dont le fichier a disparu sont écartées. Null si le texte est illisible. */
export function unpackMontage(text: string, urlOf: (file: number) => string | null): Project | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const s = raw as Partial<StoredMontage> | null;
  if (!s || s.v !== 1 || !Array.isArray(s.clips) || !s.format || !(s.format in FORMATS)) return null;
  const clips: Clip[] = [];
  for (const { file, ...rest } of s.clips) {
    const src = urlOf(file);
    if (src) clips.push({ ...rest, src });
  }
  const tracks: AudioTrack[] = [];
  for (const { file, ...rest } of s.tracks ?? []) {
    const src = urlOf(file);
    if (src) tracks.push({ ...rest, src });
  }
  const fit: FitMode = s.fit && s.fit in FIT_LABELS ? s.fit : "remplir";
  return {
    format: s.format, fit, clips: removeClip(clips, -1), overlays: s.overlays ?? [], tracks,
    originalVolume: typeof s.originalVolume === "number" ? s.originalVolume : 1,
  };
}
