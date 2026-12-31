/** PANU Effect Engine, phase 1B : règles pures (aucune dépendance navigateur) de la vitesse progressive, de la stabilisation,
 * du suivi d'objet, des masques dessinés, de la distorsion, de la parallaxe et de la synchronisation au rythme. */

// ───────────────────────── Vitesse progressive (speed ramp) ─────────────────────────

/** Point de la courbe de vitesse : `t` en secondes dans le fichier source, `v` = vitesse à cet instant. */
export interface SpeedPoint { t: number; v: number }
export const RAMP_MIN = 0.1;
export const RAMP_MAX = 4;
export const RAMP_MAX_POINTS = 12;
const clampV = (v: number) => Math.min(RAMP_MAX, Math.max(RAMP_MIN, v));

/** Vitesse à l'instant source `s` : interpolation linéaire entre les points, constante avant le premier et après le dernier. */
export function speedAt(ramp: readonly SpeedPoint[], s: number): number {
  const first = ramp[0];
  if (!first) return 1;
  if (s <= first.t) return clampV(first.v);
  for (let i = 1; i < ramp.length; i++) {
    const a = ramp[i - 1]!, b = ramp[i]!;
    if (s <= b.t) return clampV(a.v + ((b.v - a.v) * (s - a.t)) / Math.max(1e-6, b.t - a.t));
  }
  return clampV(ramp[ramp.length - 1]!.v);
}

/** Morceaux [a, b] de vitesse linéaire couvrant [start, end]. */
function pieces(ramp: readonly SpeedPoint[], start: number, end: number): { a: number; b: number; va: number; vb: number }[] {
  const cuts = [start, ...ramp.map((p) => p.t).filter((t) => t > start && t < end), end];
  const out: { a: number; b: number; va: number; vb: number }[] = [];
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1]!, b = cuts[i]!;
    if (b > a) out.push({ a, b, va: speedAt(ramp, a), vb: speedAt(ramp, b) });
  }
  return out;
}
/** Durée de timeline d'un morceau de vitesse linéaire (intégrale exacte de ds / v). */
function pieceTime(ds: number, va: number, vb: number): number {
  return Math.abs(vb - va) < 1e-6 ? ds / va : (ds * Math.log(vb / va)) / (vb - va);
}

/** Durée sur la timeline de l'extrait [start, end] lu avec la courbe. */
export function rampLength(ramp: readonly SpeedPoint[], start: number, end: number): number {
  return pieces(ramp, start, end).reduce((sum, p) => sum + pieceTime(p.b - p.a, p.va, p.vb), 0);
}

/** Instant source atteint après `local` secondes de timeline depuis `start`. */
export function rampSource(ramp: readonly SpeedPoint[], start: number, end: number, local: number): number {
  let left = Math.max(0, local);
  for (const p of pieces(ramp, start, end)) {
    const ds = p.b - p.a;
    const time = pieceTime(ds, p.va, p.vb);
    if (left <= time) {
      const k = (p.vb - p.va) / ds;
      return Math.abs(k) < 1e-6 ? p.a + left * p.va : p.a + (p.va * (Math.exp(k * left) - 1)) / k;
    }
    left -= time;
  }
  return end;
}

export const RAMP_PRESETS: { id: string; label: string; detail: string; pts: [number, number][] }[] = [
  { id: "heros", label: "Héros", detail: "Rapide, ralenti au milieu, rapide", pts: [[0, 2], [0.35, 2], [0.45, 0.35], [0.6, 0.35], [0.7, 2], [1, 2]] },
  { id: "ralenti", label: "Ralenti progressif", detail: "De la vitesse normale au ralenti", pts: [[0, 1], [0.3, 1], [1, 0.3]] },
  { id: "acceleration", label: "Accélération progressive", detail: "Du ralenti à l'accéléré", pts: [[0, 0.4], [0.5, 1], [1, 3]] },
  { id: "balle", label: "Temps suspendu", detail: "Normal, très lent, normal", pts: [[0, 1], [0.4, 1], [0.5, 0.2], [0.6, 0.2], [0.7, 1], [1, 1]] },
  { id: "montage", label: "Montage", detail: "Lent, rapide, lent, rapide", pts: [[0, 0.5], [0.25, 0.5], [0.3, 2.5], [0.5, 2.5], [0.55, 0.5], [0.75, 0.5], [0.8, 2.5], [1, 2.5]] },
  { id: "flash", label: "Entrée éclair", detail: "Très rapide puis normal", pts: [[0, 4], [0.3, 4], [0.5, 1], [1, 1]] },
];

/** Courbe d'un préréglage, étendue sur l'extrait [start, end] du fichier. */
export function rampPreset(id: string, start: number, end: number): SpeedPoint[] {
  const preset = RAMP_PRESETS.find((p) => p.id === id);
  if (!preset) return [];
  return preset.pts.map(([p, v]) => ({ t: start + p * (end - start), v }));
}

