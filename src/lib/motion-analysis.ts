/** Analyses faites sur l'appareil pour le Studio (navigateur uniquement) : tremblements, suivi d'un objet, lecture inversée, battements.
 * Aucune image ni aucun son ne quitte le téléphone. */
import { pickRecorderMime } from "./editor-rules";
import {
  detectBeats, matchPatch, profiles, profileShift, renderTier, shakeAmount, type ObjectTrack, type Stab,
} from "./motion-engine";

type Progress = (done: number) => void;
/** Renvoie false quand l'analyse doit s'arrêter (outil fermé, autre séquence choisie). */
type Alive = () => boolean;

const tier = () => renderTier(navigator.hardwareConcurrency, (navigator as Navigator & { deviceMemory?: number }).deviceMemory);

function openVideo(src: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    const giveUp = setTimeout(() => reject(new Error("Cette vidéo met trop de temps à s'ouvrir sur cet appareil.")), 15000);
    v.onerror = () => { clearTimeout(giveUp); reject(new Error("Cette vidéo ne peut pas être lue par votre navigateur.")); };
    v.onloadeddata = () => { clearTimeout(giveUp); resolve(v); };
    v.src = src;
  });
}

/** Attend l'image réellement décodée à la position demandée et renvoie son instant (pas celui du seek). */
function seekTo(v: HTMLVideoElement, time: number): Promise<number> {
  return new Promise((resolve) => {
    if (Math.abs(v.currentTime - time) < 0.004 && v.readyState >= 2) return resolve(v.currentTime);
    let timestamp: number | null = null, sought = false, finished = false, handle = 0;
    const frame = v.requestVideoFrameCallback?.bind(v);
    const done = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      v.removeEventListener("seeked", seeked);
      if (handle) v.cancelVideoFrameCallback?.(handle);
      resolve(timestamp ?? v.currentTime);
    };
    const seeked = () => { sought = true; if (!frame || timestamp !== null) done(); };
    const timer = setTimeout(done, 2500);
    if (frame) handle = frame((_now, meta) => { timestamp = meta.mediaTime; if (sought) done(); });
    v.addEventListener("seeked", seeked, { once: true });
    v.currentTime = time;
  });
}

function close(v: HTMLVideoElement) {
  v.removeAttribute("src");
  v.load();
}

/** Image de la vidéo en niveaux de gris, à la taille w × h. */
function gray(cx: CanvasRenderingContext2D, v: HTMLVideoElement, w: number, h: number): Float32Array {
  cx.drawImage(v, 0, 0, w, h);
  const d = cx.getImageData(0, 0, w, h).data;
  const out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = 0.299 * d[i * 4]! + 0.587 * d[i * 4 + 1]! + 0.114 * d[i * 4 + 2]!;
  return out;
}

function scratch(w: number, h: number): CanvasRenderingContext2D {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const cx = c.getContext("2d", { willReadFrequently: true });
  if (!cx) throw new Error("Cet appareil ne permet pas d'analyser la vidéo.");
  return cx;
}

/** Mesure la trajectoire de l'image entre `from` et `to` (secondes du fichier) : la base de la stabilisation. */
export async function measureShake(src: string, from: number, to: number, onProgress: Progress, alive: Alive): Promise<Pick<Stab, "from" | "step" | "path" | "times"> & { shake: number } | null> {
  const v = await openVideo(src);
  try {
    // Une mesure par image jusqu'à 30 s de vidéo, plus espacée au-delà : les secousses rapides ne sont corrigées que si elles sont mesurées.
    const step = Math.max(1 / 30, (to - from) / 900);
    const n = Math.max(2, Math.floor((to - from) / step));
    // Relevés pris au milieu de chaque intervalle : un relevé posé pile sur un changement d'image tomberait au hasard sur l'une ou l'autre.
    const first = from + step / 2;
    const w = 192, h = Math.max(48, Math.min(342, Math.round((192 * v.videoHeight) / Math.max(1, v.videoWidth))));
    const cx = scratch(w, h);
    const path: [number, number][] = [];
    const times: number[] = [];
    let prev: { cols: Float32Array; rows: Float32Array } | null = null;
    let x = 0, y = 0;
    for (let i = 0; i < n; i++) {
      if (!alive()) return null;
      const stamp = await seekTo(v, Math.min(to - 0.01, first + i * step));
      times.push(stamp);
      const cur = profiles(gray(cx, v, w, h), w, h);
      if (prev) {
        x += profileShift(prev.cols, cur.cols, Math.round(w * 0.12)) / w;
        y += profileShift(prev.rows, cur.rows, Math.round(h * 0.12)) / h;
      }
      path.push([x, y]);
      prev = cur;
      onProgress((i + 1) / n);
    }
    return { from: first, step, path, ...(typeof v.requestVideoFrameCallback === "function" ? { times } : {}), shake: shakeAmount(path, 0.8 / step) };
  } finally {
    close(v);
  }
}

