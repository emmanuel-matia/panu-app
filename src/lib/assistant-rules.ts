/** Règles de l'Assistant IA PANU (sans dépendance navigateur/serveur). */

export const ASSISTANT_MESSAGE_MAX = 4000;
/** Nombre de messages précédents relus pour garder le fil de la conversation. */
export const ASSISTANT_HISTORY = 20;
export const ASSISTANT_ATTACHMENT_MAX_BYTES = 4 * 1024 * 1024;
export const ASSISTANT_ATTACHMENT_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
export const ASSISTANT_CONVERSATIONS_SHOWN = 50;

export function attachmentProblem(mime: string, bytes: number): string | null {
  if (!(ASSISTANT_ATTACHMENT_TYPES as readonly string[]).includes(mime)) return "Joignez une image (JPEG, PNG, WebP) ou un document PDF.";
  if (bytes > ASSISTANT_ATTACHMENT_MAX_BYTES) return "Ce fichier dépasse 4 Mo.";
  return null;
}

/** Titre d'une conversation : début de la première question, sur une ligne. */
export function conversationTitle(message: string): string {
  const line = message.replace(/\s+/g, " ").trim();
  if (!line) return "Nouvelle conversation";
  return line.length > 60 ? `${line.slice(0, 57).trimEnd()}…` : line;
}

/** Garde les derniers échanges pour la continuité, sans dépasser la limite. */
export function recentTurns<T>(messages: readonly T[], max = ASSISTANT_HISTORY): T[] {
  return messages.slice(Math.max(0, messages.length - max));
}

/** Dictée d'une question : une minute au plus, envoyée en WAV mono 16 kHz (format lu par Gemini). */
export const DICTATION_MAX_SECONDS = 60;
export const DICTATION_SAMPLE_RATE = 16_000;
/** Taille maximale du WAV encodé en base64 (60 s × 16 kHz × 2 octets, plus l'en-tête). */
export const DICTATION_MAX_BASE64 = Math.ceil(((DICTATION_MAX_SECONDS * DICTATION_SAMPLE_RATE * 2 + 44) * 4) / 3) + 4;

/** Un fichier WAV encodé en base64 commence toujours par « RIFF ». */
export function looksLikeWav(base64: string): boolean {
  return base64.startsWith("UklGR");
}