export function sortRamp(ramp: readonly SpeedPoint[]): SpeedPoint[] {
  return [...ramp].sort((a, b) => a.t - b.t).slice(0, RAMP_MAX_POINTS).map((p) => ({ t: p.t, v: clampV(p.v) }));
}

/** Relit une courbe enregistrée ; les points invalides sont écartés. */
export function cleanRamp(raw: unknown): SpeedPoint[] {
  if (!Array.isArray(raw)) return [];
  const out: SpeedPoint[] = [];
  for (const r of raw as unknown[]) {
    const p = r as Partial<SpeedPoint> | null;
    if (p && typeof p.t === "number" && typeof p.v === "number" && Number.isFinite(p.t) && Number.isFinite(p.v)) out.push({ t: p.t, v: p.v });
  }
  return sortRamp(out);
}

// ───────────────────────── Stabilisation ─────────────────────────

/** Profils de luminosité moyenne par colonne et par ligne d'une image en niveaux de gris. */
export function profiles(gray: ArrayLike<number>, w: number, h: number): { cols: Float32Array; rows: Float32Array } {
  const cols = new Float32Array(w), rows = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = gray[y * w + x] ?? 0;
      cols[x] = cols[x]! + v;
      rows[y] = rows[y]! + v;
    }
  }
  for (let x = 0; x < w; x++) cols[x] = cols[x]! / h;
  for (let y = 0; y < h; y++) rows[y] = rows[y]! / w;
  return { cols, rows };
}

/** Décalage (en échantillons, au sous-pixel) qui superpose au mieux le profil `b` au profil `a` : b[i + d] ≈ a[i]. */
export function profileShift(a: Float32Array, b: Float32Array, range: number): number {
  const n = Math.min(a.length, b.length);
  const cost = (d: number) => {
    let sum = 0, count = 0;
    for (let i = Math.max(0, -d); i < Math.min(n, n - d); i++) { sum += Math.abs(a[i]! - b[i + d]!); count++; }
    return count ? sum / count : Infinity;
  };
  let best = 0, bestCost = Infinity;
  const costs = new Map<number, number>();
  for (let d = -range; d <= range; d++) {
    const c = cost(d);
    costs.set(d, c);
    if (c < bestCost) { bestCost = c; best = d; }
  }
  const l = costs.get(best - 1), r = costs.get(best + 1);
  if (l === undefined || r === undefined) return best;
  const den = l - 2 * bestCost + r;
  return den > 1e-9 ? best + (0.5 * (l - r)) / den : best;
}

/** Moyenne glissante (deux passes) d'une trajectoire ; `radius` en nombre d'échantillons. */
export function smoothPath(path: readonly (readonly [number, number])[], radius: number): [number, number][] {
  let cur = path.map((p) => [p[0], p[1]] as [number, number]);
  const r = Math.max(0, Math.round(radius));
  if (!r) return cur;
  for (let pass = 0; pass < 2; pass++) {
    const next: [number, number][] = [];
    for (let i = 0; i < cur.length; i++) {
      let x = 0, y = 0, n = 0;
      for (let j = Math.max(0, i - r); j <= Math.min(cur.length - 1, i + r); j++) { x += cur[j]![0]; y += cur[j]![1]; n++; }
      next.push([x / n, y / n]);
    }
    cur = next;
  }
  return cur;
}

export type StabLevel = "leger" | "moyen" | "fort";
export const STAB_LEVELS: Record<StabLevel, { label: string; seconds: number; margin: number }> = {
  leger: { label: "Léger", seconds: 0.35, margin: 0.04 },
  moyen: { label: "Moyen", seconds: 0.8, margin: 0.08 },
  fort: { label: "Fort", seconds: 1.6, margin: 0.13 },
};

/** Stabilisation d'une séquence : trajectoire mesurée de l'image (fractions de sa largeur / hauteur), un point tous les `step` s depuis `from`. */
export interface Stab {
  level: StabLevel;
  /** Intensité 0 – 1 de la correction. */
  amount: number;
  from: number;
  step: number;
  path: [number, number][];
  /** Instants des images réellement analysées (MediaTime) ; absents = relevés réguliers des anciens projets. */
  times?: number[];
}

const fixes = new WeakMap<readonly [number, number][], Map<string, { fix: [number, number][]; zoom: number }>>();

