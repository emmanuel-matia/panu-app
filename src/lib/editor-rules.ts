/** Règles pures du montage vidéo et de la retouche photo PANU (aucune dépendance navigateur). */
import {
  cleanKeys, cleanValueKeys, easeValue, keyframePose, shiftKeys, splitValueKeys, valueAt, type Blend, type Chroma, type Keyframe, type MaskShape, type ValueKey,
} from "./effect-engine";
import type { Grade } from "./color-grade";
import { neonFlicker, type TextStyle } from "./text-style";
import { isTransition, TRANSITION_LABELS, type Transition, type TransitionDir } from "./transition-library";
import { cleanFxSpans, type FxSpan } from "./fx-library";
import {
  beatPulse, cleanFollow, cleanMarkers, cleanMask, cleanRamp, cleanStab, cleanTracks, nearestMarker, rampLength, rampSource, speedAt,
  type BeatFx, type Distort, type DrawnMask, type Follow, type MotionBlur, type ObjectTrack, type Parallax, type SpeedPoint, type Stab,
} from "./motion-engine";

export const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3] as const;
export const MIN_CLIP = 0.3;
export const TRANSITION_SECONDS = 0.5;

export { TRANSITION_LABELS };
export type { Transition };
export type VisualEffect =
  | "aucun" | "vignette" | "lignes" | "lueur" | "miroir" | "grain" | "secousse"
  | "flash" | "pulsation" | "glitch" | "particules" | "coeurs" | "brume" | "flou" | "cinema";
export const EFFECT_LABELS: Record<VisualEffect, string> = {
  aucun: "Aucun", vignette: "Vignette", lignes: "VHS rétro", lueur: "Lumière", miroir: "Miroir",
  grain: "Grain cinéma", secousse: "Vibration", flash: "Flash", pulsation: "Zoom rythmé", glitch: "Glitch",
  particules: "Particules", coeurs: "Cœurs", brume: "Fumée", flou: "Flou", cinema: "Bandes cinéma",
};
export type EffectCategory = "tendances" | "cinema" | "retro" | "creatif";
export const EFFECT_CATEGORY_LABELS: Record<EffectCategory, string> = {
  tendances: "Tendances", cinema: "Cinéma", retro: "Rétro", creatif: "Créatif",
};
/** Rangement des effets dans la bibliothèque (un effet peut figurer dans plusieurs catégories). */
export const EFFECT_CATEGORIES: Record<Exclude<VisualEffect, "aucun">, EffectCategory[]> = {
  flash: ["tendances"], pulsation: ["tendances"], glitch: ["tendances", "creatif", "retro"], coeurs: ["tendances", "creatif"],
  particules: ["tendances", "creatif"], lueur: ["cinema", "tendances"], brume: ["cinema"], cinema: ["cinema"],
  vignette: ["cinema", "retro"], grain: ["cinema", "retro"], flou: ["cinema"], lignes: ["retro"],
  miroir: ["creatif"], secousse: ["creatif"],
};
export const TRANSITION_MIN = 0.2;
export const TRANSITION_MAX = 1.5;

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
export type FilterId =
  | "aucun" | "vif" | "chaud" | "froid" | "noir-blanc" | "vintage" | "drame" | "doux" | "cinema" | "portrait" | "paysage"
  | "sepia" | "pastel" | "nuit" | "eclatant" | "mat" | "sunset" | "ocean" | "noir-intense" | "pellicule";

export interface Adjust extends Grade {
  brightness: number; // 0.5 – 1.5
  contrast: number;
  saturation: number;
  /** Exposition 0.5 – 1.5 (absente = 1). */
  exposure?: number;
  /** Température -1 (froid) … 1 (chaud) (absente = 0). */
  temperature?: number;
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
  /** Intensité de l'effet 0.2 – 1 (absente = 1). */
  effectAmount?: number;
  /** Durée de l'effet depuis le début de la séquence ; absente ou 0 = toute la séquence. */
  effectSeconds?: number;
  /** Intensité du filtre 0 – 1 (absente = 1). */
  filterAmount?: number;
  /** Durée de la transition d'entrée (absente = TRANSITION_SECONDS). */
  transitionSeconds?: number;
  /** Intensité de la transition 0.2 – 1 (absente = 1) et sens (absent = sens d'origine de la transition). */
  transitionAmount?: number;
  transitionDir?: TransitionDir;
  /** Images clés du volume du son d'origine (secondes depuis le début de la séquence sur la timeline) ; remplacent `volume`. */
  volumeKeys?: ValueKey[];
  /** Images clés de l'intensité de l'effet de séquence ; remplacent `effectAmount`. */
  effectKeys?: ValueKey[];
  /** Média fixe d'un modèle : il n'est pas proposé au remplacement. */
  keep?: boolean;
  /** Courbe de vitesse (speed ramp) : remplace `speed` quand elle a au moins un point. */
  ramp?: SpeedPoint[];
  /** Vrai quand le fichier de cette séquence est une lecture inversée fabriquée par le Studio. */
  reversed?: boolean;
  /** Stabilisation mesurée sur cette vidéo. */
  stab?: Stab;
  /** Objets suivis dans cette vidéo ; textes, stickers et calques peuvent s'y accrocher. */
  tracks?: ObjectTrack[];
  /** Flou de mouvement. */
  mblur?: MotionBlur;
  distort?: Distort;
  /** Parallaxe 3D (photos). */
  parallax?: Parallax;
}

export function transitionLength(c: Pick<Clip, "transitionSeconds">): number {
  return Math.min(TRANSITION_MAX, Math.max(TRANSITION_MIN, c.transitionSeconds ?? TRANSITION_SECONDS));
}

