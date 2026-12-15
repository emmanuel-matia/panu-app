/** Moteur de lecture et d'export du montage (navigateur uniquement) : canvas au format du projet + Web Audio. */
import {
  clipLength, coverRect, filterCss, fitRect, FORMATS, locate, motionAt, overlayAlpha, pickRecorderMime, totalLength,
  TRANSITION_SECONDS, type AudioTrack, type Clip, type Overlay, type Project, type VoiceEffect,
} from "./editor-rules";

export type { AudioTrack, Overlay, Project, VoiceEffect };

export const VOICE_EFFECT_LABELS: Record<VoiceEffect, string> = {
  aucun: "Naturelle", grave: "Grave", aigue: "Aiguë", robot: "Robot", echo: "Écho", radio: "Radio",
};

interface Source {
  el: CanvasImageSource;
  w: number;
  h: number;
}

function drawOverlay(ctx: CanvasRenderingContext2D, o: Overlay, t: number, W: number, H: number) {
  const alpha = overlayAlpha(t, o.start, o.end, o.animated);
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  const size = o.size * (Math.min(W, H) / 720);
  const x = o.x * W;
  const y = o.y * H;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (o.kind === "sticker") {
    ctx.font = `${size}px sans-serif`;
    ctx.fillText(o.content, x, y);
  } else {
    ctx.font = `${o.kind === "texte" ? 800 : 600} ${size}px system-ui, sans-serif`;
    const lines = o.content.split("\n");
    lines.forEach((line, i) => {
      const ly = y + (i - (lines.length - 1) / 2) * size * 1.2;
      if (o.kind === "sous-titre") {
        const w = ctx.measureText(line).width + size;
        ctx.fillStyle = "rgba(0,0,0,0.6)";
        ctx.fillRect(x - w / 2, ly - size * 0.65, w, size * 1.3);
      } else {
        ctx.lineWidth = Math.max(3, size / 8);
        ctx.strokeStyle = "rgba(0,0,0,0.75)";
        ctx.strokeText(line, x, ly);
      }
      ctx.fillStyle = o.color;
      ctx.fillText(line, x, ly);
    });
  }
  ctx.restore();
}

function drawEffect(ctx: CanvasRenderingContext2D, effect: Clip["effect"], t: number, W: number, H: number) {
  if (effect === "vignette") {
    const far = Math.max(W, H);
    const g = ctx.createRadialGradient(W / 2, H / 2, far * 0.25, W / 2, H / 2, far * 0.7);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,0.75)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  } else if (effect === "lignes") {
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    for (let y = (t * 40) % 6; y < H; y += 6) ctx.fillRect(0, y, W, 2);
  } else if (effect === "lueur") {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const g = ctx.createLinearGradient(0, 0, W, H);
    const k = 0.18 + 0.1 * Math.sin(t * 2);
    g.addColorStop(0, `rgba(255,140,60,${k})`);
    g.addColorStop(1, `rgba(120,80,255,${k})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  } else if (effect === "grain") {
    for (let i = 0; i < 700; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.14)";
      ctx.fillRect(Math.random() * W, Math.random() * H, 2, 2);
    }
  }
}

/** Dessine une image de la timeline. `prev` est la dernière image de la séquence précédente (transitions). */
export function drawFrame(
  ctx: CanvasRenderingContext2D, project: Project, t: number, src: Source | undefined, index: number, local: number,
  prev?: CanvasImageSource,
) {
  const { w: W, h: H } = FORMATS[project.format];
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  const clip = project.clips[index];
  if (clip && src && src.w && src.h) {
    const len = clipLength(clip) || 1;
    const m = motionAt(clip, local / len);
    const inTransition = Boolean(prev) && index > 0 && clip.transition !== "aucune" && local < TRANSITION_SECONDS;
    const tr = inTransition ? local / TRANSITION_SECONDS : 1;
    if (inTransition && prev) ctx.drawImage(prev, 0, 0, W, H);
    ctx.save();
    if (inTransition) {
      if (clip.transition === "fondu" || clip.transition === "zoom" || clip.transition === "rotation") ctx.globalAlpha = tr;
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
    if (clip.effect === "secousse") ctx.translate(Math.sin(t * 47) * W * 0.012, Math.cos(t * 39) * H * 0.008);
    const zoom = m.zoom * (inTransition && clip.transition === "zoom" ? 1 + 0.35 * (1 - tr) : 1) * (clip.effect === "secousse" ? 1.04 : 1);
    if (project.fit === "arriere-plan") {
      const b = coverRect(src.w, src.h, W, H, 1.2, 0);
      ctx.save();
      ctx.filter = "blur(26px) brightness(0.6)";
      ctx.drawImage(src.el, b.x, b.y, b.w, b.h);
      ctx.restore();
    }
    const r = fitRect(project.fit, src.w, src.h, W, H, zoom, m.pan);
    ctx.save();
    ctx.filter = filterCss(clip.filter, clip.adjust);
    if (clip.effect === "miroir") {
      ctx.translate(W, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(src.el, r.x, r.y, r.w, r.h);
    ctx.restore();
    drawEffect(ctx, clip.effect, t, W, H);
    ctx.restore();
    if (inTransition && clip.transition === "flash") {
      ctx.fillStyle = `rgba(255,255,255,${1 - tr})`;
      ctx.fillRect(0, 0, W, H);
    }
  }
  for (const o of project.overlays) drawOverlay(ctx, o, t, W, H);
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
  private token = 0;
  private ctx: CanvasRenderingContext2D;
  private last: HTMLCanvasElement;

  constructor(private canvas: HTMLCanvasElement, private getProject: () => Project) {
    this.ctx = canvas.getContext("2d")!;
    this.last = document.createElement("canvas");
    this.resize();
  }

  private resize() {
    const { w, h } = FORMATS[this.getProject().format];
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

  private image(clip: Clip): Promise<HTMLImageElement> {
    let p = this.images.get(clip.src);
    if (!p) {
      p = loadImage(clip.src);
      this.images.set(clip.src, p);
    }
    return p;
  }

  private audioCtx() {
    if (!this.ac) {
      this.ac = new AudioContext();
      this.dest = this.ac.createMediaStreamDestination();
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
      g.connect(ac.destination);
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
    if (mine !== this.token) return;
    drawFrame(this.ctx, this.getProject(), t, src, at.index, at.local);
  }

  stop() {
    this.token++;
    this.videos.forEach((v) => v.pause());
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

    let recorder: MediaRecorder | null = null;
    const chunks: Blob[] = [];
    let mime = "";
    if (opts.record) {
      mime = pickRecorderMime((m) => MediaRecorder.isTypeSupported(m)) ?? "";
      if (!mime) throw new Error("Votre navigateur ne permet pas d'exporter une vidéo.");
      const stream = this.canvas.captureStream(30);
      this.dest!.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_500_000 });
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.start(500);
    }

    const startedTracks = new Set<string>();
    const syncTracks = (t: number) => {
      for (const tr of p.tracks) {
        const a = this.audio(tr);
        const g = this.route(`a:${tr.id}`, a, tr.effect);
        g.gain.value = tr.volume;
        if (!startedTracks.has(tr.id) && t >= tr.at) {
          startedTracks.add(tr.id);
          a.currentTime = Math.max(0, (t - tr.at) * a.playbackRate);
          void a.play().catch(() => {});
        }
      }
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
        drawFrame(this.ctx, p, t, src, i, Math.max(0, l), prev);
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
