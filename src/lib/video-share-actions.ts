import { GIFEncoder, applyPalette, quantize } from "gifenc";

import { supabase } from "@/integrations/supabase/client";
import { mediaStoragePath, STORY_MAX_BYTES } from "@/lib/media-rules";
import { uploadVideoWithProgress } from "@/lib/video-upload";
import { resolveVideoMime, validateVideoFile, videoStoragePath } from "@/lib/video-rules";
import type { FeedPost } from "@/lib/posts.functions";
import { sharedFileName } from "@/lib/share-targets";
import { watermarkImage, watermarkVideo } from "@/lib/watermark";
import { isPanuCreation, needsBurn } from "@/lib/watermark-rules";

function extension(mime: string): string {
  if (mime.includes("webm")) return "webm";
  if (mime.includes("quicktime")) return "mov";
  if (mime.includes("ogg")) return "ogv";
  return "mp4";
}

async function sourceFile(post: FeedPost): Promise<File> {
  if (!post.mediaUrl) throw new Error("Vidéo indisponible.");
  const response = await fetch(post.mediaUrl);
  if (!response.ok) throw new Error("Le fichier vidéo n'a pas pu être récupéré.");
  const blob = await response.blob();
  const mime = blob.type || "video/mp4";
  return new File([blob], `panu-${post.id}.${extension(mime)}`, { type: mime });
}

export async function downloadSourceVideo(post: FeedPost): Promise<Blob> {
  return exportPostFile(post);
}

/**
 * Fichier remis hors de PANU (téléchargement, TikTok, YouTube) : une création PANU IA encore originale
 * reçoit le logo PANU incrusté ; un montage du Studio le porte déjà ; un fichier importé sort tel quel.
 */
export async function exportPostFile(post: FeedPost, onProgress?: (ratio: number) => void): Promise<File> {
  const original = await sourceFile(post);
  let out: Blob = original;
  if (needsBurn(post)) out = post.kind === "image" ? await watermarkImage(original) : await watermarkVideo(original, onProgress);
  const type = out.type || original.type;
  return new File([out], sharedFileName(post.id, type), { type });
}

export async function repostSourceVideo(
  post: FeedPost,
  userId: string,
  visibility: string,
  allowComments: boolean,
): Promise<void> {
  if (!post.allowRemix && post.authorId !== userId) throw new Error("Le créateur n'autorise pas la réutilisation de cette vidéo.");
  const file = await sourceFile(post);
  const mime = resolveVideoMime(file);
  const problem = validateVideoFile(file);
  if (!mime || problem) throw new Error(problem ?? "Format vidéo non pris en charge.");
  const path = videoStoragePath(userId, mime, Date.now());
  let coverPath: string | null = null;
  await uploadVideoWithProgress(path, file, mime, () => undefined);
  try {
    if (post.coverUrl) {
      const response = await fetch(post.coverUrl);
      if (response.ok) {
        const blob = await response.blob();
        coverPath = mediaStoragePath(userId, "covers", blob.type || "image/jpeg", Date.now());
        const uploaded = await supabase.storage.from("videos").upload(coverPath, blob, { contentType: blob.type, upsert: false });
        if (uploaded.error) coverPath = null;
      }
    }
    const caption = [`Republication de @${post.authorUsername}`, post.caption?.trim() ?? ""].filter(Boolean).join("\n\n").slice(0, 500);
    const { error } = await supabase.from("posts").insert({
      author_id: userId,
      kind: "video",
      source: isPanuCreation(post.source) ? post.source : "upload",
      title: post.title,
      caption,
      video_path: path,
      cover_path: coverPath,
      media_duration: post.mediaDuration,
      trim_start: post.trimStart,
      trim_end: post.trimEnd,
      volume: post.volume,
      category: post.category,
      allow_remix: post.allowRemix,
      remix_of: post.remixOf ?? post.id,
      visibility,
      allow_comments: allowComments,
    });
    if (error) throw new Error("Republication non enregistrée. Réessayez.");
    await supabase.rpc("record_post_share", { _post_id: post.id, _channel: "repost" });
  } catch (error) {
    await supabase.storage.from("videos").remove([path, ...(coverPath ? [coverPath] : [])]);
    throw error;
  }
}