export function newClip(id: string, src: string, name: string, duration: number, kind: ClipKind = "video"): Clip {
  const photo = kind === "photo";
  return {
    id, kind, src, name, volume: 1, duration: photo ? PHOTO_MAX_SECONDS : duration, start: 0,
    end: photo ? PHOTO_DEFAULT_SECONDS : duration, speed: 1, filter: "aucun",
    adjust: { ...NEUTRAL_ADJUST }, effect: "aucun", zoomFrom: 1, zoomTo: 1, panFrom: 0, panTo: 0, transition: "aucune",
  };
}

type Timed = Pick<Clip, "start" | "end" | "speed"> & { ramp?: SpeedPoint[] };

/** Durée d'un clip sur la timeline (vitesse ou courbe de vitesse incluse). */
export function clipLength(c: Timed): number {
  if (c.ramp?.length) return Math.max(0, rampLength(c.ramp, c.start, c.end));
  return Math.max(0, (c.end - c.start) / c.speed);
}

/** Instant du fichier affiché après `local` secondes de timeline dans le clip. */
export function clipSource(c: Timed, local: number): number {
  if (c.ramp?.length) return rampSource(c.ramp, c.start, c.end, local);
  return Math.min(c.end, c.start + Math.max(0, local) * c.speed);
}

/** Temps de timeline écoulé dans le clip quand le fichier est à l'instant `s`. */
export function clipLocal(c: Timed, s: number): number {
  const at = Math.min(c.end, Math.max(c.start, s));
  if (c.ramp?.length) return rampLength(c.ramp, c.start, at);
  return (at - c.start) / c.speed;
}

