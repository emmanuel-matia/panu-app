import { toast } from "sonner";

import { nativeShell } from "./native-shell";

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function blobBase64(chunk: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Lecture du fichier impossible."));
    reader.readAsDataURL(chunk);
  });
}

const EXT_MIME: Record<string, string> = {
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  gif: "image/gif", mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", ogg: "audio/ogg", json: "application/json", pdf: "application/pdf",
};

/** Type du fichier sans ses paramètres (`video/webm;codecs=vp8` → `video/webm`), déduit du nom quand il manque. */
export function saveMime(filename: string, blobType: string): string {
  const base = blobType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (base && base !== "application/octet-stream") return base;
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  return EXT_MIME[ext] ?? "application/octet-stream";
}

const FOLDERS: Record<string, string> = { Movies: "Films", Pictures: "Images", Music: "Musique", Download: "Téléchargements", Downloads: "Téléchargements" };

/** Nom du dossier tel que l'utilisateur le voit dans son téléphone (`Movies/PANU` → `Films › PANU`). */
export function folderLabel(folder: string): string {
  const [root = "", ...rest] = folder.split("/");
  return [FOLDERS[root] ?? root, ...rest].filter(Boolean).join(" › ");
}

export type SaveResult =
  /** Fichier écrit et relu par l'application Android. */
  | { route: "device"; folder: string; uri: string; mime: string }
  /** Remis au partage du téléphone (navigateur mobile). */
  | { route: "shared" }
  /** Téléchargement demandé au navigateur, qui ne confirme jamais l'enregistrement. */
  | { route: "browser" }
  | { route: "cancelled" };

const CHUNK = 384 * 1024;

/**
 * Remet un fichier à l'utilisateur. Dans l'application Android, il est écrit dans le dossier PANU du téléphone
 * puis sa taille est relue : la réussite n'est annoncée que si le fichier existe réellement.
 */
export async function saveToDevice(blob: Blob, filename: string, onProgress?: (ratio: number) => void): Promise<SaveResult> {
  const shell = nativeShell();
  if (shell) {
    if (!shell.saveFileBegin || !shell.saveFileAppend || !shell.saveFileEnd) throw new Error("Mettez à jour l'application PANU pour enregistrer des fichiers sur ce téléphone.");
    if (!blob.size) throw new Error("Le fichier est vide.");
    const mime = saveMime(filename, blob.type);
    try {
      await shell.saveFileBegin({ name: filename, mime, size: blob.size });
      for (let at = 0; at < blob.size; at += CHUNK) {
        await shell.saveFileAppend({ data: await blobBase64(blob.slice(at, at + CHUNK)) });
        onProgress?.(Math.min(1, (at + CHUNK) / blob.size));
      }
      const done = await shell.saveFileEnd();
      return { route: "device", folder: done.folder, uri: done.uri, mime };
    } catch (error) {
      void shell.saveFileAbort?.().catch(() => undefined);
      throw new Error(error instanceof Error && error.message ? error.message : "Enregistrement impossible sur ce téléphone.");
    }
  }
  const file = new File([blob], filename, { type: blob.type });
  const touch = matchMedia("(pointer: coarse)").matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return { route: "shared" };
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return { route: "cancelled" };
    }
  }
  downloadBlob(blob, filename);
  return { route: "browser" };
}

/** Ancien nom, conservé pour les appels existants. */
export async function deliverFile(blob: Blob, filename: string): Promise<void> {
  await saveToDevice(blob, filename);
}

/**
 * Enregistre un fichier en affichant la progression, la confirmation (avec « Ouvrir » dans l'application Android)
 * ou la vraie raison de l'échec. Renvoie vrai si le fichier a été remis.
 */
export async function saveWithNotice(source: Blob | (() => Promise<Blob>), filename: string): Promise<boolean> {
  const id = toast.loading(typeof source === "function" ? "Préparation du fichier…" : "Enregistrement…");
  try {
    const blob = typeof source === "function" ? await source() : source;
    const result = await saveToDevice(blob, filename, (ratio) => { toast.loading(`Enregistrement… ${Math.round(ratio * 100)} %`, { id }); });
    if (result.route === "device") {
      toast.success(`Enregistré dans ${folderLabel(result.folder)} sur ce téléphone.`, {
        id,
        duration: 8000,
        action: { label: "Ouvrir", onClick: () => { void nativeShell()?.openFile?.({ uri: result.uri, mime: result.mime }).then((r) => { if (!r.opened) toast.info("Aucune application de ce téléphone n'ouvre ce type de fichier."); }).catch(() => undefined); } },
      });
    } else if (result.route === "browser") toast.info("Téléchargement demandé. Vérifiez les téléchargements de votre navigateur.", { id });
    else toast.dismiss(id);
    return result.route !== "cancelled";
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "Téléchargement impossible. Réessayez.", { id });
    return false;
  }
}

/** Récupère un fichier distant (avec progression quand sa taille est connue) puis l'enregistre comme `saveWithNotice`. */
export function saveUrlWithNotice(url: string, filename: string): Promise<boolean> {
  return saveWithNotice(async () => {
    const response = await fetch(url);
    if (!response.ok) throw new Error("Fichier introuvable. Générez-le à nouveau.");
    return response.blob();
  }, filename);
}
