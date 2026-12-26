/** Catalogue de la bibliothèque du studio : stickers et modèles de texte. Tout est dessiné par le moteur, rien n'est une image factice. */
import type { ElementAnim, LoopAnim, Overlay, TextFont } from "./editor-rules";

export interface StickerGroup {
  id: string;
  label: string;
  /** Chaque sticker : le caractère affiché et ses mots de recherche. */
  items: [string, string][];
}

export const STICKER_GROUPS: StickerGroup[] = [
  { id: "reactions", label: "Réactions", items: [["😂", "rire mdr"], ["😍", "amour adore"], ["😮", "surprise wow"], ["😎", "cool style"], ["🥳", "fête bravo"], ["😢", "triste pleure"], ["😡", "colère"], ["🤔", "réflexion question"], ["👏", "applaudir bravo"], ["🙏", "merci prière"], ["👍", "pouce oui"], ["👎", "pouce non"], ["💪", "force"], ["🙌", "victoire"]] },
  { id: "coeurs", label: "Cœurs", items: [["❤️", "coeur rouge amour"], ["💜", "coeur violet"], ["💙", "coeur bleu"], ["💛", "coeur jaune"], ["🖤", "coeur noir"], ["💔", "coeur brisé"], ["💖", "coeur brillant"], ["💘", "coeur flèche"], ["😘", "bisou"]] },
  { id: "fleches", label: "Flèches", items: [["➡️", "flèche droite"], ["⬅️", "flèche gauche"], ["⬆️", "flèche haut"], ["⬇️", "flèche bas"], ["↗️", "flèche monte"], ["↘️", "flèche descend"], ["👉", "doigt droite"], ["👈", "doigt gauche"], ["👆", "doigt haut"], ["👇", "doigt bas"], ["🔄", "boucle"]] },
  { id: "animaux", label: "Animaux", items: [["🦁", "lion"], ["🐘", "éléphant"], ["🦒", "girafe"], ["🐆", "léopard"], ["🦓", "zèbre"], ["🐒", "singe"], ["🦜", "perroquet"], ["🐶", "chien"], ["🐱", "chat"], ["🦋", "papillon"], ["🐟", "poisson"]] },
  { id: "fete", label: "Fête", items: [["🎉", "fête confettis"], ["🎂", "anniversaire gâteau"], ["🎁", "cadeau"], ["🎈", "ballon"], ["💍", "mariage bague"], ["🥂", "trinquer"], ["🎶", "musique notes"], ["🎤", "micro chant"], ["🔥", "feu tendance"], ["✨", "étincelles"], ["⭐", "étoile"], ["🏆", "trophée"], ["⚽", "football sport"]] },
  { id: "symboles", label: "Symboles", items: [["✅", "validé oui"], ["❌", "non croix"], ["❗", "attention"], ["❓", "question"], ["💯", "cent parfait"], ["💰", "argent"], ["📍", "lieu"], ["⏰", "heure"], ["🆕", "nouveau"], ["🔔", "notification cloche"], ["📣", "annonce"], ["👑", "couronne"]] },
];

export function searchStickers(query: string, group: string | null, favorites: ReadonlySet<string>): string[] {
  const q = query.trim();
  const out: string[] = [];
  for (const g of STICKER_GROUPS) {
    if (group && group !== "favoris" && g.id !== group) continue;
    for (const [char, words] of g.items) {
      if (group === "favoris" && !favorites.has(`stk:${char}`)) continue;
      if (q && !matchesQuery(words, q) && !matchesQuery(g.label, q)) continue;
      out.push(char);
    }
  }
  return out;
}

export interface TextPreset {
  id: string;
  label: string;
  sample: string;
  style: Pick<Overlay, "kind" | "size" | "color" | "y"> & {
    font: TextFont; outline: boolean; shadow: boolean; background: boolean; animIn: ElementAnim; animOut: ElementAnim; loop: LoopAnim;
  };
}

export const TEXT_PRESETS: TextPreset[] = [
  { id: "titre", label: "Titre", sample: "Votre titre", style: { kind: "texte", size: 72, color: "#ffffff", y: 0.5, font: "moderne", outline: true, shadow: false, background: false, animIn: "fondu", animOut: "fondu", loop: "aucune" } },
  { id: "choc", label: "Titre choc", sample: "INCROYABLE", style: { kind: "texte", size: 96, color: "#ffe14d", y: 0.3, font: "impact", outline: true, shadow: true, background: false, animIn: "rebond", animOut: "zoom", loop: "pulse" } },
  { id: "sous-titre", label: "Sous-titre", sample: "Votre sous-titre", style: { kind: "sous-titre", size: 40, color: "#ffffff", y: 0.85, font: "moderne", outline: false, shadow: false, background: true, animIn: "aucune", animOut: "aucune", loop: "aucune" } },
  { id: "citation", label: "Citation", sample: "« Une belle phrase »", style: { kind: "texte", size: 52, color: "#ffffff", y: 0.5, font: "serif", outline: false, shadow: true, background: false, animIn: "glisse", animOut: "fondu", loop: "aucune" } },
  { id: "machine", label: "Machine à écrire", sample: "Il était une fois…", style: { kind: "texte", size: 46, color: "#8dff7a", y: 0.5, font: "machine", outline: false, shadow: false, background: true, animIn: "machine", animOut: "fondu", loop: "aucune" } },
  { id: "signature", label: "Signature", sample: "Avec amour", style: { kind: "texte", size: 70, color: "#ff5fa8", y: 0.75, font: "manuscrit", outline: false, shadow: true, background: false, animIn: "zoom", animOut: "fondu", loop: "flotte" } },
];

/** Recherche simple dans une liste d'éléments nommés. */
export function matchesQuery(label: string, query: string): boolean {
  const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return norm(label).includes(norm(query.trim()));
}