/** Corrections image par image et recadrage (zoom) qui cache les bords découverts. */
export function stabFix(st: Stab): { fix: [number, number][]; zoom: number } {
  const key = `${st.level}|${st.amount}|${st.step}`;
  let cache = fixes.get(st.path);
  if (!cache) { cache = new Map(); fixes.set(st.path, cache); }
  const known = cache.get(key);
  if (known) return known;
  const level = STAB_LEVELS[st.level];
  const smooth = smoothPath(st.path, level.seconds / Math.max(0.005, st.step));
  const k = Math.min(1, Math.max(0, st.amount));
  let worst = 0;
  const fix = st.path.map((p, i): [number, number] => {
    const s = smooth[i]!;
    const dx = Math.min(level.margin, Math.max(-level.margin, (s[0] - p[0]) * k));
    const dy = Math.min(level.margin, Math.max(-level.margin, (s[1] - p[1]) * k));
    worst = Math.max(worst, Math.abs(dx), Math.abs(dy));
    return [dx, dy];
  });
  const out = { fix, zoom: 1 + 2 * worst };
  cache.set(key, out);
  return out;
}

/** Correction à appliquer à l'instant source `s` : décalage (fractions de l'image) et zoom de recadrage. */
export function stabOffset(st: Stab, s: number): { dx: number; dy: number; zoom: number } {
  const { fix, zoom } = stabFix(st);
  if (!fix.length) return { dx: 0, dy: 0, zoom: 1 };
  if (st.times?.length === fix.length) {
    // Une mesure correspond à une image décodée, pas à l'instant demandé par seek (qui peut tomber de part et d'autre d'une frontière).
    // À chaque image présentée, on prend le relevé de la même image, et non celui de sa voisine.
    let lo = 0, hi = st.times.length - 1;
    while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (st.times[mid]! <= s + 0.002) lo = mid; else hi = mid - 1; }
    const p = fix[lo]!;
    return { dx: p[0], dy: p[1], zoom };
  }
  const f = Math.min(fix.length - 1, Math.max(0, (s - st.from) / st.step));
  // Mesure image par image : chaque image garde sa propre correction (une image vidéo ne se déplace pas entre deux relevés).
  // Mesure plus espacée (longues vidéos) : la correction glisse d'un relevé au suivant.
  if (st.step <= 1 / 24) {
    const near = fix[Math.min(fix.length - 1, Math.floor(f + 0.5 + 1e-3))]!;
    return { dx: near[0], dy: near[1], zoom };
  }
  const i = Math.floor(f), j = Math.min(fix.length - 1, i + 1), p = f - i;
  const a = fix[i]!, b = fix[j]!;
  return { dx: a[0] + (b[0] - a[0]) * p, dy: a[1] + (b[1] - a[1]) * p, zoom };
}

/** Tremblement moyen d'une trajectoire : écart moyen à sa version lissée (fraction de l'image). */
export function shakeAmount(path: readonly (readonly [number, number])[], radius: number): number {
  const smooth = smoothPath(path, radius);
  let sum = 0;
  path.forEach((p, i) => { sum += Math.hypot(p[0] - smooth[i]![0], p[1] - smooth[i]![1]); });
  return path.length ? sum / path.length : 0;
}

export function cleanStab(raw: unknown): Stab | null {
  const s = raw as Partial<Stab> | null;
  if (!s || !Array.isArray(s.path) || typeof s.step !== "number" || s.step <= 0 || typeof s.from !== "number") return null;
  const path = s.path.filter((p): p is [number, number] => Array.isArray(p) && typeof p[0] === "number" && typeof p[1] === "number");
  if (path.length < 2) return null;
  const times = s.times?.length === path.length && s.times.every((v, i, arr) => Number.isFinite(v) && (i === 0 || v >= arr[i - 1]!)) ? s.times : null;
  return { level: s.level && s.level in STAB_LEVELS ? s.level : "moyen", amount: typeof s.amount === "number" ? s.amount : 1, from: s.from, step: s.step, path, ...(times ? { times } : {}) };
}

// ───────────────────────── Suivi d'objet ─────────────────────────

/** Cherche le motif `tpl` (tw × th) dans l'image en niveaux de gris autour de (cx, cy) ; renvoie le centre trouvé et l'écart moyen par pixel. */
export function matchPatch(
  frame: ArrayLike<number>, w: number, h: number, tpl: ArrayLike<number>, tw: number, th: number, cx: number, cy: number, range: number,
): { x: number; y: number; score: number } {
  let tplMean = 0;
  for (let i = 0; i < tw * th; i++) tplMean += tpl[i] ?? 0;
  tplMean /= tw * th;
  let best = { x: cx, y: cy, score: Infinity };
  const x0 = Math.round(cx - tw / 2), y0 = Math.round(cy - th / 2);
  for (let dy = -range; dy <= range; dy++) {
    for (let dx = -range; dx <= range; dx++) {
      const ox = x0 + dx, oy = y0 + dy;
      if (ox < 0 || oy < 0 || ox + tw > w || oy + th > h) continue;
      let mean = 0;
      for (let y = 0; y < th; y += 2) for (let x = 0; x < tw; x += 2) mean += frame[(oy + y) * w + ox + x] ?? 0;
      mean /= Math.ceil(th / 2) * Math.ceil(tw / 2);
      let sum = 0;
      for (let y = 0; y < th && sum < best.score * tw * th; y++) {
        for (let x = 0; x < tw; x++) sum += Math.abs((frame[(oy + y) * w + ox + x] ?? 0) - mean - ((tpl[y * tw + x] ?? 0) - tplMean));
      }
      // Léger avantage aux positions proches : évite de sauter vers un motif semblable plus loin.
      const score = sum / (tw * th) + 0.02 * Math.hypot(dx, dy);
      if (score < best.score) best = { x: ox + tw / 2, y: oy + th / 2, score };
    }
  }
  return best;
}

