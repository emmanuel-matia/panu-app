/** Correction des couleurs du Studio PANU : courbes de tons (ombres, hautes lumières, teinte), netteté et vignetage.
 * Les règles sont pures ; `gradeFilter` (navigateur) les traduit en filtre appliqué par le canvas du moteur,
 * donc identique à l'aperçu et à l'export, sans traitement pixel par pixel en JavaScript. */

export interface Grade {
  /** Teinte -1 (vert) … 1 (magenta) (absente = 0). */
  tint?: number;
  /** Ombres -1 (plus denses) … 1 (débouchées) (absentes = 0). */
  shadows?: number;
  /** Hautes lumières -1 (retenues) … 1 (plus claires) (absentes = 0). */
  highlights?: number;
  /** Netteté 0 – 1 (absente = 0). */
  sharpness?: number;
  /** Vignetage 0 – 1 : assombrit les bords (absent = 0). */
  vignette?: number;
}
export const GRADE_RANGES: Record<keyof Grade, { min: number; max: number; label: string }> = {
  tint: { min: -1, max: 1, label: "Teinte" }, shadows: { min: -1, max: 1, label: "Ombres" }, highlights: { min: -1, max: 1, label: "Hautes lumières" },
  sharpness: { min: 0, max: 1, label: "Netteté" }, vignette: { min: 0, max: 1, label: "Vignetage" },
};
const val = (g: Grade, k: keyof Grade) => {
  const v = g[k];
  return typeof v === "number" && Number.isFinite(v) ? Math.min(GRADE_RANGES[k].max, Math.max(GRADE_RANGES[k].min, v)) : 0;
};

/** Valeur de sortie (0…1) d'un ton d'entrée x pour un canal : les ombres agissent sur les tons sombres, les hautes lumières sur les tons clairs,
 * le noir et le blanc purs ne bougent pas, et la courbe reste toujours croissante. */
export function toneValue(x: number, g: Grade, channel: "r" | "g" | "b"): number {
  const t = val(g, "tint");
  const gain = channel === "g" ? 1 - 0.14 * t : 1 + 0.14 * t;
  const y = x + val(g, "shadows") * x * (1 - x) ** 2 + val(g, "highlights") * x * x * (1 - x);
  return Math.min(1, Math.max(0, y * gain));
}
export const CURVE_POINTS = 17;
/** Table d'un canal (17 valeurs régulièrement espacées). */
export function toneTable(g: Grade, channel: "r" | "g" | "b"): number[] {
  return Array.from({ length: CURVE_POINTS }, (_, i) => Number(toneValue(i / (CURVE_POINTS - 1), g, channel).toFixed(4)));
}
export const needsCurve = (g: Grade) => val(g, "tint") !== 0 || val(g, "shadows") !== 0 || val(g, "highlights") !== 0;
export const needsSharpen = (g: Grade) => val(g, "sharpness") > 0;

/** Noyau 3 × 3 de netteté : sa somme vaut 1, donc la luminosité ne change pas. */
export function sharpenKernel(amount: number): number[] {
  const a = Math.min(1, Math.max(0, amount)) * 1.1;
  return [0, -a, 0, -a, 1 + 4 * a, -a, 0, -a, 0].map((v) => Number(v.toFixed(3)));
}
/** Applique un noyau 3 × 3 à un tampon RGBA (bords recopiés) — sert de référence aux tests. */
export function convolve(data: Uint8ClampedArray, w: number, h: number, kernel: readonly number[]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(data.length);
  const px = (x: number, y: number, c: number) => data[(Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4 + c]!;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 3; c++) {
        let s = 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += px(x + i, y + j, c) * kernel[(j + 1) * 3 + (i + 1)]!;
        out[(y * w + x) * 4 + c] = s;
      }
      out[(y * w + x) * 4 + 3] = data[(y * w + x) * 4 + 3]!;
    }
  }
  return out;
}

/** Opacité du vignetage à la distance d du centre (0 = centre, 1 = coin). */
export function vignetteAlpha(d: number, amount: number): number {
  const a = Math.min(1, Math.max(0, amount));
  const p = Math.min(1, Math.max(0, (d - 0.35) / 0.65));
  return 0.85 * a * p * p;
}

/** Signature des réglages qui passent par le filtre (clé de cache) ; chaîne vide quand aucun n'est actif. */
export function gradeKey(g: Grade): string {
  if (!needsCurve(g) && !needsSharpen(g)) return "";
  const n = (k: keyof Grade) => Math.round(val(g, k) * 50);
  return `t${n("tint")}s${n("shadows")}h${n("highlights")}n${n("sharpness")}`.replace(/-/g, "m");
}
/** Contenu du filtre SVG (courbes puis netteté). */
export function gradeMarkup(g: Grade): string {
  const parts: string[] = [];
  if (needsCurve(g)) {
    const fn = (tag: string, ch: "r" | "g" | "b") => `<feFunc${tag} type="table" tableValues="${toneTable(g, ch).join(" ")}"/>`;
    parts.push(`<feComponentTransfer>${fn("R", "r")}${fn("G", "g")}${fn("B", "b")}</feComponentTransfer>`);
  }
  if (needsSharpen(g)) parts.push(`<feConvolveMatrix order="3" preserveAlpha="true" edgeMode="duplicate" kernelMatrix="${sharpenKernel(val(g, "sharpness")).join(" ")}"/>`);
  return parts.join("");
}

