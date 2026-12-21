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
