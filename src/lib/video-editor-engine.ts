/** Moteur de lecture et d'export du montage (navigateur uniquement) : canvas au format du projet + Web Audio. */
import { drawWatermark, panuLogo } from "./watermark";
import {
  clipLength, coverRect, elementPose, filterCss, fitRect, FONT_CSS, frameSize, exportBitrate, locate, motionAt, pickRecorderMime,
  totalLength, trackEnd, trackGain, transitionLength,
  type AudioTrack, type Clip, type Cover, type MediaLayer, type Overlay, type Project, type VoiceEffect,
} from "./editor-rules";
import { applyChroma, BLEND_OPS, coverCrop, maskPoints } from "./effect-engine";
import { activeFx, FX_BY_ID, fxNeeds } from "./fx-library";
import { drawFx, type FxTrack } from "./fx-render";
import { fxTracker } from "./fx-tracker";
import { VIDEO_MAX_BYTES } from "./video-rules";

export type { AudioTrack, Overlay, Project, VoiceEffect };

export const VOICE_EFFECT_LABELS: Record<VoiceEffect, string> = {
  aucun: "Naturelle", grave: "Grave", aigue: "Aiguë", robot: "Robot", echo: "Écho", radio: "Radio", reverb: "Réverbération",
};

interface Source {
  el: CanvasImageSource;
  w: number;
  h: number;
}
export interface FrameExtra {
  layers?: ReadonlyMap<string, Source>;
  size?: { w: number; h: number };
  /** Filigrane PANU : `null` = nom seul (logo non chargé), absent = aucun filigrane. */
  mark?: CanvasImageSource | null;
  /** Effets de la bibliothèque : effet à l'essai (jamais exporté), horloge de l'aperçu fixe et suivi corps / visage. */
  fx?: { trial?: { fx: string; amount: number } | null; clock?: number; track?: (ctx: CanvasRenderingContext2D, needs: { corps: boolean; visage: boolean }) => FxTrack | null };
}

/** Valeur pseudo-aléatoire stable 0…1 (les particules gardent la même trajectoire à l'aperçu et à l'export). */
const rnd = (i: number) => {
  const v = Math.sin(i * 12.9898) * 43758.5453;
  return v - Math.floor(v);
};

