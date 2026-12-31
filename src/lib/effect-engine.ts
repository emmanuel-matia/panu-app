/** PANU Effect Engine : règles pures (aucune dépendance navigateur) des images clés, courbes, fond vert,
 * modes de fusion, masques et écrans partagés. Le dessin lui-même reste dans `video-editor-engine.ts`. */

export type Ease = "lineaire" | "entree" | "sortie" | "douce" | "rebond" | "elastique";
export const EASE_LABELS: Record<Ease, string> = {
  lineaire: "Linéaire", entree: "Départ lent", sortie: "Arrivée lente", douce: "Douce", rebond: "Rebond", elastique: "Élastique",
};

/** Progression 0…1 d'une courbe de mouvement (peut dépasser 1 pour l'élastique). */
export function easeValue(ease: Ease, p: number): number {
  const x = Math.min(1, Math.max(0, p));
  if (ease === "entree") return x * x * x;
  if (ease === "sortie") return 1 - (1 - x) ** 3;
  if (ease === "douce") return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
  if (ease === "rebond") {
    const n = 7.5625;
    const d = 2.75;
    if (x < 1 / d) return n * x * x;
    if (x < 2 / d) return n * (x - 1.5 / d) ** 2 + 0.75;
    if (x < 2.5 / d) return n * (x - 2.25 / d) ** 2 + 0.9375;
    return n * (x - 2.625 / d) ** 2 + 0.984375;
  }
  if (ease === "elastique") {
    if (x === 0 || x === 1) return x;
    return 2 ** (-10 * x) * Math.sin(((x * 10 - 0.75) * 2 * Math.PI) / 3) + 1;
  }
  return x;
}

/** Image clé d'un élément : valeurs atteintes à `at` secondes après son apparition. */
export interface Keyframe {
  at: number;
  /** Centre de l'élément, en fractions du cadre. */
  x: number;
  y: number;
  /** Multiplicateur de taille (1 = taille de l'élément). */
  scale: number;
  /** Rotation ajoutée à celle de l'élément, en degrés. */
  rot: number;
  opacity: number;
  /** Courbe du mouvement qui mène à cette image clé. */
  ease: Ease;
}
export type KeyPose = Pick<Keyframe, "x" | "y" | "scale" | "rot" | "opacity">;
export const KEY_SNAP = 0.08;
export const MAX_KEYS = 24;

export function sortKeys(keys: readonly Keyframe[]): Keyframe[] {
  return [...keys].sort((a, b) => a.at - b.at);
}

/** Valeurs interpolées à `k` secondes après l'apparition ; null sans image clé. */
export function keyframePose(keys: readonly Keyframe[] | undefined, k: number): KeyPose | null {
  if (!keys?.length) return null;
  const list = sortKeys(keys);
  const first = list[0]!;
  const last = list[list.length - 1]!;
  if (k <= first.at) return { x: first.x, y: first.y, scale: first.scale, rot: first.rot, opacity: first.opacity };
  if (k >= last.at) return { x: last.x, y: last.y, scale: last.scale, rot: last.rot, opacity: last.opacity };
  for (let i = 1; i < list.length; i++) {
    const b = list[i]!;
    if (k > b.at) continue;
    const a = list[i - 1]!;
    const q = easeValue(b.ease, (k - a.at) / Math.max(0.0001, b.at - a.at));
    const mix = (u: number, v: number) => u + (v - u) * q;
    return { x: mix(a.x, b.x), y: mix(a.y, b.y), scale: mix(a.scale, b.scale), rot: mix(a.rot, b.rot), opacity: Math.min(1, Math.max(0, mix(a.opacity, b.opacity))) };
  }
  return null;
}

/** Rang de l'image clé posée à cet instant (à `KEY_SNAP` près), sinon -1. */
export function keyIndexAt(keys: readonly Keyframe[] | undefined, at: number): number {
  return (keys ?? []).findIndex((key) => Math.abs(key.at - at) <= KEY_SNAP);
}

