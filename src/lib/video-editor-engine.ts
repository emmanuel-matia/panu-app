/** Moteur de lecture et d'export du montage (navigateur uniquement) : canvas au format du projet + Web Audio. */
import { drawWatermark, panuLogo } from "./watermark";
import {
  clipEffectAmount, clipLength, clipLocal, clipSource, clipSpeedAt, clipVolumeAt, coverRect, elementPose, filterCss, fitRect, FONT_CSS, frameSize, exportBitrate, layerVolumeAt, locate, motionAt,
  pickRecorderMime, totalLength, trackClipAt, trackEnd, trackGain, transitionLength,
  type AudioTrack, type Clip, type Cover, type MediaLayer, type Overlay, type Project, type VoiceEffect,
} from "./editor-rules";
import { applyChroma, BLEND_OPS, coverCrop, maskPoints } from "./effect-engine";
import { activeFx, FX_BY_ID, fxAmountAt, fxNeeds } from "./fx-library";
import { gradeFallback, gradeFilter, vignetteAlpha } from "./color-grade";
import { gradientLine, hueRotate, layoutLetters, letterPop, letterWave, resolveText } from "./text-style";
import { dirVector, TRANSITION_BY_ID, transitionAmount, transitionDir } from "./transition-library";
import { drawTransition } from "./transition-render";
import { drawFx, type FxTrack } from "./fx-render";
import { fxTracker } from "./fx-tracker";
import {
  beatPulse, blurTaps, buildDepth, DISTORT_LABELS, distortMap, handPoint, maskAt, parallaxCam, parallaxMap, parallaxPlanes, remap, renderTier, stabOffset, trackPoint,
  type Follow,
} from "./motion-engine";
import { VIDEO_MAX_BYTES } from "./video-rules";

export type { AudioTrack, Overlay, Project, VoiceEffect };
/** Sons locaux prêts à être raccordés aux futurs écrans : fichier WAV + piste classique du même moteur. */
export { sfxFile, sfxTrack, SFX_LIBRARY, SFX_CATEGORIES } from "./sfx-library";

export const VOICE_EFFECT_LABELS: Record<VoiceEffect, string> = {
  aucun: "Naturelle", grave: "Grave", aigue: "Aiguë", robot: "Robot", echo: "Écho", radio: "Radio", reverb: "Réverbération",
};

interface Source {
  el: CanvasImageSource;
  w: number;
  h: number;
}
type Pose = ReturnType<typeof elementPose>;
type Point = { x: number; y: number };
/** Cadre où la vidéo principale vient d'être dessinée (pixels du canvas) : sert à convertir un point de l'aperçu en point du fichier. */
export interface DrawnRect { x: number; y: number; w: number; h: number; mirror: boolean; W: number; H: number }
export interface FrameReport { anchors: Map<string, Point>; rect: DrawnRect | null }
export interface FrameExtra {
  layers?: ReadonlyMap<string, Source>;
  size?: { w: number; h: number };
  /** Filigrane PANU : `null` = nom seul (logo non chargé), absent = aucun filigrane. */
  mark?: CanvasImageSource | null;
  /** Effets de la bibliothèque : effet à l'essai (jamais exporté), horloge de l'aperçu fixe et suivi corps / visage. */
  fx?: { trial?: { fx: string; amount: number } | null; clock?: number; track?: (ctx: CanvasRenderingContext2D, needs: { corps: boolean; visage: boolean }) => FxTrack | null };
  /** Pistes vidéo supplémentaires : séquence et image de chaque piste visible à cet instant. */
  tracks?: ReadonlyMap<string, { clip: Clip; local: number; src: Source }>;
  /** Instant exact (dans le fichier) de l'image de la vidéo principale, quand le navigateur le fournit. */
  mediaTime?: number;
  /** Tampon du flou dynamique (images précédentes) : fourni seulement pendant la lecture. */
  trail?: { canvas: HTMLCanvasElement; primed: boolean };
  /** Source transformée pixel par pixel (distorsion, parallaxe 3D). */
  warp?: (clip: Clip, src: Source, t: number, local: number) => Source;
  /** Mains visibles dans l'image (21 repères par main, fractions du cadre). */
  hands?: (ctx: CanvasRenderingContext2D) => Point[][] | null;
  /** Reçoit la position des éléments accrochés et le cadre de la vidéo principale. */
  report?: FrameReport;
  /** Comparaison avant/après (aperçu uniquement) : part 0…1 de l'image originale à gauche, ou 1 = original seul. */
  compare?: number;
}

/** Valeur pseudo-aléatoire stable 0…1 (les particules gardent la même trajectoire à l'aperçu et à l'export). */
const rnd = (i: number) => {
  const v = Math.sin(i * 12.9898) * 43758.5453;
  return v - Math.floor(v);
};

const TIER = renderTier(
  typeof navigator === "undefined" ? undefined : navigator.hardwareConcurrency,
  typeof navigator === "undefined" ? undefined : (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
);

/** Tampons partagés (flou de mouvement des éléments, masques dessinés) : créés à la demande, jamais conservés d'une image à l'autre. */
const buffers = new Map<string, HTMLCanvasElement>();
function buffer(name: string, w: number, h: number): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  let c = buffers.get(name);
  if (!c) { c = document.createElement("canvas"); buffers.set(name, c); }
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const cx = c.getContext("2d");
  if (cx) { cx.setTransform(1, 0, 0, 1, 0, 0); cx.globalAlpha = 1; cx.globalCompositeOperation = "source-over"; cx.filter = "none"; cx.clearRect(0, 0, w, h); }
  return cx;
}

/** Poses successives d'un élément pendant le temps de pose du flou de mouvement ; une seule sans flou ou sans déplacement. */
function blurPoses<T extends Parameters<typeof elementPose>[0]>(e: T & { mblur?: number }, t: number, beats: readonly number[] | undefined): Pose[] {
  const now = elementPose(e, t, beats);
  const k = e.mblur ?? 0;
  if (k <= 0 || now.alpha <= 0) return [now];
  const shutter = 0.03 + k * 0.15;
  const before = elementPose(e, Math.max(e.start, t - shutter), beats);
  if (Math.hypot(now.dx - before.dx, now.dy - before.dy) < 0.004 && Math.abs(now.scale - before.scale) < 0.02 && Math.abs(now.rot - before.rot) < 1.5) return [now];
  const n = TIER.taps;
  const out: Pose[] = [];
  for (let i = 0; i < n; i++) out.push(elementPose(e, Math.max(e.start, t - (shutter * i) / (n - 1)), beats));
  return out;
}

/** Dessine un élément : directement, ou en plusieurs copies additionnées dans un tampon quand il file (flou de mouvement exact). */
function withBlur(ctx: CanvasRenderingContext2D, poses: Pose[], W: number, H: number, blend: GlobalCompositeOperation | null, paint: (c: CanvasRenderingContext2D, pose: Pose, alpha: number) => void) {
  const first = poses[0];
  if (!first) return;
  const buf = poses.length > 1 ? buffer("blur", W, H) : null;
  if (!buf) {
    ctx.save();
    if (blend) ctx.globalCompositeOperation = blend;
    paint(ctx, first, 1);
    ctx.restore();
    return;
  }
  buf.globalCompositeOperation = "lighter";
  for (const pose of poses) paint(buf, pose, 1 / poses.length);
  ctx.save();
  if (blend) ctx.globalCompositeOperation = blend;
  ctx.drawImage(buf.canvas, 0, 0, W, H);
  ctx.restore();
}

