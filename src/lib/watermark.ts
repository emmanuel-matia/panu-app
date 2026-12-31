import logoUrl from "@/assets/panu-logo-320.webp";

import { pickRecorderMime } from "./editor-rules";
import { watermarkBox } from "./watermark-rules";

/** Filigrane PANU incrusté dans les fichiers exportés (navigateur uniquement). Logo officiel, jamais redessiné. */
let logo: Promise<HTMLImageElement | null> | null = null;
export function panuLogo(): Promise<HTMLImageElement | null> {
  logo ??= new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = logoUrl;
  });
  return logo;
}

export const MARK_VIDEO = "PANU";
export const MARK_IMAGE = "Créé avec PANU";

/** Dessine le logo officiel et le nom PANU ; sans logo chargé, le nom seul. */
export function drawWatermark(ctx: CanvasRenderingContext2D, W: number, H: number, img: CanvasImageSource | null, text: string = MARK_VIDEO) {
  const b = watermarkBox(W, H);
  ctx.save();
  ctx.globalAlpha = 0.82;
  ctx.font = `700 ${b.font}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const textW = ctx.measureText(text).width;
  const logoW = img ? b.logo + b.gap : 0;
  const x = b.anchor === "top-left" ? b.x : b.x - logoW - textW;
  if (img) {
    const r = b.logo * 0.22;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, b.y, b.logo, b.logo, r);
    ctx.clip();
    ctx.drawImage(img, x, b.y, b.logo, b.logo);
    ctx.restore();
  }
  ctx.shadowColor = "rgba(0,0,0,0.65)";
  ctx.shadowBlur = Math.max(2, b.font * 0.25);
  ctx.shadowOffsetY = 1;
  ctx.fillStyle = "#fff";
  ctx.fillText(text, x + logoW, b.y + b.logo / 2);
  ctx.restore();
}

/** Image filigranée, aux dimensions d'origine. */
export async function watermarkImage(blob: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(blob).catch(() => null);
  if (!bitmap) throw new Error("Cette image ne peut pas être lue par votre appareil.");
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Filigrane impossible sur cet appareil.");
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  drawWatermark(ctx, canvas.width, canvas.height, await panuLogo(), MARK_IMAGE);
  const type = ["image/jpeg", "image/webp", "image/png"].includes(blob.type) ? blob.type : "image/png";
  const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.95));
  if (!out) throw new Error("Filigrane impossible sur cet appareil.");
  return out;
}

/**
 * Vidéo filigranée : la vidéo est relue une fois en temps réel et réenregistrée avec le logo incrusté,
 * à ses dimensions d'origine. PANU doit rester à l'écran pendant l'opération.
 */
export async function watermarkVideo(blob: Blob, onProgress?: (ratio: number) => void, mark = true): Promise<Blob> {
  const mime = typeof MediaRecorder === "undefined" ? null : pickRecorderMime((m) => MediaRecorder.isTypeSupported(m));
  if (!mime) throw new Error("Votre navigateur ne permet pas d'incruster le filigrane PANU dans une vidéo.");
  const url = URL.createObjectURL(blob);
  const video = document.createElement("video");
  video.playsInline = true;
  video.preload = "auto";
  const ac = new AudioContext();
  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("Cette vidéo ne peut pas être relue par votre appareil."));
      video.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx || !canvas.width) throw new Error("Cette vidéo ne peut pas être relue par votre appareil.");
    const img = await panuLogo();
    const dest = ac.createMediaStreamDestination();
    ac.createMediaElementSource(video).connect(dest);
    await ac.resume().catch(() => undefined);
    const stream = canvas.captureStream(30);
    dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    const bitrate = duration ? Math.min(8_000_000, Math.max(1_200_000, Math.round(((blob.size * 8) / duration) * 1.15))) : 2_500_000;
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const paint = () => {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      if (mark) drawWatermark(ctx, canvas.width, canvas.height, img);
    };
    paint();
    recorder.start(500);
    await video.play();
    await new Promise<void>((resolve, reject) => {
      let last = performance.now();
      let lastTime = -1;
      const tick = () => {
        paint();
        if (video.currentTime !== lastTime) { lastTime = video.currentTime; last = performance.now(); }
        if (duration) onProgress?.(Math.min(1, video.currentTime / duration));
        if (video.ended) return resolve();
        if (performance.now() - last > 15_000) return reject(new Error("Le filigrane s'est arrêté : gardez PANU à l'écran puis réessayez."));
        requestAnimationFrame(tick);
      };
      video.onerror = () => reject(new Error("La lecture de la vidéo s'est interrompue."));
      tick();
    });
    const done = new Promise<void>((resolve) => { recorder.onstop = () => resolve(); });
    recorder.stop();
    await done;
    const out = new Blob(chunks, { type: mime.split(";")[0] ?? "video/webm" });
    if (out.size < 2000) throw new Error("Le fichier produit est vide : ce navigateur n'a pas pu enregistrer la vidéo.");
    return out;
  } finally {
    video.pause();
    video.removeAttribute("src");
    URL.revokeObjectURL(url);
    void ac.close().catch(() => undefined);
  }
}

/** Conversion vers un format de publication (MP4 ou WebM) : même relecture en temps réel, sans logo ajouté, image et son gardés ensemble. */
export function convertVideoForPublish(blob: Blob, onProgress?: (ratio: number) => void): Promise<Blob> {
  return watermarkVideo(blob, onProgress, false);
}