/** Vitesse de lecture du clip à l'instant `s` du fichier. */
export function clipSpeedAt(c: Timed, s: number): number {
  return c.ramp?.length ? speedAt(c.ramp, s) : c.speed;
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
  const cut = clipSource(c, at.local);
  if (cut - c.start < MIN_CLIP || c.end - cut < MIN_CLIP) return [...clips];
  const { volumeKeys: _v, effectKeys: _e, ...bare } = c;
  const vol = splitValueKeys(c.volumeKeys, at.local, c.volume);
  const fx = splitValueKeys(c.effectKeys, at.local, c.effectAmount ?? 1);
  const keysOf = (i: 0 | 1) => ({ ...(vol[i].length ? { volumeKeys: vol[i] } : {}), ...(fx[i].length ? { effectKeys: fx[i] } : {}) });
  const first: Clip = { ...bare, end: cut, ...keysOf(0) };
  const second: Clip = { ...bare, id: newId, start: cut, transition: "aucune", ...keysOf(1) };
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

/** Rang d'arrivée d'une séquence glissée de `dt` secondes sur la piste principale. */
export function dropIndex(clips: readonly Clip[], index: number, dt: number): number {
  let offset = 0;
  const centres = clips.map((c) => {
    const len = clipLength(c);
    offset += len;
    return offset - len / 2;
  });
  const mine = (centres[index] ?? 0) + dt;
  return centres.filter((c, i) => i !== index && c < mine).length;
}

/** Place la séquence `id` au rang `to`. */
export function reorderClip(clips: readonly Clip[], id: string, to: number): Clip[] {
  const from = clips.findIndex((c) => c.id === id);
  const clip = clips[from];
  if (!clip || from === to) return [...clips];
  const rest = clips.filter((c) => c.id !== id);
  rest.splice(Math.min(Math.max(0, to), rest.length), 0, clip);
  return removeClip(rest, -1);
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
  cinema: "contrast(1.18) saturate(1.1) sepia(0.14) brightness(0.96)",
  portrait: "brightness(1.06) contrast(0.96) saturate(1.1)",
  paysage: "saturate(1.4) contrast(1.1)",
  sepia: "sepia(0.9) contrast(1.05)",
  pastel: "saturate(0.7) brightness(1.1) contrast(0.88)",
  nuit: "brightness(0.78) contrast(1.2) saturate(0.8) hue-rotate(20deg)",
  eclatant: "saturate(1.7) contrast(1.15) brightness(1.03)",
  mat: "contrast(0.82) brightness(1.08) saturate(0.85)",
  sunset: "sepia(0.35) saturate(1.5) hue-rotate(-18deg) contrast(1.05)",
  ocean: "saturate(1.2) hue-rotate(28deg) contrast(1.05)",
  "noir-intense": "grayscale(1) contrast(1.5) brightness(0.92)",
  pellicule: "sepia(0.2) contrast(1.12) saturate(0.92) brightness(1.04)",
};
export const FILTER_LABELS: Record<FilterId, string> = {
  aucun: "Original", vif: "Vif", chaud: "Chaud", froid: "Froid", "noir-blanc": "Noir & blanc",
  vintage: "Vintage", drame: "Drame", doux: "Doux", cinema: "Cinéma", portrait: "Portrait", paysage: "Paysage",
  sepia: "Sépia", pastel: "Pastel", nuit: "Nuit", eclatant: "Éclatant", mat: "Mat", sunset: "Coucher de soleil", ocean: "Océan",
  "noir-intense": "Noir intense", pellicule: "Pellicule",
};

/** Chaîne CSS `filter` (canvas) pour un filtre et des réglages. */
export function filterCss(filter: FilterId, a: Adjust, extra = ""): string {
  const parts = [FILTERS[filter]];
  if (a.brightness !== 1) parts.push(`brightness(${a.brightness})`);
  if (a.contrast !== 1) parts.push(`contrast(${a.contrast})`);
  if (a.saturation !== 1) parts.push(`saturate(${a.saturation})`);
  const ex = a.exposure ?? 1;
  if (ex !== 1) parts.push(`brightness(${ex}) contrast(${(1 + (ex - 1) * 0.3).toFixed(3)})`);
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

export type VoiceEffect = "aucun" | "grave" | "aigue" | "robot" | "echo" | "radio" | "reverb";

export type TextFont = "moderne" | "serif" | "machine" | "manuscrit" | "impact" | "arrondi" | "condense" | "affiche" | "classique";
export const FONT_LABELS: Record<TextFont, string> = {
  moderne: "Moderne", serif: "Élégant", machine: "Machine", manuscrit: "Manuscrit", impact: "Impact",
  arrondi: "Arrondi", condense: "Condensé", affiche: "Affiche", classique: "Classique",
};
export const FONT_CSS: Record<TextFont, string> = {
  moderne: "system-ui, sans-serif", serif: "Georgia, 'Times New Roman', serif", machine: "'Courier New', monospace",
  manuscrit: "'Brush Script MT', 'Segoe Script', cursive", impact: "Impact, 'Arial Black', sans-serif",
  arrondi: "'Trebuchet MS', 'Segoe UI', 'Noto Sans', sans-serif", condense: "'Arial Narrow', 'Roboto Condensed', sans-serif-condensed, sans-serif",
  affiche: "'Arial Black', 'Helvetica Neue', 'Roboto', sans-serif", classique: "'Palatino Linotype', Palatino, 'Book Antiqua', 'Noto Serif', serif",
};
export type ElementAnim = "aucune" | "fondu" | "glisse" | "zoom" | "rebond" | "machine" | "glisse-gauche" | "glisse-droite" | "tourne" | "tombe" | "lettres";
/** Animations réservées aux textes (elles agissent lettre par lettre). */
export const TEXT_ONLY_ANIMS: readonly ElementAnim[] = ["machine", "lettres"];
export const ANIM_LABELS: Record<ElementAnim, string> = {
  aucune: "Aucune", fondu: "Fondu", glisse: "Glissement", zoom: "Zoom", rebond: "Rebond", machine: "Machine à écrire",
  "glisse-gauche": "Par la gauche", "glisse-droite": "Par la droite", tourne: "Rotation", tombe: "Chute", lettres: "Lettre à lettre",
};
export type LoopAnim = "aucune" | "pulse" | "balance" | "flotte" | "rythme" | "vague" | "neon" | "tremble" | "arc-en-ciel";
export const LOOP_LABELS: Record<LoopAnim, string> = {
  aucune: "Aucune", pulse: "Battement", balance: "Balancement", flotte: "Flottement", rythme: "Sur le rythme",
  vague: "Vague", neon: "Néon", tremble: "Tremblement", "arc-en-ciel": "Arc-en-ciel",
};
/** Listes des écrans déjà en service : la phase 2 étend le moteur, sans ajouter de commandes aux écrans avant validation. */
export const CURRENT_TRANSITIONS: readonly Transition[] = ["aucune", "fondu", "glissement", "glissement-haut", "zoom", "rotation", "flash", "balayage", "masque", "flou", "glitch"];
export const CURRENT_FILTERS: readonly FilterId[] = ["aucun", "vif", "chaud", "froid", "noir-blanc", "vintage", "drame", "doux", "cinema", "portrait", "paysage"];
export const CURRENT_FONTS: readonly TextFont[] = ["moderne", "serif", "machine", "manuscrit", "impact"];
export const CURRENT_ANIMS: readonly ElementAnim[] = ["aucune", "fondu", "glisse", "zoom", "rebond", "machine"];
export const CURRENT_LOOPS: readonly LoopAnim[] = ["aucune", "pulse", "balance", "flotte", "rythme"];
export const ANIM_SECONDS = 0.5;

/** Image clé de fin : écart atteint progressivement entre le début et la fin de l'élément. */
export interface Motion {
  dx: number; // fraction de la largeur du cadre
  dy: number;
  scale: number; // 1 = taille inchangée
  rot: number; // degrés
}
export const NO_MOTION: Motion = { dx: 0, dy: 0, scale: 1, rot: 0 };

export interface Overlay extends TextStyle {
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
  font?: TextFont;
  /** Contour sombre (absent = oui pour un titre). */
  outline?: boolean;
  shadow?: boolean;
  background?: boolean;
  rotation?: number; // degrés
  animIn?: ElementAnim;
  animOut?: ElementAnim;
  loop?: LoopAnim;
  motion?: Motion;
  /** Images clés (position, taille, rotation, opacité) ; absentes = élément fixe. */
  keys?: Keyframe[];
  /** Cible suivie (objet, main, visage) : la position de l'élément devient un écart par rapport à elle. */
  follow?: Follow;
  /** Flou de mouvement 0 – 1 : l'élément file quand il se déplace. */
  mblur?: number;
}

/** Photo ou vidéo posée au-dessus de la vidéo principale. L'ordre du tableau est l'ordre des calques. */
export interface MediaLayer {
  id: string;
  kind: ClipKind;
  src: string;
  name: string;
  start: number;
  end: number;
  x: number; // centre, 0…1
  y: number;
  /** Largeur en fraction de la largeur du cadre. */
  width: number;
  /** Largeur / hauteur du média. */
  aspect: number;
  rotation: number; // degrés
  opacity: number;
  /** Point d'entrée dans le fichier (vidéos). */
  inPoint: number;
  /** Durée du fichier (vidéos) ; 0 pour une photo. */
  duration: number;
  volume: number;
  animIn?: ElementAnim;
  animOut?: ElementAnim;
  loop?: LoopAnim;
  motion?: Motion;
  keys?: Keyframe[];
  /** Fond vert : couleur rendue transparente. */
  chroma?: Chroma;
  /** Mode de fusion avec les images du dessous (absent = normal). */
  blend?: Blend;
  /** Forme de découpe (absente = aucune). */
  mask?: MaskShape;
  /** Le média couvre une boîte de proportions `aspect` (écran partagé) au lieu de garder les siennes. */
  cover?: boolean;
  /** Flou 0 – 1 et lueur 0 – 1 du calque. */
  blur?: number;
  glow?: number;
  /** Média fixe d'un modèle : il n'est pas proposé au remplacement. */
  keep?: boolean;
  /** Masque dessiné à la main (remplace la forme `mask`). */
  maskPath?: DrawnMask;
  follow?: Follow;
  mblur?: number;
  /** Images clés du volume (secondes depuis l'apparition du calque) ; remplacent `volume`. */
  volumeKeys?: ValueKey[];
}

/** Position animée d'un élément au temps t : opacité, décalage (fraction du cadre), échelle, rotation, part du texte affichée. */
export function elementPose(
  e: { start: number; end: number; animIn?: ElementAnim; animOut?: ElementAnim; loop?: LoopAnim; animated?: boolean; motion?: Motion; keys?: Keyframe[]; x?: number; y?: number }, t: number,
  beats?: readonly number[],
): { alpha: number; dx: number; dy: number; scale: number; rot: number; chars: number; letters: number; k: number; wave: boolean; hue: number } {
  // `letters` : avancement de l'apparition lettre à lettre (1 = tout le texte) ; `wave` et `hue` : boucles vague et arc-en-ciel.
  const pose = { alpha: 1, dx: 0, dy: 0, scale: 1, rot: 0, chars: 1, letters: 1, k: Math.max(0, t - e.start), wave: false, hue: 0 };
  if (t < e.start || t > e.end) return { ...pose, alpha: 0 };
  const span = Math.min(ANIM_SECONDS, (e.end - e.start) / 2);
  const use = (anim: ElementAnim, p: number, dir: 1 | -1) => {
    if (anim === "aucune" || p >= 1) return;
    const q = 1 - (1 - p) * (1 - p);
    if (anim === "fondu") pose.alpha *= p;
    if (anim === "glisse") { pose.alpha *= p; pose.dy += dir * (1 - q) * 0.12; }
    if (anim === "zoom") { pose.alpha *= p; pose.scale *= 0.4 + 0.6 * q; }
    if (anim === "rebond") { pose.alpha *= Math.min(1, p * 2); pose.scale *= 1 + 0.35 * Math.sin(p * Math.PI) * (1 - p) + (q - 1) * 0.5; }
    if (anim === "machine") pose.chars = Math.min(pose.chars, p);
    if (anim === "glisse-gauche") { pose.alpha *= Math.min(1, p * 2); pose.dx -= (1 - q) * 0.35; }
    if (anim === "glisse-droite") { pose.alpha *= Math.min(1, p * 2); pose.dx += (1 - q) * 0.35; }
    if (anim === "tourne") { pose.alpha *= p; pose.rot += dir * (1 - q) * -140; pose.scale *= 0.3 + 0.7 * q; }
    if (anim === "tombe") { pose.alpha *= Math.min(1, p * 3); pose.dy += dir === 1 ? -(1 - easeValue("rebond", p)) * 0.6 : (1 - q) * 0.6; }
    if (anim === "lettres") pose.letters = Math.min(pose.letters, p);
  };
  const animIn = e.animIn ?? (e.animated ? "fondu" : "aucune");
  const animOut = e.animOut ?? (e.animated ? "fondu" : "aucune");
  if (span > 0) {
    use(animIn, (t - e.start) / span, 1);
    use(TEXT_ONLY_ANIMS.includes(animOut) ? "fondu" : animOut, (e.end - t) / span, -1);
  }
  const loop = e.loop ?? "aucune";
  const k = t - e.start;
  if (loop === "pulse") pose.scale *= 1 + 0.08 * Math.sin(k * Math.PI * 2);
  if (loop === "balance") pose.rot += 8 * Math.sin(k * Math.PI);
  if (loop === "flotte") pose.dy += 0.015 * Math.sin(k * Math.PI);
  if (loop === "rythme") pose.scale *= 1 + 0.28 * beatPulse(beats, t);
  if (loop === "vague") pose.wave = true;
  if (loop === "neon") pose.alpha *= neonFlicker(k);
  if (loop === "tremble") { pose.dx += 0.006 * Math.sin(k * 53); pose.dy += 0.006 * Math.cos(k * 47); pose.rot += 1.5 * Math.sin(k * 41); }
  if (loop === "arc-en-ciel") pose.hue = (k * 140) % 360;
  if (e.motion) {
    const p = Math.min(1, Math.max(0, k / Math.max(0.01, e.end - e.start)));
    pose.dx += e.motion.dx * p;
    pose.dy += e.motion.dy * p;
    pose.scale *= 1 + (e.motion.scale - 1) * p;
    pose.rot += e.motion.rot * p;
  }
  const key = keyframePose(e.keys, k);
  if (key) {
    pose.dx += key.x - (e.x ?? key.x);
    pose.dy += key.y - (e.y ?? key.y);
    pose.scale *= key.scale;
    pose.rot += key.rot;
    pose.alpha *= key.opacity;
  }
  return pose;
}

/** Cadre d'un élément dans l'aperçu : centre et demi-dimensions, en fractions du cadre. */
export function elementBox(p: Project, pick: { type: "overlay" | "layer"; id: string }): { x: number; y: number; hw: number; hh: number; rotation: number } | null {
  const { w: W, h: H } = frameSize(p.format, p.quality);
  if (pick.type === "layer") {
    const l = p.layers.find((x) => x.id === pick.id);
    if (!l) return null;
    return { x: l.x, y: l.y, hw: l.width / 2, hh: (l.width * W) / (l.aspect || 1) / H / 2, rotation: l.rotation };
  }
  const o = p.overlays.find((x) => x.id === pick.id);
  if (!o) return null;
  const px = (o.size * Math.min(W, H)) / 720;
  const lines = o.content.split("\n");
  const longest = Math.max(1, ...lines.map((l) => l.length));
  const hw = o.kind === "sticker" ? (px * 0.7) / W : Math.min(0.5, (px * 0.32 * longest) / W + 0.03);
  return { x: o.x, y: o.y, hw, hh: (px * 0.7 * lines.length) / H + 0.02, rotation: o.rotation ?? 0 };
}

/** Élément visible touché au point (x, y) du cadre (0…1) au temps t : le plus haut dans l'ordre des calques, textes d'abord. */
export function hitTest(
  p: Project, x: number, y: number, t: number, anchor?: (id: string) => { x: number; y: number } | null,
): { type: "overlay" | "layer"; id: string } | null {
  const lists = [["overlay", p.overlays], ["layer", p.layers]] as const;
  for (const [type, list] of lists) {
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i]!;
      if (t < e.start || t > e.end) continue;
      const box = elementBox(p, { type, id: e.id });
      const pose = elementPose(e, t);
      if (e.follow) {
        // Un élément accroché à une cible se trouve là où le moteur vient de le dessiner.
        const a = anchor?.(e.id);
        if (!a) continue;
        pose.dx += a.x - 0.5;
        pose.dy += a.y - 0.5;
      }
      if (box && Math.abs(x - box.x - pose.dx) <= box.hw * pose.scale && Math.abs(y - box.y - pose.dy) <= box.hh * pose.scale) return { type, id: e.id };
    }
  }
  return null;
}