/** Suit le motif choisi au point (u, v) de l'image à l'instant `at`, en avant jusqu'à `to` puis en arrière jusqu'à `from`. */
export async function trackObject(
  src: string, from: number, to: number, at: number, u: number, vv: number, id: string, name: string, onProgress: Progress, alive: Alive,
): Promise<{ track: ObjectTrack; lost: number } | null> {
  const v = await openVideo(src);
  try {
    const step = Math.max(1 / 15, (to - from) / 600);
    const n = Math.max(2, Math.floor((to - from) / step) + 1);
    const i0 = Math.min(n - 1, Math.max(0, Math.round((at - from) / step)));
    const w = 160, h = Math.max(40, Math.min(284, Math.round((160 * v.videoHeight) / Math.max(1, v.videoWidth))));
    const cx = scratch(w, h);
    const tw = 22, th = 22;
    // Rayon de recherche : l'objet peut traverser 15 % de la largeur de l'image entre deux relevés.
    const range = Math.round(w * 0.15);
    const timeOf = (i: number) => Math.min(to - 0.02, from + i * step);
    const grab = (frame: Float32Array, px: number, py: number) => {
      const out = new Float32Array(tw * th);
      const x0 = Math.round(px - tw / 2), y0 = Math.round(py - th / 2);
      for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) out[y * tw + x] = frame[Math.min(h - 1, Math.max(0, y0 + y)) * w + Math.min(w - 1, Math.max(0, x0 + x))] ?? 0;
      return out;
    };
    await seekTo(v, timeOf(i0));
    const startX = Math.min(w - tw / 2, Math.max(tw / 2, u * w)), startY = Math.min(h - th / 2, Math.max(th / 2, vv * h));
    const first = grab(gray(cx, v, w, h), startX, startY);
    const pts: [number, number][] = new Array<[number, number]>(n).fill([u, vv]);
    pts[i0] = [startX / w, startY / h];
    let done = 0, lost = 0;
    const run = async (dir: 1 | -1) => {
      let tpl = first, px = startX, py = startY;
      for (let i = i0 + dir; i >= 0 && i < n; i += dir) {
        if (!alive()) return false;
        await seekTo(v, timeOf(i));
        const frame = gray(cx, v, w, h);
        const m = matchPatch(frame, w, h, tpl, tw, th, px, py, range);
        if (Number.isFinite(m.score) && m.score < 38) {
          px = m.x; py = m.y;
          // Le motif s'adapte lentement (changement d'éclairage ou de taille) tant que la correspondance est bonne.
          if (m.score < 14) { const now = grab(frame, px, py); tpl = tpl.map((val, k) => val * 0.88 + now[k]! * 0.12); }
        } else lost++;
        pts[i] = [px / w, py / h];
        onProgress(++done / Math.max(1, n - 1));
      }
      return true;
    };
    if (!(await run(1)) || !(await run(-1))) return null;
    return { track: { id, name, from, step, pts }, lost: lost / Math.max(1, n - 1) };
  } finally {
    close(v);
  }
}

export const REVERSE_MAX_SECONDS = 20;

