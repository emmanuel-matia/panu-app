/** Adaptateurs Magic Hour pour les images, la retouche de photo et la musique (serveur uniquement). */
import { MAGICHOUR_API, magichourError } from "./ai-video-adapters.server";

type Bytes = { bytes: ArrayBuffer; mime: string };
type Project = {
  id?: string;
  status?: "draft" | "queued" | "rendering" | "complete" | "error" | "canceled";
  downloads?: { url?: string }[];
  error?: { code?: string; message?: string } | null;
};

const PROJECT_ID = /^[A-Za-z0-9_-]{1,100}$/;
const POLL_EVERY_MS = 2_500;
// La résolution n'est pas imposée : Magic Hour applique celle de l'offre du compte (640 px en offre gratuite, 1k refusé).
const IMAGE_RATIO = { portrait: "9:16", square: "1:1", landscape: "16:9" } as const;

const headers = (key: string) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Envoie une photo dans l'espace temporaire de Magic Hour et renvoie son chemin pour une création. */
export async function uploadMagichourImage(key: string, photo: Bytes): Promise<string> {
  const extension = photo.mime === "image/png" ? "png" : photo.mime === "image/webp" ? "webp" : "jpg";
  const response = await fetch(`${MAGICHOUR_API}/files/upload-urls`, {
    method: "POST",
    headers: headers(key),
    body: JSON.stringify({ items: [{ type: "image", extension }] }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw await magichourError(response);
  const item = ((await response.json()) as { items?: { upload_url?: string; file_path?: string }[] }).items?.[0];
  if (!item?.upload_url?.startsWith("https://") || !item.file_path) throw new Error("Magic Hour n'a pas accepté la photo.");
  const put = await fetch(item.upload_url, { method: "PUT", body: photo.bytes, signal: AbortSignal.timeout(60_000) });
  if (!put.ok) throw new Error(`Magic Hour n'a pas pu recevoir la photo (${put.status}).`);
  return item.file_path;
}

/** Crée un projet image ou audio, attend la fin du rendu puis télécharge le fichier de `downloads`. */
async function createAndDownload(
  key: string,
  create: string,
  details: "image-projects" | "audio-projects",
  body: unknown,
  what: string,
  maxWaitMs: number,
  fallbackMime: string,
): Promise<Bytes> {
  const response = await fetch(`${MAGICHOUR_API}/${create}`, {
    method: "POST",
    headers: headers(key),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) throw await magichourError(response);
  const created = (await response.json()) as Project;
  if (!created.id || !PROJECT_ID.test(created.id)) throw new Error("Magic Hour n'a pas renvoyé d'identifiant de création.");
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    await sleep(POLL_EVERY_MS);
    const poll = await fetch(`${MAGICHOUR_API}/${details}/${created.id}`, { headers: headers(key), signal: AbortSignal.timeout(30_000) });
    if (!poll.ok) throw await magichourError(poll);
    const job = (await poll.json()) as Project;
    if (job.status === "error" || job.status === "canceled") {
      // Le détail du fournisseur reste dans les journaux du serveur.
      console.error(`[Magic Hour ${details}] ${job.status}: ${job.error?.code ?? ""} ${job.error?.message ?? ""}`);
      throw new Error(`Magic Hour n'a pas pu créer ${what}.`);
    }
    if (job.status !== "complete") continue;
    const url = job.downloads?.[0]?.url;
    if (!url?.startsWith("https://")) throw new Error(`Magic Hour n'a renvoyé aucun fichier pour ${what}.`);
    const file = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!file.ok) throw new Error(`Fichier Magic Hour impossible à récupérer (${file.status}).`);
    const bytes = await file.arrayBuffer();
    if (bytes.byteLength === 0) throw new Error(`Magic Hour a renvoyé un fichier vide pour ${what}.`);
    const mime = file.headers.get("content-type")?.split(";")[0]?.trim().replace("audio/x-wav", "audio/wav");
    return { bytes, mime: mime && /^(image|audio)\//.test(mime) ? mime : fallbackMime };
  }
  throw new Error("Magic Hour n'a pas répondu à temps.");
}

export function magichourImage(key: string, prompt: string, format: keyof typeof IMAGE_RATIO): Promise<Bytes> {
  return createAndDownload(
    key,
    "ai-image-generator",
    "image-projects",
    { image_count: 1, aspect_ratio: IMAGE_RATIO[format], style: { prompt } },
    "cette image",
    100_000,
    "image/png",
  );
}

/** Retouche de la photo de l'utilisateur selon les instructions du modèle. */
export async function magichourPhotoEdit(key: string, prompt: string, photo: Bytes, format: keyof typeof IMAGE_RATIO): Promise<Bytes> {
  const path = await uploadMagichourImage(key, photo);
  return createAndDownload(
    key,
    "ai-image-editor",
    "image-projects",
    {
      image_count: 1,
      aspect_ratio: format === "square" ? "auto" : IMAGE_RATIO[format],
     
      style: { prompt },
      assets: { image_file_paths: [path] },
    },
    "cette image",
    120_000,
    "image/png",
  );
}

/** Musique : Magic Hour accepte de 15 à 300 secondes, avec ou sans voix, et des paroles fournies. */
export function magichourMusic(key: string, prompt: string, seconds: number, instrumental: boolean, lyrics?: string): Promise<Bytes> {
  return createAndDownload(
    key,
    "ai-music-generator",
    "audio-projects",
    {
      duration: Math.min(300, Math.max(15, Math.round(seconds))),
      style: { prompt, instrumental, ...(lyrics && !instrumental ? { lyrics } : {}) },
    },
    "cette musique",
    170_000,
    "audio/mpeg",
  );
}
