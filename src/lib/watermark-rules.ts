/** Règles du filigrane PANU : quelles créations le portent, où il se place, qui peut s'en passer. */
export type Plan = "free" | "premium" | "pro";

/** Une création PANU sort du Studio de montage ou de PANU IA ; un fichier importé n'en est pas une. */
export function isPanuCreation(source: string): boolean {
  return source === "ai" || source === "studio";
}

/** Export sans filigrane : abonnés Premium et Pro, uniquement pour leurs propres créations. */
export function canExportClean(input: { isAuthor: boolean; plan: Plan }): boolean {
  return input.isAuthor && input.plan !== "free";
}

/** Fichier exporté par le Studio de montage (son filigrane est déjà incrusté, sauf export Premium / Pro). */
export function isStudioExportName(name: string): boolean {
  return /^panu-montage-\d+\./.test(name);
}

/** Chemin d'une version déjà filigranée, rangée à part de l'original. */
export function markedPath(path: string): string {
  return path.replace(/([^/]+)$/, "panu-$1");
}
export function isMarkedPath(path: string | null | undefined): boolean {
  return Boolean(path && /\/panu-\d+\.[a-z0-9]+$/i.test(path));
}

/**
 * Faut-il incruster le filigrane au moment où le fichier quitte PANU ?
 * Oui pour une création IA (image ou vidéo) dont le fichier publié est encore l'original.
 * Un montage du Studio le porte déjà ; un fichier importé ne le reçoit jamais.
 */
export function needsBurn(post: { source: string; kind: string; mediaPath: string | null }): boolean {
  return post.source === "ai" && (post.kind === "image" || post.kind === "video") && !isMarkedPath(post.mediaPath);
}

export type WatermarkBox = { x: number; y: number; logo: number; font: number; gap: number; anchor: "top-left" | "bottom-right" };

/**
 * Place et taille du filigrane selon le format : en haut à gauche pour le vertical
 * (le bas et la droite sont occupés par les commandes des lecteurs), en bas à droite sinon.
 */
export function watermarkBox(width: number, height: number): WatermarkBox {
  const short = Math.min(width, height);
  const logo = Math.max(18, Math.round(short * 0.075));
  const font = Math.max(10, Math.round(logo * 0.62));
  const gap = Math.round(logo * 0.3);
  const margin = Math.round(short * 0.035);
  if (height > width * 1.15) return { x: margin, y: Math.round(height * 0.06), logo, font, gap, anchor: "top-left" };
  return { x: width - margin, y: height - margin - logo, logo, font, gap, anchor: "bottom-right" };
}