/** Pose ou met à jour l'image clé de l'instant `at` ; les valeurs manquantes viennent de la position interpolée, ou de `base`. */
export function upsertKey(keys: readonly Keyframe[] | undefined, at: number, patch: Partial<Omit<Keyframe, "at">>, base: { x: number; y: number }): Keyframe[] {
  const list = [...(keys ?? [])];
  const i = keyIndexAt(list, at);
  if (i >= 0) {
    list[i] = { ...list[i]!, ...patch };
    return sortKeys(list);
  }
  if (list.length >= MAX_KEYS) return sortKeys(list);
  const now = keyframePose(list, at) ?? { x: base.x, y: base.y, scale: 1, rot: 0, opacity: 1 };
  list.push({ at: Math.max(0, Number(at.toFixed(2))), ease: "douce", ...now, ...patch });
  return sortKeys(list);
}

export function removeKey(keys: readonly Keyframe[] | undefined, at: number): Keyframe[] {
  const i = keyIndexAt(keys, at);
  return (keys ?? []).filter((_, n) => n !== i);
}

/** Images clés de la seconde moitié d'un élément coupé `dt` secondes après son début. */
export function shiftKeys(keys: readonly Keyframe[], dt: number): Keyframe[] {
  return keys.map((key) => ({ ...key, at: Number((key.at - dt).toFixed(3)) }));
}

const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
/** Images clés relues d'un projet enregistré : les entrées illisibles sont écartées. */
export function cleanKeys(raw: unknown): Keyframe[] {
  if (!Array.isArray(raw)) return [];
  const out: Keyframe[] = [];
  for (const item of raw.slice(0, MAX_KEYS)) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    if (typeof r["at"] !== "number" || !Number.isFinite(r["at"])) continue;
    const ease = typeof r["ease"] === "string" && r["ease"] in EASE_LABELS ? (r["ease"] as Ease) : "lineaire";
    out.push({
      at: r["at"], x: num(r["x"], 0.5), y: num(r["y"], 0.5), scale: Math.min(6, Math.max(0.05, num(r["scale"], 1))),
      rot: num(r["rot"], 0), opacity: Math.min(1, Math.max(0, num(r["opacity"], 1))), ease,
    });
  }
  return sortKeys(out);
}

/* ---------- Images clés d'une valeur (volume, intensité d'un effet) ---------- */

/** Image clé d'une seule valeur : `v` atteinte à `at` secondes après le début de l'élément. */
export interface ValueKey { at: number; v: number; ease: Ease }

/** Valeur interpolée à `k` secondes ; `base` sans image clé. */
export function valueAt(keys: readonly ValueKey[] | undefined, k: number, base: number): number {
  if (!keys?.length) return base;
  const first = keys[0]!, last = keys[keys.length - 1]!;
  if (k <= first.at) return first.v;
  if (k >= last.at) return last.v;
  for (let i = 1; i < keys.length; i++) {
    const b = keys[i]!;
    if (k > b.at) continue;
    const a = keys[i - 1]!;
    return a.v + (b.v - a.v) * easeValue(b.ease, (k - a.at) / Math.max(0.0001, b.at - a.at));
  }
  return last.v;
}

/** Pose ou corrige l'image clé de l'instant `at` (à `KEY_SNAP` près). */
export function upsertValueKey(keys: readonly ValueKey[] | undefined, at: number, v: number, ease: Ease = "douce"): ValueKey[] {
  const list = [...(keys ?? [])];
  const i = list.findIndex((key) => Math.abs(key.at - at) <= KEY_SNAP);
  if (i >= 0) list[i] = { ...list[i]!, v };
  else if (list.length < MAX_KEYS) list.push({ at: Math.max(0, Number(at.toFixed(2))), v, ease });
  return list.sort((a, b) => a.at - b.at);
}
export function removeValueKey(keys: readonly ValueKey[] | undefined, at: number): ValueKey[] {
  const i = (keys ?? []).findIndex((key) => Math.abs(key.at - at) <= KEY_SNAP);
  return (keys ?? []).filter((_, n) => n !== i);
}
/** Images clés des deux moitiés d'un élément coupé `dt` secondes après son début : chaque moitié garde la valeur exacte à la coupe. */
export function splitValueKeys(keys: readonly ValueKey[] | undefined, dt: number, base: number): [ValueKey[], ValueKey[]] {
  if (!keys?.length) return [[], []];
  const cut = Number(valueAt(keys, dt, base).toFixed(4));
  const head = [...keys.filter((k) => k.at < dt - KEY_SNAP), { at: Number(dt.toFixed(3)), v: cut, ease: "lineaire" as Ease }];
  const tail = [{ at: 0, v: cut, ease: "lineaire" as Ease }, ...keys.filter((k) => k.at > dt + KEY_SNAP).map((k) => ({ ...k, at: Number((k.at - dt).toFixed(3)) }))];
  return [head, tail];
}
/** Images clés relues d'un projet enregistré, bornées à [min, max]. */
export function cleanValueKeys(raw: unknown, min: number, max: number): ValueKey[] {
  if (!Array.isArray(raw)) return [];
  const out: ValueKey[] = [];
  for (const item of raw.slice(0, MAX_KEYS)) {
    const r = item as Partial<ValueKey> | null;
    if (!r || typeof r.at !== "number" || typeof r.v !== "number" || !Number.isFinite(r.at) || !Number.isFinite(r.v)) continue;
    out.push({ at: Math.max(0, r.at), v: Math.min(max, Math.max(min, r.v)), ease: typeof r.ease === "string" && r.ease in EASE_LABELS ? r.ease : "lineaire" });
  }
  return out.sort((a, b) => a.at - b.at);
}