/** Trajectoire d'un objet suivi dans une séquence : centre (fractions de l'image source), un point tous les `step` s depuis `from`. */
export interface ObjectTrack {
  id: string;
  name: string;
  from: number;
  step: number;
  pts: [number, number][];
}
export const MAX_OBJECT_TRACKS = 4;

/** Centre de l'objet à l'instant source `s` ; null hors de la partie suivie. */
export function trackPoint(tr: ObjectTrack, s: number): { u: number; v: number } | null {
  const f = (s - tr.from) / tr.step;
  if (!tr.pts.length || f < -0.5 || f > tr.pts.length - 0.5) return null;
  const c = Math.min(tr.pts.length - 1, Math.max(0, f));
  const i = Math.floor(c), j = Math.min(tr.pts.length - 1, i + 1), p = c - i;
  const a = tr.pts[i]!, b = tr.pts[j]!;
  return { u: a[0] + (b[0] - a[0]) * p, v: a[1] + (b[1] - a[1]) * p };
}

export function cleanTracks(raw: unknown): ObjectTrack[] {
  if (!Array.isArray(raw)) return [];
  const out: ObjectTrack[] = [];
  for (const r of raw as unknown[]) {
    const t = r as Partial<ObjectTrack> | null;
    if (!t || typeof t.id !== "string" || typeof t.from !== "number" || typeof t.step !== "number" || t.step <= 0 || !Array.isArray(t.pts)) continue;
    const pts = t.pts.filter((p): p is [number, number] => Array.isArray(p) && typeof p[0] === "number" && typeof p[1] === "number");
    if (pts.length) out.push({ id: t.id, name: typeof t.name === "string" ? t.name : "Objet", from: t.from, step: t.step, pts });
  }
  return out.slice(0, MAX_OBJECT_TRACKS);
}

/** Cible suivie par un texte, un sticker ou un calque : l'élément reste accroché à elle et n'est visible que lorsqu'elle l'est. */
export type Follow =
  | { type: "objet"; clip: string; track: string }
  | { type: "main"; point?: "index" | "paume" }
  | { type: "visage" };

export function cleanFollow(raw: unknown): Follow | null {
  const f = raw as { type?: unknown; clip?: unknown; track?: unknown; point?: unknown } | null;
  if (!f) return null;
  if (f.type === "objet" && typeof f.clip === "string" && typeof f.track === "string") return { type: "objet", clip: f.clip, track: f.track };
  if (f.type === "main") return f.point === "paume" ? { type: "main", point: "paume" } : { type: "main" };
  if (f.type === "visage") return { type: "visage" };
  return null;
}

/** Point suivi d'une main à partir de ses 21 repères (fractions de l'image) : bout de l'index ou centre de la paume. */
export function handPoint(lm: readonly { x: number; y: number }[], point: "index" | "paume" = "index"): { x: number; y: number } | null {
  if (point === "index") { const p = lm[8]; return p ? { x: p.x, y: p.y } : null; }
  const a = lm[0], b = lm[5], c = lm[17];
  return a && b && c ? { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3 } : null;
}

// ───────────────────────── Masques dessinés ─────────────────────────

/** Masque tracé à la main sur un calque : contour fermé en fractions de la boîte du calque. */
export interface DrawnMask {
  pts: [number, number][];
  /** Vrai : la zone tracée est cachée au lieu d'être la seule visible. */
  invert?: boolean;
  /** Bord progressif 0 – 1. */
  feather?: number;
  x?: number;
  y?: number;
  scale?: number;
  /** État du masque à la fin du calque : le masque glisse de son état de départ à celui-ci. */
  to?: { x: number; y: number; scale: number };
}
export const MASK_MAX_POINTS = 64;

function segDist(p: readonly [number, number], a: readonly [number, number], b: readonly [number, number]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const k = len ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
  return Math.hypot(p[0] - a[0] - k * dx, p[1] - a[1] - k * dy);
}