function paintOverlay(ctx: CanvasRenderingContext2D, o: Overlay, pose: Pose, W: number, H: number, alpha: number, shift: Point) {
  if (pose.alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = pose.alpha * alpha;
  const size = o.size * (Math.min(W, H) / 720);
  ctx.translate((o.x + pose.dx + shift.x) * W, (o.y + pose.dy + shift.y) * H);
  ctx.rotate((((o.rotation ?? 0) + pose.rot) * Math.PI) / 180);
  ctx.scale(pose.scale, pose.scale);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (o.kind === "sticker") {
    ctx.font = `${size}px sans-serif`;
    ctx.fillText(o.content, 0, 0);
  } else {
    ctx.font = `${o.kind === "texte" ? 800 : 600} ${size}px ${FONT_CSS[o.font ?? "moderne"]}`;
    const style = resolveText(o, size);
    const shown = pose.chars < 1 ? o.content.slice(0, Math.ceil(o.content.length * pose.chars)) : o.content;
    const lines = shown.split("\n"), count = o.content.split("\n").length;
    let charIndex = 0;
    const charCount = Math.max(1, [...o.content].filter((c) => c !== "\n").length);
    lines.forEach((line, i) => {
      if (!line) return;
      const ly = (i - (count - 1) / 2) * size * 1.2;
      const spaced = style.spacing !== 0 || pose.wave || pose.letters < 1;
      const letters = [...line];
      const layout = spaced ? layoutLetters(letters.map((c) => ctx.measureText(c).width), style.spacing) : null;
      const width = layout?.total ?? ctx.measureText(line).width;
      if (style.background) {
        ctx.fillStyle = style.background;
        ctx.fillRect(-width / 2 - size * 0.35, ly - size * 0.65, width + size * 0.7, size * 1.3);
      }
      const fill = pose.hue ? hueRotate(style.fill, pose.hue) : style.fill;
      let paint: string | CanvasGradient = fill;
      if (style.gradient) {
        const g = gradientLine(style.gradient.angle, Math.max(1, width), size * 1.2);
        const grad = ctx.createLinearGradient(g.x0, ly + g.y0, g.x1, ly + g.y1);
        grad.addColorStop(0, fill);
        grad.addColorStop(1, pose.hue ? hueRotate(style.gradient.to, pose.hue) : style.gradient.to);
        paint = grad;
      }
      // La même fonction dessine une ligne entière ou une lettre : contours, ombre, lueur et relief se retrouvent dans l'export.
      const ink = (text: string, x: number, y: number) => {
        ctx.save();
        if (style.depth) {
          ctx.fillStyle = style.depth.color;
          const step = Math.max(0.5, size / 90);
          for (let d = style.depth.steps; d > 0; d--) ctx.fillText(text, x + d * step, y + d * step);
        }
        if (style.shadow) {
          ctx.shadowColor = style.shadow.color; ctx.shadowBlur = style.shadow.blur;
          ctx.shadowOffsetX = style.shadow.x; ctx.shadowOffsetY = style.shadow.y;
        }
        if (style.glow) {
          ctx.shadowColor = style.glow; ctx.shadowBlur = size * 0.45;
          ctx.fillStyle = fill;
          ctx.fillText(text, x, y);
          ctx.shadowBlur = size * 0.2;
        }
        if (style.stroke) {
          ctx.lineWidth = style.stroke.width; ctx.lineJoin = "round";
          ctx.strokeStyle = style.stroke.color;
          ctx.strokeText(text, x, y);
        }
        ctx.fillStyle = paint;
        ctx.fillText(text, x, y);
        ctx.restore();
      };
      if (layout) {
        letters.forEach((text, n) => {
          const pop = pose.letters < 1 ? letterPop(charIndex + n, charCount, pose.letters) : { alpha: 1, scale: 1 };
          if (pop.alpha <= 0) return;
          ctx.save();
          const x = layout.xs[n]!, y = ly + (pose.wave ? letterWave(charIndex + n, pose.k) * size : 0);
          ctx.globalAlpha *= pop.alpha;
          ctx.translate(x, y);
          ctx.scale(pop.scale, pop.scale);
          ink(text, 0, 0);
          ctx.restore();
        });
      } else ink(line, 0, ly);
      charIndex += letters.length;
    });
  }
  ctx.restore();
}

const NO_SHIFT: Point = { x: 0, y: 0 };
function drawOverlay(ctx: CanvasRenderingContext2D, o: Overlay, t: number, W: number, H: number, shift: Point = NO_SHIFT, beats?: readonly number[]) {
  withBlur(ctx, blurPoses(o, t, beats), W, H, null, (c, pose, alpha) => paintOverlay(c, o, pose, W, H, alpha, shift));
}

/** Tampons du fond vert, un par calque ; une photo n'est retraitée que si ses réglages changent. */
const keyed = new Map<string, { canvas: HTMLCanvasElement; sign: string }>();
const CHROMA_SIDE = 480;

function chromaSource(l: MediaLayer, src: Source, crop: { sx: number; sy: number; sw: number; sh: number }): CanvasImageSource | null {
  const c = l.chroma;
  if (!c || typeof document === "undefined") return null;
  const k = Math.min(1, CHROMA_SIDE / Math.max(crop.sw, crop.sh));
  const w = Math.max(2, Math.round(crop.sw * k));
  const h = Math.max(2, Math.round(crop.sh * k));
  let entry = keyed.get(l.id);
  if (!entry) {
    entry = { canvas: document.createElement("canvas"), sign: "" };
    keyed.set(l.id, entry);
    if (keyed.size > 12) keyed.delete(keyed.keys().next().value!);
  }
  const sign = `${l.src}|${c.color}|${c.tolerance}|${c.softness}|${c.spill ?? ""}|${c.edge ?? ""}|${w}x${h}|${l.cover ? l.aspect : 0}`;
  if (l.kind === "photo" && entry.sign === sign) return entry.canvas;
  const cv = entry.canvas;
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const cx = cv.getContext("2d", { willReadFrequently: true });
  if (!cx) return null;
  try {
    cx.clearRect(0, 0, w, h);
    cx.drawImage(src.el, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h);
    const img = cx.getImageData(0, 0, w, h);
    applyChroma(img.data, c, w);
    cx.putImageData(img, 0, 0);
  } catch {
    return null;
  }
  entry.sign = sign;
  return cv;
}

function paintLayer(ctx: CanvasRenderingContext2D, l: MediaLayer, src: Source, pose: Pose, t: number, W: number, H: number, alpha: number, shift: Point) {
  if (pose.alpha <= 0 || !src.w || !src.h) return;
  const w = l.width * W;
  const h = w / (l.aspect || src.w / src.h);
  const crop = l.cover ? coverCrop(src.w, src.h, l.aspect || 1) : { sx: 0, sy: 0, sw: src.w, sh: src.h };
  ctx.save();
  ctx.globalAlpha = pose.alpha * l.opacity * alpha;
  ctx.translate((l.x + pose.dx + shift.x) * W, (l.y + pose.dy + shift.y) * H);
  ctx.rotate(((l.rotation + pose.rot) * Math.PI) / 180);
  ctx.scale(pose.scale, pose.scale);
  const drawn = l.maskPath && l.maskPath.pts.length >= 3 ? l.maskPath : null;
  const mask = !drawn && l.mask && l.mask !== "aucun" ? maskPoints(l.mask) : null;
  if (!mask && !drawn && l.glow) {
    ctx.shadowColor = "rgba(255,225,140,0.95)";
    ctx.shadowBlur = (l.glow * 60 * W) / 720;
  }
  if (mask) {
    ctx.beginPath();
    mask.forEach(([mx, my], i) => (i ? ctx.lineTo(-w / 2 + mx * w, -h / 2 + my * h) : ctx.moveTo(-w / 2 + mx * w, -h / 2 + my * h)));
    ctx.closePath();
    ctx.clip();
  }
  const blur = l.blur ? `blur(${((l.blur * 24 * W) / 720).toFixed(1)}px)` : "";
  const cut = chromaSource(l, src, crop);
  const put = (c: CanvasRenderingContext2D, x: number, y: number, dw: number, dh: number) => {
    if (cut) c.drawImage(cut, x, y, dw, dh);
    else c.drawImage(src.el, crop.sx, crop.sy, crop.sw, crop.sh, x, y, dw, dh);
  };
  // Masque dessiné : le média est d'abord rendu dans un tampon, puis découpé par le contour (bord progressif et inversion compris).
  const k = drawn ? Math.min(1, 1080 / Math.max(w, h)) : 1;
  const bw = Math.max(2, Math.round(w * k)), bh = Math.max(2, Math.round(h * k));
  const buf = drawn ? buffer("mask", bw, bh) : null;
  if (drawn && buf) {
    if (blur) buf.filter = blur;
    put(buf, 0, 0, bw, bh);
    // Le masque doit couvrir tout le tampon : `destination-in` sur le contour seul laisserait le reste du média intact.
    const alpha = buffer("mask-alpha", bw, bh)!;
    alpha.filter = drawn.feather ? `blur(${(drawn.feather * 0.08 * Math.min(bw, bh)).toFixed(1)}px)` : "none";
    const pts = maskAt(drawn, (t - l.start) / Math.max(0.01, l.end - l.start));
    alpha.beginPath();
    pts.forEach(([mx, my], i) => (i ? alpha.lineTo(mx * bw, my * bh) : alpha.moveTo(mx * bw, my * bh)));
    alpha.closePath();
    alpha.fillStyle = "#000";
    alpha.fill();
    buf.filter = "none";
    buf.globalCompositeOperation = drawn.invert ? "destination-out" : "destination-in";
    buf.drawImage(alpha.canvas, 0, 0);
    ctx.drawImage(buf.canvas, -w / 2, -h / 2, w, h);
  } else {
    if (blur) ctx.filter = blur;
    put(ctx, -w / 2, -h / 2, w, h);
  }
  ctx.restore();
}

function drawLayer(ctx: CanvasRenderingContext2D, l: MediaLayer, src: Source, t: number, W: number, H: number, shift: Point = NO_SHIFT, beats?: readonly number[]) {
  const blend = l.blend && l.blend !== "normal" ? BLEND_OPS[l.blend] : null;
  withBlur(ctx, blurPoses(l, t, beats), W, H, blend, (c, pose, alpha) => paintLayer(c, l, src, pose, t, W, H, alpha, shift));
}

/** Effets dessinés par-dessus la séquence ; `k` est l'intensité 0…1. */
function drawEffect(ctx: CanvasRenderingContext2D, effect: Clip["effect"], t: number, W: number, H: number, k: number) {
  if (effect === "vignette") {
    const far = Math.max(W, H);
    const g = ctx.createRadialGradient(W / 2, H / 2, far * 0.25, W / 2, H / 2, far * 0.7);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, `rgba(0,0,0,${0.75 * k})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  } else if (effect === "lignes") {
    const step = Math.max(4, Math.round(H / 200));
    ctx.fillStyle = `rgba(0,0,0,${0.24 * k})`;
    for (let y = (t * 40) % step; y < H; y += step) ctx.fillRect(0, y, W, step / 3);
    ctx.fillStyle = `rgba(255,255,255,${0.06 * k})`;
    ctx.fillRect(0, ((t * 0.35) % 1) * H, W, H * 0.04);
  } else if (effect === "lueur") {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const g = ctx.createLinearGradient(0, 0, W, H);
    const a = (0.18 + 0.1 * Math.sin(t * 2)) * k;
    g.addColorStop(0, `rgba(255,140,60,${a})`);
    g.addColorStop(1, `rgba(120,80,255,${a})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  } else if (effect === "grain") {
    const dot = Math.max(2, Math.round(W / 360));
    for (let i = 0; i < 700; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${0.1 * k})` : `rgba(0,0,0,${0.14 * k})`;
      ctx.fillRect(Math.random() * W, Math.random() * H, dot, dot);
    }
  } else if (effect === "flash") {
    const phase = (t * 1.5) % 1;
    const a = Math.max(0, 1 - phase * 5) * 0.85 * k;
    if (a > 0) {
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.fillRect(0, 0, W, H);
    }
  } else if (effect === "particules") {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 46; i++) {
      const speed = 0.04 + rnd(i + 1) * 0.1;
      const y = 1 - ((rnd(i + 50) + t * speed) % 1);
      const x = rnd(i + 100) + Math.sin(t * (0.6 + rnd(i)) + i) * 0.03;
      const r = (2 + rnd(i + 150) * 5) * (W / 720);
      const a = (0.35 + 0.65 * Math.abs(Math.sin(t * 2 + i))) * k;
      ctx.fillStyle = i % 3 === 0 ? `rgba(190,150,255,${a})` : i % 3 === 1 ? `rgba(120,190,255,${a})` : `rgba(255,255,255,${a})`;
      ctx.beginPath();
      ctx.arc(x * W, y * H, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (effect === "coeurs") {
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < 14; i++) {
      const speed = 0.12 + rnd(i + 7) * 0.16;
      const p = (rnd(i + 30) + t * speed) % 1;
      const x = rnd(i + 60) + Math.sin(t * 1.5 + i) * 0.04;
      ctx.globalAlpha = Math.min(1, (1 - p) * 2.5) * k;
      ctx.font = `${(34 + rnd(i + 90) * 46) * (W / 720)}px sans-serif`;
      ctx.fillText(i % 3 === 0 ? "💜" : "❤️", x * W, (1.05 - p * 1.1) * H);
    }
    ctx.restore();
  } else if (effect === "brume") {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (let i = 0; i < 6; i++) {
      const cx = ((rnd(i + 3) + t * (0.02 + rnd(i + 9) * 0.03)) % 1.4 - 0.2) * W;
      const cy = (0.35 + rnd(i + 20) * 0.65) * H;
      const r = (0.3 + rnd(i + 40) * 0.3) * Math.max(W, H);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, `rgba(225,225,240,${0.3 * k})`);
      g.addColorStop(1, "rgba(225,225,240,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  } else if (effect === "cinema") {
    const bar = H * 0.115 * k;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, bar);
    ctx.fillRect(0, H - bar, W, bar);
  }
}

/** Décalage de bandes et franges colorées, par courtes salves. */
function drawGlitch(ctx: CanvasRenderingContext2D, t: number, W: number, H: number, k: number) {
  if ((t * 2.2) % 1 > 0.32) return;
  const frame = Math.floor(t * 18);
  for (let i = 0; i < 7; i++) {
    const y = Math.floor(rnd(frame * 7 + i) * H);
    const h = Math.max(4, Math.floor(rnd(frame * 11 + i) * H * 0.09));
    const dx = (rnd(frame * 13 + i) - 0.5) * W * 0.16 * k;
    ctx.drawImage(ctx.canvas, 0, y, W, h, dx, y, W, h);
  }
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.fillStyle = `rgba(255,0,70,${0.16 * k})`;
  ctx.fillRect(W * 0.012, 0, W, H);
  ctx.fillStyle = `rgba(0,220,255,${0.16 * k})`;
  ctx.fillRect(-W * 0.012, 0, W, H);
  ctx.restore();
}

/** Dessine une image de la timeline. `prev` est la dernière image de la séquence précédente (transitions). */
/** Dessine l'image d'une séquence (piste principale ou supplémentaire) : cadrage, filtre, vitesse, stabilisation, flou de mouvement,
 * distorsion, parallaxe, effet et transition. Renvoie le cadre dessiné et l'instant du fichier affiché. */
function drawClip(
  ctx: CanvasRenderingContext2D, project: Project, clip: Clip, src: Source, t: number, local: number, W: number, H: number,
  o: { prev?: CanvasImageSource | undefined; main: boolean; extra: FrameExtra },
): { rect: DrawnRect; s: number } {
  const len = clipLength(clip) || 1;
  const m = motionAt(clip, local / len);
  const trLen = Math.min(transitionLength(clip), len);
  const transitioning = Boolean(o.prev) && clip.transition !== "aucune" && local < trLen;
  const composite = transitioning && TRANSITION_BY_ID.get(clip.transition)?.composite;
  const destination = ctx;
  if (composite) ctx = buffer("transition-next", W, H) ?? ctx;
  const inTransition = transitioning && !composite;
  const tr = transitioning ? Math.min(1, local / trLen) : 1;
  const amount = transitionAmount(clip.transitionAmount), dir = transitionDir(clip.transition, clip.transitionDir), vector = dirVector(dir);
  const k = clipEffectAmount(clip, local);
  const fx = !clip.effectSeconds || local < clip.effectSeconds ? clip.effect : "aucun";
  const s = clip.kind === "video" ? o.extra.mediaTime ?? clipSource(clip, local) : 0;
  const stab = clip.kind === "video" && clip.stab ? stabOffset(clip.stab, s) : null;
  const beat = o.main && project.beat ? { type: project.beat.type, p: beatPulse(project.markers, t) * Math.min(1, Math.max(0, project.beat.amount)) } : null;
  if (inTransition && o.prev) ctx.drawImage(o.prev, 0, 0, W, H);
  ctx.save();
  if (inTransition) {
    if (clip.transition === "fondu" || clip.transition === "zoom" || clip.transition === "rotation" || clip.transition === "flou") ctx.globalAlpha = tr;
    if (clip.transition === "glitch") ctx.globalAlpha = tr > 0.5 || Math.sin(t * 90) > 0 ? 1 : 0.15;
    if (clip.transition === "balayage" || clip.transition === "masque") {
      ctx.beginPath();
      if (clip.transition === "balayage") {
        if (dir === "gauche") ctx.rect(W * (1 - tr), 0, W * tr, H);
        else if (dir === "bas") ctx.rect(0, 0, W, H * tr);
        else if (dir === "haut") ctx.rect(0, H * (1 - tr), W, H * tr);
        else ctx.rect(0, 0, W * tr, H);
      }
      else ctx.arc(W / 2, H / 2, Math.hypot(W, H) * 0.5 * tr, 0, Math.PI * 2);
      ctx.clip();
    }
    if (clip.transition === "glissement" || clip.transition === "glissement-haut") ctx.translate(-vector.x * (1 - tr) * W, -vector.y * (1 - tr) * H);
    if (clip.transition === "rotation") {
      ctx.translate(W / 2, H / 2);
      ctx.rotate((1 - tr) * (dir === "droite" ? 1 : -1) * 0.6 * amount);
      ctx.scale(1 - 0.5 * amount * (1 - tr), 1 - 0.5 * amount * (1 - tr));
      ctx.translate(-W / 2, -H / 2);
    }
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
  }
  if (fx === "secousse") ctx.translate(Math.sin(t * 47) * W * 0.012 * k, Math.cos(t * 39) * H * 0.008 * k);
  if (beat?.type === "secousse" && beat.p > 0) ctx.translate(Math.sin(t * 61) * W * 0.02 * beat.p, Math.cos(t * 53) * H * 0.014 * beat.p);
  const mb = clip.mblur && clip.mblur.amount > 0 ? clip.mblur : null;
  const zoom = m.zoom * (inTransition && clip.transition === "zoom" ? 1 + 0.35 * amount * (1 - tr) : 1)
    * (fx === "secousse" ? 1 + 0.04 * k : 1)
    * (fx === "pulsation" ? 1 + 0.1 * k * Math.abs(Math.sin(t * Math.PI * 2)) : 1)
    * (beat?.type === "zoom" ? 1 + 0.12 * beat.p : beat?.type === "secousse" ? 1 + 0.05 * beat.p : 1)
    * (mb?.mode === "directionnel" ? 1 + 0.08 * Math.min(1, mb.amount) : 1);
  const warped = o.extra.warp?.(clip, src, t, local) ?? src;
  const img = gradeFallback(warped, clip.adjust, TIER.modest ? 160 : 320) ?? warped;
  if (project.fit === "arriere-plan") {
    const b = coverRect(img.w, img.h, W, H, 1.2, 0);
    ctx.save();
    ctx.filter = "blur(26px) brightness(0.6)";
    ctx.drawImage(img.el, b.x, b.y, b.w, b.h);
    ctx.restore();
  }
  const base = fitRect(project.fit, img.w, img.h, W, H, zoom, m.pan);
  // Stabilisation : l'image est décalée à l'opposé du tremblement et agrandie juste assez pour cacher les bords découverts.
  const r = stab ? fitRect(project.fit, img.w, img.h, W, H, zoom * stab.zoom, m.pan) : base;
  if (stab) {
    r.x += stab.dx * r.w;
    r.y += stab.dy * r.h;
    if (project.fit !== "remplir") { ctx.beginPath(); ctx.rect(base.x, base.y, base.w, base.h); ctx.clip(); }
  }
  const extraCss = [
    fx === "flou" ? `blur(${((8 * k * W) / 720).toFixed(1)}px)` : "",
    fx === "cinema" ? "contrast(1.1) saturate(0.9)" : "",
    inTransition && clip.transition === "flou" ? `blur(${(((1 - tr) * 22 * amount * W) / 720).toFixed(1)}px)` : "",
  ].filter(Boolean).join(" ");
  const filterAmount = Math.min(1, Math.max(0, clip.filterAmount ?? 1));
  const grading = gradeFilter(clip.adjust);
  const cssOf = (filter: Clip["filter"]) => [filterCss(filter, clip.adjust, extraCss), grading].filter((s) => s && s !== "none").join(" ") || "none";
  const mirror = fx === "miroir";
  const blit = (x: number, y: number, w: number, h: number, alpha: number) => {
    ctx.save();
    ctx.globalAlpha *= alpha;
    if (mirror) {
      ctx.translate(W, 0);
      ctx.scale(-1, 1);
    }
    if (clip.filter !== "aucun" && filterAmount < 1) {
      ctx.filter = cssOf("aucun");
      ctx.drawImage(img.el, x, y, w, h);
      ctx.globalAlpha *= filterAmount;
    }
    if (clip.filter === "aucun" || filterAmount > 0) {
      ctx.filter = cssOf(clip.filter);
      ctx.drawImage(img.el, x, y, w, h);
    }
    ctx.restore();
  };
  if (mb?.mode === "directionnel") {
    // Copies décalées le long de la direction, moyennées : un vrai filé, pas un flou uniforme.
    blurTaps(mb.amount, mb.angle, TIER.taps).forEach(([dx, dy], i) => blit(r.x + dx * W, r.y + dy * W, r.w, r.h, 1 / (i + 1)));
  } else if (mb?.mode === "zoom") {
    for (let i = 0; i < TIER.taps; i++) {
      const f = 1 + (Math.min(1, mb.amount) * 0.14 * i) / (TIER.taps - 1);
      blit(W / 2 - (W / 2 - r.x) * f, H / 2 - (H / 2 - r.y) * f, r.w * f, r.h * f, 1 / (i + 1));
    }
  } else blit(r.x, r.y, r.w, r.h, 1);
  const temp = clip.adjust.temperature ?? 0;
  if (temp !== 0) {
    ctx.save();
    ctx.globalCompositeOperation = "soft-light";
    ctx.fillStyle = temp > 0 ? `rgba(255,140,0,${Math.min(1, temp) * 0.55})` : `rgba(0,110,255,${Math.min(1, -temp) * 0.55})`;
    ctx.fillRect(Math.max(0, r.x), Math.max(0, r.y), Math.min(W, r.w), Math.min(H, r.h));
    ctx.restore();
  }
  if (clip.adjust.vignette && clip.adjust.vignette > 0) {
    const g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.hypot(W, H) / 2);
    for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(0,0,0,${vignetteAlpha(i / 8, clip.adjust.vignette)})`);
    ctx.fillStyle = g;
    ctx.fillRect(Math.max(0, r.x), Math.max(0, r.y), Math.min(W, r.w), Math.min(H, r.h));
  }
  drawEffect(ctx, fx, t, W, H, k);
  ctx.restore();
  if (fx === "glitch") drawGlitch(ctx, t, W, H, k);
  if (inTransition && clip.transition === "glitch") drawGlitch(ctx, t, W, H, 1 - tr);
  if (inTransition && clip.transition === "flash") {
    ctx.fillStyle = `rgba(255,255,255,${1 - tr})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (composite && o.prev) {
    drawTransition(destination, clip.transition, o.prev, ctx.canvas, tr, W, H, { amount, dir, t });
    ctx = destination;
  }
  const trail = o.main && mb?.mode === "dynamique" ? o.extra.trail : undefined;
  if (trail) {
    // Flou dynamique : l'image garde une part des précédentes, donc seul ce qui bouge file.
    const tc = trail.canvas.getContext("2d");
    if (tc && trail.canvas.width === ctx.canvas.width && trail.canvas.height === ctx.canvas.height) {
      if (trail.primed) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 0.4 + 0.5 * Math.min(1, mb!.amount);
        ctx.drawImage(trail.canvas, 0, 0);
        ctx.restore();
      }
      tc.drawImage(ctx.canvas, 0, 0);
      trail.primed = true;
    }
  }
  if (beat?.type === "flash" && beat.p > 0) {
    ctx.fillStyle = `rgba(255,255,255,${0.6 * beat.p})`;
    ctx.fillRect(0, 0, W, H);
  }
  return { rect: { x: r.x, y: r.y, w: r.w, h: r.h, mirror, W, H }, s };
}

/** Clé d'une cible suivie dans la table des positions d'une image. */
function followKey(f: Follow): string {
  return f.type === "objet" ? `objet:${f.clip}:${f.track}` : f.type === "main" ? `main:${f.point ?? "index"}` : "visage";
}

/** Dessine une image de la timeline. `prev` est la dernière image de la séquence précédente (transitions). */
export function drawFrame(
  ctx: CanvasRenderingContext2D, project: Project, t: number, src: Source | undefined, index: number, local: number,
  prev?: CanvasImageSource, extra: FrameExtra = {},
) {
  const { w: W, h: H } = extra.size ?? frameSize(project.format, project.quality);
  const targets = new Map<string, Point>();
  const mark = (clip: Clip, rect: DrawnRect, s: number, place: (p: Point) => Point) => {
    for (const tr of clip.tracks ?? []) {
      const p = trackPoint(tr, s);
      if (!p) continue;
      const x = (rect.x + p.u * rect.w) / W;
      targets.set(`objet:${clip.id}:${tr.id}`, place({ x: rect.mirror ? 1 - x : x, y: (rect.y + p.v * rect.h) / H }));
    }
  };
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  const clip = project.clips[index];
  const shown = Boolean(clip && src && src.w && src.h);
  if (extra.report) extra.report.rect = null;
  if (clip && src && shown) {
    const done = drawClip(ctx, project, clip, src, t, local, W, H, { prev: index > 0 ? prev : undefined, main: true, extra });
    mark(clip, done.rect, done.s, (p) => p);
    if (extra.report) extra.report.rect = done.rect;
  }
  for (const tr of project.videoTracks ?? []) {
    const e = tr.hidden ? undefined : extra.tracks?.get(tr.id);
    if (!e || !e.src.w || !e.src.h) continue;
    const { mediaTime: _m, ...rest } = extra;
    const box = tr.box ? { w: tr.box.width * W, h: tr.box.width * H, x: tr.box.x * W - (tr.box.width * W) / 2, y: tr.box.y * H - (tr.box.width * H) / 2 } : null;
    ctx.save();
    ctx.globalAlpha = Math.min(1, Math.max(0, tr.opacity ?? 1));
    if (box) {
      ctx.beginPath();
      ctx.rect(box.x, box.y, box.w, box.h);
      ctx.clip();
      ctx.translate(box.x, box.y);
      ctx.scale(box.w / W, box.h / H);
    }
    const done = drawClip(ctx, project, e.clip, e.src, t, e.local, W, H, { main: false, extra: rest });
    ctx.restore();
    mark(e.clip, done.rect, done.s, (p) => (box ? { x: (box.x + p.x * box.w) / W, y: (box.y + p.y * box.h) / H } : p));
  }
  if (shown) {
    const fxList: { fx: string; amount: number }[] = activeFx(project.effects, t).map((s) => ({ fx: s.fx, amount: fxAmountAt(s, t) }));
    if (extra.fx?.trial && FX_BY_ID.has(extra.fx.trial.fx)) fxList.push(extra.fx.trial);
    if (fxList.length) {
      const needs = fxNeeds(fxList.map((s) => s.fx));
      const track = needs.corps || needs.visage ? extra.fx?.track?.(ctx, needs) ?? null : null;
      for (const s of fxList) drawFx(ctx, s.fx, t + (extra.fx?.clock ?? 0), W, H, s.amount, track, FX_BY_ID.get(s.fx)!.needs);
    }
  }
  // Cibles vivantes (main, visage) : cherchées seulement si un élément visible s'y accroche.
  const live = [...project.layers, ...project.overlays].filter((e) => e.follow && t >= e.start && t <= e.end);
  if (live.some((e) => e.follow?.type === "main")) {
    const hand = extra.hands?.(ctx)?.[0];
    if (hand) {
      for (const point of ["index", "paume"] as const) {
        const p = handPoint(hand, point);
        if (p) targets.set(`main:${point}`, p);
      }
    }
  }
  if (live.some((e) => e.follow?.type === "visage")) {
    const face = extra.fx?.track?.(ctx, { corps: false, visage: true })?.face;
    if (face) targets.set("visage", { x: face.cx / W, y: face.cy / H });
  }
  extra.report?.anchors.clear();
  // Décalage d'un élément accroché : sa position devient un écart par rapport à la cible ; sans cible visible, il n'est pas dessiné.
  const shiftOf = (e: { id: string; follow?: Follow }): Point | null => {
    if (!e.follow) return NO_SHIFT;
    const a = targets.get(followKey(e.follow));
    if (!a) return null;
    extra.report?.anchors.set(e.id, a);
    return { x: a.x - 0.5, y: a.y - 0.5 };
  };
  for (const l of project.layers) {
    const ls = extra.layers?.get(l.id);
    const shift = ls ? shiftOf(l) : null;
    if (ls && shift) drawLayer(ctx, l, ls, t, W, H, shift, project.markers);
  }
  for (const o of project.overlays) {
    const shift = shiftOf(o);
    if (shift) drawOverlay(ctx, o, t, W, H, shift, project.markers);
  }
  if (shown && clip && src && extra.compare && extra.compare > 0) {
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W * Math.min(1, extra.compare), H); ctx.clip();
    const r = fitRect(project.fit, src.w, src.h, W, H, motionAt(clip, local / Math.max(0.01, clipLength(clip))).zoom, motionAt(clip, local / Math.max(0.01, clipLength(clip))).pan);
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    ctx.drawImage(src.el, r.x, r.y, r.w, r.h);
    ctx.restore();
  }
  if (extra.mark !== undefined) drawWatermark(ctx, W, H, extra.mark);
}

function buildVoiceChain(ac: AudioContext, input: AudioNode, effect: VoiceEffect): AudioNode {
  if (effect === "robot") {
    const ring = ac.createGain();
    ring.gain.value = 0;
    const osc = ac.createOscillator();
    osc.frequency.value = 55;
    osc.connect(ring.gain);
    osc.start();
    input.connect(ring);
    return ring;
  }
  if (effect === "echo") {
    const out = ac.createGain();
    const delay = ac.createDelay(1);
    delay.delayTime.value = 0.28;
    const fb = ac.createGain();
    fb.gain.value = 0.4;
    input.connect(out);
    input.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(out);
    return out;
  }
  if (effect === "reverb") {
    // Réverbération : réponse impulsionnelle calculée ici (bruit décroissant), aucun fichier externe.
    const len = Math.floor(ac.sampleRate * 2.2);
    const impulse = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (rnd(i * 2 + ch) * 2 - 1) * (1 - i / len) ** 2.6;
    }
    const conv = ac.createConvolver();
    conv.buffer = impulse;
    const wet = ac.createGain();
    wet.gain.value = 0.55;
    const out = ac.createGain();
    input.connect(out);
    input.connect(conv);
    conv.connect(wet);
    wet.connect(out);
    return out;
  }
  if (effect === "radio") {
    const bp = ac.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1600;
    bp.Q.value = 1.2;
    input.connect(bp);
    return bp;
  }
  return input;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Cette image ne peut pas être lue par votre téléphone."));
    img.src = src;
  });
}

export class TimelineEngine {
  private videos = new Map<string, HTMLVideoElement>();
  private images = new Map<string, Promise<HTMLImageElement>>();
  private audios = new Map<string, HTMLAudioElement>();
  private gains = new Map<string, GainNode>();
  private ac: AudioContext | null = null;
  private dest: MediaStreamAudioDestinationNode | null = null;
  private out: GainNode | null = null;
  private token = 0;
  private ctx: CanvasRenderingContext2D;
  private last: HTMLCanvasElement;
  private layerVideos = new Map<string, HTMLVideoElement>();
  private loaded = new Map<string, HTMLImageElement>();
  /** Dernière image source affichée : sert aux vignettes de la bibliothèque. */
  private current: { index: number; src: Source } | null = null;
  private logo: HTMLImageElement | null = null;
  private trackVideos = new Map<string, HTMLVideoElement>();
  /** Dernière image de chaque piste supplémentaire (vignettes des outils). */
  private laneNow = new Map<string, Source>();
  private trail = { canvas: document.createElement("canvas"), primed: false };
  /** Position des éléments accrochés et cadre de la vidéo principale, tels que dessinés sur la dernière image. */
  readonly report: FrameReport = { anchors: new Map(), rect: null };
  private warps = new Map<string, { canvas: HTMLCanvasElement; cx: CanvasRenderingContext2D; out: ImageData; tmp: Uint32Array }>();
  private maps = new Map<string, Int32Array>();
  private depths = new Map<string, { depth: Float32Array; person: boolean }>();

  /** Convertit un point de l'aperçu (fractions du cadre) en point du fichier de la vidéo principale ; null hors de l'image. */
  sourcePoint(x: number, y: number): { u: number; v: number } | null {
    const r = this.report.rect;
    if (!r) return null;
    const u = ((r.mirror ? 1 - x : x) * r.W - r.x) / r.w;
    const v = (y * r.H - r.y) / r.h;
    return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? { u, v } : null;
  }
  /** Point de l'aperçu (fractions du cadre) où se trouve le point (u, v) du fichier de la vidéo principale. */
  framePoint(u: number, v: number): Point | null {
    const r = this.report.rect;
    if (!r) return null;
    const x = (r.x + u * r.w) / r.W;
    return { x: r.mirror ? 1 - x : x, y: (r.y + v * r.h) / r.H };
  }

  /** Carte de profondeur d'une photo : la personne détectée passe au premier plan dès que le suivi du corps est chargé. */
  private depthOf(clip: Clip, canvas: HTMLCanvasElement, w: number, h: number): Float32Array {
    const key = `${clip.src}|${w}x${h}`;
    const known = this.depths.get(key);
    const canSeg = fxTracker.ready({ corps: true, visage: false });
    if (known && (known.person || !canSeg)) return known.depth;
    let person: Float32Array | null = null;
    const m = canSeg ? fxTracker.personMask(canvas) : null;
    if (m) {
      person = new Float32Array(w * h);
      for (let y = 0; y < h; y++) {
        const my = Math.min(m.h - 1, Math.floor((y * m.h) / h));
        for (let x = 0; x < w; x++) person[y * w + x] = m.data[my * m.w + Math.min(m.w - 1, Math.floor((x * m.w) / w))] ?? 0;
      }
    }
    const entry = { depth: buildDepth(person, w, h), person: Boolean(person) || canSeg };
    if (this.depths.size > 6) this.depths.delete(this.depths.keys().next().value!);
    this.depths.set(key, entry);
    return entry.depth;
  }

  private planes = new Map<string, { back: HTMLCanvasElement; front: HTMLCanvasElement } | null>();
  /** Plans d'une photo pour la parallaxe : la personne détourée (devant) et le décor où sa place est rebouchée avec les couleurs
   * voisines (derrière). Null quand aucune personne n'est détectée ; indéfini tant que le suivi du corps n'est pas chargé. */
  private planesOf(clip: Clip, src: Source, w: number, h: number): { back: HTMLCanvasElement; front: HTMLCanvasElement } | null | undefined {
    const key = `${clip.src}|${w}x${h}`;
    if (this.planes.has(key)) return this.planes.get(key);
    if (!fxTracker.ready({ corps: true, visage: false })) return undefined;
    const make = () => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
    const photo = make();
    const pc = photo.getContext("2d");
    if (!pc) return undefined;
    pc.drawImage(src.el, 0, 0, w, h);
    const m = fxTracker.personMask(photo);
    let covered = 0;
    if (m) for (let i = 0; i < m.data.length; i += 7) if (m.data[i]! > 0.5) covered++;
    let out: { back: HTMLCanvasElement; front: HTMLCanvasElement } | null = null;
    if (m && covered / (m.data.length / 7) > 0.03) {
      const small = document.createElement("canvas");
      small.width = m.w;
      small.height = m.h;
      const sc = small.getContext("2d")!;
      const img = sc.createImageData(m.w, m.h);
      for (let i = 0; i < m.data.length; i++) { img.data[i * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, (m.data[i]! - 0.35) / 0.3))); }
      sc.putImageData(img, 0, 0);
      const soft = Math.max(1, Math.round(Math.min(w, h) / 220));
      // Premier plan : la photo, gardée seulement là où se trouve la personne (bord adouci).
      const front = make();
      const fc = front.getContext("2d")!;
      fc.drawImage(photo, 0, 0);
      fc.globalCompositeOperation = "destination-in";
      fc.filter = `blur(${soft}px)`;
      fc.drawImage(small, 0, 0, w, h);
      // Décor : la personne (élargie) est effacée, puis le trou est rebouché par des copies de plus en plus réduites du décor restant.
      const holed = make();
      const hc = holed.getContext("2d")!;
      hc.drawImage(photo, 0, 0);
      hc.globalCompositeOperation = "destination-out";
      hc.filter = `blur(${soft * 5}px)`;
      for (let i = 0; i < 4; i++) hc.drawImage(small, 0, 0, w, h);
      const back = make();
      const bc = back.getContext("2d")!;
      bc.drawImage(holed, 0, 0);
      bc.globalCompositeOperation = "destination-over";
      const tmp = document.createElement("canvas");
      for (let div = 2; div <= 64; div *= 2) {
        tmp.width = Math.max(1, Math.round(w / div));
        tmp.height = Math.max(1, Math.round(h / div));
        const tc = tmp.getContext("2d")!;
        tc.drawImage(holed, 0, 0, tmp.width, tmp.height);
        for (let i = 0; i < 3; i++) bc.drawImage(tmp, 0, 0, w, h);
      }
      bc.filter = `blur(${soft * 12}px)`;
      bc.drawImage(photo, 0, 0);
      out = { back, front };
    }
    if (this.planes.size > 4) this.planes.delete(this.planes.keys().next().value!);
    this.planes.set(key, out);
    return out;
  }

  /** Distorsion et parallaxe 3D : l'image de la séquence est recopiée pixel par pixel dans un tampon réduit selon l'appareil. */
  private warp = (clip: Clip, src: Source, t: number, local: number): Source => {
    const dis = clip.distort && clip.distort.amount > 0 ? clip.distort : null;
    const par = clip.kind === "photo" && clip.parallax && clip.parallax.depth > 0 ? clip.parallax : null;
    if ((!dis && !par) || !src.w || !src.h) return src;
    const animated = Boolean(par) || Boolean(dis && DISTORT_LABELS[dis.type].animated);
    const side = animated ? Math.round(TIER.side * 0.7) : TIER.side;
    const k = Math.min(1, side / Math.max(src.w, src.h));
    const w = Math.max(2, Math.round(src.w * k)), h = Math.max(2, Math.round(src.h * k));
    let buf = this.warps.get(clip.id);
    if (!buf || buf.canvas.width !== w || buf.canvas.height !== h) {
      const canvas = buf?.canvas ?? document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const cx = canvas.getContext("2d", { willReadFrequently: true });
      if (!cx) return src;
      buf = { canvas, cx, out: cx.createImageData(w, h), tmp: new Uint32Array(w * h) };
      if (this.warps.size > 4) this.warps.delete(this.warps.keys().next().value!);
      this.warps.set(clip.id, buf);
    }
    try {
      const cam = par ? parallaxCam(par.move, local / (clipLength(clip) || 1), local, par.speed) : null;
      const planes = par ? this.planesOf(clip, src, w, h) : null;
      if (par && cam && planes) {
        // Deux plans réels : le décor rebouché derrière, la personne détourée devant, chacun avec son déplacement.
        const pose = parallaxPlanes(cam, par.depth, w);
        buf.cx.setTransform(1, 0, 0, 1, 0, 0);
        buf.cx.clearRect(0, 0, w, h);
        for (const [layer, at] of [[planes.back, pose.back], [planes.front, pose.front]] as const) {
          buf.cx.setTransform(at.scale, 0, 0, at.scale, w / 2 - (w / 2) * at.scale + at.dx, h / 2 - (h / 2) * at.scale + at.dy);
          buf.cx.drawImage(layer, 0, 0);
        }
        buf.cx.setTransform(1, 0, 0, 1, 0, 0);
        if (!dis) return { el: buf.canvas, w, h };
      } else buf.cx.drawImage(src.el, 0, 0, w, h);
      // Sans personne détectée : profondeur estimée d'après le cadrage, déplacée pixel par pixel.
      const depth = par && !planes ? this.depthOf(clip, buf.canvas, w, h) : null;
      const img = buf.cx.getImageData(0, 0, w, h);
      let from: Uint32Array = new Uint32Array(img.data.buffer);
      const out = new Uint32Array(buf.out.data.buffer);
      const scratch = (name: string) => {
        let m = this.maps.get(name);
        if (!m || m.length !== w * h) { m = new Int32Array(w * h); this.maps.set(name, m); }
        return m;
      };
      if (par && cam && depth) {
        const map = parallaxMap(depth, w, h, cam, par.depth, scratch("parallaxe"));
        const to = dis ? buf.tmp : out;
        remap(from, to, map);
        from = to;
      }
      if (dis) {
        let map: Int32Array;
        if (DISTORT_LABELS[dis.type].animated) map = distortMap(dis.type, dis.amount, w, h, t * (dis.speed ?? 1), scratch("anime"));
        else {
          const key = `${dis.type}|${dis.amount}|${w}x${h}`;
          const known = this.maps.get(key);
          map = known ?? distortMap(dis.type, dis.amount, w, h);
          if (!known) {
            if (this.maps.size > 8) this.maps.delete(this.maps.keys().next().value!);
            this.maps.set(key, map);
          }
        }
        remap(from, out, map);
      }
      buf.cx.putImageData(buf.out, 0, 0);
    } catch {
      return src;
    }
    return { el: buf.canvas, w, h };
  };

  /** Compléments de chaque image : pistes supplémentaires, distorsion / parallaxe, mains, positions rapportées. */
  private more(tracks: ReadonlyMap<string, { clip: Clip; local: number; src: Source }>, playing = false): Pick<FrameExtra, "tracks" | "warp" | "hands" | "report"> {
    return { tracks, warp: this.warp, hands: (ctx) => (fxTracker.handsReady() ? fxTracker.hands(ctx.canvas, !playing) : null), report: this.report };
  }

  private trackVideo(key: string, src: string): HTMLVideoElement {
    let v = this.trackVideos.get(key);
    if (!v) {
      v = document.createElement("video");
      v.src = src;
      v.playsInline = true;
      v.preload = "auto";
      this.trackVideos.set(key, v);
    }
    return v;
  }
  /** Filigrane PANU incrusté à l'aperçu et à l'export ; retiré seulement pour un export Premium / Pro. */
  watermark = true;
  private mark(): { mark: CanvasImageSource | null } | Record<string, never> {
    return this.watermark ? { mark: this.logo } : {};
  }
  /** Effet de la bibliothèque à l'essai : visible à l'aperçu, jamais exporté. */
  fxTrial: { fx: string; amount: number } | null = null;
  /** Avant/après de l'aperçu seulement, jamais écrit dans un export. */
  compare = 0;
  private still: { t: number; src: Source | undefined; index: number; local: number; prev?: CanvasImageSource; layers: Map<string, Source>; tracks: Map<string, { clip: Clip; local: number; src: Source }> } | null = null;
  private fx(clock = 0, record = false): Pick<FrameExtra, "fx" | "compare"> {
    return { ...(record ? {} : { compare: this.compare }), fx: { trial: record ? null : this.fxTrial, clock, track: (ctx, needs) => (fxTracker.ready(needs) ? fxTracker.track(ctx, needs) : null) } };
  }
  /** Charge le suivi du corps ou du visage dont le projet et l'effet à l'essai ont besoin ; false s'il est indisponible. */
  prepareFx(): Promise<boolean> {
    const p = this.getProject();
    const ids = (p.effects ?? []).map((s) => s.fx);
    if (this.fxTrial) ids.push(this.fxTrial.fx);
    const base = fxNeeds(ids);
    const follows = [...p.layers, ...p.overlays].map((e) => e.follow?.type);
    const photos = [...p.clips, ...(p.videoTracks ?? []).flatMap((t) => t.clips)].some((c) => c.kind === "photo" && c.parallax && c.parallax.depth > 0);
    const needs = { corps: base.corps || photos, visage: base.visage || follows.includes("visage") };
    return Promise.all([
      needs.corps || needs.visage ? fxTracker.ensure(needs) : true,
      follows.includes("main") ? fxTracker.ensureHands() : true,
    ]).then((r) => r.every(Boolean));
  }
  /** Redessine l'image fixe affichée avec l'horloge `clock` : les effets s'animent sans lancer la lecture. */
  refresh(clock: number) {
    const s = this.still;
    if (s) drawFrame(this.ctx, this.getProject(), s.t, s.src, s.index, s.local, s.prev, { layers: s.layers, ...this.more(s.tracks), ...this.mark(), ...this.fx(clock) });
  }

  constructor(private canvas: HTMLCanvasElement, private getProject: () => Project) {
    this.ctx = canvas.getContext("2d")!;
    this.last = document.createElement("canvas");
    this.resize();
    void panuLogo().then((img) => { this.logo = img; });
  }

  private resize() {
    const p = this.getProject();
    const { w, h } = frameSize(p.format, p.quality);
    for (const c of [this.canvas, this.last]) {
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
    }
  }

  private video(clip: Clip): HTMLVideoElement {
    let v = this.videos.get(clip.src);
    if (!v) {
      v = document.createElement("video");
      v.src = clip.src;
      v.playsInline = true;
      v.preload = "auto";
      this.videos.set(clip.src, v);
    }
    return v;
  }

  private image(clip: { src: string }): Promise<HTMLImageElement> {
    let p = this.images.get(clip.src);
    if (!p) {
      p = loadImage(clip.src).then((img) => {
        this.loaded.set(clip.src, img);
        return img;
      });
      this.images.set(clip.src, p);
    }
    return p;
  }

  private layerVideo(l: MediaLayer): HTMLVideoElement {
    let v = this.layerVideos.get(l.id);
    if (!v) {
      v = document.createElement("video");
      v.src = l.src;
      v.playsInline = true;
      v.preload = "auto";
      this.layerVideos.set(l.id, v);
    }
    return v;
  }

  /** Vignette réelle : la séquence affichée, redessinée avec `patch` (effet, filtre…) dans `target`. */
  paintThumb(target: HTMLCanvasElement, patch: Partial<Clip>, lane?: { track: string; clip: Clip }): boolean {
    const p = this.getProject();
    const cur = this.current;
    const clip = lane ? lane.clip : cur ? p.clips[cur.index] : undefined;
    const src = lane ? this.laneNow.get(lane.track) : cur?.src;
    const ctx = target.getContext("2d");
    if (!src || !clip || !ctx) return false;
    const { ramp: _r, stab: _s, tracks: _t, mblur: _m, distort: _d, parallax: _p, ...plain } = clip;
    const { videoTracks: _v, beat: _b, markers: _k, ...rest } = p;
    const one: Project = { ...rest, clips: [{ ...plain, transition: "aucune", effectSeconds: 0, ...patch }], overlays: [], layers: [], effects: [] };
    drawFrame(ctx, one, 0.05, src, 0, 0.05, undefined, { size: { w: target.width, h: target.height } });
    return true;
  }

  /** Image de couverture en JPEG : image de la vidéo ou photo importée, avec le titre éventuel. */
  async coverBlob(cover: Cover): Promise<Blob | null> {
    const p = this.getProject();
    const { w, h } = frameSize(p.format, p.quality);
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d")!;
    if (cover.src) {
      const img = await this.image({ src: cover.src }).catch(() => null);
      if (!img) return null;
      const r = coverRect(img.naturalWidth, img.naturalHeight, w, h, 1, 0);
      ctx.drawImage(img, r.x, r.y, r.w, r.h);
    } else {
      await this.preview(Math.min(cover.time, Math.max(0, totalLength(p.clips) - 0.05)));
      ctx.drawImage(this.canvas, 0, 0, w, h);
    }
    if (cover.title.trim()) {
      drawOverlay(ctx, {
        id: "cover", kind: "texte", content: cover.title.trim(), start: 0, end: 1, x: 0.5, y: 0.82,
        size: Math.min(64, (720 * 0.9 * 1.7) / Math.max(8, cover.title.trim().length)), color: "#ffffff", animated: false, shadow: true,
      }, 0.5, w, h);
    }
    return new Promise((resolve) => c.toBlob(resolve, "image/jpeg", 0.86));
  }

  /** Volume du haut-parleur (0 pendant une voix off) ; l'export garde toujours le son. */
  setMonitor(level: number) {
    this.audioCtx();
    this.out!.gain.value = level;
  }

  private audioCtx() {
    if (!this.ac) {
      this.ac = new AudioContext();
      this.dest = this.ac.createMediaStreamDestination();
      this.out = this.ac.createGain();
      this.out.connect(this.ac.destination);
    }
    void this.ac.resume();
    return this.ac;
  }

  /** Branche un élément média une seule fois dans le mixeur (haut-parleur + export). */
  private route(key: string, el: HTMLMediaElement, effect: VoiceEffect = "aucun"): GainNode {
    const ac = this.audioCtx();
    const k = `${key}:${effect}`;
    let g = this.gains.get(k);
    if (!g) {
      const src = ac.createMediaElementSource(el);
      g = ac.createGain();
      buildVoiceChain(ac, src, effect).connect(g);
      g.connect(this.out!);
      g.connect(this.dest!);
      this.gains.set(k, g);
    }
    return g;
  }

  private audio(track: AudioTrack): HTMLAudioElement {
    const key = `${track.id}:${track.effect}`;
    let a = this.audios.get(key);
    if (!a) {
      a = new Audio(track.src);
      a.preload = "auto";
      this.audios.set(key, a);
    }
    const rate = track.effect === "grave" ? 0.8 : track.effect === "aigue" ? 1.35 : 1;
    a.playbackRate = rate;
    (a as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = rate === 1;
    return a;
  }

  private seekVideo(v: HTMLVideoElement, time: number): Promise<void> {
    return new Promise((resolve) => {
      const go = () => {
        if (Math.abs(v.currentTime - time) < 0.02 && v.readyState >= 2) return resolve();
        const done = () => resolve();
        v.addEventListener("seeked", done, { once: true });
        setTimeout(done, 1500);
        v.currentTime = time;
      };
      if (v.readyState >= 1) go();
      else {
        v.addEventListener("loadedmetadata", go, { once: true });
        setTimeout(resolve, 4000);
      }
    });
  }

  /** Image de la vidéo principale affichée en ce moment, à sa taille d'origine (arrêt sur image). */
  grabFrame(): Promise<Blob | null> {
    const s = this.still?.src;
    if (!s || !s.w || !s.h) return Promise.resolve(null);
    const c = document.createElement("canvas");
    c.width = s.w;
    c.height = s.h;
    const cx = c.getContext("2d");
    if (!cx) return Promise.resolve(null);
    try { cx.drawImage(s.el, 0, 0, s.w, s.h); } catch { return Promise.resolve(null); }
    return new Promise((resolve) => c.toBlob((b) => resolve(b), "image/jpeg", 0.92));
  }

  /** Affiche l'image fixe au temps t (sans transition : elle se voit à la lecture). */
  async preview(t: number, withoutTransition = false) {
    const mine = this.token;
    const p = this.getProject();
    this.resize();
    const at = locate(p.clips, t);
    if (!at) return drawFrame(this.ctx, p, t, undefined, 0, 0);
    const clip = p.clips[at.index]!;
    let prev: CanvasImageSource | undefined;
    if (!withoutTransition && at.index > 0 && clip.transition !== "aucune" && at.local < Math.min(transitionLength(clip), clipLength(clip))) {
      // Au curseur aussi, la transition reçoit la vraie dernière image de la séquence précédente (pas seulement pendant Lire).
      await this.preview(Math.max(0, at.offset - 0.001), true);
      if (mine !== this.token) return;
      this.last.getContext("2d")!.drawImage(this.canvas, 0, 0);
      prev = this.last;
    }
    let src: Source | undefined;
    if (clip.kind === "photo") {
      const img = await this.image(clip).catch(() => null);
      if (img) src = { el: img, w: img.naturalWidth, h: img.naturalHeight };
    } else {
      const v = this.video(clip);
      await this.seekVideo(v, Math.min(clip.end - 0.05, clipSource(clip, at.local)));
      src = { el: v, w: v.videoWidth, h: v.videoHeight };
    }
    const tracks = new Map<string, { clip: Clip; local: number; src: Source }>();
    for (const tr of p.videoTracks ?? []) {
      const e = tr.hidden ? null : trackClipAt(tr, t);
      if (!e) continue;
      if (e.clip.kind === "photo") {
        const img = await this.image(e.clip).catch(() => null);
        if (img) tracks.set(tr.id, { clip: e.clip, local: e.local, src: { el: img, w: img.naturalWidth, h: img.naturalHeight } });
      } else {
        const v = this.trackVideo(`${tr.id}|${e.clip.src}`, e.clip.src);
        await this.seekVideo(v, Math.min(e.clip.end - 0.05, clipSource(e.clip, e.local)));
        tracks.set(tr.id, { clip: e.clip, local: e.local, src: { el: v, w: v.videoWidth, h: v.videoHeight } });
      }
    }
    tracks.forEach((e, id) => this.laneNow.set(id, e.src));
    const layers = new Map<string, Source>();
    for (const l of p.layers) {
      if (t < l.start || t > l.end) continue;
      if (l.kind === "photo") {
        const img = await this.image(l).catch(() => null);
        if (img) layers.set(l.id, { el: img, w: img.naturalWidth, h: img.naturalHeight });
      } else {
        const v = this.layerVideo(l);
        await this.seekVideo(v, Math.min(Math.max(0, l.duration - 0.05), l.inPoint + (t - l.start)));
        layers.set(l.id, { el: v, w: v.videoWidth, h: v.videoHeight });
      }
    }
    await this.prepareFx();
    if (mine !== this.token) return;
    this.current = src ? { index: at.index, src } : null;
    this.still = { t, src, index: at.index, local: at.local, ...(prev ? { prev } : {}), layers, tracks };
    drawFrame(this.ctx, this.getProject(), t, src, at.index, at.local, prev, { layers, ...this.more(tracks), ...this.mark(), ...this.fx() });
  }

  stop() {
    this.token++;
    this.videos.forEach((v) => v.pause());
    this.layerVideos.forEach((v) => v.pause());
    this.trackVideos.forEach((v) => v.pause());
    this.audios.forEach((a) => a.pause());
  }

  /** Lit la timeline depuis `from` ; avec `record`, renvoie le fichier exporté (null si la lecture est interrompue). */
  async play(from: number, opts: { record?: boolean; onTime?: (t: number) => void; fps?: number; bitrate?: number } = {}): Promise<File | null> {
    this.stop();
    const mine = this.token;
    const alive = () => this.token === mine;
    const p = this.getProject();
    const total = totalLength(p.clips);
    if (!p.clips.length || total <= 0) return null;
    this.resize();
    this.audioCtx();
    this.logo = await panuLogo();
    await this.prepareFx();
    this.still = null;

    let recorder: MediaRecorder | null = null;
    const chunks: Blob[] = [];
    let mime = "";
    if (opts.record) {
      mime = pickRecorderMime((m) => MediaRecorder.isTypeSupported(m)) ?? "";
      if (!mime) throw new Error("Votre navigateur ne permet pas d'exporter une vidéo.");
      const stream = this.canvas.captureStream(opts.fps ?? 30);
      this.dest!.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: opts.bitrate ?? exportBitrate(p.quality ?? 720, total, VIDEO_MAX_BYTES) });
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.start(500);
    }

    const startedTracks = new Set<string>();
    const syncTracks = (t: number) => {
      for (const tr of p.tracks) {
        const a = this.audio(tr);
        const g = this.route(`a:${tr.id}`, a, tr.effect);
        g.gain.value = trackGain(tr, t, total);
        const end = trackEnd(tr, total);
        if (!startedTracks.has(tr.id) && t >= tr.at && t < end) {
          startedTracks.add(tr.id);
          a.currentTime = Math.max(0, (tr.start ?? 0) + (t - tr.at) * a.playbackRate);
          void a.play().catch(() => {});
        } else if (startedTracks.has(tr.id) && t >= end && !a.paused) a.pause();
      }
    };

    const extraClips = (p.videoTracks ?? []).flatMap((tr) => tr.clips);
    await Promise.all([...p.layers, ...extraClips].filter((l) => l.kind === "photo").map((l) => this.image(l).catch(() => null)));
    if (!alive()) return null;
    if (this.trail.canvas.width !== this.canvas.width || this.trail.canvas.height !== this.canvas.height) {
      this.trail.canvas.width = this.canvas.width;
      this.trail.canvas.height = this.canvas.height;
    }
    this.trail.primed = false;
    // Pistes vidéo supplémentaires : chaque piste lit sa séquence du moment, recalée si elle s'écarte de la timeline.
    const onAir = new Map<string, { clip: string; v: HTMLVideoElement }>();
    const trackSources = (t: number) => {
      const map = new Map<string, { clip: Clip; local: number; src: Source }>();
      for (const tr of p.videoTracks ?? []) {
        const e = tr.hidden ? null : trackClipAt(tr, t);
        const cur = onAir.get(tr.id);
        if (!e || e.clip.kind === "photo") {
          if (cur) { cur.v.pause(); onAir.delete(tr.id); }
          const img = e ? this.loaded.get(e.clip.src) : undefined;
          if (e && img) map.set(tr.id, { clip: e.clip, local: e.local, src: { el: img, w: img.naturalWidth, h: img.naturalHeight } });
          continue;
        }
        const key = `${tr.id}|${e.clip.src}`;
        const v = this.trackVideo(key, e.clip.src);
        const want = clipSource(e.clip, e.local);
        const rate = clipSpeedAt(e.clip, want);
        if (!cur || cur.clip !== e.clip.id) {
          if (cur && cur.v !== v) cur.v.pause();
          onAir.set(tr.id, { clip: e.clip.id, v });
          this.route(`t:${key}`, v).gain.value = tr.muted ? 0 : p.originalVolume * clipVolumeAt(e.clip, e.local);
          v.currentTime = want;
          v.playbackRate = rate;
          void v.play().catch(() => {});
        } else {
          if (Math.abs(v.playbackRate - rate) > 0.01) v.playbackRate = rate;
          if (Math.abs(v.currentTime - want) > 0.35 * Math.max(1, rate)) v.currentTime = want;
        }
        this.route(`t:${key}`, v).gain.value = tr.muted ? 0 : p.originalVolume * clipVolumeAt(e.clip, e.local);
        if (v.readyState >= 2) map.set(tr.id, { clip: e.clip, local: e.local, src: { el: v, w: v.videoWidth, h: v.videoHeight } });
      }
      map.forEach((e, id) => this.laneNow.set(id, e.src));
      return map;
    };
    const startedLayers = new Set<string>();
    const layerSources = (t: number) => {
      const map = new Map<string, Source>();
      for (const l of p.layers) {
        const on = t >= l.start && t < l.end;
        if (l.kind === "photo") {
          const img = this.loaded.get(l.src);
          if (on && img) map.set(l.id, { el: img, w: img.naturalWidth, h: img.naturalHeight });
          continue;
        }
        const v = this.layerVideo(l);
        if (on && !startedLayers.has(l.id)) {
          startedLayers.add(l.id);
          this.route(`l:${l.id}`, v).gain.value = l.volume;
          v.currentTime = l.inPoint + (t - l.start);
          void v.play().catch(() => {});
        } else if (!on && startedLayers.has(l.id) && !v.paused) v.pause();
        this.route(`l:${l.id}`, v).gain.value = on ? layerVolumeAt(l, t) : 0;
        if (on && v.readyState >= 2) map.set(l.id, { el: v, w: v.videoWidth, h: v.videoHeight });
      }
      return map;
    };

    let t = from;
    const first = locate(p.clips, from)!;
    let hasPrev = false;
    for (let i = first.index; i < p.clips.length && alive(); i++) {
      const clip = p.clips[i]!;
      const offset = i === first.index ? first.offset : t;
      const local0 = i === first.index ? first.local : 0;
      const len = clipLength(clip);
      const prev = hasPrev ? this.last : undefined;
      const paint = (src: Source, l: number, mediaTime?: number) => {
        t = offset + Math.min(l, len);
        if (clip.kind === "video") this.route(`v:${clip.src}`, this.video(clip)).gain.value = p.originalVolume * clipVolumeAt(clip, l);
        syncTracks(t);
        this.current = { index: i, src };
        drawFrame(this.ctx, p, t, src, i, Math.max(0, l), prev, {
          layers: layerSources(t), ...this.more(trackSources(t), true), trail: this.trail, ...(mediaTime !== undefined ? { mediaTime } : {}),
          ...this.mark(), ...this.fx(0, Boolean(opts.record)),
        });
        opts.onTime?.(t);
      };

      if (clip.kind === "photo") {
        const img = await this.image(clip).catch(() => null);
        if (!alive()) break;
        const src: Source | undefined = img ? { el: img, w: img.naturalWidth, h: img.naturalHeight } : undefined;
        const began = performance.now();
        await new Promise<void>((resolve) => {
          const tick = () => {
            if (!alive()) return resolve();
            const l = local0 + (performance.now() - began) / 1000;
            if (src) paint(src, l);
            if (l >= len) return resolve();
            requestAnimationFrame(tick);
          };
          tick();
        });
      } else {
        const v = this.video(clip);
        const g = this.route(`v:${clip.src}`, v);
        g.gain.value = p.originalVolume * clip.volume;
        await this.seekVideo(v, clipSource(clip, local0));
        if (!alive()) break;
        v.playbackRate = clipSpeedAt(clip, v.currentTime);
        // Instant exact de l'image affichée (quand le navigateur le fournit) : la stabilisation et le suivi d'objet s'y calent.
        let frameTime: number | null = null;
        let watching = true;
        const onFrame = (v as HTMLVideoElement & { requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number }) => void) => number }).requestVideoFrameCallback?.bind(v);
        let paintedAt = 0;
        const presented = document.createElement("canvas");
        presented.width = v.videoWidth; presented.height = v.videoHeight;
        const pc = presented.getContext("2d")!;
        // Chaque nouvelle image de la vidéo est dessinée au moment où le navigateur la présente, avec son instant exact.
        const watch = () => onFrame?.((_now, meta) => {
          if (!watching || !alive()) return;
          frameTime = meta.mediaTime;
          paintedAt = performance.now();
          pc.drawImage(v, 0, 0);
          paint({ el: presented, w: presented.width, h: presented.height }, clipLocal(clip, Math.min(clip.end, Math.max(clip.start, meta.mediaTime))), meta.mediaTime);
          watch();
        });
        watch();
        await v.play().catch(() => {});
        await new Promise<void>((resolve) => {
          let stalledSince = 0;
          let lastTime = -1;
          const tick = () => {
            if (!alive()) return resolve();
            // Courbe de vitesse : la cadence de lecture suit la courbe, et la position sur la timeline se déduit de l'image réellement affichée.
            const rate = clipSpeedAt(clip, v.currentTime);
            if (Math.abs(v.playbackRate - rate) > 0.01) v.playbackRate = rate;
            const l = clipLocal(clip, v.currentTime);
            const now = performance.now();
            // Sans nouvelle image depuis un instant (ralenti, navigateur sans ce signal), l'image en cours est redessinée pour que
            // textes, effets et calques continuent de s'animer.
            if (now - paintedAt > 120) {
              // Sans nouvelle image, ne jamais mélanger la vidéo courante avec l'horodatage d'une ancienne image.
              const image = typeof onFrame === "function" && frameTime !== null ? presented : v;
              paint({ el: image, w: v.videoWidth, h: v.videoHeight }, l, frameTime ?? v.currentTime);
            }
            // Un fichier illisible ne doit pas bloquer tout le montage.
            if (v.currentTime !== lastTime) {
              lastTime = v.currentTime;
              stalledSince = now;
            }
            if (v.currentTime >= clip.end - 0.04 || v.ended || now - stalledSince > 5000) {
              v.pause();
              watching = false;
              return resolve();
            }
            requestAnimationFrame(tick);
          };
          tick();
        });
      }
      if (!alive()) break;
      t = offset + len;
      this.last.getContext("2d")!.drawImage(this.canvas, 0, 0);
      hasPrev = true;
    }
    const finished = alive();
    if (finished) {
      opts.onTime?.(total);
      this.stop();
    }
    if (!recorder) return null;
    await new Promise<void>((r) => {
      recorder!.onstop = () => r();
      recorder!.stop();
    });
    if (!finished) return null;
    const base = mime.split(";")[0]!;
    return new File(chunks, `panu-montage-${Date.now()}.${base === "video/mp4" ? "mp4" : "webm"}`, { type: base });
  }

  dispose() {
    this.stop();
    this.videos.forEach((v) => v.removeAttribute("src"));
    this.layerVideos.forEach((v) => v.removeAttribute("src"));
    this.trackVideos.forEach((v) => v.removeAttribute("src"));
    void this.ac?.close();
  }
}

/** Charge la durée d'une vidéo importée (certains fichiers WebM annoncent Infinity). */
export function readVideoDuration(src: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onerror = () => reject(new Error("Cette vidéo ne peut pas être lue par votre navigateur."));
    v.onloadedmetadata = () => {
      if (Number.isFinite(v.duration)) return resolve(v.duration);
      v.currentTime = 1e7;
      v.ontimeupdate = () => {
        v.ontimeupdate = null;
        resolve(v.duration);
      };
    };
    v.src = src;
  });
}

/** Petite vignette d'une vidéo pour la timeline (null si le téléphone ne peut pas la lire). */
export function videoThumb(src: string): Promise<string | null> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    const giveUp = setTimeout(() => resolve(null), 5000);
    v.onerror = () => resolve(null);
    v.onloadeddata = () => {
      v.currentTime = Math.min(0.2, (v.duration || 1) / 2);
    };
    v.onseeked = () => {
      clearTimeout(giveUp);
      const c = document.createElement("canvas");
      c.width = 96;
      c.height = Math.max(1, Math.round((96 * v.videoHeight) / (v.videoWidth || 96)));
      c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
      try {
        resolve(c.toDataURL("image/jpeg", 0.6));
      } catch {
        resolve(null);
      }
    };
    v.src = src;
  });
}

/** Durée et forme d'onde d'un son (48 crêtes 0…1). La forme d'onde est omise pour les fichiers trop lourds à décoder sur un téléphone. */
export async function readAudioInfo(file: File): Promise<{ duration: number | null; peaks: number[] | null }> {
  if (file.size <= 12 * 1024 * 1024) {
    const ac = new AudioContext();
    try {
      const buf = await ac.decodeAudioData(await file.arrayBuffer());
      const data = buf.getChannelData(0);
      const n = Math.min(240, Math.max(24, Math.round(buf.duration * 8)));
      const size = Math.max(1, Math.floor(data.length / n));
      const peaks: number[] = [];
      for (let i = 0; i < n; i++) {
        let max = 0;
        for (let j = i * size; j < (i + 1) * size; j += 16) max = Math.max(max, Math.abs(data[j] ?? 0));
        peaks.push(max);
      }
      const top = Math.max(0.01, ...peaks);
      return { duration: buf.duration, peaks: peaks.map((v) => v / top) };
    } catch {
      /* format non décodable : on lit seulement la durée */
    } finally {
      void ac.close();
    }
  }
  const duration = await new Promise<number | null>((resolve) => {
    const a = new Audio();
    a.preload = "metadata";
    a.onloadedmetadata = () => resolve(Number.isFinite(a.duration) ? a.duration : null);
    a.onerror = () => resolve(null);
    a.src = URL.createObjectURL(file);
  });
  return { duration, peaks: null };
}

/** Dimensions d'une image ou d'une vidéo importée en superposition. */
export function readMediaSize(src: string, kind: "photo" | "video"): Promise<{ w: number; h: number; duration: number }> {
  if (kind === "photo") return loadImage(src).then((img) => ({ w: img.naturalWidth, h: img.naturalHeight, duration: 0 }));
  return new Promise((resolve, reject) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onerror = () => reject(new Error("Cette vidéo ne peut pas être lue par votre navigateur."));
    v.onloadedmetadata = () => resolve({ w: v.videoWidth || 1, h: v.videoHeight || 1, duration: Number.isFinite(v.duration) ? v.duration : 0 });
    v.src = src;
  });
}
