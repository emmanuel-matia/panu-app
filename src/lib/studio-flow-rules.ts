/** Parcours « Nouvelle vidéo » : sélection des médias, rubriques de la barre d'outils du Studio et réglages d'export.
 * Règles pures : aucun média, album ou réglage inventé. */
import { exportBitrate, type Quality } from "@/lib/editor-rules";

export type MediaKind = "video" | "photo";
export type MediaTab = "tous" | "videos" | "photos";
export const MEDIA_TABS: { id: MediaTab; label: string }[] = [
  { id: "tous", label: "Tous" },
  { id: "videos", label: "Vidéos" },
  { id: "photos", label: "Photos" },
];

/** Genres de médias qu'un sélecteur accepte, d'après son attribut `accept`. */
export function acceptedKinds(accept: string): MediaKind[] {
  const out: MediaKind[] = [];
  if (accept.includes("video/")) out.push("video");
  if (accept.includes("image/")) out.push("photo");
  return out.length ? out : ["video", "photo"];
}

export function filterMedia<T extends { kind: MediaKind }>(list: readonly T[], tab: MediaTab): T[] {
  return tab === "tous" ? [...list] : list.filter((m) => m.kind === (tab === "videos" ? "video" : "photo"));
}

/** Coche ou décoche un média ; l'ordre de sélection est l'ordre du montage. Au-delà de `max`, rien n'est ajouté. */
export function toggleSelected(selected: readonly string[], id: string, max = Infinity): string[] {
  if (selected.includes(id)) return selected.filter((x) => x !== id);
  return selected.length >= max ? [...selected] : [...selected, id];
}

/** Avance (-1) ou recule (+1) un média dans l'ordre du montage. */
export function moveSelected(selected: readonly string[], id: string, step: -1 | 1): string[] {
  const i = selected.indexOf(id);
  const j = i + step;
  if (i < 0 || j < 0 || j >= selected.length) return [...selected];
  const out = [...selected];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}

/** Clé d'un fichier, pour ne pas proposer deux fois le même média. */
export const mediaKey = (f: { name: string; size: number; lastModified: number }) => `${f.name}|${f.size}|${f.lastModified}`;

export function selectionLabel(videos: number, photos: number): string {
  const parts: string[] = [];
  if (videos) parts.push(`${videos} vidéo${videos > 1 ? "s" : ""}`);
  if (photos) parts.push(`${photos} photo${photos > 1 ? "s" : ""}`);
  if (!parts.length) return "Aucun média sélectionné";
  return `${parts.join(" et ")} sélectionnée${videos + photos > 1 ? "s" : ""}`;
}

/** Les six rubriques de la barre du bas ; chaque outil cité existe dans le Studio et agit sur la vidéo exportée. */
export const TOOL_GROUPS = [
  { id: "editer", label: "Éditer", tools: ["couper", "format", "vitesse", "volume", "zoom", "pistes"] },
  { id: "audio", label: "Contenu audio", tools: ["audio", "rythme", "volume"] },
  { id: "texte", label: "Texte", tools: ["texte"] },
  { id: "effets", label: "Effets", tools: ["bibliotheque", "filtres", "transitions", "effets", "mouvement"] },
  { id: "superposition", label: "Superposition", tools: ["superposition", "stickers", "pistes", "suivi"] },
  { id: "autres", label: "Autres outils", tools: ["couverture", "filtres", "vitesse", "zoom", "suivi", "modele"] },
] as const;
export type ToolGroupId = (typeof TOOL_GROUPS)[number]["id"];

/** Rubrique affichée pour un outil : celle déjà ouverte si elle le contient, sinon la première qui le propose. */
export function groupOfTool(tool: string | null, current: ToolGroupId | null): ToolGroupId | null {
  if (!tool) return current;
  const has = (g: (typeof TOOL_GROUPS)[number]) => (g.tools as readonly string[]).includes(tool);
  const kept = TOOL_GROUPS.find((g) => g.id === current);
  if (kept && has(kept)) return kept.id;
  return TOOL_GROUPS.find(has)?.id ?? null;
}

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Recherche d'un outil par son nom ou par un mot courant (« rogner », « musique », « sous-titres »…). */
export function searchTools<T extends { id: string; label: string }>(tools: readonly T[], query: string, words: Record<string, string>): T[] {
  const q = plain(query.trim());
  if (!q) return [...tools];
  return tools.filter((t) => plain(`${t.label} ${words[t.id] ?? ""}`).includes(q));
}

export const EXPORT_FPS = [24, 30] as const;
export type ExportFps = (typeof EXPORT_FPS)[number];
export const EXPORT_LEVELS = [
  { id: "legere", label: "Légère", factor: 0.6, detail: "Fichier plus petit, pour une connexion faible." },
  { id: "standard", label: "Standard", factor: 1, detail: "Équilibre entre poids et netteté." },
  { id: "elevee", label: "Élevée", factor: 1.6, detail: "Image plus nette, fichier plus lourd." },
] as const;
export type ExportLevel = (typeof EXPORT_LEVELS)[number]["id"];
export const QUALITY_NAMES: Record<Quality, string> = { 480: "480p", 720: "HD 720p", 1080: "Full HD 1080p" };

export function parseExportFps(v: unknown): ExportFps { return v === 24 || v === "24" ? 24 : 30; }
export function parseExportLevel(v: unknown): ExportLevel { return EXPORT_LEVELS.some((l) => l.id === v) ? (v as ExportLevel) : "standard"; }

/** Débit vidéo demandé à l'export : celui de la résolution, ajusté par le niveau, toujours sous la limite de publication. */
export function exportRate(quality: Quality, seconds: number, maxBytes: number, level: ExportLevel): number {
  const factor = EXPORT_LEVELS.find((l) => l.id === level)?.factor ?? 1;
  const budget = (maxBytes * 8 * 0.85) / Math.max(1, seconds) - 128_000;
  return Math.round(Math.max(300_000, Math.min(exportBitrate(quality, 1, Number.MAX_SAFE_INTEGER) * factor, budget)));
}

/** Poids approximatif du fichier exporté, en mégaoctets (vidéo + son). */
export function estimateMegabytes(quality: Quality, seconds: number, maxBytes: number, level: ExportLevel): number {
  return Math.max(0.1, Math.round((((exportRate(quality, seconds, maxBytes, level) + 128_000) * seconds) / 8 / 1048576) * 10) / 10);
}