/* ---------- Fond vert (chroma key) ---------- */

export interface Chroma {
  /** Couleur à rendre transparente, « #rrggbb ». */
  color: string;
  /** Écart de teinte toléré, 0.05 – 0.6. */
  tolerance: number;
  /** Largeur du dégradé de bord, 0 – 0.4. */
  softness: number;
  /** Retrait du reflet coloré sur le sujet, 0 – 1 (absent = réglage d'origine). */
  spill?: number;
  /** Rognage du contour, 0 – 1 : retire le liseré coloré autour du sujet (absent = 0). */
  edge?: number;
}
export const CHROMA_COLORS = [
  { color: "#00d000", label: "Vert" }, { color: "#0047ff", label: "Bleu" }, { color: "#ffffff", label: "Blanc" }, { color: "#000000", label: "Noir" },
] as const;
export const DEFAULT_CHROMA: Chroma = { color: "#00d000", tolerance: 0.3, softness: 0.1 };

export function hexRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [0, 208, 0];
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function rgbHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => Math.min(255, Math.max(0, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
}

/** Écart 0…~1 entre deux couleurs : teinte surtout, luminosité un peu (pour le blanc et le noir). */
function colorGap(r: number, g: number, b: number, kr: number, kg: number, kb: number): number {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const ky = 0.299 * kr + 0.587 * kg + 0.114 * kb;
  const cb = (b - y) * 0.564 - (kb - ky) * 0.564;
  const cr = (r - y) * 0.713 - (kr - ky) * 0.713;
  const dy = (y - ky) * 0.35;
  return Math.sqrt(cb * cb + cr * cr + dy * dy) / 128;
}

/** Opacité 0…1 d'un pixel une fois la couleur de fond retirée. */
export function chromaAlpha(r: number, g: number, b: number, key: readonly [number, number, number], tolerance: number, softness: number): number {
  const d = colorGap(r, g, b, key[0], key[1], key[2]);
  if (d <= tolerance) return 0;
  if (softness <= 0 || d >= tolerance + softness) return 1;
  return (d - tolerance) / softness;
}

/** Retire la couleur de fond d'un tampon RGBA (modifié sur place) et atténue le reflet coloré sur les bords.
 * `w` (largeur du tampon) est nécessaire pour rogner le contour (`edge`). */
export function applyChroma(data: Uint8ClampedArray, c: Chroma, w = 0): void {
  const key = hexRgb(c.color);
  const tol = Math.min(0.6, Math.max(0.02, c.tolerance));
  const soft = Math.min(0.4, Math.max(0, c.softness));
  const greenKey = key[1] > key[0] * 1.3 && key[1] > key[2] * 1.3;
  const blueKey = key[2] > key[0] * 1.3 && key[2] > key[1] * 1.3;
  const spill = c.spill === undefined ? null : Math.min(1, Math.max(0, c.spill));
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const a = chromaAlpha(r, g, b, key, tol, soft);
    if (spill !== null) {
      // Reflet réglable : la composante de la couleur retirée est ramenée vers la plus forte des deux autres.
      if (greenKey && g > Math.max(r, b)) data[i + 1] = g - (g - Math.max(r, b)) * spill;
      if (blueKey && b > Math.max(r, g)) data[i + 2] = b - (b - Math.max(r, g)) * spill;
      if (a < 1) data[i + 3] = data[i + 3]! * a;
      continue;
    }
    if (a >= 1) {
      if (greenKey && g > Math.max(r, b) * 1.15) data[i + 1] = (g + Math.max(r, b)) / 2;
      continue;
    }
    data[i + 3] = data[i + 3]! * a;
    if (greenKey) data[i + 1] = Math.min(g, Math.max(r, b));
    if (blueKey) data[i + 2] = Math.min(b, Math.max(r, g));
  }
  const passes = w > 0 ? Math.round(Math.min(1, Math.max(0, c.edge ?? 0)) * 3) : 0;
  for (let n = 0; n < passes; n++) erodeAlpha(data, w);
}

