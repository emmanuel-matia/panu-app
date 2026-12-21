/** PANU MAGIC : l'espace qui regroupe les outils IA déjà présents dans PANU (aucun outil inventé). */

/** Mémorise sur l'appareil que la bannière d'accueil a été fermée (elle ne revient plus). */
export const MAGIC_BANNER_KEY = "panu_magic_banner_closed";

export type MagicTool = {
  id: string;
  label: string;
  hint: string;
  /** Outil réellement branché ; `soon` = pas encore construit, affiché « Bientôt » et non cliquable. */
  target:
    | { kind: "studio"; outil: "video" | "image" | "musique" | "voix" | "texte"; source?: "image" }
    | { kind: "assistant"; question?: string }
    | { kind: "templates" }
    | { kind: "soon" };
};

/** Les entrées de PANU MAGIC. Chaque outil pointe vers un module existant ; un seul accès par module. */
export const MAGIC_TOOLS: readonly MagicTool[] = [
  { id: "assistant", label: "Assistant IA", hint: "Questions, documents, idées", target: { kind: "assistant" } },
  { id: "image", label: "Texte vers image", hint: "Générer une image", target: { kind: "studio", outil: "image" } },
  { id: "redaction", label: "Aide à la rédaction", hint: "Publications, hashtags, scénarios", target: { kind: "studio", outil: "texte" } },
  { id: "traduction", label: "Traduction", hint: "Avec l'Assistant IA", target: { kind: "assistant", question: "Traduis ce texte en … : " } },
  { id: "etudes", label: "Assistance aux études", hint: "TFC, TP, exercices", target: { kind: "assistant", question: "Aide-moi pour mes études : " } },
  { id: "idees", label: "Idées de contenus", hint: "Conseils pour publier", target: { kind: "assistant", question: "Donne-moi des idées de contenus à publier sur PANU à propos de : " } },
  { id: "musique", label: "Musique IA", hint: "Créer une musique", target: { kind: "studio", outil: "musique" } },
  { id: "voix", label: "Voix off", hint: "Lire un texte à voix haute", target: { kind: "studio", outil: "voix" } },
  { id: "createurs", label: "Outils pour créateurs", hint: "Modèles IA prêts à l'emploi", target: { kind: "templates" } },
  { id: "sous-titres", label: "Sous-titrage", hint: "Pas encore disponible", target: { kind: "soon" } },
];

/** La bannière ne s'affiche que si elle n'a jamais été fermée sur cet appareil. */
export function magicBannerVisible(stored: string | null): boolean {
  return stored !== "1";
}

/** Une vidéo IA peut-elle être lancée ? Renvoie le message à afficher, ou `null` si tout est prêt. */
export function videoLaunchProblem(input: { balance: number | null; cost: number; source: "text" | "image"; hasPhoto: boolean }): string | null {
  if (input.source === "image" && !input.hasPhoto) return "Ajoutez la photo à animer.";
  if (input.balance !== null && input.balance < input.cost) {
    return `Il vous faut ${input.cost} crédits pour une vidéo ; votre solde est de ${input.balance}.`;
  }
  return null;
}