/** Fabrique la lecture inversée de l'extrait [start, end] : les images sont relevées une à une puis rejouées à l'envers, son compris. */
export async function reverseVideo(src: string, file: Blob | undefined, start: number, end: number, name: string, onProgress: Progress, alive: Alive): Promise<File | null> {
  const span = end - start;
  if (span > REVERSE_MAX_SECONDS + 0.05) throw new Error(`La lecture inversée se fait sur ${REVERSE_MAX_SECONDS} s au plus : raccourcissez ou scindez la séquence.`);
  const mime = typeof MediaRecorder === "undefined" ? null : pickRecorderMime((m) => MediaRecorder.isTypeSupported(m));
  if (!mime) throw new Error("Ce navigateur ne permet pas de fabriquer une vidéo inversée.");
  const { modest } = tier();
  const fps = modest ? 20 : 24;
  const v = await openVideo(src);
  let ac: AudioContext | null = null;
  try {
    const k = Math.min(1, (modest ? 640 : 960) / Math.max(v.videoWidth, v.videoHeight));
    const w = Math.max(2, Math.round((v.videoWidth * k) / 2) * 2), h = Math.max(2, Math.round((v.videoHeight * k) / 2) * 2);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const cx = canvas.getContext("2d");
    if (!cx) throw new Error("Cet appareil ne permet pas de fabriquer une vidéo inversée.");
    const n = Math.max(2, Math.round(span * fps));
    const frames: Blob[] = [];
    for (let i = 0; i < n; i++) {
      if (!alive()) return null;
      await seekTo(v, Math.min(end - 0.02, start + i / fps));
      cx.drawImage(v, 0, 0, w, h);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
      if (!blob) throw new Error("Mémoire insuffisante pour inverser cette séquence : raccourcissez-la.");
      frames.push(blob);
      onProgress(((i + 1) / n) * 0.55);
    }
    // Son inversé : décodé puis retourné échantillon par échantillon ; une vidéo sans son lisible reste muette.
    ac = new AudioContext();
    let sound: AudioBuffer | null = null;
    try {
      const bytes = file ? await file.arrayBuffer() : await (await fetch(src)).arrayBuffer();
      const full = await ac.decodeAudioData(bytes);
      const a = Math.floor(start * full.sampleRate), b = Math.min(full.length, Math.floor(end * full.sampleRate));
      if (b - a > 100) {
        sound = ac.createBuffer(full.numberOfChannels, b - a, full.sampleRate);
        for (let ch = 0; ch < full.numberOfChannels; ch++) sound.getChannelData(ch).set(full.getChannelData(ch).slice(a, b).reverse());
      }
    } catch { /* pas de piste son décodable */ }
    if (!alive()) return null;
    const stream = canvas.captureStream(fps);
    const dest = ac.createMediaStreamDestination();
    let player: AudioBufferSourceNode | null = null;
    if (sound) {
      player = ac.createBufferSource();
      player.buffer = sound;
      player.connect(dest);
      dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    }
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: modest ? 3_500_000 : 6_000_000 });
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const draw = async (i: number) => {
      const bmp = await createImageBitmap(frames[n - 1 - i]!);
      cx.drawImage(bmp, 0, 0, w, h);
      bmp.close();
    };
    await draw(0);
    await ac.resume().catch(() => undefined);
    rec.start(500);
    player?.start();
    const began = performance.now();
    let shown = 0, stopped = false;
    while (true) {
      if (!alive()) { stopped = true; break; }
      const i = Math.floor(((performance.now() - began) / 1000) * fps);
      if (i >= n) break;
      if (i !== shown) { await draw(i); shown = i; }
      onProgress(0.55 + 0.45 * (i / n));
      await new Promise((r) => setTimeout(r, 1000 / fps / 2));
    }
    await new Promise<void>((r) => { rec.onstop = () => r(); rec.stop(); });
    stream.getTracks().forEach((tr) => tr.stop());
    if (stopped) return null;
    const base = mime.split(";")[0]!;
    return new File(chunks, `inverse-${name.replace(/\.[a-z0-9]+$/i, "")}.${base === "video/mp4" ? "mp4" : "webm"}`, { type: base });
  } finally {
    close(v);
    void ac?.close();
  }
}

/** Battements et tempo d'un fichier son (secondes dans le fichier). */
export async function analyseBeats(file: Blob): Promise<{ bpm: number | null; beats: number[] }> {
  if (file.size > 40 * 1024 * 1024) throw new Error("Ce son est trop lourd pour être analysé sur le téléphone (40 Mo au plus).");
  const ac = new AudioContext();
  try {
    const buf = await ac.decodeAudioData(await file.arrayBuffer());
    const left = buf.getChannelData(0);
    const right = buf.numberOfChannels > 1 ? buf.getChannelData(1) : null;
    const mono = right ? left.map((val, i) => (val + right[i]!) / 2) : left;
    return detectBeats(mono, buf.sampleRate);
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("Ce son")) throw e;
    throw new Error("Ce son ne peut pas être décodé par ce navigateur.");
  } finally {
    void ac.close();
  }
}
