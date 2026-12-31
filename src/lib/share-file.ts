import { blobBase64 as base64, downloadBlob } from "./download-file";
import { nativeShell } from "./native-shell";
import { fileRoute, UPLOAD_PAGES, type FileRoute, type FileTarget } from "./share-targets";

/** Remise réelle d'un fichier vidéo à TikTok ou YouTube (navigateur ou application Android PANU). */
export type FileShareResult =
  | { route: "app"; opened: boolean; direct: boolean }
  | { route: "system" }
  | { route: "download" }
  | { route: "update" }
  | { route: "cancelled" };

export function currentFileRoute(file?: File): FileRoute {
  const shell = nativeShell();
  const probe = file ?? new File([""], "panu.mp4", { type: "video/mp4" });
  const systemFiles = typeof navigator !== "undefined" && typeof navigator.share === "function" && Boolean(navigator.canShare?.({ files: [probe] }));
  return fileRoute({ nativeApp: Boolean(shell), nativeShare: typeof shell?.shareFileSend === "function", systemFiles });
}

/** À appeler directement depuis un appui de l'utilisateur (le partage du téléphone l'exige). */
export async function sendFileTo(target: FileTarget, file: File, title: string): Promise<FileShareResult> {
  const route = currentFileRoute(file);
  if (route === "update") return { route };
  if (route === "app") {
    const shell = nativeShell();
    if (!shell?.shareFileBegin || !shell.shareFileAppend || !shell.shareFileSend) return { route: "update" };
    await shell.shareFileBegin({ name: file.name });
    const step = 384 * 1024;
    for (let at = 0; at < file.size; at += step) await shell.shareFileAppend({ data: await base64(file.slice(at, at + step)) });
    const done = await shell.shareFileSend({ mime: file.type || "video/mp4", target, title });
    return { route: "app", opened: done.opened, direct: done.direct };
  }
  if (route === "system") {
    try {
      await navigator.share({ files: [file], title });
      return { route: "system" };
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return { route: "cancelled" };
      // Partage refusé par le navigateur : on remet le fichier par téléchargement.
    }
  }
  downloadBlob(file, file.name);
  window.open(UPLOAD_PAGES[target], "_blank", "noopener,noreferrer");
  return { route: "download" };
}


/** Remet le fichier au partage du téléphone, où le membre choisit l'application (WhatsApp, Facebook…). À appeler depuis un appui. */
export async function sendFileAnywhere(file: File, title: string): Promise<"sent" | "cancelled" | "unsupported"> {
  const shell = nativeShell();
  if (shell?.shareFileBegin && shell.shareFileAppend && shell.shareFileSend) {
    await shell.shareFileBegin({ name: file.name });
    const step = 384 * 1024;
    for (let at = 0; at < file.size; at += step) await shell.shareFileAppend({ data: await base64(file.slice(at, at + step)) });
    const done = await shell.shareFileSend({ mime: file.type || "video/mp4", target: "any", title });
    return done.opened ? "sent" : "cancelled";
  }
  if (typeof navigator !== "undefined" && typeof navigator.share === "function" && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); return "sent"; }
    catch (e) { if (e instanceof DOMException && e.name === "AbortError") return "cancelled"; }
  }
  return "unsupported";
}