export async function addSourceVideoToStory(post: FeedPost, userId: string): Promise<void> {
  if (!post.allowRemix && post.authorId !== userId) throw new Error("Le créateur n'autorise pas l'ajout de cette vidéo à une story.");
  const file = await sourceFile(post);
  if (file.size > STORY_MAX_BYTES) throw new Error("Cette vidéo dépasse la limite des stories (30 Mo).");
  const mime = resolveVideoMime(file);
  if (!mime || !["video/mp4", "video/webm", "video/quicktime"].includes(mime)) throw new Error("Ce format ne peut pas être ajouté à une story.");
  const path = mediaStoragePath(userId, "stories", mime, Date.now());
  const { error: uploadError } = await supabase.storage.from("videos").upload(path, file, { contentType: mime, upsert: false });
  if (uploadError) throw new Error("Envoi de la story impossible. Réessayez.");
  const { error } = await supabase.from("stories").insert({
    author_id: userId,
    media_path: path,
    media_type: "video",
    overlay_text: `Vidéo de @${post.authorUsername}`.slice(0, 120),
  });
  if (error) {
    await supabase.storage.from("videos").remove([path]);
    throw new Error("Story non enregistrée. Réessayez.");
  }
  await supabase.rpc("record_post_share", { _post_id: post.id, _channel: "story" });
}

function loadVideo(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.crossOrigin = "anonymous";
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.onloadedmetadata = () => resolve(video);
    video.onerror = () => reject(new Error("La vidéo ne peut pas être convertie sur cet appareil."));
    video.src = url;
  });
}

function seek(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("La conversion a pris trop de temps.")), 10_000);
    video.onseeked = () => { window.clearTimeout(timer); resolve(); };
    video.onerror = () => { window.clearTimeout(timer); reject(new Error("Image vidéo illisible.")); };
    video.currentTime = Math.max(0, Math.min(time, Math.max(0, video.duration - 0.05)));
  });
}

function canvasFor(video: HTMLVideoElement, maxWidth = 720): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, maxWidth / Math.max(1, video.videoWidth));
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  return canvas;
}

export async function createVideoSticker(post: FeedPost): Promise<Blob> {
  if (!post.mediaUrl) throw new Error("Vidéo indisponible.");
  const video = await loadVideo(post.mediaUrl);
  await seek(video, post.trimStart);
  const canvas = canvasFor(video);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Création du sticker impossible.");
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  video.removeAttribute("src");
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Création du sticker impossible.");
  return blob;
}

/** GIF réel : 24 images échantillonnées sur au maximum trois secondes de la source. */
export async function createVideoGif(post: FeedPost): Promise<Blob> {
  if (!post.mediaUrl) throw new Error("Vidéo indisponible.");
  const video = await loadVideo(post.mediaUrl);
  const start = Math.max(0, post.trimStart);
  const end = Math.min(post.trimEnd ?? video.duration, start + 3);
  if (!(end > start)) throw new Error("Durée vidéo insuffisante pour créer un GIF.");
  const canvas = canvasFor(video, 360);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Création du GIF impossible.");
  const gif = GIFEncoder();
  const frames = 24;
  for (let index = 0; index < frames; index += 1) {
    await seek(video, start + ((end - start) * index) / frames);
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const palette = quantize(image.data, 128);
    const indexed = applyPalette(image.data, palette);
    gif.writeFrame(indexed, canvas.width, canvas.height, { palette, delay: Math.round(((end - start) * 1000) / frames) });
  }
  gif.finish();
  video.removeAttribute("src");
  return new Blob([new Uint8Array(gif.bytes())], { type: "image/gif" });
}