/** Simplifie un tracé (Ramer-Douglas-Peucker) jusqu'à tenir dans `max` points. */
export function simplifyPath(pts: readonly (readonly [number, number])[], tolerance = 0.006, max = MASK_MAX_POINTS): [number, number][] {
  const run = (tol: number): [number, number][] => {
    if (pts.length < 3) return pts.map((p) => [p[0], p[1]]);
    const keep = new Uint8Array(pts.length);
    keep[0] = 1; keep[pts.length - 1] = 1;
    const stack: [number, number][] = [[0, pts.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop()!;
      let far = -1, worst = tol;
      for (let i = a + 1; i < b; i++) {
        const d = segDist(pts[i]!, pts[a]!, pts[b]!);
        if (d > worst) { worst = d; far = i; }
      }
      if (far > 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
    }
    return pts.filter((_, i) => keep[i]).map((p) => [p[0], p[1]]);
  };
  let tol = tolerance;
  let out = run(tol);
  while (out.length > max && tol < 0.5) { tol *= 1.6; out = run(tol); }
  return out;
}

/** Arrondit un contour fermé (une passe de Chaikin). */
export function smoothClosed(pts: readonly (readonly [number, number])[]): [number, number][] {
  if (pts.length < 3) return pts.map((p) => [p[0], p[1]]);
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
  }
  return out;
}

/** Contour du masque à l'avancement `p` (0 – 1) du calque : taille et position appliquées, animation comprise. */
export function maskState(m: DrawnMask, p: number): { x: number; y: number; scale: number; cx: number; cy: number } {
  const q = Math.min(1, Math.max(0, p));
  const e = q * q * (3 - 2 * q);
  const x0 = m.x ?? 0, y0 = m.y ?? 0, s0 = m.scale ?? 1;
  let cx = 0, cy = 0;
  for (const pt of m.pts) { cx += pt[0]; cy += pt[1]; }
  return {
    x: m.to ? x0 + (m.to.x - x0) * e : x0, y: m.to ? y0 + (m.to.y - y0) * e : y0, scale: m.to ? s0 + (m.to.scale - s0) * e : s0,
    cx: cx / (m.pts.length || 1), cy: cy / (m.pts.length || 1),
  };
}
export function maskAt(m: DrawnMask, p: number): [number, number][] {
  const st = maskState(m, p);
  return m.pts.map((pt) => [st.cx + (pt[0] - st.cx) * st.scale + st.x, st.cy + (pt[1] - st.cy) * st.scale + st.y]);
}
/** Point du tracé d'origine correspondant au point affiché `shown` à l'avancement `p` (inverse de `maskAt`). */
export function maskRaw(m: DrawnMask, p: number, shown: readonly [number, number]): [number, number] {
  const st = maskState(m, p);
  const s = Math.max(0.05, st.scale);
  return [st.cx + (shown[0] - st.x - st.cx) / s, st.cy + (shown[1] - st.y - st.cy) / s];
}

/** Le point (x, y) est-il dans le contour fermé ? */
export function insidePath(pts: readonly (readonly [number, number])[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]!, b = pts[j]!;
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

export function cleanMask(raw: unknown): DrawnMask | null {
  const m = raw as Partial<DrawnMask> | null;
  if (!m || !Array.isArray(m.pts)) return null;
  const pts = m.pts.filter((p): p is [number, number] => Array.isArray(p) && typeof p[0] === "number" && typeof p[1] === "number").slice(0, MASK_MAX_POINTS * 2);
  if (pts.length < 3) return null;
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  const to = m.to && typeof m.to === "object" ? { x: num(m.to.x, 0), y: num(m.to.y, 0), scale: num(m.to.scale, 1) } : null;
  return {
    pts, ...(m.invert ? { invert: true } : {}), ...(m.feather ? { feather: num(m.feather, 0) } : {}),
    ...(m.x ? { x: num(m.x, 0) } : {}), ...(m.y ? { y: num(m.y, 0) } : {}), ...(m.scale !== undefined ? { scale: num(m.scale, 1) } : {}), ...(to ? { to } : {}),
  };
}

// ───────────────────────── Flou de mouvement et distorsion ─────────────────────────

export type BlurMode = "directionnel" | "zoom" | "dynamique";
export const BLUR_LABELS: Record<BlurMode, { label: string; detail: string }> = {
  directionnel: { label: "Directionnel", detail: "Filé dans une direction réglable." },
  zoom: { label: "Radial", detail: "Filé vers le centre, comme un zoom rapide." },
  dynamique: { label: "Dynamique", detail: "Traînée des images précédentes : seul ce qui bouge devient flou. Visible pendant la lecture." },
};
export interface MotionBlur { mode: BlurMode; amount: number; /** Direction en degrés (mode directionnel). */ angle: number }

/** Décalages (fractions de la largeur) des copies superposées d'un flou directionnel. */
export function blurTaps(amount: number, angle: number, count: number): [number, number][] {
  const len = Math.min(1, Math.max(0, amount)) * 0.07;
  const a = (angle * Math.PI) / 180;
  const out: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    const k = count > 1 ? i / (count - 1) - 0.5 : 0;
    out.push([Math.cos(a) * len * k, Math.sin(a) * len * k]);
  }
  return out;
}

export type DistortType = "vague" | "ondulation" | "tourbillon" | "bombe" | "pincement" | "verre";
export const DISTORT_LABELS: Record<DistortType, { label: string; animated: boolean }> = {
  vague: { label: "Vagues", animated: true },
  ondulation: { label: "Ondes concentriques", animated: true },
  tourbillon: { label: "Tourbillon", animated: false },
  bombe: { label: "Bombé (œil de poisson)", animated: false },
  pincement: { label: "Pincement", animated: false },
  verre: { label: "Verre cannelé", animated: false },
};
export interface Distort { type: DistortType; amount: number; /** Vitesse de l'animation 0 – 2 (effets animés). */ speed?: number }

/** Table de déformation : pour chaque pixel d'arrivée, rang du pixel source. `phase` anime les effets animés. */
export function distortMap(type: DistortType, amount: number, w: number, h: number, phase = 0, out?: Int32Array): Int32Array {
  const map = out && out.length === w * h ? out : new Int32Array(w * h);
  const k = Math.min(1, Math.max(0, amount));
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  const rad = Math.min(w, h) / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sx = x, sy = y;
      const dx = x - cx, dy = y - cy;
      if (type === "vague") {
        sx = x + Math.sin(y / (rad * 0.16) + phase * 3) * k * rad * 0.09;
        sy = y + Math.sin(x / (rad * 0.22) + phase * 2.2) * k * rad * 0.05;
      } else if (type === "ondulation") {
        const d = Math.hypot(dx, dy) || 1;
        const push = Math.sin(d / (rad * 0.09) - phase * 5) * k * rad * 0.07 * Math.max(0, 1 - d / (rad * 2.4));
        sx = x + (dx / d) * push;
        sy = y + (dy / d) * push;
      } else if (type === "verre") {
        sx = x + Math.sin(x / (rad * 0.045)) * k * rad * 0.07;
      } else {
        const d = Math.hypot(dx, dy) / rad;
        if (d < 1) {
          if (type === "tourbillon") {
            const a = (1 - d) * (1 - d) * k * 3.2;
            const c = Math.cos(a), s = Math.sin(a);
            sx = cx + dx * c - dy * s;
            sy = cy + dx * s + dy * c;
          } else {
            // Bombé : le centre grossit ; pincement : il rétrécit.
            const f = type === "bombe" ? Math.pow(d, 1 + k * 0.9) / Math.max(1e-6, d) : Math.pow(d, 1 / (1 + k * 0.9)) / Math.max(1e-6, d);
            sx = cx + dx * f;
            sy = cy + dy * f;
          }
        }
      }
      const ix = sx < 0 ? 0 : sx > w - 1 ? w - 1 : Math.round(sx);
      const iy = sy < 0 ? 0 : sy > h - 1 ? h - 1 : Math.round(sy);
      map[y * w + x] = iy * w + ix;
    }
  }
  return map;
}