/** Coupe une superposition au temps t ; la seconde moitié d'une vidéo reprend là où la première s'arrête. */
export function splitLayer(l: MediaLayer, t: number, newId: string): [MediaLayer, MediaLayer] | null {
  const parts = splitSpan(l, t, newId);
  if (!parts) return null;
  return [parts[0], l.kind === "video" ? { ...parts[1], inPoint: l.inPoint + (t - l.start) } : parts[1]];
}

/** Passe une séquence de la piste principale à la piste de superposition, à l'endroit où elle se trouvait. */
export function clipToLayer(clips: readonly Clip[], index: number, aspect: number): { clips: Clip[]; layer: MediaLayer } | null {
  const c = clips[index];
  if (!c || clips.length < 2) return null;
  let at = 0;
  for (let i = 0; i < index; i++) at += clipLength(clips[i]!);
  const rest = removeClip(clips, index);
  const total = totalLength(rest);
  const length = Math.max(MIN_CLIP, c.end - c.start);
  const start = Math.min(at, Math.max(0, total - length));
  const end = Math.min(total, start + length);
  return {
    clips: rest,
    layer: {
      id: c.id, kind: c.kind, src: c.src, name: c.name, start, end, x: 0.5, y: 0.5, width: 0.5, aspect, rotation: 0, opacity: 1,
      inPoint: c.kind === "video" ? c.start : 0, duration: c.kind === "video" ? c.duration : 0, volume: c.volume,
    },
  };
}