/** Texte d'une réponse prêt à être lu à voix haute : sans symboles de mise en forme, limité à `max` caractères. */
export function speakableText(reply: string, max: number): string {
  const plain = reply
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[*_#`>|~]+/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return (stop > max / 2 ? cut.slice(0, stop + 1) : cut).trim();
}

/** Rubriques de PANU que l'assistant sait accompagner ; `general` partout ailleurs. */
export const ASSISTANT_CONTEXTS = ["general", "accueil", "publications", "messages", "appels", "videos", "profil", "sport", "parametres"] as const;
export type AssistantContext = (typeof ASSISTANT_CONTEXTS)[number];

/** Libellé affiché, consigne ajoutée côté serveur et idées de questions pour chaque rubrique. */
export const ASSISTANT_CONTEXT_INFO: Record<AssistantContext, { label: string; hint: string; suggestions: string[] }> = {
  general: {
    label: "PANU",
    hint: "",
    suggestions: ["Explique-moi comment utiliser PANU", "Corrige et améliore ce texte", "Aide-moi à construire le plan de mon TFC", "Rédige une lettre de motivation"],
  },
  accueil: {
    label: "Accueil",
    hint: "Le membre est sur l'accueil de PANU (fil des publications, stories, raccourcis). Aide-le à s'orienter et à trouver quoi publier.",
    suggestions: ["Que puis-je faire sur PANU ?", "Donne-moi des idées de publications pour aujourd'hui", "Comment gagner des abonnés sur PANU ?"],
  },
  publications: {
    label: "Publications",
    hint: "Le membre prépare ou consulte une publication. Aide-le à rédiger, corriger et améliorer son texte, et propose des hashtags pertinents. Donne un texte prêt à copier : c'est lui qui publie.",
    suggestions: ["Rédige une publication sur : ", "Améliore ce texte avant que je le publie : ", "Propose des hashtags pour : "],
  },
  messages: {
    label: "Messages",
    hint: "Le membre est dans ses messages privés. Tu ne vois pas ses conversations : aide-le à rédiger une réponse à partir de ce qu'il te colle ou te décrit, sur le ton qu'il demande. C'est lui qui envoie.",
    suggestions: ["Aide-moi à répondre poliment à ce message : ", "Rédige un message pour présenter mon activité", "Reformule ce message de façon plus claire : "],
  },
  appels: {
    label: "Appels",
    hint: "Le membre est dans les appels audio et vidéo de PANU. Explique les causes habituelles d'un problème (connexion, micro, caméra, notifications, économie de batterie) et guide-le pas à pas dans les réglages de son téléphone et de PANU.",
    suggestions: ["Mon correspondant ne m'entend pas, que faire ?", "Pourquoi mon téléphone ne sonne pas quand on m'appelle ?", "Comment améliorer la qualité d'un appel vidéo ?"],
  },
  videos: {
    label: "Vidéos",
    hint: "Le membre regarde ou prépare une vidéo. Propose des titres courts, des descriptions et des hashtags à partir de ce qu'il décrit ; tu ne vois pas la vidéo. C'est lui qui publie.",
    suggestions: ["Propose cinq titres pour une vidéo sur : ", "Rédige la description de ma vidéo sur : ", "Donne-moi des idées de vidéos courtes sur : "],
  },
  profil: {
    label: "Profil",
    hint: "Le membre est sur son profil. Aide-le à configurer son compte : biographie, nom affiché, photo, catégories, liens. Propose des textes prêts à copier ; il fait lui-même les modifications.",
    suggestions: ["Rédige une biographie pour mon profil : ", "Comment rendre mon profil plus attirant ?", "Quel nom d'utilisateur choisir pour mon activité ?"],
  },
  sport: {
    label: "PANU SPORT",
    hint: "Le membre est dans PANU SPORT (matchs de football, scores, classements). Explique les informations affichées et les règles du jeu. Tu ne connais pas les scores en direct : ne les invente jamais, renvoie à ce qui est affiché à l'écran.",
    suggestions: ["Explique-moi comment lire un classement", "Que signifie la différence de buts ?", "Explique la règle du hors-jeu simplement"],
  },
  parametres: {
    label: "Paramètres",
    hint: "Le membre est dans les paramètres de PANU. Explique à quoi sert un réglage (confidentialité, notifications, sécurité, économie de données, apparence) et quand l'activer.",
    suggestions: ["À quoi sert l'économie de données ?", "Comment protéger mon compte ?", "Comment choisir qui peut m'appeler ou m'écrire ?"],
  },
};

/** Pages où le bouton flottant ne s'affiche pas : connexion, plein écran (direct, caméra, montage) et l'assistant lui-même. */
const ASSISTANT_HIDDEN = [
  "/assistant", "/bienvenue", "/connexion", "/connexion-telephone", "/inscription", "/mot-de-passe-oublie", "/reinitialiser-mot-de-passe",
  "/admin", "/studio-live", "/live/", "/story/", "/creer/camera", "/creer/montage", "/creer/story", "/creer/publier",
];

const under = (pathname: string, base: string) => (base.endsWith("/") ? pathname.startsWith(base) : pathname === base || pathname.startsWith(`${base}/`));

/** Le bouton flottant s'affiche-t-il sur cette page, et dans quelle rubrique l'assistant accompagne-t-il le membre ? */
export function assistantPlacement(pathname: string, tab?: string): { visible: boolean; context: AssistantContext } {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const visible = !ASSISTANT_HIDDEN.some((base) => under(path, base));
  let context: AssistantContext = "general";
  if (path === "/") context = "accueil";
  else if (under(path, "/communication") || under(path, "/messages")) context = tab === "appels" || path.endsWith("/parametres") ? "appels" : "messages";
  else if (under(path, "/creer/publication") || under(path, "/creer/publier") || under(path, "/creer/apercu") || under(path, "/p/")) context = "publications";
  else if (under(path, "/creer") || under(path, "/magic") || under(path, "/modeles")) context = "videos";
  else if (under(path, "/profil") || path.startsWith("/@")) context = "profil";
  else if (under(path, "/sport")) context = "sport";
  else if (under(path, "/parametres")) context = "parametres";
  return { visible, context };
}

/** Message affiché quand la base refuse une demande (assistant fermé ou trop de demandes). */
export function assistantRefusal(reason: string): string {
  if (reason === "disabled") return "PANU Assistant IA est momentanément fermé. Réessayez plus tard.";
  if (reason === "hour") return "Vous avez posé beaucoup de questions en peu de temps. Réessayez dans une heure.";
  if (reason === "day") return "Vous avez atteint le nombre de questions possible aujourd'hui. Revenez demain.";
  return "L'assistant n'est pas disponible pour le moment. Réessayez.";
}

export const ASSISTANT_MODEL_TIERS = ["rapide", "complet"] as const;
export type AssistantModelTier = (typeof ASSISTANT_MODEL_TIERS)[number];

/** Longueur lue à voix haute : environ une minute, pour garder un son léger sur une connexion lente. */
export const ASSISTANT_SPEAK_MAX = 800;
