/** Camera effects catalogue. Every listed effect is implemented by the canvas renderer in CameraStudio.
 * Add an effect by appending a definition here and handling its `kind` in the renderer. */
export type CaptureMode = "photo" | "texte" | "15s" | "60s" | "10min";
export const CAPTURE_LIMITS: Record<CaptureMode, number> = { photo: 0, texte: 0, "15s": 15, "60s": 60, "10min": 600 };
export function captureLimitSeconds(mode: CaptureMode): number { return CAPTURE_LIMITS[mode]; }

/** Bound pixel work on mobile while retaining the sensor aspect ratio. */
export function cameraFrameSize(width: number, height: number): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return { width: 0, height: 0 };
  const scale = Math.min(1, 1280 / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
export function cameraFileExtension(mime: string): string {
  if (mime.startsWith("image/png")) return "png";
  if (mime.startsWith("image/webp")) return "webp";
  if (mime.startsWith("image/")) return "jpg";
  return mime.includes("mp4") ? "mp4" : "webm";
}
export function recordingCanStop(state: RecordingState | undefined): boolean {
  return state === "recording" || state === "paused";
}

export type EffectCategory = "pour-toi" | "nouveau" | "tendances" | "accessoires" | "visage" | "retouche" | "ecran-vert" | "beaute" | "ia" | "animes";
export const EFFECT_CATEGORIES: { id: EffectCategory; label: string }[] = [
  { id: "pour-toi", label: "Pour toi" }, { id: "nouveau", label: "Nouveau" }, { id: "tendances", label: "Tendances" },
  { id: "accessoires", label: "Accessoires" }, { id: "visage", label: "Visage" }, { id: "retouche", label: "Retouche photo" },
  { id: "ecran-vert", label: "Écran vert" }, { id: "beaute", label: "Beauté" }, { id: "ia", label: "Effets IA" }, { id: "animes", label: "Effets animés" },
];
export type EffectKind = "filter" | "particles" | "frame" | "chroma" | "face";
export type FaceAccessory = "lunettes" | "couronne" | "oreilles-chat" | "moustache" | "rouge-levres" | "blush";
export type CameraEffect = { id: string; label: string; kind: EffectKind; categories: EffectCategory[]; filter?: string; particle?: "coeurs" | "roses" | "pigeons" | "etoiles"; frame?: "roses" | "coeurs" | "polaroid" | "lumiere"; face?: FaceAccessory };
export const CAMERA_EFFECTS: CameraEffect[] = [
  { id: "lissage", label: "Lissage", kind: "filter", categories: ["beaute", "visage", "pour-toi"], filter: "blur(0.6px) brightness(1.06) contrast(0.95)" },
  { id: "teint", label: "Teint chaud", kind: "filter", categories: ["beaute", "visage"], filter: "sepia(0.18) saturate(1.2) brightness(1.04)" },
  { id: "eclat", label: "Éclat", kind: "filter", categories: ["beaute", "nouveau"], filter: "brightness(1.12) contrast(1.05) saturate(1.1)" },
  { id: "noir-blanc", label: "Noir & blanc", kind: "filter", categories: ["retouche", "tendances"], filter: "grayscale(1) contrast(1.15)" },
  { id: "vintage", label: "Vintage", kind: "filter", categories: ["retouche", "pour-toi"], filter: "sepia(0.55) contrast(1.1) saturate(0.85)" },
  { id: "cinema", label: "Cinéma", kind: "filter", categories: ["retouche", "tendances"], filter: "contrast(1.25) saturate(0.8) hue-rotate(-8deg)" },
  { id: "pop", label: "Pop", kind: "filter", categories: ["visage", "nouveau"], filter: "saturate(1.9) contrast(1.15)" },
  { id: "neon", label: "Néon", kind: "filter", categories: ["visage", "animes"], filter: "hue-rotate(160deg) saturate(1.6)" },
  { id: "coeurs", label: "Pluie de cœurs", kind: "particles", categories: ["animes", "pour-toi", "tendances"], particle: "coeurs" },
  { id: "roses", label: "Pétales de roses", kind: "particles", categories: ["animes", "nouveau"], particle: "roses" },
  { id: "pigeons", label: "Envol de pigeons", kind: "particles", categories: ["animes", "tendances"], particle: "pigeons" },
  { id: "etoiles", label: "Étoiles", kind: "particles", categories: ["animes"], particle: "etoiles" },
  { id: "cadre-roses", label: "Cadre roses", kind: "frame", categories: ["retouche", "pour-toi"], frame: "roses" },
  { id: "cadre-coeurs", label: "Cadre cœurs", kind: "frame", categories: ["retouche"], frame: "coeurs" },
  { id: "polaroid", label: "Polaroïd", kind: "frame", categories: ["retouche", "nouveau"], frame: "polaroid" },
  { id: "lumiere", label: "Halo lumineux", kind: "frame", categories: ["retouche", "tendances"], frame: "lumiere" },
  { id: "ecran-vert", label: "Écran vert", kind: "chroma", categories: ["ecran-vert"] },
  { id: "lunettes", label: "Lunettes", kind: "face", categories: ["accessoires", "pour-toi"], face: "lunettes" },
  { id: "couronne", label: "Couronne", kind: "face", categories: ["accessoires", "tendances"], face: "couronne" },
  { id: "oreilles-chat", label: "Oreilles de chat", kind: "face", categories: ["accessoires", "visage", "nouveau"], face: "oreilles-chat" },
  { id: "moustache", label: "Moustache", kind: "face", categories: ["accessoires", "visage"], face: "moustache" },
  { id: "rouge-levres", label: "Rouge à lèvres", kind: "face", categories: ["beaute"], face: "rouge-levres" },
  { id: "blush", label: "Blush", kind: "face", categories: ["beaute", "visage"], face: "blush" },
];
export function effectsFor(category: EffectCategory): CameraEffect[] { return CAMERA_EFFECTS.filter((e) => e.categories.includes(category)); }

/** Chroma key: alpha 0..255 for one pixel. `similarity` and `smoothness` are 0..1. */
export function chromaAlpha(r: number, g: number, b: number, similarity: number, smoothness: number): number {
  const greenness = (g - Math.max(r, b)) / 255; // 0 = neutral, 1 = pure green
  const threshold = 1 - similarity;
  if (greenness <= threshold - smoothness) return 255;
  if (greenness >= threshold) return 0;
  return Math.round(255 * ((threshold - greenness) / Math.max(smoothness, 1e-6)));
}

export type Pt = { x: number; y: number };
/** Face pose from the two outer eye corners (pixel space): centre, eye distance, roll angle. */
export function facePose(leftEye: Pt, rightEye: Pt): { cx: number; cy: number; span: number; angle: number } {
  const dx = rightEye.x - leftEye.x, dy = rightEye.y - leftEye.y;
  return { cx: (leftEye.x + rightEye.x) / 2, cy: (leftEye.y + rightEye.y) / 2, span: Math.hypot(dx, dy), angle: Math.atan2(dy, dx) };
}
/** Normalised landmark to canvas pixels, mirrored for the front camera. */
export function toCanvas(p: Pt, w: number, h: number, mirrored: boolean): Pt {
  return { x: (mirrored ? 1 - p.x : p.x) * w, y: p.y * h };
}

/** Demande le format natif du capteur (paysage) : le téléphone le tourne lui-même en portrait.
 * Demander 720×1280 faisait recadrer puis agrandir l'image sur certains Android. */
export function cameraVideoConstraints(facing: "user" | "environment"): MediaTrackConstraints {
  // resizeMode "none" : le navigateur choisit un format natif du capteur au lieu de recadrer puis agrandir.
  return { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 }, resizeMode: "none" } as MediaTrackConstraints;
}
/** Remplit l'écran quand l'image et l'écran ont la même orientation ; sinon montre l'image entière plutôt qu'un faux zoom. */
export function cameraFit(frameW: number, frameH: number, boxW: number, boxH: number): "cover" | "contain" {
  if (!(frameW > 0 && frameH > 0 && boxW > 0 && boxH > 0)) return "cover";
  return frameW >= frameH === boxW >= boxH ? "cover" : "contain";
}
export const DIGITAL_ZOOM_MAX = 3;
/** Zoom dans l'image quand la caméra n'a pas de zoom matériel : zone centrale à recopier. */
export function zoomCrop(width: number, height: number, zoom: number): { sx: number; sy: number; sw: number; sh: number } {
  const z = Math.min(DIGITAL_ZOOM_MAX, Math.max(1, Number.isFinite(zoom) ? zoom : 1));
  const sw = width / z; const sh = height / z;
  return { sx: (width - sw) / 2, sy: (height - sh) / 2, sw, sh };
}
/** Les deux bulles d'effets rapides : les favoris du membre d'abord, complétés par deux effets de la bibliothèque. */
export const QUICK_FX_DEFAULTS = ["coeurs-flottants", "ailes-papillon"];
export function quickFxIds(favorites: Iterable<string>, known: (id: string) => boolean): string[] {
  const out: string[] = [];
  for (const raw of [...[...favorites].map((f) => (f.startsWith("lib:") ? f.slice(4) : "")), ...QUICK_FX_DEFAULTS]) {
    if (raw && known(raw) && !out.includes(raw)) out.push(raw);
    if (out.length === 2) break;
  }
  return out;
}
/** Effets de la bibliothèque proposés par le bouton « Disposition ». */
export const LAYOUT_FX = ["grille4", "grille6", "grille9", "miroir-h", "triptyque"];
/** Vitesse du téléprompteur en pixels par seconde, pour un niveau de 1 à 5. */
export function prompterSpeed(level: number): number {
  return 14 + Math.min(5, Math.max(1, Number.isFinite(level) ? level : 3)) * 10;
}