/** Séquence de piste principale reprenant une superposition (même extrait du fichier). */
export function layerToClip(l: MediaLayer): Clip {
  const len = l.end - l.start;
  const clip = newClip(l.id, l.src, l.name, l.duration, l.kind);
  if (l.kind === "photo") return { ...clip, end: Math.min(PHOTO_MAX_SECONDS, Math.max(1, len)) };
  return { ...clip, volume: l.volume, ...clampClipTrim(l.inPoint, l.inPoint + len, l.duration) };
}

/** Déplace une plage [start, end] sans changer sa durée, dans [0, total]. */
export function moveSpan(start: number, end: number, to: number, total: number): { start: number; end: number } {
  const len = end - start;
  const s = Math.min(Math.max(0, to), Math.max(0, total - len));
  return { start: s, end: s + len };
}

/** Raccourcit ou prolonge une plage par un bord, en gardant au moins `min` secondes. */
export function resizeSpan(start: number, end: number, edge: "start" | "end", to: number, total: number, min = MIN_CLIP): { start: number; end: number } {
  if (edge === "start") return { start: Math.min(Math.max(0, to), end - min), end };
  return { start, end: Math.max(Math.min(total, to), start + min) };
}

/** Coupe un élément posé sur la timeline au temps t ; null si la coupe est trop près d'un bord. */
export function splitSpan<T extends { id: string; start: number; end: number }>(item: T, t: number, newId: string): [T, T] | null {
  if (t - item.start < MIN_CLIP || item.end - t < MIN_CLIP) return null;
  const keys = (item as { keys?: Keyframe[] }).keys;
  let head = { ...item, end: t };
  let tail = { ...item, id: newId, start: t };
  // Les images clés de la seconde moitié restent calées sur les mêmes instants du montage.
  if (keys?.length) tail = { ...tail, keys: shiftKeys(keys, t - item.start) };
  // Images clés d'une valeur (volume d'un calque, intensité d'un effet) : chaque moitié garde la valeur exacte à la coupe.
  for (const [field, base] of [["volumeKeys", "volume"], ["amountKeys", "amount"]] as const) {
    const list = (item as Record<string, unknown>)[field] as ValueKey[] | undefined;
    if (!list?.length) continue;
    const parts = splitValueKeys(list, t - item.start, Number((item as Record<string, unknown>)[base] ?? 1));
    head = { ...head, [field]: parts[0] };
    tail = { ...tail, [field]: parts[1] };
  }
  return [head, tail];
}

/** Arrêt sur image : coupe la séquence au temps t et insère la photo `still` (image de cet instant) entre les deux moitiés. */
export function freezeAt(clips: readonly Clip[], t: number, newId: string, still: Clip): Clip[] | null {
  const at = locate(clips, t);
  if (!at) return null;
  const c = clips[at.index]!;
  if (c.kind !== "video") return null;
  const len = clipLength(c);
  const out = [...clips];
  if (at.local < MIN_CLIP) out.splice(at.index, 0, still);
  else if (len - at.local < MIN_CLIP) out.splice(at.index + 1, 0, still);
  else {
    const cut = splitAt(clips, t, newId);
    if (cut.length === clips.length) return null;
    cut.splice(at.index + 1, 0, still);
    return cut;
  }
  return out;
}