/** Recopie les pixels (32 bits) de `src` dans `dst` selon la table. */
export function remap(src: Uint32Array, dst: Uint32Array, map: Int32Array): void {
  for (let i = 0; i < map.length; i++) dst[i] = src[map[i]!]!;
}

// ───────────────────────── Parallaxe 3D ─────────────────────────

export type ParallaxMove = "orbite" | "travelling" | "vertical" | "avance" | "balancier";
export const PARALLAX_LABELS: Record<ParallaxMove, string> = {
  orbite: "Orbite", travelling: "Travelling latéral", vertical: "Montée", avance: "Avancée", balancier: "Balancier",
};
export interface Parallax { move: ParallaxMove; /** Profondeur 0 – 1. */ depth: number; /** Vitesse 0.3 – 2. */ speed: number }

/** Position de la caméra virtuelle : décalages -1 … 1 et avancée 0 … 1, à l'avancement `p` (0 – 1) de la photo après `t` secondes. */
export function parallaxCam(move: ParallaxMove, p: number, t: number, speed: number): { ox: number; oy: number; z: number } {
  const q = Math.min(1, Math.max(0, p));
  const a = t * speed * 1.4;
  if (move === "orbite") return { ox: Math.cos(a), oy: Math.sin(a) * 0.6, z: 0 };
  if (move === "balancier") return { ox: Math.sin(a), oy: 0, z: 0 };
  if (move === "travelling") return { ox: -1 + 2 * q, oy: 0, z: 0 };
  if (move === "vertical") return { ox: 0, oy: 1 - 2 * q, z: 0 };
  return { ox: 0, oy: 0, z: q };
}

/** Carte de profondeur (0 = loin, 1 = près) : la personne détectée est au premier plan, le sol se rapproche vers le bas de l'image.
 * Sans personne détectée (`person` null), la profondeur vient de la seule géométrie : bas et centre de l'image plus proches. */
