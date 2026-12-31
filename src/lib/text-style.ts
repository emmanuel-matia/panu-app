/** Habillage des textes du Studio PANU : dégradés, contours, ombres, lueur néon, relief 3D, espacement.
 * Règles pures ; le dessin est dans `paintOverlay` (`video-editor-engine.ts`). Tous les champs sont facultatifs :
 * un texte d'un ancien projet garde exactement son apparence. */

export interface TextStyle {
  /** Dégradé : de la couleur du texte vers `to`, selon `angle` en degrés (0 = de gauche à droite, 90 = de haut en bas). */
  gradient?: { to: string; angle?: number };
  /** Contour : couleur et épaisseur 0 – 1 (0 = aucun). Absents = contour d'origine (`outline`). */
  strokeColor?: string;
  strokeWidth?: number;
  /** Ombre portée : couleur, flou 0 – 1, décalages -1 … 1. Absents = ombre d'origine (`shadow`). */
  shadowColor?: string;
  shadowBlur?: number;
  shadowX?: number;
  shadowY?: number;
  /** Lueur néon autour des lettres (couleur). */
  glow?: string;
  /** Relief 3D 0 – 1 : épaisseur de l'extrusion derrière les lettres. */
  depth?: number;
  depthColor?: string;
  /** Espacement des lettres, en fraction de la taille (-0.05 … 0.5). */
  spacing?: number;
  /** Couleur de la bande de fond (`background`). */
  bgColor?: string;
}

interface Styled extends TextStyle { kind: "texte" | "sous-titre" | "sticker"; color: string; outline?: boolean; shadow?: boolean; background?: boolean }
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const HEX = /^#?([0-9a-f]{6})$/i;
const rgbOf = (hex: string): [number, number, number] | null => {
  const m = HEX.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const hexOf = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("")}`;

/** Couleur assombrie (f < 1) ou éclaircie (f > 1) ; une couleur illisible est rendue telle quelle. */
export function shadeColor(hex: string, f: number): string {
  const c = rgbOf(hex);
  return c ? hexOf(c[0] * f, c[1] * f, c[2] * f) : hex;
}
/** Couleur dont la teinte a tourné de `deg` degrés (boucle « arc-en-ciel »). */
export function hueRotate(hex: string, deg: number): string {
  const c = rgbOf(hex);
  if (!c) return hex;
  const [r, g, b] = c.map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  // Une couleur sans teinte (blanc, gris, noir) reçoit une teinte vive pour que la boucle se voie.
  const s = d === 0 ? 0.9 : d / (1 - Math.abs(2 * l - 1));
  const light = d === 0 ? clamp(l, 0.45, 0.6) : l;
  let h = d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (((h * 60 + deg) % 360) + 360) % 360;
  const c2 = (1 - Math.abs(2 * light - 1)) * s, x = c2 * (1 - Math.abs(((h / 60) % 2) - 1)), m = light - c2 / 2;
  const [r2, g2, b2] = h < 60 ? [c2, x, 0] : h < 120 ? [x, c2, 0] : h < 180 ? [0, c2, x] : h < 240 ? [0, x, c2] : h < 300 ? [x, 0, c2] : [c2, 0, x];
  return hexOf((r2 + m) * 255, (g2 + m) * 255, (b2 + m) * 255);
}

export interface ResolvedText {
  fill: string;
  gradient: { to: string; angle: number } | null;
  stroke: { color: string; width: number } | null;
  shadow: { color: string; blur: number; x: number; y: number } | null;
  glow: string | null;
  /** Relief : nombre de copies décalées d'un pixel en diagonale, et leur couleur. */
  depth: { steps: number; color: string } | null;
  spacing: number;
  background: string | null;
}

/** Apparence réelle d'un texte de `size` pixels : réglages choisis, sinon l'apparence d'origine. */
export function resolveText(o: Styled, size: number): ResolvedText {
  const title = o.kind === "texte";
  const legacyOutline = o.outline ?? title;
  const width = o.strokeWidth !== undefined ? clamp(o.strokeWidth, 0, 1) * size * 0.28 : legacyOutline ? Math.max(3, size / 8) : 0;
  const custom = o.shadowColor !== undefined || o.shadowBlur !== undefined || o.shadowX !== undefined || o.shadowY !== undefined;
  const steps = o.depth ? Math.min(28, Math.round(clamp(o.depth, 0, 1) * size * 0.22)) : 0;
  return {
    fill: o.color,
    gradient: o.gradient?.to ? { to: o.gradient.to, angle: o.gradient.angle ?? 90 } : null,
    stroke: width > 0 ? { color: o.strokeColor ?? "rgba(0,0,0,0.8)", width } : null,
    shadow: o.shadow || custom ? {
      color: o.shadowColor ?? "rgba(0,0,0,0.75)", blur: o.shadowBlur !== undefined ? clamp(o.shadowBlur, 0, 1) * size * 0.6 : size / 5,
      x: clamp(o.shadowX ?? 0, -1, 1) * size * 0.3, y: o.shadowY !== undefined ? clamp(o.shadowY, -1, 1) * size * 0.3 : size / 12,
    } : null,
    glow: o.glow ?? null,
    depth: steps > 0 ? { steps, color: o.depthColor ?? shadeColor(o.color, 0.45) } : null,
    spacing: clamp(o.spacing ?? 0, -0.05, 0.5) * size,
    background: (o.background ?? !title) ? o.bgColor ?? "rgba(0,0,0,0.6)" : null,
  };
}

/** Extrémités du dégradé dans une boîte w × h centrée sur l'origine. */
export function gradientLine(angle: number, w: number, h: number): { x0: number; y0: number; x1: number; y1: number } {
  const a = (angle * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a);
  const half = (Math.abs(dx) * w + Math.abs(dy) * h) / 2;
  return { x0: -dx * half, y0: -dy * half, x1: dx * half, y1: dy * half };
}

/** Lettres d'une ligne posées une à une : position du centre de chaque lettre (ligne centrée sur 0) et largeur totale. */
export function layoutLetters(widths: readonly number[], spacing: number): { xs: number[]; total: number } {
  const total = widths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, widths.length - 1);
  let x = -total / 2;
  const xs = widths.map((w) => { const c = x + w / 2; x += w + spacing; return c; });
  return { xs, total };
}

/** Lettre `i` sur `n` pendant une apparition lettre à lettre à l'avancement p : opacité et taille (elle « saute » en arrivant). */
export function letterPop(i: number, n: number, p: number): { alpha: number; scale: number } {
  const q = clamp(p * (n + 1) - i, 0, 1);
  return { alpha: q, scale: q >= 1 ? 1 : 0.5 + 0.5 * q + 0.35 * Math.sin(Math.PI * q) };
}
/** Décalage vertical (fraction de la taille) de la lettre `i` dans la boucle « vague », `k` secondes après l'apparition. */
export function letterWave(i: number, k: number): number {
  return 0.22 * Math.sin(k * 5 - i * 0.6);
}
/** Scintillement d'une enseigne néon : presque toujours allumée, avec de brèves baisses. */
export function neonFlicker(k: number): number {
  const slow = 0.92 + 0.08 * Math.sin(k * 9);
  const cut = Math.sin(k * 37) > 0.93 || Math.sin(k * 13.7 + 2) > 0.985 ? 0.45 : 1;
  return slow * cut;
}