export interface AudioTrack {
  id: string;
  kind: "musique" | "voix";
  src: string;
  name: string;
  at: number; // début sur la timeline
  volume: number;
  effect: VoiceEffect;
  /** Point d'entrée dans le fichier (absent = 0). */
  start?: number;
  /** Durée jouée sur la timeline (absente = jusqu'à la fin du fichier). */
  length?: number;
  /** Durée du fichier, si elle a pu être lue. */
  duration?: number;
  fadeIn?: number;
  fadeOut?: number;
  /** Images clés du volume (secondes depuis le début du son sur la timeline) ; remplacent `volume`, les fondus s'y ajoutent. */
  volumeKeys?: ValueKey[];
  /** Son de la bibliothèque PANU (identifiant de `sfx-library`) ; absent pour un fichier du membre. */
  sfx?: string;
}

/** Fin d'un son sur la timeline ; `fallback` sert quand la durée du fichier est inconnue. */
export function trackEnd(tr: AudioTrack, fallback: number): number {
  if (tr.length !== undefined) return tr.at + tr.length;
  if (tr.duration !== undefined) return tr.at + Math.max(0, tr.duration - (tr.start ?? 0));
  return Math.max(fallback, tr.at + MIN_CLIP);
}

/** Volume réel d'un son au temps t (fondus compris) ; 0 hors de sa plage. */
export function trackGain(tr: AudioTrack, t: number, fallback: number): number {
  const end = trackEnd(tr, fallback);
  if (t < tr.at || t >= end) return 0;
  const fin = tr.fadeIn ? Math.min(1, (t - tr.at) / tr.fadeIn) : 1;
  const fout = tr.fadeOut ? Math.min(1, (end - t) / tr.fadeOut) : 1;
  return Math.min(1, Math.max(0, valueAt(tr.volumeKeys, t - tr.at, tr.volume))) * Math.max(0, Math.min(fin, fout));
}

/** Volume du son d'origine d'une séquence, `local` secondes après son début sur la timeline. */
export function clipVolumeAt(c: Pick<Clip, "volume" | "volumeKeys">, local: number): number {
  return Math.min(1, Math.max(0, valueAt(c.volumeKeys, local, c.volume)));
}
/** Volume d'un calque vidéo au temps t de la timeline. */
export function layerVolumeAt(l: Pick<MediaLayer, "volume" | "volumeKeys" | "start">, t: number): number {
  return Math.min(1, Math.max(0, valueAt(l.volumeKeys, t - l.start, l.volume)));
}
/** Intensité (0,2 – 1) de l'effet de séquence, `local` secondes après le début de la séquence. */
export function clipEffectAmount(c: Pick<Clip, "effectAmount" | "effectKeys">, local: number): number {
  return Math.min(1, Math.max(0.2, valueAt(c.effectKeys, local, c.effectAmount ?? 1)));
}

/** Coupe un son au temps t en deux morceaux synchronisés. */
export function splitTrack(tr: AudioTrack, t: number, newId: string, fallback: number): [AudioTrack, AudioTrack] | null {
  const end = trackEnd(tr, fallback);
  if (t - tr.at < MIN_CLIP || end - t < MIN_CLIP) return null;
  const { fadeOut: _o, volumeKeys: _a, ...head } = tr;
  const { fadeIn: _i, volumeKeys: _b, ...tail } = tr;
  const keys = splitValueKeys(tr.volumeKeys, t - tr.at, tr.volume);
  return [
    { ...head, length: t - tr.at, ...(keys[0].length ? { volumeKeys: keys[0] } : {}) },
    { ...tail, id: newId, at: t, start: (tr.start ?? 0) + (t - tr.at), length: end - t, ...(keys[1].length ? { volumeKeys: keys[1] } : {}) },
  ];
}

export const QUALITIES = [480, 720, 1080] as const;
export type Quality = (typeof QUALITIES)[number];
const QUALITY_BITRATE: Record<Quality, number> = { 480: 1_200_000, 720: 2_500_000, 1080: 5_000_000 };

/** Dimensions réelles de la vidéo produite (toujours paires). */
export function frameSize(format: FormatId, quality: Quality = 720): { w: number; h: number } {
  const f = FORMATS[format];
  const even = (n: number) => Math.round((n * quality) / 720 / 2) * 2;
  return { w: even(f.w), h: even(f.h) };
}

/** Débit vidéo de l'export : celui de la qualité, réduit si le fichier dépasserait `maxBytes`. */
export function exportBitrate(quality: Quality, seconds: number, maxBytes: number): number {
  const budget = (maxBytes * 8 * 0.85) / Math.max(1, seconds) - 128_000;
  return Math.round(Math.max(300_000, Math.min(QUALITY_BITRATE[quality], budget)));
}

/** Couverture choisie dans le studio : image de la vidéo au temps `time`, ou photo importée (`src`). */
export interface Cover {
  time: number;
  src?: string;
  title: string;
}

export interface Project {
  format: FormatId;
  fit: FitMode;
  clips: Clip[];
  overlays: Overlay[];
  tracks: AudioTrack[];
  originalVolume: number;
  layers: MediaLayer[];
  quality?: Quality;
  cover?: Cover;
  /** Effets de la bibliothèque posés sur la timeline (absent dans les anciens projets). */
  effects?: FxSpan[];
  /** Repères rythmiques (secondes de timeline), détectés sur un son ou posés à la main. */
  markers?: number[];
  /** Effet visuel déclenché à chaque repère. */
  beat?: BeatFx;
  /** Pistes vidéo supplémentaires, dessinées au-dessus de la piste principale dans l'ordre du tableau. */
  videoTracks?: VideoTrack[];
}