export function buildDepth(person: ArrayLike<number> | null, w: number, h: number): Float32Array {
  let d = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const ground = Math.pow(y / Math.max(1, h - 1), 1.5);
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (person) {
        const m = Math.min(1, Math.max(0, ((person[i] ?? 0) - 0.3) / 0.4));
        d[i] = Math.max(0.35 * ground, m * (0.8 + 0.2 * ground));
      } else {
        const cx = (x / Math.max(1, w - 1) - 0.5) * 2;
        d[i] = 0.7 * ground + 0.3 * (1 - Math.min(1, Math.abs(cx)));
      }
    }
  }
  // Adoucit les frontières pour éviter les déchirures au bord du premier plan.
  const r = Math.max(1, Math.round(Math.min(w, h) / 45));
  for (let pass = 0; pass < 2; pass++) {
    const tmp = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      let sum = 0;
      for (let x = -r; x <= r; x++) sum += d[y * w + Math.min(w - 1, Math.max(0, x))]!;
      for (let x = 0; x < w; x++) {
        tmp[y * w + x] = sum / (2 * r + 1);
        sum += d[y * w + Math.min(w - 1, x + r + 1)]! - d[y * w + Math.max(0, x - r)]!;
      }
    }
    const next = new Float32Array(w * h);
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let y = -r; y <= r; y++) sum += tmp[Math.min(h - 1, Math.max(0, y)) * w + x]!;
      for (let y = 0; y < h; y++) {
        next[y * w + x] = sum / (2 * r + 1);
        sum += tmp[Math.min(h - 1, y + r + 1) * w + x]! - tmp[Math.max(0, y - r) * w + x]!;
      }
    }
    d = next;
  }
  return d;
}

/** Table de déplacement de la parallaxe : chaque plan se décale selon sa profondeur (pivot à mi-profondeur), les plans proches plus que les lointains. */
export function parallaxMap(depth: Float32Array, w: number, h: number, cam: { ox: number; oy: number; z: number }, amount: number, out?: Int32Array): Int32Array {
  const map = out && out.length === w * h ? out : new Int32Array(w * h);
  const k = Math.min(1, Math.max(0, amount));
  const shift = k * 0.05 * w;
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  // Léger agrandissement : les bords de la photo ne se découvrent pas pendant le mouvement.
  const base = 1 / (1 + k * 0.1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Le pixel d'arrivée prend la profondeur de l'endroit d'où il vient : deux corrections successives évitent
      // de dédoubler le bord du premier plan sur le fond.
      let near = depth[y * w + x]! - 0.5;
      let ix = x, iy = y;
      for (let pass = 0; pass < 3; pass++) {
        const zoom = base / (1 + cam.z * k * 0.5 * (0.4 + near));
        const sx = cx + (x - cx) * zoom - cam.ox * shift * near * 2;
        const sy = cy + (y - cy) * zoom - cam.oy * shift * near * 2;
        ix = sx < 0 ? 0 : sx > w - 1 ? w - 1 : Math.round(sx);
        iy = sy < 0 ? 0 : sy > h - 1 ? h - 1 : Math.round(sy);
        near = depth[iy * w + ix]! - 0.5;
      }
      map[y * w + x] = iy * w + ix;
    }
  }
  return map;
}

/** Parallaxe à deux plans (personne détourée devant, décor derrière) : décalage en pixels et échelle de chaque plan.
 * Au repos, les deux plans se superposent exactement ; quand la caméra bouge, le premier plan part à l'opposé du décor et plus vite. */
export function parallaxPlanes(cam: { ox: number; oy: number; z: number }, amount: number, w: number): {
  back: { dx: number; dy: number; scale: number }; front: { dx: number; dy: number; scale: number };
} {
  const k = Math.min(1, Math.max(0, amount));
  const shift = k * 0.03 * w;
  const base = 1 + k * 0.1;
  return {
    back: { dx: cam.ox * shift * 0.6, dy: cam.oy * shift * 0.6, scale: base * (1 + cam.z * k * 0.04) },
    front: { dx: 0 - cam.ox * shift, dy: 0 - cam.oy * shift, scale: base * (1 + cam.z * k * 0.2) },
  };
}

// ───────────────────────── Synchronisation au rythme ─────────────────────────