/* ---------- Navigateur ---------- */

const NS = "http://www.w3.org/2000/svg";
const made: string[] = [];
let holder: SVGSVGElement | null = null;
let works: boolean | null = null;

function host(): SVGSVGElement {
  if (!holder || !holder.isConnected) {
    holder = document.createElementNS(NS, "svg");
    holder.setAttribute("width", "0");
    holder.setAttribute("height", "0");
    holder.setAttribute("aria-hidden", "true");
    holder.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
    document.body.appendChild(holder);
    made.length = 0;
  }
  return holder;
}
function ensure(id: string, markup: string): void {
  const svg = host();
  if (made.includes(id)) return;
  const f = document.createElementNS(NS, "filter");
  f.setAttribute("id", id);
  f.setAttribute("color-interpolation-filters", "sRGB");
  f.setAttribute("x", "0"); f.setAttribute("y", "0"); f.setAttribute("width", "100%"); f.setAttribute("height", "100%");
  f.innerHTML = markup;
  svg.appendChild(f);
  made.push(id);
  // Un curseur glissé crée beaucoup de réglages : seuls les plus récents restent dans la page.
  while (made.length > 40) svg.querySelector(`#${made.shift()!}`)?.remove();
}

/** Vrai si le canvas de ce navigateur applique les filtres de courbes (vérifié une fois sur un pixel). */
export function gradeSupported(): boolean {
  if (works !== null) return works;
  if (typeof document === "undefined") return false;
  try {
    ensure("panu-grade-test", `<feComponentTransfer><feFuncR type="table" tableValues="1 0"/><feFuncG type="table" tableValues="1 0"/><feFuncB type="table" tableValues="1 0"/></feComponentTransfer>`);
    const c = document.createElement("canvas");
    c.width = c.height = 4;
    const cx = c.getContext("2d", { willReadFrequently: true })!;
    cx.filter = "url(#panu-grade-test)";
    cx.fillStyle = "#fff";
    cx.fillRect(0, 0, 4, 4);
    works = cx.getImageData(1, 1, 1, 1).data[0]! < 40;
  } catch {
    works = false;
  }
  return works;
}

/** Filtre canvas (« url(#…) ») des courbes et de la netteté ; chaîne vide si rien à appliquer ou si le navigateur ne le permet pas. */
export function gradeFilter(g: Grade): string {
  const key = gradeKey(g);
  if (!key || !gradeSupported()) return "";
  const id = `panu-grade-${key}`;
  ensure(id, gradeMarkup(g));
  return `url(#${id})`;
}

/** Courbes appliquées directement aux pixels (solution de repli quand les filtres SVG du canvas ne sont pas disponibles). */
export function tonePixels(data: Uint8ClampedArray, g: Grade): void {
  const tables = (["r", "g", "b"] as const).map((ch) => Array.from({ length: 256 }, (_, i) => Math.round(toneValue(i / 255, g, ch) * 255)));
  for (let i = 0; i < data.length; i += 4) {
    data[i] = tables[0]![data[i]!]!;
    data[i + 1] = tables[1]![data[i + 1]!]!;
    data[i + 2] = tables[2]![data[i + 2]!]!;
  }
}

let fallbackCanvas: HTMLCanvasElement | null = null;
/** Source corrigée par pixels, seulement sur les navigateurs sans filtres SVG. Taille plafonnée pour éviter de bloquer les téléphones modestes.
 * Renvoie null quand le filtre natif est disponible ou qu'il n'y a rien à corriger. */
export function gradeFallback(src: { el: CanvasImageSource; w: number; h: number }, g: Grade, maxSide = 320): { el: CanvasImageSource; w: number; h: number } | null {
  if ((!needsCurve(g) && !needsSharpen(g)) || gradeSupported()) return null;
  fallbackCanvas ??= document.createElement("canvas");
  const scale = Math.min(1, maxSide / Math.max(src.w, src.h)), w = Math.max(2, Math.round(src.w * scale)), h = Math.max(2, Math.round(src.h * scale));
  if (fallbackCanvas.width !== w || fallbackCanvas.height !== h) { fallbackCanvas.width = w; fallbackCanvas.height = h; }
  const cx = fallbackCanvas.getContext("2d", { willReadFrequently: true })!;
  cx.clearRect(0, 0, w, h);
  cx.drawImage(src.el, 0, 0, w, h);
  const image = cx.getImageData(0, 0, w, h);
  if (needsCurve(g)) tonePixels(image.data, g);
  if (needsSharpen(g)) image.data.set(convolve(image.data, w, h, sharpenKernel(val(g, "sharpness"))));
  cx.putImageData(image, 0, 0);
  return { el: fallbackCanvas, w, h };
}