/** Piste vidéo supplémentaire : ses séquences se suivent à partir de `at`. La piste principale fixe toujours la durée du montage. */
export interface VideoTrack {
  id: string;
  name: string;
  at: number;
  clips: Clip[];
  hidden?: boolean;
  /** Opacité 0 – 1 (absente = 1). */
  opacity?: number;
  muted?: boolean;
  /** Cadre réduit (centre et largeur en fractions du cadre) ; absent = plein cadre. */
  box?: { x: number; y: number; width: number };
}
export const MAX_VIDEO_TRACKS = 3;

/** Séquences d'une piste : 0 = piste principale, 1… = pistes supplémentaires. */
export function laneClips(p: Project, lane: number): Clip[] {
  return lane === 0 ? p.clips : p.videoTracks?.[lane - 1]?.clips ?? [];
}
export function laneStart(p: Project, lane: number): number {
  return lane === 0 ? 0 : p.videoTracks?.[lane - 1]?.at ?? 0;
}

const noTransition = (c: Clip): Clip => (c.transition === "aucune" ? c : { ...c, transition: "aucune" });

/** Applique `fn` aux séquences d'une piste ; une piste supplémentaire vidée disparaît, la piste principale garde ses règles. */
export function withLane(p: Project, lane: number, fn: (clips: Clip[]) => Clip[]): Project {
  if (lane === 0) return { ...p, clips: fn(p.clips) };
  const tracks = p.videoTracks ?? [];
  const tr = tracks[lane - 1];
  if (!tr) return p;
  const clips = fn(tr.clips).map(noTransition);
  const next = clips.length ? tracks.map((x, i) => (i === lane - 1 ? { ...x, clips } : x)) : tracks.filter((_, i) => i !== lane - 1);
  return setTracks(p, next);
}

function setTracks(p: Project, tracks: VideoTrack[]): Project {
  const { videoTracks: _old, ...rest } = p;
  return tracks.length ? { ...rest, videoTracks: tracks } : rest;
}

/** Modifie une piste supplémentaire (visibilité, opacité, décalage, cadre…). */
export function patchVideoTrack(p: Project, id: string, fn: (t: VideoTrack) => VideoTrack): Project {
  return setTracks(p, (p.videoTracks ?? []).map((t) => (t.id === id ? fn(t) : t)));
}

/** Change l'ordre d'empilement d'une piste supplémentaire (1 = vers le dessus). */
export function orderVideoTrack(p: Project, id: string, dir: -1 | 1): Project {
  const tracks = p.videoTracks ?? [];
  return setTracks(p, moveClip(tracks, tracks.findIndex((t) => t.id === id), dir));
}

/** Séquence d'une piste supplémentaire visible au temps t de la timeline ; null si la piste est vide à cet instant. */
export function trackClipAt(tr: VideoTrack, t: number): { index: number; local: number; clip: Clip } | null {
  const tl = t - tr.at;
  if (tl < 0 || tl >= totalLength(tr.clips)) return null;
  const at = locate(tr.clips, tl);
  const clip = at ? tr.clips[at.index] : undefined;
  return at && clip ? { index: at.index, local: at.local, clip } : null;
}

/** Déplace la séquence `index` de la piste `from` vers la piste `to` ; `to` = nombre de pistes + 1 crée une nouvelle piste
 * (identifiant `newId`) où la séquence garde sa place dans le temps. Null si le déplacement est impossible. */
export function moveToLane(p: Project, from: number, index: number, to: number, newId: string): Project | null {
  const source = laneClips(p, from);
  const clip = source[index];
  const count = p.videoTracks?.length ?? 0;
  if (!clip || from === to || to < 0 || to > count + 1 || (to === count + 1 && count >= MAX_VIDEO_TRACKS)) return null;
  // La piste principale ne peut pas être vidée : elle fixe la durée du montage.
  if (from === 0 && p.clips.length < 2) return null;
  let at = laneStart(p, from);
  for (let i = 0; i < index; i++) at += clipLength(source[i]!);
  const moved = noTransition(clip);
  const targetId = to > 0 && to <= count ? p.videoTracks![to - 1]!.id : null;
  let next = withLane(p, from, (clips) => removeClip(clips, index));
  if (to === 0) return { ...next, clips: [...next.clips, moved] };
  if (targetId) return patchVideoTrack(next, targetId, (t) => ({ ...t, clips: [...t.clips, moved] }));
  const total = totalLength(next.clips);
  // La séquence garde sa place tant qu'elle reste entièrement dans le montage ; sinon elle recule pour rester visible en entier
  // (une séquence qui était la dernière se retrouverait après la fin, donc invisible).
  const start = Math.max(0, Math.min(at, total - clipLength(moved)));
  next = setTracks(next, [...(next.videoTracks ?? []), { id: newId, name: `Piste vidéo ${count + 2}`, at: start, clips: [moved] }]);
  return next;
}

/** Cale les coupes de la piste principale sur les repères rythmiques : chaque séquence est raccourcie ou prolongée
 * jusqu'au repère le plus proche de sa fin, dans la limite de son fichier. La dernière séquence n'est pas touchée. */
export function snapCuts(clips: readonly Clip[], markers: readonly number[]): Clip[] {
  let at = 0;
  return clips.map((c, i) => {
    const len = clipLength(c);
    if (i === clips.length - 1 || c.ramp?.length) { at += len; return c; }
    const target = nearestMarker(markers.filter((m) => m >= at + Math.max(MIN_CLIP, 0.4)), at + len);
    if (target === null) { at += len; return c; }
    const want = target - at;
    const end = c.kind === "photo"
      ? Math.min(PHOTO_MAX_SECONDS, Math.max(MIN_CLIP, want))
      : Math.min(c.duration, Math.max(c.start + MIN_CLIP, c.start + want * c.speed));
    const next = { ...c, end };
    at += clipLength(next);
    return next;
  });
}

export function emptyProject(format: FormatId = "9:16", fit: FitMode = "remplir"): Project {
  return { format, fit, clips: [], overlays: [], tracks: [], originalVolume: 1, layers: [] };
}