/** Battements d'un son (secondes) et tempo estimé ; `bpm` est null quand aucun rythme régulier ne ressort (les repères sont alors les attaques les plus nettes). */
export function detectBeats(samples: Float32Array, rate: number): { bpm: number | null; beats: number[] } {
  const hop = Math.max(64, Math.round(rate / 100));
  const n = Math.floor(samples.length / hop);
  if (n < 20) return { bpm: null, beats: [] };
  const energy = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let j = i * hop; j < (i + 1) * hop; j += 2) { const v = samples[j] ?? 0; sum += v * v; }
    energy[i] = Math.log(1 + 1000 * Math.sqrt(sum / (hop / 2)));
  }
  const onset = new Float32Array(n);
  let mean = 0;
  for (let i = 1; i < n; i++) { onset[i] = Math.max(0, energy[i]! - energy[i - 1]!); mean += onset[i]!; }
  mean /= n;
  if (mean <= 1e-6) return { bpm: null, beats: [] };
  const fps = rate / hop;
  // Tempo : décalage (60 – 180 battements par minute) où le son se ressemble le plus.
  let bestLag = 0, bestScore = 0, total = 0, count = 0;
  const scores: [number, number][] = [];
  for (let lag = Math.round((fps * 60) / 180); lag <= Math.round((fps * 60) / 60) && lag < n / 2; lag++) {
    let score = 0;
    for (let i = 0; i + lag < n; i++) score += onset[i]! * onset[i + lag]!;
    score /= n - lag;
    total += score; count++;
    scores.push([lag, score]);
    if (score > bestScore) { bestScore = score; bestLag = lag; }
  }
  // Un rythme se ressemble aussi tous les deux ou quatre temps : on retient le battement le plus serré presque aussi net que le meilleur.
  for (let k = 1; k < scores.length - 1; k++) {
    const [lag, score] = scores[k]!;
    if (lag >= bestLag) break;
    if (score >= bestScore * 0.75 && score >= scores[k - 1]![1] && score >= scores[k + 1]![1]) { bestLag = lag; bestScore = score; break; }
  }
  const peaks = (minGap: number, level: number): number[] => {
    const out: number[] = [];
    let last = -Infinity;
    for (let i = 1; i < n - 1; i++) {
      if (onset[i]! > level && onset[i]! >= onset[i - 1]! && onset[i]! >= onset[i + 1]! && i - last >= minGap) { out.push(i / fps); last = i; }
    }
    return out;
  };
  const regular = count > 0 && bestLag > 0 && bestScore > (total / count) * 1.6;
  if (!regular) return { bpm: null, beats: peaks(fps * 0.3, mean * 4) };
  // Phase : décalage de la grille qui tombe sur le plus d'attaques.
  let bestPhase = 0, phaseScore = -1;
  for (let ph = 0; ph < bestLag; ph++) {
    let score = 0;
    for (let i = ph; i < n; i += bestLag) score += onset[i]!;
    if (score > phaseScore) { phaseScore = score; bestPhase = ph; }
  }
  const beats: number[] = [];
  const slack = Math.max(1, Math.round(bestLag * 0.12));
  for (let i = bestPhase; i < n; i += bestLag) {
    let at = i, top = onset[i]!;
    for (let j = Math.max(0, i - slack); j <= Math.min(n - 1, i + slack); j++) if (onset[j]! > top) { top = onset[j]!; at = j; }
    beats.push(at / fps);
  }
  return { bpm: Math.round((60 * fps) / bestLag), beats };
}

export const MAX_MARKERS = 400;
export function cleanMarkers(raw: unknown, total = Infinity): number[] {
  if (!Array.isArray(raw)) return [];
  const list = (raw as unknown[]).filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= total);
  return [...new Set(list.map((v) => Math.round(v * 100) / 100))].sort((a, b) => a - b).slice(0, MAX_MARKERS);
}

/** Repère le plus proche de `t` ; null s'il n'y en a aucun à moins de `within` secondes. */
export function nearestMarker(markers: readonly number[], t: number, within = Infinity): number | null {
  let best: number | null = null;
  for (const m of markers) if (Math.abs(m - t) <= within && (best === null || Math.abs(m - t) < Math.abs(best - t))) best = m;
  return best;
}

/** Ajoute un repère à `t`, ou retire celui qui s'y trouve déjà (à 0,12 s près). */
export function toggleMarker(markers: readonly number[], t: number): number[] {
  const near = nearestMarker(markers, t, 0.12);
  return near !== null ? markers.filter((m) => m !== near) : cleanMarkers([...markers, t]);
}

/** Impulsion 1 → 0 après chaque repère (sert au zoom, au flash et aux battements des éléments). */
export function beatPulse(markers: readonly number[] | undefined, t: number): number {
  if (!markers?.length) return 0;
  let last = -Infinity;
  for (const m of markers) { if (m <= t) last = m; else break; }
  const age = t - last;
  return age >= 0 && age < 0.6 ? Math.exp(-age * 7) : 0;
}

export type BeatFxType = "zoom" | "flash" | "secousse";
export const BEAT_FX_LABELS: Record<BeatFxType, string> = { zoom: "Zoom", flash: "Flash", secousse: "Secousse" };
export interface BeatFx { type: BeatFxType; amount: number }

/** Finesse du rendu des effets par pixel selon l'appareil : côté le plus long du tampon et nombre de copies des flous. */
export function renderTier(cores: number | undefined, memory: number | undefined): { side: number; taps: number; modest: boolean } {
  const modest = (cores !== undefined && cores <= 4) || (memory !== undefined && memory <= 3);
  return modest ? { side: 540, taps: 5, modest } : { side: 960, taps: 9, modest };
}