/** Rogne d'un pixel le contour d'une découpe : chaque pixel prend l'opacité la plus faible de ses quatre voisins. */
export function erodeAlpha(data: Uint8ClampedArray, w: number): void {
  const h = Math.floor(data.length / 4 / w);
  const src = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) src[i] = data[i * 4 + 3]!;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let m = src[i]!;
      if (x > 0) m = Math.min(m, src[i - 1]!);
      if (x < w - 1) m = Math.min(m, src[i + 1]!);
      if (y > 0) m = Math.min(m, src[i - w]!);
      if (y < h - 1) m = Math.min(m, src[i + w]!);
      data[i * 4 + 3] = m;
    }
  }
}

/** Couleur moyenne autour du point (u, v) d'un tampon RGBA : la « pipette » du fond vert. */
export function pickKeyColor(data: Uint8ClampedArray, w: number, h: number, u: number, v: number, radius = 2): string {
  const cx = Math.min(w - 1, Math.max(0, Math.round(u * (w - 1)))), cy = Math.min(h - 1, Math.max(0, Math.round(v * (h - 1))));
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = Math.max(0, cy - radius); y <= Math.min(h - 1, cy + radius); y++) {
    for (let x = Math.max(0, cx - radius); x <= Math.min(w - 1, cx + radius); x++) {
      const i = (y * w + x) * 4;
      r += data[i]!; g += data[i + 1]!; b += data[i + 2]!; n++;
    }
  }
  return rgbHex(r / n, g / n, b / n);
}

/** Couleur de fond probable : la teinte vive (verte ou bleue) qui domine le pourtour de l'image ; null si le pourtour n'est pas un fond uni. */
export function detectKeyColor(data: Uint8ClampedArray, w: number, h: number): string | null {
  const sums = { vert: [0, 0, 0, 0], bleu: [0, 0, 0, 0] };
  let total = 0;
  const band = Math.max(1, Math.round(Math.min(w, h) * 0.06));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x >= band && x < w - band && y >= band && y < h - band) continue;
      const i = (y * w + x) * 4;
      const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!;
      total++;
      const hit = g > r * 1.3 && g > b * 1.3 && g > 70 ? sums.vert : b > r * 1.3 && b > g * 1.15 && b > 70 ? sums.bleu : null;
      if (hit) { hit[0]! += r; hit[1]! += g; hit[2]! += b; hit[3]! += 1; }
    }
  }
  const best = sums.vert[3]! >= sums.bleu[3]! ? sums.vert : sums.bleu;
  const n = best[3]!;
  if (!total || n / total < 0.5) return null;
  return rgbHex(best[0]! / n, best[1]! / n, best[2]! / n);
}

/* ---------- Fusion, masques, écran partagé ---------- */

export type Blend = "normal" | "ecran" | "produit" | "incrustation" | "eclaircir" | "obscurcir" | "addition" | "lumiere-douce" | "difference";
export const BLEND_LABELS: Record<Blend, string> = {
  normal: "Normal", ecran: "Écran", produit: "Produit", incrustation: "Incrustation", eclaircir: "Éclaircir", obscurcir: "Obscurcir",
  addition: "Addition", "lumiere-douce": "Lumière douce", difference: "Différence",
};
export const BLEND_OPS: Record<Blend, GlobalCompositeOperation> = {
  normal: "source-over", ecran: "screen", produit: "multiply", incrustation: "overlay", eclaircir: "lighten", obscurcir: "darken",
  addition: "lighter", "lumiere-douce": "soft-light", difference: "difference",
};