function drawOverlay(ctx: CanvasRenderingContext2D, o: Overlay, t: number, W: number, H: number) {
  const pose = elementPose(o, t);
  if (pose.alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = pose.alpha;
  const size = o.size * (Math.min(W, H) / 720);
  ctx.translate((o.x + pose.dx) * W, (o.y + pose.dy) * H);
  ctx.rotate((((o.rotation ?? 0) + pose.rot) * Math.PI) / 180);
  ctx.scale(pose.scale, pose.scale);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (o.kind === "sticker") {
    ctx.font = `${size}px sans-serif`;
    ctx.fillText(o.content, 0, 0);
  } else {
    const title = o.kind === "texte";
    ctx.font = `${title ? 800 : 600} ${size}px ${FONT_CSS[o.font ?? "moderne"]}`;
    const shown = pose.chars < 1 ? o.content.slice(0, Math.ceil(o.content.length * pose.chars)) : o.content;
    const count = o.content.split("\n").length;
    const background = o.background ?? !title;
    const outline = o.outline ?? title;
    shown.split("\n").forEach((line, i) => {
      if (!line) return;
      const ly = (i - (count - 1) / 2) * size * 1.2;
      if (background) {
        const w = ctx.measureText(line).width + size * 0.7;
        ctx.fillStyle = "rgba(0,0,0,0.6)";
        ctx.fillRect(-w / 2, ly - size * 0.65, w, size * 1.3);
      }
      if (o.shadow) {
        ctx.shadowColor = "rgba(0,0,0,0.75)";
        ctx.shadowBlur = size / 5;
        ctx.shadowOffsetY = size / 12;
      }
      if (outline) {
        ctx.lineWidth = Math.max(3, size / 8);
        ctx.lineJoin = "round";
        ctx.strokeStyle = "rgba(0,0,0,0.8)";
        ctx.strokeText(line, 0, ly);
      }
      ctx.fillStyle = o.color;
      ctx.fillText(line, 0, ly);
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
    });
  }
  ctx.restore();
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
  const sign = `${l.src}|${c.color}|${c.tolerance}|${c.softness}|${w}x${h}|${l.cover ? l.aspect : 0}`;
  if (l.kind === "photo" && entry.sign === sign) return entry.canvas;
  const cv = entry.canvas;
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const cx = cv.getContext("2d", { willReadFrequently: true });
  if (!cx) return null;
  try {
    cx.clearRect(0, 0, w, h);
    cx.drawImage(src.el, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h);
    const img = cx.getImageData(0, 0, w, h);
    applyChroma(img.data, c);
    cx.putImageData(img, 0, 0);
  } catch {
    return null;
  }
  entry.sign = sign;
  return cv;
}

function drawLayer(ctx: CanvasRenderingContext2D, l: MediaLayer, src: Source, t: number, W: number, H: number) {
  const pose = elementPose(l, t);
  if (pose.alpha <= 0 || !src.w || !src.h) return;
  const w = l.width * W;
  const h = w / (l.aspect || src.w / src.h);
  const crop = l.cover ? coverCrop(src.w, src.h, l.aspect || 1) : { sx: 0, sy: 0, sw: src.w, sh: src.h };
  ctx.save();
  ctx.globalAlpha = pose.alpha * l.opacity;
  if (l.blend && l.blend !== "normal") ctx.globalCompositeOperation = BLEND_OPS[l.blend];
  ctx.translate((l.x + pose.dx) * W, (l.y + pose.dy) * H);
  ctx.rotate(((l.rotation + pose.rot) * Math.PI) / 180);
  ctx.scale(pose.scale, pose.scale);
  const mask = l.mask && l.mask !== "aucun" ? maskPoints(l.mask) : null;
  if (!mask && l.glow) {
    ctx.shadowColor = "rgba(255,225,140,0.95)";
    ctx.shadowBlur = (l.glow * 60 * W) / 720;
  }
  if (mask) {
    ctx.beginPath();
    mask.forEach(([mx, my], i) => (i ? ctx.lineTo(-w / 2 + mx * w, -h / 2 + my * h) : ctx.moveTo(-w / 2 + mx * w, -h / 2 + my * h)));
    ctx.closePath();
    ctx.clip();
  }
  if (l.blur) ctx.filter = `blur(${((l.blur * 24 * W) / 720).toFixed(1)}px)`;
  const cut = chromaSource(l, src, crop);
  if (cut) ctx.drawImage(cut, -w / 2, -h / 2, w, h);
  else ctx.drawImage(src.el, crop.sx, crop.sy, crop.sw, crop.sh, -w / 2, -h / 2, w, h);
  ctx.restore();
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
export function drawFrame(
  ctx: CanvasRenderingContext2D, project: Project, t: number, src: Source | undefined, index: number, local: number,
  prev?: CanvasImageSource, extra: FrameExtra = {},
) {
  const { w: W, h: H } = extra.size ?? frameSize(project.format, project.quality);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  const clip = project.clips[index];
  if (clip && src && src.w && src.h) {
    const len = clipLength(clip) || 1;
    const m = motionAt(clip, local / len);
    const trLen = transitionLength(clip);
    const inTransition = Boolean(prev) && index > 0 && clip.transition !== "aucune" && local < trLen;
    const tr = inTransition ? local / trLen : 1;
    const k = Math.min(1, Math.max(0.2, clip.effectAmount ?? 1));
    const fx = !clip.effectSeconds || local < clip.effectSeconds ? clip.effect : "aucun";
    if (inTransition && prev) ctx.drawImage(prev, 0, 0, W, H);
    ctx.save();
    if (inTransition) {
      if (clip.transition === "fondu" || clip.transition === "zoom" || clip.transition === "rotation" || clip.transition === "flou") ctx.globalAlpha = tr;
      if (clip.transition === "glitch") ctx.globalAlpha = tr > 0.5 || Math.sin(t * 90) > 0 ? 1 : 0.15;
      if (clip.transition === "balayage" || clip.transition === "masque") {
        ctx.beginPath();
        if (clip.transition === "balayage") ctx.rect(0, 0, W * tr, H);
        else ctx.arc(W / 2, H / 2, Math.hypot(W, H) * 0.5 * tr, 0, Math.PI * 2);
        ctx.clip();
      }
      if (clip.transition === "glissement") ctx.translate((1 - tr) * W, 0);
      if (clip.transition === "glissement-haut") ctx.translate(0, (1 - tr) * H);
      if (clip.transition === "rotation") {
        ctx.translate(W / 2, H / 2);
        ctx.rotate((1 - tr) * -0.6);
        ctx.scale(0.5 + 0.5 * tr, 0.5 + 0.5 * tr);
        ctx.translate(-W / 2, -H / 2);
      }
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, W, H);
    }
    if (fx === "secousse") ctx.translate(Math.sin(t * 47) * W * 0.012 * k, Math.cos(t * 39) * H * 0.008 * k);
    const zoom = m.zoom * (inTransition && clip.transition === "zoom" ? 1 + 0.35 * (1 - tr) : 1)
      * (fx === "secousse" ? 1 + 0.04 * k : 1)
      * (fx === "pulsation" ? 1 + 0.1 * k * Math.abs(Math.sin(t * Math.PI * 2)) : 1);
    if (project.fit === "arriere-plan") {
      const b = coverRect(src.w, src.h, W, H, 1.2, 0);
      ctx.save();
      ctx.filter = "blur(26px) brightness(0.6)";
      ctx.drawImage(src.el, b.x, b.y, b.w, b.h);
      ctx.restore();
    }
    const r = fitRect(project.fit, src.w, src.h, W, H, zoom, m.pan);
    const extraCss = [
      fx === "flou" ? `blur(${((8 * k * W) / 720).toFixed(1)}px)` : "",
      fx === "cinema" ? "contrast(1.1) saturate(0.9)" : "",
      inTransition && clip.transition === "flou" ? `blur(${(((1 - tr) * 22 * W) / 720).toFixed(1)}px)` : "",
    ].filter(Boolean).join(" ");
    const amount = Math.min(1, Math.max(0, clip.filterAmount ?? 1));
    ctx.save();
    if (fx === "miroir") {
      ctx.translate(W, 0);
      ctx.scale(-1, 1);
    }
    if (clip.filter !== "aucun" && amount < 1) {
      ctx.filter = filterCss("aucun", clip.adjust, extraCss);
      ctx.drawImage(src.el, r.x, r.y, r.w, r.h);
      ctx.globalAlpha *= amount;
    }
    if (clip.filter === "aucun" || amount > 0) {
      ctx.filter = filterCss(clip.filter, clip.adjust, extraCss);
      ctx.drawImage(src.el, r.x, r.y, r.w, r.h);
    }
    ctx.restore();
    const temp = clip.adjust.temperature ?? 0;
    if (temp !== 0) {
      ctx.save();
      ctx.globalCompositeOperation = "soft-light";
      ctx.fillStyle = temp > 0 ? `rgba(255,140,0,${Math.min(1, temp) * 0.55})` : `rgba(0,110,255,${Math.min(1, -temp) * 0.55})`;
      ctx.fillRect(Math.max(0, r.x), Math.max(0, r.y), Math.min(W, r.w), Math.min(H, r.h));
      ctx.restore();
    }
    drawEffect(ctx, fx, t, W, H, k);
    ctx.restore();
    if (fx === "glitch") drawGlitch(ctx, t, W, H, k);
    if (inTransition && clip.transition === "glitch") drawGlitch(ctx, t, W, H, 1 - tr);
    if (inTransition && clip.transition === "flash") {
      ctx.fillStyle = `rgba(255,255,255,${1 - tr})`;
      ctx.fillRect(0, 0, W, H);
    }
    const fxList: { fx: string; amount: number }[] = activeFx(project.effects, t);
    if (extra.fx?.trial && FX_BY_ID.has(extra.fx.trial.fx)) fxList.push(extra.fx.trial);
    if (fxList.length) {
      const needs = fxNeeds(fxList.map((s) => s.fx));
      const track = needs.corps || needs.visage ? extra.fx?.track?.(ctx, needs) ?? null : null;
      for (const s of fxList) drawFx(ctx, s.fx, t + (extra.fx?.clock ?? 0), W, H, s.amount, track, FX_BY_ID.get(s.fx)!.needs);
    }
  }
  for (const l of project.layers) {
    const ls = extra.layers?.get(l.id);
    if (ls) drawLayer(ctx, l, ls, t, W, H);
  }
  for (const o of project.overlays) drawOverlay(ctx, o, t, W, H);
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
  /** Filigrane PANU incrusté à l'aperçu et à l'export ; retiré seulement pour un export Premium / Pro. */
  watermark = true;
  private mark(): { mark: CanvasImageSource | null } | Record<string, never> {
    return this.watermark ? { mark: this.logo } : {};
  }
  /** Effet de la bibliothèque à l'essai : visible à l'aperçu, jamais exporté. */
  fxTrial: { fx: string; amount: number } | null = null;
  private still: { t: number; src: Source | undefined; index: number; local: number; layers: Map<string, Source> } | null = null;
  private fx(clock = 0, record = false): Pick<FrameExtra, "fx"> {
    return { fx: { trial: record ? null : this.fxTrial, clock, track: (ctx, needs) => (fxTracker.ready(needs) ? fxTracker.track(ctx, needs) : null) } };
  }
  /** Charge le suivi du corps ou du visage dont le projet et l'effet à l'essai ont besoin ; false s'il est indisponible. */
  prepareFx(): Promise<boolean> {
    const ids = (this.getProject().effects ?? []).map((s) => s.fx);
    if (this.fxTrial) ids.push(this.fxTrial.fx);
    const needs = fxNeeds(ids);
    return needs.corps || needs.visage ? fxTracker.ensure(needs) : Promise.resolve(true);
  }
  /** Redessine l'image fixe affichée avec l'horloge `clock` : les effets s'animent sans lancer la lecture. */
  refresh(clock: number) {
    const s = this.still;
    if (s) drawFrame(this.ctx, this.getProject(), s.t, s.src, s.index, s.local, undefined, { layers: s.layers, ...this.mark(), ...this.fx(clock) });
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
  paintThumb(target: HTMLCanvasElement, patch: Partial<Clip>): boolean {
    const p = this.getProject();
    const cur = this.current;
    const clip = cur ? p.clips[cur.index] : undefined;
    const ctx = target.getContext("2d");
    if (!cur || !clip || !ctx) return false;
    const one: Project = { ...p, clips: [{ ...clip, transition: "aucune", effectSeconds: 0, ...patch }], overlays: [], layers: [], effects: [] };
    drawFrame(ctx, one, 0.05, cur.src, 0, 0.05, undefined, { size: { w: target.width, h: target.height } });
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
  async preview(t: number) {
    const mine = this.token;
    const p = this.getProject();
    this.resize();
    const at = locate(p.clips, t);
    if (!at) return drawFrame(this.ctx, p, t, undefined, 0, 0);
    const clip = p.clips[at.index]!;
    let src: Source | undefined;
    if (clip.kind === "photo") {
      const img = await this.image(clip).catch(() => null);
      if (img) src = { el: img, w: img.naturalWidth, h: img.naturalHeight };
    } else {
      const v = this.video(clip);
      await this.seekVideo(v, Math.min(clip.end - 0.05, clip.start + at.local * clip.speed));
      src = { el: v, w: v.videoWidth, h: v.videoHeight };
    }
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
    this.still = { t, src, index: at.index, local: at.local, layers };
    drawFrame(this.ctx, this.getProject(), t, src, at.index, at.local, undefined, { layers, ...this.mark(), ...this.fx() });
  }

  stop() {
    this.token++;
    this.videos.forEach((v) => v.pause());
    this.layerVideos.forEach((v) => v.pause());
    this.audios.forEach((a) => a.pause());
  }

  /** Lit la timeline depuis `from` ; avec `record`, renvoie le fichier exporté (null si la lecture est interrompue). */
  async play(from: number, opts: { record?: boolean; onTime?: (t: number) => void } = {}): Promise<File | null> {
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
      const stream = this.canvas.captureStream(30);
      this.dest!.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: exportBitrate(p.quality ?? 720, total, VIDEO_MAX_BYTES) });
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

    await Promise.all(p.layers.filter((l) => l.kind === "photo").map((l) => this.image(l).catch(() => null)));
    if (!alive()) return null;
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
      const paint = (src: Source, l: number) => {
        t = offset + Math.min(l, len);
        syncTracks(t);
        this.current = { index: i, src };
        drawFrame(this.ctx, p, t, src, i, Math.max(0, l), prev, { layers: layerSources(t), ...this.mark(), ...this.fx(0, Boolean(opts.record)) });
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
        await this.seekVideo(v, clip.start + local0 * clip.speed);
        if (!alive()) break;
        v.playbackRate = clip.speed;
        await v.play().catch(() => {});
        await new Promise<void>((resolve) => {
          let stalledSince = 0;
          let lastTime = -1;
          const tick = () => {
            if (!alive()) return resolve();
            const l = (v.currentTime - clip.start) / clip.speed;
            paint({ el: v, w: v.videoWidth, h: v.videoHeight }, l);
            // Un fichier illisible ne doit pas bloquer tout le montage.
            const now = performance.now();
            if (v.currentTime !== lastTime) {
              lastTime = v.currentTime;
              stalledSince = now;
            }
            if (v.currentTime >= clip.end - 0.04 || v.ended || now - stalledSince > 5000) {
              v.pause();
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