/** Durée du montage : celle de la vidéo principale (les autres pistes ne la prolongent pas). */
export function projectLength(p: Project): number {
  return totalLength(p.clips);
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
  layers?: (Omit<MediaLayer, "src"> & { file: number })[];
  quality?: Quality;
  cover?: { time: number; title: string; file?: number };
  effects?: FxSpan[];
  markers?: number[];
  beat?: BeatFx;
  videoTracks?: (Omit<VideoTrack, "clips"> & { clips: (Omit<Clip, "src"> & { file: number })[] })[];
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
  const layers = p.layers.map(({ src, ...rest }) => ({ ...rest, file: rank(src) }));
  const videoTracks = (p.videoTracks ?? []).map((t) => ({ ...t, clips: t.clips.map(({ src, ...rest }) => ({ ...rest, file: rank(src) })) }));
  const cover = p.cover ? { time: p.cover.time, title: p.cover.title, ...(p.cover.src ? { file: rank(p.cover.src) } : {}) } : undefined;
  return {
    stored: {
      v: 1, format: p.format, fit: p.fit, originalVolume: p.originalVolume, clips, overlays: p.overlays, tracks, layers,
      ...(p.quality ? { quality: p.quality } : {}), ...(cover ? { cover } : {}), ...(p.effects?.length ? { effects: p.effects } : {}),
      ...(p.markers?.length ? { markers: p.markers } : {}), ...(p.beat ? { beat: p.beat } : {}), ...(videoTracks.length ? { videoTracks } : {}),
    },
    sources,
  };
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
  const readClip = (stored: Omit<Clip, "src"> & { file: number }): Clip | null => {
    const { file, ramp: _r, stab: _s, tracks: _t, volumeKeys: _v, effectKeys: _e, ...rest } = stored;
    const src = urlOf(file);
    if (!src) return null;
    // Transition inconnue (projet venu d'une version plus récente) : la séquence s'ouvre sans transition plutôt que de casser le rendu.
    if (!isTransition(rest.transition)) rest.transition = "aucune";
    const volumeKeys = cleanValueKeys(stored.volumeKeys, 0, 1);
    const effectKeys = cleanValueKeys(stored.effectKeys, 0.2, 1);
    const ramp = cleanRamp(stored.ramp);
    const stab = cleanStab(stored.stab);
    const tracked = cleanTracks(stored.tracks);
    return {
      ...rest, src, ...(ramp.length ? { ramp } : {}), ...(stab ? { stab } : {}), ...(tracked.length ? { tracks: tracked } : {}),
      ...(volumeKeys.length ? { volumeKeys } : {}), ...(effectKeys.length ? { effectKeys } : {}),
    };
  };
  const clips: Clip[] = [];
  for (const stored of s.clips) {
    const clip = readClip(stored);
    if (clip) clips.push(clip);
  }
  const videoTracks: VideoTrack[] = [];
  for (const t of Array.isArray(s.videoTracks) ? s.videoTracks.slice(0, MAX_VIDEO_TRACKS) : []) {
    const list = (Array.isArray(t.clips) ? t.clips : []).map(readClip).filter((c): c is Clip => c !== null).map(noTransition);
    if (list.length && typeof t.id === "string") videoTracks.push({ ...t, at: typeof t.at === "number" ? Math.max(0, t.at) : 0, clips: list });
  }
  const tracks: AudioTrack[] = [];
  for (const { file, volumeKeys: rawKeys, ...rest } of s.tracks ?? []) {
    const src = urlOf(file);
    const volumeKeys = cleanValueKeys(rawKeys, 0, 1);
    if (src) tracks.push({ ...rest, src, ...(volumeKeys.length ? { volumeKeys } : {}) });
  }
  const layers: MediaLayer[] = [];
  for (const { file, ...rest } of s.layers ?? []) {
    const src = urlOf(file);
    if (!src) continue;
    const { keys: _k, maskPath: _m, follow: _f, volumeKeys: _v, ...layer } = rest;
    const volumeKeys = cleanValueKeys(rest.volumeKeys, 0, 1);
    const keys = cleanKeys(rest.keys);
    const maskPath = cleanMask(rest.maskPath);
    const follow = cleanFollow(rest.follow);
    layers.push({ ...layer, src, ...(keys.length ? { keys } : {}), ...(maskPath ? { maskPath } : {}), ...(follow ? { follow } : {}), ...(volumeKeys.length ? { volumeKeys } : {}) });
  }
  const overlays: Overlay[] = (s.overlays ?? []).map((o) => {
    const { keys: _k, follow: _f, ...rest } = o;
    const keys = cleanKeys(o.keys);
    const follow = cleanFollow(o.follow);
    return { ...rest, ...(keys.length ? { keys } : {}), ...(follow ? { follow } : {}) };
  });
  const fit: FitMode = s.fit && s.fit in FIT_LABELS ? s.fit : "remplir";
  const coverSrc = s.cover?.file !== undefined ? urlOf(s.cover.file) : null;
  return {
    format: s.format, fit, clips: removeClip(clips, -1), overlays, tracks, layers,
    originalVolume: typeof s.originalVolume === "number" ? s.originalVolume : 1,
    ...(s.quality && QUALITIES.includes(s.quality) ? { quality: s.quality } : {}),
    ...(s.cover ? { cover: { time: s.cover.time, title: s.cover.title ?? "", ...(coverSrc ? { src: coverSrc } : {}) } } : {}),
    ...(cleanFxSpans(s.effects).length ? { effects: cleanFxSpans(s.effects) } : {}),
    ...(cleanMarkers(s.markers).length ? { markers: cleanMarkers(s.markers) } : {}),
    ...(s.beat && typeof s.beat.amount === "number" && ["zoom", "flash", "secousse"].includes(s.beat.type) ? { beat: s.beat } : {}),
    ...(videoTracks.length ? { videoTracks } : {}),
  };
}