export type MaskShape = "aucun" | "cercle" | "arrondi" | "coeur" | "etoile" | "losange";
export const MASK_LABELS: Record<MaskShape, string> = {
  aucun: "Aucun", cercle: "Cercle", arrondi: "Coins arrondis", coeur: "Cœur", etoile: "Étoile", losange: "Losange",
};

/** Contour d'un masque dans une boîte centrée de largeur w et hauteur h : suite de points (0…1 dans la boîte), fermée. */
export function maskPoints(shape: MaskShape, steps = 48): [number, number][] {
  const pts: [number, number][] = [];
  if (shape === "cercle") {
    for (let i = 0; i < steps; i++) pts.push([0.5 + 0.5 * Math.cos((i / steps) * 2 * Math.PI), 0.5 + 0.5 * Math.sin((i / steps) * 2 * Math.PI)]);
  } else if (shape === "losange") {
    pts.push([0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]);
  } else if (shape === "etoile") {
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 0.5 : 0.21;
      const a = -Math.PI / 2 + (i / 10) * 2 * Math.PI;
      pts.push([0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a)]);
    }
  } else if (shape === "coeur") {
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * 2 * Math.PI;
      const x = 16 * Math.sin(a) ** 3;
      const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
      pts.push([0.5 + x / 34, 0.47 - y / 34]);
    }
  } else if (shape === "arrondi") {
    const r = 0.14;
    const corners: [number, number, number][] = [[1 - r, r, -Math.PI / 2], [1 - r, 1 - r, 0], [r, 1 - r, Math.PI / 2], [r, r, Math.PI]];
    for (const [cx, cy, a0] of corners) for (let i = 0; i <= 6; i++) pts.push([cx + r * Math.cos(a0 + (i / 6) * (Math.PI / 2)), cy + r * Math.sin(a0 + (i / 6) * (Math.PI / 2))]);
  }
  return pts;
}

export type SplitLayout = "haut-bas" | "gauche-droite" | "trois" | "quatre";
export const SPLIT_LABELS: Record<SplitLayout, { label: string; count: number }> = {
  "haut-bas": { label: "2 · haut et bas", count: 2 }, "gauche-droite": { label: "2 · côte à côte", count: 2 },
  trois: { label: "3 bandes", count: 3 }, quatre: { label: "4 écrans", count: 4 },
};

/** Cases d'un écran partagé : centre et taille en fractions du cadre. */
export function splitSlots(layout: SplitLayout): { x: number; y: number; w: number; h: number }[] {
  if (layout === "haut-bas") return [{ x: 0.5, y: 0.25, w: 1, h: 0.5 }, { x: 0.5, y: 0.75, w: 1, h: 0.5 }];
  if (layout === "gauche-droite") return [{ x: 0.25, y: 0.5, w: 0.5, h: 1 }, { x: 0.75, y: 0.5, w: 0.5, h: 1 }];
  if (layout === "trois") return [0, 1, 2].map((i) => ({ x: 0.5, y: (i + 0.5) / 3, w: 1, h: 1 / 3 }));
  return [0, 1, 2, 3].map((i) => ({ x: i % 2 === 0 ? 0.25 : 0.75, y: i < 2 ? 0.25 : 0.75, w: 0.5, h: 0.5 }));
}

/** Position, largeur et proportions d'un calque placé dans une case (cadre de W × H pixels). */
export function slotPlacement(slot: { x: number; y: number; w: number; h: number }, W: number, H: number): { x: number; y: number; width: number; aspect: number } {
  return { x: slot.x, y: slot.y, width: slot.w, aspect: (slot.w * W) / (slot.h * H) };
}

/** Partie du média (en pixels source) à dessiner pour couvrir une boîte de proportions `aspect` sans déformation. */
export function coverCrop(srcW: number, srcH: number, aspect: number): { sx: number; sy: number; sw: number; sh: number } {
  const srcAspect = srcW / srcH;
  if (srcAspect > aspect) {
    const sw = srcH * aspect;
    return { sx: (srcW - sw) / 2, sy: 0, sw, sh: srcH };
  }
  const sh = srcW / aspect;
  return { sx: 0, sy: (srcH - sh) / 2, sw: srcW, sh };
}
