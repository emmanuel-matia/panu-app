/** Écran « Créer » : raccourcis vers les outils du Studio de montage et onglets de modèles (aucun outil ni classement inventé). */
import type { SplitLayout } from "@/lib/effect-engine";
import {
  mostUsedTemplates, newTemplates, popularTemplates, recommendedTemplates, templateMatches, type TemplateCard,
} from "@/lib/templates-rules";

/** Entrées directes du Studio : chacune ouvre un outil qui agit réellement sur le fichier exporté. */
export const STUDIO_ENTRIES = ["photo", "autocut", "legendes", "detourage", "collage", "effets"] as const;
export type StudioEntry = (typeof STUDIO_ENTRIES)[number];

export function parseStudioEntry(value: unknown): StudioEntry | undefined {
  return (STUDIO_ENTRIES as readonly unknown[]).includes(value) ? (value as StudioEntry) : undefined;
}

export type EntryInfo = {
  /** Titre de l'écran d'import. */
  title: string;
  hint: string;
  /** Libellé du bouton d'import. */
  pick: string;
  /** Types de fichiers proposés par le sélecteur. */
  accept: string;
  /** Rappel affiché dans le Studio une fois les médias importés. */
  notice: string;
};

export const ENTRY_INFO: Record<StudioEntry, EntryInfo> = {
  photo: {
    title: "Éditeur de photos", hint: "Filtres, réglages, textes, stickers et effets sur vos photos.",
    pick: "Choisir une photo", accept: "image/*",
    notice: "Réglez la photo, puis touchez le bouton photo en haut pour l'enregistrer et la publier.",
  },
  autocut: {
    title: "AutoCut", hint: "Vos séquences sont coupées sur le rythme de votre musique, analysé sur ce téléphone.",
    pick: "Choisir des vidéos et des photos", accept: "video/*,image/*",
    notice: "AutoCut : ajoutez votre musique dans « Audio », analysez-la ici, puis touchez « Caler les coupes et transitions sur les repères ».",
  },
  legendes: {
    title: "Légendes", hint: "Sous-titres placés et calés à la main sur la vidéo. La transcription automatique n'existe pas encore dans PANU.",
    pick: "Choisir une vidéo", accept: "video/*,image/*",
    notice: "Un premier sous-titre est posé : écrivez son texte, réglez son début et sa fin, puis ajoutez les suivants avec le style « Sous-titre ».",
  },
  detourage: {
    title: "Détourage", hint: "La personne est détourée sur ce téléphone : décor remplacé, fond flouté ou en noir et blanc.",
    pick: "Choisir une vidéo ou une photo", accept: "video/*,image/*",
    notice: "Choisissez un arrière-plan : la personne est détourée automatiquement. Pour un fond vert ou bleu, utilisez « Superposition ».",
  },
  collage: {
    title: "Collage de photos", hint: "Deux à quatre photos réunies dans une seule image.",
    pick: "Choisir 2 à 4 photos", accept: "image/*",
    notice: "Changez la disposition dans « Écran partagé », puis touchez le bouton photo en haut pour enregistrer le collage.",
  },
  effets: {
    title: "Effets", hint: "Essayez un effet sur votre vidéo ou votre photo avant de l'ajouter.",
    pick: "Choisir une vidéo ou une photo", accept: "video/*,image/*",
    notice: "L'effet est à l'essai dans l'aperçu : touchez « Ajouter à la vidéo » pour le garder.",
  },
};

export const COLLAGE_MIN = 2;
export const COLLAGE_MAX = 4;

/** Disposition d'un collage selon le nombre de photos (deux à quatre). */
export function collageLayout(count: number): SplitLayout | null {
  if (count < COLLAGE_MIN) return null;
  return count === 2 ? "haut-bas" : count === 3 ? "trois" : "quatre";
}

/** Les cinq raccourcis de l'écran « Créer », dans l'ordre de la maquette. */
export const CREATE_SHORTCUTS: { entry: Exclude<StudioEntry, "effets">; label: string }[] = [
  { entry: "photo", label: "Éditeur de photos" },
  { entry: "autocut", label: "AutoCut" },
  { entry: "legendes", label: "Légendes" },
  { entry: "detourage", label: "Détourage" },
  { entry: "collage", label: "Collage de photos" },
];

export const TEMPLATE_TABS = [
  { id: "pour-toi", label: "Pour toi" },
  { id: "mieux", label: "Mieux" },
  { id: "christmas", label: "Christmas" },
  { id: "tendance", label: "Tendance" },
  { id: "amour", label: "Amour" },
] as const;
export type TemplateTab = (typeof TEMPLATE_TABS)[number]["id"];

const THEME_WORDS: Record<"christmas" | "amour", string[]> = {
  christmas: ["noël", "noel", "christmas", "nouvel an", "bonne année", "fêtes", "réveillon"],
  amour: ["amour", "love", "couple", "mariage", "saint-valentin", "romantique"],
};

/**
 * Modèles d'un onglet, tirés uniquement des modèles publiés et de leurs utilisations réelles.
 * `caption` précise ce qui est montré quand l'onglet n'a pas encore de classement propre.
 */
export function templatesForTab(list: TemplateCard[], tab: TemplateTab, limit = 12): { items: TemplateCard[]; caption: string | null; empty: string } {
  if (tab === "pour-toi") {
    const mine = recommendedTemplates(list, limit);
    if (mine.length) return { items: mine, caption: null, empty: "" };
    return { items: newTemplates(list, limit), caption: "Nouveaux modèles", empty: "Aucun modèle publié pour le moment." };
  }
  if (tab === "mieux") return { items: mostUsedTemplates(list, limit), caption: null, empty: "Aucun modèle n'a encore été utilisé." };
  if (tab === "tendance") return { items: popularTemplates(list, limit), caption: null, empty: "Aucun modèle utilisé cette semaine." };
  const words = THEME_WORDS[tab];
  const items = newTemplates(list.filter((t) => words.some((w) => templateMatches(t, w))), limit);
  return { items, caption: null, empty: tab === "christmas" ? "Aucun modèle de fêtes publié pour le moment." : "Aucun modèle sur l'amour publié pour le moment." };
}
